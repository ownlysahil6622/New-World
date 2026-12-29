// Round 34 (decision 0031, Part 1): the one final gate. Owner: Liang.
// Runs on every reply with cards, just before it goes out (after every layer that can build a card). Each card is
// checked against the whole wish list (wishes.ts): a card that breaks a wish goes, and the gap is refilled from a
// search built from the list. If nothing fits, that is checked on the whole menu first; then the one wish blocking
// it is named and asked about, with one closest card that misses only that wish. Diet, vegan, Jain, allergies and a
// "no X" are never relaxed. Every ₹ comes from a quote; "over budget" only when the total is above the budget.
import type { AgentReply, Diet, Dish, DishHit, DishKind, MadeFrom, OptionCard, SpiceLevel } from "@newworld/orders/types";
import { askOf, ratingOf } from "./ask.ts";
import { mainOf } from "./convo.ts";
import { effectiveDiet, isSafe, rupees, spendPaise } from "./guard.ts";
import { CHINESE_KINDS } from "./kinds.ts";
import { isLight, isLightSide } from "./light.ts";
import { madeFromHit } from "./made.ts";
import { headlineFor, isMealBase, mealMissingBase, type ParsedRequest, type PlanContext } from "./rules.ts";
import { s24 } from "./state.ts";
import { talk } from "./page.ts";
import { voice } from "./voice.ts";
import { ALLERGEN_OF, NEVER_RELAX, ORDERISH, cuisinesOf, hasWishes, kindOfWord, sayCuisine, sayWish, sayWishes, type Wishes } from "./wishes.ts";

export interface CardCheck {
  /** Wishes the card breaks: "budget", "light", "avoid:rice", "want:roti" ... */
  fails: string[];
  /** Wishes the menu data cannot confirm ("avoid:onion"). */
  unknown: string[];
}

const SIDE_COURSES = new Set(["bread", "drink", "side", "dessert"]);
const CHINESE_NAME = /\b(?:manchurian|schezwan|szechuan|hakka|chow ?mein|chop ?suey|chilli (?:paneer|chicken|gobi|mushroom|potato|baby corn|fish|prawns?)|dim ?sums?|kung pao|hot (?:and|&) sour|wontons?|spring rolls?|fried rice|chinese|american chop)\b/i;

