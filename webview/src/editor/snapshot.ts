// Rendered Markdown as a standalone HTML page: what the paper shows, without the editor's tools,
// with the paper's current CSS, profile and theme. Used by the link preview (links.ts) and, with
// everything embedded, by the export (host/exporter.ts).
import { anchorOf, headingAnchors } from "./anchors";
import { codeLanguage } from "./code";
import { diagramsDrawn } from "./mermaid";

/** Editor parts that are not part of the paper: hidden sources, pens, caret helpers, table tools. */
const editorOnly = [
  ".source",
  ".edit-html",
  ".line-hint",
  ".html-line-edit",
  "[data-caret-placeholder]",
  ".table-add-column",
  ".table-add-row",
  ".table-remove-column",
  ".table-remove-row",
  ".table-align-bar",
  ".table-sort-bar",
  ".table-sort-menu",
].join(", ");

/** Copy of `node` with shadow roots inlined (their CSS collected in `shadowStyles`) and editor-only parts removed. */
function cloneForExport(node: Node, shadowStyles: Set<string>): Node | undefined {
  if (node instanceof Element) {
    if (["SCRIPT", "IFRAME", "OBJECT", "EMBED"].includes(node.tagName)) return;
    if (node.matches(editorOnly)) return;

    const clone = node.cloneNode(false) as Element;
    clone.removeAttribute("data-active");
    clone.removeAttribute("data-source");
    for (const attribute of [...clone.attributes]) {
      if (attribute.name.toLowerCase().startsWith("on")) clone.removeAttribute(attribute.name);
      if (
        ["href", "src", "xlink:href"].includes(attribute.name.toLowerCase()) &&
        /^\s*javascript:/i.test(attribute.value)
      ) {
        clone.removeAttribute(attribute.name);
      }
    }

    const children = node.shadowRoot ? node.shadowRoot.childNodes : node.childNodes;
    for (const child of children) {
      if (child instanceof HTMLStyleElement) {
        shadowStyles.add(
          child.textContent?.replace(/:host\(([^)]+)\)/g, ".export-shadow-host$1")
            .replaceAll(":host", ".export-shadow-host") ?? "",
        );
        continue;
      }
      const childClone = cloneForExport(child, shadowStyles);
      if (childClone) clone.append(childClone);
    }

    if (node.shadowRoot) clone.classList.add("export-shadow-host");
    return clone;
  }

  return node.cloneNode();
}

/**
 * Whether `url` is one of the webview's own resources (its files, the document's folder). Not
 * location.origin: in VS Code the page is vscode-webview://, its resources come from another origin.
 */
const isLocal = (url: URL) => url.origin === new URL(document.baseURI).origin;

/** The resource at `url` as a data URL. */
async function dataUrl(url: URL): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url.pathname} for the export.`);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error(`Could not embed ${url.pathname} in the export.`));
    });
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(blob);
  });
}

/** Local images become data URLs: outside the webview its resource URLs don't load. */
async function embedLocalImages(root: Element): Promise<void> {
  for (const image of root.querySelectorAll<HTMLImageElement>("img[src]")) {
    const url = new URL(image.getAttribute("src") ?? "", document.baseURI);
    if (isLocal(url)) image.src = await dataUrl(url);
  }
}

/** "bold" -> "700", "normal" -> "400": @font-face rules may spell a weight differently. */
function fontWeight(weight: string): string {
  return weight === "bold" ? "700" : weight === "normal" ? "400" : weight;
}

/**
 * Font families `root` renders with, also inside shadow roots (math, tables). By family, not by
 * the faces document.fonts reports as loaded: that depends on timing and on how a face's weight
 * and style are spelled.
 */
function usedFontFamilies(root: Element, families = new Set<string>()): Set<string> {
  for (const family of getComputedStyle(root).fontFamily.split(",")) families.add(family.trim().replace(/["']/g, ""));
  for (const child of root.children) usedFontFamilies(child, families);
  for (const child of root.shadowRoot?.children ?? []) usedFontFamilies(child, families);
  return families;
}

/**
 * `css` (relative URLs against `base`) with the @font-face rules of the `used` families embedded
 * as data URLs and the others dropped (KaTeX alone brings 60 font files). `embedded` skips repeats.
 */
async function embedFonts(css: string, base: string, used: Set<string>, embedded: Set<string>): Promise<string> {
  let result = "";
  let position = 0;
  for (const rule of css.matchAll(/@font-face\s*\{[^}]*\}/g)) {
    result += css.slice(position, rule.index);
    position = rule.index + rule[0].length;
    const declaration = (name: string) => new RegExp(`${name}\\s*:\\s*([^;}]+)`).exec(rule[0])?.[1]?.trim();
    const family = declaration("font-family")?.replace(/["']/g, "") ?? "";
    const key = `${family}|${declaration("font-style") ?? "normal"}|${fontWeight(declaration("font-weight") ?? "400")}`;
    if (!used.has(family) || embedded.has(key)) continue;
    const urls = [...rule[0].matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((match) => match[1] ?? "");
    const source = urls.find((url) => url.endsWith(".woff2")) ?? urls[0];
    if (!source) continue;
    const url = new URL(source, base);
    // Fonts from elsewhere (custom CSS from the web) stay linked.
    const src = isLocal(url) ? await dataUrl(url) : url.href;
    embedded.add(key);
    // The whole url(...) format(...) list: a data URL in it contains ";".
    result += rule[0].replace(/src\s*:\s*(?:url\([^)]*\)(?:\s*format\([^)]*\))?\s*,?\s*)+/, `src: url("${src}")`);
  }
  return result + css.slice(position);
}

/** The text of every stylesheet of the page, with the fonts `content` uses embedded. */
async function embeddedStylesheets(content: HTMLElement, shadowStyles: Set<string>): Promise<string[]> {
  const used = usedFontFamilies(content);
  const embedded = new Set<string>();
  const css: string[] = [];
  // The source text, not cssRules: their cssText drops shorthands that use var() ("border: ... var(--x)").
  for (const sheet of document.styleSheets) {
    const text = sheet.href
      ? await (await fetch(sheet.href)).text()
      : (sheet.ownerNode?.textContent ?? "");
    css.push(await embedFonts(text, sheet.href ?? document.baseURI, used, embedded));
  }
  for (const text of shadowStyles) css.push(await embedFonts(text, document.baseURI, used, embedded));
  return css;
}

/**
 * What the editor shows on hover or follows on Ctrl+click, made part of the page: real links
 * (Markdown links, footnotes, heading anchors) and the language label of code blocks.
 */
function addPaperParts(clone: HTMLElement): void {
  for (const [heading, anchor] of headingAnchors(clone)) heading.id = anchor;
  // Footnotes (markdown.ts): "#fn-N" is definition N, "#fnref-N" the first reference to N.
  for (const footnote of clone.querySelectorAll<HTMLElement>('[data-syntax^="footnote_"][data-number]')) {
    const id = `${footnote.dataset.syntax === "footnote_definition" ? "fn" : "fnref"}-${footnote.dataset.number}`;
    if (!clone.querySelector(`#${id}`)) footnote.id = id;
  }
  for (const element of clone.querySelectorAll<HTMLElement>("[data-href]")) {
    const href = element.dataset.href ?? "";
    const link = document.createElement("a");
    link.setAttribute("href", href.startsWith("#") && !/^#fn(ref)?-\d+$/.test(href) ? `#${anchorOf(href)}` : href);
    if (element.dataset.syntax?.startsWith("footnote_")) {
      // A footnote shows only its number (::after, syntax.css): the link lies over it.
      link.className = "export-link-cover";
    } else {
      link.className = "export-link";
      link.append(...element.childNodes);
    }
    element.append(link);
  }
  for (const block of clone.querySelectorAll('[data-syntax="fenced_code_block"]')) {
    const language = codeLanguage(block);
    if (!language) continue;
    const label = document.createElement("span");
    label.className = "code-language export-code-language";
    label.textContent = language;
    block.prepend(label);
  }
}

