"use client";
// Round 9 (decision 0006): the pieces a first-time customer meets after the one question.
// "I took: …" with Edit, the tweak chip words, and the first bill's three checked lines.
// Every word that states a fact comes from the service (took.text, firstBill.*); this file only lays it out.
import { useState } from "react";
import type { DietChoice, FirstBillLines, SpiceLevel, TookLine, Tweak } from "@newworld/orders/types";
import { rupees } from "../../lib/format";
import { Sheet } from "./sheets";

/** Round 21: what the bill says when no allergy was given. True whether the customer said "none" or nothing. */
export const NO_ALLERGY_NOTE = "No allergies mentioned. Tell me if you have one.";

export const TWEAK_WORDS: Record<Tweak, string> = {
  cheaper: "Cheaper",
  milder: "Milder",
  lighter: "Lighter",
  different_cuisine: "Other cuisine",
};
/** "I took: veg · under ₹500 · mild · for 2" with Edit. The text is the agent's, shown as is. */
export function TookRow({ took, busy, onEdit }: { took: TookLine; busy: boolean; onEdit: () => void }) {
  return (
    <p className="took">
      <span className="took__text">{took.text}</span>
      <button type="button" className="btn btn--sm btn--quiet took__edit" disabled={busy} onClick={onEdit} aria-label={`${took.text}. Edit`}>
        Edit
      </button>
    </p>
  );
}

const DIET_LABEL: Record<DietChoice, string> = { non_veg: "Everything", egg: "Eggetarian", veg: "Veg", jain: "Jain", vegan: "Vegan" };
/** The profile's diet or stricter, never looser (build plan 0006 §6). */
const STRICTER: Record<DietChoice, DietChoice[]> = {
  non_veg: ["non_veg", "egg", "veg", "jain", "vegan"],
  egg: ["egg", "veg", "jain", "vegan"],
  veg: ["veg", "jain", "vegan"],
  jain: ["jain"],
  vegan: ["vegan"],
};
const BUDGETS = [20000, 30000, 50000, 80000];
const SPICES: Array<[SpiceLevel, string]> = [
  [1, "Mild"],
  [2, "Medium"],
  [3, "Hot"],
];

/**
 * Edit what "I took": four fields, then Done re-runs the request with them. Nothing is saved here.
 * Round 13 §3: opened from the thread anchor it is "What we're looking for", with a Dish field first and
 * Start fresh in the footer (Cancel moves to the sheet's close).
 */
export function TookSheet({
  took,
  profileDiet,
  onDone,
  onClose,
  dish,
  onFresh,
}: {
  took: TookLine;
  profileDiet: DietChoice;
  onDone: (fields: TookLine["fields"] & { dish?: string }) => void;
  onClose: () => void;
  /** Round 13: the thread's dish ("biryani"); the Dish field shows when this is set (even to ""). */
  dish?: string;
  onFresh?: () => void;
}) {
  const [f, setF] = useState<TookLine["fields"]>({ ...took.fields });
  const [d, setD] = useState(dish ?? "");
  const thread = dish !== undefined;
  const diets = STRICTER[profileDiet];
  const budgets = f.budgetPaise && !BUDGETS.includes(f.budgetPaise) ? [...BUDGETS, f.budgetPaise].sort((a, b) => a - b) : BUDGETS;
  const spice = f.spice === undefined ? undefined : f.spice <= 1 ? 1 : f.spice >= 3 ? 3 : 2;
  const people = f.people ?? 1;
  return (
    <Sheet
      title={thread ? "What we're looking for" : "What I took"}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--solid" onClick={() => onDone(thread ? { ...f, dish: d } : f)}>
            Done
          </button>
          {thread && onFresh ? (
            <button type="button" className="btn--text ink2" onClick={onFresh}>
              Start fresh
            </button>
          ) : (
            <button type="button" className="btn--text" onClick={onClose}>
              Cancel
            </button>
          )}
        </>
      }
    >
      <p className="t-caption ink3">For this order. Any allergy you&apos;ve told me always applies.</p>
      {thread && (
        <div className="setup__q">
          <label className="t-headline" htmlFor="thread-dish">
            Dish
          </label>
          <div className="field-clear">
            <input id="thread-dish" className="well" type="text" value={d} placeholder="Anything" onChange={(e) => setD(e.target.value)} autoComplete="off" />
            {d && (
              <button type="button" className="field-clear__x" aria-label="Clear the dish" onClick={() => setD("")}>
                <span aria-hidden="true">✕</span>
              </button>
            )}
          </div>
        </div>
      )}
      <fieldset className="setup__q">
        <legend className="t-headline">Diet</legend>
        <div className="opts opts--diet">
          {diets.map((d) => (
            <label key={d} className="choice">
              <input type="radio" name="took-diet" checked={(f.diet ?? profileDiet) === d} onChange={() => setF({ ...f, diet: d })} />
              <span>{DIET_LABEL[d]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="setup__q">
        <legend className="t-headline">Budget, in total</legend>
        <div className="opts">
          {budgets.map((b) => (
            <label key={b} className="choice">
              <input type="radio" name="took-budget" checked={f.budgetPaise === b} onChange={() => setF({ ...f, budgetPaise: b })} />
              <span className="num">{rupees(b)}</span>
            </label>
          ))}
          <label className="choice">
            <input type="radio" name="took-budget" checked={f.budgetPaise === undefined} onChange={() => setF({ ...f, budgetPaise: undefined })} />
            <span>No limit</span>
          </label>
        </div>
      </fieldset>
      <fieldset className="setup__q">
        <legend id="took-spice" className="t-headline">
          Spice
        </legend>
        <div className="seg" role="radiogroup" aria-labelledby="took-spice">
          {SPICES.map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={spice === v} onClick={() => setF({ ...f, spice: v })}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="setup__q">
        <legend className="t-headline">People</legend>
        <div className="took__people">
          <button type="button" className="btn btn--sm btn--glass" aria-label="One fewer person" disabled={people <= 1} onClick={() => setF({ ...f, people: people - 1 })}>
            −
          </button>
          <b className="num" aria-live="polite">
            {people === 1 ? "Just me" : `For ${people}`}
          </b>
          <button type="button" className="btn btn--sm btn--glass" aria-label="One more person" disabled={people >= 8} onClick={() => setF({ ...f, people: people + 1 })}>
            +
          </button>
        </div>
      </fieldset>
    </Sheet>
  );
}

/** The first bill only: three plain lines, each a fact the service checked. Shown verbatim. */
/** The service's line when the profile has no allergies (services/orders FIRST_BILL_NOTHING). */
const NOTHING_SAID = /^You told us: nothing to avoid$/;

export function FirstBill({ lines }: { lines: FirstBillLines }) {
  // Round 21: nobody is asked up front any more, so "You told us: nothing to avoid" may not be true. With no
  // allergy given, no ticked allergy line (a tick would claim a check): a quiet, true note instead.
  const none = NOTHING_SAID.test(lines.allergies);
  const checked = (none ? [lines.allIn, lines.promise] : [lines.allergies, lines.allIn, lines.promise]).map((x) => x.replace(/\s*✓\s*$/, ""));
  return (
    <>
      <ul className="firstbill" aria-label="Checked for your first order">
        {/* The tick is drawn once: the service's "✓" at the end of a line is not repeated. */}
        {checked.map((t) => (
          <li key={t}>
            <svg className="res-tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 8.5l3 3L13 4.5" />
            </svg>
            <span>{t}</span>
          </li>
        ))}
      </ul>
      {none && <p className="t-caption ink3 firstbill__none">{NO_ALLERGY_NOTE}</p>}
    </>
  );
}
