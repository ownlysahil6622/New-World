// Round 23 (decision 0017): human words for every service code, and the "blocked" state of a card once the
// customer's rules (saved profile plus allergies said in this chat) rule it out. A blocked card is dimmed and
// shows "Contains tree nuts" (allergy) or "Not veg" (diet) where Order was; it can never be ordered.
// Pure, unit-tested (test/round23.test.ts).
import type { Allergen, DietChoice } from "@newworld/orders/types";
import { allergenWords } from "../../lib/format.ts";

/** Service error codes and closed-list values, as a customer would say them. Never shown raw. */
const CODE_WORDS: Record<string, string> = {
  allergen_conflict: "an allergy or diet conflict",
  allergies_unconfirmed: "allergies not confirmed yet",
  dish_unavailable: "sold out",
  quote_expired: "price expired",
  order_not_confirmable: "order can't be confirmed",
  payment_not_pending: "payment already handled",
  not_delivered: "not delivered yet",
  already_reported: "already reported",
  bad_request: "something we couldn't read",
  not_found: "not found",
  non_veg: "non-veg",
  tree_nut: "tree nuts",
  peanut: "peanuts",
};

/** "Butter Chicken contains tree_nut" → "Butter Chicken contains tree nuts". Snake-case codes never reach the screen. */
export function humanize(text: string): string {
  if (!text) return text;
  // The agent's wrapper around a service refusal: say the refusal plainly instead.
  let t = text.replace(
    /Sorry, I couldn'?t get that ready \(([^()]+?) contains ([^()]+?)\.?\)\.?(?:\s*Want me to look again\?)?/g,
    (_, dish: string, list: string) => `${dish.trim()} contains ${allergenWords(list.split(/\s*,\s*|\s+and\s+/).map((a) => a.trim()).filter(Boolean))}, so I can't order it for you. Want something similar without it?`,
  );
  t = t.replace(/Sorry, I couldn'?t get that ready \(([^()]+)\)/g, (_, why: string) => `Sorry, I couldn't get that ready: ${why.trim().replace(/\.$/, "")}`);
  // "contains tree_nut, peanut" (a list of codes) → "contains tree nuts and peanuts".
  t = t.replace(/\bcontains ((?:[a-z]+(?:_[a-z]+)?)(?:,\s*[a-z]+(?:_[a-z]+)?)*)/g, (whole, list: string) => {
    const parts = list.split(/,\s*/);
    return parts.every((p) => p in CODE_WORDS || /^(gluten|dairy|egg|soy|sesame|mustard|fish|shellfish)$/.test(p)) ? `contains ${allergenWords(parts)}` : whole;
  });
  return t.replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (w) => CODE_WORDS[w] ?? w);
}

/** Human words for an error code, for logs a person reads and for the rare fallback line. */
export function codeWords(code: string): string {
  return CODE_WORDS[code] ?? code.replace(/_/g, " ");
}

export interface Rules {
  allergens: readonly string[];
  diet?: DietChoice;
}

export interface Block {
  kind: "allergy" | "diet";
  /** "Contains tree nuts" / "Not veg". */
  label: string;
}

type DishLike = { allergens: readonly string[]; diet?: string };

const DIET_LABEL: Record<DietChoice, string> = { non_veg: "", egg: "Not egg or veg", veg: "Not veg", jain: "Not veg", vegan: "Not vegan" };

function dietFits(choice: DietChoice, d: DishLike): boolean {
  if (!d.diet || choice === "non_veg") return true;
  if (choice === "egg") return d.diet !== "non_veg";
  if (choice === "vegan") return d.diet === "veg" && !d.allergens.includes("dairy") && !d.allergens.includes("egg");
  return d.diet === "veg"; // veg, jain (the Jain flag itself is checked by the service)
}

/** Why these dishes are off for this customer now, or null. Allergy first: it is the one that can hurt. */
export function blockOf(dishes: readonly DishLike[], rules: Rules | undefined): Block | null {
  if (!rules || !dishes.length) return null;
  const hit = [...new Set(dishes.flatMap((d) => d.allergens).filter((a) => rules.allergens.includes(a)))];
  if (hit.length) return { kind: "allergy", label: `Contains ${allergenWords(hit)}` };
  if (rules.diet && dishes.some((d) => !dietFits(rules.diet!, d))) return { kind: "diet", label: DIET_LABEL[rules.diet] || "Doesn't fit your diet" };
  return null;
}

/** Profile allergens plus the ones said in this chat (questions included: "is it safe for a nut allergy?"). */
export function rulesOf(profile: { allergens: readonly Allergen[]; diet?: DietChoice } | undefined, said: readonly Allergen[]): Rules | undefined {
  if (!profile && !said.length) return undefined;
  const allergens = [...new Set([...(profile?.allergens ?? []), ...said])];
  return { allergens, ...(profile?.diet ? { diet: profile.diet } : {}) };
}

/**
 * Round 23 (§4): a safety answer that brings new cards stands apart from the card it is about, so "It" is
 * ambiguous there. "No. It lists tree nuts." → "No. Butter Chicken lists tree nuts." Only a leading "It".
 */
export function nameTheDish(text: string, name: string | undefined): string {
  if (!name || !text) return text;
  return text.replace(/^((?:No|Yes|Maybe)\.\s+)?It\b(?!')/, (_, lead: string | undefined) => `${lead ?? ""}${name}`);
}
