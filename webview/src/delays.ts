// Every timed delay of the webview in one place (milliseconds).
// CSS transitions (ui.css, preview.css) are animations, not delays, and stay in the CSS.
export const delays = {
  /** Hovering a link to a .md file until its paper preview opens (editor/links.ts). */
  linkPreviewShow: 350,
  /** Leaving a link or its preview until the preview closes (editor/links.ts). */
  linkPreviewHide: 200,
  /** Leaving a table until its tools disappear (editor/preview.ts). */
  tableBarsClose: 300,
  /** The toolbar stays this long after the pointer left the window's top edge (ui/toolbar.ts). */
  toolbarHide: 1200,
  /** Hovering a toolbar button until its panel opens (ui/panel.ts). */
  panelOpen: 40,
  /** Leaving the button or its panel until the panel closes (ui/panel.ts). */
  panelClose: 250,
  /** Typing pause before an edit is sent to the extension (editor/editor.ts). */
  editSend: 100,
  /** Pause before changed preferences are saved, e.g. while typing CSS (host/preferences.ts). */
  preferencesSave: 300,
  /** A theme switch here waits for the other tabs to receive it, so all change together (ui/toolbar.ts). */
  themeSync: 10,
};