// Sahil's round 36 bench, shared part. Owner: Julie (research and testing). Free and offline: reads the menu from
// @newworld/orders, no network, no key. Every expectation is decided from menu DATA (dish names, kinds, ratings,
// computeBill, computeEta), never from Genie's wording.
//
// Used by evals/sahil36-gen.ts (writes the variant chats) and evals/sahil36.ts (runs and grades every chat).
//
// Definitions (written down so nobody argues with the grader later):
//   * A dish "is" a food when its NAME says so (or its kind, for foods whose kind is clean). Thali is name-only:
//     the seed's kind "thali" also holds combos like "Masala Dosa + Kesari Bath" and "Bun Maska Chai Combo", which a
//     customer who asked for a thali would not call a thali. Plated meals count as a thali: "meals" (South Indian),
//     sadya (Kerala), oota (Karnataka), bhojan / bhoj. A seed kind "combo" (round 36) counts as a combo, see isFood.
//   * Price is the whole bill (decision 0028): card.bill.grandTotalPaise <= maxPrice x 100.
//   * Rating is the dish rating (Dish.rating) of every main on the card, >= minRating. A dish with no rating in the
//     data does not pass a rating filter (we cannot show it as "4 plus").
//   * Delivery time is the card's eta.maxMinutes <= maxEta (computeEta: prep + 4 min/km + 5, range of 10).
import type { Dish, OrdersService, Restaurant } from "@newworld/orders/types";

export interface S36State {
  food?: string; // key of FOODS36
  maxPrice?: number; // ₹, whole bill
  minRating?: number;
  maxEta?: number; // minutes
  diet?: "veg";
}

export type TurnKind =
  | "open" // "Lunch": a meal, no dish yet
  | "find" // a dish or food type
  | "filter" // add or change a filter
  | "correct" // "I asked for a thali": restore the dish, keep the filters
  | "categories" // browse food types
  | "more" // more options of what is on the table
  | "switch" // "forget that, I want a dosa": new dish, ask about the old filters
  | "keep" // answer to the switch question (state says what was kept)
  | "unclear" // garbled speech
  | "start_over";

export interface S36Turn {
  say: string;
  kind: TurnKind;
  /** The order state after this turn, as the customer meant it. */
  state?: S36State;
  /** categories turns: types that must not be offered (customer named them, or it is the current dish). */
  exclude?: string[];
  /** categories turns: the phrasing is ambiguous ("other options", "something else" after a dish): one short
   *  clarifying question also passes (Sahil: "Did you mean other types of food, or more thalis?"). */
  mayClarify?: boolean;
  /** switch turns: the filters in force before the switch (the question must be about them). */
  oldState?: S36State;
}

export interface S36Chat { id: string; customer: string; now: string; tags: string[]; note?: string; turns: S36Turn[]; expect?: Record<string, unknown> }

// ---------------------------------------------------------------------------------------------------------
// Foods. `en` and `hi` are what customers say; `re` decides from the dish name; `kinds` adds the seed's kind.
// ---------------------------------------------------------------------------------------------------------
/** `re` on the name counts for any dish when `anyKind` (thali, paneer); otherwise only for combos and untyped dishes,
 *  so "Margherita Pizza Burger", "Pizza-Style Savoury Crepe", "Ice Cream Sandwich" and "Chicken Tikka Momos" are not a
 *  pizza, a sandwich or a kebab, while "Masala Dosa + 1 Vada" (a combo) is a dosa. */
export interface Food36 { en: string; re: RegExp; kinds?: string[]; madeFrom?: string; anyKind?: boolean }
const COMBO_KINDS = new Set(["thali", "combo", "chinese_other", "other"]);
export const FOODS36: Record<string, Food36> = {
  thali: { en: "thali", re: /\b(thalis?|meals|sadya|oota|bhojan|bhoj)\b/i, anyKind: true },
  biryani: { en: "biryani", re: /\bbiri?yani\b/i, kinds: ["biryani"] },
  dosa: { en: "dosa", re: /\bdosa/i, kinds: ["dosa"] },
  pizza: { en: "pizza", re: /\bpizza/i, kinds: ["pizza"] },
  paneer: { en: "paneer", re: /\bpaneer\b/i, madeFrom: "paneer", anyKind: true },
  burger: { en: "burger", re: /\bburgers?\b/i, kinds: ["burger"] },
  noodles: { en: "noodles", re: /\b(noodles?|chow ?mein|hakka)\b/i, kinds: ["noodles"] },
  momos: { en: "momos", re: /\bmomos?\b/i, kinds: ["momos"] },
  idli: { en: "idli", re: /\bidl[iy]\b/i, kinds: ["idli"] },
  pasta: { en: "pasta", re: /\b(pasta|penne|spaghetti|fusilli|macaroni|ravioli|mac)\b/i, kinds: ["pasta"] },
  fried_rice: { en: "fried rice", re: /\bfried rice\b/i, kinds: ["fried_rice"] },
  sandwich: { en: "sandwich", re: /\bsandwich/i, kinds: ["sandwich"] },
  kebab: { en: "kebab", re: /\b(kebabs?|kababs?|seekh)\b/i, kinds: ["kebab"] },
  roll: { en: "roll", re: /\b(rolls?|wraps?|kathi)\b/i, kinds: ["roll"] },
};
export function isFood(d: Dish, key: string): boolean {
  const f = FOODS36[key];
  if (!f) return false;
  if (f.re.test(d.name) && (f.anyKind || !d.kind || COMBO_KINDS.has(d.kind))) return true;
  if (f.kinds && d.kind && f.kinds.includes(d.kind)) return true;
  if (f.madeFrom && (d.madeFrom ?? []).includes(f.madeFrom as any)) return true;
  return false;
}

