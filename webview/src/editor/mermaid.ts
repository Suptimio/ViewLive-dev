// Mermaid diagrams: the code of a "```mermaid" block, drawn as SVG by crabmaid (Zlib).
// markdown.ts finds the blocks, preview.ts shows what is drawn here.
// Into the document: a rendered diagram has no code box around it.
import "./mermaid.css";
import ownStyle from "./mermaid.css?inline";

/** CSS for inside a diagram preview's shadow root (preview.ts). */
export const mermaidStyle = ownStyle;

let crabmaid: typeof import("crabmaid") | undefined;
let loading: Promise<void> | undefined;

/** Resolves when every diagram so far is drawn (snapshot.ts copies them). */
export async function diagramsDrawn(): Promise<void> {
  await loading;
}

/**
 * Draws the diagram into `output`, the preview of `host`. crabmaid is several MB, so it is loaded
 * with the first diagram; from then on diagrams are drawn at once, without a flash while typing.
 */
export function renderMermaid(host: HTMLElement, output: HTMLElement, code: string): void {
  if (crabmaid) {
    draw(crabmaid, host, output, code);
    return;
  }
  loading ??= import("crabmaid").then((module) => {
    crabmaid = module;
  });
  void loading.then(() => crabmaid && draw(crabmaid, host, output, code));
}

/**
 * Fail-safe like math: code that is no diagram (a typo, half-typed) stays a code block
 * (`data-invalid`), with the reason below it. Diagram types crabmaid does not know yet are drawn
 * as an "Unsupported diagram type" box.
 */
function draw({ render }: typeof import("crabmaid"), host: HTMLElement, output: HTMLElement, code: string): void {
  host.removeAttribute("data-invalid");
  try {
    // "auto": both color sets, the paper's color-scheme (theme.ts) picks one.
    output.innerHTML = render(code, { colorScheme: "auto" }).svg;
  } catch (error) {
    host.setAttribute("data-invalid", "");
    const source = document.createElement("span");
    source.className = "mermaid-code";
    source.textContent = code;
    const reason = document.createElement("span");
    reason.className = "mermaid-error";
    reason.textContent = error instanceof Error ? error.message : String(error);
    output.replaceChildren(source, reason);
  }
}
