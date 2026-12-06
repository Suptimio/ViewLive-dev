// Top bar: auto-hiding header with the theme switch, export and the styles menu toggle.
import { getTheme, isThemeMode, onThemeChange, setTheme, type ThemeMode } from "../paper/theme";
import { delays } from "../delays";
import { query } from "./dom";

export type Toolbar = { expand(): void };

/** Collapses the bar when the pointer leaves it; `onThemeSelected` saves the chosen theme. */
export function setupToolbar(hooks: { onThemeSelected(mode: ThemeMode): void }): Toolbar {
  const toolbar = query<HTMLElement>(".toolbar");
  const themeOptions = toolbar.querySelectorAll<HTMLButtonElement>(".theme-option");
  let collapseTimer: number | undefined;

  /** Shows the bar now. */
  function expand(): void {
    window.clearTimeout(collapseTimer);
    collapseTimer = undefined;
    toolbar.classList.remove("is-collapsed");
  }

  /** Collapses after a pause, unless the pointer or the focus is back in the bar. */
  function collapseLater(): void {
    window.clearTimeout(collapseTimer);
    collapseTimer = window.setTimeout(() => {
      if (!toolbar.matches(":hover, :focus-within")) toolbar.classList.add("is-collapsed");
    }, delays.toolbarCollapse);
  }

  toolbar.addEventListener("mouseenter", expand);
  toolbar.addEventListener("mouseleave", collapseLater);
  toolbar.addEventListener("focusout", collapseLater);
  collapseLater();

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
      hooks.onThemeSelected(mode);
      // The other tabs get the choice through the extension: this one waits about that long.
      window.setTimeout(() => setTheme(mode), delays.themeSync);
    });
  }
  onThemeChange(updateThemeOptions);
  updateThemeOptions();

  return { expand };
}
