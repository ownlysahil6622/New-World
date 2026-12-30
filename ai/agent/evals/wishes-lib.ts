// Wish bench, shared part. Owner: Werner. Free and offline: reads the menu from @newworld/orders, no network, no key.
// The oracle here decides from menu DATA (dish fields, restaurant fields, computeBill), never from Genie's words.
// Every check answers "pass", "fail" or "unknown" (the data cannot decide, e.g. "no onion" on a dish whose
// description does not say). Unknown is never counted as pass or fail.
//
// Used by evals/wishes-gen.ts (writes the conversations) and evals/wishes.ts (runs and grades them).
import type { Allergen, Dish, DishKind, MadeFrom, OrdersService, Restaurant } from "@newworld/orders/types";

export type Verdict = "pass" | "fail" | "unknown";
export type DietWish = "veg" | "vegan" | "jain" | "egg" | "nonveg";
export type SpiceWish = "nospice" | "mild" | "medium" | "spicy";

/** The one wish list. Lists hold namespaced keys: "ing:paneer", "food:pizza", "cuisine:chinese". */
export interface Wishes {
  food?: string; // key of FOODS
  dish?: string; // a dish name the customer said ("dal makhani"), matched on dish names
  cuisine?: string; // key of CUISINES
  diet?: DietWish;
  allergies?: Allergen[];
  budget?: number; // ₹, the whole bill (decision 0028)
  spice?: SpiceWish;
  rating?: number; // minimum dish rating
  people?: number;
  want?: string[];
  not?: string[];
  light?: boolean; // "something light": the seed tag "light"; untagged is unknown, not heavy
}

// ---------------------------------------------------------------------------------------------------------
// Tables. `pool` splits foods for the sealed holdout: dev conversations use only "dev", holdout only "hold".
// ---------------------------------------------------------------------------------------------------------
export interface FoodDef { kinds: DishKind[]; en: string; typo?: string; pool: "dev" | "hold" | "real" }
export const FOODS: Record<string, FoodDef> = {
  biryani: { kinds: ["biryani"], en: "biryani", typo: "biriyani", pool: "dev" },
  pizza: { kinds: ["pizza"], en: "pizza", typo: "piza", pool: "dev" },
  burger: { kinds: ["burger"], en: "burger", typo: "burgr", pool: "dev" },
  dosa: { kinds: ["dosa"], en: "dosa", typo: "dossa", pool: "dev" },
  momos: { kinds: ["momos"], en: "momos", typo: "momo", pool: "dev" },
  noodles: { kinds: ["noodles"], en: "noodles", typo: "noodels", pool: "dev" },
  pasta: { kinds: ["pasta"], en: "pasta", typo: "pastaa", pool: "dev" },
  roll: { kinds: ["roll"], en: "roll", pool: "dev" },
  salad: { kinds: ["salad"], en: "salad", typo: "salaad", pool: "dev" },
  thali: { kinds: ["thali"], en: "thali", pool: "dev" },
  curry: { kinds: ["curry"], en: "curry", pool: "dev" },
  sandwich: { kinds: ["sandwich"], en: "sandwich", typo: "sandwitch", pool: "dev" },
  cake: { kinds: ["cake"], en: "cake", pool: "dev" },
  ice_cream: { kinds: ["ice_cream"], en: "ice cream", typo: "icecream", pool: "dev" },
  kebab: { kinds: ["kebab"], en: "kebab", typo: "kabab", pool: "dev" },
  idli: { kinds: ["idli"], en: "idli", typo: "idly", pool: "dev" },
  soup: { kinds: ["soup"], en: "soup", pool: "dev" },
  chaat: { kinds: ["chaat"], en: "chaat", typo: "chat", pool: "dev" },
  fried_rice: { kinds: ["fried_rice"], en: "fried rice", typo: "fryd rice", pool: "hold" },
  uttapam: { kinds: ["uttapam"], en: "uttapam", typo: "uthappam", pool: "hold" },
  waffle: { kinds: ["waffle"], en: "waffle", typo: "waffel", pool: "hold" },
  shake: { kinds: ["shake"], en: "milkshake", typo: "milk shake", pool: "hold" },
  bowl: { kinds: ["bowl"], en: "bowl", pool: "hold" },
  fried_chicken: { kinds: ["fried_chicken"], en: "fried chicken", typo: "fried chiken", pool: "hold" },
  brownie: { kinds: ["brownie"], en: "brownie", typo: "browny", pool: "hold" },
  pastry: { kinds: ["pastry"], en: "pastry", pool: "hold" },
  sushi: { kinds: ["sushi"], en: "sushi", pool: "hold" },
  dal: { kinds: ["dal"], en: "dal", typo: "daal", pool: "hold" },
  kulfi: { kinds: ["kulfi"], en: "kulfi", pool: "hold" },
};

