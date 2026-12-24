// Ready when you open (round 8, decision 0005). Owner: Liang.
// When there is a clear pattern (the same order placed 2 or more times), home opens on that order,
// priced by a fresh quote, with one true reason and what changed since last time. No pattern:
// null, and home stays as it is (silence beats a guess). Deterministic, no model call, ₹0.
//
// Re-checked in code on every call: diet, allergens, Jain, vegan and availability (stillSafe /
// dishFits), the kitchen's hours, and the price (a new cart and quote each time). A dish the
// customer marked "not for me" is never offered. Paying still needs the customer's tap: this
// only returns a quote; the UI's "Order again" opens the bill.
import type { Customer, Dish, DishHit, OrderHistoryEntry, OrdersService, Quote, ReadyReorder, Restaurant } from "@newworld/orders/types";
import { COURSE_RANK, DAYS, dishFits, ist, key, openAt, slotOf, type IstTime } from "./nudge.ts";
import { lovedLine, lovedNote, notForMeIds, readNotes } from "./notes.ts";
import { GuardedTools, newConversation, rupees } from "./guard.ts";
import { collectHits } from "./rules.ts";
import { DISH_FORMS, NONVEG_WORDS } from "./language/lexicon.ts";

export type { ReadyReorder } from "@newworld/orders/types";

/** The same order this many times is a pattern. */
export const READY_MIN_TIMES = 2;

interface Pattern {
  restaurantId: string;
  lines: Array<{ dishId: string; qty: number }>;
  entries: OrderHistoryEntry[];
  last: OrderHistoryEntry;
}

const SLOT_SAY = { breakfast: "at breakfast", lunch: "at lunch", snack: "in the evening", dinner: "at dinner" } as const;

/** Repeat orders (same restaurant, same lines), strongest first: most times, then most recent. */
function patterns(history: OrderHistoryEntry[]): Pattern[] {
  const byKey = new Map<string, Pattern>();
  for (const h of history) {
    const k = `${h.restaurantId}|${key(h.lines)}`;
    const p = byKey.get(k);
    if (p) {
      p.entries.push(h);
      if (h.placedAt > p.last.placedAt) p.last = h;
    } else byKey.set(k, { restaurantId: h.restaurantId, lines: h.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), entries: [h], last: h });
  }
  return [...byKey.values()]
    .filter((p) => p.entries.length >= READY_MIN_TIMES)
    .sort((a, b) => b.entries.length - a.entries.length || b.last.placedAt.localeCompare(a.last.placedAt));
}

/** "You've ordered this 3 times · most often on Fridays". Only what the history shows. */
export function reasonFor(entries: OrderHistoryEntry[]): string {
  const base = `You've ordered this ${entries.length} times`;
  const times = entries.map((h) => ist(new Date(h.placedAt)));
  const top = <K>(xs: K[]): { k: K; n: number } | undefined => {
    const m = new Map<K, number>();
    for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
    const s = [...m].sort((a, b) => b[1] - a[1]);
    // A "most often" needs at least 2 and a clear winner.
    return s[0] && s[0][1] >= 2 && (s.length === 1 || s[0][1] > s[1]![1]) ? { k: s[0][0], n: s[0][1] } : undefined;
  };
  const day = top(times.map((t) => t.day));
  if (day) return `${base} · most often on ${DAYS[day.k]}s`;
  const slot = top(times.map((t) => slotOf(t.hour)).filter((s) => s !== null));
  if (slot) return `${base} · most often ${SLOT_SAY[slot.k!]}`;
  return base;
}

/** What it cost last time, before any wallet credit (so a credit never reads as a price rise). */
export function preCreditTotal(h: OrderHistoryEntry): number | undefined {
  const t = h.grandTotalPaise + (h.creditPaise ?? 0);
  return t > 0 ? t : undefined;
}

/** "₹20 more than last time" | "₹15 less than last time" | "Same price as last time". */
export function changedLine(nowPaise: number, lastPaise: number | undefined, than = "last time"): string | undefined {
  if (!lastPaise) return undefined;
  const d = nowPaise - lastPaise;
  if (d === 0) return `Same price as ${than}`;
  return `${rupees(Math.abs(d))} ${d > 0 ? "more" : "less"} than ${than}`;
}

/**
 * What the meal costs now, before wallet credit. The quote already takes credit off, and last time's
 * total is pre-credit too, so credit never reads as a price drop ("₹50 less than last time").
 */
function priceOf(q: Quote): number {
  return q.bill.grandTotalPaise + (q.bill.creditPaise ?? 0);
}

function sortMainFirst<T extends { dishId: string }>(orders: OrdersService, lines: T[]): T[] {
  const rank = (id: string) => COURSE_RANK.indexOf(orders.getDish(id)?.course ?? "drink");
  return [...lines].sort((a, b) => rank(a.dishId) - rank(b.dishId));
}

