# ViewLive

A live Markdown editor for Visual Studio Code. `.md` and `.markdown` files open as a finished page, and you type right into it: the line with the cursor shows its Markdown, the rest stays rendered.

![A Markdown file open in ViewLive, with a table, a formula, a diagram and a code block](images/editor.png)

It renders tables, task lists, footnotes, images, GIFs, MP4 videos, HTML, [KaTeX](https://katex.org/docs/supported.html) formulas (`$x^2$`, `$$ … $$`), Mermaid diagrams and colored code blocks.

- **Tools**: insert a table, sort a list, footnotes for links and keywords
- **Export**: save the page as PDF or HTML. PDF uses your installed Chrome, Edge, Chromium or Brave; without one, ViewLive asks before downloading Chromium (about 100 MB).
- **Styles**: four looks, light or dark, or your own CSS

Point at a table for buttons that add, remove, align and sort its rows and columns.

## Keys

On macOS, use Cmd instead of Ctrl.

| Key | Action |
| --- | --- |
| Tab / Shift+Tab | Move a list item in or out; in a table, next or previous cell |
| Enter | Next list item |
| Backspace after an empty list marker | Leave the list |
| Tab between the parentheses of `[text]()` | Suggest files, after `#` headings |
| Ctrl+click | Open a link |
| Ctrl+F | Find |
| Ctrl+S, Ctrl+Z, Ctrl+Y | Save, undo, redo |

## Settings

| Setting | Meaning |
| --- | --- |
| `viewlive.customStylesheets` | CSS files for the page, absolute or relative to the workspace, e.g. `["docs/style.css"]` |
| `workbench.editorAssociations` | `{"*.md": "default"}` opens Markdown in the text editor again |

To see the plain text of one file, run **View: Reopen Editor With...** from the Command Palette.

## Good to know

- ViewLive collects no data. It goes online only for images and videos your document links to, and for the Chromium download.
- In Restricted Mode, ViewLive stays off until you trust the folder.
- Some Mermaid types, such as `gitGraph`, `mindmap` and `timeline`, are not supported.

## License

Free under the [Zlib License](LICENSE.md). Bundled components keep their own licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

ViewLive is an independent project, not affiliated with GitHub, GitLab or Microsoft. The names belong to their owners; the "-like" styles are ViewLive's own CSS.
