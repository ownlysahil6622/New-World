// Round 37 (decision 0033): every dish near the customer, open now, safe, that is what was asked (hard), sorted into
// fits and near misses (price, rating floor, delivery time). Prices are the total payable; times come from etaFor,
// the one rule the cards use too. Deterministic: no clock, no randomness.
import { computeBill, etaFor, etaWithin, isSpicy, kindMealFit, mealFit } from "@newworld/orders/core";
import type { Dish, DishKind, Eta } from "@newworld/orders/types";
import { isSafe, spendPaise } from "../guard.ts";
import { isLight } from "../light.ts";
import type { PlanContext } from "../rules.ts";
import { fastOk, vratProper } from "./foods.ts";
import { chatOk } from "./safety37.ts";
import { CUISINES, FOODS, SIDE_COURSES, cuisine, excludedBy, food, isCuisine, isFood, type Food } from "./foods.ts";
import { floorOf, type Meal, type Request37 } from "./state.ts";

export type Miss = "price" | "rating" | "time";

export interface Cand {
  d: Dish;
  rid: string;
  kitchen: string;
  tags: string[];
  /** Total payable (estimate from the service's own pricing; the quote is checked again). */
  total: number;
  /** What the budget is checked against (the total, or the food after "food price"). */
  spend: number;
  eta: Eta;
  rating?: number;
  fit: number;
  misses: Miss[];
  /** How far off, normalised per filter (0 when it fits). */
  missAmt: number;
}

export interface Pool {
  fits: Cand[];
  near: Cand[];
  /** Fits once the default floor of 4 is let go (used only when nothing else matches, and said). */
  belowFloor: Cand[];
}

interface KitchenFacts {
  id: string;
  name: string;
  tags: string[];
  km: number;
  pack: number;
  eta: Eta;
}

const kitchenMemo = new WeakMap<object, KitchenFacts[]>();
/** Kitchens open now and in range for this customer, with what every card from them will say. One read per turn. */
export function kitchens(ctx: PlanContext): KitchenFacts[] {
  const tools = ctx.tools;
  const hit = kitchenMemo.get(tools as object);
  if (hit) return hit;
  const out: KitchenFacts[] = [];
  // A service without listRestaurants (the eval fake): the open kitchens that have any dish this customer can eat.
  let near = tools.kitchensNearby();
  if (!near) {
    const seen = new Map<string, { id: string }>();
    for (const course of [undefined, "main", "starter", "snack", "dessert", "breakfast", "drink", "side", "bread", "rice"] as const) {
      for (const h of tools.searchMenu({ limit: 50, maxPerRestaurant: 1, ...(course ? { courses: [course as never] } : {}) })) if (!seen.has(h.restaurant.id)) seen.set(h.restaurant.id, { id: h.restaurant.id });
    }
    near = [...seen.values()] as never;
  }
  for (const k of near ?? []) {
    const r = tools.restaurant(k.id);
    if (!r) continue;
    const km = tools.distanceKm(k.id);
    out.push({ id: k.id, name: r.name, tags: r.cuisines.map((c) => c.toLowerCase()), km, pack: r.packagingFeePaise, eta: etaFor({ prepTimeMinutes: r.prepTimeMinutes }, km) });
  }
  out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  kitchenMemo.set(tools as object, out);
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "masala dosa": the words right before the dish word in the dish's name. */
/** Dishes of their own: a name with one of these is that dish, whatever it is made with. */
export const DISH_NOUNS = ["pizza", "burger", "sandwich", "roll", "biryani", "salad", "noodles", "momos", "pasta", "dosa", "fried_rice", "idli", "uttapam", "soup", "thali", "hot_dog", "cake", "shake", "waffle"];

export function subTest(sub: string[] | undefined, f: Food | undefined): ((d: Dish) => boolean) | undefined {
  if (!sub?.length) return undefined;
  // A style word that is a dish of its own ("hakka", "margherita"): anywhere in the name.
  if (sub.length === 1 && /^(?:hakka|margherita|margarita)$/.test(sub[0]!)) {
    const re = new RegExp(`\\b${sub[0] === "hakka" ? "hakka" : "margh?err?ita"}\\b`, "i");
    return (d) => re.test(d.name);
  }
  // A small-portion word ("mini", "half") sits anywhere in the name: "Veg Biryani Mini", "Dindigul Veg Biryani (Mini
  // Handi)" are mini biryanis as much as "Mini Veg Biryani" (journeys t2/t4).
  // "Mini meals" stays a kind of its own (Mini Thali, Mini Meals), so thalis keep the word order.
  if (sub.length === 1 && f?.key !== "thali" && /^(?:mini|half)$/.test(sub[0]!)) {
    const re = new RegExp(`\\b${sub[0]}\\b`, "i");
    return (d) => re.test(d.name);
  }
  // A sub word that is a dish of its own ("kebab" in "kebab roll") is any of that dish's names ("Seekh ... Roll").
  const wordRe = (w: string) => (w === "veg" ? "veg(?:etable)?" : food(w)?.name && w !== f?.key ? `(?:${food(w)!.name!.source.replace(/^\\b|\\b$/g, "")})` : esc(w));
  const words = sub.map(wordRe).join("\\s+(?:[a-z]+\\s+)?");
  // The dish word as the menu writes it: "mini meals" is a Mini Thali too; "paneer roll" a wrap too, not a frankie.
  const dishWord = f?.key === "thali" ? "meals?|thalis?" : f?.key === "roll" ? "rolls?|wraps?" : f?.key === "dosa" ? (sub.length === 1 && sub[0] === "plain" ? "dosas?|dose|dosai" : "dosas?") : f?.name?.source;
  // "masala dosa" is that dish (adjacent words); "veg biryani", "paneer roll", "mini meals" allow words between.
  const gap = sub.length === 1 && sub[0] === "masala" ? "\\s+" : "\\b[^+]*\\b";
  const re = dishWord ? new RegExp(`\\b${words}${gap}(?:${dishWord})`, "i") : new RegExp(`\\b${words}\\b`, "i");
  // An ingredient names the dish first ("Paneer Tikka", "Chicken Seekh Kebab"): the word may follow it too.
  if (sub.length === 1 && f?.ing && dishWord) {
    const after = new RegExp(`\\b(?:${dishWord})\\s+(?:[a-z]+\\s+)?${words}\\b`, "i");
    // "Paneer tikka" is the tikka, not a pizza, salad, biryani or burger made with it.
    const other = DISH_NOUNS.filter((k) => k !== f.key).map((k) => food(k)?.name?.source).filter(Boolean).join("|");
    const otherRe = new RegExp(`\\b(?:${other}|slices?|tacos?|crepes?|chawal|rice|wraps?|frankies?|parathas?|kulchas?|naans?|baos?|quesadillas?|burritos?|subs?|pav|bhurji|samosas?|toasties?|toast|curry|masala|makhani|gravy)\\b`, "i");
    return (d) => (re.test(d.name) || after.test(d.name.replace(/\([^)]*\)/g, " "))) && !otherRe.test(d.name.replace(/\([^)]*\)/g, " "));
  }
  if (sub.length === 1) return (d) => re.test(d.name);
  // Two or more words: every word before the dish word, in any order ("andhra paneer biryani" is "Andhra Paneer
  // Biryani" whichever order the words were read in).
  const each = sub.map((w) => new RegExp(`\\b${wordRe(w)}\\b[^+]*${dishWord ? `(?:${dishWord})` : ""}`, "i"));
  return (d) => re.test(d.name) || each.every((x) => x.test(d.name));
}

