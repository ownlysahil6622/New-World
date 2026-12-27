// @newworld/orders - order service. Owner: Werner.
// Contract: ./types.ts and docs/decisions/0002-prototype-stack-and-contract.md.
//
// Usage from API routes and the agent:
//   import { getOrdersService, toApiError } from "@newworld/orders";
//   const orders = getOrdersService();          // one shared in-memory store
//
// In tests, build an isolated one with a fake clock:
//   createOrdersService({ now: () => t, trackingSpeed: 60 })
import restaurantsJson from "../seed/restaurants.json" with { type: "json" };
import { createOrdersServiceFrom, seedCustomers, type OrdersServiceImpl, type OrdersServiceOptions } from "./core.ts";
import { composeMenu } from "./menu-gen/compose.ts";
import { generateDishes } from "./menu-gen/generate.ts";
import type { SeedRestaurantsFile } from "./types.ts";

// Round 22: everything except the restaurant seed lives in ./core.ts (the static build imports that).
export * from "./core.ts";

/** restaurants.json as written (the hand-checked base menu). */
export const baseRestaurants = restaurantsJson as unknown as SeedRestaurantsFile;
/** Round 27: the whole menu: the base plus the generated dishes, appended per kitchen (src/menu-gen/). */
export const seedRestaurants = composeMenu(baseRestaurants, generateDishes(baseRestaurants));

/** A fresh service over the bundled seed. Validates the seed and throws loudly if it is bad. */
export function createOrdersService(
  opts: Partial<Omit<OrdersServiceOptions, "restaurants" | "customers">> &
    Partial<Pick<OrdersServiceOptions, "restaurants" | "customers">> = {},
): OrdersServiceImpl {
  return createOrdersServiceFrom({ restaurants: seedRestaurants, customers: seedCustomers, ...opts });
}

const GLOBAL_KEY = Symbol.for("newworld.ordersService");

/** The shared store, kept on globalThis so Next.js hot reload does not wipe it. */
export function getOrdersService(): OrdersServiceImpl {
  const g = globalThis as unknown as Record<symbol, OrdersServiceImpl | undefined>;
  return (g[GLOBAL_KEY] ??= createOrdersService());
}

/** Kept for /api/health and the home page. */
export function seedStats(): { restaurants: number; dishes: number } {
  return getOrdersService().stats();
}
