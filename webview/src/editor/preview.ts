// Rendered content shown in place of its source: images, raw HTML, math, diagrams and tables (with
// their editing bars). A preview lives in the shadow root of the span that holds the source. The source
// stays in a hidden <slot> and shows while the caret is in it, so editing stays plain text editing.
import syntaxStyle from "../paper/syntax.css?inline";
import previewStyle from "./preview.css?inline";
import type { ListSortMode } from "../actions/list";
import type { TableAlign, TableEdit } from "../actions/table";
import { delays } from "../delays";
import { icons } from "../icons";
import { mathStyle, renderMath } from "./math";
import { mermaidStyle, renderMermaid } from "./mermaid";
import type { VNode } from "./vdom";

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

/** Span -> its preview as JSON: an unchanged preview is not built again on re-render. */
const previews = new WeakMap<HTMLElement, string>();
/** A word this long (a URL, a compound) may break in a table that has to fill the paper. */
const longWord = /\S{20,}/;
/** Table -> the observer fitting it into the paper width (replaced when the table re-renders). */
const tableFits = new WeakMap<HTMLElement, ResizeObserver>();
/** Table whose alignment button was just clicked -> its column (focused again after re-render). */
const focusedAlign = new WeakMap<HTMLElement, number>();

const alignLabels: Record<TableAlign, string> = { left: "⇤ left", center: "↔ center", right: "right ⇥" };
const nextAlign: Record<TableAlign, TableAlign> = { left: "center", center: "right", right: "left" };
/** Sort orders offered for a column, by what its cells hold. */
const sortOrders = {
  number: [
    { mode: "numerical", label: "ascending 1 → 9" },
    { mode: "numerical-reverse", label: "descending 9 → 1" },
  ],
  text: [
    { mode: "alphabetical", label: "A → Z" },
    { mode: "reverse", label: "Z → A" },
  ],
} as const;
/** A number cell: "42", "-3.5", "1,25", "99 %", "€ 12" (Markdown emphasis ignored). */
const numberCell = /^[-+]?[€$]?\s*[-+]?\d+(?:[.,]\d+)?\s*[%€$]?$/;

