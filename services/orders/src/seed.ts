// Seed validation and loading. Runs at service start and in tests.
import { SeedValidationError } from "./errors.ts";
import { DishMap, buildMenuIndexSteps, deepFreeze, drain, type MenuIndex } from "./menu-index.ts";
import { MADE_FROM } from "./menu-gen/made-from.ts";
import type {
  Allergen,
  Course,
  Diet,
  DishKind,
  DishSize,
  PizzaCrust,
  Dish,
  Restaurant,
  SeedCustomer,
  SeedCustomersFile,
  SeedDish,
  SeedRestaurant,
  SeedRestaurantsFile,
} from "./types.ts";

export const ALLERGENS: readonly Allergen[] = [
  "gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish",
];
export const DIETS: readonly Diet[] = ["veg", "egg", "non_veg"];
export const COURSES: readonly Course[] = [
  "starter", "main", "bread", "rice", "side", "dessert", "drink", "combo",
];
export const DEFAULT_CUSTOMER_ID = "cus_demo";
/** Round 22: every value `kind` may take (see DishKind in types.ts). */
export const DISH_KINDS: readonly DishKind[] = [
  "pizza", "momos", "dumpling", "dosa", "uttapam", "idli", "vada", "noodles", "fried_rice", "manchurian", "chinese_other",
  "soup", "cake", "pastry", "cheesecake", "brownie", "waffle", "ice_cream", "kulfi", "sundae", "sorbet", "gelato", "shake",
  "dessert_other", "salad", "bowl", "burger", "biryani", "rice", "curry", "dal", "bread", "kebab", "dry_fry", "roll",
  "sandwich", "pasta", "thali", "chaat", "snack", "egg", "fried_chicken", "hot_dog", "sushi", "drink", "combo", "other",
];
export const PIZZA_CRUSTS: readonly PizzaCrust[] = ["regular", "thin", "cheese_burst", "pan", "wood_fired", "whole_wheat", "gluten_free"];
export const DISH_SIZES: readonly DishSize[] = ["regular", "medium", "large"];

// ---------- Round 22 seed safety checks: a seed that breaks one of these does not load ----------
const SAFETY_MEAT = /\b(?:chicken|mutton|lamb|fish|prawns?|crabs?|pork|beef|keema|kheema|bacon|ham|salami|pepperoni|chorizo|sausages?|duck|turkey|gosht|murgh|tuna|salmon|squid|calamari|shrimps?|lobsters?|clams?|mussels?|anchov(?:y|ies)|meat)\b/i;
const SAFETY_EGG = /\b(?:eggs?|omelettes?|anda)\b/i;
const SAFETY_JAIN_NEGATED = /\b(?:no|without|free of)\s+(?:(?:onions?|garlic|ginger|potato(?:es)?|root vegetables?|mushrooms?)(?:\s*(?:,|or|and|,\s*or)\s*)?)+/gi;
/** Offers are not ours to make (round 20): no offer, discount, coupon or BOGO wording anywhere in the seed. */
export const OFFER_WORDS = /\b(?:offers?|discounts?|coupons?|bogo|buy one get one|cashback|promo code)\b|\d+\s*%\s*off\b|%\s*off\b/i;
const WHEAT_KINDS: ReadonlySet<string> = new Set(["cake", "pastry", "pizza", "momos"]);
const DAIRY_KINDS: ReadonlySet<string> = new Set(["ice_cream", "kulfi", "gelato"]);

/**
 * Round 22 food-safety rules for one dish. Empty means fine. These catch the mistakes a generated menu could make:
 * an "Eggless" cake with egg, a wheat dish without gluten, an ice cream without dairy, a Jain dish with onion or
 * garlic, a meat dish marked veg, or offer text.
 */
