// Round 27 (Werner): synthetic generated dishes for the scale harness (bench.ts) and scale tests.
// Not the real generator (src/menu-gen/generate.ts): these are copies of each kitchen's own dishes
// with a prefix word, so every one passes the same validation as the dish it copies.
import type { SeedDish, SeedRestaurantsFile } from "../../src/types.ts";
import type { GeneratedDishes } from "../../src/menu-gen/compose.ts";

/** Deterministic synthetic dishes: copies of each kitchen's own dishes, a prefix word per pass. */
const PREFIX = ["Smoky", "Classic", "Home-style", "Crispy", "Royal", "Street", "Coastal", "Village", "Mini", "Tiffin", "Market"];
export function copyDishes(base: SeedRestaurantsFile, extra: number): GeneratedDishes {
  const out: Record<string, SeedDish[]> = {};
  let n = 0;
  for (let k = 0; n < extra; k++) {
    for (const r of base.restaurants) {
      for (const d of r.dishes) {
        if (n >= extra) break;
        const name = `${PREFIX[k % PREFIX.length]}${k >= PREFIX.length ? ` ${k}` : ""} ${d.name}`;
        (out[r.id] ??= []).push({ ...d, id: `${d.id}-g${k}`, name, photo: { placeholder: true, alt: name } });
        n++;
      }
    }
  }
  return out;
}

