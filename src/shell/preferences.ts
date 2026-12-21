// Preferences and page settings come from the editor pages and from storage: only known fields with
// valid values are kept (mirrors webview/src/host/preferences.ts).

/** Style choices shared by every ViewLive tab and kept across sessions. */
export type Preferences = {
  theme?: "system" | "light" | "dark";
  profile?: "basic" | "github" | "gitlab" | "vscode" | "custom";
  customCss?: string;
  customCssDraft?: string;
  footnotes?: { links?: boolean; keywords?: boolean; words?: { word: string; text: string; on: boolean }[] };
  docked?: { tools?: boolean; styles?: boolean };
};

/** Footnote switches of one file; unset: the global ones. */
export type PageSettings = { links?: boolean; keywords?: boolean };

/** Only the two switches, each only when a boolean. */
export function sanitizeSwitches(value: unknown): PageSettings {
  const input = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const settings: PageSettings = {};
  if (typeof input.links === "boolean") {
    settings.links = input.links;
  }
  if (typeof input.keywords === "boolean") {
    settings.keywords = input.keywords;
  }
  return settings;
}

/** Keyword entries kept: at most this many, each text at most `maxKeywordText` long. */
const maxKeywords = 500;
const maxKeywordText = 2000;
/** Longer CSS (applied or draft) is not stored. */
const maxStoredCss = 512 * 1024;

/** Keeps only known fields with valid values. */
export function sanitizePreferences(value: unknown): Preferences {
  if (typeof value !== "object" || value === null) {
    return {};
  }
  const input = value as Record<string, unknown>;
  const preferences: Preferences = {};
  if (input.theme === "system" || input.theme === "light" || input.theme === "dark") {
    preferences.theme = input.theme;
  }
  if (
    input.profile === "basic" ||
    input.profile === "github" ||
    input.profile === "gitlab" ||
    input.profile === "vscode" ||
    input.profile === "custom"
  ) {
    preferences.profile = input.profile;
  }
  if (typeof input.customCss === "string" && input.customCss.length <= maxStoredCss) {
    preferences.customCss = input.customCss;
  }
  if (typeof input.customCssDraft === "string" && input.customCssDraft.length <= maxStoredCss) {
    preferences.customCssDraft = input.customCssDraft;
  }
  if (typeof input.footnotes === "object" && input.footnotes !== null) {
    const footnotes = input.footnotes as Record<string, unknown>;
    const words = Array.isArray(footnotes.words)
      ? footnotes.words
          .filter(
            (entry): entry is { word: string; text: string; on: boolean } =>
              typeof entry === "object" &&
              entry !== null &&
              typeof entry.word === "string" &&
              typeof entry.text === "string" &&
              typeof entry.on === "boolean" &&
              entry.word.length <= maxKeywordText &&
              entry.text.length <= maxKeywordText,
          )
          .slice(0, maxKeywords)
          .map(({ word, text, on }) => ({ word, text, on }))
      : undefined;
    preferences.footnotes = { ...sanitizeSwitches(footnotes), ...(words ? { words } : {}) };
  }
  if (typeof input.docked === "object" && input.docked !== null) {
    const docked = input.docked as Record<string, unknown>;
    preferences.docked = {
      ...(typeof docked.tools === "boolean" ? { tools: docked.tools } : {}),
      ...(typeof docked.styles === "boolean" ? { styles: docked.styles } : {}),
    };
  }
  return preferences;
}
