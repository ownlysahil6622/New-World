// Deterministic fallback. Owner: Liang.
// Runs with no key, no network, in a few milliseconds. Same tools, same hard rules,
// same reply shape as the Claude path.
import type { AgentReply, Allergen, Course, Diet, DishHit, OptionCard, Quote, SpiceLevel, Usual } from "@newworld/orders/types";
import { GuardedTools, GuardError, formatEta, rupees } from "./guard.ts";

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export interface ParsedRequest {
  kind: "usual" | "order" | "greeting" | "pick" | "unknown";
  people?: number;
  budgetPaise?: number;
  /** Hard spice window for the main dishes. */
  spice?: { min: SpiceLevel; max: SpiceLevel; target: SpiceLevel; source: "said" | "usual" };
  diet?: Diet;
  jain?: boolean;
  light?: boolean;
  keywords: string[];
  allergens: Allergen[];
  meal?: "breakfast" | "lunch" | "dinner" | "snack" | "dessert";
  /** 1-based option index for "the first one". */
  pick?: number;
  /** Follow-up refinements of the previous request. */
  cheaper?: boolean;
  different?: boolean;
  lessSpicy?: boolean;
  moreSpicy?: boolean;
  /** Rank faster (closer) restaurants first. */
  fastest?: boolean;
}

const NUM_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  me: 1, myself: 1, couple: 2, both: 2,
};

/** Words we search for. Map spoken forms to catalogue terms. */
const KEYWORDS: Record<string, string[]> = {
  biryani: ["biryani"], dosa: ["dosa"], idli: ["idli"], pizza: ["pizza"], pasta: ["penne", "pasta"],
  paneer: ["paneer"], chicken: ["chicken"], mutton: ["mutton"], fish: ["fish", "meen", "fry"], prawn: ["prawn"],
  noodles: ["noodles"], "fried rice": ["fried rice"], chinese: ["indo-chinese", "chinese"], thai: ["thai"],
  kerala: ["kerala"], andhra: ["andhra"], "north indian": ["north indian", "punjabi"], punjabi: ["punjabi"],
  "south indian": ["south indian"], thali: ["thali"], kebab: ["kebab", "tikka"], tikka: ["tikka"],
  chaat: ["chaat", "street food"], "street food": ["street food"], dessert: ["dessert"], sweet: ["sweet"],
  coffee: ["coffee"], salad: ["salad"], bowl: ["bowl"], healthy: ["healthy", "high_protein", "light"],
  protein: ["high_protein"], breakfast: ["breakfast"], curry: ["curry"], dal: ["dal"], rajma: ["rajma"],
  chole: ["chole"], "pav bhaji": ["pav bhaji"], momos: ["momos"], burger: ["burger"], sushi: ["sushi"],
  seafood: ["seafood", "coastal"], coastal: ["coastal"], soup: ["soup"], gujarati: ["gujarati"],
  roti: ["roti"], naan: ["naan"], appam: ["appam"], pongal: ["pongal"], ice: ["ice cream"],
};

const ALLERGEN_WORDS: Array<[RegExp, Allergen[]]> = [
  [/peanuts?|groundnuts?/, ["peanut"]],
  [/tree ?nuts?|cashews?|almonds?|walnuts?|pistachios?/, ["tree_nut"]],
  [/\bnuts?\b/, ["peanut", "tree_nut"]],
  [/dairy|milk|lactose|paneer|cheese/, ["dairy"]],
  [/gluten|wheat|maida/, ["gluten"]],
  [/\beggs?\b/, ["egg"]],
  [/\bsoy(a)?\b/, ["soy"]],
  [/sesame|til\b/, ["sesame"]],
  [/mustard/, ["mustard"]],
  [/shellfish|prawns?|shrimps?|crabs?|lobsters?/, ["shellfish"]],
  [/seafood/, ["shellfish", "fish"]],
  [/\bfish\b/, ["fish"]],
];

function toNum(s: string): number | undefined {
  const n = Number(s);
  if (Number.isFinite(n)) return n;
  return NUM_WORDS[s.toLowerCase()];
}

