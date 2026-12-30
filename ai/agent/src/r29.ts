// Round 29: lead the customer to the order (Sahil's live test). Owner: Liang.
// Sahil asked for a veg paneer burger, rated 4+, under ₹200, less spicy, for himself, and never got there: the app
// "keeps me in the loop, not leading me". The rules here, in code, ₹0, every mode:
//   B  every ask that is met is said back in one line ("Chilli Paneer Burger from X: paneer, veg, under ₹200 at ₹156
//      (₹199 all in), rated 4.2 (sample data), mild."); an ask that is not met is named plainly.
//   C  the dish ask (burger, paneer), diet, rating, budget and spice hold until the customer changes them: a pick
//      that drops one is replaced by the best match under the whole ask, never another category.
//   D  nothing fits: the closest match is shown as a card at once, with what it misses ("₹45 over"), and "Want it?".
//   E  "show me", "show it", "dikhao", "the one you recommended": the card last offered, never off-topic.
//   F  "does it have paneer? is it 4+? under 300?": answered for the card on screen from its data, then the best
//      match when it fails.
//   G  4+ means a rating of 4.0 or more.
// A budget is the food price (the item total), as menus show it; the bill still shows every fee (Steve, round 29).
// Every card here comes from the guarded search (diet and allergens always applied) and a real quote.
import { isOrderInProgress } from "./wishgate.ts";
import type { AgentReply, Dish, DishHit, OptionCard } from "@newworld/orders/types";
import { spokenOf } from "./common23.ts";
import { breaks, formsOf, parseAsk, ratingOf, tokens, type Ask, type AskKey, type CardFacts } from "./ask.ts";
import { mainOf } from "./convo.ts";
import { estimateTotal, headlineFor, type ParsedRequest, type PlanContext } from "./rules.ts";
import { s24 } from "./state.ts";
import { SPICE_WORDS } from "./why.ts";
import { annotateTrust, refreshReasons } from "./trust.ts";
import { words20 } from "./ask20.ts";
import { ALL_IN_WORDS, isAllIn, spendPaise } from "./guard.ts";

export const rs = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
export const priceOf = (c: OptionCard) => (c.bill.itemTotalPaise === c.bill.grandTotalPaise ? `${rs(c.bill.grandTotalPaise)} all in` : `${rs(c.bill.itemTotalPaise)} (${rs(c.bill.grandTotalPaise)} all in)`);

/** The constraints a lead card is held to. */
const LEAD_KEYS: AskKey[] = ["dish", "diet", "exclude", "jain", "minRating", "maxTotalPaise", "maxItemPaise", "spiceMax", "spiceMin", "maxMinutes", "people"];
/** The ones that may be relaxed for "the closest": never the dish, the diet, a refusal or Jain. */
export const SOFT: AskKey[] = ["minRating", "maxTotalPaise", "maxItemPaise", "spiceMax", "spiceMin", "maxMinutes"];

/** Round 29 state, plain JSON. */
interface S29 {
  /** The last card offered or shown (a pick, the closest, a card shown on "show me"), so "show it" can find it later. */
  last?: { optionId: string; turn: number };
  /** The dish and kitchen of the last card the reply led with, kept past re-quotes. */
  shown?: { dishId: string; restaurantId: string };
}
function s29(ctx: PlanContext): S29 {
  const s = ctx.tools.state as { s29?: S29 };
  s.s29 ??= {};
  return s.s29;
}

/** The ask has a dish the customer is after (rule C applies). */
export function dishOpen(ctx: PlanContext): Ask | undefined {
  const ask = s24(ctx.tools.state).ask;
  return ask?.dish?.length ? ask : undefined;
}