/** `value` safe inside a double-quoted attribute. */
function attribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

export type PageOptions = {
  /** Every <details> block opened (on paper nobody can click to expand). */
  openDetails?: boolean;
  /**
   * For files: every stylesheet of the page, images and used fonts embedded, the paper exactly
   * `width` pixels wide. Without it only the paper CSS is included (enough inside the webview).
   */
  standalone?: { width: number };
};

/** `content` (an editor or a rendered copy) as a standalone HTML page. */
export async function paperPage(content: HTMLElement, options: PageOptions = {}): Promise<string> {
  await diagramsDrawn();
  const root = document.documentElement;
  const shadowStyles = new Set<string>();
  const clone = cloneForExport(content, shadowStyles);
  if (!(clone instanceof HTMLElement)) return "";
  if (options.openDetails) {
    for (const details of clone.querySelectorAll('[data-syntax="details"]')) details.setAttribute("data-open", "");
  }
  if (options.standalone) {
    addPaperParts(clone);
    await embedLocalImages(clone);
  }
  const css = (
    options.standalone
      ? await embeddedStylesheets(content, shadowStyles)
      : [...[...document.head.querySelectorAll("style")].map((style) => style.textContent ?? ""), ...shadowStyles]
  )
    .join("\n")
    .replaceAll("<", "\\3C ");
  const theme = root.dataset.theme === "dark" ? "dark" : "light";
  // The live padding, also where the narrow-window rule (style.css) would decide differently.
  const paper = document.querySelector<HTMLElement>(".paper");
  const padding = paper ? getComputedStyle(paper).getPropertyValue("--paper-padding").trim() : "";
  const style = `${root.getAttribute("style") ?? ""}${padding ? `; --paper-padding: ${padding}` : ""}`;
  const pageCss = options.standalone
    ? `html, body { margin: 0; padding: 0; background: var(--background); }
.paper { width: ${options.standalone.width}px; min-height: 0; margin: 0; box-shadow: none; }
.export-link { color: inherit; text-decoration: inherit; }
:has(> .export-link-cover) { position: relative; }
.export-link-cover { position: absolute; inset: 0; }
[data-syntax="fenced_code_block"] { position: relative; }
.export-code-language { position: absolute; top: 4px; left: 10px; }
/* Every <details> block is printed open: no bracket that marks an opened one. */
[data-syntax="details"]::before { display: none; }`
    : `html, body { margin: 0; }
.paper { min-height: 100vh; }`;
  return `<!doctype html>
<html lang="en" data-profile="${attribute(root.dataset.profile ?? "basic")}" data-theme="${theme}" style="${attribute(style)}">
<head><meta charset="UTF-8"><style>${css}
${pageCss}
#editor { min-height: 0 !important; }</style></head>
<body class="${attribute(document.body.className)}"><section class="paper" data-theme="${theme}"><div id="editor">${clone.innerHTML}</div></section></body>
</html>`;
}

