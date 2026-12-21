// The ViewLive app: one window (src/shell/) holding an editor page (webview/) per open file.
// Electron runs it natively on Wayland when a Wayland session is there (else X11), and on Windows and macOS.
//
// viewlive://shell/...        the window's own page (dist/shell), the only one with the app API (preload.ts)
// viewlive://local/editor/... the editor page (dist/webview), shown in an iframe per tab
// viewlive://local/file/...   files below an opened folder (images, videos of the document)
// Editor and files share one origin, like VS Code's webview resources (the export embeds them).
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, shell } from "electron";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, renameSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

protocol.registerSchemesAsPrivileged([
  {
    scheme: "viewlive",
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true },
  },
]);

const distFolder = __dirname;
let window: BrowserWindow | undefined;
/** The window may close: unsaved files were handled by the shell. */
let closing = false;

// ----- stored state (preferences, page settings, session, settings) -----

const storeFile = () => path.join(app.getPath("userData"), "state.json");
let store: Record<string, unknown> = {};
let storeTimer: NodeJS.Timeout | undefined;

function loadStore(): void {
  try {
    const value: unknown = JSON.parse(readFileSync(storeFile(), "utf8"));
    if (typeof value === "object" && value !== null) { store = value as Record<string, unknown>; }
  } catch {
    // First start, or an unreadable file: start empty.
  }
}

/** Written through a temporary file: a crash while writing keeps the old state. */
function flushStore(): void {
  clearTimeout(storeTimer);
  storeTimer = undefined;
  const file = storeFile();
  writeFileSync(`${file}.tmp`, JSON.stringify(store));
  renameSync(`${file}.tmp`, file);
}

// ----- the viewlive:// protocol -----

/** Folders whose files the editor pages may load (opened folders and the folders of open files). */
const allowedRoots = new Set<string>();

/** `relative` inside `base`, or undefined when it leads out of it. */
function inside(base: string, relative: string): string | undefined {
  const file = path.resolve(base, relative);
  const rest = path.relative(base, file);
  return rest.startsWith("..") || path.isAbsolute(rest) ? undefined : file;
}

/** The editor page with its Content Security Policy, script nonces and the saved preferences. */
async function editorPage(): Promise<Response> {
  const html = await readFile(path.join(distFolder, "webview", "index.html"), "utf8");
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
  const source = "viewlive://local";
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri ${source}; connect-src ${source}; img-src ${source} https: http: data:; media-src ${source} https: http: data:; style-src ${source} 'unsafe-inline'; font-src ${source}; script-src ${source} 'nonce-${nonce}' 'unsafe-eval' 'wasm-unsafe-eval';">`;
  // Embedded as inert JSON so the page can apply saved styles before the first paint.
  const preferences = JSON.stringify(store.preferences ?? {})
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
  const page = html
    .replace("<head>", `<head>\n${csp}\n<script type="application/json" id="viewlive-preferences">${preferences}</script>`)
    .replace(/<script\b(?![^>]*\bnonce=)([^>]*)>/g, `<script nonce="${nonce}"$1>`);
  return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
}

async function serve(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const pathname = decodeURIComponent(url.pathname);
  let file: string | undefined;
  if (url.host === "shell") {
    file = inside(path.join(distFolder, "shell"), `.${pathname}`);
  } else if (url.host === "local" && pathname === "/editor/index.html") {
    return editorPage();
  } else if (url.host === "local" && pathname.startsWith("/editor/")) {
    file = inside(path.join(distFolder, "webview"), `.${pathname.slice("/editor".length)}`);
  } else if (url.host === "local" && url.pathname.startsWith("/file/")) {
    const candidate = fileURLToPath(`file://${url.pathname.slice("/file".length)}`);
    file = [...allowedRoots].some((root) => inside(root, candidate)) ? candidate : undefined;
  }
  if (!file || !existsSync(file)) {
    return new Response("Not found", { status: 404 });
  }
  // Range requests (video seeking) are answered by the file loader.
  return net.fetch(pathToFileURL(file).href, { headers: request.headers });
}