export function dishSafetyProblems(d: Pick<SeedDish, "id" | "name" | "description" | "diet" | "allergens" | "tags" | "jain" | "kind" | "crust">): string[] {
  const p: string[] = [];
  const at = d.id;
  const allergens = Array.isArray(d.allergens) ? d.allergens : [];
  const tags = Array.isArray(d.tags) ? d.tags : [];
  if (/\beggless\b/i.test(d.name) && allergens.includes("egg")) p.push(`${at}: named eggless but declares egg`);
  if (d.kind && WHEAT_KINDS.has(d.kind) && !allergens.includes("gluten") && !tags.includes("gluten-free"))
    p.push(`${at}: ${d.kind} must declare gluten unless tagged gluten-free`);
  if (((d.kind && DAIRY_KINDS.has(d.kind)) || d.crust === "cheese_burst") && !allergens.includes("dairy") && !tags.includes("vegan") && !tags.includes("dairy-free"))
    p.push(`${at}: ${d.crust === "cheese_burst" ? "cheese burst" : d.kind} must declare dairy unless tagged vegan or dairy-free`);
  if (d.jain && /\b(?:onions?|garlic)\b/i.test(String(d.description ?? "").replace(SAFETY_JAIN_NEGATED, " ")))
    p.push(`${at}: Jain but the description mentions onion or garlic`);
  const name = String(d.name ?? "");
  if (SAFETY_MEAT.test(name) && d.diet !== "non_veg") p.push(`${at}: name says meat or fish but diet is ${d.diet}`);
  if (SAFETY_EGG.test(name.replace(/\beggless\b|\beggplant\b|\begg-free\b/gi, " ")) && d.diet === "veg")
    p.push(`${at}: name says egg but diet is veg`);
  if (OFFER_WORDS.test(`${name} ${d.description ?? ""}`)) p.push(`${at}: offer or discount text`);
  return p;
}

const RST_ID = /^rst_[a-z0-9-]+$/;
const DSH_ID = /^dsh_[a-z0-9-]+$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const isPosInt = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;
const isNonNegInt = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
const inBengaluru = (l: { lat: number; lng: number } | undefined) =>
  !!l && Number.isFinite(l.lat) && Number.isFinite(l.lng) &&
  l.lat > 12.7 && l.lat < 13.3 && l.lng > 77.3 && l.lng < 77.9;

/** A star rating: 1.0-5.0 with at most one decimal. */
const isRating = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 1 && n <= 5 && Math.round(n * 10) === n * 10;
export const HYGIENE_GRADES = ["A", "B"] as const;
export const MAX_REVIEWS = 5;

/** Demo trust fields (decision 0004). All optional; when present they must make sense. */
function checkDishTrust(at: string, d: Record<string, unknown>, p: string[]) {
  if (d.rating !== undefined && !isRating(d.rating)) p.push(`${at}: rating must be 1.0-5.0 with one decimal`);
  if (d.ratingCount !== undefined && !isNonNegInt(d.ratingCount)) p.push(`${at}: ratingCount must be a whole number >= 0`);
  if (d.ordersThisWeek !== undefined && !isNonNegInt(d.ordersThisWeek)) p.push(`${at}: ordersThisWeek must be a whole number >= 0`);
  if (d.rating !== undefined && d.ratingCount === 0) p.push(`${at}: a rating needs ratingCount > 0`);
}

function checkRestaurantTrust(at: string, r: SeedRestaurant, p: string[]) {
  checkDishTrust(at, r as unknown as Record<string, unknown>, p);
  if (r.onTimePct !== undefined && !(isNonNegInt(r.onTimePct) && r.onTimePct <= 100))
    p.push(`${at}: onTimePct must be a whole number 0-100`);
  if (r.hygiene !== undefined && !HYGIENE_GRADES.includes(r.hygiene)) p.push(`${at}: hygiene must be "A" or "B"`);
  if (r.reviews === undefined) return;
  if (!Array.isArray(r.reviews)) return void p.push(`${at}: reviews must be an array`);
  if (r.reviews.length > MAX_REVIEWS) p.push(`${at}: at most ${MAX_REVIEWS} reviews`);
  const own = new Set((r.dishes ?? []).map((d) => d.id));
  r.reviews.forEach((v, i) => {
    const vat = `${at} reviews[${i}]`;
    if (typeof v?.name !== "string" || !v.name.trim() || v.name.length > 40) p.push(`${vat}: name missing or over 40 chars`);
    if (!(Number.isInteger(v?.stars) && v.stars >= 1 && v.stars <= 5)) p.push(`${vat}: stars must be a whole number 1-5`);
    if (typeof v?.text !== "string" || !v.text.trim() || v.text.length > 160) p.push(`${vat}: text missing or over 160 chars`);
    if (v?.dishId !== undefined && !own.has(v.dishId)) p.push(`${vat}: dish ${v.dishId} is not on this menu`);
  });
}

