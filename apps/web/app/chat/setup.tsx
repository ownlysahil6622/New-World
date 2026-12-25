"use client";
// "Your profile" under You: diet, allergies, spice, budget. Round 21 (Sahil): there is no first-run question any
// more; a new visitor lands on the greeting, and diet and allergies come from the conversation or this sheet.
// They are what the app filters on, so they are told, never guessed (decision 0006).
import { useEffect, useState } from "react";
import type { Allergen, SpiceLevel, TasteProfile } from "@newworld/orders/types";
import { profileApi, type DemoCustomer, type DietChoice, type ProfileInput } from "../../lib/api";
import type { SetupResponse } from "../../lib/profile";
import { allergenWords, rupees } from "../../lib/format";
import { Sheet } from "./sheets";

export const DIET_CHOICES: Array<[DietChoice, string]> = [
  ["veg", "Veg"],
  ["non_veg", "Non-veg"],
  ["egg", "Egg"],
  ["jain", "Jain"],
  ["vegan", "Vegan"],
];
export const DIET_WORDS: Record<DietChoice, string> = {
  veg: "Vegetarian",
  non_veg: "Eats everything",
  egg: "Veg and egg",
  jain: "Jain",
  vegan: "Vegan",
};
const ALLERGEN_CHOICES: Array<[Allergen, string]> = [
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
const SPICE_CHOICES: Array<[SpiceLevel, string]> = [
  [1, "Mild"],
  [2, "Medium"],
  [3, "Hot"],
];
const BUDGETS = [200, 300, 500, 800];

export function dietChoiceOf(tp: TasteProfile): DietChoice {
  if (tp.jain) return "jain";
  if (tp.vegan) return "vegan";
  return tp.diet;
}

let setupCache: SetupResponse | null = null;
export function useSetupInfo(): { info: SetupResponse | null; failed: boolean } {
  const [info, setInfo] = useState<SetupResponse | null>(setupCache);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (setupCache) return;
    profileApi.setup().then(
      (r) => {
        setupCache = r;
        setInfo(r);
      },
      () => setFailed(true),
    );
  }, []);
  return { info, failed };
}

/** Draft answers: allergies stay undefined until the customer picks "None" or at least one. */
/** `area` is carried through untouched: Koramangala only (decision 0012), so it is never asked. */
type Draft = { name: string; diet?: DietChoice; allergens?: Allergen[]; spice: SpiceLevel; area?: string; budget?: number | null };

function draftFrom(p?: ProfileInput): Draft {
  return { name: p?.name ?? "", diet: p?.diet, allergens: p?.allergens, spice: p?.spiceLevel ?? 2, area: p?.area, budget: p?.budgetRupees };
}
function inputFrom(d: Draft): ProfileInput {
  return {
    name: d.name.trim() || undefined,
    diet: d.diet,
    // Only an answer the customer gave: never "no allergies" by default (decision 0006).
    ...(d.allergens && { allergens: d.allergens }),
    spiceLevel: d.spice,
    area: d.area,
    ...((typeof d.budget === "number" || d.budget === null) && { budgetRupees: d.budget }),
  };
}

// ---------- The questions (shared by both layouts) ----------

