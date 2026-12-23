// =====================================================================================
// TEMPORARY ADAPTER (front end). Carmack: replace the bodies with Liang's exports from
// @newworld/agent once they land; keep these signatures so the routes and UI don't move.
//
//   proactiveNudge(orders, customerId, nowMs)  -> ProactiveNudge | null   (deterministic)
//   learnedProfile(orders, customerId)         -> LearnedProfile
//   updateLearned(orders, customerId, patch)   -> { learned, said }
//   forgetEverything(orders, customerId)       -> LearnedProfile
//
// What this stand-in does (simple, honest, no model):
// - Nudge: the top usual, if ordered >= 3 times, >= 3 of them within 2 h of the current
//   IST hour, restaurant open, every dish available, a fresh quote prices it, and it is
//   not 1 to 6 am. Otherwise null ("a weak guess is worse than silence").
// - Learned: spice, favourites, budget and avoid, each with where it came from, read from
//   the taste profile and order history. Panel-only facts (budget range, read aloud, pause,
//   hidden favourites, "you told me") live in memory here, not in the contract.
// =====================================================================================
import type { Allergen, Customer, OrdersService, SpiceLevel } from "@newworld/orders/types";
import { isOpenAt } from "@newworld/orders";

const IST_MS = 5.5 * 3600_000;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ---------- Contract the UI renders ----------

export interface ProactiveNudge {
  usualId: string;
  /** "Wednesday, 8 pm" */
  eyebrow: string;
  /** "Your usual masala dosa?" */
  question: string;
  restaurant: { id: string; name: string; area: string; cuisines: string[] };
  lines: Array<{ dishId: string; name: string; qty: number; diet: "veg" | "egg" | "non_veg" }>;
  /** One true line, e.g. "You've had this 4 of the last 6 Fridays." */
  why: string;
  grandTotalPaise: number;
  eta: { minMinutes: number; maxMinutes: number };
  /** Grand total of the last time this was ordered, for "₹20 more than last time". */
  lastTotalPaise?: number;
}

export type Source = string; // "from 6 orders" | "you told me" | "from your profile"

export interface LearnedItem {
  id: string;
  label: string;
  source: Source;
}

export interface LearnedProfile {
  allergens: Allergen[];
  diet: Customer["tasteProfile"]["diet"];
  spice: { level: SpiceLevel; source: Source };
  favourites: LearnedItem[];
  budget: { minPaise: number; maxPaise: number; source: Source } | null;
  avoid: LearnedItem[];
  readTotalsAloud: boolean;
  learningPaused: boolean;
}

export interface LearnedPatch {
  spiceLevel?: SpiceLevel;
  removeFavourite?: string; // LearnedItem.id
  budget?: { minPaise: number; maxPaise: number };
  addAvoid?: string;
  removeAvoid?: string; // LearnedItem.id
  readTotalsAloud?: boolean;
  learningPaused?: boolean;
}

export interface NudgeResponse {
  nudge: ProactiveNudge | null;
}
export interface LearnedResponse {
  learned: LearnedProfile;
  said?: string;
}

// ---------- In-memory panel facts (survive hot reload) ----------

interface Meta {
  told: Set<string>; // keys the customer set by hand: "spice", "budget", "avoid:<x>", "like:<x>"
  hiddenDishes: Set<string>;
  budget?: { minPaise: number; maxPaise: number };
  readTotalsAloud: boolean;
  learningPaused: boolean;
  forgotAt?: string; // ignore order history before this
}
const g = globalThis as typeof globalThis & { __nwLearnedMeta?: Map<string, Meta> };
function meta(customerId: string): Meta {
  g.__nwLearnedMeta ??= new Map();
  let m = g.__nwLearnedMeta.get(customerId);
  if (!m) {
    m = { told: new Set(), hiddenDishes: new Set(), readTotalsAloud: false, learningPaused: false };
    g.__nwLearnedMeta.set(customerId, m);
  }
  return m;
}
/** Dev reset hook: forget panel facts too. */
export function resetLearnedMeta(): void {
  g.__nwLearnedMeta?.clear();
}

// ---------- Helpers ----------

