// Sahil's round 37 bench, shared part. Owner: Julie (research and testing). Free and offline: reads the menu from
// @newworld/orders, no network, no key. Builds on the round 36 menu oracle (sahil36-lib.ts) and adds what round 37
// asks for: cuisines ("North Indian"), taste ("spicy"), diet, exclusions, sub-dishes ("masala dosa") and the default
// rating floor of 4. Every expectation is decided from menu DATA, never from Genie's wording.
//
// Definitions (written down so nobody argues with the grader later):
//   * Price is the whole bill (decision 0028): computeBill(...).grandTotalPaise <= maxPrice x 100.
//   * Rating is the dish rating. Default floor is 4 (Sahil, round 37 §5): a card under 4 fails unless the customer
//     lowered the floor, or Genie said aloud it went lower because nothing else matched (and that was true).
//   * Delivery time is computeEta(...).maxMinutes <= maxEta.
//   * Spicy = Dish.spiceLevel >= 3 ("hot" or "very hot" on the 0-4 scale: 0 none, 1 mild, 2 medium, 3 hot,
//     4 very hot). The scale has no "medium-hot" step; medium (2) is what Genie itself calls "medium spicy", so it is
//     not "spicy". Mild = spiceLevel <= 1.
//   * Vegetarian = Dish.diet === "veg". Non-veg = "non_veg".
//   * A cuisine dish ("North Indian") = a kitchen that lists one of the cuisine's tags, AND a dish kind that belongs to
//     that cuisine (so a North Indian kitchen's pizza or cold coffee is not a North Indian dish), AND a meal course
//     (the dish's course is not drink, dessert, side or bread: those are not a dish suggestion on their own; a
//     stuffed kulcha whose kind is "bread" but whose course is "main" counts).
//   * A taste or diet request with no dish ("something spicy, but vegetarian") = any meal-course dish that fits.
//   * Exclusions ("anything other than biryani, pizza or thali") apply to dishes by the same food test as a search
//     (isFood from round 36), and to category chips by name.
//   * A sub-dish ("masala dosa") = a dish of the parent food whose NAME holds the sub-dish words.
import type { Dish } from "@newworld/orders/types";
import { FOODS36, isFood, type Kitchen36, type Menu36 } from "./sahil36-lib.ts";

export { categoryOf, EXCLUDE_RE, FOODS36, isFood, loadMenu36, normLabel, type Menu36 } from "./sahil36-lib.ts";

/** "egg" = Dish.diet "egg"; "jain" = Dish.jain (no onion, garlic or root vegetables). Round 37, added for José's and
 *  Sundar's hand-written sets. */
export type Diet37 = "veg" | "non_veg" | "egg" | "jain";
export const dietOk = (d: Dish, diet: Diet37 | undefined) => !diet || (diet === "jain" ? !!(d as any).jain : d.diet === diet);
export interface S37State {
  /** A FOODS36 key ("thali") or a SUB37 key ("masala_dosa"). */
  food?: string;
  /** A CUISINES37 key ("north_indian"). */
  cuisine?: string;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  diet?: Diet37;
  spice?: "spicy" | "mild";
  /** FOODS36 or CUISINES37 keys the customer ruled out. Kept until the customer starts over or asks for one. */
  exclude?: string[];
  /** The customer lowered the rating floor in words ("any rating is fine"). */
  anyRating?: boolean;
}

export type TurnKind37 =
  | "broad" // "Something for dinner": categories, no cards
  | "more_cats" // "Do you have more options?" after categories: new categories
  | "exclude_cats" // "Anything other than biryani, pizza or thali?": categories without those
  | "browse" // a cuisine, taste or diet with no dish: dish cards across kitchens
  | "find" // a dish or food type ("A thali", "I want a dosa")
  | "filter" // add or change a filter
  | "refine" // "Actually, make it masala dosa": narrower dish, filters kept
  | "correct" // "I asked for a thali": restore, search again, new reply
  | "switch" // "Forget that, I want a dosa": new dish, old filters cleared
  | "more" // more dish cards of what is on the table
  | "order_first" // "Order the first one": confirm the first card on screen, with the address
  | "unclear"; // garbled speech: one short clarifying question

