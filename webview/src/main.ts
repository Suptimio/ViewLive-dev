// Entry point: wires the modules together.
//   editor/   Markdown editing core (parser, rendering, selection, table/image previews)
//   actions/  editor actions offered in the Tools panel (table, list sorting)
//   paper/    how the document looks: base + syntax CSS, render profiles, light/dark theme
//   ui/       everything around the paper: toolbar, Tools and Styles panel (ui.css)
//   host/     talking to the extension: messages, saved preferences, export
//   icons/    every UI icon as its own .svg file
import { listActions } from "./actions/list";
import { insertTableAction } from "./actions/table";
import { setupCodeTools } from "./editor/code";
import { createEditor } from "./editor/editor";
import { setupInlineHtmlPen } from "./editor/html-pen";
import { setupLineHint } from "./editor/line-hint";
import { setupLinkCompletion } from "./editor/link-completion";
import { setupLinks } from "./editor/links";
import { setupExporter } from "./host/exporter";
import { byId } from "./ui/dom";
import { onHostMessage, postToHost, showFatalError } from "./host/host";
import { createMarkdown } from "./editor/markdown";
import { renderIcons } from "./icons";
import { onPreferencesChanged, readSavedPreferences, savePreferences } from "./host/preferences";
import { setupStyleMenu } from "./ui/style-menu";
import { getTheme, isThemeMode, onThemeChange, setTheme } from "./paper/theme";
import { setupPanel } from "./ui/panel";
import { setupThemeSwitch, setupToolbar } from "./ui/toolbar";
import { setupToolMenu } from "./ui/tool-menu";
import "./ui/ui.css";

renderIcons();
const saved = readSavedPreferences();

// Theme and style choices are always saved together; a theme switch goes to the other tabs at once
// (this tab applies it a moment later, see toolbar.ts).
const savePreferencesNow = () => savePreferences({ theme: getTheme(), ...styleMenu.preferences() });

setupThemeSwitch((theme) => savePreferences({ theme, ...styleMenu.preferences() }, true));
const styleMenu = setupStyleMenu(saved, savePreferencesNow);

setupToolbar();
setupPanel(byId("style-panel-toggle"), byId("style-panel"), styleMenu.refreshPreviews);
onThemeChange(() => styleMenu.refreshPreviews());
// Without a saved choice the paper follows the VS Code theme.
setTheme(isThemeMode(saved.theme) ? saved.theme : "system");

// Theme and profile are global: another tab changed them -> follow.
onPreferencesChanged((preferences) => {
  if (isThemeMode(preferences.theme)) setTheme(preferences.theme);
  styleMenu.apply(preferences);
});

onHostMessage((message) => {
  if (message.type === "stylesheets") styleMenu.setExternalStylesheets(message.stylesheets);
});

setupExporter(
  byId<HTMLButtonElement>("export"),
  byId("paper"),
  (html) => postToHost({ type: "export", html }),
  (message) => postToHost({ type: "export-error", message }),
);

const editorElement = byId("editor");
try {
  const editor = createEditor(editorElement, await createMarkdown());
  const refreshTools = setupToolMenu(byId("tool-panel-items"), editor, [insertTableAction, ...listActions]);
  setupPanel(byId("tool-panel-toggle"), byId("tool-panel"), refreshTools);
  setupLinks(editorElement);
  setupLinkCompletion(editorElement, editor);
  setupLineHint(editorElement, byId("paper"));
  setupInlineHtmlPen(editorElement, byId("paper"));
  setupCodeTools(editorElement, byId("paper"));
} catch (error) {
  showFatalError(editorElement, error, "Could not start the Markdown editor.");
}
