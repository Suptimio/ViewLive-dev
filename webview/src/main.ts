// Entry point: wires the modules together.
//   editor/   Markdown editing core (parser, rendering, selection, table/image previews)
//   actions/  editor actions offered in the app's Tools section (table, list sorting)
//   paper/    how the document looks: base + syntax CSS, render profiles, light/dark theme
//   ui/       the tools behind the app's Tools and Styles sections, the tools on the paper (ui.css)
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
import { onPreferencesChanged, readSavedPreferences, savePreferences } from "./host/preferences";
import { setupStyleMenu } from "./ui/style-menu";
import { getTheme, isThemeMode, setTheme } from "./paper/theme";
import { setupFootnoteTools } from "./ui/footnote-tools";
import { setupToolMenu } from "./ui/tool-menu";
import "./ui/ui.css";

const saved = readSavedPreferences();

// Theme, style choices and footnote rules are always saved together. The app changes theme and styles;
// this page changes the footnote rules (in the app's Tools section, see ui/footnote-tools.ts).
let footnoteTools: ReturnType<typeof setupFootnoteTools> | undefined;
// The saved footnote rules stay as they are until the editor's footnote tools are there.
const otherPreferences = () => ({ ...styleMenu.preferences(), ...(footnoteTools?.preferences() ?? { footnotes: saved.footnotes }) });
const savePreferencesNow = () => savePreferences({ theme: getTheme(), ...otherPreferences() });

const styleMenu = setupStyleMenu(saved);
// Without a saved choice the paper follows the system theme.
setTheme(isThemeMode(saved.theme) ? saved.theme : "system");

// All of it is global: the app or another tab changed something -> follow.
onPreferencesChanged((preferences) => {
  if (isThemeMode(preferences.theme)) setTheme(preferences.theme);
  styleMenu.apply(preferences);
  footnoteTools?.apply(preferences);
});

const exportPage = setupExporter(
  byId("paper"),
  (html) => postToHost({ type: "export", html }),
  (message) => postToHost({ type: "export-error", message }),
);

onHostMessage((message) => {
  if (message.type === "stylesheets") styleMenu.setExternalStylesheets(message.stylesheets);
  else if (message.type === "export-request") void exportPage();
});

const editorElement = byId("editor");
try {
  const editor = createEditor(editorElement, await createMarkdown());
  const tools = setupToolMenu(editor, [...listActions, insertTableAction]);
  /** The app's Tools section shows what can be used at the caret; sent when that changed. */
  let lastTools = "";
  const postTools = () => {
    if (!footnoteTools) return;
    const message = { type: "tools" as const, rows: tools.rows(), footnotes: footnoteTools.state() };
    const text = JSON.stringify(message);
    if (text === lastTools) return;
    lastTools = text;
    postToHost(message);
  };
  footnoteTools = setupFootnoteTools(editor, saved, savePreferencesNow, postTools);
  // The actions follow the caret (after the editor has handled its move).
  let frame = 0;
  document.addEventListener("selectionchange", () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(postTools);
  });
  onHostMessage((message) => {
    if (message.type === "tool") {
      tools.run(message.id);
      postTools();
    } else if (message.type === "footnotes") {
      footnoteTools?.handle(message.event);
    } else if (message.type === "document") {
      postTools();
    }
  });
  postTools();
  setupLinks(editorElement);
  setupLinkCompletion(editorElement, editor);
  setupLineHint(editorElement, byId("paper"));
  setupInlineHtmlPen(editorElement, byId("paper"));
  setupCodeTools(editorElement, byId("paper"));
  setupFind(editorElement);
} catch (error) {
  showFatalError(editorElement, error, "Could not start the Markdown editor.");
}
