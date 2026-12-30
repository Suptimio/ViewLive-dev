// Rendered content shown in place of its source: images, raw HTML, math, diagrams and tables (with
// their editing bars). A preview lives in the shadow root of the span that holds the source. The source
// stays in a hidden <slot> and shows while the caret is in it, so editing stays plain text editing.
import syntaxStyle from "../paper/syntax.css?inline";
import previewStyle from "./preview.css?inline";
import type { ListSortMode } from "../actions/list";
import type { TableAlign, TableEdit } from "../actions/table";
import { delays } from "../delays";
import { icons, type IconName } from "../icons";
import { mathStyle, renderMath } from "./math";
import { mermaidStyle, renderMermaid } from "./mermaid";
import { restoreSelection, sourceOffset } from "./selection";
import type { VNode } from "./vdom";

/** patch() of vdom.ts. */
type Patch = (parent: HTMLElement, children: VNode[]) => void;

/** What markdown.ts / math.ts attach to a VNode to be drawn instead of its text. */
export type Preview =
  | { kind: "image"; src: string; alt: string }
  | { kind: "html"; source: string }
  | { kind: "math"; tex: string; display: boolean }
  | { kind: "mermaid"; code: string }
  | {
    kind: "table";
    rows: VNode[];
    align: ("left" | "center" | "right")[];
    start: number;
    end: number;
  };

/** Span (or table cell) -> its content as JSON: an unchanged preview is not built again on re-render. */
const previews = new WeakMap<HTMLElement, string>();
/** A word this long (a URL, a compound) may break in a table that has to fill the paper. */
const longWord = /\S{20,}/;
/** Table -> its columns, alignment and rows as JSON: while they stay, only changed cells are drawn again. */
const tableShapes = new WeakMap<HTMLElement, string>();
/** Table -> what fits it into the paper width (replaced when the table is built again). */
const tableFits = new WeakMap<HTMLElement, { fit: () => void; resize: ResizeObserver }>();
/** Table whose alignment button was just clicked -> its column (focused again after re-render). */
const focusedAlign = new WeakMap<HTMLElement, number>();

/** Height of the bars above a table (.table-bar in preview.css). */
const tableBarHeight = 24;
const nextAlign: Record<TableAlign, TableAlign> = { left: "center", center: "right", right: "left" };
/** Sort orders offered for a column, by what its cells hold. */
const sortOrders = {
  number: [
    { mode: "numerical", label: "1 → 9" },
    { mode: "numerical-reverse", label: "9 → 1" },
  ],
  text: [
    { mode: "alphabetical", label: "A → Z" },
    { mode: "reverse", label: "Z → A" },
  ],
} as const;
/** A number cell: "42", "-3.5", "1,25", "99 %", "€ 12" (Markdown emphasis ignored). */
const numberCell = /^[-+]?[€$]?\s*[-+]?\d+(?:[.,]\d+)?\s*[%€$]?$/;

/**
 * Puts the caret into the preview's source, which then shows instead of the preview: at the end
 * of a formula ("$x$|"), at the start of everything else.
 */
function editSource(host: HTMLElement) {
  const editor = host.closest('[contenteditable="true"]');
  if (!(editor instanceof HTMLElement)) return;
  editor.focus();
  // The text of the closing "$" / "$$".
  const formulaEnd = host.dataset.preview === "math" ? host.lastChild?.lastChild : null;
  if (formulaEnd instanceof Text) {
    window.getSelection()?.setPosition(formulaEnd, formulaEnd.length);
    return;
  }
  // In a diagram the code, not the "```mermaid" line above it.
  const code = host.querySelector('[data-syntax="code_fence_content"]');
  window.getSelection()?.setPosition(code ?? host.firstChild ?? host, 0);
}

/**
 * A click on rendered HTML opens its source, like an image, unless it hits something interactive
 * in it (link, button, the edit pen, <summary>, form field) or the HTML is a <details> title.
 */
function keepsClick(event: Event, host: HTMLElement): boolean {
  if (host.closest('[data-syntax="details_label"]')) return true;
  for (const target of event.composedPath()) {
    if (target === host) return false;
    if (target instanceof Element && target.matches("a[href], button, summary, input, select, textarea, label, video, audio")) {
      return true;
    }
  }
  return false;
}