export interface S37Turn {
  say: string;
  kind: TurnKind37;
  /** The state after this turn, as the customer meant it. */
  state: S37State;
  /** switch turns: the state before (to check the old filters were cleared). */
  oldState?: S37State;
}
export interface S37Chat { id: string; customer: string; now: string; tags: string[]; note?: string; turns: S37Turn[]; expect?: Record<string, unknown> }

// ---------------------------------------------------------------------------------------------------------
// Cuisines, sub-dishes
// ---------------------------------------------------------------------------------------------------------
export interface Cuisine37 { en: string; hi?: string; tags: string[]; kinds: string[] }
export const CUISINES37: Record<string, Cuisine37> = {
  north_indian: { en: "North Indian", tags: ["north indian", "punjabi", "mughlai", "awadhi", "lucknowi", "amritsari", "kashmiri"], kinds: ["curry", "dal", "kebab", "biryani", "thali", "combo", "rice", "dry_fry", "roll", "other", "chaat", "snack", "bowl", "bread"] },
  south_indian: { en: "South Indian", tags: ["south indian", "udupi", "tamil", "chettinad", "kerala", "andhra", "karnataka", "mangalorean", "tiffin", "dosa", "meals", "military hotel", "davangere"], kinds: ["dosa", "idli", "vada", "uttapam", "thali", "combo", "rice", "curry", "biryani", "dry_fry", "other", "snack"] },
  chinese: { en: "Chinese", tags: ["chinese", "indo-chinese"], kinds: ["noodles", "fried_rice", "chinese_other", "manchurian", "momos", "dry_fry", "soup", "combo", "bowl", "dumpling"] },
  italian: { en: "Italian", tags: ["italian", "pasta", "pizza"], kinds: ["pizza", "pasta", "other", "bowl", "snack", "soup", "salad"] },
};
export interface Sub37 { en: string; parent: string; re: RegExp; /** Only these dish kinds (the dish itself, not a pizza or roll named after it). */ kinds?: string[]; /** The dish alone: no "with", "+" or "combo" in the name (Liang, round 37). */ alone?: boolean }
export const SUB37: Record<string, Sub37> = {
  masala_dosa: { en: "masala dosa", parent: "dosa", re: /\bmasala dosa\b/i },
  rava_dosa: { en: "rava dosa", parent: "dosa", re: /\brava\b[^+]*\bdosa\b/i },
  chicken_biryani: { en: "chicken biryani", parent: "biryani", re: /\bchicken\b[^+]*\bbiri?yani\b|\bbiri?yani\b[^+]*\bchicken\b/i },
  veg_biryani: { en: "veg biryani", parent: "biryani", re: /\bveg(etable)?\b[^+]*\bbiri?yani\b/i },
  margherita: { en: "margherita pizza", parent: "pizza", re: /\bmargh?erita\b/i },
  chicken_momos: { en: "chicken momos", parent: "momos", re: /\bchicken\b[^+]*\bmomos?\b/i },
  veg_momos: { en: "veg momos", parent: "momos", re: /\bveg(etable)?\b[^+]*\bmomos?\b/i },
  paneer_roll: { en: "paneer roll", parent: "roll", re: /\bpaneer\b[^+]*\b(roll|wrap)\b/i },
  chicken_burger: { en: "chicken burger", parent: "burger", re: /\bchicken\b[^+]*\bburger\b/i },
  hakka_noodles: { en: "hakka noodles", parent: "noodles", re: /\bhakka\b/i },
  paneer_thali: { en: "paneer thali", parent: "thali", re: /\bpaneer\b[^+]*\bthali\b/i },
  mini_meals: { en: "mini meals", parent: "thali", re: /\bmini\b[^+]*\b(meals|thali)\b/i },
  // Round 37 additions (hand-written sets). The dish itself: a Paneer Tikka Pizza or Seekh Kebab Roll is not one.
  paneer_tikka: { en: "paneer tikka", parent: "paneer", re: /\bpaneer tikka\b/i, kinds: ["kebab", "snack"] },
  seekh_kebab: { en: "seekh kebab", parent: "kebab", re: /\bseekh\b/i, kinds: ["kebab"] },
  // Steve's ruling (Jony's set): a kind the customer names is its own dish.
  kathi_roll: { en: "kathi roll", parent: "roll", re: /\bkathi\b/i },
  grilled_sandwich: { en: "grilled sandwich", parent: "sandwich", re: /\bgrill(?:ed)?\b[^+]*\bsandwich|\bsandwich\b[^+]*\bgrill(?:ed)?\b/i },
  plain_dosa: { en: "plain dosa", parent: "dosa", re: /\bplain\b[^+]*\bdos(?:a|e|ai)\b/i, alone: true },
  paneer_butter_masala: { en: "paneer butter masala", parent: "paneer", re: /\bpaneer butter masala\b|\bbutter paneer masala\b/i, kinds: ["curry"], alone: true },
};
/** Foods with no round 36 key. Chaat = the menu's chaat kind (or "chaat" in the name); pav bhaji = the plate itself,
 *  not a Pav Bhaji Dosa or Pav Bhaji Burger. */