function checkAllergens(where: string, list: unknown, problems: string[]) {
  if (!Array.isArray(list)) return problems.push(`${where}: allergens must be an array`);
  for (const a of list) if (!ALLERGENS.includes(a)) problems.push(`${where}: unknown allergen "${a}"`);
  if (new Set(list).size !== list.length) problems.push(`${where}: duplicate allergen`);
}

/** Returns a list of problems; empty means valid. */
export function validateSeed(rf: SeedRestaurantsFile, cf: SeedCustomersFile): string[] {
  const p: string[] = [];
  if (rf?.version !== 1) p.push(`restaurants.json: version must be 1`);
  if (rf?.city !== "Bengaluru") p.push(`restaurants.json: city must be "Bengaluru"`);
  if (!Array.isArray(rf?.restaurants) || rf.restaurants.length === 0) {
    p.push(`restaurants.json: no restaurants`);
    return p;
  }
  const rstIds = new Set<string>();
  const dishOwner = new Map<string, string>();
  for (const r of rf.restaurants) {
    const at = r.id ?? "(restaurant without id)";
    if (!RST_ID.test(r.id ?? "")) p.push(`${at}: restaurant id must match rst_<kebab>`);
    if (rstIds.has(r.id)) p.push(`${at}: duplicate restaurant id`);
    rstIds.add(r.id);
    if (!r.name) p.push(`${at}: name missing`);
    if (!inBengaluru(r.location)) p.push(`${at}: location missing or outside Bengaluru`);
    if (!isPosInt(r.prepTimeMinutes)) p.push(`${at}: prepTimeMinutes must be a positive integer`);
    if (!isNonNegInt(r.packagingFeeRupees)) p.push(`${at}: packagingFeeRupees must be a whole number >= 0`);
    if (!HHMM.test(r.openHours?.open ?? "") || !HHMM.test(r.openHours?.close ?? ""))
      p.push(`${at}: openHours must be "HH:MM"`);
    if (typeof r.blurb !== "string" || r.blurb.length > 120) p.push(`${at}: blurb missing or over 120 chars`);
    if (!Array.isArray(r.dishes) || r.dishes.length === 0) p.push(`${at}: no dishes`);
    checkRestaurantTrust(at, r, p);
    if (OFFER_WORDS.test(`${r.name} ${r.blurb}`)) p.push(`${at}: offer or discount text`);
    for (const v of Array.isArray(r.reviews) ? r.reviews : [])
      if (typeof v?.text === "string" && OFFER_WORDS.test(v.text)) p.push(`${at}: a review mentions an offer or discount`);
    for (const d of r.dishes ?? []) {
      const dat = d.id ?? `(dish without id in ${at})`;
      if (!DSH_ID.test(d.id ?? "")) p.push(`${dat}: dish id must match dsh_<kebab>`);
      if (dishOwner.has(d.id)) p.push(`${dat}: duplicate dish id (also in ${dishOwner.get(d.id)})`);
      dishOwner.set(d.id, r.id);
      if (!d.name) p.push(`${dat}: name missing`);
      if (!isPosInt(d.priceRupees)) p.push(`${dat}: priceRupees must be a positive whole number`);
      if (!DIETS.includes(d.diet)) p.push(`${dat}: bad diet "${d.diet}"`);
      if (!(Number.isInteger(d.spiceLevel) && d.spiceLevel >= 0 && d.spiceLevel <= 4))
        p.push(`${dat}: spiceLevel must be 0-4`);
      checkAllergens(dat, d.allergens, p);
      if (!isPosInt(d.serves)) p.push(`${dat}: serves must be a positive integer`);
      if (!COURSES.includes(d.course)) p.push(`${dat}: bad course "${d.course}"`);
      if (typeof d.description !== "string" || d.description.length === 0 || d.description.length > 160)
        p.push(`${dat}: description missing or over 160 chars`);
      if (!Array.isArray(d.tags)) p.push(`${dat}: tags must be an array`);
      if (!d.photo || typeof d.photo.alt !== "string") p.push(`${dat}: photo.alt missing`);
      if (typeof d.available !== "boolean") p.push(`${dat}: available must be true/false`);
      if (d.jain !== undefined && typeof d.jain !== "boolean") p.push(`${dat}: jain must be true/false`);
      if (d.jain && d.diet !== "veg") p.push(`${dat}: a Jain dish must be veg`);
      if (d.kind !== undefined && !DISH_KINDS.includes(d.kind)) p.push(`${dat}: unknown kind "${d.kind}"`);
      if (d.crust !== undefined && !PIZZA_CRUSTS.includes(d.crust)) p.push(`${dat}: unknown crust "${d.crust}"`);
      if (d.size !== undefined && !DISH_SIZES.includes(d.size)) p.push(`${dat}: unknown size "${d.size}"`);
      if (d.style !== undefined && !(typeof d.style === "string" && /^[a-z_]+$/.test(d.style))) p.push(`${dat}: style must be a lowercase word`);
      if (d.weightG !== undefined && !isPosInt(d.weightG)) p.push(`${dat}: weightG must be a positive whole number`);
      // Round 30: madeFrom is optional in the type, but when present it is a non-empty list from the closed
      // vocabulary, and a dish made from wheat declares gluten.
      if (d.madeFrom !== undefined) {
        if (!Array.isArray(d.madeFrom) || d.madeFrom.length === 0) p.push(`${dat}: madeFrom must be a non-empty list`);
        else {
          const bad = d.madeFrom.filter((m) => !MADE_FROM.includes(m));
          if (bad.length) p.push(`${dat}: unknown madeFrom ${bad.join(", ")}`);
          if (new Set(d.madeFrom).size !== d.madeFrom.length) p.push(`${dat}: madeFrom repeats a value`);
          if (d.madeFrom.includes("wheat") && Array.isArray(d.allergens) && !d.allergens.includes("gluten")) p.push(`${dat}: made from wheat but does not declare gluten`);
        }
      }
      p.push(...dishSafetyProblems(d));
      checkDishTrust(dat, d as unknown as Record<string, unknown>, p);
    }
  }

  if (cf?.version !== 1) p.push(`customers.json: version must be 1`);
  const cusIds = new Set<string>();
  for (const c of cf?.customers ?? []) {
    const at = c.id ?? "(customer without id)";
    if (!/^cus_[a-z0-9_-]+$/.test(c.id ?? "")) p.push(`${at}: customer id must start with cus_`);
    if (cusIds.has(c.id)) p.push(`${at}: duplicate customer id`);
    cusIds.add(c.id);
    if (!inBengaluru(c.address?.location)) p.push(`${at}: address location missing or outside Bengaluru`);
    const tp = c.tasteProfile;
    if (!tp) p.push(`${at}: tasteProfile missing`);
    else {
      if (!DIETS.includes(tp.diet)) p.push(`${at}: bad diet "${tp.diet}"`);
      checkAllergens(`${at} tasteProfile`, tp.allergens, p);
      if (!(Number.isInteger(tp.spiceLevel) && tp.spiceLevel >= 0 && tp.spiceLevel <= 4))
        p.push(`${at}: spiceLevel must be 0-4`);
      if (!Array.isArray(tp.likes) || !Array.isArray(tp.dislikes)) p.push(`${at}: likes/dislikes must be arrays`);
    }
    (c.pastOrders ?? []).forEach((o, i) => {
      const oat = `${at} pastOrders[${i}]`;
      if (!rstIds.has(o.restaurantId)) p.push(`${oat}: unknown restaurant ${o.restaurantId}`);
      if (Number.isNaN(Date.parse(o.placedAt))) p.push(`${oat}: placedAt is not a date`);
      if (!Array.isArray(o.lines) || o.lines.length === 0) p.push(`${oat}: no lines`);
      for (const l of o.lines ?? []) {
        const owner = dishOwner.get(l.dishId);
        if (!owner) p.push(`${oat}: unknown dish ${l.dishId}`);
        else if (owner !== o.restaurantId) p.push(`${oat}: dish ${l.dishId} is not from ${o.restaurantId}`);
        if (!isPosInt(l.qty)) p.push(`${oat}: qty for ${l.dishId} must be a positive integer`);
      }
    });
  }
  if (!cusIds.has(DEFAULT_CUSTOMER_ID)) p.push(`customers.json: default customer "${DEFAULT_CUSTOMER_ID}" missing`);
  return p;
}

