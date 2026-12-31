import { madeFromHit } from "../made.ts";
// Round 37 (Steve's safety list): what the customer rules out for the whole chat, held in code on every path.
// - The "no" list: "no rice", "no wheat", "chawal aur roti nahi", "not made of flour or rice" (by what a dish is made from).
// - Dishes refused by name ("I don't want the Kanda Bhaji Burger"): never shown again (decision 0033 rule 8).
// - Allergen answers about the cards on screen, each from the dish's own allergens, never "safe".
// - An allergy and a named dish together: "X has dairy, so I've left it out", or "check with the restaurant".
import type { Allergen, Dish, OptionCard } from "@newworld/orders/types";
import { readMessage } from "./understand.ts";
import { food } from "./foods.ts";
import { bannedAllergens, type ConversationState, type GuardedTools } from "../guard.ts";

export type NoMade = "rice" | "wheat";
interface Safe37 {
  /** Ingredients the customer doesn't want ("no cheese", "pyaz nahi"; decision 0023): kept until lifted in words. */
  avoid?: string[];
  noMade: NoMade[];
  refused: string[];
}
export function safe37(s: ConversationState): Safe37 {
  const c = s as ConversationState & { safe37?: Safe37 };
  return (c.safe37 ??= { noMade: [], refused: [] });
}

const RICE = String.raw`(?:rice|chawal|chaawal|chaval)`;
const WHEAT = String.raw`(?:wheat|roti|rotis|chapati|chapatis|chapathi|atta|maida|flour|gehun|gehu|naan|paratha|parathas)`;
const W = String.raw`(?:${RICE}|${WHEAT})`;
const LIST = String.raw`${W}(?:\s*(?:,|or|and|aur|ya|nor|\/)\s*(?:any\s+)?${W})*`;
const NO_BEFORE = new RegExp(String.raw`\b(?:no|not|without|avoid|skip|bina|nothing with|none of|not made (?:of|with|from)|which is not made (?:of|with|from)|not having|no more|dont want|do not want|cant have|cannot have|can t have|free of)\s+(?:any\s+)?(${LIST})\b`, "g");
const NO_AFTER = new RegExp(String.raw`\b(${LIST})\s+(?:nahi|nahin|nai|mat|na|free|not allowed|band)\b`, "g");

/** The rice and wheat the customer rules out in this message ("no rice", "chawal aur roti nahi"). */
export function noListOf(raw: string): NoMade[] {
  const t = ` ${raw.toLowerCase().replace(/[’']/g, "").replace(/[^a-z, /]+/g, " ").replace(/\s+/g, " ")} `;
  const out = new Set<NoMade>();
  for (const re of [NO_BEFORE, NO_AFTER]) {
    re.lastIndex = 0;
    for (const m of t.matchAll(re)) {
      // A rice dish ("fried rice nahi", "no jeera rice") is that dish ruled out, not every food made of rice.
      if (new RegExp(RICE).test(m[1]!) && !/\b(?:fried|jeera|lemon|curd|tamarind|ghee|coconut|veg|egg|chicken|schezwan|szechuan|tomato|masala|kaju|mushroom|paneer)\s+rice\b/.test(t.slice(Math.max(0, (m.index ?? 0) - 12), (m.index ?? 0) + m[0].length))) out.add("rice");
      if (new RegExp(WHEAT).test(m[1]!)) out.add("wheat");
    }
  }
  return [...out];
}