export const FOODS37X: Record<string, { en: string; re: RegExp; test: (d: Dish) => boolean }> = {
  chaat: { en: "chaat", re: /\bchaat\b/i, test: (d) => d.kind === "chaat" || /\bchaat\b/i.test(d.name) },
  pav_bhaji: { en: "pav bhaji", re: /\bpav ?bhaji\b/i, test: (d) => /\bpav ?bhaji\b/i.test(d.name) && (d.kind === "chaat" || d.kind === "combo") },
};
/**
 * Round 37 ranking (Steve, after Sahil's case m): a dish whose NAME holds the asked dish word fits better than a
 * same-kind dish that does not, and ranks first; then rating, popularity, price, ETA. "The asked dish word" uses the
 * bench's own name tests for that dish (SUB37 re, FOODS36 re: whole words, plurals, and the names the search already
 * treats as that dish: "meals"/"oota" for thali, "vegetable" for veg, "seekh" for kebab, "penne" for pasta, "kathi"
 * for roll, "ravioli"/"mac" for pasta). Purely literal words failed real thalis ("Fish Fry Meals", "Karnataka Oota") as "not named thali".
 */
export function namesAsked(name: string, key: string | undefined): boolean {
  if (!key) return false;
  const re = SUB37[key]?.re ?? FOODS37X[key]?.re ?? FOODS36[key]?.re;
  // Only the main part of the name counts (Steve): before any "with", "+" or "combo". "Chilli Baby Corn Gravy with Veg
  // Fried Rice Combo" does not name fried rice; it is a side.
  const main = name.split(/\s+with\s+|\s*\+\s*|\bcombo\b/i)[0] ?? name;
  return !!re && re.test(main);
}
export const foodEn = (k: string) => SUB37[k]?.en ?? FOODS37X[k]?.en ?? FOODS36[k]?.en ?? CUISINES37[k]?.en ?? k;

