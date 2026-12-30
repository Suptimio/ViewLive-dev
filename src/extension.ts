// Extension side of ViewLive: opens .md files in the ViewLive webview (webview/), keeps the
// TextDocument and the webview in sync and answers the webview's requests (links, file lists,
// export, preferences, custom stylesheets).
import * as path from "node:path";
import { readFile } from "node:fs/promises";
import * as vscode from "vscode";
import { exportDocument } from "./export/exporter";

/** Messages from the webview (mirrors `ExtensionMessage` in webview/src/host/host.ts). */
type WebviewMessage =
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "edit"; previousText: string; text: string }
  | { type: "export"; html: string }
  | { type: "export-error"; message: string }
  | { type: "preferences"; preferences: Preferences }
  | { type: "open-link"; href: string }
  | { type: "read-markdown"; id: number; href: string }
  | { type: "list-files" }
  | { type: "page-settings"; settings: PageSettings };

/** A file of `viewlive.customStylesheets`, sent to the webview as text. */
type Stylesheet = { name: string; text: string };

/** Style choices shared by every ViewLive editor and kept across sessions. */
type Preferences = {
  theme?: "system" | "light" | "dark";
  profile?: "basic" | "github" | "gitlab" | "vscode" | "custom";
  customCss?: string;
  customCssDraft?: string;
  footnotes?: { links?: boolean; keywords?: boolean; words?: { word: string; text: string; on: boolean }[] };
  docked?: { tools?: boolean; styles?: boolean };
};

/** Footnote switches of one document (workspaceState, per URI); unset: the global ones. */
type PageSettings = { links?: boolean; keywords?: boolean };

/** Only the two switches, each only when a boolean. */
function sanitizeSwitches(value: unknown): PageSettings {
  const input = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const settings: PageSettings = {};
  if (typeof input.links === "boolean") {
    settings.links = input.links;
  }
  if (typeof input.keywords === "boolean") {
    settings.keywords = input.keywords;
  }
  return settings;
}

/** Keyword entries kept: at most this many, each text at most `maxKeywordText` long. */
const maxKeywords = 500;
const maxKeywordText = 2000;

/** globalState key of the preferences. */
const preferencesKey = "viewlive.preferences";
/** Longer CSS (applied or draft) is not stored. */
const maxStoredCss = 512 * 1024;

/** Keeps only known fields with valid values: preferences come from the webview and from storage. */
function sanitizePreferences(value: unknown): Preferences {
  if (typeof value !== "object" || value === null) {
    return {};
  }
  const input = value as Record<string, unknown>;
  const preferences: Preferences = {};
  if (input.theme === "system" || input.theme === "light" || input.theme === "dark") {
    preferences.theme = input.theme;
  }
  if (
    input.profile === "basic" ||
    input.profile === "github" ||
    input.profile === "gitlab" ||
    input.profile === "vscode" ||
    input.profile === "custom"
  ) {
    preferences.profile = input.profile;
  }
  if (typeof input.customCss === "string" && input.customCss.length <= maxStoredCss) {
    preferences.customCss = input.customCss;
  }
  if (typeof input.customCssDraft === "string" && input.customCssDraft.length <= maxStoredCss) {
    preferences.customCssDraft = input.customCssDraft;
  }
  if (typeof input.footnotes === "object" && input.footnotes !== null) {
    const footnotes = input.footnotes as Record<string, unknown>;
    const words = Array.isArray(footnotes.words)
      ? footnotes.words
          .filter(
            (entry): entry is { word: string; text: string; on: boolean } =>
              typeof entry === "object" &&
              entry !== null &&
              typeof entry.word === "string" &&
              typeof entry.text === "string" &&
              typeof entry.on === "boolean" &&
              entry.word.length <= maxKeywordText &&
              entry.text.length <= maxKeywordText,
          )
          .slice(0, maxKeywords)
          .map(({ word, text, on }) => ({ word, text, on }))
      : undefined;
    preferences.footnotes = { ...sanitizeSwitches(footnotes), ...(words ? { words } : {}) };
  }
  if (typeof input.docked === "object" && input.docked !== null) {
    const docked = input.docked as Record<string, unknown>;
    preferences.docked = {
      ...(typeof docked.tools === "boolean" ? { tools: docked.tools } : {}),
      ...(typeof docked.styles === "boolean" ? { styles: docked.styles } : {}),
    };
  }
  return preferences;
}

