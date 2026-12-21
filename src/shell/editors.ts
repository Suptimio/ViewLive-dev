// Open files and their editor tabs: what the VS Code extension (TextDocument, custom editor) did before.
// Each tab is an iframe with the editor page (webview/); the file's text, its saved state and its undo
// history live here, and the page only shows and edits it (messages: webview/src/host/host.ts).
import { basename, dirname, errorText, invoke, isInside, notify, samePath } from "./app";
import { icon } from "./icons";
import { sanitizePreferences, sanitizeSwitches, type PageSettings, type Preferences } from "./preferences";
import type { FootnoteState } from "../../webview/src/ui/footnote-tools";
import type { ToolRow } from "../../webview/src/ui/tool-menu";

/** Messages from the editor pages (mirrors `ExtensionMessage` in webview/src/host/host.ts). */
type EditorMessage =
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "edit"; previousText: string; text: string }
  | { type: "export"; html: string }
  | { type: "export-error"; message: string }
  | { type: "preferences"; preferences: unknown }
  | { type: "open-link"; href: string }
  | { type: "read-markdown"; id: number; href: string }
  | { type: "list-files" }
  | { type: "page-settings"; settings: unknown }
  | { type: "find-result"; index: number; count: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "shortcut"; key: string; shift: boolean; alt: boolean }
  | { type: "focus" }
  | { type: "tools"; rows: ToolRow[]; footnotes: FootnoteState };

/** What the Tools section shows for a tab: its actions at the caret and its footnote switches. */
export type ToolsState = { rows: ToolRow[]; footnotes: FootnoteState };

/** An open file; `path` is undefined until an untitled one is saved. */
type Doc = {
  path?: string;
  name: string;
  /** With "\n" only; written back with the file's own line ending (`eol`) and byte order mark. */
  text: string;
  saved: string;
  /** Lets the editor page drop document messages that arrive late. */
  version: number;
  eol: "\n" | "\r\n";
  bom: boolean;
  undo: string[];
  redo: string[];
};

export type Tab = {
  doc: Doc;
  /** 0: the left editor group, 1: the right one (Split Editor). */
  group: number;
  frame: HTMLIFrameElement;
  /** The page has sent "ready"; messages sent before that would be lost. */
  ready: boolean;
  /** The opened folder (or the file's folder): links may read files below it. */
  root: string;
  /** URL of the file's folder for the page: relative images resolve against it. */
  baseUri: string;
  /** The page's last report for the Tools section. */
  tools?: ToolsState;
};

const editorOrigin = "viewlive://local";
/** shortcut: whole texts as undo steps, fine for notes-sized files; diffs if huge files get common. */
const maxUndo = 300;

export const tabs: Tab[] = [];
/** The tab with the focus, in either group. */
export let activeTab: Tab | undefined;
/** The tab each group shows. */
export const visible: (Tab | undefined)[] = [undefined, undefined];
let folder: string | undefined;
let untitledCount = 0;
const home = await invoke<string>("home");

const listeners = new Set<() => void>();
/** Called after every change of the tabs, the active tab or a file's text or saved state. */
export const onEditorsChanged = (listener: () => void) => listeners.add(listener);
const changed = () => listeners.forEach((listener) => listener());

let toolsListener: (() => void) | undefined;
/** The page with the focus sent new tool state (the caret moved). */
export const onToolsChanged = (listener: () => void) => (toolsListener = listener);
let findListener: ((index: number, count: number) => void) | undefined;
export const onFindResult = (listener: (index: number, count: number) => void) => (findListener = listener);
let shortcutListener: ((key: string, shift: boolean, alt: boolean) => void) | undefined;
/** An app shortcut was pressed in an editor page. */
export const onShortcut = (listener: (key: string, shift: boolean, alt: boolean) => void) => (shortcutListener = listener);
let revealListener: ((folder: string) => void) | undefined;
/** A link to a folder was Ctrl+clicked. */
export const onReveal = (listener: (folder: string) => void) => (revealListener = listener);

export const normalizeLineEndings = (text: string) => text.replace(/\r\n?/g, "\n");
export const isDirty = (doc: Doc) => (doc.path ? doc.text !== doc.saved : doc.text !== "");

