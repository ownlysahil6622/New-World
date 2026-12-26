"use client";
// Static build only: registers the offline-shell service worker (written by scripts/build-pages.mjs).
// Round 22: registered only after the first visit's own downloads (page, then the menu JSON), so the
// install precache never competes with them. A repeat visit is already controlled; nothing changes there.
import { useEffect } from "react";
import { menuSettled } from "../lib/browser/menu";

export function RegisterServiceWorker({ path, scope }: { path: string; scope: string }) {
  useEffect(() => {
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
  }, [path, scope]);
  return null;
}
