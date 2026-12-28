// Small group orders (round 8, decision 0005). Owner: Liang.
// "Dinner for 4, one is veg, under 1200" -> one restaurant, one cart sized for 4, one bill, and a
// card that says who each dish is for. The planner (rules.ts) picks the dishes; this file names
// the diners, builds the assignments and runs the ONE hard gate (orders.checkGroupCart) before a
// card is shown. A card the gate rejects is never shown.
import type { Allergen, Dish, GroupAssignment, GroupCardInfo, GroupDietSplit, GroupDiner, GroupRequest, MatchCheck, OptionCard, Quote } from "@newworld/orders/types";
import { GROUP_MAX as SERVICE_GROUP_MAX } from "@newworld/orders/group";
import { bannedAllergens, isAllIn, type GuardedTools } from "./guard.ts";

export const GROUP_MIN = 2;
/** Round 23 (decision 0018): the service's own limit (was 6). */
export const GROUP_MAX = SERVICE_GROUP_MAX;
/** forLabel for a dish the whole table shares. Same value as services/orders/src/group.ts. */
export const GROUP_SHARED = "Everyone";

/** The planner's view of one group of eaters (rules.ts GroupPart). */
export interface PartLike {
  label: string;
  count: number;
  diet?: "veg" | "non_veg" | "egg";
  jain?: boolean;
  vegan?: boolean;
}

const ALLERGEN_LABEL: Record<Allergen, string> = {
  peanut: "No peanuts", tree_nut: "No tree nuts", dairy: "No dairy", gluten: "No gluten", egg: "No egg",
  soy: "No soy", sesame: "No sesame", mustard: "No mustard", fish: "No fish", shellfish: "No shellfish",
};

/** True when some diner has a diet the dishes must keep (veg, Jain, vegan). */
export function hasDietNeed(parts: PartLike[] | undefined): boolean {
  return !!parts?.some((p) => p.diet === "veg" || p.jain || p.vegan);
}

export function needOf(d: { diet?: string; jain?: boolean; vegan?: boolean }): "Jain" | "vegan" | "veg" | undefined {
  return d.jain ? "Jain" : d.vegan ? "vegan" : d.diet === "veg" ? "veg" : undefined;
}

/**
 * Who a check is for, in plain words: "the veg diner", "the 2 Jain diners", "everyone".
 * Used in trust-sheet labels: "Veg — for the veg diner", "No peanuts — for everyone".
 */
export function dinerWords(d: { count: number; diet?: string; jain?: boolean; vegan?: boolean; label: string }): string {
  const need = needOf(d);
  if (!need) return d.label;
  return d.count === 1 ? `the ${need} diner` : `the ${d.count} ${need} diners`;
}
export const FOR_EVERYONE = " — for everyone";

export function isJainDish(d: Dish): boolean {
  return d.jain === true || d.tags.includes("jain") || /\bjain\b/i.test(d.name);
}

export function isVeganDish(d: Dish): boolean {
  return d.diet === "veg" && !d.allergens.some((a) => a === "dairy" || a === "egg");
}

/** Whether this dish suits this diner's need. */
export function suits(d: Dish, diner: { diet?: string; jain?: boolean; vegan?: boolean }): boolean {
  if ((diner.diet === "veg" || diner.jain || diner.vegan) && d.diet !== "veg") return false;
  if (diner.jain && !isJainDish(d)) return false;
  if (diner.vegan && !isVeganDish(d)) return false;
  return true;
}

/**
 * The diners for a group card. "one is veg" at a table of 4 -> "1 veg" and "3 others".
 * Labels are unique and the counts add up to `people`.
 */
export function groupDiners(parts: PartLike[], people: number): { diners: GroupDiner[]; partLabels: string[]; restLabel?: string } {
  const diners: GroupDiner[] = [];
  const partLabels: string[] = [];
  const used = new Set<string>([GROUP_SHARED]);
  const unique = (l: string) => {
    let out = l;
    for (let i = 2; used.has(out); i++) out = `${l} (${i})`;
    used.add(out);
    return out;
  };
  for (const p of parts) {
    const need = needOf(p) ?? (p.diet === "non_veg" ? "non-veg" : undefined);
    const label = unique(need ? `${p.count} ${need}` : p.label);
    partLabels.push(label);
    diners.push({
      label,
      count: p.count,
      ...(p.diet ? { diet: p.diet } : p.jain || p.vegan ? { diet: "veg" as const } : {}),
      ...(p.jain ? { jain: true } : {}),
      ...(p.vegan ? { vegan: true } : {}),
    });
  }
  const rest = people - parts.reduce((n, p) => n + p.count, 0);
  let restLabel: string | undefined;
  if (rest > 0) {
    restLabel = unique(`${rest} other${rest > 1 ? "s" : ""}`);
    diners.push({ label: restLabel, count: rest });
  }
  return { diners, partLabels, restLabel };
}

/** Per-dish checks for the trust sheet, computed here from the catalogue (true by construction, re-checked by the gate). */
function assignmentChecks(tools: GuardedTools, d: Dish, forLabel: string, diners: GroupDiner[]): MatchCheck[] {
  const covered = forLabel === GROUP_SHARED ? diners : diners.filter((x) => x.label === forLabel);
  const checks: MatchCheck[] = [];
  for (const diner of covered) {
    const need = needOf(diner);
    // The row on the trust sheet already says who the dish is for; the check says what was checked.
    if (need) checks.push({ kind: "diet", ok: suits(d, diner), label: need === "veg" ? "Veg" : need === "Jain" ? "Jain" : "Vegan" });
  }
  for (const a of [...bannedAllergens(tools.customer, tools.state)].sort()) {
    checks.push({ kind: "allergy", ok: !d.allergens.includes(a), label: d.allergens.includes(a) ? `Contains ${ALLERGEN_LABEL[a].slice(3)}` : ALLERGEN_LABEL[a] });
  }
  return checks;
}

