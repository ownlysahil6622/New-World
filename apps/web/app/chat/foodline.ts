// Round 12 (docs/design/round12-hierarchy-spec.md §1): the one order every dish answers in, and the food line
// built only from our data. Pure functions, no React, so the formatter is unit-tested (test/foodline.test.ts).
//
// Food line: `[first clause of description] · [heat word] · serves [N]`
// Fact line: `₹X all-in · 26–36 min · ★ 4.1` (the caller formats ₹ from the bill or a quote, never from text)
import type { GroupCardInfo, GroupDiner } from "@newworld/orders/types";

/** Heat words from spiceLevel 0–4. Words only, never chilli icons. */
export const HEAT_WORDS = ["no heat", "mild", "medium", "hot", "very hot"] as const;

/** The longest clause each surface has room for (spec §6 `--nw-food-clause-max`). */
export const CLAUSE_MAX = { row: 26, card: 44 } as const;
/**
 * A row's whole food line must fit one line at 375 (about 32 characters at 13px) so it never ends in "…"
 * (spec §8). Over that, the clause is dropped and the line keeps heat · serves.
 */
export const ROW_LINE_MAX = 32;

export interface FoodLineDish {
  description?: string;
  spiceLevel?: number;
  /** People one portion feeds. Absent: "serves N" is left out, never guessed. */
  serves?: number;
  qty: number;
  /** Round 23 review: used only to leave breads and drinks out of "serves N". */
  name?: string;
}

/**
 * The description up to the first `,` `.` `;` or " with ". Never mid-word, never an ellipsis.
 * Empty when there is no description.
 */
export function firstClause(description: string | undefined): string {
  const d = (description ?? "").trim();
  if (!d) return "";
  const cut = d.search(/[,.;]|\swith\s/i);
  return (cut < 0 ? d : d.slice(0, cut)).trim();
}

export function heatWord(level: number | undefined): string | undefined {
  if (level === undefined || !Number.isFinite(level)) return undefined;
  return HEAT_WORDS[Math.max(0, Math.min(4, Math.round(level)))];
}

/** Sum of serves × qty across the dishes; undefined if any dish has no `serves` (never guess). */
/** Round 23 review: breads, raita and drinks feed nobody on their own ("Dal Makhani x10 + Tandoori Roti x20" is not "serves 30"). */
const SIDE_NAME = /\b(?:naan|rotis?|paratha|parotta|kulcha|phulka|chapati|chapathi|bread|pav|raita|papad|coke|cola|soda|lassi|chaas|buttermilk|water|juice)\b/i;
const MEAL_NAME = /\b(?:biryani|thali|combo|curry|masala|meal|platter)\b/i;

export function servesOf(dishes: FoodLineDish[]): number | undefined {
  if (!dishes.length || dishes.some((d) => typeof d.serves !== "number" || !(d.serves > 0))) return undefined;
  const feeding = dishes.filter((d) => !(SIDE_NAME.test(d.name ?? "") && !MEAL_NAME.test(d.name ?? "")));
  return (feeding.length ? feeding : dishes).reduce((n, d) => n + d.serves! * Math.max(1, d.qty), 0);
}

/**
 * "Black bean and beet patty · mild · serves 1". The clause comes from the main (first) dish; so does the
 * heat word (combos use the main dish's level). A clause longer than `max` is dropped, leaving heat · serves.
 */
export function foodLine(dishes: FoodLineDish[], max: number = CLAUSE_MAX.card, lineMax?: number): string {
  const main = dishes[0];
  if (!main) return "";
  const n = servesOf(dishes);
  const rest = [heatWord(main.spiceLevel), n !== undefined ? `serves ${n}` : undefined].filter(Boolean).join(" · ");
  let clause = firstClause(main.description);
  // A lone word ("Dark", "Crisp") is half a thought, not what the dish is: leave it out.
  if (!/\s/.test(clause) || clause.length > max) clause = "";
  if (clause && lineMax !== undefined && `${clause} · ${rest}`.length > lineMax) clause = "";
  return [clause, rest].filter(Boolean).join(" · ");
}

// ---------- Diet mark ----------

const DIET_RANK = { veg: 0, egg: 1, non_veg: 2 } as const;
type DietKey = keyof typeof DIET_RANK;

/**
 * The one diet mark for a pick of several dishes: the least restrictive diet among them, so a combo or a
 * group order with one chicken dish never wears the green veg mark. Undefined for no dishes.
 */
export function cardDiet(dishes: ReadonlyArray<{ diet: DietKey }>): DietKey | undefined {
  let out: DietKey | undefined;
  for (const d of dishes) if (out === undefined || DIET_RANK[d.diet] > DIET_RANK[out]) out = d.diet;
  return out;
}

// ---------- Groups ----------

/** services/orders/src/group.ts GROUP_SHARED_LABEL: a dish for the whole table (kept in step by apps/web/test/foodline.test.ts). */
export const SHARED_FOR = "Everyone";

/**
 * Round 12: the per-pick group line, "Covers all 4 · 1 veg". Counted from the assignments, never assumed:
 * a diner is covered when a dish is for them or for everyone. Missing diners say so ("Covers 3 of 4").
 * The who-gets-what detail stays in the sheet.
 */
export function coverLine(g: GroupCardInfo): string {
  const shared = g.assignments.some((a) => a.forLabel === SHARED_FOR);
  const fed = new Set(g.assignments.map((a) => a.forLabel));
  const isFed = (d: GroupDiner) => shared || fed.has(d.label);
  const covered = g.diners.reduce((n, d) => n + (isFed(d) ? d.count : 0), 0);
  // Only diners who are actually fed: never "· 1 veg" next to a veg diner nobody ordered for.
  const needs = g.diners.filter((d) => isFed(d) && (d.diet === "veg" || d.jain || d.vegan)).map((d) => `${d.count} ${d.jain ? "Jain" : d.vegan ? "vegan" : "veg"}`);
  const head = covered >= g.size ? `Covers all ${g.size}` : `Covers ${covered} of ${g.size}`;
  return [head, ...needs].join(" · ");
}