/** One open ViewLive editor panel (a document may be open in several). */
type EditorState = {
  panel: vscode.WebviewPanel;
  document: vscode.TextDocument;
  /** Webview URI of the document's folder: relative images in the document resolve against it. */
  documentBaseUri: string;
  /** Workspace folder (or the document's folder): links may read files below it. */
  resourceRoot: vscode.Uri;
  /** The webview has sent "ready"; messages sent before that would be lost. */
  ready: boolean;
  /** Edits from the webview, applied one after another in arrival order. */
  editQueue: Promise<void>;
};

/** The webview only works with "\n"; VS Code converts edits back to the file's own line endings. */
export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/**
 * A custom *text* editor: the TextDocument stays the single source of truth, so saving, undo,
 * dirty state and external changes are handled by VS Code. The webview only shows and edits it.
 */
class MarkdownEditorProvider implements vscode.CustomTextEditorProvider {
  private readonly editors = new Set<EditorState>();
  private readonly reportedStylesheetErrors = new Set<string>();

  constructor(private readonly context: vscode.ExtensionContext) {}

  /** Sets up one editor panel: webview page, message handling and document sync. */
  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
  ): Promise<void> {
    const documentDirectory = vscode.Uri.joinPath(document.uri, "..");
    const resourceRoot =
      vscode.workspace.getWorkspaceFolder(document.uri)?.uri ??
      documentDirectory;
    const documentBaseUri = `${panel.webview.asWebviewUri(documentDirectory).toString()}/`;
    const state: EditorState = {
      panel,
      document,
      documentBaseUri,
      resourceRoot,
      ready: false,
      editQueue: Promise.resolve(),
    };
    this.editors.add(state);
    panel.onDidDispose(() => this.editors.delete(state), null, this.context.subscriptions);

    panel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, "dist", "webview"),
        resourceRoot,
      ],
    };
    panel.webview.html = await this.getHtml(panel.webview);

    panel.webview.onDidReceiveMessage(
      (message: WebviewMessage) => {
        if (message.type === "ready") {
          state.ready = true;
          // The HTML carries the preferences from when it was built; another tab may have
          // changed them while this one was loading.
          void panel.webview.postMessage({ type: "preferences", preferences: this.getPreferences() });
          void panel.webview.postMessage({ type: "page-settings", settings: this.getPageSettings(document) });
          void this.sendDocument(state);
          void this.sendStylesheets(state);
          return;
        }
        if (message.type === "error") {
          const detail = `ViewLive could not start for ${path.basename(document.fileName)}: ${message.message}`;
          console.error(detail);
          void vscode.window.showErrorMessage(detail);
          return;
        }
        if (message.type === "open-link" && typeof message.href === "string") {
          void this.openLink(state, message.href);
          return;
        }
        if (message.type === "read-markdown" && typeof message.href === "string") {
          void this.readLinkedMarkdown(state, message.id, message.href);
          return;
        }
        if (message.type === "list-files") {
          void this.listFiles(state);
          return;
        }
        if (message.type === "page-settings") {
          void this.savePageSettings(state, message.settings);
          return;
        }
        if (message.type === "preferences") {
          void this.savePreferences(state, message.preferences);
          return;
        }
        if (message.type === "export-error") {
          void vscode.window.showErrorMessage(`ViewLive could not prepare the export: ${message.message}`);
          return;
        }
        if (message.type === "export" && typeof message.html === "string") {
          void exportDocument(this.context, state.document, message.html).catch((error: unknown) => {
            const detail = `ViewLive could not export: ${String(error)}`;
            console.error(detail);
            void vscode.window.showErrorMessage(detail);
          });
          return;
        }
        if (
          message.type !== "edit" ||
          typeof message.text !== "string" ||
          typeof message.previousText !== "string"
        ) {
          return;
        }
        // A failed edit sends the current text, so the webview shows what the file really holds.
        state.editQueue = state.editQueue
          .then(() => this.applyEdit(state, message))
          .catch(async (error: unknown) => {
            const message = `ViewLive could not save ${path.basename(state.document.fileName)}: ${String(error)}`;
            console.error(message);
            vscode.window.showErrorMessage(message);
            await this.sendDocument(state);
          });
      },
      null,
      this.context.subscriptions,
    );

    // Every change (own edits, undo, another editor, the file changed on disk) goes to the
    // webview; it recognizes the echoes of its own edits and skips them.
    const documentChanges = vscode.workspace.onDidChangeTextDocument((event) => {
      // Saving fires this event too, without changes: sending the text then would overwrite what was
      // typed since the last edit message.
      if (event.contentChanges.length && event.document.uri.toString() === document.uri.toString()) {
        void this.sendDocument(state);
      }
    });
    panel.onDidDispose(() => documentChanges.dispose(), null, this.context.subscriptions);
    // Shown again (tab switched to): the page brings itself up to date with the footnote rules.
    panel.onDidChangeViewState(
      () => {
        if (panel.visible && state.ready) {
          void panel.webview.postMessage({ type: "shown" });
        }
      },
      null,
      this.context.subscriptions,
    );
  }

  /** The saved preferences, sanitized. */
  private getPreferences(): Preferences {
    return sanitizePreferences(this.context.globalState.get(preferencesKey));
  }

  /** Stores the preferences sent by one editor and passes them on to the others. */
  private async savePreferences(source: EditorState, value: unknown): Promise<void> {
    const preferences = sanitizePreferences(value);
    // Keep other open ViewLive editors in sync with the new choice: sent before it is stored, so
    // they change together with the one it came from.
    await Promise.all([
      ...[...this.editors]
        .filter((state) => state !== source && state.ready)
        .map((state) => state.panel.webview.postMessage({ type: "preferences", preferences })),
      this.context.globalState.update(preferencesKey, preferences),
    ]);
  }

  /** The footnote switches stored for `document`. */
  private getPageSettings(document: vscode.TextDocument): PageSettings {
    return sanitizeSwitches(this.context.workspaceState.get(`viewlive.page:${document.uri.toString()}`));
  }

  /** Stores one document's footnote switches and passes them on to its other editors. */
  private async savePageSettings(source: EditorState, value: unknown): Promise<void> {
    const settings = sanitizeSwitches(value);
    const uri = source.document.uri.toString();
    await Promise.all([
      ...[...this.editors]
        .filter((state) => state !== source && state.ready && state.document.uri.toString() === uri)
        .map((state) => state.panel.webview.postMessage({ type: "page-settings", settings })),
      // Nothing set: the key goes away instead of keeping an empty entry per file ever opened.
      this.context.workspaceState.update(`viewlive.page:${uri}`, Object.keys(settings).length ? settings : undefined),
    ]);
  }

  /** Re-sends the custom stylesheets to every open editor (settings or CSS files changed). */
  async refreshStylesheets(): Promise<void> {
    await Promise.all([...this.editors].map((state) => this.sendStylesheets(state)));
  }

  /**
   * Resolves a relative link of the document to a file. Like on GitHub, "/x" is relative to the
   * repository (workspace) root. Fragments and queries are dropped; "#anchor" alone gives undefined.
   */
  private resolveLink(state: EditorState, href: string): vscode.Uri | undefined {
    const target = href.split("#")[0]?.split("?")[0] ?? "";
    if (!target) {
      return undefined;
    }
    let decoded = target;
    try {
      decoded = decodeURIComponent(target);
    } catch {
      // Keep the raw text when it is not valid percent-encoding.
    }
    const base = decoded.startsWith("/") ? state.resourceRoot : vscode.Uri.joinPath(state.document.uri, "..");
    return vscode.Uri.joinPath(base, decoded);
  }

  /** Ctrl+click on a link: web links open in the browser, files in VS Code (Markdown in ViewLive). */
  private async openLink(state: EditorState, href: string): Promise<void> {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      if (/^(https?|mailto):/i.test(href)) {
        await vscode.env.openExternal(vscode.Uri.parse(href));
      }
      return;
    }
    const uri = this.resolveLink(state, href);
    if (!uri) {
      return;
    }
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      if (stat.type & vscode.FileType.Directory) {
        await vscode.commands.executeCommand("revealInExplorer", uri);
        return;
      }
    } catch {
      void vscode.window.showWarningMessage(`ViewLive: the linked file "${href}" does not exist.`);
      return;
    }
    await vscode.commands.executeCommand("vscode.open", uri);
  }

  /** Hover preview of a linked Markdown file. Only files below the resource root are read. */
  private async readLinkedMarkdown(state: EditorState, id: unknown, href: string): Promise<void> {
    // The answer carries the request's id (links.ts matches them up).
    const reply = (data: { text?: string; baseUri?: string; error?: string }) =>
      state.panel.webview.postMessage({ type: "markdown-file", id, ...data });
    const uri = /^[a-z][a-z0-9+.-]*:/i.test(href) ? undefined : this.resolveLink(state, href);
    if (!uri || !/\.(md|markdown)$/i.test(uri.path)) {
      await reply({ error: "Not a Markdown file." });
      return;
    }
    // path.relative also handles Windows drive-letter case ("C:" vs "c:").
    const relative = path.relative(state.resourceRoot.fsPath, uri.fsPath);
    if (uri.scheme !== state.resourceRoot.scheme || relative.startsWith("..") || path.isAbsolute(relative)) {
      await reply({ error: "Only files inside the workspace can be previewed." });
      return;
    }
    let text: string;
    try {
      // An open (possibly unsaved) editor for that file wins over the file on disk.
      const open = vscode.workspace.textDocuments.find((document) => document.uri.toString() === uri.toString());
      text = open ? open.getText() : new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
    } catch {
      await reply({ error: "File not found." });
      return;
    }
    const baseUri = `${state.panel.webview.asWebviewUri(vscode.Uri.joinPath(uri, "..")).toString()}/`;
    await reply({ text: normalizeLineEndings(text), baseUri });
  }

  /** Link completion: files below the resource root, relative to the document's folder. */
  private async listFiles(state: EditorState): Promise<void> {
    const uris = await vscode.workspace.findFiles(
      new vscode.RelativePattern(state.resourceRoot, "**/*"),
      "{**/node_modules/**,**/.git/**}",
      5000,
    );
    const directory = path.dirname(state.document.uri.fsPath);
    const files = uris
      .filter((uri) => uri.toString() !== state.document.uri.toString())
      .map((uri) => path.relative(directory, uri.fsPath).split(path.sep).join("/"));
    await state.panel.webview.postMessage({ type: "files", files });
  }

  /**
   * Replaces the document with the webview's text, but only if the document is still the text the
   * webview edited (`previousText`). Otherwise it changed meanwhile: the webview gets the current text.
   */
  private async applyEdit(
    state: EditorState,
    message: Extract<WebviewMessage, { type: "edit" }>,
  ): Promise<void> {
    if (state.document.isClosed) {
      return;
    }
    if (normalizeLineEndings(state.document.getText()) !== normalizeLineEndings(message.previousText)) {
      await this.sendDocument(state);
      return;
    }

    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      state.document.uri,
      new vscode.Range(state.document.positionAt(0), state.document.positionAt(state.document.getText().length)),
      normalizeLineEndings(message.text),
    );
    const applied = await vscode.workspace.applyEdit(edit);
    if (!applied) {
      vscode.window.showErrorMessage(`ViewLive could not update ${path.basename(state.document.fileName)}.`);
      await this.sendDocument(state);
    }
  }

  /** Sends the document's text; the version lets the webview drop messages that arrive late. */
  private async sendDocument(state: EditorState): Promise<void> {
    if (!state.ready || state.document.isClosed) {
      return;
    }
    await state.panel.webview.postMessage({
      type: "document",
      text: normalizeLineEndings(state.document.getText()),
      baseUri: state.documentBaseUri,
      version: state.document.version,
    });
  }

  /** Reads the files of `viewlive.customStylesheets` (absolute or workspace-relative) and sends their CSS. */
  private async sendStylesheets(state: EditorState): Promise<void> {
    if (!state.ready || state.document.isClosed) {
      return;
    }
    const entries = vscode.workspace
      .getConfiguration("viewlive", state.document.uri)
      .get<string[]>("customStylesheets", []);
    const folder = vscode.workspace.getWorkspaceFolder(state.document.uri);
    const stylesheets: Stylesheet[] = [];

    for (const entry of entries) {
      if (typeof entry !== "string" || !entry.trim()) {
        continue;
      }
      const filePath = path.isAbsolute(entry)
        ? entry
        : folder
          ? path.resolve(folder.uri.fsPath, entry)
          : undefined;
      if (!filePath) {
        this.reportStylesheetError(entry, "relative paths require an open workspace");
        continue;
      }

      try {
        const content = await vscode.workspace.fs.readFile(vscode.Uri.file(filePath));
        stylesheets.push({ name: path.basename(filePath), text: new TextDecoder().decode(content) });
        this.reportedStylesheetErrors.delete(entry);
      } catch (error) {
        this.reportStylesheetError(entry, String(error));
      }
    }

    await state.panel.webview.postMessage({ type: "stylesheets", stylesheets });
  }

  /** Warns once per entry (not on every refresh) until that stylesheet loads again. */
  private reportStylesheetError(entry: string, reason: string): void {
    if (this.reportedStylesheetErrors.has(entry)) {
      return;
    }
    this.reportedStylesheetErrors.add(entry);
    const message = `ViewLive could not load stylesheet "${entry}": ${reason}`;
    console.error(message);
    void vscode.window.showWarningMessage(message);
  }

  /**
   * The built webview page (dist/webview/index.html, see vite.config.mjs) with a <base> for its
   * assets, the Content Security Policy, a nonce on every script and the saved preferences.
   */
  private async getHtml(webview: vscode.Webview): Promise<string> {
    const root = vscode.Uri.joinPath(this.context.extensionUri, "dist", "webview");
    const html = await readFile(this.context.asAbsolutePath("dist/webview/index.html"), "utf8");
    const nonce = getNonce();
    const baseUri = `${webview.asWebviewUri(root).toString()}/`;
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri ${webview.cspSource}; connect-src ${webview.cspSource}; img-src ${webview.cspSource} https: http: data:; media-src ${webview.cspSource} https: http: data:; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource}; script-src ${webview.cspSource} 'nonce-${nonce}' 'unsafe-eval' 'wasm-unsafe-eval';">`;
    // Embedded as inert JSON so the webview can apply saved styles before the first paint.
    const preferences = JSON.stringify(this.getPreferences())
      .replaceAll("<", "\\u003c")
      .replaceAll(" ", "\\u2028")
      .replaceAll(" ", "\\u2029");
    const preferencesScript = `<script type="application/json" id="viewlive-preferences">${preferences}</script>`;
    return html
      // A function: in a replacement string, "$'" or "$&" in the saved CSS would be expanded.
      .replace("<head>", () => `<head>\n<base href="${baseUri}">\n${csp}\n${preferencesScript}`)
      .replace(/<script\b(?![^>]*\bnonce=)([^>]*)>/g, `<script nonce="${nonce}"$1>`);
  }
}

