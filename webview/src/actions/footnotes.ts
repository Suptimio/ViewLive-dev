// Automatic footnotes, written into the Markdown source: after each link "[^link-1]" with
// "[^link-1]: url" at the end, after each keyword "[^github]" with "[^github]: its text". The labels
// mark them as made here, so switching a rule off can take exactly these out again.
import { slug } from "../editor/anchors";
import { withoutCode } from "../editor/footnotes";

export type Keyword = { word: string; text: string; on: boolean };
export type FootnoteRules = { links: boolean; keywords: Keyword[] };
/** Source range just typed or pasted (offsets in the new source). */
export type Region = { start: number; end: number };

const linkLabel = /^link-(\d+)$/;
const definitionLine = /^[ \t]{0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/gm;
const inlineLink = /(?<!!)\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)/g;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const blank = (text: string) => text.replace(/[^\n]/g, " ");

/** The label of a keyword's footnote ("" when the word has no letters or digits). */
export const keywordLabel = (word: string) => slug(word);

/** Label -> text of every footnote definition (first one wins). */
function definitions(source: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const [, label, text] of withoutCode(source).matchAll(definitionLine)) {
    if (!result.has(label.toLowerCase())) result.set(label.toLowerCase(), text.trim());
  }
  return result;
}

/** Text the keywords are looked for in: no code, footnotes, links (they get their own), HTML tags or URLs. */
function searchable(source: string): string {
  return withoutCode(source)
    .replace(definitionLine, blank)
    .replace(/\[\^[^\]\s]+\]/g, blank)
    .replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, blank)
    .replace(/<[^>\n]+>/g, blank)
    .replace(/\bhttps?:\/\/\S+/g, blank);
}

/**
 * `source` with the footnotes the rules call for added: after links and keywords without one, in
 * `region` only when given (a keyword there counts once a character follows it: it is typed out).
 * `shift` maps an offset of `source` to the new text.
 */
export function addFootnotes(source: string, rules: FootnoteRules, region?: Region): { text: string; shift(offset: number): number } {
  const inserts: { at: number; text: string; definitions?: true }[] = [];
  const defined = definitions(source);
  /** New definitions, with where their first reference goes: written in that order. */
  const added: { at: number; line: string }[] = [];
  const inRegion = (start: number, end: number) => !region || (end >= region.start && start <= region.end);
  const free = (at: number) => !source.startsWith("[^", at) && !inserts.some((insert) => insert.at === at);

  if (rules.links) {
    const urls = new Map<string, string>();
    let next = 1;
    for (const [label, text] of defined) {
      const number = linkLabel.exec(label)?.[1];
      if (!number) continue;
      urls.set(text, label);
      next = Math.max(next, Number(number) + 1);
    }
    const code = withoutCode(source).replace(definitionLine, blank);
    for (const match of code.matchAll(inlineLink)) {
      const end = match.index + match[0].length;
      const url = match[1];
      if (url.startsWith("#") || !inRegion(match.index, end) || !free(end)) continue;
      let label = urls.get(url);
      if (!label) {
        label = `link-${next++}`;
        urls.set(url, label);
        added.push({ at: end, line: `[^${label}]: ${url}` });
      }
      inserts.push({ at: end, text: `[^${label}]` });
    }
  }

  const text = searchable(source);
  for (const keyword of rules.keywords) {
    const label = keywordLabel(keyword.word);
    if (!keyword.on || !label || !keyword.text.trim()) continue;
    const word = new RegExp(`(?<![\\p{L}\\p{N}_])${escape(keyword.word.trim())}(?![\\p{L}\\p{N}_])`, "giu");
    let first = -1;
    for (const match of text.matchAll(word)) {
      const end = match.index + match[0].length;
      if (!inRegion(match.index, end) || !free(end) || (region && end >= source.length)) continue;
      inserts.push({ at: end, text: `[^${label}]` });
      if (first < 0) first = end;
    }
    if (first >= 0 && !defined.has(label)) {
      defined.set(label, keyword.text.trim());
      added.push({ at: first, line: `[^${label}]: ${keyword.text.trim()}` });
    }
  }

  inserts.sort((a, b) => a.at - b.at);
  if (added.length) {
    // Below the definitions at the end, else after a blank line.
    const tail = /(^|\n)[ \t]{0,3}\[\^[^\]\s]+\]:[^\n]*\n?$/.test(source) ? (source.endsWith("\n") ? "" : "\n") : source.endsWith("\n\n") ? "" : source.endsWith("\n") ? "\n" : "\n\n";
    inserts.push({ at: source.length, text: `${tail}${added.sort((a, b) => a.at - b.at).map((entry) => entry.line).join("\n")}\n`, definitions: true });
  }
  let result = "";
  let last = 0;
  for (const insert of inserts) {
    result += source.slice(last, insert.at) + insert.text;
    last = insert.at;
  }
  result += source.slice(last);
  return {
    text: result,
    // A caret right at a new reference goes behind it (typing goes on after it), never into the definitions.
    shift: (offset) => offset + inserts.filter((insert) => insert.at < offset || (insert.at === offset && !insert.definitions)).reduce((sum, insert) => sum + insert.text.length, 0),
  };
}

/**
 * `source` without the footnotes made here: the link ones (`links`) and those of `keywords`, each only
 * while its definition still says what was written (a footnote changed by hand stays).
 */
export function removeFootnotes(source: string, links: boolean, keywords: Keyword[]): string {
  const labels = new Set<string>();
  for (const [label, text] of definitions(source)) {
    if (links && linkLabel.test(label) && !/\s/.test(text)) labels.add(label);
    for (const keyword of keywords) {
      if (keywordLabel(keyword.word) === label && keyword.text.trim() === text) labels.add(label);
    }
  }
  if (!labels.size) return source;
  const code = withoutCode(source);
  const cuts: { start: number; end: number }[] = [];
  for (const match of code.matchAll(definitionLine)) {
    if (!labels.has(match[1].toLowerCase())) continue;
    const end = match.index + match[0].length;
    cuts.push({ start: match.index, end: source[end] === "\n" ? end + 1 : end });
  }
  for (const match of code.matchAll(/\[\^([^\]\s]+)\]/g)) {
    if (labels.has(match[1].toLowerCase()) && !cuts.some((cut) => cut.start <= match.index && match.index < cut.end)) {
      cuts.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  cuts.sort((a, b) => b.start - a.start);
  let result = source;
  for (const cut of cuts) result = result.slice(0, cut.start) + result.slice(cut.end);
  // The blank line left before the removed definitions.
  return source.endsWith("\n") ? result.replace(/\n{2,}$/, "\n") : result.replace(/\n+$/, "");
}
