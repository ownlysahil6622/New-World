// Round 37 (decision 0033): what a customer calls a dish, a cuisine or a category, and how the menu data shows it.
// Code only, no model. Moved from round 36 (r36.ts FOODS36) and extended with cuisines and sub-dishes.
import type { Course, Dish, DishKind, MadeFrom } from "@newworld/orders/types";

export interface Food {
  key: string;
  /** The customer's words (English, Hinglish, common misspellings). */
  said: RegExp;
  /** The dish kinds in the data that are this food. */
  kinds?: DishKind[];
  /** Words in a dish's name that make it this food (a combo "Masala Dosa + Vada" is a dosa). */
  name?: RegExp;
  /** The name must say it AND the kind must be one of kinds ("Pav Bhaji" the plate, never a Pav Bhaji Dosa). */
  strict?: boolean;
  /** An ingredient food ("paneer"): the dish is made from it, or its name says it. */
  ing?: MadeFrom;
  /** A course food ("desserts"). */
  courses?: Course[];
  /** Said in a sentence: "thali" / "thalis". */
  en: string;
  plural: string;
  /** Chip label. */
  label: string;
}

const F = (key: string, said: string, o: Partial<Food> & { en?: string; plural?: string; label?: string }): Food => {
  const en = o.en ?? key;
  const plural = o.plural ?? `${en}s`;
  return { key, said: new RegExp(`\\b(?:${said})\\b`), en, plural, label: o.label ?? `${plural.charAt(0).toUpperCase()}${plural.slice(1)}`, ...o };
};
const N = (w: string) => new RegExp(`\\b(?:${w})\\b`, "i");

