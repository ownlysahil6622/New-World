"use client";
// Round 11: quick answers to dish questions (decision 0007 §1, round11-light-spec §7) and the undo toast (§5).
// The words are always the agent's (built from dish data in code); the UI only places them next to the dish.
import { useEffect, useRef, useState } from "react";
import type { DishAnswer, ReplyAction } from "@newworld/orders/types";
import { Orb } from "./orb";
import { AllergyTag } from "./results";

/** One open answer well. `thinking` while the question is out. */
export type AnswerState =
  | { state: "thinking"; q: string }
  | { state: "done"; q: string; text: string; answer?: DishAnswer; actions?: ReplyAction[] }
  | { state: "error"; q: string };

/** The three quick questions (spec §2.4 / §7). Each sends a plain question the agent's templates know. */
export const QUICK_QUESTIONS = [
  { key: "spice", label: "Spicy?", short: "Spicy?", text: "Is it spicy?" },
  { key: "serves", label: "How much food?", short: "How much?", text: "How many people does it serve?" },
  { key: "what", label: "What's in it?", short: "What's in it?", text: "What's in it?" },
] as const;

/**
 * Does a typed or spoken line read like a question about a dish? Only decides where the answer goes;
 * the agent decides what it is (a request still gets cards).
 */
export function looksLikeQuestion(t: string): boolean {
  const s = t.trim().toLowerCase();
  if (!s) return false;
  if (/\?\s*$/.test(s)) return true;
  if (/^(and |but |so )?(is|are|does|do|can|will|would|how|what|what's|whats|which|has)\b/.test(s)) return true;
  return /\bkya\b|\b(kitna|kitne|kitni|kaisa|kaisi|kab tak|kitni der)\b|\b(hai|hota hai|hogi|hoga|hai na|toh nahi hai|to nahi)$/.test(s);
}

/** "Mild" / "No, mild" / "Yes" bolded: the direct answer leads (spec §7). */
function lead(text: string): [string, string] {
  const m = text.match(/^([^.:]{1,24}?)([.:])(\s|$)/);
  if (!m || m[1]!.split(/\s+/).length > 4) return ["", text];
  return [m[1]! + m[2]!, text.slice(m[1]!.length + 1)];
}

function sourceOf(a?: DishAnswer): string {
  if (!a) return "From what the kitchen has told us";
  if (a.kind === "rating") return "From sample ratings";
  if (a.kind === "price" || a.kind === "eta") return "From a fresh quote";
  if (a.kind === "allergen" || a.kind === "diet" || a.kind === "jain" || a.kind === "vegan") return "From the kitchen's allergen and diet marks";
  return "From the kitchen's menu";
}

export function DishQuestions({ short, busy, current, onAsk, onMic, micLabel }: { short?: boolean; busy?: boolean; current?: string; onAsk: (text: string) => void; onMic?: () => void; micLabel?: string }) {
  return (
    <div className="askchips" role="group" aria-label="Ask about this dish">
      {QUICK_QUESTIONS.map((q) => (
        <button key={q.key} type="button" className="chip chip--btn askchip" aria-pressed={current === q.text} disabled={busy} onClick={() => onAsk(q.text)}>
          {short ? q.short : q.label}
        </button>
      ))}
      {/* Round 12 §4.5: a 44 round mic chip replaces the full-width ask field. */}
      {onMic && (
        <button type="button" className="chip chip--btn askchip askchip--mic" disabled={busy} onClick={onMic} aria-label={micLabel ?? "Ask about this dish by voice"}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
          </svg>
        </button>
      )}
    </div>
  );
}

/** The answer's one follow-up: a tweak the agent offered ("Something spicier"), never Order (that is pinned). */
export function followUpOf(actions?: ReplyAction[]): ReplyAction | undefined {
  return actions?.find((x) => x.input && x.input.type !== "order_dish");
}

/**
 * The answer well (round 12 §4.7): orb + serif answer with the direct answer bold first, the source, then one
 * row: one follow-up tweak (if the agent has one) left, Close right. The asked chip above stays selected.
 */
export function AnswerWell({ a, onAction, onClose }: { a: AnswerState; onAction: (x: ReplyAction) => void; onClose: () => void }) {
  const allergy = a.state === "done" && a.answer?.kind === "allergen" && a.answer.verdict === "yes";
  const [b, rest] = a.state === "done" ? lead(a.text) : ["", ""];
  const next = a.state === "done" ? followUpOf(a.actions) : undefined;
  // The answer opens where the eye is: scrolled just clear of the pinned stack, never under it.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    ref.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [a.state]);
  return (
    <div ref={ref} className="answer" role="status" aria-live="polite">
      <div className="answer__say">
        <Orb size="mini" state={a.state === "thinking" ? "thinking" : "speaking"} />
        {a.state === "thinking" ? (
          <p className="answer__text answer__text--thinking shimmer">Checking the menu…</p>
        ) : a.state === "error" ? (
          <p className="answer__text">I couldn&apos;t check that just now. Try again.</p>
        ) : (
          <p className="answer__text" data-allergy={allergy || undefined}>
            {allergy && <AllergyTag />}
            {b && <b>{b}</b>}
            {rest}
          </p>
        )}
      </div>
      {a.state === "done" && <p className="answer__src">{sourceOf(a.answer)}</p>}
      {a.state !== "thinking" && (
        <div className="answer__actions">
          {next && (
            <button type="button" className="answer__act" onClick={() => onAction(next)}>
              {next.label}
            </button>
          )}
          <button type="button" className="answer__act answer__close" onClick={onClose}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The undo toast (spec §2, §5): floats above the pinned stack, 5 seconds, pauses while touched or focused.
 * Only the latest removal is undoable; a new one restarts the timer (keyed by the caller).
 */
export function UndoToast({ text, action = "Undo", onUndo, onDone }: { text: string; action?: string; onUndo: () => void; onDone: () => void }) {
  const [paused, setPaused] = useState(false);
  const left = useRef(5000);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (paused) return;
    const at = Date.now();
    const t = setTimeout(() => doneRef.current(), left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(800, left.current - (Date.now() - at));
    };
  }, [paused]);
  return (
    <div
      className="undo"
      role="status"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="undo__text">{text}</span>
      <button type="button" className="undo__btn" onClick={onUndo}>
        {action}
      </button>
    </div>
  );
}