function liveCard(ctx: PlanContext, id: string | undefined): OptionCard | undefined {
  if (!id || !ctx.tools.state.options.has(id)) return undefined;
  return ((ctx.tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === id);
}

/** The card the customer means by "it": the pick of the last reply, else the last card offered (within 4 turns). */
export function lastOffered(ctx: PlanContext): OptionCard | undefined {
  const st = s24(ctx.tools.state);
  const turn = st.turn ?? 0;
  const pick = st.pick && st.pick.turn >= turn - 1 ? liveCard(ctx, st.pick.optionId) : undefined;
  if (pick) return pick;
  const l = s29(ctx).last;
  return l && l.turn >= turn - 4 ? liveCard(ctx, l.optionId) : undefined;
}

// ---------------------------------------------------------------------------
// Facts and the line that says them back (B)
// ---------------------------------------------------------------------------

function factsOf(ctx: PlanContext, c: OptionCard): CardFacts {
  const { tools } = ctx;
  const q = tools.state.quotes.get(c.quoteId);
  const main = mainOf(tools, c);
  const feeds = q ? q.lines.reduce((n, l) => n + l.qty * Math.max(1, tools.dish(l.dishId)?.serves ?? 1), 0) : undefined;
  return {
    rating: ratingOf(main, tools.restaurant(c.restaurant.id)),
    itemPaise: q ? q.lines.map((l) => l.unitPricePaise) : [],
    totalPaise: c.bill.grandTotalPaise,
    itemsTotalPaise: spendPaise(tools.state, c.bill),
    minutes: c.eta.maxMinutes,
    spice: main?.spiceLevel,
    diets: c.dishes.map((d) => d.diet),
    names: [main?.name ?? c.headline, ...c.dishes.map((d) => d.name)],
    kind: main?.kind,
    feeds,
    jain: q ? q.lines.map((l) => { const d = tools.dish(l.dishId); return !!d && (d.jain === true || d.tags.includes("jain") || /\bjain\b/i.test(d.name)); }) : undefined,
  };
}

/** Which of the ask's constraints this card breaks. */
export function misses(ctx: PlanContext, ask: Ask, c: OptionCard): AskKey[] {
  // The party size is the engine's to fill (breads, rice, two of it); r29 never overrides a card for it.
  const keys = LEAD_KEYS.filter((k) => k !== "people");
  return breaks(ask, factsOf(ctx, c), keys);
}

const spiceWord = (n: number) => (n <= 0 ? "not spicy" : SPICE_WORDS[n] ?? "spicy");

/** The ingredient words of the ask that are not the dish form ("paneer" in a paneer burger). */
export function ingredients(ask: Ask): string[] {
  const forms = formsOf(ask);
  return (ask.dish ?? []).filter((d) => !forms.includes(d));
}

/** "paneer, veg, under ₹200 at ₹156 (₹199 all in), rated 4.2 (sample data), mild": every ask, met or not. */
export function factLine(ctx: PlanContext, ask: Ask, c: OptionCard): string {
  const f = factsOf(ctx, c);
  const bad = new Set(misses(ctx, ask, c));
  const bits: string[] = [];
  for (const w of ingredients(ask)) bits.push(bad.has("dish") ? `no ${w}` : w);
  if (ask.jain) bits.push(bad.has("jain") ? "not Jain" : "Jain");
  else if (ask.vegan) bits.push("vegan");
  else if (ask.diet === "veg") bits.push(bad.has("diet") ? "not veg" : "veg");
  if ((ask.people ?? 1) > 1) bits.push(bad.has("people") ? `feeds ${f.feeds ?? 1}, not ${ask.people}` : `for ${ask.people}`);
  if (ask.maxTotalPaise !== undefined) {
    const over = (f.itemsTotalPaise ?? f.totalPaise) - ask.maxTotalPaise;
    // An all-in budget is said as one ("under ₹150 all in at ₹142 all in"); a food budget shows both prices.
    const allIn = isAllIn(ctx.tools.state);
    // Round 31 (decision 0028): "under ₹200 in total at ₹192", "₹215 in total, ₹15 over your ₹200"; a food budget
    // ("food price") still shows both prices.
    const cap = rs(ask.maxTotalPaise);
    const gap = rs(Math.ceil(over / 100) * 100);
    const total = rs(c.bill.grandTotalPaise);
    const food = rs(c.bill.itemTotalPaise);
    if (allIn) bits.push(bad.has("maxTotalPaise") ? `${total} in total, ${gap} over your ${cap}` : `under ${cap} in total at ${total}`);
    else bits.push(bad.has("maxTotalPaise") ? `${food} for the food, ${gap} over your ${cap}, ${total} in total` : `under ${cap} for the food (${food}), ${total} in total`);
  }
  if (ask.maxItemPaise !== undefined) {
    const price = ask.maxTotalPaise === undefined ? `${priceOf(c)}, ` : "";
    bits.push(bad.has("maxItemPaise") ? `${price}over your ${rs(ask.maxItemPaise)} a dish` : `${ask.maxTotalPaise === undefined ? `under ${rs(ask.maxItemPaise)} a dish at ${priceOf(c)}` : `under ${rs(ask.maxItemPaise)} a dish`}`);
  }
  if (ask.maxTotalPaise === undefined && ask.maxItemPaise === undefined) bits.push(priceOf(c));
  if (ask.minRating !== undefined) {
    bits.push(f.rating === undefined ? "no rating yet" : bad.has("minRating") ? `rated ${f.rating} (sample data), under your ${ask.minRating}` : `rated ${f.rating} (sample data)`);
  }
  if (ask.spiceMax !== undefined && f.spice !== undefined) bits.push(bad.has("spiceMax") ? `${spiceWord(f.spice)}, hotter than you asked` : spiceWord(f.spice));
  // A heat floor met says "spicy": the say-back is about this card, and "hot" would read as every card's heat.
  else if (ask.spiceMin !== undefined && f.spice !== undefined) bits.push(bad.has("spiceMin") ? `${spiceWord(f.spice)}, milder than you asked` : f.spice >= 3 ? "spicy" : spiceWord(f.spice));
  if (ask.maxMinutes !== undefined) bits.push(bad.has("maxMinutes") ? `${f.minutes} min, later than you asked` : `here in ${f.minutes} min`);
  return bits.join(", ");
}

export const nameOf = (ctx: PlanContext, c: OptionCard) => (mainOf(ctx.tools, c)?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "");

/** "Chilli Paneer Burger from Benne Crust Iyengar Bakery: paneer, veg, under ₹200 at ₹156 (₹199 all in), rated 4.2 (sample data), mild." */
export function sayBack(ctx: PlanContext, ask: Ask, c: OptionCard): string {
  const qty = c.dishes.length === 1 && c.dishes[0]!.qty > 1 ? ` x${c.dishes[0]!.qty}` : "";
  return `${nameOf(ctx, c)}${qty} from ${c.restaurant.name}: ${factLine(ctx, ask, c)}.`;
}

/** "No paneer burger near you is under ₹200, rated 4+ and mild right now." */
function nothingLine(ask: Ask, keys: AskKey[]): string {
  const w = askWords(ask, keys);
  return `No ${w.what} near you is ${w.list || "a fit"} right now.`;
}

/** "paneer burger", "under ₹200, rated 4+ and mild": the whole ask, for the "nothing fits" line. */
export function askWords(ask: Ask, keys: AskKey[]): { what: string; list: string } {
  const what = [...(ask.diet === "veg" && !ask.jain && !(ask.dish ?? []).some((d) => /paneer|mushroom|tofu/.test(d)) ? ["veg"] : []), ...ingredients(ask), ...formsOf(ask)].join(" ") || "dish";
  const parts: string[] = [];
  for (const k of keys) {
    if (k === "maxTotalPaise" && ask.maxTotalPaise !== undefined) parts.push(`under ${rs(ask.maxTotalPaise)}`);
    if (k === "maxItemPaise" && ask.maxItemPaise !== undefined) parts.push(`under ${rs(ask.maxItemPaise)} a dish`);
    if (k === "minRating" && ask.minRating !== undefined) parts.push(`rated ${ask.minRating}${Number.isInteger(ask.minRating) ? "+" : " or more"}`);
    if (k === "spiceMax" && ask.spiceMax !== undefined) parts.push(ask.spiceMax <= 1 ? "mild" : "not too spicy");
    if (k === "spiceMin" && ask.spiceMin !== undefined) parts.push("spicy");
    if (k === "maxMinutes" && ask.maxMinutes !== undefined) parts.push(`here within ${ask.maxMinutes} min`);
  }
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
  return { what, list };
}

// ---------------------------------------------------------------------------
// The search under the whole ask (C, D)
// ---------------------------------------------------------------------------

const DISH_KINDS = new Set(["burger", "pizza", "biryani", "momos", "dosa", "idli", "noodles", "cake", "pastry", "roll", "wrap", "sandwich", "pasta", "thali", "kebab", "salad", "soup", "shawarma", "taco", "fries", "waffle", "brownie", "ice_cream", "kulfi"]);

interface Found {
  card: OptionCard;
  miss: AskKey[];
}

/**
 * The best card under the whole ask, or the closest one (the fewest asks missed, then the smallest miss). The
 * dish, the diet, refusals and Jain are never relaxed. Cards in `skip` (by dish id) are passed over.
 */
export function find29(ctx: PlanContext, ask: Ask, skip: Set<string> = new Set()): Found | undefined {
  const { tools } = ctx;
  const forms = formsOf(ask);
  const ing = ingredients(ask);
  const qs: Array<Record<string, unknown>> = [];
  const base: Record<string, unknown> = { openNow: true, limit: 50, maxPerRestaurant: 3, ...(ask.diet === "veg" || ask.vegan || ask.jain ? { diet: "veg" } : {}), ...(ask.jain ? { jain: true } : {}), ...(tools.state.avoidDishIds?.size ? { excludeDishIds: [...tools.state.avoidDishIds].slice(0, 500) } : {}) };
  let kind = forms.map((f) => f.replace(/s$/, "")).find((f) => DISH_KINDS.has(f));
  // Only a kind the catalogue uses ("wrap" dishes may be filed as rolls): else the words alone.
  if (kind) {
    try {
      if (!tools.searchMenu({ ...base, kind, limit: 1 } as never).length) kind = undefined;
    } catch {
      kind = undefined;
    }
  }
  const text = (ing.length ? ing : forms).join(" ");
  const bud = ask.maxTotalPaise ?? ask.maxItemPaise;
  for (const extra of [{}, ...(bud ? [{ maxPricePaise: bud }] : []), ...(ask.spiceMax !== undefined ? [{ maxSpice: ask.spiceMax }] : []), ...(bud && ask.spiceMax !== undefined ? [{ maxPricePaise: bud, maxSpice: ask.spiceMax }] : [])]) {
    qs.push({ ...base, ...(kind ? { kind } : {}), ...(text ? { text } : {}), ...extra });
    if (kind) qs.push({ ...base, text: [...ing, ...forms].join(" "), ...extra });
  }
  const seen = new Set<string>();
  const hits: DishHit[] = [];
  // The search ranks a capped page, not by rating: the first query pages on (up to 300 dishes) so a 4.8 is never missed.
  for (const [i, q] of qs.entries()) {
    for (let pageNo = 0; pageNo < (i === 0 ? 6 : 1); pageNo++) {
      let page: DishHit[] = [];
      const ex = [...((q.excludeDishIds as string[] | undefined) ?? []), ...(pageNo ? seen : [])];
      try {
        page = tools.searchMenu({ ...q, ...(ex.length ? { excludeDishIds: ex.slice(-800) } : {}) } as never);
      } catch {
        break;
      }
      for (const h of page) {
        if (seen.has(h.dish.id) || skip.has(h.dish.id)) continue;
        seen.add(h.dish.id);
        hits.push(h);
      }
      if (page.length < 50) break;
    }
  }
  const rejected = new Set(((tools.state as { adv?: { rejected?: Array<{ name: string }> } }).adv?.rejected ?? []).map((r) => r.name.toLowerCase()));
  const qtyFor = (d: Dish) => Math.max(1, Math.ceil((ask.people ?? 1) / Math.max(1, d.serves ?? 1)));
  const scored = hits
    .filter((h) => !rejected.has(h.dish.name.toLowerCase()) && h.dish.available !== false && !(kind && h.dish.kind && h.dish.kind !== kind))
    .map((h) => {
      const qty = qtyFor(h.dish);
      // Round 31 (decision 0028): an all-in budget is checked on the estimated whole bill (the quote is the final check).
      const food = h.dish.pricePaise * qty;
      const est = isAllIn(tools.state) ? estimateTotal(food, ctx.packagingPaise(h.restaurant.id), h.distanceKm) : food;
      const f: CardFacts = { rating: ratingOf(h.dish, h.restaurant), itemPaise: [h.dish.pricePaise], totalPaise: est, itemsTotalPaise: est, minutes: 0, spice: h.dish.spiceLevel, diets: [h.dish.diet], names: [h.dish.name], kind: h.dish.kind, feeds: qty * Math.max(1, h.dish.serves ?? 1), jain: [h.dish.jain === true || h.dish.tags.includes("jain") || /\bjain\b/i.test(h.dish.name)] };
      const keys = LEAD_KEYS.filter((k) => k !== "maxMinutes" && (k !== "people" || (ask.people ?? 1) > 1));
      const miss = breaks(ask, f, keys);
      // How far off, in one number: ₹ over, rating points under (x ₹50), spice steps off (x ₹40).
      const gap = (miss.includes("maxTotalPaise") ? (f.itemsTotalPaise! - ask.maxTotalPaise!) / 100 : 0) + (miss.includes("maxItemPaise") ? (h.dish.pricePaise - ask.maxItemPaise!) / 100 : 0) + (miss.includes("minRating") ? ((ask.minRating ?? 0) - (f.rating ?? 0)) * 50 : 0) + (miss.includes("spiceMax") ? ((f.spice ?? 0) - ask.spiceMax!) * 40 : 0) + (miss.includes("spiceMin") ? (ask.spiceMin! - (f.spice ?? 0)) * 40 : 0);
      return { h, qty, f, miss, gap };
    })
    .filter((x) => x.miss.every((k) => SOFT.includes(k)));
  if (!scored.length) return undefined;
  const proven = (x: (typeof scored)[number]) => Math.min(1, (x.h.dish.ratingCount ?? 0) / 50);
  scored.sort((a, b) => a.miss.length - b.miss.length || a.gap - b.gap || (b.f.rating ?? 0) + 0.2 * proven(b) - ((a.f.rating ?? 0) + 0.2 * proven(a)) || a.h.distanceKm - b.h.distanceKm || a.f.itemsTotalPaise! - b.f.itemsTotalPaise!);
  for (const x of scored.slice(0, 8)) {
    try {
      const q = tools.quote(tools.buildCart(x.h.restaurant.id, [{ dishId: x.h.dish.id, qty: x.qty }]).id);
      const card = tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, ask.people ?? 1), "");
      const last = tools.state.lastRequest as ParsedRequest | undefined;
      annotateTrust(tools, [card], { budgetPaise: ask.maxTotalPaise, spice: last?.spice, people: ask.people ?? 1, jain: ask.jain, vegan: ask.vegan });
      refreshReasons([card]);
      return { card, miss: misses(ctx, ask, card) };
    } catch {
      continue;
    }
  }
  return undefined;
}

