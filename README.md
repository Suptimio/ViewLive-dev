# ViewLive

---

ViewLive is a desktop app that opens `.md` and `.markdown` files directly as a live WYSIWYG editor. Markdown edits are written back to the file as plain Markdown. On Linux it runs as a native Wayland application (and on X11); it is built with Electron and needs no other editor.

On the left is a sidebar with four sections: **Files** (the opened folder), **Git** (changes, commit, history and a small terminal), **Tools** (the editor actions and footnote rules for the file you are working in) and **Styles** (theme, page style, custom CSS). Beside it are the open files in tabs, with a path line, a find bar and a status bar; a file can be shown in a second screen beside the first. The sidebar is closed and opened with its button or Ctrl+B. Files are saved with Ctrl+S, changes are undone with Ctrl+Z, and a file changed on disk while it has no unsaved changes is reloaded.

## Features

- Direct Markdown editor with live rendering and inline Markdown editing
- Visually editable Markdown tables, with controls to add and remove rows and columns and to sort the rows by a column or the columns by a row
- Theme, style and footnote rules are shared by all open ViewLive tabs
- Tools in the sidebar with folding categories: sort lists, insert tables, and automatic footnotes for links and for keywords you define, each switch for this page or all pages. They act on the file with the focus; with two screens, the one with the focus is framed and the Tools section says which one it is
- A Basic style and selectable local GitHub-like, GitLab-like, and VS Code-like style profiles, plus light and dark themes (not affiliated with those products, see [Trademarks](#trademarks))
- A style menu with a mini-paper preview of every profile and a Custom CSS section: your own CSS on top of the Basic style, kept across sessions
- Separate UI styling in `webview/src/ui.css`, independent of the paper styles in `webview/src/style.css`
- Additional CSS files (Styles → Stylesheet files), reloaded whenever they change
- Files with new file, new folder, rename and delete (to the trash), tabs, split editor (a file side by side, both sides live), find (Ctrl+F) with match count, the last session restored on start
- Images, animated GIFs, MP4 videos, tables, lists, and common Markdown syntax rendered in the document
- Math formulas rendered with KaTeX
- Mermaid diagrams rendered with crabmaid
- Syntax colors in fenced code blocks

Under **Tools → Footnotes**, **Links as footnotes** puts `[^link-1]` after each link and `[^link-1]: address` at the end of the page. **Keyword footnotes** does the same for the keywords in the list below it (newest first, each with its own switch): `GitHub[^github]` with `[^github]: your text`. Switching on adds the footnotes to the whole page and to everything typed or pasted afterwards; switching off removes the ones ViewLive made (Ctrl+Z brings them back). Footnotes you changed by hand stay. "for this page" keeps a switch on for the current file only (and switches it off for the others), "for all pages" for every file without its own setting; another page catches up when it is opened or its tab is shown again. The keyword list is the same everywhere.

Use **Insert table** to add an empty table at the current selection (or at the end of the document). Edit cells directly, then use the `+` and `-` controls at the table edges to add or remove columns and rows. The table stays rendered while editing; changes are saved as Markdown.

## Code blocks

Name the language after the opening fence to color keywords, strings, comments, numbers, functions and types (via [Lezer](https://lezer.codemirror.net)):

````markdown
```ts
function greet(user: User): string {
  return `Hi ${user.name}`; // comment
}
```
````

Supported: `js`, `ts`, `html`, `xml`, `css`, `python`/`py`, `java`, `c`, `cpp`, `csharp`/`cs`, `go`, `rust`, `json`, `bash`/`sh`, `yaml`/`yml`, `sql`. Blocks without a language or with an unknown one stay plain. Only the colors change; the code text stays exactly as written.

Every code block is shown in a box. Hovering it shows the language at the top left and a copy button at the top right, which copies the code without the fence lines.

## Math

Write formulas in LaTeX syntax between dollar signs. They are rendered with [KaTeX](https://katex.org); click a formula to edit its source.

- Inline: `$E = mc^2$`
- Display (own line, centered):

  ```latex
  $$
  \sum_{i=1}^{n} i = \frac{n(n+1)}{2}
  $$
  ```

Formulas are built from three parts:

| Part | Example | Result |
| --- | --- | --- |
| Commands start with `\` | `\alpha`, `\leq`, `\rightarrow`, `\infty` | α, ≤, →, ∞ |
| `^` superscript, `_` subscript | `x^2`, `a_1`, `x^{10}` | x², a₁, x¹⁰ (use `{}` for more than one character) |
| Arguments in `{}` | `\frac{a}{b}`, `\sqrt{x}`, `\sqrt[3]{x}`, `\int_0^1` | fraction, square root, cube root, integral from 0 to 1 |

All supported commands are listed in the [KaTeX documentation](https://katex.org/docs/supported.html).

Prices stay plain text: in `10$ and 20$` or `$5 and $10` nothing is rendered, because a formula must not start with a space after the opening `$` and must not be followed by a digit after the closing `$`. Write `\$` for a literal dollar sign. Dollar signs inside `` `code` `` and inside table cells are never treated as math.

If a formula cannot be rendered (for example `$\frac{a}$`), it stays exactly as written, with a dotted underline. Hover it to see the reason.

## Diagrams

A code block with the language `mermaid` is shown as a diagram, drawn by [crabmaid](https://codeberg.org/tsukinoko-kun/mermaid-rs). Click the diagram to edit its source; the diagram stays visible below it and follows every change.

````markdown
```mermaid
flowchart LR
  A[Start] --> B{Ready?}
  B -->|Yes| C[Go]
  B -->|No| A
```
````

Supported: flowchart, sequence, class, state, entity relationship, Gantt, pie, quadrant, requirement, C4, radar, treemap, packet and tree view diagrams. Other Mermaid types (for example `gitGraph`, `mindmap` or `timeline`) only show a box saying "Unsupported diagram type". Links and click actions in diagrams are ignored.

If the source has a syntax error, it stays a code block with the reason below it.

## Images, GIFs and videos

Images and animated GIFs work with Markdown syntax or as HTML. Relative paths start at the document's folder:

```markdown
![Demo](media/demo.gif)

<img src="media/demo.gif" alt="Demo" width="300">
```

Videos are written as HTML. Use **MP4 (H.264)**.

```html
<video src="media/demo.mp4" controls width="480"></video>

<video autoplay muted loop>
  <source src="media/demo.mp4" type="video/mp4">
</video>
```

Images and videos are never wider than the paper. [samples/media-test.md](./samples/media-test.md) shows every case.

## Custom stylesheets

Open **Styles** in the sidebar (or Ctrl+,) and add CSS files under **Stylesheet files**. They are applied to every page.

The Basic style in `webview/src/style.css` is the shared foundation. Profiles only add CSS overrides and can be selected in the editor; custom stylesheets are applied after the selected profile, without modifying the foundation. The built-in profile styles are local and do not fetch styles from those websites. Saving a listed CSS file refreshes the rendered document.

The Styles section shows every profile as a mini paper. Below them, the folded **Custom CSS** section holds your own style: the Basic style plus your CSS. Press **Apply** to show it; the section title is then highlighted. The editor starts with a template made from the current built-in CSS: every variable of the Basic style with its value, so unchanged it looks exactly like Basic. **Reset** puts the template back into the editor. Choosing a profile shows that profile unchanged; your CSS stays stored, also across sessions, until you press Apply again.

The shared layout can be customized through CSS variables. For example:

```css
:root {
  --content-width: 900px;
  --content-font-size: 17px;
  --content-line-height: 1.7;
  --paper-padding: 32px;
  --paper-border: 1px solid #888;
  --paper-border-radius: 12px;
  --paper-shadow: none;
}
```

## Git

The **Git** section works on the opened folder with the `git` installed on the system (the .deb recommends it). It shows the branch, the changed files (click: open, **+** / **−**: stage, unstage), a commit message with **Commit** (Ctrl+Enter; with nothing staged it commits all changes), pull and push with the number of commits to fetch or send, and the history as a graph of all branches. The branch and the number of changed files are also in the status bar.

**Pull** fetches and merges what others pushed (never a rebase); the section fetches by itself when it opens, so the arrow shows how many commits are waiting. If both sides changed different files or lines, git merges them on its own and the history shows the merge. If both changed the same lines, the merge stops: the file is listed under **Conflicts**, with **Keep mine** and **Keep theirs** to take one side in one click. To combine both, open the file, keep the right lines, delete git's `<<<<<<<`, `=======` and `>>>>>>>` lines, save and press **+** (the app refuses while markers are left). Then **Commit Merge** (the message is optional) and push. **Abort Merge** goes back to how it was before the pull.

To work on an existing repository, open its folder. To get one from GitHub, run `git clone <url>` in the terminal and open the new folder.

Below is a small **Terminal** for everything else (`git log`, `git stash`, `git checkout -b …`): each command runs in the opened folder through your shell, its output appears above. Up and Down bring back earlier commands, Ctrl+C or the stop button ends a running one, `clear` or Ctrl+L empties the output. It is not a full terminal: commands that wait for typed input (a password, an editor, a pager) do not get any, so they end with a message instead of waiting. For pushing, use SSH keys or a git credential helper.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Ctrl+N / Ctrl+O / Ctrl+Shift+O | New file / open file / open folder |
| Ctrl+S / Ctrl+Shift+S / Ctrl+Alt+S | Save / save as / save all |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+F | Find (Enter, Shift+Enter: next, previous) |
| Ctrl+W | Close the tab |
| Ctrl+PageDown / Ctrl+PageUp | Next / previous tab |
| Ctrl+\\ | Split editor: the file in a second group beside it |
| Ctrl+E | Export the file with the focus (PDF, HTML) |
| Ctrl+B / Ctrl+Shift+E / Ctrl+Shift+G / Ctrl+, | Sidebar / Files / Git / Styles |

## Installing on Linux

The build makes three packages in `release/`:

- `viewlive_<version>_amd64.deb`: `sudo apt install ./viewlive_0.0.1_amd64.deb` (Debian, Ubuntu). ViewLive is then in the app menu and opens `.md` files.
- `ViewLive-<version>.AppImage`: make it executable and start it (needs `libfuse2`).
- `viewlive-<version>.tar.gz`: unpack and start `viewlive`.

In a Wayland session ViewLive runs as a Wayland client; under X11 it runs on X11. Files and folders can be passed on the command line: `viewlive notes/ README.md`.

## Development

Run `pnpm install`, then `pnpm start` (builds and starts the app). `pnpm run dist` builds the Linux packages.

Without a Linux machine, Docker builds them (also on Windows, from the repository root):

```sh
docker build -t viewlive-linux linux
docker run --rm -v "${PWD}:/src" -v viewlive-home:/home/ubuntu viewlive-linux sh /src/linux/build.sh
```

On Windows 11 the built app can then be started as a Wayland client on the desktop (through WSLg):

```sh
docker run --rm -v "${PWD}:/src" -v viewlive-home:/home/ubuntu -v /run/desktop/mnt/host/wslg:/mnt/wslg viewlive-linux sh /src/linux/run.sh /src/samples
```

Layout: `webview/` is the editor page (built by Vite), `src/main.ts` the app process (window, menu, files, PDF export), `src/shell/` the window around the editors (sidebar with Files, Tools and Styles, tabs, find, status bar). Each open file is an editor page in its own frame; it talks to the window by messages (`webview/src/host/host.ts`).

## License

ViewLive's original source is licensed under the Zlib License; see [LICENSE.md](./LICENSE.md). Third-party runtime dependencies and bundled Tree-sitter grammars retain their own licenses, listed in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Trademarks

GitHub, GitLab, Visual Studio Code and VS Code are trademarks of their respective owners. ViewLive is an independent project and is not affiliated with, endorsed by, or sponsored by them. The GitHub-like, GitLab-like and VS Code-like profiles are ViewLive's own stylesheets that only resemble how those products render Markdown (similar colors and spacing); they contain no code, logos, fonts or other assets from them. The app window's code, icons and styles are ViewLive's own.
