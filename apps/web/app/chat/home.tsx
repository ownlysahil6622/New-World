"use client";
// 2030 home pieces: the orb control in the dock and the proactive moment (full-bleed dish).
// Spec: docs/design/2030-spec.md §3–4 (behaviour), 2030-visual-direction.md §8–9 (look).
import { forwardRef, useImperativeHandle, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { Nudge } from "../../lib/api";
import type { FirstPlate, ReadyReorder } from "@newworld/orders/types";
import { etaRange, rupees } from "../../lib/format";
import { DietMark } from "./parts";
import { DishTile, familyFor } from "./tiles";
import { Orb } from "./orb";
import type { TalkMode } from "./voice";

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
          <p className="t-eyebrow moment__eyebrow">
            {nudge.eyebrow} · {nudge.restaurant.area}
          </p>
          <h2 id="hero-q" className="t-display" data-long={question.length > 26 ? "" : undefined}>
            {question}
          </h2>
          <p className="moment__meta">
            {main && <DietMark diet={main.diet} />}
            <span>
              {nudge.lines.map((l) => `${l.name}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(" + ")} · {nudge.restaurant.name}
            </span>
          </p>
          <p className="moment__price">
            <b className="num">{rupees(nudge.grandTotalPaise)}</b> all-in · <span className="num">{etaRange(nudge.eta)}</span> · {nudge.why}
          </p>
          {diff !== 0 && (
            <p className="moment__diff num">
              {rupees(Math.abs(diff))} {diff > 0 ? "more" : "less"} than last time
            </p>
          )}
          <div className="moment__actions">
            <button type="button" className="btn btn--light" disabled={busy} onClick={onYes} aria-label={`Yes, show the order for ${rupees(nudge.grandTotalPaise)}. You'll check it before paying.`}>
              Yes
            </button>
            <button type="button" className="btn btn--glass-dark" disabled={busy} onClick={onSomethingElse}>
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

// ---------- Ready when you open (decision 0005, feature 1) ----------

/**
 * Home opens on the order the customer keeps coming back to, already priced from a fresh quote.
 * Every number is from `ready.bill` / `ready.eta`; the words are the service's own (reason, changed).
 * The pinned "Order again · ₹X" and "Something else" live in Chat's bottom bar.
 */
export function ReadyMoment({ ready, children }: { ready: ReadyReorder; children?: ReactNode }) {
  const main = ready.lines[0];
  const fallback = ready.kind === "closed_fallback";
  // The serving note ("(Serves 2)") moves to the line under the name, so the name stays short.
  const name = ready.lines.map((l) => `${l.name.replace(/\s*\([^)]*\)/g, "")}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(" + ");
  const serves = ready.lines.map((l) => l.name.match(/\((serves \d+)\)/i)?.[1]).find(Boolean);
  return (
    <>
      <article className="moment moment--ready" aria-labelledby="ready-name" data-kind={ready.kind}>
        <div className="moment__art">
          {main && <DishTile name={main.name} family={familyFor(main.name, ready.restaurant.name)} diet={main.diet} restaurantName={ready.restaurant.name} />}
        </div>
        <div className="moment__text">
          {fallback && ready.closed ? (
            <p className="moment__closed" role="note">
              {ready.closed.line}
            </p>
          ) : (
            <p className="t-eyebrow moment__eyebrow">
              Ready when you are · {ready.restaurant.area}
            </p>
          )}
          <h2 id="ready-name" className="t-display" data-long={name.length > 22 ? "" : undefined}>
            {name}
          </h2>
          <p className="moment__meta">
            {main && <DietMark diet={main.diet} />}
            <span>
              {ready.restaurant.name}
              {serves ? ` · ${serves.charAt(0).toUpperCase()}${serves.slice(1)}` : ""}
            </span>
          </p>
          <p className="moment__price">
            <b className="num">{rupees(ready.bill.grandTotalPaise)}</b> all-in · <span className="num">{etaRange(ready.eta)}</span>
          </p>
          <p className="moment__why">{ready.lovedLine ?? ready.reason}</p>
          {ready.changed && <p className="moment__diff num">{ready.changed}</p>}
        </div>
      </article>
      {children}
    </>
  );
}

// ---------- Your first plate, already picked (decision 0006, feature 2) ----------

/**
 * A brand-new customer's home: one dish for right now. Every number is from `first.bill` / `first.eta`;
 * the reason is the service's own facts line, and any popularity line keeps its "(sample data)" label.
 * "Yes, this one" and "Something else" are pinned in Chat's bottom bar.
 */
export function FirstPlateMoment({ first, area, onChangeArea }: { first: FirstPlate; area?: string; onChangeArea: () => void }) {
  const main = first.lines[0];
  const name = first.lines.map((l) => `${l.name.replace(/\s*\([^)]*\)/g, "")}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(" + ");
  const popular = first.facts.find((f) => f.kind === "popular");
  // The price and the ETA are on the line above (from the bill and the quote), so the reason shows the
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
      <div className="moment__text">
        <p className="t-eyebrow moment__eyebrow">Your first plate · picked for now</p>
        <h2 id="first-name" className="t-display" data-long={name.length > 22 ? "" : undefined}>
          {name}
        </h2>
        <p className="moment__meta">
          {main && <DietMark diet={main.diet} />}
          <span>{first.restaurant.name}</span>
        </p>
        <p className="moment__price">
          <b className="num">{rupees(first.bill.grandTotalPaise)}</b> all-in · <span className="num">{etaRange(first.eta)}</span>
        </p>
        {why && <p className="moment__why">{why}</p>}
        {popular && <p className="moment__diff">{popular.text}</p>}
        {/* The customer's own area only: the kitchen's area is not where we deliver. */}
        {area && (
          <p className="moment__to">
            <span>To: {area}</span>
            <span aria-hidden="true">&nbsp;·&nbsp;</span>
            <button type="button" className="moment__change" onClick={onChangeArea} aria-label={`Delivering to ${area}. Change the area`}>
              Change
            </button>
          </p>
        )}
      </div>
    </article>
  );
}