/** The dish named by its phrase ("paneer butter masala"): the name holds the phrase and is not another dish holding it
 *  ("… Pizza", "… Rice Bowl", "… Chawal"). */
export function phraseHit(phrase: string, name: string): boolean {
  const nm = name.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!` ${nm} `.includes(` ${phrase} `)) return false;
  const rest = nm.replace(phrase, " ");
  if (/\b(?:bowls?|chawal|rice|wraps?|rolls?|combo)\b/.test(rest)) return false;
  return !DISH_NOUNS.some((k) => { const g = food(k); return !!g?.name && g.name.test(rest) && !g.said.test(phrase); });
}

/** The dish is what the request is about (dish, sub-dish, category, mood), before any filter. */
/** Werner's mealFit; a dish with no kind (older catalogues) fits any meal unless its course is a side, drink or sweet. */
function fitMeal(d: Dish, meal: Meal): number {
  if (d.kind) return mealFit(d, meal);
  return SIDE_COURSES.has(d.course) || d.course === "dessert" || d.course === "drink" ? 0 : meal === "snack" ? 1 : d.course === "starter" ? 1 : 2;
}

/** The Set A mood chips (r38, decision 0034; José's rules, docs/design/genie-r37-mood-sets.md). */
export const SET_A_MOODS = new Set<string>(["hungry", "bite", "fresh", "comfort", "sweet", "surprise"]);
const HUNGRY_KINDS = new Set(["thali", "biryani", "combo", "bowl", "curry", "dal", "rice", "fried_rice"]);
const BITE_KINDS = new Set(["snack", "chaat", "roll", "momos", "sandwich", "vada", "idli", "dumpling", "kebab", "dry_fry", "manchurian", "hot_dog"]);
const NOT_A_DISH = new Set(["dessert", "drink", "side", "bread"]);
const PLAIN_RICE = /^(?:plain |steamed |boiled |white |brown |jeera |ghee )*rice$/i;