export interface Catalogue {
  restaurants: Map<string, Restaurant>;
  /** Round 22: every Dish is frozen and shared between services built from the same seed. Never copy per call. */
  dishes: ReadonlyMap<string, Dish>;
  dishesByRestaurant: Map<string, Dish[]>;
  seedCustomers: SeedCustomer[];
  /** Round 22: token / kind / course / kitchen posting lists over the frozen dishes. */
  index: MenuIndex;
}

/** The part of a catalogue that never changes: validated once per seed, shared by every service and reset(). */
export interface FrozenCore {
  dishes: ReadonlyMap<string, Dish>;
  dishesByRestaurant: Map<string, Dish[]>;
  index: MenuIndex;
}
const CORES = new WeakMap<SeedRestaurantsFile, WeakMap<SeedCustomersFile, FrozenCore>>();

/**
 * Round 27: the checks a trusted seed still gets (see LoadOptions.trustedSeed). Only what would corrupt
 * the catalogue's maps or crash the load: ids present and unique, prices whole rupees, seed customers'
 * past orders pointing at real dishes. Cheap at 112k dishes (no regexes per dish).
 */
export function trustedSeedProblems(rf: SeedRestaurantsFile, cf: SeedCustomersFile): string[] {
  const p: string[] = [];
  if (rf?.version !== 1 || !Array.isArray(rf.restaurants) || rf.restaurants.length === 0) return ["restaurants.json: version 1 with restaurants expected"];
  const rst = new Set<string>();
  const dsh = new Set<string>();
  for (const r of rf.restaurants) {
    if (typeof r?.id !== "string" || rst.has(r.id)) p.push(`${r?.id}: restaurant id missing or duplicate`);
    rst.add(r.id);
    if (!Array.isArray(r.dishes)) {
      p.push(`${r.id}: no dishes`);
      continue;
    }
    for (const d of r.dishes) {
      if (typeof d?.id !== "string" || dsh.has(d.id)) p.push(`${d?.id}: dish id missing or duplicate`);
      dsh.add(d.id);
      if (!isPosInt(d.priceRupees)) p.push(`${d.id}: priceRupees must be a positive whole number`);
      if (!Array.isArray(d.tags) || !Array.isArray(d.allergens)) p.push(`${d.id}: tags and allergens must be arrays`);
    }
  }
  for (const c of cf?.customers ?? [])
    for (const o of c.pastOrders ?? []) for (const l of o.lines ?? []) if (!dsh.has(l.dishId)) p.push(`${c.id}: past order dish ${l.dishId} unknown`);
  return p;
}