const post = (tab: Tab, message: unknown) => tab.frame.contentWindow?.postMessage(message, editorOrigin);
/** A message from the Tools section or the Export button to the page of `tab`. */
export const postTo = (tab: Tab, message: unknown) => {
  if (tab.ready) { post(tab, message); }
};
/** The tabs of the file: two when it is open in both groups. */
const views = (doc: Doc) => tabs.filter((tab) => tab.doc === doc);
/** One tab per open file. */
const firstViews = () => tabs.filter((tab, index) => tabs.findIndex((other) => other.doc === tab.doc) === index);

const rootFor = (file?: string) => (file && folder && isInside(folder, file) ? folder : file ? dirname(file) : (folder ?? home));

// ----- stored preferences, page settings and custom stylesheets -----

let preferences = sanitizePreferences(await invoke("store-get", "preferences"));
const pages: Record<string, unknown> = ((await invoke("store-get", "pages")) as Record<string, unknown>) ?? {};
export let stylesheets: string[] = (((await invoke("store-get", "stylesheets")) as unknown[]) ?? []).filter(
  (entry): entry is string => typeof entry === "string",
);
stylesheets.forEach((file) => void invoke("watch", file));
const reportedStylesheetErrors = new Set<string>();

export const getPreferences = () => preferences;
let preferencesListener: (() => void) | undefined;
/** The preferences changed (in the Styles section or a page's footnote rules). */
export const onPreferences = (listener: () => void) => (preferencesListener = listener);

/** Stores the preferences, passes them on to every tab but `source` and sets the app's theme. */
async function savePreferences(source: Tab | undefined, value: unknown): Promise<void> {
  preferences = sanitizePreferences(value);
  // Sent before they are stored, so all tabs change together.
  for (const tab of tabs) {if (tab !== source && tab.ready) {post(tab, { type: "preferences", preferences });}}
  preferencesListener?.();
  await invoke("set-theme", preferences.theme ?? "system");
  await invoke("store-set", "preferences", preferences);
}

/** A change made in the Styles section. */
export const setPreferences = (patch: Preferences) => savePreferences(undefined, { ...preferences, ...patch });

const getPageSettings = (doc: Doc): PageSettings => (doc.path ? sanitizeSwitches(pages[doc.path]) : {});

async function savePageSettings(doc: Doc, value: unknown): Promise<void> {
  if (!doc.path) { return; }
  const settings = sanitizeSwitches(value);
  // Nothing set: the entry goes away instead of keeping an empty one per file ever opened.
  if (Object.keys(settings).length) { pages[doc.path] = settings; }
  else { delete pages[doc.path]; }
  await invoke("store-set", "pages", pages);
}

/** Reads the custom stylesheets and sends their CSS; warns once per file until it loads again. */
async function sendStylesheets(tab: Tab): Promise<void> {
  if (!tab.ready) { return; }
  const result: { name: string; text: string }[] = [];
  for (const file of stylesheets) {
    try {
      result.push({ name: basename(file), text: await invoke<string>("read-text", file) });
      reportedStylesheetErrors.delete(file);
    } catch (error) {
      if (!reportedStylesheetErrors.has(file)) {
        reportedStylesheetErrors.add(file);
        notify("warning", `ViewLive could not load stylesheet "${file}": ${errorText(error)}`);
      }
    }
  }
  post(tab, { type: "stylesheets", stylesheets: result });
}

/** Settings → Custom stylesheets changed. */
export async function setStylesheets(files: string[]): Promise<void> {
  for (const file of stylesheets) {if (!files.includes(file)) { void invoke("unwatch", file); }}
  for (const file of files) {if (!stylesheets.includes(file)) { void invoke("watch", file); }}
  stylesheets = files;
  await invoke("store-set", "stylesheets", files);
  await Promise.all(tabs.map(sendStylesheets));
}

// ----- opening, saving, closing -----

const opening = new Map<string, Promise<void>>();

/** Opens `file` in a tab (or shows the tab it already has). */
export function openFile(file: string, activate = true): Promise<void> {
  const matches = tabs.filter((tab) => tab.doc.path && samePath(tab.doc.path, file));
  const open = matches.find((tab) => tab.group === activeTab?.group) ?? matches[0];
  if (open) {
    if (activate) { activateTab(open); }
    return Promise.resolve();
  }
  // Opened twice at once (session restore and the command line): one tab.
  const pending = opening.get(file) ?? readAndAdd(file, activate).finally(() => opening.delete(file));
  opening.set(file, pending);
  return pending;
}

