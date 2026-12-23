"use client";
// No history yet (or nothing to guess right now): three honest starting points instead of "the
// usual". Deterministic from the time of day, diet, area and budget; each one is a plain request
// to the agent, which applies diet and allergies in code like any other.
import type { Customer } from "@newworld/orders/types";
import { rupees } from "../../lib/format";

export interface Starter {
  label: string;
  text: string;
}

type Slot = "breakfast" | "lunch" | "snack" | "dinner" | "late";

function slotAt(d: Date): Slot {
  const h = new Date(d.getTime() + 330 * 60_000).getUTCHours(); // IST
  if (h >= 6 && h < 11) return "breakfast";
  if (h >= 11 && h < 16) return "lunch";
  if (h >= 16 && h < 19) return "snack";
  if (h >= 19 && h < 23) return "dinner";
  return "late";
}

export function startersFor(c: Customer, now: Date = new Date()): Starter[] {
  const area = c.address.area;
  const tp = c.tasteProfile;
  const strict = tp.jain || tp.vegan;
  const slot = slotAt(now);
  const budget = tp.usualBudgetPerPersonPaise;
  const lightCap = budget ? Math.max(15000, Math.min(budget, 30000)) : 30000;
  const meal: Starter =
    slot === "breakfast"
      ? { label: `Breakfast near ${area}`, text: "Breakfast" }
      : slot === "lunch"
        ? { label: `Lunch near ${area}`, text: "Lunch" }
        : slot === "snack"
          ? strict
            ? { label: `A snack near ${area}`, text: "Snack" }
            : { label: `Chaat near ${area}`, text: "Chaat" }
          : { label: `Dinner near ${area}`, text: "Dinner" };
  const light: Starter = { label: `Something light under ${rupees(lightCap)}`, text: `Something light under ${rupees(lightCap)}` };
  const two: Starter = strict
    ? { label: "Dinner for two under ₹800", text: "Dinner for two under ₹800" }
    : { label: "Biryani for two", text: "Biryani for two" };
  return [meal, light, two];
}

export function Starters({ customer, busy, onPick, onExplore }: { customer: Customer; busy: boolean; onPick: (s: Starter) => void; onExplore: () => void }) {
  const list = startersFor(customer);
  const first = customer.name && customer.name !== "You" ? customer.name.replace(/\s*\(demo\)\s*$/i, "") : "";
  return (
    <section className="starters" aria-labelledby="starters-h">
      <h2 id="starters-h" className="home__ask">
        {first ? `Hi ${first}. What do you feel like?` : "What do you feel like?"}
      </h2>
      <p className="caption starters__why">A few places to start. Say anything, or tap one.</p>
      <ul className="starters__list">
        {list.map((s) => (
          <li key={s.label}>
            <button type="button" className="starter" disabled={busy} onClick={() => onPick(s)}>
              <span>{s.label}</span>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="starter starter--explore" onClick={onExplore}>
            <span>Explore restaurants and menus</span>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </li>
      </ul>
    </section>
  );
}
