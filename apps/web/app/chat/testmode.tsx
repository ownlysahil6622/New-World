"use client";
// Round 28: test mode for the Koramangala customer test. Opened with ?test=1 (kept for this tab in
// sessionStorage, so in-app navigation keeps it; ?test=0 turns it off). Without it nothing renders.
// "Copy my chat" puts a plain-text transcript on the clipboard. Nothing is sent anywhere, nothing is stored
// beyond this tab's session, and the transcript masks PINs, card numbers, phone numbers and names.
import { useEffect, useRef, useState } from "react";
import type { ConfirmationCard, OptionCard, RestaurantCard } from "@newworld/orders/types";
import { Sheet } from "./sheets";
import type { CloseView } from "./thread";
import type { DishCardInfo } from "./dishanswer";
import { buildTranscript, withTimings, type TranscriptCard, type TranscriptEnv, type TranscriptTurn } from "./transcript";

const FLAG = "nw.test.v1";

/** True when this tab was opened with ?test=1 (or an earlier page in this tab was). Read after mount. */
export function useTestMode(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("test");
      if (q === "1") sessionStorage.setItem(FLAG, "1");
      else if (q === "0") sessionStorage.removeItem(FLAG);
      setOn(sessionStorage.getItem(FLAG) === "1");
    } catch {
      setOn(new URLSearchParams(window.location.search).get("test") === "1");
    }
  }, []);
  return on;
}

/** The chat as Chat.tsx keeps it, read loosely: only what the transcript needs. */
type LooseMsg = { id: string; kind: string };
type M = LooseMsg & Record<string, unknown>;

const fromOption = (c: OptionCard): TranscriptCard => ({ name: c.headline || c.dishes[0]?.name || "dish", pricePaise: c.bill?.grandTotalPaise, kitchen: c.restaurant?.name });

/** Chat messages → transcript turns. Payment details and the address are never read. */
export function turnsOf(msgs: readonly LooseMsg[]): Array<TranscriptTurn & { id: string }> {
  const out: Array<TranscriptTurn & { id: string }> = [];
  for (const raw of msgs) {
    const m = raw as M;
    const id = m.id;
    switch (m.kind) {
      case "you":
        out.push({ id, who: "you", text: String(m.text ?? "") });
        break;
      case "agent":
      case "allergy":
        out.push({ id, who: "app", text: String(m.text ?? "") });
        break;
      case "options": {
        const cards = (m.cards as OptionCard[] | undefined) ?? [];
        const shown = typeof m.shown === "number" && m.shown > 0 ? cards.slice(0, m.shown) : cards;
        out.push({ id, who: "app", text: typeof m.line === "string" ? m.line : `${cards.length} ${cards.length === 1 ? "pick" : "picks"}`, cards: shown.map(fromOption) });
        break;
      }
      case "mention": {
        const c = m.card as OptionCard | undefined;
        out.push({ id, who: "app", text: "Pointed at a card", cards: c ? [fromOption(c)] : [] });
        break;
      }
      case "close": {
        const c = m.close as CloseView | undefined;
        out.push({ id, who: "app", text: c?.line ?? "", cards: c?.name ? [{ name: c.name, pricePaise: c.totalPaise }] : [] });
        break;
      }
      case "confirm": {
        const c = m.card as ConfirmationCard | undefined;
        const state = typeof m.state === "string" ? m.state : "";
        out.push({ id, who: "app", text: `Bill${state ? ` (${state})` : ""}`, cards: c ? [{ name: c.lines?.map((l) => `${l.qty} × ${l.name}`).join(", ") || "order", pricePaise: c.bill?.grandTotalPaise, kitchen: c.restaurant?.name }] : [] });
        break;
      }
      case "dish": {
        const d = m.info as DishCardInfo | undefined;
        out.push({ id, who: "app", text: "Dish card", cards: d ? [{ name: d.name, kitchen: d.restaurantName }] : [] });
        break;
      }
      case "restaurants": {
        const rs = (m.cards as RestaurantCard[] | undefined) ?? [];
        out.push({ id, who: "app", text: `${rs.length} kitchens`, cards: rs.map((r) => ({ name: r.topDishes.map((d) => `${d.name} ₹${d.priceRupees}`).join(", ") || "kitchen", kitchen: r.name })) });
        break;
      }
      case "tracking":
        if (m.latest) out.push({ id, who: "app", text: `Tracking: ${String(m.status ?? "")}` });
        break;
      default:
        out.push({ id, who: "app", text: `[${m.kind}]` });
    }
  }
  return out;
}

function envNow(): TranscriptEnv {
  const nav = navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean } };
  const c = nav.connection;
  const connection = c
    ? [c.effectiveType, typeof c.downlink === "number" ? `~${c.downlink} Mbps` : "", typeof c.rtt === "number" ? `${c.rtt} ms round trip` : "", c.saveData ? "data saver on" : ""].filter(Boolean).join(", ")
    : undefined;
  const r = (globalThis as { __nwReader?: { state?: string; loadMs?: number; firstReadMs?: number | string } }).__nwReader;
  const reader = !r
    ? process.env.NEXT_PUBLIC_ASK_MODEL
      ? "not loaded yet (loads when the chat opens)"
      : undefined
    : r.state === "loaded"
      ? `loaded in ${r.loadMs} ms${r.firstReadMs !== undefined ? `, first read ${r.firstReadMs}${typeof r.firstReadMs === "number" ? " ms" : ""}` : ", not used yet"}`
      : r.state === "failed"
        ? "failed to load (rules only)"
        : "still loading";
  return {
    at: new Date(),
    userAgent: navigator.userAgent,
    screen: `${screen.width}×${screen.height} @${window.devicePixelRatio}x, window ${window.innerWidth}×${window.innerHeight}`,
    connection: connection || undefined,
    reader,
  };
}

/** The quiet "Copy my chat" pill for the top bar, its toast and the fallback sheet. Mount only in test mode. */
export function TestCopy({ msgs }: { msgs: readonly LooseMsg[] }) {
  // When each message was first on screen (ms). Messages restored from an earlier visit get no time.
  const seen = useRef<Map<string, number | null>>(new Map());
  const first = useRef(true);
  useEffect(() => {
    const now = Date.now();
    for (const m of msgs) if (!seen.current.has(m.id)) seen.current.set(m.id, first.current ? null : now);
    first.current = false;
  }, [msgs]);

  const [toast, setToast] = useState("");
  const [sheetText, setSheetText] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  async function copy() {
    const turns = turnsOf(msgs);
    const timed = withTimings(turns, (i) => seen.current.get(turns[i]!.id) ?? undefined);
    const text = buildTranscript(timed, envNow());
    try {
      await navigator.clipboard.writeText(text);
      setToast("Copied — paste it to the person running the test");
    } catch {
      setSheetText(text);
    }
  }

  return (
    <>
      <button type="button" className="testcopy" onClick={() => void copy()}>
        Copy my chat
      </button>
      {toast && (
        <div className="toast testcopy__toast" role="status">
          <p className="t-body">{toast}</p>
        </div>
      )}
      {sheetText !== null && (
        <Sheet title="Your chat" onClose={() => setSheetText(null)} footer={<button type="button" className="btn btn--solid" onClick={() => setSheetText(null)}>Done</button>}>
          <p className="t-body ink2">Copying didn&apos;t work here. Press and hold the text, Select All, then Copy.</p>
          <textarea className="well testcopy__text" readOnly value={sheetText} rows={12} onFocus={(e) => e.currentTarget.select()} aria-label="Your chat as text" />
        </Sheet>
      )}
    </>
  );
}
