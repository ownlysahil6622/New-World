"use client";
// First-run setup (three quick screens, skippable) and the same answers as one sheet under You.
// Diet, allergies and area are what the app filters on, so they are asked, never guessed.
import { useEffect, useState } from "react";
import type { Allergen, SpiceLevel, TasteProfile } from "@newworld/orders/types";
import { profileApi, type DemoCustomer, type DietChoice, type ProfileInput } from "../../lib/api";
import type { SetupResponse } from "../../lib/profile";
import { allergenWords, rupees } from "../../lib/format";
import { Sheet } from "./sheets";
import { ActionBar } from "./orb";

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
type Draft = { name: string; diet?: DietChoice; allergens?: Allergen[]; spice: SpiceLevel; area?: string; budget?: number | null };

function draftFrom(p?: ProfileInput): Draft {
  return { name: p?.name ?? "", diet: p?.diet, allergens: p?.allergens, spice: p?.spiceLevel ?? 2, area: p?.area, budget: p?.budgetRupees };
}
function inputFrom(d: Draft): ProfileInput {
  return {
    name: d.name.trim() || undefined,
    diet: d.diet,
    allergens: d.allergens ?? [],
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

function AreaQ({ d, set, info }: { d: Draft; set: (d: Draft) => void; info: SetupResponse | null }) {
  return (
    <fieldset className="setup__q">
      <legend className="t-headline">Where should we deliver?</legend>
      <p className="t-caption ink3 setup__note">Areas in Bengaluru our kitchens cover.</p>
      {info ? (
        <div className="opts opts--wide">
          {info.areas.map((a) => (
            <label key={a.area} className="choice">
              <input type="radio" name="area" value={a.area} checked={d.area === a.area} onChange={() => set({ ...d, area: a.area })} />
              <span>{a.area}</span>
            </label>
          ))}
        </div>
      ) : (
        <p className="t-caption ink3">Loading areas…</p>
      )}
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

// ---------- First run: three quick screens ----------

export function FirstRunSetup({
  onDone,
  onDemo,
}: {
  onDone: (input: ProfileInput) => Promise<void>;
  onDemo: (demo: DemoCustomer) => void;
}) {
  const { info, failed } = useSetupInfo();
  const [step, setStep] = useState<0 | 1 | 2 | "demo">(0);
  const [d, set] = useState<Draft>(draftFrom());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const canNext = step === 0 ? !!d.diet : step === 1 ? d.allergens !== undefined : step === 2 ? !!d.area : false;

  async function finish() {
    setBusy(true);
    setError("");
    try {
      await onDone(inputFrom(d));
    } catch {
      setError("Couldn't save that. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="setup" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <div className="setup__scroll">
        <p className="t-caption ink3 setup__brand">New World Foods (placeholder)</p>
        {step === "demo" ? (
          <>
            <h2 id="setup-title" className="t-display setup__title">
              Look around as a demo customer
            </h2>
            <p className="t-body ink2 setup__lead">They have a past and a usual already. You can make it yours any time under You.</p>
            <DemoList info={info} onPick={onDemo} />
          </>
        ) : (
          <>
            <p className="t-eyebrow ink3 setup__step" aria-live="polite">
              {step + 1} of 3 · Takes 20 seconds
            </p>
            {step === 0 && (
              <>
                <h2 id="setup-title" className="t-display setup__title">
                  Let&apos;s make this yours
                </h2>
                <p className="t-body ink2 setup__lead">I use these to filter honestly: what you can&apos;t eat never shows up.</p>
                <NameQ d={d} set={set} />
                <DietQ d={d} set={set} />
              </>
            )}
            {step === 1 && (
              <>
                <h2 id="setup-title" className="t-display setup__title">
                  {d.name.trim() ? `Thanks, ${d.name.trim()}.` : "What should I always keep in mind?"}
                </h2>
                <AllergyQ d={d} set={set} />
                <SpiceQ d={d} set={set} />
              </>
            )}
            {step === 2 && (
              <>
                <h2 id="setup-title" className="t-display setup__title">
                  Where and how much
                </h2>
                <AreaQ d={d} set={set} info={info} />
                <BudgetQ d={d} set={set} />
              </>
            )}
            {failed && !info && (
              <p className="note note--warn" role="alert">
                Can&apos;t reach the kitchen right now. Check your connection.
              </p>
            )}
            {error && (
              <p className="note note--warn" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </div>
      <ActionBar>
        {step === "demo" ? (
          <button type="button" className="btn btn--glass" onClick={() => setStep(0)}>
            Back to setup
          </button>
        ) : (
          <>
            <button type="button" className="btn btn--solid" disabled={!canNext || busy} onClick={() => (step === 2 ? void finish() : setStep((step + 1) as 1 | 2))}>
              {step === 2 ? (busy ? "Setting up…" : "Start ordering") : "Next"}
            </button>
            {step === 0 ? (
              <button type="button" className="btn--text" onClick={() => setStep("demo")}>
                Skip, use a demo
              </button>
            ) : (
              <button type="button" className="btn--text" onClick={() => setStep((step - 1) as 0 | 1)}>
                Back
              </button>
            )}
          </>
        )}
      </ActionBar>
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
  const { info } = useSetupInfo();
  const [d, set] = useState<Draft>(draftFrom(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Sheet
      title="Your profile"
      onClose={onClose}
      footer={
        <>
          <button type="submit" form="profile-form" className="btn btn--solid" disabled={busy || !d.diet || !d.area}>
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
        <AreaQ d={d} set={set} info={info} />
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