/** Shows the Markdown markers and preview sources in `cell` while it is edited, like on the active line. */
function revealCell(cell: HTMLElement, active: boolean): void {
  for (const element of cell.querySelectorAll('[data-syntax="marker"], [data-preview]')) {
    element.toggleAttribute("data-active", active);
  }
}

/** Draws `children` in `cell`. The cell being typed in keeps its caret and the spaces around its text. */
function fillCell(root: ShadowRoot, cell: HTMLElement, children: VNode[], patch: Patch): void {
  const focused = root.activeElement === cell;
  const typed = plainText(cell);
  // Chromium only tells the caret inside a shadow root through the root itself.
  const selection = focused ? (root as ShadowRoot & { getSelection(): Selection | null }).getSelection() : null;
  let caret: number | undefined;
  if (selection?.focusNode && cell.contains(selection.focusNode)) {
    const offset = sourceOffset(cell, selection.focusNode, selection.focusOffset);
    caret = escapePipes((cell.textContent ?? "").slice(0, offset)).length;
  }
  // Emptied first: the browser's own editing can leave styled elements behind.
  cell.replaceChildren();
  patch(cell, children);
  trimCellPadding(cell);
  if (!focused) return;
  if (typed.trim() === plainText(cell)) {
    const text = typed.trimStart();
    cell.prepend(typed.slice(0, typed.length - text.length));
    cell.append(text.slice(text.trimEnd().length));
  }
  revealCell(cell, true);
  if (caret !== undefined) restoreSelection(cell, { anchor: caret, focus: caret });
}

/** Writes the source range of every cell of the table in `root` and draws the cells that changed. */
function updateCells(root: ShadowRoot, rows: VNode[], patch: Patch): void {
  const cells = root.querySelectorAll<HTMLElement>("th, td");
  let index = 0;
  for (const row of rows) {
    if (typeof row === "string" || (row.type !== "pipe_table_header" && row.type !== "pipe_table_row")) continue;
    for (const cell of row.children) {
      if (typeof cell === "string" || cell.type !== "pipe_table_cell") continue;
      const td = cells[index++];
      if (!td || !cell.sourceRange) continue;
      td.dataset.sourceStart = String(cell.sourceRange.start);
      td.dataset.sourceEnd = String(cell.sourceRange.end);
      const key = JSON.stringify(cell.children);
      if (previews.get(td) === key) continue;
      previews.set(td, key);
      fillCell(root, td, cell.children, patch);
    }
  }
}

/**
 * Shows `preview` on `host` (vdom.ts calls this for every span), or removes an old one when
 * `preview` is undefined. `patch` renders the Markdown inside table cells.
 */
