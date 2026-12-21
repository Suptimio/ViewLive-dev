// The Git section: the branch, the changed files (stage, unstage, commit, pull, push), the history as a
// graph, and a small terminal for everything else. Runs the installed git in the opened folder (src/main.ts:
// "git", "terminal-run"); it never waits for typed input, so a password prompt fails instead of hanging.
import { errorText, invoke, notify } from "./app";
import { openFile } from "./editors";
import { icon } from "./icons";

type Result = { code: number; stdout: string; stderr: string };
/** letter "!": a merge conflict in the file. */
type Change = { path: string; letter: string; staged: boolean };

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const section = byId("git");
const message = byId<HTMLTextAreaElement>("git-message");
const commitButton = byId<HTMLButtonElement>("git-commit");
const output = byId("terminal-output");
const commandInput = byId<HTMLInputElement>("terminal-command");
const stopButton = byId<HTMLButtonElement>("terminal-stop");
const statusBranch = byId<HTMLButtonElement>("status-branch");

let folder: string | undefined;
let changes: Change[] = [];
let upstream = false;
/** A merge stopped for conflicts (MERGE_HEAD exists). */
let merging = false;
let lastFetch = 0;
/** A newer refresh makes the answers of an older one stale. */
let generation = 0;
let busy = false;

const git = (...args: string[]) => invoke<Result>("git", folder ?? ".", args);
const firstLines = (text: string) => text.trim().split("\n").slice(0, 4).join("\n");
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] =>
  Object.assign(document.createElement(tag), { className, textContent: text });

export function setGitFolder(next: string | undefined): void {
  folder = next;
  output.replaceChildren();
  void refreshGit();
}

/** Reads the state of the folder: always the branch (status bar), the rest while the section is shown. */
export async function refreshGit(): Promise<void> {
  const current = ++generation;
  if (!folder) {
    show("Open a folder to see its Git changes and history.", false);
    return;
  }
  const [status, mergeHead] = await Promise.all([
    git("status", "--porcelain=v1", "-z", "--branch", "--untracked-files=all"),
    git("rev-parse", "-q", "--verify", "MERGE_HEAD"),
  ]);
  if (current !== generation) { return; }
  merging = mergeHead.code === 0;
  if (status.code !== 0) {
    const notRepository = /not a git repository/i.test(status.stderr);
    // Otherwise git's own reason, like a folder owned by another user ("dubious ownership").
    show(
      status.code === -1 ? "Git is not installed. Install git to use this section."
        : notRepository ? "This folder is not a Git repository yet."
          : firstLines(status.stderr),
      notRepository,
    );
    return;
  }
  readStatus(status.stdout);
  if (section.hidden) { return; }
  // What others pushed: fetched in the background (at most once a minute), so Pull shows how many commits wait.
  if (upstream && Date.now() - lastFetch > 60_000) {
    lastFetch = Date.now();
    void git("fetch", "--quiet").then((result) => {
      if (result.code === 0) { void refreshGit(); }
    });
  }
  const history = await git("log", "--graph", "--date-order", "--all", "-n", "80", "--format=%x1f%h%x1f%D%x1f%s%x1f%an, %ar");
  if (current !== generation) { return; }
  renderHistory(history.code === 0 ? history.stdout : "");
}

function show(note: string, canInit: boolean): void {
  byId("git-empty").hidden = false;
  byId("git-repo").hidden = true;
  byId("git-note").textContent = note;
  byId("git-init").hidden = !canInit;
  statusBranch.hidden = true;
}

/** "## main...origin/main [ahead 1, behind 2]" and "XY path" entries, separated by NUL. */
function readStatus(text: string): void {
  const entries = text.split("\0");
  const head = entries.shift() ?? "";
  const branch = head.replace(/^## /, "").replace(/^No commits yet on /, "").split("...")[0].split(" ")[0];
  upstream = head.includes("...");
  const ahead = /ahead (\d+)/.exec(head)?.[1] ?? "";
  const behind = /behind (\d+)/.exec(head)?.[1] ?? "";

  changes = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    if (entry.length < 4) { continue; }
    const [x, y, path] = [entry[0], entry[1], entry.slice(3)];
    // A rename is followed by its old name.
    if (x === "R" || x === "C") { index++; }
    if (x === "?") {
      changes.push({ path, letter: "U", staged: false });
      continue;
    }
    // Both sides changed it (UU, AA, DD, AU, UA, DU, UD).
    if (x === "U" || y === "U" || (x === y && (x === "A" || x === "D"))) {
      changes.push({ path, letter: "!", staged: false });
      continue;
    }
    if (x !== " ") { changes.push({ path, letter: x, staged: true }); }
    if (y !== " ") { changes.push({ path, letter: y, staged: false }); }
  }

  byId("git-empty").hidden = true;
  byId("git-repo").hidden = false;
  byId("git-branch").textContent = branch;
  byId("git-ahead").textContent = ahead;
  byId("git-behind").textContent = behind;
  byId("git-push").title = upstream ? `Push${ahead ? ` ${ahead} commits` : ""}` : "Push and track the branch on origin";
  byId("git-pull").title = `Pull${behind ? ` ${behind} commits` : ""}`;
  statusBranch.hidden = false;
  statusBranch.querySelector("span")!.textContent = `${branch}${changes.length ? ` - ${changes.length} changed` : ""}`;
  renderChanges();
}

