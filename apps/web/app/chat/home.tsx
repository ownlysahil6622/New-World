"use client";
// 2030 home pieces: the orb control and the proactive moment. Round 11 (round11-light-spec §4.2): the art sits
// in a card on a light field and the words sit on paper; the assistant's question is in the serif.
// Spec: docs/design/2030-spec.md §3–4 (behaviour).
import { forwardRef, useImperativeHandle, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { Nudge } from "../../lib/api";
import type { Diet, FirstPlate, ReadyReorder, ReplyAction } from "@newworld/orders/types";
import { allergenWords, etaRange, rupees } from "../../lib/format";
import { CLAUSE_MAX, cardDiet, foodLine } from "./foodline";
import { FactLine } from "./results";
import { DietMark } from "./parts";
import { DishTile, familyFor } from "./tiles";
import { Orb } from "./orb";
import type { TalkMode } from "./voice";
import { AnswerWell, DishQuestions, type AnswerState } from "./answers";

/** Round 11: the quick questions and their answer well, under a moment's reason. */
export interface MomentAsk {
  answer?: AnswerState;
  busy: boolean;
  onAsk: (text: string) => void;
  onAnswerClose: () => void;
  onAction: (a: ReplyAction) => void;
}
function AskBlock({ ask }: { ask?: MomentAsk }) {
  if (!ask) return null;
  return (
    <div className="moment__ask">
      <DishQuestions busy={ask.busy || ask.answer?.state === "thinking"} current={ask.answer?.q} onAsk={ask.onAsk} />
      {ask.answer && <AnswerWell a={ask.answer} onAction={ask.onAction} onClose={ask.onAnswerClose} />}
    </div>
  );
}

export type VoiceUiState = "idle" | "listening" | "thinking" | "speaking";

export interface VoiceControlHandle {
  /** Mic level 0..1, written straight to CSS (no re-render per frame). */
  level(l: number): void;
}

const HOLD_MS = 350;

/** The orb in the dock: tap to talk (tap again to send), or hold and release. */
export const VoiceControl = forwardRef<
  VoiceControlHandle,
  {
    state: VoiceUiState;
    /** What the orb shows (e.g. thinking while a typed request is out); behaviour follows `state`. */
    look?: VoiceUiState;
    onStart: (mode: TalkMode) => void;
    onStop: () => void;
    onHold: () => void;
  }
>(function VoiceControl({ state, look, onStart, onStop, onHold }, ref) {
  const btn = useRef<HTMLButtonElement>(null);
  const press = useRef<{ at: number; started: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null);
  useImperativeHandle(ref, () => ({
    level(l) {
      btn.current?.style.setProperty("--level", l.toFixed(3));
    },
  }));

  function down(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (state === "listening") {
      // Tap while listening ends the turn.
      press.current = { at: Date.now(), started: false };
      onStop();
      return;
    }
    if (state === "thinking") return;
    onStart("tap");
    press.current = {
      at: Date.now(),
      started: true,
      // Held past HOLD_MS: it's hold-to-talk, release sends.
      timer: setTimeout(onHold, HOLD_MS),
    };
  }

  function up() {
    const p = press.current;
    press.current = null;
    if (!p) return;
    clearTimeout(p.timer);
    if (p.started && Date.now() - p.at >= HOLD_MS) onStop();
  }

  const label =
    state === "listening" ? "Stop listening and send" : state === "thinking" ? "Working on it" : "Talk to order. Tap, or hold and release";

  return (
    <button
      ref={btn}
      type="button"
      className="dock__orb"
      aria-label={label}
      aria-pressed={state === "listening"}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        if (e.repeat) return;
        if (state === "listening") onStop();
        else if (state !== "thinking") onStart("tap");
      }}
    >
      <Orb state={look ?? state} />
    </button>
  );
});

// ---------- Proactive moment ----------

