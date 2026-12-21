// Contract between editor actions (table, list, ...) and the editor / tool menu.

/** Selection as source offsets: `anchor` where it started, `focus` where the caret is. */
export type EditorSelection = { anchor: number; focus: number };

/** The part of the editor an action may use: read the Markdown source and replace parts of it. */
export type EditorContext = {
  /** The whole Markdown source, as currently shown. */
  source(): string;
  /** Current selection, or the last one inside the editor (menus take focus away). */
  selection(): EditorSelection | null;
  /** Replaces source[start, end) and puts the caret at `caret` (default: after the text). */
  replace(start: number, end: number, text: string, caret?: number): void;
  /** Calls `listener` after each change made here (typing, pasting, actions), not after undo or outside changes. */
  onChange(listener: (previous: string) => void): void;
};

/** An entry of the tool menu (ui/tool-menu.ts). */
export type EditorAction = {
  id: string;
  /** Folding category the action is listed under, e.g. "Lists" or "Tables". */
  group: string;
  label: string;
  /** Actions with the same tool share one row that opens them in a small menu, e.g. "Sort list". */
  tool?: string;
  /** Tiny example of the result, shown as its tooltip. */
  hint: string;
  /** Inline SVG markup (24x24 viewBox, stroke = currentColor). */
  icon: string;
  /** Why the action is unavailable right now; shown instead of the hint. */
  disabledReason?: string;
  /** Whether the action can run at the caret; checked whenever the caret moves. Missing: always enabled. */
  isEnabled?(editor: EditorContext): boolean;
  /** Runs the action (a click on its menu button). */
  run(editor: EditorContext): void;
};
