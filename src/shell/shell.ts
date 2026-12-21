// The app window around the editors: the sidebar (Files, Tools, Styles), one or two screens side by side,
// each with its tabs and path line, the find bar, a welcome page without open files, and the status bar.
//   app.ts          the app API (src/preload.ts), notifications, path helpers
//   editors.ts      open files, their tabs and the messages of the editor pages
//   explorer.ts     the folder tree (Files)
//   tools.ts        the editor actions and footnote rules of the file with the focus (Tools)
//   styles.ts       theme, page style, custom CSS and stylesheet files (Styles)
//   preferences.ts  validation of what the editor pages store
import { basename, invoke, isInside } from "./app";
import {
  activateTab,
  activeTab,
  closeFind,
  closeTab,
  confirmUnsaved,
  find,
  isDirty,
  newFile,
  onEditorsChanged,
  onFindResult,
  onReveal,
  onShortcut,
  openFile,
  postTo,
  renderTabs,
  save,
  saveAll,
  saveAs,
  setFolder,
  splitEditor,
  tabs,
  undo,
  visible,
  type Tab,
} from "./editors";
import { reveal, setRoot } from "./explorer";
import { refreshGit, setGitFolder } from "./git";
import { icon, renderIcons } from "./icons";
import { renderStyles } from "./styles";
import { renderTools } from "./tools";
import "./shell.css";

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

renderIcons();
let folder: string | undefined;

// ----- opening -----

/** Remembered for the welcome page: folders and files, newest first. */
let recent = (((await invoke("store-get", "recent")) as unknown[]) ?? []).filter((entry): entry is string => typeof entry === "string");

function remember(path: string): void {
  recent = [path, ...recent.filter((other) => other !== path)].slice(0, 8);
  void invoke("store-set", "recent", recent);
  renderRecent();
}

async function openFolder(next: string | undefined): Promise<void> {
  folder = next;
  if (next) { remember(next); }
  await setFolder(next);
  await setRoot(next);
  setGitFolder(next);
  if (next) { showView("files"); }
  updateChrome();
}

/** Files open in tabs, folders in the Explorer (command line, welcome page, a second start). */
async function openPaths(paths: string[]): Promise<void> {
  for (const path of paths) {
    const info = await invoke<{ directory: boolean } | undefined>("stat", path);
    if (!info) { continue; }
    if (info.directory) { await openFolder(path); }
    else {
      remember(path);
      await openFile(path);
    }
  }
}

async function openFileDialog(): Promise<void> {
  for (const file of await invoke<string[]>("open-dialog", "markdown")) {
    remember(file);
    await openFile(file);
  }
}

async function openFolderDialog(): Promise<void> {
  const [chosen] = await invoke<string[]>("open-dialog", "folder");
  if (chosen) { await openFolder(chosen); }
}

// ----- sidebar -----

const views = ["files", "git", "tools", "styles"] as const;
type Layout = { width: number; hidden: boolean; view: (typeof views)[number] };
const storedLayout = (await invoke("store-get", "layout")) as Partial<Layout> | undefined;
const layout: Layout = { width: 280, hidden: false, ...storedLayout, view: views.find((view) => view === storedLayout?.view) ?? "files" };

function applyLayout(): void {
  document.documentElement.style.setProperty("--sidebar-width", `${layout.width}px`);
  byId("workbench").classList.toggle("sidebar-hidden", layout.hidden);
  for (const view of views) {
    byId(view).hidden = layout.view !== view;
    byId(`view-${view}`).setAttribute("aria-selected", String(layout.view === view));
  }
  if (layout.view === "git") { void refreshGit(); }
  if (layout.view === "tools") { renderTools(); }
  if (layout.view === "styles") { renderStyles(); }
  void invoke("store-set", "layout", layout);
}

function showView(view: Layout["view"]): void {
  layout.view = view;
  layout.hidden = false;
  applyLayout();
}

for (const view of views) { byId(`view-${view}`).addEventListener("click", () => showView(view)); }

byId("sash").addEventListener("pointerdown", (event) => {
  const sash = event.currentTarget as HTMLElement;
  sash.setPointerCapture(event.pointerId);
  sash.classList.add("dragging");
  const start = event.clientX - layout.width;
  const move = (moved: PointerEvent) => {
    layout.width = Math.round(Math.min(Math.max(moved.clientX - start, 170), window.innerWidth * 0.6));
    document.documentElement.style.setProperty("--sidebar-width", `${layout.width}px`);
  };
  sash.addEventListener("pointermove", move);
  sash.addEventListener(
    "pointerup",
    () => {
      sash.removeEventListener("pointermove", move);
      sash.classList.remove("dragging");
      applyLayout();
    },
    { once: true },
  );
});

