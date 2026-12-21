// The Tools section: the editor actions and footnote rules of the file with the focus. The page reports
// what can be used at its caret (webview/src/ui/tool-menu.ts, footnote-tools.ts); a click here goes back
// to that page, which runs it. "This page" switches stay with their file.
import { activeTab, onEditorsChanged, onToolsChanged, postTo, tabs, visible, type ToolsState } from "./editors";
import { icon, type IconName } from "./icons";
import type { FootnoteEvent, Switch } from "../../webview/src/ui/footnote-tools";
import type { ToolRow } from "../../webview/src/ui/tool-menu";

const section = document.getElementById("tools")!;
/** Categories the user opened, kept across files. */
const opened = new Set<string>();
const openTools = new Set<string>();
let drawn = "";

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] =>
  Object.assign(document.createElement(tag), props);

/** A clickable row: icon and label. */
function row(iconName: string, label: string): HTMLButtonElement {
  const button = element("button", { type: "button", className: "panel-row" });
  if (iconName) { button.innerHTML = icon(iconName as IconName); }
  button.append(label);
  return button;
}

/** A folding category; it stays open or closed as the user left it. */
function category(name: string): { details: HTMLDetailsElement; body: HTMLElement; note: HTMLElement } {
  const details = element("details", { className: "tool-category", open: opened.has(name) });
  const summary = element("summary", { innerHTML: icon("chevron") });
  summary.append(name);
  const note = element("p");
  const body = element("div", { className: "tool-category-body" });
  body.append(note);
  details.append(summary, body);
  details.addEventListener("toggle", () => (details.open ? opened.add(name) : opened.delete(name)));
  section.append(details);
  return { details, body, note };
}

/** Sends a click to the page with the focus and gives it the focus back (its caret stays where it was). */
function send(message: unknown): void {
  if (!activeTab) { return; }
  postTo(activeTab, message);
  activeTab.frame.focus();
}

const footnote = (event: FootnoteEvent) => send({ type: "footnotes", event });

function renderActions(rows: ToolRow[]): void {
  const groups = new Map<string, ReturnType<typeof category>>();
  const menus = new Map<string, { opener: HTMLButtonElement; list: HTMLElement; rows: ToolRow[] }>();
  for (const action of rows) {
    let group = groups.get(action.group);
    if (!group) {
      group = category(action.group);
      groups.set(action.group, group);
    }
    const button = row(action.icon, action.label);
    button.title = action.enabled ? action.hint : (action.reason ?? action.hint);
    button.setAttribute("aria-disabled", String(!action.enabled));
    button.addEventListener("click", () => {
      if (action.enabled) { send({ type: "tool", id: action.id }); }
    });
    // Why the category's actions can't be used right now.
    if (!action.enabled && action.reason) { group.note.textContent = action.reason; }
    if (!action.tool) {
      group.body.append(button);
      continue;
    }
    // Actions sharing a tool: one row that unfolds them.
    let menu = menus.get(action.tool);
    if (!menu) {
      const tool = action.tool;
      const opener = row(action.icon, tool);
      opener.classList.add("tool-opener");
      opener.insertAdjacentHTML("beforeend", icon("chevron"));
      const list = element("div", { className: "tool-flyout", hidden: !openTools.has(tool) });
      opener.classList.toggle("open", openTools.has(tool));
      opener.addEventListener("click", () => {
        if (opener.getAttribute("aria-disabled") === "true") { return; }
        if (openTools.has(tool)) { openTools.delete(tool); }
        else { openTools.add(tool); }
        list.hidden = !openTools.has(tool);
        opener.classList.toggle("open", openTools.has(tool));
      });
      group.body.append(opener, list);
      menu = { opener, list, rows: [] };
      menus.set(tool, menu);
    }
    menu.list.append(button);
    menu.rows.push(action);
  }
  for (const { opener, rows: shown } of menus.values()) {
    opener.setAttribute("aria-disabled", String(!shown.some((action) => action.enabled)));
  }
}

