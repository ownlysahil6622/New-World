"use client";
// Presentational pieces. Spec: docs/design/2030-spec.md §5–6 (v1 rules: prototype-chat-spec.md §4).
import type { ReactNode } from "react";
import { DishTile, familyFor } from "./tiles";
import { creditOf } from "./support";
import type {
  Bill,
  ConfirmationCard,
  Diet,
  OptionCard,
  SpiceLevel,
} from "@newworld/orders/types";
import { clock, etaRange, rupees, SPICE_LABEL } from "../../lib/format";

/** A re-priced option card after a quantity change (POST /api/cart/quote). */
export type CardQuote = { state: "loading" } | { state: "error" } | { state: "ok"; bill: Bill; eta: { minMinutes: number; maxMinutes: number } };

// ---------- Small marks ----------

export function DietMark({ diet }: { diet: Diet }) {
  const label = diet === "veg" ? "Vegetarian" : diet === "egg" ? "Contains egg" : "Non-vegetarian";
  const cls = diet === "veg" ? "mark--veg" : diet === "egg" ? "mark--egg" : "mark--nonveg";
  return (
    <span className={`mark ${cls}`} role="img" aria-label={label} title={label} />
  );
}

export function Spice({ level }: { level: SpiceLevel }) {
  // Three dots: 1 mild, 2 medium, 3+ hot.
  const on = Math.min(level, 3);
  const label = level >= 3 ? "Hot" : SPICE_LABEL[level];
  return (
    <div className="spice" aria-label={`Spice: ${label.toLowerCase()}`} role="img">
      <span className="spice__dots" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <i key={i} data-on={i <= on} />
        ))}
      </span>
      <span aria-hidden="true">{label}</span>
    </div>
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

// ---------- Bubbles ----------

