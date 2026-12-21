// Content of the Styles panel: render profiles, each with a miniature paper, and custom CSS.
import type { Stylesheet } from "../host/host";
import type { Preferences } from "../host/preferences";
import { isRenderProfile, setRenderProfile, type RenderProfile } from "../paper/profiles";
import { basicCss, customCssTemplate, profileCss, syntaxNames } from "../paper/presets";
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
 * Wires the Styles panel. A profile button selects that profile; "Apply" selects the custom one: Basic plus
 * the CSS last applied from the CSS editor. `onChange` saves the preferences.
 */
export function setupStyleMenu(initial: Preferences, onChange: () => void): StyleMenu {
  const profileButtons = document.querySelectorAll<HTMLButtonElement>(".profile-button");
  const panel = byId("style-panel");
  const details = byId<HTMLDetailsElement>("custom-css");
  const cssEditor = byId<HTMLTextAreaElement>("custom-css-editor");
  const resetButton = byId("reset-custom-css");
  const applyButton = byId("apply-custom-css");
  const status = byId("custom-css-status");

  let activeProfile: RenderProfile = isRenderProfile(initial.profile) ? initial.profile : "basic";
  /** CSS of the custom profile, kept while another profile is shown: the template until other CSS is applied. */
  let customCss = typeof initial.customCss === "string" ? initial.customCss : customCssTemplate;
  /** Text of the CSS editor (not yet applied). */
  let cssDraft = typeof initial.customCssDraft === "string" ? initial.customCssDraft : customCss;
  /** The miniature paper of every profile. */
  const previews = new Map<RenderProfile, HTMLIFrameElement>();
  let externalStylesheets: Stylesheet[] = [];

  // The built-in CSS stays as it is; the custom profile's CSS and the custom stylesheets come after it.
  const paperStyles = document.createElement("style");
  const customProfileStyles = document.createElement("style");
  const customStyles = document.createElement("style");
  paperStyles.textContent = basicCss;
  document.head.append(paperStyles, customProfileStyles, customStyles);

  /** The current choices, for saving. */
  function preferences(): StylePreferences {
    // The template is part of the bundle; only store CSS the user actually wrote.
    return {
      profile: activeProfile,
      customCss: customCss !== customCssTemplate ? customCss : undefined,
      customCssDraft: cssDraft !== customCss ? cssDraft : undefined,
    };
  }

  /** Draws the miniatures (only while the panel shows them). */
  function refreshPreviews(): void {
    if (panel.hidden) return;
    for (const [profile, frame] of previews) renderProfilePreview(frame, profile);
  }

  /** Puts the custom profile's CSS (while it is shown) and the custom stylesheets into the page. */
  function applyStylesheets(): void {
    customProfileStyles.textContent = activeProfile === "custom" ? customCss : "";
    customStyles.textContent = externalStylesheets
      .map((stylesheet) => `/* ${stylesheet.name.replaceAll("*/", "* /")} */\n${stylesheet.text}`)
      .join("\n");
  }

  /** Marks the active profile (the custom one on the "Custom CSS" row). */
  function updateProfileButtons(): void {
    for (const button of profileButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.profile === activeProfile));
    }
    details.toggleAttribute("data-active", activeProfile === "custom");
  }

  /** Shows `profile` on the paper and saves the choice. */
  function selectProfile(profile: RenderProfile): void {
    // Profiles space the text differently.
    keepPlace(() => {
      setRenderProfile(profile);
      activeProfile = profile;
      applyStylesheets();
    });
    onChange();
    updateProfileButtons();
  }

  /** The CSS editor's text changed: save it and show `message`. */
  function updateDraft(message: string): void {
    cssDraft = cssEditor.value;
    onChange();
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
      selectProfile(profile);
      status.textContent = "";
    });
  }

  cssEditor.addEventListener("input", () => updateDraft("Not applied yet"));
  resetButton.addEventListener("click", () => {
    cssEditor.value = customCssTemplate;
    updateDraft("Template loaded, not applied yet");
  });
  applyButton.addEventListener("click", () => {
    cssDraft = cssEditor.value;
    customCss = cssDraft;
    selectProfile("custom");
    status.textContent = "Applied";
  });

  // ----- initial state -----

  setRenderProfile(activeProfile);
  cssEditor.value = cssDraft;
  byId("custom-css-info").title = [
    "Basic plus the CSS here. Change a value or add any CSS, then press Apply; a profile above switches back.",
    'Markdown elements carry data-syntax, e.g. [data-syntax="atx_heading"] { color: teal; }',
    'A name ending in "_" starts several: [data-syntax^="list_marker_"]',
    `Names: ${syntaxNames.join(", ")}`,
  ].join("\n");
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
      customCss = typeof next.customCss === "string" ? next.customCss : customCssTemplate;
      // Don't overwrite CSS the user is typing in this tab right now.
      if (document.activeElement !== cssEditor) {
        cssDraft = typeof next.customCssDraft === "string" ? next.customCssDraft : customCss;
        cssEditor.value = cssDraft;
      }
      applyStylesheets();
      updateProfileButtons();
    },
  };
}