/** Longest words first, so "fried rice" is read before "rice" and "ice cream" before "cream". */
export const FOODS: Food[] = [
  F("fried_rice", "fried rice|fryd rice", { kinds: ["fried_rice"], name: N("fried rice"), en: "fried rice", plural: "fried rice", label: "Fried rice" }),
  F("fried_chicken", "fried chicken", { kinds: ["fried_chicken"], name: N("fried chicken"), en: "fried chicken", plural: "fried chicken", label: "Fried chicken" }),
  F("ice_cream", "ice ?creams?", { kinds: ["ice_cream"], name: N("ice ?creams?"), en: "ice cream", plural: "ice creams", label: "Ice cream" }),
  F("hot_dog", "hot ?dogs?", { kinds: ["hot_dog"], name: N("hot ?dogs?"), en: "hot dog", label: "Hot dogs" }),
  F("thali", "thalis?|thaali|sadya|bhojan|full meals|mini meals|south indian meals|meals", { kinds: ["thali"], name: N("thalis?|meals|sadya|oota|bhojan|bhoj"), en: "thali", label: "Thali" }),
  F("biryani", "biri?yanis?|biriyani", { kinds: ["biryani"], name: N("biri?yanis?"), en: "biryani", plural: "biryanis", label: "Biryani" }),
  F("dosa", "doss?as?|dosai|dose", { kinds: ["dosa"], name: N("dosas?|dose|dosai"), en: "dosa", label: "Dosa" }),
  F("idli", "idl[iy]s?", { kinds: ["idli"], name: N("idl[iy]s?"), en: "idli", plural: "idlis", label: "Idli" }),
  F("uttapam", "uttapams?|uthappams?|uttappams?", { kinds: ["uttapam"], name: N("utt?h?app?ams?"), en: "uttapam", label: "Uttapam" }),
  F("vada", "vadas?|wadas?", { kinds: ["vada"], name: N("vadas?|wadas?"), en: "vada", label: "Vada" }),
  F("pizza", "pizz?as?|piza", { kinds: ["pizza"], name: N("pizzas?"), en: "pizza", plural: "pizzas", label: "Pizza" }),
  F("burger", "burgr?e?r?s?", { kinds: ["burger"], name: N("burgers?"), en: "burger", label: "Burgers" }),
  F("noodles", "noodl?e?l?s?|noodels|chow ?mein|hakka", { kinds: ["noodles"], name: N("noodles?|chow ?mein|hakka"), en: "noodles", plural: "noodles", label: "Noodles" }),
  F("momos", "momos?", { kinds: ["momos"], name: N("momos?"), en: "momos", plural: "momos", label: "Momos" }),
  F("dumpling", "dumplings?", { kinds: ["dumpling"], name: N("dumplings?"), en: "dumpling", label: "Dumplings" }),
  // Ravioli and mac count as pasta (Steve).
  F("pasta", "pastaa?|penne|spaghetti|fusilli|macaroni|ravioli|mac and cheese|mac n cheese|mac", { kinds: ["pasta"], name: N("pasta|penne|spaghetti|fusilli|macaroni|ravioli|mac"), en: "pasta", plural: "pasta", label: "Pasta" }),
  F("sandwich", "sandwi?t?ch(?:es)?", { kinds: ["sandwich"], name: N("sandwich(?:es)?"), en: "sandwich", plural: "sandwiches", label: "Sandwiches" }),
  F("kebab", "kebabs?|kababs?|kabab|seekh", { kinds: ["kebab"], name: N("kebabs?|kababs?|seekh"), en: "kebab", label: "Kebabs" }),
  F("roll", "rolls?|wraps?|kathi rolls?|frankies?", { kinds: ["roll"], name: N("rolls?|wraps?|kathi|frankies?"), en: "roll", label: "Rolls" }),
  F("curry", "curry|curries", { kinds: ["curry"], name: N("curry|curries"), en: "curry", plural: "curries", label: "Curries" }),
  F("bowl", "rice bowls?|bowls?", { kinds: ["bowl"], name: N("bowls?"), en: "bowl", label: "Bowls" }),
  F("salad", "sala+ds?", { kinds: ["salad"], name: N("salads?"), en: "salad", label: "Salads" }),
  F("cold_drink", "thanda|thandi|cold drinks?|something cold|something to drink|a drink|drinks?|chilled|beverages?|peena|peene", { courses: ["drink"], en: "cold drink", label: "Cold drinks" }),
  F("soup", "soups?|garam|something warm", { kinds: ["soup"], name: N("soups?"), en: "soup", label: "Soups" }),
  F("pav_bhaji", "pa+v ?bha+ji|paw ?bhaji", { kinds: ["chaat", "combo"], strict: true, name: N("pa+v ?bha+ji"), en: "pav bhaji", plural: "pav bhaji", label: "Pav bhaji" }),
  // Named chaat is the dish asked for; a puri or bhel is chaat by its kind (fit ranks the named ones first).
  F("chaat", "chaat|chaats", { kinds: ["chaat"], name: N("chaat"), en: "chaat", plural: "chaat", label: "Chaat" }),
  F("combo", "combos?|meal combos?", { kinds: ["combo"], name: N("combos?"), en: "combo", label: "Combos" }),
  F("dal", "dal|daal|dhal", { kinds: ["dal"], name: N("dal|daal|dhal"), en: "dal", plural: "dals", label: "Dal" }),
  F("manchurian", "manchurian", { kinds: ["manchurian"], name: N("manchurian"), en: "manchurian", plural: "manchurian", label: "Manchurian" }),
  F("cake", "cakes?", { kinds: ["cake"], name: N("cakes?"), en: "cake", label: "Cakes" }),
  F("pastry", "pastr(?:y|ies)", { kinds: ["pastry"], name: N("pastr(?:y|ies)"), en: "pastry", plural: "pastries", label: "Pastries" }),
  F("brownie", "brown(?:ie|y)s?", { kinds: ["brownie"], name: N("brownies?"), en: "brownie", label: "Brownies" }),
  F("waffle", "waff?el?s?", { kinds: ["waffle"], name: N("waffles?"), en: "waffle", label: "Waffles" }),
  F("shake", "milk ?shakes?|shakes?", { kinds: ["shake"], name: N("shakes?"), en: "shake", label: "Shakes" }),
  F("kulfi", "kulfis?", { kinds: ["kulfi"], name: N("kulfis?"), en: "kulfi", label: "Kulfi" }),
  F("dessert", "desserts?|sweets?|meetha|something sweet|(?<!\\bmy )(?<!\\bmy little )treats?(?! (?:for|on me|you|u)\\b)", { courses: ["dessert"], en: "dessert", label: "Desserts" }),
  F("paneer", "paneer|panner|paner|panir", { ing: "paneer", name: N("paneer"), en: "paneer", plural: "paneer dishes", label: "Paneer" }),
  F("chicken", "chicken|murgh|murga", { ing: "chicken", name: N("chicken|murgh"), en: "chicken", plural: "chicken dishes", label: "Chicken" }),
  F("mutton", "mutton|gosht", { ing: "mutton", name: N("mutton|gosht|lamb"), en: "mutton", plural: "mutton dishes", label: "Mutton" }),
  F("fish", "fish|machli|machhi", { ing: "fish", name: N("fish"), en: "fish", plural: "fish dishes", label: "Fish" }),
];
const BY_KEY = new Map(FOODS.map((f) => [f.key, f] as const));
export const food = (key: string | undefined): Food | undefined => (key ? BY_KEY.get(key) : undefined);
export const INGREDIENT_KEYS = new Set(["paneer", "chicken", "mutton", "fish"]);

