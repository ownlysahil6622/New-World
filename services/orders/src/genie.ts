// Round 37 (Werner, decision 0033): small, pure menu helpers for Genie's one pipeline and its debug view.
// Browser-safe (no node:crypto, no clock). Nothing here invents data: every answer is read from fields the
// menu already has (kind, course, tags, spiceLevel, price, rating).
import type { Course, Dish, DishKind, MealSlot, SeedRestaurantsFile, SpiceLevel } from "./types.ts";

// ---------------------------------------------------------------------------
// menuVersion: which menu a reply came from
// ---------------------------------------------------------------------------

/** The dish fields that change what Genie finds, ranks or says. */
type VersionDish = Pick<Dish, "id" | "restaurantId" | "pricePaise" | "diet" | "spiceLevel" | "course"> &
  Partial<Pick<Dish, "kind" | "rating" | "ratingCount" | "ordersThisWeek">>;
type VersionKitchen = { id: string; prepTimeMinutes: number; location: { lat: number; lng: number } };

function fnv(s: string, seed: number): number {
  let h = seed;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function versionOf(dishes: Iterable<VersionDish>, kitchens: Iterable<VersionKitchen>): string {
  // Order-independent (a sum of per-item hashes), so the seed file and the service's catalogue, which may
  // hold the same dishes in a different order, give the same version.
  let a = 0;
  let b = 0;
  let n = 0;
  const add = (line: string) => {
    a = (a + fnv(line, 2166136261)) >>> 0;
    b = (b + fnv(line, 0x9747b28c)) >>> 0;
  };
  for (const d of dishes) {
    n++;
    add(`d|${d.id}|${d.restaurantId}|${d.pricePaise}|${d.rating ?? ""}|${d.ratingCount ?? ""}|${d.ordersThisWeek ?? ""}|${d.kind ?? ""}|${d.course}|${d.diet}|${d.spiceLevel}`);
  }
  for (const k of kitchens) add(`k|${k.id}|${k.prepTimeMinutes}|${k.location.lat},${k.location.lng}`);
  a = (a + Math.imul(n, 2654435761)) >>> 0;
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0").slice(0, 4);
}

const SEED_VERSIONS = new WeakMap<object, string>();

/**
 * A stable 12-character hash of a menu: every dish's id, kitchen, price, rating, ratingCount, ordersThisWeek,
 * kind, course, diet and spice, plus each kitchen's prep time and location (they decide the ETA). Same menu,
 * same version, whatever the order of the dishes. Pass the seed file (restaurants.json, or base + generated)
 * or the dishes and kitchens a service holds; the service also has `menuVersion()`. Cached per seed object.
 */
export function menuVersion(menu: SeedRestaurantsFile): string;
export function menuVersion(dishes: Iterable<VersionDish>, kitchens: Iterable<VersionKitchen>): string;
export function menuVersion(src: SeedRestaurantsFile | Iterable<VersionDish>, kitchens?: Iterable<VersionKitchen>): string {
  if (kitchens) return versionOf(src as Iterable<VersionDish>, kitchens);
  const menu = src as SeedRestaurantsFile;
  const hit = SEED_VERSIONS.get(menu);
  if (hit) return hit;
  function* dishes(): Generator<VersionDish> {
    for (const r of menu.restaurants)
      for (const d of r.dishes)
        yield {
          id: d.id,
          restaurantId: r.id,
          pricePaise: d.priceRupees * 100,
          diet: d.diet,
          spiceLevel: d.spiceLevel,
          course: d.course,
          kind: d.kind,
          rating: d.rating,
          ratingCount: d.ratingCount,
          ordersThisWeek: d.ordersThisWeek,
        };
  }
  const v = versionOf(dishes(), menu.restaurants);
  SEED_VERSIONS.set(menu, v);
  return v;
}

// ---------------------------------------------------------------------------
// Spice: every dish has spiceLevel 0-4 (0 none, 1 mild, 2 medium, 3 hot, 4 very hot). No "spicy" tag exists.
// ---------------------------------------------------------------------------

/** "Spicy" means hot or very hot (spiceLevel 3 or 4). */
export const SPICY_MIN: SpiceLevel = 3;
export function isSpicy(d: Pick<Dish, "spiceLevel">): boolean {
  return d.spiceLevel >= SPICY_MIN;
}

// ---------------------------------------------------------------------------
// mealFit: is a dish a sensible answer to "something for lunch / dinner / breakfast / a snack"?
// The menu has "breakfast" and "dinner" tags on some dishes but no "lunch" tag, and the "dinner" tag is thin
// (no dosa, few momos), so the answer is derived from kind and course, with those tags as a bonus only.
// Kind "bread" on a MAIN course is a stuffed paratha or rotti meal (fits); on the "bread" course (naan, roti) it is a side.
// ---------------------------------------------------------------------------

/** 2: a proper meal for that time (lead with it). 1: fits, offer it. 0: not on its own (sides, breads, drinks, sweets). */
export type MealFit = 0 | 1 | 2;

const NOT_A_MEAL_COURSES: ReadonlySet<Course> = new Set(["side", "bread", "drink", "dessert"]);
const SWEET_KINDS: ReadonlySet<DishKind> = new Set([
  "cake", "pastry", "cheesecake", "brownie", "waffle", "ice_cream", "kulfi", "sundae", "sorbet", "gelato", "shake", "dessert_other", "drink",
]);

const KIND_FIT: Record<MealSlot, Partial<Record<DishKind, MealFit>>> = {
  breakfast: {
    dosa: 2, idli: 2, vada: 2, uttapam: 2, egg: 2, sandwich: 2,
    bowl: 1, snack: 1, combo: 1, waffle: 1, salad: 1, bread: 1, chaat: 1, roll: 1, burger: 1, drink: 1, shake: 1, pastry: 1,
  },
  lunch: {
    thali: 2, combo: 2, biryani: 2, rice: 2, curry: 2, dal: 2, bowl: 2, fried_rice: 2, noodles: 2,
    dosa: 1, uttapam: 1, pizza: 1, burger: 1, pasta: 1, roll: 1, momos: 1, dumpling: 1, sandwich: 1, salad: 1, chinese_other: 1,
    manchurian: 1, kebab: 1, sushi: 1, soup: 1, idli: 1, egg: 1, fried_chicken: 1, bread: 1,
  },
  dinner: {
    thali: 2, combo: 2, biryani: 2, rice: 2, curry: 2, dal: 2, fried_rice: 2, noodles: 2, pizza: 2, pasta: 2, chinese_other: 2,
    bowl: 1, dosa: 1, uttapam: 1, burger: 1, roll: 1, momos: 1, dumpling: 1, kebab: 1, dry_fry: 1, manchurian: 1, sushi: 1,
    soup: 1, salad: 1, fried_chicken: 1, egg: 1, sandwich: 1, bread: 1,
  },
  snack: {
    chaat: 2, snack: 2, momos: 2, dumpling: 2, roll: 2, sandwich: 2, vada: 2, burger: 2, fried_chicken: 2, hot_dog: 2, kebab: 2, dry_fry: 2,
    idli: 1, dosa: 1, uttapam: 1, pizza: 1, soup: 1, salad: 1, egg: 1, waffle: 1, shake: 1, drink: 1, pastry: 1, cake: 1, brownie: 1,
    manchurian: 1, chinese_other: 1, noodles: 1,
  },
};

/** How well a dish KIND suits a meal, for category choices before any dish is picked ("Biryani, North Indian or dosa?"). */
export function kindMealFit(kind: DishKind | undefined, meal: MealSlot): MealFit {
  return (kind && KIND_FIT[meal][kind]) ?? 0;
}

/**
 * How well one dish suits a meal. Rules, in order:
 *   - sides, breads, drinks and desserts (by course) and sweets (by kind) are 0 for breakfast, lunch and dinner
 *     ("No sides added"); for a snack, sweets and drinks can be 1;
 *   - otherwise the kind decides (kindMealFit); a dish of kind "other" or "starter" course is 1 for a snack only;
 *   - a "breakfast" or "dinner" tag lifts a 0 to 1 and a 1 to 2 for that meal (never above what the course allows).
 * Never changes the dish; reads kind, course and tags only.
 */
export function mealFit(d: Pick<Dish, "kind" | "course" | "tags">, meal: MealSlot): MealFit {
  const sweet = d.kind !== undefined && SWEET_KINDS.has(d.kind);
  if (meal !== "snack" && (NOT_A_MEAL_COURSES.has(d.course) || sweet)) return 0;
  if (meal === "snack" && (d.course === "side" || d.course === "bread")) return 0;
  let fit = kindMealFit(d.kind, meal);
  if (fit === 0 && meal === "snack" && d.course === "starter") fit = 1;
  if ((meal === "breakfast" || meal === "dinner") && d.tags.includes(meal) && fit < 2) fit = (fit + 1) as MealFit;
  // A starter is not lunch or dinner on its own, whatever its kind or tags.
  if (d.course === "starter" && (meal === "lunch" || meal === "dinner") && fit > 1) fit = 1;
  return fit;
}
