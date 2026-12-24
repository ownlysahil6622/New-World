// Round 8 (decision 0005): the screens' one door to Werner's api2030 additions and the local metrics
// in lib/track.ts, plus the plain words the screens print (notes, groups).
import { api2030 } from "../../lib/api";
import { metric as trackMetric, metricsSummary as summary } from "../../lib/track";
import type { OptionCard } from "@newworld/orders/types";

// ---------- Contract: services/orders/src/types.ts (round 8) ----------
import type {
  DoorAnswer,
  DoorAnswerResponse,
  GroupAssignment,
  GroupCardInfo,
  GroupDiner,
  MetricEvent,
  MetricsSummary,
  NotForMeReason,
  ReadyReorder,
  TasteNote,
} from "@newworld/orders/types";
import type * as T from "@newworld/orders/types";
export type { DoorAnswer, DoorAnswerResponse, GroupAssignment, GroupDiner, MetricEvent, MetricsSummary, NotForMeReason, ReadyReorder, TasteNote };
export type CardGroup = GroupCardInfo;

export const groupOf = (card: OptionCard): CardGroup | undefined => card.group;
export const doorOf = (o: T.Order) => o.doorAnswer;
export const minutesEarlyOf = (o: T.Order): number | undefined => o.minutesEarly;

// ---------- Calls (lib/api.ts api2030, lib/track.ts metrics) ----------
export const r8 = {
  ready: (customerId: string, nowIso?: string) => api2030.ready(customerId, nowIso),
  notes: (customerId: string) => api2030.notes(customerId),
  deleteNote: (customerId: string, noteId: string) => api2030.deleteNote(customerId, noteId),
  door: (customerId: string, orderId: string, answer: DoorAnswer): Promise<DoorAnswerResponse> => api2030.door(customerId, orderId, answer),
};

/** One metric event on this phone (same store and off switch as the usage log). Never throws. */
export function metric(e: MetricEvent): void {
  try {
    trackMetric(e);
  } catch {
    /* the log never breaks the app */
  }
}
export function metricsSummary(): MetricsSummary | null {
  try {
    return summary();
  } catch {
    return null;
  }
}

// ---------- Words ----------
export const REASONS: Array<[NotForMeReason, string]> = [
  ["too_spicy", "Too spicy"],
  ["too_bland", "Too bland"],
  ["too_oily", "Too oily"],
  ["too_small", "Too small"],
];
export const reasonWords = (r?: NotForMeReason) => REASONS.find(([k]) => k === r)?.[1].toLowerCase();

/** "12 Dec" in India time. */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/** "Not for me · too oily · from your 12 Dec order" */
export function noteLine(n: TasteNote): string {
  const what = n.kind === "loved" ? "Loved it" : `Not for me${n.reason ? ` · ${reasonWords(n.reason)}` : ""}`;
  const when = shortDate(n.createdAt);
  return `${what}${when ? ` · from your ${when} order` : ""}`;
}

/** "For the veg diner", "For 3", "For all 4": who one dish is for, from the group's own labels. */
export function forWords(a: GroupAssignment, g: CardGroup): string {
  const d = g.diners.find((x) => x.label === a.forLabel);
  if (!d) return /^for\b/i.test(a.forLabel) ? a.forLabel : `For ${a.forLabel}`;
  if (d.count >= g.size) return `For all ${g.size}`;
  const kind = d.jain ? "Jain" : d.vegan ? "vegan" : d.diet === "veg" ? "veg" : null;
  if (kind) return d.count === 1 ? `For the ${kind} diner` : `For the ${d.count} ${kind} diners`;
  return `For ${d.count}`;
}

/** The meal the customer named ("dinner for 4" -> "Dinner"); none when they didn't say. */
export function mealOf(ask?: string): string | undefined {
  const m = ask?.toLowerCase().match(/\b(breakfast|brunch|lunch|dinner|supper|snacks?)\b/);
  if (!m) return undefined;
  const w = m[1] === "supper" ? "dinner" : m[1] === "snack" ? "snacks" : m[1]!;
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** "Dinner for 4 · 1 veg · all checked" ("For 4 · …" when no meal was named; "all checked" only when every rule check passed). */
export function partyLine(g: CardGroup, meal?: string): string {
  const needs = g.diners.filter((d) => d.diet === "veg" || d.jain || d.vegan).map((d) => `${d.count} ${d.jain ? "Jain" : d.vegan ? "vegan" : "veg"}`);
  const all = g.assignments.length > 0 && g.assignments.every((a) => a.checks.every((k) => k.ok || (k.kind !== "diet" && k.kind !== "allergy")));
  return [meal ? `${meal} for ${g.size}` : `For ${g.size}`, ...needs, all ? "all checked" : null].filter(Boolean).join(" · ");
}
