// The app API (src/preload.ts), notifications in the corner, and the few path helpers the shell needs
// (everything else about paths is done by the app: "join", "list-files", "allow-root").
import { icon } from "./icons";

declare global {
  interface Window {
    app: {
      invoke(channel: string, ...args: unknown[]): Promise<unknown>;
      on(channel: "command" | "open-paths" | "file-changed" | "terminal", listener: (value: unknown) => void): void;
    };
  }
}

/** Calls a handler of src/main.ts. */
export const invoke = <T = void>(channel: string, ...args: unknown[]) => window.app.invoke(channel, ...args) as Promise<T>;

/** An error's message, without the "Error invoking remote method 'x': Error:" Electron puts in front. */
export const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, "");

/** The file's name. */
export const basename = (file: string) => file.slice(Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\")) + 1);

/** The file's folder ("/" and "C:\" stay themselves). */
export function dirname(file: string): string {
  const index = Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"));
  return index <= 0 || file[index - 1] === ":" ? file.slice(0, index + 1) : file.slice(0, index);
}

/** Whether `file` is `root` or below it (Windows paths compare without case). */
export function isInside(root: string, file: string): boolean {
  const windows = file.includes("\\");
  const [base, target] = windows ? [root.toLowerCase(), file.toLowerCase()] : [root, file];
  const trimmed = base.replace(/[\\/]$/, "");
  return target === trimmed || target.startsWith(trimmed + (windows ? "\\" : "/"));
}

export const samePath = (a: string, b: string) => isInside(a, b) && isInside(b, a);

/** A message in the lower right corner; information goes away by itself, problems stay until closed. */
export function notify(kind: "info" | "warning" | "error", message: string): void {
  const container = document.getElementById("notifications")!;
  const toast = document.createElement("div");
  toast.className = `toast ${kind}`;
  toast.setAttribute("role", kind === "info" ? "status" : "alert");
  const text = document.createElement("span");
  text.textContent = message;
  const close = document.createElement("button");
  close.className = "icon-button";
  close.title = "Close";
  close.innerHTML = icon("close");
  close.addEventListener("click", () => toast.remove());
  toast.append(Object.assign(document.createElement("span"), { className: "toast-icon", innerHTML: icon(kind) }), text, close);
  container.append(toast);
  // Only five at a time.
  while (container.children.length > 5) { container.firstElementChild?.remove(); }
  if (kind === "info") { setTimeout(() => toast.remove(), 6000); }
}
