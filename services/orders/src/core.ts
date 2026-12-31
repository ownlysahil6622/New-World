// @newworld/orders/core - everything in @newworld/orders except the bundled restaurant seed.
// Round 22 (Carmack): the static build imports this, fetches the menu as JSON (see slim.ts and
// scripts/build-pages.mjs) and builds its service with createOrdersServiceFrom. Importing the
// package root would pull the 12k-dish restaurants.json into the page bundle.
import customersJson from "../seed/customers.json" with { type: "json" };
import type { SeedCustomersFile } from "./types.ts";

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
export { ALLERGENS, COURSES, DEFAULT_CUSTOMER_ID, DIETS, DISH_KINDS, DISH_SIZES, OFFER_WORDS, PIZZA_CRUSTS, dishSafetyProblems, lightTagProblems, loadCatalogue, prepareCatalogue, validateSeed } from "./seed.ts";
export * from "./pricing.ts";
export { SPICY_MIN, isSpicy, kindMealFit, mealFit, menuVersion, type MealFit } from "./genie.ts";
export {
  GROUP_BREADS_PER_PERSON, GROUP_MANY_OF_ONE, GROUP_MAX, GROUP_MAX_DISH_QTY, GROUP_MAX_LINE_QTY, GROUP_MEAL_COURSES, GROUP_MIN, GROUP_SHARED_LABEL,
  checkGroupAssignments, dinersFromSplit, resolveGroup, validateGroup,
} from "./group.ts";
export { learnTaste, emptyTasteMemory, forgetLearned, watchingNotes, TASTE_NOTE, SIGNALS_TO_LEARN, type TasteMemory, type LearnSignal } from "./taste.ts";
export { expandSeed, slimSeed } from "./slim.ts";
export { composeMenu, generatedCounts, type GeneratedDishes } from "./menu-gen/compose.ts";

/** The demo customers (small; bundled everywhere). */
export const seedCustomers = customersJson as unknown as SeedCustomersFile;
