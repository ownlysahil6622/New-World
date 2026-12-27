// Round 27 (Werner): the dish generator. PHASE 1 STUB: emits no dishes.
//
// Phase 2 fills generateDishes from José's food components (the round 22 method in
// services/orders/scripts/menu-r22/core.py: a dish is assembled from components that declare their
// allergens, diet and Jain safety; the name and description are then linted against them).
//
// Rules the real generator must keep:
// - Pure and deterministic: same base in, same dishes out (no Math.random, no clock, no network).
//   ./manifest.json records the count, the per-kitchen counts and a checksum; a test fails on drift.
// - Only kitchens already in the base; dish ids dsh_<kebab>, unique across the whole menu.
// - Every dish passes validateSeed and dishSafetyProblems (src/seed.ts) and the seed lint tests.
// - No photos: photo is { placeholder: true, alt: <dish name> } (the app draws colour + icon).
// - Fast: target well under 1 s for 100k dishes. If it is slower, cache the output in a gitignored
//   file keyed by GENERATOR_VERSION and the base checksum (see .gitignore: services/orders/.menu-cache/).
import type { SeedRestaurantsFile } from "../types.ts";
import type { GeneratedDishes } from "./compose.ts";

/** Bump when the output changes on purpose (then rewrite manifest.json). */
export const GENERATOR_VERSION = 0;

export function generateDishes(_base: SeedRestaurantsFile): GeneratedDishes {
  return {};
}