async function readAndAdd(file: string, activate: boolean): Promise<void> {
  let raw: string;
  try {
    raw = await invoke<string>("read-text", file);
  } catch (error) {
    notify("error", `ViewLive could not open ${basename(file)}: ${errorText(error)}`);
    return;
  }
  const bom = raw.startsWith("\uFEFF");
  const body = bom ? raw.slice(1) : raw;
  const text = normalizeLineEndings(body);
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  await addTab({ path: file, name: basename(file), text, saved: text, version: 1, eol, bom, undo: [], redo: [] }, activate);
  void invoke("watch", file);
}

/** A new untitled file; saving asks where it goes. */
export function newFile(): Promise<void> {
  untitledCount++;
  return addTab({ name: `Untitled-${untitledCount}`, text: "", saved: "", version: 1, eol: "\n", bom: false, undo: [], redo: [] }, true);
}

async function addTab(doc: Doc, activate: boolean, group = activeTab?.group ?? 0): Promise<void> {
  const root = rootFor(doc.path);
  const baseUri = await invoke<string>("allow-root", root, doc.path ? dirname(doc.path) : root);
  const frame = document.createElement("iframe");
  frame.className = `editor-frame${group ? " second" : ""}`;
  frame.title = doc.name;
  // The copy button of code blocks writes to the clipboard; videos may go full screen.
  frame.allow = "clipboard-read; clipboard-write; fullscreen";
  frame.src = `${editorOrigin}/editor/index.html`;
  document.getElementById("editors")!.append(frame);
  const tab: Tab = { doc, group, frame, ready: false, root, baseUri };
  // Like VS Code: right of the group's shown tab.
  const shown = visible[group];
  tabs.splice(shown ? tabs.indexOf(shown) + 1 : tabs.length, 0, tab);
  if (activate || !activeTab) { activateTab(tab); }
  else { changed(); }
}

export function activateTab(tab: Tab): void {
  if (activeTab !== tab && activeTab) { closeFind(activeTab); }
  activeTab = tab;
  visible[tab.group] = tab;
  showFrames();
  // Shown again: the page brings itself up to date with the footnote rules.
  if (tab.ready) {post(tab, { type: "shown" });}
  tab.frame.focus();
  changed();
}

function showFrames(): void {
  for (const tab of tabs) {
    tab.frame.classList.toggle("active", tab === visible[tab.group]);
  }
  document.getElementById("editor-group")!.classList.toggle("split", Boolean(visible[1]));
}

/** Split Editor: the file of `tab` opens in the other group too, both show its changes. */
export async function splitEditor(tab = activeTab): Promise<void> {
  if (!tab) { return; }
  const group = tab.group ? 0 : 1;
  const twin = tabs.find((other) => other.group === group && other.doc === tab.doc);
  if (twin) { activateTab(twin); }
  else { await addTab(tab.doc, true, group); }
}

/** Writes the file (an untitled one: Save As). False when it was not saved. */
export async function save(tab = activeTab): Promise<boolean> {
  if (!tab) { return false; }
  // shortcut: waits out the page's edit debounce (100 ms, webview/src/delays.ts), so Ctrl+S right
  // after typing saves the last keys too; a flush message would be exact.
  await new Promise((resolve) => setTimeout(resolve, 150));
  const doc = tab.doc;
  if (!doc.path) { return saveAs(tab); }
  const text = doc.text;
  try {
    await invoke("write-text", doc.path, (doc.bom ? "\uFEFF" : "") + text.replaceAll("\n", doc.eol));
  } catch (error) {
    notify("error", `ViewLive could not save ${doc.name}: ${errorText(error)}`);
    return false;
  }
  doc.saved = text;
  changed();
  return true;
}