// ----- PDF export -----

/** A PDF page side may be at most 200 inches (19200 CSS pixels). */
const maxPageSide = 19200;

/** Prints the exported page into a PDF with one page as large as the document (longer ones shrink to fit). */
async function printPdf(html: string, documentPath: string): Promise<Uint8Array> {
  // A file, not a data URL: its images, fonts and links load like in a browser tab.
  const folder = await mkdtemp(path.join(os.tmpdir(), "viewlive-export-"));
  const printer = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    const file = path.join(folder, "export.html");
    await writeFile(file, html, "utf8");
    await printer.loadFile(file);
    // Links to files are relative to the Markdown file, not to this temporary copy.
    const documentFolder = JSON.stringify(pathToFileURL(path.dirname(documentPath) + path.sep).href);
    await printer.webContents.executeJavaScript(`for (const link of document.querySelectorAll("a[href]")) {
      const href = link.getAttribute("href");
      if (!/^([a-z][a-z0-9+.-]*:|#)/i.test(href)) link.href = new URL(href, ${documentFolder}).href;
    }`);
    // Every embedded font loaded first: fonts.ready alone does not wait for a font that layout has
    // not asked for yet, and the print would use a fallback (e.g. small math operators).
    const size = (await printer.webContents.executeJavaScript(`(async () => {
      await Promise.all([...document.fonts].map((font) => font.load().catch(() => undefined)));
      await document.fonts.ready;
      // The paper, not the window: a short document would get the rest of the window as page.
      const paper = document.querySelector(".paper").getBoundingClientRect();
      return { width: Math.ceil(paper.right), height: Math.ceil(paper.bottom) };
    })()`)) as { width: number; height: number };
    const scale = Math.max(0.1, Math.min(1, maxPageSide / size.height));
    return await printer.webContents.printToPDF({
      pageSize: { width: Math.ceil(size.width * scale) / 96, height: Math.ceil(size.height * scale) / 96 },
      scale,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      printBackground: true,
      pageRanges: "1",
    });
  } finally {
    printer.destroy();
    await rm(folder, { recursive: true, force: true });
  }
}

// ----- file access for the shell -----

/**
 * Link completion: files below `root` (without node_modules and .git, at most 5000) except `exclude`,
 * relative to the folder `from`, with "/".
 */
async function listFiles(root: string, from: string, exclude?: string): Promise<string[]> {
  const files: string[] = [];
  const folders = [root];
  while (folders.length && files.length < 5000) {
    const folder = folders.shift()!;
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git") { continue; }
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) { folders.push(file); }
      else if (files.length < 5000 && file !== exclude) { files.push(path.relative(from, file).split(path.sep).join("/")); }
    }
  }
  return files;
}

const dialogFilters: Record<string, Electron.FileFilter[]> = {
  markdown: [{ name: "Markdown", extensions: ["md", "markdown"] }, { name: "All files", extensions: ["*"] }],
  css: [{ name: "CSS", extensions: ["css"] }],
};

const watchers = new Map<string, FSWatcher>();

/** Tells the shell when `file` changes on disk (an editor elsewhere, git, a CSS file being edited). */
function watchFile(file: string): void {
  if (watchers.has(file)) { return; }
  try {
    let timer: NodeJS.Timeout | undefined;
    const watcher = watch(file, () => {
      // Editors write in several steps: one notice after they are done.
      clearTimeout(timer);
      timer = setTimeout(() => window?.webContents.send("file-changed", file), 100);
    });
    watcher.on("error", () => unwatchFile(file));
    watchers.set(file, watcher);
  } catch {
    // Not there (yet): nothing to watch.
  }
}

function unwatchFile(file: string): void {
  watchers.get(file)?.close();
  watchers.delete(file);
}

// ----- git and the terminal of the Git section (src/shell/git.ts) -----

/** Git and terminal commands never wait for typed input: no password prompt, no pager, no editor. */
const commandEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_PAGER: "cat", PAGER: "cat", GIT_EDITOR: "true", TERM: "dumb" };

