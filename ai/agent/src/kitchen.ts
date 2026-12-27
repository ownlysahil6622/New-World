// Round 23 (decision 0017 §5): kitchen trust answers from the data we have. Owner: Liang.
// Hygiene grade, on-time %, rating and its count, written reviews, and the customer's own past orders there.
// Every number is labelled "(sample data)". We never claim "safe", "guaranteed" or "fresh": "is it fresh?" gets
// what we know and what we can't confirm. "Best" means best rated (with the number of ratings) or most ordered,
// never cheapest, and leans to the customer's own diet (a non-veg eater's "best pizza" is not paneer first).
import type { Dish, OptionCard, Restaurant } from "@newworld/orders/types";
import { isSafe, type GuardedTools } from "./guard.ts";
import { namedKitchen } from "./r20.ts";
import { closeReply } from "./thread.ts";
import { kindOf } from "./kinds.ts";
import { parseRequest, replyForRequest } from "./rules.ts";
import { current, dishOf, norm, screen, type Ctx23, type Turn23 } from "./common23.ts";

export type TrustKind = "clean" | "ontime" | "trust" | "fresh" | "late";

const CLEAN = /\b(?:clean|cleanliness|hygien\w*|dirty|unhygienic|sanitary|sanitation|food safety|fssai)\b/;
const ONTIME = /\b(?:on time|ontime|punctual|deliver(?:s|y)? on time|usually late|often late|always late|run(?:s)? late|delays?|delayed)\b/;
const LATE = /\b(?:was|were|came|arrived|got here) (?:very |really |so |too )?late\b|\blate last time\b|\blast (?:order|time) was late\b/;
const TRUST = /\b(?:can i trust|should i trust|why should i trust|trust (?:them|this|it|they|this place|this kitchen|the kitchen)|trustworthy|reliable|legit)\b/;
const FRESH = /\b(?:fresh|freshly|reheat\w*|re heat\w*|made to order|cooked to order|stale|frozen|leftover|microwav\w*)\b/;

/** Which trust question this is, or undefined. Needs a question shape (or "can I trust"). */
export function trustAsk(raw: string): TrustKind | undefined {
  const t = norm(raw);
  const q = /\?/.test(raw) || /^ (?:is|are|was|do|does|did|can|could|should|will|would|how|what|why|which|any|tell me|kya)\b/.test(t) || /\b(?:kya|hai)\s*$/.test(t.trim());
  if (LATE.test(t) && (TRUST.test(t) || q)) return "late";
  if (TRUST.test(t)) return "trust";
  if (!q) return undefined;
  if (CLEAN.test(t)) return "clean";
  if (ONTIME.test(t) || /\b(?:late|delay)\b/.test(t) && /\b(?:usually|often|always|ever|they|them)\b/.test(t)) return "ontime";
  // "Is it fresh?" / "made fresh or reheated?" about food (never "fresh lime soda").
  if (FRESH.test(t) && !/\bfresh (?:lime|juice|cream|fruit|salad|mint|coriander|paneer)\b/.test(t)) return "fresh";
  return undefined;
}

function n(x: number): string {
  return x.toLocaleString("en-IN");
}

function timesThere(tools: GuardedTools, rid: string): number {
  return tools.customer.orderHistory.filter((o) => o.restaurantId === rid).length;
}

/** "hygiene grade A, on time for 86% of orders, rated 4.3 by 4,880 people" (only what the data has). */
function factsOf(r: Restaurant, want: { hygiene?: boolean; ontime?: boolean; rating?: boolean } = { hygiene: true, ontime: true, rating: true }): string[] {
  const out: string[] = [];
  if (want.hygiene && r.hygiene) out.push(`hygiene grade ${r.hygiene}${r.hygiene === "A" ? " (the top grade)" : ""}`);
  if (want.ontime && r.onTimePct !== undefined) out.push(`on time for ${r.onTimePct}% of orders`);
  if (want.rating && r.rating !== undefined && r.ratingCount) out.push(`rated ${r.rating} by ${n(r.ratingCount)} people`);
  return out;
}