/** False when a dish breaks the chat's no list or was refused by name. Used by the search and the final check. */
export function chatOk(s: ConversationState, d: Dish): boolean {
  const x = (s as { safe37?: Safe37 }).safe37;
  if (!x) return true;
  if (x.refused.includes(d.id)) return false;
  if (x.avoid?.length && x.avoid.some((w) => avoidHit(d, w))) return false;
  if (x.noMade.length) {
    const made = d.madeFrom ?? [];
    if (x.noMade.some((m) => made.includes(m))) return false;
    // The name decides too ("Veg Fried Rice", "Butter Naan"), for dishes the menu doesn't break down.
    // A grain dish the menu breaks down is judged by that ("Millet Chicken Biryani" is made with millet, not rice);
    // batters (dosa, idli) keep the name rule.
    if (x.noMade.includes("rice") && !(made.length && !madeFromHit(d, ["rice"]) && /\b(?:biryani|pulao|pulav|khichdi)\b/i.test(d.name)) && /\b(?:rice|biryani|pulao|pulav|khichdi|dosa|idli|idly|appam|puttu|pongal|neer|onigiri|don|risotto|sushi|chawal)\b/i.test(d.name)) return false;
    // "No wheat": the menu's own gluten declaration decides too (a "Corn and Cheese Slice" made with maida declares it).
    if (x.noMade.includes("wheat") && (d.allergens.includes("gluten") || /\b(?:slices?|crust|loaf|toast|garlic bread|focaccia|bagel|croissant|cookie|cake|biscuit|rusk|khari|puff)\b/i.test(d.name))) return false;
    if (x.noMade.includes("wheat") && /\b(?:roti|naan|paratha|chapati|kulcha|puri|poori|bhatura|pav|bun|burger|pizza|pasta|noodles?|bread|sandwich|wrap|momos?|samosa|kachori|baati|wheat|atta|maida)\b/i.test(d.name)) return false;
  }
  return true;
}

const clean = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** The longest run of words (2 to 6) that is a dish's exact name on the menu, with its dishes. */
export function namedDish37(tools: GuardedTools, said: string): { name: string; hits: Dish[] } | undefined {
  const ws = clean(said).split(" ").filter(Boolean);
  for (let len = Math.min(6, ws.length); len >= 2; len--) {
    for (let i = 0; i + len <= ws.length; i++) {
      const phrase = ws.slice(i, i + len).join(" ");
      const hits = tools.lookupDish(phrase, { openNow: false, limit: 50 }).filter((h) => clean(h.dish.name) === phrase);
      if (hits.length) return { name: hits[0]!.dish.name.replace(/\s*\([^)]*\)\s*$/, ""), hits: hits.map((h) => h.dish) };
    }
  }
  return undefined;
}

/** "No, I don't want the Kanda Bhaji Burger": the dish refused by its full name in this message (kept for the chat). */
export function refusedIn(tools: GuardedTools, said: string): { name: string; ids: string[] } | undefined {
  // One clause at a time: a refusal never reaches across a comma ("bas chicken momos, combo wombo nahi" refuses the
  // combo, not the momos).
  const clauses = said.split(/[,.;!?]+/).map((x) => x.trim()).filter(Boolean);
  if (clauses.length > 1) {
    for (const c of clauses) {
      const hit = refusedIn1(tools, c, said);
      if (hit) return hit;
    }
    return undefined;
  }
  return refusedIn1(tools, said, said);
}

function refusedIn1(tools: GuardedTools, clause: string, said: string): { name: string; ids: string[] } | undefined {
  const t = clean(clause);
  const m =
    /\b(?:dont want|do not want|dont like|don t want|not the|not that|no more|remove|i hate|skip the|anything but|other than|except|not)\s+(?:the |a |an |that |this )?([a-z0-9 ]+?)(?=\s+(?:some|something|give|show|another|any|i want|instead|but|please|pls|anymore)\b|\s*$)/.exec(t) ??
    /^(?:no |nahi )?([a-z0-9 ]+?)\s+(?:nahi chahiye|mat dikhao|nahi|hata do|hatao)\b/.exec(t);
  if (!m) return undefined;
  // A no-list of kinds ("anything but paneer, burger or kebab") is never one dish ("Paneer Burger").
  const read = readMessage(said);
  if (read.exclude.length >= 2) return undefined;
  // What was asked for is never what was refused: only the words after the last ask word count ("sirf paneer tikka
  // chahiye, koi combo nahi" refuses combos, not the paneer tikka), and never the dish asked alone ("bas ek veg
  // sandwich, saath me kuch nahi chahiye").
  const span = m[1]!.split(/\b(?:chahiye|chaiye|want|bola|said|asked|dikhao|mangwa do|de do)\b/).pop()!.trim();
  if (!span) return undefined;
  const hit = namedDish37(tools, span);
  if (hit && read.only && read.foods.some((k) => food(k)?.said.test(` ${hit.name.toLowerCase()} `))) return undefined;
  if (!hit) return undefined;
  return { name: hit.name, ids: hit.hits.map((d) => d.id) };
}