/**
 * Builds OptionCard.group for a quoted cart and runs the service's hard gate. Returns undefined
 * (the card must not be shown) when the gate says no: a diner's dish breaks their need, the size
 * is outside 2-6, the lines do not match the quote, or the total is over the group budget.
 */
export function buildGroup(
  tools: GuardedTools,
  lines: Array<{ dishId: string; qty: number; forLabel: string }>,
  diners: GroupDiner[],
  size: number,
  quote: Quote,
  budgetPaise?: number,
): GroupCardInfo | undefined {
  if (size < GROUP_MIN || size > GROUP_MAX) return undefined;
  const assignments: GroupAssignment[] = [];
  for (const l of lines) {
    const d = tools.dish(l.dishId);
    if (!d) return undefined;
    const checks = assignmentChecks(tools, d, l.forLabel, diners);
    if (checks.some((c) => !c.ok)) return undefined;
    assignments.push({ dishId: l.dishId, qty: l.qty, forLabel: l.forLabel, checks });
  }
  // Round 23 (decision 0018): the table's diet split and the group allergy go to the gate with the diners.
  const allergens = [...bannedAllergens(tools.customer, tools.state)].sort();
  // Round 29: the budget is the food price; the service checks the grand total, so it gets the same cap with the fees on top.
  if (budgetPaise && !isAllIn(tools.state)) budgetPaise += quote.bill.grandTotalPaise - quote.bill.itemTotalPaise;
  const group: GroupRequest = { size, diners, dietSplit: dietSplitOf(diners), ...(allergens.length ? { allergens } : {}), ...(budgetPaise ? { budgetPaise } : {}) };
  let warnings: string[] = [];
  try {
    const full = tools.checkGroupOrder(assignments, group, quote);
    if (full) warnings = full.warnings.map((w) => w.message);
    else tools.checkGroupCart(assignments, group, quote);
  } catch {
    return undefined;
  }
  return { size, diners, assignments, ...(warnings.length ? { warnings } : {}) };
}

/** The diet counts of these diners (a diner with no diet eats anything: non_veg). Always adds up to the size. */
export function dietSplitOf(diners: GroupDiner[]): GroupDietSplit {
  const out: Required<GroupDietSplit> = { veg: 0, non_veg: 0, egg: 0, jain: 0, vegan: 0 };
  for (const d of diners) out[d.jain ? "jain" : d.vegan ? "vegan" : (d.diet ?? "non_veg")] += d.count;
  return Object.fromEntries(Object.entries(out).filter(([, n]) => n > 0)) as GroupDietSplit;
}

/** The gate's warnings for a group card or bill, as one line ("" when none). Never blocking. */
export function groupWarningLine(group: GroupCardInfo | undefined): string {
  const w = group?.warnings ?? [];
  return w.length ? `Worth knowing: ${w.slice(0, 2).map((x) => x.replace(/\.$/, "")).join("; ")}.` : "";
}

/**
 * Who each dish on an already-built card is for, when the card did not come from the planner
 * (a talk edit: "add a coke", "cheaper", a "yes" to an offer). Each diner with a need gets the
 * dishes that suit them, enough to feed them; the rest of the mains go to everyone else; sides
 * are shared and must suit every diner. Undefined when a diner with a need is left with nothing.
 */
export function assignCard(tools: GuardedTools, card: OptionCard, diners: GroupDiner[]): Array<{ dishId: string; qty: number; forLabel: string }> | undefined {
  const SIDE = ["bread", "drink", "side", "dessert"];
  const left = card.dishes.map((x) => ({ dishId: x.dishId, qty: x.qty, d: tools.dish(x.dishId) }));
  if (left.some((x) => !x.d)) return undefined;
  const out: Array<{ dishId: string; qty: number; forLabel: string }> = [];
  const others = diners.filter((x) => !needOf(x));
  // Strictest needs first (Jain and vegan before veg), so a shared veg dish is not used up by the wrong diner.
  const needy = diners.filter((x) => needOf(x)).sort((a, b) => Number(!!b.jain || !!b.vegan) - Number(!!a.jain || !!a.vegan));
  for (const diner of needy) {
    let need = diner.count;
    for (const x of left) {
      if (need <= 0) break;
      if (x.qty <= 0 || SIDE.includes(x.d!.course) || !suits(x.d!, diner)) continue;
      const take = Math.min(x.qty, Math.ceil(need / x.d!.serves));
      out.push({ dishId: x.dishId, qty: take, forLabel: diner.label });
      x.qty -= take;
      need -= take * x.d!.serves;
    }
    if (need > 0) return undefined;
  }
  for (const x of left) {
    if (x.qty <= 0) continue;
    const isSide = SIDE.includes(x.d!.course);
    // A main nobody with a need is eating goes to the others; a side (or a main with no "others") is shared.
    const forLabel = !isSide && others.length === 1 ? others[0]!.label : GROUP_SHARED;
    out.push({ dishId: x.dishId, qty: x.qty, forLabel });
  }
  return out;
}
