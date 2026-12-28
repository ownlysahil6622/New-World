// Round 30 (Werner, with José's food sense): Indian breakfast dishes where the menu was thin.
//
// A first-time customer asked for breakfast without wheat or rice and the menu had little to give: two
// chillas, three upmas, one fruit salad. seed/recipes/breakfast-r30.json lists ~70 honest breakfast dishes
// (chilla, upma and millet upma, poha, dhokla, sundal, sabudana, ragi malt and porridge, fruit and granola
// bowls, paneer and egg bhurji), each with the kitchens it goes to. This module turns them into seed dishes,
// appended after a kitchen's round-27 dishes. Rules (checked here, a broken recipe throws):
//   - a kitchen only gets a dish of a family it cooks (menu-1-lakh.json plans) and a diet it sells;
//   - a vegan-only kitchen only vegan dishes; a Jain-only kitchen only Jain dishes;
//   - a kitchen with no Jain share does not label Jain (the dish goes there as plain veg);
//   - a dish whose name is already on the kitchen's menu (any case) is skipped there.
// Pure and deterministic. Ids: dsh_<kitchen prefix>-r30-<slug>.
import recipeJson from "../../seed/recipes/breakfast-r30.json" with { type: "json" };
import type { Allergen, Course, Diet, DishKind, MadeFrom, SeedDish, SpiceLevel } from "../types.ts";
import type { KitchenPlan } from "./generate.ts";

export interface BreakfastRecipeDish {
  family: string;
  name: string;
  kind: DishKind;
  course: Course;
  diet: Diet;
  jain: boolean;
  spiceLevel: SpiceLevel;
  allergens: Allergen[];
  madeFrom: MadeFrom[];
  tags: string[];
  priceRupees: number;
  description: string;
  kitchens: string[];
}
export const BREAKFAST_RECIPE = recipeJson as unknown as { version: number; dishes: BreakfastRecipeDish[] };

function slug(s: string): string {
  return s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "none";
}

/** A dish name without its size or variant brackets, lower case: "Sabudana Khichdi (250 g) (Jain)" -> "sabudana khichdi". */
export function baseName(name: string): string {
  return name.replace(/\s*\([^)]*\)/g, "").trim().toLowerCase();
}

function fnv(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Why a recipe dish cannot go to this kitchen, or undefined when it can. */
export function breakfastNotAllowed(d: BreakfastRecipeDish, p: KitchenPlan): string | undefined {
  if (!p.families.includes(d.family)) return `cooks no ${d.family}`;
  if (d.diet === "non_veg" && !p.nonVeg) return "sells no non-veg";
  if (d.diet === "egg" && !p.egg) return "sells no egg";
  if (p.veganOnly && !d.tags.includes("vegan")) return "vegan only";
  if (p.jainOnly && !d.jain) return "Jain only";
  if (/\bJain\b/.test(d.name) && !(p.jainOnly || p.jainShare > 0)) return "named Jain but the kitchen does not label Jain";
  return undefined;
}

/**
 * The round-30 breakfast dishes per kitchen id, in recipe order. `existing` gives each kitchen's dish names
 * so far (base and round 27) as baseName()s, `prefix` its dish-id prefix. Throws when the recipe breaks a placement rule.
 */
export function breakfastDishes(
  plans: ReadonlyMap<string, KitchenPlan>,
  existing: ReadonlyMap<string, ReadonlySet<string>>,
  prefix: ReadonlyMap<string, string>,
): Map<string, SeedDish[]> {
  const out = new Map<string, SeedDish[]>();
  const errors: string[] = [];
  for (const d of BREAKFAST_RECIPE.dishes) {
    for (const rid of d.kitchens) {
      const p = plans.get(rid);
      if (!p) {
        errors.push(`${d.name}: ${rid} is not a kitchen with a plan`);
        continue;
      }
      const why = breakfastNotAllowed(d, p);
      if (why) {
        errors.push(`${d.name} at ${rid}: ${why}`);
        continue;
      }
      // Already on the menu, in any size or as a Jain variant ("Sabudana Khichdi (250 g)"): skipped here, so a
      // kitchen never sells one dish at two prices that disagree with its sizes.
      const names = existing.get(rid) ?? new Set<string>();
      const taken = new Set((out.get(rid) ?? []).map((x) => baseName(x.name)));
      if (names.has(baseName(d.name)) || taken.has(baseName(d.name))) continue;
      // A kitchen with no Jain share does not label Jain dishes (José's round-27 rule).
      const jain = d.jain && (p.jainOnly || p.jainShare > 0);
      const tags = jain ? [...d.tags] : d.tags.filter((t) => t !== "jain");
      const description = jain ? d.description : d.description.replace(/\s*Jain: no onion, garlic or root vegetables\.$/, "");
      const id = `dsh_${prefix.get(rid)}-r30-${slug(d.name)}`;
      const h = fnv(id);
      const dish: SeedDish = {
        id,
        name: d.name,
        description,
        priceRupees: d.priceRupees,
        diet: d.diet,
        jain,
        spiceLevel: d.spiceLevel,
        allergens: [...d.allergens],
        madeFrom: [...d.madeFrom],
        serves: 1,
        course: d.course,
        kind: d.kind,
        tags,
        photo: { placeholder: true, alt: d.name },
        available: true,
        // Sample trust data, modest like round 27's: 3.6-4.1 stars, few ratings, few orders.
        rating: Math.round((3.6 + (h % 6) / 10) * 10) / 10,
        ratingCount: 4 + ((h >>> 8) % 37),
        ordersThisWeek: (h >>> 16) % 9,
      };
      let list = out.get(rid);
      if (!list) out.set(rid, (list = []));
      list.push(dish);
    }
  }
  if (errors.length) throw new Error(`breakfast-r30.json: ${errors.length} bad placements:\n${errors.join("\n")}`);
  return out;
}
