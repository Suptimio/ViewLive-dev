// Hovering the document shows the Markdown source line number of that line, faintly, in the
// paper's left margin (same numbering as VS Code's text editor), at the pointer's height.
import { readEditorText } from "./selection";

export function setupLineHint(editor: HTMLElement, paper: HTMLElement): void {
  const hint = document.createElement("div");
  hint.className = "line-hint";
  hint.setAttribute("aria-hidden", "true");
  hint.hidden = true;
  paper.append(hint);

  let frame = 0;
  // Also on scroll: the number would no longer match the line under the pointer.
  const hide = () => {
    cancelAnimationFrame(frame);
    hint.hidden = true;
  };

  editor.addEventListener("pointermove", (event) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const y = event.clientY;
      // With the margins: in the gap above or below, the browser would pick text from some other line.
      const spans = (element: Element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return box.top - parseFloat(style.marginTop) <= y && y < box.bottom + parseFloat(style.marginBottom);
      };
      // By height, not by what is under the pointer: beside a narrow table or over a rule's drawn line
      // the text position under the pointer belongs to another line. Each table row is a line of its own.
      const caret = document.caretRangeFromPoint(event.clientX, y);
      const atCaret = caret?.startContainer instanceof Element ? caret.startContainer.childNodes[caret.startOffset] : caret?.startContainer;
      // A table is found when the pointer is on it or its controls below it, when the text position
      // snapped to it (right of a narrow table), or by height (host or drawn table: an inline host's
      // box can end above the table's last row).
      const table =
        document.elementFromPoint(event.clientX, y)?.closest('[data-preview="table"]') ??
        (atCaret instanceof Element ? atCaret : atCaret?.parentElement)?.closest('[data-preview="table"]') ??
        [...editor.querySelectorAll('[data-preview="table"]')].find((host) => {
          const drawn = host.shadowRoot?.querySelector("table");
          return spans(host) || (drawn !== null && drawn !== undefined && spans(drawn));
        });
      const rows = [...(table?.shadowRoot?.querySelectorAll("tr") ?? [])];
      const distance = (row: Element) => {
        const box = row.getBoundingClientRect();
        return Math.max(box.top - y, y - box.bottom, 0);
      };
      const row = rows.reduce<Element | undefined>((best, next) => (!best || distance(next) < distance(best) ? next : best), undefined);
      const cell = row?.querySelector<HTMLElement>("[data-source-start]");
      const rule = table ? undefined : [...editor.querySelectorAll('[data-syntax="thematic_break"]')].find(spans);
      let line: number;
      if (cell) {
        line = readEditorText(editor).slice(0, Number(cell.dataset.sourceStart)).split("\n").length;
      } else if (rule) {
        const before = document.createRange();
        before.setStart(editor, 0);
        before.setEnd(rule, 0);
        line = before.toString().split("\n").length;
      } else {
        if (!caret || !editor.contains(caret.startContainer)) return hide();
        const before = document.createRange();
        before.setStart(editor, 0);
        before.setEnd(caret.startContainer, caret.startOffset);
        line = before.toString().split("\n").length;
      }
      const paperBox = paper.getBoundingClientRect();
      hint.textContent = String(line);
      hint.style.top = `${event.clientY}px`;
      hint.style.left = `${paperBox.left}px`;
      hint.style.width = `${editor.getBoundingClientRect().left - paperBox.left - 12}px`;
      hint.hidden = false;
    });
  });
  editor.addEventListener("pointerleave", hide);
  window.addEventListener("scroll", hide, true);
}