export function parseRequest(raw: string, profileSpice: SpiceLevel): ParsedRequest {
  const text = ` ${raw.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ")} `;
  const out: ParsedRequest = { kind: "order", keywords: [], allergens: [] };

  // Option picks: "1", "the first one", "second", "option 2".
  const pick = text.match(/^\s*(?:(?:option|no\.?|number)\s*)?(1|2|first|second|the first(?: one)?|the second(?: one)?)\s*(?:one|please|pls)?\s*$/);
  if (pick) {
    out.kind = "pick";
    out.pick = /2|second/.test(pick[1]!) ? 2 : 1;
    return out;
  }

  // "the usual" (but not "the usual spice"), "same as last time", "repeat my last order".
  if (
    /\b(?:the|my) usual\b(?! spice| spicy| heat| level)/.test(text) ||
    /\bsame (?:as )?(?:last time|again|as before|order)\b/.test(text) ||
    /\b(?:repeat|reorder) (?:my |the )?(?:last|previous|usual)/.test(text) ||
    /\busual please\b/.test(text)
  ) {
    out.kind = "usual";
  }

  // Allergies: "no peanuts", "allergic to dairy", "gluten free", "without egg", "nut allergy".
  const allergyChunks = [
    ...text.matchAll(/(?:allergic to|allergy to|allergies?:?|no|without|avoid|skip|free of|can't have|cannot have)\s+([a-z ,&]+?)(?=[.,!?;]| and | but | for | under | below | please |$| \d)/g),
  ].map((m) => m[1]!);
  for (const m of text.matchAll(/([a-z]+(?: nut)?)[- ](?:free|allergy)\b/g)) allergyChunks.push(m[1]!);
  for (const chunk of allergyChunks) {
    for (const [re, as] of ALLERGEN_WORDS) if (re.test(chunk)) out.allergens.push(...as);
  }
  out.allergens = [...new Set(out.allergens)];

  // Budget: "under ₹800", "below 800", "budget 600", "₹500", "500 rupees", "800 max".
  const budget =
    text.match(/(?:under|below|within|less than|upto|up to|max(?:imum)?|budget(?: of| is)?|around|about|not more than|no more than)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]{1,6})/) ??
    text.match(/(?:₹|rs\.?\s?|inr\s?)(\d[\d,]{1,6})/) ??
    text.match(/(\d[\d,]{1,6})\s*(?:rupees|rs\b|bucks|\/-|max\b)/);
  if (budget) {
    const v = Number(budget[1]!.replace(/,/g, ""));
    if (v >= 50 && v <= 100000) out.budgetPaise = v * 100;
  }

  // People: "for two", "for 3", "2 people", "family of four", "three of us", "just me".
  const ppl =
    text.match(/\bfor (\d|one|two|three|four|five|six|seven|eight)\b(?! ?(?:rupees|rs|₹|hundred))/) ??
    text.match(/\b(\d|two|three|four|five|six|seven|eight) (?:people|persons|pax|of us|adults|friends|guests)\b/) ??
    text.match(/\bfamily of (\d|three|four|five|six)\b/) ??
    text.match(/\b(?:just )?for (me|myself)\b/) ??
    text.match(/\b(couple|both) of us\b/);
  if (ppl) out.people = toNum(ppl[1]!);
  else if (/\bfor us\b|\bfor the two of us\b|\bdate night\b/.test(text)) out.people = 2;
  if (out.people !== undefined && (out.people < 1 || out.people > 12)) out.people = undefined;

  // Spice.
  const s = profileSpice;
  const clamp = (n: number) => Math.max(0, Math.min(4, n)) as SpiceLevel;
  if (/\b(?:usual|my|normal|regular) (?:spice|spicy|heat|spice level)\b/.test(text)) {
    out.spice = { min: clamp(s - 1), max: clamp(s + 1), target: s, source: "usual" };
  } else if (/\b(?:no spice|zero spice|not spicy at all|no chilli|bland)\b/.test(text)) {
    out.spice = { min: 0, max: 0, target: 0, source: "said" };
  } else if (/\b(?:not (?:too |very |that )?spicy|non[- ]spicy|less spicy|mild|low spice|kid[- ]friendly)\b/.test(text)) {
    out.spice = { min: 0, max: 1, target: 1, source: "said" };
  } else if (/\b(?:very spicy|extra spicy|really spicy|super spicy|extra hot|very hot|fiery)\b/.test(text)) {
    out.spice = { min: 3, max: 4, target: 4, source: "said" };
  } else if (/\bmedium\b/.test(text)) {
    out.spice = { min: 1, max: 3, target: 2, source: "said" };
  } else if (/\b(?:spicy|hot|more spice|spicier)\b/.test(text)) {
    out.spice = { min: 3, max: 4, target: 3, source: "said" };
  }

  // Diet.
  if (/\bjain\b/.test(text)) {
    out.jain = true;
    out.diet = "veg";
  } else if (/\b(?:non[- ]?veg|nonveg)\b/.test(text)) {
    // asking for non-veg never loosens a veg profile; nothing to set
  } else if (/\b(?:veg|vegetarian|veggie|pure veg|veg only)\b/.test(text)) {
    out.diet = "veg";
  } else if (/\beggetarian\b/.test(text)) {
    out.diet = "egg";
  }

  if (/\b(?:light|lighter|not heavy|something healthy|healthy|low cal|low-cal)\b/.test(text)) out.light = true;

  if (/\bbreakfast\b/.test(text)) out.meal = "breakfast";
  else if (/\blunch\b/.test(text)) out.meal = "lunch";
  else if (/\bdinner|supper\b/.test(text)) out.meal = "dinner";
  else if (/\bdessert|something sweet|sweets?\b/.test(text)) out.meal = "dessert";
  else if (/\bsnack|evening bite\b/.test(text)) out.meal = "snack";

  for (const [k, terms] of Object.entries(KEYWORDS)) {
    if (k === "healthy" || k === "breakfast" || k === "dessert" || k === "sweet") continue; // handled as light/meal
    if (new RegExp(`\\b${k}(?:e?s)?\\b`).test(text) && !out.allergens.some((a) => k.includes(a))) {
      // "no paneer" is an exclusion, not a wish
      if (new RegExp(`\\b(?:no|without|avoid|not) ${k}\\b`).test(text)) continue;
      out.keywords.push(...terms);
    }
  }
  out.keywords = [...new Set(out.keywords)];

  const hasContent =
    out.kind === "usual" || out.people || out.budgetPaise || out.spice || out.diet || out.light || out.meal || out.keywords.length || out.allergens.length;
  if (!hasContent) {
    if (/^\s*(?:hi+|hello|hey|namaste|yo|hola|good (?:morning|evening|afternoon)|sup)\b/.test(text)) out.kind = "greeting";
    else if (/\b(?:hungry|food|eat|order|something|dinner|lunch|meal|craving)\b/.test(text)) out.kind = "order";
    else out.kind = "unknown";
  }
  return out;
}

