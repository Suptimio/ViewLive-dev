// PDF export: the page is printed by a Chromium-based browser in the background (headless), the same
// engine that renders the webview, so the PDF looks like the paper and keeps its text as text.
// An installed Chrome, Edge, Chromium or Brave is used; without one, a Chromium can be downloaded once.
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser } from "puppeteer-core" with { "resolution-mode": "import" };
import * as vscode from "vscode";

/** A PDF page side may be at most 200 inches (14400 pt, 19200 CSS pixels). */
const maxPageSide = 19200;

/** Where the usual Chromium-based browsers are installed. */
function browserPaths(): string[] {
  if (process.platform === "win32") {
    const roots = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA];
    const files = [
      "Google/Chrome/Application/chrome.exe",
      "Microsoft/Edge/Application/msedge.exe",
      "Chromium/Application/chrome.exe",
      "BraveSoftware/Brave-Browser/Application/brave.exe",
    ];
    return roots.flatMap((root) => (root ? files.map((file) => path.join(root, file)) : []));
  }
  if (process.platform === "darwin") {
    const apps = [
      "Google Chrome.app/Contents/MacOS/Google Chrome",
      "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "Chromium.app/Contents/MacOS/Chromium",
      "Brave Browser.app/Contents/MacOS/Brave Browser",
    ];
    return ["/Applications", path.join(os.homedir(), "Applications")].flatMap((root) =>
      apps.map((app) => path.join(root, app)),
    );
  }
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"];
  const directories = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  return names.flatMap((name) => directories.map((directory) => path.join(directory, name)));
}

/** The downloaded Chromium lives in the extension's own storage. */
function downloadFolder(context: vscode.ExtensionContext): string {
  return path.join(context.globalStorageUri.fsPath, "chromium");
}

/** An installed browser, else the downloaded one, else undefined. */
async function findBrowser(context: vscode.ExtensionContext): Promise<string | undefined> {
  const installed = browserPaths().find((file) => existsSync(file));
  if (installed) {
    return installed;
  }
  // ES modules: loaded with import() (esbuild still bundles them).
  const { getInstalledBrowsers } = await import("@puppeteer/browsers");
  const downloaded = await getInstalledBrowsers({ cacheDir: downloadFolder(context) });
  return downloaded.find((browser) => existsSync(browser.executablePath))?.executablePath;
}

/** Downloads chrome-headless-shell after asking; undefined when the user declines. */
async function downloadBrowser(context: vscode.ExtensionContext): Promise<string | undefined> {
  const choice = await vscode.window.showInformationMessage(
    "PDF export needs Chrome, Edge or Chromium, and none was found. Download a Chromium for ViewLive once (about 100 MB)?",
    { modal: true },
    "Download",
  );
  if (choice !== "Download") {
    void vscode.window.showWarningMessage(
      "No PDF without a Chromium browser. To export without one, choose “HTML page” as the file type.",
    );
    return undefined;
  }
  const { Browser, detectBrowserPlatform, install, resolveBuildId } = await import("@puppeteer/browsers");
  const platform = detectBrowserPlatform();
  if (!platform) {
    throw new Error(`There is no Chromium download for ${process.platform} ${process.arch}.`);
  }
  const buildId = await resolveBuildId(Browser.CHROMEHEADLESSSHELL, platform, "stable");
  const installed = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "ViewLive: downloading Chromium" },
    (progress) => {
      let reported = 0;
      return install({
        browser: Browser.CHROMEHEADLESSSHELL,
        buildId,
        platform,
        cacheDir: downloadFolder(context),
        downloadProgressCallback: (downloaded, total) => {
          const percent = Math.floor((downloaded / total) * 100);
          if (percent > reported) {
            progress.report({ increment: percent - reported, message: `${percent} %` });
            reported = percent;
          }
        },
      });
    },
  );
  return installed.executablePath;
}

/** After the first PDF with a downloaded Chromium: keep it for later exports or remove it again. */
async function askToKeep(context: vscode.ExtensionContext): Promise<void> {
  const choice = await vscode.window.showInformationMessage(
    "Keep the downloaded Chromium (about 100 MB) for later PDF exports?",
    "Keep",
    "Remove",
  );
  if (choice === "Remove") {
    await rm(downloadFolder(context), { recursive: true, force: true });
    void vscode.window.showInformationMessage("The downloaded Chromium was removed.");
  }
}

/** Prints `html` into a PDF with one page as large as the document (longer ones shrink to fit). */
export async function printPdf(
  html: string,
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
): Promise<Uint8Array | undefined> {
  let executablePath = await findBrowser(context);
  const justDownloaded = !executablePath;
  executablePath ??= await downloadBrowser(context);
  if (!executablePath) {
    return undefined;
  }

  // A file, not page.setContent(): its images, fonts and links load like in a browser tab.
  const folder = await mkdtemp(path.join(os.tmpdir(), "viewlive-export-"));
  const file = path.join(folder, "export.html");
  // Started inside the try: the folder is also removed when the browser does not start.
  let browser: Browser | undefined;
  let pdf: Uint8Array;
  try {
    await writeFile(file, html, "utf8");
    const { launch } = await import("puppeteer-core");
    // Edge restarts itself when it inherits a Windows compatibility layer (__COMPAT_LAYER), and the browser
    // started here would be gone ("Failed to launch the browser process: Code: 0"). Others ignore the switch.
    browser = await launch({ executablePath, headless: true, args: ["--edge-skip-compat-layer-relaunch"] });
    const page = await browser.newPage();
    // Print what the screen shows, not the browser's print adjustments.
    await page.emulateMediaType("screen");
    await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
    // Links to files are relative to the Markdown file, not to this temporary copy.
    const documentFolder = JSON.stringify(pathToFileURL(path.dirname(document.fileName) + path.sep).href);
    await page.evaluate(`for (const link of document.querySelectorAll("a[href]")) {
      const href = link.getAttribute("href");
      if (!/^([a-z][a-z0-9+.-]*:|#)/i.test(href)) link.href = new URL(href, ${documentFolder}).href;
    }`);
    // Runs in the page (a string: the extension has no DOM types).
    // Every embedded font loaded first: fonts.ready alone does not wait for a font that layout has
    // not asked for yet, and the print would use a fallback (e.g. small math operators).
    const size = await page.evaluate<[], () => Promise<{ width: number; height: number }>>(`(async () => {
      await Promise.all([...document.fonts].map((font) => font.load().catch(() => undefined)));
      await document.fonts.ready;
      // The paper, not the window: a short document would get the rest of the window as page.
      const paper = document.querySelector(".paper").getBoundingClientRect();
      return { width: Math.ceil(paper.right), height: Math.ceil(paper.bottom) };
    })()`);
    const scale = Math.max(0.1, Math.min(1, maxPageSide / size.height));
    pdf = await page.pdf({
      width: `${Math.ceil(size.width * scale)}px`,
      height: `${Math.ceil(size.height * scale)}px`,
      scale,
      printBackground: true,
      pageRanges: "1",
    });
  } finally {
    await browser?.close();
    await rm(folder, { recursive: true, force: true });
  }
  // Only now: a running browser's files cannot be removed (Windows).
  if (justDownloaded) {
    void askToKeep(context).catch((error: unknown) => {
      void vscode.window.showErrorMessage(`ViewLive could not remove the downloaded Chromium: ${String(error)}`);
    });
  }
  return pdf;
}