const letters: Record<string, string> = {
  M: "Changed", A: "Added", D: "Deleted", R: "Renamed", C: "Copied", U: "New, not tracked", T: "Type changed",
  "!": "Conflict: both sides changed it. Keep what is right between the <<<<<<< and >>>>>>> lines, delete the markers, save, then stage it with +",
};

function renderChanges(): void {
  const staged = changes.filter((change) => change.staged);
  const conflicts = changes.filter((change) => change.letter === "!");
  commitButton.textContent = merging ? "Commit Merge" : staged.length || !changes.length ? "Commit" : "Commit All";
  commitButton.disabled = busy || (!changes.length && !merging);
  message.placeholder = merging ? "Merge message (optional)" : "Commit message";
  const list = byId("git-changes");
  list.replaceChildren();
  if (merging) {
    const banner = element("div", "git-merge");
    banner.append(
      element("p", "", conflicts.length
        ? `Merge stopped: ${conflicts.length} ${conflicts.length === 1 ? "file needs" : "files need"} your choice. Keep mine or theirs, or open it, keep the right lines, save and stage it with +.`
        : "All conflicts are solved. Commit the merge to finish it."),
    );
    const abort = element("button", "secondary-button", "Abort Merge");
    abort.type = "button";
    abort.title = "Go back to how it was before the pull";
    abort.addEventListener("click", () => void act(["merge", "--abort"]));
    banner.append(abort);
    list.append(banner);
  }
  if (!changes.length) {
    if (!merging) { list.append(element("p", "git-clean", "No changes")); }
    return;
  }
  const groups = [["Conflicts", conflicts], ["Staged", staged], ["Changes", changes.filter((change) => !change.staged && change.letter !== "!")]] as const;
  for (const [title, rows] of groups) {
    if (!rows.length) { continue; }
    list.append(element("h3", "git-group", `${title} ${rows.length}`));
    for (const change of rows) {
      const row = element("div", "git-change");
      const name = element("button", "git-file");
      name.type = "button";
      name.title = `${change.path}\n${letters[change.letter] ?? change.letter}`;
      const slash = change.path.lastIndexOf("/");
      name.append(element("span", "git-name", change.path.slice(slash + 1)), element("span", "git-dir", slash > 0 ? change.path.slice(0, slash) : ""));
      // Like the Files view: Markdown in a tab, other files in their app.
      name.addEventListener("click", () => {
        const file = `${folder}/${change.path}`;
        if (change.letter === "D") { return; }
        if (/\.(md|markdown)$/i.test(file)) { void openFile(file); }
        else { void invoke("open-path", file); }
      });
      const toggle = element("button", "icon-button");
      toggle.type = "button";
      toggle.title = change.staged ? "Unstage" : "Stage";
      toggle.innerHTML = icon(change.staged ? "remove" : "add");
      toggle.addEventListener("click", () =>
        void (change.letter === "!" ? markSolved(change.path) : act(change.staged ? ["restore", "--staged", "--", change.path] : ["add", "--", change.path])),
      );
      if (change.letter === "!") { toggle.title = "Mark as solved (stage)"; }
      row.append(name, toggle, element("span", `git-letter letter-${change.letter === "!" ? "conflict" : change.letter}`, change.letter));
      list.append(row);
      if (change.letter === "!") { list.append(conflictChoices(change.path)); }
    }
  }
}

/** A conflict solved in one click: your version or the pulled one, staged. */
function conflictChoices(path: string): HTMLElement {
  const choices = element("div", "git-choices");
  for (const [label, side, title] of [
    ["Keep mine", "--ours", "Your version of the file, as before the pull"],
    ["Keep theirs", "--theirs", "The pulled version of the file"],
  ]) {
    const button = element("button", "", label);
    button.type = "button";
    button.title = title;
    button.addEventListener("click", () => void act(["checkout", side, "--", path], ["add", "--", path]));
    choices.append(button);
  }
  return choices;
}

/** Stages a conflict file the user edited, unless git's markers are still in it. */
async function markSolved(path: string): Promise<void> {
  const text = await invoke<string>("read-text", `${folder}/${path}`).catch(() => "");
  if (/^(<{7} |={7}\r?$|>{7} )/m.test(text)) {
    notify("warning", `${path} still has conflict markers (<<<<<<<, =======, >>>>>>>). Keep the right lines, delete the markers, save, then stage it.`);
    return;
  }
  await act(["add", "--", path]);
}

