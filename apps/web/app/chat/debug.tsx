"use client";
// Round 37 (decision 0033 #10): a small debug view for the founder's phone tests. Hidden by default; shown with
// ?debug=1, or by tapping the version label on the start screen. It answers "which build, which menu, which reader,
// and what did Genie hear and understand on the last turn". Read-only; never sent anywhere.
import { useEffect, useState } from "react";
import { APP_VERSION } from "../version";

interface Info {
  dishes?: number;
  menu?: string;
  menuVersion?: string;
  menuLoadMs?: number;
  reader?: string;
  lastTurn?: { text?: string; rawText?: string; intent?: string; reader?: string; ms: number; options: number };
}

/** ?debug=1 in the address, read once on open. */
export function debugFromUrl(search: string): boolean {
  return new URLSearchParams(search).get("debug") === "1";
}

export function DebugPanel({ tick, onClose }: { tick: number; onClose: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    let live = true;
    if (process.env.NEXT_PUBLIC_BACKEND !== "browser") {
      setInfo({ reader: "server mode" });
      return;
    }
    import("../../lib/browser/backend")
      .then((m) => m.debugInfo())
      .then((d) => live && setInfo(d), () => live && setInfo({ menu: "not loaded" }));
    return () => {
      live = false;
    };
  }, [tick]);
  const build = process.env.NEXT_PUBLIC_BUILD_ID || "dev";
  const t = info?.lastTurn;
  return (
    <aside className="dbg" aria-label="Debug" onClick={onClose}>
      <p>
        <b>v{APP_VERSION}</b> · {build}
      </p>
      <p>
        menu: {info?.dishes?.toLocaleString("en-IN") ?? "…"} dishes ({info?.menu ?? "…"}) · {info?.menuVersion ?? "…"}
        {info?.menuLoadMs !== undefined ? ` · ready at ${info.menuLoadMs} ms` : ""}
      </p>
      <p>reader: {info?.reader ?? "…"}</p>
      {t ? (
        <>
          <p>heard: {t.rawText ?? "(typed)"}</p>
          <p>text: {t.text ?? "(tap)"}</p>
          <p>
            intent: {t.intent ?? "–"} · {t.options} cards · {t.ms} ms{t.reader ? ` · reader ${t.reader}` : ""}
          </p>
        </>
      ) : (
        <p>no Genie turn yet</p>
      )}
    </aside>
  );
}