/** Random value for the CSP: only scripts carrying it (the page's own) may run. */
function getNonce(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let nonce = "";
  for (let index = 0; index < 32; index++) {
    nonce += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return nonce;
}

/** Registers the editor and refreshes custom stylesheets when their setting or any CSS file changes. */
export function activate(context: vscode.ExtensionContext): void {
  const provider = new MarkdownEditorProvider(context);
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider("viewlive.markdown", provider, {
      // enableFindWidget: VS Code's own Ctrl+F search bar inside the editor.
      webviewOptions: { retainContextWhenHidden: true, enableFindWidget: true },
      supportsMultipleEditorsPerDocument: true,
    }),
  );

  // Custom stylesheets follow their setting and every CSS change (typed, saved or on disk).
  const refresh = () => void provider.refreshStylesheets();
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("viewlive.customStylesheets")) {
        refresh();
      }
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document.languageId === "css") {
        refresh();
      }
    }),
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (document.languageId === "css") {
        refresh();
      }
    }),
  );
  const stylesheetWatcher = vscode.workspace.createFileSystemWatcher("**/*.css");
  context.subscriptions.push(
    stylesheetWatcher,
    stylesheetWatcher.onDidChange(refresh),
    stylesheetWatcher.onDidCreate(refresh),
    stylesheetWatcher.onDidDelete(refresh),
  );
}

/** Nothing to clean up: everything is registered in `context.subscriptions`. */
export function deactivate(): void {}
