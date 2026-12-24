"use client";
// Results (round 7, trust): one best pick plus up to six ranked rows, with four sorts that re-rank on the
// phone. Spec: docs/design/trust-results-spec.md §1–2 · Decision: docs/decisions/0004-trust-and-results.md.
// Rules: a tap always opens the trust sheet (never selects); every marker comes from the reply, and a
// missing marker renders nothing (never a made-up number).
import { useLayoutEffect, useRef, useState } from "react";
import type { MatchCheck, OptionCard } from "@newworld/orders/types";
import { etaRange, rupees } from "../../lib/format";
import { DishTile, familyFor } from "./tiles";
import { DietMark, type CardQuote } from "./parts";
import { prefersReducedMotion } from "./a11y";
import { forWords, groupOf, mealOf, partyLine } from "./round8";

export type SortKey = "best" | "cheap" | "fast" | "top";

export const SORTS: { key: SortKey; label: string; tag: string; said: string }[] = [
  { key: "best", label: "Best match", tag: "Best for you", said: "best match" },
  { key: "cheap", label: "Cheapest", tag: "Cheapest that fits", said: "cheapest" },
  { key: "fast", label: "Fastest", tag: "Fastest that fits", said: "fastest" },
  { key: "top", label: "Top rated", tag: "Top rated that fits", said: "top rated" },
];

/** The all-in total on screen: a re-quote after a quantity change wins over the original. */
export function totalOf(card: OptionCard, quote?: CardQuote): number {
  return quote?.state === "ok" ? quote.bill.grandTotalPaise : card.bill.grandTotalPaise;
}
export function etaOf(card: OptionCard, quote?: CardQuote) {
  return quote?.state === "ok" ? quote.eta : card.eta;
}

/**
 * Client-side re-rank of the options already in hand (spec §1.3). "Best match" keeps the agent's own
 * ranking (options[0] is its best pick). The sort is stable, so ties keep that ranking.
 */
export function sortCards(cards: OptionCard[], key: SortKey, quotes?: Record<string, CardQuote>): OptionCard[] {
  if (key === "best") return cards;
  const score = (c: OptionCard) => c.match?.score ?? -1;
  const list = [...cards];
  if (key === "cheap") list.sort((a, b) => totalOf(a, quotes?.[a.optionId]) - totalOf(b, quotes?.[b.optionId]) || score(b) - score(a));
  else if (key === "fast") list.sort((a, b) => etaOf(a, quotes?.[a.optionId]).minMinutes - etaOf(b, quotes?.[b.optionId]).minMinutes || score(b) - score(a));
  else list.sort((a, b) => (b.social?.rating ?? -1) - (a.social?.rating ?? -1) || (b.social?.ratingCount ?? 0) - (a.social?.ratingCount ?? 0));
  return list;
}

