// Round 21: what "light" means, once, for every path ("something light", "light food", "not heavy", "light dinner",
// the mood chip, the Lighter tweak, "which is lightest?"). Owner: Liang.
//
// Sahil tapped "Something light" and got a biryani. The seed's `light` tag marks "mini" biryanis, cream-cheese rolls
// and burgers as light, so the tag alone can't be trusted. A dish is light here when the menu's own words say so:
//   - it is tagged light, or its name is a light form (salad, soup, idli, dosa, poha, upma, steamed momos,
//     grilled or tandoori, a bowl, a sandwich, fruit, sprouts, khichdi), AND
//   - nothing in its name or description is heavy (biryani, butter, cream, cheese, fried, makhani, pizza, a thali or
//     a platter, a stuffed paratha), AND
//   - it is one person's portion (serves 1, no "serves 2", not over 500 g, not over 600 kcal), never a party pack, and
//     never a dessert or a sweet as the meal.
// Never calories in copy (decision 0006); printed kcal only filters. The reason line says only what these checks prove.
import type { Dish } from "@newworld/orders/types";

type LightDish = Pick<Dish, "name" | "description" | "tags" | "serves" | "course"> & { portion?: string };

/** Light forms, by the dish's own name. */
const LIGHT_FORM: Array<[RegExp, string]> = [
  [/\bsalad\b|\bfattoush\b|\bkosambari\b|\bslaw\b/i, "a salad"],
  [/\bsoup\b|\brasam\b|\bshorba\b|\bminestrone\b|\bpho\b|\bclear broth\b/i, "a soup"],
  [/\bidl(?:i|y)s?\b|\bsteamed\b|\bdhokla\b|\bidiyappam\b|\bputtu\b|\bpathrode\b/i, "steamed"],
  [/\bmomos?\b|\bdim sum\b|\bdumplings?\b/i, "steamed"],
  [/\bgrilled\b|\btandoori\b|\btikka\b|\bseekh\b|\bchargrilled\b/i, "grilled, not fried"],
  [/\bdosa\b|\buttapam\b|\bappam\b|\bneer dose\b|\bpesarattu\b|\badai\b|\bchilla\b|\bcheela\b/i, "griddle-cooked, not fried"],
  [/\bpoha\b|\bupma\b|\bavalakki\b|\bkhichdi\b|\bpongal\b|\bcurd rice\b|\bdahi\b|\bpakhala\b|\bdaliya\b|\boats\b/i, "soft and simple"],
  [/\bsandwich\b|\bwrap\b|\bbanh mi\b/i, "a sandwich"],
  [/\bbuddha\b|\bpoke\b|\bquinoa\b|\bmillet bowl\b|\bbrown rice bowl\b|\bsalad bowl\b|\bgreens bowl\b/i, "a bowl"],
  [/\bfruit\b|\bsprouts?\b/i, "fresh"],
];

/** Heavy words in the name or description. "Stir-fried" and "pan-fried" are not deep fried; buttermilk is not butter. */
const HEAVY: RegExp[] = [
  /\bbiryani\b|\bpulao\b|\bfried rice\b|\bdum\b/i,
  /\bbutter(?:ed|y)?\b(?!milk)|\bmakhani\b|\bmakhan\b/i,
  /\bcream\b|\bcreamy\b|\bcreamed\b|\bmalai\b|\bkorma\b|\bkurma\b|\btikka masala\b|\bkofta\b|\bnihari\b|(?<!protein[- ])\brich\b|\bmughlai\b/i,
  /\bcheese\b|\bcheesy\b|\bmozzarella\b|\bparmesan\b|\bcheddar\b|\bburrata\b|\bhalloumi\b/i,
  /(?<!\bstir[- ]|\bpan[- ]|\bshallow[- ])\bfried\b|\bdeep[- ]fried\b|\bfries\b|\bcrispy\b|\bbatter(?:ed)?\b|\btempura\b|\bkatsu\b|\bnuggets?\b|\bpakor[ae]s?\b|\bbhajjis?\b|\bbajjis?\b|\bvadas?\b|\bsamosas?\b|\bbondas?\b|\bbhallas?\b|\bkachori\b|\b65\b|(?<!\bstir[- ])\bfry\b|\bpopcorn\b|\bchips\b|\bonion rings\b|\bpuff\b|\bpastry\b|\bbelly\b|\bmayo\b|\bmayonnaise\b/i,
  /\bpizza\b|\bpasta\b(?!.*\bsoup\b)|\blasagne\b|\bmac\b|\bburger\b(?![- ]?(?:wrapped|lettuce))(?<!lettuce-wrap burger)|\bmilkshake\b|\bshake\b|\bcold coffee\b|\bgarlic bread\b|\bloaded\b/i,
  /\bthali\b|\bmeals\b|\bplatter\b|\bfeast\b|\bfamily\b|\bbucket\b|\bjumbo\b|\bpack of\b/i,
  /\bparathas?\b|\bparottas?\b|\bporottas?\b|\bbhature\b|\bbhatura\b|\bpuris?\b|\bpooris?\b|\bkulchas?\b|\bnaan\b/i,
  /\bghee rice\b|\bcooked in ghee\b|\bdripping\b|\bsyrup\b|(?<!\bno (?:added )?|\bwithout |\bless )\bsugar\b|\bhalwa\b|\bkheer\b|\bpayasam\b|\bjamun\b|\bmeetha\b|\bkesari\b/i,
];

