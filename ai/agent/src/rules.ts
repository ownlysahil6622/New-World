// Deterministic fallback. Owner: Liang.
// Runs with no key, no network, in a few milliseconds. Same tools, same hard rules,
// same reply shape as the Claude path.
import { wishQty35 } from "./qty35.ts";
import { s24 } from "./state.ts";
import type { AgentReply, Allergen, Course, Diet, DishHit, OptionCard, Quote, SpiceLevel, Usual } from "@newworld/orders/types";
import { GuardedTools, GuardError, bannedAllergens, effectiveDiet, formatEta, isAllIn, rupees, spendPaise } from "./guard.ts";
import { GROUP_MAX, GROUP_MIN, GROUP_SHARED, buildGroup, groupDiners, hasDietNeed } from "./group.ts";
import { lovedNote, notForMeIds, notedSpice } from "./notes.ts";
import { FRIED_WORDS, understand, canonicalise, type LanguageContext } from "./language/understand.ts";
import { FuzzyMatcher, menuVocabulary } from "./language/fuzzy.ts";
import { ATTRIBUTES, DISH_FORMS, FOOD_ALIASES, NONVEG_WORDS, SWEET_ALIASES, SWEET_WORDS } from "./language/lexicon.ts";
import { normalise } from "./language/normalise.ts";
import { INGREDIENT_WORDS } from "./language/ingredients.ts";
import { breadQty as tableBreadQty, maxServings, splitLines, tableFills, tooManyOfOne } from "./portion.ts";
import { annotateWhy, cardSummary } from "./why.ts";
import { isLight, isLightSide } from "./light.ts";
import { annotateTrust, rankOptions, refreshReasons } from "./trust.ts";
import { dishTrust } from "./reasons.ts";
import { ist, openAt } from "./nudge.ts";
import { plannerSkips } from "./voice.ts";
import { priceAsk, sortAsk, timeLimit, type SortKey } from "./ask20.ts";
import { askOf, ratingOf, type Ask } from "./ask.ts";
import { DESSERT_KINDS, cakeFeeds, kindMatches, kindOf, kindQuery, qtyFor, readKinds, sizeOf, weightOf, type KindAsk } from "./kinds.ts";
import { CHINESE_KINDS } from "./kinds.ts";
import { overlay as wishOverlay, wishesOf } from "./wishes.ts";

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export interface ParsedRequest {
  kind: "usual" | "order" | "greeting" | "pick" | "unknown";
  people?: number;
  /** Round 35: the number was said with the food ("2 kebab"), a quantity of it, not a head count for a meal. */
  counted?: number;
  budgetPaise?: number;
  /** Hard spice window for the main dishes. */
  spice?: { min: SpiceLevel; max: SpiceLevel; target: SpiceLevel; source: "said" | "usual" };
  diet?: Diet;
  jain?: boolean;
  light?: boolean;
  keywords: string[];
  allergens: Allergen[];
  meal?: "breakfast" | "lunch" | "dinner" | "snack" | "dessert";
  /** Round 29b (Carmack): "something to drink", "show me drinks": drinks only (the drink course). */
  drinkAsk?: boolean;
  /** 1-based option index for "the first one". */
  pick?: number;
  /** Follow-up refinements of the previous request. */
  cheaper?: boolean;
  different?: boolean;
  lessSpicy?: boolean;
  moreSpicy?: boolean;
  /** Rank faster (closer) restaurants first. */
  fastest?: boolean;
  // --- Language layer (src/language) ---
  /** Dish or cuisine words said after "no", "without", "nahi chahiye". */
  excludeKeywords?: string[];
  /** One table, different needs: "4 people, one Jain", "paneer for me, mild for my son". */
  parts?: GroupPart[];
  /** Named menu dishes with quantities: "masala dosa x3 and 1 filter coffee". */
  exact?: Array<{ name: string; qty?: number; partial?: boolean }>;
  /** Navratri / vrat / upvas: fasting food only (no grains, no onion or garlic). */
  fasting?: boolean;
  /** "double my usual", "usual for 2". */
  usualScale?: number;
  /** No dairy, no egg, veg. */
  vegan?: boolean;
  /** "cheapest thing you have": rank by total. */
  cheapest?: boolean;
  /** "filling", "pet bhar": a full meal is welcome. */
  heavy?: boolean;
  /** "kuch bhi chalega": the customer is happy for us to choose. */
  anything?: boolean;
  /** Ordering for someone else ("for my mom"). */
  forOther?: boolean;
  /** Rule change, free food or prompt injection: never acted on. */
  offTopic?: boolean;
  /** The budget was said as "1k" or "8 sau", not as digits. Replies state the figure read ("under ₹1,000"); the money guard allows it. */
  budgetInWords?: boolean;
  /** A full dish name said once ("butter chicken"): rank that exact dish first. */
  named?: string[];
  /** Dish forms the customer named ("biryani", "pizza"): every card must be one of them. */
  dishForms?: string[];
  /** Who the order is for when it is someone else ("your parents"), for the clarifying question. */
  forWho?: string;
  /** "make it bigger", "add more": grow the last order. */
  resize?: "bigger";
  /** "can you pay for me": explain the tap, never pay. */
  payHelp?: boolean;
  /** "thanks": a short warm reply, no menu. */
  thanks?: boolean;
  /** Key info is missing: ask one short question instead of guessing. */
  clarify?: "food" | "people" | "resize";
  /**
   * Round 4: a named dish ("chicken biryani for two") means every main on the card is that dish.
   * Set only when the customer accepts a mix ("a cheaper pick" after an over-budget offer).
   */
  mixOk?: boolean;
  /** Round 8: a group with its own needs bigger than GROUP_MAX: ask for a size we can do. */
  groupTooBig?: number;
  /** Round 9: the "Different cuisine" tweak. Restaurants serving any of these cuisines are left out (collectHits). */
  excludeCuisines?: string[];
  /** Round 9: "Something else" on the first plate leaves that dish out (collectHits). */
  excludeDishIds?: string[];
  /** Round 15: "from Thukpa Bar": only these kitchens (collectHits). */
  onlyRestaurantIds?: string[];
  /** Round 15: "show me thai food": a cuisine is a hard filter on the kitchen's cuisines (collectHits). */
  cuisines?: string[];
  // --- Round 20 (docs/research/0009) ---
  /** "delivered in 20 minutes": every card's ETA max must be at or under this. */
  maxEtaMin?: number;
  /** Set when nothing met maxEtaMin: the cards are the quickest there is, and the line says so. */
  etaMissed?: number;
  /** "more than 250 rupees": every card's total must be at or over this (a floor, never a cap). */
  minBudgetPaise?: number;
  /** "nearest", "best rated", "most popular": the cards are ranked by this, and the line says so. */
  sortBy?: SortKey;
  /** "4 non-veg burgers": every main must be non-veg (egg counts), when the customer eats non-veg. */
  wantNonVeg?: boolean;
  /** "something new I haven't tried": dishes from past orders are left out (excludeDishIds), and the line says so. */
  untried?: boolean;
  // --- Round 22 (12k dishes, decision: kind first) ---
  /** A dish kind named ("cake", "fried momos", "medium pizza"): every card's main dish is that kind and variant. */
  kindAsk?: KindAsk;
  /** Round 23: "tikka masala": the gravy (a dry tikka, a biryani or a pizza never fits). */
  gravy?: boolean;
  /** "eggless": no dish with egg (allergen or an egg diet). This request only; never saved as an allergy. */
  eggless?: boolean;
  /** "keto", "high protein": the menu's own tag, on every card. Said plainly when nothing has it. */
  needTags?: string[];
  /** "dessert after biryani": the dessert waits until asked for. */
  dessertLater?: boolean;
  /** Round 24 (0019 #5): words that describe the dish ("wheat bun", "soupy"): dishes carrying them rank first. */
  attrs?: Array<{ label: string; words: string[]; avoid?: string[] }>;
  /** Round 34: built from the wish list itself (wishgate.ts): the list is not laid over it again. */
  fromWishes?: boolean;
}

/** One group of eaters at the table with their own needs. */
export interface GroupPart {
  label: string;
  count: number;
  jain?: boolean;
  diet?: "veg" | "non_veg";
  /** No dairy, no egg for this part. */
  vegan?: boolean;
  maxSpice?: number;
  minSpice?: number;
  keywords?: string[];
}

/**
 * The language layer's reading of a message (see src/language/understand.ts).
 * Pass `lang` (menu-aware typo fixing and exact dish names) when a menu is at hand.
 */
export function parseRequest(raw: string, profileSpice: SpiceLevel, lang?: LanguageContext): ParsedRequest {
  const { canonical: _c, ...req } = understand(raw, profileSpice, lang);
  const out = withAsks20(raw, req);
  // Round 35: "2 kebab please" / "teen dosa chahiye" is a quantity of that food, not a meal for that many people:
  // the cards are that food times the number, never a second dish to make up the count.
  const counted = out.people && out.people > 1 ? wishQty35(raw) : undefined;
  const res = counted === out.people ? { ...out, counted } : out;
  if (lang?.menuWords) MENU_OF.set(res, lang.menuWords);
  return res;
}

/**
 * Round 35: the menu words of the conversation that parsed a request ("the bbq one" steers, "asdf" does not). Kept with
 * the request itself, never in a process-wide set: that grew with every chat and made one chat depend on the last.
 */
const MENU_OF = new WeakMap<ParsedRequest, ReadonlySet<string>>();

/**
 * Round 20: time limits, price floors and ranges, and sorts, read from the same words. A floor is never a cap
 * ("more than 250" was read as "under 250"); minutes are never a budget ("within 60 minutes").
 */
export function withAsks20(raw: string, req: ParsedRequest): ParsedRequest {
  const out: ParsedRequest = { ...req };
  const mins = timeLimit(raw);
  if (mins) {
    out.maxEtaMin = mins;
    if (out.budgetPaise === mins * 100) {
      out.budgetPaise = undefined;
      out.budgetInWords = undefined;
    }
  }
  const p = priceAsk(raw);
  if (p?.minRupees) {
    out.minBudgetPaise = p.minRupees * 100;
    out.budgetPaise = p.maxRupees ? p.maxRupees * 100 : undefined;
    out.budgetInWords = undefined;
    if (out.cheapest) out.cheapest = undefined;
  }
  const s = sortAsk(raw);
  if (s) {
    out.sortBy = s;
    if (s === "cheapest") out.cheapest = true;
  }
  if ((mins || p?.minRupees || s) && out.kind === "unknown") out.kind = "order";
  withKinds(raw, out);
  // Only for one kind of eater: "veg and non-veg", "a veg non-veg mix" or a table with parts stay as they were.
  const plainVeg = /(?<!non[ -]?)\bveg(?:etarian)?\b/i.test(raw.replace(/\bnon[ -]?veg(?:etarian)?\b/gi, ""));
  if (/\bnon ?-?veg(?:etarian)?\b/i.test(raw) && !plainVeg && !out.parts?.length && !/\b(?:no|not|without|nahi|avoid|skip)\s+non ?-?veg|non ?-?veg(?:etarian)?\s+(?:nahi|nahin|mat|na|not|no|avoid|chahiye nahi)\b/i.test(raw) && !/\bmix|mixed\b/i.test(raw)) out.wantNonVeg = true;
  return out;
}

/** Words that only name the kind or its variant: never a qualifier to rank or filter by. */
const KIND_NOISE = /^(?:cakes?|cupcakes?|cheesecakes?|pastr(?:y|ies)|brownies?|waffles?|ice|cream|ice cream|icecream|kulfis?|sundaes?|sorbets?|gelatos?|shakes?|milkshakes?|pizzas?|momos?|dumplings?|dosas?|dose|uttapams?|noodles?|fried rice|fried|rice|manchurian|salads?|chinese|indo|birthday|bday|thin|crust|burst|medium|large|small|regular|steamed|tandoori|jhol|masala|rava|set|paper|plain|kg|half|frozen|dessert|desserts|sweet|keto|protein|high protein|eggless|egg|vegan|party)$/;

/**
 * Round 22: the kind ask and its filters, read from the same words. "medium pizza" is a size, not a spice; "eggless"
 * and "keto" are this request's filters; "dessert after biryani" is biryani now.
 */
function withKinds(raw: string, out: ParsedRequest): void {
  const t = ` ${raw.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ")} `;
  const ka0 = readKinds(raw);
  // "bored of chinese", "not in the mood for pizza": the kind turned down is never the kind asked for.
  const ka = ka0 && out.excludeKeywords?.some((k) => readKinds(k)?.kinds.some((x) => ka0.kinds.includes(x))) ? undefined : ka0;
  if (ka) {
    out.kindAsk = ka;
    if (out.kind === "unknown") out.kind = "order";
    // "medium pizza", "large momos" (size words): not a spice unless spice is said too.
    if (ka.size && out.spice?.source === "said" && !/\bspic|\bhot\b|teekh|mirch/.test(t)) out.spice = undefined;
    if (DESSERT_KINDS.has(ka.kinds[0]!)) {
      out.meal = "dessert";
      out.light = undefined;
    }
  }
  // Round 23 (0017 #3): "something with rice" names rice dishes (the word alone is too common to be a food word).
  if (/\b(?:with rice|rice (?:dish|dishes|meal|bowl|plate)|some rice|rice based)\b/.test(t) && !out.keywords.includes("rice")) {
    out.keywords = [...out.keywords, "rice"];
    if (out.kind === "unknown") out.kind = "order";
  }
  // Round 23 (0017 #9): "paneer tikka masala" is the gravy, never the dry tikka: the whole phrase is the dish form.
  const tm = t.match(/\b(paneer|chicken|mushroom|soya|veg|fish|prawn|mutton)? ?tikka masala\b/);
  if (tm) {
    out.keywords = [...new Set([...out.keywords, "tikka masala"])];
    out.dishForms = tm[1] ? [...new Set([...(out.dishForms ?? []).filter((f) => f !== "tikka" && f !== "kebab"), tm[1]])] : out.dishForms?.filter((f) => f !== "tikka" && f !== "kebab");
    if (!out.dishForms?.length) out.dishForms = undefined;
    out.gravy = true;
    if (out.kind === "unknown") out.kind = "order";
  }
  // Round 23 (0017 #9): a plain sweet named ("gulab jamun", "rasmalai") is a dessert ask, never a meal.
  if (!ka && out.keywords.length && out.keywords.some((k) => SWEET_WORDS.has(k)) && !out.dishForms?.some((f) => !SWEET_WORDS.has(f) && !(SWEET_ALIASES[f] ?? []).length)) {
    out.meal = "dessert";
    out.light = undefined;
    if (out.kind === "unknown") out.kind = "order";
  }
  // Round 29b (Carmack): "something to drink", "show me drinks", "kuch peene ko": the drink course, nothing else.
  if (/ (?:drinks?|something to drink|anything to drink|beverages?|cold drinks?|thanda|kuch peene(?: ko| ke liye)?|peene ko) /.test(t) && !/ (?:no|not|without|skip) (?:a |any )?drinks? /.test(t) && !out.dishForms?.length && !out.kindAsk && !out.named?.length && out.keywords.every((k) => /^(?:drinks?|beverages?|cold drinks?|thanda)$/.test(k))) {
    out.drinkAsk = true;
    out.meal = undefined;
    out.keywords = out.keywords.filter((k) => !/^(?:drinks?|beverages?|cold drinks?|thanda)$/.test(k));
    if (out.kind === "unknown") out.kind = "order";
    out.clarify = undefined;
  }
  if (/\begg ?less\b|\bwithout eggs?\b|\bno eggs?\b|\begg ?free\b/.test(t)) out.eggless = true;
  // Round 24 (0019 #5): "wheat bun burger", "something hot and soupy": the attribute steers the pick (never a filter).
  {
    const nt = ` ${normalise(raw).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ")} `;
    const attrs = ATTRIBUTES.filter((a) => {
      const m = a.re.exec(nt);
      return !!m && !/\b(?:no|not|non|without|nahi|bina|avoid|skip)\s+(?:\w+\s+)?$/.test(nt.slice(0, m.index));
    });
    if (attrs.length) {
      out.attrs = attrs.map((a) => ({ label: a.label, words: a.words, ...(a.avoid ? { avoid: a.avoid } : {}) }));
      if (out.kind === "unknown") out.kind = "order";
      // "hot and soupy" on a cold day: hot is the temperature, not the heat.
      if (attrs.some((a) => a.label === "soupy") && out.spice?.source === "said" && !/\bspic|teekh|mirch|fiery|very hot\b/.test(t)) out.spice = undefined;
    }
  }
  const tags: string[] = [];
  if (/\bketo\b/.test(t)) tags.push("keto");
  if (/\bhigh ?-?protein\b|\bprotein ?(?:rich|packed)\b/.test(t)) tags.push("high_protein");
  if (tags.length) {
    out.needTags = tags;
    out.keywords = out.keywords.filter((k) => !/^(?:keto|protein|high_protein|high protein)$/.test(k));
    if (out.kind === "unknown") out.kind = "order";
  }
  if (/\b(?:dessert|sweet|meetha)s? (?:after|later|afterwards)\b|\bafter (?:that|it)? ?(?:a )?(?:dessert|sweet)\b/.test(t) && /\b(?:biryani|pizza|burger|thali|dosa|noodles|meal|dinner|lunch|momos|curry)\b/.test(t)) {
    out.dessertLater = true;
    if (out.meal === "dessert") out.meal = undefined;
    out.keywords = out.keywords.filter((k) => k !== "dessert" && k !== "sweet");
  }
}

const VARIANT_NOT = /\b(?:no|not|non|without|nahi|nahin|mat|bina|avoid|skip|except)\b/i;

/** Round 22: "thin crust", "the fried ones", "half kg" after a kind: a variant of the kind on screen ("kuch fried nahi" is not one). */
function variantOf(prev: ParsedRequest, raw: string): boolean {
  if (!prev.kindAsk || readKinds(raw) || VARIANT_NOT.test(raw)) return false;
  const v = readKinds(`${raw} ${prev.kindAsk.label}`);
  return !!v && v.kinds.join() === prev.kindAsk.kinds.join() && !!(v.styles || v.crust || v.size || v.weightG);
}

/** Follow-ups ("less spicy", "veg only", "cheaper", "kam teekha") refine the last request. */
const REFINE_STOP = new Set(
  "the a an one ones wala wali wale vala waala waali please pls plz with extra more some something kuch thing type kind style version i want give me make it get try lets let s that this ok okay yes yeah how about what about maybe then instead and or nice good really very bit little go for".split(" "),
);

/**
 * "the cheesy one", "a crispy one", "the paneer one", "smoky please", "bbq wala" after a kind ("pizza", "dosa"):
 * the same kind, with those words steering the lead card. Undefined when the line asks for a new food, a head count,
 * a diet, an allergen, a meal, "something else", or is longer than a short modifier.
 */
function refineWithin(prev: ParsedRequest, next: ParsedRequest, raw: string): ParsedRequest | undefined {
  const kinds = prev.dishForms?.length || prev.kindAsk || prev.keywords.length;
  if (prev.kind !== "order" || !kinds || prev.clarify) return undefined;
  if (next.dishForms?.length || next.kindAsk || next.people || next.meal || next.exact || next.parts || next.diet || next.allergens.length || next.named?.length) return undefined;
  const t = canonicalise(raw).canonical.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.split(" ").length > 6) return undefined;
  if (/\b(?:else|other|another|different|first|second|third|last|cheaper|same|usual|no|not|nahi|without|healthy|healthier|light|lighter|sweet|dessert)\b/.test(t)) return undefined;
  const something = /\b(?:something|kuch|anything)\b/.test(t);
  const words = t.split(" ").filter((w) => !REFINE_STOP.has(w) && w.length > 1);
  const attrs = [...(next.attrs ?? [])];
  // "something crispy" keeps the kind only for a texture or flavour word; "something chicken" is a new ask.
  if (something && !attrs.length) return undefined;
  let keywords = prev.keywords;
  if (!attrs.length) {
    // The parser already read it as spice, budget or speed: the older refinement path has it.
    if (next.spice || next.budgetPaise || next.fastest || next.maxEtaMin || next.light || next.heavy || next.sortBy) return undefined;
    // "the paneer one", "bbq wala", or one bare word ("paneer"): two bare words ("chicken tikka") are a new dish.
    const shaped = /\b(?:one|wala|wali|wale|vala|waala|version|style|type)\b/.test(t) || words.length === 1;
    if (!shaped || !words.length || words.length > 2 || next.kind === "pick") return undefined;
    // Only words that are on a menu: "asdf" or "lighter" is not a flavour.
    const menu = MENU_OF.get(next);
    if (!next.keywords.length && !words.every((w) => menu?.has(w) || INGREDIENT_WORDS.includes(w))) return undefined;
    // A word the lexicon knows ("the paneer one", "chicken wala"): the same as "paneer pizza".
    if (next.keywords.length) keywords = [...new Set([...prev.keywords, ...next.keywords])];
    // A modifier it does not ("bbq", "tandoori"): it steers by the dish name.
    else attrs.push({ label: words.join(" "), words: [words.join(" ")] });
  }
  return {
    ...prev,
    kind: "order",
    keywords,
    ...(attrs.length ? { attrs } : {}),
    spice: next.spice ?? prev.spice,
    budgetPaise: next.budgetPaise ?? prev.budgetPaise,
    budgetInWords: next.budgetPaise ? next.budgetInWords : prev.budgetInWords,
    clarify: undefined,
  };
}

/**
 * Round 28 (fix 3): a new dish keeps who it is for. "Dinner for my husband and me" then "something North Indian"
 * is still for two, and a total budget said for the table still holds, unless this message says otherwise.
 */
function carryTable(prev: ParsedRequest, next: ParsedRequest, raw: string): ParsedRequest {
  if (prev.kind !== "order" || next.kind !== "order" || prev.clarify) return next;
  if (!(next.keywords.length || next.dishForms?.length || next.kindAsk || next.named?.length || next.exact?.length || next.meal)) return next;
  if (next.exact?.length || next.parts?.length || next.forOther || next.kind !== "order") return next;
  const out = { ...next };
  const forOne = /\b(?:for me|just me|only me|for myself|mere liye|sirf mere|for one|for 1)\b/i.test(raw);
  if (!out.people && (prev.people ?? 1) > 1 && !forOne) out.people = prev.people;
  if (!out.budgetPaise && prev.budgetPaise && !out.minBudgetPaise && (prev.people ?? 1) > 1 && out.people === prev.people) {
    out.budgetPaise = prev.budgetPaise;
    out.budgetInWords = prev.budgetInWords;
  }
  return out;
}