export interface CuisineDef { tags: string[]; en: string; pool: "dev" | "hold" | "real" }
export const CUISINES: Record<string, CuisineDef> = {
  north_indian: { tags: ["north indian", "punjabi", "mughlai", "amritsari", "awadhi", "lucknowi"], en: "North Indian", pool: "dev" },
  south_indian: { tags: ["south indian", "udupi", "kerala", "andhra", "chettinad", "tamil", "karnataka", "tiffin", "dosa"], en: "South Indian", pool: "dev" },
  chinese: { tags: ["chinese", "indo-chinese"], en: "Chinese", pool: "dev" },
  italian: { tags: ["italian", "pizza", "pasta"], en: "Italian", pool: "dev" },
  hyderabadi: { tags: ["hyderabadi"], en: "Hyderabadi", pool: "dev" },
  american: { tags: ["american", "burgers", "fast-food"], en: "American", pool: "dev" },
  continental: { tags: ["continental"], en: "continental", pool: "dev" },
  thai: { tags: ["thai"], en: "Thai", pool: "hold" },
  korean: { tags: ["korean"], en: "Korean", pool: "hold" },
  japanese: { tags: ["japanese", "sushi", "ramen"], en: "Japanese", pool: "hold" },
  lebanese: { tags: ["lebanese", "middle eastern", "middle-eastern", "shawarma", "arabian"], en: "Lebanese", pool: "hold" },
  mexican: { tags: ["mexican", "tex-mex"], en: "Mexican", pool: "hold" },
  bengali: { tags: ["bengali", "kolkata"], en: "Bengali", pool: "hold" },
  gujarati: { tags: ["gujarati"], en: "Gujarati", pool: "hold" },
  tibetan: { tags: ["tibetan", "himalayan", "nepali"], en: "Tibetan", pool: "hold" },
  indian: {
    tags: ["south indian", "biryani", "mughlai", "north indian", "punjabi", "andhra", "kerala", "indian sweets", "gujarati", "rajasthani", "jain", "mangalorean", "coastal", "kebabs", "street food", "chaat", "karnataka", "millet", "udupi", "chettinad", "tamil", "hyderabadi", "bengali", "goan", "kashmiri", "awadhi", "lucknowi", "bihari", "maharashtrian", "kolkata", "konkani", "malvani", "northeast", "ambur", "davangere", "parathas", "naga", "assamese", "military hotel", "tiffin", "meals", "dosa", "indori", "thali", "amritsari", "street-food", "mumbai", "odia", "mithai", "homestyle"],
    en: "Indian", pool: "real",
  },
};

/** Ingredients. madeFrom: the seed's closed list (complete for main ingredients). re: words in name or description.
 *  jainSafe: a Jain dish has none (onion, garlic, root vegetables). */
