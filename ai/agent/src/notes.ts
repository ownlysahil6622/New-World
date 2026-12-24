// Taste notes from the door moment (round 8, decision 0005). Owner: Liang.
// Read fresh from the order service on every turn, so a deleted note stops counting on the next
// message. Notes only nudge ranking and words; they are applied AFTER the diet and allergy
// filters and can never bring back a dish those filters removed.
import type { OrdersService, SpiceLevel, TasteNote } from "@newworld/orders/types";

const IST_OFFSET_MS = 330 * 60_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Newest first. Never throws: a service without notes (or an error) means no notes. */
export function readNotes(orders: OrdersService, customerId: string): TasteNote[] {
  try {
    const notes = orders.getTasteNotes?.(customerId) ?? [];
    return [...notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

/** "12 Dec", in India time. */
export function noteDate(iso: string): string {
  const t = new Date(new Date(iso).getTime() + IST_OFFSET_MS);
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

/** Dishes the customer said were not for them. */
export function notForMeIds(notes: TasteNote[]): Set<string> {
  return new Set(notes.filter((n) => n.kind === "notForMe").map((n) => n.dishId));
}

/** The newest "loved" note on this dish, unless a newer "not for me" on it replaced it. */
export function lovedNote(notes: TasteNote[], dishId: string | undefined): TasteNote | undefined {
  if (!dishId) return undefined;
  const latest = notes.find((n) => n.dishId === dishId);
  return latest?.kind === "loved" ? latest : undefined;
}

/** "You loved this on 12 Dec" (24 characters at most). */
export function lovedLine(n: TasteNote): string {
  return `You loved this on ${noteDate(n.createdAt)}`;
}

/** -1 after "too spicy", +1 after "too bland" (the newest of the two wins), else 0. */
export function spiceShift(notes: TasteNote[]): -1 | 0 | 1 {
  const n = notes.find((x) => x.kind === "notForMe" && (x.reason === "too_spicy" || x.reason === "too_bland"));
  return n?.reason === "too_spicy" ? -1 : n?.reason === "too_bland" ? 1 : 0;
}

/**
 * The spice the agent aims for when the customer did not say one: the profile, one step down after
 * "too spicy" or one step up after "too bland". `max` is never raised above the usual window.
 */
export function notedSpice(profileSpice: SpiceLevel, notes: TasteNote[]): { target: SpiceLevel; max: SpiceLevel; shift: -1 | 0 | 1 } {
  const shift = spiceShift(notes);
  const usualMax = Math.min(4, profileSpice + 1);
  const target = Math.max(0, Math.min(4, profileSpice + shift)) as SpiceLevel;
  const max = (shift < 0 ? Math.min(usualMax, target + 1) : usualMax) as SpiceLevel;
  return { target, max, shift: target === profileSpice ? 0 : shift };
}
