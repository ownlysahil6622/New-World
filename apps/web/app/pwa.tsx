"use client";
// Static build only: registers the offline-shell service worker (written by scripts/build-pages.mjs).
import { useEffect } from "react";

export function RegisterServiceWorker({ path, scope }: { path: string; scope: string }) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(path, { scope }).catch(() => {});
  }, [path, scope]);
  return null;
}