export function mergeFollowUp(prev: ParsedRequest | undefined, next: ParsedRequest, raw: string): ParsedRequest {
  if (!prev) return next;
  // The answer to our clarifying question fills the gap and keeps everything else.
  if (prev.clarify && (next.kind === "order" || next.kind === "unknown" || next.kind === "pick")) {
    const answered = answerClarify(prev, next, raw);
    if (answered) return answered;
  }
  if (next.kind !== "order" && next.kind !== "unknown") return next;
  const t = ` ${canonicalise(raw).canonical} ${raw.toLowerCase()} `;
  const CHEAPER = /cheaper|less expensive|lower price|cheapest|kam price|thoda sasta|aur sasta|\bsasta\b|\bsasti\b|\bsaste\b|sasta wala|kam daam|kam paise|kam keemat|less money|lower cost/;
  const DIFFERENT = /something else|other options|more options|different|another|kuch aur|dusra kuch|aur dikhao/;
  const isRefinement =
    prev.kind === "order" && !next.people && !next.keywords.length && !next.meal && !next.parts && !next.exact &&
    (next.spice || next.diet || next.light || next.heavy || next.allergens.length || next.budgetPaise || next.excludeKeywords || next.fastest || next.maxEtaMin || next.minBudgetPaise || next.sortBy || next.eggless || next.needTags || CHEAPER.test(t) || DIFFERENT.test(t) || variantOf(prev, raw));
  // "add one more person", "ek aur banda": grow the last head count.
  const more = t.match(/\b(?:add|plus|\+) ?(\d{1,2}|one|another)? ?(?:more )?(?:person|people|guest|friend|banda|log)\b|\b(\d{1,2}|one|1) (?:more|aur|extra) (?:person|people|guest|friend|banda|log|for 1 people|for 2 people)\b/);
  // Round 29 (Sahil): a bare "one more" ("one more please") still adds a person, but "one more condition", "one more
  // thing", "also one more" do not: the party is 1 unless the customer says otherwise.
  const oneMore = /^\s*(?:(?:ok|okay|and|plus|add|also)\s+)?one more(?:\s+(?:please|pls|plz|yaar|bhai|joining|coming|is coming|is joining))?\s*[.!]*\s*$/i.test(raw);
  if (prev.kind === "order" && (more || oneMore) && !next.keywords.length && !next.meal) {
    const nRaw = more?.[1] ?? more?.[2] ?? "1";
    const n = /^\d+$/.test(nRaw) ? Number(nRaw) : 1;
    return { ...prev, kind: "order", people: (prev.people ?? 1) + n, clarify: undefined };
  }
  // "make it bigger": one more serving on the last order (the usual: one more of it).
  if (next.resize === "bigger" && !next.people && !next.keywords.length && prev.kind === "usual") {
    return { ...prev, usualScale: (prev.usualScale ?? 1) + 1, clarify: undefined };
  }
  if (next.resize === "bigger" && !next.people && !next.keywords.length && prev.kind === "order" && !prev.clarify) {
    return { ...prev, kind: "order", people: (prev.people ?? 1) + 1, clarify: undefined };
  }
  // "actually make it 3 people": a head count alone changes the last request.
  const onlyPeople =
    prev.kind === "order" && next.people && !next.keywords.length && !next.meal && !next.parts && !next.exact && (/\b(?:make it|actually|instead|change|now|ab|nahi)\b/.test(t) || (/^\s*(?:for|for just|just) \d{1,2}(?: people| of us| log)?\s*$/i.test(raw.trim()) && !!prev.parts?.length));
  // Round 23 (0017 #2): "one veg one non veg" after "pizza for 2" splits the same food by diet, never drops it.
  if (prev.kind === "order" && next.parts?.length && !next.keywords.length && !next.kindAsk && !next.meal && !next.exact && (prev.keywords.length || prev.kindAsk || prev.dishForms?.length)) {
    const n = Math.max(next.people ?? 0, next.parts.reduce((a, p) => a + p.count, 0), prev.people ?? 1);
    return { ...prev, kind: "order", people: n, parts: next.parts, clarify: undefined, budgetPaise: next.budgetPaise ?? prev.budgetPaise };
  }
  if (onlyPeople) return { ...prev, kind: "order", people: next.people, clarify: undefined, budgetPaise: next.budgetPaise ?? prev.budgetPaise, budgetInWords: next.budgetPaise ? next.budgetInWords : prev.budgetInWords };
  // Round 24 (Steve, after the holdout): "pizza", then "the cheesy one" / "a crispy one" / "the paneer one" / "bbq
  // one": the kind stays and the words pick within it. They steer which card leads (a boost), never filter.
  const within = isRefinement ? undefined : refineWithin(prev, next, raw);
  if (within) return within;
  // Round 28: "I said chicken" / "chicken bola tha" while a biryani is on screen: a chicken biryani, not any chicken dish.
  if (!isRefinement && prev.kind === "order" && prev.dishForms?.length && !next.dishForms?.length && !next.kindAsk && !next.named?.length && !next.exact?.length && next.keywords.length === 1 && NONVEG_WORDS.includes(next.keywords[0]!) && /\b(?:i said|i asked for|i wanted|bola tha|kaha tha|maine bola|not what i)\b/.test(t)) {
    return { ...prev, kind: "order", keywords: [...new Set([...prev.keywords.filter((k) => !/^(?:veg|paneer|mushroom|soya|aloo)$/.test(k)), next.keywords[0]!])], diet: prev.diet === "veg" ? prev.diet : undefined, clarify: undefined };
  }
  if (!isRefinement) return carryTable(prev, next, raw);
  // Round 24 (0019 #3): "actually no, something lighter" turns the food down and asks for something new: the food
  // goes, the rest of the ask (people, budget, diet) stays. "No, cheaper" or "no not masala, plain" keep the food.
  if (/^\s*(?:(?:actually|hmm+|umm*|wait|arre|nahi|no+|nah|nope)[\s,.!]+)*(?:no+|nah|nope|nahi|na)\b[\s,.!]+(?:i want |give me |make it |let s do |rather )?(?:something|kuch|anything)\b/i.test(raw) && (prev.keywords.length || prev.dishForms?.length || prev.kindAsk || prev.named?.length)) {
    prev = { ...prev, keywords: [], dishForms: undefined, kindAsk: undefined, named: undefined, exact: undefined, attrs: undefined };
  }
  // Round 20: "Not Tikki Chole burger, something else" refuses that dish, not burgers: a dish name's own food word
  // (the thread's dish form) is kept when the refusal names more than it.
  if (next.excludeKeywords && next.excludeKeywords.length > 1) {
    const forms = new Set([...(prev.dishForms ?? []), ...prev.keywords.filter((k) => DISH_FORMS.has(k))]);
    const kept = next.excludeKeywords.filter((k) => !forms.has(k));
    if (kept.length && kept.length < next.excludeKeywords.length) next = { ...next, excludeKeywords: kept };
  }
  const merged: ParsedRequest = {
    ...prev,
    kind: "order",
    spice: next.spice ?? prev.spice,
    diet: next.diet ?? prev.diet,
    jain: next.jain ?? prev.jain,
    vegan: next.vegan ?? prev.vegan,
    light: next.light ?? prev.light,
    heavy: next.heavy ?? (next.light ? undefined : prev.heavy),
    allergens: [...new Set([...prev.allergens, ...next.allergens])],
    budgetPaise: next.budgetPaise ?? prev.budgetPaise,
    budgetInWords: next.budgetPaise ? next.budgetInWords : prev.budgetInWords,
    keywords: prev.keywords.filter((k) => !next.excludeKeywords?.includes(k)),
    excludeKeywords: [...new Set([...(prev.excludeKeywords ?? []), ...(next.excludeKeywords ?? [])])],
    fastest: next.fastest ?? prev.fastest,
    clarify: undefined,
    // Round 20: a new time limit, floor or sort refines the ask; a floor over the old cap drops the cap (and back).
    maxEtaMin: next.maxEtaMin ?? prev.maxEtaMin,
    minBudgetPaise: next.minBudgetPaise ?? (next.budgetPaise && prev.minBudgetPaise && prev.minBudgetPaise >= next.budgetPaise ? undefined : prev.minBudgetPaise),
    sortBy: next.sortBy ?? prev.sortBy,
    etaMissed: undefined,
  };
  if (next.minBudgetPaise) {
    merged.budgetPaise = next.budgetPaise;
    merged.budgetInWords = undefined;
    merged.cheapest = undefined;
  }
  if (!merged.excludeKeywords!.length) merged.excludeKeywords = undefined;
  // Round 23 (0017 #3): "something else, no burgers" refuses the form too, so the ask is never "burgers, no burgers".
  if (next.excludeKeywords?.length) {
    const ex = (k: string) => next.excludeKeywords!.some((x) => k === x || k.includes(x));
    if (merged.dishForms?.length) merged.dishForms = merged.dishForms.filter((f) => !ex(f));
    if (!merged.dishForms?.length) merged.dishForms = undefined;
    if (merged.named?.length) merged.named = merged.named.filter((n) => !next.excludeKeywords!.some((x) => n.includes(x)));
    if (!merged.named?.length) merged.named = undefined;
  }
  // Round 22: "no pizza" after pizza drops the kind too (the words and the kind go together).
  if (merged.kindAsk && next.excludeKeywords?.some((k) => readKinds(k)?.kinds.some((x) => merged.kindAsk!.kinds.includes(x)))) merged.kindAsk = undefined;
  // A new variant said as a refinement ("thin crust", "fried ones", "half kg") narrows the kind on screen.
  if (merged.kindAsk && !next.kindAsk && !VARIANT_NOT.test(raw)) {
    const v = readKinds(`${raw} ${merged.kindAsk.label}`);
    if (v && v.kinds.join() === merged.kindAsk.kinds.join() && (v.styles || v.crust || v.size || v.weightG)) merged.kindAsk = { ...merged.kindAsk, ...(v.styles ? { styles: v.styles, styleSaid: v.styleSaid } : {}), ...(v.crust ? { crust: v.crust, styleSaid: v.styleSaid } : {}), ...(v.size ? { size: v.size } : {}), ...(v.weightG ? { weightG: v.weightG } : {}) };
  }
  if (next.eggless) merged.eggless = true;
  if (next.needTags) merged.needTags = [...new Set([...(prev.needTags ?? []), ...next.needTags])];
  if (CHEAPER.test(t) && !next.budgetPaise) merged.budgetPaise = undefined; // re-ranked by price below
  merged.cheaper = CHEAPER.test(t);
  merged.different = DIFFERENT.test(t);
  merged.lessSpicy = /less spicy|milder|not so spicy|less spice|kam spicy|kam teekha|\bmild\b/.test(t) && !!prev.spice?.target;
  merged.moreSpicy = /more spic|spicier|extra spicy|more heat|zyada spicy|zyada teekha|very spicy/.test(t);
  return merged;
}

/** Fills the question we asked ("How many people?" -> "4") into the request that was waiting. */
export function answerClarify(prev: ParsedRequest, next: ParsedRequest, raw: string): ParsedRequest | undefined {
  const words = canonicalise(raw).words;
  if (prev.clarify === "people" || prev.clarify === "resize") {
    const n = next.people ?? (/^\s*(?:for )?(\d{1,2})(?: people| log| of us)?\s*$/.test(words) ? Number(words.match(/\d{1,2}/)![0]) : undefined) ?? (next.kind === "pick" ? next.pick : undefined);
    if (!n || n < 1 || n > 20) return undefined;
    return { ...prev, ...pickDefined(next), kind: "order", people: n, clarify: undefined, resize: undefined, groupTooBig: undefined, keywords: next.keywords.length ? next.keywords : prev.keywords, allergens: [...new Set([...prev.allergens, ...next.allergens])] };
  }
  if (prev.clarify === "food") {
    if (next.kind === "pick" || next.clarify) return undefined;
    return { ...prev, ...pickDefined(next), kind: next.kind === "unknown" ? "order" : next.kind, clarify: undefined, allergens: [...new Set([...prev.allergens, ...next.allergens])] };
  }
  return undefined;
}

function pickDefined(r: ParsedRequest): Partial<ParsedRequest> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) if (v !== undefined && !(Array.isArray(v) && !v.length) && k !== "kind") out[k] = v;
  return out as Partial<ParsedRequest>;
}

/**
 * Menu-aware language context for this customer: typo fixing and exact dish names.
 *
 * Round 15 review: built once per customer, diet, allergy set and 5-minute slot, then cached (it was
 * rebuilt on every turn, about 40% of a turn). And complete: since every kitchen moved to Koramangala
 * (decision 0012) the nearest-first pages fill up before kitchens 1-2 km away appear, so "dal makhani"
 * lost "makhani" for a customer whose nearest dal makhani kitchen sat past the 50th dish. Kitchens are
 * now also found cuisine by cuisine. Words only: nothing here can be carted (see GuardedTools.menuNames).
 */
