"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Allergen, Diet, Payment, SpiceLevel, TasteProfile } from "@newworld/orders/types";
import { rupees, SPICE_LABEL } from "../../lib/format";

function Close({ onClick, label = "Cancel" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className="link" style={{ width: "auto", padding: "0 12px" }} onClick={onClick}>
      {label}
    </button>
  );
}

/** Bottom sheet with focus moved in, Escape to close, focus returned on close. */
export function Sheet({
  title,
  onClose,
  banner,
  children,
  closeLabel,
}: {
  title: string;
  onClose: () => void;
  banner?: ReactNode;
  children: ReactNode;
  closeLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, []);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        {banner}
        <div className="sheet__head">
          <h2 className="sheet__title">{title}</h2>
          <Close onClick={onClose} label={closeLabel} />
        </div>
        <div className="sheet__body">{children}</div>
      </div>
    </div>
  );
}

// ---------- Simulated UPI ----------

const TestBanner = () => <p className="testbanner">TEST PAYMENT · no real money moves</p>;

type Step = "app" | "pin" | "processing";

export function UpiSheet({
  payment,
  onCancel,
  onResult,
}: {
  payment: Payment;
  onCancel: () => void;
  onResult: (outcome: "success" | "failure") => void;
}) {
  const [step, setStep] = useState<Step>("app");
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
    <Sheet title="Pay with UPI" onClose={step === "processing" ? () => {} : onCancel} banner={<TestBanner />}>
      <p className="upi__amount num">{rupees(payment.amountPaise)}</p>
      <p className="upi__payee">
        To {payment.payeeName}
        <br />
        {payment.payeeVpa}
      </p>
      {step === "app" && (
        <ul className="apps" aria-label="Choose a UPI app (simulated)">
          {["A", "B", "C"].map((x) => (
            <li key={x}>
              <button type="button" onClick={() => setStep("pin")}>
                <span className="appicon" aria-hidden="true">
                  {x}
                </span>
                UPI app {x}
              </button>
            </li>
          ))}
        </ul>
      )}
      {step === "pin" && (
        <div>
          <p className="pin__label" id="pin-label">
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
          <button type="button" className="link" onClick={() => finish("failure")}>
            Simulate a failed payment
          </button>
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

// ---------- Taste profile ----------

const DIETS: Array<[Diet, string]> = [
  ["veg", "Vegetarian"],
  ["egg", "Veg + egg"],
  ["non_veg", "Everything"],
];
const ALLERGENS: Array<[Allergen, string]> = [
  ["peanut", "Peanuts"],
  ["tree_nut", "Tree nuts"],
  ["dairy", "Dairy"],
  ["gluten", "Gluten"],
  ["egg", "Egg"],
  ["soy", "Soy"],
  ["sesame", "Sesame"],
  ["mustard", "Mustard"],
  ["fish", "Fish"],
  ["shellfish", "Shellfish"],
];

export function TasteSheet({
  profile,
  onClose,
  onSave,
}: {
  profile: TasteProfile;
  onClose: () => void;
  onSave: (p: Pick<TasteProfile, "diet" | "allergens" | "spiceLevel">) => Promise<void>;
}) {
  const [diet, setDiet] = useState<Diet>(profile.diet);
  const [allergens, setAllergens] = useState<Allergen[]>(profile.allergens);
  const [spice, setSpice] = useState<SpiceLevel>(profile.spiceLevel);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  return (
    <Sheet title="Your taste profile" onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError("");
          try {
            await onSave({ diet, allergens, spiceLevel: spice });
          } catch {
            setError("Couldn't save. Try again.");
            setSaving(false);
          }
        }}
      >
        <fieldset>
          <legend>What you eat</legend>
          <div className="opts">
            {DIETS.map(([v, label]) => (
              <label key={v} className="opt">
                <input type="radio" name="diet" value={v} checked={diet === v} onChange={() => setDiet(v)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Allergies (always filtered out)</legend>
          <div className="opts">
            {ALLERGENS.map(([v, label]) => (
              <label key={v} className="opt">
                <input
                  type="checkbox"
                  checked={allergens.includes(v)}
                  onChange={(e) =>
                    setAllergens((a) => (e.target.checked ? [...a, v] : a.filter((x) => x !== v)))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Usual spice</legend>
          <div className="opts">
            {([0, 1, 2, 3, 4] as SpiceLevel[]).map((s) => (
              <label key={s} className="opt">
                <input type="radio" name="spice" checked={spice === s} onChange={() => setSpice(s)} />
                <span>{SPICE_LABEL[s]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && (
          <p className="over" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
      </form>
    </Sheet>
  );
}

export function HelpSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Help" onClose={onClose} closeLabel="Close">
      <div className="help">
        <p>Tell me what you feel like, for example &ldquo;dinner for two under ₹800, medium spicy&rdquo;.</p>
        <p>I show two options with every fee included. Nothing is ordered or paid until you tap.</p>
        <p>
          This is a prototype. Restaurants, riders and the business name are placeholders, and payments are simulated:
          no real money moves.
        </p>
      </div>
    </Sheet>
  );
}