/** A reply that leads: the best card under the whole ask, or the closest one with what it misses (D). */
export function lead29(ctx: PlanContext, ask: Ask, o: { prefix?: string; skip?: Set<string> } = {}): AgentReply | undefined {
  const found = find29(ctx, ask, o.skip);
  if (!found) return undefined;
  const { card, miss } = found;
  const pre = o.prefix ? `${o.prefix} ` : "";
  const st = ctx.tools.state;
  st.lastOptionIds = [card.optionId];
  st.lastCards = [...((st.lastCards ?? []) as OptionCard[]).filter((c) => c.optionId !== card.optionId), card];
  s24(st).blocked = undefined;
  if (!miss.length) return { text: `${pre}${sayBack(ctx, ask, card)}`, options: [card], pick: card.optionId };
  const asked = LEAD_KEYS.filter((k) => SOFT.includes(k) && (ask as Record<string, unknown>)[k] !== undefined);
  return {
    text: `${pre}${nothingLine(ask, asked)} The closest is the ${sayBack(ctx, ask, card).replace(/\.$/, "")}. Want it?`,
    options: [card],
    pick: card.optionId,
    closest: card.optionId,
    suggestions: ["Order this", "Something else"],
  };
}

// ---------------------------------------------------------------------------
// Before routing: show it (E), the price as a yes, "just for me", a question about the card (F)
// ---------------------------------------------------------------------------

