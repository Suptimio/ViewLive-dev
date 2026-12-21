// Export: the paper as a standalone HTML page (editor/snapshot.ts) goes to the app, which asks
// for a file and turns the page into the chosen format (PDF, HTML, see src/main.ts).
import { paperPage } from "../editor/snapshot";

/** Returns the export: the app's Export command calls it. */
export function setupExporter(
  paper: HTMLElement,
  sendExport: (html: string) => void,
  sendError: (message: string) => void,
): () => Promise<void> {
  return async () => {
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
    }
  };
}
