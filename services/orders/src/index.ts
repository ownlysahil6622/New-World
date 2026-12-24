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
import customersJson from "../seed/customers.json" with { type: "json" };
import { createOrdersServiceFrom, type OrdersServiceImpl, type OrdersServiceOptions } from "./service.ts";
import type { SeedCustomersFile, SeedRestaurantsFile } from "./types.ts";

export type * from "./types.ts";
export { OrdersError, SeedValidationError, isOrdersError, toApiError, type OrdersErrorCode } from "./errors.ts";
export {
  BUSINESS_NAME,
  PAYEE_VPA,
  MAX_QTY_PER_LINE,
  allergiesConfirmed,
  billAddsUp,
  createOrdersServiceFrom,
  dietAllows,
  FIRST_BILL_ALL_IN,
  FIRST_BILL_NOTHING,
  FIRST_BILL_PROMISE,
  isOpenAt,
  type OrdersServiceImpl,
  type OrdersServiceOptions,
  type OrdersStateSnapshot,
  type NewCustomerInput,
  type ServiceArea,
} from "./service.ts";
export { dishFitsProfile, reviewsForProfile, type ReviewProfile } from "./reviews.ts";
export { ALLERGENS, COURSES, DEFAULT_CUSTOMER_ID, DIETS, lightTagProblems, loadCatalogue, validateSeed } from "./seed.ts";
export * from "./pricing.ts";
export { GROUP_MAX, GROUP_MIN, GROUP_SHARED_LABEL, checkGroupAssignments, validateGroup } from "./group.ts";
export { learnTaste, emptyTasteMemory, forgetLearned, watchingNotes, TASTE_NOTE, SIGNALS_TO_LEARN, type TasteMemory, type LearnSignal } from "./taste.ts";

export const seedRestaurants = restaurantsJson as unknown as SeedRestaurantsFile;
export const seedCustomers = customersJson as unknown as SeedCustomersFile;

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
