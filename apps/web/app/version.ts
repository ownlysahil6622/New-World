// The one place the app's version lives (Round 34: Sahil asked to see which build he is testing).
// APP_VERSION is bumped by hand per round. BUILD_ID is the git short sha of HEAD, passed in by
// scripts/build-pages.mjs as NEXT_PUBLIC_BUILD_ID at build time; "dev" when run without it.
export const APP_VERSION = "36.0";

export function versionLabel(buildId: string | undefined = process.env.NEXT_PUBLIC_BUILD_ID): string {
  const id = (buildId ?? "").trim();
  return `Version ${APP_VERSION} \u00b7 ${/^[0-9a-f]{4,40}$/i.test(id) ? id : "dev"}`;
}

export const VERSION_LABEL = versionLabel();
