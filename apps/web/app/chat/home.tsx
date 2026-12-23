"use client";
// 2030 home pieces: the voice control and the proactive card. Spec: docs/design/2030-spec.md §3–4.
import { forwardRef, useImperativeHandle, useRef, type PointerEvent as ReactPointerEvent } from "react";
import type { Nudge } from "../../lib/api";
import { etaRange, rupees } from "../../lib/format";
import { DietMark } from "./parts";
import { DishTile, familyFor } from "./tiles";
import { LANG_LABEL, type Lang, type TalkMode } from "./voice";

export type VoiceUiState = "idle" | "listening" | "thinking" | "speaking";

export interface VoiceControlHandle {
  /** Mic level 0..1, written straight to CSS (no re-render per frame). */
  level(l: number): void;
}

const HOLD_MS = 350;

export const VoiceControl = forwardRef<
  VoiceControlHandle,
  {
    state: VoiceUiState;
    lang: Lang;
    /** The language pill shows only once listening has started (review r3 fix 2). */
    showLang?: boolean;
    onLang: () => void;
    onStart: (mode: TalkMode) => void;
    onStop: () => void;
    onHold: () => void;
    onTypeInstead: () => void;
  }
>(function VoiceControl({ state, lang, showLang, onLang, onStart, onStop, onHold, onTypeInstead }, ref) {
  const rings = useRef<HTMLSpanElement>(null);
  const press = useRef<{ at: number; started: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null);
  useImperativeHandle(ref, () => ({
    level(l) {
      rings.current?.style.setProperty("--level", l.toFixed(3));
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
    <div className="voice" data-state={state}>
      <div className="voice__row">
        {showLang ? (
          <button type="button" className="voice__lang" onClick={onLang} aria-label={`Language: ${lang === "auto" ? "automatic" : lang === "en" ? "English" : "Hindi"}. Tap to change.`}>
            {LANG_LABEL[lang]}
          </button>
        ) : (
          <span className="voice__spacer" aria-hidden="true" />
        )}
        <button
          type="button"
          className="voice__disc"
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
          <span className="voice__rings" ref={rings} aria-hidden="true">
            <i />
            <i />
          </span>
          <svg className="voice__arc" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="48.5" pathLength="100" />
          </svg>
          {state === "speaking" ? (
            <span className="voice__bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <svg className="voice__glyph" viewBox="0 0 32 32" aria-hidden="true">
              <rect x="11" y="3" width="10" height="17" rx="5" fill="currentColor" />
              <path d="M6.5 15.5a9.5 9.5 0 0019 0M16 25v4" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" />
            </svg>
          )}
        </button>
        <span className="voice__spacer" aria-hidden="true" />
      </div>
      <button type="button" className="link voice__type" onClick={onTypeInstead}>
        Type instead
      </button>
    </div>
  );
});

// ---------- Proactive card ----------

export function ProactiveCard({
  nudge,
  busy,
  onYes,
  onSomethingElse,
}: {
  nudge: Nudge;
  busy: boolean;
  onYes: () => void;
  onSomethingElse: () => void;
}) {
  const main = nudge.lines[0];
  const diff = nudge.lastTotalPaise !== undefined ? nudge.grandTotalPaise - nudge.lastTotalPaise : 0;
  return (
    <article className="hero card" aria-labelledby="hero-q">
      <p className="caption hero__eyebrow">{nudge.eyebrow}</p>
      <h2 id="hero-q" className="hero__q">
        {nudge.question}
      </h2>
      {main && (
        <DishTile
          name={main.name}
          family={familyFor(main.name, nudge.restaurant.cuisines)}
          veg={main.diet === "veg"}
          restaurantName={nudge.restaurant.name}
        />
      )}
      <p className="hero__where">
        {nudge.restaurant.name} · {nudge.restaurant.area}
      </p>
      <ul className="hero__line">
        {nudge.lines.map((l) => (
          <li key={l.dishId}>
            <DietMark diet={l.diet} />
            <span>
              {l.name} <span className="num">×{l.qty}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="why">{nudge.why}</p>
      <div className="hero__total">
        <p className="total__amount num">
          {rupees(nudge.grandTotalPaise)} total · {etaRange(nudge.eta)}
        </p>
        <p className="total__incl">incl. delivery, packaging, taxes</p>
        {diff !== 0 && (
          <p className="caption">
            {rupees(Math.abs(diff))} {diff > 0 ? "more" : "less"} than last time
          </p>
        )}
      </div>
      <button type="button" className="btn btn--hero" disabled={busy} onClick={onYes} aria-label={`Yes, show the order for ${rupees(nudge.grandTotalPaise)}. You'll check it before paying.`}>
        Yes
      </button>
      <button type="button" className="link" disabled={busy} onClick={onSomethingElse}>
        Something else
      </button>
    </article>
  );
}
