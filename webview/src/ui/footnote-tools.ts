// The Footnotes of the app's Tools section (src/shell/tools.ts): links and keywords get footnotes
// automatically (actions/footnotes.ts), each switch for this page or all pages, and the list of keywords.
// The app shows `state` and sends what was changed there (`handle`); this page does the rest.
import { addFootnotes, removeFootnotes, type Keyword } from "../actions/footnotes";
import type { EditorContext } from "../actions/types";
import { onHostMessage, postToHost } from "../host/host";
import type { PageSettings, Preferences } from "../host/preferences";

export type Switch = "links" | "keywords";
type FootnotePreferences = NonNullable<Preferences["footnotes"]>;

/** What the app shows: each switch with where it applies, and the keywords. */
export type FootnoteState = { switches: Record<Switch, { on: boolean; scope: "page" | "all" }>; words: Keyword[] };

/** A change made in the app's Footnotes. */
export type FootnoteEvent =
  | { kind: "switch"; key: Switch; on: boolean }
  | { kind: "scope"; key: Switch; scope: "page" | "all" }
  | { kind: "add-keyword"; word: string; text: string }
  | { kind: "keyword"; index: number; on: boolean }
  | { kind: "remove-keyword"; index: number };

/** `onChange` saves the global preferences, `onState` tells the app about a change of `state()`. */
export function setupFootnoteTools(editor: EditorContext, initial: Preferences, onChange: () => void, onState: () => void) {
  let global: FootnotePreferences = initial.footnotes ?? {};
  let page: PageSettings = {};
  const words = () => global.words ?? [];
  const isOn = (key: Switch) => page[key] ?? global[key] ?? false;

  /** Replaces the source with `next` in one edit (one undo step), the caret kept in place. */
  function rewrite(next: string, caret?: number): void {
    const source = editor.source();
    if (next === source) return;
    let start = 0;
    while (start < source.length && source[start] === next[start]) start++;
    let tail = 0;
    while (tail < source.length - start && tail < next.length - start && source.at(-1 - tail) === next.at(-1 - tail)) tail++;
    const focus = editor.selection()?.focus ?? 0;
    const end = source.length - tail;
    editor.replace(start, end, next.slice(start, next.length - tail), caret ?? (focus <= start ? focus : focus >= end ? focus + next.length - source.length : start));
  }
  /** Adds the footnotes of `keywords` (and of links with `links`) to the whole page. */
  const addAll = (links: boolean, keywords: Keyword[]) => {
    const result = addFootnotes(editor.source(), { links, keywords });
    rewrite(result.text, result.shift(editor.selection()?.focus ?? 0));
  };

  // While typing or pasting: only what was just written gets footnotes; one removed by hand stays away.
  let busy = false;
  editor.onChange((previous) => {
    const links = isOn("links");
    const keywords = isOn("keywords") ? words() : [];
    if (busy || (!links && !keywords.length)) return;
    const source = editor.source();
    let start = 0;
    while (start < previous.length && previous[start] === source[start]) start++;
    let tail = 0;
    while (tail < previous.length - start && tail < source.length - start && previous.at(-1 - tail) === source.at(-1 - tail)) tail++;
    // Only deleted: nothing new to give a footnote.
    if (source.length - tail <= start) return;
    const result = addFootnotes(source, { links, keywords }, { start, end: source.length - tail });
    busy = true;
    rewrite(result.text, result.shift(editor.selection()?.focus ?? 0));
    busy = false;
  });

  const scopeOf = (key: Switch) => (page[key] === undefined ? "all" : "page");
  const render = onState;

  /** Stores `next` as the keyword list. */
  function setWords(next: Keyword[]): void {
    global = { ...global, words: next };
    onChange();
    render();
  }

  function handle(event: FootnoteEvent): void {
    switch (event.kind) {
      case "switch": {
        const { key, on } = event;
        if (scopeOf(key) === "page") {
          page = { ...page, [key]: on };
          postToHost({ type: "page-settings", settings: page });
        } else {
          global = { ...global, [key]: on };
          onChange();
        }
        render();
        // On: the page gets its footnotes now; off: those made here go again (Ctrl+Z brings them back).
        const links = key === "links";
        if (on) addAll(links, links ? [] : words());
        else rewrite(removeFootnotes(editor.source(), links, links ? [] : words()));
        return;
      }
      case "scope": {
        // The switch keeps its state; "this page" switches it off for the other pages.
        const { key } = event;
        const on = isOn(key);
        if (event.scope === "page") {
          page = { ...page, [key]: on };
          global = { ...global, [key]: false };
        } else {
          const { [key]: _dropped, ...rest } = page;
          page = rest;
          global = { ...global, [key]: on };
        }
        onChange();
        postToHost({ type: "page-settings", settings: page });
        render();
        return;
      }
      case "add-keyword": {
        const word = event.word.trim();
        const text = event.text.trim();
        if (!word || !text) return;
        const keyword = { word, text, on: true };
        // The same word again replaces its entry, which moves to the top.
        setWords([keyword, ...words().filter((entry) => entry.word.toLowerCase() !== word.toLowerCase())]);
        if (isOn("keywords")) addAll(false, [keyword]);
        return;
      }
      case "keyword": {
        const keyword = words()[event.index];
        if (!keyword) return;
        const changed = { ...keyword, on: event.on };
        setWords(words().map((entry, at) => (at === event.index ? changed : entry)));
        if (!isOn("keywords")) return;
        if (event.on) addAll(false, [changed]);
        else rewrite(removeFootnotes(editor.source(), false, [keyword]));
        return;
      }
      case "remove-keyword": {
        const keyword = words()[event.index];
        if (!keyword) return;
        setWords(words().filter((_, at) => at !== event.index));
        rewrite(removeFootnotes(editor.source(), false, [keyword]));
        return;
      }
    }
  }

  /** Brings the page up to date with the switches that are on (they may have been switched on elsewhere). */
  const sync = () => addAll(isOn("links"), isOn("keywords") ? words() : []);
  let opened = false;
  onHostMessage((message) => {
    if (message.type === "page-settings") {
      page = message.settings;
      render();
    } else if (message.type === "shown" || (message.type === "document" && !opened)) {
      // The first document is the page being opened (the editor has shown it already).
      opened = true;
      sync();
    }
  });

  return {
    state: (): FootnoteState => ({
      switches: {
        links: { on: isOn("links"), scope: scopeOf("links") },
        keywords: { on: isOn("keywords"), scope: scopeOf("keywords") },
      },
      words: words(),
    }),
    handle,
    preferences: (): Pick<Preferences, "footnotes"> => ({ footnotes: global }),
    /** Preferences changed in another tab. */
    apply(next: Preferences): void {
      global = next.footnotes ?? {};
      render();
    },
  };
}