const SHOW = /\b(?:show|dikhao|dikha\w*|dikhado|dekhao|display|see it|let me see)\b/;
const NOT_SHOW = /\b(?:more|others?|another|else|different|all|cheaper|options|menu|list|places?|restaurants?|bill|cart|order history|details?|photo|picture|pics?|aur|baaki|baki|sab|saare|sare|kuch|by|sort\w*|first|fastest|quickest|nearest|cheapest|highest|top|rated|delivery time|price)\b/;
const FOR_ME = /\b(?:for myself|just (?:for )?me|only (?:for )?me|for me only|just myself|only myself|not for anyone else|nobody else|no one else|for one person|for 1 person|single person|mere liye|sirf mere liye|sirf mera|akela|akele)\b/;
const YESISH = /\b(?:fine|ok|okay|okk|yes|yeah|yep|haan|han|ji|chalega|chalegi|works|good|great|perfect|order|book|take|get|go with|go for|want|lelo|le lo|kar do|that one|this one)\b/;
// Part 3: "450 tak chalega", "upto 300 is fine", "300 ke andar" are a budget, never a yes to the card.
const NOT_YESISH = /\b(?:no|not|nahi|nope|cheaper|under|below|budget|over|above|less|more|instead|else|other|another|why|what|which|how|tak|takk|andar|upto|up to|max|maximum|within|limit|se kam|tak ka|tak ki|range)\b/;
/** A question about the card on screen: "does it have paneer", "is it 4+", "is this under 300", "kya isme paneer hai". */
const CARD_Q = /(?:^|\b)(?:does|do|is|has|was|will|kya)\s+(?:it|this|that|this one|that one|the burger|the dish|isme|ismein|iska|yeh|ye|woh|wo)\b|\b(?:isme|ismein|iske andar)\b/;
/** Asking for food, not about the card: "can you recommend me a veg burger with paneer in it?". */
const ASKING_FOR = /\b(?:recommend|suggest|show|find|give|get me|want|need|looking for|any other|another|something|chahiye|dikhao)\b/;
const ALLERGY = /\b(?:nuts?|peanuts?|cashews?|almonds?|dairy|milk|lactose|gluten|wheat|egg|eggs|soy|sesame|shellfish|prawns?|fish|mustard|celery|allerg\w*|onion|garlic|jain)\b/;

export interface Pre29 {
  reply: AgentReply;
  /** A yes: the bill opens for this card (the caller's orderCard). */
  order?: OptionCard;
}