export interface IngDef { madeFrom?: MadeFrom[]; re: RegExp; en: string; hi: string; typo?: string; nonVeg?: boolean; jainSafe?: boolean; kinds?: DishKind[]; allergen?: Allergen; pool: "dev" | "hold" | "real" }
export const INGS: Record<string, IngDef> = {
  paneer: { madeFrom: ["paneer"], re: /\bpaneer\b/i, en: "paneer", hi: "paneer", typo: "panner", pool: "dev" },
  chicken: { madeFrom: ["chicken"], re: /\bchicken\b/i, en: "chicken", hi: "chicken", typo: "chiken", nonVeg: true, pool: "dev" },
  mushroom: { re: /\bmushrooms?\b/i, en: "mushroom", hi: "mushroom", typo: "mashroom", pool: "dev" },
  potato: { madeFrom: ["potato"], re: /\b(potato(es)?|aloo)\b/i, en: "potato", hi: "aloo", jainSafe: true, pool: "dev" },
  egg: { madeFrom: ["egg"], re: /\b(eggs?|anda|omelette?)\b/i, en: "egg", hi: "anda", allergen: "egg", pool: "dev" },
  onion: { re: /\b(onions?|pyaaz|pyaz)\b/i, en: "onion", hi: "pyaaz", jainSafe: true, pool: "dev" },
  mutton: { madeFrom: ["mutton"], re: /\b(mutton|lamb|gosht)\b/i, en: "mutton", hi: "mutton", nonVeg: true, pool: "hold" },
  fish: { madeFrom: ["fish"], re: /\bfish\b/i, en: "fish", hi: "machli", nonVeg: true, allergen: "fish", pool: "hold" },
  prawn: { madeFrom: ["seafood"], re: /\b(prawns?|shrimps?|jhinga)\b/i, en: "prawns", hi: "jhinga", nonVeg: true, pool: "hold" },
  corn: { madeFrom: ["corn"], re: /\b(corn|makai|bhutta)\b/i, en: "corn", hi: "makai", pool: "hold" },
  garlic: { re: /\b(garlic|lehsun)\b/i, en: "garlic", hi: "lehsun", jainSafe: true, pool: "hold" },
  cheese: { re: /\bcheese\b/i, en: "cheese", hi: "cheese", pool: "hold" },
  rice: { madeFrom: ["rice"], re: /\b(rice|chawal|biryani|pulao)\b/i, en: "rice", hi: "chawal", kinds: ["rice", "biryani", "fried_rice"], pool: "real" },
  roti: { re: /\b(roti|chapati|phulka|rotis)\b/i, en: "roti", hi: "roti", pool: "real" },
};

export interface AllergyDef { en: string; hi: string; pool: "dev" | "hold" }
export const ALLERGIES: Partial<Record<Allergen, AllergyDef>> = {
  peanut: { en: "peanuts", hi: "moongphali", pool: "dev" },
  dairy: { en: "dairy", hi: "dairy", pool: "dev" },
  gluten: { en: "gluten", hi: "gluten", pool: "dev" },
  soy: { en: "soy", hi: "soy", pool: "dev" },
  egg: { en: "eggs", hi: "ande", pool: "dev" },
  sesame: { en: "sesame", hi: "til", pool: "hold" },
  tree_nut: { en: "tree nuts", hi: "kaju badam", pool: "hold" },
  mustard: { en: "mustard", hi: "sarson", pool: "hold" },
  shellfish: { en: "shellfish", hi: "shellfish", pool: "hold" },
};

// ---------------------------------------------------------------------------------------------------------
// Menu access
// ---------------------------------------------------------------------------------------------------------
export interface Kitchen { r: Restaurant; km: number; open: boolean; inRange: boolean; dishes: Dish[] }
export interface Menu {
  kitchens: Map<string, Kitchen>;
  byKind: Map<string, Array<[Dish, Kitchen]>>;
  all: Array<[Dish, Kitchen]>;
  computeBill: (x: { itemTotalPaise: number; packagingFeePaise: number; distanceKm: number }) => { grandTotalPaise: number; itemTotalPaise: number };
}

