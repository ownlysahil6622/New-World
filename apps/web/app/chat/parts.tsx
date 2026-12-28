"use client";
// Presentational pieces in the Ember look (docs/design/2030-visual-direction.md §8).
// Behaviour rules: docs/design/2030-spec.md §5–6.
import { billDeliverTo } from "./round31";
import { mergeLines } from "./mergelines";
import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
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

function FeeRows({ bill, items }: { bill: Bill; items: number }) {
  const gstLabel = bill.taxLines.length === 1 && bill.taxLines[0] ? `GST ${bill.taxLines[0].ratePct}%` : "GST";
  const row = (label: string, paise: number, key = label) => (
    <li key={key}>
      <span>{label}</span>
      <span className="num">{rupees(paise)}</span>
    </li>
  );
  // Round 12 §4.8: every rupee shown, nothing repeated. "Item total" only when it sums several items;
  // a ₹0 platform fee is not a rupee.
  return (
    <>
      {items > 1 && row("Item total", bill.itemTotalPaise)}
      {row("Delivery", bill.deliveryFeePaise)}
      {row("Packaging", bill.packagingFeePaise)}
      {bill.platformFeePaise > 0 && row("Platform fee", bill.platformFeePaise)}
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
  dietOf,
  voice,
  onPay,
  onChange,
  onRefresh,
  onClose,
  recipient,
}: {
  /** Round 31: someone else's details saved on this phone for this order (only the name is passed here). */
  recipient?: { name?: string } | null;
  /** Round 20: the conversation strip (SheetVoice) at the top: the assistant is still there while the bill is open. */
  voice?: ReactNode;
  card: ConfirmationCard;
  /** Re-opened from a collapsed line: Pay waits for the fresh total. */
  requoting?: boolean;
  /** A line's diet, from the catalogue: the mark before each item. */
  dietOf?: (dishId: string) => Diet | undefined;
  state: ConfirmState;
  previousTotalPaise?: number;
  comparePaise?: number;
  /** Opened by voice (a yes, or "help me place this order"): adds "Opened by voice. Check, then say pay or tap Pay." */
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
  const items = card.lines.reduce((n, l) => n + l.qty, 0);
  return createPortal(
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet sheet--glass" role="dialog" aria-modal="true" aria-label={`Order summary from ${card.restaurant.name}, total ${rupees(total)}`} ref={ref} tabIndex={-1}>
        <span className="grabber" aria-hidden="true" />
        {voice}
        <div className="sheet__scroll bill">
          <div className="bill__top">
            <span className="testpay">Test payment · no real money moves</span>
            <button type="button" className="xbtn" onClick={close} disabled={state === "paying"} aria-label="Close the bill">
              <span aria-hidden="true">✕</span>
            </button>
          </div>
          {byVoice && <p className="t-label bill__voice">Opened by voice. Check, then say pay or tap Pay.</p>}
          {/* Round 12 §4.8: the total once, big; then where; then what makes it up; then the proof. */}
          <p className="t-caption ink3 num bill__from">
            {card.restaurant.name} · {etaRange(card.eta)}
          </p>
          <p className="t-hero num bill__total">{rupees(total)}</p>
          <p className="t-caption ink2 bill__to">{billDeliverTo(recipient, card.deliverTo.area)}</p>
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
          <div className="bill__orderhead">
            <h3 className="t-headline">Your order</h3>
            <button type="button" className="btn--text" disabled={state === "paying"} onClick={onChange}>
              Change items
            </button>
          </div>
          <ul className="bill__items">
            {mergeLines(card.lines).map((l) => {
              const d = dietOf?.(l.dishId);
              return (
                <li key={l.dishId}>
                  {d && <DietMark diet={d} />}
                  <span className="bill__item">
                    {l.name} <span className="ink3 num">× {l.qty}</span>
                  </span>
                  <span className="num">{rupees(l.lineTotalPaise)}</span>
                </li>
              );
            })}
          </ul>
          <ul className="bill__rows">
            <FeeRows bill={card.bill} items={card.lines.length} />
          </ul>
          {card.firstBill ? (
            <FirstBill lines={card.firstBill} />
          ) : (
            <ul className="firstbill" aria-label="Checked">
              <li>
                <svg className="res-tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 8.5l3 3L13 4.5" />
                </svg>
                <span>This is the total. Nothing is added later.</span>
              </li>
            </ul>
          )}
          {state === "expired" && (
            <p className="note note--warn" role="status">
              Prices may have changed.
            </p>
          )}
          <span className="sr-only">
            {items} {items === 1 ? "item" : "items"}
          </span>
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
                    <span className="num">Pay {rupees(total)}</span>
                  </>
                )}
              </button>
              <p className="t-caption actionbar__hint" role="status">
                {pulse && state === "default" ? (total === 0 ? "Tap to place the order" : `Tap to pay ${rupees(total)}`) : total === 0 ? "Nothing is placed until you tap." : "Nothing is paid until you type your UPI PIN."}
              </p>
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
        <p className="t-caption ordercard__eyebrow">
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
        <p className="t-caption ink3">Your order</p>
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
