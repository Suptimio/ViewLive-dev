// Markdown table helpers: insert a new table, add/remove rows and columns, align and sort.
import { icons } from "../icons";
import { compareText, type ListSortMode } from "./list";
import type { EditorAction } from "./types";

export type TableResizeAction = "column" | "row" | "remove-column" | "remove-row";
export type TableAlign = "left" | "center" | "right";

/** What the table buttons (editor/preview.ts) ask the editor to do with the table source. */
export type TableEdit =
  | { action: TableResizeAction }
  | { action: "align"; column: number; align: TableAlign }
  | { action: "sort"; column: number; mode: ListSortMode }
  /** `row`: 0 the header, 1 the first body row. */
  | { action: "sort-columns"; row: number; mode: ListSortMode };

/** Splits a table row into trimmed cells, respecting escaped pipes (`\|`). */
export function tableCells(line: string): string[] {
  const trimmed = line.trim();
  const content = trimmed.startsWith("|") ? trimmed.slice(1) : trimmed;
  const row = content.endsWith("|") ? content.slice(0, -1) : content;
  const cells: string[] = [];
  let start = 0;
  for (let index = 0; index < row.length; index++) {
    if (row[index] !== "|") continue;
    let backslashes = 0;
    for (let previous = index - 1; previous >= 0 && row[previous] === "\\"; previous--) {
      backslashes++;
    }
    if (backslashes % 2 !== 0) continue;
    cells.push(row.slice(start, index).trim());
    start = index + 1;
  }
  cells.push(row.slice(start).trim());
  return cells;
}

/** Returns the table source with a row/column added or removed. */
export function resizeTable(source: string, action: TableResizeAction): string {
  const trailingNewline = source.endsWith("\n");
  const lines = source.split("\n");
  if (trailingNewline) lines.pop();
  if (!lines.length) return source;
  if (action === "column" || action === "remove-column") {
    if (action === "remove-column" && tableCells(lines[0] ?? "").length <= 1) return source;
    for (const [index, line] of lines.entries()) {
      const cells = tableCells(line);
      if (action === "column") cells.push(index === 1 ? "---" : "");
      else cells.pop();
      lines[index] = `| ${cells.join(" | ")} |`;
    }
  } else if (action === "remove-row") {
    if (lines.length > 2) lines.pop();
  } else {
    const columns = tableCells(lines[0] ?? "").length;
    // Zero-width spaces keep the new empty row a valid, clickable table row.
    lines.push(`| ${Array.from({ length: columns }, () => "​").join(" | ")} |`);
  }
  return `${lines.join("\n")}${trailingNewline ? "\n" : ""}`;
}

/** Returns the table source with a column aligned or the rows or columns sorted, else resized. */
export function editTable(source: string, edit: TableEdit): string {
  if (edit.action !== "align" && edit.action !== "sort" && edit.action !== "sort-columns") return resizeTable(source, edit.action);
  const trailingNewline = source.endsWith("\n");
  const lines = source.split("\n");
  if (trailingNewline) lines.pop();
  if (lines.length < 2) return source;
  if (edit.action === "align") {
    // Only the delimiter row changes: ":---" left, ":---:" center, "---:" right.
    const cells = tableCells(lines[1] ?? "");
    const cell = cells[edit.column];
    if (cell === undefined) return source;
    const dashes = "-".repeat(Math.max(3, cell.replaceAll(":", "").length));
    cells[edit.column] =
      edit.align === "left" ? `:${dashes}` : edit.align === "center" ? `:${dashes}:` : `${dashes}:`;
    lines[1] = `| ${cells.join(" | ")} |`;
  } else if (edit.action === "sort-columns") {
    // Whole columns move, the delimiter row's alignment with them. The first column names the rows
    // and stays, as the header row does when rows are sorted.
    const keys = tableCells(lines[edit.row === 0 ? 0 : edit.row + 1] ?? "");
    const width = tableCells(lines[0] ?? "").length;
    const order = [0, ...Array.from({ length: width - 1 }, (_, index) => index + 1)
      .sort((a, b) => compareText(edit.mode, keys[a] ?? "", keys[b] ?? "") || a - b)];
    for (const [index, line] of lines.entries()) {
      const cells = tableCells(line);
      lines[index] = `| ${[...order.map((column) => cells[column] ?? ""), ...cells.slice(width)].join(" | ")} |`;
    }
  } else {
    // Whole lines move, so every row keeps its cells together. Stable: equal rows keep their order.
    const { column, mode } = edit;
    const rows = lines
      .slice(2)
      .map((line, index) => ({ line, index, key: tableCells(line)[column] ?? "" }))
      .sort((a, b) => compareText(mode, a.key, b.key) || a.index - b.index)
      .map(({ line }) => line);
    lines.splice(2, rows.length, ...rows);
  }
  return `${lines.join("\n")}${trailingNewline ? "\n" : ""}`;
}

/** Two columns, a header and one row. */
const emptyTable = "|  |  |\n| --- | --- |\n|  |  |";

/** Tool menu entry: inserts an empty table at the selection (or at the end), caret after it. */
export const insertTableAction: EditorAction = {
  id: "insert-table",
  group: "Tables",
  label: "Insert table",
  hint: "| A | B |",
  icon: icons.table,
  run(editor) {
    const source = editor.source();
    const selection = editor.selection();
    const start = selection ? Math.min(selection.anchor, selection.focus) : source.length;
    const end = selection ? Math.max(selection.anchor, selection.focus) : start;
    const before = source.slice(0, start);
    const after = source.slice(end);
    // Tables need blank lines around them to be parsed as tables.
    const prefix = before ? (before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n") : "";
    const suffix = after ? (after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n") : "\n";
    editor.replace(start, end, `${prefix}${emptyTable}${suffix}`, start + prefix.length + emptyTable.length);
  },
};
