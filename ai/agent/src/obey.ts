// Round 25: the reply obeys the Ask. Owner: Liang.
// Runs once per text turn, before trust markers and the list shape. Cards that break a hard constraint go; if
// the pick goes, or the reply ignored a constraint the customer just said, we search again under the Ask. If
// nothing fits, one honest line names the one constraint that blocks, the closest value there is, and offers to
// relax it. Every ₹ still comes from a quote, and the guards in guard.ts still run on every search.
import { isOrderInProgress } from "./wishgate.ts";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { HARD, breaks, saidConstraint, checkReply, metLine, ratingOf, sayConstraint, sayValue, sayWhat, type Ask, type AskKey, type CardFacts, type Parsed } from "./ask.ts";
import { mainOf } from "./convo.ts";
import { effectiveDiet, isAllIn, rupees as money, spendPaise } from "./guard.ts";
import { parseRequest, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { isAffirm, s24 } from "./state.ts";

/** A card's facts, from its quote and the menu (never from words). */
export function cardFacts(ctx: PlanContext, c: OptionCard): CardFacts {
  const { tools } = ctx;
  const q = tools.state.quotes.get(c.quoteId);
  const main = mainOf(tools, c);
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
    feeds: q ? feedsOf(tools, q.lines) : undefined,
    jain: q ? jainOf(tools, q.lines) : undefined,
  };
}

/** Round 26: how many the card's mains feed (lines that are not bread, drink, side or dessert; every line if none are). */
function feedsOf(tools: PlanContext["tools"], lines: Array<{ dishId: string; qty: number }>): number | undefined {
  const ds = lines.map((l) => ({ l, d: tools.dish(l.dishId) }));
  if (ds.some((x) => !x.d)) return undefined;
  const mains = ds.filter((x) => !["bread", "drink", "side", "dessert"].includes(x.d!.course));
  // A cake or a dessert box is sized by weight, not judged here.
  if (!mains.length) return undefined;
  return mains.reduce((n, x) => n + x.l.qty * Math.max(1, x.d!.serves ?? 1), 0);
}

/** Round 26: Jain marks of the card's mains (bread, drink, side and dessert lines are not judged here). */
function jainOf(tools: PlanContext["tools"], lines: Array<{ dishId: string }>): boolean[] | undefined {
  const ds = lines.map((l) => tools.dish(l.dishId));
  if (ds.some((d) => !d)) return undefined;
  const mains = ds.filter((d) => !["bread", "drink", "side", "dessert"].includes(d!.course));
  return (mains.length ? mains : ds).map((d) => d!.jain === true || d!.tags.includes("jain") || /\bjain\b/i.test(d!.name));
}

/** The rules engine's honest near miss on time: the line says plainly that nothing makes it in time. */
const NEAR_MISS = /\bNothing near you can get here within \d+ min\b/;

/**
 * The constraints this module holds cards to. Rating, refusals, price and time always (carried across turns);
 * spice and diet when said in this message (the guards and the rules engine hold them otherwise). Time has one
 * exception: the rules engine's near miss ("Nothing near you can get here within 20 min. The quickest is…"),
 * allowed only when the line says so plainly (checked again in finishAsk, which also adds the chip that relaxes it).
 */
