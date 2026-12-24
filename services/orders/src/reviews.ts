// Round 12 (decision 0009): the trust sheet's kitchen reviews respect the customer's own rules.
// A veg, vegan, Jain or eggetarian customer never sees a review about a dish their diet excludes.
// Filtered on the server, before the catalogue leaves it. When nothing is left we return [],
// and the sheet says nothing rather than showing a wrong review.
import type { Allergen, Diet, Dish, RestaurantReview } from "./types.ts";

export interface ReviewProfile {
  diet: Diet;
  allergens: readonly Allergen[];
  jain?: boolean;
  vegan?: boolean;
}

const RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };

// Belt and braces: a review on an allowed dish must not name food the customer avoids.
const MEAT = /\b(chicken|mutton|lamb|goat|fish|prawns?|shrimp|crab|squid|seafood|keema|meat|pork|beef|bacon|ham|sausages?|salami)\b/i;
// Not "meaty" ("meaty mushrooms") and not a bare "bhurji" (paneer bhurji is veg): a texture word or a
// cooking style is not the food. Egg bhurji still matches "egg".
const EGG = /\b(eggs?|omelettes?|anda)\b/i;

/** True when the customer may eat this dish under their diet, Jain, vegan and allergy rules. */
export function dishFitsProfile(d: Pick<Dish, "diet" | "allergens" | "jain">, p: ReviewProfile): boolean {
  if (RANK[d.diet] > RANK[p.diet]) return false;
  if (p.jain && !d.jain) return false;
  if (p.vegan && (d.diet !== "veg" || d.allergens.some((a) => a === "dairy" || a === "egg"))) return false;
  if (d.allergens.some((a) => p.allergens.includes(a))) return false;
  return true;
}

function textFits(text: string, p: ReviewProfile): boolean {
  const strictest: Diet = p.jain || p.vegan ? "veg" : p.diet;
  if (strictest !== "non_veg" && MEAT.test(text)) return false;
  if (strictest === "veg" && EGG.test(text)) return false;
  return true;
}

/**
 * Keeps only reviews about a dish on this menu that the customer can eat, whose text names
 * nothing they avoid. A review with no dish, or a dish we cannot find, cannot be checked and
 * is dropped for anyone with a rule (never guess).
 */
export function reviewsForProfile(
  reviews: readonly RestaurantReview[] | undefined,
  dishes: ReadonlyArray<Pick<Dish, "id" | "diet" | "allergens" | "jain">>,
  p: ReviewProfile,
): RestaurantReview[] {
  if (!reviews?.length) return [];
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const unrestricted = p.diet === "non_veg" && !p.jain && !p.vegan && p.allergens.length === 0;
  return reviews.filter((r) => {
    const d = r.dishId ? byId.get(r.dishId) : undefined;
    if (!d) return unrestricted;
    return dishFitsProfile(d, p) && textFits(r.text, p);
  });
}