/** José's exact rule for each Set A chip, on the menu's own fields (kind, course, tags, rating). */
export function moodFits(mood: string | undefined, d: Dish): boolean {
  const kind = d.kind ?? "";
  switch (mood) {
    case "hungry":
      // Plain rice alone is never a meal (the rice kind still counts: curd rice, bisi bele bath).
      return HUNGRY_KINDS.has(kind) && !["starter", "dessert", "drink", "side", "bread"].includes(d.course) && !d.tags.includes("light") && !PLAIN_RICE.test(d.name.replace(/\s*\([^)]*\)\s*$/, ""));
    case "bite":
      return (d.course === "starter" || BITE_KINDS.has(kind)) && !NOT_A_DISH.has(d.course);
    case "fresh":
      return (d.tags.includes("light") || kind === "salad" || kind === "soup") && !NOT_A_DISH.has(d.course);
    case "comfort":
      return d.tags.includes("comfort") && d.course !== "drink" && d.course !== "side" && d.course !== "bread";
    case "sweet":
      return d.course === "dessert";
    case "surprise":
      return (d.rating ?? 0) >= 4.5 && ["main", "rice", "combo", "starter"].includes(d.course);
    default:
      return true;
  }
}

export function subjectTest(r: Request37, o: { combos?: boolean } = {}): (d: Dish, tags: string[]) => boolean {
  const inner = subjectTest0(r, o);
  // The dish named exactly is always the subject ("neer dosa with chicken curry" is "Neer Dosa with Chicken Curry").
  if (!r.phrase) return inner;
  return (d, tags) => inner(d, tags) || d.name.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim() === r.phrase;
}
function subjectTest0(r: Request37, o0: { combos?: boolean } = {}): (d: Dish, tags: string[]) => boolean {
  // The dish alone was asked for: never a combo, even to fill the screen.
  const o = r.plain ? { ...o0, combos: false } : o0;
  const f = food(r.dish);
  const c = cuisine(r.category);
  const sub = subTest(r.sub, f);
  const words = r.words?.map((w) => new RegExp(`\\b${w.replace(/[^a-z]/g, "")}(?:s|es)?\\b`, "i"));
  return (d, tags) => {
    if (words) {
      // Asked for by its own name, a drink, side or sweet is that dish too.
      if (!words.every((re) => re.test(d.name))) return false;
    } else if (r.tag) {
      if (!tags.some((t) => t === r.tag || t.split(/[\s-]+/).includes(r.tag!)) || SIDE_COURSES.has(d.course) || fitMeal(d, r.meal ?? "dinner") === 0 || d.kind === "rice") return false;
    } else if (f) {
      // A set that comes with the dish ("Chilli Baby Corn Gravy with Veg Fried Rice Combo") is a match only as a combo.
      const comboOf = !!o.combos && !!f.name && (d.kind === "combo" || d.course === "combo" || COMBO_NAME.test(d.name)) && f.name.test(d.name);
      if (!isFood(d, f) && !comboOf) return false;
      // The asked dish is the main part of the name, before any "with", "+" or "combo" (Steve): on a plain-dish ask,
      // "…Gravy with Veg Fried Rice Combo" is an added side, never fried rice.
      if (f.name && f.key !== "thali" && f.key !== "combo" && !r.combo && !o.combos && f.name.test(d.name) && !f.name.test(mainPart(d.name)) && !(d.kind && (f.kinds ?? []).includes(d.kind) && !/ with | \+ |\bcombo\b/i.test(d.name))) return false;
      // Not every roll is a roll (Julie's bench): rice paper, spring, sushi, swiss and cinnamon rolls are other dishes.
      if (f.key === "roll" && /\b(?:rice paper|spring|summer|sushi|swiss|cinnamon|maki|california|bread) rolls?\b/i.test(d.name)) return false;
      // Drinks, sides and sweets only when they are the food asked for.
      if (SIDE_COURSES.has(d.course) && !(f.courses ?? []).includes(d.course) && !(f.kinds ?? []).some((k) => d.kind === k)) return false;
      if (sub && !sub(d)) return false;
      // Something cold to drink is never a hot one.
      if (f.key === "cold_drink" && /\b(?:chai|tea|coffee|kahwa|kahwah|kadha|hot|soup)\b/i.test(d.name) && !/\b(?:iced|ice|cold|frappe|chilled)\b/i.test(d.name)) return false;
      // A plain dish is that dish, never a menu combo ("Masala Dosa + Badam Milk", "with 2 Butter Naan"),
      // unless a combo, thali or meal was asked for.
      if (f.key !== "thali" && f.key !== "combo" && !r.combo && !o.combos && (d.kind === "combo" || COMBO_NAME.test(d.name))) return false;
    } else if (c) {
      if (!isCuisine(d, tags, c)) return false;
      // A cuisine is its meal dishes: plain rice, breads and sides never stand in for a dish (Werner's mealFit).
      if (fitMeal(d, r.meal ?? "dinner") === 0 || d.kind === "rice") return false;
    } else if (r.mood === "sweet" || r.mood === "hungry" || r.mood === "bite" || r.mood === "fresh") {
      // A Set A chip alone: its own rule (below) decides, and the meal said (if any) still fits.
      if (r.meal && r.diet !== "vrat" && r.mood !== "sweet" && fitMeal(d, r.meal) === 0) return false;
    } else {
      if (SIDE_COURSES.has(d.course)) return false;
      // Plain rice or a bread alone is never a meal unless it is named.
      if (d.kind === "rice" || d.kind === "bread" || /^(?:plain |steamed |boiled |white |brown |jeera |ghee )*rice$|^(?:butter |plain |tandoori |garlic )?(?:naan|roti|chapati|phulka|kulcha)s?\b/i.test(d.name.replace(/\s*\([^)]*\)\s*$/, ""))) return false;
      // Fasting food is whatever suits the fast, at any meal.
      if (r.meal && r.diet !== "vrat" && fitMeal(d, r.meal) === 0) return false;
    }
    // A mood narrows whatever is on the table ("not heavy" after Korean: light Korean dishes).
    if (r.mood === "light" && !isLight(d)) return false;
    if (r.mood === "comfort" && !d.tags.includes("comfort")) return false;
    if (r.mood && SET_A_MOODS.has(r.mood) && (r.mood !== "surprise" || r.setA) && !moodFits(r.mood, d)) return false;
    if ((r.mood === "fibre" || r.mood === "fibre_fv") && !d.tags.includes("high_fibre")) return false;
    if (r.mood === "rice" && !((d.madeFrom ?? []).includes("rice") || (!(d.madeFrom ?? []).length && /\b(?:rice|biryani|pulao|chawal|khichdi|bisi bele|curd rice|meals)\b/i.test(d.name)))) return false;
    if (r.mood === "fibre_fv" && !(d.madeFrom ?? []).some((x) => x === "fruit" || x === "vegetable")) return false;
    // Filling: a main dish that is not on the light list.
    if (r.mood === "filling" && (d.course !== "main" || isLight(d))) return false;
    return true;
  };
}