const ALLERGEN_WORDS: Array<[RegExp, Allergen, string]> = [
  [/\b(?:dairy|milk|doodh|cheese|butter|ghee|paneer|cream|lactose)\b/, "dairy", "dairy"],
  [/\b(?:peanuts?|moongphali|groundnuts?)\b/, "peanut", "peanuts"],
  [/\b(?:nuts?|tree nuts?|cashews?|almonds?|kaju|badam|walnuts?|pistachios?)\b/, "tree_nut", "nuts"],
  [/\b(?:gluten|wheat)\b/, "gluten", "gluten"],
  [/\b(?:eggs?|anda)\b/, "egg", "egg"],
  [/\b(?:soy|soya)\b/, "soy", "soy"],
  [/\b(?:sesame|til)\b/, "sesame", "sesame"],
  [/\b(?:mustard|sarson)\b/, "mustard", "mustard"],
  [/\b(?:shellfish|prawns?|shrimps?|crab|lobster)\b/, "shellfish", "shellfish"],
  [/\bfish\b/, "fish", "fish"],
];
const label = (a: Allergen) => (a === "tree_nut" ? "nuts" : a === "peanut" ? "peanuts" : a);
const nameOf = (c: OptionCard) => (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "");

/**
 * "Any of these safe?", "which have nuts?", "kisme dairy hai?", "does any of them have egg?": one line per card from that
 * dish's own allergens. Never says "safe"; always says to check with the kitchen for a severe allergy.
 */
export function allergenAnswer37(tools: GuardedTools, said: string, screen: OptionCard[]): string | undefined {
  if (!screen.length) return undefined;
  const t = ` ${said.toLowerCase().replace(/[^a-z ]+/g, " ")} `;
  const plural = /\b(?:these|them|those|any of|any one|kisme|kis mein|kaunse|which ones?|which have|which has|which contain)\b/.test(t);
  const safeAsk = /\b(?:safe|ok for me|okay for me|fine for me|allergy|allergies|allergic|allergen|allergens)\b/.test(t);
  const named = ALLERGEN_WORDS.filter(([re]) => re.test(t));
  if (!plural || (!safeAsk && !named.length)) return undefined;
  const cards = screen.slice(0, 6);
  if (named.length && !safeAsk) {
    const [, a, word] = named[0]!;
    const yes = cards.filter((c) => c.dishes.some((x) => tools.dish(x.dishId)?.allergens.includes(a)));
    if (!yes.length) return `None of these list ${word} on the menu. If it's a severe allergy, check with the restaurant before you order.`;
    const names = yes.map((c) => `the ${nameOf(c)}`);
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]!;
    return `${list.charAt(0).toUpperCase()}${list.slice(1)} ${yes.length > 1 ? "list" : "lists"} ${word}. The others don't list it on the menu.`;
  }
  const mine = [...bannedAllergens(tools.customer, tools.state)].map(label);
  const lines = cards.map((c) => {
    const al = [...new Set(c.dishes.flatMap((x) => tools.dish(x.dishId)?.allergens ?? []))].map(label);
    return `${nameOf(c)} from ${c.restaurant.name.replace(/\.$/, "")}: ${al.length ? `lists ${al.join(", ")}` : "lists no allergens"}.`;
  });
  const head = mine.length ? `None of these list ${mine.join(" or ")}, your allergies.` : "Here's what each one lists on the menu.";
  return `${head} ${lines.join(" ")} For a severe allergy, check with the restaurant before you order.`;
}

/**
 * An allergy said with a named dish ("I'm allergic to peanuts. Is the Vegan Thai Curry ok?", "no dairy, chicken ghee
 * roast"): the dish's own allergens decide the line.
 */
export function namedAllergyLine(tools: GuardedTools, said: string): { line: string; blocked: boolean; dish?: Dish } | undefined {
  const hit = namedDish37(tools, said);
  if (!hit) return undefined;
  const banned = bannedAllergens(tools.customer, tools.state);
  if (!banned.size) return undefined;
  const bad = hit.hits.map((d) => d.allergens.filter((a) => banned.has(a)));
  if (bad.every((b) => b.length)) return { line: `The ${hit.name} has ${label(bad[0]![0]!)}, so I've left it out.`, blocked: true };
  const ok = hit.hits.find((_, i) => !bad[i]!.length)!;
  const ws = [...new Set([...banned].map(label))];
  const mine = [ws.length > 1 ? `${ws.slice(0, -1).join(", ")} or ${ws.at(-1)}` : ws[0]!];
  return { line: `The ${hit.name} doesn't list ${mine.join(" or ")} on the menu, but check with the restaurant if your allergy is severe.`, blocked: false, dish: ok };
}