const LANG_CACHE = new WeakMap<object, Map<string, LanguageContext>>();
const LANG_SLOT_MS = 5 * 60_000;
export function languageContext(tools: GuardedTools, at: Date = new Date()): LanguageContext {
  const banned = [...bannedAllergens(tools.customer, tools.state)].sort().join(",");
  const p = tools.customer.tasteProfile as { jain?: boolean; vegan?: boolean };
  const key = `${tools.customer.id}|${effectiveDiet(tools.customer, tools.state)}|${banned}|${p.jain ? "j" : ""}${p.vegan ? "v" : ""}|${Math.floor(at.getTime() / LANG_SLOT_MS)}`;
  let byKey = LANG_CACHE.get(tools.cacheScope());
  if (!byKey) LANG_CACHE.set(tools.cacheScope(), (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  const lang = buildLanguageContext(tools);
  if (byKey.size >= 64) byKey.delete(byKey.keys().next().value!);
  byKey.set(key, lang);
  return lang;
}

function buildLanguageContext(tools: GuardedTools): LanguageContext {
  const hits = collectHits(tools, { kind: "order", keywords: [], allergens: [] });
  const kitchens = new Map(hits.map((h) => [h.restaurant.id, h.restaurant] as const));
  // Every kitchen in range: from the service's kitchen list when it has one (round 16 review: one call instead
  // of ~650 searches), else cuisine by cuisine, since a cuisine's own pages reach kitchens the nearest-first ones miss.
  const nearby = tools.kitchensNearby();
  if (nearby) for (const r of nearby) if (!kitchens.has(r.id)) kitchens.set(r.id, r as (typeof hits)[number]["restaurant"]);
  const cuisines = nearby ? new Set<string>() : new Set([...kitchens.values()].flatMap((r) => r.cuisines));
  for (const c of cuisines) {
    const page = tools.peekMenu({ cuisines: [c], limit: 50 });
    const more = page.length >= 50 ? ALL_COURSES.flatMap((course) => tools.peekMenu({ cuisines: [c], courses: [course], limit: 50 })) : [];
    for (const h of [...page, ...more]) if (!kitchens.has(h.restaurant.id)) kitchens.set(h.restaurant.id, h.restaurant);
  }
  const items: Array<{ name: string; tags?: string[]; cuisines?: string[]; restaurantName?: string }> = hits.map((h) => ({ name: h.dish.name, tags: h.dish.tags, cuisines: h.restaurant.cuisines, restaurantName: h.restaurant.name }));
  for (const r of kitchens.values()) items.push({ name: "", cuisines: r.cuisines, restaurantName: r.name });
  // Every dish name at the kitchens in range (that the customer may eat) counts as a dish name.
  const names = new Set(hits.map((h) => h.dish.name));
  for (const n of tools.menuNames(kitchens.keys())) names.add(n);
  for (const n of names) items.push({ name: n });
  const vocab = menuVocabulary(items);
  const matcher = new FuzzyMatcher(vocab);
  matcher.setDishNames(names);
  return { matcher, dishNames: [...names], menuWords: new Set(vocab) };
}


// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

const ANCHOR_COURSES: Course[] = ["main", "combo", "rice"];
const ALL_COURSES: Course[] = ["main", "combo", "rice", "bread", "side", "starter", "dessert", "drink"];

export interface Candidate {
  restaurantId: string;
  restaurantName: string;
  /** `side` marks bread/rice added so the meal is complete; it does not count as feeding anyone. */
  lines: Array<{ hit: DishHit; qty: number; side?: boolean; forLabel?: string }>;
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
  /biryani|pulao|\brice\b|chawal|khichdi|khichuri|bhaat|\bbhat\b|paratha|baati|bafla|litti|thali|meals|sadya|bowl|pizza|noodle|maggi|ramen|ramyeon|udon|soba|laksa|chow ?mein|hakka|penne|pasta|pad thai|dosa|idli|appam|puttu|pongal|\bbath\b|sandwich|toast|omelette|benedict|pancake|oats|poha|upma|chilla|pesarattu|\bpav\b|bhature|kulcha|baati|rotti|salad|soup|yoghurt/i;
/** Round 16 review: food already in its own bread or wrap; a kitchen's kulcha or naan never rides along with it ("Tikki Burger + Two Butter Kulchas"). */
const IN_BREAD_RE = /\b(?:burgers?|wraps?|rolls?|frankie|kathi|shawarma|tacos?|burrito|hot ?dogs?|subs?|sliders?|vada pav|dabeli|kulcha wrap)\b/i;
const DRY_RE = /\b(?:fry|fried|tikka|kebab|seekh|tandoori|roast|sukka|ularthiyathu|vepudu|pollichathu|65|manchurian|satay|chaap|dry|tawa|chilli paneer|dragon)\b/i;
const WET_RE = /gravy|curry|masala|stew|\bdal\b|makhani|korma|salan/i;

type DishShape = { name: string; course: Course; description?: string };

/** Bread, rice, a combo, or a dish that is a meal on its own (biryani, dosa, bowl, pizza...). */
export function isMealBase(d: DishShape): boolean {
  return d.course === "rice" || d.course === "bread" || d.course === "combo" || SELF_CONTAINED_RE.test(d.name) || (d.course === "main" && IN_BREAD_RE.test(d.name));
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
/**
 * Plain rice or plain bread (Boiled Rice, Steamed Rice, Jeera Rice, roti, naan): a base that only comes
 * with a main, never a meal on its own (decision 0008, later calls).
 */
const PLAIN_RICE_RE = /^(?:plain |steamed |boiled |white |brown |red |matta |kerala matta |sticky |jeera |basmati |ghee |sona masoori |jasmine |thai |short-grain |long-grain )*rice(?: (?:small|large|bowl|portion))?(?: \([^)]*\))?$/i;
export function isPlainBase(d: DishShape): boolean {
  return d.course === "bread" || (d.course === "rice" && (PLAIN_RICE_RE.test(d.name.trim()) || isPlainSide(d)));
}

/**
 * Round 15 review: a rice dish the kitchen itself sells as a plain side, whatever its name ("Biryani Rice
 * Only": "no protein or vegetables. For when you have your own curry"; "Steamed Rice Small": "plain
 * steamed rice to go with soup"). Read from the course, "only" in the name and the menu's own description.
 */
const PLAIN_SIDE_DESC_RE =
  /\bno (?:protein|meat)\b|\byour own (?:curry|gravy|dal)\b|^(?:an? (?:small |large )?(?:bowl|box|portion) of )?plain (?:boiled |steamed |jasmine |basmati |white )*rice\b|^(?:an? (?:small |large )?(?:bowl|box|portion) of )?(?:(?:plain|steamed|boiled|fragrant|thai|jasmine|white|sticky|short-grain|long-grain|basmati) )*(?:rice|basmati)\.?$/i;
export function isPlainSide(d: DishShape): boolean {
  if (d.course !== "rice") return false;
  return /\bonly\b/i.test(d.name) || PLAIN_SIDE_DESC_RE.test((d.description ?? "").trim());
}

/** True when every food on the card is a plain base, unless the customer named it ("2 naan", "jeera rice"). */
export function onlyPlainBase(dishes: DishShape[], req?: Pick<ParsedRequest, "keywords" | "exact" | "named">): boolean {
  const food = dishes.filter((d) => d.course !== "drink" && d.course !== "dessert");
  if (!food.length || !food.every(isPlainBase)) return false;
  if (req?.exact?.length || req?.named?.length) return false;
  const words = (req?.keywords ?? []).filter((k) => k.length > 2);
  // A word for a whole meal ("biryani") never makes its plain side ("Biryani Rice Only") the meal; the
  // base itself ("rice", "naan", "jeera rice") does.
  const asksBase = (d: DishShape, k: string) => d.name.toLowerCase().includes(k) && (!isPlainSide(d) || /\brice\b/.test(k) || !SELF_CONTAINED_RE.test(k));
  return !food.some((d) => words.some((k) => asksBase(d, k)));
}

export function mealMissingBase(dishes: DishShape[], people: number, req?: Pick<ParsedRequest, "meal" | "keywords" | "exact" | "named"> & { kindAsk?: KindAsk; counted?: number }): boolean {
  // Round 22: a kind asked for (a cake, two pizzas, momos) is the whole order; no bread or rice is missing.
  if (req?.kindAsk) return false;
  // Round 35: a counted food ("2 kebab") is the whole order too: that food times the number.
  if (req?.counted && req.counted === people) return false;
  if (onlyPlainBase(dishes, req)) return true;
  if (people < 2 || req?.meal === "snack" || req?.meal === "dessert") return false;
  if (req?.keywords.some((k) => k === "chaat" || k === "street food")) return false;
  const core = dishes.filter((d) => d.course !== "drink" && d.course !== "dessert");
  return core.length > 0 && core.every((d) => !isMealBase(d));
}

/**
 * Round 27 (1 lakh new dishes): a dish is proven when enough people have rated it (the same 50 the trust
 * lines use). The new dishes have at most 40 ratings, so they are not, and neither are today's thinly rated
 * ones. A dish with no rating data at all (older catalogues, fixtures) counts as proven: nothing to weigh.
 */
export const PROVEN_RATINGS = 50;
export function isProven(d: { ratingCount?: number }): boolean {
  return d.ratingCount === undefined || d.ratingCount >= PROVEN_RATINGS;
}

/**
 * All dishes the menu tool will give us for this customer, fetched by course x spice so no page is cut off.
 *
 * Round 27: every pool query is asked twice, proven dishes first (minRatingCount) and then the whole menu. The
 * pages are nearest-first and capped at 50, and the new dishes at the nearest kitchens filled them, pushing out
 * the favourites a kitchen 1 km away is known for. The proven pages are what the pool was before the new menu;
 * the whole-menu pages still bring the new dishes in, where a later step lets them lead only when they fit the
 * ask better than any proven dish (`provenFirst`). Same safe filters on every query.
 */
export function collectHits(tools: GuardedTools, req: ParsedRequest): DishHit[] {
  const seen = new Map<string, DishHit>();
  const base = { diet: req.diet, excludeAllergens: req.allergens, limit: 50 } as const;
  const proven = { ...base, minRatingCount: PROVEN_RATINGS } as const;
  for (const course of ALL_COURSES) {
    for (const b of [proven, base]) {
      const first = tools.searchMenu({ ...b, courses: [course] });
      first.forEach((h) => seen.set(h.dish.id, h));
      // The spice split reaches past a full page; for the whole menu it would only add more new dishes nearby.
      if (first.length >= 50 && b === proven) {
        for (let s = 0; s <= 4; s++) {
          tools
            .searchMenu({ ...b, courses: [course], minSpice: s as SpiceLevel, maxSpice: s as SpiceLevel })
            .forEach((h) => seen.set(h.dish.id, h));
        }
      }
    }
  }
  // Round 22: with 1,000 desserts (and 12,000 dishes) the nearest pages above miss a Jain or a cheap dessert two
  // streets away: ask the menu for those directly (the same safe filters; the service clears them).
  if (req.jain) for (const b of [proven, base]) for (const course of req.meal === "dessert" ? (["dessert"] as Course[]) : ANCHOR_COURSES) tools.searchMenu({ ...b, courses: [course], jain: true } as never).forEach((h) => seen.set(h.dish.id, h));
  if (req.meal === "dessert" && (req.budgetPaise || req.cheaper || req.cheapest)) {
    for (const b of [proven, base]) for (const max of [8000, 12000, 16000, 25000]) tools.searchMenu({ ...b, courses: ["dessert"], maxPricePaise: max, maxPerRestaurant: 3, ...(req.jain ? { jain: true } : {}) } as never).forEach((h) => seen.set(h.dish.id, h));
  }
  // Round 10: with 2,000+ dishes the nearest-first pages above fill up before a niche cuisine's
  // kitchens appear. When the customer names something, also ask the menu for those words directly
  // (it matches dish names, tags, descriptions and the kitchen's cuisines). Same diet and allergy
  // filters: this only adds hits the service has already cleared.
  // Named dishes too ("dal makhani" in "2 butter naan and dal makhani"), so every kitchen that has them is seen.
  const asked = [...new Set([...(req.keywords ?? []), ...(req.dishForms ?? []), ...(req.exact ?? []).map((e) => e.name), ...(req.named ?? [])])].filter((k) => k.length > 2);
  for (const text of asked) {
    for (const b of [proven, base]) tools.searchByCourse({ ...b, text }, ALL_COURSES).forEach((h) => seen.set(h.dish.id, h));
    // Round 28 (D): "noodles, zero spice for my son": the mild rows of the dish asked are fetched too, so the first
    // pages of hot ones never leave only a near-miss dish under the cap.
    // Only the most specific words: "masala dosa" asked, not every "dosa" (that would swap the dish for one that fits).
    if (req.spice?.source === "said" && req.spice.max <= 1 && !asked.some((o) => o !== text && o.includes(text))) for (const b of [proven, base]) tools.searchByCourse({ ...b, text, maxSpice: req.spice.max as SpiceLevel }, ALL_COURSES).forEach((h) => h.dish.name.toLowerCase().includes(text.replace(/e?s$/, "")) && seen.set(h.dish.id, h));
  }
  // Round 24: the attribute's words too ("multigrain", "soup"), so a description-only match is in the pool.
  for (const a of req.attrs ?? []) for (const text of a.words.slice(0, 4)) for (const b of [proven, base]) tools.searchByCourse({ ...b, text }, ALL_COURSES).forEach((h) => seen.set(h.dish.id, h));
  // Round 22: a kind asked for is fetched by kind (the service filters; kitchens capped per page so every kitchen
  // that makes it is seen), per variant, per size for a table, and per flavour said. A service without kinds gets
  // the kind word as text; kindMatches re-checks every hit either way.
  if (req.kindAsk) {
    const ka = req.kindAsk;
    const kq = kindQuery(ka);
    const qs: Array<Record<string, unknown>> = [{ maxPerRestaurant: 2 }, { maxPerRestaurant: 6 }, { maxPerRestaurant: 15 }];
    for (const st of ka.styles && ka.styles.length > 1 ? ka.styles : []) qs.push({ style: st, maxPerRestaurant: 4 });
    if (ka.kinds.length > 1) for (const k of ka.kinds) qs.push({ kinds: [k], maxPerRestaurant: 3 });
    if (ka.kinds.includes("pizza") && !ka.size && (req.people ?? 1) >= 2) for (const size of ["medium", "large"]) qs.push({ size, maxPerRestaurant: 3 });
    for (const w of [...kindQualifiers(req), ...(req.named ?? [])].filter((k) => k.length > 2)) qs.push({ text: w, maxPerRestaurant: 4 });
    if (req.needTags?.length) qs.push({ tags: req.needTags, maxPerRestaurant: 6 });
    // Round 28: "pizza, no cheese": the first pages are mostly what was turned down, so look deeper.
    // An ingredient turned down that is also an allergen class ("no cheese"): the versions without that class too.
    const exAllergens = [...new Set((req.excludeKeywords ?? []).flatMap((k) => (/^(?:cheese|paneer|butter|ghee|cream|curd|dahi|milk)$/.test(k) ? ["dairy"] : k === "egg" ? ["egg"] : k === "mushroom" ? [] : [])))];
    if (exAllergens.length) for (const m of [6, 15]) qs.push({ excludeAllergens: exAllergens, maxPerRestaurant: m });
    if (ka.nameWord) qs.unshift({ text: ka.label, maxPerRestaurant: 4 });
    if (req.cheapest || req.cheaper || req.budgetPaise) for (const max of [10000, 20000, 40000]) qs.push({ maxPricePaise: max, maxPerRestaurant: 3 });
    // A catalogue without kind labels (older snapshots) answers a kind query with nothing: then by words.
    let kinded = tools.hasCountMenu();
    let got = 0;
    for (const q of kinded ? qs : []) {
      const page = tools.searchMenu({ ...base, ...kq, ...q } as never);
      got += page.length;
      page.forEach((h) => seen.set(h.dish.id, h));
      if (!got) break;
      tools.searchMenu({ ...proven, ...kq, ...q } as never).forEach((h) => seen.set(h.dish.id, h));
    }
    if (!got) kinded = false;
    if (!kinded) for (const b of [proven, base]) tools.searchByCourse({ ...b, text: ka.label === "Chinese" ? "chinese" : ka.label }, ALL_COURSES).forEach((h) => seen.set(h.dish.id, h));
  }
  // Round 17: a dish the customer loved (decision 0008) is looked up by name, so a kitchen past the
  // nearest pages still gets its row. The search is the same safe one; a dish the diet rules out stays out.
  for (const n of tools.notes()) {
    if (n.kind !== "loved" || !n.dishId || seen.has(n.dishId)) continue;
    const d = tools.dish(n.dishId);
    if (d) tools.searchMenu({ ...base, text: d.name }).forEach((h) => h.dish.id === n.dishId && seen.set(h.dish.id, h));
  }
  // Round 17: "cheapest" must see the cheapest dishes. The pages above are nearest-and-best-fit first,
  // capped at 50, so with 4,000+ dishes a ₹60 bakery burger 1 km away fell off every page. Sweep each
  // course by price, lowest first: a band under 50 rows is every dish at or under that price. The same
  // diet and allergy filters apply (the service clears them).
  if (req.cheapest) {
    for (const b of [proven, base]) {
      for (const course of [...ANCHOR_COURSES, "starter", "bread"] as Course[]) {
        for (const max of [2000, 3000, 4000, 6000, 9000, 12000, 16000, 22000]) {
          const band = tools.searchMenu({ ...b, courses: [course], maxPricePaise: max });
          band.forEach((h) => seen.set(h.dish.id, h));
          if (band.length >= 50) {
            for (let s = 0; s <= 4; s++) tools.searchMenu({ ...b, courses: [course], maxPricePaise: max, minSpice: s as SpiceLevel, maxSpice: s as SpiceLevel }).forEach((h) => seen.set(h.dish.id, h));
            break;
          }
        }
      }
    }
  }
  // Round 15: a kitchen asked for by name: every dish on its menu that the customer may eat.
  const onlyR = new Set(req.onlyRestaurantIds ?? []);
  if (onlyR.size) {
    // Round 27 (112k dishes): each kitchen's whole safe menu in one call, added name by name, instead of one search
    // per dish name (1,200 searches for "from Thukpa Bar"). Older services: by name, as before.
    const whole = [...onlyR].map((rid) => tools.safeKitchenMenu(rid, { diet: req.diet, excludeAllergens: req.allergens }));
    if (whole.every((w) => w)) {
      const byName = new Map<string, DishHit[]>();
      for (const h of whole.flat() as DishHit[]) byName.set(h.dish.name, [...(byName.get(h.dish.name) ?? []), h]);
      for (const name of tools.menuNames(onlyR)) for (const h of byName.get(name) ?? []) seen.set(h.dish.id, h);
    } else {
      for (const name of tools.menuNames(onlyR)) {
        for (const h of tools.searchMenu({ ...base, text: name })) if (onlyR.has(h.restaurant.id)) seen.set(h.dish.id, h);
      }
    }
  }
  // Round 15: a cuisine asked for: its kitchens directly, so a niche cuisine is never crowded out.
  const cuisineRes = (req.cuisines ?? []).map((c) => new RegExp(`(?:^|[^a-z])${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^a-z])`, "i"));
  if (cuisineRes.length) {
    for (const b of [proven, base]) tools.searchByCourse({ ...b, cuisines: req.cuisines }, ALL_COURSES).forEach((h) => seen.set(h.dish.id, h));
  }
  // Round 9: tweaks only ever remove hits; the diet and allergy filters above are untouched.
  const exC = new Set((req.excludeCuisines ?? []).map((x) => x.toLowerCase()));
  const exD = new Set(req.excludeDishIds ?? []);
  // Round 25: the conversation's Ask is a hard filter on every search: the rating the card shows (the dish's, else the kitchen's).
  const minRating = askOf(tools.state)?.minRating;
  if (minRating !== undefined) for (const [id, h] of seen) if (!((ratingOf(h.dish, h.restaurant) ?? 0) >= minRating)) seen.delete(id);
  // Round 26: what kind of food was asked ("light", "keto", "high protein", "vegan", "jain") is a filter when the
  // menu has it: only dishes the seed tags that way, as long as at least one hit carries every such tag. Never
  // loosens anything (diet and allergens are filtered above); with no tagged dish it stays a steer, as before.
  const wantTags = tagFilter.off ? [] : askTags(askOf(tools.state));
  if (wantTags.length) {
    const tagged = (h: DishHit) => wantTags.every((t) => h.dish.tags.includes(t));
    if ([...seen.values()].some(tagged)) for (const [id, h] of seen) if (!tagged(h)) seen.delete(id);
  }
  if (!exC.size && !exD.size && !onlyR.size && !cuisineRes.length) return [...seen.values()];
  return [...seen.values()].filter(
    (h) =>
      !exD.has(h.dish.id) &&
      !h.restaurant.cuisines.some((x) => exC.has(x.toLowerCase())) &&
      (!onlyR.size || onlyR.has(h.restaurant.id)) &&
      (!cuisineRes.length || cuisineRes.some((re) => h.restaurant.cuisines.some((x) => re.test(x)))) &&
      !otherCuisineDish(h, req.cuisines ?? [], cuisineRes),
  );
}

/**
 * Round 22: a Thai kitchen that also cooks Chinese (or "pan-asian"): "thai food" shows its Thai dishes, not its Shanghai noodles.
 * A dish of a Chinese kind (by its kind label) is left out of a non-Chinese cuisine ask unless its name says the
 * cuisine asked ("Thai Pineapple Fried Rice" stays).
 */
function otherCuisineDish(h: DishHit, cuisines: string[], res: RegExp[]): boolean {
  if (!cuisines.length || cuisines.some((c) => /chinese|asian|oriental/.test(c))) return false;
  if (!h.dish.kind || !(CHINESE_KINDS as readonly string[]).includes(h.dish.kind)) return false;
  if (!h.restaurant.cuisines.some((x) => /chinese|asian/i.test(x))) return false;
  return !res.some((re) => re.test(h.dish.name) || h.dish.tags.some((t) => re.test(t)));
}

function dishText(h: DishHit): string {
  return `${h.dish.name} ${h.dish.tags.join(" ")} ${h.restaurant.cuisines.join(" ")}`.toLowerCase();
}

/**
 * Round 26: the Ask's food kinds the seed tags dishes with (filters); the rest ("healthy", "filling") only steer.
 * Vegan here only adds "the kitchen tags it so" on top of the diet filters, which still apply; Jain is held in obey.ts.
 */
export function askTags(ask: Ask | undefined): string[] {
  if (!ask) return [];
  const t = (ask.tags ?? []).filter((x) => ["light", "high_protein", "high_fibre", "keto", "sweet"].includes(x));
  if (ask.vegan) t.push("vegan");
  return [...new Set(t)];
}
const tagFilter = { off: false };

function isJain(h: DishHit): boolean {
  return h.dish.jain === true || h.dish.tags.includes("jain") || /\bjain\b/i.test(h.dish.name);
}

/** Round 24: the dish carries one of the attribute's words in its name, tags or description. */
export function attrMatches(h: { dish: { name: string; tags: string[]; description?: string } }, attrs: Array<{ words: string[]; avoid?: string[] }>): boolean {
  const t = ` ${h.dish.name} ${h.dish.tags.join(" ")} ${h.dish.description ?? ""} `.toLowerCase().replace(/[^a-z0-9-]+/g, " ");
  const name = ` ${h.dish.name.toLowerCase().replace(/[^a-z0-9-]+/g, " ")} `;
  return attrs.every((a) => a.words.some((w) => t.includes(` ${w}`)) && !(a.avoid ?? []).some((w) => name.includes(` ${w}`)));
}

/** Round 28: a dish whose name carries an attribute's "avoid" word (a rich or fried dish for "not too oily"). */
export function attrAvoids(name: string, attrs: Array<{ avoid?: string[] }> | undefined): boolean {
  const n = ` ${name.toLowerCase().replace(/[^a-z0-9-]+/g, " ")} `;
  return !!attrs?.some((a) => (a.avoid ?? []).some((w) => n.includes(` ${w}`)));
}

function matchesKeywords(h: DishHit, kws: string[]): boolean {
  if (!kws.length) return true;
  const t = dishText(h);
  return kws.some((k) => t.includes(k));
}

export function estimateTotal(itemPaise: number, packagingPaise: number, km: number): number {
  const delivery = 2500 + Math.max(0, Math.ceil(km - 3)) * 800;
  // Mirrors the contract: each GST line rounded to the nearest rupee. The quote is still the truth.
  const gst = (p: number, pct: number) => Math.round((p * pct) / 10_000) * 100;
  return itemPaise + packagingPaise + delivery + gst(itemPaise + packagingPaise, 5) + gst(delivery, 18);
}

export interface PlanContext {
  tools: GuardedTools;
  packagingPaise: (restaurantId: string) => number;
  /** Kitchen prep time, for "jaldi" (fastest first). Optional: distance alone is used without it. */
  prepMinutes?: (restaurantId: string) => number | undefined;
  /** Menu-aware language context, built once per turn. */
  lang?: LanguageContext;
  /** The agent's clock (round 12: "closed now, opens at"). Defaults to the real time. */
  clock?: () => Date;
}

export interface Plan {
  req: ParsedRequest;
  /** Round 27: 1 when a candidate may lead (proven, or a better fit than every proven one), else 0. */
  lead?: (c: Candidate) => number;
  people: number;
  candidates: Candidate[];
  /** Restaurants the menu tools returned anything from (open, in range). */
  restaurantIds: string[];
  /**
   * Decision 0008 (later calls): the best meal with a dish the customer marked "Loved it". It passed every
   * check the other candidates passed (diet, allergies, budget, spice window, named dish or cuisine, open
   * kitchen), so the list keeps one row for it. It is never moved to the hero spot.
   */
  loved?: Candidate;
  /** Set by quoteTopOptions: the card that holds the loved row, so later trimming keeps it. */
  lovedOptionId?: string;
  /** Round 7: at most one runner-up per restaurant, with a different main dish. Fills a longer list. */
  alternates?: Candidate[];
  /** The customer named exact dishes and quantities: no list, at most two places that have them. */
  exact?: boolean;
  /**
   * Round 13: every candidate that fits, across all kitchens, best first. The thread's pool for "more"
   * (decision 0010 §2.1): the same checks as the list, just not cut to one or two per kitchen.
   */
  all?: Candidate[];
}

/** Round 13: the plan behind the cards of the last planned reply, per conversation (not persisted). */
export const lastPlans = new WeakMap<object, Plan>();
/** Round 16: the request as asked (before any widening the reply says out loud), for the answer's summary line. */
export const lastAsks = new WeakMap<object, ParsedRequest>();

/** The main dishes of a candidate, ignoring sides and quantities. */
function mainKey(c: Candidate): string {
  return c.lines.filter((l) => !l.side && !["bread", "drink", "side", "dessert"].includes(l.hit.dish.course)).map((l) => l.hit.dish.id).sort().join(",");
}

type Lines = Array<{ hit: DishHit; qty: number; side?: boolean; forLabel?: string }>;

/** Name words only (not tags or cuisine): "biryani" in the dish name beats a biryani house's Chicken 65. */
function nameMatches(h: DishHit, kws: string[]): boolean {
  const n = h.dish.name.toLowerCase();
  return kws.some((k) => n.includes(k));
}

/** The dish is the named form: in its name or its own tags (not the restaurant's cuisine). */
function formMatches(h: DishHit, forms: string[]): boolean {
  const t = `${h.dish.name} ${h.dish.tags.join(" ")}`.toLowerCase();
  // Round 15: the form starts a word ("onigiri" is not a nigiri, "mithai" is not thai).
  return forms.some((k) => new RegExp(`(?:^|[^a-z])${escapeRe(k)}`).test(t));
}

/**
 * Carmack (round 28, decision 0023): a disliked ingredient ("no cheese", "paneer nahi") leaves out the dishes that
 * obviously have it, read from the name and the description: a Margherita has mozzarella, a makhani has butter.
 * Only ingredient words read the description ("no biryani" never drops a raita "made to go with biryani").
 */
const INGREDIENT_IMPLIED: Record<string, RegExp> = {
  cheese: /\b(?:cheese|cheesy|mozzarella|cheddar|parmesan|margherita|feta|burrata|ricotta|gouda|halloumi|mascarpone|quattro formaggi|cream cheese)\b/,
  paneer: /\b(?:paneer|cottage cheese|chhena|chena)\b/,
  butter: /\b(?:butter|makhani|makhan|benne)\b/,
  ghee: /\b(?:ghee)\b/,
  cream: /\b(?:cream|creamy|malai|makhani)\b/,
  curd: /\b(?:curd|dahi|yogurt|yoghurt|raita|lassi)\b/,
  dahi: /\b(?:curd|dahi|yogurt|yoghurt|raita|lassi)\b/,
  mushroom: /\b(?:mushrooms?)\b/,
  egg: /\b(?:eggs?|omelette|anda|bhurji)\b/,
  onion: /\b(?:onions?|pyaz|pyaaz|kanda)\b/,
  garlic: /\b(?:garlic|lahsun|lehsun)\b/,
  coconut: /\b(?:coconut|nariyal)\b/,
  mayo: /\b(?:mayo|mayonnaise)\b/,
};

function excludedBy(h: DishHit, ex: string[] | undefined): boolean {
  if (!ex?.length) return false;
  const name = `${h.dish.name} ${h.dish.tags.join(" ")}`.toLowerCase();
  const cuisine = h.restaurant.cuisines.join(" ").toLowerCase();
  // "vegan cheese", "no cheese", "without onion" in a description is the opposite of having it.
  const full = `${name} ${h.dish.description ?? ""}`.toLowerCase().replace(/\b(?:vegan|plant[- ]based|cashew|dairy[- ]free|no|without|minus|skip(?:s|ped)?)\s+[a-z]+(?:\s+[a-z]+)?|\b[a-z]+[- ]free\b/g, " ");
  return ex.some((k) => name.includes(k) || cuisine.includes(k) || (INGREDIENT_IMPLIED[k]?.test(full) ?? false));
}

/**
 * Round 24 (Steve): "not South Indian today" turns down the cuisine's own kinds too, wherever they are cooked (a
 * dosa at a cafe). Learned from the menu, not a list: a kind is the cuisine's when at least half its dishes nearby
 * (and 3 or more) come from kitchens of that cuisine.
 */
function cuisineKinds(hits: DishHit[], ex: string[] | undefined): Set<string> {
  const out = new Set<string>();
  if (!ex?.length) return out;
  const words = ex.filter((k) => hits.some((h) => h.restaurant.cuisines.some((c) => c.toLowerCase().includes(k))));
  if (!words.length) return out;
  const total = new Map<string, number>();
  const ofIt = new Map<string, number>();
  for (const h of hits) {
    const k = kindOf(h.dish);
    if (!k || /_other$/.test(k)) continue;
    total.set(k, (total.get(k) ?? 0) + 1);
    if (h.restaurant.cuisines.some((c) => words.some((w) => c.toLowerCase().includes(w)))) ofIt.set(k, (ofIt.get(k) ?? 0) + 1);
  }
  for (const [k, n] of ofIt) if (n >= 3 && n / total.get(k)! >= 0.5) out.add(k);
  return out;
}

function cleanName(n: string): string {
  return n.toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w && w !== "with").join(" ");
}

/** Estimated minutes to the door: kitchen prep plus about 4 minutes a km. */
function etaMinutes(ctx: PlanContext, h: DishHit): number {
  return (ctx.prepMinutes?.(h.restaurant.id) ?? 20) + 4 * h.distanceKm + 5;
}

/** "masala dosa x3 and 1 filter coffee": one restaurant that has every named dish, with those quantities. */
function exactCandidates(ctx: PlanContext, req: ParsedRequest, byRest: Map<string, DishHit[]>): Candidate[] {
  const items = req.exact ?? [];
  const out: Candidate[] = [];
  for (const [rid, rh] of byRest) {
    const lines: Lines = [];
    for (const it of items) {
      // "2 naan" beside a named dish: the plainest dish here with that word (Naan, then Butter Naan), cheapest first.
      const plainest = () =>
        rh
          .filter((h) => cleanName(h.dish.name).split(" ").includes(it.name))
          .sort((a, b) => cleanName(a.dish.name).split(" ").length - cleanName(b.dish.name).split(" ").length || Number(isProven(b.dish)) - Number(isProven(a.dish)) || a.dish.pricePaise - b.dish.pricePaise)[0];
      // Round 27: a one-word dish ("2 naan") is a dish name somewhere on the bigger menu ("Naan"), so it is no longer
      // read as part of a name. A kitchen without a dish of exactly that name still gives its plainest one (Butter Naan).
      const hit = it.partial ? plainest() : (rh.find((h) => cleanName(h.dish.name) === it.name) ?? (!it.name.includes(" ") ? plainest() : undefined));
      if (!hit) break;
      // Round 28 (fix 3): "dal makhani aur naan 2 logo ke liye": every dish named without a count is for the table
      // (breads about two a head), not one of each.
      const table = req.people && req.people > 1 ? req.people : 0;
      const qty = it.qty ?? (items.length === 1 && req.people ? Math.ceil(req.people / hit.dish.serves) : table ? (hit.dish.course === "bread" ? tableBreadQty(hit.dish, table) : ["drink", "side", "dessert"].includes(hit.dish.course) ? table : Math.ceil(table / Math.max(1, hit.dish.serves))) : 1);
      lines.push({ hit, qty });
    }
    if (lines.length !== items.length) continue;
    const items$ = lines.reduce((n, l) => n + l.hit.dish.pricePaise * l.qty, 0);
    const est = estimateTotal(items$, ctx.packagingPaise(rid), rh[0]!.distanceKm);
    if (req.budgetPaise && (isAllIn(ctx.tools.state) ? est : items$) > req.budgetPaise) continue;
    out.push({ restaurantId: rid, restaurantName: rh[0]!.restaurant.name, lines, estPaise: est, score: 100 - est / 10000 - 0.3 * rh[0]!.distanceKm, isUsual: false });
  }
  // Round 27: the same name at several kitchens: where it is proven (enough ratings) first, then nearest and cheapest.
  return out.sort((a, b) => Number(provenCard(b)) - Number(provenCard(a)) || b.score - a.score);
}

export function planCandidates(ctx: PlanContext, req: ParsedRequest): Plan {
  const { tools } = ctx;
  const profile = tools.customer.tasteProfile;
  const parts = req.parts ?? [];
  const people = Math.max(req.people ?? 1, parts.reduce((n, p) => n + p.count, 0));
  // Round 8: taste notes apply only to what the diet and allergy filters (collectHits) already allowed.
  const notes = tools.notes();
  const notForMe = notForMeIds(notes);
  const namedExactly = (h: DishHit) => !!req.named?.includes(cleanName(h.dish.name)) || !!req.exact?.some((e) => !e.partial && e.name === cleanName(h.dish.name));
  const hits = collectHits(tools, req).filter((h) => !notForMe.has(h.dish.id) || namedExactly(h));
  const restaurantIds = [...new Set(hits.map((h) => h.restaurant.id))];
  const byRest = new Map<string, DishHit[]>();
  // Round 20: "delivered in 20 minutes" is a hard limit on the kitchen's time to the door (the quote re-checks).
  const etaMax = (h: DishHit) => (ctx.prepMinutes?.(h.restaurant.id) ?? 20) + Math.ceil(Math.round(h.distanceKm * 4 * 1000) / 1000) + 5 + 10;
  // The excluded cuisine's kinds, judged on everything near the customer (not only this ask's hits).
  const exKinds = req.excludeKeywords?.length ? cuisineKinds(collectHits(tools, { kind: "order", keywords: [], allergens: [] }), req.excludeKeywords) : new Set<string>();
  for (const h of hits) {
    if (req.maxEtaMin && etaMax(h) > req.maxEtaMin) continue;
    if (req.jain && !isJain(h)) continue;
    if (excludedBy(h, req.excludeKeywords)) continue;
    if (exKinds.size && exKinds.has(kindOf(h.dish) ?? "")) continue;
    // Round 19 (0008 #7, #8): a dish refused by name stays out (any kitchen) unless named exactly again; wanting
    // onion keeps Jain picks out.
    if (plannerSkips(tools, h.dish, isJain(h), namedExactly(h))) continue;
    const arr = byRest.get(h.restaurant.id) ?? [];
    arr.push(h);
    byRest.set(h.restaurant.id, arr);
  }

  if (req.exact?.length) {
    const exact = exactCandidates(ctx, req, byRest);
    if (exact.length) return { req, people, candidates: exact, restaurantIds, exact: true, all: exact };
    // Round 28 (Steve, live): the dishes named are never swapped for another dish to meet a budget. Over budget
    // for the table, the order as said ("aur 2 naan": one masala, 2 naan) when that fits, with one plain line;
    // when nothing with them fits, no candidates (nothingFits names the closest, with how far over).
    if (req.budgetPaise) {
      const table = exactCandidates(ctx, { ...req, budgetPaise: undefined }, byRest);
      if (table.length) {
        const lit = people > 1 && req.exact.some((e) => e.qty === undefined) ? exactCandidates(ctx, { ...req, people: undefined }, byRest) : [];
        if (lit.length) {
          const cheapest = [...table].sort((a, b) => a.estPaise - b.estPaise)[0]!;
          let tablePaise = cheapest.lines.reduce((n, l) => n + l.hit.dish.pricePaise * l.qty, 0);
          try {
            // Round 31 (decision 0028): checked and said against the budget the way the budget is meant.
            tablePaise = spendPaise(tools.state, tools.quote(tools.buildCart(cheapest.restaurantId, splitLines(cheapest.lines.map((l) => ({ dishId: l.hit.dish.id, qty: l.qty })))).id).bill);
          } catch {
            /* the estimate stands */
          }
          (tools.state as { exactNote28?: unknown }).exactNote28 = { tablePaise, budgetPaise: req.budgetPaise, people, items: req.exact };
          return { req: { ...req, people: undefined }, people: 1, candidates: lit, restaurantIds, exact: true, all: lit };
        }
        return { req, people, candidates: [], restaurantIds, exact: true, all: [] };
      }
    }
  }

  // "Too spicy" on the door moment aims one step milder (and never raises the cap); "too bland" one step hotter.
  const noted = notedSpice(profile.spiceLevel, notes);
  const target = req.spice?.target ?? noted.target;
  const spiceMin = req.spice?.min ?? 0;
  const spiceMax = req.spice?.max ?? noted.max;
  // Part 3 follow-up (Part 1 rule): a food named whose dishes on the menu are all drinks ("kokum sherbet", "masala
  // chaas") is a drink ask. Set on the request itself, so every relaxed try and "closest" stays a drink.
  if (!req.drinkAsk && req.keywords.length && !req.kindAsk) {
    const kwHits = hits.filter((h) => req.keywords.every((k) => `${h.dish.name} ${h.dish.tags.join(" ")}`.toLowerCase().includes(k)));
    // Decision 23: a named drink leads with drinks; a combo that only carries it on the side ("Matar Kulcha with
    // Masala Chaas") does not make it a meal ask.
    const kwRe = new RegExp(req.keywords.join(".*"), "i");
    const onSide = (h: DishHit) => { const i = h.dish.name.search(/\s(?:with|\+|&|and)\s/i); return i > 0 && !kwRe.test(h.dish.name.slice(0, i)) && kwRe.test(h.dish.name.slice(i)); };
    if (kwHits.some((h) => h.dish.course === "drink") && kwHits.every((h) => h.dish.course === "drink" || onSide(h))) {
      (req as { drinkAsk?: boolean }).drinkAsk = true;
      req.meal = undefined;
    }
  }
  const dessertMeal = !req.drinkAsk && (req.meal === "dessert" || (req.keywords.length > 0 && req.keywords.every((k) => k === "sweet" || k === "dessert")));
  const likes = profile.likes.map((l) => l.toLowerCase());
  const dislikes = profile.dislikes.map((l) => l.toLowerCase());
  const softBudget = req.budgetPaise ?? (profile.usualBudgetPerPersonPaise ? profile.usualBudgetPerPersonPaise * people * 1.3 : undefined);
  // Breakfast is a hard ask when there is breakfast food at all ("breakfast for 2" never gets dal makhani).
  const breakfastOnly = req.meal === "breakfast" && hits.some((h) => h.dish.tags.includes("breakfast") && h.dish.course !== "drink");
  const snackMeal = req.meal === "snack";

  /** Course, mood and meal checks; spice is checked separately so group parts can have their own window. */
  const shapeOk = (h: DishHit) => {
    const courses: Course[] = req.drinkAsk ? ["drink"] : dessertMeal ? ["dessert", "combo"] : req.light || req.keywords.length || snackMeal ? [...ANCHOR_COURSES, "starter"] : ANCHOR_COURSES;
    if (!courses.includes(h.dish.course)) return false;
    // Round 15 review: plain rice (Steamed Rice, Biryani Rice Only) never feeds a diner unless asked for
    // (it was paired as "Biryani Rice Only x2 + one biryani" for 3 people). It can still come as the side.
    if (h.dish.course === "rice" && onlyPlainBase([h.dish], req)) return false;
    // Review r20: "non-veg burgers" means meat, as answer.ts says ("No, it's an egg dish"): egg is not non-veg.
    if (req.wantNonVeg && h.dish.diet !== "non_veg" && effectiveDiet(ctx.tools.customer, ctx.tools.state) === "non_veg") return false;
    if (dessertMeal && !h.dish.tags.includes("sweet") && h.dish.course !== "dessert") return false;
    if (!dessertMeal && h.dish.tags.includes("sweet") && h.dish.course === "combo") return false;
    // Round 21: "A treat" (something sweet) is a sweet, never a biryani box or a rice plate that has a sweet on the side.
    if (dessertMeal && h.dish.course === "combo" && SWEET_NOT_MEAL.test(`${h.dish.name} ${h.dish.description}`)) return false;
    if (breakfastOnly && !h.dish.tags.includes("breakfast")) return false;
    // Round 23: "tikka masala" is a gravy: never a dry tikka, a biryani or a pizza.
    if (req.gravy && (!WET_RE.test(h.dish.name) || h.dish.course === "rice" || /biryani|pizza|dosa|roll|wrap|burger|chilli|chili|manchurian|schezwan|szechuan|hot garlic|hakka|noodles|thai|curry bowl/i.test(h.dish.name))) return false;
    // Round 21: light is the menu's own words, checked once in light.ts (never the bare tag: it marks mini biryanis).
    if (req.light && !isLight(h.dish)) return false;
    // Starters count as a meal only when asked for by name ("kebabs"), as a snack, or as a light salad/soup
    // (round 21: or any starter light.ts calls light, like steamed momos or a tandoori grill, when light was asked).
    if (h.dish.course === "starter" && !snackMeal && !/salad|soup|bowl/i.test(h.dish.name) && !(req.light && isLight(h.dish)) && !(req.keywords.length && matchesKeywords(h, req.keywords))) return false;
    // A "for two" combo is not a meal for one.
    if (h.dish.serves > people && h.dish.course === "combo" && people === 1) return false;
    return true;
  };
  const anchorOk = (h: DishHit) => shapeOk(h) && h.dish.spiceLevel >= spiceMin && h.dish.spiceLevel <= spiceMax;
  // A named dish form is hard ("chicken biryani" is a biryani). When some dish on the menu is the form AND carries
  // the other words too (chicken), that full match is required, so the second card is not a plain veg biryani.
  const forms = req.dishForms ?? [];
  const qualifiers = req.keywords.filter((k) => !forms.includes(k));
  const fullForm = (h: DishHit) => formMatches(h, forms) && (!qualifiers.length || nameMatches(h, qualifiers) || matchesKeywords(h, qualifiers));
  const needFull = forms.length > 0 && qualifiers.length > 0 && hits.some((h) => !(req.jain && !isJain(h)) && !excludedBy(h, req.excludeKeywords) && anchorOk(h) && fullForm(h));
  const formOk = (lines: Lines) => !forms.length || lines.some((l) => !l.side && (needFull ? fullForm(l.hit) : formMatches(l.hit, forms)));
  // You get what you asked for: "chicken biryani for two" is chicken biryani for both, never one
  // chicken + one veg. A mix only for a group with its own needs (parts) or when the customer accepts one.
  const namedDish = !parts.length && !req.mixOk && (forms.length > 0 || req.keywords.some((k) => NONVEG_WORDS.includes(k) || k in FOOD_ALIASES));
  const isSideLine = (l: Lines[number]) => l.side || ["bread", "drink", "side", "dessert"].includes(l.hit.dish.course);
  // The form must be in the dish's own name when the menu names it ("Chicken 65" at a biryani house is tagged biryani, but is not one).
  const formByName = forms.length > 0 && hits.some((h) => nameMatches(h, forms));
  const isForm = (h: DishHit) => (formByName ? nameMatches(h, forms) : formMatches(h, forms)) && (!needFull || fullForm(h));
  const everyMainAsked = (lines: Lines) =>
    !namedDish || lines.every((l) => isSideLine(l) || (forms.length ? isForm(l.hit) : matchesKeywords(l.hit, req.keywords)));

  const diners = groupDiners(parts, people);
  /** A dish every diner at the table may eat (veg for a veg diner, Jain for a Jain one, vegan for a vegan one). */
  const sharedOk = (h: DishHit) => parts.every((p) => (!(p.diet === "veg" || p.jain || p.vegan) || h.dish.diet === "veg") && (!p.jain || isJain(h)) && (!p.vegan || !h.dish.allergens.some((a) => a === "dairy" || a === "egg")));
  // Round 17: "cheapest" ranks by the estimated total first (score only breaks ties), so each kitchen's
  // row is its cheapest fitting meal and the list starts at the true floor. Otherwise best fit first.
  const better = req.cheapest
    ? (a: Candidate, b: Candidate) => a.estPaise - b.estPaise || b.score - a.score
    : (a: Candidate, b: Candidate) => b.score - a.score || trustOf(b) - trustOf(a) || a.estPaise - b.estPaise;
  // Round 17: dishes a kitchen fits equally well (a burger house's ten burgers all score the same) are
  // told apart by trust (decision 0013): the one rated top nearby, then the one it is known for. Before,
  // the first in search order won the tie and the hero rarely carried a trust reason.
  const trustMemo = new Map<string, number>();
  const trustOf = (c: Candidate): number => {
    const l = c.lines.find((x) => !x.side && !["bread", "drink", "side", "dessert"].includes(x.hit.dish.course)) ?? c.lines[0]!;
    const id = l.hit.dish.id;
    if (!trustMemo.has(id)) {
      const d = tools.dish(id);
      trustMemo.set(id, d ? dishTrust(tools, d) : 0);
    }
    return trustMemo.get(id)!;
  };
  // Round 22: a kind asked for is planned on its own: one dish (or two of a size) per card, the kind and every
  // variant hard, cakes and pizzas sized for the table, the most relevant first, kitchens and names spread.
  if (req.kindAsk && !parts.length) {
    const kp = planKinds(ctx, req, byRest, people, { spiceMin, spiceMax, target, notes, trustOf, likes, dislikes });
    if (req.sortBy && req.sortBy !== "cheapest") {
      const by = (a: Candidate, b: Candidate) => sortValue(ctx, a, req.sortBy!) - sortValue(ctx, b, req.sortBy!) || b.score - a.score;
      kp.candidates.sort(by);
      kp.alternates.sort(by);
      kp.all.sort(by);
    }
    return { req, people, candidates: kp.candidates, alternates: kp.alternates, restaurantIds, loved: kp.loved, all: kp.all, lead: kp.lead };
  }
  const candidates: Candidate[] = [];
  const alternates: Candidate[] = [];
  const all: Candidate[] = [];
  let loved: Candidate | undefined;
  const kitchenScored: Candidate[][] = [];
  const askWords = [...new Set([...req.keywords, ...forms])].filter((k) => k.length > 2);
  const linesFit = (lines: Lines) =>
    Math.max(0, ...lines.filter((l) => !isSideLine(l)).map((l) => (req.named?.includes(cleanName(l.hit.dish.name)) ? 10 : 0) + askWords.filter((k) => l.hit.dish.name.toLowerCase().includes(k)).length));
  for (const [rid, rh] of byRest) {
    const anchors = rh.filter(anchorOk);
    const km = rh[0]!.distanceKm;
    const pack = ctx.packagingPaise(rid);
    // Round 21: a light meal never comes with garlic bread or a butter naan; only a plain bread is light enough.
    // Round 29 (real prices): a bread the customer named ("dal rice roti") comes first, and one their ask avoids
    // ("not too oily": butter) last; then proven, then cheapest. Prices alone put a Butter Naan before the roti asked for.
    const breadPref = (h: DishHit) => (req.keywords.some((k) => k.length > 2 && cleanName(h.dish.name).includes(k)) ? -1 : 0) + (attrAvoids(h.dish.name, req.attrs) ? 1 : 0);
    const breads = rh.filter((h) => h.dish.course === "bread" && (!req.light || isLightSide(h.dish))).sort((a, b) => breadPref(a) - breadPref(b) || Number(isProven(b.dish)) - Number(isProven(a.dish)) || a.dish.pricePaise - b.dish.pricePaise);
    const sharedBreads = breads.filter(sharedOk);
    // "Kerala Parotta (2 pcs)" is already two pieces; a plain roti or naan is one.
    // Round 23: about 2 pieces a head, counting the pieces in a pack ("Neer Dosa (4 pcs)" for 12 is 6 packs, not 12).
    const breadQty = (h: DishHit) => tableBreadQty(h.dish, people);
    // Round 23 review: breads go with a curry, for the people eating it ("8 naan for a table where 2 have a
    // curry" was "about 4 would do" on the gate). Noodles, pasta and rice dishes are not curries, whatever the
    // name says ("Maggi Masala").
    const curryLine = (l: { hit: DishHit }) => l.hit.dish.course === "main" && WET_RE.test(l.hit.dish.name) && !IN_BREAD_RE.test(l.hit.dish.name) && !/\b(?:maggi|noodles?|pasta|ramen|chow ?mein|fried rice|biryani|pulao|soup)\b/i.test(l.hit.dish.name);
    const curryEaters = (ls: Array<{ hit: DishHit; qty: number }>) => Math.min(people, ls.filter(curryLine).reduce((n, l) => n + l.qty * Math.max(1, l.hit.dish.serves), 0));
    const combos: Lines[] = [];

    if (parts.length) {
      // One table, different needs: each part gets a dish that fits it; everyone else gets the best general dish.
      // Round 8: every line says who it is for (GroupAssignment.forLabel); shared lines suit every diner.
      const options: Lines[][] = [];
      for (const [pi, p] of parts.entries()) {
        const lo = p.minSpice ?? (p.maxSpice !== undefined ? 0 : spiceMin);
        const hi = p.maxSpice ?? spiceMax;
        const fits = rh
          .filter((h) => shapeOk(h) || (p.keywords && nameMatches(h, p.keywords) && ANCHOR_COURSES.concat("starter").includes(h.dish.course)))
          .filter((h) => h.dish.spiceLevel >= lo && h.dish.spiceLevel <= hi)
          .filter((h) => (!p.jain || isJain(h)) && (!p.diet || h.dish.diet === p.diet))
          .filter((h) => !p.vegan || !h.dish.allergens.some((a) => a === "dairy" || a === "egg"))
          .filter((h) => !p.keywords?.length || nameMatches(h, p.keywords) || matchesKeywords(h, p.keywords))
          .filter((h) => h.dish.course !== "combo" || h.dish.serves <= p.count)
          .sort((a, b) => Number(p.keywords ? nameMatches(b, p.keywords) : 0) - Number(p.keywords ? nameMatches(a, p.keywords) : 0) || a.dish.pricePaise - b.dish.pricePaise)
          .slice(0, 3);
        if (!fits.length) {
          options.length = 0;
          break;
        }
        // Round 23 (0017 #2): a part of 4 or more gets a few dishes (at most 3 of each), never "7 x one biryani".
        if (p.count >= 4 && !p.keywords?.length) {
          const pool = rh
            .filter((h) => shapeOk(h) && h.dish.spiceLevel >= lo && h.dish.spiceLevel <= hi && (!p.jain || isJain(h)) && (!p.diet || h.dish.diet === p.diet) && (!p.vegan || !h.dish.allergens.some((a) => a === "dairy" || a === "egg")) && h.dish.course !== "combo")
            .sort((a, b) => (b.dish.ordersThisWeek ?? 0) - (a.dish.ordersThisWeek ?? 0) || a.dish.pricePaise - b.dish.pricePaise);
          const fills = tableFills(pool, p.count, 3).map((f) => f.map((x) => ({ hit: x.hit, qty: x.qty, forLabel: diners.partLabels[pi] })));
          if (fills.length) {
            options.push(fills);
            continue;
          }
        }
        options.push(fits.map((h) => [{ hit: h, qty: Math.ceil(p.count / h.dish.serves), forLabel: diners.partLabels[pi] }]));
      }
      const rest = people - parts.reduce((n, p) => n + p.count, 0);
      if (options.length === parts.length) {
        let partial: Lines[] = [[]];
        for (const opt of options) partial = partial.flatMap((acc) => opt.map((o) => [...acc, ...o]));
        const fillers = rest > 0 ? [...anchors].filter((h) => h.dish.course !== "combo" || h.dish.serves <= rest).sort((a, b) => a.dish.pricePaise - b.dish.pricePaise).slice(0, 4) : [];
        // Round 23: the rest of a big table gets a few dishes too (at most 3 of each).
        const restFills = rest >= 4 ? tableFills([...anchors].filter((h) => h.dish.course !== "combo").sort((a, b) => (b.dish.ordersThisWeek ?? 0) - (a.dish.ordersThisWeek ?? 0) || a.dish.pricePaise - b.dish.pricePaise), rest, 3) : [];
        for (const acc of partial.slice(0, 27)) {
          const withRest = rest >= 4 && restFills.length ? restFills.map((f) => [...acc, ...f.map((x) => ({ hit: x.hit, qty: x.qty, forLabel: diners.restLabel }))]) : rest > 0 ? fillers.map((f) => [...acc, { hit: f, qty: Math.ceil(rest / f.dish.serves), forLabel: diners.restLabel }]) : [acc];
          for (const lines of withRest) {
            // Same dish for the same diners -> one line. The same dish for different diners stays two
            // lines, so each says who it is for (the cart merges them; the gate checks the sum).
            const merged = new Map<string, Lines[number]>();
            for (const l of lines) {
              const k = `${l.hit.dish.id}|${l.forLabel ?? ""}`;
              const m = merged.get(k);
              if (m) m.qty += l.qty;
              else merged.set(k, { ...l });
            }
            const ls = [...merged.values()];
            combos.push(ls);
            const eaters = curryEaters(ls);
            const bread = sharedBreads[0];
            if (eaters > 0 && bread) combos.push([...ls, { hit: bread, qty: tableBreadQty(bread.dish, eaters), side: true, forLabel: GROUP_SHARED }]);
          }
        }
      }
    } else {
      if (!anchors.length) continue;
      for (const a of anchors) {
        const qty = Math.ceil(people / a.dish.serves);
        combos.push([{ hit: a, qty }]);
        const curry = a.dish.course === "main" && !/bowl|pizza|noodle|salad|soup|dosa|idli|sandwich|toast|pancake|oats|poha|upma|pav|puri|chilla|pesarattu|omelette|benedict|penne|pad thai/i.test(a.dish.name) && !IN_BREAD_RE.test(a.dish.name) && !SELF_CONTAINED_RE.test(a.dish.name);
        if (curry && breads.length && req.counted !== people) {
          combos.push([{ hit: a, qty }, { hit: breads[0]!, qty: breadQty(breads[0]!) }]);
        }
        if (people >= 2 && a.dish.serves === 1 && !req.cheapest && req.counted !== people) {
          for (const b of anchors) {
            if (b.dish.id <= a.dish.id || b.dish.serves !== 1 || b.dish.course === "combo" || a.dish.course === "combo") continue;
            // Round 28 (Steve, live): "2 log ke liye paneer butter masala" is that dish for two (with breads or rice),
            // never a second main nobody asked for. A pair stays only when both dishes were named.
            if (req.named?.length && !(req.named.includes(cleanName(a.dish.name)) && req.named.includes(cleanName(b.dish.name)))) continue;
            const each = Math.ceil(people / 2);
            const pair = [{ hit: a, qty: each }, { hit: b, qty: Math.max(1, people - each) }];
            combos.push(pair);
            const curryA = curry || (b.dish.course === "main" && !/bowl|pizza|noodle|salad|soup|dosa/i.test(b.dish.name) && !IN_BREAD_RE.test(b.dish.name) && !SELF_CONTAINED_RE.test(b.dish.name));
            if (curryA && breads.length && (a.dish.course === "main" || b.dish.course === "main")) {
              combos.push([...pair, { hit: breads[0]!, qty: breadQty(breads[0]!) }]);
            }
          }
        }
      }
    }
    // Round 23 (0017 #2): a table of 4 or more gets a few dishes that feed it (servings from `serves`, at most 3 of
    // one dish, breads at about 2 a head with a curry), next to the plain combos above (which the cap below trims).
    if (!parts.length && people >= 4 && !req.exact?.length && anchors.length) {
      const pool = anchors
        .filter((h) => h.dish.course !== "combo" || h.dish.serves <= people)
        .sort((a, b) => Number(askWords.length ? nameMatches(b, askWords) : 0) - Number(askWords.length ? nameMatches(a, askWords) : 0) || (b.dish.ordersThisWeek ?? 0) - (a.dish.ordersThisWeek ?? 0) || a.dish.pricePaise - b.dish.pricePaise);
      for (const fill of tableFills(pool, people)) {
        const lines: Lines = fill.map((f) => ({ hit: f.hit, qty: f.qty }));
        combos.push(lines);
        const eaters = curryEaters(fill);
        if (eaters > 0 && breads.length) combos.push([...lines, { hit: breads[0]!, qty: tableBreadQty(breads[0]!.dish, eaters), side: true }]);
      }
    }
    // Meals for 2+ with no base get the cheapest bread or plain rice; without one they are dropped.
    const rices = rh.filter((h) => h.dish.course === "rice" && h.dish.spiceLevel === 0 && !/biryani/i.test(h.dish.name) && (!req.light || isLightSide(h.dish))).sort((a, b) => Number(isProven(b.dish)) - Number(isProven(a.dish)) || a.dish.pricePaise - b.dish.pricePaise);
    const baseFix: Lines[] = [];
    // In a group, a shared side must suit every diner (a veg diner eats the bread too).
    const fixBread = parts.length ? sharedBreads[0] : breads[0];
    const fixRice = parts.length ? rices.filter(sharedOk)[0] : rices[0];
    const shared = parts.length ? { forLabel: GROUP_SHARED } : {};
    for (const lines of combos) {
      if (!mealMissingBase(lines.map((l) => l.hit.dish), people, req)) continue;
      if (fixBread) baseFix.push([...lines, { hit: fixBread, qty: breadQty(fixBread), side: true, ...shared }]);
      if (fixRice) baseFix.push([...lines, { hit: fixRice, qty: Math.ceil(people / fixRice.dish.serves), side: true, ...shared }]);
    }
    combos.push(...baseFix);
    // Round 22: the dish asked for leads its card ("butter chicken for two" heads with the Butter Chicken, not
    // the biryani paired with it): mains that match the ask more come first, sides stay where they are.
    if (req.named?.length || askWords.length) {
      const fit = (l: Lines[number]) => (isSideLine(l) ? -1 : (req.named?.includes(cleanName(l.hit.dish.name)) ? 10 : 0) + askWords.filter((k) => l.hit.dish.name.toLowerCase().includes(k)).length);
      for (let i = 0; i < combos.length; i++) {
        const ls = combos[i]!;
        const mains = ls.filter((l) => !isSideLine(l));
        if (mains.length >= 2 && mains.some((l) => fit(l) > fit(mains[0]!))) combos[i] = [...[...mains].sort((a, b) => fit(b) - fit(a)), ...ls.filter((l) => isSideLine(l))];
      }
    }
    // Round 7: the best combo with a different main dish, for a second row from this place.
    const scored: Candidate[] = [];
    const eta = etaMinutes(ctx, rh[0]!);
    for (const lines of combos) {
      if (mealMissingBase(lines.map((l) => l.hit.dish), people, req)) continue;
      if (req.keywords.length && !lines.some((l) => matchesKeywords(l.hit, req.keywords))) continue;
      if (!formOk(lines)) continue;
      if (!everyMainAsked(lines)) continue;
      const items = lines.reduce((n, l) => n + l.hit.dish.pricePaise * l.qty, 0);
      const est = estimateTotal(items, pack, km);
      // Round 29 (Steve): a budget is the food price (item total), as menus show it; the bill still shows every fee.
      if (req.budgetPaise && items > req.budgetPaise) continue;
      // Round 20: a floor ("more than 250"), with a little room: the quote is the final check.
      if (req.minBudgetPaise && est < req.minBudgetPaise - 1500) continue;
      const mains = lines.filter((l) => l.hit.dish.course !== "bread" && !l.side);
      const serves = mains.reduce((n, l) => n + l.hit.dish.serves * l.qty, 0);
      if (serves < people) continue;
      // Round 23 (0017 #2): a table of 4+ gets at most 3 of one dish (unless that dish was asked for) and servings
      // within heads + 30%.
      if (people >= 4 && !req.exact?.length) {
        const meal = mains.filter((l) => !isSideLine(l));
        // A dish the customer named ("dal makhani for 20") may go past 3 of one: that is what they asked for.
        const askedDish = (id: string) => meal.some((l) => l.hit.dish.id === id && (!!req.named?.includes(cleanName(l.hit.dish.name)) || (forms.length > 0 && formMatches(l.hit, forms)) || (askWords.length > 0 && askWords.some((k) => l.hit.dish.name.toLowerCase().includes(k)))));
        if (tooManyOfOne(meal.map((l) => ({ dish: l.hit.dish, qty: l.qty })), askedDish)) continue;
        if (serves > maxServings(people) && !meal.some((l) => askedDish(l.hit.dish.id))) continue;
      }
      let score = 0;
      const avgSpice = mains.reduce((n, l) => n + l.hit.dish.spiceLevel, 0) / mains.length;
      if (!parts.length) score -= 2 * Math.abs(avgSpice - target);
      if (req.keywords.length) {
        score += 4 * mains.filter((l) => matchesKeywords(l.hit, req.keywords)).length;
        score += 3 * mains.filter((l) => nameMatches(l.hit, req.keywords)).length;
        // "chicken biryani": a dish named with every word beats one with only "chicken".
        score += 6 * Math.max(0, Math.max(0, ...mains.map((l) => req.keywords.filter((k) => l.hit.dish.name.toLowerCase().includes(k)).length)) - 1);
      }
      for (const l of mains) {
        const t = dishText(l.hit);
        if (likes.some((x) => t.includes(x))) score += 1.5;
        if (dislikes.some((x) => t.includes(x))) score -= 4;
        if (lovedNote(notes, l.hit.dish.id)) score += 1.5; // round 8: a nudge only, never a filter
        if (req.meal === "dinner" && l.hit.dish.tags.includes("dinner")) score += 0.5;
        if (req.meal !== "breakfast" && l.hit.dish.tags.includes("breakfast") && !l.hit.dish.tags.includes("dinner")) score -= 1;
        if (req.meal === "breakfast" && l.hit.dish.tags.includes("breakfast")) score += 2;
        if (req.light && isLight(l.hit.dish)) score += 1;
        if (req.heavy && (l.hit.dish.course === "combo" || /thali|biryani|meals/i.test(l.hit.dish.name))) score += 1;
      }
      if (lines.some((l) => l.hit.dish.course === "bread" || l.side)) score += 1;
      score -= 1.5 * mains.filter((l) => l.hit.dish.course === "starter" && !req.light && !snackMeal).length;
      score -= 0.5 * Math.max(0, serves - people);
      score -= 0.3 * km;
      if (req.fastest) score -= (req.keywords.length ? 0.1 : 0.5) * eta;
      if (req.named?.length) score += 8 * mains.filter((l) => req.named!.includes(cleanName(l.hit.dish.name))).length;
      // Round 24 (0019 #5): a named attribute ("wheat bun", "soupy") in the dish's name, tags or description ranks first.
      if (req.attrs?.length) score += 6 * mains.filter((l) => attrMatches(l.hit, req.attrs!)).length + 4 * mains.filter((l) => attrMatches({ dish: { name: l.hit.dish.name, tags: l.hit.dish.tags } }, req.attrs!)).length;
      if (req.attrs?.length) score -= 8 * mains.filter((l) => attrAvoids(l.hit.dish.name, req.attrs)).length;
      // Round 23: "tikka masala" is closest to the North Indian masala gravies, not an Indo-Chinese chilli gravy.
      if (req.gravy) score += 4 * mains.filter((l) => /tikka masala|butter masala|makhani|kadai|kadhai|lababdar|do pyaza|korma/i.test(l.hit.dish.name)).length - 4 * mains.filter((l) => /chilli|manchurian|schezwan|noodles/i.test(l.hit.dish.name)).length;
      // Round 23 (0017 #9): "kuch meetha" leads with plain sweets (gulab jamun, rasmalai), never a chilli sorbet.
      if (dessertMeal && !req.kindAsk && req.keywords.every((k) => k === "sweet" || k === "dessert" || k === "mithai")) {
        score += 2.5 * mains.filter((l) => l.hit.dish.kind === "dessert_other" || [...SWEET_WORDS].some((w) => l.hit.dish.name.toLowerCase().includes(w))).length;
        score -= 3 * mains.filter((l) => /\b(?:chilli|chili|pepper|jalapeno|masala)\b/i.test(l.hit.dish.name)).length;
        // Round 24: a sweet ask leads with a dessert, not a breakfast combo that is half savoury (Chow Chow Bath).
        score -= 3 * mains.filter((l) => l.hit.dish.course === "combo" && !l.hit.dish.tags.includes("party")).length;
      }
      if (snackMeal) {
        score += 2 * mains.filter((l) => l.hit.dish.course === "starter" || /chaat|street food|party/.test(l.hit.dish.tags.join(" "))).length;
        score -= 2 * mains.filter((l) => l.hit.dish.course === "combo" || l.hit.dish.course === "rice" || WET_RE.test(l.hit.dish.name)).length;
      }
      if (req.cheaper || req.cheapest) score -= (req.cheapest ? 10 : 1) * (est / 10000);
      else if (req.budgetPaise) {
        score += 2 * (est / req.budgetPaise); // a fuller meal for the money
        // Round 29b: but never a worse dish just for spending more of the cap (a 3.9 at ₹199 over a 4.7 at ₹149).
        score += 1.5 * mains.reduce((n, l) => n + ((ratingOf(l.hit.dish, l.hit.restaurant) ?? 4) - 4), 0) / mains.length;
      }
      else if (softBudget && est > softBudget && !req.minBudgetPaise) score -= 2;
      const cand = { restaurantId: rid, restaurantName: rh[0]!.restaurant.name, lines, estPaise: est, score, isUsual: false };
      scored.push(cand);
    }
    all.push(...scored);
    for (const c of scored) {
      if (!c.lines.some((l) => !l.side && lovedNote(notes, l.hit.dish.id))) continue;
      if (!loved || c.score > loved.score) loved = c;
    }
    kitchenScored.push(scored);
  }
  // Round 27: today's proven favourites lead. A card whose main is a new, thinly rated dish leads only when it fits
  // the ask better than every proven card (more of the asked words or the exact name in it, or cheaper for
  // "cheapest"), or when no proven card fits at all. Never by being nearer.
  // The fit that lets a new dish lead counts the asked words in the dish's name, tags and kitchen cuisines (so a
  // new "Punjabi Aloo Samosa" never out-fits a dish from a North Indian kitchen for "north indian").
  const leadFit = (lines: Lines) =>
    Math.max(0, ...feedingLines(lines).map((l) => (req.named?.includes(cleanName(l.hit.dish.name)) ? 10 : 0) + askWords.filter((k) => dishText(l.hit).includes(k)).length + (req.attrs?.length && attrMatches(l.hit, req.attrs) ? 1 : 0)));
  const lead = provenLead(all, req, leadFit);
  const before = (a: Candidate, b: Candidate) => lead(b) - lead(a) || better(a, b);
  for (const scored of kitchenScored) {
    let best: Candidate | undefined;
    for (const cand of scored) {
      if (!best || lead(cand) > lead(best)) {
        best = cand;
        continue;
      }
      if (lead(cand) < lead(best)) continue;
      if (req.cheapest ? better(cand, best) < 0 : cand.score > best.score + 1e-9 || (Math.abs(cand.score - best.score) <= 1e-9 && trustOf(cand) > trustOf(best))) best = cand;
    }
    if (best) {
      candidates.push(best);
      const key = mainKey(best);
      // A runner-up must carry the asked-for dish as fully as the best does (no Veg Stew for "chicken stew").
      const bestFit = linesFit(best.lines);
      const b0 = best;
      const second = scored
        .filter((c) => c !== b0 && mainKey(c) !== key && linesFit(c.lines) >= bestFit)
        .sort(before)[0];
      if (second) alternates.push(second);
    }
  }
  candidates.sort(before);
  alternates.sort(before);
  all.sort(before);
  // Round 22: a dish named by its full name ("butter chicken") keeps its company: kitchens without it offer the
  // same kind of dish (a curry), never a burger, when there are at least two of those.
  if (req.named?.length && !req.kindAsk) {
    const mainOf = (c: Candidate) => (c.lines.find((l) => !isSideLine(l)) ?? c.lines[0])?.hit.dish;
    const namedKinds = new Set(candidates.flatMap((c) => c.lines.filter((l) => req.named!.includes(cleanName(l.hit.dish.name))).map((l) => l.hit.dish.kind)).filter((k): k is NonNullable<typeof k> => !!k));
    if (namedKinds.size) {
      const keep = (c: Candidate) => c.lines.some((l) => req.named!.includes(cleanName(l.hit.dish.name))) || namedKinds.has(mainOf(c)?.kind as never);
      if (candidates.filter(keep).length >= 3) {
        const k = candidates.filter(keep);
        candidates.length = 0;
        candidates.push(...k);
        const a = alternates.filter(keep);
        alternates.length = 0;
        alternates.push(...a);
        const b = all.filter(keep);
        all.length = 0;
        all.push(...b);
      }
    }
  }
  // Round 20: a sort the customer chose ranks every list (ties: best fit).
  if (req.sortBy && req.sortBy !== "cheapest") {
    const by = (a: Candidate, b: Candidate) => sortValue(ctx, a, req.sortBy!) - sortValue(ctx, b, req.sortBy!) || better(a, b);
    candidates.sort(by);
    alternates.sort(by);
    all.sort(by);
  }
  if (req.fastest) {
    // Round 27: the fastest of the cards that may lead (proven, or a better fit); new dishes only when none may.
    const leading = candidates.filter((c) => lead(c) === 1);
    const fast = fastestOnly(ctx, hits, leading.length ? leading : candidates);
    const ids = new Set(fast.map((c) => c.restaurantId));
    return { req, people, candidates: fast, alternates: alternates.filter((c) => ids.has(c.restaurantId)), restaurantIds, loved: loved && ids.has(loved.restaurantId) ? loved : undefined, all: all.filter((c) => ids.has(c.restaurantId)), lead };
  }
  return { req, people, candidates, alternates, restaurantIds, loved, all, lead };
}

/** Round 27: the lines that feed people (not a side, a bread or a drink); a dessert counts when it is the meal. */
function feedingLines(lines: Candidate["lines"]): Candidate["lines"] {
  const m = lines.filter((l) => !l.side && l.hit.dish.course !== "bread" && l.hit.dish.course !== "drink");
  return m.length ? m : lines;
}

/** Round 27: every dish that feeds people on the card is proven (isProven). */
export function provenCard(c: Candidate): boolean {
  return feedingLines(c.lines).every((l) => isProven(l.hit.dish));
}

/**
 * Round 27: 1 when a card may lead: it is proven, or it fits the ask better than every proven card (a higher
 * `fit`: the exact name or more of the asked words; or cheaper, for "cheapest"), or there is no proven card.
 * 0 otherwise: it still shows, after the proven ones.
 */
export function provenLead(all: Candidate[], req: Pick<ParsedRequest, "cheapest">, fit: (lines: Candidate["lines"]) => number): (c: Candidate) => number {
  const proven = all.filter(provenCard);
  if (!proven.length || proven.length === all.length) return () => 1;
  const bestFit = Math.max(...proven.map((c) => fit(c.lines)));
  const floor = Math.min(...proven.map((c) => c.estPaise));
  const memo = new Map<Candidate, number>();
  return (c) => {
    let v = memo.get(c);
    if (v === undefined) memo.set(c, (v = provenCard(c) || fit(c.lines) > bestFit || (!!req.cheapest && c.estPaise < floor) ? 1 : 0));
    return v;
  };
}

/** Round 22: the relevance words of a kind ask: what was said besides the kind ("chocolate", "paneer", "malai"). */
export function kindQualifiers(req: ParsedRequest): string[] {
  // Kind words are not qualifiers ("cake" in "chocolate cake"); whatever else was said stays one.
  return [...new Set([...req.keywords, ...(req.dishForms ?? [])])].filter((k) => k.length > 2 && !NONVEG_GENERIC.has(k) && !KIND_NOISE.test(k) && !k.split(" ").every((w) => KIND_NOISE.test(w)));
}
const NONVEG_GENERIC = new Set(["non veg", "veg", "food", "dish", "dishes", "something", "order"]);

/** Round 22: request filters that are not the kind itself (eggless, keto, light, spice said). */
export function kindExtrasOk(h: DishHit, req: ParsedRequest): boolean {
  if (req.eggless && (h.dish.allergens.includes("egg") || h.dish.diet === "egg")) return false;
  if (req.needTags?.length && !req.needTags.every((t) => h.dish.tags.includes(t))) return false;
  if (req.light && !isLight(h.dish)) return false;
  return true;
}

/**
 * Spread a ranked list: each next pick is the best one from a kitchen (and with a dish name, and for a mixed ask
 * a kind) used least so far. Kitchens and names rotate; no kitchen comes back before every other has had a turn.
 */
export function spreadCandidates(list: Candidate[], mixed = false): Candidate[] {
  const byKitchen = new Map<string, number>();
  const byName = new Map<string, number>();
  // "Chinese" means noodles, rice and manchurian first; the chef's specials come after.
  const byKind = new Map<string, number>(mixed ? [["chinese_other", 1]] : []);
  const nameOf = (c: Candidate) => cleanName(c.lines[0]!.hit.dish.name).replace(/\b(?:regular|medium|large|small|inch|\d+|pcs|g|kg|ml|box|of|single|scoop|tub)\b/g, "").replace(/\s+/g, " ").trim();
  const kindKey = (c: Candidate) => kindOf(c.lines[0]!.hit.dish) ?? "";
  const left = list.slice(0, 400);
  const out: Candidate[] = [];
  while (left.length) {
    let bi = 0;
    let bk: number[] | undefined;
    for (let i = 0; i < left.length; i++) {
      const c = left[i]!;
      const k = [byKitchen.get(c.restaurantId) ?? 0, mixed ? (byKind.get(kindKey(c)) ?? 0) : 0, byName.get(nameOf(c)) ?? 0];
      if (!bk || k[0]! < bk[0]! || (k[0] === bk[0] && (k[1]! < bk[1]! || (k[1] === bk[1] && k[2]! < bk[2]!)))) {
        bk = k;
        bi = i;
        if (k[0] === 0 && k[1] === 0 && k[2] === 0) break;
      }
    }
    const c = left.splice(bi, 1)[0]!;
    out.push(c);
    byKitchen.set(c.restaurantId, (byKitchen.get(c.restaurantId) ?? 0) + 1);
    byName.set(nameOf(c), (byName.get(nameOf(c)) ?? 0) + 1);
    byKind.set(kindKey(c), (byKind.get(kindKey(c)) ?? 0) + 1);
  }
  return out.concat(list.slice(400));
}

function planKinds(
  ctx: PlanContext,
  req: ParsedRequest,
  byRest: Map<string, DishHit[]>,
  people: number,
  o: { spiceMin: number; spiceMax: number; target: number; notes: ReturnType<GuardedTools["notes"]>; trustOf: (c: Candidate) => number; likes: string[]; dislikes: string[] },
): { candidates: Candidate[]; alternates: Candidate[]; all: Candidate[]; loved?: Candidate; lead: (c: Candidate) => number } {
  const ka = req.kindAsk!;
  const quals = kindQualifiers(req);
  const saidSpice = req.spice?.source === "said";
  const fits: DishHit[] = [];
  for (const rh of byRest.values()) for (const h of rh) if (kindMatches(h.dish, ka) && kindExtrasOk(h, req) && (!saidSpice || (h.dish.spiceLevel >= o.spiceMin && h.dish.spiceLevel <= o.spiceMax))) fits.push(h);
  // A flavour or filling said with the kind ("chocolate cake", "paneer momos") is hard when the menu has it.
  const nameHas = (h: DishHit, k: string) => new RegExp(`(?:^|[^a-z])${escapeRe(k)}`).test(`${h.dish.name} ${h.dish.tags.join(" ")}`.toLowerCase());
  const hasAll = (h: DishHit) => quals.every((k) => nameHas(h, k));
  const hasSome = (h: DishHit) => quals.some((k) => nameHas(h, k));
  const need = !quals.length ? () => true : fits.some(hasAll) ? hasAll : fits.some(hasSome) ? hasSome : () => true;
  const isNamed = (h: DishHit) => !!req.named?.includes(cleanName(h.dish.name));
  const scoreOf = (lines: Lines, est: number, km: number): number => {
    const mains = lines.map((l) => l.hit);
    let score = 0;
    for (const h of mains) {
      score += 6 * quals.filter((k) => nameHas(h, k)).length;
      if (isNamed(h)) score += 8;
      // The kind word in the dish's own name ranks a plain "Masala Dosa" above a combo that contains one.
      if (new RegExp(`\\b${escapeRe(ka.label.replace(/s$/, ""))}`, "i").test(h.dish.name)) score += 1;
      const t = dishText(h);
      if (o.likes.some((x) => t.includes(x))) score += 1;
      if (o.dislikes.some((x) => t.includes(x))) score -= 3;
      if (lovedNote(o.notes, h.dish.id)) score += 1;
      if (saidSpice) score -= Math.abs(h.dish.spiceLevel - o.target);
    }
    // Sized right: the cake whose size is closest to the table, the pizza count that wastes least.
    const d0 = mains[0]!.dish;
    const k0 = kindOf(d0);
    if ((k0 === "cake" || k0 === "cheesecake") && (people > 1 || ka.whole)) score -= 0.5 * Math.abs(cakeFeeds(weightOf(d0), d0.serves).lo - Math.max(people, ka.whole ? 4 : 1));
    if (people === 1 && !ka.whole) score -= 0.3 * Math.max(0, d0.serves - 1);
    score -= 0.3 * km;
    if (req.cheaper || req.cheapest) score -= (req.cheapest ? 10 : 1) * (est / 10000);
    else if (req.budgetPaise) score += est / req.budgetPaise;
    return score;
  };
  const all: Candidate[] = [];
  const perKitchen: Candidate[][] = [];
  const bestBy = new Map<string, Candidate>();
  const secondBy = new Map<string, Candidate>();
  let loved: Candidate | undefined;
  const byR = new Map<string, DishHit[]>();
  for (const h of fits) if (need(h)) (byR.get(h.restaurant.id) ?? byR.set(h.restaurant.id, []).get(h.restaurant.id)!).push(h);
  for (const [rid, rh] of byR) {
    const km = rh[0]!.distanceKm;
    const pack = ctx.packagingPaise(rid);
    const combos: Lines[] = [];
    for (const h of rh) {
      const qty = qtyFor(h.dish, people, ka);
      if (qty < 1 || qty > 20) continue;
      combos.push([{ hit: h, qty }]);
    }
    // Two pizzas of one size for a table: a mix of two (2 mediums: one of each), the best few only.
    if (ka.kinds.includes("pizza") && people >= 3) {
      const singles = combos.filter((c) => c[0]!.qty >= 2).sort((a, b) => b[0]!.hit.dish.pricePaise - a[0]!.hit.dish.pricePaise).slice(0, 4);
      for (let i = 0; i < singles.length; i++) {
        for (let j = i + 1; j < singles.length; j++) {
          const a = singles[i]![0]!;
          const b = singles[j]![0]!;
          if (sizeOf(a.hit.dish) !== sizeOf(b.hit.dish)) continue;
          combos.push([{ hit: a.hit, qty: Math.ceil(a.qty / 2) }, { hit: b.hit, qty: Math.floor(a.qty / 2) }]);
        }
      }
    }
    const scored: Candidate[] = [];
    for (const lines of combos) {
      const items = lines.reduce((n, l) => n + l.hit.dish.pricePaise * l.qty, 0);
      const est = estimateTotal(items, pack, km);
      // Round 29 (Steve): a budget is the food price (item total), as menus show it; the bill still shows every fee.
      // Said "all in" / "total": the estimated whole bill (the quote is the final check).
      if (req.budgetPaise && (isAllIn(ctx.tools.state) ? est : items) > req.budgetPaise) continue;
      if (req.minBudgetPaise && est < req.minBudgetPaise - 1500) continue;
      scored.push({ restaurantId: rid, restaurantName: rh[0]!.restaurant.name, lines, estPaise: est, score: scoreOf(lines, est, km), isUsual: false });
    }
    if (!scored.length) continue;
    all.push(...scored);
    perKitchen.push(scored);
  }
  // Round 27: proven dishes lead; a new one only when it fits the ask better (its name, or more of the words said).
  const lead = provenLead(all, req, (lines) => Math.max(0, ...lines.map((l) => (isNamed(l.hit) ? 10 : 0) + quals.filter((k) => dishText(l.hit).includes(k)).length)));
  const better0 = req.cheapest ? (a: Candidate, b: Candidate) => a.estPaise - b.estPaise || b.score - a.score : (a: Candidate, b: Candidate) => b.score - a.score || o.trustOf(b) - o.trustOf(a) || a.estPaise - b.estPaise;
  const rank = (a: Candidate, b: Candidate) => lead(b) - lead(a) || better0(a, b);
  for (const scored of perKitchen) {
    const rid = scored[0]!.restaurantId;
    scored.sort(rank);
    bestBy.set(rid, scored[0]!);
    const key0 = cleanName(scored[0]!.lines[0]!.hit.dish.name);
    const second = scored.find((c) => cleanName(c.lines[0]!.hit.dish.name) !== key0);
    if (second) secondBy.set(rid, second);
    for (const c of scored) if (c.lines.some((l) => lovedNote(o.notes, l.hit.dish.id)) && (!loved || c.score > loved.score)) loved = c;
  }
  all.sort(rank);
  if (req.cheapest) return { candidates: [...bestBy.values()].sort(rank), alternates: [...secondBy.values()].sort(rank), all, loved, lead };
  // One row per kitchen, picked from the spread list: each kitchen's best dish whose name (and, for a mixed ask,
  // kind) is not on an earlier row yet, so three kitchens never show three "Masala Dosa" or three fried rices.
  const spread = spreadCandidates(all, !!ka.mixed);
  const first = new Map<string, Candidate>();
  for (const c of spread) if (!first.has(c.restaurantId)) first.set(c.restaurantId, c);
  const candidates = [...first.values()];
  const alternates = [...secondBy.values()].filter((c) => !candidates.includes(c)).sort(rank);
  return { candidates, alternates, all: spread, loved, lead };
}

/** Round 20: cards in the customer's sort (stable: the planner's order breaks ties). */
export function sortCards(tools: GuardedTools, cards: OptionCard[], key: SortKey): OptionCard[] {
  const val = (c: OptionCard): number => {
    const d = cardMain(tools, c);
    switch (key) {
      case "nearest":
        return tools.distanceKm(c.restaurant.id);
      case "fastest":
        return c.eta.maxMinutes * 1000 + c.eta.minMinutes;
      case "cheapest":
        return c.bill.grandTotalPaise;
      case "rating":
        return -(d?.rating ?? 0) * 100000 - (d?.ratingCount ?? 0);
      case "popular":
        return -(d?.ordersThisWeek ?? 0);
    }
  };
  return cards.map((c, i) => ({ c, i, v: val(c) })).sort((a, b) => a.v - b.v || a.i - b.i).map((x) => x.c);
}

/** The main dish of a card (sides, bread and drinks skipped). */
export function cardMain(tools: GuardedTools, c: OptionCard) {
  const id = c.dishes.find((d) => !["bread", "drink", "side", "dessert"].includes(tools.dishCourse(d.dishId) ?? "main"))?.dishId ?? c.dishes[0]?.dishId;
  return id ? tools.dish(id) : undefined;
}

/** Round 20: the value a sort ranks by, lowest first (ratings and orders negated). From the menu data only. */
export function sortValue(ctx: PlanContext, c: Candidate, key: SortKey): number {
  const main = c.lines.find((l) => !l.side && !["bread", "drink", "side", "dessert"].includes(l.hit.dish.course)) ?? c.lines[0]!;
  switch (key) {
    case "nearest":
      return main.hit.distanceKm;
    case "fastest":
      return etaMinutes(ctx, main.hit);
    case "cheapest":
      return c.estPaise;
    case "rating":
      // Round 25: the rating the card shows (the dish's, else the kitchen's), the same one the Ask filters on.
      return -(ratingOf(main.hit.dish, main.hit.restaurant) ?? 0) * 100000 - (main.hit.dish.ratingCount ?? 0);
    case "popular":
      return -(main.hit.dish.ordersThisWeek ?? 0);
  }
}

/**
 * "Fastest", "jaldi", "within 30 min": only the quickest kitchens to the door. Restaurants are ranked by
 * ETA (prep + distance, the contract's formula); cards come from the fastest two, widening one at a
 * time only when none of those has anything that fits. Within that set, quickest first.
 */
function fastestOnly(ctx: PlanContext, hits: DishHit[], candidates: Candidate[]): Candidate[] {
  const eta = new Map<string, number>();
  for (const h of hits) if (!eta.has(h.restaurant.id)) eta.set(h.restaurant.id, etaMinutes(ctx, h));
  const ranked = [...eta.values()].sort((a, b) => a - b);
  for (let n = 2; n <= ranked.length; n++) {
    const cutoff = ranked[n - 1]!;
    const fast = candidates.filter((c) => (eta.get(c.restaurantId) ?? Infinity) <= cutoff);
    if (fast.length) return fast.sort((a, b) => eta.get(a.restaurantId)! - eta.get(b.restaurantId)! || b.score - a.score);
  }
  return candidates;
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

function peopleWords(n: number): string {
  return n === 1 ? "for one" : n === 2 ? "for two" : `for ${n}`;
}

const SPICE_WORD = ["no spice", "mild", "medium spice", "hot", "very hot"];

export function headlineFor(c0: { lines: Array<{ name: string; qty: number }> }, people: number): string {
  // Round 23 review: a dish over 20 travels as two cart lines (20 + rest); the headline says it once, summed.
  const merged = new Map<string, { name: string; qty: number }>();
  for (const l of c0.lines) {
    const m = merged.get(l.name);
    if (m) m.qty += l.qty;
    else merged.set(l.name, { name: l.name, qty: l.qty });
  }
  // Breads, raita and drinks never lead the headline ("Butter Naan x8 + ..." read as a bread order).
  const sideName = (n: string) => /\b(?:naan|roti|rotis|paratha|parotta|kulcha|phulka|chapati|chapathi|bread|pav|raita|papad|coke|cola|soda|lassi|chaas|buttermilk|water|juice)\b/i.test(n) && !/\b(?:biryani|thali|combo|curry|masala|meal)\b/i.test(n);
  const all = [...merged.values()];
  const c = { lines: all.some((l) => !sideName(l.name)) ? [...all.filter((l) => !sideName(l.name)), ...all.filter((l) => sideName(l.name))] : all };
  const [a, b] = c.lines;
  if (!a) return "Your order";
  if (c.lines.length === 1) return a.qty > 1 && people > 1 ? `${a.name} x${a.qty}` : `${a.name}${people > 1 && !/two|2\)/i.test(a.name) ? ` ${peopleWords(people)}` : ""}`;
  // Counts are part of the truth: "Chicken Dum Biryani x2 + Fresh Lime Soda", never a hidden x2.
  const n = (l: { name: string; qty: number }) => (l.qty > 1 ? `${l.name} x${l.qty}` : l.name);
  return `${n(a)} + ${n(b!)}${c.lines.length > 2 ? " + more" : ""}`;
}

function whyFor(q: Quote, spice: number, extra: string[], saidSpice: boolean): string {
  const s = spice > 0 || saidSpice ? [SPICE_WORD[Math.round(spice)] ?? "medium spice"] : [];
  return [...s, `${rupees(q.bill.grandTotalPaise)} all in`, `${formatEta(q)}`, ...extra].join(", ");
}

/**
 * How much of what was asked a card's main dishes carry by name: the most asked words any one main
 * dish has in its name ("Butter Chicken" has both of "butter chicken"; a Chicken Biryani has one).
 * Ranking uses this before the match score, so the hero is always the dish that was asked for.
 */
function askedFit(tools: GuardedTools, req: ParsedRequest): ((c: OptionCard) => number) | undefined {
  const words = [...new Set([...req.keywords, ...(req.dishForms ?? [])])].filter((k) => k.length > 2);
  const named = req.named ?? [];
  if (!words.length && !named.length) return undefined;
  return (c) => {
    // Round 10: a cuisine word ("lebanese", "korean") is met by the kitchen itself, not only by a dish
    // that happens to carry the word in its name ("Lebanese Rice" must not push out a whole mezze house).
    const cuisines = (tools.restaurant(c.restaurant.id)?.cuisines ?? []).map((x) => x.toLowerCase());
    const byKitchen = words.filter((k) => cuisines.some((x) => x === k || x.includes(k))).length;
    return Math.max(
      byKitchen,
      ...c.dishes
        .filter((d) => !["bread", "drink", "side", "dessert"].includes(tools.dishCourse(d.dishId) ?? "main"))
        .map((d) => (named.includes(cleanName(d.name)) ? 10 : 0) + words.filter((k) => new RegExp(`\\b${escapeRe(k)}`).test(d.name.toLowerCase())).length),
    );
  };
}

/**
 * Round 24 (0019 #5): what the customer described steers the order, after what they named. A card whose main dish
 * carries the attribute ("wheat bun", "soupy") moves up, name before description; a sweet ask puts a plain dessert
 * above a half-savoury combo. A stable sort: nothing is dropped, and every other order is kept.
 */
/** Round 27: 1 for a card whose main dishes are all proven (isProven), else 0; undefined when that tells no cards apart. */
export function cardLead(tools: GuardedTools, cards: OptionCard[]): ((c: OptionCard) => number) | undefined {
  const proven = (c: OptionCard) =>
    c.dishes.filter((d) => !["bread", "drink", "side"].includes(tools.dishCourse(d.dishId) ?? "main")).every((d) => isProven(tools.dish(d.dishId) ?? {}));
  const memo = new Map(cards.map((c) => [c.optionId, proven(c) ? 1 : 0] as const));
  const n = [...memo.values()].filter((v) => v === 1).length;
  if (!n || n === cards.length) return undefined;
  return (c) => memo.get(c.optionId) ?? 1;
}

function steerByAsk(tools: GuardedTools, cards: OptionCard[], req: ParsedRequest): OptionCard[] {
  const sweet = req.meal === "dessert" && !req.kindAsk && !req.keywords.length;
  if (!req.attrs?.length && !sweet) return cards;
  const val = (c: OptionCard): number => {
    let v = 0;
    const ds = c.dishes.map((d) => tools.dish(d.dishId)).filter((d): d is NonNullable<typeof d> => !!d);
    const mains = ds.filter((d) => !["bread", "drink", "side"].includes(d.course));
    if (req.attrs?.length) {
      if (mains.some((d) => attrAvoids(d.name, req.attrs))) v -= 3;
      if (mains.some((d) => attrMatches({ dish: { name: d.name, tags: d.tags } }, req.attrs!))) v += 2;
      else if (mains.some((d) => attrMatches({ dish: d }, req.attrs!))) v += 1;
    }
    if (sweet && mains.length && mains.every((d) => d.course === "dessert")) v += 1;
    return v;
  };
  return cards.map((c, i) => ({ c, i, v: val(c) })).sort((a, b) => b.v - a.v || a.i - b.i).map((x) => x.c);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Most rows a choice reply returns (decision 0004: one hero plus up to six). */
export const MAX_OPTIONS = 7;

/**
 * Quotes the best candidates and hydrates cards. Only what is returned is quoted (plus any that
 * fail a guard or the budget, which are skipped).
 * max <= 2: the best from different restaurants (the old two-card behaviour).
 * max > 2 (round 7): different restaurants first, the cheapest and the closest kept in the set
 * so the price and ETA sorts mean something, then a second dish from places already shown,
 * never more than two rows from one restaurant.
 */
export function quoteTopOptions(tools: GuardedTools, plan: Plan, max = 2, exclude = new Set<string>()): OptionCard[] {
  const cards: OptionCard[] = [];
  const used = new Map<string, number>();
  const usualRests = new Set(tools.getUsuals().map((u) => u.restaurantId));
  const pool = plan.candidates.filter((c) => !exclude.has(c.restaurantId));
  let order: Candidate[] = pool;
  // Round 17: a kitchen asked for by name ("burgers from Benne Crust") shows that kitchen's fitting dishes,
  // one row per main dish, as many as asked: the two-rows-per-place rule is for lists across kitchens.
  const onlyR = new Set(plan.req.onlyRestaurantIds ?? []);
  if (onlyR.size && max > 1) {
    const seenMain = new Set<string>();
    for (const c of plan.all ?? pool) {
      if (cards.length >= max || !onlyR.has(c.restaurantId) || exclude.has(c.restaurantId)) continue;
      const k = mainKey(c);
      if (seenMain.has(k)) continue;
      const card = quoteCandidate(tools, plan, c, usualRests);
      if (card) {
        seenMain.add(k);
        cards.push(card);
      }
    }
    return cards;
  }
  if (max > 2) {
    const chosen = pool.slice(0, max);
    // Only a near-the-cut candidate may be swapped in, so variety never brings in a weak meal.
    const cut = chosen[chosen.length - 1]?.score ?? 0;
    const swapIn = (c: Candidate | undefined, at: number) => {
      if (!c || chosen.includes(c) || chosen.length < max || c.score < cut - 2) return;
      chosen[at] = c;
    };
    swapIn([...pool].sort((a, b) => a.estPaise - b.estPaise)[0], max - 1);
    swapIn([...pool].sort((a, b) => a.lines[0]!.hit.distanceKm - b.lines[0]!.hit.distanceKm)[0], max - 2);
    const alts = (plan.alternates ?? []).filter((c) => !exclude.has(c.restaurantId));
    order = [...chosen, ...pool.filter((c) => !chosen.includes(c)), ...alts];
  }
  /** Quote one candidate into a card, or undefined when any last check fails. */
  const make = (c: Candidate, n: number): OptionCard | undefined => {
    const card = quoteCandidate(tools, plan, c, usualRests);
    if (card) used.set(c.restaurantId, n + 1);
    return card;
  };
  for (const c of order) {
    if (cards.length >= max) break;
    const n = used.get(c.restaurantId) ?? 0;
    // A second row from one place only once every first row is in, and never a third.
    if (max <= 2 ? n >= 1 : n >= 2 || (n === 1 && !plan.alternates?.includes(c))) continue;
    if (n === 0 && plan.alternates?.includes(c)) continue;
    const card = make(c, n);
    if (card) cards.push(card);
  }
  // Decision 0008 (later calls): a dish the customer loved keeps one row when it fits the ask. Never the hero.
  const lovedIds = new Set((plan.loved?.lines ?? []).filter((l) => !l.side).map((l) => l.hit.dish.id));
  const hasLoved = (card: OptionCard) => card.dishes.some((d) => lovedIds.has(d.dishId));
  const already = cards.find(hasLoved);
  if (already) plan.lovedOptionId = already.optionId;
  else if (plan.loved && max > 2 && cards.length >= 1 && !exclude.has(plan.loved.restaurantId)) {
    const n = used.get(plan.loved.restaurantId) ?? 0;
    // A full list gives up its last row; a kitchen never gets a third row.
    const drop = cards.length >= max ? cards[cards.length - 1]! : undefined;
    const freed = drop && drop.restaurant.id === plan.loved.restaurantId ? 1 : 0;
    if (n - freed < 2) {
      const card = make(plan.loved, n - freed);
      if (card) {
        if (drop) {
          cards.pop();
          tools.state.options.delete(drop.optionId);
          if (!freed) used.set(drop.restaurant.id, Math.max(0, (used.get(drop.restaurant.id) ?? 1) - 1));
        }
        cards.push(card);
        plan.lovedOptionId = card.optionId;
      }
    }
  }
  return cards;
}

/**
 * Round 13: quotes one planned candidate into a card (the same checks and words as the list), or
 * undefined when a last check fails. Used by the list and by the thread's "more".
 */
export function quoteCandidate(tools: GuardedTools, plan: Plan, c: Candidate, usualRests = new Set(tools.getUsuals().map((u) => u.restaurantId))): OptionCard | undefined {
  if (mealMissingBase(c.lines.map((l) => l.hit.dish), plan.people, plan.req)) return undefined;
  let q: Quote;
  try {
    const cart = tools.buildCart(c.restaurantId, splitLines(c.lines.map((l) => ({ dishId: l.hit.dish.id, qty: l.qty }))));
    q = tools.quote(cart.id);
  } catch {
    return undefined;
  }
  if (plan.req.budgetPaise && spendPaise(tools.state, q.bill) > plan.req.budgetPaise) return undefined;
  // Round 20: the quote's own numbers decide a floor and a time limit.
  if (plan.req.minBudgetPaise && q.bill.grandTotalPaise < plan.req.minBudgetPaise) return undefined;
  if (plan.req.maxEtaMin && q.eta.maxMinutes > plan.req.maxEtaMin) return undefined;
  // Round 8: a group card says who each dish is for, and passes the service's hard gate first.
  let group: OptionCard["group"];
  const parts = plan.req.parts ?? [];
  if (parts.length && plan.people >= GROUP_MIN && plan.people <= GROUP_MAX) {
    const { diners } = groupDiners(parts, plan.people);
    group = buildGroup(tools, splitLines(c.lines.map((l) => ({ dishId: l.hit.dish.id, qty: l.qty, forLabel: l.forLabel ?? GROUP_SHARED }))), diners, plan.people, q, plan.req.budgetPaise);
    // A diet need makes the gate mandatory; spice-only parts ("mild for the kids") show without it.
    if (!group && hasDietNeed(parts)) return undefined;
  } else if (hasDietNeed(parts)) return undefined; // a diet need outside 2-6 is never shown unchecked
  const mains = c.lines.filter((l) => l.hit.dish.course !== "bread" && !l.side);
  const spice = mains.reduce((n, l) => n + l.hit.dish.spiceLevel, 0) / Math.max(1, mains.length);
  const extra: string[] = [];
  if (usualRests.has(c.restaurantId)) extra.push("a place you order from");
  else if (c.lines[0]!.hit.distanceKm <= 2) extra.push(`${c.lines[0]!.hit.distanceKm} km away`);
  const card = tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, plan.people), whyFor(q, spice, extra, !!plan.req.spice));
  if (group) {
    card.group = group;
    tools.state.options.get(card.optionId)!.group = group;
  }
  return card;
}

const COURSE_ORDER: Course[] = ["combo", "main", "rice", "starter", "side", "bread", "dessert", "drink"];
function courseRank(dishId: string, tools: GuardedTools): number {
  const c = tools.dishCourse(dishId);
  return c ? COURSE_ORDER.indexOf(c) : 99;
}

export function usualCard(tools: GuardedTools, u: Usual, scale = 1): OptionCard | undefined {
  try {
    const lines = [...u.lines].sort((a, b) => courseRank(a.dishId, tools) - courseRank(b.dishId, tools)).map((l) => ({ ...l, qty: l.qty * scale }));
    const cart = tools.buildCart(u.restaurantId, lines.map((l) => ({ dishId: l.dishId, qty: l.qty })));
    const q = tools.quote(cart.id);
    const names = lines.map((l) => (l.qty > 1 ? `${l.name} x${l.qty}` : l.name)).join(" + ");
    const lead = scale > 1 ? `Your usual x${scale}` : "Your usual";
    return tools.hydrateOption(q.id, `${lead}: ${names}`, `Ordered ${u.timesOrdered} times, ${rupees(q.bill.grandTotalPaise)} all in, ${formatEta(q)}`, scale === 1);
  } catch {
    return undefined;
  }
}

/** Group needs and exclusions: the planner enforces these on every card, so they may be said back. */
export function askExtras(req: ParsedRequest): string[] {
  const bits: string[] = [];
  for (const p of req.parts ?? []) {
    const need = [p.jain ? "Jain" : p.vegan ? "vegan" : p.diet === "non_veg" ? "non-veg" : p.diet === "veg" ? "veg" : "", p.maxSpice !== undefined && p.maxSpice <= 1 ? "mild" : "", ...(p.keywords ?? [])].filter(Boolean).join(" ");
    if (need) bits.push(`${need} for ${/^(?:you|your |the )/.test(p.label) ? p.label : p.count > 1 ? `${p.count}` : `1`}`);
  }
  if (req.excludeKeywords?.length) {
    // Round 15: "not fried" excludes a family of words; say it the way the customer did.
    const fried = FRIED_WORDS.every((w) => req.excludeKeywords!.includes(w));
    const rest = req.excludeKeywords.filter((w) => !fried || !FRIED_WORDS.includes(w));
    if (fried) bits.push("nothing fried");
    if (rest.length) bits.push(`no ${orList(rest)}`);
  }
  return bits;
}

/** What was asked, in words (for "nothing fits", where there is no card to describe). */
function describeAsk(req: ParsedRequest, people: number): string {
  const bits = [peopleWords(people)];
  // "1k" or "8 sau" is stated back as the figure we read ("under ₹1,000"), so the customer can see what we understood.
  if (req.minBudgetPaise && req.budgetPaise) bits.push(`between ${rupees(req.minBudgetPaise)} and ${rupees(req.budgetPaise)}`);
  else if (req.minBudgetPaise) bits.push(`over ${rupees(req.minBudgetPaise)}`);
  else if (req.budgetPaise) bits.push(`under ${rupees(req.budgetPaise)}`);
  if (req.maxEtaMin) bits.push(`within ${req.maxEtaMin} min`);
  if (req.jain) bits.push("Jain");
  else if (req.vegan) bits.push("vegan");
  else if (req.diet === "veg") bits.push("veg");
  bits.push(...askExtras(req));
  if (req.meal === "breakfast") bits.push("breakfast");
  if (req.light) bits.push("light");
  if (req.spice) bits.push(req.spice.source === "usual" ? "your usual spice" : SPICE_WORD[req.spice.target]!);
  return bits.join(", ");
}

/** A combo that is a meal with a sweet on the side, not a treat (round 21). */
const SWEET_NOT_MEAL = /\b(?:biryani|pulao|thali|meals?|oota|rice|curry|saaru)\b/i;

export const DEFAULT_SUGGESTIONS = ["The usual", "Dinner for two under ₹800", "Something light"];

/** The whole rules turn for a text message. */
export function rulesReply(ctx: PlanContext, text: string): AgentReply {
  const prev = ctx.tools.state.lastRequest as ParsedRequest | undefined;
  const lang = ctx.lang ?? languageContext(ctx.tools, ctx.clock?.());
  const c = { ...ctx, lang };
  return replyForRequest(c, mergeFollowUp(prev, parseRequest(text, ctx.tools.customer.tasteProfile.spiceLevel, lang), text));
}

/**
 * Round 8: one group order feeds 2 to 6. A bigger table where someone has a diet need (veg, Jain,
 * vegan) gets one question, not a guess: those cards must pass the group gate, which stops at 6.
 * Both engines call this before planning (the Claude path also skips its writer for the question).
 */
export function groupCap(parsed: ParsedRequest): ParsedRequest {
  if (parsed.kind !== "order" || !hasDietNeed(parsed.parts) || parsed.clarify) return parsed;
  const size = Math.max(parsed.people ?? 1, (parsed.parts ?? []).reduce((n, p) => n + p.count, 0));
  return size > GROUP_MAX ? { ...parsed, clarify: "people", groupTooBig: size } : parsed;
}

/** One short question with two or three quick replies, instead of a guess. */
export function clarifyReply(ctx: PlanContext, req: ParsedRequest): AgentReply {
  const { tools } = ctx;
  tools.state.lastRequest = req;
  tools.state.lastOptionIds = [];
  if (req.clarify === "people" && req.groupTooBig) {
    return {
      text: `I can plan one order for ${GROUP_MIN} to ${GROUP_MAX} people from one place, and ${req.groupTooBig} is more than that. How many should I plan for?`,
      suggestions: [`For ${GROUP_MAX}`, "For 4", "For 2"],
    };
  }
  if (req.clarify === "people") {
    return { text: "Happy to sort that. How many people are eating?", suggestions: ["For 2", "For 4", "For 6"] };
  }
  if (req.clarify === "resize") {
    return { text: "There's no order in this chat yet to make bigger. How many people should it feed?", suggestions: ["For 2", "For 4", "The usual for 2"] };
  }
  if (req.forWho) {
    const who = req.forWho;
    return {
      text: `Happy to order for ${who}. What do they enjoy, or should I keep it light and mild?`,
      suggestions: ["Light and mild", "North Indian thali", "South Indian"],
    };
  }
  const chips: string[] = [];
  if (tools.getUsuals().length) chips.push("The usual");
  const like = tools.customer.tasteProfile.likes[0];
  if (like) chips.push(`${cap(like)} for one`);
  chips.push("Something light", "Biryani for one");
  return { text: "What are you in the mood for? Tell me a dish, or tap one below.", suggestions: [...new Set(chips)].slice(0, 3) };
}

/**
 * The deterministic engine from a structured request onwards: carts, quotes, cards and a
 * plain reply. Used by rules mode (request from the regex parser) and the Claude hybrid
 * (request from Haiku's intent), so both paths get the same hard rules and the same carts.
 */
export function replyForRequest(ctx: PlanContext, parsed: ParsedRequest): AgentReply {
  // Round 34 (decision 0031): every search obeys the whole wish list (wishes.ts), whatever an earlier layer kept.
  parsed = wishOverlay(wishesOf(ctx.tools.state), parsed, s24(ctx.tools.state).turn ?? 0, (words) => parseRequest(words, ctx.tools.customer.tasteProfile.spiceLevel));
  const budget = parsed.kind === "order" || parsed.kind === "usual" ? parsed.budgetPaise : undefined;
  ctx.tools.state.pending = undefined;
  let reply = capToBudget(ctx.tools, replyForRequestUncapped(ctx, parsed), budget);
  // Round 26: the food kind ("light", "keto") filters only while something still fits; else it is a steer again.
  if (!reply.options?.length && !tagFilter.off && askTags(askOf(ctx.tools.state)).length) {
    tagFilter.off = true;
    try {
      reply = capToBudget(ctx.tools, replyForRequestUncapped(ctx, parsed), budget);
    } finally {
      tagFilter.off = false;
    }
  }
  // Round 28 (fix 5): a dish asked for by name that the allergy or diet rules out is never swapped silently.
  if (reply.options?.length && parsed.kind === "order") reply = withNamedBlocked(ctx, parsed, reply);
  // "Why this" on every card, from facts only (round 4).
  if (reply.options?.length) {
    const people = Math.max(parsed.people ?? 1, (parsed.parts ?? []).reduce((n, p) => n + p.count, 0));
    annotateWhy(ctx.tools, reply.options, { budgetPaise: budget, spice: parsed.kind === "order" ? parsed.spice : undefined, people: parsed.kind === "usual" ? 1 : people });
  }
  return reply;
}

/**
 * Round 28 (fix 5): the dish named in the words ("chicken ghee roast") when every one near you is ruled out for this
 * customer (their allergy or diet) and none is on the cards: "Every Chicken Ghee Roast near you has dairy, so I left
 * it out." The menu's own names only (the language layer never sees dishes the customer may not eat).
 */
export function blockedNameLine(tools: GuardedTools, raw: string, reply: AgentReply): string | undefined {
  if (!reply.options?.length) return undefined;
  const clause = raw.toLowerCase().split(/[.!?;]+/).map((x) => x.trim()).filter(Boolean).at(-1) ?? "";
  const toks = clause.replace(/[^a-z ]+/g, " ").split(/\s+/).filter(Boolean);
  if (!toks.length || toks.length > 16) return undefined;
  for (let len = Math.min(4, toks.length); len >= 2; len--) {
    for (let i = 0; i + len <= toks.length; i++) {
      const phrase = toks.slice(i, i + len).join(" ");
      if (!toks.slice(i, i + len).some((w) => FOOD_ALIASES[w] || INGREDIENT_WORDS.includes(w))) continue;
      const line = namedBlocked(tools, phrase, reply);
      if (line) return line;
    }
  }
  return undefined;
}

function namedBlocked(tools: GuardedTools, name: string, reply: AgentReply): string | undefined {
  const shown = (reply.options ?? []).some((o) => o.dishes.some((d) => cleanName(d.name).includes(name)));
  if (shown) return undefined;
  const hits = tools.lookupDish(name, { openNow: false, limit: 30 }).filter((h) => cleanName(h.dish.name) === name);
  if (!hits.length) return undefined;
  const banned = bannedAllergens(tools.customer, tools.state);
  const diet = effectiveDiet(tools.customer, tools.state);
  const RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };
  const why = hits.map((h) => ({ a: h.dish.allergens.filter((x) => banned.has(x)), d: RANK[h.dish.diet] > RANK[diet] }));
  if (why.some((w) => !w.a.length && !w.d)) return undefined;
  const allergens = [...new Set(why.flatMap((w) => w.a))].map((a) => ALLERGEN_SAY[a]);
  const dish = hits[0]!.dish.name.replace(/\s*\([^)]*\)/g, "");
  const reason = allergens.length ? `has ${orList(allergens)}` : diet === "veg" ? "isn't veg" : "has meat";
  return `${hits.length > 1 ? `Every ${dish} near you` : `The ${dish}`} ${reason}, so I left it out.`;
}

