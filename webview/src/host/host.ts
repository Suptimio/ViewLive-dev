// Messaging with the app window (src/shell/), which shows this page in an iframe, one per open file.
import type { PageSettings, Preferences } from "./preferences";
import type { FootnoteEvent, FootnoteState } from "../ui/footnote-tools";
import type { ToolRow } from "../ui/tool-menu";

/** A custom stylesheet file (Settings → Custom stylesheets). */
export type Stylesheet = { name: string; text: string };

/** Messages from the app. */
export type HostMessage =
  | { type: "document"; text: string; baseUri: string; version: number }
  | { type: "stylesheets"; stylesheets: Stylesheet[] }
  | { type: "preferences"; preferences: Preferences }
  | { type: "markdown-file"; id: number; text?: string; baseUri?: string; error?: string }
  | { type: "files"; files: string[] }
  | { type: "page-settings"; settings: PageSettings }
  | { type: "find"; query: string; caseSensitive: boolean; step: -1 | 0 | 1 }
  | { type: "find-close" }
  | { type: "shown" }
  | { type: "tool"; id: string }
  | { type: "footnotes"; event: FootnoteEvent }
  | { type: "export-request" };

/** The new document text; `previousText` is what it was based on (the host checks it). */
export type EditMessage = { type: "edit"; previousText: string; text: string };

/** Messages to the app (mirrored as `EditorMessage` in src/shell/editors.ts). */
export type ExtensionMessage =
  | EditMessage
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "export"; html: string }
  | { type: "export-error"; message: string }
  | { type: "preferences"; preferences: Preferences }
  | { type: "open-link"; href: string }
  | { type: "read-markdown"; id: number; href: string }
  | { type: "list-files" }
  | { type: "page-settings"; settings: PageSettings }
  | { type: "find-result"; index: number; count: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "shortcut"; key: string; shift: boolean; alt: boolean }
  | { type: "focus" }
  | { type: "tools"; rows: ToolRow[]; footnotes: FootnoteState };

/** The app window's origin (served by src/main.ts); messages are sent to and accepted from it only. */
const appOrigin = "viewlive://shell";

let panelState: Preferences | undefined;

/** Sends a message to the app. */
export function postToHost(message: ExtensionMessage): void {
  window.parent.postMessage(message, appOrigin);
}

/** Per-panel state, kept while the tab is open. Global state lives in the app. */
export function getPanelState(): Preferences | undefined {
  return panelState;
}

/** Replaces this panel's state. */
export function setPanelState(state: Preferences): void {
  panelState = state;
}

/** Calls `listener` for every message from the app. */
export function onHostMessage(listener: (message: HostMessage) => void): void {
  window.addEventListener("message", (event: MessageEvent<HostMessage>) => {
    if (event.origin === appOrigin && typeof event.data === "object" && event.data !== null) listener(event.data);
  });
}

/** The app's shortcuts (Ctrl + these keys, src/shell/shell.ts `shortcut`): the app acts on them, not this page. */
const appKeys = new Set(["s", "n", "o", "w", "f", "b", "e", "g", "q", ",", "\\", "pageup", "pagedown"]);

// With two editor groups side by side, the app marks the one the focus went to.
window.addEventListener("focus", () => postToHost({ type: "focus" }));

window.addEventListener(
  "keydown",
  (event) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (appKeys.has(key)) {
      event.preventDefault();
      postToHost({ type: "shortcut", key, shift: event.shiftKey, alt: event.altKey });
      return;
    }
    // Undo and redo belong to the app: its history of the file (the browser's own can't follow the
    // re-rendered text). Text fields, like the custom CSS editor, keep their own.
    const redo = key === "y" || (key === "z" && event.shiftKey);
    if ((key !== "z" && !redo) || event.altKey) return;
    const target = event.composedPath()[0];
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return;
    event.preventDefault();
    postToHost({ type: redo ? "redo" : "undo" });
  },
  true,
);

/** Reports a fatal editor error to the host and replaces the editor with a notice. */
export function showFatalError(editor: HTMLElement, error: unknown, context: string): void {
  editor.contentEditable = "false";
  editor.setAttribute("aria-readonly", "true");
  console.error(context, error);
  const detail = error instanceof Error ? error.message : String(error);
  postToHost({ type: "error", message: detail });
  const notice = document.createElement("div");
  notice.className = "editor-error";
  notice.setAttribute("role", "alert");
  notice.textContent = `ViewLive could not render this Markdown file: ${detail}`;
  editor.replaceChildren(notice);
}