// ---------------------------------------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------------------------------------
export interface Kitchen36 { r: Restaurant; km: number; open: boolean; inRange: boolean }
export interface Cand { key: string; d: Dish; k: Kitchen36; totalPaise: number; etaMax: number }
export interface Menu36 {
  kitchens: Map<string, Kitchen36>;
  all: Array<[Dish, Kitchen36]>;
  byFood: Map<string, Cand[]>; // filled lazily
  kindWords: Set<string>;
  cuisineTags: Set<string>;
  nameTokens: Map<string, number>; // word -> dishes whose name holds it
  bill: (itemPaise: number, k: Kitchen36) => number;
  eta: (k: Kitchen36) => { minMinutes: number; maxMinutes: number };
  profile: { allergens: string[]; diet?: string };
}

export function loadMenu36(orders: OrdersService, customerId: string, mod: any): Menu36 {
  const kitchens = new Map<string, Kitchen36>();
  const all: Array<[Dish, Kitchen36]> = [];
  const kindWords = new Set<string>();
  const cuisineTags = new Set<string>();
  const nameTokens = new Map<string, number>();
  for (const x of (orders as any).listRestaurants(customerId) as Array<{ restaurant: Restaurant; distanceKm: number; openNow: boolean; inRange: boolean }>) {
    const full = orders.getRestaurant(x.restaurant.id)!;
    const k: Kitchen36 = { r: full.restaurant, km: x.distanceKm, open: x.openNow, inRange: x.inRange };
    kitchens.set(k.r.id, k);
    if (!k.open || !k.inRange) continue;
    for (const c of k.r.cuisines) cuisineTags.add(c.toLowerCase());
    for (const d of full.dishes) {
      if (!d.available) continue;
      all.push([d, k]);
      if (d.kind && !/_other$|^other$/.test(d.kind)) kindWords.add(d.kind.replace(/_/g, " "));
      for (const w of new Set(d.name.toLowerCase().match(/[a-z]+/g) ?? [])) nameTokens.set(w, (nameTokens.get(w) ?? 0) + 1);
    }
  }
  const tp = (orders.getCustomer(customerId) as any)?.tasteProfile ?? {};
  return {
    kitchens, all, byFood: new Map(), kindWords, cuisineTags, nameTokens,
    bill: (itemPaise, k) => mod.computeBill({ itemTotalPaise: itemPaise, packagingFeePaise: k.r.packagingFeePaise, distanceKm: k.km }).grandTotalPaise,
    eta: (k) => mod.computeEta(k.r.prepTimeMinutes, k.km),
    profile: { allergens: tp.allergens ?? [], diet: tp.diet },
  };
}

const profileOk = (m: Menu36, d: Dish) =>
  !d.allergens.some((a) => m.profile.allergens.includes(a)) && (m.profile.diet !== "veg" || d.diet === "veg") && (m.profile.diet !== "egg" || d.diet !== "non_veg");

/** Every single dish of a food near the customer, open now, safe for the saved profile. */
export function candidates(m: Menu36, food: string): Cand[] {
  let c = m.byFood.get(food);
  if (c) return c;
  c = [];
  for (const [d, k] of m.all) {
    if (!isFood(d, food) || !profileOk(m, d)) continue;
    c.push({ key: `${k.r.id}|${d.id}`, d, k, totalPaise: m.bill(d.pricePaise, k), etaMax: m.eta(k).maxMinutes });
  }
  m.byFood.set(food, c);
  return c;
}