function keysFor(p: Parsed, ctx: PlanContext, reply?: AgentReply, text = ""): AskKey[] {
  const now = new Set(p.ops.map((o) => o.key));
  const always: AskKey[] = ["minRating", "exclude", "maxMinutes", "maxTotalPaise", "maxItemPaise"];
  // A non-veg ask from a veg customer is answered by the guard ("You're set to veg"), never by dropping veg cards.
  const nonVegBlocked = s24(ctx.tools.state).ask?.diet === "non_veg" && effectiveDiet(ctx.tools.customer, ctx.tools.state) !== "non_veg";
  const keys = HARD.filter((k) => (always.includes(k) || now.has(k)) && !(k === "diet" && nonVegBlocked));
  // Round 26: a spice range said as a number ("spice level 3 or more", "spice 1 or less") holds across turns too.
  for (const k of ["spiceMax", "spiceMin"] as AskKey[]) if (!keys.includes(k) && spiceSaidAsNumber(ctx, k)) keys.push(k);
  const missed = (ctx.tools.state.lastRequest as ParsedRequest | undefined)?.etaMissed;
  const near = !!missed && (!reply || NEAR_MISS.test(reply.text));
  // The food carries too: a constraint said alone ("any budget is fine", "4+ only") keeps the food on screen.
  const carry = saidConstraint(p) && !now.has("dish") ? (["dish"] as AskKey[]) : [];
  // Round 26: a table size said earlier carries: a card for one is not the answer for "3 of us" two turns later.
  // A quantity edit ("make it 2 plates", "one less") is the customer resizing on purpose: not held to the old table.
  const resize = /\b(?:\d+|one|two|three|four|five|ek|do|teen|char) (?:plates?|portions?|servings?|packs?|boxes?|pieces?|pcs)\b|\bmake it \d+\b|\b(?:less|fewer|smaller|bigger|more|kam|zyada)\b/.test(text.toLowerCase());
  const people = !resize && (s24(ctx.tools.state).ask?.people ?? 1) > 1 ? (["people"] as AskKey[]) : [];
  const jain = s24(ctx.tools.state).ask?.jain ? (["jain"] as AskKey[]) : [];
  return [...keys.filter((k) => !(near && k === "maxMinutes")), ...carry, ...people, ...jain];
}

function spiceSaidAsNumber(ctx: PlanContext, k: AskKey): boolean {
  const ask = s24(ctx.tools.state).ask;
  return !!ask && (ask as Record<string, unknown>)[k] !== undefined && !!s24(ctx.tools.state).spiceNum;
}

function withoutCards(ctx: PlanContext, reply: AgentReply, ids: Set<string>): AgentReply {
  const st = ctx.tools.state;
  for (const id of ids) st.options.delete(id);
  st.lastOptionIds = st.lastOptionIds.filter((id) => !ids.has(id));
  const options = (reply.options ?? []).filter((o) => !ids.has(o.optionId));
  return { ...reply, options, ...(reply.pick && ids.has(reply.pick) ? { pick: undefined } : {}) };
}

/**
 * Last step before the closing offer: the line naming the constraint the pick met ("Rated 4.4 (sample data)."),
 * after the first sentence, and a final sweep so no card that breaks a hard constraint leaves.
 */
export function finishAsk(ctx: PlanContext, reply: AgentReply, p: Parsed | undefined): AgentReply {
  // A confirm question is the customer's own order said back (dish, quantity, total): never re-searched here.
  if (reply.confirm || (reply.options?.length === 1 && isOrderInProgress(ctx, reply.options[0]!))) return reply;
  const ask = s24(ctx.tools.state).ask;
  // The rules engine's over-budget offer ("Nothing fits under ₹650 …; the closest is X, ₹690 all in. Want that
  // instead?"): a yes next turn relaxes the cap to that total.
  // Its other forms: "That comes to ₹791 all in, ₹91 over your ₹700. Want it anyway?", "…the closest is X, ₹746
  // all in, ₹96 over. Want it, or a cheaper pick?". The offered total is the largest "₹N all in" in the line; round 29: the food price in "₹N (₹M all in)".
  const totals = /\bover\b/.test(reply.text) && /\b(?:closest|over your|Want (?:it|that))\b/.test(reply.text) ? [...reply.text.matchAll(/₹([\d,]+)(?= \(₹[\d,]+ all in\))|₹([\d,]+) all in(?!\))/g)].map((m) => Number((m[1] ?? m[2])!.replace(/,/g, ""))) : [];
  if (totals.length && ask?.maxTotalPaise !== undefined && !reply.options?.length) {
    const st = s24(ctx.tools.state);
    st.blocked = { key: "maxTotalPaise", value: Math.max(...totals) * 100, turn: st.turn ?? 0 };
  }
  if (!p || !ask || !reply.options?.length || reply.confirmation) return reply;
  const literal = !!(ctx.tools.state as { exactNote28?: unknown }).exactNote28;
  const keys = keysFor(p, ctx, reply, s24(ctx.tools.state).said).filter((k) => !(literal && k === "people"));
  const bad = new Set(reply.options.filter((c) => !(c.isUsual && !(ask.jain && breaks(ask, cardFacts(ctx, c), ["jain"]).length)) && !closestSaid(ctx, ask, reply, c) && breaks(ask, cardFacts(ctx, c), keys).length).map((c) => c.optionId));
  if (bad.size) {
    reply = withoutCards(ctx, reply, bad);
    if (!reply.options?.length) return blocked(ctx, ask, "", keys);
  }
  // The honest near miss on time: the chip that relaxes it ("32 min is fine"), and the yes to it next turn.
  if (!keys.includes("maxMinutes") && ask.maxMinutes !== undefined && reply.options?.length) {
    const lead = reply.options.find((o) => o.optionId === reply.pick) ?? reply.options[0]!;
    const chip = `${lead.eta.maxMinutes} min is fine`;
    const st = s24(ctx.tools.state);
    st.blocked = { key: "maxMinutes", value: lead.eta.maxMinutes, turn: st.turn ?? 0 };
    reply = { ...reply, suggestions: [chip, ...(reply.suggestions ?? []).filter((x) => x !== chip)].slice(0, 4) };
  }
  return ask.minRating !== undefined ? sayMet(ctx, ask, reply) : reply;
}

