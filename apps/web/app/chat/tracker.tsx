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
  return { step: Math.max(0, step), route, minutesLeft, delivered };
}

// ---------- The drawn map ----------

const W = 340;
const H = 210;
/** Restaurant to home along drawn streets. */
const ROUTE: Array<[number, number]> = [
  [52, 168],
  [52, 122],
  [150, 122],
  [150, 74],
  [262, 74],
  [262, 46],
  [292, 46],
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

function MapArt({ route, restaurant, reduced }: { route: number; restaurant: string; reduced: boolean }) {
  const [x, y] = pointAt(route);
  return (
    <svg className="tmap" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Map: the rider is ${Math.round(route * 100)}% of the way from ${restaurant} to your home.`}>
      <rect className="tmap__ground" x="0" y="0" width={W} height={H} rx="16" />
      {/* blocks and a park: a sense of streets, not a real map */}
      <g className="tmap__blocks">
        <rect x="70" y="140" width="70" height="44" rx="6" />
        <rect x="160" y="92" width="86" height="64" rx="6" />
        <rect x="16" y="20" width="118" height="84" rx="6" />
        <rect x="268" y="96" width="58" height="96" rx="6" />
        <rect x="162" y="16" width="86" height="40" rx="6" />
      </g>
      <path className="tmap__park" d="M196 168 q30 -22 62 0 q10 22 -26 30 q-40 4 -36 -30z" />
      <g className="tmap__streets">
        <path d="M0 122 H340 M0 74 H340 M52 0 V210 M150 0 V210 M262 0 V210" />
      </g>
      <path className="tmap__route" d={PATH} pathLength={1} />
      <path className="tmap__done" d={PATH} pathLength={1} style={{ strokeDasharray: `${route} 1`, transition: reduced ? "none" : undefined }} />
      {/* Restaurant pin */}
      <g transform={`translate(${ROUTE[0]![0]} ${ROUTE[0]![1]})`}>
        <circle className="tmap__pin" r="13" />
        <path className="tmap__glyph" d="M-6 -1 h12 a6 6 0 0 1 -12 0z M-3 -4 v-3 M0 -4 v-4 M3 -4 v-3" />
      </g>
      {/* Home pin */}
      <g transform={`translate(${ROUTE[ROUTE.length - 1]![0]} ${ROUTE[ROUTE.length - 1]![1]})`}>
        <circle className="tmap__pin tmap__pin--home" r="13" />
        <path className="tmap__glyph" d="M-6 1 L0 -5 L6 1 M-4 0 v6 h8 v-6" />
      </g>
      {/* Rider */}
      <g className="tmap__rider" data-reduced={reduced} style={{ transform: `translate(${x}px, ${y}px)` }}>
        <circle className="tmap__halo" r="14" />
        <circle className="tmap__dot" r="8" />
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

  return (
    <div className="tracker" role="dialog" aria-modal="true" aria-label="Live tracking" ref={ref} tabIndex={-1}>
      <header className="explore__bar">
        <button type="button" className="explore__back" onClick={onMinimise} aria-label="Minimise and go back to the chat">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4.5 7.5L10 13l5.5-5.5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <h2 className="explore__title">{order?.restaurantName ?? "Your order"}</h2>
        <span className="explore__spacer" />
      </header>

      {!order || !p ? (
        <div className="tracker__body">
          <div className="tracker__skeleton" aria-hidden="true" />
          <p className="caption" role="status">
            Finding your order…
          </p>
        </div>
      ) : (
        <div className="tracker__body">
          {p.delivered && (
            <div className="arrived" role="alert">
              <strong>Your food is at the door.</strong>
              <span>Enjoy your meal.</span>
            </div>
          )}
          <MapArt route={p.route} restaurant={order.restaurantName} reduced={reduced} />
          <p className="tracker__count num" aria-live="polite" aria-atomic="true">
            {p.delivered ? "Delivered" : `Arriving in ${p.minutesLeft} min`}
          </p>
          <p className="caption tracker__sub">
            {p.delivered
              ? `${clock(new Date(at(order, "delivered") ?? now))} · ${rupees(order.bill.grandTotalPaise)} paid (test)`
              : `${((n) => `${n} ${n === 1 ? "item" : "items"}`)(order.lines.reduce((n, l) => n + l.qty, 0))} · ${rupees(order.bill.grandTotalPaise)} paid (test)${fastGuess ? " · demo speed" : ""}`}
          </p>

          <ol className="tsteps">
            {TRACK_STEPS.map((label, i) => {
              const state = i < p.step || p.delivered ? "done" : i === p.step ? "current" : "todo";
              const s: OrderStatus[] = [["paid", "accepted"], ["preparing"], ["picked_up"], ["arriving"], ["delivered"]][i] as OrderStatus[];
              const t = s.map((x) => at(order, x)).find((x) => x !== undefined);
              return (
                <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined}>
                  <i aria-hidden="true" />
                  <span>{label}</span>
                  {state !== "todo" && t !== undefined && <time className="caption num">{clock(new Date(t))}</time>}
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
                <strong>{rider.name}</strong>
                <span className="caption">{rider.vehicle}</span>
                {phone && <span className="caption num">{phone}</span>}
              </span>
              {!p.delivered && (
                <button type="button" className="btn btn--ghost rider__call" onClick={() => setCalled(true)}>
                  Call
                </button>
              )}
            </section>
          )}
          {called && !p.delivered && (
            <p className="caption tracker__note" role="status">
              Calls are simulated in the prototype.
            </p>
          )}

          {!p.delivered &&
            (alertState === "off" ? (
              <button type="button" className="btn btn--ghost tracker__alert" onClick={onAlert}>
                Alert me when it&apos;s here
              </button>
            ) : (
              <p className="caption tracker__note" role="status">
                {alertState === "on"
                  ? "We'll alert you when it's at the door."
                  : alertState === "blocked"
                    ? "Alerts are off in your phone settings. We'll still buzz and show it here."
                    : "We'll buzz and show it here when it arrives."}
              </p>
            ))}

          {p.delivered && (
            <div className="tracker__done">
              <ReportIssue orderId={order.id} creditedPaise={creditedPaise} onReport={onReport} />
              <button type="button" className="btn" onClick={onMinimise}>
                Done
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
