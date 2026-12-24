"use client";
// The dish + trust sheet (round 7). Spec: docs/design/trust-results-spec.md §3.
// Real things first (price, what we checked, what we promise), then what others say, which is sample
// data and says so once. Every number comes from the reply, the quote or the catalogue; a missing
// marker renders nothing.
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Bill, MatchCheck, OptionCard, ReplyAction } from "@newworld/orders/types";
import type { CatalogueRestaurant } from "../../lib/shop";
import { allergenWords, etaRange, rupees } from "../../lib/format";
import { useDialog } from "./a11y";
import { ActionBar } from "./orb";
import { DietMark, Spinner, Stepper, type CardQuote } from "./parts";
import { DishTile, familyFor } from "./tiles";
import { creditOf } from "./support";
import { CheckMark, MatchRing, etaOf, fmtCount, nameOf, totalOf } from "./results";
import { forWords, groupOf, mealOf, partyLine } from "./round8";
import { AnswerWell, DishQuestions, type AnswerState } from "./answers";
import { MicIcon, SendIcon } from "./composer";

/** Round 11: asking about this dish from inside the sheet. Text and voice carry `focus` (decision 0007 §1.6). */
export interface SheetAsk {
  answer?: AnswerState;
  busy: boolean;
  onAsk: (text: string) => void;
  /** Mic pressed inside the sheet: the spoken question is about this dish. Absent without voice. */
  onMic?: () => void;
  onAnswerClose: () => void;
  onAction: (a: ReplyAction) => void;
}

