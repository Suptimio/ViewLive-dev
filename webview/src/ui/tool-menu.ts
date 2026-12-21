// Content of the Tools panel: the editor actions in folding categories, usable or not depending on the caret.
import type { EditorAction, EditorContext } from "../actions/types";
import { icons } from "../icons";

/** Adds a folding category titled `name` to the Tools panel; returns its body and the note line in it. */
export function addCategory(root: HTMLElement, name: string): { body: HTMLElement; note: HTMLElement } {
  const details = document.createElement("details");
  details.className = "tool-category";
  const summary = document.createElement("summary");
  summary.innerHTML = icons.chevron;
  summary.append(name);
  // Why the category's actions can't be used right now.
  const note = document.createElement("p");
  const body = document.createElement("div");
  body.className = "tool-category-body";
  body.append(note);
  details.append(summary, body);
  root.append(details);
  return { body, note };
}

/**
 * Fills `root` with `actions`: one folding category per `action.group`, in the given order. Actions sharing
 * a `tool` are one row that opens them in a small menu next to it.
 * Returns `refresh`, to be called when the panel opens: while it is closed nothing follows the caret.
 */
export function setupToolMenu(root: HTMLElement, editor: EditorContext, actions: EditorAction[]): () => void {
  /** Every clickable row with the actions it stands for (a tool row: all of its menu's). */
  const rows: { actions: EditorAction[]; button: HTMLButtonElement; note: HTMLElement }[] = [];
  const categories = new Map<string, { body: HTMLElement; note: HTMLElement }>();
  const tools = new Map<string, HTMLElement>();

  /** A menu row: icon and label. */
  function row(icon: string, label: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "panel-row";
    button.innerHTML = icon;
    button.append(label);
    return button;
  }

  const enabled = (action: EditorAction) => action.isEnabled?.(editor) ?? true;

  for (const action of actions) {
    let category = categories.get(action.group);
    if (!category) {
      category = addCategory(root, action.group);
      categories.set(action.group, category);
    }

    const button = row(action.icon, action.label);
    button.dataset.action = action.id;
    button.title = action.hint;
    button.addEventListener("click", () => {
      if (!enabled(action)) return;
      action.run(editor);
      button.closest<HTMLElement>("[popover]")?.hidePopover();
      refresh();
    });

    if (!action.tool) {
      category.body.append(button);
      rows.push({ actions: [action], button, note: category.note });
      continue;
    }
    let menu = tools.get(action.tool);
    if (!menu) {
      menu = document.createElement("div");
      menu.className = "tool-flyout";
      menu.popover = "auto";
      menu.id = `tool-${action.id}`;
      const opener = row(action.icon, action.tool);
      opener.classList.add("tool-opener");
      opener.insertAdjacentHTML("beforeend", icons.chevron);
      opener.popoverTargetElement = menu;
      const opened = menu;
      opened.addEventListener("beforetoggle", (event) => {
        if (event.newState !== "open") return;
        if (opener.getAttribute("aria-disabled") === "true") return event.preventDefault();
        const box = opener.getBoundingClientRect();
        opened.style.left = `${box.right + 4}px`;
        opened.style.top = `${box.top - 4}px`;
      });
      // Measured once shown: no room on the right, then it opens to the left.
      opened.addEventListener("toggle", (event) => {
        if (event.newState !== "open") return;
        const box = opener.getBoundingClientRect();
        if (box.right + 4 + opened.offsetWidth > innerWidth - 8) opened.style.left = `${Math.max(8, box.left - 4 - opened.offsetWidth)}px`;
      });
      category.body.append(opener, menu);
      tools.set(action.tool, menu);
      rows.push({ actions: [], button: opener, note: category.note });
    }
    menu.append(button);
    rows.find((entry) => entry.button.popoverTargetElement === menu)?.actions.push(action);
    rows.push({ actions: [action], button, note: category.note });
  }

  /** Enables/disables rows for the current caret position. */
  function refresh(): void {
    for (const note of new Set(rows.map((entry) => entry.note))) note.textContent = "";
    for (const { actions: shown, button, note } of rows) {
      const usable = shown.some(enabled);
      button.setAttribute("aria-disabled", String(!usable));
      if (!usable) note.textContent = shown[0].disabledReason ?? "";
    }
  }

  // Keep the caret in the editor: pressing a menu button must not move focus/selection. Text fields
  // and dropdowns need the focus to be used.
  root.addEventListener("pointerdown", (event) => {
    if (!(event.target instanceof Element && event.target.closest('input:not([type="checkbox"]), select'))) event.preventDefault();
  });
  // The actions follow the caret (after the editor has handled its move).
  let frame = 0;
  document.addEventListener("selectionchange", () => {
    if (root.closest("[hidden]")) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refresh);
  });
  return refresh;
}
