import type { NextConfig } from "next";

// STATIC_EXPORT=1: the browser-only build for GitHub Pages (npm run build:pages at the root).
// No server: API routes are left out (pageExtensions below) and lib/api.ts calls the in-page
// backend instead (NEXT_PUBLIC_BACKEND=browser). Normal dev/build/start are unchanged.
const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = staticExport ? (process.env.PAGES_BASE_PATH ?? "/New-World") : "";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@newworld/orders", "@newworld/agent"],
  // A second dev server (e.g. the e2e on another port) needs its own build folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  ...(staticExport && {
    output: "export",
    basePath,
    assetPrefix: basePath,
    trailingSlash: true,
    images: { unoptimized: true },
    // Only .tsx files become routes, so app/**/route.ts (the server API) is not part of the export.
    pageExtensions: ["tsx"],
    // NEXT_PUBLIC_SEED_FILE: the menu JSON scripts/build-pages.mjs writes (round 22: not bundled).
    // NEXT_PUBLIC_SEED_GEN_FILE: round 27's 100k generated dishes, fetched after first paint (lib/browser/backend.ts).
    env: { NEXT_PUBLIC_BACKEND: "browser", NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_SEED_FILE: process.env.NEXT_PUBLIC_SEED_FILE ?? "", NEXT_PUBLIC_SEED_GEN_FILE: process.env.NEXT_PUBLIC_SEED_GEN_FILE ?? "" },
    // The page runs the rules agent only: no Claude SDK in the bundle (and never a key).
    turbopack: { resolveAlias: { "@anthropic-ai/sdk": "./lib/browser/no-anthropic.ts" } },
  }),
};

export default nextConfig;
