"use client";
// Round 12 §4.6: a dish answer ("is dal makhani spicy?") shows the dish as a card you can act on, in the
// hero's anatomy: diet mark · name · kitchen · (allergy line) · food line · ₹ all-in · time · ★ · Not this.
// The ₹ and the time come only from a fresh quote; the words about the food only from the menu.
// Round 16: Order sits on the card (opens the bill); nothing is pinned.
import type { Bill, Diet, Eta, Photo, ReplyAction } from "@newworld/orders/types";
import { DishTile, familyFor } from "./foodtile";
import { DietMark } from "./parts";
import { AllergyLine, BlockedNote, FactLine, NotThis, allergyLineOf } from "./results";
import { CLAUSE_MAX, foodLine } from "./foodline";
import { rupees } from "../../lib/format";
import { followUpOf } from "./answers";

export interface DishCardInfo {
  name: string;
  restaurantName: string;
  diet: Diet;
  description?: string;
  spiceLevel?: number;
  serves?: number;
  rating?: number;
  allergens: string[];
  photo?: Photo;
}
export type DishCardQuote = { state: "loading" } | { state: "error" } | { state: "ok"; bill: Bill; eta: Eta };

export function DishAnswerCard({
  info,
  quote,
  actions,
  dishId,
  avoid,
  live,
  busy,
  onNotThis,
  onOtherKitchens,
  onAction,
  onOrder,
  orderDisabled,
  blocked,
}: {
  /** Round 23: the customer's rules rule this dish out: no Order and no order chips, the reason in their place. */
  blocked?: { kind: "allergy" | "diet"; label: string } | null;
  /** Round 16: one portion, the quote on screen. Opens the bill, never pays. */
  onOrder?: () => void;
  orderDisabled?: boolean;
  info?: DishCardInfo;
  quote?: DishCardQuote;
  actions?: ReplyAction[];
  dishId?: string;
  avoid?: string[];
  /** The newest answer: its card can be dismissed and its chips work. */
  live: boolean;
  busy: boolean;
  onNotThis: () => void;
  onOtherKitchens: () => void;
  onAction: (a: ReplyAction) => void;
}) {
  if (!info) {
    return <div className="res-hero res-hero--loading" aria-busy="true" aria-label="Loading the dish" />;
  }
  const food = foodLine([{ description: info.description, spiceLevel: info.spiceLevel, serves: info.serves, qty: 1 }], CLAUSE_MAX.card);
  const allergy = blocked ? null : allergyLineOf([{ allergens: info.allergens }], avoid);
  // Every next step the agent offered, up to 3. A plain "order 1 of this dish" is left out:
  // the card's Order already does that. "2 of these, ₹431" or a serves-2 dish stay.
  const steps = (actions ?? [])
    .filter((x) => x.input && !(x.input.type === "order_dish" && (blocked || (x.input.dishId === dishId && (x.input.qty ?? 1) === 1))))
    .slice(0, 3);
  const next = steps.length ? undefined : followUpOf(actions);
  return (
    <div className="dishanswer">
      <article className="res-hero" data-blocked={blocked ? blocked.kind : undefined} aria-label={`${info.name} from ${info.restaurantName}`}>
        <span className="res-hero__art">
          <DishTile name={info.name} id={dishId} family={familyFor(info.name, info.restaurantName)} diet={info.diet} photo={info.photo} restaurantName={info.restaurantName} />
        </span>
        <span className="res-hero__body">
          <span className="res-hero__name">
            <DietMark diet={info.diet} />
            <span>{info.name}</span>
          </span>
          <span className="res-hero__kitchen">{info.restaurantName}</span>
          {allergy && <AllergyLine as="span" text={allergy} />}
          {food && <span className="food-line">{food}</span>}
          {quote?.state === "ok" ? (
            <FactLine total={quote.bill.grandTotalPaise} eta={quote.eta} rating={info.rating} />
          ) : quote?.state === "error" ? (
            <span className="t-caption ink3">Couldn&apos;t price it just now.</span>
          ) : (
            <span className="t-caption ink3 shimmer">Pricing it…</span>
          )}
        </span>
        {live && (
          <div className="res-hero__foot">
            <NotThis name={info.name} onClick={onNotThis} />
            {blocked && <BlockedNote block={blocked} />}
            {onOrder && !blocked && quote?.state === "ok" && (
              <button
                type="button"
                className="adv-order"
                disabled={orderDisabled}
                onClick={onOrder}
                aria-label={`Order ${info.name} from ${info.restaurantName}, ${rupees(quote.bill.grandTotalPaise)} in total. You'll see the bill before paying.`}
              >
                Order
              </button>
            )}
          </div>
        )}
      </article>
      {live && (
        <div className="res-tweaks" role="group" aria-label="Change this">
          {steps.map((s) => (
            <button key={s.label} type="button" className="chip chip--btn" disabled={busy} onClick={() => onAction(s)}>
              {s.label}
            </button>
          ))}
          {next && (
            <button type="button" className="chip chip--btn" disabled={busy} onClick={() => onAction(next)}>
              {next.label}
            </button>
          )}
          <button type="button" className="chip chip--btn" disabled={busy} onClick={onOtherKitchens}>
            Other kitchens
          </button>
        </div>
      )}
      {info.rating !== undefined && <p className="t-caption ink3 res-sample">Ratings are sample data.</p>}
    </div>
  );
}
