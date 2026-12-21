// Selection <-> source offsets. The editor's text is exactly the Markdown source, so an offset is
// the number of characters in front of a point. Caret placeholders (editor.ts) don't count.

/** The caret placeholder `node` is in, if any. */
function caretPlaceholder(node: Node): HTMLElement | null {
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest<HTMLElement>("[data-caret-placeholder]") ?? null;
}

/** Whether `node` is (inside) a caret placeholder. */
function isCaretPlaceholder(node: Node) {
  return Boolean(caretPlaceholder(node));
}

/** The Markdown source: all text in the editor. */
export function readEditorText(editor: HTMLElement) {
  if (!editor.querySelector("[data-caret-placeholder]")) return editor.textContent ?? "";
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let source = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!isCaretPlaceholder(node)) source += node.textContent ?? "";
  }
  return source;
}

/** Source offset of the DOM point (node, offset); inside a placeholder, the offset it stands for. */
export function sourceOffset(editor: HTMLElement, node: Node, offset: number) {
  const placeholderOffset = caretPlaceholder(node)?.dataset.caretOffset;
  if (placeholderOffset !== undefined) return Number(placeholderOffset);
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.setEnd(node, offset);
  let total = range.toString().length;
  for (const placeholder of editor.querySelectorAll("[data-caret-placeholder]")) {
    if (range.intersectsNode(placeholder)) total -= placeholder.textContent?.length ?? 0;
  }
  return total;
}

/** The selection as source offsets; null when it is not inside the editor. */
export function readSelection(editor: HTMLElement) {
  const selection = window.getSelection();
  if (
    !selection?.anchorNode ||
    !selection.focusNode ||
    !editor.contains(selection.anchorNode) ||
    !editor.contains(selection.focusNode)
  )
    return null;
  return {
    anchor: sourceOffset(editor, selection.anchorNode, selection.anchorOffset),
    focus: sourceOffset(editor, selection.focusNode, selection.focusOffset),
  };
}

/**
 * Sets the selection to source offsets (after a re-render). An offset between two text nodes goes
 * to the start of the next one, unless that one starts a new line or the first one ends a formula.
 */
export function restoreSelection(editor: HTMLElement, saved: { anchor: number; focus: number }) {
  // Source offset -> DOM position (text node and offset in it).
  function position(offset: number): [Node, number] {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node instanceof Text && node.textContent) nodes.push(node);
    }
    // The few placeholders are looked up once, not from every text node (this runs on every key).
    const placeholders = [...editor.querySelectorAll<HTMLElement>("[data-caret-placeholder]")];
    const placeholderNodes = nodes.filter((node) => placeholders.some((element) => element.contains(node)));
    const positionedPlaceholder = placeholderNodes.find(
      (node) => caretPlaceholder(node)?.dataset.caretOffset === String(offset),
    );
    if (positionedPlaceholder) return [positionedPlaceholder, positionedPlaceholder.length];
    const placeholder = placeholderNodes[0];
    const sourceNodes = nodes.filter((node) => !placeholderNodes.includes(node));
    const sourceLength = sourceNodes.reduce((total, node) => total + node.length, 0);
    if (placeholder && offset >= sourceLength) return [placeholder, placeholder.length];
    for (const [index, node] of sourceNodes.entries()) {
      const length = node.textContent?.length ?? 0;
      if (offset < length) return [node, offset];
      if (offset === length) {
        const next = sourceNodes[index + 1] ?? placeholder;
        if (next?.textContent?.startsWith("\n") || next?.textContent?.startsWith("\r\n")) {
          return [node, length];
        }
        // Behind its closing "$" the caret stays in the formula, which keeps showing its source.
        const formula = node.parentElement?.closest('[data-syntax="math"]');
        if (formula && next && !formula.contains(next)) return [node, length];
        return next ? [next, 0] : [node, length];
      }
      offset -= length;
    }
    const last = sourceNodes.at(-1);
    if (last) return [last, last.textContent?.length ?? 0];
    if (placeholder) return [placeholder, placeholder.length];
    return [editor, editor.childNodes.length];
  }
  const anchor = position(saved.anchor);
  const focus = saved.focus === saved.anchor ? anchor : position(saved.focus);
  window.getSelection()?.setBaseAndExtent(anchor[0], anchor[1], focus[0], focus[1]);
}

/**
 * Marks with `data-active` what shows its source: the elements around the caret and every marker
 * on the caret's line. CSS hides the markers and shows previews everywhere else.
 */
export function revealSyntax(editor: HTMLElement) {
  const active = new Set<HTMLElement>();
  const selection = window.getSelection();
  let focusOffset: number | undefined;
  if (
    document.activeElement === editor &&
    selection?.focusNode &&
    editor.contains(selection.focusNode)
  ) {
    focusOffset = readSelection(editor)?.focus;
    let element =
      selection.focusNode instanceof HTMLElement
        ? selection.focusNode
        : selection.focusNode.parentElement;
    while (element && element !== editor) {
      active.add(element);
      element = element.parentElement;
    }
  }
  if (focusOffset !== undefined) {
    const source = readEditorText(editor);
    const lineStart = source.lastIndexOf("\n", focusOffset - 1) + 1;
    const lineBreak = source.indexOf("\n", focusOffset);
    const lineEnd = lineBreak === -1 ? source.length : lineBreak;
    // One pass over the text (this runs on every key): the markers around the line's text nodes.
    const markers = '[data-syntax="marker"], [data-syntax^="list_marker_"], [data-syntax^="task_list_marker_"]';
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let start = 0;
    for (let node = walker.nextNode(); node && start < lineEnd; node = walker.nextNode()) {
      if (isCaretPlaceholder(node)) continue;
      const end = start + (node.textContent?.length ?? 0);
      if (end > lineStart && end > start) {
        let marker = node.parentElement?.closest<HTMLElement>(markers);
        while (marker) {
          active.add(marker);
          marker = marker.parentElement?.closest<HTMLElement>(markers);
        }
      }
      start = end;
    }
  }
  for (const element of editor.querySelectorAll<HTMLElement>("[data-active]")) {
    if (!active.has(element)) element.removeAttribute("data-active");
  }
  for (const element of active) {
    if (!element.hasAttribute("data-active")) element.setAttribute("data-active", "");
  }
}
