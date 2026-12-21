// The active render profile (Basic, GitHub-like, ...). It is set as `data-profile` on <html>,
// which the profile stylesheets (profiles/*.css) match. "custom" is Basic plus the user's own CSS.
export type RenderProfile = "basic" | "github" | "gitlab" | "vscode" | "custom";

const profiles: RenderProfile[] = ["basic", "github", "gitlab", "vscode", "custom"];

let activeProfile: RenderProfile = "basic";

/** The profile set last. */
export function getRenderProfile(): RenderProfile {
  return activeProfile;
}

/** Type guard for values from saved preferences or data attributes. */
export function isRenderProfile(profile: unknown): profile is RenderProfile {
  return profiles.some((knownProfile) => knownProfile === profile);
}

/** Activates `profile`; throws for an unknown one. */
export function setRenderProfile(profile: RenderProfile): void {
  if (!isRenderProfile(profile)) {
    throw new Error(`Unknown render profile: ${profile}`);
  }

  activeProfile = profile;
  document.documentElement.dataset.profile = profile;
}