/** The words a menu uses for an ingredient or food ("makhani" is butter and cream). */
const WORDS_FOR: Record<string, string> = {
  onion: "onions?|pyaa?z|kanda",
  garlic: "garlic|lahsun|lehsun",
  cheese: "cheese|cheesy|mozzarella|cheddar|parmesan|feta|burrata|ricotta|gouda|halloumi|mascarpone|margherita|quattro formaggi",
  paneer: "paneer|cottage cheese|chhena|chena",
  butter: "butter|makhani|makhan|benne",
  cream: "cream|creamy|malai|makhani",
  curd: "curd|dahi|yogh?urt|raita|lassi",
  mushroom: "mushrooms?",
  roti: "rotis?|chapat?his?|chapatis?|phulkas?|rotli",
  potato: "potato(?:es)?|aloo",
  tomato: "tomato(?:es)?|tamatar",
  chicken: "chicken|murgh?|kozhi|chooza",
  mutton: "mutton|lamb|gosht|goat|keema",
  fish: "fish|meen|machli|machh|macher|pomfret|surmai|bangda|rawas|basa|seer|tilapia|salmon|tuna|mackerel|sardine|karimeen|bhetki|rohu|hilsa|ilish",
  dal: "dal|daal|dhal|lentils?",
  egg: "eggs?|omelett?e|anda|mutta",
  prawn: "prawns?|shrimps?|jhinga",
  noodles: "noodles?|chow ?mein|hakka",
  momos: "momos?|dumplings?",
  brinjal: "brinjals?|baingan|bainghan|eggplants?|aubergines?|vangi|vankaya|badanekayi|kathirikai",
  capsicum: "capsicums?|bell peppers?|shimla mirch",
  okra: "okra|bhindi|ladies finger|vendakkai",
  cauliflower: "cauliflower|gobi|gobhi",
  gobi: "gobi|gobhi|cauliflower",
  peas: "peas|matar|mutter",
  spinach: "spinach|palak",
  rice: "rice|chawal|biryani|pulao|pulav",
};
const wordRe = (w: string) => new RegExp(`\\b(?:${WORDS_FOR[w] ?? `${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[ -]?")}(?:e?s)?`})\\b`, "i");
/** "vegan cheese", "no onion", "without garlic", "onion-free" in a description is the opposite of having it. */
const clean = (s: string) => s.toLowerCase().replace(/\b(?:vegan|plant[- ]based|cashew|dairy[- ]free|no|without|minus|skip(?:s|ped)?|zero)\s+[a-z]+(?:\s+[a-z]+)?|\b[a-z]+[- ]free\b/g, " ");

/** What a dish is made from, for an ingredient word (the seed's closed list). */
const MADE_OF: Record<string, MadeFrom[]> = { paneer: ["paneer"], chicken: ["chicken"], egg: ["egg"], potato: ["potato"], mutton: ["mutton"], fish: ["fish"], prawn: ["seafood"], shrimp: ["seafood"], corn: ["corn"], rice: ["rice"], wheat: ["wheat"] };
const ALLERGEN_ING: Record<string, string> = { egg: "egg", fish: "fish", prawn: "shellfish", shrimp: "shellfish", peanut: "peanut", sesame: "sesame" };
/** The dish has this ingredient or is this food, by its data: kind, what it is made from, its allergens, its words. */
function hasIng(d: Dish, word: string): boolean {
  const k = kindOfWord(word);
  if (k && d.kind === k) return true;
  if (word === "rice" && d.kind && ["rice", "biryani", "fried_rice"].includes(d.kind)) return true;
  if ((d.madeFrom ?? []).some((m) => MADE_OF[word]?.includes(m))) return true;
  if (ALLERGEN_ING[word] && d.allergens.includes(ALLERGEN_ING[word] as never)) return true;
  const re = wordRe(word);
  return re.test(d.name) || re.test(clean(d.description ?? ""));
}
/** The dish certainly has none of it (the data is complete for this ingredient). */
function surelyWithout(d: Dish, word: string): boolean {
  if (MADE_OF[word] && d.madeFrom?.length) return true;
  if (["onion", "garlic", "potato"].includes(word) && d.jain) return true;
  if (["chicken", "mutton", "fish", "prawn", "egg"].includes(word) && d.diet === "veg" && !(word === "egg" && d.allergens.includes("egg"))) return true;
  return false;
}

function dishesOf(ctx: PlanContext, c: OptionCard): Dish[] {
  const q = ctx.tools.state.quotes.get(c.quoteId);
  const ids = q ? q.lines.map((l) => l.dishId) : c.dishes.map((d) => d.dishId);
  return ids.map((id) => ctx.tools.dish(id)).filter((d): d is Dish => !!d);
}

/** Every wish on one card: what it breaks, and what the menu can't confirm. */
export function checkCard(ctx: PlanContext, w: Wishes, c: OptionCard): CardCheck {
  const fails: string[] = [];
  const unknown: string[] = [];
  const ds = dishesOf(ctx, c);
  const main = mainOf(ctx.tools, c) ?? ds[0];
  const mains = ds.filter((d) => !SIDE_COURSES.has(d.course));
  const core = mains.length ? mains : ds;
  const kitchen = ctx.tools.restaurant(c.restaurant.id);
  const cuisines = (kitchen?.cuisines ?? []).map((x) => x.toLowerCase());
  const diets = ds.length ? ds.map((d) => d.diet) : c.dishes.map((d) => d.diet);
  // A price a dish ("under ₹150 a burger") lives in the Ask, not the list: checked from there, a limit like the budget.
  const each = askOf(ctx.tools.state)?.maxItemPaise;
  const q = each !== undefined ? ctx.tools.state.quotes.get(c.quoteId) : undefined;
  if (q && q.lines.some((l) => l.unitPricePaise > each!)) fails.push("itemBudget");
  if (w.diet === "veg" && diets.some((d) => d !== "veg")) fails.push("diet");
  if (w.diet === "egg" && diets.some((d) => d === "non_veg")) fails.push("diet");
  // "Non-veg" is a want, not a limit: soft, and never against a veg profile (the guard answers that one).
  if (w.diet === "non_veg" && diets.length && diets.every((d) => d === "veg") && effectiveDiet(ctx.tools.customer, ctx.tools.state) === "non_veg") fails.push("nonVeg");
  if (w.vegan && ds.some((d) => d.diet !== "veg" || d.allergens.includes("dairy") || d.allergens.includes("egg"))) fails.push("vegan");
  if (w.jain && core.some((d) => !(d.jain === true || d.tags.includes("jain") || /\bjain\b/i.test(d.name)))) fails.push("jain");
  if (w.allergens.length && ds.some((d) => d.allergens.some((a) => w.allergens.includes(a)))) fails.push("allergens");
  const spend = spendPaise(ctx.tools.state, c.bill);
  if ((w.budget?.maxPaise !== undefined && spend > w.budget.maxPaise) || (w.budget?.minPaise !== undefined && spend < w.budget.minPaise)) fails.push("budget");
  if (w.spice && main) {
    if ((w.spice.max !== undefined && main.spiceLevel > w.spice.max) || (w.spice.min !== undefined && main.spiceLevel < w.spice.min)) fails.push("spice");
  }
  if (w.minRating !== undefined && !((ratingOf(main, kitchen) ?? 0) >= w.minRating)) fails.push("minRating");
  // The head count is not checked here: the planner sizes for the table (portions, sharing, group cards) and says so.
  if (w.maxMinutes !== undefined && c.eta.maxMinutes > w.maxMinutes) fails.push("maxMinutes");
  if (w.light && (!main || !isLight(main) || ds.some((d) => d !== main && !isLightSide(d)))) fails.push("light");
  if (w.cuisines?.length) {
    const ok = new Set(w.cuisines.flatMap(cuisinesOf));
    if (!cuisines.some((x) => ok.has(x))) fails.push("cuisines");
  }
  if (w.noCuisines?.length) {
    const no = new Set(w.noCuisines.flatMap(cuisinesOf));
    const chinese = w.noCuisines.some((x) => /chinese/.test(x));
    if (cuisines.some((x) => no.has(x)) || (chinese && ds.some((d) => (d.kind && (CHINESE_KINDS as readonly string[]).includes(d.kind)) || CHINESE_NAME.test(d.name)))) fails.push("noCuisines");
  }
  const certain = (w.kinds ?? []).map(kindOfWord).filter((k): k is string => !!k);
  if (certain.length && !c.isUsual && ds.some((d) => d.kind)) {
    // A food type the data names as a dish kind ("curry", "kebab", "ice cream"): a line of that kind is on the card.
    if (!ds.some((d) => d.kind && certain.includes(d.kind))) fails.push("kind");
  } else if (w.kinds?.length && !c.isUsual) {
    // Lenient: the name, tags, kind or description says it ("Meen Curry" is a fish curry by its description).
    const hit = w.kinds.some((k) => { const re = wordRe(k); return re.test(c.headline) || ds.some((d) => re.test(d.name) || d.tags.some((t) => re.test(t.replace(/_/g, " "))) || (d.kind ?? "").replace(/_/g, " ").startsWith(k) || re.test(clean(d.description ?? ""))); });
    if (!hit) fails.push("kinds");
  }
  // A meat wanted that the customer's diet rules out ("chicken" for a veg profile): the guard says so; not a miss here.
  const eats = effectiveDiet(ctx.tools.customer, ctx.tools.state);
  const barred = (x: string) => (eats === "veg" && ["chicken", "mutton", "fish", "prawn", "egg"].includes(x)) || (eats === "egg" && ["chicken", "mutton", "fish", "prawn"].includes(x));
  for (const x of c.isUsual ? [] : w.want) if (!barred(x.word) && !ds.some((d) => hasIng(d, x.word))) fails.push(`want:${x.word}`);
  // The head count: the mains feed the table (serves x quantity), when the menu says how many a dish serves.
  if ((w.people ?? 1) > 1 && !c.group && !c.isUsual) {
    const q2 = ctx.tools.state.quotes.get(c.quoteId);
    const lines = q2 ? q2.lines.map((l) => ({ d: ctx.tools.dish(l.dishId), qty: l.qty })).filter((x) => x.d && !SIDE_COURSES.has(x.d.course)) : [];
    if (lines.length && lines.every((x) => x.d!.serves)) {
      const feeds = lines.reduce((n, x) => n + x.d!.serves! * x.qty, 0);
      if (feeds < w.people!) fails.push("people");
    }
  }
  for (const a of w.avoid) {
    const key = `avoid:${a.word}`;
    if (a.via === "madeFrom") {
      if (ds.some((d) => madeFromHit(d, [a.word]))) fails.push(key);
      continue;
    }
    const re = wordRe(a.word);
    const said = ds.some((d) => hasIng(d, a.word) || d.tags.some((t) => re.test(t)));
    if (said) {
      fails.push(key);
      continue;
    }
    if (a.via === "name" || ds.every((d) => surelyWithout(d, a.word))) continue;
    // An ingredient the menu declares as an allergen class: no class, none of it. Otherwise the menu can't say.
    const cls = ALLERGEN_OF[a.word];
    if (cls ? ds.some((d) => d.allergens.includes(cls)) : true) unknown.push(key);
  }
  return { fails, unknown };
}

/** The wishes a closest card may miss (one of them, never two). */
function relaxable(key: string): boolean {
  return !NEVER_RELAX.includes(key as never) && !key.startsWith("avoid:");
}

// ---------------------------------------------------------------------------
// Searching by the list
// ---------------------------------------------------------------------------

/**
 * Every dish near the customer, open now, checked against the whole list: the gate's own search, at least as complete
 * as "is there any card that fits" (all kitchens, page after page). Single dishes first (enough portions for the
 * table), then a main with the side asked for from the same kitchen ("paneer with roti"). Every card is a real quote.
 * `skip` is one wish left out (for the closest card that misses only it).
 */
function findFits(ctx: PlanContext, w: Wishes, o: { shown: string[]; more: boolean }, opts: { exclude?: string[]; n?: number; skip?: string; onlyRids?: Set<string>; sameNames?: boolean } = {}): OptionCard[] {
  const tools = ctx.tools;
  const n = opts.n ?? 3;
  const skip = opts.skip;
  const ww = skip ? withoutKey(w, skip) : w;
  const kinds = [...new Set((ww.kinds ?? []).map(kindOfWord).filter((k): k is string => !!k))] as DishKind[];
  const lenientKinds = (ww.kinds ?? []).filter((k) => !kindOfWord(k));
  const diet: Diet | undefined = ww.vegan || ww.diet === "veg" ? "veg" : ww.diet === "egg" ? "egg" : undefined;
  const families = ww.cuisines?.length ? [...new Set(ww.cuisines.flatMap(cuisinesOf))] : undefined;
  const noFam = new Set((ww.noCuisines ?? []).flatMap(cuisinesOf));
  const people = Math.max(1, ww.people ?? 1);
  const exclude = new Set([...(opts.exclude ?? []), ...(o.more ? o.shown : [])]);
  // Two things wanted ("paneer with roti"): a card may carry them on two dishes from one kitchen.
  const lineWants = ww.want.length >= 2 ? ww.want.map((x) => x.word) : ww.want.filter((x) => x.via === "line").map((x) => x.word);
  const ok = (key: string, f: string[]) => f.every((k) => k === skip || (skip === "want" && k.startsWith("want:")));
  const dishOk = (h: DishHit, ignoreWant: boolean): boolean => {
    const d = h.dish;
    if (exclude.has(d.id) || !d.available) return false;
    if (ww.vegan && (d.diet !== "veg" || d.allergens.includes("dairy") || d.allergens.includes("egg"))) return false;
    if (ww.minRating !== undefined && !((ratingOf(d, tools.restaurant(h.restaurant.id)) ?? 0) >= ww.minRating)) return false;
    if (noFam.size && h.restaurant.cuisines.some((c) => noFam.has(c.toLowerCase()))) return false;
    if (ww.light && !isLight(d)) return false;
    if (ww.budget?.maxPaise !== undefined && d.pricePaise * Math.ceil(people / Math.max(1, d.serves || 1)) > ww.budget.maxPaise) return false;
    for (const a of ww.avoid) if (a.via === "madeFrom" ? madeFromHit(d, [a.word]) : hasIng(d, a.word)) return false;
    if (!ignoreWant) for (const x of ww.want) if (!hasIng(d, x.word)) return false;
    if (lenientKinds.length && !lenientKinds.some((k) => { const re = wordRe(k); return re.test(d.name) || d.tags.some((t) => re.test(t)) || re.test(clean(d.description ?? "")); })) return false;
    return true;
  };
  const quote = (rid: string, lines: Array<{ dishId: string; qty: number }>): OptionCard | undefined => {
    try {
      for (const l of lines) { const d = tools.dish(l.dishId); if (d) tools.allowDish(d); }
      const q = tools.quote(tools.buildCart(rid, lines).id);
      return tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, people), "");
    } catch {
      return undefined;
    }
  };
  const out: OptionCard[] = [];
  const used = new Set<string>();
  const names = new Set<string>();
  // "More": a dish name already shown is not new, even from another kitchen.
  if (o.more && !opts.sameNames) for (const id of o.shown) { const d = tools.dish(id); if (d) names.add(d.name.replace(/\s*\([^)]*\)\s*$/, "").toLowerCase()); }
  let quotes = 0;
  const feeOf = new Map<string, number>();
  const mains: DishHit[] = [];
  // The pool: every available dish this customer may eat at every kitchen open now and in range.
  const pool: DishHit[] = [];
  const nearby = nearbyOf(ctx);
  // A service without a kitchen list (the eval fake): the menu search, page by page.
  if (!nearby) {
    const seen: string[] = [];
    for (let page = 0; page < 6; page++) {
      const hits = tools.searchMenu({ ...(kinds.length ? { kinds } : {}), ...(diet ? { diet } : {}), ...(ww.jain ? { jain: true } : {}), ...(ww.allergens.length ? { excludeAllergens: ww.allergens } : {}), limit: 50, excludeDishIds: seen });
      if (!hits.length) break;
      for (const h of hits) { seen.push(h.dish.id); if (opts.onlyRids && !opts.onlyRids.has(h.restaurant.id)) continue; if (!families || h.restaurant.cuisines.some((c) => families.includes(c.toLowerCase()))) pool.push(h); }
      if (hits.length < 50) break;
    }
  }
  for (const k of nearby ?? []) {
    if (opts.onlyRids && !opts.onlyRids.has(k.id)) continue;
    if (families && !k.cuisines.some((c) => families.includes(c.toLowerCase()))) continue;
    const r = tools.restaurant(k.id);
    if (!r) continue;
    const km = tools.distanceKm(k.id);
    for (const d of tools.kitchenMenu(k.id)) {
      if (!d.available || !isSafe(d, tools.customer, tools.state)) continue;
      if (kinds.length ? !(d.kind && kinds.includes(d.kind)) : SIDE_COURSES.has(d.course) && !lineWants.length) continue;
      if (diet === "veg" && d.diet !== "veg") continue;
      if (diet === "egg" && d.diet === "non_veg") continue;
      if (ww.jain && !(d.jain === true || d.tags.includes("jain") || /\bjain\b/i.test(d.name))) continue;
      if (ww.allergens.some((x) => d.allergens.includes(x))) continue;
      if (!SIDE_COURSES.has(d.course) && ((ww.spice?.min !== undefined && d.spiceLevel < ww.spice.min) || (ww.spice?.max !== undefined && d.spiceLevel > ww.spice.max))) continue;
      pool.push({ dish: d, restaurant: r as unknown as DishHit["restaurant"], distanceKm: km });
    }
  }
  // Best first: rated higher, then cheaper (the oracle accepts any fit; the customer sees the best ones).
  const score = (h: DishHit) => (ratingOf(h.dish, tools.restaurant(h.restaurant.id)) ?? 0) * 1000 - h.dish.pricePaise / 100;
  pool.sort((x, y) => score(y) - score(x));
  for (const h of pool) {
    if (out.length >= n || quotes >= 30) break;
    if (!dishOk(h, false)) {
      if (lineWants.length && dishOk(h, true)) mains.push(h);
      continue;
    }
    if (SIDE_COURSES.has(h.dish.course) && !kinds.length) continue;
    if (used.has(h.restaurant.id) && out.length < n - 1) continue;
    // One card per dish name: "the Quarter Chicken Mandi" must point at one card.
    const nm = h.dish.name.replace(/\s*\([^)]*\)\s*$/, "").toLowerCase();
    if (names.has(nm)) continue;
    const qty = Math.ceil(people / Math.max(1, h.dish.serves || 1));
    // A budget "in total": a kitchen's fees, learnt from its first quote, rule out dishes that cannot fit (no quote spent).
    const fee = feeOf.get(h.restaurant.id);
    // Fees grow with the price (taxes), so a cheaper dish pays a little less than the one learnt from: a 15% margin.
    if (ww.budget?.maxPaise !== undefined && fee !== undefined && h.dish.pricePaise * qty + fee * 0.85 > ww.budget.maxPaise) continue;
    quotes++;
    const lines = [{ dishId: h.dish.id, qty }];
    // A meal for the table is a meal: a curry or a dry dish for 2+ comes with bread or rice from the same kitchen.
    if (people > 1 && !kinds.length && mealMissingBase([h.dish], people, { meal: ww.meal as ParsedRequest["meal"], keywords: [] })) {
      const base = tools.kitchenMenu(h.restaurant.id).filter((d) => d.available && isMealBase(d) && isSafe(d, tools.customer, tools.state) && (!diet || diet !== "veg" || d.diet === "veg") && !ww.allergens.some((x) => d.allergens.includes(x)) && !ww.avoid.some((a) => (a.via === "madeFrom" ? madeFromHit(d, [a.word]) : hasIng(d, a.word)))).sort((a, b) => a.pricePaise - b.pricePaise)[0];
      if (!base) continue;
      lines.push({ dishId: base.id, qty: Math.ceil(people / Math.max(1, base.serves || 1)) });
    }
    const card = quote(h.restaurant.id, lines);
    if (!card) continue;
    if (!feeOf.has(h.restaurant.id)) feeOf.set(h.restaurant.id, Math.max(0, spendPaise(tools.state, card.bill) - card.bill.itemTotalPaise));
    const cf = checkCard(ctx, w, card).fails;
    if (ok(skip ?? "", cf)) { out.push(card); used.add(h.restaurant.id); names.add(nm); }
    else { if (process.env.DEBUG_FITS) console.log(`[fits] drop ${h.dish.name} @${h.restaurant.name}: ${cf}`); tools.state.options.delete(card.optionId); }
  }
  // A main and the side asked with it, from one kitchen ("paneer with roti").
  if (out.length < n && lineWants.length) {
    for (const h of mains.slice(0, 12)) {
      if (out.length >= n || quotes >= 40) break;
      const menu = tools.safeKitchenMenu(h.restaurant.id, { ...(diet ? { diet } : {}), ...(ww.allergens.length ? { excludeAllergens: ww.allergens } : {}) }) ?? [];
      const lines = [{ dishId: h.dish.id, qty: Math.ceil(people / Math.max(1, h.dish.serves || 1)) }];
      for (const word of lineWants) {
        if (hasIng(h.dish, word)) continue;
        const side = menu.map((x) => x.dish).filter((d) => d.available && d.id !== h.dish.id && hasIng(d, word) && !ww.avoid.some((a) => (a.via === "madeFrom" ? madeFromHit(d, [a.word]) : hasIng(d, a.word)))).sort((a, b) => a.pricePaise - b.pricePaise)[0];
        if (side) lines.push({ dishId: side.id, qty: people > 1 ? Math.ceil(people / Math.max(1, side.serves || 1)) : 1 });
      }
      if (lines.length < 2) continue;
      quotes++;
      const card = quote(h.restaurant.id, lines);
      if (!card) continue;
      if (ok(skip ?? "", checkCard(ctx, w, card).fails)) out.push(card);
      else tools.state.options.delete(card.optionId);
    }
  }
  // "More" with no new name left: the same dish from another kitchen is still a new dish (never "that's everything" while one fits).
  if (o.more && !out.length && !opts.sameNames) return findFits(ctx, w, o, { ...opts, sameNames: true });
  if (process.env.DEBUG_FITS) console.log(`[fits] skip=${skip} kinds=${kinds} pool=${pool.length} quotes=${quotes} out=${out.map((c) => c.headline)}`);
  return out;
}