type GitResult = { code: number; stdout: string; stderr: string };

/** Runs git with `args` in `cwd`; a failing command is a result (code, its message), not an error. */
function runGit(cwd: string, args: string[]): Promise<GitResult> {
  if (!Array.isArray(args) || !args.every((arg) => typeof arg === "string")) { throw new Error("Invalid git arguments."); }
  return new Promise((resolve) => {
    execFile("git", args, { cwd, env: commandEnv, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === "number" ? error.code : -1) : 0;
      // -1: git itself could not be started (not installed).
      resolve({ code, stdout, stderr: code === -1 ? String(error?.message) : stderr });
    });
  });
}

/** The terminal's command (one at a time); its output goes to the shell as "terminal" events. */
let terminal: ChildProcess | undefined;

function runCommand(cwd: string, command: string): void {
  if (terminal) { throw new Error("A command is still running."); }
  const windows = process.platform === "win32";
  const child = spawn(
    windows ? "cmd.exe" : process.env.SHELL || "/bin/sh",
    windows ? ["/d", "/s", "/c", command] : ["-c", command],
    // Its own process group, so Stop also ends what the shell started.
    { cwd, env: commandEnv, stdio: ["ignore", "pipe", "pipe"], detached: !windows, windowsVerbatimArguments: windows },
  );
  terminal = child;
  const send = (value: { data?: string; error?: boolean; exit?: number | string }) => window?.webContents.send("terminal", value);
  let ended = false;
  const end = (exit: number | string) => {
    if (ended) { return; }
    ended = true;
    if (terminal === child) { terminal = undefined; }
    send({ exit });
  };
  child.stdout!.setEncoding("utf8");
  child.stderr!.setEncoding("utf8");
  child.stdout!.on("data", (data: string) => send({ data }));
  child.stderr!.on("data", (data: string) => send({ data, error: true }));
  child.on("error", (error) => {
    send({ data: `${error.message}\n`, error: true });
    end(-1);
  });
  child.on("close", (code, signal) => end(code ?? signal ?? -1));
}

function stopCommand(): void {
  if (!terminal?.pid) { return; }
  try {
    if (process.platform === "win32") { terminal.kill(); }
    else { process.kill(-terminal.pid, "SIGTERM"); }
  } catch {
    // Ended already.
  }
}

/** Everything the shell may ask for (preload.ts passes the calls through). */
const handlers: Record<string, (...args: never[]) => unknown> = {
  "read-text": (file: string) => readFile(file, "utf8"),
  "write-text": (file: string, text: string) => writeFile(file, text, "utf8"),
  "write-binary": (file: string, data: Uint8Array) => writeFile(file, data),
  "create-file": (file: string) => writeFile(file, "", { flag: "wx" }),
  "create-folder": (folder: string) => mkdir(folder),
  rename: (from: string, to: string) => rename(from, to),
  trash: (file: string) => shell.trashItem(file),
  stat: async (file: string) => {
    const info = await stat(file).catch(() => undefined);
    return info ? { directory: info.isDirectory() } : undefined;
  },
  "read-folder": async (folder: string) => {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries
      .filter((entry) => entry.name !== ".git")
      .map((entry) => ({ name: entry.name, directory: entry.isDirectory() }));
  },
  "list-files": listFiles,
  git: runGit,
  "terminal-run": runCommand,
  "terminal-stop": stopCommand,
  join: (...parts: string[]) => path.join(...parts),
  home: () => os.homedir(),
  /** Lets the editor pages load files below `root`; returns the URL of the folder `folder` for them. */
  "allow-root": (root: string, folder: string) => {
    allowedRoots.add(path.resolve(root));
    return `viewlive://local/file${pathToFileURL(path.resolve(folder)).pathname.replace(/\/?$/, "/")}`;
  },
  watch: watchFile,
  unwatch: unwatchFile,
  "open-dialog": async (kind: "folder" | "markdown" | "css") => {
    const result = await dialog.showOpenDialog(window!, {
      properties: kind === "folder" ? ["openDirectory"] : ["openFile", "multiSelections"],
      filters: dialogFilters[kind] ?? [],
    });
    return result.canceled ? [] : result.filePaths;
  },
  "save-dialog": async (options: Electron.SaveDialogOptions) => {
    const result = await dialog.showSaveDialog(window!, options);
    return result.canceled ? undefined : result.filePath;
  },
  "message-box": async (options: Electron.MessageBoxOptions) => (await dialog.showMessageBox(window!, options)).response,
  "open-external": (url: string) => {
    if (/^(https?|mailto):/i.test(url)) { return shell.openExternal(url); }
  },
  "open-path": (file: string) => shell.openPath(file),
  "show-in-folder": (file: string) => shell.showItemInFolder(file),
  "export-pdf": printPdf,
  "store-get": (key: string) => store[key],
  "store-set": (key: string, value: unknown) => {
    store[key] = value;
    clearTimeout(storeTimer);
    storeTimer = setTimeout(flushStore, 300);
  },
  "set-theme": (theme: "system" | "light" | "dark") => {
    nativeTheme.themeSource = theme;
  },
  "set-title": (title: string) => window?.setTitle(title),
  "context-menu": (items: { id: string; label: string }[]) =>
    new Promise<string | undefined>((resolve) => {
      let chosen: string | undefined;
      Menu.buildFromTemplate(
        items.map((item) => (item.id === "-" ? { type: "separator" } : { label: item.label, click: () => (chosen = item.id) })),
      ).popup({ window, callback: () => resolve(chosen) });
    }),
  "initial-paths": () => pathsFrom(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd()),
  "close-window": () => {
    closing = true;
    window?.close();
  },
};

