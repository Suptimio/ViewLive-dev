// Entry point: wires the modules together.
//   editor/   Markdown editing core (parser, rendering, selection, table/image previews)
//   actions/  editor actions offered in the Tools panel (table, list sorting)
//   paper/    how the document looks: base + syntax CSS, render profiles, light/dark theme
//   ui/       everything around the paper: toolbar, Tools and Styles panel (ui.css)
//   host/     talking to the app: messages, saved preferences, export
//   icons/    every UI icon as its own .svg file
import { listActions } from "./actions/list";
import { insertTableAction } from "./actions/table";
import { setupCodeTools } from "./editor/code";
import { setupFind } from "./editor/find";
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
import { setupFootnoteTools } from "./ui/footnote-tools";
import { addCategory, setupToolMenu } from "./ui/tool-menu";
import "./ui/ui.css";

renderIcons();
const saved = readSavedPreferences();

// Theme, style choices, docked panels and footnote rules are always saved together; a theme switch or a
// docked panel goes to the other tabs at once (this tab applies a theme a moment later, see toolbar.ts).
let footnoteTools: ReturnType<typeof setupFootnoteTools> | undefined;
let docked = { ...saved.docked };
// The saved footnote rules stay as they are until the editor's footnote tools are there.
const otherPreferences = () => ({ ...styleMenu.preferences(), docked, ...(footnoteTools?.preferences() ?? { footnotes: saved.footnotes }) });
/** The panel `name` was docked or closed here. */
const saveDocked = (name: "tools" | "styles") => (dock: boolean) => {
  docked = { ...docked, [name]: dock };
  savePreferences({ theme: getTheme(), ...otherPreferences() }, true);
};
let dockTools: ((dock: boolean) => void) | undefined;
const savePreferencesNow = () => savePreferences({ theme: getTheme(), ...otherPreferences() });

setupThemeSwitch((theme) => savePreferences({ theme, ...otherPreferences() }, true));
const styleMenu = setupStyleMenu(saved, savePreferencesNow);

setupToolbar();
const dockStyles = setupPanel(byId("style-panel-toggle"), byId("style-panel"), styleMenu.refreshPreviews, docked.styles, saveDocked("styles"));
onThemeChange(() => styleMenu.refreshPreviews());
// Without a saved choice the paper follows the system theme.
setTheme(isThemeMode(saved.theme) ? saved.theme : "system");

// All of it is global: another tab changed something -> follow.
onPreferencesChanged((preferences) => {
  if (isThemeMode(preferences.theme)) setTheme(preferences.theme);
  styleMenu.apply(preferences);
  footnoteTools?.apply(preferences);
  docked = { ...preferences.docked };
  dockStyles(docked.styles ?? false);
  dockTools?.(docked.tools ?? false);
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
  const refreshTools = setupToolMenu(byId("tool-panel-items"), editor, [...listActions, insertTableAction]);
  footnoteTools = setupFootnoteTools(addCategory(byId("tool-panel-items"), "Footnotes").body, editor, saved, savePreferencesNow);
  dockTools = setupPanel(byId("tool-panel-toggle"), byId("tool-panel"), refreshTools, docked.tools, saveDocked("tools"));
  setupLinks(editorElement);
  setupLinkCompletion(editorElement, editor);
  setupLineHint(editorElement, byId("paper"));
  setupInlineHtmlPen(editorElement, byId("paper"));
  setupCodeTools(editorElement, byId("paper"));
  setupFind(editorElement);
} catch (error) {
  showFatalError(editorElement, error, "Could not start the Markdown editor.");
}