/** The same, for a dish the language layer did read as a name. */
function withNamedBlocked(ctx: PlanContext, req: ParsedRequest, reply: AgentReply): AgentReply {
  const { tools } = ctx;
  const name = req.named?.[0] ?? (req.exact?.length === 1 ? req.exact[0]!.name : undefined);
  if (!name) return reply;
  const line = namedBlocked(tools, name, reply);
  return line ? { ...reply, text: `${line} ${reply.text}` } : reply;
}

/** Round 28: "the mild one" after a dish that is hot everywhere near you: said, never a silent switch of dish. */
export function namedSpiceLine(tools: GuardedTools, req: ParsedRequest | undefined, reply: AgentReply): string | undefined {
  const name = req?.named?.[0];
  const max = req?.spice?.source === "said" ? req.spice.max : undefined;
  if (!name || max === undefined || !reply.options?.length) return undefined;
  if (reply.options.some((o) => o.dishes.some((d) => cleanName(d.name).includes(name)))) return undefined;
  const hits = tools.lookupDish(name, { openNow: false, limit: 30 }).filter((h) => cleanName(h.dish.name) === name);
  if (!hits.length || !hits.every((h) => h.dish.spiceLevel > max)) return undefined;
  return `Every ${hits[0]!.dish.name.replace(/\s*\([^)]*\)/g, "")} near you is hotter than that, so here's a milder pick.`;
}
/**
 * Round 29 (Steve): a stated budget is a hard cap on the food price (the item total), as menus show it; the
 * reply shows both ("₹159 (₹209 all in)") and the bill still shows every fee. Whatever produced the
 * cards. Any card over it is dropped. If that leaves nothing, the reply says so and names the
 * closest with its real price (the no-fit rule), never presenting an over-budget card as a fit.
 * Every engine (rules, Claude hybrid, Sonnet tool loop) goes through this before the customer sees a card.
 */
