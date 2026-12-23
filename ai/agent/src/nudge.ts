// Proactive nudge when the chat opens. Owner: Liang.
// Deterministic, no model call: at most one suggestion from time of day, day of week
// and order history, or nothing. A tap on it sends reorder_usual, which goes through
// the same guarded path as any other usual (diet, allergens, availability re-checked).
import type { Course, Customer, OrderHistoryEntry, OrdersService, Usual } from "@newworld/orders/types";

export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

export interface Nudge {
  /** e.g. "Friday, 8 pm — your usual Chicken Dum Biryani?" */
  text: string;
  /** The two halves of `text`, for a card: "Friday, 8 pm" / "Your usual Chicken Dum Biryani?" */
  eyebrow: string;
  question: string;
  /** Send { type: "reorder_usual", usualId } when tapped. */
  usualId: string;
  restaurantName: string;
  /** Quick-reply label. */
  chip: string;
  /** Why we are suggesting it, in words (for "why am I seeing this?"). */
  reason: string;
  /** Same as reason (name the front-end adapter uses). */
  why: string;
  slot: MealSlot;
  restaurant: { id: string; name: string; area: string; cuisines: string[] };
  lines: Array<{ dishId: string; name: string; qty: number; diet: "veg" | "egg" | "non_veg" }>;
  /** From a fresh quote, every fee included. */
  grandTotalPaise: number;
  eta: { minMinutes: number; maxMinutes: number };
  /** What it cost last time, when known. */
  lastTotalPaise?: number;
}

const IST_OFFSET_MS = 330 * 60_000;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Same weekday and slot this many times -> "Friday, 8 pm". */
export const SAME_DAY_MIN = 2;
/** Same slot on any day this many times -> "Dinner time". */
export const SAME_SLOT_MIN = 3;

interface IstTime {
  day: number;
  hour: number;
  minutes: number;
  date: string;
}

function ist(d: Date): IstTime {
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

function openAt(openHours: { open: string; close: string }, minutes: number): boolean {
  const toMin = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const o = toMin(openHours.open);
  const c = toMin(openHours.close);
  return o <= c ? minutes >= o && minutes < c : minutes >= o || minutes < c;
}

const key = (lines: Array<{ dishId: string; qty: number }>) => lines.map((l) => `${l.dishId}x${l.qty}`).sort().join(",");
const COURSE_RANK: Course[] = ["combo", "main", "rice", "starter", "side", "bread", "dessert", "drink"];
const DIET_RANK = { veg: 0, egg: 1, non_veg: 2 } as const;

function stillSafe(orders: OrdersService, c: Customer, u: Usual): boolean {
  return u.lines.every((l) => {
    const d = orders.getDish(l.dishId);
    return !!d && d.available && DIET_RANK[d.diet] <= DIET_RANK[c.tasteProfile.diet] && !d.allergens.some((a) => c.tasteProfile.allergens.includes(a));
  });
}

/** At most one suggestion for right now, or null. */
export function proactiveNudge(orders: OrdersService, customerId: string, now: Date | number = new Date()): Nudge | null {
  const c = orders.getCustomer(customerId);
  if (!c) return null;
  const t = ist(typeof now === "number" ? new Date(now) : now);
  const slot = slotOf(t.hour);
  if (!slot) return null;

  const placed = (h: OrderHistoryEntry) => ist(new Date(h.placedAt));
  // Already ordered in this slot today: do not nag.
  if (c.orderHistory.some((h) => {
    const p = placed(h);
    return p.date === t.date && slotOf(p.hour) === slot;
  })) return null;

  let best: { u: Usual; sameDay: number; sameSlot: number } | undefined;
  for (const u of orders.getUsuals(customerId)) {
    if (!stillSafe(orders, c, u)) continue;
    const r = orders.getRestaurant(u.restaurantId)?.restaurant;
    if (!r || !openAt(r.openHours, t.minutes)) continue;
    const k = key(u.lines);
    const entries = c.orderHistory.filter((h) => h.restaurantId === u.restaurantId && key(h.lines) === k).map(placed);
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
  const last = c.orderHistory.find((h) => h.restaurantId === u.restaurantId && key(h.lines) === k);
  const main = [...u.lines].sort((a, b) => COURSE_RANK.indexOf(orders.getDish(a.dishId)?.course ?? "drink") - COURSE_RANK.indexOf(orders.getDish(b.dishId)?.course ?? "drink"))[0]!;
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
    reason,
    why: reason,
    slot,
    restaurant: { id: r.id, name: r.name, area: r.area, cuisines: r.cuisines },
    lines: u.lines.map((l) => ({ dishId: l.dishId, name: l.name, qty: l.qty, diet: orders.getDish(l.dishId)!.diet })),
    grandTotalPaise: quote.bill.grandTotalPaise,
    eta: quote.eta,
    lastTotalPaise: last?.grandTotalPaise || undefined,
  };
}
