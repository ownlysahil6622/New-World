// Proactive nudge when the chat opens. Owner: Liang.
// Deterministic, no model call: at most one suggestion from time of day, day of week
// and order history, or nothing. A tap on it sends reorder_usual, which goes through
// the same guarded path as any other usual (diet, allergens, availability re-checked).
import type { Course, Customer, Dish, MealSlot, Nudge, OrderHistoryEntry, OrdersService, Usual } from "@newworld/orders/types";
import { notForMeIds, readNotes } from "./notes.ts";

export type { MealSlot, Nudge } from "@newworld/orders/types";

const IST_OFFSET_MS = 330 * 60_000;
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Same weekday and slot this many times -> "Friday, 8 pm". */
export const SAME_DAY_MIN = 2;
/** Same slot on any day this many times -> "Dinner time". */
export const SAME_SLOT_MIN = 3;

export interface IstTime {
  day: number;
  hour: number;
  minutes: number;
  date: string;
}

export function ist(d: Date): IstTime {
  const t = new Date(d.getTime() + IST_OFFSET_MS);
  return { day: t.getUTCDay(), hour: t.getUTCHours(), minutes: t.getUTCHours() * 60 + t.getUTCMinutes(), date: t.toISOString().slice(0, 10) };
}

export function slotOf(hour: number): MealSlot | null {
  if (hour >= 6 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 19) return "snack";
  if (hour >= 19 && hour < 23) return "dinner";
  return null; // late night and early morning: no nudge
}

function hourLabel(h: number): string {
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${h < 12 ? "am" : "pm"}`;
}

export function openAt(openHours: { open: string; close: string }, minutes: number): boolean {
  const toMin = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  // Same rule as the order service's isOpenAt: equal open and close (00:00–00:00) is open all day.
  if (openHours.open === openHours.close) return true;
  const o = toMin(openHours.open);
  const c = toMin(openHours.close);
  return o < c ? minutes >= o && minutes < c : minutes >= o || minutes < c;
}

export const key = (lines: Array<{ dishId: string; qty: number }>) => lines.map((l) => `${l.dishId}x${l.qty}`).sort().join(",");
export const COURSE_RANK: Course[] = ["combo", "main", "rice", "starter", "side", "bread", "dessert", "drink"];
const DIET_RANK = { veg: 0, egg: 1, non_veg: 2 } as const;

/** Every line still exists, is available and fits the profile: diet, allergens, and Jain or vegan when set. */
export function stillSafe(orders: OrdersService, c: Customer, u: Pick<Usual, "lines">): boolean {
  return u.lines.every((l) => {
    const d = orders.getDish(l.dishId);
    return !!d && d.available && dishFits(d, c);
  });
}

/** Diet, allergens, Jain and vegan against the customer's profile. Availability is checked separately. */
export function dishFits(d: Dish, c: Customer): boolean {
  const p = c.tasteProfile;
  if (DIET_RANK[d.diet] > DIET_RANK[p.diet]) return false;
  if (d.allergens.some((a) => p.allergens.includes(a))) return false;
  if (p.jain && !(d.jain === true || d.tags.includes("jain"))) return false;
  if (p.vegan && (d.diet !== "veg" || d.allergens.some((a) => a === "dairy" || a === "egg"))) return false;
  return true;
}

/** At most one suggestion for right now, or null. */
export function proactiveNudge(orders: OrdersService, customerId: string, now: Date | number = new Date()): Nudge | null {
  const c = orders.getCustomer(customerId);
  if (!c || c.allergyCheck === undefined) return null; // round 9: never before the allergy question
  const t = ist(typeof now === "number" ? new Date(now) : now);
  const slot = slotOf(t.hour);
  if (!slot) return null;

  const placed = (h: OrderHistoryEntry) => ist(new Date(h.placedAt));
  // "Forget what you learned" also forgets the habits a guess is built from.
  const forgottenAt = orders.getTasteInsights(customerId).forgottenAt;
  const history = forgottenAt ? c.orderHistory.filter((h) => h.placedAt > forgottenAt) : c.orderHistory;
  // Already ordered in this slot today: do not nag.
  if (history.some((h) => {
    const p = placed(h);
    return p.date === t.date && slotOf(p.hour) === slot;
  })) return null;

  let best: { u: Usual; sameDay: number; sameSlot: number } | undefined;
  // Round 8: never suggest a dish the customer said was "not for me".
  const notForMe = notForMeIds(readNotes(orders, customerId));
  for (const u of orders.getUsuals(customerId)) {
    if (!stillSafe(orders, c, u)) continue;
    if (u.lines.some((l) => notForMe.has(l.dishId))) continue;
    const r = orders.getRestaurant(u.restaurantId)?.restaurant;
    if (!r || !openAt(r.openHours, t.minutes)) continue;
    const k = key(u.lines);
    const entries = history.filter((h) => h.restaurantId === u.restaurantId && key(h.lines) === k).map(placed);
    const sameSlot = entries.filter((p) => slotOf(p.hour) === slot).length;
    const sameDay = entries.filter((p) => p.day === t.day && slotOf(p.hour) === slot).length;
    if (sameDay < SAME_DAY_MIN && sameSlot < SAME_SLOT_MIN) continue;
    const better =
      !best ||
      sameDay > best.sameDay ||
      (sameDay === best.sameDay && (sameSlot > best.sameSlot || (sameSlot === best.sameSlot && u.timesOrdered > best.u.timesOrdered)));
    if (better) best = { u, sameDay, sameSlot };
  }
  if (!best) return null;

  const { u, sameDay, sameSlot } = best;
  // Price it now, so the card shows the real total. If it cannot be priced, say nothing.
  let quote;
  try {
    quote = orders.quote(orders.buildCart(customerId, u.restaurantId, u.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
  } catch {
    return null;
  }
  const r = orders.getRestaurant(u.restaurantId)!.restaurant;
  const k = key(u.lines);
  const last = history.find((h) => h.restaurantId === u.restaurantId && key(h.lines) === k);
  // Main dish first (the card leads with it), not the coffee.
  const lines = [...u.lines].sort((a, b) => COURSE_RANK.indexOf(orders.getDish(a.dishId)?.course ?? "drink") - COURSE_RANK.indexOf(orders.getDish(b.dishId)?.course ?? "drink"));
  const main = lines[0]!;
  const day = DAYS[t.day]!;
  const byDay = sameDay >= SAME_DAY_MIN;
  const slotWord = slot.charAt(0).toUpperCase() + slot.slice(1);
  const eyebrow = byDay ? `${day}, ${hourLabel(t.hour)}` : `${slotWord} time`;
  const reason = byDay
    ? `You've ordered this from ${u.restaurantName} on ${sameDay} ${day} ${slot === "snack" ? "evenings" : slot + "s"}.`
    : `You've ordered this from ${u.restaurantName} ${sameSlot} times at ${slot}.`;
  return {
    text: `${eyebrow} — your usual ${main.name}?`,
    eyebrow,
    question: `Your usual ${main.name}?`,
    usualId: u.id,
    restaurantName: u.restaurantName,
    chip: "Order my usual",
    why: reason,
    slot,
    restaurant: { id: r.id, name: r.name, area: r.area, cuisines: r.cuisines },
    lines: lines.map((l) => ({ dishId: l.dishId, name: l.name, qty: l.qty, diet: orders.getDish(l.dishId)!.diet })),
    grandTotalPaise: quote.bill.grandTotalPaise,
    eta: quote.eta,
    lastTotalPaise: last?.grandTotalPaise || undefined,
  };
}