const LOOSE_KINDS = new Set<string>(["other"]);
export const SIDE_COURSES = new Set<string>(["drink", "side", "bread", "dessert"]);

/** The dish is this food, by its data: its kind, a set led by it, or what it is made from. */
export function isFood(d: Dish, f: Food): boolean {
  if (f.kinds?.length) {
    if (f.strict) return !!d.kind && f.kinds.includes(d.kind) && !!f.name && f.name.test(d.name);
    if (d.kind && f.kinds.includes(d.kind)) return true;
    if (!f.name) return false;
    if (!d.kind || LOOSE_KINDS.has(d.kind)) return f.name.test(d.name);
    return d.kind === "combo" && / \+ /.test(d.name) && f.name.test(d.name.split(/ \+ /)[0]!);
  }
  if (f.ing) return (d.madeFrom ?? []).includes(f.ing) || (!!f.name && f.name.test(d.name));
  if (f.courses) return f.courses.includes(d.course);
  return false;
}

// ---------------------------------------------------------------------------
// Cuisines (a kitchen that cooks it, a dish kind of it, a meal course)
// ---------------------------------------------------------------------------

export interface Cuisine { key: string; said: RegExp; label: string; tags: string[]; kinds: DishKind[] }
export const CUISINES: Cuisine[] = [
  { key: "north_indian", said: /\b(?:north indian|punjabi|mughlai|north indian food)\b/, label: "North Indian", tags: ["north indian", "punjabi", "mughlai", "awadhi", "lucknowi", "amritsari", "kashmiri"], kinds: ["curry", "dal", "kebab", "biryani", "thali", "combo", "rice", "dry_fry", "roll", "other", "chaat", "snack", "bowl"] as DishKind[] },
  { key: "south_indian", said: /\b(?:south indian|udupi|chettinad|kerala food|andhra food)\b/, label: "South Indian", tags: ["south indian", "udupi", "tamil", "chettinad", "kerala", "andhra", "karnataka", "mangalorean", "tiffin", "dosa", "meals", "military hotel", "davangere"], kinds: ["dosa", "idli", "vada", "uttapam", "thali", "combo", "rice", "curry", "biryani", "dry_fry", "other", "snack"] as DishKind[] },
  { key: "chinese", said: /\b(?:chinese|indo chinese|indo-chinese|chinese food)\b/, label: "Chinese", tags: ["chinese", "indo-chinese"], kinds: ["noodles", "fried_rice", "chinese_other", "manchurian", "momos", "dry_fry", "soup", "combo", "bowl", "dumpling"] as DishKind[] },
  { key: "italian", said: /\b(?:italian|italian food)\b/, label: "Italian", tags: ["italian", "pasta", "pizza"], kinds: ["pizza", "pasta", "other", "bowl"] as DishKind[] },
];
const CUISINE_BY_KEY = new Map(CUISINES.map((c) => [c.key, c] as const));
export const cuisine = (key: string | undefined): Cuisine | undefined => (key ? CUISINE_BY_KEY.get(key) : undefined);