// Between two editor groups: the left one's share of the width.
byId("split-sash").addEventListener("pointerdown", (event) => {
  const sash = event.currentTarget as HTMLElement;
  const group = byId("editor-group");
  sash.setPointerCapture(event.pointerId);
  sash.classList.add("dragging");
  // The pages would take the pointer while it is over them.
  document.body.classList.add("resizing");
  const move = (moved: PointerEvent) => {
    const box = group.getBoundingClientRect();
    const share = Math.min(Math.max((moved.clientX - box.left) / box.width, 0.2), 0.8);
    group.style.setProperty("--split", `${(share * 100).toFixed(2)}%`);
  };
  sash.addEventListener("pointermove", move);
  sash.addEventListener(
    "pointerup",
    () => {
      sash.removeEventListener("pointermove", move);
      sash.classList.remove("dragging");
      document.body.classList.remove("resizing");
    },
    { once: true },
  );
});

for (const bar of document.querySelectorAll<HTMLElement>(".tabs-bar")) {
  const group = Number(bar.dataset.group);
  bar.querySelector(".split-button")!.addEventListener("click", () => void splitEditor(visible[group]));
  bar.querySelector(".export-button")!.addEventListener("click", () => exportFile(visible[group]));
}

/** The page makes the export (webview/src/host/exporter.ts); editors.ts asks where it goes. */
const exportFile = (tab = activeTab) => tab && postTo(tab, { type: "export-request" });

// ----- find bar -----

const findBar = byId("find");
const findInput = byId<HTMLInputElement>("find-input");
const findCase = byId("find-case");

function openFind(): void {
  if (!activeTab) { return; }
  findBar.hidden = false;
  findInput.focus();
  findInput.select();
  if (findInput.value) { find(findInput.value, findCase.getAttribute("aria-pressed") === "true", 0); }
}

function hideFind(): void {
  findBar.hidden = true;
  closeFind();
  activeTab?.frame.focus();
}

const runFind = (step: -1 | 0 | 1) => find(findInput.value, findCase.getAttribute("aria-pressed") === "true", step);

findInput.addEventListener("input", () => runFind(0));
findInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") { runFind(event.shiftKey ? -1 : 1); }
  else if (event.key === "Escape") { hideFind(); }
  else { return; }
  event.preventDefault();
});
findCase.addEventListener("click", () => {
  findCase.setAttribute("aria-pressed", String(findCase.getAttribute("aria-pressed") !== "true"));
  runFind(0);
  findInput.focus();
});
byId("find-previous").addEventListener("click", () => runFind(-1));
byId("find-next").addEventListener("click", () => runFind(1));
byId("find-close").addEventListener("click", hideFind);
onFindResult((index, count) => {
  byId("find-count").textContent = !findInput.value ? "" : count ? `${index + 1} of ${count}` : "No results";
  findBar.classList.toggle("no-results", Boolean(findInput.value) && !count);
});

// ----- welcome page -----

function renderRecent(): void {
  const list = byId("recent-list");
  list.replaceChildren(
    ...recent.map((path) => {
      const item = document.createElement("li");
      const link = document.createElement("button");
      link.type = "button";
      link.innerHTML = icon(/\.(md|markdown)$/i.test(path) ? "markdown" : "files");
      link.append(basename(path) || path);
      link.title = path;
      link.addEventListener("click", () => void openPaths([path]));
      const where = document.createElement("span");
      where.className = "recent-path";
      where.textContent = path;
      item.append(link, where);
      return item;
    }),
  );
  byId("recent").hidden = !recent.length;
}

// ----- title, path line, status bar, session -----

let lastSession = "";

function updateChrome(): void {
  renderTabs();
  const doc = activeTab?.doc;
  byId("welcome").hidden = tabs.length > 0;
  for (const bar of document.querySelectorAll<HTMLElement>(".tabs-bar")) {
    const shown = visible[Number(bar.dataset.group)];
    bar.hidden = !shown;
    renderCrumbs(bar.querySelector(".breadcrumbs")!, shown);
  }
  // The find bar sits over the group with the focus.
  byId("editor-group").classList.toggle("focus-left", activeTab?.group === 0);
  if (!activeTab && !findBar.hidden) { findBar.hidden = true; }

  const folderName = folder ? basename(folder) || folder : undefined;
  const title = [doc && `${isDirty(doc) ? "● " : ""}${doc.name}`, folderName, "ViewLive"].filter(Boolean).join(" - ");
  if (document.title !== title) {
    document.title = title;
    void invoke("set-title", title);
  }

  byId("status-folder").textContent = folderName ?? "No folder opened";
  byId("status-folder").title = folder ?? "";
  byId("status-file").hidden = !doc;
  if (doc) {
    byId("status-eol").textContent = doc.eol === "\r\n" ? "CRLF" : "LF";
    byId("status-encoding").textContent = doc.bom ? "UTF-8 with BOM" : "UTF-8";
  }

  const session = JSON.stringify({ folder, files: tabs.flatMap((tab) => (tab.doc.path ? [tab.doc.path] : [])), active: doc?.path });
  if (session !== lastSession) {
    lastSession = session;
    void invoke("store-set", "session", JSON.parse(session));
  }
}