/**
 * "Ek dessert bhi" where the chosen kitchen has none: the same kind of food that fits the whole list, at another
 * open kitchen in range that also sells the add-on, as one card with a real quote. Undefined when no kitchen has both.
 */
export function addOnPair(ctx: PlanContext, w0: Wishes, heroRid: string, addCourse: "dessert" | "drink", mainKind?: string, sameMain?: string): { card: OptionCard; overPaise: number } | undefined {
  const tools = ctx.tools;
  const w: Wishes = JSON.parse(JSON.stringify(w0));
  delete (w as { meal?: unknown }).meal;
  if (!w.kinds?.length && mainKind && mainKind !== "other") w.kinds = [mainKind];
  if (!w.kinds?.length && !w.want.length) return undefined;
  const diet: Diet | undefined = w.vegan || w.diet === "veg" ? "veg" : w.diet === "egg" ? "egg" : undefined;
  const people = Math.max(1, w.people ?? 1);
  // The add-on each open kitchen in range sells that keeps the list (rated higher, then cheaper).
  const addOf = new Map<string, Dish>();
  const kitchens = nearbyOf(ctx)?.map((k) => k.id) ?? [...new Set(tools.searchMenu({ limit: 50, ...(diet ? { diet } : {}) }).map((h) => h.restaurant.id))];
  for (const rid of kitchens) {
    if (rid === heroRid) continue;
    const best = tools.kitchenMenu(rid)
      .filter((d) => d.available && d.course === addCourse && isSafe(d, tools.customer, tools.state))
      .filter((d) => (diet !== "veg" || d.diet === "veg") && (diet !== "egg" || d.diet !== "non_veg") && (!w.vegan || (!d.allergens.includes("dairy") && !d.allergens.includes("egg"))))
      .filter((d) => !w.jain || d.jain === true || d.tags.includes("jain") || /\bjain\b/i.test(d.name))
      .filter((d) => !w.allergens.some((x) => d.allergens.includes(x)) && !w.avoid.some((a) => (a.via === "madeFrom" ? madeFromHit(d, [a.word]) : hasIng(d, a.word))))
      .sort((a, b) => (ratingOf(b, tools.restaurant(rid)) ?? 0) - (ratingOf(a, tools.restaurant(rid)) ?? 0) || a.pricePaise - b.pricePaise)[0];
    if (best) addOf.set(rid, best);
  }
  if (!addOf.size) return undefined;
  const fits = findFits(ctx, w, { shown: [], more: false }, { n: 30, onlyRids: new Set(addOf.keys()) });
  let near: { card: OptionCard; overPaise: number } | undefined;
  for (const card of fits) {
    const extra = addOf.get(card.restaurant.id);
    const q0 = tools.state.quotes.get(card.quoteId);
    tools.state.options.delete(card.optionId);
    if (!extra) continue;
    // An order in progress keeps its dish: only the same dish from another kitchen may carry the add-on.
    if (sameMain && (mainOf(tools, card)?.name ?? "").replace(/\s*\([^)]*\)\s*$/, "").toLowerCase() !== sameMain) continue;
    const lines = [...(q0 ? q0.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })) : card.dishes.map((d) => ({ dishId: d.dishId, qty: d.qty }))), { dishId: extra.id, qty: people > 1 ? Math.ceil(people / Math.max(1, extra.serves || 1)) : 1 }];
    try {
      for (const l of lines) { const d = tools.dish(l.dishId); if (d) tools.allowDish(d); }
      const q = tools.quote(tools.buildCart(card.restaurant.id, lines).id);
      const pair = tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, people), "");
      const fails = checkCard(ctx, w, pair).fails.filter((k) => k !== "kind" && k !== "kinds" && !k.startsWith("want:"));
      if (!fails.length) { if (near) tools.state.options.delete(near.card.optionId); return { card: pair, overPaise: 0 }; }
      // Over the budget only because of the add-on: kept as the closest, said with the amount over.
      const over = w.budget?.maxPaise !== undefined ? spendPaise(tools.state, pair.bill) - w.budget.maxPaise : 0;
      if (fails.length === 1 && fails[0] === "budget" && over > 0 && (!near || over < near.overPaise)) { if (near) tools.state.options.delete(near.card.optionId); near = { card: pair, overPaise: over }; }
      else tools.state.options.delete(pair.optionId);
    } catch {
      /* the next kitchen */
    }
  }
  return near;
}

