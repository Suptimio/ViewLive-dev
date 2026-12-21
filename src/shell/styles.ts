// The Styles section: light or dark, the page style (each with a miniature of its paper), the custom CSS
// and the stylesheet files. The choices go to every open page as preferences (editors.ts).
import { basename, invoke } from "./app";
import { getPreferences, onPreferences, setPreferences, setStylesheets, stylesheets } from "./editors";
import { icon } from "./icons";
import { basicCss, customCssTemplate, profileCss } from "../../webview/src/paper/presets";
import type { RenderProfile } from "../../webview/src/paper/profiles";

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const section = byId("styles");
const themeButtons = section.querySelectorAll<HTMLButtonElement>(".theme-option");
const profileButtons = section.querySelectorAll<HTMLButtonElement>(".profile-button");
const details = byId<HTMLDetailsElement>("custom-css");
const cssEditor = byId<HTMLTextAreaElement>("custom-css-editor");
const status = byId("custom-css-status");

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

const darkSystem = window.matchMedia("(prefers-color-scheme: dark)");
const appearance = () => {
  const theme = getPreferences().theme ?? "system";
  return theme === "system" ? (darkSystem.matches ? "dark" : "light") : theme;
};

/** Renders the sample with the built-in CSS of `profile` in the current theme ("<" escaped: CSS can't end the <style>). */
function renderProfilePreview(frame: HTMLIFrameElement, profile: RenderProfile, theme: "light" | "dark"): void {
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

const previews = new Map<RenderProfile, HTMLIFrameElement>();
let previewTheme = "";

/** Draws the miniatures, once per theme and only while the section is shown. */
function refreshPreviews(): void {
  const theme = appearance();
  if (section.hidden || theme === previewTheme) { return; }
  previewTheme = theme;
  for (const [profile, frame] of previews) { renderProfilePreview(frame, profile, theme); }
}

// ----- the choices -----

/** CSS of the custom profile: the template until other CSS is applied. */
const appliedCss = () => getPreferences().customCss ?? customCssTemplate;

export function renderStyles(): void {
  const preferences = getPreferences();
  for (const button of themeButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.themeMode === (preferences.theme ?? "system")));
  }
  for (const button of profileButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.profile === (preferences.profile ?? "basic")));
  }
  details.toggleAttribute("data-active", preferences.profile === "custom");
  // Not while it is typed in.
  if (document.activeElement !== cssEditor) { cssEditor.value = preferences.customCssDraft ?? appliedCss(); }
  renderStylesheets();
  refreshPreviews();
}

function renderStylesheets(): void {
  byId("stylesheet-list").replaceChildren(
    ...stylesheets.map((file) => {
      const item = document.createElement("li");
      item.title = file;
      item.innerHTML = `<span class="stylesheet-name"></span><span class="stylesheet-path"></span><button type="button" class="keyword-remove" title="Remove">${icon("remove")}</button>`;
      item.querySelector(".stylesheet-name")!.textContent = basename(file);
      item.querySelector(".stylesheet-path")!.textContent = file;
      item.querySelector("button")!.addEventListener("click", async () => {
        await setStylesheets(stylesheets.filter((other) => other !== file));
        renderStylesheets();
      });
      return item;
    }),
  );
}

for (const button of themeButtons) {
  button.addEventListener("click", () => void setPreferences({ theme: button.dataset.themeMode as "system" | "light" | "dark" }));
}

for (const button of profileButtons) {
  const profile = button.dataset.profile as RenderProfile;
  const frame = document.createElement("iframe");
  // Scripts stay blocked (no allow-scripts).
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  button.querySelector(".profile-preview")!.append(frame);
  previews.set(profile, frame);
  button.addEventListener("click", () => {
    status.textContent = "";
    void setPreferences({ profile });
  });
}

/** The CSS editor's text changed: kept as the draft (stored after a pause), with `message`. */
let draftTimer: number | undefined;
function updateDraft(message: string): void {
  status.textContent = message;
  window.clearTimeout(draftTimer);
  draftTimer = window.setTimeout(() => {
    const draft = cssEditor.value;
    void setPreferences({ customCssDraft: draft !== appliedCss() ? draft : undefined });
  }, 300);
}

cssEditor.addEventListener("input", () => updateDraft("Not applied yet"));
byId("reset-custom-css").addEventListener("click", () => {
  cssEditor.value = customCssTemplate;
  updateDraft("Template loaded, not applied yet");
});
byId("apply-custom-css").addEventListener("click", () => {
  window.clearTimeout(draftTimer);
  const css = cssEditor.value;
  // The template is part of the app; only CSS the user wrote is stored.
  void setPreferences({ profile: "custom", customCss: css !== customCssTemplate ? css : undefined, customCssDraft: undefined });
  status.textContent = "Applied";
});

byId("add-stylesheet").addEventListener("click", async () => {
  const files = await invoke<string[]>("open-dialog", "css");
  if (!files.length) { return; }
  await setStylesheets([...stylesheets, ...files.filter((file) => !stylesheets.includes(file))]);
  renderStylesheets();
});

onPreferences(renderStyles);
darkSystem.addEventListener("change", refreshPreviews);