/** One git command from a button; its message when it fails, then the new state. */
async function act(...commands: string[][]): Promise<boolean> {
  if (busy) { return false; }
  busy = true;
  section.classList.add("busy");
  commitButton.disabled = true;
  try {
    for (const args of commands) {
      const result = await git(...args);
      if (result.code !== 0) {
        // git's reason: its CONFLICT, error and fatal lines rather than progress ("From ...").
        const reason = `${result.stdout}\n${result.stderr}`.split("\n").filter((line) => /CONFLICT|failed|error|fatal|divergent/i.test(line));
        notify("error", `git ${args[0]}: ${reason.slice(0, 4).join("\n") || firstLines(result.stderr || result.stdout) || `failed (${result.code})`}`);
        return false;
      }
    }
    return true;
  } catch (error) {
    notify("error", errorText(error));
    return false;
  } finally {
    busy = false;
    section.classList.remove("busy");
    await refreshGit();
  }
}

async function commit(): Promise<void> {
  const text = message.value.trim();
  // "Commit All" would take the files with their <<<<<<< markers.
  if (changes.some((change) => change.letter === "!")) {
    notify("warning", "Solve the conflicts first: keep the right lines, delete the <<<<<<< ======= >>>>>>> markers, save, then stage the file with +.");
    return;
  }
  // A merge has its own message ("Merge branch ...").
  if (merging && !text) {
    await act(["commit", "--no-edit"]);
    return;
  }
  if (!text) {
    message.focus();
    notify("info", "Write a commit message first.");
    return;
  }
  const all = !changes.some((change) => change.staged);
  if (await act(...(all ? [["add", "-A"]] : []), ["commit", "-m", text])) {
    message.value = "";
  }
}

// ----- history: git's own graph, its lanes in colors -----

function renderHistory(text: string): void {
  const list = byId("git-history");
  list.replaceChildren();
  const lines = text.split("\n").filter(Boolean);
  if (!lines.length) {
    list.append(element("p", "git-clean", "No commits yet"));
    return;
  }
  for (const line of lines) {
    const [graph, hash, refs, subject, meta] = line.split("\x1f");
    const row = element("div", "git-commit");
    const lanes = element("span", "git-graph");
    // Every second column is a lane; "*" is the commit on it.
    [...graph.trimEnd()].forEach((char, column) => {
      const span = element("span", `lane-${Math.floor(column / 2) % 5}`, char === "*" ? "●" : char);
      lanes.append(span);
    });
    row.append(lanes);
    if (hash) {
      row.title = `${hash}  ${subject}\n${meta}`;
      for (const ref of refs ? refs.split(", ") : []) {
        const head = ref.startsWith("HEAD -> ");
        row.append(element("span", `git-ref${head ? " head" : ""}${ref.startsWith("tag: ") ? " tag" : ""}`, ref.replace(/^HEAD -> |^tag: /, "")));
      }
      row.append(element("span", "git-subject", subject));
    }
    list.append(row);
  }
}

// ----- terminal: one command at a time, run in the folder by the user's shell -----

const history: string[] = [];
let historyIndex = 0;

function print(text: string, className = ""): void {
  output.append(element("span", className, text));
  // The last 1000 pieces are enough.
  while (output.childElementCount > 1000) { output.firstElementChild?.remove(); }
  output.scrollTop = output.scrollHeight;
}

byId("terminal-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const command = commandInput.value.trim();
  if (!command || !stopButton.hidden) { return; }
  commandInput.value = "";
  if (history.at(-1) !== command) { history.push(command); }
  historyIndex = history.length;
  if (command === "clear") {
    output.replaceChildren();
    return;
  }
  print(`$ ${command}\n`, "terminal-command");
  stopButton.hidden = false;
  invoke("terminal-run", folder ?? "", command).catch((error: unknown) => {
    print(`${errorText(error)}\n`, "terminal-error");
    stopButton.hidden = true;
  });
});

commandInput.addEventListener("keydown", (event) => {
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    event.preventDefault();
    historyIndex = Math.max(0, Math.min(history.length, historyIndex + (event.key === "ArrowUp" ? -1 : 1)));
    commandInput.value = history[historyIndex] ?? "";
  } else if (event.ctrlKey && event.key.toLowerCase() === "c" && commandInput.selectionStart === commandInput.selectionEnd) {
    void invoke("terminal-stop");
  } else if (event.ctrlKey && event.key.toLowerCase() === "l") {
    event.preventDefault();
    output.replaceChildren();
  }
});

stopButton.addEventListener("click", () => void invoke("terminal-stop"));

window.app.on("terminal", (value) => {
  const { data, error, exit } = value as { data?: string; error?: boolean; exit?: number | string };
  if (data) { print(data, error ? "terminal-stderr" : ""); }
  if (exit === undefined) { return; }
  if (exit !== 0) { print(`exit ${exit}\n`, "terminal-error"); }
  stopButton.hidden = true;
  void refreshGit();
});

// ----- buttons -----

byId("git-refresh").addEventListener("click", () => void refreshGit());
byId("git-init").addEventListener("click", () => void act(["init"]));
commitButton.addEventListener("click", () => void commit());
message.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void commit();
  }
});
// Different commits on both sides are merged (a merge commit), never rebased.
byId("git-pull").addEventListener("click", () => void act(["pull", "--no-rebase"]));
// A branch without upstream is pushed to origin and tracked from then on.
byId("git-push").addEventListener("click", () => void act(upstream ? ["push"] : ["push", "-u", "origin", "HEAD"]));
window.addEventListener("focus", () => void refreshGit());