function withoutKey(w: Wishes, key: string): Wishes {
  const o: Wishes = JSON.parse(JSON.stringify(w));
  if (key.startsWith("want:")) o.want = o.want.filter((x) => x.word !== key.slice(5));
  else delete (o as unknown as Record<string, unknown>)[key];
  return o;
}

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

export interface GateOptions {
  /** This turn's number (s24.turn). */
  turn: number;
  /** A wish changed this turn. */
  changed: boolean;
  /** Keys that changed this turn, for the acknowledgement. */
  changedKeys: string[];
  /** "More", "similar", "what else": only dishes not shown yet. */
  more: boolean;
  /** The customer's words this turn: a dish they name stands, even if it misses a limit (never a hard wish). */
  said?: string;
  /** Dish ids shown on cards before this turn. */
  shown: string[];
  /** The reply's closing step (state.ts closeReply), for a reply the gate rebuilt. */
  close?: (r: AgentReply) => AgentReply;
  /** A quantity edit this turn ("make it 2"): the head count is not held. */
  resize?: boolean;
}

export interface GateResult {
  reply: AgentReply;
  /** What the gate did, for logs and tests. */
  did: "none" | "kept" | "dropped" | "refilled" | "closest" | "nothing" | "searched";
  ms: number;
}

const nameOf = (ctx: PlanContext, c: OptionCard) => (mainOf(ctx.tools, c)?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The card is the order in progress (confirm asked or bill open): the same kitchen, dishes and quantities. */
export function isOrderInProgress(ctx: PlanContext, c: OptionCard): boolean {
  const st31 = ctx.tools.state as { m31?: { stage?: string; pending?: { conf?: { restaurant: { id: string }; lines: Array<{ dishId: string; qty: number }> } } } };
  const conf = (st31.m31?.stage ? st31.m31.pending?.conf : undefined) ?? voice(ctx.tools.state).bill?.conf;
  const q = ctx.tools.state.quotes.get(c.quoteId);
  if (!conf || !q) return false;
  const key = (rid: string, ls: Array<{ dishId: string; qty: number }>) => `${rid}|${ls.map((l) => `${l.dishId}x${l.qty}`).sort().join("+")}`;
  return key(q.restaurantId, q.lines) === key(conf.restaurant.id, conf.lines);
}

export function gate(ctx: PlanContext, reply: AgentReply, w: Wishes, o: GateOptions): GateResult {
  const t0 = performance.now();
  // The main dish of every card shown so far: "more" never shows one again (a side shown in a pair may lead later).
  const sm = s24(ctx.tools.state) as { mains34?: string[] };
  const mainsBefore = new Set(sm.mains34 ?? []);
  const mainId = (c: OptionCard) => mainOf(ctx.tools, c)?.id ?? c.dishes[0]?.dishId ?? "";
  const done = (r: AgentReply, did: GateResult["did"]): GateResult => {
    if (process.env.DEBUG_GATE) console.log(`[gate] did=${did} keys=${o.changedKeys}`);
    if (r.options?.length) sm.mains34 = [...new Set([...(sm.mains34 ?? []), ...r.options.map(mainId)])].slice(-200);
    (sm as { budget34?: number }).budget34 = w.budget?.maxPaise;
    return { reply: r, did, ms: performance.now() - t0 };
  };
  if (!hasWishes(w) && !o.more) return done(reply, "none");
  // Never an order, a bill, a pay step or a confirm sentence: those are the customer's own words acted on.
  if (reply.confirmation || reply.act || reply.confirm || reply.needs || reply.wait) return done(reply, "none");
  // An answer about a dish, a comparison or a list of places: about what the customer pointed at, not a new pick.
  if (reply.answer || reply.compare || reply.restaurants?.length) return done(reply, "none");
  const ww: Wishes = o.resize ? { ...w, people: undefined } : w;
  // The order in progress shown again (dish, quantity and kitchen as the customer confirmed them): theirs, never swapped.
  if (reply.options?.length === 1 && isOrderInProgress(ctx, reply.options[0]!)) return done(reply, "kept");
  // A quantity change ("3 of those") is about the dish the customer chose: never swapped here; the words stay true.
  // Only while the cards are the dishes already chosen: a re-search on a quantity turn is checked like any other.
  // (Or the dish the last reply offered by name, "Open now: Dal Fry. Want that instead?", sized as the customer asked.)
  const lastText = (talk(ctx.tools.state).lastText ?? "").toLowerCase();
  const chosen = (c: OptionCard) => mainsBefore.has(mainId(c)) || (!!lastText && lastText.includes((mainOf(ctx.tools, c)?.name ?? "\u0000").replace(/\s*\([^)]*\)\s*$/, "").toLowerCase()));
  if (o.resize && reply.options?.length && reply.options.every((c) => chosen(c) || !checkCard(ctx, ww, c).fails.some((k) => k === "kind" || k === "kinds"))) return done(fixOver(ctx, reply, ww), "kept");
  const cards = reply.options ?? [];
  if (!cards.length) {
    // A wish said, and no cards and no answer: search by the list (never in place of a question or an answer).
    const plain = !reply.ask && !reply.answer && !reply.compare && !reply.restaurants?.length && !reply.highlight && !reply.more && !reply.undo;
    // A question back ("A wrap, a thali or a rice bowl?") or an honest "nothing" line stands.
    // "More" or "similar" that found nothing new: the list says what is left, or what blocks.
    // "More" of something: a food, a cuisine or a thing wanted is on the list (never after a fresh start with only a diet).
    const ofSomething = !!(w.kinds?.length || w.want.length || w.cuisines?.length);
    if (o.more && plain && ofSomething && GENERIC.test(reply.text)) return done(rebuild(ctx, reply, ww, o, []), "searched");
    // "More" with no cards back ("That's every paneer near you: 1"): new dishes that fit the whole list, if any.
    if (o.more && ofSomething && !/\b(?:in it|about it|in this|in that|ingredients?|made of|made with)\b/i.test(o.said ?? "") && !reply.answer && !reply.compare && !reply.restaurants?.length && !reply.undo) {
      const fresh = findFits(ctx, ww, o);
      if (fresh.length) return done(show(ctx, reply, ww, o, fresh, reqOf(ctx)), "searched");
    }
    // A wish said and a bare "nothing meets all of that" back (no wish named as the blocker): checked against the
    // whole list, and the blocker named.
    if (o.changed && plain && /^Nothing (?:open )?(?:right now )?meets all of that\b/.test(reply.text)) return done(rebuild(ctx, reply, ww, o, []), "searched");
    // "Nothing fits" (or "can't find") said while the list has wishes: checked on the whole menu; fits are shown.
    // Never on a turn that orders by name: the dish asked for is the customer's, not a search.
    // Nor about one kitchen the customer named ("Smash & Bun has no biryani that fits you").
    const oneKitchen = !!(ctx.tools.state.lastRequest as ParsedRequest | undefined)?.onlyRestaurantIds?.length || /^[A-Z][^.?!]{0,60} has no\b/.test(reply.text);
    if (plain && o.changed && !oneKitchen && hasWishes(w) && NOTHING_SAID.test(reply.text) && !ORDERISH.test((o.said ?? "").toLowerCase())) {
      const found = findFits(ctx, ww, o);
      if (found.length) return done(show(ctx, reply, ww, o, found, reqOf(ctx)), "searched");
    }
    // A wish said and only a generic line back ("Still on…", "Sorry, I didn't catch that"): search by the list.
    if (o.changed && plain && GENERIC.test(reply.text)) return done(rebuild(ctx, reply, ww, o, []), "searched");
    // Part 3 follow-up: a budget changed ("300 works too") and no card back (only "Still on cake…" or a question):
    // the list re-ranked under the new budget, said in one short line ("Under ₹300, then: …").
    if (o.changed && o.changedKeys.includes("budget") && ofSomething && o.shown.length > 0 && !reply.options?.length && !reply.confirm && !(reply as { confirmation?: unknown }).confirmation && !reply.act && !reply.answer && !reply.compare && !reply.restaurants?.length) return done(rebuild(ctx, { ...reply, ask: undefined, offer: undefined, suggestions: undefined }, ww, o, []), "searched");
    // Part 3 follow-up (9): a wish said ("with mushroom") and a total quoted back with no card and no dish named
    // ("That comes to ₹275 in total, ₹125 over your ₹150"): never a price without a dish; search by the whole list.
    if (o.changed && o.changedKeys.includes("want") && !reply.options?.length && !reply.confirm && !(reply as { confirmation?: unknown }).confirmation && !reply.act && /\b[Tt]hat comes to ₹/.test(reply.text)) return done(rebuild(ctx, { ...reply, ask: undefined, offer: undefined, suggestions: undefined }, ww, o, []), "searched");
    // Part 2 step 6: with a thread (a food, cuisine or thing wanted on the list), never a generic restart ("What are
    // you in the mood for?", "I can help you order food", "More of what?"): new dishes by the list, the shown left out.
    if (plain && ofSomething && RESTART.test(reply.text) && !/\?\s*$/.test(o.said ?? "")) return done(rebuild(ctx, reply, ww, o, [...o.shown]), "searched");
    return done(reply, "none");
  }
  const shown = new Set(o.shown);
  // "Something sweet too", "ek cold drink bhi": another course, not the food on the list.
  const addOn = /\b(?:sweet|sweets|dessert|desserts|meetha|mithai|drink|drinks|cold drink|juice|lassi|chai|coffee|side)\b/i.test(o.said ?? "") && !o.changedKeys.includes("kinds");
  const checks = new Map(cards.map((c) => { const x = checkCard(ctx, ww, c); return [c.optionId, addOn ? { ...x, fails: x.fails.filter((k) => k !== "kind" && k !== "kinds" && !k.startsWith("want:")) } : x] as const; }));
  // A reply that already names a miss plainly ("the closest is…", "₹46 over your ₹250", "nothing hot fits") may show
  // cards missing a limit; never one breaking a hard wish.
  // A "more" page carries the thread's first line ("These are medium spice (nothing hot fits)"), said once.
  // A food type missed is never a near miss; a near miss is honest only when nothing on the menu fits it all.
  let fitsCache: OptionCard[] | undefined;
  const fitsNow = () => (fitsCache ??= findFits(ctx, ww, o, { exclude: cards.flatMap((c) => c.dishes.map((d) => d.dishId)) }));
  const honest = (keys: string[]) => !keys.includes("kind") && (!!reply.more || HONEST.test(reply.text) || keys.every((k) => honestFor(k, reply.text))) && !fitsNow().length;
  const kind = (c: OptionCard): "ok" | "food" | "soft" | "hard" | "seen" => {
    if (o.more && (reply.more ? mainsBefore.has(mainId(c)) : c.dishes.every((d) => shown.has(d.dishId)))) return "seen";
    const f = checks.get(c.optionId)!.fails;
    if (f.some(isHard)) return "hard";
    const soft = f.filter((k) => k !== "kinds");
    // A card already on screen, judged when it was shown, with no wish changed since: its near-miss stands.
    const said = ` ${(o.said ?? "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
    const named = c.dishes.some((d) => { const n = d.name.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z0-9 ]+/g, " ").trim(); return n.includes(" ") && said.includes(` ${n} `); });
    // A dish the customer named stands, but not without the side they asked with it ("dal makhani with rice").
    const judged = (named && !soft.some((k) => k.startsWith("want:"))) || (!o.changed && !o.more && c.dishes.every((d) => shown.has(d.dishId)) && !soft.includes("kind") && (!soft.length || !fitsNow().length));
    if (soft.length && !judged && !(reply.closest === c.optionId && soft.length === 1 && !soft.includes("kind") && !fitsNow().length) && !honest(soft)) return "soft";
    return f.includes("kinds") ? "food" : "ok";
  };
  // A bare yes to an offer of another food ("Your biryani has rice. Want something without rice instead?" "yes"): the
  // customer let the food go; the cards the engine found for it stand, and the list drops the food.
  const yesOnly = /^\s*(?:yes|yeah|yep|haan|han|ha|ok|okay|sure|ji|theek hai|chalo)\b[\s.!,]*(?:please|pls|ji)?[\s.!]*$/i.test(o.said ?? "");
  if (yesOnly && !o.changed && cards.every((c) => checks.get(c.optionId)!.fails.every((k) => k === "kind" || k === "kinds")) && cards.some((c) => checks.get(c.optionId)!.fails.length)) {
    delete w.kinds;
    w.changed.kinds = o.turn;
    return done(finish(ctx, reply, w, checkMap(ctx, w, reply)), "kept");
  }
  const kinds = new Map(cards.map((c) => [c.optionId, kind(c)] as const));
  if (process.env.DEBUG_GATE) console.log(`[gate] ${cards.map((c) => `${nameOf(ctx, c)}=${kinds.get(c.optionId)}:${checks.get(c.optionId)!.fails.join(",")}`).join(" | ")}`);
  const bad = cards.filter((c) => !["ok", "food"].includes(kinds.get(c.optionId)!));
  const lead = cards.find((c) => c.optionId === reply.pick) ?? cards[0]!;
  const leadKind = kinds.get(lead.optionId)!;
  // Only the lead's food is in doubt (it may not be the dish asked): a dish that fits it all comes first, if there is one.
  if (leadKind === "food" && !FOOD_MISS_SAID.test(reply.text) && !EXPLAINS.test(reply.text) && o.changedKeys.some((k) => k === "kinds" || k === "want")) {
    const found = refill(ctx, ww, o, []);
    if (found && found.cards.some((c) => !checkCard(ctx, ww, c).fails.length)) return done(show(ctx, drop(ctx, reply, cards), ww, o, found.cards, found.req), "refilled");
    // No card on screen is the food just asked for, and nothing fits it all: say what blocks it, never a swap in silence.
    if (cards.every((c) => kinds.get(c.optionId) !== "ok")) return done(nothingFits(ctx, drop(ctx, reply, cards), ww, o), "nothing");
  }
  // Part 2 (brief 2.2): a wish change that only brings back dishes already shown ("under 300" after a few pages)
  // leads with dishes not shown yet when any fit the whole list; the ones seen fill the rest of the page.
  if (!bad.length && loosened(ctx, w, o) && !reply.closest && !reply.onePick && cards.every((c) => mainsBefore.has(mainId(c)))) {
    const fresh = findFits(ctx, ww, o, { exclude: [...o.shown, ...cards.flatMap((c) => c.dishes.map((d) => d.dishId))] }).filter((c) => !mainsBefore.has(mainId(c)));
    if (fresh.length) return done(show(ctx, drop(ctx, reply, cards), ww, o, [...fresh, ...cards].slice(0, 3), reqOf(ctx)), "refilled");
  }
  if (!bad.length && (leadKind === "ok" || leadKind === "food")) return done(finish(ctx, reply, ww, checks), "kept");
  // The lead fits (or only its food is in doubt: the engine's own food matching stands): runner-ups that break go.
  if (leadKind === "ok" || leadKind === "food") {
    // Only runner-ups go: their names leave the text. "More" keeps a full page: new dishes that fit fill it.
    const r = drop(ctx, reply, bad);
    if (o.more && !reply.more && (r.options?.length ?? 0) < Math.min(3, cards.length)) {
      const found = refill(ctx, ww, o, cards.flatMap((c) => c.dishes.map((d) => d.dishId)));
      if (found) return done(show(ctx, r, ww, o, [...(r.options ?? []), ...found.cards].slice(0, 3), found.req), "refilled");
    }
    return done(finish(ctx, r, ww, checkMap(ctx, ww, r)), "dropped");
  }
  // The lead breaks a wish, or may not be the food asked: dishes not shown, built from the list, checked again.
  const rest = drop(ctx, reply, bad);
  const keep = (rest.options ?? []).filter((c) => kinds.get(c.optionId) === "ok");
  // The engine's own cards that fit come first (its ranking stands); a search by the list only when none fits.
  if (keep.length) return done(show(ctx, rest, ww, o, keep.slice(0, 3), ctx.tools.state.lastRequest as ParsedRequest), "refilled");
  const found = refill(ctx, ww, o, bad.flatMap((c) => c.dishes.map((d) => d.dishId)));
  if (found) return done(show(ctx, rest, ww, o, found.cards, found.req), "refilled");
  if (rest.options?.length) return done(show(ctx, rest, ww, o, rest.options.slice(0, 3), ctx.tools.state.lastRequest as ParsedRequest), "refilled");
  return done(nothingFits(ctx, rest, ww, o), "nothing");
}

const NOTHING_SAID = /(\bnothing\b[^.?!]{0,60}\b(?:fits|matches|near you|right now|available)\b|\bno [^.?!]{0,60}\b(?:fits|matches)\b|\b(?:couldn'?t|can'?t|could not|cannot) find\b|\bdon'?t have any\b|\bnone (?:of them )?(?:fit|match)|\bkoi nahi\b|\bnahi mila\b)/i;
const RESTART = /^(?:What are you in the mood for|I can help you order food|More of what|Tell me a dish)\b/;
const GENERIC = /^(?:Still on|We're still on|Let's stay with|Same as I said|I can help you order food|Sorry, I didn't catch|What are you in the mood for)\b/;

/** The reply itself says the food asked for is missing ("the closest is…", "without paneer", "nothing with X fits"). */
const FOOD_MISS_SAID = /\b(?:closest|without [a-z]+|no [a-z ]{1,30} (?:near you|fits|here|on (?:the )?menu)|nothing [^.]{0,60}\bfits?|or the [^.?]{1,60}\?$)/i;
/** The reply says why the food asked for is not on the cards (diet, allergy, not on menus): it stands. */
const EXPLAINS = /\b(?:set to|allerg\w*|can't|cannot|don't have|doesn't have|isn't on|not on (?:the )?menus?|instead)\b/i;

/** Hard wishes: a card that breaks one never shows, whatever the words say. */
const isHard = (k: string) => ["diet", "vegan", "jain", "allergens", "noCuisines"].includes(k) || k.startsWith("avoid:");
/** The reply names a miss itself (r29 rule D, r30, the rules engine's near misses). */
const HONEST = /\b(?:closest|nothing [^.]{0,60}\bfits?|Which one|no [a-z ]{1,30} fits|^Nothing\b[^.]{0,80}\b(?:comes in|is open|near you|right now)|Which matters more|or the [^.?]{1,60}\?$)/i;
/** The reply names this miss itself ("₹46 over your ₹250", "milder than you asked", "without rice"). */
function honestFor(key: string, text: string): boolean {
  const t = text;
  if (key === "budget" || key === "itemBudget") return /over your ₹|above your ₹|a bit over|over (?:your |the )?budget|over ₹\d/i.test(t);
  if (key === "minRating") return /under your \d|rated [\d.]+ at|below your/i.test(t);
  if (key === "maxMinutes") return /later than you asked|relaxed the time|quickest|min(?:utes)? late/i.test(t);
  if (key === "spice") return /(?:milder|hotter|spicier|less spicy) than you asked|nothing (?:hot|mild|spicy)[^.]{0,20} fits|medium spice|isn't (?:hot|spicy|mild)/i.test(t);
  if (key === "light") return /not (?:a )?light|nothing light|isn't light|heavier/i.test(t);
  if (key === "cuisines") return /from an? [a-z -]+ kitchen|not [a-z ]+ cuisine/i.test(t);
  if (key === "nonVeg") return /\bveg\b/i.test(t);
  if (key.startsWith("want:")) { const x = key.slice(5); return new RegExp(`\\b(?:without|no|isn't|is not|aren't)\\b[^.]{0,30}\\b${x}`, "i").test(t); }
  return /\b(?:isn't|is not|aren't)\b/i.test(t);
}

/** Kitchens open now and in range, once per turn (the list is fixed within a turn). */
type Nearby = Array<{ id: string; name: string; cuisines: string[] }>;
const nearbyMemo = new WeakMap<object, { v: Nearby | undefined }>();
function nearbyOf(ctx: PlanContext): Nearby | undefined {
  const key = ctx.tools as object;
  let m = nearbyMemo.get(key);
  if (!m) nearbyMemo.set(key, (m = { v: ctx.tools.kitchensNearby() as Nearby | undefined }));
  return m.v;
}

/** Dishes not shown that fit every wish, from a search built from the list. */
/** The budget said this turn is higher than before ("under 300" after "under 250"): new dishes may now fit and lead. */
const loosened = (ctx: PlanContext, w: Wishes, o: GateOptions) => {
  const sm = s24(ctx.tools.state) as { budget34?: number };
  return o.changed && !o.more && !o.resize && o.changedKeys.length === 1 && o.changedKeys[0] === "budget" && !/\?/.test(o.said ?? "") && sm.budget34 !== undefined && (w.budget?.maxPaise ?? Infinity) > sm.budget34;
};

function refill(ctx: PlanContext, w: Wishes, o: GateOptions, exclude: string[]): { cards: OptionCard[]; req: ParsedRequest } | undefined {
  const cards = findFits(ctx, w, o, { exclude });
  // Part 2 (brief 2.2): after a wish change, dishes not shown yet lead the page when any fit the whole list.
  if (loosened(ctx, w, o) && cards.length) {
    const seen = new Set((s24(ctx.tools.state) as { mains34?: string[] }).mains34 ?? []);
    const mainId = (c: OptionCard) => mainOf(ctx.tools, c)?.id ?? c.dishes[0]?.dishId ?? "";
    if (cards.every((c) => seen.has(mainId(c)))) {
      const fresh = findFits(ctx, w, o, { exclude: [...exclude, ...o.shown, ...cards.flatMap((c) => c.dishes.map((d) => d.dishId))] }).filter((c) => !seen.has(mainId(c)));
      if (fresh.length) return { cards: [...fresh, ...cards].slice(0, Math.max(3, fresh.length)), req: reqOf(ctx) };
    }
  }
  return cards.length ? { cards, req: reqOf(ctx) } : undefined;
}

/** The request left on state for later turns ("more", "cheaper") when the gate shows its own cards. */
function reqOf(ctx: PlanContext): ParsedRequest {
  return (ctx.tools.state.lastRequest as ParsedRequest | undefined) ?? { kind: "order", keywords: [], allergens: [] };
}

function checkMap(ctx: PlanContext, w: Wishes, r: AgentReply): Map<string, CardCheck> {
  return new Map((r.options ?? []).map((c) => [c.optionId, checkCard(ctx, w, c)] as const));
}

/** Drops cards: from the options, the screen and the text (their names). */
function drop(ctx: PlanContext, reply: AgentReply, gone: OptionCard[]): AgentReply {
  const st = ctx.tools.state;
  const ids = new Set(gone.map((c) => c.optionId));
  for (const id of ids) st.options.delete(id);
  st.lastOptionIds = st.lastOptionIds.filter((id) => !ids.has(id));
  const options = (reply.options ?? []).filter((c) => !ids.has(c.optionId));
  st.lastCards = ((st.lastCards ?? []) as OptionCard[]).filter((c) => !ids.has(c.optionId));
  let text = reply.text;
  let spoken = reply.spoken;
  for (const c of gone) {
    const n = esc(nameOf(ctx, c));
    // "Also X.", ", X", "and X" with the name: the sentence or clause goes.
    const re = new RegExp(`(?:\\s*(?:Also|Or|Another)[^.?!]*?\\b${n}\\b[^.?!]*[.?!])|(?:,?\\s*(?:and |or )?(?:the )?${n}\\b(?: from [^,.?!]+)?)`, "g");
    text = text.replace(re, "");
    if (spoken) spoken = spoken.replace(re, "");
  }
  const runnerUps = reply.runnerUps?.filter((id) => !ids.has(id));
  return { ...reply, options, text: text.replace(/\s{2,}/g, " ").replace(/\s+([.,?!])/g, "$1").trim(), ...(spoken !== undefined ? { spoken } : {}), ...(reply.pick && ids.has(reply.pick) ? { pick: undefined } : {}), ...(reply.closest && ids.has(reply.closest) ? { closest: undefined } : {}), ...(runnerUps ? { runnerUps } : {}), ...(reply.offer && ids.has(reply.offer.optionId) ? { offer: undefined } : {}), ...(reply.highlight && ids.has(reply.highlight) ? { highlight: undefined } : {}) };
}

/** The reply after the gate: the over-budget words made true, and what the menu can't confirm said once per dish. */
function finish(ctx: PlanContext, reply: AgentReply, w: Wishes, checks: Map<string, CardCheck>): AgentReply {
  let r = fixOver(ctx, reply, w);
  if (!r.options?.length) return r;
  // Brief 1.8: a "no X" the data can't confirm is never claimed ("None has onion"); the can't-confirm line is said
  // instead, once for each dish it is about, in the customer's language.
  const told = new Set((w as { toldDish?: string[] }).toldDish ?? []);
  const shownIds = new Set(r.options.map((c) => c.optionId));
  const unknownAll = new Set<string>();
  const fresh = new Set<string>();
  const newKeys: string[] = [];
  for (const [id, c] of checks) {
    if (!shownIds.has(id)) continue;
    const card = r.options.find((x) => x.optionId === id)!;
    const main = mainOf(ctx.tools, card)?.id ?? card.dishes[0]?.dishId ?? id;
    for (const k of c.unknown) {
      const x = k.slice(6);
      unknownAll.add(x);
      if (!told.has(`${x}|${main}`)) { fresh.add(x); newKeys.push(`${x}|${main}`); }
    }
  }
  let text = r.text;
  for (const x of unknownAll) {
    const xe = x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(`\\s*(?:None has|It has no|None of these has|None of them has|No) ${xe}(?: in (?:it|them|any of these))?\\.`, "gi"), "");
    text = text.replace(new RegExp(`\\s*None has ([^.]*?)\\b(?:or |and )?${xe}\\b,?\\s*`, "gi"), (m0, pre: string) => (pre.trim() ? ` None has ${pre.trim().replace(/,?\s*(?:or|and)$/, "")}. ` : " "));
  }
  text = text.replace(/\s{2,}/g, " ").replace(/\s+([.,?!])/g, "$1").trim();
  if (fresh.size) {
    const what = [...fresh].join(" or ");
    const hi = (ctx.tools.state as { s31?: { lang?: string } }).s31?.lang === "hi";
    (w as { toldDish?: string[] }).toldDish = [...told, ...newKeys].slice(-200);
    w.told = [...new Set([...(w.told ?? []), ...fresh])];
    // Part 4: the can't-confirm note is its own short sentence, never a bracket inside another clause.
    const whatHi = [...fresh].map((x) => INGREDIENT_HI[x] ?? x).join(" ya ");
    const line = hi ? `Menu se pakka nahi keh sakte ki isme ${whatHi} nahi hai.` : `The menu can't confirm it has no ${what}.`;
    text = insertBeforeQuestion(text, line);
  }
  return text === r.text ? r : { ...r, text };
}

