// Markdown source -> VNode tree, parsed with tree-sitter (block and inline grammar, WebAssembly).
// The tree keeps every character of the source in order: markers ("**", "# ", "](url)") become
// spans that CSS hides, so the rendered text is the source itself. What can't be shown as text
// (images, tables, raw HTML, math, diagrams) gets a `preview` drawn over its source (preview.ts).
import { Edit, Language, Parser, type Node, type Range, type Tree } from "web-tree-sitter";
import runtimeUrl from "web-tree-sitter/web-tree-sitter.wasm?url";
import { highlightCode } from "./highlight";
import { footnoteKey, scanFootnotes } from "./footnotes";
import { findMath } from "./math";
import type { VNode } from "./vdom";

/** HTML elements without a closing tag. */
const voidTags = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

/** Blocks rendered without their final line break; it follows them as plain text. */
const lineEndingNodes = new Set(["atx_heading", "list_item", "paragraph"]);

/** Containers whose children are top-level blocks; `<details>` is only grouped there. */
const blockContainers = new Set(["document", "section", "details_body"]);
const detailsOpenTag = /^[ \t]{0,3}<details\b(?:[^>"']|"[^"]*"|'[^']*')*>/i;

/** GFM bare URL ("https://example.com/path"); trailing punctuation is not part of it. */
const bareUrl = /\bhttps?:\/\/[^\s<>]*[^\s<>.,:;"')\]!?*_~]/g;

/** Reference link labels match case-insensitively, with whitespace collapsed. */
const labelKey = (label: string) => label.trim().replace(/\s+/g, " ").toLowerCase();

/** Bare URLs in the text of an inline become links (tree-sitter has no GFM autolink extension). */
function linkBareUrls(nodes: VNode[]): VNode[] {
  const merged: VNode[] = [];
  for (const node of nodes) {
    const last = merged.at(-1);
    if (typeof node === "string" && typeof last === "string") merged[merged.length - 1] = last + node;
    else merged.push(node);
  }
  return merged.flatMap((node): VNode[] => {
    if (typeof node !== "string") return [node];
    const parts: VNode[] = [];
    let offset = 0;
    for (const match of node.matchAll(bareUrl)) {
      if (match.index > offset) parts.push(node.slice(offset, match.index));
      parts.push({ type: "inline_link", href: match[0], children: [match[0]] });
      offset = match.index + match[0].length;
    }
    if (offset < node.length) parts.push(node.slice(offset));
    return parts;
  });
}

/** The ":" after "[^label]" of a footnote definition becomes part of it (a marker). */
function attachDefinitionColons(nodes: VNode[]): VNode[] {
  for (const [index, node] of nodes.entries()) {
    const next = nodes[index + 1];
    if (typeof node === "string" || node.type !== "footnote_definition" || typeof next !== "string") continue;
    if (!next.startsWith(":")) continue;
    node.children.push({ type: "marker", children: [":"] });
    nodes[index + 1] = next.slice(1);
  }
  return nodes.filter((node) => node !== "");
}

/**
 * End offset of the HTML element whose opening tag starts at `start`: after its matching closing
 * tag (nested tags of the same name counted, comments skipped). null when it is not closed.
 */
function htmlEnd(source: string, start: number) {
  const opening = source
    .slice(start)
    .match(/^<([a-z][\w:-]*)(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/i);
  const tag = opening?.[1]?.toLowerCase();
  if (!opening || !tag) return null;
  if (voidTags.has(tag) || opening[0].endsWith("/>")) return start + opening[0].length;
  const tags = new RegExp(
    `<!--[\\s\\S]*?-->|<(/?)${tag}(?=[\\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>`,
    "gi",
  );
  tags.lastIndex = start + opening[0].length;
  let depth = 1;
  for (let match = tags.exec(source); match; match = tags.exec(source)) {
    if (match[0].startsWith("<!--")) continue;
    if (match[1]) depth--;
    else if (!match[0].endsWith("/>")) depth++;
    if (depth === 0) return tags.lastIndex;
  }
  return null;
}

/** Source offset -> tree-sitter row / column. */
function point(source: string, index: number) {
  const before = source.slice(0, index);
  return { row: before.split("\n").length - 1, column: index - before.lastIndexOf("\n") - 1 };
}

/** The single edit between two texts (everything but their common start and end), for re-parsing. */
function changedRange(before: string, after: string): Edit {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  return new Edit({
    startIndex: start,
    oldEndIndex: oldEnd,
    newEndIndex: newEnd,
    startPosition: point(before, start),
    oldEndPosition: point(before, oldEnd),
    newEndPosition: point(after, newEnd),
  });
}

// The WebAssembly runtime may only be initialised once; every renderer shares it.
let languages: Promise<[Language, Language]> | undefined;

/** Loads the runtime and both grammars (block, inline) once. */
function loadLanguages(): Promise<[Language, Language]> {
  // locateFile: the runtime's .wasm file, bundled by Vite (the "?url" import).
  languages ??= Parser.init({ locateFile: () => runtimeUrl }).then(() =>
    Promise.all([
      Language.load(`${import.meta.env.BASE_URL}wasm/tree-sitter-markdown.wasm`),
      Language.load(`${import.meta.env.BASE_URL}wasm/tree-sitter-markdown_inline.wasm`),
    ]),
  );
  return languages;
}

/**
 * Tree-sitter puts the indentation / `>` prefix of a nested block's first line before that block
 * (often at the end of the previous one). Hidden there it still forms an empty line of its own, so
 * it is moved to the start of the block it belongs to. Text order (and every offset) is unchanged.
 */
function hoistContinuations(nodes: VNode[]): void {
  // A line prefix: a ">" marker or indentation.
  const isPrefix = (node: VNode | undefined) =>
    typeof node === "object" && (node.type === "marker" || node.type === "indent");
  // The line break before a prefix can be the end of an element ("a\n" in a paragraph).
  const endsWithLineBreak = (node: VNode | undefined): boolean =>
    typeof node === "string" ? node.endsWith("\n") : !!node && endsWithLineBreak(node.children.at(-1));
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if (typeof node === "string") continue;
    hoistContinuations(node.children);
    let next = nodes[index + 1];
    if (!next || typeof next === "string" || isPrefix(next)) continue;
    // The line's prefix: this node itself or the last node deep inside it.
    let siblings = nodes;
    let at = index;
    for (let last: VNode | undefined = node; typeof last === "object" && !isPrefix(last); last = siblings[at]) {
      siblings = last.children;
      at = siblings.length - 1;
    }
    const marker = siblings[at];
    const before = siblings[at - 1];
    if (!isPrefix(marker) || typeof marker !== "object" || !endsWithLineBreak(before)) continue;
    siblings.splice(at, 1);
    if (siblings === nodes) index--;
    while (next.type === "list" && typeof next.children[0] === "object") next = next.children[0];
    next.children.unshift(marker);
  }
}

/**
 * The indentation of an item's further lines as "indent" nodes. The parser only takes exactly the
 * width of the marker for indentation: less ("  b" under "3. a") or what goes beyond it is text.
 */
function markIndentation(nodes: VNode[]): VNode[] {
  let lineStart = false;
  const visit = (siblings: VNode[]): VNode[] =>
    siblings.flatMap((node): VNode[] => {
      if (typeof node !== "string") {
        if (node.type === "indent") return [node];
        if (!node.preview) return [{ ...node, children: visit(node.children) }];
        lineStart = false;
        return [node];
      }
      const parts = node.split(lineStart ? /((?:^|(?<=\n))[ \t]+)/ : /((?<=\n)[ \t]+)/);
      lineStart = node.endsWith("\n");
      // Every second part is an indentation.
      return parts.flatMap((part, index): VNode[] => (index % 2 ? [{ type: "indent", children: [part] }] : part ? [part] : []));
    });
  return visit(nodes);
}

/** Width of an indentation, a tab counting as four spaces. */
const columns = (indentation: string) => indentation.replaceAll("\t", "    ").length;

/**
 * The list items around `node`, outermost first: where the marker stands, its column and that of
 * the item's text, and a line that opens the same item again ("  - ").
 */
function listLevels(node: Node | null, source: string) {
  const levels: { start: number; column: number; content: number; opening: string }[] = [];
  for (let item = node; item; item = item.parent) {
    const marker = item.type === "list_item" ? item.namedChildren.find((child) => child.type.startsWith("list_marker_")) : undefined;
    if (!marker) continue;
    const start = marker.startIndex + marker.text.search(/\S/);
    const indentation = source.slice(source.lastIndexOf("\n", start - 1) + 1, start).replace(/\S/g, " ");
    const opening = `${indentation}${source.slice(start, marker.endIndex)}`.replace(/(?<=\S)$/, " ");
    levels.unshift({ start, column: columns(indentation), content: columns(opening), opening });
  }
  return levels;
}

/**
 * Where a line right under a list item, indented no further than its marker, leaves the item.
 * Markdown still counts it to the item ("- a", "x" below); here it is text of its own, without an
 * empty line in between. The parser gets that empty line instead, and after the text a line for
 * each item it left that still goes on ("    - c"): what follows keeps its level. A sub-item
 * without text yet ("  1. ") gets an empty line as well, or it would be text of the item above.
 */
function listExits(root: Node, source: string): { at: number; text: string }[] {
  const exits: { at: number; text: string }[] = [];
  const reopen = (levels: ReturnType<typeof listLevels>) => `\n${levels.map((level) => `${level.opening}\n`).join("")}`;
  for (const item of root.descendantsOfType("list_item")) {
    for (const child of item.namedChildren) {
      // A lone "-" below the text, an item being typed, makes it a heading for the parser.
      const heading = child.type === "setext_heading" && !/\n[ \t]*-[ \t]*$/.test(child.text.trimEnd());
      const block = heading ? child.firstNamedChild : child;
      if (block?.type !== "paragraph" && block?.type !== "setext_heading") continue;
      const text = source.slice(block.startIndex, block.endIndex);
      const lines = [...text.matchAll(/(?<=\n)([ \t]*)[^\s>].*/g)];
      const levels = lines.length ? listLevels(item, source) : [];
      let open = levels;
      for (const line of lines) {
        const at = block.startIndex + line.index;
        const column = columns(line[1] ?? "");
        if (/^[ \t]*(?:-|(?:[-+*]|\d{1,9}[.)])[ \t]+)$/.test(line[0])) {
          const around = levels.filter((level) => level.content <= column);
          exits.push({ at, text: reopen(around.slice(open.length)) });
          open = around;
        } else if (column <= (open.at(-1)?.column ?? -1)) {
          exits.push({ at, text: "\n" });
          open = open.filter((level) => level.content <= column);
        }
      }
      const lastBreak = text.search(/\n[ \t]*$/);
      const end = block.startIndex + lastBreak + 1;
      const next = source.slice(end).search(/\S/);
      if (open === levels || lastBreak === -1 || next === -1) continue;
      const around = listLevels(root.descendantForIndex(end + next), source).filter((level) => level.start < end);
      exits.push({ at: end, text: reopen(around.slice(open.length)) });
    }
  }
  return exits.sort((a, b) => a.at - b.at);
}

/** Takes the text in the ranges `added` out of the rendered nodes again, and nodes made of nothing else. */
function removeAdded(nodes: VNode[], added: { start: number; end: number }[]): VNode[] {
  let offset = 0;
  const visit = (siblings: VNode[]): VNode[] =>
    siblings.flatMap((node): VNode[] => {
      const start = offset;
      if (typeof node !== "string") {
        const children = visit(node.children);
        return children.length || offset === start ? [{ ...node, children }] : [];
      }
      offset += node.length;
      let text = "";
      let kept = 0;
      for (const range of added) {
        if (range.end <= start || range.start >= offset) continue;
        text += node.slice(kept, Math.max(range.start - start, 0));
        kept = range.end - start;
      }
      text += node.slice(kept);
      return text ? [text] : [];
    });
  return visit(nodes);
}

/** Creates an independent renderer (own parse state); used by the editor and link previews. */
export async function createMarkdown() {
  const [blockLanguage, inlineLanguage] = await loadLanguages();
  const blockParser = new Parser();
  const inlineParser = new Parser();
  blockParser.setLanguage(blockLanguage);
  inlineParser.setLanguage(inlineLanguage);
  /** The document, as parsed in `documentTree`. */
  let documentText = "";
  let documentTree: Tree | null = null;
  /** The text that is rendered: the document with the additions of listExits(). */
  let source = "";
  let inlineTrees: Tree[] = [];

  /** Length of the line break that ends at `endIndex`: 0, 1 ("\n") or 2 ("\r\n"). */
  function lineEndingLength(endIndex: number) {
    if (source[endIndex - 1] !== "\n") return 0;
    return source[endIndex - 2] === "\r" ? 2 : 1;
  }

  /**
   * Renders `nextSource`. Parsing is incremental: the previous trees are edited, not rebuilt.
   * `activeOffset` is the caret: on its line, heading markers and unfinished list markers stay text.
   */
  return (nextSource: string, activeOffset?: number): VNode[] => {
    // The block parser always gets a final line break: without one a half-typed marker at the end
    // ("- ", "- - ") is no complete line, and the parse error can take the whole document. Nodes
    // may end one past the source; every slice of it stops at its end.
    const terminated = (text: string) => (text.endsWith("\n") ? text : `${text}\n`);
    const parseBlocks = (text: string, before: string, tree: Tree | null) => {
      if (tree && text !== before) tree.edit(changedRange(terminated(before), terminated(text)));
      const nextTree = blockParser.parse(terminated(text), tree);
      if (!nextTree) throw new Error("Tree-sitter could not parse the Markdown blocks.");
      tree?.delete();
      return nextTree;
    };
    documentTree = parseBlocks(nextSource, documentText, documentTree);
    documentText = nextSource;
    const exits = listExits(documentTree.rootNode, documentText);
    /** Where the additions are in `source`. */
    const added: { start: number; end: number }[] = [];
    let nextText = "";
    let copied = 0;
    for (const { at, text } of exits) {
      nextText += documentText.slice(copied, at);
      added.push({ start: nextText.length, end: nextText.length + text.length });
      nextText += text;
      copied = at;
    }
    nextText += documentText.slice(copied);
    const blockTree = exits.length ? parseBlocks(nextText, documentText, documentTree.copy()) : documentTree;
    /** Offset in `source` -> offset in the document. */
    const documentOffset = (offset: number) =>
      added.reduce((result, range) => (range.start < offset ? result - (range.end - range.start) : result), offset);
    if (activeOffset !== undefined) {
      const caret = activeOffset;
      for (const { at, text } of exits) if (at <= caret) activeOffset += text.length;
    }
    const edit = source === nextText ? null : changedRange(source, nextText);
    if (edit) for (const tree of inlineTrees) tree.edit(edit);
    source = nextText;
    const nextInlineTrees: Tree[] = [];
    /** Source before this offset is already rendered (by an HTML block, table or <details>). */
    let coveredUntil = 0;

    const footnotes = scanFootnotes(source);
    const footnoteDefinitions = new Set(footnotes.definitions.map((definition) => definition.start));

    // "[label]: url" definitions, for reference links anywhere in the document (first one wins).
    const definitions = new Map<string, string>();
    for (const definition of blockTree.rootNode.descendantsOfType("link_reference_definition")) {
      const label = definition?.namedChildren.find((child) => child.type === "link_label");
      const destination = definition?.namedChildren.find((child) => child.type === "link_destination");
      const key = label && labelKey(label.text.slice(1, -1));
      if (key && destination && !definitions.has(key)) {
        definitions.set(key, destination.text.replace(/^<|>$/g, ""));
      }
    }

    /**
     * Renders `nodes` inside `node`; the source between them is kept as text. HTML tags take
     * everything up to their closing tag (not beyond `htmlLimit`), and <details> blocks are
     * grouped into one collapsible node.
     */
    function children(
      node: Pick<Node, "startIndex" | "endIndex"> & { type?: string },
      nodes: Node[],
      htmlLimit = source.length,
    ): VNode[] {
      const result: VNode[] = [];
      let offset = Math.max(node.startIndex, coveredUntil);
      for (const [index, child] of nodes.entries()) {
        if (child.endIndex <= offset || child.startIndex > node.endIndex) continue;
        if (child.startIndex > offset) {
          const gap = source.slice(offset, child.startIndex);
          const previous = nodes[index - 1];
          result.push(
            node.type === "list" &&
              previous?.type === "list_item" &&
              child.type === "list_item" &&
              /\n[ \t]*\n/.test(gap)
              ? { type: "list_gap", children: [gap] }
              : gap,
          );
        }
        // Without the parser's nodes of no length, one for each empty line below an item without text.
        const lastListItemChild =
          child.type === "list_item" ? child.namedChildren.filter((part) => part.endIndex > part.startIndex).at(-1) : undefined;
        // A list item's last block (paragraph, heading, code, quote, ...) already ends with the
        // item's line break.
        const lineEnding =
          lineEndingNodes.has(child.type) &&
            !(child.type === "list_item" && lastListItemChild?.endIndex === child.endIndex)
            ? lineEndingLength(child.endIndex)
            : 0;
        if (child.type === "html_block" && blockContainers.has(node.type ?? "") && detailsOpenTag.test(source.slice(child.startIndex, child.endIndex))) {
          const details = renderDetails(child.startIndex);
          if (details) {
            result.push(details.node);
            coveredUntil = details.end;
            offset = details.end;
            continue;
          }
        }
        const end =
          child.type === "html_tag" ||
            ((node.type === undefined || node.type === "ERROR") && child.type === "<")
            ? htmlEnd(source, child.startIndex)
            : null;
        if (end !== null && end <= htmlLimit) {
          const html = source.slice(child.startIndex, end);
          result.push({
            type: end > node.endIndex ? "html_block" : "html_inline",
            children: [html],
            preview: { kind: "html", source: html },
          });
          coveredUntil = end;
          offset = end;
          continue;
        }
        const rendered = render(child, node.type);
        // A fragment stands for several blocks (a line of text and the list item typed under it).
        if (typeof rendered !== "string" && rendered.type === "fragment") result.push(...rendered.children);
        else result.push(rendered);
        if (lineEnding && !(typeof rendered === "string" && rendered.endsWith("\n"))) {
          const lineBreak = source.slice(child.endIndex - lineEnding, child.endIndex);
          // A paragraph, heading or empty list item keeps its line break inside: between it and the
          // next block (a list right under a line of text) it would be an empty line of its own.
          if (typeof rendered !== "string") {
            rendered.children.push(lineBreak);
          } else {
            result.push(lineBreak);
          }
        }
        offset =
          typeof rendered !== "string" && rendered.type === "html_block" && rendered.preview
            ? coveredUntil
            : Math.max(child.endIndex, coveredUntil);
      }
      if (offset < node.endIndex) {
        const tail = source.slice(offset, node.endIndex);
        // The next line's indentation, given to this block by the parser (" - b" under "- a"):
        // indentation like any other, hoistContinuations moves it to the block it belongs to.
        result.push(source[offset - 1] === "\n" && /^[ \t]+$/.test(tail) ? { type: "indent", children: [tail] } : tail);
      }
      return result;
    }

    /**
     * Parses source[startIndex, endIndex) with the inline grammar, leaving out the `excluded`
     * nodes (line prefixes of continuation lines). Text the edit did not touch keeps its tree from
     * the last render. Changed text is parsed anew: with its old tree the grammar gets "**" wrong.
     */
    function inline(
      startIndex: number,
      endIndex: number,
      excluded: Node[] = [],
      htmlLimit = source.length,
    ): VNode[] {
      if (startIndex === endIndex) return [];
      const ranges: Pick<Range, "startIndex" | "endIndex">[] = [];
      let start = startIndex;
      for (const child of excluded) {
        if (child.startIndex > start) {
          ranges.push({ startIndex: start, endIndex: child.startIndex });
        }
        start = child.endIndex;
      }
      if (start < endIndex)
        ranges.push({ startIndex: start, endIndex });
      if (!ranges.length) return [source.slice(startIndex, endIndex)];
      const previous = inlineTrees[nextInlineTrees.length];
      const untouched = !edit || edit.startIndex > endIndex || edit.newEndIndex < startIndex;
      const previousRanges = untouched ? previous?.getIncludedRanges() : undefined;
      const unchanged =
        previousRanges?.length === ranges.length &&
        ranges.every(
          (range, index) =>
            range.startIndex === previousRanges[index]?.startIndex && range.endIndex === previousRanges[index]?.endIndex,
        );
      // The text is read through a function: a reused tree's nodes take theirs from the new source.
      const tree =
        previous && unchanged
          ? previous.copy()
          : inlineParser.parse((index) => source.slice(index), null, {
              includedRanges: ranges.map((range) => ({
                ...range,
                startPosition: point(source, range.startIndex),
                endPosition: point(source, range.endIndex),
              })),
            });
      if (!tree) throw new Error(`Tree-sitter could not parse inline Markdown at ${startIndex}.`);
      nextInlineTrees.push(tree);
      // Excluded nodes (`>` / indentation of continuation lines) are rendered as markers in place.
      const nodes = [...tree.rootNode.children, ...excluded].sort((a, b) => a.startIndex - b.startIndex);
      return children({ startIndex, endIndex }, nodes, htmlLimit);
    }

    /** Table source -> header and body rows; each cell keeps its source range (for editing it). */
    function tableRows(start: number, end: number): VNode[] {
      return [...source.slice(start, end).matchAll(/[^\n]+/g)].flatMap((line, index): VNode[] => {
        if (index === 1) return [];
        const rowStart = start + line.index;
        const text = line[0];
        const pipes = [...text.matchAll(/(?<!\\)(?:\\\\)*\|/g)].map(
          (pipe) => rowStart + pipe.index + pipe[0].length - 1,
        );
        const bounds = [rowStart - 1, ...pipes, rowStart + text.length];
        if (text.trimStart().startsWith("|")) bounds.shift();
        if (pipes.at(-1) === rowStart + text.trimEnd().length - 1) bounds.pop();
        const cells: VNode[] = [];
        for (let index = 0; index + 1 < bounds.length; index++) {
          const before = bounds[index];
          const after = bounds[index + 1];
          if (before === undefined || after === undefined) continue;
          const cellStart = before + 1;
          const cellEnd = after;
          const cellText = source.slice(cellStart, cellEnd);

          cells.push({
            type: "pipe_table_cell",
            sourceRange: { start: documentOffset(cellStart), end: documentOffset(cellEnd) },
            children: cellText.replace(/\u200B/g, "").trim() === ""
              ? []
              : linkBareUrls(inline(cellStart, cellEnd, [], cellEnd)),
          });
        }
        return [{ type: index === 0 ? "pipe_table_header" : "pipe_table_row", children: cells }];
      });
    }

    /** Block nodes overlapping [start, end); sections are flattened (headings start new sections). */
    function blocksIn(parent: Node, start: number, end: number, out: Node[] = []): Node[] {
      for (const child of parent.children) {
        if (child.endIndex <= start || child.startIndex >= end) continue;
        if (child.type === "section") blocksIn(child, start, end, out);
        else out.push(child);
      }
      return out;
    }

    /**
     * `<details><summary>Title</summary> … </details>` as a collapsible block whose body is
     * rendered as Markdown (like GitHub does when blank lines separate the tags from the content).
     * The tags stay in the text (hidden by CSS) so the source round-trips unchanged.
     * Returns null to fall back to the plain HTML preview.
     */
    function renderDetails(start: number): { node: VNode; end: number } | null {
      const end = htmlEnd(source, start);
      if (end === null) return null;
      const whole = source.slice(start, end);
      const openTag = whole.match(detailsOpenTag);
      const closeTag = whole.match(/<\/details\s*>$/i);
      if (!openTag || !closeTag) return null;
      const openEnd = start + openTag[0].length;
      const closeStart = end - closeTag[0].length;

      const summary = source
        .slice(openEnd, closeStart)
        .match(/^(\s*)(<summary\b(?:[^>"']|"[^"]*"|'[^']*')*>)([\s\S]*?)(<\/summary\s*>)/i);
      const summaryStart = openEnd + (summary?.[1]?.length ?? 0);
      const labelStart = summaryStart + (summary?.[2]?.length ?? 0);
      const labelEnd = labelStart + (summary?.[3]?.length ?? 0);
      const summaryEnd = labelEnd + (summary?.[4]?.length ?? 0);
      const bodyStart = summaryEnd + (source.slice(summaryEnd, closeStart).match(/^\s*/)?.[0].length ?? 0);

      const savedCovered = coveredUntil;
      const savedTrees = nextInlineTrees.length;
      // Undoes this attempt (coverage, inline trees made so far); the caller then shows plain HTML.
      const fail = () => {
        coveredUntil = savedCovered;
        for (const tree of nextInlineTrees.splice(savedTrees)) tree.delete();
        return null;
      };

      const label = labelEnd > labelStart ? inline(labelStart, labelEnd, [], labelEnd) : [];
      coveredUntil = Math.max(coveredUntil, bodyStart);

      const body: VNode[] = [];
      let position = bodyStart;
      for (const block of blocksIn(blockTree.rootNode, bodyStart, closeStart)) {
        if (block.endIndex <= position) continue;
        if (block.startIndex >= position && block.endIndex <= closeStart) {
          body.push(...children({ startIndex: position, endIndex: block.endIndex, type: "details_body" }, [block]));
          position = Math.max(block.endIndex, coveredUntil);
        } else if (block.type === "html_block") {
          // Raw HTML sharing lines with the tags (no blank line): render that part as HTML.
          const clipStart = Math.max(block.startIndex, position);
          const clipEnd = Math.min(block.endIndex, closeStart);
          if (clipStart > position) body.push(source.slice(position, clipStart));
          const html = source.slice(clipStart, clipEnd);
          body.push(html.trim() ? { type: "html_block", children: [html], preview: { kind: "html", source: html } } : html);
          position = clipEnd;
          coveredUntil = Math.max(coveredUntil, clipEnd);
        } else {
          return fail();
        }
        if (position > closeStart) return fail();
      }
      // Trailing blank lines before </details> belong to the hidden closing tag.
      const bodyEnd = Math.max(position, closeStart - (source.slice(position, closeStart).match(/\s*$/)?.[0].length ?? 0));
      if (bodyEnd > position) body.push(source.slice(position, bodyEnd));

      // A span of `type` holding source[from, to), or nothing when that is empty.
      const part = (type: string, from: number, to: number): VNode[] =>
        to > from ? [{ type, children: [source.slice(from, to)] }] : [];
      // The line break after </details> is hidden with it: as text after the block it would show
      // an empty line that is no source line (a click there put the caret at </details>).
      const blockEnd = end + (source.slice(end).match(/^[ \t]*\r?\n/)?.[0].length ?? 0);
      return {
        end: blockEnd,
        node: {
          type: "details",
          open: /\sopen\b/i.test(openTag[0]),
          children: [
            {
              type: "details_summary",
              children: [
                ...part("details_marker", start, summaryStart),
                ...part("details_tag", summaryStart, labelStart),
                { type: "details_label", children: label },
                ...part("details_tag", labelEnd, summaryEnd),
                ...part("details_marker", summaryEnd, bodyStart),
              ],
            },
            { type: "details_body", children: body },
            ...part("details_marker", bodyEnd, blockEnd),
          ],
        },
      };
    }

    /** One tree-sitter node -> VNode; the special cases below, else a span of its type. */
    function render(node: Node, parentType = ""): VNode {
      if (node.startIndex < coveredUntil) {
        return node.childCount
          ? { type: node.type, children: children(node, node.children) }
          : source.slice(coveredUntil, node.endIndex);
      }
      // "[^label]: one-word-or-URL" parses as a link reference definition; it is a footnote definition
      // (footnotes.ts), drawn like one with more text: a paragraph with the number, the label hidden.
      if (node.type === "link_reference_definition" && footnoteDefinitions.has(node.startIndex + (/^[ \t]*/.exec(node.text)?.[0].length ?? 0))) {
        const end = node.startIndex + node.text.trimEnd().length;
        return {
          type: "paragraph",
          children: [
            { type: "inline", children: attachDefinitionColons(linkBareUrls(inline(node.startIndex, end))) },
            source.slice(end, node.endIndex),
          ].filter((child) => child !== ""),
        };
      }
      // Half-typed "# " or "- " is a parse error: already shown as heading / list.
      if (node.type === "ERROR") {
        const pending = source.slice(node.startIndex, node.endIndex);
        if (/^#{1,6}[ \t]+$/.test(pending)) {
          return { type: "atx_heading", children: children(node, node.children) };
        }
        const listMarker = node.children.find(
          (child) =>
            child.type === "list_marker_minus" ||
            child.type === "list_marker_plus" ||
            child.type === "list_marker_star" ||
            child.type === "list_marker_dot" ||
            child.type === "list_marker_parenthesis",
        );
        if (listMarker && /^(?:[-+*]|\d+[.)])[ \t]+$/.test(pending)) {
          return {
            type: "list",
            children: [{ type: "list_item", children: children(node, node.children) }],
            start:
              listMarker.type === "list_marker_dot" || listMarker.type === "list_marker_parenthesis"
                ? Number.parseInt(listMarker.text, 10)
                : undefined,
          };
        }
      }
      if (node.type === "html_block") {
        const end = Math.max(node.endIndex, htmlEnd(source, node.startIndex) ?? node.endIndex);
        // The blank lines that end the block stay text after it (children()), as after a paragraph.
        const html = source.slice(node.startIndex, end).replace(/(?<=\n)(?:[ \t]*\r?\n)+$/, "");
        coveredUntil = node.startIndex + html.length;
        return {
          type: node.type,
          children: [html],
          preview: { kind: "html", source: html },
        };
      }
      if (node.type === "thematic_break") {
        const endIndex = node.endIndex - lineEndingLength(node.endIndex);
        const lineEnding = source.slice(endIndex, node.endIndex);
        return {
          type: "thematic_break",
          children: [
            source.slice(node.startIndex, endIndex),
            ...(lineEnding
              ? [{ type: "thematic_break_line_ending", children: [lineEnding] }]
              : []),
          ],
        };
      }
      if (node.type === "image") {
        const destination = node.namedChildren.find((child) => child.type === "link_destination");
        if (destination) {
          return {
            type: node.type,
            children: [node.text],
            preview: {
              kind: "image",
              src: destination.text.replace(/^<|>$/g, ""),
              alt:
                node.namedChildren.find((child) => child.type === "image_description")?.text ?? "",
            },
          };
        }
      }
      // A table takes every following "|" line, also those the grammar didn't count to it.
      if (node.type === "pipe_table") {
        let end = node.endIndex;
        while (/^[ \t]*\|/.test(source.slice(end))) {
          const newline = source.indexOf("\n", end);
          end = newline === -1 ? source.length : newline + 1;
        }
        const rows = tableRows(node.startIndex, end);
        const delimiter = node.namedChildren.find(
          (child) => child.type === "pipe_table_delimiter_row",
        );
        const align =
          delimiter?.namedChildren
            .filter((cell) => cell.type === "pipe_table_delimiter_cell")
            .map((cell): "left" | "center" | "right" =>
              cell.text.endsWith(":") ? (cell.text.startsWith(":") ? "center" : "right") : "left",
            ) ?? [];
        coveredUntil = end;
        return {
          type: node.type,
          children: [source.slice(node.startIndex, end)],
          preview: {
            kind: "table",
            rows,
            align,
            start: documentOffset(node.startIndex),
            end: documentOffset(end),
          },
        };
      }
      if (node.type === "setext_heading") {
        const content = node.namedChildren.find((child) => child.type === "paragraph");
        const underline = node.namedChildren.find((child) => child.type.startsWith("setext_h"));
        if (content && underline) {
          // The underline (with the line break before it) is hidden unless the heading is active.
          const textEnd = content.endIndex - lineEndingLength(content.endIndex);
          // While the caret is on the underline it is text: a "-" typed under a line (on the way
          // to "  - item") does not turn that line into a heading yet.
          const underlineLine = source.lastIndexOf("\n", underline.startIndex - 1) + 1;
          if (activeOffset !== undefined && activeOffset >= underlineLine && activeOffset <= underline.endIndex) {
            // A lone "-" is the list item being typed: shown as that item, at the level its
            // indentation gives it once text follows ("    -" under "  - item": nested).
            const pending = source.slice(underlineLine, underline.endIndex).match(/^([ \t]*)-[ \t]*$/);
            if (pending) {
              const markerStart = underlineLine + (pending[1]?.length ?? 0);
              const rest = source.slice(underline.endIndex, node.endIndex);
              const lineBreak = rest.match(/^\r?\n/)?.[0] ?? "";
              const nextIndent = rest.slice(lineBreak.length);
              return {
                type: "fragment",
                children: [
                  {
                    type: "paragraph",
                    children: children(
                      { startIndex: content.startIndex, endIndex: underlineLine, type: content.type },
                      content.children.filter((child) => child.startIndex < underlineLine),
                    ),
                  },
                  {
                    type: "list",
                    children: [
                      {
                        type: "list_item",
                        children: [
                          ...(pending[1] ? [{ type: "indent", children: [pending[1]] }] : []),
                          { type: "list_marker_minus", children: [source.slice(markerStart, underline.endIndex)] },
                          ...(lineBreak ? [lineBreak] : []),
                        ],
                      },
                    ],
                  },
                  // The next line's indentation (hoistContinuations moves it to that line's block).
                  ...(nextIndent ? [{ type: "indent", children: [nextIndent] }] : []),
                ],
              };
            }
            return {
              type: "paragraph",
              children: [
                ...children({ startIndex: content.startIndex, endIndex: textEnd, type: content.type }, content.children),
                source.slice(textEnd, node.endIndex),
              ],
            };
          }
          return {
            type: node.type,
            start: underline.type === "setext_h1_underline" ? 1 : 2,
            children: [
              ...children({ startIndex: content.startIndex, endIndex: textEnd, type: content.type }, content.children),
              { type: "setext_underline", children: [source.slice(textEnd, underline.endIndex)] },
              source.slice(underline.endIndex, node.endIndex),
            ],
          };
        }
      }
      // "---" as the very last line can come out of the parser as a paragraph: still a rule.
      if (
        node.type === "paragraph" &&
        node.endIndex === source.length &&
        /^[ \t]{0,3}(?:-[ \t]*){3,}$/.test(source.slice(node.startIndex, node.endIndex))
      ) {
        return {
          type: "thematic_break",
          children: [source.slice(node.startIndex, node.endIndex)],
        };
      }
      if (
        (node.type === "atx_heading" || node.type === "list_item" || node.type === "paragraph") &&
        node.childCount
      ) {
        const endIndex = node.endIndex - lineEndingLength(node.endIndex);

        const marker = node.namedChildren.find((child) => child.type.startsWith("atx_h"));
        const rendered = children(
          { startIndex: node.startIndex, endIndex, type: node.type },
          node.children,
        );
        // The spaces after a hidden "#" are hidden with it: as text in the heading's font size
        // they would indent each heading level differently.
        const [first, second] = rendered;
        if (
          node.type === "atx_heading" &&
          typeof first === "object" &&
          first.type === "marker" &&
          typeof second === "string" &&
          /^[ \t]+$/.test(second)
        ) {
          rendered.splice(0, 2, { ...first, children: [...first.children, second] });
        }
        // The space behind a task box belongs to the box; "[ ] " without text yet is a box as well.
        const box = rendered.findIndex((child) => typeof child !== "string" && child.type.startsWith("task_list_marker_"));
        const task = rendered[box];
        const space = rendered[box + 1];
        const text = node.type === "list_item" ? node.namedChildren[1] : undefined;
        const empty = text && /^(\[([ xX])\][ \t]+)(\r?\n)?$/.exec(source.slice(text.startIndex, text.endIndex));
        if (typeof task === "object" && typeof space === "string" && !space.trim()) {
          rendered.splice(box, 2, { ...task, children: [...task.children, space] });
        } else if (empty?.[1]) {
          const type = empty[2] === " " ? "task_list_marker_unchecked" : "task_list_marker_checked";
          const at = rendered.findIndex((child) => typeof child !== "string" && child.type === "paragraph");
          rendered.splice(at, 1, { type, children: [empty[1]] }, ...(empty[3] ? [empty[3]] : []));
        }

        return {
          type: node.type,
          ...(node.type === "atx_heading" && marker
            ? { start: Number(marker.type.match(/\d+/)?.[0]) }
            : {}),
          children: rendered,
        };
      }
      if (node.type === "inline" || node.type === "pipe_table_cell") {
        const content = attachDefinitionColons(
          linkBareUrls(
            // Table cells (pipe_table_cell) keep "$...$" as text: they are edited inside the table.
            node.type === "inline"
              ? findMath(inline(node.startIndex, node.endIndex, node.namedChildren, source.length))
              : inline(node.startIndex, node.endIndex, node.namedChildren, source.length),
          ),
        );
        return {
          type: node.type,
          children: node.parent?.parent?.type === "list_item" ? markIndentation(content) : content,
        };
      }
      const marker =
        node.type.endsWith("_delimiter") ||
        node.type.endsWith("_marker") ||
        node.type.startsWith("list_marker_") ||
        node.type === "block_continuation" ||
        node.type === "info_string" ||
        (parentType === "inline_link" && node.type !== "link_text");
      // "#" markers on the caret's line are plain text: the heading shows as source while edited.
      const activeLineStart =
        activeOffset === undefined ? -1 : source.lastIndexOf("\n", activeOffset - 1) + 1;
      const activeLineEnd = source.indexOf("\n", activeLineStart);
      if (
        node.type.startsWith("atx_h") &&
        node.type.endsWith("_marker") &&
        activeOffset !== undefined &&
        node.startIndex >= activeLineStart &&
        (activeLineEnd === -1 || node.startIndex < activeLineEnd)
      ) {
        return source.slice(node.startIndex, node.endIndex);
      }
      // "  - " of an indented list: the indentation is no part of the marker.
      const indentation = node.type.startsWith("list_marker_") ? node.text.search(/\S/) : 0;
      if (indentation > 0) {
        const markerStart = node.startIndex + indentation;
        return {
          type: "fragment",
          children: [
            { type: "indent", children: [source.slice(node.startIndex, markerStart)] },
            { type: node.type, children: [source.slice(markerStart, node.endIndex)] },
          ],
        };
      }
      if (marker)
        return {
          // Pure indentation stays hidden even on the active line: CSS already indents the block.
          type: node.type.startsWith("list_marker_")
            ? node.type
            : node.type === "block_continuation" && !source.slice(node.startIndex, node.endIndex).trim()
              ? "indent"
              : "marker",
          children: [source.slice(node.startIndex, node.endIndex)],
        };
      if (node.type === "list") {
        const listMarker = node.firstNamedChild?.firstNamedChild;
        if (
          listMarker?.type === "list_marker_dot" ||
          listMarker?.type === "list_marker_parenthesis"
        ) {
          return {
            type: node.type,
            children: children(node, node.children),
            start: Number.parseInt(listMarker.text, 10),
          };
        }
      }
      // "[ ]" / "[x]" of a task list item: drawn as a checkbox (syntax.css), toggled in editor.ts.
      if (node.type === "task_list_marker_checked" || node.type === "task_list_marker_unchecked") {
        return { type: node.type, children: [source.slice(node.startIndex, node.endIndex)] };
      }
      // <https://...> and <name@host>: a link with "<" ">" as markers.
      if (node.type === "uri_autolink" || node.type === "email_autolink") {
        const text = source.slice(node.startIndex + 1, node.endIndex - 1);
        return {
          type: "inline_link",
          href: node.type === "email_autolink" ? `mailto:${text}` : text,
          children: [{ type: "marker", children: ["<"] }, text, { type: "marker", children: [">"] }],
        };
      }
      // "[^label]": a numbered footnote reference, or the start of its definition ("[^label]:").
      if (node.type === "shortcut_link") {
        const label = /^\[\^([^\]\s]+)\]$/.exec(source.slice(node.startIndex, node.endIndex))?.[1];
        const number = label === undefined ? undefined : footnotes.numbers.get(footnoteKey(label));
        if (label !== undefined && number !== undefined) {
          const definition = footnoteDefinitions.has(node.startIndex);
          return {
            type: definition ? "footnote_definition" : "footnote_reference",
            number,
            // Ctrl+click (links.ts): reference -> its definition, definition -> first reference.
            href: definition ? `#fnref-${number}` : `#fn-${number}`,
            children: [
              { type: "marker", children: ["[^"] },
              { type: "footnote_label", children: [label] },
              { type: "marker", children: ["]"] },
            ],
          };
        }
      }
      // [text][label], [text][] and [text]: a link when the label is defined; brackets are markers.
      if (
        node.type === "full_reference_link" ||
        node.type === "collapsed_reference_link" ||
        node.type === "shortcut_link"
      ) {
        const label = node.namedChildren.find((child) => child.type === "link_label");
        const text = node.namedChildren.find((child) => child.type === "link_text");
        const key = label ? labelKey(label.text.slice(1, -1)) : text && labelKey(text.text);
        const href = key ? definitions.get(key) : undefined;
        if (href !== undefined) {
          return {
            type: "inline_link",
            href,
            children: children({ startIndex: node.startIndex, endIndex: node.endIndex, type: "inline_link" }, node.children),
          };
        }
      }
      // The parser's own math ignores the "$" rules ("10$ und 20$"): plain text, math.ts finds it.
      if (node.type === "latex_block") return source.slice(node.startIndex, node.endIndex);
      // "```mermaid": the diagram, drawn from the code without the line prefixes of lists and quotes.
      if (node.type === "fenced_code_block") {
        const info = node.namedChildren.find((child) => child.type === "info_string");
        if (info?.text.trim().split(/\s+/)[0]?.toLowerCase() === "mermaid") {
          const content = node.namedChildren.find((child) => child.type === "code_fence_content");
          const code = content ? children(content, content.children) : [];
          return {
            type: node.type,
            children: children(node, node.children),
            preview: { kind: "mermaid", code: code.filter((part) => typeof part === "string").join("") },
          };
        }
      }
      // Code of a fenced block: colored by its language ("```ts"), see highlight.ts.
      if (node.type === "code_fence_content") {
        const info = node.parent?.namedChildren.find((child) => child.type === "info_string");
        const language = info?.text.trim().split(/\s+/)[0];
        return {
          type: node.type,
          children: highlightCode(children(node, node.children), language),
        };
      }
      if (!node.childCount) return source.slice(node.startIndex, node.endIndex);
      if (node.type === "inline_link") {
        // The target is kept on the element for Ctrl+click and hover previews (editor/links.ts).
        const destination = node.namedChildren.find((child) => child.type === "link_destination");
        return {
          type: node.type,
          href: destination?.text.replace(/^<|>$/g, ""),
          children: children(node, node.children),
        };
      }
      return { type: node.type, children: children(node, node.children) };
    }

    const result = children(blockTree.rootNode, blockTree.rootNode.children);
    hoistContinuations(result);
    for (const tree of inlineTrees) tree.delete();
    inlineTrees = nextInlineTrees;
    if (!exits.length) return result;
    blockTree.delete();
    return removeAdded(result, added);
  };
}
