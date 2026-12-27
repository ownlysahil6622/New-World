// Round 22 (Carmack): the static build's menu is a fetched JSON file, not part of the JS bundle.
// scripts/build-pages.mjs writes it as <base>/seed/menu.<hash>.json (defaults left out, see
// services/orders/src/slim.ts) and passes the name in NEXT_PUBLIC_SEED_FILE. Tiny on purpose:
// lib/api.ts imports it to start the download while the page hydrates, without pulling in the
// order service or the agent. First paint never waits for it.

let pending: Promise<unknown> | undefined;

export function menuUrl(): string {
  const file = process.env.NEXT_PUBLIC_SEED_FILE;
  if (!file) throw new Error("NEXT_PUBLIC_SEED_FILE is not set: build the static site with npm run build:pages.");
  return `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/${file}`;
}

/** The slim menu JSON, fetched once (again after a failure, e.g. a first visit that went offline). */
export function fetchMenu(): Promise<unknown> {
  pending ??= fetch(menuUrl())
    .then((r) => {
      if (!r.ok) throw new Error(`menu ${r.status}`);
      return r.json() as Promise<unknown>;
    })
    .catch((e: unknown) => {
      pending = undefined;
      throw e;
    });
  return pending;
}

/**
 * Settles once the first menu download is done (or failed, or never started), at most `maxMs` later.
 * The service worker registers after this, so its install precache does not compete with the
 * first visit's own downloads (decision 0016).
 */
export function menuSettled(maxMs = 8000): Promise<void> {
  const done = pending ? pending.then(() => {}, () => {}) : Promise.resolve();
  return Promise.race([done, new Promise<void>((r) => setTimeout(r, maxMs))]);
}

/** Starts the download early; errors are left for the first real call to report. */
export function prefetchMenu(): void {
  if (typeof window === "undefined" || !process.env.NEXT_PUBLIC_SEED_FILE) return;
  fetchMenu().catch(() => {});
}

// ---------- Round 27: the 100k generated dishes, a second file fetched after first paint ----------

/** The generated-dishes file (one kitchen per line), or undefined when the build has none. */
export function generatedMenuUrl(): string | undefined {
  const file = process.env.NEXT_PUBLIC_SEED_GEN_FILE;
  return file ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/${file}` : undefined;
}

/** The generated-dishes file as text (parsed a line at a time by the caller, in idle slices). */
export async function fetchGeneratedMenuText(): Promise<string> {
  const url = generatedMenuUrl();
  if (!url) throw new Error("no generated menu in this build");
  const r = await fetch(url);
  if (!r.ok) throw new Error(`generated menu ${r.status}`);
  return r.text();
}