const GRAMS = /(\d+(?:\.\d+)?)\s*(kg|g)\b/i;
const KCAL = /(\d{2,4})\s*kcal\b/i;

/** The menu's printed calories, when it prints them. */
export function printedKcal(d: Pick<Dish, "description">): number | undefined {
  const m = KCAL.exec(d.description);
  return m ? Number(m[1]) : undefined;
}

/** Grams in the portion note ("1 mini handi (400 g)"), when given. */
function portionGrams(d: LightDish): number | undefined {
  const m = GRAMS.exec(d.portion ?? "");
  if (!m) return undefined;
  return m[2]!.toLowerCase() === "kg" ? Number(m[1]) * 1000 : Number(m[1]);
}

/** The heavy word that rules a dish out, if any (for tests and the reason line). */
export function heavyWord(d: Pick<Dish, "name" | "description">): string | undefined {
  const text = `${d.name}. ${d.description}`;
  // Feta crumbled on a salad is still a salad (Greek Salad); in a burger or a sandwich it is cheese.
  if (/\bfeta\b/i.test(text) && !/\bsalad\b/i.test(d.name)) return "feta";
  for (const re of HEAVY) {
    const m = re.exec(text);
    if (m) return m[0].toLowerCase();
  }
  return undefined;
}

/** The light form by name ("a soup", "steamed"), if any. */
export function lightForm(d: Pick<Dish, "name">): string | undefined {
  for (const [re, what] of LIGHT_FORM) if (re.test(d.name)) return what;
  return undefined;
}

/** One person's portion, not a party pack, not over 500 g or 600 kcal. */
function onePortion(d: LightDish): boolean {
  if (d.serves > 1) return false;
  if (d.tags.includes("party")) return false;
  if (/\bserves\s*[2-9]|\b[2-9]\s*portions\b|\bfamily\b|\blarge\b/i.test(d.portion ?? "")) return false;
  const g = portionGrams(d);
  if (g !== undefined && g > 500) return false;
  const k = printedKcal(d);
  if (k !== undefined && k > 600) return false;
  return true;
}

/**
 * True when the dish is light by the menu's own words. Courses: a meal or a starter-sized salad, soup or grill; a
 * drink or a side is never "something light" on its own, a dessert or a sweet never the meal.
 */
export function isLight(d: LightDish): boolean {
  if (d.course === "dessert" || d.course === "drink" || d.course === "bread") return false;
  if (d.tags.includes("sweet")) return false;
  if (!(d.tags.includes("light") || d.tags.includes("healthy") || lightForm(d))) return false;
  if (heavyWord(d)) return false;
  return onePortion(d);
}

/** For sides and drinks next to a light main: a plain side is fine, a fried or creamy one is not. */
export function isLightSide(d: LightDish): boolean {
  return !heavyWord(d) && d.serves <= 2 && !d.tags.includes("party");
}

/**
 * Why a light dish is light, in a few words, from what the menu states (round 35, decision 21): the form only when
 * the name says it ("steamed", "a soup"), else "one portion". Never "not fried" or "no butter" (inferred from words
 * missing in the description) and never calories in copy (decision 0006).
 */
export function lightWhy(d: LightDish): string {
  return menuFacts(d)[0] ?? "one portion";
}

/** What the menu itself states that bears on "light": the named form, the portion, its own light or healthy tag. */
function menuFacts(d: LightDish): string[] {
  const facts: string[] = [];
  const named = LIGHT_FORM.find(([re]) => re.test(d.name));
  const word = named ? (named[0].exec(d.name)?.[0] ?? "") : "";
  if (word && /^(?:steamed|grilled|tandoori|chargrilled)$/i.test(word)) facts.push(word.toLowerCase());
  else if (named && /^a (?:salad|soup|sandwich|bowl)$/.test(named[1])) facts.push(named[1]);
  if (d.portion && !/\bserves\s*[2-9]|\b[2-9]\s*portions\b/i.test(d.portion)) facts.push(`one portion (${d.portion})`);
  else if (d.serves === 1) facts.push("one portion");
  if (d.tags.includes("light")) facts.push("tagged light on the menu");
  else if (d.tags.includes("healthy")) facts.push("tagged healthy on the menu");
  return facts;
}

/**
 * Round 35 (decision 21): why a light pick is light, from what the menu itself states, never from words missing in
 * the description ("nothing deep-fried, no butter" was inferred, so it is gone). Facts: the portion note or the
 * serves field ("one portion"), the menu's own light or healthy tag, and the form only when the dish's name says it.
 * Said only on "Why this?" or a why question, never on the default list reply. Empty when the menu states nothing.
 */
export function lightLine(hero: LightDish | undefined): string {
  const facts = hero ? menuFacts(hero) : [];
  if (!facts.length) return "";
  const join = facts.length === 1 ? facts[0]! : `${facts.slice(0, -1).join(", ")} and ${facts[facts.length - 1]}`;
  return `Why light: ${join}.`;
}