/** The main part of a dish name: before any "with", "+" or "combo". */
export function mainPart(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").split(/ with | \+ |\bcombo\b/i)[0]!.trim();
}

const COMBO_NAME = / \+ |\bcombo\b| with (?:\d|one |two |a |naan|butter naan|roti|rotis|paratha|parathas|rice|jeera rice|raita|salad|coke|pepsi|lassi|chaas|fries|drink|kulcha|pav)\b/i;

/** Never relaxed: safety, a turned-down dish, diet, spice, exclusions. */
export function hardOk(ctx: PlanContext, r: Request37, d: Dish, tags: string[]): boolean {
  const tools = ctx.tools;
  if (!d.available || !isSafe(d, tools.customer, tools.state) || tools.avoided(d.id)) return false;
  // The chat's no list (rice, wheat) and dishes refused by name hold for the whole conversation.
  if (!chatOk(tools.state, d)) return false;
  if (r.nameIs && d.name.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim() !== r.nameIs) return false;
  if (r.notTried && tools.customer.orderHistory.some((o) => o.lines.some((l) => l.dishId === d.id))) return false;
  // "Not this" holds for the whole conversation (undo brings it back).
  if ((tools.state as { d37?: { dismissed: string[] } }).d37?.dismissed.includes(d.id)) return false;
  if (r.diet === "veg" && d.diet !== "veg") return false;
  if (r.diet === "vrat" && !fastOk(d)) return false;
  if (r.diet === "jain" && !jainOk(d)) return false;
  // "With onion", "not Jain": Jain dishes (no onion or garlic) are not what was asked.
  if (r.notJain && (d.jain === true || /\bjain\b/i.test(d.name))) return false;
  if (r.diet === "egg" && d.diet === "non_veg") return false;
  if (r.diet === "non_veg" && d.diet !== "non_veg") return false;
  if (r.spice === "spicy" && !isSpicy(d)) return false;
  // "Mild": spice level 0-1 (Julie's rule; spicy is 3+).
  if (r.spice === "mild" && d.spiceLevel > 1) return false;
  if (r.maxSpice !== undefined && d.spiceLevel > r.maxSpice) return false;
  if (excludedBy(d, tags, r.exclude)) return false;
  return true;
}