/** Ingredient words a Hinglish speaker uses (anything else stays as the menu says it). */
const INGREDIENT_HI: Record<string, string> = { onion: "pyaaz", garlic: "lahsun", egg: "anda", eggs: "anda", milk: "doodh", ginger: "adrak", potato: "aloo", tomato: "tamatar", cheese: "cheese", sugar: "cheeni", coriander: "dhaniya" };

/** Sentences in a reply ("4.6" and "₹1,030" are not sentence ends). */
export function sentences(text: string): number {
  return text.split(/[.!?]+(?:\s+|$)/).filter((x) => x.trim()).length;
}

/** "X, ₹165 in total. Shall I get it?" + "(…)" = "X, ₹165 in total (…). Shall I get it?" */
function joinBeforeQuestion(text: string, clause: string): string {
  const m = /^(.*?)([.!])\s+([^.!?]*\?)\s*$/s.exec(text);
  if (m) return `${m[1]} ${clause}${m[2]} ${m[3]}`;
  const e = /^(.*?)([.!?])\s*$/s.exec(text);
  return e ? `${e[1]} ${clause}${e[2]}` : `${text} ${clause}`;
}

function insertBeforeQuestion(text: string, line: string): string {
  const m = /^(.*?[.!])\s+([^.!?]*\?)\s*$/s.exec(text);
  return m ? `${m[1]} ${line} ${m[2]}` : `${text} ${line}`.trim();
}

