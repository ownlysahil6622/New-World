// @newworld/orders - order service. Owner: Werner.
// SCAFFOLD ONLY: seed loading for /api/health. Werner implements OrdersService
// (see ./types.ts and docs/decisions/0002-prototype-stack-and-contract.md).
import type { SeedRestaurantsFile } from "./types.ts";
// TODO(Werner): switch to "../seed/restaurants.json" once José's file lands, and validate it.
import seedJson from "../seed/restaurants.example.json";

export type * from "./types.ts";

export const BUSINESS_NAME = "New World Foods (placeholder)" as const;

const seed = seedJson as SeedRestaurantsFile;

export function seedStats(): { restaurants: number; dishes: number } {
  return {
    restaurants: seed.restaurants.length,
    dishes: seed.restaurants.reduce((n, r) => n + r.dishes.length, 0),
  };
}