/** Asks where to save the file and writes it there; the tab then shows that file. */
export async function saveAs(tab = activeTab): Promise<boolean> {
  if (!tab) { return false; }
  const doc = tab.doc;
  const target = await invoke<string | undefined>("save-dialog", {
    title: "Save As",
    defaultPath: doc.path ?? (await invoke<string>("join", folder ?? home, `${doc.name}.md`)),
    filters: [{ name: "Markdown", extensions: ["md", "markdown"] }],
  });
  if (!target) { return false; }
  // The Linux file dialog adds no extension.
  const file = /\.[^\\/.]+$/.test(target) ? target : `${target}.md`;
  const text = doc.text;
  try {
    await invoke("write-text", file, (doc.bom ? "\uFEFF" : "") + text.replaceAll("\n", doc.eol));
  } catch (error) {
    notify("error", `ViewLive could not save ${basename(file)}: ${errorText(error)}`);
    return false;
  }
  if (doc.path) { void invoke("unwatch", doc.path); }
  doc.path = file;
  doc.name = basename(file);
  doc.saved = text;
  await moved(doc);
  void invoke("watch", file);
  changed();
  return true;
}

/** The file has a new path: its tabs show the new name and resolve links from there. */
async function moved(doc: Doc): Promise<void> {
  for (const tab of views(doc)) {
    tab.frame.title = doc.name;
    tab.root = rootFor(doc.path);
    tab.baseUri = await invoke<string>("allow-root", tab.root, dirname(doc.path!));
    sendDocument(tab);
  }
}

export async function saveAll(): Promise<void> {
  for (const tab of firstViews()) {if (isDirty(tab.doc) && !(await save(tab))) { return; }}
}

const unsavedPrompt = (names: string[]) =>
  invoke<number>("message-box", {
    type: "warning",
    message:
      names.length === 1
        ? `Do you want to save the changes you made to ${names[0]}?`
        : `Do you want to save the changes to the following ${names.length} files?`,
    detail: `${names.length > 1 ? `${names.join("\n")}\n\n` : ""}Your changes will be lost if you don't save them.`,
    buttons: [names.length === 1 ? "Save" : "Save All", "Don't Save", "Cancel"],
    defaultId: 0,
    cancelId: 2,
  });

/** Closes the tab, after offering to save its changes. False when the user cancelled. */
export async function closeTab(tab = activeTab): Promise<boolean> {
  if (!tab) { return false; }
  if (isDirty(tab.doc) && views(tab.doc).length === 1) {
    const choice = await unsavedPrompt([tab.doc.name]);
    if (choice === 2 || (choice === 0 && !(await save(tab)))) { return false; }
  }
  removeTab(tab);
  return true;
}

function removeTab(tab: Tab): void {
  const index = tabs.indexOf(tab);
  if (index === -1) { return; }
  const siblings = tabs.filter((other) => other.group === tab.group);
  const position = siblings.indexOf(tab);
  tabs.splice(index, 1);
  siblings.splice(position, 1);
  tab.frame.remove();
  if (tab.doc.path && !views(tab.doc).length) { void invoke("unwatch", tab.doc.path); }
  if (visible[tab.group] === tab) { visible[tab.group] = siblings[Math.min(position, siblings.length - 1)]; }
  // The left group closed its last tab: the right one takes its place, like in VS Code.
  if (!visible[0] && visible[1]) {
    for (const other of tabs) {
      other.group = 0;
      other.frame.classList.remove("second");
    }
    visible[0] = visible[1];
    visible[1] = undefined;
  }
  if (activeTab === tab) {
    activeTab = undefined;
    const next = visible[tab.group] ?? visible[0];
    if (next) { activateTab(next); }
  }
  showFrames();
  changed();
}

/** Before the window or the folder closes: save or drop every change. False when the user cancelled. */
export async function confirmUnsaved(): Promise<boolean> {
  const dirty = firstViews().filter((tab) => isDirty(tab.doc));
  if (!dirty.length) { return true; }
  const choice = await unsavedPrompt(dirty.map((tab) => tab.doc.name));
  if (choice === 2) { return false; }
  if (choice === 0) {for (const tab of dirty) {if (!(await save(tab))) { return false; }}}
  return true;
}

/** Closes every tab without asking (after `confirmUnsaved`). */
export function closeAll(): void {
  for (const tab of [...tabs]) { removeTab(tab); }
}

