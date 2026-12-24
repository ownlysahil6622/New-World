"use client";
// Results (round 7, trust; round 11 light): one best pick plus ranked rows, a compact sort menu, and a visible
// "Not this" on every pick (swipe left is a shortcut). Spec: docs/design/round11-light-spec.md §4.3, §5 ·
// trust-results-spec.md · Decisions 0004, 0007.
// Rules: a tap always opens the trust sheet (never selects); every marker comes from the reply, and a
// missing marker renders nothing (never a made-up number).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MatchCheck, OptionCard, ReplyAction, Tweak } from "@newworld/orders/types";
import { etaRange, rupees } from "../../lib/format";
import { DishTile, familyFor } from "./tiles";
import { DietMark, type CardQuote } from "./parts";
import { prefersReducedMotion } from "./a11y";
import { forWords, groupOf, mealOf, partyLine } from "./round8";
import { AnswerWell, DishQuestions, type AnswerState } from "./answers";
import { useSwipeDismiss } from "./swipe";
import { TweakChips } from "./first";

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

/** The match ring: a real score, drawn as an arc. */
export function MatchRing({ score, size = 18, stroke = 2.6, label }: { score: number; size?: number; stroke?: number; label?: boolean }) {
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
        stroke="var(--nw-ok-ink)"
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

// ---------- One pick: the hero or a row ----------

export type RowState = "default" | "chosen" | "dimmed" | "soldout";
export type DismissVia = "tap" | "swipe" | "voice" | "key";

/** Everything a pick can do while its list is live (nothing when the list is old or one is chosen). */
interface PickLive {
  onDismiss: (via: DismissVia) => void;
  onAsk: (text: string) => void;
  onAnswerClose: () => void;
  onAction: (a: ReplyAction) => void;
}

function NotThis({ name, onClick, row }: { name: string; onClick: () => void; row?: boolean }) {
  return (
    <button type="button" className={`notthis${row ? " notthis--row" : ""}`} onClick={onClick} aria-label={`Not this: remove ${name} and show another`}>
      <span aria-hidden="true">✕</span> Not this
    </button>
  );
}

function Pick({
  card,
  hero,
  tag,
  quote,
  state,
  onOpen,
  flip,
  live,
  answer,
  fresh,
  flash,
  busy,
  pickRef,
}: {
  card: OptionCard;
  hero?: boolean;
  tag?: string;
  quote?: CardQuote;
  state: RowState;
  onOpen: () => void;
  /** Bumped on a sort: the hero cross-fades. */
  flip?: number;
  live?: PickLive;
  answer?: AnswerState;
  /** Just arrived in this slot: slides in and wears "New" for 4s. */
  fresh?: boolean;
  /** Asked about by text or voice: a clay hairline for 2s. */
  flash?: boolean;
  busy?: boolean;
  pickRef?: (el: HTMLElement | null) => void;
}) {
  const first = card.dishes[0];
  const name = nameOf(card);
  const total = totalOf(card, quote);
  const eta = etaOf(card, quote);
  const m = card.match;
  const rating = card.social?.rating;
  const soldOut = state === "soldout";
  const group = groupOf(card);
  const canDismiss = !!live && state !== "chosen";
  const swipe = useSwipeDismiss(() => live?.onDismiss("swipe"), canDismiss);
  const [isNew, setIsNew] = useState(!!fresh);
  useEffect(() => {
    if (!fresh) return;
    setIsNew(true);
    const t = setTimeout(() => setIsNew(false), 4000);
    return () => clearTimeout(t);
  }, [fresh]);
  const onKey = (e: React.KeyboardEvent) => {
    if (canDismiss && (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault();
      live!.onDismiss("key");
    }
  };
  const well = answer && live && (
    <AnswerWell a={answer} onAction={live.onAction} onAsk={hero ? live.onAsk : undefined} onClose={live.onAnswerClose} />
  );

  if (hero) {
    const soft = softChecks(card).slice(0, 2);
    const hist = historyLine(card);
    const label = soldOut
      ? `${name} from ${card.restaurant.name}: just sold out.`
      : `${tag}: ${name}${group ? `, for ${group.size}` : ""} from ${card.restaurant.name}, ${rupees(total)} all-in, ${eta.minMinutes} to ${eta.maxMinutes} minutes${m ? `, ${m.score} percent match` : ""}${state === "chosen" ? ", chosen" : ""}. Opens details and checks.`;
    return (
      <article
        ref={(el) => {
          (swipe.root as React.MutableRefObject<HTMLElement | null>).current = el;
          pickRef?.(el);
        }}
        className="pick-slot"
        data-kind="hero"
        data-option={card.optionId}
        data-fresh={fresh || undefined}
        data-flash={flash || undefined}
        data-swipe={canDismiss || undefined}
        {...swipe.handlers}
      >
        {canDismiss && (
          <div className="pick-slot__field" aria-hidden="true">
            <span>✕ Not this</span>
          </div>
        )}
        <div ref={swipe.body} key={flip} className="res-hero" data-state={state} data-flip={(flip ?? 0) > 0 || undefined}>
          <button type="button" className="pick-open" onClick={onOpen} onKeyDown={onKey} disabled={soldOut} aria-haspopup="dialog" aria-label={label} />
          <span className="res-hero__art">
            {first && <DishTile name={first.name} family={familyFor(first.name, card.headline)} diet={first.diet} photo={first.photo} restaurantName={card.restaurant.name} />}
            <span className="res-hero__tag res-pill">{isNew ? "New" : tag}</span>
            {m && (
              <span className="res-hero__match res-pill num">
                <MatchRing score={m.score} />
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
                  {rating !== undefined && !group && (
                    <>
                      {" · "}
                      <span className="res-star">★ {rating.toFixed(1)}</span>
                      {card.social?.ratingCount !== undefined ? ` (${fmtCount(card.social.ratingCount)})` : ""}
                    </>
                  )}
                </span>
              </span>
              <span className="res-hero__price">
                <b className="num">{quote?.state === "loading" ? "…" : rupees(total)}</b>
                {group && <span className="num res-hero__forall">for {group.size}</span>}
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
          {live && !soldOut && state !== "chosen" && (
            <div className="res-hero__foot">
              <DishQuestions short busy={busy || answer?.state === "thinking"} current={answer?.q} onAsk={live.onAsk} />
              <NotThis name={name} onClick={() => live.onDismiss("tap")} />
            </div>
          )}
          {well && <div className="res-hero__answer">{well}</div>}
        </div>
      </article>
    );
  }

  const reason = rowReason(card);
  const near = isNear(card);
  const label = soldOut
    ? `${name} from ${card.restaurant.name}: just sold out.`
    : `${name} from ${card.restaurant.name}, ${rupees(total)} all-in${group ? ` for ${group.size}` : ""}, ${eta.minMinutes} to ${eta.maxMinutes} minutes${rating !== undefined ? `, rated ${rating.toFixed(1)}` : ""}${m ? `, ${m.score} percent match` : ""}${reason ? `, ${reason}` : ""}${state === "chosen" ? ", chosen" : ""}. Opens details and checks.`;
  return (
    <article
      ref={(el) => {
        (swipe.root as React.MutableRefObject<HTMLElement | null>).current = el;
        pickRef?.(el);
      }}
      className="pick-slot"
      data-kind="row"
      data-option={card.optionId}
      data-fresh={fresh || undefined}
      data-flash={flash || undefined}
      data-swipe={canDismiss || undefined}
      {...swipe.handlers}
    >
      {canDismiss && (
        <div className="pick-slot__field" aria-hidden="true">
          <span>✕ Not this</span>
        </div>
      )}
      <div ref={swipe.body} className="res-row" data-state={state}>
        <button type="button" className="pick-open" onClick={onOpen} onKeyDown={onKey} disabled={soldOut} aria-haspopup="dialog" aria-label={label} />
        <span className="res-row__art">{first && <DishTile name={first.name} family={familyFor(first.name, card.headline)} diet={first.diet} photo={first.photo} size="small" />}</span>
        <span className="res-row__mid">
          <span className="res-row__name">
            {first && <DietMark diet={first.diet} />}
            <span>{name}</span>
            {isNew && <span className="res-new">New</span>}
          </span>
          <span className="res-row__meta num">
            {card.restaurant.name} · <span className="res-nowrap">{etaRange(eta)}</span>
            {rating !== undefined && !group && <> · ★ {rating.toFixed(1)}</>}
          </span>
          {soldOut ? (
            <span className="res-row__why ink3">Just sold out</span>
          ) : state === "chosen" ? (
            <span className="res-row__why">Chosen</span>
          ) : (
            m && (
              <span className="res-row__why num" data-near={near || undefined}>
                {m.score}% match
                {reason ? ` · ${reason}` : ""}
              </span>
            )
          )}
        </span>
        <span className="res-row__right">
          <b className="num">{quote?.state === "loading" ? "…" : rupees(total)}</b>
          {group && <span className="num res-row__for">for {group.size}</span>}
          {canDismiss && !soldOut && <NotThis row name={name} onClick={() => live!.onDismiss("tap")} />}
        </span>
      </div>
      {well && <div className="res-row__answer">{well}</div>}
    </article>
  );
}

// ---------- Sort: a compact menu (spec §4.3) ----------

function SortMenu({ sort, sorts, onPick }: { sort: SortKey; sorts: typeof SORTS; onPick: (k: SortKey) => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => (menu.current?.querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus());
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const cur = sorts.find((s) => s.key === sort) ?? sorts[0]!;
  function onKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitemradio]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    items[(i + step + items.length) % items.length]?.focus();
  }
  return (
    <div className="sortmenu">
      <button ref={btn} type="button" className="sortmenu__btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label={`Sorted by ${cur.said}. Change the order`}>
        {cur.label}
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div ref={menu} className="sortmenu__list" role="menu" aria-label="Sort the results" onKeyDown={onKey}>
          {sorts.map((s) => (
            <button
              key={s.key}
              type="button"
              role="menuitemradio"
              aria-checked={s.key === sort}
              className="sortmenu__item"
              onClick={() => {
                setOpen(false);
                onPick(s.key);
                btn.current?.focus();
              }}
            >
              <span>{s.label}</span>
              {s.key === sort && <CheckMark ok />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- The list ----------

/** What a live list can do (the newest answer, nothing chosen). */
export interface ResultsLive {
  busy: boolean;
  tweaks: Tweak[];
  onTweak: (t: Tweak) => void;
  /** The agent's own suggestions for these picks ("Less spicy", "Cheaper"). */
  suggestions: string[];
  onSuggest: (text: string) => void;
  onDismiss: (card: OptionCard, via: DismissVia, wasHero: boolean) => void;
  onAsk: (card: OptionCard, text: string) => void;
  onAnswerClose: (card: OptionCard) => void;
  onAction: (a: ReplyAction) => void;
  /** Open answer wells, by optionId. */
  answers: Record<string, AnswerState | undefined>;
  /** 2 dismissals in a row: one row of optional reasons (decision 0008 §4). */
  showReasons: boolean;
}

export function ResultsList({
  cards,
  sort,
  onSort,
  quotes,
  chosenId,
  soldOutId,
  onOpen,
  ask,
  live,
  fresh,
  flash,
  heroNote,
  ended,
  endActions,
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
  live?: ResultsLive;
  fresh?: string;
  flash?: string;
  /** "Another good fit" once the best pick was refused: the new hero is not claimed as best. */
  heroNote?: string;
  /** A "Not this" found nothing left that fits. */
  ended?: boolean;
  endActions?: ReplyAction[];
}) {
  const sorted = sortCards(cards, sort, quotes);
  const hero = sorted[0];
  const rest = sorted.slice(1);
  const promise = promiseLine(cards);
  const heroGroup = hero ? groupOf(hero) : undefined;
  const party = heroGroup ? partyLine(heroGroup, mealOf(ask)) : null;
  const hasRatings = cards.some((c) => c.social?.rating !== undefined);
  const sorts = SORTS.filter((s) => s.key !== "top" || hasRatings);
  const tag = sort === "best" && heroNote ? heroNote : SORTS.find((s) => s.key === sort)!.tag;
  const stateOf = (c: OptionCard): RowState => (soldOutId === c.optionId ? "soldout" : chosenId === c.optionId ? "chosen" : chosenId ? "dimmed" : "default");
  const [said, setSaid] = useState("");
  const [flip, setFlip] = useState(0);

  // FLIP: rows slide from where they were to where they are now (spring-snappy, 30ms stagger).
  const rowEls = useRef(new Map<string, HTMLElement>());
  const before = useRef<Map<string, DOMRect> | null>(null);
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    if (!prev || prefersReducedMotion()) return;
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

  const liveOf = (c: OptionCard, isHero: boolean): PickLive | undefined =>
    live && {
      onDismiss: (via) => live.onDismiss(c, via, isHero),
      onAsk: (text) => live.onAsk(c, text),
      onAnswerClose: () => live.onAnswerClose(c),
      onAction: live.onAction,
    };

  return (
    <div className="res">
      {(party || promise || sorted.length > 1) && (
        <div className="res-head">
          {/* A group's party line carries the promise for everyone ("1 veg · all checked"). */}
          {party ? (
            <p className="res-promise res-party num">
              <CheckMark ok />
              {party}
            </p>
          ) : promise ? (
            <p className="res-promise">
              <CheckMark ok />
              {promise}
            </p>
          ) : (
            <span />
          )}
          {sorted.length > 1 && <SortMenu sort={sort} sorts={sorts} onPick={pick} />}
        </div>
      )}
      {live && (live.tweaks.length > 0 || live.suggestions.length > 0) && (
        <div className="res-tweaks" role="group" aria-label="Change the picks in one tap">
          <TweakChips tweaks={live.tweaks} busy={live.busy} onTweak={live.onTweak} />
          {live.suggestions.map((t) => (
            <button key={t} type="button" className="chip chip--btn" disabled={live.busy} onClick={() => live.onSuggest(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {live?.showReasons && (
        <div className="res-reasons" role="group" aria-label="What's not right? Optional">
          <span className="res-reasons__q">Not quite?</span>
          {(["milder", "cheaper", "different_cuisine"] as Tweak[]).map((t) => (
            <button key={t} type="button" className="chip chip--btn" disabled={live.busy} onClick={() => live.onTweak(t)}>
              {t === "milder" ? "Too spicy" : t === "cheaper" ? "Too pricey" : "Different cuisine"}
            </button>
          ))}
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      {hero ? (
        <Pick
          key={hero.optionId}
          card={hero}
          hero
          tag={tag}
          quote={quotes?.[hero.optionId]}
          state={stateOf(hero)}
          onOpen={() => onOpen(hero)}
          flip={flip}
          live={liveOf(hero, true)}
          answer={live?.answers[hero.optionId]}
          fresh={fresh === hero.optionId}
          flash={flash === hero.optionId}
          busy={live?.busy}
        />
      ) : (
        <p className="res-none t-voice">None of these. Tell me what you&apos;d like instead.</p>
      )}
      {rest.length > 0 && (
        <div className="res-rows">
          {rest.map((c) => (
            <Pick
              key={c.optionId}
              card={c}
              quote={quotes?.[c.optionId]}
              state={stateOf(c)}
              onOpen={() => onOpen(c)}
              live={liveOf(c, false)}
              answer={live?.answers[c.optionId]}
              fresh={fresh === c.optionId}
              flash={flash === c.optionId}
              busy={live?.busy}
              pickRef={(el) => {
                if (el) rowEls.current.set(c.optionId, el);
                else rowEls.current.delete(c.optionId);
              }}
            />
          ))}
        </div>
      )}
      {live && ended && hero && (
        <div className="res-end">
          <p className="t-voice-sm ink3">That&apos;s everything that fits right now.</p>
          {endActions && endActions.length > 0 && (
            <div className="res-tweaks">
              {endActions.slice(0, 3).map((a) => (
                <button key={a.label} type="button" className="chip chip--btn" disabled={live.busy} onClick={() => live.onAction(a)}>
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