function renderFootnotes(state: ToolsState): void {
  const { body } = category("Footnotes");
  const switches: [Switch, string, string][] = [
    ["links", "Links as footnotes", "Each link gets a footnote with its address at the end of the page"],
    ["keywords", "Keyword footnotes", "Each keyword below gets its footnote wherever it is written"],
  ];
  for (const [key, label, hint] of switches) {
    const { on, scope } = state.footnotes.switches[key];
    const check = element("label", { className: "tool-check", title: hint });
    const box = element("input", { type: "checkbox", checked: on });
    box.addEventListener("change", () => footnote({ kind: "switch", key, on: box.checked }));
    check.append(box, label);
    const where = element("span", { className: "tool-scope" });
    const select = element("select");
    select.setAttribute("aria-label", `${label}: where it applies`);
    select.append(new Option("this page", "page"), new Option("all pages", "all"));
    select.value = scope;
    select.addEventListener("change", () => footnote({ kind: "scope", key, scope: select.value as "page" | "all" }));
    // Other pages follow only once they are opened (or shown again).
    const later = element("span", { className: "tool-scope-hint", textContent: "other pages: when opened", hidden: !on || scope === "page" });
    where.append("for ", select, later);
    body.append(check, where);
  }

  const form = element("form", { className: "keyword-form" });
  const word = element("input", { placeholder: "Keyword, e.g. GitHub" });
  word.setAttribute("aria-label", "Keyword");
  const text = element("input", { placeholder: "Footnote text, e.g. https://github.com" });
  text.setAttribute("aria-label", "Footnote text");
  const add = row("add", "Add keyword");
  add.type = "submit";
  form.append(word, text, add);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!word.value.trim() || !text.value.trim()) { return; }
    footnote({ kind: "add-keyword", word: word.value, text: text.value });
    word.value = "";
    text.value = "";
  });

  const list = element("ul", { className: "keyword-list" });
  state.footnotes.words.forEach((keyword, index) => {
    const item = element("li");
    const check = element("label", { className: "tool-check", title: keyword.text });
    const box = element("input", { type: "checkbox", checked: keyword.on });
    box.addEventListener("change", () => footnote({ kind: "keyword", index, on: box.checked }));
    check.append(box, keyword.word, element("span", { className: "keyword-text", textContent: keyword.text }));
    const remove = element("button", { type: "button", className: "keyword-remove", title: `Remove "${keyword.word}" and its footnotes`, innerHTML: icon("remove") });
    remove.addEventListener("click", () => footnote({ kind: "remove-keyword", index }));
    item.append(check, remove);
    list.append(item);
  });
  body.append(form, list);
}

/** Draws the section for the file with the focus (only while it is shown, and only when something changed). */
export function renderTools(): void {
  if (section.hidden) { return; }
  const tab = activeTab;
  const where = !tab ? "" : visible[1] ? (tab.group ? "right screen" : "left screen") : "";
  const key = JSON.stringify([tabs.indexOf(tab!), tab?.doc.name, where, tab?.tools]);
  // Typing into a keyword field must not lose its text to a redraw.
  if (key === drawn || section.querySelector(".keyword-form input:focus")) { return; }
  drawn = key;
  section.replaceChildren();
  const target = element("p", { className: "tools-target" });
  if (!tab) {
    target.textContent = "Open a file to use its tools.";
    section.append(target);
    return;
  }
  target.innerHTML = icon("markdown");
  target.append(element("strong", { textContent: tab.doc.name }));
  if (where) { target.append(element("span", { className: "tools-screen", textContent: where })); }
  section.append(target);
  if (!tab.tools) { return; }
  renderActions(tab.tools.rows);
  renderFootnotes(tab.tools);
}

onEditorsChanged(renderTools);
onToolsChanged(renderTools);
// A redraw skipped while a keyword field had the focus.
section.addEventListener("focusout", () => setTimeout(renderTools));