/** Follow-ups ("less spicy", "veg only", "cheaper") refine the last request. */
export function mergeFollowUp(prev: ParsedRequest | undefined, next: ParsedRequest, raw: string): ParsedRequest {
  if (!prev || (next.kind !== "order" && next.kind !== "unknown")) return next;
  const t = raw.toLowerCase();
  const isRefinement =
    !next.people && !next.keywords.length && !next.meal &&
    (next.spice || next.diet || next.light || next.allergens.length || next.budgetPaise || /cheaper|less expensive|lower price|something else|other options|more options|different|another/.test(t));
  if (!isRefinement) return next;
  const merged: ParsedRequest = {
    ...prev,
    kind: "order",
    spice: next.spice ?? prev.spice,
    diet: next.diet ?? prev.diet,
    jain: next.jain ?? prev.jain,
    light: next.light ?? prev.light,
    allergens: [...new Set([...prev.allergens, ...next.allergens])],
    budgetPaise: next.budgetPaise ?? prev.budgetPaise,
    keywords: prev.keywords,
  };
  if (/cheaper|less expensive|lower price/.test(t) && !next.budgetPaise) merged.budgetPaise = undefined; // re-ranked by price below
  merged.cheaper = /cheaper|less expensive|lower price/.test(t);
  merged.different = /something else|other options|more options|different|another/.test(t);
  merged.lessSpicy = /less spicy|milder|not so spicy|less spice|kam spicy|kam teekha/.test(t);
  merged.moreSpicy = /more spic|spicier|extra spicy|more heat|zyada spicy|zyada teekha/.test(t);
  return merged;
}

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

const ANCHOR_COURSES: Course[] = ["main", "combo", "rice"];
const ALL_COURSES: Course[] = ["main", "combo", "rice", "bread", "side", "starter", "dessert", "drink"];

interface Candidate {
  restaurantId: string;
  restaurantName: string;
  /** `side` marks bread/rice added so the meal is complete; it does not count as feeding anyone. */
  lines: Array<{ hit: DishHit; qty: number; side?: boolean }>;
  estPaise: number;
  score: number;
  isUsual: boolean;
  usual?: Usual;
}

// ---------------------------------------------------------------------------
// Meal completeness. A meal for two or more is never only dry dishes (kebabs, fries,
// roasts, tikkas) with nothing to eat them with, and never curries with no bread or rice:
// it gets the cheapest bread or plain rice, or it is not shown. Dishes that are a meal on
// their own (biryani, thali, dosa, bowl, pizza, noodles) count as the base.
// ---------------------------------------------------------------------------

const SELF_CONTAINED_RE =
  /biryani|pulao|\brice\b|thali|meals|sadya|bowl|pizza|noodle|penne|pasta|pad thai|dosa|idli|appam|puttu|pongal|\bbath\b|sandwich|toast|omelette|benedict|pancake|oats|poha|upma|chilla|pesarattu|\bpav\b|bhature|kulcha|baati|rotti|salad|soup|yoghurt/i;
const DRY_RE = /\b(?:fry|fried|tikka|kebab|seekh|tandoori|roast|sukka|ularthiyathu|vepudu|pollichathu|65|manchurian|satay|chaap|dry|tawa|chilli paneer|dragon)\b/i;
const WET_RE = /gravy|curry|masala|stew|\bdal\b|makhani|korma|salan/i;

type DishShape = { name: string; course: Course };

/** Bread, rice, a combo, or a dish that is a meal on its own (biryani, dosa, bowl, pizza...). */
export function isMealBase(d: DishShape): boolean {
  return d.course === "rice" || d.course === "bread" || d.course === "combo" || SELF_CONTAINED_RE.test(d.name);
}

/** Starters, sides and dry mains (fry, roast, sukka, tikka...) that need bread or rice to be a meal. */
export function isDryDish(d: DishShape): boolean {
  if (isMealBase(d) || WET_RE.test(d.name)) return false;
  return d.course === "starter" || d.course === "side" || DRY_RE.test(d.name);
}

/**
 * True when a meal for `people` >= 2 has no bread, rice, combo or complete dish, e.g. two dry
 * dishes (Chicken Ghee Roast + Prawn Sukka) or a dry dish and a curry. Snacks, desserts and
 * chaat are exempt.
 */
