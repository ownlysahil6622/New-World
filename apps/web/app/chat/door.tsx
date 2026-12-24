"use client";
// The door moment (decision 0005, feature 2). Replaces "How was it?": a calm full screen when the food
// arrives, three pinned answers, no stars and no forms. "Something's wrong" is the round 4 one-tap credit.
// Each answer becomes a note under You → "What I've learned", which the customer can delete.
import { useEffect, useRef, useState } from "react";
import type { Diet, Order } from "@newworld/orders/types";
import { ApiFailure } from "../../lib/api";
import { rupees } from "../../lib/format";
import { track } from "../../lib/track";
import { useDialog } from "./a11y";
import { ActionBar } from "./orb";
import { Spinner } from "./parts";
import { ReportIssue } from "./report";
import { DishTile, familyFor } from "./tiles";
import { REASONS, metric, minutesEarlyOf, type DoorAnswer, type DoorAnswerResponse, type NotForMeReason } from "./round8";
import type { IssueKind, ReportResult } from "./support";

/** "6 min early", "4 min late", "right on time"; nothing when the service did not say. */
export function punctuality(o: Order): string | null {
  const n = minutesEarlyOf(o);
  if (n === undefined || !Number.isFinite(n)) return null;
  if (n === 0) return "right on time";
  const m = Math.abs(Math.round(n));
  return `${m} min ${n > 0 ? "early" : "late"}`;
}

type Step = "ask" | "reasons" | "report" | "sending" | "done";

