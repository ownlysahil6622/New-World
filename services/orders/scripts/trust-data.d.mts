// Types for trust-data.mjs, so the tests can import it under strict TypeScript.
import type { SeedRestaurantsFile } from "../src/types.ts";
export function rng(key: string): () => number;
export function wordCount(s: string): number;
export function withTrustData(file: SeedRestaurantsFile): SeedRestaurantsFile;
export function serialise(file: SeedRestaurantsFile): string;
export const MEAT_WORDS: RegExp;
export const SPICE_WORDS: RegExp;
export function kindOf(dish: { name: string; description: string; course: string; serves: number }): string;
