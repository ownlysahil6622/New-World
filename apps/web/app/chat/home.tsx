"use client";
// 2030 home pieces: the orb control and the dish facts the bill reads. Round 16: the opening screen is the cold
// start in advisor.tsx (question, mood chips, mic); no dish is pushed before the customer says anything.
import { forwardRef, useImperativeHandle, useRef, type PointerEvent as ReactPointerEvent } from "react";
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

// ---------- Round 16: the full-screen moments (proactive, ready, first plate) are gone; the cold start asks ----------

/** What the catalogue knows about a dish, for the food line and ★ (descriptions, heat, portions are data). */
export interface DishFacts {
  description?: string;
  spiceLevel?: number;
  serves?: number;
  rating?: number;
  allergens?: string[];
}