export function turn29(ctx: PlanContext, said: string, o: { question: boolean; askBefore?: Ask }): Pre29 | undefined {
  const { tools } = ctx;
  const t = words20(said);
  const ask = s24(tools.state).ask;
  const card = lastOffered(ctx);

  // The card's price said back as a yes: "the 272 burger is fine", "ok the 245 one", "the ₹199 one works".
  const nums = [...said.matchAll(/(?:₹|rs\.?\s*)?(\d{2,5})(?!\s*(?:\+|plus|star|rated|rating|min|people|log))/gi)].map((m) => Number(m[1]));
  if (card && nums.length === 1 && !/\?/.test(said)) {
    const screen = [card, ...((tools.state.lastCards ?? []) as OptionCard[]).filter((c) => tools.state.lastOptionIds.includes(c.optionId) && c.optionId !== card.optionId)];
    const n = nums[0]!;
    // The price on a card ("the 245 one"), or, with one card on screen, a price at or above it ("a 272 burger is fine").
    const hit = screen.find((c) => Math.abs(c.bill.itemTotalPaise / 100 - n) <= 1 || Math.abs(c.bill.grandTotalPaise / 100 - n) <= 1) ?? (screen.length === 1 && n >= card.bill.itemTotalPaise / 100 && n < 5000 ? card : undefined);
    if (hit && YESISH.test(t) && !NOT_YESISH.test(t.replace(/\b(?:is|are) fine\b/, ""))) return { reply: { text: "" }, order: hit };
    if (hit && SHOW.test(t)) return { reply: shown(ctx, ask, hit) };
  }

  // E: "can you show me?", "show it to me", "show me the burger you're recommending above", "dikhao".
  const parsed = parseAsk(said, ask ?? {});
  // A food the thread did not already hold ("show me biryani" as the first line) is a search, never "show me".
  const before = o.askBefore ?? {};
  const fresh = parseAsk(said, {}).ask.dish ?? [];
  const newAsk = parsed.ops.some((x) => x.key !== "dish") || fresh.some((d) => !(before.dish ?? []).includes(d));
  const offered = !!card || !!s29(ctx).last;
  // A limit changed in the same line ("I'll update my budget to 300. Can you show me the burger now?"): the best under the new ask.
  const changed = !!ask?.dish?.length && !!o.askBefore && JSON.stringify({ ...o.askBefore, dish: undefined }) !== JSON.stringify({ ...ask, dish: undefined }) && (ask.dish ?? []).every((d) => (o.askBefore?.dish ?? []).includes(d));
  // A count asked ("show me 3 burgers") is a list, never "show it".
  const listed = (ask?.count ?? 1) > 1 && ask?.count !== o.askBefore?.count;
  if (SHOW.test(t) && !NOT_SHOW.test(t) && !LIST_ASK.test(t) && !listed && changed && t.split(" ").length <= 40) {
    if (card && !misses(ctx, ask!, card).length) return { reply: shown(ctx, ask, card) };
    const r = lead29(ctx, ask!);
    if (r) return { reply: r };
  }
  if (SHOW.test(t) && !NOT_SHOW.test(t) && !LIST_ASK.test(t) && !listed && !/\b\d+\b/.test(t) && !newAsk && !changed && offered && t.split(" ").length <= 24) {
    const c = card;
    if (c) return { reply: shown(ctx, ask, c) };
    if (ask?.dish?.length) {
      const r = lead29(ctx, ask, { prefix: "Here it is." });
      if (r) return { reply: r };
    }
  }

  // "I'm just ordering for myself": the party is one, and the same search runs again.
  if (FOR_ME.test(t) && !parsed.ops.some((x) => x.key === "dish") && ask) {
    const st = s24(tools.state);
    st.ask = { ...ask, people: undefined };
    delete st.ask.people;
    const last = tools.state.lastRequest as ParsedRequest | undefined;
    if (last) tools.state.lastRequest = { ...last, people: undefined, parts: undefined };
    if (card && st.ask.dish?.length && !misses(ctx, st.ask, card).length && card.dishes.every((d) => d.qty === 1)) {
      return { reply: { text: `Just for you, then. ${sayBack(ctx, st.ask, card)}`, options: [card], pick: card.optionId } };
    }
    if (st.ask.dish?.length) {
      const r = lead29(ctx, st.ask, { prefix: "Just for you, then." });
      if (r) return { reply: r };
    }
    return undefined;
  }

  // F: a question about the card on screen: "does it have paneer? is it 4+ rated and under 300?"
  if (card && CARD_Q.test(t) && !ASKING_FOR.test(t) && !ALLERGY.test(t)) {
    const tail = t
      .replace(/\b(?:does|do|is|are|has|have|was|kya|it|this|that|one|the|a|an|any|in|contain|contains|come with|got|made with|with|there|its|it s|also|and|or|isn t|isnt|hai|ismein|isme|mein)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const q = parseAsk(tail, {});
    const keys = q.ops.map((x) => x.key).filter((k) => ["dish", "diet", "minRating", "maxTotalPaise", "maxItemPaise", "spiceMax", "spiceMin"].includes(k));
    // Spice or diet alone ("is it spicy?", "is it veg?") is the answer card's job; F takes the ask's own checks.
    if (keys.some((k) => ["dish", "minRating", "maxTotalPaise", "maxItemPaise"].includes(k)) && !q.ops.some((x) => x.key === "exclude")) {
      const f = factsOf(ctx, card);
      const name = nameOf(ctx, card);
      const ans: string[] = [];
      let fails = false;
      // Answered in the order asked ("does it have paneer? is it 4+? under 300?").
      const at = (k: AskKey): number => {
        const re = k === "dish" ? new RegExp(`\\b(?:${(q.ask.dish ?? ["x"]).join("|")})`) : k === "minRating" ? /\d(?:\.\d)? ?(?:\+|plus)|\brat(?:ed|ing)|\bstars?\b/ : k === "diet" ? /\bveg/ : k === "maxTotalPaise" || k === "maxItemPaise" ? /\b(?:under|below|less than|within|budget|rs|andar)\b|₹/ : /\b(?:spic|mild|teekha|hot)/;
        const i = said.toLowerCase().search(re);
        return i < 0 ? 999 : i;
      };
      for (const k of [...new Set(keys)].sort((a, b) => at(a) - at(b))) {
        const v = (q.ask as Record<string, unknown>)[k];
        if (k === "dish") {
          for (const w of q.ask.dish ?? []) {
            const has = !breaks({ dish: [w] }, f, ["dish"]).length;
            if (!has) fails = true;
            ans.push(has ? `yes, it has ${w}` : `no ${w}`);
          }
        } else if (k === "diet") {
          const ok = !breaks({ diet: v as Ask["diet"] }, f, ["diet"]).length;
          if (!ok) fails = true;
          ans.push(ok ? `yes, it's ${v === "veg" ? "veg" : "non-veg"}` : `no, it's not ${v === "veg" ? "veg" : "non-veg"}`);
        } else if (k === "minRating") {
          const ok = f.rating !== undefined && f.rating >= (v as number);
          if (!ok) fails = true;
          ans.push(f.rating === undefined ? "it has no rating yet" : `rated ${f.rating} (sample data), so ${ok ? "yes" : "no"}, ${ok ? "" : "not "}${v}${Number.isInteger(v) ? "+" : " or more"}`);
        } else if (k === "maxTotalPaise" || k === "maxItemPaise") {
          const allIn = k === "maxTotalPaise" && (isAllIn(ctx.tools.state) || ALL_IN_WORDS.test(said));
          const ok = (allIn ? card.bill.grandTotalPaise : c0Total(card, k)) <= (v as number);
          if (!ok) fails = true;
          ans.push(`${allIn ? `${rs(card.bill.grandTotalPaise)} all in` : priceOf(card)}, so ${ok ? "yes" : "no"}, ${ok ? "under" : "over"} ${rs(v as number)}${allIn ? " all in" : ""}`);
        } else if (k === "spiceMax" || k === "spiceMin") {
          const ok = f.spice !== undefined && (k === "spiceMax" ? f.spice <= (v as number) : f.spice >= (v as number));
          if (!ok) fails = true;
          ans.push(f.spice === undefined ? "the menu doesn't give its spice" : `it's ${spiceWord(f.spice)}`);
        }
      }
      const line = `The ${name}: ${ans.join("; ")}.`;
      if (!fails) {
        s29(ctx).last = { optionId: card.optionId, turn: s24(tools.state).turn ?? 0 };
        return { reply: { text: line, options: [card], pick: card.optionId } };
      }
      // It fails: the customer wants what they asked about. Hold it, and lead to the best match.
      const merged: Ask = { ...(ask ?? {}), ...Object.fromEntries(keys.filter((k) => k !== "dish").map((k) => [k, (q.ask as Record<string, unknown>)[k]])) };
      const dishes = [...new Set([...(ask?.dish ?? []), ...(q.ask.dish ?? [])])];
      if (dishes.length) merged.dish = dishes;
      s24(tools.state).ask = merged;
      // The card on screen may itself be the closest there is: then say so, and it stays the offer.
      const best = find29(ctx, merged);
      const same = best && mainOf(tools, best.card)?.id === mainOf(tools, card)?.id && best.card.restaurant.id === card.restaurant.id;
      if (best && same) {
        tools.state.options.delete(best.card.optionId);
        s29(ctx).last = { optionId: card.optionId, turn: s24(tools.state).turn ?? 0 };
        return { reply: { text: `${line} Nothing near you meets all of that, and this is the closest. Want it?`, options: [card], pick: card.optionId, closest: card.optionId, suggestions: ["Order this", "Something else"] } };
      }
      if (best) tools.state.options.delete(best.card.optionId);
      const r = lead29(ctx, merged, { prefix: line, skip: new Set([mainOf(tools, card)?.id ?? ""]) });
      if (r) return { reply: { ...r, text: r.text.replace(`${line} `, `${line} ${r.text.includes("The closest is") ? "" : "This one has it all: "}`) } };
      return { reply: { text: `${line} Want me to look for one that has it all?`, options: [card], pick: card.optionId, suggestions: ["Yes, find one", "Order this"] } };
    }
  }
  return undefined;
}

/**
 * Round 29 (Sahil's chat): the bill is open and the customer says "can you show me?", "show it", "show me the bill",
 * "dikhao": the order being placed, again. A food the bill does not hold ("show me pizza") is a new search.
 */
export function showAgain(said: string, billNames: string): boolean {
  const t = words20(said);
  if (!SHOW.test(t) || /\b\d+\b/.test(t) || t.split(" ").length > 24) return false;
  if (NOT_SHOW.test(t.replace(/\b(?:bill|order|details?|cart|photo|picture|pics?)\b/g, " ")) || LIST_ASK.test(t)) return false;
  // Carmack's review: only a bare "show me" / "show it" / "show me the bill" / "dikhao", or a line naming the bill's
  // own dish. Any other content word ("show me a dessert", "show me something sweet") is a new ask.
  // Carmack's re-review: the dish's full name, never one word of it ("show me burgers", "show me paneer" are new asks).
  const rest = t.split(" ").filter((w) => w && !SHOW_FILLER.has(w) && !SHOW.test(w));
  if (!rest.length) return true;
  const said1 = rest.join(" ");
  const norm = (x: string) => x.toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-z]+/).filter(Boolean).join(" ");
  return billNames.split("|").map(norm).filter(Boolean).some((n) => n === said1 || n === said1.replace(/s$/, "") || n.replace(/s$/, "") === said1);
}
const SHOW_FILLER = new Set(
  ("can could would will you u please pls plz show me us it to the a an my our bill order again once more mujhe zara " +
    "dikhao dikha dikhado dikhaiye dikhaye dekhao do de dena na that this one what i am im ordering ordered item details " +
    "let see display yaar bhai ok okay just haan ji now the which you re recommending recommended suggested").split(" "),
);