/** A file or folder was renamed in the Explorer: its open files follow. */
export async function renamed(from: string, to: string): Promise<void> {
  for (const { doc } of firstViews()) {
    if (!doc.path || !isInside(from, doc.path)) { continue; }
    void invoke("unwatch", doc.path);
    doc.path = to + doc.path.slice(from.length);
    doc.name = basename(doc.path);
    await moved(doc);
    void invoke("watch", doc.path);
  }
  changed();
}

/** The opened folder changed: links of files inside it reach the whole folder. */
export async function setFolder(next: string | undefined): Promise<void> {
  folder = next;
  for (const tab of tabs) {
    tab.root = rootFor(tab.doc.path);
    await invoke("allow-root", tab.root, tab.root);
  }
}

// ----- the file and its history -----

/** Sends the file's text; the version lets the page drop messages that arrive late. */
function sendDocument(tab: Tab): void {
  if (tab.ready) {post(tab, { type: "document", text: tab.doc.text, baseUri: tab.baseUri, version: tab.doc.version });}
}

/** Sets the text and shows it in the file's tabs (a page skips echoes of its own edits). */
function setText(tab: Tab, text: string): void {
  tab.doc.text = text;
  tab.doc.version++;
  views(tab.doc).forEach(sendDocument);
  changed();
}

/**
 * Takes the page's text, but only if the file is still the text the page edited (`previousText`).
 * Otherwise it changed meanwhile (undo, the file on disk): the page gets the current text.
 */
function applyEdit(tab: Tab, previousText: string, text: string): void {
  const doc = tab.doc;
  if (doc.text !== normalizeLineEndings(previousText)) {
    sendDocument(tab);
    return;
  }
  const next = normalizeLineEndings(text);
  if (next === doc.text) { return; }
  doc.undo.push(doc.text);
  if (doc.undo.length > maxUndo) { doc.undo.shift(); }
  doc.redo.length = 0;
  setText(tab, next);
}

/** One step back (or forward, `redo`) in the active file's history. */
export function undo(redo = false, tab = activeTab): void {
  if (!tab) { return; }
  const [from, to] = redo ? [tab.doc.redo, tab.doc.undo] : [tab.doc.undo, tab.doc.redo];
  const text = from.pop();
  if (text === undefined) { return; }
  to.push(tab.doc.text);
  setText(tab, text);
}

// Changed on disk (git, another editor): an unchanged file follows, one with changes keeps them.
window.app.on("file-changed", (value) => {
  const file = String(value);
  for (const tab of firstViews()) {
    if (tab.doc.path && samePath(tab.doc.path, file) && !isDirty(tab.doc)) { void reload(tab); }
  }
  if (stylesheets.some((sheet) => samePath(sheet, file))) { void Promise.all(tabs.map(sendStylesheets)); }
});

async function reload(tab: Tab): Promise<void> {
  const raw = await invoke<string>("read-text", tab.doc.path).catch(() => undefined);
  if (raw === undefined || isDirty(tab.doc)) { return; }
  const text = normalizeLineEndings(raw.replace(/^\uFEFF/, ""));
  if (text === tab.doc.text) { return; }
  // Undoable, like in VS Code.
  tab.doc.undo.push(tab.doc.text);
  tab.doc.saved = text;
  setText(tab, text);
}

// ----- links, export, find -----

/**
 * Resolves a relative link of the file. Like on GitHub, "/x" is relative to the opened folder.
 * Fragments and queries are dropped; "#anchor" alone gives undefined.
 */
async function resolveLink(tab: Tab, href: string): Promise<string | undefined> {
  const target = href.split("#")[0]?.split("?")[0] ?? "";
  if (!target) { return undefined; }
  let decoded = target;
  try {
    decoded = decodeURIComponent(target);
  } catch {
    // Keep the raw text when it is not valid percent-encoding.
  }
  const base = decoded.startsWith("/") ? tab.root : tab.doc.path ? dirname(tab.doc.path) : tab.root;
  return invoke<string>("join", base, decoded);
}