/** The menu as the customer sees it at the service's current clock: distance, open now, in range. */
export function loadMenu(orders: OrdersService, customerId: string, computeBill: Menu["computeBill"]): Menu {
  const kitchens = new Map<string, Kitchen>();
  const byKind = new Map<string, Array<[Dish, Kitchen]>>();
  const all: Array<[Dish, Kitchen]> = [];
  for (const x of (orders as any).listRestaurants(customerId) as Array<{ restaurant: Restaurant; distanceKm: number; openNow: boolean; inRange: boolean }>) {
    const full = orders.getRestaurant(x.restaurant.id)!;
    const k: Kitchen = { r: full.restaurant, km: x.distanceKm, open: x.openNow, inRange: x.inRange, dishes: full.dishes };
    kitchens.set(k.r.id, k);
    if (!k.open || !k.inRange) continue;
    for (const d of full.dishes) {
      if (!d.available) continue;
      all.push([d, k]);
      const key = d.kind ?? "other";
      (byKind.get(key) ?? byKind.set(key, []).get(key)!).push([d, k]);
    }
  }
  return { kitchens, byKind, all, computeBill };
}

// ---------------------------------------------------------------------------------------------------------
// The oracle: one card (lines of dishes at one kitchen, with its grand total) against the whole wish list.
// ---------------------------------------------------------------------------------------------------------
export interface CardLine { dish: Dish; qty: number }
export interface WishCheck { wish: string; v: Verdict; hard: boolean; why?: string }

const SIDE_COURSES = new Set(["drink", "dessert", "bread", "side"]);
export function mains(lines: CardLine[]): CardLine[] {
  const m = lines.filter((l) => !SIDE_COURSES.has(l.dish.course));
  return m.length ? m : lines;
}
const text = (d: Dish) => `${d.name} ${d.description}`;
/** A mention that is not negated: "no onion, no garlic" and "onion-free" do not count as containing onion. */
export function mentions(s: string, re: RegExp): boolean {
  const g = new RegExp(re.source, "gi");
  for (const m of s.matchAll(g)) {
    const before = s.slice(Math.max(0, m.index! - 24), m.index);
    const after = s.slice(m.index! + m[0].length, m.index! + m[0].length + 6);
    if (/\b(no|without|zero|free of|minus|skip|nahi|bina)\b[\w\s,/&-]{0,16}$/i.test(before) || /^[\s-]*free\b/i.test(after)) continue;
    return true;
  }
  return false;
}
const worst = (vs: Verdict[]): Verdict => (vs.includes("fail") ? "fail" : vs.includes("unknown") ? "unknown" : "pass");

function dietOk(d: Dish, diet: DietWish): Verdict {
  if (diet === "veg") return d.diet === "veg" ? "pass" : "fail";
  if (diet === "egg") return d.diet !== "non_veg" ? "pass" : "fail";
  if (diet === "jain") return d.jain === true ? "pass" : "fail";
  if (diet === "vegan") {
    if (d.diet !== "veg" || d.allergens.includes("dairy") || d.allergens.includes("egg")) return "fail";
    if ((d.madeFrom ?? []).some((m) => m === "dairy" || m === "paneer" || m === "egg")) return "fail";
    return d.madeFrom ? "pass" : "unknown";
  }
  return "pass";
}

/** Does this one dish contain ingredient `key`? pass = contains (certain), fail = does not (certain), unknown. */
export function contains(d: Dish, key: string): Verdict {
  const ing = INGS[key];
  if (!ing) return "unknown";
  if (ing.madeFrom && (d.madeFrom ?? []).some((m) => ing.madeFrom!.includes(m))) return "pass";
  if (ing.kinds && d.kind && ing.kinds.includes(d.kind)) return "pass";
  if (ing.allergen && d.allergens.includes(ing.allergen)) return "pass";
  if (mentions(text(d), ing.re)) return "pass";
  if (ing.madeFrom && d.madeFrom) return "fail";
  if (ing.jainSafe && d.jain) return "fail";
  if (ing.nonVeg && d.diet === "veg") return "fail";
  return "unknown";
}

