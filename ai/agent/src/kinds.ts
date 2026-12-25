// Round 22: what a dish IS. Owner: Liang.
// With 12k dishes, words in a name are not enough ("cake" found Fish Cake Tteokbokki, "pizza" found Pizza Burger).
// The seed now says what each dish is (`kind`, plus `style`, `crust`, `size`, `weightG`). This file reads the
// customer's words into a kind ask, matches dishes on kind first (name words only when a dish has no kind),
// sizes cakes and pizzas for a head count, and finds the one question to ask when a word spans kinds.
// Pure functions, no service calls except through GuardedTools. Free, offline, browser-safe.
import type { Dish, DishKind, DishSize, MenuSearchQuery, PizzaCrust } from "@newworld/orders/types";
import type { GuardedTools } from "./guard.ts";

/** What the customer named, as hard filters. */
export interface KindAsk {
  /** Every card's main dish must be one of these kinds. */
  kinds: DishKind[];
  /** The word to say back ("cake", "ice cream", "momos"). */
  label: string;
  /** Momo cooking styles or dosa styles ("fried", "steamed", "masala"). Any one matches. */
  styles?: string[];
  /** The style words as said ("fried", "masala"), to say back. */
  styleSaid?: string;
  crust?: PizzaCrust;
  size?: DishSize;
  /** Cakes: an exact weight asked ("half kg" = 500). */
  weightG?: number;
  /** "birthday cake": a whole cake (never a jar or a slice). */
  whole?: boolean;
  /** "chinese": a varied set across noodles, rice and manchurian. */
  mixed?: boolean;
  /** "cupcakes": a word the dish's own name must have (a cake that is not a cupcake is not one). */
  nameWord?: string;
}

/** A kind word in the customer's words. Longer phrases first; `not` guards compound names ("fish cake"). */
const KIND_WORDS: Array<{ re: RegExp; kinds: DishKind[]; label: string; whole?: boolean; nameWord?: string }> = [
  { re: /\bcheese ?cakes?\b/, kinds: ["cheesecake"], label: "cheesecake" },
  { re: /\b(?:birthday|bday|anniversary|celebration) cakes?\b/, kinds: ["cake"], label: "cake", whole: true },
  { re: /\bcup ?cakes?\b/, kinds: ["cake", "pastry"], label: "cupcake", nameWord: "cup ?cakes?" },
  { re: /(?<!\b(?:fish|rice|crab|potato|pan|fish ?cake|prawn|corn|lotus|moong|veg|tteok|sponge ?dosa)\s?)\bcakes?\b/, kinds: ["cake"], label: "cake" },
  { re: /\bpastr(?:y|ies)\b/, kinds: ["pastry"], label: "pastry" },
  { re: /\bbrownies?\b/, kinds: ["brownie"], label: "brownie" },
  { re: /\bwaffles?\b/, kinds: ["waffle"], label: "waffle" },
  { re: /\b(?:ice ?-?creams?|icecreams?|frozen desserts?)\b/, kinds: ["ice_cream"], label: "ice cream" },
  { re: /\bkulfis?\b/, kinds: ["kulfi"], label: "kulfi" },
  { re: /\bsundaes?\b/, kinds: ["sundae"], label: "sundae" },
  { re: /\bsorbets?\b/, kinds: ["sorbet"], label: "sorbet" },
  { re: /\bgelatos?\b|\bgelati\b/, kinds: ["gelato"], label: "gelato" },
  { re: /\b(?:milk ?shakes?|thick ?shakes?|shakes?)\b/, kinds: ["shake"], label: "shake" },
  { re: /\bpizzas?\b/, kinds: ["pizza"], label: "pizza" },
  { re: /\bmomos?\b|\bmomoz\b/, kinds: ["momos"], label: "momos" },
  { re: /\bdumplings?\b|\bdim ?sums?\b/, kinds: ["dumpling", "momos"], label: "dumplings" },
  { re: /\b(?:uttapams?|uthappams?|oothappams?|uttappams?)\b/, kinds: ["uttapam"], label: "uttapam" },
  { re: /\bdosas?\b|\bdosai\b|\bdose\b/, kinds: ["dosa"], label: "dosa" },
  { re: /\b(?:hakka |schezwan |szechuan )?(?:noodles?|chow ?mein)\b/, kinds: ["noodles"], label: "noodles" },
  { re: /\bfried rice\b/, kinds: ["fried_rice"], label: "fried rice" },
  { re: /\bmanchurian\b/, kinds: ["manchurian"], label: "manchurian" },
  { re: /\bsalads?\b/, kinds: ["salad"], label: "salad" },
];