function sayMet(ctx: PlanContext, ask: Ask, reply: AgentReply): AgentReply {
  const lead = (reply.options ?? []).find((o) => o.optionId === reply.pick) ?? reply.options?.[0];
  const line = lead ? metLine(ask, cardFacts(ctx, lead)) : undefined;
  if (!line || !lead || reply.text.includes(line)) return reply;
  // The engine already said it ("the top-rated burger near you at 4.9"): once is enough.
  const r = cardFacts(ctx, lead).rating;
  if (r !== undefined && new RegExp(`\\b(?:at|rated|rate it|rating of) ${String(r).replace(".", "\\.")}(?![\\d.]| or more)`).test(reply.text)) return reply;
  const said = /sample data/.test(reply.text) ? line.replace(" (sample data)", "") : line;
  const name = mainOf(ctx.tools, lead)?.name ?? lead.headline;
  // After the sentence that names the pick, else after the first sentence.
  const named = reply.text.indexOf(name);
  const from = named >= 0 ? named : 0;
  const rel = reply.text.slice(from).search(/(?<=[.!;])\s(?=[A-Z])/);
  const at = rel >= 0 ? from + rel : -1;
  const text = at > 0 ? `${reply.text.slice(0, at)} ${said}${reply.text.slice(at)}` : `${reply.text} ${said}`;
  const spoken = reply.spoken ? reply.spoken.replace(/^(.*?[.!])(?=\s|$)/, `$1 ${line.replace(" (sample data)", "")}`) : undefined;
  return { ...reply, text, ...(spoken ? { spoken } : {}) };
}

/** The request to search under the Ask: the thread's request (or this message's), with the Ask's limits on it. */
function requestFor(ctx: PlanContext, ask: Ask, text: string): ParsedRequest {
  const { tools } = ctx;
  const spice = tools.customer.tasteProfile.spiceLevel;
  const last = tools.state.lastRequest as ParsedRequest | undefined;
  const own = parseRequest(text, spice);
  const hasFood = (r?: ParsedRequest) => !!r && (r.keywords.length > 0 || !!r.kindAsk || !!r.dishForms?.length || !!r.meal);
  const base: ParsedRequest = hasFood(own) ? own : last && hasFood(last) ? last : ask.dish?.length ? parseRequest(ask.dish.join(" "), spice) : own;
  return {
    ...base,
    kind: "order",
    pick: undefined,
    clarify: undefined,
    diet: ask.diet ?? base.diet,
    budgetPaise: ask.maxTotalPaise ?? base.budgetPaise,
    maxEtaMin: ask.maxMinutes ?? base.maxEtaMin,
    etaMissed: undefined,
    ...(ask.sort ? { sortBy: ask.sort } : {}),
    ...(ask.people ? { people: ask.people } : {}),
    // Round 26: a spice range in the Ask is the search's spice window (it was only checked on the cards before).
    ...(ask.spiceMin !== undefined || ask.spiceMax !== undefined ? { spice: spiceWindow(ask, base) } : {}),
    // Round 26: Jain and vegan said on an earlier turn hold on this search too (only ever tighten).
    ...(ask.jain ? { jain: true, diet: "veg" as const } : {}),
    ...(ask.vegan ? { vegan: true, diet: "veg" as const } : {}),
  };
}