/** "Order Masala Dosa · ₹156": the name as is when short, otherwise "Order this". */
export function orderWord(card: OptionCard): string {
  const n = nameOf(card);
  if (n.length <= 16) return n;
  // A combo ("Gujarati Kadhi + Methi Thepla (3)"): the dish the headline leads with stands in for the
  // short name, only when it is short. Never a side dish (the usual's dishes are not in headline order).
  const lead = card.dishes
    .map((d) => ({ d: d.name, at: n.indexOf(d.name) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)[0]?.d;
  return lead && lead.length <= 16 ? lead : "this";
}
export function nameOf(card: OptionCard): string {
  return card.headline || card.dishes[0]?.name || "this";
}

const RULE_KINDS = new Set<MatchCheck["kind"]>(["diet", "allergy"]);
const SOFT_KINDS = new Set<MatchCheck["kind"]>(["spice", "budget"]);

/** Turns a check label into the words of the list promise: "Veg" -> "veg", "No peanuts" -> "peanut-free". */
function ruleWord(label: string): string {
  const no = label.match(/^No (.+)$/i);
  if (no) return `${no[1]!.toLowerCase().replace(/nuts$/, "nut").replace(/\s+/g, "-")}-free`;
  return /^(Jain)$/.test(label) ? label : label.toLowerCase();
}

/**
 * The one line over the list, e.g. "All 7 are veg and peanut-free. Checked." Only diet and allergy checks
 * that are true for EVERY option; nothing when there are none (or when match is missing anywhere).
 */
export function promiseLine(cards: OptionCard[]): string | null {
  if (!cards.length || cards.some((c) => !c.match?.checks?.length)) return null;
  const first = cards[0]!.match!.checks.filter((k) => RULE_KINDS.has(k.kind) && k.ok);
  const shared = first.filter((k) => cards.every((c) => c.match!.checks.some((x) => x.kind === k.kind && x.label === k.label && x.ok)));
  if (!shared.length) return null;
  const words = shared.map((k) => ruleWord(k.label));
  const list = words.length === 1 ? words[0]! : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
  const lead = cards.length === 1 ? "It's" : cards.length === 2 ? "Both are" : `All ${cards.length} are`;
  return `${lead} ${list}. Checked.`;
}

/** The dish-specific checks for the hero: spice and budget, ok or near. */
export function softChecks(card: OptionCard): MatchCheck[] {
  return (card.match?.checks ?? []).filter((k) => SOFT_KINDS.has(k.kind));
}
export function isNear(card: OptionCard): boolean {
  return softChecks(card).some((k) => !k.ok);
}

/** The short form for a row: "Slightly spicier", "₹40 over budget". */
function shortLabel(label: string): string {
  return label
    .replace(/ than you (like|asked)$/i, "")
    .replace(/ over your budget$/i, " over budget")
    .replace(/ above your usual spend$/i, " over usual")
    .replace(/^You've ordered this before$/i, "Ordered before")
    .replace(/^You've ordered this (\d+)×$/i, "Ordered $1 times");
}

/**
 * The row's reason: the agent's own (a checkable fact, picked in code) when it sent one; otherwise the
 * most notable real check. Never invented.
 */
export function rowReason(card: OptionCard): string | undefined {
  const m = card.match;
  if (!m) return undefined;
  if (m.reason) return m.reason;
  const miss = m.checks.find((k) => SOFT_KINDS.has(k.kind) && !k.ok);
  if (miss) return shortLabel(miss.label);
  const hist = m.checks.find((k) => k.kind === "history" && k.ok && /ordered this/i.test(k.label));
  if (hist) return shortLabel(hist.label);
  const budget = m.checks.find((k) => k.kind === "budget" && k.ok && /under budget/i.test(k.label));
  if (budget) return budget.label;
  const spice = m.checks.find((k) => k.kind === "spice" && k.ok);
  return spice ? shortLabel(spice.label) : undefined;
}

/** "Your usual · ordered 4 times" (real), else "New to you · 18 nearby ordered it this week" (sample data). */
export function historyLine(card: OptionCard): string | null {
  const n = card.history?.timesOrdered ?? 0;
  if (n > 0) return `${card.isUsual ? "Your usual · ordered" : "You've ordered it"} ${n === 1 ? "once" : `${n} times`}`;
  const wk = card.social?.ordersThisWeek;
  if (wk !== undefined && wk > 0) return `New to you · ${wk} nearby ordered it this week`;
  return null;
}

export const fmtCount = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

// ---------- Marks ----------

const TICK = "M3 8.5l3 3L13 4.5";
export function CheckMark({ ok }: { ok: boolean }) {
  return (
    <svg className="res-tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ok ? TICK : "M3 8h10"} />
    </svg>
  );
}
function LoopMark() {
  return (
    <svg className="res-tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 8a5 5 0 1 1-1.5-3.6" />
      <path d="M12 2v3H9" />
    </svg>
  );
}

/** The match ring: a real score, drawn as an arc. `onDark` keeps the arc green on dark glass in both themes. */
export function MatchRing({ score, size = 18, stroke = 2.6, onDark, label }: { score: number; size?: number; stroke?: number; onDark?: boolean; label?: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score));
  const svg = (
    <svg className="res-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.22} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={onDark ? "#6FE39A" : "var(--nw-ok-ink)"}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c.toFixed(2)}
        strokeDashoffset={(c * (1 - pct / 100)).toFixed(2)}
      />
    </svg>
  );
  if (!label) return svg;
  return (
    <span className="res-ring--big" role="img" aria-label={`${pct} percent match`} style={{ width: size, height: size }}>
      {svg}
      <b className="num">{pct}%</b>
    </span>
  );
}

// ---------- Hero ----------

export function HeroPick({
  card,
  tag,
  quote,
  state,
  onOpen,
  flip,
}: {
  card: OptionCard;
  tag: string;
  quote?: CardQuote;
  state: RowState;
  onOpen: () => void;
  /** Bumped on a sort: the hero cross-fades. */
  flip: number;
}) {
  const first = card.dishes[0];
  const name = nameOf(card);
  const total = totalOf(card, quote);
  const eta = etaOf(card, quote);
  const m = card.match;
  const soft = softChecks(card).slice(0, 2);
  const hist = historyLine(card);
  const rating = card.social?.rating;
  const soldOut = state === "soldout";
  const group = groupOf(card);
  const label = soldOut
    ? `${name} from ${card.restaurant.name}: just sold out.`
    : `${tag}: ${name}${group ? `, for ${group.size}` : ""} from ${card.restaurant.name}, ${rupees(total)} all-in, ${eta.minMinutes} to ${eta.maxMinutes} minutes${m ? `, ${m.score} percent match` : ""}${state === "chosen" ? ", chosen" : ""}. Opens details and checks.`;
  return (
    <button type="button" key={flip} className="res-hero" data-state={state} data-flip={flip > 0 || undefined} onClick={onOpen} disabled={soldOut} aria-haspopup="dialog" aria-label={label} data-option={card.optionId}>
      <span className="res-hero__art">
        {first && <DishTile name={first.name} family={familyFor(first.name, card.headline)} diet={first.diet} photo={first.photo} restaurantName={card.restaurant.name} />}
        <span className="res-hero__tag res-glass">{tag}</span>
        {m && (
          <span className="res-hero__match res-glass num">
            <MatchRing score={m.score} onDark />
            {m.score}% match
          </span>
        )}
      </span>
      <span className="res-hero__body">
        <span className="res-hero__top">
          <span className="res-hero__id">
            <span className="res-hero__name">
              {first && <DietMark diet={first.diet} />}
              <span>{name}</span>
            </span>
            <span className="res-hero__meta num">
              {card.restaurant.name} · <span className="res-nowrap">{etaRange(eta)}</span>
            </span>
          </span>
          <span className="res-hero__price">
            <b className="num">{quote?.state === "loading" ? "…" : rupees(total)}</b>
            {group && <span className="num res-hero__forall">for {group.size}</span>}
            {rating !== undefined && !group && (
              <span className="num">
                ★ {rating.toFixed(1)}
                {card.social?.ratingCount !== undefined ? ` (${fmtCount(card.social.ratingCount)})` : ""}
              </span>
            )}
          </span>
        </span>
        {soldOut ? (
          <span className="res-hero__checks ink3">Just sold out</span>
        ) : (
          soft.length > 0 && (
            <span className="res-hero__checks">
              {soft.map((k) => (
                <span key={k.label} className="res-check" data-near={!k.ok || undefined}>
                  <CheckMark ok={k.ok} />
                  {k.label}
                </span>
              ))}
            </span>
          )
        )}
        {group && !soldOut && (
          <span className="res-hero__for">
            {group.assignments.map((a, i) => {
              const d = card.dishes.find((x) => x.dishId === a.dishId);
              return (
                <span key={`${a.dishId}-${i}`} className="res-for">
                  <span className="res-for__dish">
                    {d?.name ?? "A dish"}
                    {a.qty > 1 ? ` ×${a.qty}` : ""}
                  </span>
                  <span className="res-for__who">{forWords(a, group)}</span>
                </span>
              );
            })}
          </span>
        )}
        {hist && !group && (
          <span className="res-hero__hist">
            {(card.history?.timesOrdered ?? 0) > 0 && <LoopMark />}
            {hist}
          </span>
        )}
        {state === "chosen" && <span className="res-chosen">Chosen</span>}
      </span>
    </button>
  );
}

// ---------- Row ----------

export type RowState = "default" | "chosen" | "dimmed" | "soldout";

export function OptionRow({ card, quote, state, onOpen, rowRef }: { card: OptionCard; quote?: CardQuote; state: RowState; onOpen: () => void; rowRef?: (el: HTMLButtonElement | null) => void }) {
  const first = card.dishes[0];
  const name = nameOf(card);
  const total = totalOf(card, quote);
  const eta = etaOf(card, quote);
  const m = card.match;
  const reason = rowReason(card);
  const near = isNear(card);
  const rating = card.social?.rating;
  const soldOut = state === "soldout";
  const group = groupOf(card);
  const label = soldOut
    ? `${name} from ${card.restaurant.name}: just sold out.`
    : `${name} from ${card.restaurant.name}, ${rupees(total)} all-in${group ? ` for ${group.size}` : ""}, ${eta.minMinutes} to ${eta.maxMinutes} minutes${rating !== undefined ? `, rated ${rating.toFixed(1)}` : ""}${m ? `, ${m.score} percent match` : ""}${reason ? `, ${reason}` : ""}${state === "chosen" ? ", chosen" : ""}. Opens details and checks.`;
  return (
    <button type="button" ref={rowRef} className="res-row" data-state={state} onClick={onOpen} disabled={soldOut} aria-haspopup="dialog" aria-label={label} data-option={card.optionId}>
      <span className="res-row__art">{first && <DishTile name={first.name} family={familyFor(first.name, card.headline)} diet={first.diet} photo={first.photo} size="small" />}</span>
      <span className="res-row__mid">
        <span className="res-row__name">
          {first && <DietMark diet={first.diet} />}
          <span>{name}</span>
        </span>
        <span className="res-row__meta num">
          {card.restaurant.name} · <span className="res-nowrap">{etaRange(eta)}</span>
        </span>
        {soldOut ? (
          <span className="res-row__why ink3">Just sold out</span>
        ) : state === "chosen" ? (
          <span className="res-row__why">Chosen</span>
        ) : (
          m && (
            <span className="res-row__why num" data-near={near || undefined}>
              <b>{m.score}% match</b>
              {reason ? ` · ${reason}` : ""}
            </span>
          )
        )}
      </span>
      <span className="res-row__right">
        <b className="num">{quote?.state === "loading" ? "…" : rupees(total)}</b>
        {group ? <span className="num">for {group.size}</span> : rating !== undefined && <span className="num">★ {rating.toFixed(1)}</span>}
      </span>
    </button>
  );
}

// ---------- The list ----------

export function ResultsList({
  cards,
  sort,
  onSort,
  quotes,
  chosenId,
  soldOutId,
  onOpen,
  ask,
}: {
  /** What the customer asked, for the group's party line ("dinner for 4" -> "Dinner for 4"). */
  ask?: string;
  cards: OptionCard[];
  sort: SortKey;
  onSort: (k: SortKey) => void;
  quotes?: Record<string, CardQuote>;
  chosenId?: string;
  soldOutId?: string;
  onOpen: (card: OptionCard) => void;
}) {
  const sorted = sortCards(cards, sort, quotes);
  const hero = sorted[0];
  const rest = sorted.slice(1);
  const promise = promiseLine(cards);
  const heroGroup = hero ? groupOf(hero) : undefined;
  const party = heroGroup ? partyLine(heroGroup, mealOf(ask)) : null;
  const hasRatings = cards.some((c) => c.social?.rating !== undefined);
  const sorts = SORTS.filter((s) => s.key !== "top" || hasRatings);
  const tag = SORTS.find((s) => s.key === sort)!.tag;
  const stateOf = (c: OptionCard): RowState => (soldOutId === c.optionId ? "soldout" : chosenId === c.optionId ? "chosen" : chosenId ? "dimmed" : "default");
  const [said, setSaid] = useState("");
  const [flip, setFlip] = useState(0);

  // FLIP: rows slide from where they were to where they are now (spring-snappy, 30ms stagger).
  const rowEls = useRef(new Map<string, HTMLButtonElement>());
  const before = useRef<Map<string, DOMRect> | null>(null);
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    if (!prev || prevReduced()) return;
    let i = 0;
    for (const c of rest) {
      const el = rowEls.current.get(c.optionId);
      if (!el) continue;
      const was = prev.get(c.optionId);
      const now = el.getBoundingClientRect();
      el.style.transition = "none";
      el.style.transform = was ? `translateY(${was.top - now.top}px)` : "translateY(10px)";
      el.style.opacity = was ? "" : "0";
      const delay = i++ * 30;
      requestAnimationFrame(() => {
        el.style.transition = `transform var(--nw-dur-snappy) var(--nw-spring-snappy) ${delay}ms, opacity var(--nw-dur-fade) var(--nw-ease-out) ${delay}ms`;
        el.style.transform = "";
        el.style.opacity = "";
      });
    }
  });

  function pick(k: SortKey) {
    if (k === sort) return;
    const rects = new Map<string, DOMRect>();
    rowEls.current.forEach((el, id) => el.isConnected && rects.set(id, el.getBoundingClientRect()));
    before.current = rects;
    setFlip((f) => f + 1);
    onSort(k);
    const top = sortCards(cards, k, quotes)[0];
    const s = SORTS.find((x) => x.key === k)!;
    if (top) setSaid(`Sorted by ${s.said}. ${nameOf(top)} is first, ${rupees(totalOf(top, quotes?.[top.optionId]))}.`);
  }

  function onKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const i = sorts.findIndex((s) => s.key === sort);
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = sorts[(i + step + sorts.length) % sorts.length]!;
    const group = e.currentTarget;
    pick(next.key);
    requestAnimationFrame(() => (group.querySelector(`[data-sort="${next.key}"]`) as HTMLElement | null)?.focus());
  }

  // Large text (above the phone's default 17px): rows grow and wrap instead of clipping (spec §1.4).
  const [large, setLarge] = useState(false);
  useLayoutEffect(() => {
    const check = () => setLarge(parseFloat(getComputedStyle(document.documentElement).fontSize) > 17.5);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  if (!hero) return null;
  return (
    <div className="res" data-large={large || undefined}>
      {/* A group's party line carries the promise for everyone ("1 veg · all checked"). */}
      {party ? (
        <p className="res-promise res-party num">
          <CheckMark ok />
          {party}
        </p>
      ) : promise && (
        <p className="res-promise">
          <CheckMark ok />
          {promise}
        </p>
      )}
      {sorted.length > 1 && (
        <div className="res-sorts" role="radiogroup" aria-label="Sort the results" onKeyDown={onKey} style={{ ["--n" as string]: sorts.length }}>
          {sorts.map((s) => (
            <button key={s.key} type="button" role="radio" data-sort={s.key} aria-checked={s.key === sort} tabIndex={s.key === sort ? 0 : -1} className="res-sort" onClick={() => pick(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      <HeroPick card={hero} tag={tag} quote={quotes?.[hero.optionId]} state={stateOf(hero)} onOpen={() => onOpen(hero)} flip={flip} />
      {rest.length > 0 && (
        <div className="res-rows">
          {rest.map((c) => (
            <OptionRow
              key={c.optionId}
              card={c}
              quote={quotes?.[c.optionId]}
              state={stateOf(c)}
              onOpen={() => onOpen(c)}
              rowRef={(el) => {
                if (el) rowEls.current.set(c.optionId, el);
                else rowEls.current.delete(c.optionId);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function prevReduced(): boolean {
  return prefersReducedMotion();
}
