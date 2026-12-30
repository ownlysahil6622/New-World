// Round 34 (decision 0031, Part 1 "remember every wish"): one list of everything the customer wished for. Owner: Liang.
// Before this round a wish lived in five places (s24.ask, lastRequest, the thread's request, notMadeFrom, the
// diet/allergen overrides) read by two parsers, and each layer kept a different part of it. Now:
//   readNo     one reader for "no X / without X / not X / I don't like X / X nahi / koi X nahi / X mat dena / bina X ke".
//   readOps    one message -> add / replace / remove ops on the list. Everything not named stays.
//   applyOps   the list after the ops (plain JSON in state.s24.wishes, saved with the conversation).
//   overlay    the list laid over every search request (rules.ts replyForRequest), so every search obeys it.
//   toAsk      the list written back to the older stores, so the older layers see the same wishes.
// Pure: no imports from rules.ts (rules.ts imports this). The final gate on cards lives in wishgate.ts.
// Diet, vegan, Jain and allergens only ever tighten, unless the customer lifts them in plain words.
import type { Allergen, Diet, SpiceLevel } from "@newworld/orders/types";
import type { Ask, AskOp, Parsed } from "./ask.ts";
import type { ParsedRequest } from "./rules.ts";
import { DISH_FORMS } from "./language/lexicon.ts";
import { INGREDIENT_WORDS } from "./language/ingredients.ts";

export type Meal = NonNullable<ParsedRequest["meal"]>;

/** How a wanted or avoided word is checked on a dish. */
export type WantVia = "name" | "line" | "madeFrom" | "dish";
export type AvoidVia = "name" | "madeFrom" | "desc";

export interface Wishes {
  meal?: Meal;
  /** The food asked for ("paneer", "burger"): each card's dishes are named with one of them (or are that kind). */
  kinds?: string[];
  /** Cuisine families ("indian", "south indian", "chinese"): the kitchen's cuisines confirm one of them. */
  cuisines?: string[];
  /** Cuisine families said no to: no kitchen of them, and no dish of their kinds. */
  noCuisines?: string[];
  diet?: Diet;
  vegan?: boolean;
  jain?: boolean;
  allergens: Allergen[];
  /** Food price or whole bill, as state.budgetAllIn says (guard.ts spendPaise). */
  budget?: { maxPaise?: number; minPaise?: number };
  spice?: { min?: SpiceLevel; max?: SpiceLevel };
  minRating?: number;
  people?: number;
  maxMinutes?: number;
  light?: boolean;
  /** More food wanted with the dish ("paneer with roti": roti on the card). */
  want: Array<{ word: string; via: WantVia }>;
  /** Food, ingredients or bases said no to. */
  avoid: Array<{ word: string; via: AvoidVia }>;
  /** When each wish last changed (turn number): the most recent is asked about first when nothing fits. */
  changed: Record<string, number>;
  /** Words lifted in plain words ("rice is fine"): taken off the older stores too. */
  lifted?: string[];
  /** This turn's Jain/veg came only from one onion or garlic refusal (an avoid, not Jain). */
  onionTurn?: number;
  /** Words whose "the menu doesn't say" line was said already. */
  told?: string[];
  // Round 36 (decision 0032 #1): the rest of the one order state. Kept here, never in a second store.
  /** The dish or category asked for, as a key of r36.ts's food list ("thali", "paneer", "south indian"). */
  dish?: string;
  /** Round 36: the customer's own word for the dish ("wrap" where the menu says roll), said back. */
  dishWord?: string;
  /** Dish ids shown on screen in this chat: "more" never shows one again. */
  shown?: string[];
  /** The card the customer picked (option id), once they pick one. */
  selected?: string;
  /** Food types the customer set aside while browsing ("apart from wrap, thali or rice bowl"). */
  noKinds?: string[];
  /** Category labels already offered while browsing: "more" offers new ones. */
  cats?: string[];
  /** What the last turn was read as (find, filter, correct, browse, more, switch, keep, unclear ...). */
  lastIntent?: string;
  /** The last reply's cards and words without its question: never the same reply twice in a row. */
  lastReplyKey?: string;
  /** A dish switch asked "keep the old filters?" on this turn. */
  keepAsk?: number;
  /** Which wording variant each reply family used last (rotated, never the same twice in a row). */
  vary?: Record<string, number>;
  /** The turn round 36 last answered itself (its follow-ups, "more", "under 200", "I asked for X", go to it too). */
  own36?: number;
}

export type WishKey = "meal" | "kinds" | "cuisines" | "noCuisines" | "diet" | "vegan" | "jain" | "allergens" | "budget" | "spice" | "minRating" | "people" | "maxMinutes" | "light" | "want" | "avoid";

export interface WishOp {
  op: "add" | "replace" | "remove";
  key: WishKey;
  value?: unknown;
}

/** The wishes that are never relaxed, not for a closest card, not to get past "nothing fits". */
export const NEVER_RELAX: WishKey[] = ["diet", "vegan", "jain", "allergens", "avoid", "noCuisines", "kinds"];

export function emptyWishes(): Wishes {
  return { allergens: [], want: [], avoid: [], changed: {} };
}

/** The conversation's wishes (state.s24.wishes), created on first use. */
export function wishesOf(state: object): Wishes {
  const s = state as { s24?: { wishes?: Wishes } };
  s.s24 ??= {};
  s.s24.wishes ??= emptyWishes();
  const w = s.s24.wishes;
  w.allergens ??= [];
  w.want ??= [];
  w.avoid ??= [];
  w.changed ??= {};
  return w;
}

/** True when the list holds anything a card can be checked against. */
export function hasWishes(w: Wishes | undefined): boolean {
  if (!w) return false;
  return !!(w.kinds?.length || w.cuisines?.length || w.noCuisines?.length || w.diet || w.vegan || w.jain || w.allergens.length || w.budget || w.spice || w.minRating !== undefined || (w.people ?? 1) > 1 || w.maxMinutes || w.light || w.want.length || w.avoid.length);
}

// ---------------------------------------------------------------------------
// Cuisine families: what a cuisine word covers in the menu data (restaurant.cuisines, lowercase)
// ---------------------------------------------------------------------------

// Round 34: "South Indian" and "North Indian" are the kitchens tagged with the region's own cuisines; a coastal,
// Mangalorean or Kashmiri kitchen is "Indian", not "South" or "North Indian" (the data does not say which).
const SOUTH = ["south indian", "karnataka", "kerala", "tamil", "chettinad", "udupi", "andhra", "dosa", "tiffin"];
const NORTH = ["north indian", "punjabi", "mughlai", "amritsari", "awadhi", "lucknowi"];
const REGIONAL = ["mangalorean", "military hotel", "davangere", "iyengar bakery", "coastal", "kashmiri", "parathas", "gujarati", "maharashtrian", "hyderabadi", "bengali", "rajasthani", "bihari", "kolkata", "konkani", "goan", "indori", "malvani", "ambur", "odia", "parsi", "irani", "naga", "assamese", "northeast", "mumbai", "biryani", "thali", "indian sweets", "mithai", "chaat", "homestyle", "meals", "jain", "kebabs", "street food", "street-food", "millet"];

/** Decision 0031 #5: "indian" is the regional Indian cuisines in the data; "chinese" includes Indo-Chinese. */
export const CUISINE_FAMILY: Record<string, string[]> = {
  indian: [...SOUTH, ...NORTH, ...REGIONAL],
  "south indian": SOUTH,
  "north indian": NORTH,
  chinese: ["chinese", "indo-chinese"],
  "indo chinese": ["indo-chinese", "chinese"],
  italian: ["italian", "pizza", "pasta"],
  american: ["american", "burgers", "fast-food"],
  continental: ["continental"],
  hyderabadi: ["hyderabadi"],
  japanese: ["japanese", "sushi", "ramen"],
  lebanese: ["lebanese", "middle eastern", "middle-eastern", "shawarma", "arabian"],
  tibetan: ["tibetan", "himalayan", "nepali"],
  bengali: ["bengali", "kolkata"],
  "pan asian": ["pan-asian", "asian"],
  asian: ["asian", "pan-asian"],
  "middle eastern": ["middle eastern", "middle-eastern", "lebanese", "arabian"],
  mexican: ["mexican", "tex-mex"],
  himalayan: ["himalayan", "tibetan", "nepali", "thakali"],
};

/** Cuisine words a customer says (longest first, so "south indian" is read before "indian"). */
const CUISINE_SAID: Array<[RegExp, string]> = (
  [
    ["south indian", "south indian"], ["north indian", "north indian"], ["indo chinese", "indo chinese"], ["indo-chinese", "indo chinese"], ["pan asian", "pan asian"],
    ["middle eastern", "middle eastern"], ["sri lankan", "sri lankan"], ["desi", "indian"], ["hindustani", "indian"], ["indian", "indian"], ["chinese", "chinese"],
    ["chinees", "chinese"], ["italian", "italian"], ["thai", "thai"], ["japanese", "japanese"], ["korean", "korean"], ["mexican", "mexican"], ["lebanese", "lebanese"],
    ["mediterranean", "mediterranean"], ["continental", "continental"], ["american", "american"], ["tibetan", "tibetan"], ["himalayan", "himalayan"], ["nepali", "nepali"],
    ["vietnamese", "vietnamese"], ["burmese", "burmese"], ["malaysian", "malaysian"], ["singaporean", "singaporean"], ["arabian", "arabian"], ["asian", "asian"],
    ["bengali", "bengali"], ["gujarati", "gujarati"], ["punjabi", "punjabi"], ["rajasthani", "rajasthani"], ["kerala", "kerala"], ["tamil", "tamil"], ["andhra", "andhra"],
    ["hyderabadi", "hyderabadi"], ["chettinad", "chettinad"], ["udupi", "udupi"], ["mangalorean", "mangalorean"], ["goan", "goan"], ["maharashtrian", "maharashtrian"],
    ["mughlai", "mughlai"], ["kashmiri", "kashmiri"], ["awadhi", "awadhi"], ["lucknowi", "lucknowi"], ["bihari", "bihari"], ["odia", "odia"], ["assamese", "assamese"],
    ["naga", "naga"], ["parsi", "parsi"], ["konkani", "konkani"], ["malvani", "malvani"], ["karnataka", "karnataka"], ["amritsari", "amritsari"],
  ] as Array<[string, string]>
).map(([w, f]) => [new RegExp(`\\b${w.replace(/[- ]/g, "[- ]?")}\\b`), f]);

