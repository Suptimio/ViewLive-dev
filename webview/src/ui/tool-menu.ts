// Content of the Tools panel: the editor actions, grouped, usable or not depending on the caret.
import type { EditorAction, EditorContext } from "../actions/types";

/**
 * Fills `root` with `actions`, grouped by `action.group` in the given order.
 * Returns `refresh`, to be called when the panel opens: while it is closed nothing follows the caret.
 */
export function setupToolMenu(root: HTMLElement, editor: EditorContext, actions: EditorAction[]): () => void {
  const entries: { action: EditorAction; button: HTMLButtonElement; note: HTMLElement }[] = [];
  const groups = new Map<string, { element: HTMLElement; note: HTMLElement }>();
  for (const action of actions) {
    let group = groups.get(action.group);
    if (!group) {
      const element = document.createElement("section");
      element.className = "panel-group";
      const title = document.createElement("h3");
      title.textContent = action.group;
      // Why the group's actions can't be used right now.
      const note = document.createElement("p");
      element.append(title, note);
      root.append(element);
      group = { element, note };
      groups.set(action.group, group);
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "panel-row";
    button.dataset.action = action.id;
    button.title = action.hint;
    button.innerHTML = action.icon;
    button.append(action.label);
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      action.run(editor);
      refresh();
    });
    group.element.append(button);
    entries.push({ action, button, note: group.note });
  }

  /** Enables/disables actions for the current caret position. */
  function refresh(): void {
    for (const { action, button, note } of entries) {
      const enabled = action.isEnabled?.(editor) ?? true;
      button.setAttribute("aria-disabled", String(!enabled));
      note.textContent = enabled ? "" : (action.disabledReason ?? "");
    }
  }

  // Keep the caret in the editor: pressing a menu button must not move focus/selection.
  root.addEventListener("pointerdown", (event) => event.preventDefault());
  // The actions follow the caret (after the editor has handled its move).
  let frame = 0;
  document.addEventListener("selectionchange", () => {
    if (root.closest("[hidden]")) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refresh);
  });
  return refresh;
}
