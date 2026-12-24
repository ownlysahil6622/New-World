"use client";
// First run: one question ("Anything you can't eat?"), then food. The full answers live in one sheet under You.
// Diet and allergies are what the app filters on, so they are asked, never guessed (decision 0006).
import { useEffect, useState } from "react";
import type { Allergen, SpiceLevel, TasteProfile } from "@newworld/orders/types";
import { profileApi, type DemoCustomer, type DietChoice, type ProfileInput } from "../../lib/api";
import type { SetupResponse } from "../../lib/profile";
import { allergenWords, rupees } from "../../lib/format";
import { Sheet } from "./sheets";
import { ActionBar } from "./orb";
import { metric } from "./round8";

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

// ---------- First run: one question, then food (decision 0006) ----------

/** The diets on the one screen. None picked = eats everything (non_veg). */
const FIRST_DIETS: Array<[DietChoice, string]> = [
  ["veg", "Veg"],
  ["jain", "Jain"],
  ["vegan", "Vegan"],
  ["egg", "Eggetarian"],
];

/** What the one screen sends. Both are always explicit: the tap on the pinned button is the answer. */
export interface FirstAnswer {
  diet: DietChoice;
  allergens: Allergen[];
}

/** "Veg · no peanuts, dairy" / "No allergies": what the pinned button will save, shown above it. */
export function answerLine(diet: DietChoice | null, allergens: Allergen[]): string {
  const d = diet ? FIRST_DIETS.find(([v]) => v === diet)?.[1] : undefined;
  const a = allergens.length ? `no ${allergenWords(allergens)}` : "no allergies";
  return d ? `${d} · ${a}` : a.charAt(0).toUpperCase() + a.slice(1);
}

let setupShownOnce = false;

/**
 * "Anything you can't eat?" Diet and allergy chips together; one pinned button. With nothing picked it
 * reads "Nothing, show me food": that tap IS the answer. Nothing is ever sent until a tap.
 * `confirm`: an existing customer who was never asked (a deep link) answers the same question.
 */
export function FirstRunSetup({ onDone, confirm }: { onDone: (a: FirstAnswer) => Promise<void>; confirm?: boolean }) {
  const [diet, setDiet] = useState<DietChoice | null>(null);
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (setupShownOnce || confirm) return;
    setupShownOnce = true;
    metric({ type: "setup_shown" });
  }, [confirm]);
  const picked = !!diet || allergens.length > 0;

  async function finish() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onDone({ diet: diet ?? "non_veg", allergens: [...allergens] });
    } catch {
      setError("Couldn't save that. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="setup q1" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <div className="setup__scroll">
        <p className="t-caption ink3 setup__brand">New World Foods (placeholder)</p>
        <h2 id="setup-title" className="t-display setup__title">
          Anything you can&apos;t eat?
        </h2>
        <p className="t-voice-sm ink2 setup__lead">I&apos;ll leave it out of everything, every time. I never guess this.</p>

        {/* Round 12 §4.1: diet is the same chip as allergies (wrapping), not a 2×2 grid of big buttons. */}
        <fieldset className="setup__q">
          <legend className="t-headline">I eat</legend>
          <div className="opts opts--picks opts--dietpicks">
            {FIRST_DIETS.map(([v, label]) => (
              <label key={v} className="choice">
                <input type="checkbox" checked={diet === v} onChange={(e) => setDiet(e.target.checked ? v : null)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {(diet === "jain" || diet === "vegan") && (
            <p className="t-caption ink3 setup__note q1__note">
              {diet === "jain" ? "Only dishes the kitchen marks as Jain." : "Veg dishes with no dairy and no egg."}
            </p>
          )}
        </fieldset>

        <fieldset className="setup__q">
          <legend className="t-headline">Allergies</legend>
          <div className="opts opts--picks">
            {ALLERGEN_CHOICES.map(([v, label]) => (
              <label key={v} className="choice">
                <input
                  type="checkbox"
                  checked={allergens.includes(v)}
                  onChange={(e) => setAllergens((l) => (e.target.checked ? [...l, v] : l.filter((x) => x !== v)))}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {/* The prototype notice lives here now (round 12 §3), never over the first plate. */}
        {!confirm && <p className="t-caption ink3 setup__proto">Prototype: we record taps to improve it. Change under You.</p>}
        {error && (
          <p className="note note--warn" role="alert">
            {error}
          </p>
        )}
      </div>
      <ActionBar>
        {picked && (
          <p className="t-caption q1__answer" role="status" aria-live="polite">
            {answerLine(diet, allergens)}
          </p>
        )}
        <button type="button" className="btn btn--solid" disabled={busy} onClick={() => void finish()}>
          {busy ? "Finding your food…" : picked ? "Show me food" : "Nothing, show me food"}
        </button>
      </ActionBar>
    </div>
  );
}

/** "Change" on the first plate and the first bill: where to deliver. */
export function AreaSheet({ current, onPick, onClose }: { current?: string; onPick: (area: string) => Promise<void>; onClose: () => void }) {
  const { info, failed } = useSetupInfo();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  return (
    <Sheet title="Deliver to" onClose={onClose} closeLabel="Keep it">
      <p className="t-caption ink3">Areas in Bengaluru our kitchens cover.</p>
      {info ? (
        <ul className="areas">
          {info.areas.map((a) => (
            <li key={a.area}>
              <button
                type="button"
                className="area"
                aria-pressed={current === a.area}
                disabled={!!busy}
                onClick={async () => {
                  if (a.area === current) return onClose();
                  setBusy(a.area);
                  setError("");
                  try {
                    await onPick(a.area);
                  } catch {
                    setError("Couldn't change it. Try again.");
                    setBusy(null);
                  }
                }}
              >
                <strong>{a.area}</strong>
                <span className="t-caption ink3 num">{busy === a.area ? "Checking…" : `${a.kitchensInRange} kitchens in range`}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t-caption ink3">{failed ? "Can't load areas right now." : "Loading areas…"}</p>
      )}
      {error && (
        <p className="note note--warn" role="alert">
          {error}
        </p>
      )}
    </Sheet>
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
