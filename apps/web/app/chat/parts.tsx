"use client";
// Presentational pieces in the Ember look (docs/design/2030-visual-direction.md §8).
// Behaviour rules: docs/design/2030-spec.md §5–6.
import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DishTile, familyFor } from "./tiles";
import { creditOf } from "./support";
import { useDialog } from "./a11y";
import { ActionBar } from "./orb";
import { FirstBill } from "./first";
import type { Bill, ConfirmationCard, Diet, OptionCard, SpiceLevel } from "@newworld/orders/types";
import { clock, etaRange, rupees, SPICE_LABEL } from "../../lib/format";

/** A re-priced option card after a quantity change (POST /api/cart/quote). */
export type CardQuote = { state: "loading" } | { state: "error" } | { state: "ok"; bill: Bill; eta: { minMinutes: number; maxMinutes: number } };

// ---------- Small marks ----------

export function DietMark({ diet }: { diet: Diet }) {
  const label = diet === "veg" ? "Vegetarian" : diet === "egg" ? "Contains egg" : "Non-vegetarian";
  return <span className="mark" data-diet={diet} role="img" aria-label={label} title={label} />;
}

export function Spice({ level, bare }: { level: SpiceLevel; bare?: boolean }) {
  // Three dots: 1 mild, 2 medium, 3+ hot.
  const on = Math.min(level, 3);
  const label = level >= 3 ? "Hot" : SPICE_LABEL[level];
  return (
    <span className="spice" aria-label={`Spice: ${label.toLowerCase()}`} role="img">
      <span className="spice__dots" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <i key={i} data-on={i <= on} />
        ))}
      </span>
      {!bare && <span aria-hidden="true">{label}</span>}
    </span>
  );
}