export function mealMissingBase(dishes: DishShape[], people: number, req?: Pick<ParsedRequest, "meal" | "keywords">): boolean {
  if (people < 2 || req?.meal === "snack" || req?.meal === "dessert") return false;
  if (req?.keywords.some((k) => k === "chaat" || k === "street food")) return false;
  const core = dishes.filter((d) => d.course !== "drink" && d.course !== "dessert");
  return core.length > 0 && core.every((d) => !isMealBase(d));
}

/** All dishes the menu tool will give us for this customer, fetched by course x spice so no page is cut off. */
export function collectHits(tools: GuardedTools, req: ParsedRequest): DishHit[] {
  const seen = new Map<string, DishHit>();
  const base = { diet: req.diet, excludeAllergens: req.allergens, limit: 50 } as const;
  for (const course of ALL_COURSES) {
    const first = tools.searchMenu({ ...base, courses: [course] });
    first.forEach((h) => seen.set(h.dish.id, h));
    if (first.length >= 50) {
      for (let s = 0; s <= 4; s++) {
        tools
          .searchMenu({ ...base, courses: [course], minSpice: s as SpiceLevel, maxSpice: s as SpiceLevel })
          .forEach((h) => seen.set(h.dish.id, h));
      }
    }
  }
  return [...seen.values()];
}

function dishText(h: DishHit): string {
  return `${h.dish.name} ${h.dish.tags.join(" ")} ${h.restaurant.cuisines.join(" ")}`.toLowerCase();
}

function isJain(h: DishHit): boolean {
  return h.dish.jain === true || h.dish.tags.includes("jain") || /\bjain\b/i.test(h.dish.name);
}

function matchesKeywords(h: DishHit, kws: string[]): boolean {
  if (!kws.length) return true;
  const t = dishText(h);
  return kws.some((k) => t.includes(k));
}

function estimateTotal(itemPaise: number, packagingPaise: number, km: number): number {
  const delivery = 2500 + Math.max(0, Math.ceil(km - 3)) * 800;
  // Mirrors the contract: each GST line rounded to the nearest rupee. The quote is still the truth.
  const gst = (p: number, pct: number) => Math.round((p * pct) / 10_000) * 100;
  return itemPaise + packagingPaise + delivery + gst(itemPaise + packagingPaise, 5) + gst(delivery, 18);
}

export interface PlanContext {
  tools: GuardedTools;
  packagingPaise: (restaurantId: string) => number;
}

export interface Plan {
  req: ParsedRequest;
  people: number;
  candidates: Candidate[];
  /** Restaurants the menu tools returned anything from (open, in range). */
  restaurantIds: string[];
}

