// The built-in CSS shipped with ViewLive: the editable "Basic" preset and the profile sheets.
import type { RenderProfile } from "./profiles";
import githubProfileCss from "./profiles/github.css?inline";
import gitlabProfileCss from "./profiles/gitlab.css?inline";
import vscodeProfileCss from "./profiles/vscode.css?inline";
import baseStyleSource from "./style.css?raw";
import syntaxStyleSource from "./syntax.css?raw";
import githubProfileSource from "./profiles/github.css?raw";
import gitlabProfileSource from "./profiles/gitlab.css?raw";
import vscodeProfileSource from "./profiles/vscode.css?raw";

/** Everything the paper needs; shown in the CSS editor as the starting point for custom CSS. */
export const basicCss = [
  "/* Markdown syntax */",
  syntaxStyleSource,
  "/* GitHub-like profile */",
  githubProfileSource,
  "/* GitLab-like profile */",
  gitlabProfileSource,
  "/* VS Code-like profile */",
  vscodeProfileSource,
  "/* Base style.css */",
  baseStyleSource.replace(/^@import\s+["'][^"']+["'];\r?\n/gm, ""),
].join("\n\n");

/** Profile sheets alone, used by the mini preview (the custom profile's CSS is the user's). */
export const profileCss: Record<RenderProfile, string> = {
  basic: "",
  github: githubProfileCss,
  gitlab: gitlabProfileCss,
  vscode: vscodeProfileCss,
  custom: "",
};

/** `--name: value;` of every variable the Basic style declares in the block of `selector`. */
function declarations(selector: string): string[] {
  const start = baseStyleSource.indexOf(`\n${selector} {`);
  const block = baseStyleSource.slice(start, baseStyleSource.indexOf("}", start));
  return [...block.matchAll(/^\s*(--[\w-]+:[^;]*;)/gm)].map((match) => match[1]);
}

/** Variables the Basic style only reads ("var(--name, fallback)"): what the profiles set. */
function hooks(): string[] {
  const source = `${baseStyleSource}\n${syntaxStyleSource}`;
  const declared = new Set([...source.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1]));
  const fallbacks = new Map<string, string>();
  for (const [, name, fallback] of source.matchAll(/var\((--[\w-]+),\s*((?:[^()]|\([^()]*\))+)\)/g)) {
    if (!declared.has(name) && !fallbacks.has(name)) fallbacks.set(name, `${name}: ${fallback.trim()};`);
  }
  return [...fallbacks.values()];
}

const indented = (lines: string[]) => lines.map((line) => `  ${line}`).join("\n");

/** Markdown element names the CSS can match with [data-syntax="..."] (listed in the editor's hint). */
export const syntaxNames = [...new Set([...syntaxStyleSource.matchAll(/data-syntax\^?="(\w+)"/g)].map((match) => match[1]))].sort();

// A hook whose fallback reads a theme color (--muted, ...) goes on .paper, where those colors are declared.
const [themedHooks, rootHooks] = [hooks().filter((line) => line.includes("var(")), hooks().filter((line) => !line.includes("var("))];

/**
 * Starting point of the custom profile, made from the current built-in CSS so it never lags behind:
 * every variable of the Basic style with its value. Unchanged, it looks exactly like Basic.
 */
export const customCssTemplate = `:root {
${indented([...declarations(":root"), ...rootHooks])}
}

.paper {
${indented(themedHooks)}
}

.paper[data-theme="light"] {
${indented(declarations('.paper[data-theme="light"]'))}
}

.paper[data-theme="dark"] {
${indented(declarations('.paper[data-theme="dark"]'))}
}
`;