/** How a dish fits the words: the dish's own word in its name, the meal, one serving, not a set with sides. */
/** Qualifier synonyms: "wheat" is whole wheat, multigrain, millet or atta; "cheesy" any cheese. */
const QUAL_SYN: Record<string, RegExp> = {
  wheat: /\b(?:wheat|whole ?wheat|multigrain|multi-grain|whole ?grain|millet|atta)\b/i,
  cheesy: /\bchees/i,
  cheese: /\bchees/i,
  plain: /\b(?:plain|sada|classic)\b/i,
  rice: /\b(?:rice|chawal|pulao)\b/i,
  bbq: /\b(?:bbq|barbecue|barbeque)\b/i,
};

function fitOf(r: Request37, d: Dish): number {
  const f = food(r.dish);
  let fit = 0;
  // The dish word in the name counts only where the menu gives no kind: a dish of the kind asked is an equal fit
  // ("Paneer Tikka Bowl" is a kebab as much as "Paneer Shish Kebab"), so rating and popularity decide between them.
  // Thali is the exception: the menu files many sets as "thali" ("Veg Thakali Set for One"); one called a thali or
  // meals is the closer fit.
  if (f?.name && f.name.test(d.name) && (f.key === "thali" || !(d.kind && (f.kinds ?? []).includes(d.kind)))) fit += 2;
  // Of the same kind, the one called what was asked fits better (Steve's ruling): "noodles" leads with a dish named
  // noodles, "kebab" with a kebab; then rating, popularity, price and time.
  // "Called what was asked" is any of the dish's own names in the main part ("Fusilli Arrabbiata" is pasta). A wrap is
  // called a roll (Steve, fresh4), ranked with the rolls by rating; a frankie is a roll by kind, not by name.
  else if ((f?.name && ((m) => !!m && !/^frankies?$/i.test(m[0].trim()))(f.name.exec(mainPart(d.name)))) || (f?.en && new RegExp(`\\b${f.en.toLowerCase().replace(/s$/, "")}s?\\b`, "i").test(mainPart(d.name)))) fit += 1;
  // "Classic wala": the plain version of the same dish first.
  if (r.prefer && /\b(?:classic|plain|regular|original|simple|traditional|sada)\b/i.test(d.name)) fit += 2;
  // The plain version is the dish by its own name, nothing before it ("Masala Dosa", not "Ghee Roast Mushroom Masala Dosa").
  const plainBase = r.phrase ?? (r.dish ? [...(r.sub ?? []), (f?.en ?? r.dish).toLowerCase()].join(" ") : undefined);
  const plainNm = d.name.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (r.prefer && plainBase && !/\bjain\b/i.test(d.name)) fit += plainNm === plainBase ? 3 : plainNm.startsWith(plainBase) ? 1 : 0;
  if (r.phrase) {
    const nm = d.name.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    if (nm === r.phrase) fit += 5;
    else if (` ${nm} `.includes(` ${r.phrase} `) && (!r.plain || phraseHit(r.phrase, d.name))) fit += 3;
    // Every word of the name said, in any order ("neer dosa with chicken curry" -> "Chicken Curry with Neer Dosa").
    // Never a dish of another kind that holds the words ("Paneer Tikka Butter Masala Pizza" is a pizza, not paneer
    // butter masala): its name says another dish the phrase does not (Steve, fresh5 final).
    else if (!DISH_NOUNS.some((k) => { const g = food(k); return !!g?.name && g.name.test(nm) && !g.said.test(r.phrase!); }) && r.phrase.split(" ").filter((w) => !/^(?:with|and|aur|the|a)$/.test(w)).every((w) => ` ${nm} `.includes(` ${w} `) || ` ${nm} `.includes(` ${w}s `))) fit += 2;
  }
  // Each qualifier said that the dish name or description carries: +1, a synonym counts (Steve, R3-2). It only lifts
  // the score; it never sets the dish ("the plain one" after masala dosa stays masala dosa).
  for (const w of new Set([...(r.quals ?? []), ...(r.sub ?? [])])) {
    // A diet word is the diet filter, already met by every card: it never lifts one veg dish over another.
    if (r.diet && /^(?:veg|vegetarian|vegan|jain|eggetarian|nonveg)$/.test(w)) continue;
    const re = QUAL_SYN[w] ?? new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
    if (re.test(`${d.name} ${d.description ?? ""}`)) fit += 1;
  }
  // The meal only shapes a broad ask: a dish named for lunch is that dish, not whatever suits lunch best.
  if (r.meal && !f) fit += fitMeal(d, r.meal);
  if ((d.serves ?? 1) <= 1) fit += 1;
  // Single dishes first, never a set with sides ("+ 2 × Butter Naan", "+ Badam Milk"), unless a combo or meal was asked.
  const setAsked = r.dish === "thali" || r.dish === "combo";
  if (r.combo && (/ \+ | with /i.test(d.name) || d.kind === "combo" || d.course === "combo")) fit += 2;
  else if (!setAsked && (/ \+ |\bcombo\b/i.test(d.name) || d.kind === "combo")) fit -= 2;
  else if (!f && / with /i.test(d.name)) fit -= 2;
  // Proper vrat food (sabudana, kuttu, singhara) before dishes that merely suit a fast.
  if (r.diet === "vrat" && vratProper(d)) fit += 3;
  return fit;
}

