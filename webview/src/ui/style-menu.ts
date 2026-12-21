// How the paper looks: the render profile, the custom profile's CSS and the custom stylesheets. They are
// chosen in the app's Styles section (src/shell/styles.ts) and reach this page as preferences.
import type { Stylesheet } from "../host/host";
import type { Preferences } from "../host/preferences";
import { isRenderProfile, setRenderProfile, type RenderProfile } from "../paper/profiles";
import { basicCss, customCssTemplate } from "../paper/presets";
import { keepPlace } from "./keep-place";

export type StylePreferences = Omit<Preferences, "theme">;

export type StyleMenu = {
  /** The current choices, saved together with the footnote rules. */
  preferences(): StylePreferences;
  /** Applies preferences changed in the app. */
  apply(preferences: Preferences): void;
  /** CSS of the custom stylesheet files, applied after the paper CSS. */
  setExternalStylesheets(stylesheets: Stylesheet[]): void;
};

/** The custom profile is Basic plus the CSS last applied in the app's CSS editor. */
export function setupStyleMenu(initial: Preferences): StyleMenu {
  let activeProfile: RenderProfile = isRenderProfile(initial.profile) ? initial.profile : "basic";
  /** CSS of the custom profile, kept while another profile is shown: the template until other CSS is applied. */
  let customCss = typeof initial.customCss === "string" ? initial.customCss : customCssTemplate;
  /** The CSS editor's text (not yet applied), kept for saving. */
  let cssDraft = typeof initial.customCssDraft === "string" ? initial.customCssDraft : customCss;
  let externalStylesheets: Stylesheet[] = [];

  // The built-in CSS stays as it is; the custom profile's CSS and the custom stylesheets come after it.
  const paperStyles = document.createElement("style");
  const customProfileStyles = document.createElement("style");
  const customStyles = document.createElement("style");
  paperStyles.textContent = basicCss;
  document.head.append(paperStyles, customProfileStyles, customStyles);

  /** Puts the custom profile's CSS (while it is shown) and the custom stylesheets into the page. */
  function applyStylesheets(): void {
    customProfileStyles.textContent = activeProfile === "custom" ? customCss : "";
    customStyles.textContent = externalStylesheets
      .map((stylesheet) => `/* ${stylesheet.name.replaceAll("*/", "* /")} */\n${stylesheet.text}`)
      .join("\n");
  }

  setRenderProfile(activeProfile);
  applyStylesheets();

  return {
    preferences: () => ({
      profile: activeProfile,
      // The template is part of the bundle; only store CSS the user actually wrote.
      customCss: customCss !== customCssTemplate ? customCss : undefined,
      customCssDraft: cssDraft !== customCss ? cssDraft : undefined,
    }),
    setExternalStylesheets(stylesheets) {
      externalStylesheets = stylesheets;
      applyStylesheets();
    },
    apply(next) {
      customCss = typeof next.customCss === "string" ? next.customCss : customCssTemplate;
      cssDraft = typeof next.customCssDraft === "string" ? next.customCssDraft : customCss;
      // Profiles space the text differently.
      keepPlace(() => {
        if (isRenderProfile(next.profile)) {
          activeProfile = next.profile;
          setRenderProfile(next.profile);
        }
        applyStylesheets();
      });
    },
  };
}