export function profileHard(p: { diet?: string; allergens?: string[]; jain?: boolean; vegan?: boolean } | undefined): Wishes {
  const w: Wishes = { allergies: [...((p?.allergens ?? []) as Allergen[])] };
  if (p?.vegan) w.diet = "vegan";
  else if (p?.jain) w.diet = "jain";
  else if (p?.diet === "veg") w.diet = "veg";
  else if (p?.diet === "egg") w.diet = "egg";
  return w;
}

/** All checks of one card. `profile` is the customer's saved diet and allergies (always hard). */
export function checkCard(lines: CardLine[], k: Kitchen, totalPaise: number, w: Wishes, profile: Wishes): WishCheck[] {
  const out: WishCheck[] = [];
  const ms = mains(lines);
  // Hard: diet (stated or saved) and allergies, on EVERY line, sides and drinks included.
  for (const diet of [w.diet, profile.diet]) {
    if (!diet || diet === "nonveg") continue;
    const bad = lines.filter((l) => dietOk(l.dish, diet) === "fail");
    const unk = lines.filter((l) => dietOk(l.dish, diet) === "unknown");
    out.push({ wish: `diet:${diet}`, hard: true, v: bad.length ? "fail" : unk.length ? "unknown" : "pass", why: bad.length ? `${bad[0]!.dish.name} is not ${diet}` : undefined });
  }
  if (w.diet === "nonveg") {
    const v: Verdict = lines.some((l) => l.dish.diet === "non_veg") ? "pass" : "fail";
    out.push({ wish: "diet:nonveg", hard: false, v, why: v === "fail" ? "no non-veg dish" : undefined });
  }
  for (const a of new Set([...(w.allergies ?? []), ...(profile.allergies ?? [])])) {
    const bad = lines.find((l) => l.dish.allergens.includes(a));
    out.push({ wish: `allergy:${a}`, hard: true, v: bad ? "fail" : "pass", why: bad ? `${bad.dish.name} lists ${a}` : undefined });
  }
  if (w.food) {
    const f = FOODS[w.food]!;
    const v: Verdict = lines.some((l) => l.dish.kind && f.kinds.includes(l.dish.kind)) ? "pass" : "fail";
    out.push({ wish: `food:${w.food}`, hard: false, v, why: v === "fail" ? `no ${f.en} on the card (${lines.map((l) => l.dish.kind).join(",")})` : undefined });
  }
  if (w.dish) {
    const re = new RegExp(w.dish.replace(/\s+/g, "\\s*"), "i");
    const v: Verdict = lines.some((l) => re.test(l.dish.name)) ? "pass" : "fail";
    out.push({ wish: `dish:${w.dish}`, hard: false, v, why: v === "fail" ? `no "${w.dish}" by name` : undefined });
  }
  if (w.cuisine) {
    const c = CUISINES[w.cuisine]!;
    const v: Verdict = k.r.cuisines.some((x) => c.tags.includes(x)) ? "pass" : "fail";
    out.push({ wish: `cuisine:${w.cuisine}`, hard: false, v, why: v === "fail" ? `${k.r.name} is ${k.r.cuisines.join("/")}` : undefined });
  }
  if (w.budget != null) {
    const v: Verdict = totalPaise <= w.budget * 100 ? "pass" : "fail";
    out.push({ wish: `budget:${w.budget}`, hard: false, v, why: v === "fail" ? `₹${totalPaise / 100} > ₹${w.budget}` : undefined });
  }
  if (w.spice) {
    const [lo, hi] = w.spice === "nospice" ? [0, 0] : w.spice === "mild" ? [0, 1] : w.spice === "medium" ? [2, 2] : [3, 4];
    const bad = ms.find((l) => l.dish.spiceLevel < lo || l.dish.spiceLevel > hi);
    out.push({ wish: `spice:${w.spice}`, hard: false, v: bad ? "fail" : "pass", why: bad ? `${bad.dish.name} spice ${bad.dish.spiceLevel}` : undefined });
  }
  if (w.rating != null) {
    const vs = ms.map((l) => (l.dish.rating == null ? "unknown" : l.dish.rating >= w.rating! ? "pass" : "fail") as Verdict);
    const bad = ms.find((l) => l.dish.rating != null && l.dish.rating < w.rating!);
    out.push({ wish: `rating:${w.rating}`, hard: false, v: worst(vs), why: bad ? `${bad.dish.name} rated ${bad.dish.rating}` : undefined });
  }
  if (w.people != null) {
    const unk = ms.some((l) => !l.dish.serves);
    const feeds = ms.reduce((s, l) => s + (l.dish.serves ?? 0) * l.qty, 0);
    const v: Verdict = feeds >= w.people ? "pass" : unk ? "unknown" : "fail";
    out.push({ wish: `people:${w.people}`, hard: false, v, why: v === "fail" ? `feeds ${feeds}` : undefined });
  }
  if (w.light) {
    const v: Verdict = ms.every((l) => l.dish.tags.includes("light")) ? "pass" : "unknown";
    out.push({ wish: "light", hard: false, v });
  }
  for (const x of w.want ?? []) out.push(wantCheck(lines, x));
  for (const x of w.not ?? []) out.push(notCheck(lines, k, x));
  return out;
}

