// Who is using the app on this phone, and the demo tracking speed. Kept in localStorage only.
// "own": the customer made in first-run setup (their answers are kept so the profile can be
// rebuilt if a dev server restarts and forgets it). "demo": one of the seeded demo customers.
import type { ProfileInput } from "./api";

const KEY = "nw.me.v1";
const SPEED_KEY = "nw.speed.v1";

export type Me = { kind: "own"; customerId: string; input: ProfileInput } | { kind: "demo"; customerId: string };
export type DemoSpeed = "fast" | "real";

function storage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function loadMe(): Me | null {
  try {
    const m = JSON.parse(storage()?.getItem(KEY) ?? "null") as Me | null;
    if (!m || typeof m.customerId !== "string") return null;
    // Decision 0012: Koramangala only. An area saved before that would fail a profile rebuild.
    if (m.kind === "own" && m.input?.area && m.input.area !== "Koramangala") m.input = { ...m.input, area: "Koramangala" };
    return m;
  } catch {
    return null;
  }
}

export function saveMe(m: Me | null): void {
  try {
    if (m) storage()?.setItem(KEY, JSON.stringify(m));
    else storage()?.removeItem(KEY);
  } catch {
    /* private mode: lasts for this visit only */
  }
}

/** Fast by default in the browser-only (Pages) build and in demos; "Real" is real minutes. */
export function demoSpeed(): DemoSpeed {
  const v = storage()?.getItem(SPEED_KEY);
  return v === "real" ? "real" : "fast";
}

export function setDemoSpeed(v: DemoSpeed): void {
  try {
    storage()?.setItem(SPEED_KEY, v);
  } catch {
    /* ignore */
  }
}
