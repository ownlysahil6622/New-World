"use client";
// Presentational pieces of the chat. Spec: docs/design/prototype-chat-spec.md §4.
import { useState } from "react";
import type {
  Bill,
  ConfirmationCard,
  Diet,
  OptionCard,
  Photo,
  SpiceLevel,
  Usual,
} from "@newworld/orders/types";
import { etaRange, rupees, SPICE_LABEL, weekday } from "../../lib/format";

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

// ---------- Dish photo placeholder ----------
// No real photos yet: a warm tint picked from the dish name, with the dish name on it.
// Never a stock photo of a different dish.
const TINTS = [
  "linear-gradient(135deg, #F6E1D8, #FBE3CC)",
  "linear-gradient(135deg, #FBE3CC, #FFF1D6)",
  "linear-gradient(135deg, #FFF1D6, #F6E1D8)",
  "linear-gradient(135deg, #E3F1E4, #FFF1D6)",
];
function tintFor(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return TINTS[Math.abs(h) % TINTS.length];
}

export function DishPhoto({
  photo,
  name,
  square,
  badge,
}: {
  photo: Photo;
  name: string;
  square?: boolean;
  badge?: string;
}) {
  const [failed, setFailed] = useState(false);
  const real = !photo.placeholder && photo.url && !failed;
  return (
    <div
      className={`photo${square ? " photo--square" : ""}`}
      role="img"
      aria-label={real ? photo.alt : `${photo.alt} (photo coming soon)`}
      style={real || failed ? undefined : { background: tintFor(name) }}
    >
      {real ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo.url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <span className="photo__name" aria-hidden="true">
          {name}
        </span>
      )}
      {!real && !square && (
        <span className="photo__note" aria-hidden="true">
          Photo coming soon
        </span>
      )}
      {badge && (
        <span className="photo__badge" aria-hidden="true">
          {badge}
        </span>
      )}
    </div>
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
  onChoose,
}: {
  card: OptionCard;
  state: CardState;
  busy: boolean;
  budgetPaise?: number;
  onChoose: () => void;
}) {
  const first = card.dishes[0];
  const total = card.bill.grandTotalPaise;
  const over = budgetPaise !== undefined && total > budgetPaise ? total - budgetPaise : 0;
  const headingId = `h-${card.optionId}`;
  return (
    <article className="card" data-state={state} aria-labelledby={headingId}>
      {first && <DishPhoto photo={first.photo} name={first.name} badge={card.isUsual ? "Your usual" : undefined} />}
      <div className="card__meta">
        <span>{card.restaurant.name}</span>
        <span>{card.restaurant.area}</span>
      </div>
      <h3 id={headingId} className="sr-only">
        {card.headline}
      </h3>
      <ul className="dishes">
        {card.dishes.map((d) => (
          <li key={d.dishId} className="dish">
            <DietMark diet={d.diet} />
            <span className="dish__name">{d.name}</span>
            <span className="dish__qty num">×{d.qty}</span>
          </li>
        ))}
      </ul>
      {first && <p className="desc">{first.description}</p>}
      {first && <Spice level={maxSpice(card)} />}
      {card.whyThis && <p className="why">{card.whyThis}</p>}
      <hr className="divider" />
      <div className="total">
        <div>
          <p className="total__amount num" data-over={over > 0}>
            {rupees(total)} total
          </p>
          <p className="total__incl">incl. delivery, packaging, taxes</p>
        </div>
        <span className="total__eta num">{etaRange(card.eta)}</span>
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
          disabled={state !== "default" || busy}
          onClick={onChoose}
          aria-label={state === "chosen" ? `Chosen: ${card.headline}` : `Choose ${card.headline}, ${rupees(total)} total`}
        >
          {state === "chosen" ? "Chosen ✓" : "Choose"}
        </button>
      )}
    </article>
  );
}

function maxSpice(card: OptionCard): SpiceLevel {
  return card.dishes.reduce<SpiceLevel>((m, d) => (d.spiceLevel > m ? d.spiceLevel : m), 0);
}

// ---------- The usual (compact) ----------

export function UsualCardView({
  usual,
  lastTotalPaise,
  busy,
  done,
  onOrder,
  onSomethingElse,
}: {
  usual: Usual;
  lastTotalPaise?: number;
  busy: boolean;
  done: boolean;
  onOrder: () => void;
  onSomethingElse: () => void;
}) {
  const first = usual.lines[0];
  const name = usual.lines.map((l) => `${l.name} ×${l.qty}`).join(", ");
  return (
    <article className="card" aria-label={`Your usual: ${name} from ${usual.restaurantName}`} data-state={done ? "dimmed" : "default"}>
      <div className="usual">
        {first && <DishPhoto photo={{ placeholder: true, alt: first.name }} name={first.name} square />}
        <div className="usual__body">
          <p className="caption">Your usual · last ordered {weekday(usual.lastOrderedAt)}</p>
          <p className="card__headline">{name}</p>
          <p className="caption">
            {usual.restaurantName} · ordered {usual.timesOrdered} times
            {lastTotalPaise !== undefined && <> · last time {rupees(lastTotalPaise)} all in</>}
          </p>
        </div>
      </div>
      <div className="usual__actions">
        <button type="button" className="btn" disabled={busy || done} onClick={onOrder}>
          Order again
        </button>
        <button type="button" className="link" disabled={busy || done} onClick={onSomethingElse}>
          Something else
        </button>
      </div>
    </article>
  );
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
    </ul>
  );
}

export function ConfirmationCardView({
  card,
  state,
  previousTotalPaise,
  comparePaise,
  onPay,
  onChange,
  onRefresh,
}: {
  card: ConfirmationCard;
  state: ConfirmState;
  previousTotalPaise?: number;
  comparePaise?: number;
  onPay: () => void;
  onChange: () => void;
  onRefresh: () => void;
}) {
  const total = card.bill.grandTotalPaise;
  const diff = comparePaise !== undefined ? total - comparePaise : 0;
  return (
    <article className="card confirm" aria-label={`Order summary from ${card.restaurant.name}, grand total ${rupees(total)}`}>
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
        To {card.deliverTo.label}: {card.deliverTo.line}, {card.deliverTo.area}
      </p>
      {state === "paid" ? (
        <div className="paid" role="status">
          Paid {rupees(total)} ✓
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
          <button type="button" className="btn" disabled={state === "paying"} onClick={onPay} aria-live="polite">
            {state === "paying" ? (
              <>
                <span className="spinner" aria-hidden="true" /> Opening UPI…
              </>
            ) : (
              <>Pay {rupees(total)} with UPI</>
            )}
          </button>
          <button type="button" className="link" disabled={state === "paying"} onClick={onChange}>
            Change
          </button>
        </>
      )}
    </article>
  );
}

// ---------- Tracking ----------

export const STEP_LABELS = ["Confirmed", "Preparing", "Picked up", "Arriving", "Delivered"] as const;

export function TrackingView({
  status,
  detail,
  step,
  latest,
  at,
}: {
  status: string;
  detail: string;
  step: number;
  latest: boolean;
  at: string;
}) {
  return (
    <div className="bubble bubble--agent" aria-label={`${status}. ${detail}. Step ${step + 1} of 5.`}>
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
      <Time at={at} />
    </div>
  );
}