export function ProactiveCard({
  nudge,
  busy,
  onYes,
  onSomethingElse,
  children,
}: {
  nudge: Nudge;
  busy: boolean;
  onYes: () => void;
  onSomethingElse: () => void;
  /** Under the moment: "Or, ask for" ideas. */
  children?: ReactNode;
}) {
  const main = nudge.lines[0];
  // The serving note ("(Serves 2)") is in the line under the question; the question stays short.
  const question = nudge.question.replace(/\s*\([^)]*\)/g, "");
  const diff = nudge.lastTotalPaise !== undefined ? nudge.grandTotalPaise - nudge.lastTotalPaise : 0;
  return (
    <>
      <article className="moment" aria-labelledby="hero-q">
        <div className="moment__art">
          {main && <DishTile name={main.name} family={familyFor(main.name, nudge.restaurant.cuisines)} diet={main.diet} restaurantName={nudge.restaurant.name} />}
        </div>
        <div className="moment__text">
          <p className="t-caption moment__where">
            {nudge.eyebrow} · {nudge.restaurant.area}
          </p>
          <h2 id="hero-q" className="t-display" data-long={question.length > 26 ? "" : undefined}>
            {question}
          </h2>
          <p className="moment__meta">
            {main && <DietMark diet={cardDiet(nudge.lines)!} />}
            <span>
              {nudge.lines.map((l) => `${l.name}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(" + ")} · {nudge.restaurant.name}
            </span>
          </p>
          <p className="moment__price">
            <b className="num">{rupees(nudge.grandTotalPaise)}</b> all-in · <span className="num">{etaRange(nudge.eta)}</span>
          </p>
          <p className="moment__why">{nudge.why}</p>
          {diff !== 0 && (
            <p className="moment__diff num">
              {rupees(Math.abs(diff))} {diff > 0 ? "more" : "less"} than last time
            </p>
          )}
          <div className="moment__actions">
            <button type="button" className="btn btn--primary" disabled={busy} onClick={onYes} aria-label={`Yes, show the order for ${rupees(nudge.grandTotalPaise)}. You'll check it before paying.`}>
              Yes
            </button>
            <button type="button" className="btn btn--secondary" disabled={busy} onClick={onSomethingElse}>
              Something else
            </button>
          </div>
        </div>
      </article>
      {children}
    </>
  );
}

/** First paint while the guess loads: the same shape, never a blank page. */
export function MomentSkeleton() {
  return (
    <div className="moment moment--skeleton" aria-busy="true" aria-label="Loading">
      <div className="moment__art" />
      <div className="moment__text">
        <i className="sk sk--eyebrow" />
        <i className="sk sk--title" />
        <i className="sk sk--line" />
      </div>
    </div>
  );
}

// ---------- Ready when you open (decision 0005) and the first plate (decision 0006), round 12 §4.2–4.3 ----------

/** What the catalogue knows about a dish, for the food line and ★ (descriptions, heat, portions are data). */
export interface DishFacts {
  description?: string;
  spiceLevel?: number;
  serves?: number;
  rating?: number;
  allergens?: string[];
}

/**
 * One dish moment, in the customer's order: diet mark · name (the answer, L1) · kitchen and destination ·
 * allergy line · food line · ₹ all-in · time · ★ · one reason · the quick questions.
 */
function MomentBody({
  id,
  title,
  diet,
  kitchen,
  area,
  onChangeArea,
  lines,
  facts,
  avoid,
  totalPaise,
  eta,
  reason,
  ask,
  top,
}: {
  id: string;
  title: string;
  diet?: Diet;
  kitchen: string;
  area?: string;
  onChangeArea?: () => void;
  lines: Array<{ dishId: string; qty: number }>;
  facts?: (dishId: string) => DishFacts | undefined;
  avoid?: string[];
  totalPaise: number;
  eta: { minMinutes: number; maxMinutes: number };
  reason?: string;
  ask?: MomentAsk;
  top?: ReactNode;
}) {
  const known = lines.map((l) => ({ ...facts?.(l.dishId), qty: l.qty }));
  const food = facts ? foodLine(known, CLAUSE_MAX.card) : "";
  const rating = known[0]?.rating;
  const hit = [...new Set(known.flatMap((k) => k.allergens ?? []).filter((a) => avoid?.includes(a)))];
  return (
    <div className="moment__text">
      {top}
      <h2 id={id} className="t-display moment__name" data-long={title.length > 22 ? "" : undefined}>
        {diet && <DietMark diet={diet} />}
        <span>{title}</span>
      </h2>
      <p className="t-caption moment__where">
        {kitchen}
        {area && (
          <>
            {" · "}to {area}
            {onChangeArea && (
              <button type="button" className="moment__change" onClick={onChangeArea} aria-label={`Delivering to ${area}. Change the area`}>
                Change
              </button>
            )}
          </>
        )}
      </p>
      {hit.length > 0 && <p className="allergy-line">Contains {allergenWords(hit)}</p>}
      {food && <p className="food-line moment__food">{food}</p>}
      <p className="moment__fact">
        <FactLine size="moment" total={totalPaise} eta={eta} rating={rating} />
      </p>
      {reason && <p className="moment__why">{reason}</p>}
      <AskBlock ask={ask} />
      {rating !== undefined && <p className="t-caption ink3 moment__sample">Ratings are sample data.</p>}
    </div>
  );
}

/**
 * Home opens on the order the customer keeps coming back to, already priced from a fresh quote.
 * Every number is from `ready.bill` / `ready.eta`; the words are the service's own (changed, loved, reason).
 * The pinned "Order again · ₹X" and "Something else" live in Chat's bottom bar.
 */
export function ReadyMoment({ ready, ask, area, onChangeArea, facts, avoid, children }: { ready: ReadyReorder; ask?: MomentAsk; area?: string; onChangeArea?: () => void; facts?: (dishId: string) => DishFacts | undefined; avoid?: string[]; children?: ReactNode }) {
  const main = ready.lines[0];
  const fallback = ready.kind === "closed_fallback";
  // The serving note ("(Serves 2)") is the food line's job now, so the name stays short.
  const name = ready.lines.map((l) => `${l.name.replace(/\s*\([^)]*\)/g, "")}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(" + ");
  return (
    <>
      <article className="moment moment--ready" aria-labelledby="ready-name" data-kind={ready.kind}>
        <div className="moment__art">
          {main && <DishTile name={main.name} family={familyFor(main.name, ready.restaurant.name)} diet={main.diet} restaurantName={ready.restaurant.name} />}
        </div>
        <MomentBody
          id="ready-name"
          title={name}
          diet={cardDiet(ready.lines)}
          kitchen={ready.restaurant.name}
          area={area}
          onChangeArea={onChangeArea}
          lines={ready.lines}
          facts={facts}
          avoid={avoid}
          totalPaise={ready.bill.grandTotalPaise}
          eta={ready.eta}
          // One difference line: what changed, else the loved note, else the history.
          reason={ready.changed ?? ready.lovedLine ?? ready.reason}
          ask={ask}
          top={
            fallback && ready.closed ? (
              <p className="moment__closed" role="note">
                {ready.closed.line}
              </p>
            ) : undefined
          }
        />
      </article>
      {children}
    </>
  );
}

/**
 * A brand-new customer's home: one dish for right now. Every number is from `first.bill` / `first.eta`;
 * the reason is the service's own facts line ("Fits veg · no peanuts").
 * "Yes, this one" and "Something else" are pinned in Chat's bottom bar.
 */
export function FirstPlateMoment({ first, area, onChangeArea, ask, facts, avoid }: { first: FirstPlate; area?: string; onChangeArea: () => void; ask?: MomentAsk; facts?: (dishId: string) => DishFacts | undefined; avoid?: string[] }) {
  const main = first.lines[0];
  const name = first.lines.map((l) => `${l.name.replace(/\s*\([^)]*\)/g, "")}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(" + ");
  // The price and the ETA are on the fact line (from the bill and the quote), so the reason shows the
  // other checked facts: "Fits veg · no peanuts". Same words as first.reason, never new ones.
  const why = first.facts
    .filter((f) => f.kind !== "price" && f.kind !== "eta" && f.kind !== "popular")
    .map((f) => f.text)
    .join(" · ");
  return (
    <article className="moment moment--ready moment--first" aria-labelledby="first-name">
      <div className="moment__art">
        {main && <DishTile name={main.name} family={familyFor(main.name, first.restaurant.name)} diet={main.diet} restaurantName={first.restaurant.name} />}
      </div>
      <MomentBody
        id="first-name"
        title={`${name}?`}
        diet={cardDiet(first.lines)}
        kitchen={first.restaurant.name}
        // The customer's own area only: the kitchen's area is not where we deliver.
        area={area}
        onChangeArea={onChangeArea}
        lines={first.lines}
        facts={facts}
        avoid={avoid}
        totalPaise={first.bill.grandTotalPaise}
        eta={first.eta}
        reason={why || undefined}
        ask={ask}
      />
    </article>
  );
}
