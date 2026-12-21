// The shell's icons, drawn for ViewLive (16x16, stroke = currentColor).
const paths = {
  explorer: '<path d="M4 1.5h5.5L13 5v6.5H4z"/><path d="M9.5 1.5V5H13"/><path d="M2 4.5v10h8"/>',
  settings:
    '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
  chevron: '<path d="M6 4l4 4-4 4"/>',
  file: '<path d="M3.5 1.5h6l3 3v10h-9z"/><path d="M9.5 1.5v3h3"/>',
  markdown: '<rect x="1" y="3.5" width="14" height="9" rx="1.5"/><path d="M3.5 10.5v-5l2 2.5 2-2.5v5M11.5 5.5v5M9.8 8.8l1.7 1.7 1.7-1.7"/>',
  "new-file": '<path d="M3.5 1.5h6l3 3V9M3.5 1.5v13H9"/><path d="M9.5 1.5v3h3M12.5 11v4M10.5 13h4"/>',
  "new-folder": '<path d="M1.5 3.5h4.5l1.5 1.5h7v3M1.5 3.5v9H9"/><path d="M12.5 10v4M10.5 12h4"/>',
  refresh: '<path d="M13 3.5v3h-3"/><path d="M12.6 6.5A5 5 0 1 0 13 9.5"/>',
  collapse: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M5.5 8h5"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  up: '<path d="M8 13V3M4 7l4-4 4 4"/>',
  down: '<path d="M8 3v10M4 9l4 4 4-4"/>',
  info: '<circle cx="8" cy="8" r="6.5"/><path d="M8 7v4.5M8 4.5v.5"/>',
  warning: '<path d="M8 1.8l6.5 12H1.5z"/><path d="M8 6.5v3.5M8 11.8v.4"/>',
  error: '<circle cx="8" cy="8" r="6.5"/><path d="M5.5 5.5l5 5M10.5 5.5l-5 5"/>',
  split: '<rect x="1.5" y="2.5" width="13" height="11" rx="1"/><path d="M8 2.5v11"/>',
  trash: '<path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 10h6.6L12 4"/>',
};

export type IconName = keyof typeof paths;

/** The icon as SVG markup. */
export const icon = (name: IconName) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;

/** Fills every `[data-icon]` element of the shell page with its icon, before its text. */
export function renderIcons(): void {
  for (const element of document.querySelectorAll<HTMLElement>("[data-icon]")) {
    element.insertAdjacentHTML("afterbegin", icon(element.dataset.icon as IconName));
  }
}