function priceUsual(orders: OrdersService, customerId: string, p: Pattern): Quote | undefined {
  try {
    return orders.quote(orders.buildCart(customerId, p.restaurantId, p.lines).id);
  } catch {
    return undefined; // closed by the service's clock, or no longer orderable: treat as closed
  }
}

/**
 * At most one ready order for right now, or null.
 * `now` decides which kitchens are open (and lets tests and `?now=` pin the time).
 */
export function readyReorder(orders: OrdersService, customerId: string, now: Date | number = new Date()): ReadyReorder | null {
  const c = orders.getCustomer(customerId);
  if (!c || c.allergyCheck === undefined) return null; // round 9: never before the allergy question
  const t = ist(typeof now === "number" ? new Date(now) : now);
  // "Forget what you learned" also forgets the habits a guess is built from.
  const forgottenAt = orders.getTasteInsights(customerId).forgottenAt;
  const history = forgottenAt ? c.orderHistory.filter((h) => h.placedAt > forgottenAt) : c.orderHistory;
  const notes = readNotes(orders, customerId);
  const notForMe = notForMeIds(notes);

  // Safe patterns only: every dish still exists and fits diet, allergens, Jain and vegan, and
  // none was marked "not for me". An unsafe usual is never shown, not even as a fallback source.
  const safe = patterns(history).filter((p) =>
    p.lines.every((l) => {
      const d = orders.getDish(l.dishId);
      return !!d && dishFits(d, c) && !notForMe.has(l.dishId);
    }),
  );
  if (!safe.length) return null;

  // The strongest pattern that can be ordered right now.
  for (const p of safe) {
    const r = orders.getRestaurant(p.restaurantId)?.restaurant;
    if (!r || !openAt(r.openHours, t.minutes)) continue;
    if (p.lines.some((l) => !orders.getDish(l.dishId)!.available)) continue;
    const q = priceUsual(orders, customerId, p);
    if (!q) continue;
    return usualReady(orders, c, p, r, q, notes);
  }

  // None can: the strongest one's kitchen is closed (or a dish is off), so the closest safe match elsewhere.
  const p = safe[0]!;
  const r = orders.getRestaurant(p.restaurantId)?.restaurant;
  if (!r) return null;
  return closedFallback(orders, c, p, r, t, notForMe, notes);
}

function usualReady(orders: OrdersService, c: Customer, p: Pattern, r: Restaurant, q: Quote, notes: ReturnType<typeof readNotes>): ReadyReorder {
  const k = key(p.lines);
  const usual = orders.getUsuals(c.id).find((u) => u.restaurantId === p.restaurantId && key(u.lines) === k);
  const lines = sortMainFirst(orders, q.lines);
  const loved = lovedNote(notes, lines[0]?.dishId);
  const last = preCreditTotal(p.last);
  return {
    kind: "usual",
    ...(usual ? { usualId: usual.id } : {}),
    restaurant: { id: r.id, name: r.name, area: r.area },
    lines: lines.map((l) => ({ dishId: l.dishId, name: l.name, qty: l.qty, diet: orders.getDish(l.dishId)!.diet })),
    quoteId: q.id,
    bill: q.bill,
    eta: q.eta,
    reason: reasonFor(p.entries),
    ...(loved ? { lovedLine: lovedLine(loved) } : {}),
    ...(changedLine(priceOf(q), last) ? { changed: changedLine(priceOf(q), last) } : {}),
    ...(last ? { lastTotalPaise: last } : {}),
  };
}

/** Cuisines a customer would accept in place of each other when their kitchen is closed. */
const CUISINE_FAMILIES: string[][] = [
  ["south indian", "kerala", "andhra", "mangalorean", "coastal", "chettinad", "udupi"],
  ["north indian", "punjabi", "mughlai", "kebabs", "biryani", "awadhi"],
  ["chinese", "indo-chinese", "thai", "pan-asian", "asian"],
  ["healthy", "salads", "bowls", "cafe", "continental", "breakfast"],
  ["gujarati", "rajasthani", "jain"],
  ["pizza", "italian"],
];