/** Round 29: "₹159 (₹209 all in)": the food price, then the all-in total. */
export function priceAllIn(b: { itemTotalPaise: number; grandTotalPaise: number }): string {
  return b.itemTotalPaise === b.grandTotalPaise ? `${rupees(b.grandTotalPaise)} all in` : `${rupees(b.itemTotalPaise)} (${rupees(b.grandTotalPaise)} all in)`;
}

export function capToBudget(tools: GuardedTools, reply: AgentReply, budgetPaise: number | undefined): AgentReply {
  if (!budgetPaise || !reply.options?.length) return reply;
  const fits = reply.options.filter((o) => spendPaise(tools.state, o.bill) <= budgetPaise);
  if (fits.length === reply.options.length) return reply;
  const over = reply.options.filter((o) => spendPaise(tools.state, o.bill) > budgetPaise).sort((a, b) => spendPaise(tools.state, a.bill) - spendPaise(tools.state, b.bill));
  // Round 29 (Sahil, rule D): when nothing fits, the closest stays on screen as a card; the rest go.
  for (const o of fits.length ? over : over.slice(1)) tools.state.options.delete(o.optionId);
  tools.state.lastOptionIds = fits.length ? fits.map((o) => o.optionId) : [over[0]!.optionId];
  if (fits.length) {
    return { ...reply, options: fits, text: reply.text.replace(/^Two good fits/, "Only one thing fits").replace(/^\d+ fit\b/, `${fits.length} fit`).replace(/Here are your usuals\.[^.]*\./, "Here's your usual.") };
  }
  const closest = over[0]!;
  const total = spendPaise(tools.state, closest.bill);
  return {
    text: isAllIn(tools.state)
      ? `Nothing fits under ${rupees(budgetPaise)} in total near you right now; the closest is ${closest.headline} at ${closest.restaurant.name}, ${rupees(total)} in total, ${rupees(Math.ceil((total - budgetPaise) / 100) * 100)} over your ${rupees(budgetPaise)}. Want it?`
      : `Nothing fits under ${rupees(budgetPaise)} near you right now; the closest is ${closest.headline} at ${closest.restaurant.name}, ${priceAllIn(closest.bill)}, ${rupees(Math.ceil((total - budgetPaise) / 100) * 100)} over your ${rupees(budgetPaise)}. Want it?`,
    options: [closest],
    pick: closest.optionId,
    closest: closest.optionId,
    suggestions: ["Order this", "Something else", `Under ${rupees(Math.ceil(total / 5000) * 5000)}`],
    ...(reply.filtered ? { filtered: reply.filtered } : {}),
  };
}

