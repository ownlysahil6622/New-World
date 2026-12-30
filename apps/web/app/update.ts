// Round 37 (decision 0033 #10): the phone always runs the latest build. Pure rules, unit-tested (test/round37.test.ts);
// app/pwa.tsx does the fetching and reloading.
//
// On open the page fetches version.json with cache: "no-store" and compares its release id with the one written into
// this page (<meta name="nw-release">). If they differ, the service worker is asked to update and the page reloads
// once when the new worker takes over (controllerchange), or after a few seconds if the worker was already the latest
// and only the page was old. Never twice for the same release (sessionStorage), never once a chat has started (it
// would wipe what the customer is doing), and never when either id is unknown (offline, a dev build).

export const RELOADED_KEY = "nw.reloadedFor";
/** If no new worker takes over within this long, the page alone was old: reload anyway (once). */
export const TAKEOVER_WAIT_MS = 4000;

export interface UpdateCheck {
  /** This page's release (meta nw-release); undefined in dev builds. */
  current: string | undefined;
  /** version.json's release; undefined when it could not be fetched. */
  latest: string | undefined;
  /** The release this tab already reloaded for (sessionStorage), if any. */
  reloadedFor: string | null | undefined;
  /** A Genie turn or a tap has already happened on this page. */
  chatStarted: boolean;
}

/** "update": ask the worker to update and reload once. "none": this page is the latest, or must not reload now. */
export function updateAction(c: UpdateCheck): "update" | "none" {
  const ok = (v: string | undefined | null): v is string => typeof v === "string" && /^[0-9a-f]{6,64}$/i.test(v);
  if (!ok(c.current) || !ok(c.latest) || c.current === c.latest) return "none";
  if (c.reloadedFor === c.latest) return "none";
  if (c.chatStarted) return "none";
  return "update";
}

/**
 * One reload per release, whatever fires first (controllerchange or the wait running out). Returns a function that
 * reloads at most once; `reload` and `canReload` are injected (tests).
 */
export function reloadOnce(reload: () => void, canReload: () => boolean): () => boolean {
  let done = false;
  return () => {
    if (done || !canReload()) return false;
    done = true;
    reload();
    return true;
  };
}