/** "Here it is." and the card said back; a card that misses part of the ask says it is the closest, and asks. */
function shown(ctx: PlanContext, ask: Ask | undefined, c: OptionCard): AgentReply {
  s29(ctx).last = { optionId: c.optionId, turn: s24(ctx.tools.state).turn ?? 0 };
  if (!ask) return { text: `Here it is. ${nameOf(ctx, c)} from ${c.restaurant.name}, ${priceOf(c)}.`, options: [c], pick: c.optionId };
  if (misses(ctx, ask, c).length) return { text: `Here it is; this is the closest there is. ${sayBack(ctx, ask, c)} Want it?`, options: [c], pick: c.optionId, closest: c.optionId, suggestions: ["Order this", "Something else"] };
  return { text: `Here it is. ${sayBack(ctx, ask, c)}`, options: [c], pick: c.optionId };
}

function c0Total(c: OptionCard, k: AskKey): number {
  return k === "maxItemPaise" ? Math.max(...c.dishes.map((d) => (d as { unitPricePaise?: number }).unitPricePaise ?? c.bill.itemTotalPaise)) : c.bill.itemTotalPaise;
}

// ---------------------------------------------------------------------------
// After the reply is made: hold the ask (C), say it back (B), never a card-less "nothing fits" (D)
// ---------------------------------------------------------------------------

/** The customer opened the category ("something else", "anything", "the usual", "surprise me") with no food word. */
const LEAVE = /\b(?:something|anything|kuch|koi bhi|surprise|usual|same as last|last time|whatever|different (?:dish|food|cuisine)|instead of)\b/;

/** "At 4.3, it still fits.": the limit just said, met by the same card (never the same words twice). */
function stillLine(ctx: PlanContext, ask: Ask, c: OptionCard, keys: AskKey[]): string {
  const f = factsOf(ctx, c);
  const k = keys.find((x) => ["minRating", "maxTotalPaise", "maxItemPaise", "spiceMax", "spiceMin", "diet", "maxMinutes"].includes(x));
  if (k === "minRating" && f.rating !== undefined) return `At ${f.rating}, it still fits. `;
  if ((k === "maxTotalPaise" || k === "maxItemPaise") && ask[k] !== undefined) return `It's within ${rs(ask[k]!)}, so it stays. `;
  if ((k === "spiceMax" || k === "spiceMin") && f.spice !== undefined) return `It's ${spiceWord(f.spice)} already, so it stays. `;
  if (k === "maxMinutes") return `It's here in ${f.minutes} min, so it stays. `;
  return "That one already fits. ";
}

// "4 and less spicy", "under 200 rs", "4 stars" are limits, not "N burgers".
const LIST_ASK = /\b(?:list|top \d+|\d+ (?:(?!and\b|or\b|to\b)[a-z]+ )?(?!less\b|plus\b|stars?\b|rs\b|rupees\b|mins?\b|minutes\b|hours?\b|kms?\b)[a-z]{2,}s|all|sab|saare|sare|every)\b/;
const OWNS_MISS = /\b(?:hotter than (?:that|you asked)|milder than (?:that|you asked)|spicier than you asked|nothing [^.]{0,40}\bfits?\b|closest|over your ₹|under your \d|later than you asked|isn't|is not|aren't)\b/i;