/** "₹N over your ₹M" only when the total is above the budget, and N is the total minus the budget. */
export function fixOver(ctx: PlanContext, reply: AgentReply, w: Wishes): AgentReply {
  const max = w.budget?.maxPaise;
  const OVER = /,?\s*(?:₹[\d,]+ (?:over your|over the|above your) ₹[\d,]+(?![\d,])(?! a dish| each| per)(?: budget)?(?: in total| for the food)?|over (?:your )?budget)/g;
  if (!OVER.test(reply.text)) return reply;
  const card = (reply.options ?? []).find((c) => c.optionId === (reply.closest ?? reply.pick)) ?? reply.options?.[0];
  if (!card || max === undefined) return reply;
  const spend = spendPaise(ctx.tools.state, card.bill);
  const fix = (s: string) =>
    spend > max
      ? s.replace(/₹([\d,]+) (over your|over the|above your) ₹([\d,]+)(?![\d,])(?! a dish| each| per)/g, (_m, _n, how) => `${rupees(Math.ceil((spend - max) / 100) * 100)} ${how} ${rupees(max)}`)
      : s.replace(OVER, "");
  return { ...reply, text: fix(reply.text), ...(reply.spoken ? { spoken: spend > max ? reply.spoken : reply.spoken.replace(/,?\s*[a-z][a-z -]* over your [a-z][a-z -]*?(?: for the food)?(?=[,.?]|$)/, "") } : {}) };
}

