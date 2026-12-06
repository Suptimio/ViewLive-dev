// Every timed delay of the webview in one place (milliseconds).
// CSS transitions (ui.css, preview.css) are animations, not delays, and stay in the CSS.
export const delays = {
  /** Hovering a link to a .md file until its paper preview opens (editor/links.ts). */
  linkPreviewShow: 350,
  /** Leaving a link or its preview until the preview closes (editor/links.ts). */
  linkPreviewHide: 200,
  /** Leaving a table until its alignment bar, sort bar and sort menu close (editor/preview.ts). */
  tableBarsClose: 300,
  /** Hovering a CSS profile button until its live preview opens (ui/style-menu.ts). */
  stylePreviewOpen: 100,
  /** Leaving a profile button or the live preview until it closes (ui/style-menu.ts). */
  stylePreviewClose: 250,
  /** Leaving the top bar until it collapses (ui/toolbar.ts). */
  toolbarCollapse: 500,
  /** Typing pause before an edit is sent to the extension (editor/editor.ts). */
  editSend: 100,
  /** Pause before changed preferences are saved, e.g. while typing CSS (host/preferences.ts). */
  preferencesSave: 300,
  /** A theme switch here waits for the other tabs to receive it, so all change together (ui/toolbar.ts). */
  themeSync: 10,
};