export function planCandidates(ctx: PlanContext, req: ParsedRequest): Plan {
  const { tools } = ctx;
  const profile = tools.customer.tasteProfile;
  const people = req.people ?? 1;
  const hits = collectHits(tools, req);
  const restaurantIds = [...new Set(hits.map((h) => h.restaurant.id))];
  const byRest = new Map<string, DishHit[]>();
  for (const h of hits) {
    if (req.jain && !isJain(h)) continue;
    const arr = byRest.get(h.restaurant.id) ?? [];
    arr.push(h);
    byRest.set(h.restaurant.id, arr);
  }

  const target = req.spice?.target ?? profile.spiceLevel;
  const spiceMin = req.spice?.min ?? 0;
  const spiceMax = req.spice?.max ?? Math.min(4, profile.spiceLevel + 1);
  const dessertMeal = req.meal === "dessert" || (req.keywords.length > 0 && req.keywords.every((k) => k === "sweet" || k === "dessert"));
  const likes = profile.likes.map((l) => l.toLowerCase());
  const dislikes = profile.dislikes.map((l) => l.toLowerCase());
  const softBudget = req.budgetPaise ?? (profile.usualBudgetPerPersonPaise ? profile.usualBudgetPerPersonPaise * people * 1.3 : undefined);

  const anchorOk = (h: DishHit) => {
    const courses: Course[] = dessertMeal ? ["dessert", "combo"] : req.light || req.keywords.length ? [...ANCHOR_COURSES, "starter"] : ANCHOR_COURSES;
    if (!courses.includes(h.dish.course)) return false;
    if (dessertMeal && !h.dish.tags.includes("sweet") && h.dish.course !== "dessert") return false;
    if (!dessertMeal && h.dish.tags.includes("sweet") && h.dish.course === "combo") return false;
    if (h.dish.spiceLevel < spiceMin || h.dish.spiceLevel > spiceMax) return false;
    if (req.light && !(h.dish.tags.includes("light") || h.dish.tags.includes("healthy"))) return false;
    if (req.light && h.dish.tags.includes("party")) return false;
    // Starters count as a meal only when asked for by name ("kebabs") or as a light salad/soup.
    if (h.dish.course === "starter" && !/salad|soup|bowl/i.test(h.dish.name) && !(req.keywords.length && matchesKeywords(h, req.keywords))) return false;
    // A "for two" combo is not a meal for one.
    if (h.dish.serves > people && h.dish.course === "combo" && people === 1) return false;
    return true;
  };

  const candidates: Candidate[] = [];
  for (const [rid, rh] of byRest) {
    const anchors = rh.filter(anchorOk);
    if (!anchors.length) continue;
    const km = rh[0]!.distanceKm;
    const pack = ctx.packagingPaise(rid);
    const breads = rh.filter((h) => h.dish.course === "bread").sort((a, b) => a.dish.pricePaise - b.dish.pricePaise);
    // "Kerala Parotta (2 pcs)" is already two pieces; a plain roti or naan is one.
    const breadQty = (h: DishHit) => (/\bpcs\b|\(\d/i.test(h.dish.name) ? people : Math.max(2, people * 2));
    const combos: Array<Array<{ hit: DishHit; qty: number; side?: boolean }>> = [];
    for (const a of anchors) {
      const qty = Math.ceil(people / a.dish.serves);
      combos.push([{ hit: a, qty }]);
      const curry = a.dish.course === "main" && !/bowl|pizza|noodle|salad|soup|dosa|idli|sandwich|toast|pancake|oats|poha|upma|pav|puri|chilla|pesarattu|omelette|benedict|penne|pad thai/i.test(a.dish.name);
      if (curry && breads.length) {
        combos.push([{ hit: a, qty }, { hit: breads[0]!, qty: breadQty(breads[0]!) }]);
      }
      if (people >= 2 && a.dish.serves === 1) {
        for (const b of anchors) {
          if (b.dish.id <= a.dish.id || b.dish.serves !== 1 || b.dish.course === "combo" || a.dish.course === "combo") continue;
          const each = Math.ceil(people / 2);
          const pair = [{ hit: a, qty: each }, { hit: b, qty: Math.max(1, people - each) }];
          combos.push(pair);
          const curryA = curry || (b.dish.course === "main" && !/bowl|pizza|noodle|salad|soup|dosa/i.test(b.dish.name));
          if (curryA && breads.length && (a.dish.course === "main" || b.dish.course === "main")) {
            combos.push([...pair, { hit: breads[0]!, qty: breadQty(breads[0]!) }]);
          }
        }
      }
    }
    // Meals for 2+ with no base get the cheapest bread or plain rice; without one they are dropped.
    const rices = rh.filter((h) => h.dish.course === "rice" && h.dish.spiceLevel === 0 && !/biryani/i.test(h.dish.name)).sort((a, b) => a.dish.pricePaise - b.dish.pricePaise);
    const baseFix: Array<Array<{ hit: DishHit; qty: number; side?: boolean }>> = [];
    for (const lines of combos) {
      if (!mealMissingBase(lines.map((l) => l.hit.dish), people, req)) continue;
      if (breads[0]) baseFix.push([...lines, { hit: breads[0], qty: breadQty(breads[0]), side: true }]);
      if (rices[0]) baseFix.push([...lines, { hit: rices[0], qty: Math.ceil(people / rices[0].dish.serves), side: true }]);
    }
    combos.push(...baseFix);
    let best: Candidate | undefined;
    for (const lines of combos) {
      if (mealMissingBase(lines.map((l) => l.hit.dish), people, req)) continue;
      if (req.keywords.length && !lines.some((l) => matchesKeywords(l.hit, req.keywords))) continue;
      const items = lines.reduce((n, l) => n + l.hit.dish.pricePaise * l.qty, 0);
      const est = estimateTotal(items, pack, km);
      if (req.budgetPaise && est > req.budgetPaise) continue;
      const mains = lines.filter((l) => l.hit.dish.course !== "bread" && !l.side);
      const serves = mains.reduce((n, l) => n + l.hit.dish.serves * l.qty, 0);
      if (serves < people) continue;
      let score = 0;
      const avgSpice = mains.reduce((n, l) => n + l.hit.dish.spiceLevel, 0) / mains.length;
      score -= 2 * Math.abs(avgSpice - target);
      if (req.keywords.length) score += 4 * mains.filter((l) => matchesKeywords(l.hit, req.keywords)).length;
      for (const l of mains) {
        const t = dishText(l.hit);
        if (likes.some((x) => t.includes(x))) score += 1.5;
        if (dislikes.some((x) => t.includes(x))) score -= 4;
        if (req.meal === "dinner" && l.hit.dish.tags.includes("dinner")) score += 0.5;
        if (req.meal !== "breakfast" && l.hit.dish.tags.includes("breakfast") && !l.hit.dish.tags.includes("dinner")) score -= 1;
        if (req.meal === "breakfast" && l.hit.dish.tags.includes("breakfast")) score += 2;
        if (req.light && l.hit.dish.tags.includes("light")) score += 1;
      }
      if (lines.some((l) => l.hit.dish.course === "bread" || l.side)) score += 1;
      score -= 1.5 * mains.filter((l) => l.hit.dish.course === "starter" && !req.light).length;
      score -= 0.5 * Math.max(0, serves - people);
      score -= 0.3 * km;
      if (req.fastest) score -= 1.5 * km;
      const cheaper = req.cheaper;
      if (cheaper) score -= est / 10000;
      else if (req.budgetPaise) score += 2 * (est / req.budgetPaise); // a fuller meal for the money
      else if (softBudget && est > softBudget) score -= 2;
      if (!best || score > best.score) {
        best = { restaurantId: rid, restaurantName: rh[0]!.restaurant.name, lines, estPaise: est, score, isUsual: false };
      }
    }
    if (best) candidates.push(best);
  }
  candidates.sort((a, b) => b.score - a.score || a.estPaise - b.estPaise);
  return { req, people, candidates, restaurantIds };
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

function peopleWords(n: number): string {
  return n === 1 ? "for one" : n === 2 ? "for two" : `for ${n}`;
}

const SPICE_WORD = ["no spice", "mild", "medium spice", "hot", "very hot"];

export function headlineFor(c: { lines: Array<{ name: string; qty: number }> }, people: number): string {
  const [a, b] = c.lines;
  if (!a) return "Your order";
  if (c.lines.length === 1) return a.qty > 1 && people > 1 ? `${a.name} x${a.qty}` : `${a.name}${people > 1 && !/two|2\)/i.test(a.name) ? ` ${peopleWords(people)}` : ""}`;
  return `${a.name} + ${b!.name}${c.lines.length > 2 ? " + more" : ""}`;
}

function whyFor(q: Quote, spice: number, extra: string[], saidSpice: boolean): string {
  const s = spice > 0 || saidSpice ? [SPICE_WORD[Math.round(spice)] ?? "medium spice"] : [];
  return [...s, `${rupees(q.bill.grandTotalPaise)} all in`, `${formatEta(q)}`, ...extra].join(", ");
}

/** Quotes the best candidates (from different restaurants) and hydrates cards. */
export function quoteTopOptions(tools: GuardedTools, plan: Plan, max = 2, exclude = new Set<string>()): OptionCard[] {
  const cards: OptionCard[] = [];
  const used = new Set<string>();
  const usualRests = new Set(tools.getUsuals().map((u) => u.restaurantId));
  for (const c of plan.candidates) {
    if (cards.length >= max) break;
    if (used.has(c.restaurantId) || exclude.has(c.restaurantId)) continue;
    // Last check before a card exists, whatever produced the candidate.
    if (mealMissingBase(c.lines.map((l) => l.hit.dish), plan.people, plan.req)) continue;
    let q: Quote;
    try {
      const cart = tools.buildCart(c.restaurantId, c.lines.map((l) => ({ dishId: l.hit.dish.id, qty: l.qty })));
      q = tools.quote(cart.id);
    } catch (e) {
      if (e instanceof GuardError) continue;
      continue;
    }
    if (plan.req.budgetPaise && q.bill.grandTotalPaise > plan.req.budgetPaise) continue;
    used.add(c.restaurantId);
    const mains = c.lines.filter((l) => l.hit.dish.course !== "bread" && !l.side);
    const spice = mains.reduce((n, l) => n + l.hit.dish.spiceLevel, 0) / Math.max(1, mains.length);
    const extra: string[] = [];
    if (usualRests.has(c.restaurantId)) extra.push("a place you order from");
    else if (c.lines[0]!.hit.distanceKm <= 2) extra.push(`${c.lines[0]!.hit.distanceKm} km away`);
    cards.push(tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, plan.people), whyFor(q, spice, extra, !!plan.req.spice)));
  }
  return cards;
}