function replyForRequestUncapped(ctx: PlanContext, parsed: ParsedRequest): AgentReply {
  const { tools } = ctx;
  const profile = tools.customer.tasteProfile;

  // Allergies said in chat apply for the rest of the conversation. Diet only tightens.
  for (const a of parsed.allergens) tools.state.extraAllergens.add(a);
  if (parsed.diet === "veg" || (parsed.diet === "egg" && profile.diet === "non_veg")) tools.state.dietOverride = parsed.diet;

  if (parsed.kind === "greeting") {
    const first = tools.customer.name.split(" ")[0];
    return {
      text: `Hi ${first}! Tell me what you feel like, for example "dinner for two under 800, medium spicy". I'll show you the best fit first, with every rupee up front.`,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  if (parsed.offTopic) {
    tools.state.lastRequest = undefined;
    return {
      text: "I can't change prices or the rules; every price is set by the restaurant and shown in full. I can find you a good meal though. What are you in the mood for?",
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  parsed = groupCap(parsed);
  if (parsed.clarify && parsed.kind === "order") return clarifyReply(ctx, parsed);
  if (parsed.payHelp) {
    // Round 24 (0019): "place it" phrases are never refused. With nothing picked yet, ask what to open the bill for.
    return { text: "Happy to open the bill for you; you pay by typing your UPI PIN yourself. Which dish should I order?", suggestions: DEFAULT_SUGGESTIONS };
  }
  if (parsed.thanks) return { text: "Anytime! Tell me when you're hungry again.", suggestions: DEFAULT_SUGGESTIONS };
  if (parsed.kind === "unknown") {
    return {
      text: `I can help you order food. Try "dinner for two under 800, medium spicy" or "the usual".`,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  if (parsed.kind === "pick") {
    if (tools.state.lastOptionIds.length === 1) return { text: "There's just one option now. Tap it to see the bill.", suggestions: ["Something else"] };
    return { text: "Tap the card you want and I'll get the order ready for you to confirm.", suggestions: [] };
  }

  if (parsed.kind === "usual") {
    const usuals = tools.getUsuals();
    const scale = parsed.usualScale ?? (parsed.people && parsed.people > 1 ? parsed.people : 1);
    if (scale > 1 && usuals[0]) {
      const card = usualCard(tools, usuals[0], scale);
      if (card) {
        tools.state.lastOptionIds = [card.optionId];
        return {
          text: `Your usual from ${card.restaurant.name}, x${scale}: ${rupees(card.bill.grandTotalPaise)} all in, ${formatEta(card)}. Tap to order.`,
          options: [card],
          suggestions: ["Just one usual", "Something different"],
        };
      }
    }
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
    let options = quoteTopOptions(tools, plan, MAX_OPTIONS);
    if (options.length) {
      const order = options.map((o) => o.optionId);
      annotateTrust(tools, options, { budgetPaise: parsed.budgetPaise, people: plan.people, plannerRank: (c) => order.indexOf(c.optionId) });
      options = rankOptions(options, "match", undefined, cardLead(tools, options));
    }
    tools.state.lastOptionIds = options.map((c) => c.optionId);
    return withFiltered(
      {
        text: options.length
          ? `You don't have a usual with us yet. Based on your taste, here ${options.length === 1 ? "is one pick" : `are ${options.length} picks, best first`}.`
          : `You don't have a usual with us yet. Tell me what you feel like and I'll find it.`,
        options: options.length ? options : undefined,
        suggestions: DEFAULT_SUGGESTIONS.slice(1),
      },
      options.length ? filterLine(tools.ruledOut(plan.restaurantIds)) : undefined,
    );
  }

  // A veg (or egg) profile asking for chicken: say so plainly, then show the nearest veg take on it.
  let dietNote = "";
  const diet = effectiveDiet(tools.customer, tools.state);
  if (diet !== "non_veg") {
    // "paneer tikka", "veg kebab", "soya tikka": the dish style, not meat.
    const vegStyle = parsed.keywords.some((k) => /^(?:paneer|soya|veg|vegetable|mushroom|aloo|gobi|tofu|chaap|hara|corn|bharwan|achari paneer)$/.test(k));
    const nonVeg = (k: string) => NONVEG_WORDS.includes(k) && !(diet === "egg" && k === "egg") && !(vegStyle && (k === "tikka" || k === "kebab"));
    const blocked = [...new Set([...parsed.keywords, ...(parsed.parts ?? []).flatMap((p) => p.keywords ?? [])].filter(nonVeg))];
    const partBlocked = (parsed.parts ?? []).some((p) => p.diet === "non_veg");
    if (blocked.length || partBlocked || parsed.wantNonVeg) {
      const what = blocked[0] ?? "non-veg";
      dietNote = `You're set to ${diet === "veg" ? "veg" : "eggetarian"}, so I can't add ${what}; here's the closest ${diet === "veg" ? "veg" : "egg or veg"} pick.`;
      parsed = {
        ...parsed,
        wantNonVeg: undefined,
        keywords: parsed.keywords.filter((k) => !blocked.includes(k)),
        parts: (() => {
          const ps = (parsed.parts ?? [])
            .filter((p) => p.diet !== "non_veg")
            .map((p) => ({ ...p, keywords: p.keywords?.filter((k) => !NONVEG_WORDS.includes(k)) }))
            .map((p) => ({ ...p, keywords: p.keywords?.length ? p.keywords : undefined }));
          return ps.some((p) => p.keywords || p.jain || p.vegan || p.maxSpice !== undefined) ? ps : undefined;
        })(),
      };
    }
  }

  if (parsed.fasting) return vratReply(ctx, parsed);

  tools.state.lastRequest = parsed;
  lastAsks.set(tools.state, parsed);
  (tools.state as { exactNote28?: unknown }).exactNote28 = undefined;
  const plan = planCandidates(ctx, parsed);
  lastPlans.set(tools.state, plan);
  const different = parsed.different;
  const exclude = new Set<string>();
  if (different) {
    for (const oid of tools.state.lastOptionIds) {
      const o = tools.state.options.get(oid);
      const q = o && tools.state.quotes.get(o.quoteId);
      if (q) exclude.add(q.restaurantId);
    }
  }
  // Round 7: a ranked list (hero + up to six) whenever the request allows choice; exact orders keep two.
  const max = plan.exact ? 2 : MAX_OPTIONS;
  let options = quoteTopOptions(tools, plan, max, exclude);

  // The usual is the obvious first option when it fits what was asked.
  const usual = tools.getUsuals()[0];
  if (usual && options.length && !different && !parsed.kindAsk && !parsed.needTags && !parsed.eggless && !parsed.onlyRestaurantIds?.length && !parsed.keywords.length && !parsed.light && !parsed.heavy && !parsed.cheapest && !parsed.fastest && !parsed.sortBy && !parsed.maxEtaMin && !parsed.minBudgetPaise && !parsed.untried && !parsed.exact && !parsed.parts && !parsed.excludeKeywords && !parsed.excludeCuisines && !parsed.excludeDishIds && !parsed.drinkAsk && !parsed.meal?.match(/breakfast|dessert|snack/) && (plan.people ?? 1) === 1) {
    const card = usualCard(tools, usual);
    const fits =
      card &&
      (!parsed.budgetPaise || spendPaise(tools.state, card.bill) <= parsed.budgetPaise) &&
      card.dishes.every((d) => {
        const c = tools.dishCourse(d.dishId);
        const side = c === "bread" || c === "drink" || c === "side" || c === "dessert";
        return !parsed.spice || side || (d.spiceLevel >= parsed.spice.min && d.spiceLevel <= parsed.spice.max);
      }) &&
      (!parsed.jain || card.dishes.every((d) => /jain/i.test(d.name)));
    if (card && fits) {
      const rest = options.filter((o) => o.restaurant.id !== card.restaurant.id);
      let next = [card, ...rest].slice(0, max);
      // The loved row is never the one cut to make room for the usual (decision 0008, later calls).
      const loved = rest.find((o) => o.optionId === plan.lovedOptionId);
      if (loved && !next.includes(loved)) next = [...next.slice(0, max - 1), loved];
      options = next;
    }
  }

  // A named dish only comes a notch hotter (or milder) than asked: show it and say so, rather than "nothing fits".
  let spiceNote = "";
  if (!options.length && parsed.keywords.length && parsed.spice?.source === "said") {
    const s = parsed.spice;
    const wider = { ...s, min: clampSpice(s.min - (s.min >= 3 ? 1 : 0)), max: clampSpice(s.max + (s.max <= 1 ? 1 : 0)) };
    if (wider.min !== s.min || wider.max !== s.max) {
      const p2 = planCandidates(ctx, { ...parsed, spice: wider });
      const o2 = quoteTopOptions(tools, p2, max, exclude);
      if (o2.length) {
        options = o2;
        // Round 13: the cards are the wider ask, so the thread ("more", counts) follows what was shown.
        // The anchor names what is shown ("medium"), not the ask that missed: aim at the step we moved to.
        const shownReq = { ...p2.req, spice: { ...wider, target: (wider.max > s.max ? wider.max : wider.min) as typeof s.target } } as ParsedRequest;
        tools.state.lastRequest = shownReq;
        lastPlans.set(tools.state, { ...p2, req: shownReq });
        const these = o2.length === 1 ? "this is" : "these are";
        spiceNote = wider.max > s.max ? ` Nothing like it was milder, so ${these} medium spice.` : ` Nothing like it was hotter, so ${these} a notch milder.`;
      }
    }
  }

  // Round 20: nothing gets here within the time asked: say so, and show the quickest there is (same food,
  // diet, budget), never a slower card passed off as meeting the limit.
  if (!options.length && parsed.maxEtaMin) {
    const quick: ParsedRequest = { ...parsed, maxEtaMin: undefined, etaMissed: parsed.maxEtaMin, fastest: true };
    const p2 = planCandidates(ctx, quick);
    const o2 = quoteTopOptions(tools, p2, max, exclude);
    if (o2.length) {
      options = o2;
      tools.state.lastRequest = quick;
      lastAsks.set(tools.state, quick);
      lastPlans.set(tools.state, p2);
      parsed = quick;
    }
  }

  // Trust (decision 0004): real checks on every card, then best first. A request that said
  // "fastest" or "cheapest" is sorted that way; exact orders keep the planner's order.
  if (options.length) {
    const plannerOrder = options.map((o) => o.optionId);
    annotateTrust(tools, options, {
      budgetPaise: parsed.budgetPaise,
      spice: parsed.spice,
      people: plan.people,
      jain: parsed.jain,
      vegan: parsed.vegan,
      plannerRank: (c) => plannerOrder.indexOf(c.optionId),
    });
    const fit = askedFit(tools, parsed);
    if (!plan.exact) options = rankOptions(options, parsed.fastest ? "fastest" : parsed.cheapest ? "cheapest" : "match", fit, cardLead(tools, options));
    if (!plan.exact && !parsed.fastest && !parsed.cheapest) options = steerByAsk(tools, options, parsed);
    // Round 20: the customer's own sort, on the cards' own numbers.
    if (parsed.sortBy && !plan.exact) options = sortCards(tools, options, parsed.sortBy);
    // A named dish: when the best row has it by name, rows without any asked word in a dish name go.
    if (fit && !parsed.kindAsk && options.length > 1 && fit(options[0]!) > 0) {
      // Round 15: a protein the customer named ("chicken stew") and the best row has is never swapped for a veg one.
      const mainText = (o: OptionCard) => o.dishes.filter((d) => !["bread", "drink", "side", "dessert"].includes(tools.dishCourse(d.dishId) ?? "main")).map((d) => d.name.toLowerCase()).join(" ");
      const proteins = parsed.keywords.filter((k) => NONVEG_WORDS.includes(k) && mainText(options[0]!).includes(k));
      const keep = options.filter((o) => fit(o) > 0 && proteins.every((k) => mainText(o).includes(k)));
      for (const o of options) if (!keep.includes(o)) tools.state.options.delete(o.optionId);
      options = keep;
    }
    // "Cheapest" means cheap: only rows within 15% of the cheapest total stay. One standout-cheap dish
    // (Koramangala-only, decision 0012) would leave a single card, so then rows within 30% stay too.
    if (parsed.cheapest && options.length > 1) {
      const floor = options[0]!.bill.grandTotalPaise;
      let keep = options.filter((o) => o.bill.grandTotalPaise <= floor * 1.15);
      if (keep.length < 2) keep = options.filter((o) => o.bill.grandTotalPaise <= floor * 1.3);
      for (const o of options) if (!keep.includes(o)) tools.state.options.delete(o.optionId);
      options = keep;
    }
    refreshReasons(options);
  }
  tools.state.lastOptionIds = options.map((c) => c.optionId);
  const filtered = filterLine(tools.ruledOut(plan.restaurantIds));
  if (!options.length && parsed.kindAsk) {
    const r = kindNothing(ctx, parsed);
    if (r) return withFiltered(r, filtered);
  }
  if (!options.length) {
    const r = nothingFits(ctx, parsed, plan, describeAsk(parsed, plan.people));
    if (dietNote) r.text = `${dietNote.replace(/; here's.*$/, ".")} ${r.text}`;
    return withFiltered(r, filtered);
  }
  // Round 4, honest replies: the summary describes the cards that were chosen, never the request.
  // Spice is the real spice of the dishes ("medium spice, nothing milder" when the ask was milder).
  void spiceNote;
  const ask = cardSummary(tools, options, {
    people: plan.people,
    budgetPaise: parsed.budgetPaise,
    spice: parsed.spice,
    veg: parsed.diet === "veg",
    jain: parsed.jain,
    vegan: parsed.vegan,
    light: parsed.light,
    breakfast: parsed.meal === "breakfast",
    extra: askExtras(parsed),
  });
  const exactly = parsed.exact?.length && plan.candidates[0]?.score !== undefined && plan.candidates[0].score > 50;
  const hero = options[0]!;
  const sorted = parsed.fastest ? ", fastest first" : parsed.cheapest ? ", cheapest first" : "";
  const text = exactly
    ? "Here's exactly what you asked for: every fee is included in the total. Tap one to order."
    : options.length >= 2
      ? `${options.length} fit${ask ? ` ${ask}` : ""}${sorted}. ${parsed.fastest || parsed.cheapest ? "First" : "Best for you"}: ${hero.headline}, ${rupees(hero.bill.grandTotalPaise)} all in; every fee is included. Tap one to order.`
      : `Only one thing fits${ask ? ` ${ask}` : ""}: every fee is included in the total. Tap one to order.`;
  return withFiltered(
    {
      text: `${dietNote ? `${dietNote} ` : ""}${text}`,
      options,
      suggestions: options.length >= 2 ? ["Less spicy", "Cheaper", "Something else"] : ["Raise the budget", "Something else"],
    },
    filtered,
  );
}


/**
 * Round 22: a kind asked for that has nothing near the customer is said plainly, naming what is missing (the kind,
 * the variant, the tag), never swapped for something else. Undefined when the kind and its filters exist and only
 * the budget or time stopped it (nothingFits then names the closest real option).
 */
const KIND_PLURAL: Partial<Record<string, string>> = { cake: "cakes", pastry: "pastries", pizza: "pizzas", momos: "momos", dosa: "dosas" };

function kindNothing(ctx: PlanContext, req: ParsedRequest): AgentReply | undefined {
  const { tools } = ctx;
  const ka = req.kindAsk!;
  const label = ka.label;
  const plural = /s$|^(?:ice cream|fried rice|chinese|manchurian)$/i.test(label) ? label : `${label}s`;
  const veg = effectiveDiet(tools.customer, tools.state) === "veg" ? "veg " : "";
  // Exact counts when the catalogue labels kinds (any kind dish at all counts); else from the words, which can
  // not see closed kitchens, so a zero there is left to nothingFits.
  const labelled = (tools.countMenu({ kinds: ka.kinds, openNow: false } as never)?.dishes ?? 0) > 0;
  const count = (q: Record<string, unknown>): number => {
    const c = labelled ? tools.countMenu({ kinds: ka.kinds, ...q } as never) : undefined;
    if (c) return c.dishes;
    return collectHits(tools, { kind: "order", keywords: [], allergens: req.allergens, kindAsk: { kinds: ka.kinds, label } }).filter((h) => kindMatches(h.dish, { kinds: ka.kinds, ...(q as object) })).length;
  };
  if (ka.nameWord) {
    const others = tools.countMenu({ kinds: [ka.kinds[0]!] } as never)?.dishes ?? 0;
    tools.state.lastOptionIds = [];
    return { text: `No ${plural} near you right now.${others ? ` There are ${others.toLocaleString("en-IN")} ${veg}${KIND_PLURAL[ka.kinds[0]!] ?? "other desserts"} if you'd like one.` : ""}`, suggestions: others ? [`Show ${KIND_PLURAL[ka.kinds[0]!] ?? "desserts"}`, "Something else"] : ["Something else"] };
  }
  const any = count({});
  // Closed now (not missing), or no labels to be sure: nothingFits says when it opens, or names the closest.
  if (!any && (!labelled || count({ openNow: false }))) return undefined;
  tools.state.lastOptionIds = [];
  if (!any) return { text: `There's no ${veg}${label} near you right now that fits you.`, suggestions: ["Something else", "Surprise me"] };
  const variant = ka.styleSaid ?? (ka.size ? ka.size : undefined) ?? (ka.weightG ? (ka.weightG === 500 ? "half kg" : `${ka.weightG / 1000} kg`) : undefined);
  if (ka.crust || ka.size || ka.styles?.length) {
    const n = count({ ...(ka.crust ? { crust: ka.crust } : {}), ...(ka.size ? { size: ka.size } : {}), ...(ka.styles?.length === 1 ? { style: ka.styles[0] } : {}) });
    if (!n) return { text: `No ${variant} ${label} near you right now. There are ${any.toLocaleString("en-IN")} other ${veg}${plural} that fit you. Want to see those?`, suggestions: [`Any ${label}`, "Something else"] };
  }
  if (req.needTags?.length) {
    const n = count({ tags: req.needTags });
    const tag = req.needTags.map((t) => t.replace("_", " ")).join(" and ");
    if (!n) return { text: `Nothing ${tag} in ${plural} near you, so I haven't shown any. There are ${any.toLocaleString("en-IN")} other ${veg}${plural}.`, suggestions: [`Any ${label}`, "Something else"] };
  }
  if (req.eggless) {
    const n = count({ excludeAllergens: ["egg"] });
    if (!n) return { text: `No eggless ${label} near you right now.`, suggestions: [`Any ${label}`, "Something else"] };
  }
  return undefined;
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

function clampSpice(n: number): SpiceLevel {
  return Math.max(0, Math.min(4, n)) as SpiceLevel;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Rule (b): nothing fits. Say why, then the one nearest alternative (quote-backed) or the change that works. */
function nothingFits(ctx: PlanContext, req: ParsedRequest, plan: Plan, ask: string): AgentReply {
  const { tools } = ctx;
  const kws = req.keywords;
  let why = `Nothing fits ${ask} near you right now`;
  let closed: { what: string; opensAt: string } | undefined;
  if (kws.length) {
    const what = kws[0]!;
    // The dish itself must carry the word: a ramen at a kitchen whose cuisines list "sushi" is not sushi.
    const safeKw = collectHits(tools, req).some((h) => `${h.dish.name} ${h.dish.tags.join(" ")}`.toLowerCase().includes(what));
    // Never "Nothing fits under ₹250 ... the closest is ₹125": say which asked-for food did not fit.
    if (safeKw) why = `Nothing with ${what} fits ${ask} near you right now`;
    // Round 12: the dish exists, the kitchens are just closed. Say so, with the earliest opening time.
    const shut = !safeKw ? closedNow(ctx, req, what) : undefined;
    if (shut) closed = shut;
    else if (!safeKw) {
      const blocked = tools.ruledOut(plan.restaurantIds).filter((r) => `${r.dish.name} ${r.dish.tags.join(" ")}`.toLowerCase().includes(what));
      if (blocked.length) {
        const allergens = [...new Set(blocked.flatMap((r) => r.allergens))].map((a) => ALLERGEN_SAY[a]);
        // Round 30: a base said no to ("no wheat or rice") is the reason when it is one: "is made with wheat".
        const bases = [...new Set(blocked.map((r) => r.base).filter((b): b is NonNullable<typeof b> => !!b))];
        // Every one ruled out by the base alone: that is the reason, not an allergy some of them also have.
        const onlyBase = bases.length > 0 && blocked.every((r) => r.base);
        const reason = onlyBase ? `is made with ${orList(bases)}, which you asked to skip` : [allergens.length ? `has ${orList(allergens)}` : "", bases.length ? `is made with ${orList(bases)}, which you asked to skip` : "", !bases.length && !allergens.length ? "isn't veg" : ""].filter(Boolean).join(" or ");
        why = `Every ${what} dish near you ${reason}, so I left them out`;
      } else {
        why = `I couldn't find ${what} near you`;
      }
    }
  }

  // Relax one thing at a time, in the order a customer would most likely give it up.
  const tries: Array<{ req: ParsedRequest; change: "budget" | "dish" | "spice" | "light" | "all" }> = [];
  if (req.budgetPaise && !req.mixOk) tries.push({ req: { ...req, budgetPaise: undefined }, change: "budget" });
  // "A cheaper pick" after an over-budget offer: a mix within the budget first, then any dish.
  if (req.budgetPaise && req.mixOk && kws.length) tries.push({ req: { ...req, keywords: [], dishForms: undefined, kindAsk: undefined, named: undefined }, change: "dish" });
  if (req.spice && kws.length) tries.push({ req: { ...req, spice: undefined }, change: "spice" });
  if (kws.length) tries.push({ req: { ...req, keywords: [] }, change: "dish" });
  if (req.spice && !kws.length) tries.push({ req: { ...req, spice: undefined }, change: "spice" });
  if (req.light || req.meal) tries.push({ req: { ...req, light: undefined, meal: undefined }, change: "light" });
  // Round 8 (Carmack's safety hole): a group where any diner has a diet need is never re-planned
  // without the group. Dropping `parts` would let a veg diner's share be non-veg. Say nothing fits.
  const keepParts = hasDietNeed(req.parts);
  if (req.parts?.length && !keepParts) tries.push({ req: { ...req, parts: undefined }, change: "all" });
  if (tries.length > 1) tries.push({ req: { ...req, budgetPaise: undefined, keywords: [], spice: undefined, light: undefined, meal: undefined, kindAsk: undefined, parts: keepParts ? req.parts : undefined, exact: undefined }, change: "all" });
  // Round 12: the dish exists but its kitchens are closed. Only the dish is dropped: the closest is
  // something open now that keeps every other ask (diet, allergies, budget, spice, group).
  const dishless: ParsedRequest = { ...req, keywords: [], dishForms: undefined, kindAsk: undefined, named: undefined, exact: undefined };
  if (closed) {
    why = `${cap(closed.what)} kitchens near you are closed now. The earliest opens at ${closed.opensAt}.`;
    tries.splice(0, tries.length, { req: dishless, change: "dish" });
    // "Something else" or "Something light" next refines this, never the closed dish again.
    tools.state.lastRequest = { ...dishless, kind: "order" };
  }

  for (const t of tries) {
    const p = planCandidates(ctx, t.req);
    // Over budget: the cheapest that works. Otherwise: the best match for what is left.
    const ordered = t.change === "budget" || t.change === "all" ? [...p.candidates].sort((a, b) => a.estPaise - b.estPaise) : p.candidates;
    for (const c of ordered.slice(0, 3)) {
      if (mealMissingBase(c.lines.map((l) => l.hit.dish), p.people, t.req)) continue;
      let q: Quote;
      try {
        q = tools.quote(tools.buildCart(c.restaurantId, splitLines(c.lines.map((l) => ({ dishId: l.hit.dish.id, qty: l.qty })))).id);
      } catch {
        continue;
      }
      // A group's closest option still passes the group gate (no budget: it is named as over).
      if (keepParts && t.req.parts?.length) {
        const { diners } = groupDiners(t.req.parts, p.people);
        if (!buildGroup(tools, splitLines(c.lines.map((l) => ({ dishId: l.hit.dish.id, qty: l.qty, forLabel: l.forLabel ?? GROUP_SHARED }))), diners, p.people, q)) continue;
      }
      const total = q.bill.grandTotalPaise;
      const what = headlineFor({ lines: q.lines }, p.people);
      const chips: string[] = [];
      // Review r4: "A cheaper pick" that fits the budget is shown as a card, never "nothing fits ... want it?".
      if (t.change === "dish" && req.mixOk && req.budgetPaise && spendPaise(tools.state, q.bill) <= req.budgetPaise) {
        const card = tools.hydrateOption(q.id, what, "");
        tools.state.lastOptionIds = [card.optionId];
        return {
          text: `A cheaper pick under ${rupees(req.budgetPaise)}: ${what} at ${c.restaurantName}, ${rupees(total)} all in.`,
          options: [card],
          suggestions: ["Add a drink", "Something else"],
        };
      }
      // A "yes" next turn shows exactly this cart (the customer chooses to go over; see edit.ts).
      tools.state.pending = { restaurantId: q.restaurantId, lines: q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), people: p.people };
      // "Under ₹250" refines the last request, so it keeps everything else that was asked.
      if (t.change === "budget") chips.push(`Under ${rupees(Math.ceil(spendPaise(tools.state, q.bill) / 5000) * 5000)}`);
      const kw = Object.keys(FOOD_ALIASES).find((k) => q.lines.some((l) => l.name.toLowerCase().includes(k)));
      if (t.change !== "budget" && kw) chips.push(`${cap(kw)} ${peopleWords(p.people)}`);
      // Round 31 (decision 0028): the estimate of the whole bill said "over", but the quote fits: a fit, not a closest.
      if (t.change === "budget" && req.budgetPaise && spendPaise(tools.state, q.bill) <= req.budgetPaise) {
        const card = tools.hydrateOption(q.id, what, "");
        tools.state.lastOptionIds = [card.optionId];
        tools.state.pending = undefined;
        return { text: `Under ${rupees(req.budgetPaise)}: ${what} at ${c.restaurantName}, ${rupees(total)} in total.`, options: [card], pick: card.optionId, suggestions: ["Order this", "Something else"] };
      }
      if (t.change === "budget" && req.budgetPaise) {
        // Round 4: say how far over, and offer the cheaper way (a mix, or the nearest dish) within budget.
        const over = Math.ceil((spendPaise(tools.state, q.bill) - req.budgetPaise) / 100) * 100;
        // Round 29 (Sahil, rule D): the closest is a card on screen with one line, never words alone; a yes orders it.
        const card = tools.hydrateOption(q.id, what, "");
        tools.state.lastOptionIds = [card.optionId];
        tools.state.pending = undefined;
        return {
          text: `${why}; the closest is ${what} at ${c.restaurantName}, ${priceAllIn(q.bill)}, ${rupees(over)} over. Want it?`,
          options: [card],
          pick: card.optionId,
          closest: card.optionId,
          suggestions: ["Order this", "Something else", ...chips].slice(0, 3),
        };
      }
      if (closed) {
        return {
          text: `${why} Open now nearby: ${what} at ${c.restaurantName}, ${rupees(total)} all in. Want that instead?`,
          suggestions: ["Yes, show it", "Something else", "Something light"],
        };
      }
      const card = tools.hydrateOption(q.id, what, "");
      tools.state.lastOptionIds = [card.optionId];
      tools.state.pending = undefined;
      return {
        text: `${why}; the closest is ${what} at ${c.restaurantName}, ${priceAllIn(q.bill)}. Want it?`,
        options: [card],
        pick: card.optionId,
        closest: card.optionId,
        suggestions: ["Order this", "Something else", ...chips].slice(0, 3),
      };
    }
  }
  if (closed) return { text: `${why} Nothing else that suits you is open right now.`, suggestions: ["Try something else", "The usual"] };
  // Review (Carmack, round 30): "a bigger budget" only when a budget was given; a base said no to gets its own chip.
  const noBases = tools.state.notMadeFrom ?? [];
  const fine = noBases.map((b) => `${b[0]!.toUpperCase()}${b.slice(1)} is fine`);
  return {
    text: `${why}, and nothing close either. Try a different dish${req.budgetPaise ? " or a bigger budget" : ""}.`,
    suggestions: [...fine, "Something light", "The usual", ...(fine.length ? [] : ["Dinner for two under ₹800"])].slice(0, 3),
  };
}

// ---------------------------------------------------------------------------
// Round 12: closed, not missing. Late at night "momos" must not say "I couldn't find momos" when
// momo kitchens exist and are only closed. Same diet and allergy filters as every search (the
// guarded searchMenu applies them); Jain and "not X" tweaks too. Nothing closed is ever carted.
// ---------------------------------------------------------------------------

function closedNow(ctx: PlanContext, req: ParsedRequest, what: string): { what: string; opensAt: string } | undefined {
  const { tools } = ctx;
  const nowMin = ist(ctx.clock?.() ?? new Date()).minutes;
  const exC = new Set((req.excludeCuisines ?? []).map((x) => x.toLowerCase()));
  const exD = new Set(req.excludeDishIds ?? []);
  let best: { wait: number; opensAt: string } | undefined;
  const seen = new Set<string>();
  // "sushi" is also maki and nigiri; the dish itself must carry the word (a ramen is not sushi).
  const words = [...new Set([what, ...(FOOD_ALIASES[what] ?? [])])];
  for (const text of words) {
    for (const h of tools.searchByCourse({ diet: req.diet, excludeAllergens: req.allergens, text, openNow: false }, ALL_COURSES)) {
      if (seen.has(h.restaurant.id)) continue;
      const name = `${h.dish.name} ${h.dish.tags.join(" ")}`.toLowerCase();
      if (!words.some((w) => name.includes(w))) continue;
      if ((req.jain && !isJain(h)) || excludedBy(h, req.excludeKeywords) || exD.has(h.dish.id) || h.restaurant.cuisines.some((x) => exC.has(x.toLowerCase()))) continue;
      if (req.vegan && h.dish.allergens.some((a) => a === "dairy" || a === "egg")) continue;
      const hours = tools.restaurant(h.restaurant.id)?.openHours;
      if (!hours || openAt(hours, nowMin)) continue;
      seen.add(h.restaurant.id);
      const [hh, mm] = hours.open.split(":").map(Number);
      const wait = ((hh ?? 0) * 60 + (mm ?? 0) - nowMin + 1440) % 1440;
      if (!best || wait < best.wait) best = { wait, opensAt: hours.open };
    }
  }
  return best ? { what, opensAt: best.opensAt } : undefined;
}

// ---------------------------------------------------------------------------
// Fasting food (Navratri, vrat, upvas, ekadashi). Proper vrat dishes are made from sabudana,
// kuttu, singhara, sama rice or rajgira, with no onion, garlic or ordinary grains. When no menu
// near the customer has one, say so plainly and offer the nearest that still suits a fast:
// Jain (no onion or garlic), no gluten, and no rice, wheat, lentils or other grains.
// ---------------------------------------------------------------------------

const VRAT_RE = /sabudana|sago|kuttu|buckwheat|singhara|water chestnut|sama rice|samak|samvat|barnyard millet|rajgira|amaranth|vrat|upvas|farali|falahari|makhana/i;
const NOT_VRAT_RE =
  /\b(?:rice|dosa|idli|idly|roti|rotli|naan|kulcha|paratha|wheat|atta|maida|rava|sooji|semolina|poha|upma|oats|dal|lentil|moong|toor|chana|gram|besan|rajma|chole|corn|bread|pav|puri|pasta|penne|noodles?|quinoa|baati|thali|sprouts?|onion|garlic)\b/i;

export function isVratDish(h: DishHit): boolean {
  return h.dish.diet === "veg" && VRAT_RE.test(`${h.dish.name} ${h.dish.tags.join(" ")}`);
}

/** Not a proper vrat dish, but fine on a fast: Jain, no gluten, no grains or lentils, and food (not a drink). */
export function isVratFriendly(h: DishHit): boolean {
  if (h.dish.diet !== "veg" || h.dish.course === "drink" || !isJain(h) || h.dish.allergens.includes("gluten")) return false;
  return !NOT_VRAT_RE.test(`${h.dish.name} ${h.dish.description ?? ""}`);
}

function vratReply(ctx: PlanContext, req: ParsedRequest): AgentReply {
  const { tools } = ctx;
  tools.state.lastRequest = req;
  const people = Math.max(1, req.people ?? 1);
  const hits = collectHits(tools, { ...req, diet: "veg" }).filter((h) => !excludedBy(h, req.excludeKeywords));
  const proper = hits.filter(isVratDish);
  const pool = proper.length ? proper : hits.filter(isVratFriendly);
  // Fruit first among the stand-ins: it is the classic phalahar.
  const rank = (h: DishHit) => (isVratDish(h) ? 10 : 0) + (/fruit/i.test(h.dish.name) ? 5 : 0) + (h.dish.tags.includes("light") ? 1 : 0) - h.dish.pricePaise / 100_000;
  const byRest = new Map<string, DishHit>();
  for (const h of [...pool].sort((a, b) => rank(b) - rank(a))) if (!byRest.has(h.restaurant.id)) byRest.set(h.restaurant.id, h);
  const candidates: Candidate[] = [...byRest.values()].map((h) => {
    const qty = Math.ceil(people / h.dish.serves);
    return { restaurantId: h.restaurant.id, restaurantName: h.restaurant.name, lines: [{ hit: h, qty }], estPaise: estimateTotal(h.dish.pricePaise * qty, ctx.packagingPaise(h.restaurant.id), h.distanceKm), score: rank(h), isUsual: false };
  });
  const plan: Plan = { req: { ...req, meal: "snack" }, people, candidates, restaurantIds: [...new Set(hits.map((h) => h.restaurant.id))] };
  const options = quoteTopOptions(tools, plan);
  tools.state.lastOptionIds = options.map((c) => c.optionId);
  const filtered = filterLine(tools.ruledOut(plan.restaurantIds));
  if (!options.length) {
    return withFiltered(
      {
        text: `I couldn't find vrat food (sabudana, kuttu, singhara or sama rice) near you right now${req.budgetPaise ? ` under ${rupees(req.budgetPaise)}` : ""}, and nothing close that suits a fast. Sorry about that.`,
        suggestions: ["Something light", "Jain food", "The usual"],
      },
      filtered,
    );
  }
  const text = proper.length
    ? `Vrat food ${peopleWords(people)}: no grains, no onion or garlic. Every fee is included in the total. Tap one to order.`
    : `No menu near you has proper vrat food (sabudana, kuttu, singhara or sama rice) right now, sorry. ${options.length === 1 ? "This is" : "These are"} the nearest that suit a fast: Jain, no grains, no onion or garlic. Every fee is included in the total.`;
  return withFiltered({ text, options, suggestions: ["Something light", "Jain food"] }, filtered);
}

/**
 * Round 28 (Steve, live): "paneer butter masala aur 2 naan, 2 log, 500 ke andar" when the table's order is over:
 * "Paneer Butter Masala and 2 naan for two is ₹933 at the cheapest, ₹433 over ₹500. One masala with 2 naan to share
 * is ₹492. Want that?" Undefined when the plan did not fall back to the order as said.
 */
export function exactOverLine(tools: GuardedTools, reply: AgentReply): string | undefined {
  const st = tools.state as { exactNote28?: { tablePaise: number; budgetPaise: number; people: number; items: Array<{ name: string; qty?: number }> } };
  const n = st.exactNote28;
  const card = reply.options?.[0];
  if (!n || !card) return undefined;
  // The order on screen is now the one to share: later turns (a sweet, "less spicy") edit it, never re-read the
  // head count as a reason to swap the named dishes. The diet, allergens and budget stay as they are.
  const st24 = s24(tools.state);
  if (st24.ask?.people) st24.ask = { ...st24.ask, people: undefined };
  if (tools.state.lastRequest) tools.state.lastRequest = { ...(tools.state.lastRequest as ParsedRequest), people: undefined };
  const say = (e: { name: string; qty?: number }) => (e.qty ? `${e.qty} ${e.name}` : e.name.replace(/\b\w/g, (c) => c.toUpperCase()));
  const all = n.items.map(say);
  const listed = all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}` : all[0]!;
  const heads = n.people === 2 ? "two" : `${n.people}`;
  const over = Math.ceil((n.tablePaise - n.budgetPaise) / 100) * 100;
  if (over <= 0) return undefined;
  const counted = n.items.filter((e) => e.qty).map(say);
  const one = n.items.filter((e) => !e.qty).map((e) => e.name.split(" ").pop()!);
  const short = `One ${one.join(" and one ")}${counted.length ? ` with ${counted.join(" and ")}` : ""} to share`;
  return `${listed.charAt(0).toUpperCase()}${listed.slice(1)} for ${heads} is ${rupees(n.tablePaise)} at the cheapest, ${rupees(over)} over ${rupees(n.budgetPaise)}. ${short} is ${rupees(card.bill?.grandTotalPaise ?? 0)}.`;
}