/** Command-line arguments that are existing files or folders, as absolute paths. */
function pathsFrom(args: string[], directory: string): string[] {
  return args
    .filter((arg) => !arg.startsWith("-"))
    .map((arg) => path.resolve(directory, arg))
    .filter((file) => existsSync(file));
}

// ----- window and menu -----

/** Menu entries go to the shell (src/shell/shell.ts, `commands`). */
const command = (id: string) => () => window?.webContents.send("command", id);

function buildMenu(): Menu {
  // The keys are shown, not registered: the shell handles its shortcuts (src/shell/shell.ts, `shortcut`),
  // and copy and paste stay the pages' own keys.
  const noKey = { registerAccelerator: false };
  return Menu.buildFromTemplate([
    {
      label: "&File",
      submenu: [
        { label: "New File", accelerator: "CmdOrCtrl+N", ...noKey, click: command("new-file") },
        { type: "separator" },
        { label: "Open File…", accelerator: "CmdOrCtrl+O", ...noKey, click: command("open-file") },
        { label: "Open Folder…", accelerator: "CmdOrCtrl+Shift+O", ...noKey, click: command("open-folder") },
        { type: "separator" },
        { label: "Save", accelerator: "CmdOrCtrl+S", ...noKey, click: command("save") },
        { label: "Save As…", accelerator: "CmdOrCtrl+Shift+S", ...noKey, click: command("save-as") },
        { label: "Save All", accelerator: "CmdOrCtrl+Alt+S", ...noKey, click: command("save-all") },
        { type: "separator" },
        { label: "Export…", accelerator: "CmdOrCtrl+E", ...noKey, click: command("export") },
        { type: "separator" },
        { label: "Close Editor", accelerator: "CmdOrCtrl+W", ...noKey, click: command("close-editor") },
        { label: "Close Folder", click: command("close-folder") },
        { type: "separator" },
        { label: "Exit", accelerator: "CmdOrCtrl+Q", ...noKey, click: () => window?.close() },
      ],
    },
    {
      label: "&Edit",
      submenu: [
        { label: "Undo", accelerator: "CmdOrCtrl+Z", ...noKey, click: command("undo") },
        { label: "Redo", accelerator: "CmdOrCtrl+Y", ...noKey, click: command("redo") },
        { type: "separator" },
        { role: "cut", ...noKey },
        { role: "copy", ...noKey },
        { role: "paste", ...noKey },
        { role: "selectAll", ...noKey },
        { type: "separator" },
        { label: "Find", accelerator: "CmdOrCtrl+F", ...noKey, click: command("find") },
      ],
    },
    {
      label: "&View",
      submenu: [
        { label: "Files", accelerator: "CmdOrCtrl+Shift+E", ...noKey, click: command("show-files") },
        { label: "Git", accelerator: "CmdOrCtrl+Shift+G", ...noKey, click: command("show-git") },
        { label: "Tools", click: command("show-tools") },
        { label: "Styles", accelerator: "CmdOrCtrl+,", ...noKey, click: command("show-styles") },
        { label: "Toggle Sidebar", accelerator: "CmdOrCtrl+B", ...noKey, click: command("toggle-sidebar") },
        { type: "separator" },
        { label: "Split Editor", accelerator: "CmdOrCtrl+\\", ...noKey, click: command("split-editor") },
        { label: "Next Editor", accelerator: "CmdOrCtrl+PageDown", ...noKey, click: command("next-editor") },
        { label: "Previous Editor", accelerator: "CmdOrCtrl+PageUp", ...noKey, click: command("previous-editor") },
        { type: "separator" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { role: "resetZoom" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "&Help",
      submenu: [
        {
          label: "About ViewLive",
          click: () =>
            void dialog.showMessageBox(window!, {
              title: "About ViewLive",
              message: `ViewLive ${app.getVersion()}`,
              detail: `A live Markdown editor.\n\nViewLive: Zlib license. Electron ${process.versions.electron}: MIT license; Chromium and the other bundled components: see LICENSES.chromium.html and THIRD_PARTY_NOTICES.md.\n\nPlatform: ${process.platform} (${process.env.WAYLAND_DISPLAY ? "Wayland" : process.env.DISPLAY ? "X11" : "native"})`,
            }),
        },
      ],
    },
  ]);
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 560,
    minHeight: 360,
    title: "ViewLive",
    icon: path.join(distFolder, "shell", "icon.png"),
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1f1f1f" : "#ffffff",
    show: false,
    webPreferences: { preload: path.join(distFolder, "preload.js"), sandbox: true, spellcheck: false },
  });
  window.once("ready-to-show", () => window?.show());
  // Only the shell page lives here: links open in the system browser, nothing navigates away.
  window.webContents.setWindowOpenHandler(({ url }) => {
    void handlers["open-external"]!(url as never);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-frame-navigate", (event) => {
    if (!event.isMainFrame && !event.url.startsWith("viewlive://local/editor/") && !event.url.startsWith("about:")) {
      event.preventDefault();
    }
  });
  // Closing asks the shell first: it offers to save changed files, then calls "close-window".
  window.on("close", (event) => {
    if (closing) { return; }
    event.preventDefault();
    window?.webContents.send("command", "close-window");
  });
  window.on("closed", () => (window = undefined));
  void window.loadURL("viewlive://shell/index.html");
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Opening a file while ViewLive runs: it goes to the open window.
  app.on("second-instance", (_event, args, directory) => {
    const paths = pathsFrom(args.slice(1), directory);
    if (paths.length) { window?.webContents.send("open-paths", paths); }
    if (window?.isMinimized()) { window.restore(); }
    window?.focus();
  });
  void app.whenReady().then(() => {
    loadStore();
    const theme = (store.preferences as { theme?: string } | undefined)?.theme;
    nativeTheme.themeSource = theme === "light" || theme === "dark" ? theme : "system";
    protocol.handle("viewlive", serve);
    for (const [channel, handler] of Object.entries(handlers)) {
      ipcMain.handle(channel, (event, ...args) => {
        // Only the shell page may use the app API.
        if (event.senderFrame?.url.startsWith("viewlive://shell/")) { return handler(...(args as never[])); }
        throw new Error("Not allowed.");
      });
    }
    Menu.setApplicationMenu(buildMenu());
    createWindow();
  });
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", () => {
    stopCommand();
    if (storeTimer) { flushStore(); }
  });
}