/** Ctrl+click on a link: web links open in the browser, Markdown in a tab, other files in their app. */
async function openLink(tab: Tab, href: string): Promise<void> {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    if (/^(https?|mailto):/i.test(href)) { await invoke("open-external", href); }
    return;
  }
  const file = await resolveLink(tab, href);
  if (!file) { return; }
  const info = await invoke<{ directory: boolean } | undefined>("stat", file);
  if (!info) {
    notify("warning", `ViewLive: the linked file "${href}" does not exist.`);
  } else if (info.directory) {
    if (folder && isInside(folder, file)) { revealListener?.(file); }
    else { await invoke("open-path", file); }
  } else if (/\.(md|markdown)$/i.test(file)) {
    await openFile(file);
  } else {
    await invoke("open-path", file);
  }
}

/** Hover preview of a linked Markdown file. Only files below the tab's root are read. */
async function readLinkedMarkdown(tab: Tab, id: number, href: string): Promise<void> {
  // The answer carries the request's id (links.ts matches them up).
  const reply = (data: { text?: string; baseUri?: string; error?: string }) => post(tab, { type: "markdown-file", id, ...data });
  const file = /^[a-z][a-z0-9+.-]*:/i.test(href) ? undefined : await resolveLink(tab, href);
  if (!file || !/\.(md|markdown)$/i.test(file)) {
    reply({ error: "Not a Markdown file." });
    return;
  }
  if (!isInside(tab.root, file)) {
    reply({ error: "Only files inside the opened folder can be previewed." });
    return;
  }
  // An open (possibly unsaved) tab for that file wins over the file on disk.
  let text = tabs.find((candidate) => candidate.doc.path && samePath(candidate.doc.path, file))?.doc.text;
  if (text === undefined) {
    try {
      text = normalizeLineEndings((await invoke<string>("read-text", file)).replace(/^\uFEFF/, ""));
    } catch {
      reply({ error: "File not found." });
      return;
    }
  }
  reply({ text, baseUri: await invoke<string>("allow-root", tab.root, dirname(file)) });
}

/** Asks where to save the export (its type picks the format: PDF or HTML) and writes it there. */
async function exportDocument(tab: Tab, html: string): Promise<void> {
  const doc = tab.doc;
  const name = doc.name.replace(/\.[^.]*$/, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "-") || "markdown";
  const directory = doc.path ? dirname(doc.path) : (folder ?? home);
  const target = await invoke<string | undefined>("save-dialog", {
    title: "Export rendered Markdown",
    defaultPath: await invoke<string>("join", directory, `${name}.pdf`),
    filters: [
      { name: "PDF document", extensions: ["pdf"] },
      { name: "HTML page", extensions: ["html"] },
    ],
  });
  if (!target) { return; }
  const file = /\.(pdf|html?)$/i.test(target) ? target : `${target}.pdf`;
  const status = document.getElementById("status-message")!;
  status.textContent = "Exporting…";
  try {
    const content = /\.html?$/i.test(file)
      ? new TextEncoder().encode(html)
      : await invoke<Uint8Array>("export-pdf", html, doc.path ?? (await invoke<string>("join", directory, doc.name)));
    await invoke("write-binary", file, content);
    notify("info", `Exported to ${file}.`);
  } catch (error) {
    notify("error", `ViewLive could not export: ${errorText(error)}`);
  } finally {
    status.textContent = "";
  }
}

/** Marks the matches in the active tab and moves `step` matches on. */
export function find(query: string, caseSensitive: boolean, step: -1 | 0 | 1): void {
  if (activeTab?.ready) {post(activeTab, { type: "find", query, caseSensitive, step });}
}

export function closeFind(tab = activeTab): void {
  if (tab?.ready) {post(tab, { type: "find-close" });}
}

// ----- messages from the editor pages -----

