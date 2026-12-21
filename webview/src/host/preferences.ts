// Global style preferences (theme, profile, custom CSS), shared by every ViewLive tab.
// The extension stores them in globalState, injects them into the page and relays changes.
import { delays } from "../delays";
import { getPanelState, onHostMessage, postToHost, setPanelState } from "./host";
import type { RenderProfile } from "../paper/profiles";
import type { ThemeMode } from "../paper/theme";

/** Mirrors `Preferences` in src/extension.ts. */
export type Preferences = {
  theme?: ThemeMode;
  profile?: RenderProfile;
  /** CSS of the custom profile, kept while another profile is shown. */
  customCss?: string;
  /** The CSS editor's text when it was changed but not applied. */
  customCssDraft?: string;
};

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