/** The path line of a group: the file's folders below the opened folder (or its full path). */
function renderCrumbs(crumbs: HTMLElement, tab: Tab | undefined): void {
  const doc = tab?.doc;
  const relative = doc?.path ? (folder && isInside(folder, doc.path) ? doc.path.slice(folder.length).replace(/^[\\/]/, "") : doc.path) : doc?.name;
  crumbs.replaceChildren(
    ...(relative ?? "").split(/[\\/]/).filter(Boolean).flatMap((part, index, parts) => {
      const span = Object.assign(document.createElement("span"), { textContent: part, className: index === parts.length - 1 ? "crumb last" : "crumb" });
      return index ? [Object.assign(document.createElement("span"), { className: "crumb-separator", textContent: "›" }), span] : [span];
    }),
  );
}

onEditorsChanged(updateChrome);
// Saving changes the Git state: read again shortly after.
let gitTimer: number | undefined;
onEditorsChanged(() => {
  window.clearTimeout(gitTimer);
  gitTimer = window.setTimeout(() => void refreshGit(), 400);
});
byId("status-branch").addEventListener("click", () => showView("git"));
onReveal((target) => {
  showView("files");
  void reveal(target);
});

// ----- commands (menu, buttons, keys) -----

const commands: Record<string, () => unknown> = {
  "new-file": newFile,
  "open-file": openFileDialog,
  "open-folder": openFolderDialog,
  "close-folder": () => openFolder(undefined),
  save: () => save(),
  "save-as": () => saveAs(),
  "save-all": saveAll,
  "close-editor": () => closeTab(),
  undo: () => undo(),
  redo: () => undo(true),
  find: openFind,
  export: () => exportFile(),
  "show-files": () => showView("files"),
  "show-git": () => showView("git"),
  "show-tools": () => showView("tools"),
  "show-styles": () => showView("styles"),
  "toggle-sidebar": () => {
    layout.hidden = !layout.hidden;
    applyLayout();
  },
  "split-editor": () => splitEditor(),
  "next-editor": () => cycle(1),
  "previous-editor": () => cycle(-1),
  "close-window": async () => {
    if (await confirmUnsaved()) { await invoke("close-window"); }
  },
};

/** The next tab of the group, like in VS Code. */
function cycle(step: number): void {
  if (!activeTab) { return; }
  const group = tabs.filter((tab) => tab.group === activeTab!.group);
  activateTab(group[(group.indexOf(activeTab) + step + group.length) % group.length]!);
}

window.app.on("command", (id) => void commands[String(id)]?.());
window.app.on("open-paths", (paths) => void openPaths(paths as string[]));
for (const button of document.querySelectorAll<HTMLElement>("[data-command]")) {
  button.addEventListener("click", () => void commands[button.dataset.command!]?.());
}

/**
 * The command of Ctrl + `key`. The keys are handled here and in the editor pages (webview/src/host/host.ts,
 * `appKeys`), not as menu accelerators: those do not reliably reach a window whose focus is in a page frame.
 */
function shortcut(key: string, shift: boolean, alt: boolean): string | undefined {
  switch (key) {
    case "s":
      return alt ? "save-all" : shift ? "save-as" : "save";
    case "o":
      return shift ? "open-folder" : "open-file";
    case "e":
      return shift ? "show-files" : "export";
    case "g":
      return shift ? "show-git" : undefined;
    default:
      return { n: "new-file", w: "close-editor", f: "find", b: "toggle-sidebar", q: "close-window", ",": "show-styles", "\\": "split-editor", pagedown: "next-editor", pageup: "previous-editor" }[key];
  }
}

onShortcut((key, shift, alt) => void commands[shortcut(key, shift, alt) ?? ""]?.());

// Shortcuts while the focus is in the window itself (in an editor page, the page sends them).
document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey)) { return; }
  const key = event.key.toLowerCase();
  const id = shortcut(key, event.shiftKey, event.altKey);
  if (id) {
    event.preventDefault();
    void commands[id]?.();
  } else if ((key === "z" || key === "y") && !event.altKey && !(event.target instanceof HTMLInputElement)) {
    event.preventDefault();
    undo(key === "y" || event.shiftKey);
  }
});

// ----- start: the last session, then what the command line asks for -----

applyLayout();
renderRecent();
const session = (await invoke("store-get", "session")) as { folder?: string; files?: string[]; active?: string } | undefined;
if (session?.folder && (await invoke("stat", session.folder))) { await openFolder(session.folder); }
for (const file of session?.files ?? []) {
  if (typeof file === "string" && (await invoke("stat", file))) { await openFile(file, false); }
}
const lastActive = tabs.find((tab) => tab.doc.path === session?.active);
if (lastActive) { activateTab(lastActive); }
await openPaths(await invoke<string[]>("initial-paths"));
updateChrome();
