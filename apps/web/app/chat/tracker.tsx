"use client";
// Live tracking (decision 0003, item 5): full screen after paying, minimise back to the chat.
// A drawn map (no map API), a rider dot that moves with the order's own clock, a big countdown,
// the steps, and the rider. Position is derived from the timeline and ETA (contract: no track points).
import { useEffect, useRef, useState } from "react";
import type { Order, OrderStatus } from "@newworld/orders/types";
import { clock, rupees } from "../../lib/format";
import { prefersReducedMotion, useDialog } from "./a11y";
import { ReportIssue } from "./report";
import type { IssueKind, ReportResult } from "./support";

export const TRACK_STEPS = ["Confirmed", "Cooking", "Picked up", "On the way", "At your door"] as const;

export function stepOf(s: OrderStatus): number {
  switch (s) {
    case "paid":
    case "accepted":
      return 0;
    case "preparing":
      return 1;
    case "picked_up":
      return 2;
    case "arriving":
      return 3;
    case "delivered":
      return 4;
    default:
      return -1;
  }
}

const at = (o: Order, s: OrderStatus) => {
  const e = o.timeline.find((x) => x.status === s);
  return e ? Date.parse(e.at) : undefined;
};

export interface Progress {
  step: number;
  /** 0 at the restaurant, 1 at the door. */
  route: number;
  /** In the order's own minutes (demo speed compresses them). 0 when delivered. */
  minutesLeft: number;
  delivered: boolean;
  /** When it should be at the door (wall clock). */
  dueAt: number;
}

/**
 * Where the order is now. The service compresses real minutes by a demo speed, so one "order
 * minute" is measured from the timeline (paid -> accepted is one minute) once it exists.
 */
export function progressOf(o: Order, now: number, fastGuess: boolean): Progress {
  const step = stepOf(o.status);
  const paid = at(o, "paid") ?? Date.parse(o.createdAt);
  const accepted = at(o, "accepted");
  const minMs = accepted && accepted > paid ? accepted - paid : fastGuess ? 60_000 / Math.max(1, o.eta.minMinutes) : 60_000;
  const doneAt = at(o, "delivered") ?? (o.deliveredAt ? Date.parse(o.deliveredAt) : undefined);
  const due = doneAt ?? paid + o.eta.minMinutes * minMs;
  const delivered = step >= 4;
  const picked = at(o, "picked_up");
  let route = 0;
  if (delivered) route = 1;
  else if (picked !== undefined && step >= 2) route = Math.min(0.96, Math.max(0.02, (now - picked) / Math.max(1, due - picked)));
  const minutesLeft = delivered ? 0 : Math.max(1, Math.ceil((due - now) / minMs));
  return { step: Math.max(0, step), route, minutesLeft, delivered, dueAt: delivered ? (doneAt ?? now) : now + minutesLeft * 60_000 };
}

// ---------- The drawn map (portrait, full screen) ----------

const W = 375;
const H = 812;
/** Restaurant to home along drawn streets. The glass card covers the bottom, so the route lives above it. */
const ROUTE: Array<[number, number]> = [
  [72, 452],
  [72, 382],
  [188, 382],
  [188, 282],
  [298, 282],
  [298, 176],
];
const SEGS = ROUTE.slice(1).map((p, i) => {
  const a = ROUTE[i]!;
  return { a, b: p, len: Math.hypot(p[0] - a[0], p[1] - a[1]) };
});
const TOTAL = SEGS.reduce((n, s) => n + s.len, 0);
function pointAt(t: number): [number, number] {
  let d = Math.min(1, Math.max(0, t)) * TOTAL;
  for (const s of SEGS) {
    if (d <= s.len) return [s.a[0] + ((s.b[0] - s.a[0]) * d) / s.len, s.a[1] + ((s.b[1] - s.a[1]) * d) / s.len];
    d -= s.len;
  }
  return ROUTE[ROUTE.length - 1]!;
}
const PATH = ROUTE.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ");
const STREETS_H = [96, 176, 282, 382, 470, 560, 660];
const STREETS_V = [72, 188, 298];

