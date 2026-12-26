// First-run setup and "Your profile": create a customer, edit them, list areas and demo customers.
// Shared by the API routes (server) and lib/browser/backend.ts (GitHub Pages build).
// Pure functions over the order service; the service validates and enforces every rule.
import { ALLERGENS, seedCustomers, type OrdersServiceImpl, type ServiceArea } from "@newworld/orders/core";
import type { Allergen, Customer, Diet, DietChoice, SpiceLevel, TasteProfile } from "@newworld/orders/types";

/** What the customer picks in setup. "jain" and "vegan" are diets on screen, flags in the profile. */
export type { DietChoice };

export interface ProfileInput {
  name?: string;
  /** Optional: create falls back to SetupResponse.defaultArea. */
  area?: string;
  diet?: DietChoice;
  /**
   * The answer to "Anything you can't eat?". REQUIRED on create (an empty list = "nothing").
   * Never default it: silence is not "no allergies". Optional on update.
   */
  allergens?: Allergen[];
  spiceLevel?: SpiceLevel;
  /** Whole rupees per person; null clears it. */
  budgetRupees?: number | null;
}

export interface DemoCustomer {
  id: string;
  name: string;
  area: string;
  diet: Diet;
  allergens: Allergen[];
}

export interface SetupResponse {
  /** Every area we deliver to, sorted by name. Koramangala only for now (decision 0012). */
  areas: ServiceArea[];
  /** Round 9: where a new customer starts: the area with the most kitchens in range. */
  defaultArea: string;
  demos: DemoCustomer[];
}

export interface ProfileResponse {
  customer: Customer;
}

const bad = (message: string) => Object.assign(new Error(message), { code: "bad_request" as const });

function parse(b: Record<string, unknown>): ProfileInput {
  const p: ProfileInput = {};
  if (b.name !== undefined) {
    if (typeof b.name !== "string") throw bad("name must be text.");
    p.name = b.name;
  }
  if (b.area !== undefined) {
    if (typeof b.area !== "string") throw bad("area must be text.");
    p.area = b.area;
  }
  if (b.diet !== undefined) {
    if (!["veg", "non_veg", "egg", "jain", "vegan"].includes(b.diet as string)) throw bad("diet must be veg, non_veg, egg, jain or vegan.");
    p.diet = b.diet as DietChoice;
  }
  if (b.allergens !== undefined) {
    if (!Array.isArray(b.allergens) || b.allergens.some((a) => !ALLERGENS.includes(a as Allergen))) throw bad(`Allergens must come from: ${ALLERGENS.join(", ")}.`);
    p.allergens = b.allergens as Allergen[];
  }
  if (b.spiceLevel !== undefined) {
    const s = b.spiceLevel;
    if (typeof s !== "number" || !Number.isInteger(s) || s < 0 || s > 4) throw bad("spiceLevel must be 0 to 4.");
    p.spiceLevel = s as SpiceLevel;
  }
  if (b.budgetRupees !== undefined) {
    const n = b.budgetRupees;
    if (n !== null && (typeof n !== "number" || !Number.isInteger(n) || n <= 0 || n > 100000)) throw bad("budgetRupees must be whole rupees.");
    p.budgetRupees = n as number | null;
  }
  return p;
}

function tasteFrom(p: ProfileInput): Partial<TasteProfile> {
  const t: Partial<TasteProfile> = {};
  if (p.diet) {
    t.diet = p.diet === "jain" || p.diet === "vegan" ? "veg" : p.diet;
    t.jain = p.diet === "jain";
    t.vegan = p.diet === "vegan";
  }
  if (p.allergens) t.allergens = p.allergens;
  if (p.spiceLevel !== undefined) t.spiceLevel = p.spiceLevel;
  if (typeof p.budgetRupees === "number") t.usualBudgetPerPersonPaise = p.budgetRupees * 100;
  // null = "no usual budget": the service clears it (create ignores it).
  else if (p.budgetRupees === null) t.usualBudgetPerPersonPaise = null as unknown as undefined;
  return t;
}

export function setupInfo(orders: OrdersServiceImpl): SetupResponse {
  return {
    areas: orders.listAreas(),
    defaultArea: orders.defaultArea(),
    demos: seedCustomers.customers.map((c) => ({
      id: c.id,
      name: c.name.replace(/\s*\(demo\)\s*$/i, ""),
      area: c.address.area,
      diet: c.tasteProfile.diet,
      allergens: c.tasteProfile.allergens,
    })),
  };
}

export function createProfile(orders: OrdersServiceImpl, body: Record<string, unknown>): ProfileResponse {
  // Round 9: the allergy answer is required, and checked before anything else. An empty list is
  // the explicit answer "nothing"; a missing one is never read as "no allergies" (decision 0006).
  if (!Array.isArray(body.allergens)) throw bad('Answer "Anything you can\'t eat?" first: send allergens as a list (empty means nothing).');
  const p = parse(body);
  // "Nothing, show me food" with no diet chip picked means non-veg (build plan 0006 §1).
  const t = tasteFrom({ ...p, diet: p.diet ?? "non_veg" });
  const customer = orders.createCustomer({
    name: p.name,
    area: p.area || orders.defaultArea(),
    diet: t.diet!,
    jain: t.jain,
    vegan: t.vegan,
    allergens: p.allergens!,
    spiceLevel: t.spiceLevel ?? 2,
    usualBudgetPerPersonPaise: t.usualBudgetPerPersonPaise ?? undefined,
  });
  return { customer };
}

export function updateProfile(orders: OrdersServiceImpl, customerId: string, body: Record<string, unknown>): ProfileResponse {
  const p = parse(body);
  if (p.name !== undefined || p.area !== undefined) orders.updateCustomer(customerId, { name: p.name, area: p.area });
  const t = tasteFrom(p);
  if (Object.keys(t).length) orders.updateTasteProfile(customerId, t);
  const customer = orders.getCustomer(customerId);
  if (!customer) throw Object.assign(new Error("Customer not found."), { code: "not_found" as const });
  return { customer };
}