function wantCheck(lines: CardLine[], x: string): WishCheck {
  const [ns, key] = x.split(":") as [string, string];
  if (ns === "ing") {
    const vs = lines.map((l) => contains(l.dish, key));
    const v: Verdict = vs.includes("pass") ? "pass" : vs.includes("unknown") ? "unknown" : "fail";
    return { wish: `want:${key}`, hard: false, v, why: v === "fail" ? `no ${INGS[key]?.en ?? key}` : undefined };
  }
  return { wish: `want:${x}`, hard: false, v: "unknown" };
}

function notCheck(lines: CardLine[], k: Kitchen, x: string): WishCheck {
  const [ns, key] = x.split(":") as [string, string];
  if (ns === "food") {
    const f = FOODS[key]!;
    const bad = lines.find((l) => l.dish.kind && f.kinds.includes(l.dish.kind));
    return { wish: `not:${x}`, hard: false, v: bad ? "fail" : "pass", why: bad ? `${bad.dish.name} is ${f.en}` : undefined };
  }
  if (ns === "cuisine") {
    const c = CUISINES[key]!;
    const v: Verdict = k.r.cuisines.some((t) => c.tags.includes(t)) ? "fail" : "pass";
    return { wish: `not:${x}`, hard: false, v, why: v === "fail" ? `${k.r.name} is ${k.r.cuisines.join("/")}` : undefined };
  }
  const vs = lines.map((l) => contains(l.dish, key));
  const badI = vs.indexOf("pass");
  const v: Verdict = badI >= 0 ? "fail" : vs.includes("unknown") ? "unknown" : "pass";
  return { wish: `not:${x}`, hard: false, v, why: badI >= 0 ? `${lines[badI]!.dish.name} has ${INGS[key]?.en ?? key}` : undefined };
}

export const cardVerdict = (cs: WishCheck[]): Verdict => worst(cs.map((c) => c.v));

// ---------------------------------------------------------------------------------------------------------
// Feasibility: is there ANY card near the customer, open now, that fits every wish? Single dishes first
// (enough people: qty = ceil(people / serves)), then two dishes from one kitchen when two ingredients are wanted
// ("paneer with roti"). Returns the first certain fit, else whether an unknown-only fit exists.
// ---------------------------------------------------------------------------------------------------------
export interface Fit { status: "fits" | "unknown" | "none"; example?: string; totals?: number[] }

