// The Explorer: the opened folder as a tree, like VS Code's. Markdown files open in a tab, other files
// in their own app. Expanded folders are watched, so the tree follows changes on disk.
import { basename, dirname, errorText, invoke, isInside, notify, samePath } from "./app";
import { activeTab, onEditorsChanged, openFile, renamed } from "./editors";
import { icon } from "./icons";

type Entry = { name: string; directory: boolean };
type Row = { path: string; name: string; directory: boolean; depth: number };

const tree = document.getElementById("explorer-tree")!;
let root: string | undefined;
const expanded = new Set<string>();
const children = new Map<string, Entry[]>();
let selected: string | undefined;
let rows: Row[] = [];
let shownActive: string | undefined;

const isMarkdown = (file: string) => /\.(md|markdown)$/i.test(file);
/** A name in a folder; paths from the app use one separator (sync: the tree joins many names). */
const join = (folder: string, name: string) => {
  const separator = folder.includes("\\") ? "\\" : "/";
  return folder.endsWith(separator) ? folder + name : folder + separator + name;
};

/** Shows `folder` (or nothing). */
export async function setRoot(folder?: string): Promise<void> {
  for (const open of expanded) { void invoke("unwatch", open); }
  expanded.clear();
  children.clear();
  root = folder;
  selected = undefined;
  document.getElementById("explorer-folder-name")!.textContent = folder ? basename(folder) || folder : "";
  document.getElementById("explorer")!.classList.toggle("has-folder", Boolean(folder));
  if (folder) { await expand(folder); }
  render();
}

/** Reads the folder's entries (folders first, then by name, numbers in order) and watches it. */
async function load(folder: string): Promise<void> {
  try {
    const entries = await invoke<Entry[]>("read-folder", folder);
    entries.sort(
      (a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
    );
    children.set(folder, entries);
  } catch {
    children.set(folder, []);
  }
}

async function expand(folder: string): Promise<void> {
  expanded.add(folder);
  await load(folder);
  void invoke("watch", folder);
}

function collapse(folder: string): void {
  for (const open of [...expanded]) {
    if (open !== root && isInside(folder, open)) {
      expanded.delete(open);
      void invoke("unwatch", open);
    }
  }
}

/** The visible rows: the entries of every expanded folder below the root. */
function collect(folder: string, depth: number, into: Row[]): void {
  for (const entry of children.get(folder) ?? []) {
    const path = join(folder, entry.name);
    into.push({ path, name: entry.name, directory: entry.directory, depth });
    if (entry.directory && expanded.has(path)) { collect(path, depth + 1, into); }
  }
}

let rendering = Promise.resolve();
/** Draws the tree again (one drawing at a time, in order). */
function render(): Promise<void> {
  rendering = rendering.then(async () => {
    const next: Row[] = [];
    if (root) { collect(root, 0, next); }
    rows = next;
    shownActive = activeTab?.doc.path;
    tree.replaceChildren(...rows.map(rowElement));
  });
  return rendering;
}

function rowElement(row: Row): HTMLElement {
  const element = document.createElement("div");
  const active = shownActive !== undefined && samePath(row.path, shownActive);
  element.className = `tree-row${row.path === selected ? " selected" : ""}${active ? " active" : ""}`;
  element.setAttribute("role", "treeitem");
  element.tabIndex = row.path === selected || (!selected && row === rows[0]) ? 0 : -1;
  element.dataset.path = row.path;
  element.style.setProperty("--depth", String(row.depth));
  element.title = row.path;
  if (row.directory) { element.setAttribute("aria-expanded", String(expanded.has(row.path))); }
  const twistie = row.directory ? `<span class="twistie${expanded.has(row.path) ? " open" : ""}">${icon("chevron")}</span>` : `<span class="twistie"></span>`;
  const kind = row.directory ? "" : `<span class="file-icon${isMarkdown(row.name) ? " markdown" : ""}">${icon(isMarkdown(row.name) ? "markdown" : "file")}</span>`;
  element.innerHTML = `${twistie}${kind}<span class="tree-name"></span>`;
  element.querySelector(".tree-name")!.textContent = row.name;
  element.addEventListener("click", () => void choose(row));
  element.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void contextMenu(row);
  });
  return element;
}

/** A click (or Enter): folders open and close, files open. */
async function choose(row: Row): Promise<void> {
  selected = row.path;
  if (row.directory) {
    if (expanded.has(row.path)) { collapse(row.path); }
    else { await expand(row.path); }
    await render();
  } else {
    await render();
    if (isMarkdown(row.name)) { await openFile(row.path); }
    else { await invoke("open-path", row.path); }
  }
  tree.querySelector<HTMLElement>(".tree-row.selected")?.focus({ preventScroll: true });
}