export function DoorMoment({
  order,
  diet,
  creditedPaise,
  onAnswer,
  onReport,
  onQuote,
  onOrderAgain,
  onClose,
}: {
  order: Order;
  /** The main dish's diet (from the catalogue), so the art never draws meat on a veg dish. */
  diet?: Diet;
  creditedPaise?: number;
  onAnswer: (answer: DoorAnswer) => Promise<DoorAnswerResponse>;
  onReport: (orderId: string, kind: IssueKind, note?: string) => Promise<ReportResult>;
  /** A fresh all-in total for the same lines (bill.grandTotalPaise), for "Order again · ₹X". */
  onQuote: () => Promise<number>;
  /** Opens the bill for the same lines. Paying is still the Pay tap. */
  onOrderAgain: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  const [step, setStep] = useState<Step>("ask");
  const [answer, setAnswer] = useState<DoorAnswer | null>(null);
  const [reason, setReason] = useState<NotForMeReason | undefined>(undefined);
  const [saved, setSaved] = useState(false);
  const [credit, setCredit] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [again, setAgain] = useState<number | null | "loading">(null);

  // The main dish: the biggest line on the bill (lines come in menu order, so a coffee can be first).
  const byWeight = [...order.lines].sort((a, b) => b.lineTotalPaise - a.lineTotalPaise);
  const main = byWeight[0];
  const when = punctuality(order);
  const dishes = byWeight.map((l) => `${l.name}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(" + ");

  // "Order again" carries a fresh price: quoted once the answer is in (never a stale number).
  const wantsAgain = step === "done" && answer?.kind !== "not_for_me";
  useEffect(() => {
    if (!wantsAgain || again !== null) return;
    setAgain("loading");
    onQuote().then(
      (p) => setAgain(p),
      () => setAgain(null),
    );
  }, [wantsAgain, again, onQuote]);

  async function send(a: DoorAnswer) {
    setAnswer(a);
    setStep("sending");
    setError("");
    track({ type: "tap", name: "door_answer", detail: a.kind === "not_for_me" && a.reason ? `${a.kind} ${a.reason}` : a.kind });
    try {
      const r = await onAnswer(a);
      metric({ type: "door_answer", kind: a.kind, reason: a.kind === "not_for_me" ? a.reason : undefined });
      setSaved(!!r.note);
      setStep("done");
    } catch (e) {
      const code = e instanceof ApiFailure ? (e.code as string) : "";
      if (code === "already_reported") {
        // Answered from another screen already: nothing to save twice.
        setStep("done");
        return;
      }
      setError("Couldn't save that. Try again.");
      setStep(a.kind === "not_for_me" ? "reasons" : "ask");
    }
  }

  const title =
    step === "done"
      ? answer?.kind === "loved"
        ? "Glad you loved it."
        : answer?.kind === "not_for_me"
          ? "Thanks for telling me."
          : credit !== null
            ? `${rupees(credit)} credit added.`
            : "Sorry about that."
      : `Delivered${when ? ` · ${when}` : ""}`;

  const sub =
    step === "done"
      ? answer?.kind === "loved"
        ? "It's one tap next time."
        : answer?.kind === "not_for_me"
          ? "I won't suggest it again."
          : credit !== null
            ? "It comes off your next order by itself."
            : ""
      : `${order.restaurantName} · ${dishes}`;

  return (
    <div className="door" role="dialog" aria-modal="true" aria-labelledby="door-title" ref={ref} tabIndex={-1}>
      <div className="door__hero">
      <div className="moment__art door__art" aria-hidden="true">
        {main && <DishTile name={main.name} family={familyFor(main.name, order.restaurantName)} diet={diet} restaurantName={order.restaurantName} />}
      </div>
      <button type="button" className="btn btn--sm btn--glass-dark door__close" onClick={onClose} aria-label="Close. You can answer later from the order.">
        {step === "done" ? "Close" : "Later"}
      </button>
      <div className="door__text">
        <p className="t-eyebrow door__eyebrow">
          <span className="ordercard__tick" aria-hidden="true">
            ✓
          </span>
          {step === "done" ? "Delivered" : "At your door"}
        </p>
        <h2 id="door-title" className="t-display door__title num" aria-live="polite">
          {title}
        </h2>
        {sub && <p className="door__sub">{sub}</p>}
        {step === "done" && saved && <p className="t-caption door__saved">Saved to what I&apos;ve learned</p>}
        {step !== "done" && step !== "reasons" && <p className="t-headline door__q">How was it?</p>}
        {step === "reasons" && <p className="t-headline door__q">What was off? (optional)</p>}
        {error && (
          <p className="note note--warn" role="alert">
            {error}
          </p>
        )}
      </div>
      </div>

      <ActionBar className="door__bar">
        {step === "ask" || step === "sending" ? (
          <>
            <button type="button" className="btn btn--solid" disabled={step === "sending"} onClick={() => send({ kind: "loved" })}>
              {step === "sending" && answer?.kind === "loved" ? <Spinner /> : null}
              Loved it
            </button>
            <button
              type="button"
              className="btn btn--glass"
              disabled={step === "sending"}
              onClick={() => {
                setError("");
                setStep("reasons");
                track({ type: "tap", name: "door_not_for_me" });
              }}
            >
              Not for me
            </button>
            <button
              type="button"
              className="btn--text door__wrong"
              disabled={step === "sending"}
              onClick={() => {
                setError("");
                setStep("report");
                track({ type: "tap", name: "door_something_wrong" });
              }}
            >
              Something&apos;s wrong
            </button>
          </>
        ) : step === "reasons" ? (
          <>
            <div className="door__reasons" role="group" aria-label="What was off (optional)">
              {REASONS.map(([k, label]) => (
                <button key={k} type="button" className="pick pick--sm" aria-pressed={reason === k} onClick={() => setReason((r) => (r === k ? undefined : k))}>
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn--solid" onClick={() => send({ kind: "not_for_me", reason })}>
              Done
            </button>
            <button type="button" className="btn--text" onClick={() => (setReason(undefined), setStep("ask"))}>
              Back
            </button>
          </>
        ) : step === "report" ? (
          <ReportIssue
            orderId={order.id}
            creditedPaise={creditedPaise}
            onReport={onReport}
            bare
            onClosed={(c) => {
              if (c === null) return setStep("ask");
              setCredit(c);
              void send({ kind: "something_wrong" });
            }}
          />
        ) : wantsAgain ? (
          <>
            <button
              type="button"
              className="btn btn--solid"
              disabled={again === "loading" || again === null}
              onClick={() => {
                track({ type: "tap", name: "door_order_again" });
                onOrderAgain();
              }}
              aria-label={typeof again === "number" ? `Order again, ${rupees(again)} all-in. You'll see the bill before paying.` : "Order again"}
            >
              {again === "loading" ? (
                <>
                  <Spinner /> Getting the price…
                </>
              ) : typeof again === "number" ? (
                <>
                  Order again<span className="pickbar__sep" aria-hidden="true"> · </span>
                  <span className="num">{rupees(again)}</span>
                </>
              ) : (
                "Can't reorder this right now"
              )}
            </button>
            <button type="button" className="btn--text" onClick={onClose}>
              Done
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--solid" onClick={onClose}>
            Done
          </button>
        )}
      </ActionBar>
    </div>
  );
}
