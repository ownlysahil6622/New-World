// Round 21 (Sahil): no setup question. Diet and allergies come from what the customer says
// ("I'm allergic to peanuts", "I'm vegetarian") and are saved to the profile, so the service
// enforces them on every search, cart and bill from then on. Narrow on purpose: only a clear
// statement about the customer counts, never a wish for one order ("veg biryani", "no onion").
// Pure, unit-tested (test/round21.test.ts).
import type { Allergen, DietChoice } from "@newworld/orders/types";

const ALLERGEN_WORDS: Array<[RegExp, Allergen[]]> = [
  [/\b(peanuts?|groundnuts?|moongphali)\b/, ["peanut"]],
  [/\b(tree ?nuts?|cashews?|kaju|almonds?|badam|walnuts?|pistachios?|pista)\b/, ["tree_nut"]],
  // "allergic to nuts" covers both kinds: the safer reading.
  [/(?<!tree )\bnuts?\b/, ["peanut", "tree_nut"]],
  [/\b(dairy|milk|lactose)\b/, ["dairy"]],
  [/\b(gluten|wheat)\b/, ["gluten"]],
  [/\beggs?\b/, ["egg"]],
  [/\b(soy|soya)\b/, ["soy"]],
  [/\b(sesame|til)\b/, ["sesame"]],
  [/\bmustard\b/, ["mustard"]],
  [/\bfish\b/, ["fish"]],
  [/\b(shellfish|prawns?|shrimps?|crabs?|lobsters?)\b/, ["shellfish"]],
];

/** "allergic to", "X allergy", "intolerant", "can't have/eat". Never "don't want" (a wish, not a rule). */
const ALLERGY_CUE = /\b(allergic|allergy|allergies|intolerant|intolerance|can ?not (have|eat)|can'?t (have|eat))\b/;
const NOT_ALLERGIC = /\b(not|never|no longer) (allergic|intolerant)\b|\bno allerg/;

function clean(text: string): string {
  return text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
}

/** Allergens the customer says they have, from the closed list. Empty when none is stated. */
export function saidAllergens(text: string): Allergen[] {
  const t = clean(text);
  if (!ALLERGY_CUE.test(t) || NOT_ALLERGIC.test(t)) return [];
  const out = new Set<Allergen>();
  for (const [re, list] of ALLERGEN_WORDS) if (re.test(t)) for (const a of list) out.add(a);
  return [...out];
}

/** "I'm vegetarian" / "I am vegan" / "we're Jain" / "I only eat veg": the customer's own diet. */
export function saidDiet(text: string): DietChoice | undefined {
  const t = clean(text);
  const m =
    t.match(/\b(?:i'?m|i am|we'?re|we are)(?: a| pure| strictly| strict)? (vegetarians?|veg|vegans?|jains?|eggetarians?)\b/) ??
    t.match(/\b(?:i|we) (?:only|just) eat (veg|vegetarian)\b/);
  if (!m) return undefined;
  const w = m[1]!.replace(/s$/, "");
  if (w === "vegan") return "vegan";
  if (w === "jain") return "jain";
  if (w === "eggetarian") return "egg";
  return "veg";
}

/** Order of strictness: a diet said in chat only ever tightens the profile, never loosens it. */
const RANK: Record<DietChoice, number> = { non_veg: 0, egg: 1, veg: 2, jain: 3, vegan: 3 };

/**
 * What to save after a sentence, or null when nothing changes. Allergies only add (a sentence never
 * removes one; that is the profile sheet's job). A diet is saved only when it is stricter.
 */
/**
 * Round 23 review: "one of them can't eat gluten", "my mom is diabetic and allergic to nuts". The allergy is
 * about someone at the table, not the customer: it holds for this chat (the agent and the blocked cards apply
 * it), but it is never saved to the customer's own profile. Before, it was, and every later chat said "Left
 * out anything with gluten" for a customer who eats gluten.
 */
const SOMEONE_ELSE = /\b(?:one|two|three|some|few|couple|a couple|many|none|any|all|both|most|half) of (?:them|us|my|our|the|those|these)\b|\b(?:my|our|his|her) (?:friends?|wife|husband|partner|mom|mum|mother|dad|father|parents?|son|daughter|kids?|child|children|baby|guests?|colleagues?|brother|sister|boss|roommates?|flatmates?|grand\w+|uncle|aunt|cousins?|team|family)\b|\b(?:he|she|they)(?:'s| is| are| has| have| can'?t| can ?not| cannot)\b|\b(?:someone|somebody|a guest|a friend|a kid|a child)\b/;
export function aboutSomeoneElse(text: string): boolean {
  return SOMEONE_ELSE.test(clean(text));
}

export function profilePatch(
  text: string,
  current: { diet: DietChoice; allergens: Allergen[] },
): { diet?: DietChoice; allergens?: Allergen[] } | null {
  const add = aboutSomeoneElse(text) ? [] : saidAllergens(text).filter((a) => !current.allergens.includes(a));
  const diet = saidDiet(text);
  const tighter = diet && RANK[diet] > RANK[current.diet] ? diet : undefined;
  if (!add.length && !tighter) return null;
  return { ...(tighter && { diet: tighter }), ...(add.length && { allergens: [...current.allergens, ...add] }) };
}
