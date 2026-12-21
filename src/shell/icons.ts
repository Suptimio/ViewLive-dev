// The window's icons: the editor page's own set (webview/src/icons) and the few the window adds, drawn the
// same way (24x24, strokes in currentColor; sized and stroked by shell.css).
import { icons as pageIcons } from "../../webview/src/icons";

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const page = "M6.5 3.5h7l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5z M13.5 3.5V8H18";
const folder = "M3.5 7V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5V9.5A1.5 1.5 0 0 0 19 8h-7l-2-2.5H5A1.5 1.5 0 0 0 3.5 7z";

const shellIcons = {
  files: svg(`<path d="${folder}"/>`),
  file: svg(`<path d="${page}"/>`),
  markdown: svg(`<path d="${page}"/><path d="M8.5 16.5v-4l2 2 2-2v4"/>`),
  "new-file": svg(`<path d="M13.5 3.5h-7A1.5 1.5 0 0 0 5 5v14a1.5 1.5 0 0 0 1.5 1.5H11M13.5 3.5 18 8v3M13.5 3.5V8H18"/><path d="M17 14.5v6M14 17.5h6"/>`),
  "new-folder": svg(`<path d="M11 19.5H5A1.5 1.5 0 0 1 3.5 18V7A1.5 1.5 0 0 1 5 5.5h5l2 2.5h7a1.5 1.5 0 0 1 1.5 1.5V12"/><path d="M17 14.5v6M14 17.5h6"/>`),
  refresh: svg(`<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4h-4"/>`),
  collapse: svg(`<path d="m8 11 4-4 4 4M8 17l4-4 4 4"/>`),
  close: svg(`<path d="m7 7 10 10M17 7 7 17"/>`),
  up: svg(`<path d="M12 18.5v-13M7 10l5-5 5 5"/>`),
  down: svg(`<path d="M12 5.5v13M7 14l5 5 5-5"/>`),
  split: svg(`<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M12 4.5v15"/>`),
  sidebar: svg(`<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>`),
  branch: svg(`<circle cx="7" cy="5.5" r="2"/><circle cx="7" cy="18.5" r="2"/><circle cx="17" cy="7.5" r="2"/><path d="M7 7.5v9M17 9.5c0 4.5-10 2.5-10 7"/>`),
  terminal: svg(`<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="m7.5 9.5 3 2.5-3 2.5M12.5 15h4"/>`),
  stop: svg(`<rect x="7" y="7" width="10" height="10" rx="1.5"/>`),
  info: svg(`<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>`),
  warning: svg(`<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5M12 17v.2"/>`),
  error: svg(`<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>`),
};

const all = { ...pageIcons, ...shellIcons };
export type IconName = keyof typeof all;

/** The icon as SVG markup. */
export const icon = (name: IconName) => all[name];

/** Fills every `[data-icon]` element of the window with its icon, before its text. */
export function renderIcons(root: ParentNode = document): void {
  for (const element of root.querySelectorAll<HTMLElement>("[data-icon]")) {
    element.insertAdjacentHTML("afterbegin", icon(element.dataset.icon as IconName));
  }
}