/** The data cuisines a family covers. */
export function cuisinesOf(family: string): string[] {
  return CUISINE_FAMILY[family] ?? [family];
}

/** The cuisine family of a word, if it is one. */
export function cuisineWord(word: string): string | undefined {
  const w = ` ${word.toLowerCase()} `;
  for (const [re, f] of CUISINE_SAID) if (re.test(w)) return f;
  return undefined;
}

/** "Indian", "South Indian", "Chinese": a family said for people. */
export function sayCuisine(f: string): string {
  if (f === "indo chinese") return "Indo-Chinese";
  return f.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** Hinglish and common spellings to the word the menu uses. */
const SYN: Record<string, string> = {
  pyaz: "onion", piyaz: "onion", kanda: "onion", onions: "onion",
  lehsun: "garlic", lahsun: "garlic", lasun: "garlic", lasan: "garlic", lehsan: "garlic",
  chawal: "rice", chaawal: "rice", bhaat: "rice",
  baingan: "brinjal", bainghan: "brinjal", eggplant: "brinjal", aubergine: "brinjal", shimla: "capsicum", bhindi: "okra", matar: "peas", palak: "spinach",
  aloo: "potato", alu: "potato", batata: "potato", potatoes: "potato",
  anda: "egg", anday: "egg", eggs: "egg",
  makhan: "butter", dahi: "curd", panir: "paneer", paner: "paneer", panner: "paneer",
  mashroom: "mushroom", mushrum: "mushroom", mushroms: "mushroom", mushrooms: "mushroom", khumb: "mushroom",
  gobhi: "gobi", tamatar: "tomato", tomatoes: "tomato", tamater: "tomato",
  chapati: "roti", chapathi: "roti", phulka: "roti", rotis: "roti", chapatis: "roti",
  murgh: "chicken", murga: "chicken", murgi: "chicken", gosht: "mutton", machli: "fish", machhi: "fish", jhinga: "prawn", prawns: "prawn", shrimps: "shrimp",
  maida: "wheat", atta: "wheat", corns: "corn", makki: "corn", bhutta: "corn",
  piza: "pizza", burgr: "burger", dossa: "dosa", noodels: "noodles", pastaa: "pasta", salaad: "salad", sandwitch: "sandwich", kabab: "kebab", kababs: "kebab",
  idly: "idli", uthappam: "uttapam", waffel: "waffle", browny: "brownie", milkshake: "shake", icecream: "ice cream", thalis: "thali", cakes: "cake",
  pyaaz: "onion", ande: "egg",
  noodle: "noodles", momo: "momos", biriyani: "biryani", biryanis: "biryani", pizzas: "pizza", burgers: "burger", sandwiches: "sandwich", rolls: "roll", wraps: "wrap",
  salads: "salad", soups: "soup", dosas: "dosa", idlis: "idli", parathas: "paratha", naans: "naan", kebabs: "kebab", curries: "curry", cheeses: "cheese",
};

/** Bases the guard checks by madeFrom (r30base, made.ts). */
const BASES = new Set(["rice", "wheat", "potato", "corn"]);
/** Breads and rice dishes by their grain, for refusals the base reader (r30base.ts) already turned into a grain. */
const GRAIN_OF: Record<string, string> = { flour: "wheat", maida: "wheat", atta: "wheat", roti: "wheat", chapati: "wheat", naan: "wheat", paratha: "wheat", bread: "wheat", kulcha: "wheat", puri: "wheat", phulka: "wheat", rice: "rice", chawal: "rice", pulao: "rice" };
/** Ingredients the menu declares as an allergen class: when the dish has no such class, it has none of them. */
export const ALLERGEN_OF: Record<string, Allergen> = {
  cheese: "dairy", paneer: "dairy", butter: "dairy", ghee: "dairy", cream: "dairy", curd: "dairy", yogurt: "dairy", yoghurt: "dairy", milk: "dairy", malai: "dairy", khoya: "dairy", mawa: "dairy",
  egg: "egg", peanut: "peanut", groundnut: "peanut", cashew: "tree_nut", almond: "tree_nut", pistachio: "tree_nut", walnut: "tree_nut",
  prawn: "shellfish", shrimp: "shellfish", crab: "shellfish", fish: "fish", sesame: "sesame", soya: "soy", tofu: "soy", mustard: "mustard",
};
/** Proteins and food forms: checked by the dish's name (what arrives on the plate). */
const NAMED_FOODS = new Set([
  ...DISH_FORMS, "chicken", "mutton", "lamb", "beef", "pork", "goat", "keema", "fish", "prawn", "shrimp", "crab", "squid", "egg", "paneer", "tofu", "mushroom",
  "roti", "naan", "kulcha", "bread", "dal", "curry", "kebab", "chaat", "dessert", "sweets", "cake", "pastry", "fries", "nachos", "tikka", "gravy", "rice bowl", "bhature", "puri",
]);
const FOOD_VOCAB = new Set<string>([...NAMED_FOODS, ...INGREDIENT_WORDS, ...BASES, ...Object.values(SYN)]);
/** Words that look like food after a "no" but are not wishes about food ("no spicy", "not veg", "no thanks"). */
const NOT_FOOD = /^(?:spicy|spice|hot|teekha|veg|vegetarian|nonveg|non|sweet|oil|oily|heavy|light|fried|budget|limit|rush|thanks|problem|worries|need|more|less|too|very|that|this|it|one|issue|tension|chinta|sugar|salt|meat)$/;
/** Foods a "with" adds to the card (sides and breads), not the dish itself. */
const SIDE_LIKE = /^(?:roti|naan|kulcha|paratha|rice|bread|raita|salad|fries|dal|curd|papad|pav|bun|bhature|puri|chutney|soup|drink|coke|lassi|chaas|buttermilk)$/;

const singular = (w: string) => SYN[w] ?? (FOOD_VOCAB.has(w) ? w : FOOD_VOCAB.has(w.replace(/e?s$/, "")) ? w.replace(/e?s$/, "") : FOOD_VOCAB.has(w.replace(/s$/, "")) ? w.replace(/s$/, "") : w);

/** The word as the list keeps it, if it is food, an ingredient or a base the menu can be checked for. */
export function foodOf(raw: string): string | undefined {
  const w = raw.trim().toLowerCase();
  if (!w || NOT_FOOD.test(w)) return undefined;
  const two = w.split(" ").map(singular).join(" ");
  if (FOOD_VOCAB.has(two)) return two;
  const one = singular(w);
  return FOOD_VOCAB.has(one) ? one : undefined;
}

/** How an avoided word is checked on a dish. */
export function avoidVia(word: string): AvoidVia {
  if (BASES.has(word)) return "madeFrom";
  if (ALLERGEN_OF[word] || !NAMED_FOODS.has(word)) return "desc";
  return "name";
}

/** Words of a message, lower case, punctuation as spaces, a comma kept as its own token. */
function wordsOf(raw: string): string {
  return ` ${raw.toLowerCase().replace(/[’']/g, "").replace(/,/g, " , ").replace(/[^a-z0-9, -]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

// ---------------------------------------------------------------------------
// readNo: every way of saying no to a food, an ingredient or a cuisine
// ---------------------------------------------------------------------------

export interface NoRead {
  /** Food, ingredient or base words said no to (as the list keeps them). */
  foods: string[];
  /** Cuisine families said no to. */
  cuisines: string[];
}

const LEAD_NO = "no|without|not|avoid|except|skip|minus|hold the|nothing with|anything but|but not|no more|zero|bina|bagair|bager|dont want|dont like|dont eat|dont need|do not want|do not like|do not eat|i hate|hate|not a fan of|never eat|i avoid|bored of|bored with|tired of|sick of|fed up of|fed up with|enough of|had enough of|other than|instead of|not in the mood for|not feeling|koi bhi nahi|koi";
const TAIL_NO = "pasand nahi|pasand nahin|nahi pasand|accha nahi lagta|nahi chahiye|nahi|nahin|nai|mat|nako|vendam|beda|hatao|hata do|free|ke bina|ke baghair|bilkul nahi|se bore|se bor|se pak gaya|bahut kha liya|is not what i want|isnt what i want|is not what im looking for|is not for me|isnt for me|is a no|not today|aaj nahi";
const FILL = "(?:the |a |an |any |some |more |extra |kind of |type of |too much |of |with |in it |in |wala |wali |vala )*";

/** Each phrase a refusal covers: "no X", "X nahi", "koi X nahi", "bina X ke", "X mat dena". Up to three foods joined by and/or/aur/comma. */
function refusedSpans(t: string): Array<{ text: string; tail: boolean }> {
  const out: Array<{ text: string; tail: boolean }> = [];
  // A comma ends the list ("not south indian, north indian please" wants north Indian).
  const item = "(?!(?:and|or|aur|ya|nor|no)\\b)[a-z-]+(?: (?!(?:and|or|aur|ya|nor|no)\\b)[a-z-]+)?";
  const list = `${item}(?: (?:and|or|aur|ya|nor|no) ${FILL}${item}){0,3}`;
  // "no X", "without X", "I don't like X", "koi X nahi" (the lead form; "koi" needs a no after it).
  for (const m of t.matchAll(new RegExp(` (?:${LEAD_NO}) ${FILL}(${list})(?= |$)`, "g"))) {
    const lead = /^ (\S+(?: \S+)?)/.exec(m[0])![1]!;
    if (/^koi\b/.test(lead) && !new RegExp(` koi ${FILL}${m[1]!.split(" ")[0]}(?: [a-z]+){0,2} (?:nahi|nahin|nai|na|mat|nako)\\b`).test(t)) continue;
    out.push({ text: m[1]!, tail: false });
  }
  // "X nahi", "X mat dena", "X ke bina", "X free", "X hatao".
  for (const m of t.matchAll(new RegExp(`((?:[a-z-]+ ){1,2})(?:wala |wali |vala |bhi |to )?(?:${TAIL_NO})(?= |$)`, "g"))) out.push({ text: m[1]!.trim().replace(/(?: (?:chahiye|chaiye|chahie|dena|daalna|dalna|bhejna|bilkul|bhi|to|toh|wala|wali|vala|pasand))+$/, ""), tail: true });
  return out;
}

/** Food words and cuisines said no to in this message. A dish refused by its name ("not the Kanda Bhaji burger") is a
 *  dish, not its ingredients: spans inside a name in `names` (the dishes on screen) are left to the dish refusal. */
export function readNo(raw: string, names: string[] = []): NoRead {
  let t = dedupe(wordsOf(raw));
  let named: string[] | undefined;
  // "not too spicy", "not more than 300", "no problem", "not that one": no food in them.
  t = t.replace(/ (?:not|no) (?:too|very|so|more than|less than|above|below|over|under|that|this|the same|bad|sure|yet|now|today)\b/g, " ");
  // Lifted in the same breath ("rice is fine", "chinese bhi chalega") is not a refusal.
  const foods = new Set<string>();
  const cuisines = new Set<string>();
  for (const span of refusedSpans(t)) {
    const head = span.text.split(" ").filter((x) => !/^(?:the|a|an|any|that|this)$/.test(x)).slice(0, 2).join(" ");
    const dishName = head.includes(" ") && !cuisineWord(head) && (named ??= names.map((n) => n.toLowerCase().replace(/[^a-z0-9 ]+/g, " "))).some((n) => n.includes(head));
    for (const part of span.text.split(/ (?:and|or|aur|ya|nor|no|,) | , /)) {
      const p = part.replace(new RegExp(`^${FILL.replace(/\*$/, "*")}`), "").replace(/^(?:koi|bhi|to) /, "").trim();
      if (!p) continue;
      const c = cuisineWord(p);
      if (c && (p.split(" ").length <= 2)) {
        cuisines.add(c);
        continue;
      }
      if (dishName) continue;
      // Two words first ("fried rice", "spring onion"); then the word next to the no: "no paneer burger" refuses
      // paneer, "koi mushroom nahi" mushroom ("paneer chahiye nahi" never reaches back past the verb).
      const words = p.split(" ");
      const two = words.length === 2 ? foodOf(p) : undefined;
      const f = two ?? (span.tail ? foodOf(words[words.length - 1]!) : foodOf(words[0]!));
      if (f) foods.add(f);
    }
  }
  // Insisting on it ("that's not mutton, I said mutton", "I want paneer, not chicken" keeps chicken refused).
  const tt = t.replace(/\b(?:i |we )(?=(?:dont|do not|never) )/g, "");
  for (const f of [...foods]) {
    if (new RegExp(`(?<!\\b(?:dont|do not|not|never|nahi|no) )\\b(?:i said|i asked for|i wanted|bola tha|chahiye tha) (?:a |an |the |some )?${f}`).test(tt)) foods.delete(f);
  }
  return { foods: [...foods], cuisines: [...cuisines] };
}

/** Lifted in plain words: "rice is fine", "chinese bhi chalega", "I can have onion", "add rice back". */
export function readLift(raw: string): NoRead {
  const t = wordsOf(raw);
  const foods = new Set<string>();
  const cuisines = new Set<string>();
  const re = / ((?:[a-z-]+ ){1,2})(?:is |are |bhi |to |toh |also )?(?:fine|ok|okay|alright|allowed|chalega|chalegi|chal jayega|theek hai|thik hai|works|is good|no problem|is not a problem)\b/g;
  const re2 = / (?:i can have|i do eat|i eat|add back|bring back|with) ((?:[a-z-]+ ?){1,2})(?: back| again| now)?\b/g;
  for (const m of [...t.matchAll(re)]) {
    const p = m[1]!.trim().replace(/^(?:but|and|now|actually|ok|okay) /, "").replace(/(?: (?:is|are|bhi|to|toh|also))+$/, "");
    const c = cuisineWord(p);
    if (c) cuisines.add(c);
    else {
      const ws = p.split(" ");
      const f = foodOf(p) ?? foodOf(ws[ws.length - 1]!);
      if (f) foods.add(f);
    }
  }
  for (const m of [...t.matchAll(re2)]) {
    if (!/\b(?:back|again|now|i can have|i do eat)\b/.test(m[0])) continue;
    const f = foodOf(m[1]!.trim().split(" ").pop()!);
    if (f) foods.add(f);
  }
  return { foods: [...foods], cuisines: [...cuisines] };
}

/** Cuisines wished for, positively ("Indian", "something South Indian"), with the refused ones left out. */
export function readCuisines(raw: string, no: NoRead): string[] {
  let t = wordsOf(raw);
  const out: string[] = [];
  for (const [re, f] of CUISINE_SAID) {
    if (!re.test(t)) continue;
    t = t.replace(new RegExp(re.source, "g"), " ");
    if (!no.cuisines.includes(f) && !out.includes(f)) out.push(f);
  }
  return out;
}

// ---------------------------------------------------------------------------
// readOps: one message -> ops
// ---------------------------------------------------------------------------

export interface ReadInput {
  text: string;
  /** The language layer's reading of the message (rules.ts parseRequest). */
  req?: ParsedRequest;
  /** The Ask parser's reading (ask.ts parseAsk), ops included. */
  parsed?: Parsed;
  /** The bases said no to, as noteBase (r30base.ts) left them this turn. */
  bases?: string[];
  /** A fresh start was asked for. */
  fresh?: boolean;
  /** Round 25: "show the closest" relaxes the one blocked key to this value. */
  blocked?: { key: string; value: number };
  /** Dish names on screen (a dish refused by name is not a "no" to its ingredients). */
  names?: string[];
}

export const ORDERISH = /\b(?:order|i ?ll take|ill have|get me (?:the|that|this|it|one|both|first|second)|get one|get it|get that|get the|book|place it|place the|confirm|add to (?:cart|bill)|buy|le lunga|le lungi|lelo|le lo|mangwa)\b/;
const ONION = /\b(?:onions?|pyaa?z|piyaz|kanda)\b/;
const GARLIC = /\b(?:garlic|lehsun|lahsun|lasun|lasan|lehsan)\b/;

// ---------------------------------------------------------------------------
// Direct readers (round 34): the plain ways customers say a budget, a head count, a spice level, an allergy, a diet,
// a food type and an ingredient they want, in English and Hinglish. They win over the older readers when they match.
// ---------------------------------------------------------------------------

const NUM_WORD: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, che: 6, chhe: 6 };
const numOf = (x: string) => (/^\d+$/.test(x) ? Number(x) : NUM_WORD[x]);

/** "we are we are 3" -> "we are 3": a word or two said twice in a row, once. */
export function dedupe(t: string): string {
  return t.replace(/\b([a-z0-9]+(?: [a-z0-9]+)?)(?: \1\b)+/g, "$1");
}

/** A budget in words ("nothing over 600", "350 works too", "I can do 350", "300 tak chalega"), in paise; "relax" for "any budget". */
export function readBudget(raw: string): number | "relax" | undefined {
  const t = dedupe(wordsOf(raw.replace(/₹\s*/g, " rs ")));
  if (/\b(?:any budget|no budget|budget (?:is )?(?:no|not an?) (?:issue|problem|bar)|price (?:doesnt|does not) matter|budget ki (?:chinta|tension) nahi)\b/.test(t)) return "relax";
  // A number is a price, never minutes, people, stars or a size ("within 30 minutes", "for 20 people").
  const N = "(\\d{2,5})(?!\\d)(?! ?(?:min|mins|minutes?|hrs?|hours?|people|persons?|log|logon|stars?|km|kms|pcs|pieces|g|gm|grams?|kg|ml|inch|inches|plates?|portions?|of us|%))";
  const forms = [
    `\\b(?:under|below|within|less than|upto|up to|max|maximum|not more than|no more than|nothing over|nothing above|not over|keep it under|keep it below)(?: rs| rupees?)? ${N}\\b`,
    `\\bbudget(?: is| of| hai| ka| around| about)? (?:rs )?${N}\\b`,
    `\\b${N}(?: rs| rupees?| rupaye| rupay| inr)? (?:works|is fine|is ok|is okay|ok|okay|chalega|chalegi|chal jayega|tak|ke andar|ke under|se kam|se neeche|max|budget|kar do budget|is my budget|hai budget|theek hai|is good|is alright)\\b`,
    `\\b(?:i can do|i can spend|i can pay|can go up to|make it|make the budget|budget kar do|raise it to|increase (?:it|the budget) to)(?: rs| rupees?)? ${N}\\b(?! (?:people|log|logon|of us|pcs|pieces|plates?|portions?))`,
    `\\b${N} (?:rupees?|rupaye|rupay|rs)\\b`,
    `\\brs ${N}\\b`,
  ];
  let v: number | undefined;
  for (const f of forms) {
    const m = new RegExp(f).exec(t);
    if (m) {
      // "More than 250", "above 300", "at least 400": a floor, read by the parser (never a cap).
      if (new RegExp(`\\b(?:more than|above|over|at least|atleast|minimum|min|se zyada|se upar|se jyada)(?: rs| rupees?)? ${m[1]}\\b|\\b${m[1]}(?: rs| rupees?)? (?:se zyada|se upar|se jyada|or more|plus|and above)\\b`).test(t) && !/\b(?:not more than|no more than|nothing over|nothing above|not over)\b/.test(t)) return undefined;
      v = Number(m[1]);
      break;
    }
  }
  if (v === undefined || v < 30 || v > 20000) return undefined;
  return v * 100;
}

/** A head count ("we are 3", "it's for 2 of us", "4 log hain", "3 logon ke liye", "for 4 people"). */
export function readPeople(raw: string): number | undefined {
  const t = dedupe(wordsOf(raw));
  const W = "(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|chaar|paanch|panch)";
  const forms = [`\\bwe are ${W}\\b`, `\\bwere ${W}\\b`, `\\b(?:for|its for) ${W} (?:of us|people|persons?|log|logon|pax|adults|friends)\\b`, `\\b${W} (?:of us|people|persons?|log|logon|jan|jane|pax)\\b`, `\\bparty of ${W}\\b`, `\\bfor ${W}\\b(?= *$)`, `\\bjust (?:me|for me|myself)\\b`, `\\bsirf (?:mere|main) (?:liye)?\\b`];
  for (const f of forms) {
    const m = new RegExp(f).exec(t);
    if (!m) continue;
    if (!m[1]) return 1;
    const n = numOf(m[1]);
    if (n && n >= 1 && n <= 30) return n;
  }
  return undefined;
}

/** A spice level said ("bilkul teekha nahi" = none, "halka masala" = mild, "medium teekha" = medium, "ekdum teekha" = hot). */
export function readSpice(raw: string): { min?: number; max?: number } | "relax" | undefined {
  const t = dedupe(wordsOf(raw));
  const S = "(?:spicy|spice|spiced|teekha|tikha|teekhi|masala|mirchi|mirch|chilli|chili|hot)";
  if (new RegExp(`\\b(?:any spice|spice (?:doesnt|does not) matter|koi bhi spice)\\b`).test(t)) return "relax";
  if (new RegExp(`\\b(?:zero|no|without|bina) ${S}|\\bbilkul(?: bhi)? ${S} nahi|\\b${S} bilkul(?: bhi)? nahi|\\bnot ${S} at all|\\b${S}[- ]free\\b|\\bno chilli at all\\b`).test(t)) return { max: 0 };
  // "Not too spicy", "zyada teekha nahi": anything but hot (medium is fine). "The spicy one, no": milder than that.
  if (new RegExp(`\\b(?:not too|not very|not so|na zyada|zyada|jyada|itna) ${S} (?:nahi|nahin|mat)\\b|\\bnot too ${S}|\\bnot very ${S}|\\bnot that ${S}`).test(t)) return { max: 2 };
  if (new RegExp(`\\b${S} (?:wala|wali|vala|waala|one) (?:nahi|nahin|mat|not)\\b|\\bnot the ${S} one\\b`).test(t)) return { max: 1 };
  if (new RegExp(`\\bmedium(?: ${S})?\\b|\\bnormal ${S}|\\bthoda ${S}\\b(?! nahi)`).test(t) && !/\bmedium (?:size|sized|pizza|portion)\b/.test(t)) return { min: 2, max: 2 };
  if (new RegExp(`\\b(?:halka|halki|halke|kam|less|low|mild|light|not too|not very|not so|na zyada) ${S}|\\bmild\\b|\\bnot ${S}|\\bnon[- ]?${S}|\\b${S} (?:nahi|nahin|mat|kam)\\b|\\bless ${S}|\\bkeep it mild\\b`).test(t)) return { max: 1 };
  if (new RegExp(`\\b(?:extra|very|really|full|ekdum|bahut|zyada|more|super|proper|make it) ${S}|\\b${S} (?:chahiye|wala|wali|please|food)\\b|\\b(?:i want it|i like it) (?:really |very )?${S}|^ *${S} *$|\\bspicy\\b`).test(t)) return { min: 3 };
  return undefined;
}

const ALLERGY_WORDS: Array<[RegExp, Allergen]> = [
  [/\b(?:dairy|milk|lactose|doodh)\b/, "dairy"], [/\b(?:peanuts?|moongphali|mungfali|moongfali|groundnuts?)\b/, "peanut"], [/\b(?:gluten|gehun)\b/, "gluten"],
  [/\b(?:soy|soya)\b/, "soy"], [/\b(?:eggs?|anda|ande|anday)\b/, "egg"], [/\b(?:sesame|til)\b/, "sesame"], [/\b(?:tree nuts?|nuts|kaju|badam|cashews?|almonds?|walnuts?|pistachios?)\b/, "tree_nut"],
  [/\b(?:shellfish|prawns?|shrimps?|crabs?|jhinga)\b/, "shellfish"], [/\b(?:mustard|sarson)\b/, "mustard"], [/\b(?:fish|machli)\b/, "fish"],
];
/** Allergies said ("moongphali se allergy hai", "no eggs, I have an allergy"). Only with an allergy word. */
export function readAllergies(raw: string): Allergen[] {
  const t = dedupe(wordsOf(raw));
  if (!/\ballerg/.test(t)) return [];
  // Only words next to the allergy word ("sesame se allergy", "allergic to nuts and eggs") or refused ("no eggs, I
  // have an allergy"): a dish named in the same message ("is Soya Chaap safe for a sesame allergy?") is not one.
  const ws = t.trim().split(/\s+/);
  const near = ws.map((w, i) => ws.slice(Math.max(0, i - 4), i).some((x) => /^allerg/.test(x)) || ws.slice(i + 1, i + 4).some((x) => /^allerg/.test(x)) || /^(?:no|without|bina|zero)$/.test(ws[i - 1] ?? ""));
  const words = ws.filter((_, i) => near[i]).join(" ");
  const out: Allergen[] = [];
  for (const [re, a] of ALLERGY_WORDS) if (re.test(` ${words} `) && !(a === "tree_nut" && /\bpeanuts?\b/.test(t) && !/\btree nuts?\b|\bkaju|\bbadam|\bcashew|\balmond/.test(t))) out.push(a);
  return out;
}

/** A diet said ("egg is fine but no meat" = egg, "non-veg kar do" = non-veg, "sirf veg" = veg). */
export function readDiet(raw: string): "veg" | "egg" | "non_veg" | undefined {
  const t = dedupe(wordsOf(raw));
  if (/\beggetarian\b|\b(?:egg|eggs|anda|ande)(?: is| are| bhi)? (?:fine|ok|okay|chalega|chalta|theek|thik)\b|\bi (?:do )?eat eggs?\b/.test(t) && /\b(?:no|nahi|but no|par) meat\b|\bmeat nahi\b|\beggetarian\b/.test(t)) return "egg";
  if (/\bnon[- ]?veg\b/.test(t) && !/\b(?:no|not|nahi|without) non[- ]?veg\b|\bnon[- ]?veg (?:nahi|mat|not)\b/.test(t)) return "non_veg";
  if (/\b(?:vegetarian|veg only|only veg|sirf veg|veg hi|make it veg|pure veg|shakahari|main veg|i am veg|im veg|veg chahiye|veg please)\b|^ *veg *$/.test(t)) return "veg";
  return undefined;
}

/** Food types said, as the list keeps them ("ice cream", "kebab"); each maps to a dish kind in the data (kindOfWord). */
const FOOD_TYPES: Array<[RegExp, string]> = ([
  ["fried rice|fryd rice", "fried rice"], ["fried chicken|fried chiken", "fried chicken"], ["ice ?creams?", "ice cream"], ["hot ?dogs?", "hot dog"], ["milk ?shakes?|shakes?", "shake"],
  ["biri?yanis?", "biryani"], ["pizz?as?|piza", "pizza"], ["burgr?e?r?s?", "burger"], ["doss?as?", "dosa"], ["momos?", "momos"], ["noodl?e?l?s?|noodels", "noodles"], ["pastaa?", "pasta"],
  ["rolls?|kathi rolls?|frankies?", "roll"], ["sala+ds?", "salad"], ["thalis?", "thali"], ["curry|curries", "curry"], ["sandwi?t?ch(?:es)?", "sandwich"], ["cakes?", "cake"],
  ["kab?bab?s?|kebabs?|kababs?", "kebab"], ["idl[iy]s?", "idli"], ["soups?", "soup"], ["chaat|chat", "chaat"], ["uttapam|uthappam|uttappam", "uttapam"], ["waff?el?s?", "waffle"],
  ["bowls?", "bowl"], ["brown(?:ie|y)s?", "brownie"], ["pastr(?:y|ies)", "pastry"], ["sushi", "sushi"], ["kulfis?", "kulfi"], ["vadas?|wadas?", "vada"],
  ["manchurian", "manchurian"], ["sundaes?", "sundae"], ["gelato", "gelato"], ["sorbets?", "sorbet"], ["cheesecakes?", "cheesecake"], ["dumplings?", "dumpling"],
] as Array<[string, string]>).map(([w, f]) => [new RegExp(`\\b(?:${w})\\b`), f]);

/** The dish kind (data) a food word names, if any. */
export function kindOfWord(word: string): string | undefined {
  const w = word.toLowerCase().trim();
  const map: Record<string, string> = { "fried rice": "fried_rice", "fried chicken": "fried_chicken", "ice cream": "ice_cream", "hot dog": "hot_dog" };
  if (map[w]) return map[w];
  const known = new Set(["pizza", "momos", "dumpling", "dosa", "uttapam", "idli", "vada", "noodles", "manchurian", "soup", "cake", "pastry", "cheesecake", "brownie", "waffle", "kulfi", "sundae", "sorbet", "gelato", "shake", "salad", "bowl", "burger", "biryani", "curry", "dal", "kebab", "roll", "sandwich", "pasta", "thali", "chaat", "sushi"]);
  return known.has(w) ? w : undefined;
}

export function readFoodTypes(raw: string): string[] {
  let t = dedupe(wordsOf(raw));
  // "chat" is chaat only when asked as food ("kuch chat dikhao", "chat please"), never "let's chat".
  if (/\bchat\b/.test(t) && !/\b(?:kuch|some|chat (?:please|chahiye|dikhao|mil)|show me chat|i want chat|craving chat|get me some chat)\b/.test(t)) t = t.replace(/\bchat\b/g, " ");
  const out: string[] = [];
  for (const [re, f] of FOOD_TYPES) if (re.test(t)) { out.push(f); t = t.replace(new RegExp(re.source, "g"), " "); }
  return out;
}

/** Ingredients the customer wants on the plate ("with mushroom", "anda wala", "paneer ke saath", "I want onion in it"). */
const WANT_INGS = /\b(paneer|chicken|mushrooms?|eggs?|anda|ande|potato(?:es)?|aloo|onions?|pyaa?z|mutton|fish|prawns?|corn|garlic|cheese|tofu|rice|chawal|roti|chapati)\b/;
export function readWants(raw: string, compound?: string[]): string[] {
  const t = dedupe(wordsOf(raw));
  const out: string[] = [];
  const ING = WANT_INGS.source.slice(2, -2);
  const forms: string[] = [`\\b(?:with|along with|plus|i want|i need|having|has|containing) (?:some |a |an |extra )?${ING}(?: in it| inside)?\\b`, `\\b${ING} (?:wala|wali|vala|wale|ke saath|ke sath|ke saat|bhi daalna|daal ke|in it)\\b`, `\\bsomething with (?:some )?${ING}\\b`, `\\b${ING} (?:with|and|aur|n|ke saath|ke sath|plus) (?:some |a |an |extra )?${ING}\\b(?! (?:nahi|nahin|mat|not|no|bilkul nahi|pasand nahi))`];
  // "paneer biryani", "chicken roll", "egg curry": the ingredient said before a food type is wanted in it.
  const TYPES = FOOD_TYPES.map(([re]) => re.source.replace(/^\\b\(\?:|\)\\b$/g, "")).join("|");
  forms.push(`\\b${ING} (?:${TYPES})\\b(?! (?:nahi|nahin|mat|not|pasand nahi))`);
  for (const [i, f] of forms.entries()) for (const m of t.matchAll(new RegExp(f, "g"))) {
    const w = foodOf(m[1]!);
    if (w && i === forms.length - 1 && compound && !out.includes(w)) compound.push(w);
    if (w && !out.includes(w) && !new RegExp(`\\b(?:no|without|bina|not) ${m[1]}\\b|\\b${m[1]} (?:nahi|mat)\\b`).test(t)) out.push(w);
  }
  return out;
}

function withoutNames(text: string, names: readonly string[] | undefined): string {
  let t = text;
  for (const n of [...new Set(names ?? [])].sort((a, b) => b.length - a.length)) {
    const base = n.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    if (base.split(/\s+/).length < 2) continue;
    const re = new RegExp(`\\b${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b(?:\\s*\\([^)]*\\))?`, "ig");
    t = t.replace(re, " ");
  }
  return t;
}

/** The ops one message makes on the list. */
export function readOps(input: ReadInput, prev: Wishes): WishOp[] {
  // "Jain Mexican Thin Crust Pizza le lunga": a dish on screen named to order it is not a new wish (its name
  // says Mexican, Jain, pizza). The name leaves the words before they are read.
  const text = ORDERISH.test(wordsOf(input.text)) ? withoutNames(input.text, input.names) : input.text;
  // Part 3 follow-up: the readings of the whole line (the model's or the rules' parse) saw the dish name too
  // ("Vegan … Bento Cake (250 g)" read as vegan and a ₹250 budget). With a name taken out, only the direct
  // readers below read the rest of the line; both modes then keep the budget on the wish list.
  const masked = text !== input.text;
  const req = masked ? undefined : input.req;
  const parsed = masked ? undefined : input.parsed;
  const ops: WishOp[] = [];
  const put = (op: WishOp) => ops.push(op);
  if (input.fresh) return [{ op: "replace", key: "kinds", value: undefined }, ...(["cuisines", "noCuisines", "budget", "spice", "minRating", "people", "maxMinutes", "light", "want", "avoid", "meal"] as WishKey[]).map((key) => ({ op: "remove" as const, key }))];
  const t = wordsOf(text);
  // "Price matters more" / "rating" in answer to "which matters more": the side named stays, the other one goes. The
  // readers may take the word as the limit itself, so their budget and rating ops give way here.
  // Round 36: "rating doesn't matter", "price is not important" lift that limit; they never pick a side.
  const torn = prev.minRating !== undefined && !!prev.budget?.maxPaise && !/\d/.test(t) && !/\b(?:doesnt|does not|dont|do not|not|nahi|nahin) (?:really )?(?:matters?|important|zaruri)\b|\bmatter nahi\b/.test(t);
  const side = !torn ? undefined : /\b(?:price|budget|cost|cheap(?:er|est)?|sasta|paisa)\b[^.?]{0,20}\b(?:matters?|more|important|zyada|first|pehle)\b|^ *(?:the )?(?:price|cheap(?:er)?(?: one)?|budget)[ .!]*$/.test(t) ? "price"
    : /\b(?:rating|rated|quality|taste)\b[^.?]{0,20}\b(?:matters?|more|important|zyada|first|pehle)\b|^ *(?:the )?(?:rating|better rated(?: one)?|higher rated(?: one)?)[ .!]*$/.test(t) ? "rating" : undefined;
  const pOps: AskOp[] = (parsed?.ops ?? []).filter((o) => !side || (o.key !== "maxTotalPaise" && o.key !== "maxItemPaise" && o.key !== "minRating"));
  if (side === "price" && prev.minRating !== undefined && prev.budget?.maxPaise) ops.push({ op: "remove", key: "minRating" });
  if (side === "rating" && prev.budget?.maxPaise && prev.minRating !== undefined) ops.push({ op: "remove", key: "budget" });
  const has = (k: string) => pOps.find((o) => o.key === k);
  const question = !!parsed?.question;

  // Budget: "under 300 is fine" changes only the budget; "any budget" removes it.
  const max = has("maxTotalPaise");
  const said = readBudget(text);
  if (said === "relax" || (max?.op === "relax" && said === undefined)) { if (prev.budget) put({ op: "remove", key: "budget" }); }
  else if (typeof said === "number" && !side) put({ op: prev.budget ? "replace" : "add", key: "budget", value: { ...prev.budget, maxPaise: said } });
  else if (max && typeof max.value === "number") put({ op: prev.budget ? "replace" : "add", key: "budget", value: { ...prev.budget, maxPaise: max.value } });
  else if (!question && req?.budgetPaise && !pOps.length && req.kind === "order") put({ op: prev.budget ? "replace" : "add", key: "budget", value: { ...prev.budget, maxPaise: req.budgetPaise } });
  const min = has("minTotalPaise");
  if (min && typeof min.value === "number") put({ op: "replace", key: "budget", value: { ...prev.budget, ...(max && typeof max.value === "number" ? { maxPaise: max.value } : {}), minPaise: min.value } });

  // Diet: tightens; lifted only in plain words (a non-veg food asked, "non veg", "not veg").
  const onlyOnion = !/\bjain\b|\bsatvik|\bsaatvik|\bsattvic/.test(t) && (ONION.test(t) !== GARLIC.test(t)) && !(prev.jain);
  const diet = has("diet");
  const saidDiet = readDiet(text);
  if (saidDiet) { if (saidDiet !== prev.diet) put({ op: prev.diet ? "replace" : "add", key: "diet", value: saidDiet }); }
  else if (diet?.op === "remove") put({ op: "remove", key: "diet" });
  else if (diet && diet.value) put({ op: prev.diet ? "replace" : "add", key: "diet", value: diet.value });
  else if (req?.diet && req.diet !== prev.diet && !(onlyOnion && req.jain) && !question) {
    // The language layer's "egg" or "veg" ("eggetarian", "shakahari"); never looser than what is held.
    const rank: Record<string, number> = { veg: 0, egg: 1, non_veg: 2 };
    if (!prev.diet || rank[req.diet]! < rank[prev.diet]!) put({ op: prev.diet ? "replace" : "add", key: "diet", value: req.diet });
  }
  if ((has("vegan") || req?.vegan || /\bvegan\b/.test(t)) && !prev.vegan && !/\b(?:not|no|nahi) vegan\b|\bvegan nahi\b/.test(t)) put({ op: "add", key: "vegan", value: true });
  // "Jain" said: the Ask parser's reading (it knows "add onions, Jain burger has none" is not a Jain ask). Otherwise
  // the language layer's ("no onion no garlic", "satvik").
  const jain = /\bjain\b/.test(t) ? has("jain")?.value === true : !!req?.jain;
  if (jain && !prev.jain && !onlyOnion) put({ op: "add", key: "jain", value: true });
  if (prev.jain && /\b(?:add|with|want|need|extra|some)\b(?: [a-z]+){0,3} (?:onions?|garlic|pyaz|pyaaz|lehsun)\b/.test(t) && !/\b(?:no|without|bina|nahi) (?:onions?|garlic|pyaz|pyaaz|lehsun)\b/.test(t)) put({ op: "remove", key: "jain" });
  if (prev.jain && /\b(?:not|no|nahi) jain\b|\bjain (?:nahi|not needed)\b/.test(t)) put({ op: "remove", key: "jain" });

  // Allergies (the language layer reads them; they never come off here).
  const al = [...new Set([...(req?.allergens ?? []), ...readAllergies(text)])].filter((a) => !prev.allergens.includes(a));
  if (al.length) put({ op: "add", key: "allergens", value: al });

  // Spice, rating, time, people.
  // "Is the cheaper one spicy?", "teekha hai kya?": a question about a dish, not a wish.
  const askAbout = /\b(?:is (?:it|the|that|this)|are (?:they|these|those)|hai kya|kitna|how (?:spicy|hot))\b/.test(t) && (question || /\?\s*$/.test(text) || /\bkya\b/.test(t));
  const saidSpice = askAbout ? undefined : readSpice(text);
  // "halka masala", "kam teekha": a spice level, never "light".
  const spiceWord = !!saidSpice && /\b(?:halka|halki|halke|light|kam|less|low) (?:masala|teekha|tikha|spicy|spice|mirchi|mirch)\b/.test(t);
  if (saidSpice === "relax") { if (prev.spice) put({ op: "remove", key: "spice" }); }
  else if (saidSpice) { if (JSON.stringify(saidSpice) !== JSON.stringify(prev.spice)) put({ op: prev.spice ? "replace" : "add", key: "spice", value: saidSpice }); }
  else for (const k of ["spiceMax", "spiceMin"] as const) {
    const o = has(k);
    if (o?.op === "relax") put({ op: "remove", key: "spice" });
    else if (o && typeof o.value === "number") put({ op: prev.spice ? "replace" : "add", key: "spice", value: k === "spiceMax" ? { max: o.value } : { min: o.value } });
  }
  if (!saidSpice && !has("spiceMax") && !has("spiceMin") && req?.spice?.source === "said" && !question) {
    const s = req.spice.max <= 2 && req.spice.min === 0 ? { max: req.spice.max } : req.spice.min >= 3 ? { min: req.spice.min } : undefined;
    if (s && JSON.stringify(s) !== JSON.stringify(prev.spice)) put({ op: prev.spice ? "replace" : "add", key: "spice", value: s });
  }
  const rating = has("minRating");
  if (rating?.op === "relax") put({ op: "remove", key: "minRating" });
  else if (rating && typeof rating.value === "number") put({ op: prev.minRating === undefined ? "add" : "replace", key: "minRating", value: rating.value });
  const mins = has("maxMinutes");
  if (mins?.op === "relax") put({ op: "remove", key: "maxMinutes" });
  else if (mins && typeof mins.value === "number") put({ op: prev.maxMinutes ? "replace" : "add", key: "maxMinutes", value: mins.value });
  else if (req?.maxEtaMin && req.maxEtaMin !== prev.maxMinutes && !question) put({ op: prev.maxMinutes ? "replace" : "add", key: "maxMinutes", value: req.maxEtaMin });
  const ppl = has("people");
  const saidPeople = readPeople(text);
  if (saidPeople !== undefined) { if (saidPeople !== (prev.people ?? 1)) put({ op: prev.people ? "replace" : "add", key: "people", value: saidPeople }); }
  // "3 of those", "make it 2", "2 plates": how many to order, not the head count.
  else if (ppl && typeof ppl.value === "number" && !/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|tin|char|chaar|paanch|panch|chhe|chhah|saat|aath|nau|das|dus|a couple of) (?:of (?:those|these|them|it|that)|plates?|pieces?|portions?|servings?|more|aur)\b|\bmake it \d+\b|\b(?:quantity|qty)\b/.test(t)) put({ op: prev.people ? "replace" : "add", key: "people", value: ppl.value });

  // Light: a hard filter (decision 0031 #4). "Not light", "something heavy", "filling" take it off.
  const lightOff = /\b(?:not light|no need (?:for )?light|light nahi|heavy|filling|pet bhar|hearty|full meal)\b/.test(t) && !/\bnot (?:too )?heavy\b/.test(t);
  if (lightOff && prev.light) put({ op: "remove", key: "light" });
  else if (!prev.light && !lightOff && !question && !spiceWord && ((req?.light && !(saidSpice && /\b(?:halka|halki|light|kam|less) (?:masala|teekha|tikha|spicy|spice|mirchi|mirch)\b/.test(t))) || pOps.some((o) => o.key === "tags" && o.value === "light") || /\b(?:not (?:too |very |that )?heavy|nothing heavy|halka|halki|light sa|light wala)\b(?! (?:masala|teekha|tikha|spicy|spice|mirchi|mirch))/.test(t))) put({ op: "add", key: "light", value: true });

  if (req?.meal && req.meal !== prev.meal && !question) put({ op: prev.meal ? "replace" : "add", key: "meal", value: req.meal });

  // No X / lifted X.
  const no = readNo(text, input.names);
  // The language layer read a cuisine as refused ("bored of chinese"): never a cuisine wished for.
  for (const k of req?.excludeKeywords ?? []) {
    const c = cuisineWord(k);
    if (c && !no.cuisines.includes(c)) no.cuisines.push(c);
  }
  const lift = readLift(text);
  const avoidNow = new Set(prev.avoid.map((a) => a.word));
  for (const f of lift.foods) if (avoidNow.has(f) && !no.foods.includes(f)) put({ op: "remove", key: "avoid", value: f });
  for (const c of lift.cuisines) if (prev.noCuisines?.includes(c) && !no.cuisines.includes(c)) put({ op: "remove", key: "noCuisines", value: c });
  // One onion or garlic refusal is an avoid, never Jain (only "no onion no garlic" is Jain).
  const noFoods = [...no.foods];
  if (onlyOnion && (req?.jain || has("jain"))) for (const w of ["onion", "garlic"]) if ((w === "onion" ? ONION : GARLIC).test(t) && !noFoods.includes(w)) noFoods.push(w);
  if (jain && !onlyOnion) for (const w of ["onion", "garlic"]) {
    const i = noFoods.indexOf(w);
    if (i >= 0) noFoods.splice(i, 1);
  }
  // Allergens are held by the guard; a refused food that is also a dish the customer wants now is not refused.
  // A bread or rice word the base reader already holds as its grain ("roti nahi" = no wheat) is that grain, not a name.
  const grainHeld = (f: string) => { const g = GRAIN_OF[f]; return !!g && (input.bases ?? []).includes(g); };
  for (const f of noFoods) if (!avoidNow.has(f) && !grainHeld(f)) put({ op: "add", key: "avoid", value: { word: f, via: avoidVia(f) } });
  for (const b of input.bases ?? []) if (!avoidNow.has(b) && !noFoods.filter((f) => !grainHeld(f)).includes(b) && !lift.foods.includes(b)) put({ op: "add", key: "avoid", value: { word: b, via: "madeFrom" } });
  for (const c of no.cuisines) if (!prev.noCuisines?.includes(c)) put({ op: "add", key: "noCuisines", value: c });

  // Cuisines wished for: a new one replaces the old; "any cuisine" removes them.
  if (/\b(?:any cuisine|kisi bhi cuisine|cuisine (?:doesnt|does not|dont) matter|any type of food|koi bhi cuisine)\b/.test(t)) put({ op: "remove", key: "cuisines" });
  else if (!question) {
    // "Chinese bhi chalega" lifts a no; it never makes Chinese a must.
    const cs = readCuisines(text, no).filter((c) => !lift.cuisines.includes(c));
    if (cs.length && JSON.stringify(cs) !== JSON.stringify(prev.cuisines)) put({ op: prev.cuisines ? "replace" : "add", key: "cuisines", value: cs });
  }

  // "Actually no, something lighter", "something else", "kuch aur": the food goes, the rest stays.
  const dropFood = /^ *(?:(?:hmm+|umm*|uh|wait|arre|ok|okay)[ ,.!]+)*(?:(?:actually|no+|nah|nope|nahi|na|instead|rather)[ ,.!]+)+(?:i want |give me |make it |lets do |rather |show me )?(?:something|kuch|anything)\b|\b(?:something (?:else|different)|kuch (?:alag|dusra)|anything else but)\b|^ *(?:i want |give me |show me |get me )?(?:something|anything) (?:which|that) (?:is |isnt |is not |has no )?(?:not |no )/.test(t) && !/\b(?:dikhao|show|more|options?)\b/.test(t);
  if (dropFood && (prev.kinds?.length || prev.want.length) && !foodWords(text, req, no).kinds.length) {
    put({ op: "remove", key: "kinds" });
    put({ op: "remove", key: "want" });
  }
  // Food: a new dish replaces the food and the "with" wishes, and keeps everything else. Never on an order or a question.
  // A sweet, a drink or a side added to the dish on offer ("ek dessert bhi", "also a drink") is not a new food.
  const addOn = /\b(?:bhi|also|too|as well|add|plus|saath me|ke saath|along with)\b/.test(t) && (req?.meal === "dessert" || !!req?.drinkAsk || req?.needTags?.includes("sweet") || /\b(?:dessert|sweet|meetha|mithai|drink|side)\b/.test(t));
  // Food types said in plain words ("get me some noodles", "kebab mil jayega?"), even as a question; ingredients wanted
  // ("with mushroom", "anda wala") are wants and never replace the food.
  const types = addOn ? [] : readFoodTypes(text).filter((f) => !noFoods.includes(f) && !no.foods.includes(f));
  const compound: string[] = [];
  const wantsSaid = readWants(text, compound).filter((x) => !noFoods.includes(x));
  const wantAdd = wantsSaid.filter((x) => !prev.want.some((y) => y.word === x)).map((word) => ({ word, via: (compound.includes(word) ? "dish" : "name") as WantVia }));
  // "Not chicken, mutton": the one wanted thing is swapped for the other (never an avoid; that is "no chicken").
  const swap = /\bnot (?:the )?([a-z]+)(?: one| wala| wali| vala)?[ ,]+(?:but |make it |i want |instead )?([a-z]+)\b/.exec(t);
  const sx = swap ? foodOf(swap[1]!) ?? swap[1]! : undefined;
  const sy = swap ? foodOf(swap[2]!) ?? swap[2]! : undefined;
  if (sx && sy && prev.want.some((x) => x.word === sx) && WANT_INGS.test(` ${swap![2]} `)) {
    put({ op: "replace", key: "want", value: [...prev.want.filter((x) => x.word !== sx), { word: sy, via: prev.want.find((x) => x.word === sx)!.via }] });
  } else if (types.length && !ORDERISH.test(t)) {
    if (JSON.stringify(types) !== JSON.stringify(prev.kinds)) put({ op: prev.kinds ? "replace" : "add", key: "kinds", value: types });
    // The food said again without the ingredient that came with the dish name ("paneer burger", then "5 burgers"):
    // that ingredient went with the dish words. One said on its own ("with paneer") stays.
    const kept = prev.want.filter((x) => x.via !== "dish" || compound.includes(x.word));
    if (wantAdd.length || kept.length !== prev.want.length) put({ op: "replace", key: "want", value: [...kept, ...wantAdd] });
    for (const k of types) if (prev.avoid.some((a) => a.word === k) && !noFoods.includes(k)) put({ op: "remove", key: "avoid", value: k });
  } else if (wantAdd.length && !ORDERISH.test(t)) {
    put({ op: "replace", key: "want", value: [...prev.want, ...wantAdd] });
    for (const x of wantAdd) if (prev.avoid.some((a) => a.word === x.word)) put({ op: "remove", key: "avoid", value: x.word });
  } else if (!question && !addOn && !ORDERISH.test(t) && !req?.exact?.length) {
    const words = foodWords(text, req, no);
    // An ingredient is a want, never the food ("paneer" after "biryani" keeps the biryani).
    const ing = (k: string) => WANT_INGS.test(` ${k} `) || ["egg", "onion", "potato", "mushroom"].includes(k);
    for (const k of words.kinds.filter(ing)) if (!words.want.some((x) => x.word === k)) words.want.push({ word: k, via: "name" });
    words.kinds = words.kinds.filter((k) => !ing(k));
    if (!words.kinds.length && words.want.length && prev.kinds?.length) words.kinds = [...prev.kinds];
    const known = new Set([...(prev.kinds ?? []), ...prev.want.map((x) => x.word)]);
    if (words.kinds.length && !(words.kinds.every((k) => known.has(k)) && words.want.every((k) => known.has(k.word)))) {
      put({ op: prev.kinds ? "replace" : "add", key: "kinds", value: words.kinds });
      put({ op: "replace", key: "want", value: words.want });
      // A dish asked for now that was refused by name before: the latest words win (never an ingredient, base or allergy).
      for (const k of words.kinds) if (prev.avoid.some((a) => a.word === k && a.via === "name") && !noFoods.includes(k)) put({ op: "remove", key: "avoid", value: k });
    } else if (words.want.length && !words.kinds.length) {
      const add = words.want.filter((x) => !known.has(x.word));
      if (add.length) put({ op: "replace", key: "want", value: [...prev.want, ...add] });
    }
  }

  // Round 25: "show the closest" after a blocked search: the blocked wish moves to the closest value.
  if (parsed?.relaxBlocking && input.blocked) {
    const { key, value } = input.blocked;
    if (key === "maxTotalPaise") put({ op: "replace", key: "budget", value: { ...prev.budget, maxPaise: value } });
    if (key === "minRating") put({ op: "replace", key: "minRating", value });
    if (key === "maxMinutes") put({ op: "replace", key: "maxMinutes", value });
  }
  return ops;
}

/** The food asked for in this message: the dish words, and what comes "with" it. */
export function foodWords(text: string, req: ParsedRequest | undefined, no: NoRead): { kinds: string[]; want: Wishes["want"] } {
  const t = wordsOf(text);
  const refused = new Set(no.foods);
  const raw = [...(req?.dishForms ?? []), ...(req?.keywords ?? [])].map((k) => k.toLowerCase());
  const kinds: string[] = [];
  const want: Wishes["want"] = [];
  for (const k0 of raw) {
    if (cuisineWord(k0) || /^(?:veg|vegetarian|non veg|light|healthy|comfort|spicy|sweet|dessert|snack|indo-chinese|chinese)$/.test(k0)) continue;
    const k = foodOf(k0) ?? (k0.includes(" ") ? k0 : undefined);
    // "daal do", "dal dena": the Hindi verb "put in", not the lentil.
    if (k === "dal" && /\b(?:daal|dal|daalo|dalo)\s+(?:do|dena|dijiye|dijie|de|dein|dena)\b/.test(t) && !/\b(?:daal|dal)\b(?!\s+(?:do|dena|dijiye|dijie|de|dein))/.test(t)) continue;
    // "batata hoon", "bata dunga": the Hindi verb "tell", not potato.
    if (k === "potato" && /\bbatata\s+(?:hoon|hun|hu|hai|he|dunga|dungi|denge|raha|rahi|rhe|deta|deti|do|na)\b/.test(t) && !/\b(?:aloo|alu|potato(?:es)?)\b/.test(t)) continue;
    // "I eat egg but no meat", "egg is fine": the diet, not a food wanted.
    if (k === "egg" && readDiet(text) === "egg") continue;
    if (!k || refused.has(k) || kinds.includes(k) || want.some((x) => x.word === k)) continue;
    // "paneer with roti", "dal aur chawal", "biryani with raita": a side said after "with" is on the card too.
    const withIt = new RegExp(`\\b(?:with|along with|plus|saath|ke saath|and|aur|n)\\s+(?:some |a |an |\\d+ )?${k.split(" ")[0]}`).test(t);
    if (kinds.length && withIt && SIDE_LIKE.test(k)) want.push({ word: k, via: "line" });
    else kinds.push(k);
  }
  return { kinds, want };
}

// ---------------------------------------------------------------------------
// applyOps
// ---------------------------------------------------------------------------

/** The list after the ops. Diet, vegan, Jain and allergens only tighten unless an op removes them in plain words. */
export function applyOps(prev: Wishes, ops: WishOp[], turn: number): Wishes {
  const w: Wishes = JSON.parse(JSON.stringify(prev));
  w.lifted = [];
  for (const o of ops) {
    const mark = () => (w.changed[o.key] = turn);
    switch (o.key) {
      case "avoid": {
        if (o.op === "remove") {
          w.avoid = w.avoid.filter((a) => a.word !== o.value);
          w.lifted!.push(o.value as string);
        } else if (o.value && !w.avoid.some((a) => a.word === (o.value as { word: string }).word)) {
          const v = o.value as { word: string; via: AvoidVia };
          w.avoid.push(v);
          w.kinds = w.kinds?.filter((k) => k !== v.word);
          if (w.kinds && !w.kinds.length) delete w.kinds;
          w.want = w.want.filter((x) => x.word !== v.word);
        } else if (!o.value) w.avoid = [];
        mark();
        break;
      }
      case "noCuisines": {
        if (o.op === "remove" && o.value) {
          w.noCuisines = w.noCuisines?.filter((c) => c !== o.value);
          w.lifted!.push(o.value as string);
        } else if (o.op === "remove") delete w.noCuisines;
        else {
          w.noCuisines = [...new Set([...(w.noCuisines ?? []), o.value as string])];
          w.cuisines = w.cuisines?.filter((c) => !cuisinesOf(c).some((x) => cuisinesOf(o.value as string).includes(x)) && c !== o.value);
          if (w.cuisines && !w.cuisines.length) delete w.cuisines;
        }
        if (w.noCuisines && !w.noCuisines.length) delete w.noCuisines;
        mark();
        break;
      }
      case "cuisines": {
        if (o.op === "remove") delete w.cuisines;
        else {
          w.cuisines = o.value as string[];
          w.noCuisines = w.noCuisines?.filter((c) => !w.cuisines!.includes(c));
          if (w.noCuisines && !w.noCuisines.length) delete w.noCuisines;
        }
        mark();
        break;
      }
      case "allergens":
        w.allergens = [...new Set([...w.allergens, ...((o.value as Allergen[]) ?? [])])];
        mark();
        break;
      case "want":
        w.want = o.op === "remove" ? [] : ((o.value as Wishes["want"]) ?? []);
        mark();
        break;
      case "kinds":
        if (o.op === "remove" || o.value === undefined) delete w.kinds;
        else w.kinds = o.value as string[];
        mark();
        break;
      case "spice":
        if (o.op === "remove") delete w.spice;
        else w.spice = o.value as Wishes["spice"];
        mark();
        break;
      default: {
        const k = o.key as Exclude<WishKey, "avoid" | "noCuisines" | "cuisines" | "allergens" | "want" | "kinds" | "spice">;
        if (o.op === "remove") delete (w as unknown as Record<string, unknown>)[k];
        else (w as unknown as Record<string, unknown>)[k] = o.value;
        mark();
      }
    }
  }
  if (!w.lifted.length) delete w.lifted;
  return w;
}

// ---------------------------------------------------------------------------
// The list over a search request, and back into the older stores
// ---------------------------------------------------------------------------

const DIET_RANK: Record<string, number> = { veg: 0, egg: 1, non_veg: 2 };

/** Which keys were set once and are gone now (removed in words): the request must drop them too. */
const gone = (w: Wishes, k: WishKey, has: boolean) => !has && w.changed[k] !== undefined;

/**
 * Lays the list over a search request (rules.ts replyForRequest calls this), so a search never forgets a wish an
 * earlier layer dropped. Only tightens, except where a wish was removed in words. `parseFood` reads the food words back
 * into request fields (keywords, dish forms, kind) when the request lost them.
 */
export function overlay(w: Wishes | undefined, req: ParsedRequest, turn: number, parseFood?: (words: string) => Partial<ParsedRequest>): ParsedRequest {
  if (!w || req.kind !== "order" || req.exact?.length || (req as { fromWishes?: boolean }).fromWishes) return req;
  const out: ParsedRequest = { ...req };
  const onion = w.onionTurn === turn;
  // "I eat egg but no meat" said just now: egg, even if the older parser read "no meat" as veg.
  if (w.diet === "egg" && dietJustSaid(w)) out.diet = "egg";
  else if (w.diet === "veg" || w.diet === "egg") out.diet = out.diet && DIET_RANK[out.diet]! < DIET_RANK[w.diet]! ? out.diet : w.diet;
  else if (onion && out.diet === "veg" && !w.diet) delete out.diet;
  if (w.vegan) out.vegan = true;
  if (w.jain) out.jain = true;
  else if (onion) delete out.jain;
  if (w.allergens.length) out.allergens = [...new Set([...(out.allergens ?? []), ...w.allergens])];
  if (w.budget?.maxPaise) out.budgetPaise = w.budget.maxPaise;
  else if (gone(w, "budget", !!w.budget?.maxPaise)) delete out.budgetPaise;
  if (w.budget?.minPaise) out.minBudgetPaise = w.budget.minPaise;
  else if (gone(w, "budget", !!w.budget?.minPaise)) delete out.minBudgetPaise;
  if (w.spice) {
    let min = (w.spice.min ?? 0) as SpiceLevel;
    let max = (w.spice.max ?? 4) as SpiceLevel;
    // A window the language layer read this turn ("medium spicy" 1-3) narrows the list's, when they agree.
    if (out.spice?.source === "said" && Math.max(min, out.spice.min) <= Math.min(max, out.spice.max)) {
      min = Math.max(min, out.spice.min) as SpiceLevel;
      max = Math.min(max, out.spice.max) as SpiceLevel;
    }
    const target = Math.min(max, Math.max(min, out.spice?.target ?? (w.spice.max !== undefined ? 1 : 3))) as SpiceLevel;
    out.spice = { min, max, target, source: "said" };
  } else if (gone(w, "spice", false) && out.spice?.source === "said") delete out.spice;
  if (w.light) {
    out.light = true;
    delete out.heavy;
  } else if (gone(w, "light", false) || w.changed.spice === turn) delete out.light; // "halka masala" is a spice level, not light.
  if (w.maxMinutes) out.maxEtaMin = out.maxEtaMin ? Math.min(out.maxEtaMin, w.maxMinutes) : w.maxMinutes;
  else if (gone(w, "maxMinutes", false)) delete out.maxEtaMin;
  // The meal and the head count steer a search built from the list (wishgate.ts), never another layer's own search
  // (an added sweet, a sized order).
  // Cuisines: the family's data cuisines; refused ones left out, and taken out of the food words.
  if (w.cuisines?.length) out.cuisines = [...new Set(w.cuisines.flatMap(cuisinesOf))];
  else if (gone(w, "cuisines", false)) delete out.cuisines;
  if (w.noCuisines?.length) {
    const no = w.noCuisines.flatMap(cuisinesOf);
    out.excludeCuisines = [...new Set([...(out.excludeCuisines ?? []), ...no])];
    out.cuisines = out.cuisines?.filter((c) => !no.includes(c));
    if (out.cuisines && !out.cuisines.length) delete out.cuisines;
    out.keywords = (out.keywords ?? []).filter((k) => !no.includes(k) && !w.noCuisines!.includes(k));
    if (out.kindAsk && (w.noCuisines.some((c) => /chinese/.test(c)) && /chinese/i.test(out.kindAsk.label))) delete out.kindAsk;
  }
  const lifted = new Set((w.lifted ?? []).flatMap((x) => [x, ...cuisinesOf(x)]));
  if (lifted.size) {
    out.excludeKeywords = out.excludeKeywords?.filter((k) => !lifted.has(k));
    out.excludeCuisines = out.excludeCuisines?.filter((k) => !lifted.has(k));
  }
  // "No X": the request leaves X out by name, and never asks for it.
  const avoid = w.avoid.filter((a) => a.via !== "madeFrom").map((a) => a.word);
  if (avoid.length) {
    out.excludeKeywords = [...new Set([...(out.excludeKeywords ?? []), ...avoid])];
    out.keywords = (out.keywords ?? []).filter((k) => !avoid.includes(k));
    if (out.dishForms) out.dishForms = out.dishForms.filter((k) => !avoid.includes(k));
    if (out.named) out.named = out.named.filter((n) => !avoid.some((a) => n.toLowerCase().includes(a)));
  }
  if (out.excludeKeywords && !out.excludeKeywords.length) delete out.excludeKeywords;
  if (out.excludeCuisines && !out.excludeCuisines.length) delete out.excludeCuisines;
  // The food: when the request lost it ("Indian" after "paneer"), the list's food words are read back in.
  const food = [...(w.kinds ?? []), ...w.want.map((x) => x.word)];
  const hasFood = !!(out.keywords?.length || out.dishForms?.length || out.kindAsk || out.named?.length);
  // Never into a drink, a sweet, a dessert or a kitchen's own menu: those asks are not the food said earlier.
  const otherCourse = !!(req.drinkAsk || req.meal === "dessert" || req.meal === "snack" || req.needTags?.includes("sweet") || req.onlyRestaurantIds?.length || req.dessertLater || req.untried);
  if (!hasFood && !otherCourse && food.length && parseFood) {
    const f = parseFood(food.join(" "));
    if (f.keywords?.length) out.keywords = f.keywords.filter((k) => !avoid.includes(k));
    if (f.dishForms?.length) out.dishForms = f.dishForms;
    if (f.kindAsk) out.kindAsk = f.kindAsk;
  }
  return out;
}

/**
 * The list written back over the Ask (state.s24.ask): the older layers read the same wishes. A field the list holds is
 * written; one the list removed in words is deleted; one the list never touched keeps the Ask's own value.
 */
export function toAsk(w: Wishes, ask: Ask = {}): Ask {
  const out: Ask = { ...ask };
  const put = <K extends keyof Ask>(k: K, v: Ask[K] | undefined, wish: WishKey) => {
    if (v !== undefined && !(Array.isArray(v) && !v.length)) out[k] = v;
  };
  if (w.diet) out.diet = w.diet;
  else if (w.changed.diet !== undefined) delete out.diet;
  if (w.vegan) out.vegan = true;
  if (w.jain) out.jain = true;
  else if (w.changed.jain !== undefined || w.onionTurn !== undefined) delete out.jain;
  if (w.allergens.length) out.allergens = [...new Set([...(ask.allergens ?? []), ...w.allergens])];
  put("maxTotalPaise", w.budget?.maxPaise, "budget");
  put("minTotalPaise", w.budget?.minPaise, "budget");
  put("minRating", w.minRating, "minRating");
  put("maxMinutes", w.maxMinutes, "maxMinutes");
  put("people", w.people, "people");
  put("spiceMax", w.spice?.max, "spice");
  put("spiceMin", w.spice?.min, "spice");
  if (w.light) out.tags = [...new Set([...(ask.tags ?? []), "light"])];
  else if (out.tags) out.tags = out.tags.filter((x) => x !== "light");
  if (out.tags && !out.tags.length) delete out.tags;
  if (w.changed.kinds !== undefined || w.changed.want !== undefined) {
    // The food and what is wanted in it ("paneer biryani": biryani with paneer) are the dish words the older layers read.
    const dish = [...(w.kinds ?? []), ...(w.kinds?.length ? w.want.filter((x) => x.via === "name" || x.via === "dish").map((x) => x.word) : [])].filter((k) => !k.includes(" ") || k === "fried rice" || k === "ice cream");
    if (dish.length) out.dish = dish;
    else delete out.dish;
  }
  const lifted = new Set(w.lifted ?? []);
  const ex = [...new Set([...(ask.exclude ?? []), ...w.avoid.filter((a) => a.via !== "madeFrom").map((a) => a.word)])].filter((x) => !lifted.has(x));
  if (ex.length) out.exclude = ex;
  else delete out.exclude;
  return out;
}

/** The bases the guard holds (state.notMadeFrom), from the list. */
export function basesOf(w: Wishes): string[] {
  return w.avoid.filter((a) => a.via === "madeFrom").map((a) => a.word);
}

// ---------------------------------------------------------------------------
// Saying the list
// ---------------------------------------------------------------------------

const rs = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
const SPICE = ["not spicy", "mild", "medium spicy", "spicy", "very spicy"];

/** One wish in a few words ("under ₹300", "light", "Indian", "no rice"). */
export function sayWish(w: Wishes, key: string): string {
  if (key.startsWith("want:")) return `with ${key.slice(5)}`;
  if (key.startsWith("avoid:")) return `no ${key.slice(6)}`;
  switch (key) {
    case "budget": return w.budget?.maxPaise ? `under ${rs(w.budget.maxPaise)}` : w.budget?.minPaise ? `over ${rs(w.budget.minPaise)}` : "";
    case "light": return w.light ? "light" : "";
    case "cuisines": return w.cuisines?.length ? w.cuisines.map(sayCuisine).join(" or ") : "";
    case "minRating": return w.minRating !== undefined ? `rated ${w.minRating}+` : "";
    case "spice": return w.spice?.max !== undefined ? (w.spice.max <= 1 ? "mild" : "not too spicy") : w.spice?.min !== undefined ? SPICE[w.spice.min] ?? "spicy" : "";
    case "maxMinutes": return w.maxMinutes ? `within ${w.maxMinutes} min` : "";
    case "people": return (w.people ?? 1) > 1 ? `for ${w.people}` : "";
    case "diet": return w.diet === "veg" ? "veg" : w.diet === "egg" ? "no meat" : w.diet === "non_veg" ? "non-veg" : "";
    case "vegan": return w.vegan ? "vegan" : "";
    case "jain": return w.jain ? "Jain" : "";
    case "kinds": return (w.kinds ?? []).join(" or ");
    case "noCuisines": return w.noCuisines?.length ? `no ${w.noCuisines.map(sayCuisine).join(" or ")}` : "";
    default: return "";
  }
}

/** The whole list in one phrase: "veg, light, Indian paneer with roti, under ₹300, no rice". */
export function sayWishes(w: Wishes): string {
  const lead = [sayWish(w, "diet"), sayWish(w, "vegan"), sayWish(w, "jain"), sayWish(w, "light"), sayWish(w, "spice")].filter(Boolean);
  const food = [sayWish(w, "cuisines"), (w.kinds ?? []).join(" or ")].filter(Boolean).join(" ");
  const withs = w.want.map((x) => `with ${x.word}`).join(" ");
  const tail = [sayWish(w, "budget"), sayWish(w, "minRating"), sayWish(w, "maxMinutes"), sayWish(w, "people"), ...w.avoid.map((a) => `no ${a.word}`), sayWish(w, "noCuisines")].filter(Boolean);
  return [...lead, [food, withs].filter(Boolean).join(" "), ...tail].filter(Boolean).join(", ");
}

// ---------------------------------------------------------------------------
// One merge per turn, written back to the older stores
// ---------------------------------------------------------------------------

interface WishState {
  s24?: { ask?: Ask; wishes?: Wishes; turn?: number };
  notMadeFrom?: string[];
  dietOverride?: Diet;
  extraAllergens?: Set<Allergen>;
}

/** The diet was the newest change on the list (said this turn, in plain words: "egg is fine but no meat"). */
function dietJustSaid(w: Wishes): boolean {
  const d = w.changed.diet;
  return d !== undefined && Object.values(w.changed).every((t) => (t ?? -1) <= d);
}

/** The list written back where the older layers and the guard read wishes. Diet and allergens only tighten here. */
export function writeBack(state: object, w: Wishes): void {
  const s = state as WishState;
  s.s24 ??= {};
  s.s24.ask = toAsk(w, s.s24.ask);
  const bases = basesOf(w);
  s.notMadeFrom = bases.length ? bases : undefined;
  if (w.diet === "egg" && dietJustSaid(w) && s.dietOverride === "veg") s.dietOverride = "egg";
  else if (w.diet === "veg" || w.diet === "egg") {
    if (!s.dietOverride || DIET_RANK[w.diet]! < DIET_RANK[s.dietOverride]!) s.dietOverride = w.diet;
  } else if (!w.diet && w.changed.diet !== undefined && s.dietOverride) s.dietOverride = undefined;
  for (const a of w.allergens) s.extraAllergens?.add(a);
}

/**
 * This turn's message merged into the list: read the ops, apply them, note a lone onion refusal, write back.
 * Returns the ops (empty when nothing changed).
 */
export function mergeTurn(state: object, input: ReadInput & { basesChanged?: boolean; askBefore?: Ask }): WishOp[] {
  const s = state as WishState;
  const w0 = wishesOf(state);
  const turn = s.s24?.turn ?? 0;
  // Allergies said in other ways this chat (answer.ts) are on the list too.
  const extra = [...(s.extraAllergens ?? [])].filter((a) => !w0.allergens.includes(a));
  // The head count is the planner's to drop ("just for me", an exact order sized as said): when last turn's Ask lost
  // it, the list does too, before this message is read.
  if (w0.people && input.askBefore && input.askBefore.people === undefined) delete w0.people;
  const ops = readOps(input, w0);
  if (extra.length) ops.push({ op: "add", key: "allergens", value: extra });
  // A base the older reader took off this turn ("wheat is fine") comes off the list too.
  if (input.basesChanged) for (const a of w0.avoid) if (a.via === "madeFrom" && !(input.bases ?? []).includes(a.word) && !ops.some((o) => o.key === "avoid" && o.op !== "remove" && (o.value as { word?: string })?.word === a.word)) ops.push({ op: "remove", key: "avoid", value: a.word });
  if (!ops.length) return ops;
  const w = applyOps(w0, ops, turn);
  const t = ` ${input.text.toLowerCase()} `;
  if ((input.req?.jain || input.parsed?.ops.some((o) => o.key === "jain")) && !w.jain && (ONION.test(t) || GARLIC.test(t))) w.onionTurn = turn;
  s.s24!.wishes = w;
  writeBack(state, w);
  // Only the ops that changed a wish count as a change ("veg" said again by a veg customer is not one).
  const field = (x: Wishes, k: WishKey) => JSON.stringify((x as unknown as Record<string, unknown>)[k] ?? null);
  return ops.filter((o) => field(w0, o.key) !== field(w, o.key));
}