export function Time({ at }: { at: string }) {
  return (
    <time className="bubble__time" dateTime={at}>
      {new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
    </time>
  );
}

// ---------- Option card ----------

export type CardState = "default" | "chosen" | "dimmed" | "soldout";

export function OptionCardView({
  card,
  state,
  busy,
  budgetPaise,
  choice,
  index,
  onChoose,
  onRemove,
  qtys,
  quote,
  onQty,
  onMenu,
  onDish,
}: {
  card: OptionCard;
  state: CardState;
  busy: boolean;
  budgetPaise?: number;
  /** 1 or 2 when two cards are shown, for "the first one". */
  choice?: number;
  /** Position in the set, for the 60ms stagger. */
  index: number;
  onChoose: () => void;
  /** Take one dish off this card (re-quoted by the agent). Offered when the card has 2+ dishes. */
  onRemove?: (dishId: string) => void;
  /** Quantities the customer changed on this card, by dishId. */
  qtys?: Record<string, number>;
  quote?: CardQuote;
  onQty?: (dishId: string, qty: number) => void;
  /** "Open restaurant menu": Explore at this restaurant. */
  onMenu?: () => void;
  /** Tap a dish name: its details sheet. */
  onDish?: (dishId: string) => void;
}) {
  const removable = !!onRemove && state === "default" && card.dishes.length > 1;
  const editable = !!onQty && state === "default";
  const first = card.dishes[0];
  const edited = quote?.state === "ok" ? quote : undefined;
  const total = edited ? edited.bill.grandTotalPaise : card.bill.grandTotalPaise;
  const eta = edited ? edited.eta : card.eta;
  const pricing = quote?.state === "loading";
  const over = budgetPaise !== undefined && total > budgetPaise ? total - budgetPaise : 0;
  const headingId = `h-${card.optionId}`;
  return (
    <article className="card card--in" data-state={state} aria-labelledby={headingId} style={{ ["--i" as string]: index }}>
      {first && (
        <DishTile
          name={first.name}
          family={familyFor(first.name, card.headline)}
          veg={first.diet === "veg"}
          photo={first.photo}
          restaurantName={card.restaurant.name}
          badge={
            <>
              {choice && (
                <span className="tile__choice num" aria-hidden="true">
                  {choice}
                </span>
              )}
              {card.isUsual && <span className="tile__badge">Your usual</span>}
            </>
          }
        />
      )}
      <div className="card__meta">
        <span className="card__where">
          {card.restaurant.name} · {card.restaurant.area}
        </span>
        {first && <Spice level={maxSpice(card)} />}
      </div>
      {card.whyThis && <p className="card__whythis">{card.whyThis}</p>}
      <h3 id={headingId} className="sr-only">
        {choice ? `Option ${choice}: ` : ""}
        {card.headline}
      </h3>
      <ul className="dishes">
        {card.dishes.map((d) => (
          <li key={d.dishId} className="dish" data-long={editable && d.name.length > 18 ? "true" : undefined}>
            <DietMark diet={d.diet} />
            {onDish ? (
              <button type="button" className="dish__name dish__open" onClick={() => onDish(d.dishId)} aria-haspopup="dialog" aria-label={`${d.name}: details`}>
                {d.name}
              </button>
            ) : (
              <span className="dish__name">{d.name}</span>
            )}
            {editable ? (
              <Stepper qty={qtys?.[d.dishId] ?? d.qty} name={d.name} min={1} disabled={busy} onChange={(n) => onQty!(d.dishId, n)} />
            ) : (
              <span className="dish__qty num">×{qtys?.[d.dishId] ?? d.qty}</span>
            )}
            {removable && (
              <button type="button" className="dish__remove" disabled={busy} onClick={() => onRemove!(d.dishId)} aria-label={`Remove ${d.name}`}>
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {first && <p className="desc">{first.description}</p>}
      <hr className="divider" />
      <div className="total">
        <div>
          <p className="total__amount num" data-over={over > 0} aria-live="polite">
            {pricing ? "Updating total…" : `${rupees(total)} total`}
          </p>
          <p className="total__incl">{quote?.state === "error"
              ? "Couldn't update. Try again."
              : creditOf(edited ? edited.bill : card.bill) > 0
                ? `incl. delivery, packaging, taxes · ${rupees(creditOf(edited ? edited.bill : card.bill))} credit off`
                : "incl. delivery, packaging, taxes"}</p>
        </div>
        <span className="total__eta num">{etaRange(eta)}</span>
      </div>
      {over > 0 && budgetPaise !== undefined && (
        <p className="over">
          This one is {rupees(over)} over your {rupees(budgetPaise)}.
        </p>
      )}
      {state === "soldout" ? (
        <p className="soldout">Sold out just now</p>
      ) : (
        <button
          type="button"
          className={`btn${state === "chosen" ? " btn--chosen" : ""}`}
          disabled={state !== "default" || busy || pricing || quote?.state === "error"}
          onClick={onChoose}
          aria-label={state === "chosen" ? `Chosen: ${card.headline}` : `This one: ${card.headline}, ${rupees(total)} total`}
        >
          {state === "chosen" ? "Chosen ✓" : "This one"}
        </button>
      )}
      {onMenu && state !== "chosen" && (
        <button type="button" className="link" onClick={onMenu}>
          Open {card.restaurant.name} menu
        </button>
      )}
    </article>
  );
}

function maxSpice(card: OptionCard): SpiceLevel {
  return card.dishes.reduce<SpiceLevel>((m, d) => (d.spiceLevel > m ? d.spiceLevel : m), 0);
}

// ---------- Confirmation card ----------

export type ConfirmState = "default" | "paying" | "paid" | "expired";

function FeeRows({ bill }: { bill: Bill }) {
  const gstLabel =
    bill.taxLines.length === 1 && bill.taxLines[0] ? `Taxes (GST ${bill.taxLines[0].ratePct}%)` : "Taxes (GST)";
  return (
    <ul className="rows rows--fees">
      <li>
        <span>Item total</span>
        <span className="num">{rupees(bill.itemTotalPaise)}</span>
      </li>
      <li>
        <span>Delivery fee</span>
        <span className="num">{rupees(bill.deliveryFeePaise)}</span>
      </li>
      <li>
        <span>Packaging</span>
        <span className="num">{rupees(bill.packagingFeePaise)}</span>
      </li>
      <li>
        <span>Platform fee</span>
        <span className="num">{rupees(bill.platformFeePaise)}</span>
      </li>
      {bill.taxLines.length > 1 ? (
        bill.taxLines.map((t) => (
          <li key={t.label}>
            <span>{t.label}</span>
            <span className="num">{rupees(t.amountPaise)}</span>
          </li>
        ))
      ) : (
        <li>
          <span>{gstLabel}</span>
          <span className="num">{rupees(bill.taxesPaise)}</span>
        </li>
      )}
      {creditOf(bill) > 0 && (
        <li className="rows__credit">
          <span>Credit used</span>
          <span className="num">−{rupees(creditOf(bill))}</span>
        </li>
      )}
    </ul>
  );
}

export function ConfirmationCardView({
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
}: {
  card: ConfirmationCard;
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
}) {
  const total = card.bill.grandTotalPaise;
  const diff = comparePaise !== undefined ? total - comparePaise : 0;
  return (
    <article className="card card--in confirm" aria-label={`Order summary from ${card.restaurant.name}, grand total ${rupees(total)}`}>
      {byVoice && state !== "paid" && <p className="confirm__voice">You said yes. Check and tap to pay.</p>}
      <div className="confirm__head">
        <h3 className="confirm__title">{card.restaurant.name}</h3>
        <span className="caption num">Arrives in {etaRange(card.eta)}</span>
      </div>
      <hr className="divider" />
      <ul className="rows">
        {card.lines.map((l) => (
          <li key={l.dishId}>
            <span>
              {l.qty} × {l.name}
            </span>
            <span className="num">{rupees(l.lineTotalPaise)}</span>
          </li>
        ))}
      </ul>
      <hr className="divider" />
      <FeeRows bill={card.bill} />
      <hr className="divider" />
      <div className="grand">
        <span>Grand total</span>
        <span className="num">{rupees(total)}</span>
      </div>
      {diff !== 0 && (
        <p className="caption">
          {rupees(Math.abs(diff))} {diff > 0 ? "more" : "less"} than last time
        </p>
      )}
      {previousTotalPaise !== undefined && previousTotalPaise !== total && (
        <p className="changed" role="status">
          Total changed: {rupees(previousTotalPaise)} → {rupees(total)}
        </p>
      )}
      <p className="deliver">
        To {card.deliverTo.label}: {card.deliverTo.line.includes(card.deliverTo.area) ? card.deliverTo.line : `${card.deliverTo.line}, ${card.deliverTo.area}`}
      </p>
      {state === "paid" ? (
        <div className="paid" role="status">
          {total === 0 ? "Paid with your credit ✓" : `Paid ${rupees(total)} ✓`}
        </div>
      ) : state === "expired" ? (
        <>
          <p className="over" role="status">
            Prices may have changed.
          </p>
          <button type="button" className="btn btn--ghost" onClick={onRefresh}>
            Refresh total
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            key={pulse ? `pulse-${pulse}` : "pay"}
            className={`btn btn--hero${pulse ? " btn--pulse" : ""}`}
            disabled={state === "paying" || requoting}
            onClick={onPay}
            aria-live="polite"
            aria-label={requoting ? "Checking the total" : state === "paying" ? (total === 0 ? "Placing your order" : "Opening UPI") : total === 0 ? "Place order, paid by your credit" : `Pay ${rupees(total)} with UPI (test payment)`}
          >
            {requoting ? (
              <>
                <span className="spinner" aria-hidden="true" /> Checking the total…
              </>
            ) : state === "paying" ? (
              <>
                <span className="spinner" aria-hidden="true" /> {total === 0 ? "Placing order…" : "Opening UPI…"}
              </>
            ) : total === 0 ? (
              <>Place order · paid by credit</>
            ) : (
              <>Pay {rupees(total)}</>
            )}
          </button>
          {!!pulse && state === "default" && (
            <p className="confirm__tap" role="status">
              {total === 0 ? "Tap to place the order" : `Tap to pay ${rupees(total)}`}
            </p>
          )}
          <button type="button" className="link" disabled={state === "paying"} onClick={onChange}>
            Change items
          </button>
        </>
      )}
    </article>
  );
}

// ---------- Tracking ----------

export const STEP_LABELS = ["Confirmed", "Cooking", "Picked up", "On the way", "At your door"] as const;

export function TrackingView({
  status,
  detail,
  step,
  latest,
  at,
  onOpen,
  children,
}: {
  status: string;
  detail: string;
  step: number;
  latest: boolean;
  at: string;
  /** Opens the full-screen live tracker (while the order is on its way). */
  onOpen?: () => void;
  /** Under the strip: "Something wrong?" once delivered. */
  children?: ReactNode;
}) {
  return (
    <div className="track card--in" aria-label={`${status}. ${detail}. Step ${step + 1} of 5.`}>
      <p className="track__status">{status}</p>
      <p className="track__detail">{detail}</p>
      <ol className="strip" aria-hidden="true">
        {STEP_LABELS.map((label, i) => (
          <li key={label} data-state={i < step ? "done" : i === step ? (latest && step < 4 ? "current" : "done") : "todo"}>
            <i />
            {latest && i === step && <span>{label}</span>}
          </li>
        ))}
      </ol>
      <div className="track__foot">
        <time className="caption" dateTime={at}>
          {clock(at)}
        </time>
        {onOpen && (
          <button type="button" className="link track__open" onClick={onOpen}>
            Live map
          </button>
        )}
      </div>
      {children}
    </div>
  );
}
