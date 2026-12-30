"use client";
// Static build only: registers the offline-shell service worker (written by scripts/build-pages.mjs).
// Round 22: registered only after the first visit's own downloads (page, then the menu JSON), so the
// install precache never competes with them. A repeat visit is already controlled; nothing changes there.
// Round 37 (decision 0033 #10): on open, the page checks it is the latest build (app/update.ts) and, if not, updates
// the worker and reloads once. Offline, the check fails quietly and the cached build keeps working.
import { useEffect } from "react";
import { menuSettled } from "../lib/browser/menu";
import { RELOADED_KEY, TAKEOVER_WAIT_MS, reloadOnce, updateAction } from "./update";

/** Set by the chat on its first turn or tap: from then on, a newer build waits for the next open. */
export function chatStarted(): boolean {
  return !!(globalThis as { __nwChatStarted?: boolean }).__nwChatStarted;
}
export function markChatStarted(): void {
  (globalThis as { __nwChatStarted?: boolean }).__nwChatStarted = true;
}

function pageRelease(): string | undefined {
  return document.querySelector<HTMLMetaElement>('meta[name="nw-release"]')?.content || undefined;
}

async function latestRelease(url: string): Promise<string | undefined> {
  try {
    const r = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return undefined;
    const v = (await r.json()) as { release?: unknown };
    return typeof v.release === "string" ? v.release : undefined;
  } catch {
    return undefined;
  }
}

async function checkForUpdate(versionUrl: string, scope: string): Promise<void> {
  const latest = await latestRelease(versionUrl);
  let reloadedFor: string | null = null;
  try {
    reloadedFor = sessionStorage.getItem(RELOADED_KEY);
  } catch {
    /* private mode */
  }
  if (updateAction({ current: pageRelease(), latest, reloadedFor, chatStarted: chatStarted() }) === "none") return;
  try {
    sessionStorage.setItem(RELOADED_KEY, latest!);
  } catch {
    /* without sessionStorage the loop guard is the release check itself */
  }
  const go = reloadOnce(
    () => window.location.reload(),
    () => !chatStarted(),
  );
  const sw = "serviceWorker" in navigator ? navigator.serviceWorker : undefined;
  const reg = sw?.controller ? await sw.getRegistration(scope).catch(() => undefined) : undefined;
  if (!sw || !reg) return void go();
  sw.addEventListener("controllerchange", () => void go(), { once: true });
  reg.update().catch(() => {});
  setTimeout(() => void go(), TAKEOVER_WAIT_MS);
}

export function RegisterServiceWorker({ path, scope, versionUrl }: { path: string; scope: string; versionUrl: string }) {
  useEffect(() => {
    void checkForUpdate(versionUrl, scope);
    if (!("serviceWorker" in navigator)) return;
    let live = true;
    const loaded = document.readyState === "complete" ? Promise.resolve() : new Promise<void>((r) => window.addEventListener("load", () => r(), { once: true }));
    loaded
      .then(() => menuSettled())
      .then(() => {
        if (live) navigator.serviceWorker.register(path, { scope }).catch(() => {});
      });
    return () => {
      live = false;
    };
  }, [path, scope, versionUrl]);
  return null;
}
