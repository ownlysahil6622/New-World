"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDialog } from "./a11y";
import type { Payment } from "@newworld/orders/types";
import { rupees } from "../../lib/format";
import { ActionBar } from "./orb";
import { upiStartStep } from "./act";

/**
 * Bottom sheet: focus moved in and kept inside, Escape to close, focus returned on close.
 * Rendered into <body> so no ancestor (blur, transform) can trap its fixed position.
 * The primary action lives in `footer`, a bar that never scrolls (§6). Without one, the bar is
 * a single button with `closeLabel`.
 */
export function Sheet({
  title,
  onClose,
  banner,
  children,
  closeLabel = "Close",
  footer,
  hideTitle,
}: {
  title: string;
  onClose: () => void;
  banner?: ReactNode;
  children: ReactNode;
  closeLabel?: string;
  footer?: ReactNode;
  hideTitle?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  return createPortal(
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <span className="grabber" aria-hidden="true" />
        <div className="sheet__scroll">
          {banner}
          {!hideTitle && <h2 className="t-title sheet__title">{title}</h2>}
          {children}
        </div>
        <ActionBar inSheet>
          {footer ?? (
            <button type="button" className="btn btn--solid" onClick={onClose}>
              {closeLabel}
            </button>
          )}
        </ActionBar>
      </div>
    </div>,
    document.body,
  );
}

// ---------- Simulated UPI ----------

type Step = "app" | "pin" | "processing";

export function UpiSheet({
  payment,
  app: said,
  onCancel,
  onResult,
  voice,
}: {
  /** Round 20: the conversation strip, paused at the PIN step (decision 0014). */
  voice?: ReactNode;
  payment: Payment;
  /** Round 19 (decision 0014): the app the customer named ("pay with app A"). The sheet opens at the PIN step. */
  app?: "A" | "B" | "C";
  onCancel: () => void;
  onResult: (outcome: "success" | "failure") => void;
}) {
  const [app, setApp] = useState<"A" | "B" | "C" | undefined>(said);
  const [step, setStep] = useState<Step>(upiStartStep(said));
  // The 4 digits live only in this component's state. Never stored, never sent.
  const [digits, setDigits] = useState("");

  function finish(outcome: "success" | "failure") {
    setStep("processing");
    setDigits("");
    setTimeout(() => onResult(outcome), 1500);
  }

  function press(d: string) {
    if (step !== "pin") return;
    const next = (digits + d).slice(0, 4);
    setDigits(next);
    if (next.length === 4) finish("success");
  }

  useEffect(() => {
    if (step !== "pin") return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      if (e.key === "Backspace") setDigits((s) => s.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <Sheet
      title="Pay with UPI"
      hideTitle
      onClose={step === "processing" ? () => {} : onCancel}
      banner={<span className="testpay">Test payment · no real money moves</span>}
      footer={
        <>
          <button type="button" className="btn btn--glass" disabled={step === "processing"} onClick={onCancel}>
            Cancel
          </button>
          {step === "pin" && (
            <button type="button" className="btn--text" onClick={() => finish("failure")}>
              Simulate a failed payment
            </button>
          )}
        </>
      }
    >
      {voice}
      <p className="t-eyebrow ink3 upi__eyebrow">Pay with UPI (simulated)</p>
      <p className="t-hero num upi__amount">{rupees(payment.amountPaise)}</p>
      <p className="t-label ink2 upi__payee">
        To {payment.payeeName}
        <br />
        <span className="t-caption ink3">{payment.payeeVpa}</span>
      </p>
      {step === "app" && (
        <ul className="upi__apps" aria-label="Choose a UPI app (simulated)">
          {["A", "B", "C"].map((x) => (
            <li key={x}>
              <button
                type="button"
                onClick={() => {
                  setApp(x as "A" | "B" | "C");
                  setStep("pin");
                }}
              >
                <span className="upi__icon" aria-hidden="true">
                  {x}
                </span>
                UPI app {x}
              </button>
            </li>
          ))}
        </ul>
      )}
      {step === "pin" && (
        <div className="pin" data-app={app}>
          {app && (
            <p className="t-caption ink3 upi__chosen">
              UPI app {app} ·{" "}
              <button type="button" className="btn--text btn--inline" onClick={() => (setDigits(""), setStep("app"))}>
                Change
              </button>
            </p>
          )}
          <p className="t-label" id="pin-label">
            Enter any 4 digits (simulated)
          </p>
          <div className="pin__boxes" role="status" aria-labelledby="pin-label" aria-live="polite">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} data-filled={i < digits.length}>
                {i < digits.length ? "•" : ""}
              </span>
            ))}
            <span className="sr-only">{digits.length} of 4 entered</span>
          </div>
          <div className="keypad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button key={d} type="button" onClick={() => press(d)}>
                {d}
              </button>
            ))}
            <button type="button" aria-label="Delete" onClick={() => setDigits((s) => s.slice(0, -1))}>
              ⌫
            </button>
            <button type="button" onClick={() => press("0")}>
              0
            </button>
            <span />
          </div>
        </div>
      )}
      {step === "processing" && (
        <div className="processing" role="status">
          <span className="spinner spinner--lg" aria-hidden="true" />
          Confirming payment…
        </div>
      )}
    </Sheet>
  );
}

export function HelpSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Help" onClose={onClose} closeLabel="Done">
      <div className="prose">
        <p>Tap the orb and say what you feel like, for example &ldquo;dinner for two under ₹800, medium spicy&rdquo;. Hindi and Hinglish work too. Or tap Type.</p>
        <p>The mic is on only while the orb is listening. No audio is stored.</p>
        <p>I show my best pick and a short ranked list, each with every fee included. Tap one to see what I checked; sort by cheapest, fastest or top rated. Saying &ldquo;yes&rdquo; never pays: payment is always your tap.</p>
        <p>Food pictures are illustrations until we have real photos of that exact dish.</p>
        <p>
          This is a prototype. Restaurants, riders and the business name are placeholders, and payments are simulated:
          no real money moves.
        </p>
      </div>
    </Sheet>
  );
}