function MapArt({ route, restaurant, reduced }: { route: number; restaurant: string; reduced: boolean }) {
  const [x, y] = pointAt(route);
  const home = ROUTE[ROUTE.length - 1]!;
  const shop = ROUTE[0]!;
  return (
    <svg className="map" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" role="img" aria-label={`Drawn map: the rider is ${Math.round(route * 100)}% of the way from ${restaurant} to your home.`}>
      <defs>
        <linearGradient id="nw-route" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#E0457F" />
          <stop offset="1" stopColor="#FFA48F" />
        </linearGradient>
      </defs>
      <rect className="map__ground" width={W} height={H} />
      <g className="map__park">
        <rect x="96" y="196" width="72" height="66" rx="14" />
        <rect x="210" y="400" width="120" height="52" rx="14" />
        <circle cx="120" cy="520" r="34" />
      </g>
      <g className="map__lane">
        {STREETS_H.map((v) => (
          <path key={`h${v}`} d={`M-10 ${v} H${W + 10}`} />
        ))}
        {STREETS_V.map((v) => (
          <path key={`v${v}`} d={`M${v} -10 V${H + 10}`} />
        ))}
        <path d="M-10 640 C 120 600, 240 700, 385 620" />
      </g>
      <text className="map__text" x="200" y="374">
        11TH MAIN
      </text>
      <path className="map__glow" d={PATH} />
      <path className="map__route" d={PATH} />
      <path className="map__done" d={PATH} pathLength={1} style={{ strokeDasharray: `${route} 2`, transition: reduced ? "none" : undefined }} />
      <g transform={`translate(${shop[0]} ${shop[1]})`}>
        <circle className="map__pin" r="9" />
        <circle className="map__pin-in" r="4" />
        <text className="map__text map__text--strong" x="16" y="5">
          {restaurant}
        </text>
      </g>
      <g transform={`translate(${home[0]} ${home[1]})`}>
        <circle className="map__home-halo" r="22" />
        <path className="map__home" d="M-9 2 L0 -8 L9 2 V10 H-9 Z" />
        <text className="map__text map__text--strong" x="-18" y="-30">
          Home
        </text>
      </g>
      <g className="map__rider" data-reduced={reduced} style={{ transform: `translate(${x}px, ${y}px)` }}>
        <circle className="map__pulse" r="10" />
        <circle className="map__dot" r="12" />
      </g>
    </svg>
  );
}

// ---------- Full-screen tracker ----------