function join(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

function yourLine(tools: GuardedTools, rid: string): string {
  const k = timesThere(tools, rid);
  return k ? ` You've ordered from them ${k === 1 ? "once" : `${k} times`}.` : "";
}

/** The kitchen the words mean: named, else the card in focus or on screen, else (for "them"/"last order") the last order's. */
function kitchenFor(ctx: Ctx23, raw: string, kind: TrustKind): { rid: string; card?: OptionCard } | undefined {
  const { tools } = ctx;
  const k = namedKitchen(tools, raw);
  if (k) return { rid: k.id };
  const t = norm(raw);
  const lastOrder = kind === "late" || /\blast (?:order|time)\b|\bmy order\b/.test(t);
  if (lastOrder && tools.customer.orderHistory.length) {
    const last = [...tools.customer.orderHistory].sort((a, b) => b.placedAt.localeCompare(a.placedAt))[0]!;
    return { rid: last.restaurantId };
  }
  const card = current(ctx) ?? screen(tools)[0];
  if (card) return { rid: card.restaurant.id, card };
  const la = tools.state.lastAsked;
  if (la) return { rid: la.restaurantId };
  return undefined;
}

export function trustReply(ctx: Ctx23, raw: string, kind: TrustKind): Turn23 {
  const { tools } = ctx;
  const where = kitchenFor(ctx, raw, kind);
  const chips = screen(tools).length ? ["Why this?", "Show more"] : ["Something light", "Biryani"];
  if (!where) {
    const asks: Record<TrustKind, string> = {
      clean: "Which kitchen? Pick a dish first, or name the place, and I'll tell you its hygiene grade.",
      ontime: "Which kitchen? Pick a dish first, or name the place, and I'll tell you how often it's on time.",
      trust: "Which kitchen? Pick a dish first, or name the place, and I'll show you its record.",
      fresh: "Which dish? Pick one and I'll tell you what we know about its kitchen.",
      late: "Which order? Tell me the place and I'll show you its on-time record.",
    };
    return { reply: { text: asks[kind], suggestions: chips } };
  }
  const r = tools.restaurant(where.rid);
  if (!r) return { reply: { text: "I can't find that kitchen right now.", suggestions: chips } };
  const hl = where.card ? { highlight: where.card.optionId } : {};
  const d = where.card ? dishOf(tools, where.card) : undefined;
  const mine = yourLine(tools, r.id);
  let text: string;
  let spoken: string;
  switch (kind) {
    case "clean": {
      const f = factsOf(r, { hygiene: true, rating: true });
      text = r.hygiene ? `${r.name} has hygiene grade ${r.hygiene}${r.hygiene === "A" ? ", the top grade" : ""} (sample data)${f.length > 1 ? `, and is ${f[1]}` : ""}.${mine} I can't see inside the kitchen, so that grade is what I go on.` : `I don't have a hygiene grade for ${r.name}.${f.length ? ` It's ${join(f)} (sample data).` : ""}${mine}`;
      spoken = r.hygiene ? `${r.name} has hygiene grade ${r.hygiene}.` : `I don't have a hygiene grade for ${r.name}.`;
      break;
    }
    case "ontime": {
      const p = r.onTimePct;
      const lead = p === undefined ? `I don't have an on-time record for ${r.name}.` : `${p >= 85 ? "Usually, yes" : p >= 70 ? "Mostly" : "Not always"}: ${r.name} is on time for ${p}% of orders (sample data).`;
      text = `${lead}${mine}${where.card ? ` This order says ${where.card.eta.minMinutes}–${where.card.eta.maxMinutes} min.` : ""}`;
      spoken = p === undefined ? lead : `${p >= 85 ? "Usually" : p >= 70 ? "Mostly" : "Not always"}: on time for ${p}% of orders.`;
      break;
    }
    case "late": {
      const f = factsOf(r);
      text = `Sorry the last one was late. Here's ${r.name}'s record (sample data): ${f.length ? join(f) : "no record yet"}.${mine} If an order is late, report it from the order and you get credit in one tap.`;
      spoken = `Sorry about that. ${r.name} is on time for ${r.onTimePct ?? "most"}${r.onTimePct ? "%" : ""} of orders.`;
      break;
    }
    case "trust": {
      const f = factsOf(r);
      text = `Here's what I go on for ${r.name} (sample data): ${f.length ? join(f) : "no record yet"}.${mine}${d ? ` The ${d.name} is checked against your diet and allergies, and the price on the card is the whole bill.` : ""}`;
      spoken = `${r.name}: ${f.slice(0, 2).join(", ").replace(/ \(the top grade\)/, "") || "no record yet"}.`;
      break;
    }
    case "fresh": {
      const f = factsOf(r, { hygiene: true, rating: true });
      text = `I can't see how or when it's cooked, so I can't confirm made to order. What I know about ${r.name} (sample data): ${f.length ? join(f) : "no record yet"}.${mine}`;
      spoken = `I can't confirm made to order. ${r.name} has ${(f[0] ?? "no record yet").replace(/ \(the top grade\)/, "")}.`;
      break;
    }
  }
  return { reply: { text, spoken, ...hl, suggestions: chips }, keep: true };
}

// ---------------------------------------------------------------------------
// "Which pizza is best here?"
// ---------------------------------------------------------------------------

export function bestAsk(raw: string): boolean {
  const t = norm(raw);
  if (/\bbest (?:for me|value|price|deal)\b|\bcheap|\bnearest|\bfastest|\bquickest|\bdiscount|\boffers?\b|\bcoupon|\bpromo/.test(t)) return false;
  return /\b(?:which|what)(?: one| [a-z]+){0,2} (?:is |s )?(?:the )?best\b|\bwhich (?:is|one is|s) better\b|\bbest [a-z ]*\b(?:here|near me|around|nearby|at|from)\b|^ (?:the )?best (?:one|dish)?\s*(?:here)? $|\bwhat s good here\b|\bwhat should i get here\b/.test(t);
}

/** Diet lean: a non-veg eater's "best" is non-veg first, an egg eater's egg first, when such dishes are there. */
function leanOf(tools: GuardedTools, dishes: Dish[]): (d: Dish) => number {
  const diet = tools.customer.tasteProfile.diet;
  if (diet === "veg") return () => 0;
  const want = diet === "non_veg" ? "non_veg" : "egg";
  return dishes.some((d) => d.diet === want) ? (d) => (d.diet === want ? 0 : 1) : () => 0;
}

function better(lean: (d: Dish) => number) {
  return (a: Dish, b: Dish) => lean(a) - lean(b) || (b.rating ?? 0) - (a.rating ?? 0) || (b.ratingCount ?? 0) - (a.ratingCount ?? 0) || (b.ordersThisWeek ?? 0) - (a.ordersThisWeek ?? 0);
}

function ratedLine(d: Dish): string {
  if (d.rating !== undefined && d.ratingCount) return `rated ${d.rating} by ${n(d.ratingCount)} people`;
  if (d.ordersThisWeek) return `${n(d.ordersThisWeek)} orders this week`;
  return "no ratings yet";
}

export function bestReply(ctx: Ctx23, raw: string): Turn23 | undefined {
  const { tools } = ctx;
  const t = norm(raw);
  const kitchen = namedKitchen(tools, raw);
  const scr = screen(tools);
  // On screen ("which pizza is best here?" after pizzas): the best rated of these, said with its count.
  if (scr.length >= 2 && !kitchen) {
    const pairs = scr.map((c) => ({ c, d: dishOf(tools, c) })).filter((x): x is { c: OptionCard; d: Dish } => !!x.d);
    if (pairs.length < 2) return undefined;
    const lean = leanOf(tools, pairs.map((x) => x.d));
    const sorted = [...pairs].sort((a, b) => better(lean)(a.d, b.d));
    const top = sorted[0]!;
    const next = sorted[1]!;
    const dietNote = lean(top.d) === 0 && pairs.some((x) => lean(x.d) === 1) && (next.d.rating ?? 0) > (top.d.rating ?? 0) ? ` The ${next.d.name} is rated higher (${next.d.rating}) but it's ${next.d.diet === "veg" ? "veg" : next.d.diet}; you usually eat ${tools.customer.tasteProfile.diet === "non_veg" ? "non-veg" : "egg"}.` : "";
    const text = `Best rated here: the ${top.d.name} at ${top.c.restaurant.name}, ${ratedLine(top.d)} (sample data).${dietNote}${dietNote ? "" : ` Next is the ${next.d.name}, ${ratedLine(next.d)}.`}`;
    const spoken = `Top rated here: the ${top.d.name}.`;
    const close = closeReply(ctx, top.d, text, { card: top.c, optionId: top.c.optionId, why: "compare" });
    if (close) return { reply: { ...close, spoken, highlight: top.c.optionId, suggestions: ["Order it", "Compare the first two", "Show others"] }, keep: true };
    return { reply: { text, spoken, highlight: top.c.optionId, suggestions: ["Order it", "Compare the first two", "Show others"] }, keep: true };
  }
  // A kitchen named ("best pizza at Doughwala"): its best rated dish of that kind, as a card.
  const formWord = /\b(pizza|burger|biryani|momos?|dosa|cake|salad|noodles|ice cream|dessert|roll|sandwich|thali|curry|kebab)s?\b/.exec(t)?.[1];
  if (kitchen) {
    const menu = tools.kitchenMenu(kitchen.id).filter((d) => d.available && isSafe(d, tools.customer, tools.state) && !tools.avoided(d.id) && (!formWord || new RegExp(formWord.replace(/s$/, ""), "i").test(`${d.name} ${kindOf(d) ?? ""}`.replace(/_/g, " "))));
    if (!menu.length) return { reply: { text: `I can't find ${formWord ? `a ${formWord} that fits you` : "a dish that fits you"} at ${kitchen.name} right now.`, suggestions: ["Show others"] } };
    const top = [...menu].sort(better(leanOf(tools, menu)))[0]!;
    return cardTurn(ctx, top, `Best rated at ${kitchen.name}: the ${top.name}, ${ratedLine(top)} (sample data).`);
  }
  // Cold ("which pizza is best?"): the best rated that fit, leaning to the customer's diet, with their counts.
  if (formWord) {
    const p = parseRequest(formWord, tools.customer.tasteProfile.spiceLevel);
    const r = replyForRequest(ctx, { ...p, kind: "order", sortBy: "rating", people: undefined });
    const pairs = (r.options ?? []).map((c) => ({ c, d: dishOf(tools, c) })).filter((x): x is { c: OptionCard; d: Dish } => !!x.d);
    if (!pairs.length) return undefined;
    const lean = leanOf(tools, pairs.map((x) => x.d));
    const sorted = [...pairs].sort((a, b) => better(lean)(a.d, b.d)).slice(0, 3);
    for (const x of pairs) if (!sorted.includes(x)) tools.state.options.delete(x.c.optionId);
    const cards = sorted.map((x) => x.c);
    tools.state.lastOptionIds = cards.map((c) => c.optionId);
    const top = sorted[0]!;
    const rest = sorted.slice(1).map((x) => `the ${x.d.name} (${ratedLine(x.d)})`);
    const text = `Best rated: the ${top.d.name} at ${top.c.restaurant.name}, ${ratedLine(top.d)} (sample data).${rest.length ? ` Then ${rest.join(" and ")}.` : ""}`;
    return { reply: { ...r, text, spoken: `Top rated: the ${top.d.name} at ${top.c.restaurant.name}.`, options: cards, pick: top.c.optionId, runnerUps: cards.slice(1).map((c) => c.optionId), suggestions: ["Order it", "Compare the first two", "Show more"] }, own: true };
  }
  return undefined;
}

function cardTurn(ctx: Ctx23, d: Dish, line: string): Turn23 {
  const { tools } = ctx;
  try {
    tools.allowDish(d);
    const q = tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty: 1 }]).id);
    const card = tools.hydrateOption(q.id, d.name.slice(0, 60), "");
    tools.state.lastOptionIds = [card.optionId];
    return { reply: { text: line, options: [card], pick: card.optionId, runnerUps: [], suggestions: ["Order it", "Show others"] }, own: true };
  } catch {
    return { reply: { text: `${line} It isn't available to order right now.`, suggestions: ["Show others"] } };
  }
}