/** Best first: fit to the request, rating, popularity this week, price, delivery time, then dish id. */
export function rank(r: Request37): (a: Cand, b: Cand) => number {
  const quick = r.mood === "quick";
  return (a, b) =>
    (r.cheapest ? a.total - b.total : 0) ||
    // "Surprise me" (José's Set A rule): the most ordered this week first, among dishes rated 4.5 plus. A dish for one
    // comes before a "for two" set or a large pizza: a surprise is never a ₹995 order for someone eating alone.
    (r.mood === "surprise" && r.setA && !r.dish && !r.meal ? Number((a.d.serves ?? 1) > 1) - Number((b.d.serves ?? 1) > 1) || (b.d.ordersThisWeek ?? 0) - (a.d.ordersThisWeek ?? 0) : 0) ||
    // "Need something quick" with no dish named: the fastest first (spec example 4).
    (quick && !r.dish ? a.eta.maxMinutes - b.eta.maxMinutes : 0) ||
    b.fit - a.fit ||
    (quick ? a.eta.maxMinutes - b.eta.maxMinutes : 0) ||
    (b.rating ?? 0) - (a.rating ?? 0) ||
    (b.d.ordersThisWeek ?? 0) - (a.d.ordersThisWeek ?? 0) ||
    a.total - b.total ||
    a.eta.maxMinutes - b.eta.maxMinutes ||
    (a.d.id < b.d.id ? -1 : a.d.id > b.d.id ? 1 : 0);
}

/** Every dish of the request, sorted into fits, near misses and (default floor only) fits below 4. */
export function search(ctx: PlanContext, r: Request37, o: { skip?: Set<string> } = {}): Pool {
  // "Surprise me" with nothing rated 4.5 plus left (one kitchen, a small menu, a tight no list): any good dish, as before.
  if (r.mood === "surprise" && r.setA) {
    const p0 = search0(ctx, r, o);
    if (p0.fits.length || o.skip?.size) return p0;
    r.setA = undefined;
  }
  const p = search0(ctx, r, o);
  // "Veg biryani": the menu names those dishes that way, so the name says veg (Steve). When fewer than a screen of
  // named ones fit ("veg burger under 150"), every veg dish of the kind counts: the diet filter already holds.
  if (r.sub?.includes("veg") && r.diet && r.diet !== "non_veg" && p.fits.length < 6) {
    const rest = r.sub.filter((w) => w !== "veg");
    const wide = search0(ctx, { ...r, sub: rest.length ? rest : undefined }, o);
    if (wide.fits.length > p.fits.length) {
      // The request itself widens, so the cards' own check (verify) and "more" agree with this search.
      r.sub = rest.length ? rest : undefined;
      return wide;
    }
  }
  return p;
}