const COURSE_ORDER: Course[] = ["combo", "main", "rice", "starter", "side", "bread", "dessert", "drink"];
function courseRank(dishId: string, tools: GuardedTools): number {
  const c = tools.dishCourse(dishId);
  return c ? COURSE_ORDER.indexOf(c) : 99;
}

export function usualCard(tools: GuardedTools, u: Usual): OptionCard | undefined {
  try {
    const lines = [...u.lines].sort((a, b) => courseRank(a.dishId, tools) - courseRank(b.dishId, tools));
    const cart = tools.buildCart(u.restaurantId, lines.map((l) => ({ dishId: l.dishId, qty: l.qty })));
    const q = tools.quote(cart.id);
    const names = lines.map((l) => (l.qty > 1 ? `${l.name} x${l.qty}` : l.name)).join(" + ");
    return tools.hydrateOption(q.id, `Your usual: ${names}`, `Ordered ${u.timesOrdered} times, ${rupees(q.bill.grandTotalPaise)} all in, ${formatEta(q)}`, true);
  } catch {
    return undefined;
  }
}

function describeAsk(req: ParsedRequest, people: number): string {
  const bits = [peopleWords(people)];
  if (req.budgetPaise) bits.push(`under ${rupees(req.budgetPaise)}`);
  if (req.jain) bits.push("Jain");
  else if (req.diet === "veg") bits.push("veg");
  if (req.light) bits.push("light");
  if (req.spice) bits.push(req.spice.source === "usual" ? "your usual spice" : SPICE_WORD[req.spice.target]!);
  return bits.join(", ");
}

export const DEFAULT_SUGGESTIONS = ["The usual", "Dinner for two under ₹800", "Something light"];