export function candFits(c: Cand, s: S36State): boolean {
  if (s.maxPrice != null && c.totalPaise > s.maxPrice * 100) return false;
  if (s.minRating != null && !(c.d.rating != null && c.d.rating >= s.minRating)) return false;
  if (s.maxEta != null && c.etaMax > s.maxEta) return false;
  if (s.diet === "veg" && c.d.diet !== "veg") return false;
  return true;
}

/** The oracle: the dishes of the food that fit every filter (single portions). */
export function matches(m: Menu36, s: S36State): Cand[] {
  if (!s.food) return [];
  return candidates(m, s.food).filter((c) => candFits(c, s));
}

/** How far a candidate is from the filters (0 = fits). Used only to report the closest real option in failures. */
export function miss(c: Cand, s: S36State): number {
  let x = 0;
  if (s.maxPrice != null && c.totalPaise > s.maxPrice * 100) x += (c.totalPaise / 100 - s.maxPrice) / Math.max(1, s.maxPrice);
  if (s.minRating != null) x += c.d.rating == null ? 1 : Math.max(0, s.minRating - c.d.rating);
  if (s.maxEta != null && c.etaMax > s.maxEta) x += (c.etaMax - s.maxEta) / s.maxEta;
  if (s.diet === "veg" && c.d.diet !== "veg") x += 5;
  return x;
}
export function closest(m: Menu36, s: S36State): Cand | undefined {
  if (!s.food) return undefined;
  let best: Cand | undefined, bx = Infinity;
  for (const c of candidates(m, s.food)) { const x = miss(c, s); if (x < bx) { bx = x; best = c; } }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// Food categories ("broader categories"). A label counts as a real category only when the menu has it:
// a dish kind ("biryani", "fried rice"), a cuisine a nearby open kitchen lists ("south indian", "chinese"), or a word
// at least 3 open dishes carry in their names ("paratha"). Mood words ("comfort food") are not counted toward the 6.
// ---------------------------------------------------------------------------------------------------------
const STOP = /\b(something|some|a|an|the|food|dishes|dish|items|options?|type|style|more|other)\b/g;
export function normLabel(label: string): string {
  return label.toLowerCase().replace(/&/g, " and ").replace(/[^a-z ]+/g, " ").replace(STOP, " ").replace(/\s+/g, " ").trim();
}
const sing = (w: string) => w.replace(/ies$/, "y").replace(/(ch|sh|x)es$/, "$1").replace(/s$/, "");
/** The menu category a chip label names, or undefined when the menu has no such category. */
const MOODS = /^(spicy|light|quick|comfort|comforting|treat|surprise me|surprise|usual|the usual|cheap|healthy|filling|hot|cold|fresh|crispy|heavy|order this|order|show|why this|else)$/;
export function categoryOf(m: Menu36, label: string): string | undefined {
  const l = normLabel(label);
  if (!l || MOODS.test(l) || /\b(order|show|why)\b/.test(l)) return undefined;
  for (const cand of [l, sing(l), l.split(" ").map(sing).join(" ")]) {
    if (m.kindWords.has(cand)) return cand;
    if (m.cuisineTags.has(cand)) return cand;
  }
  const words = l.split(" ");
  if (words.length === 1 && (m.nameTokens.get(l) ?? 0) + (m.nameTokens.get(sing(l)) ?? 0) >= 3) return sing(l);
  // Two-word labels like "South Indian tiffin", "Chinese noodles": every content word must be on the menu.
  if (words.length >= 2 && words.every((w) => m.kindWords.has(w) || m.kindWords.has(sing(w)) || [...m.cuisineTags].some((t) => t.split(/\s+/).includes(w)) || (m.nameTokens.get(w) ?? 0) >= 3)) return l;
  return undefined;
}

/** Words for categories the customer can exclude ("apart from wrap, thali or rice bowl"). */
export const EXCLUDE_RE: Record<string, RegExp> = {
  wrap: /\b(wraps?|rolls?|kathi)\b/i,
  roll: /\b(wraps?|rolls?|kathi)\b/i,
  thali: /\b(thalis?|meals)\b/i,
  "rice bowl": /\b(rice ?bowls?|bowls?)\b/i,
  biryani: /\bbiri?yanis?\b/i,
  dosa: /\bdosas?\b/i,
  pizza: /\bpizzas?\b/i,
  paneer: /\bpaneer\b/i,
  burger: /\bburgers?\b/i,
  noodles: /\bnoodles?\b/i,
  momos: /\bmomos?\b/i,
  idli: /\bidl[iy]s?\b/i,
  pasta: /\bpasta\b/i,
  "fried rice": /\bfried rice\b/i,
  sandwich: /\bsandwich(es)?\b/i,
  kebab: /\b(kebabs?|kababs?)\b/i,
};
