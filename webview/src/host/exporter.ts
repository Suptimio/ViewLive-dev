// Export: the paper as a standalone HTML page (editor/snapshot.ts) goes to the extension, which
// asks for a file and turns the page into the chosen format (PDF, HTML, see src/export/).
import { paperPage } from "../editor/snapshot";

/** The "Export" button; disabled while the page is being made. */
export function setupExporter(
  button: HTMLButtonElement,
  paper: HTMLElement,
  sendExport: (html: string) => void,
  sendError: (message: string) => void,
): void {
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const editor = paper.querySelector<HTMLElement>("#editor");
      if (!editor) throw new Error("There is no rendered Markdown to export.");
      // Without focus the caret's line is rendered like every other line (editor.ts). The caret goes
      // first: put back after the re-render, it would give the editor its focus again.
      window.getSelection()?.removeAllRanges();
      editor.blur();
      const width = Math.ceil(paper.getBoundingClientRect().width);
      sendExport(await paperPage(editor, { openDetails: true, standalone: { width } }));
    } catch (error) {
      sendError(error instanceof Error ? error.message : String(error));
    } finally {
      button.disabled = false;
    }
  });
}