/** Opens the folders down to `target`, selects it and scrolls it into view. */
export async function reveal(target: string): Promise<void> {
  if (!root || !isInside(root, target) || samePath(root, target)) { return; }
  const folders: string[] = [];
  for (let folder = dirname(target); !samePath(folder, root) && isInside(root, folder); folder = dirname(folder)) { folders.unshift(folder); }
  for (const folder of folders) {if (!expanded.has(folder)) { await expand(folder); }}
  selected = target;
  await render();
  tree.querySelector(".tree-row.selected")?.scrollIntoView({ block: "nearest" });
}

// ----- new, rename, delete -----

/** The folder new files go to: the selected folder, the selected file's folder, or the root. */
function targetFolder(): string | undefined {
  const row = rows.find((candidate) => candidate.path === selected);
  return row ? (row.directory ? row.path : dirname(row.path)) : root;
}

/**
 * An inline name field, like VS Code's: Enter takes the name, Escape cancels, leaving the field takes a
 * valid name. `before`: the row it appears in front of; `replace`: the row it stands in for (rename).
 */
function askName(depth: number, place: { before?: Element | null; replace?: Element }, initial = "", taken: string[] = []): Promise<string | undefined> {
  return new Promise((resolve) => {
    const row = document.createElement("div");
    row.className = "tree-row editing";
    row.style.setProperty("--depth", String(depth));
    const input = document.createElement("input");
    input.className = "tree-input";
    input.value = initial;
    input.spellcheck = false;
    row.append(Object.assign(document.createElement("span"), { className: "twistie" }), input);
    if (place.replace) { place.replace.replaceWith(row); }
    else { tree.insertBefore(row, place.before ?? null); }
    input.focus();
    input.setSelectionRange(0, initial.lastIndexOf(".") > 0 ? initial.lastIndexOf(".") : initial.length);
    const problem = () => {
      const name = input.value.trim();
      if (!name) { return "A file or folder name must be provided."; }
      if (/[\\/]/.test(name)) { return "The name must not contain slashes."; }
      if (name !== initial && taken.some((other) => other.toLowerCase() === name.toLowerCase())) {return `${name} already exists here.`;}
      return "";
    };
    let done = false;
    const finish = (name: string | undefined) => {
      if (done) { return; }
      done = true;
      row.remove();
      resolve(name);
    };
    input.addEventListener("input", () => {
      input.classList.toggle("invalid", Boolean(problem()));
      input.title = problem();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !problem()) { finish(input.value.trim()); }
      if (event.key === "Escape") { finish(undefined); }
      event.stopPropagation();
    });
    input.addEventListener("blur", () => finish(problem() ? undefined : input.value.trim()));
  });
}

async function create(directory: boolean, folder = targetFolder()): Promise<void> {
  if (!folder) { return; }
  if (!expanded.has(folder)) { await expand(folder); }
  selected = folder;
  await render();
  // The field goes first among the folder's entries.
  const parent = rows.find((row) => row.path === folder);
  const firstChild = parent ? rows[rows.indexOf(parent) + 1] : rows[0];
  const before = firstChild && (!parent || firstChild.depth > parent.depth) ? tree.querySelector(`[data-path="${CSS.escape(firstChild.path)}"]`) : parent ? tree.querySelector(`[data-path="${CSS.escape(parent.path)}"]`)?.nextElementSibling : null;
  const name = await askName(parent ? parent.depth + 1 : 0, { before }, "", (children.get(folder) ?? []).map((entry) => entry.name));
  if (!name) { return render(); }
  const path = join(folder, name);
  try {
    await invoke(directory ? "create-folder" : "create-file", path);
  } catch (error) {
    notify("error", `Could not create ${name}: ${errorText(error)}`);
    return render();
  }
  await load(folder);
  selected = path;
  await render();
  if (!directory && isMarkdown(name)) { await openFile(path); }
}