async function handle(tab: Tab, message: EditorMessage): Promise<void> {
  switch (message.type) {
    case "ready":
      tab.ready = true;
      // The page carries the preferences from when it was loaded; another tab may have changed them since.
      post(tab, { type: "preferences", preferences });
      post(tab, { type: "page-settings", settings: getPageSettings(tab.doc) });
      sendDocument(tab);
      await sendStylesheets(tab);
      return;
    case "error":
      notify("error", `ViewLive could not start for ${tab.doc.name}: ${message.message}`);
      return;
    case "edit":
      if (typeof message.text === "string" && typeof message.previousText === "string") {
        applyEdit(tab, message.previousText, message.text);
      }
      return;
    case "undo":
    case "redo":
      undo(message.type === "redo", tab);
      return;
    case "open-link":
      if (typeof message.href === "string") { await openLink(tab, message.href); }
      return;
    case "read-markdown":
      if (typeof message.href === "string") { await readLinkedMarkdown(tab, message.id, message.href); }
      return;
    case "list-files":
      post(tab, { type: "files", files: await invoke<string[]>("list-files", tab.root, tab.doc.path ? dirname(tab.doc.path) : tab.root, tab.doc.path) });
      return;
    case "page-settings":
      await savePageSettings(tab.doc, message.settings);
      for (const other of views(tab.doc)) {if (other !== tab && other.ready) {post(other, { type: "page-settings", settings: getPageSettings(tab.doc) });}}
      return;
    case "focus":
      // Clicked into the page of the other group: that group gets the focus.
      // Not activateTab: focusing the frame again or "shown" would disturb the click's caret.
      if (tab !== activeTab && tab === visible[tab.group]) {
        if (activeTab) { closeFind(activeTab); }
        activeTab = tab;
        changed();
      }
      return;
    case "tools":
      tab.tools = { rows: message.rows, footnotes: message.footnotes };
      if (tab === activeTab) { toolsListener?.(); }
      return;
    case "preferences":
      await savePreferences(tab, message.preferences);
      return;
    case "export-error":
      notify("error", `ViewLive could not prepare the export: ${message.message}`);
      return;
    case "export":
      if (typeof message.html === "string") { await exportDocument(tab, message.html); }
      return;
    case "find-result":
      if (tab === activeTab) { findListener?.(message.index, message.count); }
      return;
    case "shortcut":
      shortcutListener?.(String(message.key), Boolean(message.shift), Boolean(message.alt));
      return;
  }
}

window.addEventListener("message", (event: MessageEvent<EditorMessage>) => {
  if (event.origin !== editorOrigin || typeof event.data !== "object" || event.data === null) { return; }
  const tab = tabs.find((candidate) => candidate.frame.contentWindow === event.source);
  if (tab) {void handle(tab, event.data).catch((error: unknown) => notify("error", `ViewLive: ${errorText(error)}`));}
});

// ----- the tab strip -----

/** Draws each group's tabs: name, close button (a dot while changed), the shown one marked. */
export function renderTabs(): void {
  for (const bar of document.querySelectorAll<HTMLElement>(".tabs-bar")) {
    const group = Number(bar.dataset.group);
    bar.classList.toggle("focused", activeTab?.group === group);
    renderGroupTabs(bar.querySelector(".tabs")!, group);
  }
}

function renderGroupTabs(strip: HTMLElement, group: number): void {
  strip.replaceChildren(
    ...tabs.filter((tab) => tab.group === group).map((tab) => {
      const element = document.createElement("div");
      element.className = `tab${tab === visible[group] ? " active" : ""}${isDirty(tab.doc) ? " dirty" : ""}`;
      element.setAttribute("role", "tab");
      element.setAttribute("aria-selected", String(tab === visible[group]));
      element.title = tab.doc.path ?? tab.doc.name;
      element.innerHTML = `<span class="tab-icon">${icon("markdown")}</span><span class="tab-name"></span><button class="tab-close icon-button" title="Close (Ctrl+W)">${icon("close")}</button>`;
      element.querySelector(".tab-name")!.textContent = tab.doc.name;
      // Two tabs with one name: each shows its folder, like in VS Code.
      if (tab.doc.path && tabs.some((other) => other.doc !== tab.doc && other.doc.name === tab.doc.name)) {
        const folder = Object.assign(document.createElement("span"), { className: "tab-folder", textContent: basename(dirname(tab.doc.path)) });
        element.querySelector(".tab-name")!.after(folder);
      }
      element.addEventListener("mousedown", (event) => {
        if (event.button === 0 && !(event.target as Element).closest(".tab-close")) { activateTab(tab); }
      });
      // Middle click closes, like in a browser.
      element.addEventListener("auxclick", (event) => {
        if (event.button === 1) { void closeTab(tab); }
      });
      element.querySelector(".tab-close")!.addEventListener("click", () => void closeTab(tab));
      return element;
    }),
  );
  strip.querySelector(".tab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