const istHour = (ms: number) => new Date(ms + IST_MS).getUTCHours() + new Date(ms + IST_MS).getUTCMinutes() / 60;
const istDay = (ms: number) => new Date(ms + IST_MS).getUTCDay();
function hourLabel(ms: number): string {
  const h = Math.floor(istHour(ms)) % 24;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${h < 12 ? "am" : "pm"}`;
}
const hourGap = (a: number, b: number) => Math.min(Math.abs(a - b), 24 - Math.abs(a - b));
const sameLines = (a: Array<{ dishId: string; qty: number }>, b: Array<{ dishId: string; qty: number }>) =>
  a.length === b.length && a.every((l) => b.some((x) => x.dishId === l.dishId && x.qty === l.qty));
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const roundTo = (paise: number, step = 5000) => Math.max(step, Math.round(paise / step) * step);

function history(c: Customer) {
  const m = meta(c.id);
  return m.forgotAt ? c.orderHistory.filter((h) => h.placedAt > m.forgotAt!) : c.orderHistory;
}

// ---------- Nudge ----------

export function proactiveNudge(orders: OrdersService, customerId: string, nowMs: number): ProactiveNudge | null {
  const c = orders.getCustomer(customerId);
  if (!c) return null;
  const hourNow = istHour(nowMs);
  if (hourNow >= 1 && hourNow < 6) return null;
  const hist = history(c);
  const usual = orders.getUsuals(customerId).find((u) => u.timesOrdered >= 3);
  if (!usual) return null;
  const matches = hist.filter((h) => h.restaurantId === usual.restaurantId && sameLines(h.lines, usual.lines));
  if (matches.length < 3) return null;
  const atThisHour = matches.filter((h) => hourGap(istHour(Date.parse(h.placedAt)), hourNow) <= 2);
  if (atThisHour.length < 3) return null;

  const found = orders.getRestaurant(usual.restaurantId);
  if (!found || !isOpenAt(found.restaurant.openHours, nowMs)) return null;
  const dishes = usual.lines.map((l) => orders.getDish(l.dishId));
  if (dishes.some((d) => !d || !d.available)) return null;

  let quote;
  try {
    quote = orders.quote(orders.buildCart(customerId, usual.restaurantId, usual.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
  } catch {
    return null;
  }

  const day = istDay(nowMs);
  const lastSameDay = hist.filter((h) => istDay(Date.parse(h.placedAt)) === day).slice(0, 6);
  const onDay = lastSameDay.filter((h) => matches.includes(h)).length;
  const why =
    onDay >= 2
      ? `You've had this ${onDay} of the last ${lastSameDay.length} ${DAYS[day]}s.`
      : `You've had this ${plural(matches.length, "time")}, ${atThisHour.length === matches.length ? "always" : "mostly"} at this hour.`;

  // Lead with the main dish (course, then price), not the coffee.
  const MAINS = ["main", "combo", "rice"];
  const order = usual.lines
    .map((l, i) => ({ l, d: dishes[i]! }))
    .sort((a, b) => Number(MAINS.includes(b.d.course)) - Number(MAINS.includes(a.d.course)) || b.d.pricePaise - a.d.pricePaise);
  const main = order[0]!.l;
  return {
    usualId: usual.id,
    eyebrow: `${DAYS[day]}, ${hourLabel(nowMs)}`,
    question: `Your usual ${main.name.toLowerCase()}?`,
    restaurant: { id: found.restaurant.id, name: found.restaurant.name, area: found.restaurant.area, cuisines: found.restaurant.cuisines },
    lines: order.map(({ l, d }) => ({ dishId: l.dishId, name: l.name, qty: l.qty, diet: d.diet })),
    why,
    grandTotalPaise: quote.bill.grandTotalPaise,
    eta: quote.eta,
    lastTotalPaise: matches[0]?.grandTotalPaise,
  };
}

// ---------- Learned panel ----------

