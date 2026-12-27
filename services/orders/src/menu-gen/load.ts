// Round 27 (Werner): Node-only helpers for the composed menu (fs and crypto; never in a page bundle).
// Tests, evals, the static build and scripts read the menu through readFullMenu(), so they see the
// generated dishes exactly as the service does.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { SeedRestaurantsFile } from "../types.ts";
import { composeMenu, generatedCounts, type GeneratedDishes } from "./compose.ts";
import { GENERATOR_VERSION, generateDishes } from "./generate.ts";

export const BASE_MENU_URL = new URL("../../seed/restaurants.json", import.meta.url);
export const MANIFEST_URL = new URL("./manifest.json", import.meta.url);

/** restaurants.json as written, freshly parsed (callers may change it). */
export function readBaseMenu(): SeedRestaurantsFile {
  return JSON.parse(readFileSync(BASE_MENU_URL, "utf8")) as SeedRestaurantsFile;
}

/** Base + generated dishes, freshly parsed and generated (callers may change it). */
export function readFullMenu(): SeedRestaurantsFile {
  const base = readBaseMenu();
  return composeMenu(base, generateDishes(base));
}

export interface MenuManifest {
  generatorVersion: number;
  /** Generated dishes only (the base is restaurants.json). */
  count: number;
  /** Generated dishes per kitchen id (kitchens with none left out). */
  perRestaurant: Record<string, number>;
  /** sha256 of the generated dishes as JSON, kitchens in base order. "" when there are none. */
  checksum: string;
}

/** The manifest the current generator produces for this base. */
export function manifestFor(base: SeedRestaurantsFile, generated: GeneratedDishes = generateDishes(base)): MenuManifest {
  const perRestaurant = generatedCounts(base, generated);
  const count = Object.values(perRestaurant).reduce((a, b) => a + b, 0);
  let checksum = "";
  if (count) {
    const h = createHash("sha256");
    for (const r of base.restaurants) for (const d of generated[r.id] ?? []) h.update(JSON.stringify(d)).update("\n");
    checksum = h.digest("hex");
  }
  return { generatorVersion: GENERATOR_VERSION, count, perRestaurant, checksum };
}

export function readManifest(): MenuManifest {
  return JSON.parse(readFileSync(MANIFEST_URL, "utf8")) as MenuManifest;
}