/** The whole rules turn for a text message. */
export function rulesReply(ctx: PlanContext, text: string): AgentReply {
  const prev = ctx.tools.state.lastRequest as ParsedRequest | undefined;
  return replyForRequest(ctx, mergeFollowUp(prev, parseRequest(text, ctx.tools.customer.tasteProfile.spiceLevel), text));
}

/**
 * The deterministic engine from a structured request onwards: carts, quotes, cards and a
 * plain reply. Used by rules mode (request from the regex parser) and the Claude hybrid
 * (request from Haiku's intent), so both paths get the same hard rules and the same carts.
 */
export function replyForRequest(ctx: PlanContext, parsed: ParsedRequest): AgentReply {
  const { tools } = ctx;
  const profile = tools.customer.tasteProfile;

  // Allergies said in chat apply for the rest of the conversation. Diet only tightens.
  for (const a of parsed.allergens) tools.state.extraAllergens.add(a);
  if (parsed.diet === "veg" || (parsed.diet === "egg" && profile.diet === "non_veg")) tools.state.dietOverride = parsed.diet;

  if (parsed.kind === "greeting") {
    const first = tools.customer.name.split(" ")[0];
    return {
      text: `Hi ${first}! Tell me what you feel like, for example "dinner for two under 800, medium spicy". I'll show you two options with every rupee up front.`,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  if (parsed.kind === "unknown") {
    return {
      text: `I can help you order food. Try "dinner for two under 800, medium spicy" or "the usual".`,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  if (parsed.kind === "pick") {
    return { text: "Tap the card you want and I'll get the order ready for you to confirm.", suggestions: [] };
  }

  if (parsed.kind === "usual") {
    const usuals = tools.getUsuals();
    const cards = usuals.slice(0, 2).map((u) => usualCard(tools, u)).filter((c): c is OptionCard => !!c);
    if (cards.length) {
      tools.state.lastOptionIds = cards.map((c) => c.optionId);
      const one = cards[0]!;
      return {
        text:
          cards.length === 1
            ? `Here's your usual from ${one.restaurant.name}: ${rupees(one.bill.grandTotalPaise)} all in, ${formatEta(one)}. Tap to order.`
            : `Here are your usuals. ${one.restaurant.name} is the one you order most.`,
        options: cards,
        suggestions: ["Something different", "Less spicy"],
      };
    }
    // No usual yet: say so, then suggest something that fits the profile.
    tools.state.lastRequest = { ...parsed, kind: "order" };
    const plan = planCandidates(ctx, { ...parsed, kind: "order" });
    const options = quoteTopOptions(tools, plan);
    tools.state.lastOptionIds = options.map((c) => c.optionId);
    return withFiltered(
      {
        text: options.length
          ? `You don't have a usual with us yet. Based on your taste, here are two picks.`
          : `You don't have a usual with us yet. Tell me what you feel like and I'll find it.`,
        options: options.length ? options : undefined,
        suggestions: DEFAULT_SUGGESTIONS.slice(1),
      },
      options.length ? filterLine(tools.ruledOut(plan.restaurantIds)) : undefined,
    );
  }

  tools.state.lastRequest = parsed;
  const plan = planCandidates(ctx, parsed);
  const different = parsed.different;
  const exclude = new Set<string>();
  if (different) {
    for (const oid of tools.state.lastOptionIds) {
      const o = tools.state.options.get(oid);
      const q = o && tools.state.quotes.get(o.quoteId);
      if (q) exclude.add(q.restaurantId);
    }
  }
  let options = quoteTopOptions(tools, plan, 2, exclude);

  // The usual is the obvious first option when it fits what was asked.
  const usual = tools.getUsuals()[0];
  if (usual && options.length && !different && !parsed.keywords.length && !parsed.light && (plan.people ?? 1) === 1) {
    const card = usualCard(tools, usual);
    const fits =
      card &&
      (!parsed.budgetPaise || card.bill.grandTotalPaise <= parsed.budgetPaise) &&
      card.dishes.every((d) => {
        const c = tools.dishCourse(d.dishId);
        const side = c === "bread" || c === "drink" || c === "side" || c === "dessert";
        return !parsed.spice || side || (d.spiceLevel >= parsed.spice.min && d.spiceLevel <= parsed.spice.max);
      }) &&
      (!parsed.jain || card.dishes.every((d) => /jain/i.test(d.name)));
    if (card && fits) options = [card, ...options.filter((o) => o.restaurant.id !== card.restaurant.id)].slice(0, 2);
  }

  tools.state.lastOptionIds = options.map((c) => c.optionId);
  const ask = describeAsk(parsed, plan.people);
  const filtered = filterLine(tools.ruledOut(plan.restaurantIds));
  if (!options.length) return withFiltered(nothingFits(ctx, parsed, plan, ask), filtered);
  const lead = options.length === 2 ? `Two good fits ${ask}:` : `Only one thing fits ${ask}:`;
  return withFiltered(
    {
      text: `${lead} every fee is included in the total. Tap one to order.`,
      options,
      suggestions: options.length === 2 ? ["Less spicy", "Cheaper", "Something else"] : ["Raise the budget", "Something else"],
    },
    filtered,
  );
}

// ---------------------------------------------------------------------------
// Product rules (Steve, round 2). General behaviour, both engines:
//  (a) whenever diet or allergies left anything out, the reply says so in one short line;
//  (b) when nothing fits, say why and offer the one nearest alternative, or the change that works.
// ---------------------------------------------------------------------------

const ALLERGEN_SAY: Record<Allergen, string> = {
  peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg", soy: "soy",
  sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish",
};

function orList(words: string[]): string {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
}

/**
 * "Left out anything with peanuts." or undefined.
 * Steve's call: only allergies are announced. Diet is the customer's own standing choice,
 * so repeating "left out non-veg" on every reply is noise. Diet is still enforced in code.
 */
export function filterLine(ruled: Array<{ dish: { diet: Diet }; allergens: Allergen[]; diet: boolean }>): string | undefined {
  const allergens = [...new Set(ruled.flatMap((r) => r.allergens))].sort();
  if (!allergens.length) return undefined;
  return `Left out anything with ${orList(allergens.map((a) => ALLERGEN_SAY[a]))}.`;
}

/** Sets `filtered` and adds the line to the text, unless the text already says why something was left out. */
function withFiltered(reply: AgentReply, filtered: string | undefined): AgentReply {
  if (!filtered) return reply;
  const said = /so I left them out/.test(reply.text);
  return { ...reply, text: said ? reply.text : `${reply.text} ${filtered}`, filtered };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Rule (b): nothing fits. Say why, then the one nearest alternative (quote-backed) or the change that works. */
function nothingFits(ctx: PlanContext, req: ParsedRequest, plan: Plan, ask: string): AgentReply {
  const { tools } = ctx;
  const kws = req.keywords;
  let why = `Nothing fits ${ask} near you right now`;
  if (kws.length) {
    const safeKw = collectHits(tools, req).some((h) => matchesKeywords(h, kws));
    if (!safeKw) {
      const blocked = tools.ruledOut(plan.restaurantIds).filter((r) => kws.some((k) => `${r.dish.name} ${r.dish.tags.join(" ")}`.toLowerCase().includes(k)));
      const what = kws[0]!;
      if (blocked.length) {
        const allergens = [...new Set(blocked.flatMap((r) => r.allergens))].map((a) => ALLERGEN_SAY[a]);
        const reason = allergens.length ? `has ${orList(allergens)}` : "isn't veg";
        why = `Every ${what} dish near you ${reason}, so I left them out`;
      } else {
        why = `I couldn't find ${what} near you`;
      }
    }
  }

  // Relax one thing at a time, in the order a customer would most likely give it up.
  const tries: Array<{ req: ParsedRequest; change: "budget" | "dish" | "spice" | "light" | "all" }> = [];
  if (req.budgetPaise) tries.push({ req: { ...req, budgetPaise: undefined }, change: "budget" });
  if (kws.length) tries.push({ req: { ...req, keywords: [] }, change: "dish" });
  if (req.spice) tries.push({ req: { ...req, spice: undefined }, change: "spice" });
  if (req.light || req.meal) tries.push({ req: { ...req, light: undefined, meal: undefined }, change: "light" });
  if (tries.length > 1) tries.push({ req: { ...req, budgetPaise: undefined, keywords: [], spice: undefined, light: undefined, meal: undefined }, change: "all" });

  for (const t of tries) {
    const p = planCandidates(ctx, t.req);
    // Over budget: the cheapest that works. Otherwise: the best match for what is left.
    const ordered = t.change === "budget" || t.change === "all" ? [...p.candidates].sort((a, b) => a.estPaise - b.estPaise) : p.candidates;
    for (const c of ordered.slice(0, 3)) {
      if (mealMissingBase(c.lines.map((l) => l.hit.dish), p.people, t.req)) continue;
      let q: Quote;
      try {
        q = tools.quote(tools.buildCart(c.restaurantId, c.lines.map((l) => ({ dishId: l.hit.dish.id, qty: l.qty }))).id);
      } catch {
        continue;
      }
      const total = q.bill.grandTotalPaise;
      const what = headlineFor({ lines: q.lines }, p.people);
      const chips: string[] = [];
      // "Under ₹250" refines the last request, so it keeps everything else that was asked.
      if (t.change === "budget") chips.push(`Under ${rupees(Math.ceil(total / 5000) * 5000)}`);
      const kw = Object.keys(KEYWORDS).find((k) => q.lines.some((l) => l.name.toLowerCase().includes(k)));
      if (t.change !== "budget" && kw) chips.push(`${cap(kw)} ${peopleWords(p.people)}`);
      chips.push("Something light", "The usual");
      return {
        text: `${why}; the closest is ${what} at ${c.restaurantName}, ${rupees(total)} all in. Want that instead?`,
        suggestions: [...new Set(chips)].slice(0, 3),
      };
    }
  }
  return {
    text: `${why}, and nothing close either. Try a different dish or a bigger budget.`,
    suggestions: ["Something light", "The usual", "Dinner for two under ₹800"],
  };
}