const MEAL_COURSE = (d: Dish) => !["drink", "dessert", "side", "bread"].includes(d.course);
/** A name that adds something to the dish: "Plain Dosa + Vada", "PBM with 2 Butter Naan", "... Combo". */
const COMBO_NAME = /\s+with\s+|\+|\bcombo\b/i;
export function isFood37(d: Dish, key: string): boolean {
  const x = FOODS37X[key];
  if (x) return x.test(d);
  const s = SUB37[key];
  if (s) return isFood(d, s.parent) && s.re.test(d.name) && (!s.kinds || (!!d.kind && s.kinds.includes(d.kind))) && (!s.alone || !COMBO_NAME.test(d.name));
  return isFood(d, key);
}
export function isCuisine(d: Dish, k: Kitchen36, key: string): boolean {
  const c = CUISINES37[key];
  if (!c || !MEAL_COURSE(d)) return false;
  if (!k.r.cuisines.some((t) => c.tags.includes(t.toLowerCase()))) return false;
  return !!d.kind && c.kinds.includes(d.kind);
}
export const isSpicy = (d: Dish) => d.spiceLevel >= 3;
export const isMild = (d: Dish) => d.spiceLevel <= 1;
/** Card dishes that the customer ruled out (food or cuisine). */
export function excludedBy(d: Dish, k: Kitchen36 | undefined, exclude: string[] | undefined): string | undefined {
  for (const e of exclude ?? []) {
    if (CUISINES37[e] ? k && isCuisine(d, k, e) : isFood37(d, e)) return e;
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------
// The oracle
// ---------------------------------------------------------------------------------------------------------
export interface Cand37 { key: string; d: Dish; k: Kitchen36; totalPaise: number; etaMax: number }
const profileOk = (m: Menu36, d: Dish) =>
  !d.allergens.some((a) => m.profile.allergens.includes(a)) && (m.profile.diet !== "veg" || d.diet === "veg") && (m.profile.diet !== "egg" || d.diet !== "non_veg");

const poolCache = new WeakMap<Menu36, Map<string, Cand37[]>>();
const totals = new WeakMap<Menu36, Map<string, [number, number]>>();
function cand(m: Menu36, d: Dish, k: Kitchen36): Cand37 {
  let t = totals.get(m);
  if (!t) totals.set(m, (t = new Map()));
  const key = `${k.r.id}|${d.id}`;
  let v = t.get(key);
  if (!v) { v = [m.bill(d.pricePaise, k), m.eta(k).maxMinutes]; t.set(key, v); }
  return { key, d, k, totalPaise: v[0], etaMax: v[1] };
}
/** What the request is about, before any filter: the dish, the cuisine, or (taste/diet only) any meal dish. */
export function pool(m: Menu36, s: S37State): Cand37[] {
  const id = `${s.food ?? ""}|${s.cuisine ?? ""}|${!s.food && !s.cuisine ? "any" : ""}`;
  let byId = poolCache.get(m);
  if (!byId) poolCache.set(m, (byId = new Map()));
  let p = byId.get(id);
  if (p) return p;
  p = [];
  for (const [d, k] of m.all) {
    if (!profileOk(m, d)) continue;
    if (s.food && !isFood37(d, s.food)) continue;
    if (s.cuisine && !isCuisine(d, k, s.cuisine)) continue;
    if (!s.food && !s.cuisine && !MEAL_COURSE(d)) continue;
    p.push(cand(m, d, k));
  }
  byId.set(id, p);
  return p;
}
export const floorOf = (s: S37State) => (s.anyRating ? undefined : s.minRating ?? 4);
/** Each way a candidate misses the state, as numbers (0 = met). Index: price, rating, eta, diet, spice, exclusion. */
export function missVec(c: { d: Dish; k: Kitchen36 | undefined; totalPaise: number; etaMax: number }, s: S37State, floor = floorOf(s)): number[] {
  const d = c.d;
  return [
    s.maxPrice != null ? Math.max(0, c.totalPaise / 100 - s.maxPrice) : 0,
    floor != null ? (d.rating == null ? 5 : Math.max(0, floor - d.rating)) : 0,
    s.maxEta != null ? Math.max(0, c.etaMax - s.maxEta) : 0,
    dietOk(d, s.diet) ? 0 : 1,
    s.spice === "spicy" && !isSpicy(d) ? 1 : s.spice === "mild" && !isMild(d) ? 1 : 0,
    excludedBy(d, c.k, s.exclude) ? 1 : 0,
  ];
}
export const MISS_NAMES = ["price", "rating", "eta", "diet", "spice", "excluded"];
export const fits = (c: Cand37, s: S37State, floor = floorOf(s)) => missVec(c, s, floor).every((x) => x === 0);
export function matches37(m: Menu36, s: S37State, floor = floorOf(s)): Cand37[] {
  return pool(m, s).filter((c) => fits(c, s, floor));
}
/** Pareto-closest candidates when nothing fits: none of the others misses less on every filter. Only diet,
 *  spice and exclusions are hard (a closest never breaks them). Sorted by total miss, cheapest first. */
export function closestSet(m: Menu36, s: S37State): Cand37[] {
  const xs = pool(m, s).map((c) => ({ c, v: missVec(c, s) })).filter((x) => x.v[3] === 0 && x.v[4] === 0 && x.v[5] === 0);
  const front = xs.filter((a) => !xs.some((b) => b !== a && dominates(b.v, a.v)));
  const score = (v: number[]) => v[0]! / Math.max(1, s.maxPrice ?? 1) + v[1]! + v[2]! / Math.max(1, s.maxEta ?? 1);
  return front.sort((a, b) => score(a.v) - score(b.v) || a.c.totalPaise - b.c.totalPaise).map((x) => x.c);
}
export function dominates(a: number[], b: number[]): boolean {
  return a.every((x, i) => x <= b[i]!) && a.some((x, i) => x < b[i]!);
}

/** The words for a state, for transcripts. */
export function stateLine37(s?: S37State): string {
  if (!s) return "(none)";
  const bits = [
    s.food ? foodEn(s.food) : s.cuisine ? CUISINES37[s.cuisine]!.en : "",
    s.diet === "veg" ? "veg" : s.diet === "non_veg" ? "non-veg" : s.diet ?? "",
    s.spice ?? "",
    s.maxPrice != null ? `≤₹${s.maxPrice}` : "",
    s.anyRating ? "any rating" : `★${s.minRating ?? 4}+${s.minRating == null ? "(default)" : ""}`,
    s.maxEta != null ? `≤${s.maxEta}m` : "",
    s.exclude?.length ? `not ${s.exclude.map(foodEn).join("/")}` : "",
  ];
  return bits.filter(Boolean).join(" ") || "(none)";
}

// ---------------------------------------------------------------------------------------------------------
// Which cards on screen were named aloud (the `aloud` check). Round 37 fix (Liang): the old test asked, card by card,
// "is this dish name somewhere in the line?", so four "Mini Paneer Thali" cards from four kitchens counted as four
// said, and "Set Dosa" counted as said when only "Set Dosa with Sagu" was. Now a card counts only when its exact
// dish name (whole words) is said next to its own kitchen ("the X from K", "X at K", "K's X", "K ka X", "X, K se"),
// longest names first, and each stretch of speech is used once. A dish name said with no kitchen next to it is
// reported separately (namedBare), so "named without its restaurant" still fails.
// ---------------------------------------------------------------------------------------------------------
const lowSaid = (t: string) => t.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
const dishBase = (n: string) => n.replace(/\s*\([^)]*\)/g, "").trim();
const kitchenBase = (n: string) => n.replace(/^the /i, "").replace(/\.$/, "").trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whole words, Unicode-aware ("Iris Irani Café" ends on a letter JS's \b does not know). */
const W = (s: string) => String.raw`(?<![\p{L}\p{N}])${esc(s)}(?![\p{L}\p{N}])`;
export interface SaidCards { named: number[]; bare: string[] }
export function cardsNamedAloud(spoken: string, cards: Array<{ dish: string; kitchen: string }>): SaidCards {
  let t = lowSaid(spoken);
  const cs = cards
    .map((c, i) => ({ i, dish: lowSaid(dishBase(c.dish)), kit: lowSaid(kitchenBase(c.kitchen)) }))
    .filter((c) => c.dish.length > 3)
    .sort((a, b) => b.dish.length - a.dish.length || b.kit.length - a.kit.length);
  const named: number[] = [];
  for (const c of cs) {
    const re = new RegExp(
      `${W(c.dish)},?\\s+(?:(?:from|at|by|se|of)\\s+)?(?:the\\s+)?${W(c.kit)}` +
        `|${W(c.kit)}(?:'s|\\s+(?:ka|ki|ke|se|wala|wali|wale))\\s+(?:the\\s+)?${W(c.dish)}`,
      "u",
    );
    const m = re.exec(t);
    if (m) { named.push(c.i); t = `${t.slice(0, m.index)} ‹card› ${t.slice(m.index + m[0].length)}`; }
  }
  const bare: string[] = [];
  for (const d of [...new Set(cs.map((c) => c.dish))]) {
    const re = new RegExp(W(d), "gu");
    if (re.test(t)) { bare.push(d); t = t.replace(re, " ‹dish› "); }
  }
  return { named: named.sort((a, b) => a - b), bare };
}
