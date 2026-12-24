// Small group orders (round 8, decision 0005). The ONE hard group gate.
//
// The agent proposes a group cart; this decides whether it may be shown. Rules:
// - 2 to 6 diners; diner counts are whole numbers that add up to the size.
// - A veg diner gets only veg dishes; a Jain diner only Jain dishes; a vegan diner only vegan
//   dishes (veg, no dairy, no egg). A dish "for" GROUP_SHARED_LABEL must suit every diner.
// - The customer's profile (diet, Jain, vegan, allergens) applies to EVERY dish, because the
//   customer ordering is at the table and buildCart enforces the same rules.
// - With a quote: the quote must be this customer's, priced for exactly these dishes, and its
//   grandTotalPaise must be within the group budget. Totals come only from the quote.
// Throws OrdersError; returns the checks that passed, for the trust sheet.
import { OrdersError } from "./errors.ts";
import type { Allergen, Customer, Diet, Dish, GroupAssignment, GroupDiner, GroupRequest, MatchCheck, Quote } from "./types.ts";

export const GROUP_MIN = 2;
export const GROUP_MAX = 6;
/** forLabel for a dish the whole table shares (it must suit every diner). */
export const GROUP_SHARED_LABEL = "Everyone";

const DIET_RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };

function rupees(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

function isVegan(d: Dish): boolean {
  return d.diet === "veg" && !d.allergens.some((a) => a === "dairy" || a === "egg");
}

/** Validates the group shape alone. Throws bad_request. */
export function validateGroup(group: GroupRequest): void {
  if (!group || typeof group !== "object") throw new OrdersError("bad_request", "A group order needs a group.");
  const { size, diners } = group;
  if (!Number.isInteger(size) || size < GROUP_MIN || size > GROUP_MAX)
    throw new OrdersError("bad_request", `Group orders are for ${GROUP_MIN} to ${GROUP_MAX} people.`);
  if (!Array.isArray(diners) || diners.length === 0) throw new OrdersError("bad_request", "Say who is eating.");
  const labels = new Set<string>();
  let total = 0;
  for (const d of diners) {
    if (!d || typeof d.label !== "string" || !d.label.trim()) throw new OrdersError("bad_request", "Each diner group needs a label.");
    if (!Number.isInteger(d.count) || d.count < 1) throw new OrdersError("bad_request", `"${d.label}" needs a whole number of people.`);
    if (d.diet !== undefined && d.diet !== "veg" && d.diet !== "non_veg")
      throw new OrdersError("bad_request", `"${d.label}" has an unknown diet.`);
    if (labels.has(d.label) || d.label === GROUP_SHARED_LABEL)
      throw new OrdersError("bad_request", `Diner label "${d.label}" is used twice.`);
    labels.add(d.label);
    total += d.count;
  }
  if (total !== size) throw new OrdersError("bad_request", `The diners add up to ${total}, not ${size}.`);
  if (group.budgetPaise !== undefined && (!Number.isInteger(group.budgetPaise) || group.budgetPaise <= 0))
    throw new OrdersError("bad_request", "The budget must be a whole number of paise above 0.");
}

/** Why this dish does not suit this diner, or undefined. */
function dinerConflict(dish: Dish, diner: GroupDiner): string | undefined {
  const needsVeg = diner.diet === "veg" || diner.jain || diner.vegan;
  if (needsVeg && dish.diet !== "veg") return `${dish.name} is not veg, and it is for ${diner.label}.`;
  if (diner.jain && !dish.jain) return `${dish.name} is not marked Jain, and it is for ${diner.label}.`;
  if (diner.vegan && !isVegan(dish)) return `${dish.name} is not vegan, and it is for ${diner.label}.`;
  return undefined;
}

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
/** "the veg diner", "the 2 Jain diners". */
function dinerWords(diner: GroupDiner, need: string): string {
  return diner.count === 1 ? `the ${need} diner` : `the ${diner.count} ${need} diners`;
}
const ALLERGEN_WORDS: Record<Allergen, string> = {
  peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg",
  soy: "soy", sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish",
};

function dinerNeed(diner: GroupDiner): string | undefined {
  if (diner.vegan) return "vegan";
  if (diner.jain) return "Jain";
  if (diner.diet === "veg") return "veg";
  return undefined;
}

/** Why this dish breaks the customer's own profile, or undefined. Allergens are allergen_conflict. */
function profileConflict(dish: Dish, c: Customer): { code: "allergen_conflict"; message: string } | undefined {
  const tp = c.tasteProfile;
  const hit = dish.allergens.filter((a: Allergen) => tp.allergens.includes(a));
  if (hit.length) return { code: "allergen_conflict", message: `${dish.name} contains ${hit.join(", ")}.` };
  if (DIET_RANK[dish.diet] > DIET_RANK[tp.diet])
    return { code: "allergen_conflict", message: `${dish.name} does not fit your ${tp.diet.replace("_", "-")} profile.` };
  if (tp.jain && !dish.jain) return { code: "allergen_conflict", message: `${dish.name} is not marked Jain.` };
  if (tp.vegan && !isVegan(dish)) return { code: "allergen_conflict", message: `${dish.name} is not vegan.` };
  return undefined;
}

/**
 * Checks every assignment and returns them with their checks filled in (for OptionCard.group).
 * Throws on the first rule broken. `getDish` is the catalogue lookup.
 */
export function checkGroupAssignments(
  customer: Customer,
  getDish: (id: string) => Dish | undefined,
  lines: GroupAssignment[],
  group: GroupRequest,
  quote?: Quote,
): { assignments: GroupAssignment[]; checks: MatchCheck[] } {
  validateGroup(group);
  if (!Array.isArray(lines) || lines.length === 0) throw new OrdersError("bad_request", "The group cart is empty.");
  const byLabel = new Map(group.diners.map((d) => [d.label, d]));
  const tp = customer.tasteProfile;
  let restaurantId: string | undefined;
  const qtyByDish = new Map<string, number>();
  const assignments: GroupAssignment[] = [];
  const checks: MatchCheck[] = [];

  for (const line of lines) {
    if (!line || typeof line.dishId !== "string") throw new OrdersError("bad_request", "Each group line needs a dishId.");
    if (!Number.isInteger(line.qty) || line.qty < 1) throw new OrdersError("bad_request", `Quantity for ${line.dishId} must be a whole number.`);
    const dish = getDish(line.dishId);
    if (!dish) throw new OrdersError("bad_request", `Dish ${line.dishId} is not on any menu.`);
    if (restaurantId && dish.restaurantId !== restaurantId)
      throw new OrdersError("bad_request", "A group order is one restaurant.");
    restaurantId = dish.restaurantId;
    if (!dish.available) throw new OrdersError("dish_unavailable", `${dish.name} is not available right now.`);

    const shared = line.forLabel === GROUP_SHARED_LABEL;
    const diners = shared ? group.diners : byLabel.has(line.forLabel) ? [byLabel.get(line.forLabel)!] : undefined;
    if (!diners) throw new OrdersError("bad_request", `${dish.name} is for "${line.forLabel}", who is not in this group.`);

    const own: MatchCheck[] = [];
    for (const diner of diners) {
      const conflict = dinerConflict(dish, diner);
      if (conflict) throw new OrdersError("bad_request", conflict);
      const need = dinerNeed(diner);
      if (need) own.push({ kind: "diet", ok: true, label: `${cap(need)} — for ${dinerWords(diner, need)}` });
    }
    const pc = profileConflict(dish, customer);
    if (pc) throw new OrdersError(pc.code, pc.message);
    if (tp.allergens.length)
      own.push({ kind: "allergy", ok: true, label: `No ${tp.allergens.map((a) => ALLERGEN_WORDS[a]).join(", ")} — for everyone` });

    qtyByDish.set(dish.id, (qtyByDish.get(dish.id) ?? 0) + line.qty);
    assignments.push({ dishId: dish.id, qty: line.qty, forLabel: line.forLabel, checks: own });
    checks.push(...own);
  }

  checks.unshift({ kind: "history", ok: true, label: `Sized for ${group.size}` });

  if (quote) {
    if (quote.customerId !== customer.id) throw new OrdersError("not_found", `No quote ${quote.id}.`);
    if (quote.restaurantId !== restaurantId) throw new OrdersError("bad_request", "The quote is for another restaurant.");
    const quoted = new Map<string, number>();
    for (const l of quote.lines) quoted.set(l.dishId, (quoted.get(l.dishId) ?? 0) + l.qty);
    const same = quoted.size === qtyByDish.size && [...qtyByDish].every(([id, q]) => quoted.get(id) === q);
    if (!same) throw new OrdersError("bad_request", "The quote does not match the group's dishes.");
    if (group.budgetPaise !== undefined) {
      const total = quote.bill.grandTotalPaise;
      if (total > group.budgetPaise)
        throw new OrdersError("bad_request", `${rupees(total)} all in is over the ${rupees(group.budgetPaise)} budget.`);
      checks.push({ kind: "budget", ok: true, label: `${rupees(total)} all in, within ${rupees(group.budgetPaise)} for ${group.size}` });
    }
  }
  return { assignments, checks };
}
