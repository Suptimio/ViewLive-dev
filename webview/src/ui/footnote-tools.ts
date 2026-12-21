// The Footnotes category of the Tools panel: links and keywords get footnotes automatically
// (actions/footnotes.ts), each switch for this page or all pages, and the list of keywords.
import { addFootnotes, removeFootnotes, type Keyword } from "../actions/footnotes";
import type { EditorContext } from "../actions/types";
import { icons } from "../icons";
import { onHostMessage, postToHost } from "../host/host";
import type { PageSettings, Preferences } from "../host/preferences";

type Switch = "links" | "keywords";
type FootnotePreferences = NonNullable<Preferences["footnotes"]>;

/** Shows the footnote tools in `body`. `onChange` saves the global preferences. */
export function setupFootnoteTools(body: HTMLElement, editor: EditorContext, initial: Preferences, onChange: () => void) {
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

  // ----- switches: "Links as footnotes", "Keyword footnotes", each for this page or all pages -----

  const switches = new Map<Switch, { box: HTMLInputElement; scope: HTMLSelectElement; later: HTMLElement }>();
  function addSwitch(key: Switch, label: string, hint: string): void {
    const row = document.createElement("label");
    row.className = "tool-check";
    row.title = hint;
    const box = document.createElement("input");
    box.type = "checkbox";
    row.append(box, label);
    const scopeRow = document.createElement("span");
    scopeRow.className = "tool-scope";
    const scope = document.createElement("select");
    scope.setAttribute("aria-label", `${label}: where it applies`);
    scope.append(new Option("this page", "page"), new Option("all pages", "all"));
    // Other pages follow only once they are opened (or shown again).
    const later = document.createElement("span");
    later.className = "tool-scope-hint";
    later.textContent = "other pages: when opened";
    scopeRow.append("for ", scope, later);
    body.append(row, scopeRow);
    switches.set(key, { box, scope, later });

    box.addEventListener("change", () => {
      if (scope.value === "page") {
        page = { ...page, [key]: box.checked };
        postToHost({ type: "page-settings", settings: page });
      } else {
        global = { ...global, [key]: box.checked };
        onChange();
      }
      render();
      // On: the page gets its footnotes now; off: those made here go again (Ctrl+Z brings them back).
      const links = key === "links";
      if (box.checked) addAll(links, links ? [] : words());
      else rewrite(removeFootnotes(editor.source(), links, links ? [] : words()));
    });
    // The switch keeps its state here; "this page" switches it off for the other pages.
    scope.addEventListener("change", () => {
      const on = isOn(key);
      if (scope.value === "page") {
        page = { ...page, [key]: on };
        global = { ...global, [key]: false };
        onChange();
      } else {
        const { [key]: _dropped, ...rest } = page;
        page = rest;
        global = { ...global, [key]: on };
        onChange();
      }
      postToHost({ type: "page-settings", settings: page });
      render();
    });
  }
  addSwitch("links", "Links as footnotes", "Each link gets a footnote with its address at the end of the page");
  addSwitch("keywords", "Keyword footnotes", "Each keyword below gets its footnote wherever it is written");

  // ----- keywords: newest first, each with its own switch -----

  const form = document.createElement("form");
  form.className = "keyword-form";
  const wordField = document.createElement("input");
  wordField.placeholder = "Keyword, e.g. GitHub";
  wordField.setAttribute("aria-label", "Keyword");
  const textField = document.createElement("input");
  textField.placeholder = "Footnote text, e.g. https://github.com";
  textField.setAttribute("aria-label", "Footnote text");
  const addButton = document.createElement("button");
  addButton.type = "submit";
  addButton.className = "panel-row";
  addButton.innerHTML = icons.add;
  addButton.append("Add keyword");
  form.append(wordField, textField, addButton);
  const list = document.createElement("ul");
  list.className = "keyword-list";
  body.append(form, list);

  /** Stores `next` as the keyword list and shows it. */
  function setWords(next: Keyword[]): void {
    global = { ...global, words: next };
    onChange();
    render();
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const word = wordField.value.trim();
    const text = textField.value.trim();
    if (!word || !text) return;
    const keyword = { word, text, on: true };
    // The same word again replaces its entry, which moves to the top.
    setWords([keyword, ...words().filter((entry) => entry.word.toLowerCase() !== word.toLowerCase())]);
    wordField.value = "";
    textField.value = "";
    if (isOn("keywords")) addAll(false, [keyword]);
  });

  function render(): void {
    for (const [key, { box, scope, later }] of switches) {
      box.checked = isOn(key);
      scope.value = page[key] === undefined ? "all" : "page";
      later.hidden = !box.checked || scope.value === "page";
    }
    list.replaceChildren(
      ...words().map((keyword, index) => {
        const item = document.createElement("li");
        const row = document.createElement("label");
        row.className = "tool-check";
        row.title = keyword.text;
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = keyword.on;
        const text = document.createElement("span");
        text.className = "keyword-text";
        text.textContent = keyword.text;
        row.append(box, keyword.word, text);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "keyword-remove";
        remove.title = `Remove "${keyword.word}" and its footnotes`;
        remove.innerHTML = icons.remove;
        item.append(row, remove);
        box.addEventListener("change", () => {
          const changed = { ...keyword, on: box.checked };
          setWords(words().map((entry, at) => (at === index ? changed : entry)));
          if (!isOn("keywords")) return;
          if (box.checked) addAll(false, [changed]);
          else rewrite(removeFootnotes(editor.source(), false, [keyword]));
        });
        remove.addEventListener("click", () => {
          setWords(words().filter((_, at) => at !== index));
          rewrite(removeFootnotes(editor.source(), false, [keyword]));
        });
        return item;
      }),
    );
  }
  render();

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
    preferences: (): Pick<Preferences, "footnotes"> => ({ footnotes: global }),
    /** Preferences changed in another tab. */
    apply(next: Preferences): void {
      global = next.footnotes ?? {};
      render();
    },
  };
}
