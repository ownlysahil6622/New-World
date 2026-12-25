// Small group orders (round 8, decision 0005). The ONE hard group gate.
//
// The agent proposes a group cart; this decides whether it may be shown. Rules:
// - 2 to 20 diners (round 23, decision 0018; was 2 to 6); diner counts are whole numbers that add up to
//   the size. A diet split ({ veg: 3, non_veg: 7 }) may stand in for the diners, or must agree with them.
// - A veg diner gets only veg dishes; a Jain diner only Jain dishes; a vegan diner only vegan
//   dishes (veg, no dairy, no egg). A dish "for" GROUP_SHARED_LABEL must suit every diner.
// - The customer's profile (diet, Jain, vegan, allergens) applies to EVERY dish, because the
//   customer ordering is at the table and buildCart enforces the same rules.
// - With a quote: the quote must be this customer's, priced for exactly these dishes, and its
//   grandTotalPaise must be within the group budget. Totals come only from the quote.
// - Round 23: every diner group's servings (qty x serves of mains) are covered by lines that fit it, own
//   or shared. A group or diner allergy applies to every line. One dish can't go beyond a normal order.
//   Breads (about 2 per curry eater) and "10 x one dish" are warnings, never errors.
// Throws OrdersError; returns the checks that passed, for the trust sheet.
import { OrdersError } from "./errors.ts";
import type {
  Allergen, Course, Customer, Diet, Dish, GroupAssignment, GroupBreadCheck, GroupCheckResult, GroupCoverage,
  GroupDiner, GroupDietSplit, GroupRequest, GroupWarning, MatchCheck, Quote,
} from "./types.ts";

export const GROUP_MIN = 2;
/** Round 23 (decision 0018): was 6. */
export const GROUP_MAX = 20;
/** About this many bread pieces per person who has a curry. */
export const GROUP_BREADS_PER_PERSON = 2;
/** One line can't go over this many portions; the same as the cart's MAX_QTY_PER_LINE. */
export const GROUP_MAX_LINE_QTY = 20;
/** One dish (all its lines together) can't go over this many portions: a kitchen's normal order. */
export const GROUP_MAX_DISH_QTY = 40;
/** A single-serve dish at this many portions or more is a warning ("10 x Paneer Biryani"). */
export const GROUP_MANY_OF_ONE = 10;
/** The courses whose servings feed a diner. With none in the cart, every course but drinks, breads and sides counts. */
export const GROUP_MEAL_COURSES: readonly Course[] = ["main", "rice", "combo"];
/** forLabel for a dish the whole table shares (it must suit every diner). */
export const GROUP_SHARED_LABEL = "Everyone";

const DIET_RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };

function rupees(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

function isVegan(d: Dish): boolean {
  return d.diet === "veg" && !d.allergens.some((a) => a === "dairy" || a === "egg");
}

const SPLIT_KEYS = ["veg", "non_veg", "egg", "jain", "vegan"] as const;
type SplitKey = (typeof SPLIT_KEYS)[number];
const SPLIT_WORDS: Record<SplitKey, string> = { veg: "veg", non_veg: "non-veg", egg: "egg", jain: "Jain", vegan: "vegan" };
const ALLERGEN_SET = new Set<string>(["peanut", "tree_nut", "dairy", "gluten", "egg", "soy", "sesame", "mustard", "fish", "shellfish"]);

/** Diners from a diet split: { veg: 3, non_veg: 7 } -> [{label:"3 veg",count:3,diet:"veg"},{label:"7 non-veg",count:7,diet:"non_veg"}]. */
export function dinersFromSplit(split: GroupDietSplit): GroupDiner[] {
  const out: GroupDiner[] = [];
  for (const k of SPLIT_KEYS) {
    const n = split[k] ?? 0;
    if (!n) continue;
    const label = `${n} ${SPLIT_WORDS[k]}`;
    if (k === "jain") out.push({ label, count: n, diet: "veg", jain: true });
    else if (k === "vegan") out.push({ label, count: n, diet: "veg", vegan: true });
    else out.push({ label, count: n, diet: k });
  }
  return out;
}

function splitOf(diners: GroupDiner[]): Record<SplitKey, number> {
  const out: Record<SplitKey, number> = { veg: 0, non_veg: 0, egg: 0, jain: 0, vegan: 0 };
  for (const d of diners) out[d.jain ? "jain" : d.vegan ? "vegan" : (d.diet ?? "non_veg")] += d.count;
  return out;
}

function checkAllergenList(list: unknown, who: string): void {
  if (list === undefined) return;
  if (!Array.isArray(list) || list.some((a) => typeof a !== "string" || !ALLERGEN_SET.has(a)))
    throw new OrdersError("bad_request", `${who} has an unknown allergen.`);
}

/**
 * Validates the group shape and returns the diners to check: the request's, or the ones built from
 * dietSplit when diners is empty. Throws bad_request.
 */
export function resolveGroup(group: GroupRequest): GroupRequest {
  if (!group || typeof group !== "object") throw new OrdersError("bad_request", "A group order needs a group.");
  const { size, dietSplit } = group;
  if (!Number.isInteger(size) || size < GROUP_MIN || size > GROUP_MAX)
    throw new OrdersError("bad_request", `Group orders are for ${GROUP_MIN} to ${GROUP_MAX} people.`);
  if (dietSplit !== undefined) {
    if (!dietSplit || typeof dietSplit !== "object") throw new OrdersError("bad_request", "The diet split must be counts per diet.");
    let sum = 0;
    for (const [k, v] of Object.entries(dietSplit)) {
      if (!(SPLIT_KEYS as readonly string[]).includes(k)) throw new OrdersError("bad_request", `Unknown diet "${k}" in the split.`);
      if (v === undefined) continue;
      if (!Number.isInteger(v) || (v as number) < 0) throw new OrdersError("bad_request", `The ${k} count must be a whole number.`);
      sum += v as number;
    }
    if (sum !== size) throw new OrdersError("bad_request", `The diet split adds up to ${sum}, not ${size}.`);
  }
  checkAllergenList(group.allergens, "The group");
  const given = Array.isArray(group.diners) ? group.diners : undefined;
  const diners = given && given.length ? given : dietSplit ? dinersFromSplit(dietSplit) : undefined;
  if (!diners || diners.length === 0) throw new OrdersError("bad_request", "Say who is eating.");
  const labels = new Set<string>();
  let total = 0;
  for (const d of diners) {
    if (!d || typeof d.label !== "string" || !d.label.trim()) throw new OrdersError("bad_request", "Each diner group needs a label.");
    if (!Number.isInteger(d.count) || d.count < 1) throw new OrdersError("bad_request", `"${d.label}" needs a whole number of people.`);
    if (d.diet !== undefined && d.diet !== "veg" && d.diet !== "egg" && d.diet !== "non_veg")
      throw new OrdersError("bad_request", `"${d.label}" has an unknown diet.`);
    if (labels.has(d.label) || d.label === GROUP_SHARED_LABEL)
      throw new OrdersError("bad_request", `Diner label "${d.label}" is used twice.`);
    checkAllergenList(d.allergens, `"${d.label}"`);
    labels.add(d.label);
    total += d.count;
  }
  if (total !== size) throw new OrdersError("bad_request", `The diners add up to ${total}, not ${size}.`);
  if (dietSplit && given && given.length) {
    const have = splitOf(given);
    const bad = SPLIT_KEYS.find((k) => have[k] !== (dietSplit[k] ?? 0));
    if (bad) throw new OrdersError("bad_request", `The diners have ${have[bad]} ${SPLIT_WORDS[bad]}, the diet split says ${dietSplit[bad] ?? 0}.`);
  }
  if (group.budgetPaise !== undefined && (!Number.isInteger(group.budgetPaise) || group.budgetPaise <= 0))
    throw new OrdersError("bad_request", "The budget must be a whole number of paise above 0.");
  return { ...group, diners };
}

/** Validates the group shape alone. Throws bad_request. */
export function validateGroup(group: GroupRequest): void {
  resolveGroup(group);
}

/** Why this dish does not suit this diner, or undefined. */
function dinerConflict(dish: Dish, diner: GroupDiner): string | undefined {
  const needsVeg = diner.diet === "veg" || diner.jain || diner.vegan;
  if (needsVeg && dish.diet !== "veg") return `${dish.name} is not veg, and it is for ${diner.label}.`;
  if (diner.diet === "egg" && dish.diet === "non_veg") return `${dish.name} has meat or fish, and it is for ${diner.label}.`;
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

function dinerNeed(diner: GroupDiner): "veg" | "egg" | "Jain" | "vegan" | undefined {
  if (diner.vegan) return "vegan";
  if (diner.jain) return "Jain";
  if (diner.diet === "veg") return "veg";
  if (diner.diet === "egg") return "egg";
  return undefined;
}

const isBread = (d: Dish) => d.course === "bread" || d.kind === "bread";
const isCurry = (d: Dish) =>
  d.kind === "curry" || d.kind === "dal" || (d.kind === undefined && d.tags.some((t) => t === "curry" || t === "gravy" || t === "dal"));
const PIECE_RE = /(\d+)\s*(?:pieces?|pcs?|buns?|pav|flatbreads?|rotis?|naans?|kulchas?|parathas?|puris?|bhaturas?)\b/i;
/** Bread pieces in one portion: from portion ("2 pieces"), else 2 per person it serves when it serves more than 1, else 1. */
function breadPieces(d: Dish): number {
  const m = d.portion ? PIECE_RE.exec(d.portion) : null;
  if (m) return Number(m[1]);
  return d.serves > 1 ? d.serves * GROUP_BREADS_PER_PERSON : 1;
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
  request: GroupRequest,
  quote?: Quote,
): GroupCheckResult {
  const group = resolveGroup(request);
  // A group or diner allergy applies to the whole order, like the customer's own.
  const tableAllergens = [...new Set<Allergen>([...(group.allergens ?? []), ...group.diners.flatMap((d) => d.allergens ?? [])])];
  const dishes: Array<{ dish: Dish; line: GroupAssignment }> = [];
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
    if (line.qty > GROUP_MAX_LINE_QTY)
      throw new OrdersError("bad_request", `Quantity for ${line.dishId} must be ${GROUP_MAX_LINE_QTY} at most on one line.`);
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
    const tableHit = dish.allergens.filter((a) => tableAllergens.includes(a));
    if (tableHit.length)
      throw new OrdersError("allergen_conflict", `${dish.name} contains ${tableHit.map((a) => ALLERGEN_WORDS[a]).join(", ")}, and someone at the table is allergic.`);
    const avoid = [...new Set<Allergen>([...tp.allergens, ...tableAllergens])];
    if (avoid.length)
      own.push({ kind: "allergy", ok: true, label: `No ${avoid.map((a) => ALLERGEN_WORDS[a]).join(", ")} — for everyone` });

    dishes.push({ dish, line });
    qtyByDish.set(dish.id, (qtyByDish.get(dish.id) ?? 0) + line.qty);
    assignments.push({ dishId: dish.id, qty: line.qty, forLabel: line.forLabel, checks: own });
    checks.push(...own);
  }

  const warnings = quantityChecks(dishes, group.size);
  const coverage = coverageOf(dishes, group);
  const short = coverage.find((c) => !c.covered);
  if (short) {
    const have = short.ownServings + short.sharedServings;
    const who = short.need ? dinerWords({ label: short.label, count: short.count }, short.need) : short.label;
    throw new OrdersError(
      "bad_request",
      `There are ${have} serving${have === 1 ? "" : "s"} for ${who}, who need${short.count === 1 ? "s" : ""} ${short.count}.`,
    );
  }
  const breads = breadCheck(dishes, group);
  if (breads) warnings.push(...breadWarnings(breads));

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
  return { size: group.size, diners: group.diners, assignments, checks, coverage, ...(breads ? { breads } : {}), warnings };
}

type Picked = Array<{ dish: Dish; line: GroupAssignment }>;

/** One dish beyond a normal order is an error; many of one single-serve dish is a warning. */
function quantityChecks(picked: Picked, size: number): GroupWarning[] {
  const byDish = new Map<string, { dish: Dish; qty: number }>();
  for (const { dish, line } of picked) {
    const e = byDish.get(dish.id) ?? { dish, qty: 0 };
    e.qty += line.qty;
    byDish.set(dish.id, e);
  }
  const warnings: GroupWarning[] = [];
  const servingCap = Math.max(2 * size, 6);
  for (const { dish, qty } of byDish.values()) {
    if (qty > GROUP_MAX_DISH_QTY)
      throw new OrdersError("bad_request", `${qty} × ${dish.name} is more than a kitchen takes as one order (${GROUP_MAX_DISH_QTY} at most).`);
    if (!isBread(dish) && qty * dish.serves > servingCap)
      throw new OrdersError("bad_request", `${qty} × ${dish.name} feeds ${qty * dish.serves}, more than twice a table of ${size}.`);
    if (!isBread(dish) && dish.course !== "drink" && dish.serves === 1 && qty >= GROUP_MANY_OF_ONE)
      warnings.push({ code: "many_of_one", dishId: dish.id, message: `${qty} × ${dish.name} for one table. A second dish would give people a choice.` });
  }
  return warnings;
}

/** Servings per diner group: own lines first, then shared lines (which suit everyone) fill any gap. */
function coverageOf(picked: Picked, group: GroupRequest): GroupCoverage[] {
  const hasMeal = picked.some(({ dish }) => GROUP_MEAL_COURSES.includes(dish.course));
  const counts = (d: Dish) =>
    hasMeal ? GROUP_MEAL_COURSES.includes(d.course) : !isBread(d) && d.course !== "drink" && d.course !== "side";
  const own = new Map<string, number>();
  let pool = 0;
  for (const { dish, line } of picked) {
    if (!counts(dish)) continue;
    const servings = line.qty * dish.serves;
    if (line.forLabel === GROUP_SHARED_LABEL) pool += servings;
    else own.set(line.forLabel, (own.get(line.forLabel) ?? 0) + servings);
  }
  return group.diners.map((d) => {
    const mine = own.get(d.label) ?? 0;
    const take = Math.min(Math.max(d.count - mine, 0), pool);
    pool -= take;
    const need = dinerNeed(d);
    return { label: d.label, count: d.count, ...(need ? { need } : {}), ownServings: mine, sharedServings: take, covered: mine + take >= d.count };
  });
}

/** Undefined when no line is a curry or dal. Curry eaters: the diners a curry line is for (shared = everyone). */
function breadCheck(picked: Picked, group: GroupRequest): GroupBreadCheck | undefined {
  const fed = new Set<string>();
  let any = false;
  let pieces = 0;
  for (const { dish, line } of picked) {
    if (isBread(dish)) pieces += line.qty * breadPieces(dish);
    else if (isCurry(dish)) {
      any = true;
      if (line.forLabel === GROUP_SHARED_LABEL) group.diners.forEach((d) => fed.add(d.label));
      else fed.add(line.forLabel);
    }
  }
  if (!any) return undefined;
  const curryEaters = group.diners.filter((d) => fed.has(d.label)).reduce((n, d) => n + d.count, 0);
  return { curryEaters, target: curryEaters * GROUP_BREADS_PER_PERSON, pieces };
}

/** "About 2 per person": under 1.5 or over 3 per curry eater is worth a line. */
function breadWarnings(b: GroupBreadCheck): GroupWarning[] {
  if (b.pieces < b.curryEaters * 1.5)
    return [{ code: "bread_short", message: `${b.pieces} bread${b.pieces === 1 ? "" : "s"} for ${b.curryEaters} with curry; about ${b.target} would do.` }];
  if (b.pieces > b.curryEaters * 3)
    return [{ code: "bread_over", message: `${b.pieces} breads for ${b.curryEaters} with curry; about ${b.target} would do.` }];
  return [];
}