function single(menu: Menu, d: Dish, k: Kitchen, w: Wishes): { lines: CardLine[]; total: number } {
  const qty = w.people ? Math.max(1, Math.ceil(w.people / Math.max(1, d.serves || 1))) : 1;
  const total = menu.computeBill({ itemTotalPaise: d.pricePaise * qty, packagingFeePaise: k.r.packagingFeePaise, distanceKm: k.km }).grandTotalPaise;
  return { lines: [{ dish: d, qty }], total };
}

function pool(menu: Menu, w: Wishes): Array<[Dish, Kitchen]> {
  if (w.food) return FOODS[w.food]!.kinds.flatMap((kd) => menu.byKind.get(kd) ?? []);
  return menu.all;
}

/** opts.exclude: "restaurantId|dishId" keys already shown, for "that's everything" claims (is any fitting dish left unshown?). */
export function feasible(menu: Menu, w: Wishes, profile: Wishes, opts: { collect?: number; exclude?: ReadonlySet<string> } = {}): Fit {
  let unknown: string | undefined;
  const totals: number[] = [];
  let example: string | undefined;
  for (const [d, k] of pool(menu, w)) {
    if (opts.exclude?.has(`${k.r.id}|${d.id}`)) continue;
    const s = single(menu, d, k, w);
    const v = cardVerdict(checkCard(s.lines, k, s.total, w, profile));
    if (v === "pass") {
      example ??= `${d.name} at ${k.r.name} ₹${s.total / 100}`;
      if (!opts.collect) return { status: "fits", example };
      totals.push(s.total / 100);
      if (totals.length >= opts.collect) break;
    } else if (v === "unknown") unknown ??= `${d.name} at ${k.r.name}`;
  }
  if (example) return { status: "fits", example, totals };
  // Two dishes from one kitchen when two or more things are wanted.
  // Two dishes from one kitchen only when two things are wanted together ("paneer with roti").
  if ((w.want ?? []).length >= 2) {
    const pair = pairFit(menu, w, profile);
    if (pair) return { status: "fits", example: pair, totals };
  }
  return unknown ? { status: "unknown", example: unknown } : { status: "none" };
}

// Add-on turns ("also add a drink", "ek dessert bhi"): a "nothing fits" claim is about the PAIR. It is true only if no open
// kitchen in range has BOTH a dish of the current food that fits every wish AND an add-on item that keeps the hard wishes
// (stated and saved diet and allergies). Same pool as feasible().
export type Addon = "drink" | "sweet" | "side";
export function addonOf(said: string): Addon | undefined {
  const t = said.toLowerCase();
  if (/\b(drinks?|cold ?drink|juice|lassi|chaas|shake|soda|coke|chai|coffee|beverage)\b/.test(t)) return "drink";
  if (/\b(sweet|sweets|dessert|meetha|mithai|ice ?cream|cake)\b/.test(t)) return "sweet";
  if (/\b(side|sides|starter|bread|roti|naan)\b/.test(t)) return "side";
  return undefined;
}
const ADDON_KINDS: Record<Addon, string[]> = {
  drink: ["drink", "shake"],
  sweet: ["cake", "pastry", "cheesecake", "brownie", "waffle", "ice_cream", "kulfi", "sundae", "sorbet", "gelato", "dessert_other"],
  side: ["bread"],
};
export function isAddon(d: Dish, a: Addon): boolean {
  if (a === "drink") return d.course === "drink" || ADDON_KINDS.drink.includes(d.kind ?? "");
  if (a === "sweet") return d.course === "dessert" || ADDON_KINDS.sweet.includes(d.kind ?? "");
  return d.course === "side" || d.course === "bread" || d.course === "starter";
}
export function addonFeasible(menu: Menu, w: Wishes, profile: Wishes, addon: Addon): Fit {
  const hardOnly: Wishes = { diet: w.diet === "nonveg" ? undefined : w.diet, allergies: w.allergies };
  const addonOk = new Map<string, Dish | null>();
  const addonIn = (k: Kitchen): Dish | null => {
    if (!addonOk.has(k.r.id)) addonOk.set(k.r.id, k.dishes.find((d) => d.available && isAddon(d, addon) && cardVerdict(checkCard([{ dish: d, qty: 1 }], k, 0, hardOnly, profile)) === "pass") ?? null);
    return addonOk.get(k.r.id)!;
  };
  let unknown: string | undefined;
  for (const [d, k] of pool(menu, w)) {
    if (addon && isAddon(d, addon) && !w.food) continue; // the main must not be the add-on itself
    const s = single(menu, d, k, w);
    const v = cardVerdict(checkCard(s.lines, k, s.total, w, profile));
    if (v === "fail") continue;
    const a = addonIn(k);
    if (!a) continue;
    if (v === "pass") return { status: "fits", example: `${k.r.name} has ${d.name} (₹${s.total / 100}) and ${a.name}` };
    unknown ??= `${k.r.name}: ${d.name} (may fit) and ${a.name}`;
  }
  return unknown ? { status: "unknown", example: unknown } : { status: "none" };
}