type SpiceLevel = NonNullable<ParsedRequest["spice"]>["min"];

function spiceWindow(ask: Ask, base: ParsedRequest): NonNullable<ParsedRequest["spice"]> {
  const min = Math.max(ask.spiceMin ?? 0, base.spice?.min ?? 0);
  const max = Math.min(ask.spiceMax ?? 4, base.spice?.max ?? 4);
  const lo = Math.min(min, max);
  return { min: lo as SpiceLevel, max: max as SpiceLevel, target: Math.min(max, Math.max(lo, base.spice?.target ?? lo)) as SpiceLevel, source: "said" };
}

/** Search under the Ask; only cards that meet it. */
function search(ctx: PlanContext, ask: Ask, text: string, keys: AskKey[]): { reply: AgentReply; req: ParsedRequest } {
  const req = requestFor(ctx, ask, text);
  const st = s24(ctx.tools.state);
  const saved = st.ask;
  st.ask = ask;
  try {
    let reply = replyForRequest(ctx, req);
    const bad = new Set((reply.options ?? []).filter((o) => breaks(ask, cardFacts(ctx, o), keys).length).map((o) => o.optionId));
    if (bad.size) reply = withoutCards(ctx, reply, bad);
    return { reply, req };
  } finally {
    st.ask = saved;
  }
}

/**
 * Round 29 (Sahil, rule D): the one card a reply itself calls the closest ("…; the closest is X, ₹Y over. Want it?")
 * stands, as long as it keeps the diet, Jain and every refusal: its miss is already said plainly.
 */
function closestSaid(ctx: PlanContext, ask: Ask, reply: AgentReply, c: OptionCard): boolean {
  return reply.options?.length === 1 && reply.closest === c.optionId && !breaks(ask, cardFacts(ctx, c), ["diet", "jain", "exclude"]).length;
}

