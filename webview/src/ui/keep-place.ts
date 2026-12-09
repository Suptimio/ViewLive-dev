import { byId } from "./dom";

/** The innermost element of the editor at the top edge of the window. */
function topElement(): Element {
  let element: Element = byId("editor");
  for (;;) {
    const child = [...element.children].find((candidate) => {
      const box = candidate.getBoundingClientRect();
      return box.height > 0 && box.bottom > 0;
    });
    if (!child) return element;
    element = child;
  }
}

/** Runs `change`, which lays the text out anew: the text at the top of the window stays there (the start of the document too). */
export function keepPlace(change: () => void): void {
  if (window.scrollY === 0) {
    change();
    return;
  }
  const anchor = topElement();
  const top = anchor.getBoundingClientRect().top;
  change();
  window.scrollBy(0, anchor.getBoundingClientRect().top - top);
}