export function post29(ctx: PlanContext, reply: AgentReply, o: { said: string; saidConstraint: boolean; question: boolean; foodSaid: boolean; keys?: AskKey[] }): AgentReply {
  const { tools } = ctx;
  const st = s24(tools.state);
  const ask = st.ask;
  if (!ask?.dish?.length) return reply;
  if (reply.confirmation || reply.act || reply.ask || reply.answer || reply.compare || reply.restaurants?.length || reply.more) return reply;
  // The customer's own order in progress, shown again as they confirmed it: never swapped for a search.
  if (reply.options?.length === 1 && isOrderInProgress(ctx, reply.options[0]!)) return reply;
  const t = words20(o.said);
  if (LEAVE.test(t) && !o.foodSaid) {
    // The customer let go of the dish: the ask keeps every other limit, but not the food.
    st.ask = { ...ask };
    delete st.ask.dish;
    return reply;
  }
  // The engine read a food the ask does not hold ("breakfast-type stuff", "aur ek gulab jamun", "dal"), or a kitchen by
  // name: the customer moved on or narrowed it themselves. Their words win.
  const lr = tools.state.lastRequest as ParsedRequest | undefined;
  const held = new Set((ask.dish ?? []).flatMap((d) => [d, `${d}s`, d.replace(/s$/, "")]));
  for (const w of ["veg", "non", "jain", "vegan", "egg"]) held.add(w);
  const engineFood = [...(lr?.keywords ?? []), ...(lr?.dishForms ?? []), ...(lr?.named ?? [])].map((w) => w.toLowerCase());
  if (engineFood.some((w) => !w.split(/[\s-]+/).every((x) => held.has(x))) || lr?.onlyRestaurantIds?.length || lr?.meal || lr?.exact?.length) return reply;
  // A list the customer asked for ("List down 5 burgers", "top 5 veg burgers") stays a list.
  if ((reply.options?.length ?? 0) > 1 && LIST_ASK.test(t)) return reply;
  const lead = reply.options?.length ? (reply.options.find((c) => c.optionId === reply.pick) ?? reply.options[0]!) : undefined;
  // A reply's own first words worth keeping ("No Kanda Bhaji Burger, then.", "Sorry about that.") and its allergy line.
  const head = /^((?:No [^.]{1,60}, then\.|Sorry about that\.|Got it\.|Just for you, then\.)\s*)/.exec(reply.text)?.[1]?.trim();
  const tail = /(Left out anything with [^.]+\.)/.exec(reply.text)?.[1];
  // The allergy line goes before a closing question, so the reply still ends with it.
  const keep = (text: string) => {
    const q = /\s(Want it\?)$/.exec(text);
    return [head, q ? text.slice(0, q.index) : text, tail, q?.[1]].filter(Boolean).join(" ");
  };
  if (lead) {
    const miss = misses(ctx, ask, lead);
    if (!miss.length) return reply;
    // The engine already says plainly what this card misses ("every chicken 65 is hotter than that", "milder than you
    // asked", "nothing hot fits"): its honest closest stands.
    // Unless one fits all of it after all (the engine searched a capped page): then that one leads.
    if (OWNS_MISS.test(reply.text)) {
      const full = find29(ctx, ask);
      if (!full || full.miss.length) return reply;
      const r = lead29(ctx, ask)!;
      for (const c of reply.options ?? []) if (c.optionId !== r.pick) tools.state.options.delete(c.optionId);
      s29(ctx).last = { optionId: r.pick!, turn: st.turn ?? 0 };
      return { ...r, text: keep(r.text), suggestions: ["Order this", "Something else"], ...(reply.filtered ? { filtered: reply.filtered } : {}) };
    }
    // C: the pick dropped part of the ask. The best match under all of it, or the closest.
    const r = lead29(ctx, ask);
    if (!r) return reply;
    for (const c of reply.options ?? []) if (c.optionId !== r.pick) tools.state.options.delete(c.optionId);
    s29(ctx).last = { optionId: r.pick!, turn: st.turn ?? 0 };
    return { ...r, text: keep(r.text), ...(reply.filtered ? { filtered: reply.filtered } : {}) };
  }
  // D: no card, and the reply says nothing fits: the closest as a card, never words alone.
  if (!/\b(?:Nothing|closest|No [^.]* (?:is open|near you)|couldn't find|nothing close|meets all of that)\b/.test(reply.text)) return reply;
  const r = lead29(ctx, ask);
  if (!r) return reply;
  s29(ctx).last = { optionId: r.pick!, turn: st.turn ?? 0 };
  return { ...r, text: keep(r.text), ...(reply.filtered ? { filtered: reply.filtered } : {}) };
}

/** Food words in a message (the ask's own reading). */
export function foodIn(raw: string): boolean {
  return parseAsk(raw, {}).ask.dish !== undefined || /\b(?:burger|pizza|biryani|dosa|paneer)\b/.test(tokens(raw).join(" "));
}

/**
 * B, last before the closing offer: the pick meets the whole ask, so say back every part of it in one line. Only on a
 * turn that said a limit or the food, when more than the dish was asked; a counted list ("Yes, 12 paneer burgers near
 * you.") stays a list. The reply's own acknowledgement ("Under ₹200, then.", "No X, then.") and allergy line stay.
 */
export function say29(ctx: PlanContext, reply: AgentReply, o: { saidConstraint: boolean; foodSaid: boolean; keys?: AskKey[] }): AgentReply {
  const out = say29Inner(ctx, reply, o);
  const lead = out.options?.find((c) => c.optionId === out.pick) ?? out.options?.[0];
  const id = lead ? mainOf(ctx.tools, lead)?.id : undefined;
  if (lead && id) s29(ctx).shown = { dishId: id, restaurantId: lead.restaurant.id };
  return out;
}

function say29Inner(ctx: PlanContext, reply: AgentReply, o: { saidConstraint: boolean; foodSaid: boolean; keys?: AskKey[] }): AgentReply {
  const { tools } = ctx;
  const st = s24(tools.state);
  const ask = st.ask;
  if (!ask?.dish?.length || (!o.saidConstraint && !o.foodSaid)) return reply;
  if (reply.confirmation || reply.act || reply.ask || reply.answer || reply.compare || reply.restaurants?.length || reply.more || !reply.options?.length) return reply;
  if (reply.options.length > 1 && /^(?:Yes, [\d,]+ |[\d,]+ fit\b|Here are \d|Same \d|Only \d|Top \d|That's every|Here's exactly)/.test(reply.text)) return reply;
  // A party sized in the engine's own words ("For 4: 2 10-inch pizzas …") keeps them.
  if (/^For \d+:/.test(reply.text)) return reply;
  const lr = tools.state.lastRequest as ParsedRequest | undefined;
  if (lr?.onlyRestaurantIds?.length || lr?.meal || lr?.exact?.length || lr?.sortBy || /^The (?:cheapest|fastest|nearest|closest|best)\b/.test(reply.text)) return reply;
  const lead = reply.options.find((c) => c.optionId === reply.pick) ?? reply.options[0]!;
  if (lead.isUsual || lead.group || misses(ctx, ask, lead).length) return reply;
  const n = (ask.dish?.length ? 1 : 0) + (ask.diet ? 1 : 0) + ["minRating", "maxTotalPaise", "maxItemPaise", "spiceMax", "spiceMin", "maxMinutes"].filter((k) => (ask as Record<string, unknown>)[k] !== undefined).length + ((ask.people ?? 1) > 1 ? 1 : 0);
  if (n < 2) return reply;
  // The engine's own lines before the pick sentence stay ("Under ₹200, then.", "Sorry, rated 4 or more this time.",
  // "For 4: 2 10-inch pizzas."); counts and filler go; the pick sentence becomes the say-back.
  const names = [lead.dishes[0]?.name, nameOf(ctx, lead)].filter((x): x is string => !!x).map((x) => x.toLowerCase());
  // Sentences end at . ? ! before a space or the end; a decimal ("rated 4.6 by 815") is not an end. The old
  // pattern dropped the text up to a decimal, so a pick line with a rating skipped the say-back (round 29).
  const sentences = reply.text.split(/(?<=[.?!])\s+/).map((x) => x.trim()).filter(Boolean);
  const at = sentences.findIndex((x) => names.some((n) => x.toLowerCase().includes(n)) || /^(?:Try|Go for|How about|My pick|I'd go with)\b/.test(x));
  if (at < 0) return reply;
  const FILLER = /^(?:Yes, [\d,]+ |[\d,]+ fit\b|All in:|These are veg\.|Here (?:it is|they are)\.)/;
  const head = sentences.slice(0, at).filter((x) => !FILLER.test(x)).join(" ") || undefined;
  // Lines after the pick that carry news ("For 4: 2 10-inch pizzas, each feeds about 2.") stay; filler and repeats go.
  const AFTER_DROP = /^(?:All in:|These are|Rated |Left out|Would you like|Shall I|Say "dessert"|Want it|It's (?:veg|mild|₹)|At the heat|Not spicy|Mild|Under ₹|₹)/;
  const middle = sentences.slice(at + 1).filter((x) => !AFTER_DROP.test(x) && !FILLER.test(x) && !names.some((n) => x.toLowerCase().includes(n))).join(" ") || undefined;
  const tail = [/(Left out anything with [^.]+\.)/.exec(reply.text)?.[1], /(Say "dessert" when you're ready for one\.)/.exec(reply.text)?.[1]].filter(Boolean).join(" ");
  // The same dish as last turn, after a new limit: say it still fits, so the reply moves on.
  const was = s29(ctx).shown;
  const still = o.saidConstraint && !!was && was.dishId === mainOf(tools, lead)?.id && was.restaurantId === lead.restaurant.id;
  // Runner-ups that break the ask go (the pick's line speaks for the screen).
  // Only a hard limit (rating, money, time, a refusal) takes a runner-up off; a list stays a list.
  const HARD29: AskKey[] = ["minRating", "exclude", "maxTotalPaise", "maxItemPaise", "maxMinutes"];
  // Rule C: when the dish was said this turn, a runner-up is that dish too (never another main nobody asked for).
  const keys29: AskKey[] = o.foodSaid ? [...HARD29, "dish"] : HARD29;
  // The dish as named ("paneer butter masala"): every word of it on the runner-up (diet words aside).
  // The words of the named dish beyond the ask's own ("butter masala" in "paneer butter masala"): a runner-up has one.
  const own = new Set(ask.dish ?? []);
  const named = o.foodSaid ? (lr?.named ?? []).map((n) => n.toLowerCase().split(/\s+/).filter((w) => !/^(?:veg|non|nonveg|jain|vegan|egg)$/.test(w) && !own.has(w) && !own.has(w.replace(/s$/, "")))).filter((ws) => ws.length) : [];
  const offDish = (c: OptionCard) => named.length > 0 && !named.some((ws) => ws.some((w) => c.dishes.some((d) => d.name.toLowerCase().includes(w.replace(/s$/, "")))));
  // Off the named dish ("butter chicken" → another chicken) only goes when a runner-up on it stays: never down to one card.
  const broken = (c: OptionCard) => c !== lead && breaks(ask, factsOf(ctx, c), keys29).length > 0;
  const onNamed = reply.options.filter((c) => c !== lead && !broken(c) && !offDish(c));
  const gone = new Set(reply.options.filter((c) => broken(c) || (onNamed.length > 0 && c !== lead && offDish(c))).map((c) => c.optionId));
  for (const id of gone) tools.state.options.delete(id);
  tools.state.lastOptionIds = tools.state.lastOptionIds.filter((id) => !gone.has(id));
  s29(ctx).last = { optionId: lead.optionId, turn: st.turn ?? 0 };
  // The engine's own honest note on heat ("(nothing mild fits)") stays with the say-back.
  const noneFits = /\(nothing [a-z -]+ fits\)/.exec(reply.text)?.[0];
  const back = noneFits ? sayBack(ctx, ask, lead).replace(/\.$/, ` ${noneFits}.`) : sayBack(ctx, ask, lead);
  const text = [head, `${still && !head ? stillLine(ctx, ask, lead, o.keys ?? []) : ""}${back}`, middle, tail].filter(Boolean).join(" ");
  return { ...reply, options: reply.options.filter((c) => !gone.has(c.optionId)), ...(reply.runnerUps ? { runnerUps: reply.runnerUps.filter((id) => !gone.has(id)) } : {}), text, spoken: spokenOf(text.replace(/ \(sample data\)/g, "").replace(/ \(₹[\d,]+ all in\)/g, "")), pick: lead.optionId };
}

/**
 * Rule D's honesty: a reply that offers one card as "the closest … Want it?" names every limit that card misses, in
 * the reply's own words where it already does ("₹60 over your ₹500", "under your 4.5"), else in one added line.
 */
export function nameMisses29(ctx: PlanContext, reply: AgentReply): AgentReply {
  const ask = s24(ctx.tools.state).ask;
  if (!ask || reply.options?.length !== 1 || reply.closest !== reply.options[0]!.optionId) return reply;
  const c = reply.options[0]!;
  const f = factsOf(ctx, c);
  const NAMED: Partial<Record<AskKey, RegExp>> = { minRating: /under your \d/, maxTotalPaise: /over your ₹/, maxItemPaise: /over your ₹[\d,]+ a dish/, maxMinutes: /later than you asked|relaxed the time/, spiceMax: /hotter than/, spiceMin: /milder than/ };
  const say: Partial<Record<AskKey, () => string>> = {
    minRating: () => `rated ${f.rating ?? "?"} (sample data), under your ${ask.minRating}`,
    maxTotalPaise: () => `${rs(spendPaise(ctx.tools.state, c.bill) - ask.maxTotalPaise!)} over your ${rs(ask.maxTotalPaise!)}${isAllIn(ctx.tools.state) ? " in total" : ""}`,
    maxItemPaise: () => `over your ${rs(ask.maxItemPaise!)} a dish`,
    maxMinutes: () => `${f.minutes} min, later than you asked`,
    spiceMax: () => `${spiceWord(f.spice ?? 0)}, hotter than you asked`,
    spiceMin: () => `${spiceWord(f.spice ?? 0)}, milder than you asked`,
  };
  const keys = breaks(ask, f, ["minRating", "maxTotalPaise", "maxItemPaise", "maxMinutes", "spiceMax", "spiceMin"]).filter((k) => !NAMED[k]?.test(reply.text));
  if (!keys.length) return reply;
  const line = keys.map((k) => say[k]!()).join(", ");
  const text = reply.text.replace(/\s*Want it\?/, ` It's ${line}. Want it?`);
  return { ...reply, text, ...(reply.spoken ? { spoken: undefined } : {}) };
}
