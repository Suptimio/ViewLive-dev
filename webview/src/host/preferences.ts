// Global preferences (theme, profile, custom CSS, footnote rules), shared by every ViewLive tab.
// The extension stores them in globalState, injects them into the page and relays changes.
import { delays } from "../delays";
import { getPanelState, onHostMessage, postToHost, setPanelState } from "./host";
import type { RenderProfile } from "../paper/profiles";
import type { ThemeMode } from "../paper/theme";
import type { Keyword } from "../actions/footnotes";

/** Mirrors `Preferences` in src/extension.ts. */
export type Preferences = {
  theme?: ThemeMode;
  profile?: RenderProfile;
  /** CSS of the custom profile, kept while another profile is shown. */
  customCss?: string;
  /** The CSS editor's text when it was changed but not applied. */
  customCssDraft?: string;
  /** Automatic footnotes (actions/footnotes.ts) on every page that has no own setting, and the keywords. */
  footnotes?: { links?: boolean; keywords?: boolean; words?: Keyword[] };
  /** Panels kept open beside the paper, in every tab. */
  docked?: { tools?: boolean; styles?: boolean };
};

/** The footnote switches of this file alone, stored by the extension per document; unset: the global ones. */
export type PageSettings = { links?: boolean; keywords?: boolean };

/** The global preferences injected by the extension win over this panel's own state. */
export function readSavedPreferences(): Preferences {
  const local = getPanelState() ?? {};
  const script = document.getElementById("viewlive-preferences");
  if (!script?.textContent) return local;
  try {
    const global: unknown = JSON.parse(script.textContent);
    return typeof global === "object" && global !== null && Object.keys(global).length
      ? (global as Preferences)
      : local;
  } catch (error) {
    console.error("Could not read saved ViewLive preferences.", error);
    return local;
  }
}

let pendingSave: number | undefined;

/**
 * Saves for this panel right away and globally (through the extension) after a pause, or at once
 * with `now` (a theme switch: the other tabs change together with this one).
 */
export function savePreferences(preferences: Preferences, now = false): void {
  setPanelState(preferences);
  // Debounced: the CSS editor saves on every keystroke.
  window.clearTimeout(pendingSave);
  pendingSave = window.setTimeout(() => {
    pendingSave = undefined;
    postToHost({ type: "preferences", preferences });
  }, now ? 0 : delays.preferencesSave);
}

/** Fires when another tab changed the preferences (relayed by the extension). */
export function onPreferencesChanged(listener: (preferences: Preferences) => void): void {
  onHostMessage((message) => {
    if (message.type !== "preferences") return;
    setPanelState(message.preferences);
    listener(message.preferences);
  });
}