function search0(ctx: PlanContext, r: Request37, o: { skip?: Set<string> } = {}): Pool {
  const subject = subjectTest(r);
  // A menu combo of the dish asked ("... with Veg Fried Rice Combo"): shown only after every plain one, and only when
  // fewer than a screen of plain ones fit, so every real match is shown and none is padded.
  const withCombos = r.dish ? subjectTest(r, { combos: true }) : undefined;
  const combos: Cand[] = [];
  const floor = floorOf(r);
  const fits: Cand[] = [];
  const near: Cand[] = [];
  const belowFloor: Cand[] = [];
  for (const k of kitchens(ctx)) {
    if (r.kitchen && k.id !== r.kitchen.id) continue;
    for (const d of ctx.tools.kitchenMenu(k.id)) {
      if (o.skip?.has(d.id)) continue;
      const plain = subject(d, k.tags);
      if (!plain && !withCombos?.(d, k.tags)) continue;
      if (!hardOk(ctx, r, d, k.tags)) continue;
      const bill = computeBill({ itemTotalPaise: d.pricePaise, packagingFeePaise: k.pack, distanceKm: k.km });
      const spend = spendPaise(ctx.tools.state, bill);
      const misses: Miss[] = [];
      let amt = 0;
      if (r.maxPaise !== undefined && spend > r.maxPaise) {
        misses.push("price");
        amt += (spend - r.maxPaise) / r.maxPaise;
      }
      if (r.minPaise !== undefined && spend < r.minPaise) {
        misses.push("price");
        amt += (r.minPaise - spend) / r.minPaise;
      }
      if (r.maxMinutes !== undefined && !etaWithin(k.eta, r.maxMinutes)) {
        misses.push("time");
        amt += (k.eta.maxMinutes - r.maxMinutes) / r.maxMinutes;
      }
      const rating = d.rating;
      const lowRating = floor !== undefined && !(rating !== undefined && rating >= floor);
      const c: Cand = { d, rid: k.id, kitchen: k.name, tags: k.tags, total: bill.grandTotalPaise, spend, eta: k.eta, rating, fit: fitOf(r, d), misses, missAmt: amt };
      if (lowRating) {
        if (!misses.length && r.minRating === undefined) belowFloor.push(c);
        near.push({ ...c, misses: [...misses, "rating"], missAmt: amt + (rating === undefined ? 1 : (floor! - rating) / floor!) });
      } else if (!plain) {
        if (!misses.length) combos.push(c);
      } else (misses.length ? near : fits).push(c);
    }
  }
  const by = rank(r);
  fits.sort(by);
  if (fits.length < 6) fits.push(...combos.sort(by));
  belowFloor.sort(by);
  // Closest (Steve, fresh4): the true nearest. Each near miss is a vector of how far it misses price (rupees), rating
  // (stars) and time (minutes). Only the Pareto front comes first, none of which another beats on every filter,
  // smallest total relative miss first; the rest after it in the same order.
  // The near misses are ordered only when read (the closest): a broad ask with plenty that fits never pays for
  // ordering tens of thousands of misses (Steve, perf: "cheapest thing you have").
  let nearDone = false;
  // The request as it was at search time: a later change to it never changes this search's order.
  const rSnap: Request37 = { ...r, exclude: [...r.exclude] };
  const bySnap = rank(rSnap);
  const orderNear = (): Cand[] => {
    if (nearDone) return near;
    nearDone = true;
    const r = rSnap;
    const by = bySnap;
    const vec = (c: Cand) => [
      r.maxPaise !== undefined ? Math.max(0, (c.total - r.maxPaise) / 100) : r.minPaise !== undefined ? Math.max(0, (r.minPaise - c.total) / 100) : 0,
      floor !== undefined ? (c.rating === undefined ? 5 : Math.max(0, floor - c.rating)) : 0,
      r.maxMinutes !== undefined ? Math.max(0, c.eta.maxMinutes - r.maxMinutes) : 0,
    ];
    const cap = (r.maxPaise ?? r.minPaise ?? 100) / 100;
    const score = (v: number[]) => v[0]! / Math.max(1, cap) + v[1]! + v[2]! / Math.max(1, r.maxMinutes ?? 1);
    const vs = new Map(near.map((c) => [c, vec(c)] as const));
    near.sort((a, b) => score(vs.get(a)!) - score(vs.get(b)!) || a.total - b.total || by(a, b));
    const dom = (a: number[], b: number[]) => a.every((x, i) => x <= b[i]!) && a.some((x, i) => x < b[i]!);
    const front: Cand[] = [];
    const rest: Cand[] = [];
    // Dominance depends only on the miss vector, so each distinct vector on the front is checked once (equal vectors
    // never dominate each other): the same split, without an n-squared scan when nothing is limited (all [0,0,0]).
    const frontVecs = new Map<string, number[]>();
    for (const c of near) {
      const v = vs.get(c)!;
      if ([...frontVecs.values()].some((f) => dom(f, v))) rest.push(c);
      else {
        front.push(c);
        frontVecs.set(v.join(","), v);
      }
    }
    near.splice(0, near.length, ...front, ...rest);
    return near;
  };
  return {
    fits,
    get near() {
      return orderNear();
    },
    set near(v: Cand[]) {
      nearDone = true;
      near.splice(0, near.length, ...v);
    },
    belowFloor,
  };
}

// ---------------------------------------------------------------------------
// Categories, from the menu, suited to the meal
// ---------------------------------------------------------------------------

export interface Category { key: string; label: string; count: number; cuisine: boolean }

/** Food keys a category chip can be, by dish kind (one kind, one chip). */
const FOOD_OF_KIND = new Map<string, Food>();
for (const f of FOODS) if (f.kinds?.length === 1 && !FOOD_OF_KIND.has(f.kinds[0]!)) FOOD_OF_KIND.set(f.kinds[0]!, f);

/**
 * Categories with enough dishes that fit (safe, diet, taste, exclusions, the rating floor and any price or time
 * limit): cuisines and dish kinds, interleaved so the first few are varied. Kinds that are not a meal on their own
 * (sides, breads, drinks, sweets) are left out for a meal.
 */
