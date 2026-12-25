"use client";
// Round 16: the starters are gone (the cold start asks with mood chips, advisor.tsx). What stays is the meal
// slot from the clock, for the time-aware greeting. Decision 0003, item 8.

export type Slot = "breakfast" | "lunch" | "snack" | "dinner" | "late";

/** Decision 0003, item 8: breakfast 6–11, lunch 11–15, snack 15–18, dinner 18–23, late night 23–6 (IST). */
export function slotAt(d: Date): Slot {
  const h = new Date(d.getTime() + 330 * 60_000).getUTCHours(); // IST
  if (h >= 6 && h < 11) return "breakfast";
  if (h >= 11 && h < 15) return "lunch";
  if (h >= 15 && h < 18) return "snack";
  if (h >= 18 && h < 23) return "dinner";
  return "late";
}
