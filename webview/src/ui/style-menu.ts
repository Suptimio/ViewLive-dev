// Content of the Styles panel: render profiles, each with a miniature paper, and custom CSS.
import type { Stylesheet } from "../host/host";
import type { Preferences } from "../host/preferences";
import { isRenderProfile, setRenderProfile, type RenderProfile } from "../paper/profiles";
import { basicCss, profileCss } from "../paper/presets";
import { byId, query } from "./dom";
import { keepPlace } from "./keep-place";

// ----- miniature of a profile (sandboxed iframe) -----

/** Minimal paper CSS for the preview iframe, which has none of the page's styles. */
const previewBaseCss = `
:root {
  --background: #ffffff;
  --foreground: #24292f;
  --heading: #1f2328;
  --muted: #656d76;
  --surface: #f6f8fa;
  --border: #d1d9e0;
  --accent: #0969da;
  --code: #8250df;
  --content-font-size: 16px;
  --content-line-height: 1.6;
}
* { box-sizing: border-box; }
html, body { scrollbar-width: none; }
html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; }
body {
  margin: 0;
  color: var(--foreground);
  font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.paper {
  background: var(--background);
  color: var(--foreground);
}
.paper[data-theme="dark"] {
  --background: #0d1117;
  --foreground: #e6edf3;
  --heading: #f0f6fc;
  --muted: #9198a1;
  --surface: #161b22;
  --border: #30363d;
  --accent: #44f8a1;
  --code: #d2a8ff;
}
#editor {
  font-size: var(--content-font-size);
  line-height: var(--content-line-height);
}
[data-syntax="atx_heading"] { color: var(--heading); font-weight: 650; }
[data-syntax="atx_heading"][data-level="1"] { font-size: 2em; line-height: 1.25; }
[data-syntax="strong_emphasis"] { color: var(--heading); font-weight: 700; }
[data-syntax="emphasis"] { font-style: italic; }
[data-syntax="block_quote"] { color: var(--muted); font-style: italic; }
[data-syntax="code_span"], [data-syntax="fenced_code_block"] {
  border-radius: 4px;
  background: var(--surface);
  color: var(--code);
  font-family: ui-monospace, monospace;
}
[data-syntax="inline_link"] { color: var(--accent); text-decoration: underline; }
[data-syntax="thematic_break"] { border: 0; border-top: 1px solid var(--border); }
li { margin: 0.2em 0; }
table { border-collapse: collapse; }
th, td { padding: 5px 9px; border: 1px solid var(--border); }
`;

/** After the profile's CSS: the paper fills the miniature. */
const previewPaperCss = `
.paper#paper {
  min-height: 100vh;
  margin: 0;
  padding: 20px;
  border: 0;
  border-radius: 0;
  box-shadow: none;
}
#editor { min-height: 0; white-space: normal; }
#editor > :first-child { margin-top: 0; }
`;

/** Sample document of the preview, marked up like the editor's output (data-syntax). */
const previewMarkup = `<section class="paper" id="paper" data-theme="light">
  <div id="editor">
    <h1 data-syntax="atx_heading" data-level="1">Heading</h1>
    <p>Text with <span data-syntax="strong_emphasis">bold</span>, a <span data-syntax="inline_link">link</span> and <code data-syntax="code_span">code</code>.</p>
    <blockquote data-syntax="block_quote">A quote</blockquote>
  </div>
</section>`;

/** Renders the sample with the built-in CSS of `profile` in the current theme ("<" escaped: CSS can't end the <style>). */
function renderProfilePreview(frame: HTMLIFrameElement, profile: RenderProfile): void {
  const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  const safeCss = `${profileCss[profile]}\n${basicCss}\n${previewPaperCss}`.replaceAll("<", "\\3C ");
  frame.srcdoc = `<!doctype html>
<html lang="en" data-profile="${profile}">
<head>
  <meta charset="UTF-8">
  <style>${previewBaseCss}\n${safeCss}</style>
</head>
<body data-theme="${theme}">
  ${previewMarkup.replace('data-theme="light"', `data-theme="${theme}"`)}
</body>
</html>`;
}

// ----- styles panel -----

export type StylePreferences = Omit<Preferences, "theme">;

export type StyleMenu = {
  /** The current choices, to be saved. */
  preferences(): StylePreferences;
  /** Applies preferences changed in another tab. */
  apply(preferences: Preferences): void;
  /** Draws the miniatures: the panel opened or the theme changed. */
  refreshPreviews(): void;
  /** CSS of `viewlive.customStylesheets`, applied after the paper CSS. */
  setExternalStylesheets(stylesheets: Stylesheet[]): void;
};

/**
 * Wires the Styles panel. A profile button selects a built-in profile; "Apply to paper" uses the
 * CSS editor's text instead (until a profile is chosen or the preset restored).
 * `onChange` saves the preferences.
 */