/** Nothing meets the Ask: find the one constraint that blocks and the closest card without it. */
function blocked(ctx: PlanContext, ask: Ask, text: string, keys: AskKey[]): AgentReply {
  // A refusal ("no paneer") is never relaxed: offering the refused food back is the repeat a "no" forbids.
  const order: AskKey[] = ["minRating", "maxMinutes", "maxItemPaise", "maxTotalPaise", "spiceMax"];
  const nearest: Partial<Record<AskKey, Ask["sort"]>> = { minRating: "rating", maxMinutes: "fastest", maxItemPaise: "cheapest", maxTotalPaise: "cheapest" };
  for (const key of order) {
    if (!keys.includes(key) || (ask as Record<string, unknown>)[key] === undefined) continue;
    // Sorted by the blocking attribute, so "closest" is the closest there is, not the closest of the first page.
    // A rating floor steps down by 0.1 first: the search ranks a capped pool, so dropping the floor outright can
    // miss a 4.8 when 4.9 was asked and call a 4.5 "closest".
    const floors = key === "minRating" ? Array.from({ length: 10 }, (_, n) => Math.round((ask.minRating! - 0.1 * (n + 1)) * 10) / 10).filter((v) => v >= 1) : [];
    let cards: OptionCard[] = [];
    for (const floor of [...floors, undefined]) {
      const loose: Ask = { ...ask, ...(nearest[key] ? { sort: nearest[key] } : {}) };
      if (floor === undefined) delete (loose as Record<string, unknown>)[key];
      else loose.minRating = floor;
      const { reply } = search(ctx, loose, text, floor === undefined ? keys.filter((k) => k !== key) : keys);
      cards = reply.options ?? [];
      if (cards.length) break;
    }
    if (!cards.length) continue;
    const facts = cards.map((c) => ({ c, f: cardFacts(ctx, c) }));
    const score = (f: CardFacts) => (key === "minRating" ? -(f.rating ?? 0) : key === "maxMinutes" ? f.minutes : key === "maxItemPaise" ? Math.max(...f.itemPaise) : key === "spiceMax" ? (f.spice ?? 9) : (f.itemsTotalPaise ?? f.totalPaise));
    facts.sort((a, b) => score(a.f) - score(b.f));
    const best = facts[0]!;
    // Round 29 (Sahil, rule D): the closest stays on screen as a card; the others go.
    for (const c of cards) if (c !== best.c) ctx.tools.state.options.delete(c.optionId);
    // Nothing to name: a card with no rating (or no spice level) is not "the closest".
    if ((key === "minRating" && best.f.rating === undefined) || (key === "spiceMax" && best.f.spice === undefined)) {
      ctx.tools.state.options.delete(best.c.optionId);
      continue;
    }
    const name = mainOf(ctx.tools, best.c)?.name ?? best.c.headline;
    const value = sayValue(key, best.f);
    const st = s24(ctx.tools.state);
    const num = key === "minRating" ? best.f.rating : key === "maxMinutes" ? best.f.minutes : key === "maxItemPaise" ? Math.max(...best.f.itemPaise) : key === "spiceMax" ? best.f.spice : (best.f.itemsTotalPaise ?? best.f.totalPaise);
    const q = ctx.tools.state.quotes.get(best.c.quoteId);
    // Round 26: the closest card itself, so a yes to "Want it?" opens its bill instead of searching again.
    const near = q ? { restaurantId: q.restaurantId, lines: q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })) } : undefined;
    if (num !== undefined && Number.isFinite(num)) st.blocked = { key, value: num, turn: st.turn ?? 0, ...(near ? { closest: near } : {}) };
    const what = sayWhat(ask);
    // The miss named plainly, in the words the fuzz and the eval read ("under your 4.9", "over your ₹150").
    // Every limit the closest misses is named, not only the one that blocked.
    const missWord = (k: AskKey): string => {
      const limit = (ask as Record<string, number | undefined>)[k];
      return k === "minRating" ? `under your ${limit}` : k === "maxMinutes" ? "later than you asked" : k === "maxItemPaise" ? `over your ${money(limit!)} a dish` : k === "maxTotalPaise" ? `over your ${money(limit!)}` : "hotter than you asked";
    };
    const missed = [key, ...breaks(ask, best.f, ["minRating", "maxMinutes", "maxItemPaise", "maxTotalPaise", "spiceMax"]).filter((k) => k !== key)];
    const miss = missed.map(missWord).join(", ");
    const closest = value ? `The closest is the ${name} from ${best.c.restaurant.name}${key === "minRating" ? `, rated ${value} (sample data)` : `, ${value}`}, ${miss}.` : "";
    const chip = key === "minRating" ? `Show the ${value} one` : key === "maxMinutes" ? `${value} is fine` : key === "spiceMax" ? `${value[0]!.toUpperCase()}${value.slice(1)} is fine` : `Under ${money(Math.ceil((num ?? 0) / 5000) * 5000)}`;
    const asked = key === "spiceMax" ? `${sayConstraint(ask, key)} ${what}` : `${what} ${sayConstraint(ask, key)}`;
    ctx.tools.state.lastOptionIds = [best.c.optionId];
    return { text: `No ${asked} is open right now. ${closest} Want it?`.replace(/\s+/g, " ").trim(), options: [best.c], pick: best.c.optionId, ...(closest ? { closest: best.c.optionId } : {}), suggestions: ["Order this", "Something else", chip] };
  }
  const all = keys.map((k) => sayConstraint(ask, k)).filter(Boolean);
  return { text: all.length ? `Nothing open right now meets all of that: ${all.join(", ")}. Want me to drop one?` : "Nothing open right now fits that. Want something else?", suggestions: ["Something else"] };
}

/**
 * The invariant before every reply. Returns the reply unchanged when it obeys the Ask (plus the line naming the
 * constraint met), a smaller list when only runner-ups broke it, or a fresh search under the Ask.
 */
/** Test seam: makes the next obeyAsk throw, to prove a fault never reaches the customer. */
export const askFaults = { throwNext: false };