/**
 * The lead card broke a wish (or a wish said found no cards): search by the list for dishes not shown, check each,
 * and say it plainly. If nothing fits, the whole menu is checked, then the blocking wish is named.
 */
function rebuild(ctx: PlanContext, reply: AgentReply, w: Wishes, o: GateOptions, exclude: string[]): AgentReply {
  const found = refill(ctx, w, o, exclude);
  return found ? show(ctx, reply, w, o, found.cards, found.req) : nothingFits(ctx, reply, w, o);
}

function ack(w: Wishes, o: GateOptions): string {
  if (o.more) return "Here's something new";
  const said = o.changedKeys.map((k) => (k === "avoid" ? (w.avoid.length ? `no ${w.avoid.slice(-3).map((a) => a.word).join(" or ")}` : "") : k === "noCuisines" ? sayWish(w, "noCuisines") : k === "want" ? `with ${w.want.map((x) => x.word).join(" and ")}` : k === "kinds" ? (w.kinds ?? []).join(" or ") : sayWish(w, k))).filter(Boolean);
  if (!said.length) return "";
  const s = said.join(", ");
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}, then`;
}

/** Cards that fit every wish, said plainly: one pick, up to two more, every ₹ from the quote. */
function show(ctx: PlanContext, reply: AgentReply, w: Wishes, o: GateOptions, cards: OptionCard[], req: ParsedRequest): AgentReply {
  const st = ctx.tools.state;
  const top = cards[0]!;
  const spend = spendPaise(st, top.bill);
  const allIn = top.bill.grandTotalPaise;
  const also = cards.slice(1).map((c) => nameOf(ctx, c));
  const price = spend !== allIn ? `${rupees(spend)} for the food, ${rupees(allIn)} in total` : `${rupees(allIn)} in total`;
  // One sentence for the cards, one question (a warning, if any, goes between: three at most).
  const a = ack(w, o);
  const text = `${a ? `${a}: ` : ""}${nameOf(ctx, top)} from ${top.restaurant.name}, ${price}${also.length ? `, or ${also.join(" or ")}` : ""}. Want it?`;
  st.lastOptionIds = cards.map((c) => c.optionId);
  st.lastCards = cards;
  st.lastRequest = req;
  const { closest: _c, offer: _o, highlight: _h, ...rest } = reply;
  let r: AgentReply = { ...rest, text, spoken: text, options: cards, pick: top.optionId, runnerUps: cards.slice(1).map((c) => c.optionId), suggestions: ["Order this", "Show others"] };
  if (o.close) r = o.close(r);
  return finish(ctx, r, w, checkMap(ctx, w, r));
}

function phrase(w: Wishes, key: string): string {
  if (key.startsWith("want:")) return key.slice(5);
  switch (key) {
    case "budget": return w.budget?.maxPaise ? `the ${rupees(w.budget.maxPaise)} limit` : "the budget";
    case "light": return "light";
    case "cuisines": return (w.cuisines ?? []).map(sayCuisine).join(" or ");
    case "minRating": return `the ${w.minRating}+ rating`;
    case "spice": return "the spice level";
    case "maxMinutes": return `the ${w.maxMinutes} min limit`;
    case "people": return "the head count";
    default: return sayWish(w, key) || key;
  }
}

/** How the closest card misses the one wish, from its own data: ", ₹46 over your ₹250", ", 35 min, later than you asked". */
function missLine(ctx: PlanContext, w: Wishes, c: OptionCard, k: string): string {
  const main = mainOf(ctx.tools, c);
  const spend = spendPaise(ctx.tools.state, c.bill);
  switch (k) {
    case "budget":
      if (w.budget?.maxPaise !== undefined && spend > w.budget.maxPaise) return `, ${rupees(Math.ceil((spend - w.budget.maxPaise) / 100) * 100)} over your ${rupees(w.budget.maxPaise)}`;
      if (w.budget?.minPaise !== undefined && spend < w.budget.minPaise) return `, under your ${rupees(w.budget.minPaise)}`;
      return "";
    case "minRating": {
      const r = ratingOf(main, ctx.tools.restaurant(c.restaurant.id));
      return r !== undefined ? `, rated ${r}, under your ${w.minRating}` : ", with no rating yet";
    }
    case "maxMinutes": return `, ${c.eta.maxMinutes} min, later than you asked`;
    case "spice": return main ? `, ${["not spicy", "mild", "medium spicy", "spicy", "very spicy"][main.spiceLevel]}, ${w.spice?.max !== undefined && main.spiceLevel > w.spice.max ? "hotter" : "milder"} than you asked` : "";
    case "light": return ", not a light dish";
    case "cuisines": {
      const cu = ctx.tools.restaurant(c.restaurant.id)?.cuisines[0];
      return cu ? `, from a ${cu} kitchen` : "";
    }
    case "people": return ", a smaller portion than your table";
    default: return "";
  }
}

/** Nothing fits: checked on the whole menu, then the most recent wish that lets a dish through is named. */
function nothingFits(ctx: PlanContext, reply: AgentReply, w: Wishes, o: GateOptions): AgentReply {
  const st = ctx.tools.state;
  // 1. Is it true? The whole menu, shown dishes included.
  const fresh = o.more ? findFits(ctx, w, { shown: o.shown, more: true }) : [];
  if (fresh.length) return show(ctx, reply, w, o, fresh, reqOf(ctx));
  const any = findFits(ctx, w, { shown: o.shown, more: false });
  if (any.length && o.more) {
    const text = `That's everything that fits ${sayWishes(w)}. Want to change one of them?`;
    st.lastOptionIds = [];
    return { text, spoken: text, suggestions: ["Change the budget", "Something different"] };
  }
  if (any.length) return show(ctx, reply, w, o, any.slice(0, 3), reqOf(ctx));
  // 2. The blocker: one wish at a time, the most recently changed first.
  const keys: string[] = [];
  for (const k of ["budget", "light", "cuisines", "minRating", "spice", "maxMinutes", "people"]) if (sayWish(w, k)) keys.push(k);
  for (const x of (w.kinds?.length ? w.want : [])) keys.push(`want:${x.word}`);
  const when = (k: string) => w.changed[k.startsWith("want:") ? "want" : k] ?? -1;
  keys.sort((a, b) => when(b) - when(a));
  for (const k of keys) {
    const near = findFits(ctx, w, { shown: o.shown, more: false }, { n: 1, skip: k }).find((c) => {
      const f = checkCard(ctx, w, c).fails;
      return f.length === 1 && f[0] === k;
    });
    if (!near) continue;
    const z = phrase(w, k);
    const text = `Nothing fits ${sayWishes(w)}; without ${z}, there's ${nameOf(ctx, near)} from ${near.restaurant.name}, ${rupees(near.bill.grandTotalPaise)} in total${missLine(ctx, w, near, k)}. Want it, or change ${z}?`;
    st.lastOptionIds = [near.optionId];
    st.lastCards = [near];
    const s = s24(st);
    s.offer = { kind: "bill", optionId: near.optionId, turn: s.turn ?? 0 };
    s.pick = { optionId: near.optionId, name: nameOf(ctx, near), turn: s.turn ?? 0 };
    const { highlight: _h, ...rest } = reply;
    return finish(ctx, { ...rest, text, spoken: text, options: [near], pick: near.optionId, closest: near.optionId, runnerUps: [], offer: { kind: "bill", optionId: near.optionId, question: "Want it?" }, suggestions: ["Order this", `Change ${z}`.slice(0, 30)] }, w, checkMap(ctx, w, { text, options: [near] }));
  }
  // 3. Nothing even then: say so, and ask about the newest wish.
  const k = keys[0];
  const text = `Nothing near you fits ${sayWishes(w)} right now. ${k ? `Want to change ${phrase(w, k)}?` : "Want to try something else?"}`;
  st.lastOptionIds = [];
  const { options: _o, pick: _p, runnerUps: _r, closest: _c, offer: _f, highlight: _h, ...rest } = reply;
  return { ...rest, text, spoken: text, suggestions: ["Something different"] };
}

/** "More", "similar options", "what else", "aur dikhao": new dishes, never the ones shown. */
export function moreAsk(raw: string): boolean {
  const t = raw.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\b(?:please|pls|plz|then|yaar|bhai|ji|ok|okay|hmm|so|and)\b/g, " ").replace(/\s+/g, " ").trim();
  return /^(?:show (?:me |us )?|give (?:me )?|any )?(?:\d{1,2} )?(?:more|some more|few more|similar|something similar|anything similar|more similar)(?: (?:options?|ones|dishes|items|choices|picks|like (?:this|that|these|those)|of (?:these|those|them)))?(?: (?:dikhao|dikha do|batao|chahiye))?$|^(?:what else|anything else|kuch aur|aur kuch|aur dikhao|aur options|isse milta julta|iske jaisa|aisa hi kuch|same type|similar wala)(?: .*)?$/.test(t);
}
