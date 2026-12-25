// Round 22 (Carmack): the menu as the static build ships it. 12k dishes made the seed 7 MB of JS in
// the page bundle; now scripts/build-pages.mjs writes it as a fetched JSON file with the default values
// left out, and the browser puts them back before the service validates it (validation still runs in
// the page: a seed that would not load on the server does not load in the browser either).
import type { SeedDish, SeedRestaurantsFile } from "./types.ts";

/**
 * Dish fields that are left out when they hold the default:
 * available: true, jain: false, photo: { placeholder: true, alt: <dish name> }.
 */
export function slimSeed(rf: SeedRestaurantsFile): unknown {
  return {
    ...rf,
    restaurants: rf.restaurants.map((r) => ({
      ...r,
      dishes: r.dishes.map((d) => {
        const { available, jain, photo, ...rest } = d;
        const out: Record<string, unknown> = { ...rest };
        if (available !== true) out.available = available;
        if (jain !== false && jain !== undefined) out.jain = jain;
        if (jain === undefined) out.jain = null; // keep "not set" distinct from false
        const keys = photo ? Object.keys(photo) : [];
        const defaultPhoto = photo && keys.length === 2 && photo.placeholder === true && photo.alt === d.name;
        if (!defaultPhoto) out.photo = photo;
        return out;
      }),
    })),
  };
}

/** The inverse of slimSeed. Returns a SeedRestaurantsFile equal (deepEqual) to the one slimmed. */
export function expandSeed(slim: unknown): SeedRestaurantsFile {
  const rf = slim as SeedRestaurantsFile;
  for (const r of rf.restaurants ?? []) {
    for (const d of (r.dishes ?? []) as Array<SeedDish & { jain?: boolean | null }>) {
      if (d.available === undefined) d.available = true;
      if (d.jain === undefined) d.jain = false;
      else if (d.jain === null) delete d.jain;
      if (d.photo === undefined) d.photo = { placeholder: true, alt: d.name };
    }
  }
  return rf;
}