export interface LoadOptions {
  /**
   * Round 27: the seed was already validated by validateSeed where it was built (scripts/build-pages.mjs
   * validates the exact menu it writes, under a content-hash file name). Skips the full validation
   * (most of a cold start in the page at 112k dishes); trustedSeedProblems still runs. Node, the API
   * routes and tests never set this.
   */
  trustedSeed?: boolean;
}

/**
 * Validates (throws SeedValidationError listing every bad id) and converts rupees to paise.
 * Round 22: validation, the frozen dishes and the menu index are worked out once per seed object
 * (12k dishes: validating and indexing on every reset() was most of a cold start). Kitchens and
 * seed customers are fresh per call, because setKitchenClosed and customers change per service.
 */
export function loadCatalogue(rf: SeedRestaurantsFile, cf: SeedCustomersFile, opts: LoadOptions = {}): Catalogue {
  const core = drain(prepareCatalogue(rf, cf, opts));
  const restaurants = new Map<string, Restaurant>();
  for (const r of rf.restaurants) {
    const { dishes: _d, packagingFeeRupees, ...rest } = r;
    restaurants.set(r.id, { ...structuredClone(rest), packagingFeePaise: packagingFeeRupees * 100 });
  }
  return {
    restaurants,
    dishes: core.dishes,
    dishesByRestaurant: core.dishesByRestaurant,
    index: core.index,
    seedCustomers: structuredClone(cf.customers),
  };
}