function DietQ({ d, set }: { d: Draft; set: (d: Draft) => void }) {
  return (
    <fieldset className="setup__q">
      <legend className="t-headline">What do you eat?</legend>
      <div className="opts">
        {DIET_CHOICES.map(([v, label]) => (
          <label key={v} className="choice">
            <input type="radio" name="diet" value={v} checked={d.diet === v} onChange={() => set({ ...d, diet: v })} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {(d.diet === "jain" || d.diet === "vegan") && (
        <p className="t-caption ink3 setup__note">
          {d.diet === "jain" ? "Only dishes the kitchen marks as Jain." : "Veg dishes with no dairy and no egg."}
        </p>
      )}
    </fieldset>
  );
}

function AllergyQ({ d, set }: { d: Draft; set: (d: Draft) => void }) {
  const list = d.allergens;
  return (
    <fieldset className="setup__q">
      <legend className="t-headline">Anything you can&apos;t eat?</legend>
      <p className="t-caption ink3 setup__note">Always left out. I never learn or guess this.</p>
      <div className="opts opts--picks">
        <label className="choice">
          <input type="checkbox" checked={list !== undefined && list.length === 0} onChange={() => set({ ...d, allergens: [] })} />
          <span>None</span>
        </label>
        {ALLERGEN_CHOICES.map(([v, label]) => (
          <label key={v} className="choice">
            <input
              type="checkbox"
              checked={!!list?.includes(v)}
              onChange={(e) => set({ ...d, allergens: e.target.checked ? [...(list ?? []), v] : (list ?? []).filter((x) => x !== v) })}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SpiceQ({ d, set }: { d: Draft; set: (d: Draft) => void }) {
  return (
    <fieldset className="setup__q">
      <legend id="spice-q" className="t-headline">How spicy?</legend>
      <div className="seg" role="radiogroup" aria-labelledby="spice-q">
        {SPICE_CHOICES.map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={d.spice === v} onClick={() => set({ ...d, spice: v })}>
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function BudgetQ({ d, set }: { d: Draft; set: (d: Draft) => void }) {
  return (
    <fieldset className="setup__q">
      <legend className="t-headline">Budget per person (optional)</legend>
      <div className="opts">
        {BUDGETS.map((b) => (
          <label key={b} className="choice">
            <input type="radio" name="budget" checked={d.budget === b} onChange={() => set({ ...d, budget: b })} />
            <span className="num">Up to {rupees(b * 100)}</span>
          </label>
        ))}
        <label className="choice">
          <input type="radio" name="budget" checked={d.budget === null || d.budget === undefined} onChange={() => set({ ...d, budget: null })} />
          <span>No limit</span>
        </label>
      </div>
    </fieldset>
  );
}

function NameQ({ d, set }: { d: Draft; set: (d: Draft) => void }) {
  return (
    <div className="setup__q">
      <label htmlFor="setup-name" className="t-headline setup__label">
        What should I call you? <span className="t-caption ink3">(optional)</span>
      </label>
      <input id="setup-name" className="well" autoComplete="given-name" maxLength={40} placeholder="Your first name" value={d.name} onChange={(e) => set({ ...d, name: e.target.value })} />
    </div>
  );
}

export function DemoList({ info, onPick, current }: { info: SetupResponse | null; onPick: (d: DemoCustomer) => void; current?: string }) {
  if (!info) return <p className="t-caption ink3">Loading…</p>;
  return (
    <ul className="demos">
      {info.demos.map((m) => (
        <li key={m.id}>
          <button type="button" className="demo" aria-pressed={current === m.id} onClick={() => onPick(m)}>
            <strong>{m.name}</strong>
            <span className="t-caption ink3">
              {DIET_WORDS[m.diet]} · {m.area}
              {m.allergens.length ? ` · no ${allergenWords(m.allergens)}` : ""}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// ---------- Under You: the same answers in one sheet ----------

export function ProfileSheet({
  initial,
  onSave,
  onClose,
}: {
  initial: ProfileInput;
  onSave: (input: ProfileInput) => Promise<void>;
  onClose: () => void;
}) {
  const [d, set] = useState<Draft>(draftFrom(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Sheet
      title="Your profile"
      onClose={onClose}
      footer={
        <>
          <button type="submit" form="profile-form" className="btn btn--solid" disabled={busy || !d.diet}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" className="btn--text" onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      <form
        id="profile-form"
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSave(inputFrom(d));
          } catch {
            setError("Couldn't save. Try again.");
            setBusy(false);
          }
        }}
      >
        <p className="t-caption ink3">I use this to filter honestly. Diet and allergies are always applied, never learned.</p>
        <NameQ d={d} set={set} />
        <DietQ d={d} set={set} />
        <AllergyQ d={d} set={set} />
        <SpiceQ d={d} set={set} />
        <BudgetQ d={d} set={set} />
        {error && (
          <p className="note note--warn" role="alert">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}
