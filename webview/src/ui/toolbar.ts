// Toolbar above the paper, and the theme choice (VS Code / light / dark) in the Styles panel.
import { getTheme, isThemeMode, onThemeChange, setTheme, type ThemeMode } from "../paper/theme";
import { delays } from "../delays";
import { query } from "./dom";

/** Pointer closer than this to the window's top edge (px): the toolbar appears. */
const toolbarReach = 72;

/**
 * Further down the document the toolbar is hidden. Coming near the window's top edge, leaving the window
 * there and scrolling up show it for a moment; it stays while it is used (ui.css).
 */
export function setupToolbar(): void {
  const page = document.documentElement;
  let lastScroll = window.scrollY;
  let hideTimer: number | undefined;

  /** Shows the toolbar; `delays.toolbarHide` after the last reason it hides again. */
  function show(): void {
    page.classList.add("is-toolbar-shown");
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => page.classList.remove("is-toolbar-shown"), delays.toolbarHide);
  }

  /** A pointer moving fast skips the top edge: its last position counts when it leaves the window, too. */
  function showNear(event: MouseEvent): void {
    if (event.clientY < toolbarReach) show();
  }

  document.addEventListener("pointermove", showNear, { passive: true });
  page.addEventListener("mouseleave", showNear);
  const update = () => {
    page.classList.toggle("is-scrolled", window.scrollY > 8);
    if (window.scrollY < lastScroll) show();
    lastScroll = window.scrollY;
  };
  document.addEventListener("scroll", update, { passive: true });
  // Pressing a button keeps the caret in the editor.
  query(".toolbar").addEventListener("pointerdown", (event) => event.preventDefault());
  update();
}

/** `onSelected` saves the chosen theme. */
export function setupThemeSwitch(onSelected: (mode: ThemeMode) => void): void {
  const themeOptions = document.querySelectorAll<HTMLButtonElement>(".theme-option");

  /** Marks the button of the selected theme. */
  function updateThemeOptions(): void {
    const mode = getTheme();
    for (const option of themeOptions) {
      option.setAttribute("aria-pressed", String(option.dataset.themeMode === mode));
    }
  }

  for (const option of themeOptions) {
    option.addEventListener("click", () => {
      const mode = option.dataset.themeMode;
      if (!isThemeMode(mode)) return;
      onSelected(mode);
      // The other tabs get the choice through the extension: this one waits about that long.
      window.setTimeout(() => setTheme(mode), delays.themeSync);
    });
  }
  onThemeChange(updateThemeOptions);
  updateThemeOptions();
}
