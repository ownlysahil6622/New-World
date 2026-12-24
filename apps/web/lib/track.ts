// Usage log, on this phone only. Privacy first:
// - Stored in localStorage on the device. Never sent anywhere by the app.
// - The customer sends it themselves ("Send to Steve" opens the share sheet), or clears it.
// - What is kept: what was typed or heard as text, what came back, taps, timings, feedback.
//   No audio, no location or area, no name or phone, nothing from outside this app.
// - Off switch under You. When off, nothing new is recorded.

import type { FirstOrderFunnel, FunnelStep, MetricEvent, MetricsSummary, QuestionKind, Tweak } from "@newworld/orders/types";

const KEY = "nw.events.v1";
const PREF = "nw.tracking.v1";
const FIRST_RUN = "nw.firstrun.v1";
/** Round 9: epoch ms of the first setup_shown on this phone (for "seconds from open to first paid order"). */
const FIRST_OPEN = "nw.firstOpenAt";
const MAX_EVENTS = 1500;
const MAX_BYTES = 300_000;
const MAX_TEXT = 300;

export type ReplyKind = "options" | "confirmation" | "question" | "nothing_found" | "text" | "error";
export type FeedbackReason = "Didn't understand" | "Wrong food" | "Too expensive" | "Too slow" | "Other";

export type TrackEvent = { t: string; s: string } & (
  | { type: "app_open"; mode: "server" | "browser"; installed: boolean; width: number }
  | { type: "request"; text: string; via: "voice" | "typed" | "chip" | "card" }
  | { type: "reply"; kind: ReplyKind; options: number; text: string; request: string; ms: number; replyId: string }
  | { type: "tap"; name: string; detail?: string }
  | { type: "voice"; phase: "start" | "result" | "error"; detail?: string; confidence?: number }
  | { type: "order"; phase: "bill_opened" | "paid" | "payment_failed"; source: string; totalPaise: number; msSinceOpen: number; msSinceFirstRequest?: number }
  | { type: "feedback"; rating: "up" | "down"; replyId: string; reasons?: FeedbackReason[]; note?: string; replyText: string; request: string }
  /** Round 8 launch metrics (decision 0005). Same store, same off switch. */
  | { type: "metric"; m: MetricEvent }
);
type NewEvent = TrackEvent extends infer E ? (E extends TrackEvent ? Omit<E, "t" | "s"> : never) : never;

let session = "";
let openedAt = 0;
let firstRequestAt: number | undefined;

function storage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function trackingOn(): boolean {
  try {
    return storage()?.getItem(PREF) !== "off";
  } catch {
    return false;
  }
}

export function setTrackingOn(on: boolean): void {
  safely(() => storage()?.setItem(PREF, on ? "on" : "off"));
}

/** Storage can throw (Safari private mode, full quota): never let the log break the app. */
function safely(f: () => void): void {
  try {
    f();
  } catch {
    /* ignore */
  }
}

export function firstRunSeen(): boolean {
  return storage()?.getItem(FIRST_RUN) === "1";
}
export function markFirstRunSeen(): void {
  safely(() => storage()?.setItem(FIRST_RUN, "1"));
}

