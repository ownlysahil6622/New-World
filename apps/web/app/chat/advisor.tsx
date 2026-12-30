"use client";
// Round 16: the advisor. It asks one small thing, recommends one dish and says why in words you can check,
// lets you order right where you are looking, and keeps listening until you tell it to stop.
// Spec: docs/design/round16-advisor-spec.md · Contract: docs/decisions/0013-advisor.md
// Rules: every number and every reason comes from the reply (no reasons: no reasons block, never invented);
// Order opens the bill, only Pay pays.
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { Customer, OptionCard, ReadyReorder, Reason } from "@newworld/orders/types";
import { etaRange, rupees } from "../../lib/format";
import { DishTile, familyFor } from "./foodtile";
import { DietMark, Spinner, type CardQuote } from "./parts";
import { AllergyLine, BlockedNote, allergyLineOf, etaOf, nameOf, softChecks, totalOf, type DismissVia } from "./results";
import { CLAUSE_MAX, cardDiet, coverLine, foodLine } from "./foodline";
import { groupOf } from "./round8";
import { AnswerWell, type AnswerState } from "./answers";
import { useSwipeDismiss } from "./swipe";
import { MicIcon } from "./composer";
import { Orb, TypeIcon } from "./orb";
import { keepQuestion } from "./threecards";

// ---------- Copy ----------

export const MOOD_QUESTION = "What are you in the mood to eat?";

export interface Mood {
  label: string;
  text: string;
}

/** §1.4: five moods (six with the usual), words a person would say. The agent's `ask.options` win when sent. */
export function moodsFor(customer: Customer | null, ready: ReadyReorder | null): Mood[] {
  const tp = customer?.tasteProfile;
  const list: Mood[] = [];
  if (ready) list.push({ label: `The usual · ${rupees(ready.bill.grandTotalPaise)}`, text: "The usual" });
  list.push({ label: "Something light", text: "Something light" });
  list.push({ label: "Comfort food", text: "Comfort food" });
  list.push({ label: "Spicy", text: "Something spicy" });
  list.push({ label: "Quick, under 25 min", text: "Something quick, under 25 min" });
  // Diet-aware: a vegan profile never sees a chip it cannot meet (most treats here are dairy).
  if (!tp?.vegan) list.push({ label: "A treat", text: "A treat" });
  return list.slice(0, 6);
}

const COUNT_COPY = /^\s*(?:\d+|one|two|three|four|five|six|seven)\s+(?:fit|fits|picks?|options?|good ones|dishes)\b|\boptions? on screen\b|^\s*(?:here are|found|showing)\s+\d+/i;

/**
 * §2.2: the assistant line names the pick and the one reason that matters, never a count. An agent that sends
 * `pick` wrote it that way (two sentences at most); an older reply's count line becomes "Try the X from Y."
 */
