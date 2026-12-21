// Find (Ctrl+F, the app's find bar): marks every match in the editor's text with the CSS Custom
// Highlight API, so the caret and the rendering stay as they are; the bar shows "n of m".
import { onHostMessage, postToHost } from "../host/host";

/** Answers the app's find requests for `editor`. */
export function setupFind(editor: HTMLElement): void {
  const all = new Highlight();
  const active = new Highlight();
  CSS.highlights.set("viewlive-find", all);
  CSS.highlights.set("viewlive-find-active", active);

  let query = "";
  let caseSensitive = false;
  let matches: Range[] = [];
  let current = -1;

  /** Every match of the query in the editor's text, also across element borders. */
  function search(): Range[] {
    if (!query) return [];
    const nodes: Text[] = [];
    const starts: number[] = [];
    let text = "";
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      nodes.push(node as Text);
      starts.push(text.length);
      text += node.nodeValue ?? "";
    }
    /** The text node and offset of `index` in `text`. */
    const locate = (index: number, end: boolean): [Text, number] => {
      let low = 0;
      let high = nodes.length - 1;
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        // A match ending at a node border ends in the node before it.
        if (end ? starts[middle]! < index : starts[middle]! <= index) low = middle;
        else high = middle - 1;
      }
      return [nodes[low]!, index - starts[low]!];
    };
    const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), caseSensitive ? "g" : "gi");
    const found: Range[] = [];
    for (const match of text.matchAll(pattern)) {
      const range = document.createRange();
      range.setStart(...locate(match.index, false));
      range.setEnd(...locate(match.index + match[0].length, true));
      found.push(range);
    }
    return found;
  }

  function show(step: -1 | 0 | 1): void {
    matches = search();
    all.clear();
    active.clear();
    for (const range of matches) all.add(range);
    if (!matches.length) current = -1;
    else if (current === -1) current = step === -1 ? matches.length - 1 : 0;
    else current = (current + step + matches.length) % matches.length;
    const range = matches[current];
    if (range) {
      active.add(range);
      if (step !== 0 || !isVisible(range)) {
        range.startContainer.parentElement?.scrollIntoView({ block: "center" });
      }
    }
    postToHost({ type: "find-result", index: current, count: matches.length });
  }

  onHostMessage((message) => {
    if (message.type === "find") {
      if (message.query !== query || message.caseSensitive !== caseSensitive) current = -1;
      query = message.query;
      caseSensitive = message.caseSensitive;
      show(message.step);
    } else if (message.type === "find-close") {
      query = "";
      current = -1;
      matches = [];
      all.clear();
      active.clear();
    }
  });

  // Typing while the bar is open: the marks follow the new text.
  let pending = 0;
  new MutationObserver(() => {
    if (!query || pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      if (current >= matches.length) current = -1;
      show(0);
    });
  }).observe(editor, { subtree: true, childList: true, characterData: true });
}

function isVisible(range: Range): boolean {
  const box = range.getBoundingClientRect();
  return box.bottom > 0 && box.top < window.innerHeight;
}