export function Stepper({ qty, name, onChange, disabled, min = 0 }: { qty: number; name: string; onChange: (q: number) => void; disabled?: boolean; min?: number }) {
  return (
    <span className="stepper" role="group" aria-label={`${name}, quantity ${qty}`}>
      <button type="button" disabled={disabled || qty <= min} onClick={() => onChange(qty - 1)} aria-label={qty - 1 === 0 ? `Remove ${name}` : `One less ${name}`}>
        −
      </button>
      <span className="num" aria-live="polite">
        {qty}
      </span>
      <button type="button" disabled={disabled || qty >= 20} onClick={() => onChange(qty + 1)} aria-label={`One more ${name}`}>
        +
      </button>
    </span>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

// ---------- Bill (confirmation) sheet ----------

export type ConfirmState = "default" | "paying" | "paid" | "expired";

function FeeRows({ bill }: { bill: Bill }) {
  const gstLabel = bill.taxLines.length === 1 && bill.taxLines[0] ? `Taxes (GST ${bill.taxLines[0].ratePct}%)` : "Taxes (GST)";
  const row = (label: string, paise: number, key = label) => (
    <li key={key} data-zero={paise === 0 || undefined}>
      <span>{label}</span>
      <span className="num">{rupees(paise)}</span>
    </li>
  );
  return (
    <>
      {row("Item total", bill.itemTotalPaise)}
      {row("Delivery fee", bill.deliveryFeePaise)}
      {row("Packaging", bill.packagingFeePaise)}
      {row("Platform fee", bill.platformFeePaise)}
      {bill.taxLines.length > 1 ? bill.taxLines.map((t) => row(t.label, t.amountPaise)) : row(gstLabel, bill.taxesPaise)}
      {creditOf(bill) > 0 && (
        <li data-credit="true">
          <span>Credit used</span>
          <span className="num">−{rupees(creditOf(bill))}</span>
        </li>
      )}
    </>
  );
}

export function BillSheet({
  card,
  state,
  previousTotalPaise,
  comparePaise,
  byVoice,
  pulse,
  requoting,
  onPay,
  onChange,
  onRefresh,
  onClose,
  onChangeArea,
}: {
  card: ConfirmationCard;
  /** Round 9: the first bill's "To: <area> · Change". */
  onChangeArea?: () => void;
  /** Re-opened from a collapsed line: Pay waits for the fresh total. */
  requoting?: boolean;
  state: ConfirmState;
  previousTotalPaise?: number;
  comparePaise?: number;
  /** Opened by a spoken yes: adds "You said yes. Check and tap to pay." */
  byVoice?: boolean;
  /** Bumped each time a spoken yes lands on this card: pulses Pay once. Never pays. */
  pulse?: number;
  onPay: () => void;
  onChange: () => void;
  onRefresh: () => void;
  /** Close without ordering: the bill folds into a line in the conversation. */
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = () => state !== "paying" && onClose();
  useDialog(ref, close);
  const total = card.bill.grandTotalPaise;
  // "₹20 more than last time" compares meal prices: both before wallet credit (comparePaise is pre-credit).
  const diff = comparePaise !== undefined ? total + (card.bill.creditPaise ?? 0) - comparePaise : 0;
  const first = card.lines[0];
  const where = card.deliverTo.line.includes(card.deliverTo.area) ? card.deliverTo.line : `${card.deliverTo.line}, ${card.deliverTo.area}`;
  return createPortal(
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet sheet--glass" role="dialog" aria-modal="true" aria-label={`Order summary from ${card.restaurant.name}, grand total ${rupees(total)}`} ref={ref} tabIndex={-1}>
        <span className="grabber" aria-hidden="true" />
        <div className="sheet__scroll bill">
          <div className="bill__top">
            <span className="testpay">Test payment · no real money moves</span>
            <button type="button" className="btn btn--sm btn--quiet" onClick={close} disabled={state === "paying"}>
              Close
            </button>
          </div>
          {byVoice && <p className="t-label bill__voice">You said yes. Check and tap to pay.</p>}
          <p className="t-eyebrow ink3 bill__eyebrow">
            {card.restaurant.name} · check, then tap to pay
          </p>
          <div className="bill__total">
            <div>
              <p className="t-hero num">{rupees(total)}</p>
              {!card.firstBill && <p className="t-label ink2 bill__allin">All-in. Nothing is added later.</p>}
            </div>
            {first && (
              <span className="bill__art" aria-hidden="true">
                <DishTile name={first.name} family={familyFor(first.name, card.restaurant.name)} size="small" />
              </span>
            )}
          </div>
          {diff !== 0 && (
            <p className="t-caption ink3 num">
              {rupees(Math.abs(diff))} {diff > 0 ? "more" : "less"} than last time
            </p>
          )}
          {previousTotalPaise !== undefined && previousTotalPaise !== total && (
            <p className="note note--warn" role="status">
              Total changed: {rupees(previousTotalPaise)} → {rupees(total)}
            </p>
          )}
          {card.firstBill && <FirstBill lines={card.firstBill} />}
          <ul className="bill__rows">
            {card.lines.map((l) => (
              <li key={l.dishId} data-item="true">
                <span>
                  {l.name} <span className="ink3 num">× {l.qty}</span>
                </span>
                <span className="num">{rupees(l.lineTotalPaise)}</span>
              </li>
            ))}
            <FeeRows bill={card.bill} />
            <li data-grand="true">
              <span>Grand total</span>
              <span className="num">{rupees(total)}</span>
            </li>
          </ul>
          <div className="bill__where">
            {card.firstBill && onChangeArea ? (
              <b>
                To: {card.deliverTo.area} <span aria-hidden="true">·</span>{" "}
                <button type="button" className="bill__change" disabled={state === "paying"} onClick={onChangeArea} aria-label={`Delivering to ${card.deliverTo.area}. Change the area`}>
                  Change
                </button>
              </b>
            ) : (
              <b>To {card.deliverTo.label}</b>
            )}
            <span className="ink2 num">{etaRange(card.eta)}</span>
            <span className="t-caption ink3">{where}</span>
            <span className="t-caption ink3">{card.restaurant.name}</span>
          </div>
          {state === "expired" && (
            <p className="note note--warn" role="status">
              Prices may have changed.
            </p>
          )}
        </div>
        <ActionBar inSheet>
          {state === "expired" ? (
            <button type="button" className="btn btn--solid" onClick={onRefresh}>
              Refresh total
            </button>
          ) : (
            <>
              <button
                type="button"
                key={pulse ? `pulse-${pulse}` : "pay"}
                className={`btn btn--ember btn--pay${pulse ? " btn--pulse" : ""}`}
                disabled={state === "paying" || requoting}
                onClick={onPay}
                aria-live="polite"
                aria-label={
                  requoting ? "Checking the total" : state === "paying" ? (total === 0 ? "Placing your order" : "Opening UPI") : total === 0 ? "Place order, paid by your credit" : `Pay ${rupees(total)} with UPI (test payment)`
                }
              >
                {requoting ? (
                  <>
                    <Spinner /> Checking the total…
                  </>
                ) : state === "paying" ? (
                  <>
                    <Spinner /> {total === 0 ? "Placing order…" : "Opening UPI…"}
                  </>
                ) : total === 0 ? (
                  <>Place order · paid by credit</>
                ) : (
                  <>
                    Pay <span className="num">{rupees(total)}</span>
                  </>
                )}
              </button>
              {!!pulse && state === "default" ? (
                <p className="t-caption actionbar__hint" role="status">
                  {total === 0 ? "Tap to place the order" : `Tap to pay ${rupees(total)}`}
                </p>
              ) : (
                <button type="button" className="btn--text" disabled={state === "paying"} onClick={onChange}>
                  Change items
                </button>
              )}
            </>
          )}
        </ActionBar>
      </div>
    </div>,
    document.body,
  );
}

// ---------- Order status surface in the conversation ----------

export const STEP_LABELS = ["Confirmed", "Cooking", "Picked up", "On the way", "At your door"] as const;

/**
 * One surface per order (Ember): stages update it in place while the live pill carries the minutes.
 * Once the food is here it becomes "How was it?" with the two answers, and "Something wrong?".
 */
export function TrackingView({
  status,
  detail,
  step,
  at,
  onOpen,
  punctual,
  answered,
  onDoor,
  children,
}: {
  status: string;
  detail: string;
  step: number;
  at: string;
  /** Opens the full-screen live tracker (while the order is on its way). */
  onOpen?: () => void;
  /** Round 8: "6 min early" / "4 min late", from the order. */
  punctual?: string | null;
  /** Round 8: the door-moment answer, once given ("You loved it"). */
  answered?: string;
  /** Round 8: opens the door moment again (until answered). */
  onDoor?: () => void;
  /** Under it: "Something wrong?" once delivered. */
  children?: ReactNode;
}) {
  const done = step >= 4;
  if (done)
    return (
      <section className="ordercard" data-done="true" aria-labelledby={`oc-${at}`}>
        <p className="t-eyebrow ink3 ordercard__eyebrow">
          <span className="ordercard__tick" aria-hidden="true">
            ✓
          </span>
          {punctual ? "At your door · " : "Delivered · "}
          <time className="num" dateTime={at}>
            {clock(at)}
          </time>
        </p>
        <h3 id={`oc-${at}`} className="t-title ordercard__q">
          {punctual ? `Delivered · ${punctual}` : "Delivered"}
        </h3>
        <p className="t-caption ink3">{detail}</p>
        {answered ? (
          <p className="t-label ordercard__thanks" role="status">
            {answered}
          </p>
        ) : (
          onDoor && (
            <button type="button" className="btn btn--glass ordercard__door" onClick={onDoor}>
              How was it?
            </button>
          )
        )}
        {children}
      </section>
    );
  return (
    <section className="ordercard" aria-label={`${status}. ${detail}. Step ${step + 1} of 5.`}>
      <div className="ordercard__head">
        <p className="t-eyebrow ink3">Your order · {STEP_LABELS[Math.max(0, Math.min(step, 4))]}</p>
        <time className="t-caption ink3 num" dateTime={at}>
          {clock(at)}
        </time>
      </div>
      <p className="t-headline ordercard__status" aria-live="polite">
        {status}
      </p>
      <p className="t-caption ink3">{detail}</p>
      <ol className="steps" aria-hidden="true">
        {STEP_LABELS.map((label, i) => (
          <li key={label} data-state={i < step ? "done" : i === step ? "now" : "todo"}>
            <i />
          </li>
        ))}
      </ol>
      {onOpen && (
        <button type="button" className="btn btn--sm btn--quiet ordercard__open" onClick={onOpen}>
          Live map
        </button>
      )}
    </section>
  );
}
