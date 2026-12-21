// The editor actions of the app's Tools section (src/shell/tools.ts): the app shows them, this page runs them.
import type { EditorAction, EditorContext } from "../actions/types";
import { icons } from "../icons";

/** One action as the app shows it: usable or not at the caret, its icon by name. */
export type ToolRow = {
  id: string;
  group: string;
  tool?: string;
  label: string;
  hint: string;
  icon: string;
  enabled: boolean;
  reason?: string;
};

/** The rows for the caret's current place, and `run` for a click on one of them. */
export function setupToolMenu(editor: EditorContext, actions: EditorAction[]) {
  const iconName = (markup: string) => Object.entries(icons).find(([, svg]) => svg === markup)?.[0] ?? "";
  const enabled = (action: EditorAction) => action.isEnabled?.(editor) ?? true;
  return {
    rows: (): ToolRow[] =>
      actions.map((action) => ({
        id: action.id,
        group: action.group,
        tool: action.tool,
        label: action.label,
        hint: action.hint,
        icon: iconName(action.icon),
        enabled: enabled(action),
        reason: enabled(action) ? undefined : action.disabledReason,
      })),
    run(id: string): void {
      const action = actions.find((candidate) => candidate.id === id);
      if (action && enabled(action)) action.run(editor);
    },
  };
}