export function learnedProfile(orders: OrdersService, customerId: string): LearnedProfile {
  const c = orders.getCustomer(customerId);
  if (!c) throw Object.assign(new Error("Customer not found."), { code: "not_found" });
  const m = meta(customerId);
  const tp = c.tasteProfile;
  const hist = history(c);
  const fromOrders = (n: number) => `from ${plural(n, "order")}`;

  // Favourites: dishes ordered 2+ times, then likes from the profile.
  const counts = new Map<string, number>();
  for (const h of hist) for (const l of h.lines) counts.set(l.dishId, (counts.get(l.dishId) ?? 0) + 1);
  const favourites: LearnedItem[] = [...counts.entries()]
    .filter(([id, n]) => n >= 2 && !m.hiddenDishes.has(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .flatMap(([id, n]) => {
      const d = orders.getDish(id);
      return d ? [{ id: `dish:${id}`, label: d.name, source: fromOrders(n) }] : [];
    });
  for (const like of tp.likes) {
    favourites.push({ id: `like:${like}`, label: cap(like), source: m.told.has(`like:${like}`) ? "you told me" : "from your profile" });
  }

  // Budget: what one order usually comes to, unless the customer set it.
  let budget: LearnedProfile["budget"] = null;
  if (m.budget) budget = { ...m.budget, source: "you told me" };
  else if (hist.length >= 2) {
    const totals = hist.slice(0, 10).map((h) => h.grandTotalPaise).sort((a, b) => a - b);
    const lo = totals[Math.floor(totals.length * 0.2)]!;
    const hi = totals[Math.ceil(totals.length * 0.8) - 1]!;
    budget = { minPaise: roundTo(lo), maxPaise: Math.max(roundTo(lo), roundTo(hi)), source: fromOrders(Math.min(hist.length, 10)) };
  } else if (tp.usualBudgetPerPersonPaise && !m.forgotAt) {
    const b = tp.usualBudgetPerPersonPaise;
    budget = { minPaise: roundTo(b * 0.8), maxPaise: roundTo(b * 1.2), source: "from your profile" };
  }

  return {
    allergens: tp.allergens,
    diet: tp.diet,
    spice: { level: tp.spiceLevel, source: m.told.has("spice") ? "you told me" : "from your profile" },
    favourites,
    budget,
    avoid: tp.dislikes.map((d) => ({ id: `avoid:${d}`, label: cap(d), source: m.told.has(`avoid:${d}`) ? "you told me" : "from your profile" })),
    readTotalsAloud: m.readTotalsAloud,
    learningPaused: m.learningPaused,
  };
}

const SPICE_WORD = ["no spice", "mild", "medium", "hot", "very hot"];

export function updateLearned(orders: OrdersService, customerId: string, p: LearnedPatch): { learned: LearnedProfile; said: string } {
  const c = orders.getCustomer(customerId);
  if (!c) throw Object.assign(new Error("Customer not found."), { code: "not_found" });
  const m = meta(customerId);
  const tp = c.tasteProfile;
  let said = "Got it.";
  if (p.spiceLevel !== undefined) {
    orders.updateTasteProfile(customerId, { spiceLevel: p.spiceLevel });
    m.told.add("spice");
    said = `Got it. ${cap(SPICE_WORD[p.spiceLevel]!)} from now on.`;
  }
  if (p.removeFavourite) {
    const [kind, key] = splitId(p.removeFavourite);
    if (kind === "dish") m.hiddenDishes.add(key);
    if (kind === "like") orders.updateTasteProfile(customerId, { likes: tp.likes.filter((x) => x !== key) });
    said = "Got it. I'll stop leaning on that.";
  }
  if (p.budget) {
    const lo = Math.min(p.budget.minPaise, p.budget.maxPaise);
    const hi = Math.max(p.budget.minPaise, p.budget.maxPaise);
    m.budget = { minPaise: lo, maxPaise: hi };
    m.told.add("budget");
    orders.updateTasteProfile(customerId, { usualBudgetPerPersonPaise: Math.round((lo + hi) / 2 / 100) * 100 });
    said = "Got it. I'll aim for that.";
  }
  if (p.addAvoid) {
    const x = p.addAvoid.trim().toLowerCase().slice(0, 40);
    if (x) {
      const cur = orders.getCustomer(customerId)!.tasteProfile.dislikes;
      if (!cur.includes(x)) orders.updateTasteProfile(customerId, { dislikes: [...cur, x] });
      m.told.add(`avoid:${x}`);
      said = `Got it. No more ${x}.`;
    }
  }
  if (p.removeAvoid) {
    const [, key] = splitId(p.removeAvoid);
    const cur = orders.getCustomer(customerId)!.tasteProfile.dislikes;
    orders.updateTasteProfile(customerId, { dislikes: cur.filter((x) => x !== key) });
    said = `Got it. ${cap(key)} is back on.`;
  }
  if (p.readTotalsAloud !== undefined) {
    m.readTotalsAloud = p.readTotalsAloud;
    said = p.readTotalsAloud ? "I'll read totals aloud." : "Totals stay on screen only.";
  }
  if (p.learningPaused !== undefined) {
    m.learningPaused = p.learningPaused;
    said = p.learningPaused ? "Learning paused." : "Learning back on.";
  }
  return { learned: learnedProfile(orders, customerId), said };
}

/** Clears everything learned. Allergies and diet stay: they are set on purpose, never learned. */
export function forgetEverything(orders: OrdersService, customerId: string): LearnedProfile {
  const c = orders.getCustomer(customerId);
  if (!c) throw Object.assign(new Error("Customer not found."), { code: "not_found" });
  // The contract cannot unset the budget; the panel stops showing it (forgotAt).
  orders.updateTasteProfile(customerId, { likes: [], dislikes: [], spiceLevel: 2 });
  const m = meta(customerId);
  const paused = m.learningPaused;
  g.__nwLearnedMeta!.set(customerId, {
    told: new Set(),
    hiddenDishes: new Set(),
    readTotalsAloud: false,
    learningPaused: paused,
    forgotAt: new Date().toISOString(),
  });
  return learnedProfile(orders, customerId);
}

function splitId(id: string): [string, string] {
  const i = id.indexOf(":");
  return [id.slice(0, i), id.slice(i + 1)];
}
function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