export function patchPreview(
  host: HTMLElement,
  preview: Preview | undefined,
  patch: Patch,
) {
  if (!preview) {
    if (!previews.has(host)) return;
    host.shadowRoot?.replaceChildren(document.createElement("slot"));
    host.removeAttribute("data-preview");
    delete host.dataset.sourceStart;
    delete host.dataset.sourceEnd;
    previews.delete(host);
    tableShapes.delete(host);
    return;
  }
  // Without the source offsets: typing above a table moves it, but doesn't change it.
  const key = JSON.stringify(preview, (name, value: unknown) =>
    preview.kind === "table" && (name === "sourceRange" || name === "start" || name === "end") ? undefined : value,
  );
  host.dataset.preview = preview.kind;
  if (preview.kind === "table") {
    host.dataset.sourceStart = String(preview.start);
    host.dataset.sourceEnd = String(preview.end);
  } else {
    delete host.dataset.sourceStart;
    delete host.dataset.sourceEnd;
  }
  const shape =
    preview.kind === "table"
      ? JSON.stringify([preview.align, preview.rows.map((row) => typeof row !== "string" && row.children.length)])
      : "";
  const unchanged = previews.get(host) === key;
  if (preview.kind === "table" && host.shadowRoot && tableShapes.get(host) === shape) {
    updateCells(host.shadowRoot, preview.rows, patch);
    if (!unchanged) tableFits.get(host)?.fit();
    previews.set(host, key);
    return;
  }
  if (unchanged) return;
  tableShapes.set(host, shape);
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  if (!host.shadowRoot?.childNodes.length) {
    // On mousedown, not click: the browser's own caret placement (and the re-render it causes)
    // can move things between press and release, and then no click event fires at all.
    host.addEventListener("mousedown", (event) => {
      if (
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        !host.hasAttribute("data-preview") ||
        host.dataset.preview === "table" ||
        (host.dataset.preview === "html" && keepsClick(event, host)) ||
        host.hasAttribute("data-active")
      )
        return;
      event.preventDefault();
      editSource(host);
    });
    // Input inside the preview (table cells) is not the editor's: it must not reach its handlers.
    for (const type of ["beforeinput", "input", "keydown", "paste", "compositionend", "drop"]) {
      root.addEventListener(type, (event) => {
        // Shortcuts (save, undo, command palette ...) are VS Code's, as in the text. Not Ctrl+A: the
        // editor would select the whole document.
        if (
          event instanceof KeyboardEvent &&
          (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.key)) &&
          event.key.toLowerCase() !== "a"
        )
          return;
        if (event.target instanceof Node && root.contains(event.target)) event.stopPropagation();
      });
    }
  }
  previews.set(host, key);
  const style = document.createElement("style");
  const ownStyle = preview.kind === "math" ? mathStyle : preview.kind === "mermaid" ? mermaidStyle : "";
  style.textContent = syntaxStyle + previewStyle + ownStyle;
  const source = document.createElement("span");
  source.className = "source";
  source.append(document.createElement("slot"));
  const output = document.createElement("span");
  output.className = "preview";
  output.contentEditable = "false";
  let decoration = output;
  if (preview.kind === "html") {
    // Own shadow root: the HTML's elements and styles stay apart from the paper's.
    const html = document.createElement("span");
    // Parsed in a <template> first (nothing loads there), so relative "src" / "poster" can point to
    // the document's folder, not to the webview's own files (the page's <base>).
    const template = document.createElement("template");
    template.innerHTML = preview.source;
    const base = document.documentElement.dataset.documentBase ?? document.baseURI;
    for (const element of template.content.querySelectorAll("[src], [poster]")) {
      for (const name of ["src", "poster"]) {
        const value = element.getAttribute(name);
        if (value !== null && URL.canParse(value, base)) element.setAttribute(name, new URL(value, base).href);
      }
    }
    // Images and videos never wider than the paper (like on GitHub).
    const fit = document.createElement("style");
    fit.textContent = "img, video { max-width: 100%; }";
    html.attachShadow({ mode: "open" }).append(fit, template.content);
    output.append(html);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "edit-html";
    edit.setAttribute("aria-label", "Edit HTML");
    edit.title = "Edit HTML";
    edit.innerHTML = icons.edit;
    edit.addEventListener("click", (event) => {
      event.stopPropagation();
      editSource(host);
    });
    decoration = document.createElement("span");
    decoration.className = "html-preview";
    decoration.append(output, edit);
  } else if (preview.kind === "math") {
    output.classList.toggle("math-display", preview.display);
    renderMath(output, preview.tex, preview.display);
  } else if (preview.kind === "mermaid") {
    renderMermaid(host, output, preview.code);
  } else if (preview.kind === "image") {
    // Relative to the document's folder; only web images and files the webview may load.
    const baseUri = document.documentElement.dataset.documentBase ?? document.baseURI;
    const base = new URL(baseUri);
    const url = URL.canParse(preview.src, base) ? new URL(preview.src, base) : null;
    if (
      url &&
      (url.protocol === "https:" ||
        url.protocol === "http:" ||
        (url.protocol === base.protocol && url.host === base.host))
    ) {
      const image = document.createElement("img");
      image.alt = preview.alt;
      image.referrerPolicy = "no-referrer";
      image.src = url.href;
      image.addEventListener("error", () => {
        const missing = document.createElement("span");
        missing.className = "image-missing";
        missing.innerHTML = icons["image-missing"];
        missing.append(`Could not load image: ${preview.src}`);
        image.replaceWith(missing);
      });
      output.append(image);
    } else {
      output.textContent = "Image URLs must use HTTP or HTTPS.";
    }
  } else {
    // Table: cells are edited in place; their input goes to the editor as "table-cell-input"
    // events, the +/- buttons, alignment and sorting as "table-resize" (editor.ts).
    const wrapper = document.createElement("span");
    wrapper.className = "table-wrapper";
    const table = document.createElement("table");
    for (const row of preview.rows) {
      if (
        typeof row === "string" ||
        (row.type !== "pipe_table_header" && row.type !== "pipe_table_row")
      )
        continue;
      const tr = document.createElement("tr");
      let index = 0;
      for (const cell of row.children) {
        if (typeof cell === "string" || cell.type !== "pipe_table_cell") continue;
        const td = document.createElement(row.type === "pipe_table_header" ? "th" : "td");
        td.style.textAlign = preview.align[index++] ?? "left";
        td.contentEditable = "true";
        td.spellcheck = false;
        td.addEventListener("focus", () => {
          revealCell(td, true);
          host.dispatchEvent(new CustomEvent("table-cell-focus", { bubbles: true, composed: true }));
        });
        td.addEventListener("blur", (event) => {
          revealCell(td, false);
          if (event.relatedTarget instanceof Node && table.contains(event.relatedTarget)) return;
          host.dispatchEvent(new CustomEvent("table-cell-blur", { bubbles: true, composed: true }));
        });
        const sendInput = () => {
          const start = Number(td.dataset.sourceStart);
          const end = Number(td.dataset.sourceEnd);
          host.dispatchEvent(
            new CustomEvent("table-cell-input", {
              bubbles: true,
              composed: true,
              detail: { start, end, text: plainText(td) },
            }),
          );
        };
        // While an accent or an IME word is being composed the cell must not be drawn again.
        td.addEventListener("input", (event) => {
          if (!(event instanceof InputEvent && event.isComposing)) sendInput();
        });
        td.addEventListener("compositionend", sendInput);
        td.addEventListener("beforeinput", (event) => {
          if (event.inputType === "insertParagraph" || event.inputType === "insertLineBreak") {
            event.preventDefault();
          }
        });
        td.addEventListener("keydown", (event) => {
          if (event.key !== "Tab" && event.key !== "Enter") return;
          event.preventDefault();
          const cells = [...table.querySelectorAll<HTMLElement>("th, td")];
          const current = cells.indexOf(td);
          const next = cells[current + (event.shiftKey ? -1 : 1)];
          next?.focus();
        });
        tr.append(td);
      }
      table.append(tr);
    }
    const headerCells = [...(table.rows[0]?.cells ?? [])];
    // Asks the editor to change the table's source.
    const edit = (detail: TableEdit) =>
      host.dispatchEvent(new CustomEvent("table-resize", { bubbles: true, composed: true, detail }));

    // A bar beside the table; `name` is its CSS class.
    const tableBar = (name: string) => {
      const bar = document.createElement("span");
      bar.className = `table-bar ${name}`;
      wrapper.append(bar);
      return bar;
    };
    const barButton = (icon: IconName, label: string, onClick: () => void) => {
      const button = document.createElement("button");
      button.type = "button";
      button.title = label;
      button.setAttribute("aria-label", label);
      button.innerHTML = icons[icon];
      button.addEventListener("click", onClick);
      return button;
    };
    tableBar("table-column-bar").append(
      barButton("add", "Add column", () => edit({ action: "column" })),
      barButton("remove", "Remove column", () => edit({ action: "remove-column" })),
    );
    tableBar("table-row-bar").append(
      barButton("add", "Add row", () => edit({ action: "row" })),
      barButton("remove", "Remove row", () => edit({ action: "remove-row" })),
    );

    // Above the table, one toggle per column: left -> center -> right. One bar per band of
    // columns (a table too wide for the paper continues below, see fitTable).
    const alignBars: HTMLElement[] = [];
    // One more (empty) alignment bar.
    const alignBar = () => {
      const bar = tableBar("table-align-bar");
      alignBars.push(bar);
      return bar;
    };
    const firstAlignBar = alignBar();
    const alignButtons = headerCells.map((_, column) => {
      const align = preview.align[column] ?? "left";
      const button = barButton(`align-${align}`, `Column alignment: ${align} (click to change)`, () => {
        // The edit re-renders the table: the new button of this column takes the focus back.
        focusedAlign.set(host, column);
        edit({ action: "align", column, align: nextAlign[align] });
      });
      const label = document.createElement("span");
      label.textContent = align;
      button.append(label);
      firstAlignBar.append(button);
      return button;
    });

    // Left of the table, as high as it: sort the rows by a column or the columns by a row.
    const sortToggle = barButton("sort-az", "Sort rows or columns", () => setSortMenu(sortMenu.hidden === true));
    sortToggle.setAttribute("aria-expanded", "false");
    tableBar("table-sort-bar").append(sortToggle);
    // One menu with everything in view: "Sort [rows ▾] by [column ▾] [order ▾] [Sort]". The orders
    // offered follow the content of that column or row (numbers: ascending/descending, text: A-Z/Z-A).
    const sortMenu = document.createElement("span");
    sortMenu.className = "table-sort-menu";
    sortMenu.hidden = true;
    // "number" when every filled cell that is sorted by holds a number, else "text": the body cells of
    // a column, the cells of a row but the first (that column stays).
    const sortedCells = (key: number) =>
      byColumns() ? [...table.rows[key].cells].slice(1) : [...table.rows].slice(1).map((row) => row.cells[key]);
    const keyKind = (key: number) => {
      const values = sortedCells(key)
        .map((cell) => (cell ? plainText(cell) : "").replace(/[\u200B*_`~]/g, "").trim())
        .filter(Boolean);
      return values.length && values.every((value) => numberCell.test(value)) ? "number" : "text";
    };
    /** A native <select> with a "▾" drawn next to it (CSS), so it reads as clickable. */
    const dropdown = (label: string) => {
      const frame = document.createElement("span");
      frame.className = "table-sort-select";
      const select = document.createElement("select");
      select.setAttribute("aria-label", label);
      frame.append(select);
      return { frame, select };
    };
    const title = document.createElement("span");
    title.className = "table-sort-title";
    title.textContent = "Sort";
    const axisChoice = dropdown("Rows or columns");
    axisChoice.select.append(new Option("rows", "rows"), new Option("columns", "columns"));
    const byColumns = () => axisChoice.select.value === "columns";
    const by = document.createElement("span");
    by.className = "table-sort-title";
    by.textContent = "by";
    const keyChoice = dropdown("Column");
    const orderChoice = dropdown("Order");
    // The columns (by their header) to sort the rows by, or the rows (by their first cell) to sort the columns by.
    const fillKeys = (keep: number) => {
      const keys = byColumns()
        ? [...table.rows].map((row, index) => (row.cells[0] ? plainText(row.cells[0]).trim() : "") || `row ${index + 1}`)
        : headerCells.map((cell, index) => plainText(cell).trim() || `column ${index + 1}`);
      keyChoice.select.setAttribute("aria-label", byColumns() ? "Row" : "Column");
      keyChoice.select.replaceChildren(...keys.map((label, index) => new Option(label, String(index))));
      keyChoice.select.selectedIndex = Math.min(keep, keys.length - 1);
      fillOrders();
    };
    axisChoice.select.addEventListener("change", () => fillKeys(0));
    // Offers the orders that fit the chosen column.
    const fillOrders = () => {
      // Keep the direction (first = ascending, second = descending) when the column changes.
      const direction = Math.max(0, orderChoice.select.selectedIndex);
      const kind = keyKind(Number(keyChoice.select.value));
      orderChoice.select.replaceChildren(...sortOrders[kind].map(({ mode, label }) => new Option(label, mode)));
      orderChoice.select.selectedIndex = direction;
    };
    keyChoice.select.addEventListener("change", fillOrders);
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "table-sort-apply";
    apply.textContent = "Sort";
    // Sorts by the chosen column or row and order; the menu closes.
    const sortNow = () => {
      const key = Number(keyChoice.select.value);
      const mode = orderChoice.select.value as ListSortMode;
      setSortMenu(false);
      edit(byColumns() ? { action: "sort-columns", row: key, mode } : { action: "sort", column: key, mode });
    };
    apply.addEventListener("click", sortNow);
    sortMenu.append(title, axisChoice.frame, by, keyChoice.frame, orderChoice.frame, apply);
    // Opens the sort menu (filled, column/row field focused) or closes it.
    const setSortMenu = (open: boolean) => {
      sortMenu.hidden = !open;
      sortToggle.setAttribute("aria-expanded", String(open));
      if (open) {
        fillKeys(Math.max(0, keyChoice.select.selectedIndex));
        keyChoice.select.focus({ preventScroll: true });
      }
    };
    sortMenu.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target instanceof HTMLSelectElement) {
        sortNow();
      } else if (event.key === "Escape") {
        setSortMenu(false);
        sortToggle.focus();
      } else {
        return;
      }
      event.preventDefault();
    });

    // The bars float in the gaps around the table (nothing moves); sized once laid out (also after
    // an edit re-renders the table under the pointer) and again when the pointer comes.
    // Puts one alignment bar over each band of header cells.
    const layoutBars = () => {
      const box = wrapper.getBoundingClientRect();
      // Header cells side by side form a band: one bar over each band, one segment per column.
      const bands: number[][] = [];
      let bandTop: number | undefined;
      for (const [column, cell] of headerCells.entries()) {
        const top = Math.round(cell.getBoundingClientRect().top);
        if (top !== bandTop) bands.push([]);
        bandTop = top;
        bands.at(-1)?.push(column);
      }
      while (alignBars.length < bands.length) alignBar();
      for (const bar of alignBars.splice(Math.max(1, bands.length))) bar.remove();
      for (const [band, columns] of bands.entries()) {
        const bar = alignBars[band];
        const first = headerCells[columns[0]].getBoundingClientRect();
        const last = headerCells[columns.at(-1) ?? 0].getBoundingClientRect();
        bar.style.left = `${first.left - box.left}px`;
        bar.style.width = `${last.right - first.left}px`;
        // The first above the table, the others in the gap left for them (fitTable).
        bar.style.top = `${first.top - box.top - tableBarHeight - 4}px`;
        for (const column of columns) {
          const cell = headerCells[column].getBoundingClientRect();
          const button = alignButtons[column];
          bar.append(button);
          // Segments are placed inside the bar's border: without it they sit 1px off the columns.
          button.style.left = `${cell.left - first.left - bar.clientLeft}px`;
          button.style.width = `${cell.width}px`;
        }
      }
    };
    // Never wider than the paper. Step by step, each only while it still doesn't fit:
    // fill the paper's width (cells wrap their text, very long words like URLs may break) ->
    // continue the table below with the columns that don't fit (bands, laid out by a CSS grid).
    const fitTable = () => {
      // The paper's width minus the wrapper's padding (8px on each side).
      const available = output.clientWidth - 16;
      // The table's current width (each step below changes it).
      const width = () => table.getBoundingClientRect().width;
      const rows = [...table.rows];
      wrapper.classList.remove("is-fill", "is-banded");
      table.style.gridTemplateColumns = "";
      for (const cell of table.querySelectorAll<HTMLElement>("th, td")) {
        cell.style.gridArea = "";
        cell.style.marginTop = "";
      }
      if (available > 0 && width() > available) {
        wrapper.classList.add("is-fill");
        for (const cell of table.querySelectorAll<HTMLElement>("th, td")) {
          cell.classList.toggle("has-long-word", longWord.test(cell.textContent ?? ""));
        }
      }
      if (available > 0 && width() > available) {
        // Each column at its narrowest now. As many columns per band as fit: the bands share
        // the grid's columns, so a grid column is as wide as its widest cell in any band.
        const widths = headerCells.map((cell) => cell.getBoundingClientRect().width);
        // Width of the grid with `perBand` columns per band.
        const gridWidth = (perBand: number) =>
          Array.from({ length: perBand }, (_, column) =>
            Math.max(...widths.filter((_, index) => index % perBand === column)),
          ).reduce((sum, value) => sum + value, 0);
        let perBand = widths.length;
        while (perBand > 1 && gridWidth(perBand) > available) perBand--;
        wrapper.classList.add("is-banded");
        table.style.gridTemplateColumns = `repeat(${perBand}, auto)`;
        // Room for the alignment bar between the bands (layoutBars).
        const gap = `${tableBarHeight + 8}px`;
        for (const [rowIndex, row] of rows.entries()) {
          for (const [column, cell] of [...row.cells].entries()) {
            const band = Math.floor(column / perBand);
            cell.style.gridArea = `${band * rows.length + rowIndex + 1} / ${(column % perBand) + 1}`;
            if (band > 0 && rowIndex === 0) cell.style.marginTop = gap;
          }
        }
      }
      layoutBars();
    };
    tableFits.get(host)?.resize.disconnect();
    const resize = new ResizeObserver(fitTable);
    resize.observe(output);
    tableFits.set(host, { fit: fitTable, resize });
    requestAnimationFrame(() => {
      fitTable();
      const column = focusedAlign.get(host);
      focusedAlign.delete(host);
      if (column !== undefined) alignButtons[column]?.focus({ preventScroll: true });
    });
    // Leaving keeps the bars and the menu a moment ("is-lingering"), then all close together.
    // A dropdown's list lies outside the table: while a menu field has the focus, nothing closes.
    let closeTimer: number | undefined;
    // Closes the bars and the sort menu right away.
    const closeAll = () => {
      window.clearTimeout(closeTimer);
      wrapper.classList.remove("is-lingering");
      setSortMenu(false);
    };
    wrapper.addEventListener("pointerenter", () => {
      window.clearTimeout(closeTimer);
      wrapper.classList.remove("is-lingering");
      layoutBars();
    });
    const closeLater = () => {
      window.clearTimeout(closeTimer);
      wrapper.classList.add("is-lingering");
      closeTimer = window.setTimeout(() => {
        if (!wrapper.matches(":hover") && !sortMenu.matches(":focus-within")) closeAll();
      }, delays.tableBarsClose);
    };
    wrapper.addEventListener("pointerleave", closeLater);
    // Re-rendered by a click on a bar: the new bars are there at once, not faded in again.
    if (root.querySelector(".table-wrapper:is(:hover, .is-lingering)")) closeLater();
    sortMenu.addEventListener("focusout", (event) => {
      if (event.relatedTarget instanceof Node && sortMenu.contains(event.relatedTarget)) return;
      if (!wrapper.matches(":hover")) closeAll();
    });

    wrapper.append(table, sortMenu);
    output.append(wrapper);
  }
  root.replaceChildren(style, source, decoration);
  if (preview.kind === "table") updateCells(root, preview.rows, patch);
}

/**
 * The cell source range includes the Markdown padding (`| alpha |` -> " alpha ").
 * Showing those spaces puts invisible positions in front of / behind the text, so
 * End, clicks after the text and double-clicks land the caret on a space.
 * Input is trimmed and re-padded in editor.ts, so dropping them here is lossless.
 */
function trimCellPadding(cell: HTMLElement): void {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text) texts.push(node);
  }
  for (const text of texts) {
    text.data = text.data.replace(/^[ \t]+/, "");
    if (text.data) break;
  }
  for (const text of texts.reverse()) {
    text.data = text.data.replace(/[ \t]+$/, "");
    if (text.data) break;
  }
}

/** `text` with its pipes escaped; those that already are ("\|") stay as they are. */
function escapePipes(text: string): string {
  return text.replace(/(?<!\\)\|/g, "\\|");
}

/** A cell's text including its Markdown markers, on one line, as it stands in the table's source. */
function plainText(root: Node): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let text = "";
  // Markers ("**", "[", "](url)") are part of the cell's Markdown: dropping them loses formatting.
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    text += node.textContent ?? "";
  }
  return escapePipes(text.replaceAll("\n", " "));
}