export function categories(ctx: PlanContext, r: Request37): Category[] {
  const floor = floorOf(r);
  const meal: Meal | undefined = r.meal;
  const byCuisine = new Map<string, Set<string>>();
  const byFood = new Map<string, { kitchens: Set<string>; fit: number }>();
  const base: Request37 = { ...r, dish: undefined, category: undefined, sub: undefined };
  const subject = subjectTest(base);
  for (const k of kitchens(ctx)) {
    if (r.kitchen && k.id !== r.kitchen.id) continue;
    for (const d of ctx.tools.kitchenMenu(k.id)) {
      if (!subject(d, k.tags) || !hardOk(ctx, base, d, k.tags)) continue;
      if (floor !== undefined && !(d.rating !== undefined && d.rating >= floor)) continue;
      if (r.maxMinutes !== undefined && !etaWithin(k.eta, r.maxMinutes)) continue;
      if (r.maxPaise !== undefined || r.minPaise !== undefined) {
        const bill = computeBill({ itemTotalPaise: d.pricePaise, packagingFeePaise: k.pack, distanceKm: k.km });
        const sp = spendPaise(ctx.tools.state, bill);
        if ((r.maxPaise !== undefined && sp > r.maxPaise) || (r.minPaise !== undefined && sp < r.minPaise)) continue;
      }
      for (const c of CUISINES) if (!r.exclude.includes(c.key) && isCuisine(d, k.tags, c)) (byCuisine.get(c.key) ?? byCuisine.set(c.key, new Set()).get(c.key)!).add(k.id);
      // No dish kind on this menu: the first food whose name test the dish passes.
      const f = d.kind ? FOOD_OF_KIND.get(d.kind) : FOODS.find((x) => !!x.name && x.kinds?.length && x.name.test(d.name));
      if (f && !r.exclude.includes(f.key)) {
        const fit = meal ? (d.kind ? kindMealFit(d.kind as DishKind, meal) : fitMeal(d, meal)) : 1;
        if (fit > 0) (byFood.get(f.key) ?? byFood.set(f.key, { kitchens: new Set(), fit }).get(f.key)!).kitchens.add(k.id);
      }
    }
  }
  const cs = [...byCuisine].filter(([, s]) => s.size >= 2).map(([key, s]) => ({ key, label: cuisine(key)!.label, count: s.size, cuisine: true }));
  cs.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  const fs = [...byFood].filter(([, e]) => e.kitchens.size >= 2).map(([key, e]) => ({ key, label: food(key)!.label, count: e.kitchens.size, cuisine: false, fit: e.fit }));
  fs.sort((a, b) => b.fit - a.fit || b.count - a.count || a.key.localeCompare(b.key));
  const out: Category[] = [];
  for (let i = 0; i < Math.max(cs.length, fs.length); i++) {
    if (fs[i]) out.push({ key: fs[i]!.key, label: fs[i]!.label, count: fs[i]!.count, cuisine: false });
    if (cs[i]) out.push(cs[i]!);
  }
  // No rated dish at all (a menu without ratings): the kinds still show; the dishes after say the floor was lowered.
  if (!out.length && floor !== undefined && !r.minRating && !r.anyRating) return categories(ctx, { ...r, anyRating: true });
  return out;
}

const kname = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const GENERIC = /^(?:the|and|of|a|house|kitchen|cafe|co|biryani|burgers?|pizza|tiffins?|mess|bar|room)$/;
/** A kitchen named in the words ("from Smash & Bun", "griddle and grind"): the longest match among the open kitchens. */
export function kitchenIn(ctx: PlanContext, said: string): { id: string; name: string; span: string } | undefined {
  const t = ` ${kname(said)} `;
  let best: { id: string; name: string; span: string; len: number } | undefined;
  for (const k of kitchens(ctx)) {
    const ws = kname(k.name).split(" ");
    for (let n = ws.length; n >= 2; n--) {
      const head = ws.slice(0, n);
      if (head.filter((w) => !GENERIC.test(w)).length < 1 || (n < ws.length && head.every((w) => GENERIC.test(w)))) continue;
      const span = head.join(" ");
      // Said as a place ("from Smash & Bun", "at Griddle and Grind", "Thali in a Box se"), or the whole long name.
      const asPlace = [` from ${span} `, ` at ${span} `, ` by ${span} `, ` ${span} se `, ` ${span} wala `, ` ${span} wale `].some((x) => t.includes(x)) || (n === ws.length && n >= 3 && t.includes(` ${span} `));
      if (asPlace && (!best || span.length > best.len)) best = { id: k.id, name: k.name, span, len: span.length };
      if (best?.id === k.id) break;
    }
  }
  return best ? { id: best.id, name: best.name, span: best.span } : undefined;
}

/** A Jain dish, by the menu's own flag (the service sets it on every dish). */
export function jainOk(d: Dish): boolean {
  return d.jain === true;
}

/** Does the dish carry every qualifier said (name or description, synonyms count)? */
export function qualsMet(quals: string[], d: Dish): boolean {
  const text = `${d.name} ${d.description ?? ""}`;
  return quals.every((w) => (QUAL_SYN[w] ?? new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i")).test(text));
}