export function Tracker({
  order,
  fastGuess,
  alertState,
  creditedPaise,
  onAlert,
  onReport,
  onMinimise,
}: {
  order: Order | null;
  fastGuess: boolean;
  /** "off" until the customer taps "Alert me when it's here". */
  alertState: "off" | "on" | "blocked" | "unsupported";
  creditedPaise?: number;
  onAlert: () => void;
  onReport: (orderId: string, kind: IssueKind, note?: string) => Promise<ReportResult>;
  onMinimise: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onMinimise);
  const [now, setNow] = useState(() => Date.now());
  const [called, setCalled] = useState(false);
  const reduced = prefersReducedMotion();

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), reduced ? 1000 : 500);
    return () => clearInterval(t);
  }, [reduced]);

  const p = order ? progressOf(order, now, fastGuess) : null;
  const rider = order?.rider;
  const phone = rider?.phoneMasked;
  const items = order ? order.lines.reduce((n, l) => n + l.qty, 0) : 0;
  const cur = p ? TRACK_STEPS[Math.min(p.step, 4)] : "";

  return (
    <div className="tracker" role="dialog" aria-modal="true" aria-label="Live tracking" ref={ref} tabIndex={-1}>
      {order && p ? <MapArt route={p.route} restaurant={order.restaurantName} reduced={reduced} /> : <div className="map map--blank" />}
      <span className="chip chip--glass maplabel">Drawn map · not live GPS</span>
      <button type="button" className="btn btn--sm btn--glass tracker__min" onClick={onMinimise} aria-label="Minimise and go back">
        Minimise
      </button>
      <div className="trackcard glass">
        {!order || !p ? (
          <p className="t-caption ink3" role="status">
            Finding your order…
          </p>
        ) : (
          <>
            {/* Round 12 §4.10: the minutes lead; the status says it once, in the assistant's voice. */}
            <div className="trackcard__big">
              <p className="t-hero num" aria-live="polite" aria-atomic="true">
                {p.delivered ? (
                  "Delivered"
                ) : (
                  <>
                    {p.minutesLeft}
                    <span className="trackcard__unit">min</span>
                  </>
                )}
              </p>
              <p className="t-caption ink3 num trackcard__when">
                {p.delivered ? `at ${clock(new Date(at(order, "delivered") ?? now))}` : `at your door about ${clock(new Date(p.dueAt))}`}
              </p>
            </div>
            <p className="t-voice trackcard__status" role={p.delivered ? "alert" : undefined}>
              {p.delivered
                ? "Your food is at the door. Enjoy your meal."
                : p.step <= 0
                  ? `${order.restaurantName} has your order.`
                  : p.step === 1
                    ? `${order.restaurantName} is cooking it.`
                    : rider
                      ? p.step === 2
                        ? `${rider.name} has picked it up.`
                        : `${rider.name} is almost there.`
                      : "It's on the way."}
            </p>
            <ol className="steps steps--labelled" aria-label={`Step ${Math.min(p.step, 4) + 1} of 5: ${cur}`}>
              {TRACK_STEPS.map((label, i) => {
                const state = i < p.step || p.delivered ? "done" : i === p.step ? "now" : "todo";
                const s: OrderStatus[] = [["paid", "accepted"], ["preparing"], ["picked_up"], ["arriving"], ["delivered"]][i] as OrderStatus[];
                const t = s.map((x) => at(order, x)).find((x) => x !== undefined);
                return (
                  <li key={label} data-state={state} aria-current={state === "now" ? "step" : undefined}>
                    <i aria-hidden="true" />
                    {/* Only the current step is named (the status line says the rest). */}
                    {state === "now" && <span>{label}</span>}
                    {state !== "todo" && t !== undefined && <time className="sr-only">{clock(new Date(t))}</time>}
                  </li>
                );
              })}
            </ol>
            {rider && (
              <section className="rider" aria-label="Your rider">
                <span className="rider__face" aria-hidden="true">
                  {rider.name.slice(0, 1)}
                </span>
                <span className="rider__who">
                  <span className="t-label">{rider.name}</span>
                  <span className="t-caption ink3">{rider.vehicle}</span>
                  {phone && <span className="t-caption ink3 num">{phone}</span>}
                </span>
                {!p.delivered && (
                  <button type="button" className="btn btn--sm btn--glass" onClick={() => setCalled(true)} aria-label={`Call ${rider.name}${phone ? `, ${phone}` : ""} (simulated)`}>
                    Call
                  </button>
                )}
              </section>
            )}
            {called && !p.delivered && (
              <p className="t-caption ink3" role="status">
                Calls are simulated in the prototype.
              </p>
            )}
            {!p.delivered &&
              (alertState === "off" ? (
                <button type="button" className="btn--text trackcard__alert" onClick={onAlert}>
                  Alert me when it&apos;s here
                </button>
              ) : (
                <p className="t-caption ink3" role="status">
                  {alertState === "on"
                    ? "We'll alert you when it's at the door."
                    : alertState === "blocked"
                      ? "Alerts are off in your phone settings. We'll still buzz and show it here."
                      : "We'll buzz and show it here when it arrives."}
                </p>
              ))}
            <p className="t-caption ink3 num trackcard__meta">
              {items} {items === 1 ? "item" : "items"} · {rupees(order.bill.grandTotalPaise)} paid (test){fastGuess && !p.delivered ? " · demo speed" : ""}
            </p>
            {p.delivered && (
              <div className="trackcard__done">
                <ReportIssue orderId={order.id} creditedPaise={creditedPaise} onReport={onReport} />
                <button type="button" className="btn btn--solid" onClick={onMinimise}>
                  Done
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