export function events(): TrackEvent[] {
  try {
    const raw = storage()?.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as TrackEvent[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function clearEvents(): void {
  safely(() => storage()?.removeItem(KEY));
  firstRequestAt = undefined;
}

const clip = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s);

/** Records one event (if tracking is on). Oldest events drop first past the cap. */
export function track(e: NewEvent): void {
  if (typeof window === "undefined" || !trackingOn()) return;
  if (!session) startSession();
  const ev = { ...e, t: new Date().toISOString(), s: session } as TrackEvent;
  for (const k of ["text", "request", "replyText", "note", "detail"] as const) {
    const v = (ev as Record<string, unknown>)[k];
    if (typeof v === "string") (ev as Record<string, unknown>)[k] = clip(v);
  }
  if (ev.type === "request" && firstRequestAt === undefined) firstRequestAt = Date.now();
  let list = events();
  list.push(ev);
  if (list.length > MAX_EVENTS) list = list.slice(-MAX_EVENTS);
  let json = JSON.stringify(list);
  while (json.length > MAX_BYTES && list.length > 10) {
    list = list.slice(Math.ceil(list.length / 10));
    json = JSON.stringify(list);
  }
  try {
    storage()?.setItem(KEY, json);
  } catch {
    /* storage full or blocked: the log just stops growing */
  }
}

function startSession(): void {
  session = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  openedAt = Date.now();
}

/** Call once per app open. */
export function trackOpen(mode: "server" | "browser"): void {
  startSession();
  const installed = typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
  track({ type: "app_open", mode, installed: !!installed, width: window.innerWidth });
}

/** Times for "time to order": since the app opened, and since the first request this session. */
export function orderTimes(): { msSinceOpen: number; msSinceFirstRequest?: number } {
  const t = Date.now();
  return { msSinceOpen: openedAt ? t - openedAt : 0, msSinceFirstRequest: firstRequestAt !== undefined ? t - firstRequestAt : undefined };
}

// ---------- Launch metrics (round 8, decision 0005). On this phone only. ----------

const TWEAK_NAMES: ReadonlyArray<Tweak | "took_edit"> = ["cheaper", "milder", "lighter", "different_cuisine", "took_edit"];
const QUESTION_KINDS: readonly QuestionKind[] = ["spice", "diet", "jain", "vegan", "allergen", "ingredient", "serves", "price", "eta", "rating", "unknown"];
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/**
 * Round 9: keeps only the fields each funnel event is allowed to hold. Counts and enums only:
 * an allergen name, a dish or any free text can never reach the log, whatever the caller passes.
 * Returns undefined for a malformed event (it is dropped, not guessed).
 */
export function cleanMetric(e: MetricEvent): MetricEvent | undefined {
  const x = e as unknown as Record<string, unknown>;
  switch (e.type) {
    case "setup_shown":
      return { type: "setup_shown" };
    case "setup_done": {
      const n = num(x.allergenCount);
      if ((x.answer !== "nothing" && x.answer !== "chose") || n === undefined || n < 0) return undefined;
      return { type: "setup_done", answer: x.answer, allergenCount: Math.floor(n) };
    }
    case "first_food_shown":
      return x.via === "hero" || x.via === "chat" ? { type: "first_food_shown", via: x.via } : undefined;
    case "tweak_used":
      return TWEAK_NAMES.includes(x.tweak as Tweak) ? { type: "tweak_used", tweak: x.tweak as Tweak | "took_edit" } : undefined;
    case "bill_opened":
      return { type: "bill_opened", first: x.first === true };
    // Round 11 (decision 0007 G10): the kind enum and booleans only. No dish text, no allergen names.
    case "dish_question":
      return QUESTION_KINDS.includes(x.kind as QuestionKind) ? { type: "dish_question", kind: x.kind as QuestionKind, resolved: x.resolved === true } : undefined;
    case "dismissed":
      return { type: "dismissed", replaced: x.replaced === true };
    case "undo_dismiss":
      return { type: "undo_dismiss" };
    default:
      return e;
  }
}

/** Round 9: ms since the first setup_shown on this phone, or undefined if never shown. */
export function msFromFirstOpen(nowMs: number = Date.now()): number | undefined {
  try {
    const t = Number(storage()?.getItem(FIRST_OPEN));
    return Number.isFinite(t) && t > 0 && nowMs >= t ? nowMs - t : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Records one launch-metric event in the same local log. Nothing when tracking is off.
 * Round 9: setup_shown stores nw.firstOpenAt once; a first-order paid event gets msFromFirstOpen
 * filled in when the caller did not set it. Funnel events are cleaned to counts only.
 */
export function metric(e: MetricEvent): void {
  const m = cleanMetric(e);
  if (!m) return;
  if (m.type === "setup_shown" && trackingOn()) safely(() => {
    if (!storage()?.getItem(FIRST_OPEN)) storage()?.setItem(FIRST_OPEN, String(Date.now()));
  });
  if (m.type === "paid" && m.firstOrder && m.msFromFirstOpen === undefined) {
    const ms = msFromFirstOpen();
    track({ type: "metric", m: ms === undefined ? m : { ...m, msFromFirstOpen: ms } });
    return;
  }
  track({ type: "metric", m });
}

const METRIC_TYPES: MetricEvent["type"][] = [
  "first_message",
  "first_pick_accepted",
  "paid",
  "reorder",
  "door_answer",
  "setup_shown",
  "setup_done",
  "first_food_shown",
  "tweak_used",
  "bill_opened",
  "dish_question",
  "dismissed",
  "undo_dismiss",
];

/** Round 9: the first-order funnel steps, in order. */
export const FUNNEL_STEPS: readonly FunnelStep[] = ["setup_shown", "setup_done", "first_food_shown", "first_pick_accepted", "bill_opened", "paid"];

/**
 * Round 9 first-order funnel. Pure, for tests. Counts events at each step; bill_opened counts
 * only first bills and paid only orders tagged firstOrder. dropPct is the share lost from the
 * step before. tweak_used is optional, so it is a side count (tweaksUsed), never a step.
 */
export function summarizeFunnel(ms: MetricEvent[]): FirstOrderFunnel {
  const counts: Record<FunnelStep, number> = { setup_shown: 0, setup_done: 0, first_food_shown: 0, first_pick_accepted: 0, bill_opened: 0, paid: 0 };
  let tweaksUsed = 0;
  const secs: number[] = [];
  for (const m of ms) {
    if (m.type === "tweak_used") tweaksUsed++;
    else if (m.type === "bill_opened") {
      if (m.first) counts.bill_opened++;
    } else if (m.type === "paid") {
      if (m.firstOrder) {
        counts.paid++;
        if (typeof m.msFromFirstOpen === "number" && m.msFromFirstOpen >= 0) secs.push(m.msFromFirstOpen / 1000);
      }
    } else if ((FUNNEL_STEPS as readonly string[]).includes(m.type)) counts[m.type as FunnelStep]++;
  }
  const steps = FUNNEL_STEPS.map((step, i) => {
    const prev = i > 0 ? counts[FUNNEL_STEPS[i - 1]!] : 0;
    const count = counts[step];
    return i > 0 && prev > 0 ? { step, count, dropPct: Math.max(0, Math.round(((prev - count) / prev) * 100)) } : { step, count };
  });
  secs.sort((a, b) => a - b);
  const mid = secs.length >> 1;
  const median = secs.length ? Math.round(secs.length % 2 ? secs[mid]! : (secs[mid - 1]! + secs[mid]!) / 2) : undefined;
  return {
    steps,
    tweaksUsed,
    ...(counts.setup_shown > 0 && { newToFirstPaidPct: Math.round((counts.paid / counts.setup_shown) * 100) }),
    ...(median !== undefined && { medianSecondsToFirstPaid: median }),
  };
}
const DAY_MS = 86_400_000;

/**
 * The three launch targets from the local log. Pure, for tests: pass the events and a clock.
 * - medianSecondsToOrder: median of paid.msFromFirstMessage (target < 60).
 * - firstPickAcceptedPct: of sessions that started ordering (a first message or a pick accepted),
 *   the share where the first pick was accepted (target >= 50).
 * - reorderWithin30dPct: of paid orders, the share followed by another paid order within 30 days.
 *   Orders under 30 days old with no follow-up yet are left out: we cannot tell yet (target >= 40).
 * A figure is undefined until there is something to measure.
 */
export function summarizeMetrics(list: TrackEvent[], nowMs: number = Date.now()): MetricsSummary {
  const counts = Object.fromEntries(METRIC_TYPES.map((k) => [k, 0])) as MetricsSummary["counts"];
  const ms = list.filter((e): e is Extract<TrackEvent, { type: "metric" }> => e.type === "metric" && !!e.m && METRIC_TYPES.includes(e.m.type));
  for (const e of ms) counts[e.m.type] += 1;

  const secs = ms
    .flatMap((e) => (e.m.type === "paid" && typeof e.m.msFromFirstMessage === "number" && e.m.msFromFirstMessage >= 0 ? [e.m.msFromFirstMessage / 1000] : []))
    .sort((a, b) => a - b);
  const mid = secs.length >> 1;
  const medianSecondsToOrder = secs.length ? Math.round(secs.length % 2 ? secs[mid]! : (secs[mid - 1]! + secs[mid]!) / 2) : undefined;

  const started = new Set<string>();
  const accepted = new Set<string>();
  for (const e of ms) {
    if (e.m.type === "first_message" || e.m.type === "first_pick_accepted") started.add(e.s);
    if (e.m.type === "first_pick_accepted") accepted.add(e.s);
  }
  const firstPickAcceptedPct = started.size ? Math.round((accepted.size / started.size) * 100) : undefined;

  const paidAt = ms.filter((e) => e.m.type === "paid").map((e) => Date.parse(e.t)).filter(Number.isFinite).sort((a, b) => a - b);
  let eligible = 0;
  let repeated = 0;
  paidAt.forEach((t, i) => {
    const next = paidAt[i + 1];
    if (next !== undefined && next - t <= 30 * DAY_MS) {
      eligible++;
      repeated++;
    } else if (nowMs - t >= 30 * DAY_MS) eligible++;
  });
  const reorderWithin30dPct = eligible ? Math.round((repeated / eligible) * 100) : undefined;

  return {
    ...(medianSecondsToOrder !== undefined && { medianSecondsToOrder }),
    ...(firstPickAcceptedPct !== undefined && { firstPickAcceptedPct }),
    ...(reorderWithin30dPct !== undefined && { reorderWithin30dPct }),
    counts,
    funnel: summarizeFunnel(ms.map((e) => e.m)),
  };
}

/** For the hidden /metrics page. */
export function metricsSummary(): MetricsSummary {
  return summarizeMetrics(events());
}

// ---------- The report ("Send to Steve") ----------

const secs = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);

export function buildReport(list: TrackEvent[] = events()): string {
  const sessions = new Set(list.map((e) => e.s));
  const requests = list.filter((e): e is Extract<TrackEvent, { type: "request" }> => e.type === "request");
  const replies = list.filter((e): e is Extract<TrackEvent, { type: "reply" }> => e.type === "reply");
  const paid = list.filter((e): e is Extract<TrackEvent, { type: "order" }> => e.type === "order" && e.phase === "paid");
  const fb = list.filter((e): e is Extract<TrackEvent, { type: "feedback" }> => e.type === "feedback");
  const taps = new Map<string, number>();
  for (const e of list) if (e.type === "tap") taps.set(e.name, (taps.get(e.name) ?? 0) + 1);
  const notUnderstood = replies.filter((r) => r.kind === "nothing_found" || r.kind === "question" || r.kind === "error");
  const down = fb.filter((f) => f.rating === "down");
  const reasons = new Map<string, number>();
  for (const f of down) for (const r of f.reasons ?? []) reasons.set(r, (reasons.get(r) ?? 0) + 1);
  const voiceErrors = list.filter((e) => e.type === "voice" && e.phase === "error");
  const times = paid.map((p) => p.msSinceFirstRequest ?? p.msSinceOpen).sort((a, b) => a - b);
  const median = times.length ? times[Math.floor(times.length / 2)]! : undefined;
  const first = list[0]?.t;
  const last = list[list.length - 1]?.t;

  const out: string[] = [];
  out.push("New World Foods (prototype) - usage report");
  out.push(`From this phone, ${first ? new Date(first).toLocaleString("en-IN") : "-"} to ${last ? new Date(last).toLocaleString("en-IN") : "-"}`);
  out.push("");
  out.push("SUMMARY");
  out.push(`Sessions: ${sessions.size}`);
  out.push(`Requests: ${requests.length} (voice ${requests.filter((r) => r.via === "voice").length}, typed ${requests.filter((r) => r.via === "typed").length}, chips ${requests.filter((r) => r.via === "chip").length}, card buttons ${requests.filter((r) => r.via === "card").length})`);
  out.push(`Replies: ${replies.length} (options ${replies.filter((r) => r.kind === "options").length}, questions back ${replies.filter((r) => r.kind === "question").length}, nothing found ${replies.filter((r) => r.kind === "nothing_found").length}, errors ${replies.filter((r) => r.kind === "error").length})`);
  out.push(`Orders paid: ${paid.length}${median !== undefined ? ` (median time to order ${secs(median)})` : ""}`);
  out.push(`Feedback: ${fb.filter((f) => f.rating === "up").length} up, ${down.length} down`);
  if (voiceErrors.length) out.push(`Voice errors: ${voiceErrors.length}`);
  const ms = summarizeMetrics(list);
  if (Object.values(ms.counts).some((n) => n > 0))
    out.push(
      `Launch metrics: median time to order ${ms.medianSecondsToOrder ?? "-"} s (target < 60), first pick accepted ${ms.firstPickAcceptedPct ?? "-"}% (target >= 50), reorder within 30 days ${ms.reorderWithin30dPct ?? "-"}% (target >= 40)`,
    );
  // Round 11: the three new counts (decision 0007 G10), so the report shows them too.
  const answered = list.filter((e) => e.type === "metric" && e.m.type === "dish_question" && e.m.resolved).length;
  if (ms.counts.dish_question || ms.counts.dismissed || ms.counts.undo_dismiss)
    out.push(`Dish questions: ${ms.counts.dish_question} (${answered} answered) · Not this: ${ms.counts.dismissed} · Undo: ${ms.counts.undo_dismiss}`);
  if (taps.size)
    out.push(
      `Taps: ${[...taps]
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => `${k} ${n}`)
        .join(", ")}`,
    );
  out.push("");
  out.push("REQUESTS NOT UNDERSTOOD (asked back, found nothing, or failed)");
  if (!notUnderstood.length) out.push("- none");
  for (const r of notUnderstood) out.push(`- "${r.request}" -> ${r.kind.replace("_", " ")}: ${r.text}`);
  out.push("");
  out.push("THUMBS DOWN");
  if (!down.length) out.push("- none");
  else out.push(`Reasons: ${[...reasons].map(([k, n]) => `${k} ${n}`).join(", ") || "none picked"}`);
  for (const f of down) out.push(`- "${f.request}" -> "${f.replyText}"${f.reasons?.length ? ` [${f.reasons.join(", ")}]` : ""}${f.note ? ` Note: ${f.note}` : ""}`);
  out.push("");
  out.push("RAW EVENTS (JSON)");
  out.push(JSON.stringify(list, null, 1));
  return out.join("\n");
}

export type ShareResult = "shared" | "copied" | "downloaded" | "cancelled" | "failed";

/** Opens the phone's share sheet; falls back to the clipboard. */
export async function shareReport(text: string): Promise<ShareResult> {
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void>; canShare?: (d: ShareData) => boolean };
  if (nav.share) {
    try {
      const file = typeof File !== "undefined" ? new File([text], reportName(), { type: "text/plain" }) : undefined;
      const withFile = file && nav.canShare?.({ files: [file] }) ? { files: [file], title: "New World usage report", text: text.split("\nRAW EVENTS")[0] } : undefined;
      await nav.share(withFile ?? { title: "New World usage report", text });
      return "shared";
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return "cancelled";
    }
  }
  return (await copyReport(text)) ? "copied" : "failed";
}

export async function copyReport(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function downloadReport(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = reportName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reportName(): string {
  return `new-world-usage-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.txt`;
}