async function renameRow(row: Row): Promise<void> {
  const element = tree.querySelector(`[data-path="${CSS.escape(row.path)}"]`);
  if (!element) { return; }
  const folder = dirname(row.path);
  const name = await askName(row.depth, { replace: element }, row.name, (children.get(folder) ?? []).map((entry) => entry.name));
  if (!name || name === row.name) { return render(); }
  const target = join(folder, name);
  try {
    await invoke("rename", row.path, target);
  } catch (error) {
    notify("error", `Could not rename ${row.name}: ${errorText(error)}`);
    return render();
  }
  if (expanded.has(row.path)) {
    collapse(row.path);
    expanded.delete(row.path);
    void invoke("unwatch", row.path);
  }
  await renamed(row.path, target);
  await load(folder);
  selected = target;
  await render();
}

async function deleteRow(row: Row): Promise<void> {
  const choice = await invoke<number>("message-box", {
    type: "warning",
    message: `Are you sure you want to delete '${row.name}'${row.directory ? " and its contents" : ""}?`,
    detail: "You can restore it from the Trash.",
    buttons: ["Move to Trash", "Cancel"],
    defaultId: 0,
    cancelId: 1,
  });
  if (choice !== 0) { return; }
  try {
    await invoke("trash", row.path);
  } catch (error) {
    notify("error", `Could not delete ${row.name}: ${errorText(error)}`);
    return;
  }
  collapse(row.path);
  await load(dirname(row.path));
  await render();
}

async function contextMenu(row?: Row): Promise<void> {
  if (!root) { return; }
  if (row) {
    selected = row.path;
    await render();
  }
  const items = [
    ...(!row || row.directory ? [{ id: "new-file", label: "New File…" }, { id: "new-folder", label: "New Folder…" }, { id: "-", label: "" }] : []),
    ...(row && !row.directory ? [{ id: "open", label: isMarkdown(row.name) ? "Open" : "Open with System App" }, { id: "-", label: "" }] : []),
    ...(row ? [{ id: "rename", label: "Rename…" }, { id: "delete", label: "Delete" }, { id: "-", label: "" }] : []),
    { id: "copy-path", label: "Copy Path" },
    { id: "show", label: "Reveal in File Manager" },
  ];
  const chosen = await invoke<string | undefined>("context-menu", items);
  const path = row?.path ?? root;
  if (chosen === "new-file") { await create(false, row?.path ?? root); }
  else if (chosen === "new-folder") { await create(true, row?.path ?? root); }
  else if (chosen === "open" && row) { await choose(row); }
  else if (chosen === "rename" && row) { await renameRow(row); }
  else if (chosen === "delete" && row) { await deleteRow(row); }
  else if (chosen === "copy-path") { await navigator.clipboard.writeText(path); }
  else if (chosen === "show") { await invoke("show-in-folder", path); }
}

// ----- wiring -----

tree.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  void contextMenu();
});

// Arrow keys move through the tree, Right/Left open and close folders, Enter opens, F2 renames, Delete deletes.
tree.addEventListener("keydown", (event) => {
  const index = rows.findIndex((row) => row.path === selected);
  const row = rows[index];
  const select = (next?: Row) => {
    if (!next) { return; }
    selected = next.path;
    void render().then(() => {
      const element = tree.querySelector<HTMLElement>(".tree-row.selected");
      element?.focus();
      element?.scrollIntoView({ block: "nearest" });
    });
  };
  if (event.key === "ArrowDown") { select(rows[index + 1] ?? rows[0]); }
  else if (event.key === "ArrowUp") { select(rows[index - 1] ?? rows[0]); }
  else if (event.key === "ArrowRight" && row?.directory && !expanded.has(row.path)) { void choose(row); }
  else if (event.key === "ArrowLeft" && row?.directory && expanded.has(row.path)) { void choose(row); }
  else if (event.key === "ArrowLeft" && row) { select(rows.find((candidate) => candidate.path === dirname(row.path))); }
  else if (event.key === "Enter" && row) { void choose(row); }
  else if (event.key === "F2" && row) { void renameRow(row); }
  else if (event.key === "Delete" && row) { void deleteRow(row); }
  else { return; }
  event.preventDefault();
});

document.getElementById("explorer-new-file")!.addEventListener("click", () => void create(false));
document.getElementById("explorer-new-folder")!.addEventListener("click", () => void create(true));
document.getElementById("explorer-refresh")!.addEventListener("click", () => {
  void Promise.all([...expanded].map(load)).then(render);
});
document.getElementById("explorer-collapse")!.addEventListener("click", () => {
  if (root) { collapse(root); }
  void render();
});

window.app.on("file-changed", (value) => {
  const folder = String(value);
  if (expanded.has(folder)) { void load(folder).then(render); }
});

// The active file is marked in the tree.
onEditorsChanged(() => {
  if (activeTab?.doc.path !== shownActive) { void render(); }
});
