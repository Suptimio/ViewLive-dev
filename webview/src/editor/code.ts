// Tools on fenced code blocks: language label and copy button. Colors: highlight.ts, code.css.
import "./code.css";
import { icons } from "../icons";

/** The language of a fenced code block: the first word after its opening fence ("```python"). */
export function codeLanguage(block: Element): string {
  return /(?:`{3,}|~{3,})[ \t]*([^\s`{]*)/.exec(block.textContent ?? "")?.[1] ?? "";
}

/**
 * On a hovered code block: its language small at the top left and a copy button at the top right.
 * Both live outside the editable text (like html-pen.ts), so they never end up in the Markdown.
 */
export function setupCodeTools(editor: HTMLElement, paper: HTMLElement): void {
  const tools = document.createElement("div");
  tools.className = "code-tools";
  tools.hidden = true;
  const label = document.createElement("span");
  label.className = "code-language";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "code-copy";
  copy.title = "Copy code";
  copy.setAttribute("aria-label", "Copy code");
  copy.innerHTML = icons.copy;
  tools.append(label, copy);
  paper.append(tools);

  let block: HTMLElement | null = null;
  // Hidden when the pointer leaves the paper or the page scrolls (the position would be stale).
  const hide = () => (tools.hidden = true);
  // While a fence line shows its source, the label would cover it (also right after a click on it).
  const updateLabel = () => {
    label.hidden = !label.textContent || block?.querySelector(":scope > [data-active]") !== null;
  };

  paper.addEventListener("pointermove", (event) => {
    if (copy.contains(event.target as Node)) return;
    block =
      event.target instanceof Element && editor.contains(event.target)
        ? event.target.closest<HTMLElement>('[data-syntax="fenced_code_block"]')
        : null;
    if (!block) return hide();
    const box = block.getBoundingClientRect();
    tools.style.top = `${box.top}px`;
    tools.style.left = `${box.left}px`;
    tools.style.width = `${box.width}px`;
    label.textContent = codeLanguage(block);
    updateLabel();
    tools.hidden = false;
  });
  document.addEventListener("selectionchange", updateLabel);
  paper.addEventListener("pointerleave", hide);
  window.addEventListener("scroll", hide, true);

  // mousedown is cancelled so the editor keeps its focus and caret.
  copy.addEventListener("mousedown", (event) => event.preventDefault());
  copy.addEventListener("click", () => {
    const content = block?.querySelector('[data-syntax="code_fence_content"]');
    // Without the hidden line prefixes of lists and quotes ("> ", indentation).
    const code = content?.cloneNode(true) as HTMLElement | undefined;
    code?.querySelectorAll('[data-syntax="marker"], [data-syntax="indent"]').forEach((prefix) => prefix.remove());
    void navigator.clipboard.writeText(code?.textContent?.replace(/\n$/, "") ?? "").then(() => {
      copy.innerHTML = icons.check;
      copy.title = "Copied";
      setTimeout(() => {
        copy.innerHTML = icons.copy;
        copy.title = "Copy code";
      }, 1200);
    });
  });
}