/** "Chinese", "Indo-Chinese": the cuisine, as a varied set. */
const CHINESE_RE = /\b(?:indo ?-?chinese|chinese|chindian|schezwan|szechuan)\b/;
export const CHINESE_KINDS: DishKind[] = ["noodles", "fried_rice", "manchurian", "chinese_other"];

/** Every dessert kind: a dessert named by kind is the course (never a main card). */
export const DESSERT_KINDS = new Set<DishKind>(["cake", "pastry", "cheesecake", "brownie", "waffle", "ice_cream", "kulfi", "sundae", "sorbet", "gelato", "shake", "dessert_other"]);

const MOMO_STYLES: Array<[RegExp, string[], string]> = [
  [/\b(?:pan ?-?fried|pan fry)\b/, ["pan_fried"], "pan-fried"],
  [/\b(?:deep ?-?fried|fried|fry)\b/, ["fried"], "fried"],
  [/\bsteam(?:ed)?\b/, ["steamed"], "steamed"],
  [/\btandoori\b/, ["tandoori"], "tandoori"],
  [/\bjhol\b/, ["jhol"], "jhol"],
  [/\bkurkure\b/, ["kurkure"], "kurkure"],
  [/\bchilli\b|\bchili\b/, ["chilli"], "chilli"],
  [/\bafghani\b/, ["afghani"], "afghani"],
  [/\bbutter garlic\b/, ["butter_garlic"], "butter garlic"],
];
const DOSA_STYLES: Array<[RegExp, string[], string]> = [
  [/\bmysore masala\b/, ["mysore_masala"], "Mysore masala"],
  [/\bjain masala\b/, ["jain_masala"], "Jain masala"],
  [/\bmasala\b/, ["masala", "mysore_masala", "jain_masala"], "masala"],
  [/\brava\b|\brawa\b/, ["rava"], "rava"],
  [/\bset\b/, ["set"], "set"],
  [/\bpaper\b/, ["paper"], "paper"],
  [/\bplain\b|\bsada\b/, ["plain"], "plain"],
  [/\bghee roast\b/, ["ghee_roast"], "ghee roast"],
  [/\bneer\b/, ["neer"], "neer"],
  [/\bragi\b/, ["ragi"], "ragi"],
  [/\bbenne\b/, ["benne"], "benne"],
  [/\bpodi\b/, ["podi"], "podi"],
  [/\bonion\b/, ["onion"], "onion"],
  [/\bpaneer\b/, ["paneer", "palak_paneer"], "paneer"],
  [/\bcheese\b/, ["cheese", "chilli_cheese"], "cheese"],
  [/\bmushroom\b/, ["mushroom"], "mushroom"],
  [/\bpesarattu\b/, ["pesarattu"], "pesarattu"],
  [/\badai\b/, ["adai"], "adai"],
  [/\boats?\b/, ["oats"], "oats"],
  [/\bmillet\b/, ["millet"], "millet"],
  [/\bwheat\b/, ["wheat"], "wheat"],
];
const CRUSTS: Array<[RegExp, PizzaCrust, string]> = [
  [/\bthin(?: crust)?\b/, "thin", "thin crust"],
  [/\bcheese ?burst\b/, "cheese_burst", "cheese burst"],
  [/\bwood ?-?fired\b/, "wood_fired", "wood-fired"],
  [/\bwhole ?wheat\b|\batta\b/, "whole_wheat", "whole wheat"],
  [/\bgluten ?-?free\b/, "gluten_free", "gluten-free"],
  [/\bpan(?: pizza| crust)\b/, "pan", "pan"],
];
const SIZES: Array<[RegExp, DishSize]> = [
  [/\b(?:small|personal|regular)\b/, "regular"],
  [/\bmedium\b/, "medium"],
  [/\b(?:large|big|family size)\b/, "large"],
];