export function obeyAsk(ctx: PlanContext, reply: AgentReply, p: Parsed, o: { said: boolean; lastText?: string; lastOfferId?: string; text: string }): AgentReply {
  if (askFaults.throwNext) {
    askFaults.throwNext = false;
    throw new Error("injected fault (test)");
  }
  const st = s24(ctx.tools.state);
  // The customer's own order in progress, shown again as they confirmed it: never re-searched.
  if (reply.options?.length === 1 && isOrderInProgress(ctx, reply.options[0]!)) return reply;
  // "Show the 3.9 one", "the closest is fine": relax the constraint that blocked, to the closest value there is.
  // A yes to "Closest: X. Want it?" is the same relax.
  if ((p.relaxBlocking || isAffirm(o.text)) && st.blocked && st.blocked.turn === (st.turn ?? 0) - 1 && st.ask) {
    const b = st.blocked;
    st.ask = { ...st.ask, [b.key]: b.value };
    p = { ...p, ask: st.ask, ops: [...p.ops, { op: "relax", key: b.key, value: b.value }] };
    o = { ...o, said: true };
  }
  st.blocked = undefined;
  const ask = st.ask ?? p.ask;
  // Round 28 (Steve, live): the order as said ("one masala, 2 naan to share") under the budget, with a line saying the
  // table's order is over: the head count is not a reason to swap the named dishes for others.
  const literal = !!(ctx.tools.state as { exactNote28?: unknown }).exactNote28;
  const keys = keysFor(p, ctx, undefined, o.text).filter((k) => !(literal && k === "people"));
  // "The usual" and past orders are the customer's own pick, by name: never second-guessed by an older filter.
  // Round 26: except Jain, which only tightens: a usual with onion is not an answer to "Jain food please".
  const usualOk = (c: OptionCard) => c.isUsual && !(ask.jain && breaks(ask, cardFacts(ctx, c), ["jain"]).length);
  // Round 29 (Sahil, rule D): one card the reply itself calls the closest ("…; the closest is X, ₹Y over. Want it?")
  // stands, as long as it keeps the diet, Jain and every refusal: the miss is already said plainly.
  if (reply.options?.length === 1 && closestSaid(ctx, ask, reply, reply.options[0]!)) return reply;
  const chk = checkReply(ask, reply, (c) => (usualOk(c) ? undefined : cardFacts(ctx, c)), { said: o.said, lastText: o.lastText, lastOfferId: o.lastOfferId, keys, emptyIgnores: p.ops.some((x) => x.key === "minRating" || x.op === "relax") || p.relaxBlocking });
  if (chk.ok) return reply;
  const gone = new Set(chk.dropped.map((d) => d.optionId));
  const left = (reply.options ?? []).filter((c) => !gone.has(c.optionId));
  const pickGone = !!reply.pick && gone.has(reply.pick);
  const leadGone = !reply.pick && !!reply.options?.length && gone.has(reply.options[0]!.optionId);
  if (!chk.ignored && left.length && !pickGone && !leadGone) return withoutCards(ctx, reply, gone);
  // Search again under the Ask.
  if (gone.size) withoutCards(ctx, reply, gone);
  const { reply: fresh, req } = search(ctx, ask, o.text, keys);
  if (fresh.options?.length) {
    ctx.tools.state.lastRequest = req;
    const key = keys.find((k) => p.ops.some((x) => x.key === k));
    const c = key ? sayConstraint(ask, key) : "";
    // A new budget is said once, as the acknowledgement ("Under ₹300, then."); the say-back names it again with the price.
    const budget = key === "maxTotalPaise" && ask.maxTotalPaise !== undefined ? `Under ${money(ask.maxTotalPaise)}${isAllIn(ctx.tools.state) ? " in total" : " for the food"}, then. ` : "";
    const said = p.correction || chk.ignored ? (budget || (c ? `Every pick here is ${c}${key === "minRating" ? " (sample data)" : ""}. ` : "Got it. ")) : "";
    return { ...fresh, text: `${said}${fresh.text}` };
  }
  return blocked(ctx, ask, o.text, keys);
}