export function setupStyleMenu(initial: Preferences, onChange: () => void): StyleMenu {
  const profileButtons = document.querySelectorAll<HTMLButtonElement>(".profile-button");
  const panel = byId("style-panel");
  const cssEditor = byId<HTMLTextAreaElement>("custom-css-editor");
  const cssFile = byId<HTMLInputElement>("custom-css-file");
  const importButton = byId("import-css");
  const loadExampleButton = byId("load-css-example");
  const applyButton = byId("apply-custom-css");
  const status = byId("custom-css-status");

  let activeProfile: RenderProfile = isRenderProfile(initial.profile) ? initial.profile : "basic";
  let customCssActive = initial.customCssActive === true && typeof initial.appliedCss === "string";
  /** CSS on the paper: the built-in one, or the applied custom CSS. */
  let activePaperCss = customCssActive && typeof initial.appliedCss === "string" ? initial.appliedCss : basicCss;
  /** Text of the CSS editor (not yet on the paper). */
  let cssDraft = typeof initial.cssDraft === "string" ? initial.cssDraft : activePaperCss;
  /** The miniature paper of every profile. */
  const previews = new Map<RenderProfile, HTMLIFrameElement>();
  let externalStylesheets: Stylesheet[] = [];

  const paperStyles = document.createElement("style");
  const customStyles = document.createElement("style");
  document.head.append(paperStyles, customStyles);

  /** The current choices, for saving. */
  function preferences(): StylePreferences {
    // The built-in CSS is part of the bundle; only store CSS the user actually wrote.
    return {
      profile: activeProfile,
      customCssActive,
      appliedCss: customCssActive ? activePaperCss : undefined,
      cssDraft: cssDraft !== basicCss ? cssDraft : undefined,
    };
  }

  /** Draws the miniatures (only while the panel shows them). */
  function refreshPreviews(): void {
    if (panel.hidden) return;
    for (const [profile, frame] of previews) renderProfilePreview(frame, profile);
  }

  /** Puts the paper CSS and, after it, the custom stylesheets into the page. */
  function applyStylesheets(): void {
    paperStyles.textContent = activePaperCss;
    customStyles.textContent = externalStylesheets
      .map((stylesheet) => `/* ${stylesheet.name.replaceAll("*/", "* /")} */\n${stylesheet.text}`)
      .join("\n");
  }

  /** "Apply to paper", "Apply changes" or "Restore preset", depending on the state. */
  function updateApplyButton(): void {
    const hasUnappliedChanges = customCssActive && cssEditor.value !== activePaperCss;
    applyButton.textContent = customCssActive
      ? hasUnappliedChanges
        ? "Apply changes"
        : "Restore preset"
      : "Apply to paper";
    applyButton.setAttribute("aria-pressed", String(customCssActive));
  }

  /** Marks the active profile (none while custom CSS is applied). */
  function updateProfileButtons(): void {
    for (const button of profileButtons) {
      button.setAttribute("aria-pressed", String(!customCssActive && button.dataset.profile === activeProfile));
    }
    updateApplyButton();
  }

  /** The CSS editor's text changed: save it and show `message`. */
  function updateDraft(message: string): void {
    cssDraft = cssEditor.value;
    onChange();
    updateApplyButton();
    status.textContent = message;
  }

  // ----- wiring -----

  for (const button of profileButtons) {
    const profile = button.dataset.profile;
    if (!isRenderProfile(profile)) throw new Error(`Unknown render profile: ${profile}`);
    const frame = document.createElement("iframe");
    // allow-same-origin: VS Code does not paint a fully sandboxed iframe here.
    // Scripts stay blocked (no allow-scripts).
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    query(".profile-preview", button).append(frame);
    previews.set(profile, frame);
    button.addEventListener("click", () => {
      // Profiles space the text differently.
      keepPlace(() => {
        setRenderProfile(profile);
        activeProfile = profile;
        customCssActive = false;
        activePaperCss = basicCss;
        applyStylesheets();
      });
      onChange();
      updateProfileButtons();
      status.textContent = "";
    });
  }

  cssEditor.addEventListener("input", () => updateDraft("Not applied yet"));
  importButton.addEventListener("click", () => cssFile.click());
  cssFile.addEventListener("change", () => {
    const file = cssFile.files?.[0];
    if (!file) return;
    void file
      .text()
      .then((text) => {
        cssEditor.value = text;
        updateDraft(`Loaded ${file.name}, not applied yet`);
      })
      .catch((error: unknown) => {
        console.error("Could not import CSS file.", error);
        status.textContent = `Could not import CSS file: ${String(error)}`;
      })
      .finally(() => {
        cssFile.value = "";
      });
  });
  loadExampleButton.addEventListener("click", () => {
    cssEditor.value = basicCss;
    updateDraft("Basic CSS loaded, not applied yet");
  });
  applyButton.addEventListener("click", () => {
    cssDraft = cssEditor.value;
    if (customCssActive && cssDraft === activePaperCss) {
      customCssActive = false;
      activePaperCss = basicCss;
      status.textContent = "Preset restored";
    } else {
      customCssActive = true;
      activePaperCss = cssDraft;
      status.textContent = activePaperCss.trim() ? "Applied" : "Empty CSS applied";
    }
    applyStylesheets();
    onChange();
    updateProfileButtons();
  });

  // ----- initial state -----

  setRenderProfile(activeProfile);
  cssEditor.value = cssDraft;
  // Folded away unless it is in use.
  byId<HTMLDetailsElement>("custom-css").open = customCssActive;
  applyStylesheets();
  updateProfileButtons();

  return {
    preferences,
    refreshPreviews,
    setExternalStylesheets(stylesheets) {
      externalStylesheets = stylesheets;
      applyStylesheets();
    },
    apply(next) {
      if (isRenderProfile(next.profile)) {
        activeProfile = next.profile;
        setRenderProfile(next.profile);
      }
      customCssActive = next.customCssActive === true && typeof next.appliedCss === "string";
      activePaperCss = customCssActive && typeof next.appliedCss === "string" ? next.appliedCss : basicCss;
      // Don't overwrite CSS the user is typing in this tab right now.
      if (document.activeElement !== cssEditor) {
        cssDraft = typeof next.cssDraft === "string" ? next.cssDraft : basicCss;
        cssEditor.value = cssDraft;
      }
      applyStylesheets();
      updateProfileButtons();
    },
  };
}