/** Puts the caret at the start of the preview's source, which then shows instead of the preview. */
function editSource(host: HTMLElement) {
  const editor = host.closest('[contenteditable="true"]');
  if (!(editor instanceof HTMLElement)) return;
  editor.focus();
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

/**
 * Shows `preview` on `host` (vdom.ts calls this for every span), or removes an old one when
 * `preview` is undefined. `patch` renders the Markdown inside table cells.
 */
export function patchPreview(
  host: HTMLElement,
  preview: Preview | undefined,
  patch: (parent: HTMLElement, children: VNode[]) => void,
) {
  if (!preview) {
    if (!previews.has(host)) return;
    host.shadowRoot?.replaceChildren(document.createElement("slot"));
    host.removeAttribute("data-preview");
    delete host.dataset.sourceStart;
    delete host.dataset.sourceEnd;
    previews.delete(host);
    return;
  }
  const key = JSON.stringify(preview);
  host.dataset.preview = preview.kind;
  if (preview.kind === "table") {
    host.dataset.sourceStart = String(preview.start);
    host.dataset.sourceEnd = String(preview.end);
  } else {
    delete host.dataset.sourceStart;
    delete host.dataset.sourceEnd;
  }
  if (previews.get(host) === key) return;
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
        const range = cell.sourceRange;
        if (range) {
          td.dataset.sourceStart = String(range.start);
          td.dataset.sourceEnd = String(range.end);
        }
        td.contentEditable = "true";
        td.spellcheck = false;
        td.addEventListener("focus", () => {
          host.dispatchEvent(new CustomEvent("table-cell-focus", { bubbles: true, composed: true }));
        });
        td.addEventListener("blur", (event) => {
          if (event.relatedTarget instanceof Node && table.contains(event.relatedTarget)) return;
          host.dispatchEvent(new CustomEvent("table-cell-blur", { bubbles: true, composed: true }));
        });
        td.addEventListener("input", () => {
          const start = Number(td.dataset.sourceStart);
          const end = Number(td.dataset.sourceEnd);
          host.dispatchEvent(
            new CustomEvent("table-cell-input", {
              bubbles: true,
              composed: true,
              detail: { start, end, text: plainText(td) },
            }),
          );
        });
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
        patch(td, cell.children);
        trimCellPadding(td);
        tr.append(td);
      }
      table.append(tr);
    }
    const addColumn = document.createElement("button");
    addColumn.type = "button";
    addColumn.className = "table-add-column";
    addColumn.textContent = "+";
    addColumn.setAttribute("aria-label", "Add table column");
    addColumn.title = "Add column";
    addColumn.addEventListener("click", () => {
      host.dispatchEvent(
        new CustomEvent("table-resize", {
          bubbles: true,
          composed: true,
          detail: { action: "column" },
        }),
      );
    });
    const removeColumn = document.createElement("button");
    removeColumn.type = "button";
    removeColumn.className = "table-remove-column";
    removeColumn.textContent = "-";
    removeColumn.setAttribute("aria-label", "Remove table column");
    removeColumn.title = "Remove column";
    removeColumn.addEventListener("click", () => {
      host.dispatchEvent(
        new CustomEvent("table-resize", {
          bubbles: true,
          composed: true,
          detail: { action: "remove-column" },
        }),
      );
    });
    const addRow = document.createElement("button");
    addRow.type = "button";
    addRow.className = "table-add-row";
    addRow.textContent = "+";
    addRow.setAttribute("aria-label", "Add table row");
    addRow.title = "Add row";
    addRow.addEventListener("click", () => {
      host.dispatchEvent(
        new CustomEvent("table-resize", {
          bubbles: true,
          composed: true,
          detail: { action: "row" },
        }),
      );
    });
    const removeRow = document.createElement("button");
    removeRow.type = "button";
    removeRow.className = "table-remove-row";
    removeRow.textContent = "-";
    removeRow.setAttribute("aria-label", "Remove table row");
    removeRow.title = "Remove row";
    removeRow.addEventListener("click", () => {
      host.dispatchEvent(
        new CustomEvent("table-resize", {
          bubbles: true,
          composed: true,
          detail: { action: "remove-row" },
        }),
      );
    });
    const headerCells = [...(table.rows[0]?.cells ?? [])];
    // Asks the editor to change the table's source.
    const edit = (detail: TableEdit) =>
      host.dispatchEvent(new CustomEvent("table-resize", { bubbles: true, composed: true, detail }));

    // Above the table, one toggle per column: left -> center -> right. One bubble per band of
    // columns (a table too wide for the paper continues below, see fitTable).
    const alignBars: HTMLElement[] = [];
    // One more (empty) alignment bubble.
    const alignBar = () => {
      const bar = document.createElement("span");
      bar.className = "table-align-bar";
      wrapper.append(bar);
      alignBars.push(bar);
      return bar;
    };
    const firstAlignBar = alignBar();
    const alignButtons = headerCells.map((_, column) => {
      const align = preview.align[column] ?? "left";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "table-align";
      button.textContent = alignLabels[align];
      button.title = "Column alignment (click to change)";
      button.addEventListener("click", () => {
        // The edit re-renders the table: the new button of this column takes the focus back.
        focusedAlign.set(host, column);
        edit({ action: "align", column, align: nextAlign[align] });
      });
      firstAlignBar.append(button);
      return button;
    });

    // Left of the table: sort the rows by a column.
    const sortBar = document.createElement("span");
    sortBar.className = "table-sort-bar";
    const sortToggle = document.createElement("button");
    sortToggle.type = "button";
    sortToggle.className = "table-sort-toggle";
    sortToggle.title = "Sort rows";
    sortToggle.setAttribute("aria-label", "Sort rows");
    sortToggle.innerHTML = icons["sort-az"];
    // One bubble with everything in view: "Sort by [column ▾] [order ▾] [Sort]". The orders
    // offered follow the column's content (numbers: ascending/descending, text: A-Z/Z-A).
    const sortMenu = document.createElement("span");
    sortMenu.className = "table-sort-menu";
    sortMenu.hidden = true;
    // "number" when every filled body cell of the column holds a number, else "text".
    const columnKind = (column: number) => {
      const values = [...table.rows]
        .slice(1)
        .map((row) => (row.cells[column] ? plainText(row.cells[column]) : "").replace(/[\u200B*_`~]/g, "").trim())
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
    title.textContent = "Sort by";
    const columnChoice = dropdown("Column");
    columnChoice.select.append(
      ...headerCells.map((cell, column) => new Option(plainText(cell).trim() || `column ${column + 1}`, String(column))),
    );
    const orderChoice = dropdown("Order");
    // Offers the orders that fit the chosen column.
    const fillOrders = () => {
      // Keep the direction (first = ascending, second = descending) when the column changes.
      const direction = Math.max(0, orderChoice.select.selectedIndex);
      const kind = columnKind(Number(columnChoice.select.value));
      orderChoice.select.replaceChildren(...sortOrders[kind].map(({ mode, label }) => new Option(label, mode)));
      orderChoice.select.selectedIndex = direction;
    };
    columnChoice.select.addEventListener("change", fillOrders);
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "table-sort-apply";
    apply.textContent = "Sort";
    // Sorts by the chosen column and order; the menu closes.
    const sortNow = () => {
      const column = Number(columnChoice.select.value);
      const mode = orderChoice.select.value as ListSortMode;
      setSortMenu(false);
      edit({ action: "sort", column, mode });
    };
    apply.addEventListener("click", sortNow);
    sortMenu.append(title, columnChoice.frame, orderChoice.frame, apply);
    // Opens the sort menu (filled, column field focused) or closes it.
    const setSortMenu = (open: boolean) => {
      sortMenu.hidden = !open;
      if (open) {
        fillOrders();
        columnChoice.select.focus({ preventScroll: true });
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
    sortToggle.addEventListener("click", () => setSortMenu(sortMenu.hidden === true));
    sortBar.append(sortToggle, sortMenu);

    // The bars float in the gaps around the table (nothing moves); sized once laid out (also after
    // an edit re-renders the table under the pointer) and again when the pointer comes.
    // Not wider than the room left of the table: it must stay on the paper. The top bar is as
    // high as the left one is wide.
    const barSize = () => {
      const paperLeft = host.closest(".paper")?.getBoundingClientRect().left ?? 0;
      return Math.max(0, Math.min(28, wrapper.getBoundingClientRect().left - paperLeft - 6));
    };
    // Sizes the sort bar and puts one alignment bubble over each band of header cells.
    const layoutBars = () => {
      const box = wrapper.getBoundingClientRect();
      const height = Math.max(18, barSize());
      // The 2px padding joins the left bar to the table (no gap).
      sortBar.style.width = `${barSize() + 2}px`;
      // Header cells side by side form a band: one bubble over each band, one segment per column.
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
        bar.style.height = `${height}px`;
        // The first above the table, the others in the gap left for them (fitTable).
        bar.style.top = band === 0 ? `${-height}px` : `${first.top - box.top - height - 4}px`;
        for (const column of columns) {
          const cell = headerCells[column].getBoundingClientRect();
          const button = alignButtons[column];
          bar.append(button);
          // Segments are placed inside the bubble's border: without it they sit 1px off the columns.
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
        // Room for the alignment bubble between the bands (layoutBars).
        const gap = `${Math.max(18, barSize()) + 8}px`;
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
    tableFits.get(host)?.disconnect();
    const resize = new ResizeObserver(fitTable);
    resize.observe(output);
    tableFits.set(host, resize);
    // Typing in a cell can widen the table.
    table.addEventListener("input", fitTable);
    requestAnimationFrame(() => {
      fitTable();
      const column = focusedAlign.get(host);
      focusedAlign.delete(host);
      if (column !== undefined) alignButtons[column]?.focus({ preventScroll: true });
    });
    // Leaving keeps both bars and the menu a moment ("is-lingering"), then all close together.
    // A dropdown's list lies outside the table: while a menu field has the focus, nothing closes.
    let closeTimer: number | undefined;
    // Closes both bars and the sort menu right away.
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
    wrapper.addEventListener("pointerleave", () => {
      window.clearTimeout(closeTimer);
      wrapper.classList.add("is-lingering");
      closeTimer = window.setTimeout(() => {
        if (!sortMenu.matches(":focus-within")) closeAll();
      }, delays.tableBarsClose);
    });
    sortMenu.addEventListener("focusout", (event) => {
      if (event.relatedTarget instanceof Node && sortMenu.contains(event.relatedTarget)) return;
      if (!wrapper.matches(":hover")) closeAll();
    });

    wrapper.append(table, addColumn, removeColumn, addRow, removeRow, sortBar);
    output.append(wrapper);
  }
  root.replaceChildren(style, source, decoration);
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

/** A cell's text including its Markdown markers, on one line. */
function plainText(root: Node): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let text = "";
  // Markers ("**", "[", "](url)") are part of the cell's Markdown: dropping them loses formatting.
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    text += node.textContent ?? "";
  }
  return text.replaceAll("\n", " ");
}
