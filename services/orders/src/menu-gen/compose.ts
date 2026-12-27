// Round 27 (Werner): the menu is "base restaurants.json + generated dishes appended per kitchen".
//
// restaurants.json stays the hand-checked base (148 Koramangala kitchens, ~12k dishes). The generator
// (./generate.ts) adds dishes to those same kitchens, never new kitchens, in memory at load. Everything
// that reads the menu (the service seed, the static build, the fake service in evals, the seed tests)
// goes through composeMenu, so they all see the same dishes in the same order.
//
// No fs and no crypto here: the server bundle imports this through ../index.ts.
import type { SeedDish, SeedRestaurantsFile } from "../types.ts";

/** Generated dishes by kitchen id, in the order they are appended. */
export type GeneratedDishes = Readonly<Record<string, readonly SeedDish[]>>;

/**
 * The base menu with the generated dishes appended to each kitchen's own list.
 * With nothing generated it returns `base` itself (same object, so caches keyed on it still hit).
 * Otherwise a new file object; kitchens without new dishes are shared with `base`, the others are
 * shallow copies with a new dishes array. Base dish objects are never copied or changed.
 * Throws on a kitchen id that is not in the base: the generator never adds kitchens.
 */
export function composeMenu(base: SeedRestaurantsFile, generated: GeneratedDishes): SeedRestaurantsFile {
  const ids = Object.keys(generated).filter((id) => generated[id]!.length > 0);
  if (ids.length === 0) return base;
  const known = new Set(base.restaurants.map((r) => r.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`generated dishes for kitchens not in restaurants.json: ${unknown.slice(0, 5).join(", ")}`);
  return {
    ...base,
    restaurants: base.restaurants.map((r) => {
      const extra = generated[r.id];
      return extra?.length ? { ...r, dishes: [...r.dishes, ...extra] } : r;
    }),
  };
}

/** Dish count per kitchen in the generated part, in base kitchen order (kitchens with none left out). */
export function generatedCounts(base: SeedRestaurantsFile, generated: GeneratedDishes): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of base.restaurants) {
    const n = generated[r.id]?.length ?? 0;
    if (n) out[r.id] = n;
  }
  return out;
}
