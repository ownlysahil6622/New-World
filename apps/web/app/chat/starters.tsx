"use client";
// No history yet (or nothing to guess right now): three honest starting points instead of "the
// usual". Deterministic from the time of day, diet, area and budget; each one is a plain request
// to the agent, which applies diet and allergies in code like any other.
import type { Customer } from "@newworld/orders/types";
import { rupees } from "../../lib/format";
import type { PastOrder } from "../../lib/api";

export interface Starter {
  label: string;
  text: string;
}

type Slot = "breakfast" | "lunch" | "snack" | "dinner" | "late";

/** Decision 0003, item 8: breakfast 6–11, lunch 11–15, snack 15–18, dinner 18–23, late night 23–6 (IST). */
export function slotAt(d: Date): Slot {
  const h = new Date(d.getTime() + 330 * 60_000).getUTCHours(); // IST
  if (h >= 6 && h < 11) return "breakfast";
  if (h >= 11 && h < 15) return "lunch";
  if (h >= 15 && h < 18) return "snack";
  if (h >= 18 && h < 23) return "dinner";
  return "late";
}

export function startersFor(c: Customer, now: Date = new Date()): Starter[] {
  const area = c.address.area;
  const tp = c.tasteProfile;
  const strict = tp.jain || tp.vegan;
  const veg = tp.diet === "veg" || strict;
  const slot = slotAt(now);
  const budget = tp.usualBudgetPerPersonPaise;
  const lightCap = budget ? Math.max(15000, Math.min(budget, 30000)) : 30000;
  const light: Starter = { label: `Something light under ${rupees(lightCap)}`, text: `Something light under ${rupees(lightCap)}` };
  const mealCap = budget ? Math.max(20000, Math.min(budget, 50000)) : undefined;
  const under = (t: string) => (mealCap ? `${t} under ${rupees(mealCap)}` : t);
  switch (slot) {
    case "breakfast":
      return [
        { label: `Breakfast near ${area}`, text: "Breakfast" },
        { label: "Idli or dosa", text: under("Dosa") },
        light,
      ];
    case "lunch":
      return [
        { label: `Lunch near ${area}`, text: under("Lunch") },
        { label: "A thali", text: under("Thali") },
        light,
      ];
    case "snack":
      return [
        strict ? { label: `A snack near ${area}`, text: "Snack" } : { label: `Chaat near ${area}`, text: "Chaat" },
        light,
        { label: "Something sweet", text: "Dessert" },
      ];
    case "dinner":
      return [
        { label: `Dinner near ${area}`, text: under("Dinner") },
        strict ? { label: "Dinner for two under ₹800", text: "Dinner for two under ₹800" } : { label: veg ? "Veg biryani for two" : "Biryani for two", text: veg ? "Veg biryani for two" : "Biryani for two" },
        light,
      ];
    default:
      return [
        { label: "A late-night bite", text: light.text },
        strict ? { label: "Dinner for two under ₹800", text: "Dinner for two under ₹800" } : { label: "Biryani for one", text: veg ? "Veg biryani" : "Biryani" },
        { label: "Something sweet", text: "Dessert" },
      ];
  }
}

const LEAD: Record<Slot, string> = {
  breakfast: "Good morning",
  lunch: "Lunch time",
  snack: "Snack time",
  dinner: "Dinner time",
  late: "Still up",
};

/** Browse lives in the top bar only (review r3 fix 8): no second door here. */
export function Starters({
  customer,
  busy,
  onPick,
  again,
  onAgain,
  now = new Date(),
}: {
  customer: Customer;
  busy: boolean;
  onPick: (s: Starter) => void;
  /** Their most recent order that can be placed again: one tap to a fresh bill (never pays). */
  again?: PastOrder | null;
  onAgain?: (o: PastOrder) => void;
  now?: Date;
}) {
  const list = startersFor(customer, now);
  const slot = slotAt(now);
  const first = customer.name && customer.name !== "You" ? customer.name.replace(/\s*\(demo\)\s*$/i, "") : "";
  return (
    <section className="starters" aria-labelledby="starters-h">
      <h2 id="starters-h" className="home__ask">
        {first ? `${LEAD[slot]}, ${first}. What do you feel like?` : "What do you feel like?"}
      </h2>
      <p className="caption starters__why">A few places to start, or say anything.</p>
      <ul className="starters__list">
        {again && onAgain && (
          <li>
            <button type="button" className="starter starter--again" disabled={busy} onClick={() => onAgain(again)}>
              <span>
                Order again: {again.restaurantName} · <span className="num">{rupees(again.grandTotalPaise)}</span>
              </span>
              <Chevron />
            </button>
          </li>
        )}
        {list.map((s) => (
          <li key={s.label}>
            <button type="button" className="starter" disabled={busy} onClick={() => onPick(s)}>
              <span>{s.label}</span>
              <Chevron />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** First paint while the profile loads: the same shape, never blank paper. */
export function StartersSkeleton() {
  return (
    <section className="starters starters--skeleton" aria-busy="true" aria-label="Loading">
      <i className="sk sk--title" />
      <i className="sk sk--line" />
      <ul className="starters__list" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <i className="sk sk--row" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