function cap(s: string): string {
  return s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function formsOf(name: string): string[] {
  const n = name.toLowerCase();
  return [...DISH_FORMS].filter((f) => new RegExp(`\\b${f}`).test(n));
}

/**
 * The closest safe match at another kitchen that is open now: the same dish form first (another
 * biryani), else the same cuisine; the same protein and a similar price break ties. Every hit comes
 * from the guarded menu search (diet and allergens), then Jain/vegan, availability, hours and
 * "not for me" are checked again here. Null when nothing is close: silence beats a stretch.
 */
function closedFallback(
  orders: OrdersService,
  c: Customer,
  p: Pattern,
  usualR: Restaurant,
  t: IstTime,
  notForMe: Set<string>,
  notes: ReturnType<typeof readNotes>,
): ReadyReorder | null {
  const main = orders.getDish(sortMainFirst(orders, p.lines)[0]!.dishId)!;
  const mainQty = p.lines.find((l) => l.dishId === main.id)!.qty;
  const feeds = main.serves * mainQty;
  const forms = formsOf(main.name);
  const protein = NONVEG_WORDS.filter((w) => main.name.toLowerCase().includes(w));
  const cuisines = new Set(usualR.cuisines.map((x) => x.toLowerCase()));
  const family = new Set(CUISINE_FAMILIES.filter((f) => f.some((x) => cuisines.has(x))).flat());
  const tools = new GuardedTools(orders, c, newConversation(c.id));
  // Only a dish is off and the kitchen is open: a swap from the same kitchen is allowed (and keeps the rest of the order).
  const unavailable = p.lines.map((l) => orders.getDish(l.dishId)!).find((d: Dish) => !d.available);
  const open = openAt(usualR.openHours, t.minutes);
  const sameKitchenOk = open && !!unavailable;

  const scored: Array<{ h: DishHit; score: number; form?: string; cuisine?: string; related?: string }> = [];
  for (const h of collectHits(tools, { kind: "order", keywords: [], allergens: [] })) {
    const d = h.dish;
    if ((h.restaurant.id === usualR.id && !sameKitchenOk) || notForMe.has(d.id) || !d.available || !dishFits(d, c)) continue;
    if (!["main", "combo", "rice"].includes(d.course) || d.serves > feeds) continue;
    const r = orders.getRestaurant(h.restaurant.id)?.restaurant;
    if (!r || !openAt(r.openHours, t.minutes)) continue;
    const form = forms.find((f) => new RegExp(`\\b${f}`).test(d.name.toLowerCase()));
    const cuisine = h.restaurant.cuisines.find((x) => cuisines.has(x.toLowerCase()));
    const related = cuisine ? undefined : h.restaurant.cuisines.find((x) => family.has(x.toLowerCase()));
    if (!form && !cuisine && !related) continue;
    let score = (form ? 10 : 0) + (cuisine ? 3 : related ? 1.5 : 0);
    if (d.course === main.course) score += 1;
    score -= 0.5 * Math.abs(d.spiceLevel - main.spiceLevel);
    if (protein.length && protein.every((w) => d.name.toLowerCase().includes(w))) score += 4;
    if (d.diet === main.diet) score += 1;
    score -= Math.abs(d.pricePaise - main.pricePaise) / 10_000;
    score -= 0.3 * h.distanceKm;
    scored.push({ h, score, form, cuisine, related });
  }
  scored.sort((a, b) => b.score - a.score || a.h.dish.id.localeCompare(b.h.dish.id));

  const line = open && unavailable ? `${unavailable.name} is off the menu right now. Closest safe match:` : `${usualR.name} is closed now. Closest safe match:`;
  const last = preCreditTotal(p.last);

  for (const s of scored.slice(0, 5)) {
    const d = s.h.dish;
    const qty = Math.max(1, Math.ceil(feeds / d.serves));
    // Same kitchen: the swap replaces the main and keeps the rest of the usual (the naan stays). Every line
    // must have come back from the guarded menu search above, or buildCart refuses it.
    const same = s.h.restaurant.id === usualR.id;
    const cartLines = same
      ? [{ dishId: d.id, qty }, ...p.lines.filter((l) => l.dishId !== main.id && orders.getDish(l.dishId)!.available)]
      : [{ dishId: d.id, qty }];
    let q: Quote;
    try {
      q = tools.quote(tools.buildCart(s.h.restaurant.id, cartLines).id);
    } catch {
      continue;
    }
    const loved = lovedNote(notes, d.id);
    // One true reason: the same dish form, the same cuisine, or a neighbouring one, and how far.
    const reason = same
      ? `From ${usualR.name}, your usual place`
      : s.form
      ? `A ${s.form} like your usual, ${s.h.distanceKm} km away`
      : s.cuisine
        ? `${cap(s.cuisine)} like your usual, ${s.h.distanceKm} km away`
        : `${cap(s.related!)}, near your usual ${cap(usualR.cuisines[0] ?? "food")}`;
    const changed = changedLine(priceOf(q), last, "your usual");
    return {
      kind: "closed_fallback",
      restaurant: { id: s.h.restaurant.id, name: s.h.restaurant.name, area: s.h.restaurant.area },
      lines: sortMainFirst(orders, q.lines).map((l) => ({ dishId: l.dishId, name: l.name, qty: l.qty, diet: orders.getDish(l.dishId)!.diet })),
      quoteId: q.id,
      bill: q.bill,
      eta: q.eta,
      reason,
      ...(loved ? { lovedLine: lovedLine(loved) } : {}),
      ...(changed ? { changed } : {}),
      ...(last ? { lastTotalPaise: last } : {}),
      closed: { usualName: main.name, restaurantName: usualR.name, line },
    };
  }
  return null;
}