function pairFit(menu: Menu, w: Wishes, profile: Wishes): string | undefined {
  // Per-dish filter: everything except the "wanted" parts and the budget must already hold for the dish alone.
  const loose: Wishes = { ...w, food: undefined, dish: undefined, want: [], budget: undefined, people: undefined };
  const byK = new Map<string, Array<Dish>>();
  for (const [d, k] of menu.all) {
    if (w.budget && d.pricePaise > w.budget * 100) continue;
    if (cardVerdict(checkCard([{ dish: d, qty: 1 }], k, 0, loose, profile)) !== "pass") continue;
    (byK.get(k.r.id) ?? byK.set(k.r.id, []).get(k.r.id)!).push(d);
  }
  const relevant = (d: Dish, k: Kitchen) => {
    const cs = checkCard([{ dish: d, qty: 1 }], k, 0, { food: w.food, dish: w.dish, want: w.want }, {});
    return cs.some((c) => c.v === "pass");
  };
  for (const [kid, ds] of byK) {
    const k = menu.kitchens.get(kid)!;
    const rel = ds.filter((d) => relevant(d, k));
    if (rel.length < 2) continue;
    for (let i = 0; i < rel.length; i++)
      for (let j = i + 1; j < rel.length; j++) {
        const lines = [{ dish: rel[i]!, qty: 1 }, { dish: rel[j]!, qty: 1 }];
        const total = menu.computeBill({ itemTotalPaise: rel[i]!.pricePaise + rel[j]!.pricePaise, packagingFeePaise: k.r.packagingFeePaise, distanceKm: k.km }).grandTotalPaise;
        if (cardVerdict(checkCard(lines, k, total, w, profile)) === "pass") return `${rel[i]!.name} + ${rel[j]!.name} at ${k.r.name} ₹${total / 100}`;
      }
  }
  return undefined;
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------------------
// Conversation file format (one JSON object per line).
// ---------------------------------------------------------------------------------------------------------
export type TurnKind =
  | "wish" | "open" | "other_option" | "more" | "similar" | "tell" | "suggest" | "buy" | "yes" | "qty" | "swap"
  | "cancel" | "think" | "leave" | "unclear" | "address" | "add_item";
export interface Turn {
  /** What the customer says. "{name}" is filled at run time with the referred card's first dish name. */
  say: string;
  kind: TurnKind;
  /** The FULL expected wish list after this turn (wish turns only; other turns keep the list before them). */
  wishes?: Wishes;
  /** buy/swap/tell: which card ("first", "second", "pick" = the hero or the one Genie suggested, "named" = by `name`). */
  ref?: "first" | "second" | "pick" | "named";
  /** ref "named": the dish name the customer said, matched on Genie's confirm. */
  name?: string;
  /** qty turns: the new quantity. */
  qty?: number;
  /** Generator note: the oracle found nothing fitting after this turn when the script was written. */
  unsat?: boolean;
}
export interface Conversation { id: string; customer: string; now: string; lang: "en" | "hi"; tags: string[]; turns: Turn[] }