/** Plain lowercase words, punctuation as spaces. */
function plain(raw: string): string {
  return ` ${raw.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9/.]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

/** Cake weight in grams from words: "half kg", "1 kg", "500 g", "quarter kilo". */
export function weightIn(raw: string): number | undefined {
  const t = plain(raw);
  if (/\b(?:half|1\/2|0\.5|aadha|adha) ?(?:a )?(?:kg|kilo|kgs)\b|\b500 ?(?:g|gm|gms|gram|grams)\b/.test(t)) return 500;
  if (/\b(?:quarter|1\/4|0\.25) ?(?:a )?(?:kg|kilo)\b|\b250 ?(?:g|gm|gms|gram|grams)\b/.test(t)) return 250;
  if (/\b(?:2|two|do) ?(?:kg|kilo|kgs|kilos)\b/.test(t)) return 2000;
  if (/\b(?:1|one|a|ek) ?(?:kg|kilo)\b|\b1000 ?(?:g|gm|gms|grams)\b/.test(t)) return 1000;
  return undefined;
}

const NEG_BEFORE = /\b(?:no|not|without|except|avoid|skip|nothing|bina|but not|other than|instead of|apart from)\s+(?:any |more |the |a |an |some )?(?:[a-z]+ )?$/;
const NEG_AFTER = /^\s*(?:s )?(?:nahi|nahin|mat|na|not|nope)\b/;

/** The pattern is said and not refused ("no chinese", "pizza nahi"). */
function wanted(t: string, re: RegExp): boolean {
  const g = new RegExp(re.source, "g");
  for (const m of t.matchAll(g)) {
    const before = t.slice(0, m.index);
    const after = t.slice(m.index! + m[0].length);
    if (NEG_BEFORE.test(before) || NEG_AFTER.test(after)) continue;
    return true;
  }
  return false;
}

/** The kind ask in these words, or undefined. Variants are filters; a variant without a kind word is no kind ask. */
export function readKinds(raw: string): KindAsk | undefined {
  const t = plain(raw);
  // "dessert after biryani": only the part before "after" is now (the dessert waits until it is asked for).
  const now = t.replace(/\b(?:and )?(?:then )?(?:a |some )?(?:dessert|sweet|meetha)s? (?:after|later|afterwards)\b.*$/, " ").replace(/\b(?:after|followed by)\b.*$/, " ");
  let hit: (typeof KIND_WORDS)[number] | undefined;
  for (const k of KIND_WORDS) {
    if (wanted(now, k.re)) {
      hit = k;
      break;
    }
  }
  if (!hit) {
    if (wanted(now, CHINESE_RE) && !/\b(?:biryani|thali|dosa|pizza|burger)\b/.test(now)) return { kinds: [...CHINESE_KINDS], label: "Chinese", mixed: true };
    return undefined;
  }
  const out: KindAsk = { kinds: [...hit.kinds], label: hit.label };
  if (hit.whole) out.whole = true;
  if (hit.nameWord) out.nameWord = hit.nameWord;
  if (hit.kinds.includes("momos")) {
    const s = MOMO_STYLES.find(([re]) => re.test(now));
    if (s) {
      out.styles = s[1];
      out.styleSaid = s[2];
    }
  }
  if (hit.kinds.includes("dosa")) {
    const s = DOSA_STYLES.find(([re]) => re.test(now));
    if (s) {
      out.styles = s[1];
      out.styleSaid = s[2];
    }
  }
  if (hit.kinds.includes("pizza")) {
    const c = CRUSTS.find(([re]) => re.test(now));
    if (c) {
      out.crust = c[1];
      out.styleSaid = c[2];
    }
    const z = SIZES.find(([re]) => re.test(now));
    if (z) out.size = z[1];
  }
  if (hit.kinds.includes("cake") || hit.kinds.includes("cheesecake")) {
    const w = weightIn(raw);
    if (w) out.weightG = w;
  }
  return out;
}

/** Name words that stand for a kind, for dishes the catalogue has not labelled (old fixtures). */
const NAME_FALLBACK: Partial<Record<DishKind, RegExp>> = {
  cake: /(?<!fish |rice |crab |potato |pan |cheese )\b(?:cake|cupcakes?)\b/i,
  cheesecake: /\bcheese ?cake\b/i,
  pastry: /\bpastry\b/i,
  brownie: /\bbrownie\b/i,
  waffle: /\bwaffle\b/i,
  ice_cream: /\b(?:ice ?cream|frozen dessert)\b/i,
  kulfi: /\bkulfi\b/i,
  sundae: /\bsundae\b/i,
  sorbet: /\bsorbet\b/i,
  gelato: /\bgelato\b/i,
  shake: /\bshake\b/i,
  pizza: /\bpizza\b(?! burger)/i,
  momos: /\bmomos?\b/i,
  dumpling: /\bdumplings?\b|\bdim sum\b/i,
  dosa: /\bdosa\b|\bdose\b/i,
  uttapam: /\buttapam\b/i,
  noodles: /\bnoodles?\b|\bchow ?mein\b/i,
  fried_rice: /\bfried rice\b/i,
  manchurian: /\bmanchurian\b/i,
  salad: /\bsalad\b/i,
};

/** What this dish is: its own label, else a name-word guess, else undefined. */
export function kindOf(d: Pick<Dish, "name"> & { kind?: DishKind }): DishKind | undefined {
  if (d.kind) return d.kind;
  for (const [k, re] of Object.entries(NAME_FALLBACK) as Array<[DishKind, RegExp]>) if (re.test(d.name)) return k;
  return undefined;
}

/** The dish is one of the asked kinds and every asked variant. Kind first; name words only for unlabelled dishes. */
export function kindMatches(d: Dish, ask: Pick<KindAsk, "kinds" | "styles" | "crust" | "size" | "weightG" | "nameWord">): boolean {
  const k = kindOf(d);
  if (!k || !ask.kinds.includes(k)) return false;
  // An add-on ("Waffle Cone Add-On", "Extra Cheese") is not the dish.
  if (ADD_ON_RE.test(d.name)) return false;
  if (ask.nameWord && !new RegExp(`\\b${ask.nameWord}\\b`, "i").test(d.name)) return false;
  if (ask.styles?.length) {
    const st = d.style;
    if (st ? !ask.styles.includes(st) : !ask.styles.some((s) => new RegExp(`\\b${s.replace(/_/g, "[ -]?")}\\b`, "i").test(d.name))) return false;
  }
  if (ask.crust && (d.crust ? d.crust !== ask.crust : !new RegExp(ask.crust.replace(/_/g, "[ -]?"), "i").test(d.name))) return false;
  if (ask.size && sizeOf(d) !== ask.size) return false;
  if (ask.weightG && weightOf(d) !== ask.weightG) return false;
  return true;
}

const ADD_ON_RE = /\badd[- ]?ons?\b|\bextra (?:cheese|topping|scoop|shot)\b|\btoppings?\b/i;

/** A pizza's size: its label, else its name ("Medium") or what it feeds, else regular. */
export function sizeOf(d: Dish): DishSize {
  if (d.size) return d.size;
  // Unlabelled: what it feeds decides (a "10 inch" that serves 1 is a one-person pizza).
  if (/\blarge\b/i.test(d.name) || d.serves >= 3) return "large";
  if (/\bmedium\b/i.test(d.name) || d.serves === 2) return "medium";
  return "regular";
}

/** A cake's weight in grams: its label, else from its name ("(500 g)", "(1 kg)"). */
export function weightOf(d: Dish): number | undefined {
  if (d.weightG) return d.weightG;
  const m = d.name.match(/\((\d+(?:\.\d+)?) ?(kg|g)\)/i);
  if (!m) return undefined;
  return m[2]!.toLowerCase() === "kg" ? Math.round(Number(m[1]) * 1000) : Number(m[1]);
}

/** How many people a whole cake of this weight feeds (Sam: about 0.5 kg for 4-6, 1 kg for 8-12). */
export function cakeFeeds(weightG: number | undefined, serves: number): { lo: number; hi: number } {
  if (!weightG) return { lo: serves, hi: serves };
  if (weightG >= 2000) return { lo: 16, hi: 24 };
  if (weightG >= 1000) return { lo: 8, hi: 12 };
  if (weightG >= 500) return { lo: 4, hi: 6 };
  if (weightG >= 400) return { lo: 3, hi: 5 };
  if (weightG >= 240) return { lo: 2, hi: 3 };
  return { lo: 1, hi: 1 };
}

/** Plain words for a cake's size: "half kg", "1 kg". */
export function weightWords(w: number): string {
  return w === 500 ? "half kg" : w === 250 ? "quarter kg" : w % 1000 === 0 ? `${w / 1000} kg` : `${w} g`;
}

/**
 * How many of this dish for `people`, or 0 when it is the wrong size for them.
 * Cakes: one whole cake that feeds the table (never one per head). Pizza: N/2 mediums or N/3 larges.
 * Everything else: enough servings by `serves`.
 */
export function qtyFor(d: Dish, people: number, ask: KindAsk | undefined): number {
  const k = kindOf(d);
  if (k === "cake" || k === "cheesecake") {
    const w = weightOf(d);
    const f = cakeFeeds(w, d.serves);
    if (ask?.weightG) return 1;
    if (ask?.whole && (w ?? 0) < 400 && f.hi < Math.max(people, 4)) return 0;
    if (people <= 1 && !ask?.whole) return f.hi <= 2 ? 1 : 0;
    // The smallest whole cake that feeds everyone: a 1 kg cake is wrong for 4, a half kg is wrong for 10.
    if (f.hi < people) return people > 24 && (w ?? 0) >= 2000 ? Math.ceil(people / 24) : 0;
    if (f.lo > Math.max(people, ask?.whole ? 4 : people) + 2) return 0;
    return 1;
  }
  if (k === "pizza") {
    const s = sizeOf(d);
    const per = s === "large" ? 3 : s === "medium" ? 2 : 1;
    if (ask?.size) return Math.max(1, Math.ceil(people / per));
    if (people <= 1) return s === "regular" ? 1 : 0;
    if (people === 2) return s === "medium" ? 1 : s === "regular" ? 2 : 0;
    return s === "regular" ? 0 : Math.ceil(people / per);
  }
  return Math.max(1, Math.ceil(people / Math.max(1, d.serves)));
}

/** A word that spans kinds: one short question, with chips that carry real counts. */
export const AMBIGUOUS: Record<string, DishKind[]> = {
  chocolate: ["cake", "ice_cream", "pastry", "brownie", "shake", "sundae", "gelato"],
  choco: ["cake", "ice_cream", "pastry", "brownie", "shake", "sundae", "gelato"],
  cheese: ["pizza", "cheesecake"],
  butterscotch: ["cake", "ice_cream", "pastry", "shake"],
  vanilla: ["cake", "ice_cream", "pastry", "shake"],
  strawberry: ["cake", "ice_cream", "pastry", "shake", "cheesecake"],
  "red velvet": ["cake", "pastry", "cheesecake"],
  "black forest": ["cake", "pastry"],
  oreo: ["cake", "ice_cream", "shake", "cheesecake"],
  nutella: ["cake", "pastry", "waffle", "shake"],
};

export const KIND_LABEL: Record<string, string> = {
  cake: "Cake", ice_cream: "Ice cream", pastry: "Pastry", brownie: "Brownie", shake: "Shake", sundae: "Sundae", gelato: "Gelato",
  pizza: "Pizza", cheesecake: "Cheesecake", waffle: "Waffle", kulfi: "Kulfi", sorbet: "Sorbet", momos: "Momos", dosa: "Dosa",
  noodles: "Noodles", fried_rice: "Fried rice", manchurian: "Manchurian", chinese_other: "Chinese mains", salad: "Salad",
  uttapam: "Uttapam", dumpling: "Dumplings", burger: "Burger", biryani: "Biryani",
};

/** The ambiguous word in a bare ask ("chocolate", "something cheesy"), when no kind word came with it. */
export function ambiguousWord(raw: string): string | undefined {
  const t = plain(raw);
  if (readKinds(raw)) return undefined;
  const words = t.replace(/\b(?:i|want|would|like|some|something|anything|a|an|the|please|show|me|get|give|have|craving|for|any|with|order|need|feel|feeling|kuch|chahiye|dikhao|do|lao|mangao)\b/g, " ").replace(/\s+/g, " ").trim();
  for (const w of Object.keys(AMBIGUOUS).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`^${w}(?:y)?$`);
    if (re.test(words) || (w === "cheese" && /^cheesy$/.test(words))) return w;
  }
  return undefined;
}

/** Feature check: the service filters by kind itself (round 22 real service and the eval fake). */
export function serviceHasKinds(tools: GuardedTools): boolean {
  return tools.hasCountMenu();
}

/** The searchMenu filters for a kind ask (the service honours them when it can; callers re-check with kindMatches). */
export function kindQuery(ask: KindAsk): Pick<MenuSearchQuery, "kinds" | "crust" | "size" | "style"> {
  return {
    kinds: ask.kinds,
    ...(ask.crust ? { crust: ask.crust } : {}),
    ...(ask.size ? { size: ask.size } : {}),
    ...(ask.styles?.length === 1 ? { style: ask.styles[0] } : {}),
  };
}