function SheetAskBlock({ ask, name }: { ask: SheetAsk; name: string }) {
  const [q, setQ] = useState("");
  const has = q.trim().length > 0;
  return (
    <div className="tr__ask">
      <DishQuestions busy={ask.busy || ask.answer?.state === "thinking"} current={ask.answer?.q} onAsk={ask.onAsk} />
      {ask.answer && <AnswerWell a={ask.answer} onAction={ask.onAction} onClose={ask.onAnswerClose} />}
      <form
        className="composer composer--inline"
        onSubmit={(e) => {
          e.preventDefault();
          if (!has) return;
          ask.onAsk(q.trim());
          setQ("");
        }}
      >
        <div className="composer__box">
          <label htmlFor="tr-ask" className="sr-only">
            Ask about {name}
          </label>
          <input id="tr-ask" className="composer__field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about this dish" autoComplete="off" enterKeyHint="send" />
          {has || !ask.onMic ? (
            <button type="submit" className="composer__btn composer__btn--quiet" aria-label="Ask" disabled={!has || ask.busy}>
              <SendIcon />
            </button>
          ) : (
            <button type="button" className="composer__btn composer__btn--quiet" aria-label={`Ask about ${name} by voice`} onClick={ask.onMic}>
              <MicIcon />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

export const SAMPLE_LINE = "Ratings and reviews are sample data in this prototype.";

/** "Food ₹110 · packing ₹10 · delivery ₹25 · GST ₹11": every non-zero part, adding up to the total. */
function breakdown(bill: Bill): string[] {
  const parts: [string, number][] = [
    ["Food", bill.itemTotalPaise],
    ["packing", bill.packagingFeePaise],
    ["delivery", bill.deliveryFeePaise],
    ["platform", bill.platformFeePaise],
    ["GST", bill.taxesPaise],
  ];
  const out = parts.filter(([, p]) => p > 0).map(([l, p]) => `${l} ${rupees(p)}`);
  const credit = creditOf(bill);
  if (credit > 0) out.push(`credit −${rupees(credit)}`);
  return out;
}

const SPICE_MAX = 4;
function factFor(k: MatchCheck, card: OptionCard, total: number, budgetPaise?: number): string | undefined {
  // A group diner's check ("Veg — for the veg diner") is about their dishes, not how the customer eats.
  if (k.kind === "diet") return k.ok ? (/ — for /.test(k.label) ? "their dishes" : "how you eat") : undefined;
  if (k.kind === "allergy") return k.ok ? (card.dishes.length > 1 ? "not in these dishes" : "not in this dish") : undefined;
  if (k.kind === "spice") {
    const lvl = Math.max(...card.dishes.map((d) => d.spiceLevel));
    return `spice ${lvl} of ${SPICE_MAX}`;
  }
  if (k.kind === "budget" && budgetPaise && /budget/i.test(k.label)) return `${rupees(total)} of your ${rupees(budgetPaise)}`;
  return undefined;
}

/** "Veg and no peanuts are rules, not points." from the rule checks actually made. */
function rulesCaption(checks: MatchCheck[]): string | null {
  // Group labels say who a rule is for ("Veg — for the veg diner"); the caption names only the rule.
  const rules = [...new Set(checks.filter((k) => (k.kind === "diet" || k.kind === "allergy") && k.ok).map((k) => k.label.replace(/ — for .+$/, "")))].map((l, i) => (i === 0 ? l : l.charAt(0).toLowerCase() + l.slice(1)));
  if (!rules.length) return null;
  const list = rules.length === 1 ? rules[0]! : `${rules.slice(0, -1).join(", ")} and ${rules[rules.length - 1]}`;
  return `${list} ${rules.length === 1 ? "is a rule" : "are rules"}, not points. A dish that breaks ${rules.length === 1 ? "it" : "them"} is never shown.`;
}

function Stars({ value }: { value: number }) {
  const full = Math.round(value);
  return (
    <span className="tr-stars" role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      <span aria-hidden="true">
        {"★".repeat(full)}
        <span className="tr-stars__off">{"★".repeat(Math.max(0, 5 - full))}</span>
      </span>
    </span>
  );
}

export function TrustSheet({
  card,
  quote,
  qtys,
  restaurant,
  budgetPaise,
  ask,
  canOrder,
  busy,
  chosen,
  soldOut,
  onQty,
  onRemove,
  onMenu,
  onOrder,
  onClose,
  dishAsk,
}: {
  dishAsk?: SheetAsk;
  card: OptionCard;
  quote?: CardQuote;
  qtys?: Record<string, number>;
  /** From the catalogue: distance, descriptions, sample reviews. undefined while loading, null if it failed. */
  restaurant: CatalogueRestaurant | null | undefined;
  budgetPaise?: number;
  /** What the customer asked (for a group's "Dinner for 4"). */
  ask?: string;
  canOrder: boolean;
  busy: boolean;
  chosen: boolean;
  soldOut: boolean;
  onQty?: (dishId: string, qty: number) => void;
  onRemove?: (dishId: string) => void;
  onMenu: () => void;
  onOrder: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  const name = nameOf(card);
  const first = card.dishes[0];
  const bill = quote?.state === "ok" ? quote.bill : card.bill;
  const total = totalOf(card, quote);
  const eta = etaOf(card, quote);
  const pricing = quote?.state === "loading";
  const m = card.match;
  const s = card.social;
  const single = card.dishes.length === 1;
  const qtyOf = (id: string, d: number) => qtys?.[id] ?? d;
  const catDish = (id: string) => restaurant?.dishes.find((d) => d.id === id);
  const description = single && first ? catDish(first.dishId)?.description || first.description : undefined;
  const allergens = [...new Set(card.dishes.flatMap((d) => d.allergens))];
  const over = budgetPaise !== undefined && total > budgetPaise && !m?.checks.some((k) => k.kind === "budget") ? total - budgetPaise : 0;

  // Sample reviews: about these dishes first, else about the kitchen (each names its dish).
  const ids = new Set(card.dishes.map((d) => d.dishId));
  const all = restaurant?.reviews ?? [];
  const reviews = [...all.filter((r) => r.dishId && ids.has(r.dishId)), ...all.filter((r) => !r.dishId || !ids.has(r.dishId))].slice(0, 3);
  const aboutDish = reviews.length > 0 && reviews.every((r) => r.dishId && ids.has(r.dishId));
  const onTime = s?.onTimePct ?? restaurant?.onTimePct;
  const hygiene = s?.hygiene ?? restaurant?.hygiene;
  const others = s?.rating !== undefined || s?.restaurantRating !== undefined || onTime !== undefined || hygiene !== undefined || reviews.length > 0;
  const where = [card.restaurant.name, card.restaurant.area, restaurant ? `${restaurant.distanceKm < 0.1 ? "under 0.1" : restaurant.distanceKm.toFixed(1)} km` : null].filter(Boolean).join(" · ");
  const parts = m?.parts?.length ? m.parts : null;
  const caption = m ? rulesCaption(m.checks) : null;
  const editable = !!onQty && canOrder;
  const group = groupOf(card);
  /** One dish can serve two parties (Subz Biryani: 1 for the veg diner, 3 for the others). */
  const forOf = (dishId: string) => {
    const list = group?.assignments.filter((a) => a.dishId === dishId) ?? [];
    if (!group || !list.length) return undefined;
    return list.length === 1 ? forWords(list[0]!, group) : list.map((a) => `${forWords(a, group)} (×${a.qty})`).join(" · ");
  };

  return createPortal(
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet sheet--dish tr" role="dialog" aria-modal="true" aria-label={`${name}, details and checks`} ref={ref} tabIndex={-1}>
        <div className="sheet__scroll">
          <div className="tr__art">
            {first && <DishTile name={first.name} family={familyFor(first.name, card.headline)} diet={first.diet} photo={first.photo} restaurantName={card.restaurant.name} />}
            <span className="grabber grabber--on-art" aria-hidden="true" />
            <button type="button" className="btn btn--sm btn--secondary dish__close" onClick={onClose} aria-label="Close details">
              Close
            </button>
          </div>
          <div className="tr__body">
            <p className="t-eyebrow ink3">{where}</p>
            <h2 className="t-title tr__name">
              {first && <DietMark diet={first.diet} />}
              <span>{name}</span>
            </h2>
            {description && <p className="tr__desc ink2">{description}</p>}
            {dishAsk && <SheetAskBlock ask={dishAsk} name={name} />}
            {(!single || group) && (
              <ul className="tr__dishes" aria-label={group ? "What's in it and who it's for" : "What's in it"}>
                {card.dishes.map((d) => (
                  <li key={d.dishId}>
                    <DietMark diet={d.diet} />
                    <span className="tr__dish">
                      {d.name}
                      {forOf(d.dishId) && <small className="tr__for">{forOf(d.dishId)}</small>}
                    </span>
                    {editable ? (
                      <Stepper qty={qtyOf(d.dishId, d.qty)} name={d.name} min={1} disabled={busy} onChange={(n) => onQty!(d.dishId, n)} />
                    ) : (
                      <span className="ink3 num">×{qtyOf(d.dishId, d.qty)}</span>
                    )}
                    {editable && onRemove && (
                      <button type="button" className="opt__remove" disabled={busy} onClick={() => onRemove(d.dishId)} aria-label={`Remove ${d.name}`}>
                        ×
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="tr__price">
              <div>
                <b className="num" aria-live="polite">
                  {pricing ? "…" : rupees(total)}
                </b>
                <p className="t-label ink2 num">
                  all-in{group ? ` for ${group.size}` : ""} · {etaRange(eta)}
                </p>
              </div>
              {!pricing && <p className="t-caption ink3 num tr__fees">{breakdown(bill).join(" · ")}</p>}
            </div>
            {quote?.state === "error" && <p className="note note--warn">Couldn&apos;t update the total. Try again.</p>}
            {over > 0 && (
              <p className="tr__near">
                <CheckMark ok={false} />
                {rupees(over)} over your {rupees(budgetPaise!)}
              </p>
            )}

            {m ? (
              <section className="tr__well" aria-labelledby="tr-checked">
                <div className="tr__wellhead">
                  <div>
                    <h3 id="tr-checked" className="t-headline">
                      Checked for you
                    </h3>
                    <p className="t-caption ink3">Against your profile and this kitchen&apos;s ingredient list</p>
                  </div>
                  <MatchRing score={m.score} size={48} stroke={4} label />
                </div>
                {group && <p className="tr__party num">{partyLine(group, mealOf(ask))}</p>}
                {group && (
                  <ul className="tr__checks tr__checks--group" aria-label="Checked for each person">
                    {group.assignments.map((a, i) => {
                      const d = card.dishes.find((x) => x.dishId === a.dishId);
                      const ok = a.checks.every((k) => k.ok);
                      return (
                        <li key={`${a.dishId}-${i}`} className="tr__check" data-near={!ok || undefined}>
                          <CheckMark ok={ok} />
                          <b>{forWords(a, group)}</b>
                          <small>
                            {d?.name ?? "A dish"}
                            {a.checks.length ? ` · ${a.checks.map((k) => k.label).join(", ")}` : ""}
                          </small>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <ul className="tr__checks">
                  {m.checks.map((k) => {
                    const fact = factFor(k, card, total, budgetPaise);
                    return (
                      <li key={`${k.kind}-${k.label}`} className="tr__check" data-near={!k.ok || undefined}>
                        <CheckMark ok={k.ok} />
                        <b>{k.label}</b>
                        {fact ? <small className="num">{fact}</small> : <small />}
                      </li>
                    );
                  })}
                </ul>
                <p className="t-caption ink2 tr__contains">{allergens.length ? `Contains ${allergenWords(allergens)}.` : "No allergens listed by the restaurant."}</p>
                {parts && (
                  <div className="tr__score" aria-label={`How the ${m.score} percent match is worked out`}>
                    <p className="tr__scorehead">How {m.score}% is worked out</p>
                    {parts.map((p) => (
                      <div key={p.label} className="tr__part">
                        <span>{p.label}</span>
                        <span className="num">
                          {p.points} of {p.max}
                        </span>
                        <i aria-hidden="true">
                          <i style={{ width: `${p.max > 0 ? Math.max(0, Math.min(100, (p.points / p.max) * 100)) : 0}%` }} />
                        </i>
                      </div>
                    ))}
                    {caption && <p className="t-caption ink3">{caption}</p>}
                  </div>
                )}
              </section>
            ) : (
              <p className="t-caption ink2 tr__contains">{allergens.length ? `Contains ${allergenWords(allergens)}.` : "No allergens listed by the restaurant."}</p>
            )}

            <section className="tr__sec" aria-labelledby="tr-promise">
              <h3 id="tr-promise" className="t-headline">
                Our promise
              </h3>
              <div className="tr__promise">
                <div>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z" />
                    <path d="M8.5 12l2.5 2.5 4.5-5" />
                  </svg>
                  <b className="num">{rupees(total)} is the whole bill.</b>
                  <span>All-in. The bill matches this to the rupee.</span>
                </div>
                <div>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 12a8 8 0 1 0 2.3-5.6" />
                    <path d="M4 4v4h4" />
                  </svg>
                  <b>Not right? Credit in one tap.</b>
                  <span>Wrong, missing or spilled: half the food back. Late: the delivery fee plus ₹50. No chat, no waiting.</span>
                </div>
              </div>
            </section>

            {others && (
              <section className="tr__sec" aria-labelledby="tr-others">
                <h3 id="tr-others" className="t-headline">
                  What others say
                </h3>
                <p className="tr__sample">{SAMPLE_LINE}</p>
                {s?.rating !== undefined ? (
                  <div className="tr__rate">
                    <b className="num">{s.rating.toFixed(1)}</b>
                    <div>
                      <Stars value={s.rating} />
                      <p className="t-caption ink3 num">
                        {[s.ratingCount !== undefined ? `${fmtCount(s.ratingCount)} ratings` : null, s.ordersThisWeek !== undefined ? `${s.ordersThisWeek} ordered this week` : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </div>
                ) : (
                  s?.restaurantRating !== undefined && (
                    <div className="tr__rate">
                      <b className="num">{s.restaurantRating.toFixed(1)}</b>
                      <div>
                        <Stars value={s.restaurantRating} />
                        <p className="t-caption ink3">kitchen rating</p>
                      </div>
                    </div>
                  )
                )}
                {(onTime !== undefined || hygiene !== undefined) && (
                  <dl className="tr__tiles">
                    {onTime !== undefined && (
                      <div className="fact">
                        <dt>on time, last 30 days</dt>
                        <dd className="num">{onTime}%</dd>
                      </div>
                    )}
                    {hygiene !== undefined && (
                      <div className="fact">
                        <dt>hygiene grade</dt>
                        <dd>{hygiene}</dd>
                      </div>
                    )}
                  </dl>
                )}
                {reviews.length > 0 && (
                  <>
                    <p className="t-label tr__about">{aboutDish ? "About this dish" : "About this kitchen"}</p>
                    <ul className="tr__reviews">
                      {reviews.map((r, i) => {
                        const dish = r.dishId ? catDish(r.dishId)?.name : undefined;
                        return (
                          <li key={i} className="tr__review">
                            <small className="num">
                              {r.name} · ★ {r.stars}
                              {dish ? ` · ${dish}` : ""}
                            </small>
                            <p>{r.text}</p>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </section>
            )}
            {restaurant === undefined && (
              <p className="t-caption ink3 tr__loading" role="status">
                Loading what others say…
              </p>
            )}
            <button type="button" className="btn--text tr__menu" onClick={onMenu}>
              Open {card.restaurant.name} menu
            </button>
          </div>
        </div>
        <ActionBar inSheet>
          <div className="actionbar__row">
            {single && first && editable && <Stepper qty={qtyOf(first.dishId, first.qty)} name={first.name} min={1} disabled={busy} onChange={(n) => onQty!(first.dishId, n)} />}
            <button type="button" className="btn btn--solid" disabled={!canOrder || busy || pricing || quote?.state === "error"} onClick={onOrder}>
              {soldOut ? (
                "Sold out just now"
              ) : chosen ? (
                "Chosen"
              ) : pricing ? (
                <>
                  <Spinner /> Updating…
                </>
              ) : (
                <>
                  Order this · <span className="num">{rupees(total)}</span>
                </>
              )}
            </button>
          </div>
        </ActionBar>
      </div>
    </div>,
    document.body,
  );
}