/**
 * Round 27 (first reply speed): validates and builds the frozen part of a catalogue (dishes, menu index)
 * for this seed, yielding often, and keeps it for loadCatalogue (which is then instant for the same seed
 * objects). The page runs it in idle slices for the 100k generated dishes (apps/web/lib/browser/backend.ts);
 * loadCatalogue drains it at once. The yields change nothing but timing.
 */
export function* prepareCatalogue(rf: SeedRestaurantsFile, cf: SeedCustomersFile, opts: LoadOptions = {}): Generator<void, FrozenCore, void> {
  let byCf = CORES.get(rf);
  let core = byCf?.get(cf);
  if (core) return core;
  const problems = opts.trustedSeed ? trustedSeedProblems(rf, cf) : validateSeed(rf, cf);
  if (problems.length) throw new SeedValidationError(problems);
  yield;
  const dishesByRestaurant = new Map<string, Dish[]>();
  const all: Dish[] = [];
  for (const r of rf.restaurants) {
    yield;
    const list: Dish[] = [];
    for (const d of r.dishes) {
      const { priceRupees, ...drest } = d;
      // Round 27: one Dish object per dish. Its arrays and photo are the seed's own, frozen in place
      // (the seed is read-only data; copying them was a second copy of the menu in memory).
      const dish: Dish = deepFreeze({
        ...drest,
        restaurantId: r.id,
        pricePaise: priceRupees * 100,
        jain: d.jain === true,
      });
      list.push(dish);
      all.push(dish);
    }
    dishesByRestaurant.set(r.id, Object.freeze(list) as Dish[]);
  }
  const index = yield* buildMenuIndexSteps(Object.freeze(all), new Map(rf.restaurants.map((r) => [r.id, r])));
  core = { dishes: new DishMap(index), dishesByRestaurant, index };
  if (!byCf) CORES.set(rf, (byCf = new WeakMap()));
  byCf.set(cf, core);
  return core;
}

/**
 * Round 9 (build plan 0006 §5): the "Lighter" tweak rests on the `light` seed tag, so the tag must
 * not lie. A `light` dish is never a party pack, never feeds more than 2, and is not named "fried".
 * Returns the problems for one dish; empty means fine. Copy never claims calories, only "lighter".
 */
export function lightTagProblems(d: Pick<SeedDish, "id" | "name" | "tags" | "serves">): string[] {
  if (!d.tags?.includes("light")) return [];
  const p: string[] = [];
  if (d.tags.includes("party")) p.push(`${d.id}: tagged light and party`);
  if (d.serves > 2) p.push(`${d.id}: tagged light but serves ${d.serves}`);
  if (/\bfried\b/i.test(d.name)) p.push(`${d.id}: tagged light but named "${d.name}"`);
  return p;
}