/** The dish is of this cuisine: its kitchen cooks it, its kind belongs to it, and it is a meal on its own. */
export function isCuisine(d: Dish, kitchenTags: readonly string[], c: Cuisine): boolean {
  if (SIDE_COURSES.has(d.course)) return false;
  if (!kitchenTags.some((t) => c.tags.includes(t))) return false;
  // A menu without dish kinds (older catalogues): the kitchen's own cuisine tag decides.
  return d.kind ? c.kinds.includes(d.kind) : true;
}

/** A food or a cuisine key: the thing a category chip or an exclusion names. */
export function labelOf(key: string): string {
  return cuisine(key)?.label ?? food(key)?.label ?? key;
}
/** "thalis", "North Indian dishes": the subject in a sentence. */
export function pluralOf(key: string): string {
  const c = cuisine(key);
  if (c) return `${c.label} dishes`;
  return food(key)?.plural ?? key;
}
export function enOf(key: string): string {
  return cuisine(key)?.label ?? food(key)?.en ?? key;
}

/** Is this dish excluded by a food or cuisine key? */
// A cuisine ruled out ("bored of chinese") also rules out its signature kinds from any kitchen: fried rice from a
// Tibetan kitchen is still Chinese food to the customer. (Kinds shared with other cuisines are not here.)
const SIGNATURE: Record<string, readonly string[]> = {
  chinese: ["noodles", "fried_rice", "chinese_other", "manchurian"],
  south_indian: ["dosa", "idli", "uttapam"],
  italian: ["pizza", "pasta"],
};
export function excludedBy(d: Dish, kitchenTags: readonly string[], keys: readonly string[]): string | undefined {
  for (const k of keys) {
    const c = cuisine(k);
    const f = food(k);
    if (c ? isCuisine(d, kitchenTags, c) : f ? isFood(d, f) : false) return k;
    if (c && d.kind && SIGNATURE[k]?.includes(d.kind) && !SIDE_COURSES.has(d.course)) return k;
    // Ruled out means anywhere in the dish: a box or combo that holds it ("Schezwan Chicken with … Noodles Box").
    if (f?.name && f.name.test(d.name)) return k;
  }
  return undefined;
}

// Fasting food (vrat, upvas, Navratri): proper vrat dishes (sabudana, kuttu, singhara, sama rice, rajgira, makhana), or
// a veg dish that suits a fast: Jain (no onion or garlic), no gluten, no grains or lentils, and food (not a drink).
const VRAT_RE = /sabudana|sago|kuttu|buckwheat|singhara|water chestnut|sama rice|samak|samvat|barnyard millet|rajgira|amaranth|vrat|upvas|farali|falahari|makhana/i;
const NOT_VRAT_RE =
  /\b(?:rice|dosa|idli|idly|roti|rotli|naan|kulcha|paratha|wheat|atta|maida|rava|sooji|semolina|poha|upma|oats|dal|lentil|moong|toor|chana|gram|besan|rajma|chole|corn|bread|pav|puri|pasta|penne|noodles?|quinoa|baati|thali|sprouts?|onion|garlic|pulao|pulav|biryani|papad|khichdi|sev|bhujia|khakhra|dhokla|khaman)\b/i;
export function vratProper(d: Dish): boolean {
  return d.diet === "veg" && VRAT_RE.test(`${d.name} ${d.tags.join(" ")}`);
}
export function fastOk(d: Dish): boolean {
  if (d.diet !== "veg") return false;
  if (VRAT_RE.test(`${d.name} ${d.tags.join(" ")}`)) return true;
  const jain = d.jain === true || d.tags.includes("jain") || /\bjain\b/i.test(d.name);
  return d.course !== "drink" && jain && !d.allergens.includes("gluten") && !NOT_VRAT_RE.test(`${d.name} ${d.description ?? ""}`);
}