export function advisorLine(text: string, hero: OptionCard | undefined, fromPick: boolean): string {
  // "Frankie Roll Co.." : a name that ends in a full stop never gets a second one.
  const t = unsampled(text).replace(/(?<!\.)\.\.(?=\s|$)/g, ".");
  const two = (s: string) => (s.match(/^(?:.*?[.!?](?:\s|$)){1,2}/)?.[0] ?? s).trim();
  // Round 30: "Top pick: X. Also Y and Z. Want one of these, or something else?" keeps its closing question.
  if (t && fromPick && !COUNT_COPY.test(t)) return keepQuestion(t, two(t));
  if (!hero) return two(t);
  const first = t.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() ?? t;
  // Review r20 (0009 #8): "List down 5 burgers with ratings" is answered with the sorted list and its ratings
  // ("Here are 5 burgers, highest rated first: ... 4.7, ..."). That count is the answer asked for: keep it.
  if (/^\s*here are \d+ [^:.]{1,60}\bfirst:/i.test(first)) return first;
  if (t && !COUNT_COPY.test(first) && !/^(?:only one thing fits|two good fits|here's exactly what you asked for)/i.test(first)) return first;
  return `Try the ${nameOf(hero)} from ${hero.restaurant.name.replace(/\.$/, "")}.`;
}

/**
 * The reasons a card shows. The agent's own, strongest first, with a near-miss always among the first three
 * (decision 0004). An older reply with none: only a real near-miss check, so it is never hidden.
 */
export function reasonsOf(card: OptionCard, max: number): Reason[] {
  const own = card.reasons ?? [];
  if (own.length) {
    const top = own.slice(0, max);
    const near = own.find((r) => r.near || r.kind === "near");
    if (near && !top.includes(near) && max >= 2) top[Math.min(max, top.length) - 1] = near;
    return top;
  }
  const miss = softChecks(card).find((k) => !k.ok);
  return miss ? [{ kind: "near", claim: miss.label, evidence: "", near: true }] : [];
}

/** The row's one reason: the top reason's claim, or a real near-miss, or the agent's own checkable reason. */
function rowReasonOf(card: OptionCard): { text: string; near?: boolean } | undefined {
  const r = reasonsOf(card, 3);
  const near = r.find((x) => x.near || x.kind === "near");
  if (near) return { text: unsampled(near.claim), near: true };
  if (r[0]) return { text: unsampled(r[0].claim) };
  return card.match?.reason ? { text: unsampled(card.match.reason) } : undefined;
}

/** "Checked against your profile: no fish" from the card's own diet and allergy checks. */
function checkLineOf(card: OptionCard): string | null {
  const ok = (card.match?.checks ?? []).filter((k) => (k.kind === "diet" || k.kind === "allergy") && k.ok).map((k) => k.label.replace(/^No /, "no ").replace(/^(Veg|Vegan|Jain|Egg)/, (w) => w.toLowerCase()));
  return ok.length ? `Checked against your profile: ${ok.join(", ")}` : null;
}

/**
 * Round 18: one quiet footnote under each answer says "Ratings are sample data", so a reason or a line never
 * says it again ("4.4 from 1,200 (sample)" reads "4.4 from 1,200").
 */
export function unsampled(text: string): string {
  return text
    .replace(/\s*\((?:on )?sample(?: data| ratings?)?\)/gi, "")
    .replace(/,?\s*on sample data\b/gi, "")
    .replace(/\s+sample rating\b/gi, " rating")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// ---------- Marks ----------

function Tick() {
  return (
    <svg className="adv-tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8.5l3 3L13 4.5" />
    </svg>
  );
}
function PauseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1.2" />
      <rect x="14" y="5" width="4" height="14" rx="1.2" />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L8.5 4.64A1 1 0 0 0 7 5.5z" />
    </svg>
  );
}

// ---------- §1 Cold start ----------

export function MoodStart({
  greeting,
  moods,
  question = MOOD_QUESTION,
  picked,
  busy,
  onMood,
  onMic,
  listening,
  invite,
  children,
}: {
  greeting: string;
  moods: Mood[];
  question?: string;
  /** The chip tapped while its answer loads: it fills, the others dim, "Looking near you…" shows. */
  picked?: string;
  busy: boolean;
  onMood: (m: Mood) => void;
  /** Absent when this browser has no voice (the composer's note says so). */
  onMic?: () => void;
  listening?: boolean;
  /** Round 18: nothing said or tapped yet: the mic breathes, inviting a tap (static ring under reduced motion). */
  invite?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section className="mood" aria-labelledby="mood-q">
      <p className="mood__hello">{greeting}</p>
      <h1 id="mood-q" className="t-display mood__q">
        {question}
      </h1>
      <div className="mood__chips" role="group" aria-labelledby="mood-q" aria-label="Moods">
        {moods.map((m) => (
          <button
            key={m.label}
            type="button"
            className="mood__chip"
            aria-pressed={picked === m.label || undefined}
            data-dim={(picked && picked !== m.label) || undefined}
            disabled={busy}
            onClick={() => onMood(m)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {picked && busy && (
        <p className="mood__looking shimmer" role="status">
          Looking near you…
        </p>
      )}
      {onMic && (
        <div className="mood__mic" data-invite={(invite && !listening && !busy) || undefined}>
          <button type="button" className="mood__micbtn" aria-label="Talk to New World" aria-pressed={listening || undefined} disabled={busy && !listening} onClick={onMic}>
            <MicIcon />
          </button>
          <span className="mood__miccap" aria-hidden="true">
            {listening ? "Listening…" : "Tap and talk"}
          </span>
        </div>
      )}
      {children}
    </section>
  );
}

// ---------- §2–§6 The advisor answer ----------

export interface AdvisorLive {
  busy: boolean;
  offline: boolean;
  onOrder: (card: OptionCard) => void;
  onDismiss: (card: OptionCard, via: DismissVia) => void;
  onPromote: (card: OptionCard) => void;
  onDetails: (card: OptionCard) => void;
  onAnswerClose: (card: OptionCard) => void;
  onAction: Parameters<typeof AnswerWell>[0]["onAction"];
  answers: Record<string, AnswerState | undefined>;
}

function OrderButton({ card, total, small, chosen, disabled, onOrder }: { card: OptionCard; total: number; small?: boolean; chosen?: boolean; disabled?: boolean; onOrder: () => void }) {
  return (
    <button
      type="button"
      className={small ? "adv-order adv-order--small" : "adv-order"}
      disabled={disabled}
      onClick={onOrder}
      aria-label={`Order ${nameOf(card)} from ${card.restaurant.name}, ${rupees(total)} in total. You'll see the bill before paying.`}
    >
      {chosen ? (
        <>
          <Spinner /> Bill…
        </>
      ) : (
        "Order"
      )}
    </button>
  );
}

function ReasonsList({ reasons, full, id }: { reasons: Reason[]; full?: boolean; id?: string }) {
  if (!reasons.length) return null;
  return (
    <ul id={id} className="adv-reasons" data-full={full || undefined} aria-label="Why we picked it">
      {reasons.map((r) => (
        <li key={`${r.kind}:${r.claim}`} data-near={r.near || r.kind === "near" || undefined}>
          <Tick />
          <b>{unsampled(r.claim)}</b>
          {r.evidence && unsampled(r.evidence) && <span>{unsampled(r.evidence)}</span>}
        </li>
      ))}
    </ul>
  );
}

export function HeroCard({
  card,
  quote,
  live,
  chosen,
  dimmed,
  soldOut,
  whyOpen,
  answer,
  avoid,
  blocked,
  fresh,
  offered,
  onOpen,
}: {
  /** Round 24 (0019): the card the closing question offers ("Would you like to order the X, or shall I suggest something else?"): the pink pick state. */
  offered?: boolean;
  card: OptionCard;
  quote?: CardQuote;
  live?: AdvisorLive;
  chosen?: boolean;
  dimmed?: boolean;
  soldOut?: boolean;
  /** "Why this?": up to 5 reasons with full evidence, plus the check line and "All checks". */
  whyOpen?: boolean;
  answer?: AnswerState;
  avoid?: string[];
  /** Round 23: the customer's rules now rule this card out: dimmed, no Order, no "Not this" swipe. */
  blocked?: { kind: "allergy" | "diet"; label: string } | null;
  /** Bumped when another card takes the hero slot (200 ms cross-fade). */
  fresh?: string;
  /** Round 18: tap anywhere on the card: the dish sheet. */
  onOpen?: () => void;
}) {
  const first = card.dishes[0];
  const mark = cardDiet(card.dishes);
  const name = nameOf(card);
  const total = totalOf(card, quote);
  const eta = etaOf(card, quote);
  const group = groupOf(card);
  const rating = group ? undefined : card.social?.rating;
  const food = foodLine(card.dishes, CLAUSE_MAX.card);
  // A blocked card says it once, where Order was; the allergy line above would repeat it.
  const allergy = blocked ? null : allergyLineOf(card.dishes, avoid);
  const cover = group ? coverLine(group) : null;
  const reasons = reasonsOf(card, whyOpen ? 5 : 2);
  const check = whyOpen ? checkLineOf(card) : null;
  const nameId = `hero-${card.optionId}`;
  const canAct = !!live && !chosen && !soldOut && !blocked;
  const swipe = useSwipeDismiss(() => live?.onDismiss(card, "swipe"), canAct);
  return (
    <div ref={swipe.root as React.RefObject<HTMLDivElement>} className="adv-slot" data-option={card.optionId} data-swipe={canAct || undefined} {...swipe.handlers}>
      {canAct && (
        <div className="adv-slot__field" aria-hidden="true">
          <span>✕ Not this</span>
        </div>
      )}
      <article ref={swipe.body} key={fresh} className="adv-hero" aria-labelledby={nameId} data-offered={offered || undefined} data-dimmed={dimmed || undefined} data-soldout={soldOut || undefined} data-blocked={blocked ? blocked.kind : undefined}>
        {/* Round 18: the whole card opens the dish sheet (details, all-in price, Order now). Controls sit above it. */}
        {onOpen && <button type="button" className="adv-hero__open" onClick={onOpen} aria-label={`${name} from ${card.restaurant.name}: details, price and order`} aria-haspopup="dialog" />}
        <div className="adv-hero__top">
          <span className="adv-hero__art">
            {first && (
              <DishTile
                name={first.name}
                family={familyFor(first.name, card.headline)}
                diet={first.diet}
                id={first.dishId}
                photo={first.photo}
                size="small"
              />
            )}
          </span>
          <div className="adv-hero__head">
            <div className="adv-hero__eyebrow">
              <p className="adv-hero__kitchen">{card.restaurant.name}</p>
              {canAct && (
                <button type="button" className="adv-notthis" onClick={() => live!.onDismiss(card, "tap")} aria-label={`Not this: ${name}`}>
                  <span aria-hidden="true">✕</span> Not this
                </button>
              )}
            </div>
            <h3 id={nameId} className="adv-hero__name" tabIndex={-1}>
              {mark && <DietMark diet={mark} />}
              <span>{name}</span>
            </h3>
            {food && <p className="adv-hero__food">{food}</p>}
          </div>
        </div>
        {allergy && <AllergyLine text={allergy} className="adv-hero__note" />}
        {cover && <p className="food-line res-cover adv-hero__note">{cover}</p>}
        {(reasons.length > 0 || check) && (
          <div className="adv-hero__why">
            <ReasonsList reasons={reasons} full={whyOpen} />
            {check && (
              <p className="adv-check">
                {check}.{" "}
                {live && (
                  <button type="button" className="btn--text btn--inline adv-above" onClick={() => live.onDetails(card)}>
                    All checks
                  </button>
                )}
              </p>
            )}
          </div>
        )}
        <div className="adv-hero__buy">
          <p className="adv-hero__fact num">
            <b>{quote?.state === "loading" ? "…" : rupees(total)}</b>
            <span>
              {group ? `for ${group.size} · ` : ""}in total · {etaRange(eta)}
              {rating !== undefined && <> · ★ {rating.toFixed(1)}</>}
            </span>
          </p>
          {soldOut ? (
            <span className="t-caption ink3">Sold out just now</span>
          ) : blocked ? (
            <BlockedNote block={blocked} />
          ) : (
            live && <OrderButton card={card} total={total} chosen={chosen} disabled={live.busy || live.offline || !!chosen || dimmed || quote?.state === "loading" || quote?.state === "error"} onOrder={() => live.onOrder(card)} />
          )}
        </div>
        {answer && live && (
          <div className="adv-hero__answer">
            <AnswerWell a={answer} onAction={live.onAction} onClose={() => live.onAnswerClose(card)} />
          </div>
        )}
      </article>
    </div>
  );
}

export function RunnerRow({ card, quote, live, chosen, dimmed, soldOut, avoid, blocked, answer, offered, onOpen }: { offered?: boolean; card: OptionCard; quote?: CardQuote; live?: AdvisorLive; chosen?: boolean; dimmed?: boolean; soldOut?: boolean; avoid?: string[]; blocked?: { kind: "allergy" | "diet"; label: string } | null; answer?: AnswerState; onOpen?: () => void }) {
  const first = card.dishes[0];
  const mark = cardDiet(card.dishes);
  const name = nameOf(card);
  const total = totalOf(card, quote);
  const eta = etaOf(card, quote);
  const group = groupOf(card);
  const rating = group ? undefined : card.social?.rating;
  const allergy = blocked ? null : allergyLineOf(card.dishes, avoid);
  // Round 36 (0032 #6): six on screen, so a row is compact: dish, restaurant, then total · minutes · rating. Its reason
  // shows only when it is a near miss ("₹20 over your budget"); safety notes always show.
  const reason = rowReasonOf(card);
  const near = reason?.near ? reason : undefined;
  return (
    <article className="adv-row" data-option={card.optionId} data-offered={offered || undefined} data-dimmed={dimmed || undefined} data-soldout={soldOut || undefined} data-blocked={blocked ? blocked.kind : undefined}>
      {onOpen && <button type="button" className="adv-row__open" onClick={onOpen} aria-label={`${name} from ${card.restaurant.name}: details, price and order`} aria-haspopup="dialog" />}
      <span className="adv-row__art">{first && <DishTile name={first.name} id={first.dishId} family={familyFor(first.name, card.headline)} diet={first.diet} photo={first.photo} size="small" />}</span>
      <span className="adv-row__mid">
        <span className="adv-row__name" tabIndex={-1}>
          {mark && <DietMark diet={mark} />}
          <span>{name}</span>
        </span>
        <span className="adv-row__place">{card.restaurant.name.replace(/\.$/, "")}</span>
        {soldOut ? (
          <span className="adv-row__why ink3">Just sold out</span>
        ) : blocked ? (
          // Round 23: in a row the reason takes the why line (the name keeps its width); Order is gone.
          <BlockedNote block={blocked} className="adv-row__why blocked-note--row" />
        ) : allergy ? (
          <AllergyLine as="span" text={allergy} className="adv-row__why" />
        ) : (
          near && (
            <span className="adv-row__why" data-near>
              {near.text}
            </span>
          )
        )}
        <span className="adv-row__fact num">
          {rupees(total)}
          {group ? ` for ${group.size}` : ""} · {etaRange(eta)}
          {rating !== undefined && <> · ★ {rating.toFixed(1)}</>}
        </span>
      </span>
      {live && !soldOut && !blocked && <OrderButton small card={card} total={total} chosen={chosen} disabled={live.busy || live.offline || !!chosen || dimmed || quote?.state === "loading"} onOrder={() => live.onOrder(card)} />}
      {answer && live && (
        <div className="adv-row__answer">
          <AnswerWell a={answer} onAction={live.onAction} onClose={() => live.onAnswerClose(card)} />
        </div>
      )}
    </article>
  );
}

/** The assistant line over an answer: serif, focusable so a new answer is announced from the top. */
export function AdvisorLine({ text }: { text: string }) {
  return (
    <div className="adv-line">
      <Orb size="mini" state="speaking" />
      <p className="adv-line__text t-voice" tabIndex={-1}>
        {text}
      </p>
    </div>
  );
}

// ---------- §7 Voice conversation mode ----------

export type BarState = "listening" | "thinking" | "speaking" | "paused";

export function VoiceBar({
  state,
  heard,
  interim,
  line,
  onOrb,
  onPause,
  onType,
  pending,
}: {
  state: BarState;
  /** Final words heard so far (ink). */
  heard?: string;
  /** Interim words (ink-3). */
  interim?: string;
  /** What it is saying (speaking), or the paused line. */
  line?: string;
  onOrb: () => void;
  onPause: () => void;
  onType: () => void;
  /** "I'm not sure I heard that right": Send / Try again above the bar. */
  pending?: { text: string; note: string; send: string; onSend: () => void; onRetry: () => void };
}) {
  const paused = state === "paused";
  // Round 34 (decision 0031 #24): while Genie speaks, the whole bar is one tap target that interrupts.
  const speaking = state === "speaking" && !pending;
  const word = state === "listening" ? "Listening" : state === "thinking" ? "Thinking" : speaking ? "Tap to interrupt" : state === "speaking" ? "Speaking" : "Paused";
  const orbLabel = state === "listening" ? "Done talking: send what I heard" : state === "speaking" ? "Interrupt and talk" : state === "paused" ? "Resume listening" : "Working on it";
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === " " && e.target === e.currentTarget) {
      e.preventDefault();
      onPause();
    }
  };
  return (
    <div className="vbar-wrap">
      {pending && (
        <div className="vbar__pending" role="status">
          <button type="button" className="btn btn--solid vbar__small" onClick={pending.onSend}>
            {pending.send}
          </button>
          <button type="button" className="btn btn--secondary vbar__small" onClick={pending.onRetry}>
            Try again
          </button>
        </div>
      )}
      <div
        className="vbar"
        role="region"
        aria-label="Voice conversation. Space pauses or resumes, Escape pauses."
        tabIndex={0}
        onKeyDown={onKey}
        data-state={state}
        onClick={
          speaking
            ? (e) => {
                // Pause and Type keep their own jobs; the orb already interrupts.
                if ((e.target as Element).closest(".vbar__pause, .vbar__type, .vbar__orb")) return;
                onOrb();
              }
            : undefined
        }
      >
        <button type="button" className="vbar__orb" onClick={onOrb} disabled={state === "thinking"} aria-label={orbLabel}>
          <Orb size="dock" state={paused ? "paused" : state} />
        </button>
        <div className="vbar__mid">
          <p className="vbar__word" role="status" aria-live="polite">
            {pending ? "Check this" : word}
          </p>
          <p className="vbar__line" data-tail={(state === "listening" && !!(heard || interim)) || state === "thinking" || undefined} aria-hidden={state === "listening" || undefined}>
            <bdi>
              {pending ? (
                <>
                  <span className="vbar__heard">{pending.text}</span> <span className="ink3">· {pending.note}</span>
                </>
              ) : state === "listening" ? (
                heard || interim ? (
                  <>
                    <span className="vbar__heard">{heard}</span>
                    {interim && <span className="ink3"> {interim}</span>}
                  </>
                ) : (
                  <span className="ink3">Say what you feel like…</span>
                )
              ) : state === "thinking" ? (
                <span className="vbar__heard">{heard}</span>
              ) : (
                line
              )}
            </bdi>
          </p>
        </div>
        <button type="button" className="vbar__pause" aria-pressed={paused} onClick={onPause}>
          {paused ? <PlayIcon /> : <PauseIcon />}
          {paused ? "Resume" : "Pause"}
        </button>
        <button type="button" className="vbar__type" onClick={onType} aria-label="Type instead (leaves voice)">
          <TypeIcon />
        </button>
      </div>
    </div>
  );
}

/** Focus a new answer's line (or another target) once it has rendered. */
export function useFocusOnce(selector: string | null, done: () => void) {
  const doneRef = useRef(done);
  doneRef.current = done;
  useEffect(() => {
    if (!selector) return;
    const raf = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(selector);
      // Someone typing keeps their cursor: the next message must land in the box (Steve's live test).
      // The answer is still announced through the log's live region.
      const typing = document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;
      if (el && !typing) el.focus({ preventScroll: true });
      doneRef.current();
    });
    return () => cancelAnimationFrame(raf);
  });
}
