// Genie's mood starters under "What are you in the mood to eat?". Set A, chosen by Sahil (docs/design/genie-r37-mood-sets.md).
import type { Customer, ReadyReorder } from "@newworld/orders/types";
import { rupees } from "../../lib/format.ts";

export interface Mood {
  label: string;
  text: string;
}

/** Set A, in order. Label is what the chip shows; text is what it sends. */
export const SET_A: readonly Mood[] = [
  { label: "Really hungry", text: "I'm really hungry" },
  { label: "Just a bite", text: "Just a bite" },
  { label: "Light & fresh", text: "Something light and fresh" },
  { label: "Comfort", text: "Comfort food" },
  { label: "Something sweet", text: "Something sweet" },
  { label: "Surprise me", text: "Surprise me" },
];

const MAX = 6;

/**
 * The usual first (when a reorder is ready), then Set A. A vegan profile never sees "Something sweet" (most sweets
 * here are dairy). At most six: when the list runs over, "Comfort" goes, so "Surprise me" (the escape hatch) stays.
 * The agent's `ask.options` win when sent.
 */
export function moodsFor(customer: Customer | null, ready: ReadyReorder | null): Mood[] {
  const vegan = !!customer?.tasteProfile?.vegan;
  let list: Mood[] = SET_A.filter((m) => !(vegan && m.label === "Something sweet"));
  if (ready) list = [{ label: `The usual · ${rupees(ready.bill.grandTotalPaise)}`, text: "The usual" }, ...list];
  if (list.length > MAX) list = list.filter((m) => m.label !== "Comfort");
  return list.slice(0, MAX);
}