/** The ingredients an "avoid" can name, and the menu words that show a dish has it (name or description). */
export const AVOID_WORDS: Record<string, RegExp> = {
  cheese: /\b(?:cheese|cheesy|mozzarella|margherita|cheddar|parmesan|burrata|feta|ricotta|gouda)\b/,
  onion: /\b(?:onions?|pyaa?z|kanda)\b/,
  garlic: /\b(?:garlic|lahsun)\b/,
  mushroom: /\bmushrooms?\b/,
  egg: /\b(?:eggs?|anda|ande|omelette|omelet|bhurji)\b/,
  potato: /\b(?:potato(?:es)?|aloo|alu)\b/,
  brinjal: /\b(?:brinjal|baingan|eggplant|aubergine)\b/,
  capsicum: /\b(?:capsicum|bell peppers?|shimla mirch)\b/,
  tomato: /\b(?:tomato(?:es)?|tamatar)\b/,
  coriander: /\b(?:coriander|dhania|cilantro)\b/,
  coconut: /\b(?:coconut|nariyal)\b/,
  peas: /\b(?:peas|matar|mutter)\b/,
  corn: /\b(?:corn|makai|bhutta)\b/,
  millet: /\b(?:millets?|ragi|bajra|jowar|foxtail|kodo|nachni)\b/,
  oats: /\b(?:oats?|oatmeal)\b/,
  barley: /\b(?:barley|jau)\b/,
  cabbage: /\bcabbage\b/,
  cauliflower: /\b(?:cauliflower|gobi)\b/,
  okra: /\b(?:okra|bhindi)\b/,
  sabudana: /\b(?:sabudana|sago|tapioca pearls?)\b/,
  fruit: /\b(?:fruits?|phal)\b/,
  vegetable: /\b(?:vegetables?|veggies|sabzi|sabziyan)\b/,
};
/** Avoid words the menu's made-from list names: a dish made from it has it even when the name doesn't say so. */
const MADE_FROM_WORDS = new Set(["potato", "corn", "millet", "oats", "sabudana", "fruit", "vegetable", "egg"]);
/** Does the dish obviously have it? Name and description, minus mentions that say it is absent ("no cheese", "vegan cheese"). */
export function avoidHit(d: Dish, word: string): boolean {
  const re = AVOID_WORDS[word];
  if (!re) return false;
  if (MADE_FROM_WORDS.has(word) && ((d as { madeFrom?: string[] }).madeFrom ?? []).includes(word)) return true;
  const text = `${d.name} ${d.description ?? ""}`.toLowerCase().replace(/\b(?:vegan|plant[- ]based|cashew|no|without|zero)\s+\w+(?:\s+\w+)?|\b\w+[- ]free\b/g, " ");
  return re.test(text);
}

/**
 * Every item of a no list, in the order said (Steve, safety 8): "without wheat, rice, millet, oats or corn" is all five.
 * Rice and wheat words map to the made-from list; the rest to the ingredient words above. Unknown words are dropped.
 */
export function noListAll(raw: string): string[] {
  const t = raw.toLowerCase().replace(/[^a-z, ]+/g, " ").replace(/\s+/g, " ");
  const out: string[] = [];
  const re = /\b(?:no|without|bina|avoid|skip|not)\s+((?:any\s+)?[a-z]+(?:\s*(?:,|\bor\b|\band\b|\baur\b|\bnor\b)\s*(?:any\s+)?[a-z]+)*)/g;
  for (const m of t.matchAll(re)) {
    for (const w0 of m[1]!.split(/\s*(?:,|\bor\b|\band\b|\baur\b|\bnor\b)\s*/)) {
      const w = w0.replace(/^any\s+/, "").trim();
      const k = /^(?:rice|chawal)$/.test(w) ? "rice" : /^(?:wheat|roti|rotis|atta|maida|chapati|gehu|gehun)$/.test(w) ? "wheat" : Object.keys(AVOID_WORDS).find((x) => AVOID_WORDS[x]!.test(w));
      if (k && !out.includes(k)) out.push(k);
    }
  }
  return out;
}
