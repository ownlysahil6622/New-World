// Usage log, on this phone only. Privacy first:
// - Stored in localStorage on the device. Never sent anywhere by the app.
// - The customer sends it themselves ("Send to Steve" opens the share sheet), or clears it.
// - What is kept: what was typed or heard as text, what came back, taps, timings, feedback.
//   No audio, no location or area, no name or phone, nothing from outside this app.
// - Off switch under You. When off, nothing new is recorded.

const KEY = "nw.events.v1";
const PREF = "nw.tracking.v1";
const FIRST_RUN = "nw.firstrun.v1";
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
