// Messaging with the extension host (src/extension.ts). The VS Code API may only be acquired once.
import type { PageSettings, Preferences } from "./preferences";

/** A custom stylesheet file (setting `viewlive.customStylesheets`). */
export type Stylesheet = { name: string; text: string };

/** Messages from the extension. */
export type HostMessage =
  | { type: "document"; text: string; baseUri: string; version: number }
  | { type: "stylesheets"; stylesheets: Stylesheet[] }
  | { type: "preferences"; preferences: Preferences }
  | { type: "markdown-file"; id: number; text?: string; baseUri?: string; error?: string }
  | { type: "files"; files: string[] }
  | { type: "page-settings"; settings: PageSettings }
  | { type: "shown" };

/** The new document text; `previousText` is what it was based on (the host checks it). */
export type EditMessage = { type: "edit"; previousText: string; text: string };

/** Messages to the extension (mirrored as `WebviewMessage` in src/extension.ts). */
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
  | { type: "page-settings"; settings: PageSettings };

/** Provided by VS Code inside the webview. */
declare function acquireVsCodeApi(): {
  postMessage(message: ExtensionMessage): void;
  getState(): Preferences | undefined;
  setState(state: Preferences): void;
};

const api = acquireVsCodeApi();

/** Sends a message to the extension. */
export function postToHost(message: ExtensionMessage): void {
  api.postMessage(message);
}

/** Per-panel state; survives reloads of this panel only. Global state lives in the extension. */
export function getPanelState(): Preferences | undefined {
  return api.getState();
}

/** Replaces this panel's state. */
export function setPanelState(state: Preferences): void {
  api.setState(state);
}

/** Calls `listener` for every message from the extension. */
export function onHostMessage(listener: (message: HostMessage) => void): void {
  window.addEventListener("message", (event: MessageEvent<HostMessage>) => {
    if (typeof event.data === "object" && event.data !== null) listener(event.data);
  });
}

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
