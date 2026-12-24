// Seed validation and loading. Runs at service start and in tests.
import { SeedValidationError } from "./errors.ts";
import type {
  Allergen,
  Course,
  Diet,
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
  dishes: Map<string, Dish>;
  dishesByRestaurant: Map<string, Dish[]>;
  seedCustomers: SeedCustomer[];
}

/** Validates (throws SeedValidationError listing every bad id) and converts rupees to paise. */
export function loadCatalogue(rf: SeedRestaurantsFile, cf: SeedCustomersFile): Catalogue {
  const problems = validateSeed(rf, cf);
  if (problems.length) throw new SeedValidationError(problems);
  const restaurants = new Map<string, Restaurant>();
  const dishes = new Map<string, Dish>();
  const dishesByRestaurant = new Map<string, Dish[]>();
  for (const r of rf.restaurants) {
    const { dishes: seedDishes, packagingFeeRupees, ...rest } = r;
    restaurants.set(r.id, {
      ...structuredClone(rest),
      packagingFeePaise: packagingFeeRupees * 100,
    });
    const list: Dish[] = [];
    for (const d of seedDishes) {
      const { priceRupees, ...drest } = d;
      const dish: Dish = {
        ...structuredClone(drest),
        restaurantId: r.id,
        pricePaise: priceRupees * 100,
        jain: d.jain === true,
      };
      dishes.set(d.id, dish);
      list.push(dish);
    }
    dishesByRestaurant.set(r.id, list);
  }
  return { restaurants, dishes, dishesByRestaurant, seedCustomers: structuredClone(cf.customers) };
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
