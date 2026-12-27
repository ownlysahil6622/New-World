// Round 23 (decision 0017 §10): honest about what we can't promise. Owner: Liang.
// Diabetic, keto, high protein, low sodium, pregnancy, "healthy": one plain honesty line ("I don't have sugar
// data, so I can't vouch for diabetic-friendly"), then proxy filters from data we do have (the seed's keto,
// high_protein and light tags; no rice, breads or sweets by name; nothing fried). Never a claim.
// "Will it arrive by 8?": now + the ETA band from the agent's clock; "yes" only if the upper bound fits.
import type { AgentReply, Dish, OptionCard } from "@newworld/orders/types";
import { parseRequest, replyForRequest, type ParsedRequest } from "./rules.ts";
import { getThread } from "./thread.ts";
import { cardFor, isMainCourse, clock, current, dishOf, istParts, nameOf, norm, screen, spokenOf, type Ctx23, type Turn23 } from "./common23.ts";

export type Need = "diabetic" | "keto" | "protein" | "sodium" | "pregnant" | "healthy";

const NEEDS: Array<[Need, RegExp]> = [
  ["diabetic", /\b(?:diabet\w*|sugar patient|sugar free|sugarfree|no sugar|low sugar|low gi|blood sugar)\b/],
  ["keto", /\b(?:keto|low carbs?|no carbs?|lchf)\b/],
  ["protein", /\b(?:high ?protein|protein rich|protein packed|lots of protein|more protein|gym|post workout)\b/],
  ["sodium", /\b(?:low (?:sodium|salt)|less salt|no salt|bp|blood pressure|hypertension)\b/],
  ["pregnant", /\b(?:pregnan\w*|expecting a baby)\b/],
  ["healthy", /\b(?:healthy|healthier|nutritious|clean eating|diet food)\b/],
];

export function needsIn(raw: string): Need[] {
  const t = norm(raw);
  // "Is it healthy?" with a dish named is a dish question too; a "healthy" alone is a need for the request.
  return NEEDS.filter(([, re]) => re.test(t)).map(([n]) => n);
}

const LINES: Record<Need, string> = {
  diabetic: "I don't have sugar or carb data, so I can't vouch for diabetic-friendly (a doctor can advise)",
  keto: "I can't check carbs, so I go by the kitchen's own keto tag",
  protein: "I don't have protein numbers, so I go by the kitchen's high-protein tag",
  sodium: "I don't have salt data, so I can't vouch for low sodium",
  pregnant: "I can't advise on pregnancy, a doctor can, and I can't vouch for any dish for it",
  healthy: "I don't have nutrition data, so I can't vouch for healthy",
};

const RICE_SWEET = /\b(?:rice|biryani|pulao|pulav|khichdi|chawal|puttu|idli|idly|dosa|dosai|appam|uttapam|uthappam|upma|poha|pongal|sevai|idiyappam|thali|sadya|shawarma|frankie|kathi|tacos?|burrito|pita|khubz|subs?|hot ?dogs?|bao|buns?|naan|chapati|chapathi|phulka|thepla|wrap|roll|sandwich|momos?|dumplings?|ramen|ramyeon|udon|soba|laksa|kulcha|paratha|parotta|roti|bread|bun|burger|pizza|pasta|noodles|cake|sweet|halwa|kheer|jamun|ladoo|laddu|barfi|ice cream|kulfi|pastry|brownie|shake|dessert|meetha|jalebi|rasmalai|rasgulla)\b/i;
const FRIED = /\b(?:fried|fry|pakora|pakoda|bhaji|bhajji|samosa|vada|wada|crispy|tempura|chips|fries|puri|poori|bhatura|kachori|65|manchurian)\b/i;
const SALTY = /\b(?:pickle|achari|papad|soy|manchurian|chilli|schezwan|chips|fries|salted|namkeen)\b/i;
const GRILLED = /\b(?:grill\w*|tandoor\w*|tikka|kebab|kabab|seekh|roast\w*|steam\w*|boiled|bake\w*)\b/i;

/** The request with proxy filters for the needs, from the customer's own words (food, budget, diet). */
function proxied(ctx: Ctx23, raw: string, needs: Need[]): ParsedRequest {
  const { tools } = ctx;
  const t = raw.replace(/\b(?:she|he|they|i|my \w+) (?:is|am|are) (?:diabetic|pregnant|on keto)\b/gi, " ").replace(/\bfor my (?:mom|mother|dad|father|wife|husband|parents?|grand\w+)\b/gi, " ");
  const p = parseRequest(t, tools.customer.tasteProfile.spiceLevel);
  const keywords = p.keywords.filter((k) => !/^(?:diabetic|diabetes|sugar|keto|protein|high_protein|high protein|sodium|salt|healthy|pregnant|pregnancy|low|carb|carbs)$/.test(k));
  const tags = new Set(p.needTags ?? []);
  if (needs.includes("keto")) tags.add("keto");
  if (needs.includes("protein")) tags.add("high_protein");
  const req: ParsedRequest = { ...p, kind: "order", keywords, clarify: undefined, ...(tags.size ? { needTags: [...tags] } : {}) };
  // Round 24 (0019 #3): asks add up. "Which one has more protein?" over burgers is about burgers: with no food said,
  // the thread's food stays (its words, kind and attributes); only a new food replaces it.
  const base = getThread(tools)?.request ?? (tools.state.lastRequest as ParsedRequest | undefined);
  if (!keywords.length && !p.dishForms?.length && !p.kindAsk && !p.meal && base?.kind === "order" && (base.keywords.length || base.dishForms?.length || base.kindAsk) && (/\b(?:which|these|those|them|one|ones|it|more|higher|most|better|healthier|lighter)\b/i.test(raw) || raw.trim().split(/\s+/).length <= 3) && !/\b(?:something|anything|else|different|other)\b/i.test(raw)) {
    const r = base;
    Object.assign(req, { keywords: r.keywords, ...(r.dishForms ? { dishForms: r.dishForms } : {}), ...(r.kindAsk ? { kindAsk: r.kindAsk } : {}), ...(r.attrs ? { attrs: r.attrs } : {}), ...(r.people ? { people: r.people } : {}) });
  }
  if (needs.some((n) => n === "diabetic" || n === "sodium" || n === "pregnant" || n === "healthy")) req.light = true;
  return req;
}

/** Keeps only cards that pass the proxy honestly: no rice/bread/sweets for diabetic, nothing fried, nothing salty for sodium. */
function passes(d: Dish, needs: Need[]): boolean {
  const text = `${d.name} ${d.description}`;
  // Rice and bread by course too (puttu, appam are rice; the name alone missed them: round 23 review).
  if (needs.includes("diabetic") && (RICE_SWEET.test(d.name) || RICE_SWEET.test(d.description ?? "") || /\b(?:sugar|jaggery|gur|syrup|honey|maida|flour)\b/i.test(`${d.name} ${d.description ?? ""}`) || d.course === "dessert" || d.course === "rice" || d.course === "bread" || d.tags.includes("sweet"))) return false;
  if (needs.some((n) => n === "diabetic" || n === "healthy" || n === "sodium" || n === "pregnant") && FRIED.test(d.name)) return false;
  if (needs.includes("sodium") && SALTY.test(text)) return false;
  if (needs.includes("keto") && !d.tags.includes("keto")) return false;
  if (needs.includes("protein") && !d.tags.includes("high_protein")) return false;
  return true;
}

/**
 * Round 27: every line on the card passes, not only its main dish. With 100,000 more dishes a grilled tikka came
 * with "2 × Tandoori Roti" added for the meal, under "no rice, breads or sweets".
 */
function cardPasses(tools: Ctx23["tools"], c: OptionCard, needs: Need[]): boolean {
  if (!dishOf(tools, c)) return false;
  return c.dishes.every((l) => {
    const d = tools.dish(l.dishId);
    return !!d && passes(d, needs);
  });
}

/** What the cards really have in common, said plainly ("grilled, with no rice or sweets"). */
function proxyLine(tools: Ctx23["tools"], cards: OptionCard[], needs: Need[]): string {
  const ds = cards.map((c) => dishOf(tools, c)).filter((d): d is Dish => !!d);
  if (!ds.length) return "";
  const adj: string[] = [];
  const without: string[] = [];
  if (needs.includes("keto") && ds.every((d) => d.tags.includes("keto"))) adj.push("tagged keto by the kitchen");
  if (needs.includes("protein") && ds.every((d) => d.tags.includes("high_protein"))) adj.push("tagged high-protein by the kitchen");
  if (ds.every((d) => GRILLED.test(d.name))) adj.push("grilled or roasted");
  else if (ds.every((d) => !FRIED.test(d.name)) && needs.some((n) => n !== "keto" && n !== "protein")) without.push("nothing fried");
  if (needs.includes("diabetic") && ds.every((d) => !RICE_SWEET.test(d.name) && !RICE_SWEET.test(d.description ?? "") && d.course !== "dessert" && d.course !== "rice" && d.course !== "bread")) without.push("no rice, breads or sweets");
  if (needs.includes("sodium") && ds.every((d) => !SALTY.test(`${d.name} ${d.description}`))) without.push("nothing pickled or in soy sauce");
  const w = without.join(" and ");
  if (adj.length) return `these are ${adj.join(" and ")}${w ? `, with ${w}` : ""}`;
  return w ? `these have ${w}` : "";
}

const SHORT: Record<Need, string> = {
  diabetic: "I can't vouch for diabetic-friendly",
  keto: "I go by the kitchen's keto tag",
  protein: "I go by the kitchen's high-protein tag",
  sodium: "I can't vouch for low sodium",
  pregnant: "A doctor can advise on pregnancy",
  healthy: "I have no nutrition data",
};

export function honestReply(ctx: Ctx23, raw: string, needs: Need[]): Turn23 | undefined {
  const { tools } = ctx;
  const t = norm(raw);
  const lead = LINES[needs[0]!];
  // A question about the dish on screen ("is it diabetic friendly?"): the honesty line and the facts we have.
  const aboutDish = /^ (?:is|are|will|would|can|could|does) (?:it|this|that|these|the \w+(?: \w+)?)\b/.test(t) && !/\b(?:something|anything|suggest|recommend|show|want|need|get me|order)\b/.test(t);
  const card = aboutDish ? current(ctx) : undefined;
  if (aboutDish && card) {
    const d = dishOf(tools, card);
    if (!d) return undefined;
    const has: string[] = [];
    if (d.tags.includes("keto")) has.push("the kitchen tags it keto");
    if (d.tags.includes("high_protein")) has.push("the kitchen tags it high-protein");
    if (d.tags.includes("light")) has.push("it's on the light side");
    if (FRIED.test(d.name)) has.push("it's fried");
    if (d.course === "dessert" || /\b(?:cake|sweet|halwa|kheer|jamun|ladoo|barfi|ice cream|kulfi|pastry|brownie|jalebi|rasmalai)\b/i.test(d.name)) has.push("it's a sweet");
    else if (/\b(?:rice|biryani|pulao|pulav|khichdi)\b/i.test(d.name)) has.push("it's a rice dish");
    else if (RICE_SWEET.test(d.name)) has.push("it's bread-based");
    if (GRILLED.test(d.name)) has.push("it's grilled or roasted");
    const facts = has.length ? `What I know about the ${d.name}: ${has.join(", ")}.` : `The menu doesn't say more about the ${d.name}.`;
    return { reply: { text: `${lead}. ${facts}`, spoken: `${SHORT[needs[0]!]}.`, highlight: card.optionId, suggestions: ["Something light", "Show more"] }, keep: true };
  }
  // "Is biryani good for diabetes?" with nothing on screen: the honesty line and what that dish is, no cards.
  const qm = /^ (?:is|are) (.+?) (?:good|ok|okay|fine|safe|bad|healthy|allowed) (?:for|in|during|with|if)\b/.exec(t);
  if (qm && !card) {
    const what = qm[1]!.replace(/^(?:a|an|the|eating) /, "").trim();
    const kind = /\b(?:rice|biryani|pulao|khichdi)\b/.test(what) ? `${cap1(what)} is a rice dish.` : RICE_SWEET.test(what) ? `${cap1(what)} is a bread or sweet dish.` : FRIED.test(what) ? `${cap1(what)} is fried.` : "";
    return { reply: { text: `${lead}.${kind ? ` ${kind}` : ""} Want lighter picks, grilled with no rice or sweets?`, spoken: `${SHORT[needs[0]!]}.`, suggestions: ["Something light", "Grilled"] } };
  }
  // Any other question about a food ("is paneer healthy?"): the glossary's own answer (it is honest already).
  if (/^ (?:is|are|does|do|how) /.test(t) && !card && !/\b(?:something|anything|suggest|recommend|show|order)\b/.test(t)) return undefined;
  if (needs.length === 1 && needs[0] === "pregnant" && !/\b(?:something|anything|food|eat|dinner|lunch|suggest|recommend|order)\b/.test(t)) return undefined;
  const req = proxied(ctx, raw, needs);
  const lead2 = (r: AgentReply): AgentReply => {
    const line = proxyLine(tools, r.options ?? [], needs);
    const body = r.text.replace(/\s*These are (?:nothing|not) fried\.|\s*Why light: [^.]*\.|\s*It's (?:nothing|not) fried\.|^\s*No(?:thing)? fried, then\.\s*/g, "");
    return { ...r, text: `${lead}${line ? `; ${line}` : ""}. ${body}`.replace(/\s+/g, " ").trim(), ...(r.spoken ? { spoken: `${SHORT[needs[0]!]}. ${r.spoken}` } : {}) };
  };
  // Round 24 (0019 #2, #3): "which one has more protein?" over the cards on screen: the one the kitchen tags for it,
  // said with the honesty line; none tagged: the same food, tagged, as new cards (never a different food).
  const scr = screen(tools);
  if (/\bwhich\b/.test(t) && scr.length && !needs.some((n) => n === "pregnant")) {
    const fit = scr.filter((c) => {
      const d = dishOf(tools, c);
      return !!d && passes(d, needs) && (!needs.includes("healthy") || !FRIED.test(d.name));
    });
    if (fit.length) {
      const c = fit[0]!;
      const why = needs.includes("protein") ? "the kitchen tags it high-protein" : needs.includes("keto") ? "the kitchen tags it keto" : "it's not fried";
      return { reply: { text: `${lead}. Of these, the ${nameOf(tools, c)} at ${c.restaurant.name}: ${why}.`, spoken: `${SHORT[needs[0]!]}. The ${nameOf(tools, c)}.`, highlight: c.optionId, suggestions: ["Order it", "Show more"] }, keep: true };
    }
    if (req.keywords.length || req.dishForms?.length || req.kindAsk) {
      const r = replyForRequest(ctx, req);
      if (r.options?.length) return { reply: r, lead: (x) => lead2({ ...x, text: `None of those is tagged for it. ${x.text}` }) };
    }
  }
  // Keto or high protein with a food, meal or table said ("dinner for 3 high protein"): the planner's own tag
  // filter runs on the normal path (every engine); we only say the honesty line before it.
  if (needs.every((n) => n === "keto" || n === "protein") && (req.keywords.length || req.meal || req.people || req.dishForms?.length || req.kindAsk)) return { rewrite: raw, lead: lead2 };
  let reply = replyForRequest(ctx, req);
  let cards = (reply.options ?? []).filter((c) => cardPasses(tools, c, needs));
  // The filter left little: relax the light flag once (the tags and the honest checks stay).
  if (!cards.length && req.light) {
    for (const o of reply.options ?? []) tools.state.options.delete(o.optionId);
    reply = replyForRequest(ctx, { ...req, light: undefined, excludeKeywords: [...new Set([...(req.excludeKeywords ?? []), "fried"])] });
    cards = (reply.options ?? []).filter((c) => cardPasses(tools, c, needs));
  }
  for (const o of reply.options ?? []) if (!cards.includes(o)) tools.state.options.delete(o.optionId);
  // Tags the planner did not reach (no food named): the kitchens' own tagged dishes, one per kitchen.
  if (!cards.length && req.needTags?.length) {
    const hits = tools.searchMenu({ tags: req.needTags, limit: 30, maxPerRestaurant: 1 }).filter((h) => isMainCourse(h.dish) && passes(h.dish, needs) && !tools.avoided(h.dish.id));
    hits.sort((a, b) => (b.dish.rating ?? 0) - (a.dish.rating ?? 0));
    for (const h of hits) {
      if (cards.length >= 3) break;
      const c = cardFor(tools, h.dish.restaurantId, [{ dishId: h.dish.id, qty: 1 }], h.dish.name);
      if (c) cards.push(c);
    }
    if (cards.length) reply = { text: `Here ${cards.length === 1 ? "is one" : `are ${cards.length}`} from different kitchens.`, options: cards };
  }
  if (!cards.length) return { reply: { text: `${lead}, and nothing near you passes the checks I can make right now. Want something light instead?`, suggestions: ["Something light", "Grilled", "Salad"] } };
  tools.state.lastOptionIds = cards.map((c) => c.optionId);
  const shown: AgentReply = { ...reply, options: cards };
  return {
    reply: shown,
    lead: lead2,
  };
}

// ---------------------------------------------------------------------------
// "Will it arrive by 8?" / "How long will it take?"
// ---------------------------------------------------------------------------

export interface ByAsk {
  h: number;
  m: number;
}

export function arriveByAsk(raw: string): ByAsk | undefined {
  const t = norm(raw);
  const m = /\b(?:arrive|reach|come|be here|get here|deliver(?:ed)?|be delivered|make it|land)\b.*\b(?:by|before|within) (\d{1,2})(?::(\d{2}))? ?(am|pm|o clock)?\b|^ (?:by|before) (\d{1,2})(?::(\d{2}))? ?(am|pm)? $/.exec(t);
  if (!m) return undefined;
  const h = Number(m[1] ?? m[4]);
  const mm = Number(m[2] ?? m[5] ?? 0);
  const ap = m[3] ?? m[6];
  if (!(h >= 0 && h <= 23 && mm < 60)) return undefined;
  return { h: ap === "pm" && h < 12 ? h + 12 : ap === "am" && h === 12 ? 0 : h, m: mm, ...(ap === "am" || ap === "pm" || h > 12 ? { fixed: true } : {}) } as ByAsk;
}

export function howLongAsk(raw: string): boolean {
  const t = norm(raw);
  return /^ (?:how long|how much time|when will (?:it|this|that|the food|my food) (?:come|arrive|reach|be here)|what s the eta|whats the eta|eta|kitni der|kitna time)\b/.test(t) && !/\b(?:cook|make|prepare|recipe)\b/.test(t);
}

/** Minutes from now until the asked time (next occurrence; "8" in the evening is 8 pm). */
function minutesUntil(now: Date, by: ByAsk & { fixed?: boolean }): number {
  const p = istParts(now);
  const nowMin = p.h * 60 + p.m;
  const cands = by.fixed ? [by.h * 60 + by.m] : [by.h * 60 + by.m, (by.h + 12) * 60 + by.m];
  const diffs = cands.map((c) => (c - nowMin + 1440) % 1440).filter((d) => d <= 12 * 60);
  return diffs.length ? Math.min(...diffs) : (cands[0]! - nowMin + 1440) % 1440;
}

function plus(now: Date, min: number): Date {
  return new Date(now.getTime() + min * 60_000);
}

export function arriveByReply(ctx: Ctx23, raw: string, by: ByAsk): Turn23 {
  const { tools } = ctx;
  const now = ctx.now;
  const left = minutesUntil(now, by);
  const target = plus(now, left);
  const tw = clock(target);
  const nowW = clock(now);
  // A food named with the time is a new ask: the card on screen is not what they mean.
  const card = ownRequest(ctx, raw) ? undefined : current(ctx);
  const scr = screen(tools);
  if (card) {
    const lo = clock(plus(now, card.eta.minMinutes));
    const hi = clock(plus(now, card.eta.maxMinutes));
    const name = nameOf(tools, card);
    if (card.eta.maxMinutes <= left) return { reply: { text: `Yes. It's ${nowW} now and the ${name} takes ${card.eta.minMinutes}–${card.eta.maxMinutes} min, so it should reach you between ${lo} and ${hi}, before ${tw}.`, spoken: `Yes, it should reach you by ${hi}.`, highlight: card.optionId, suggestions: ["Order it", "Show more"] }, keep: true };
    const fit = scr.filter((c) => c.eta.maxMinutes <= left).sort((a, b) => a.eta.maxMinutes - b.eta.maxMinutes)[0];
    const head = `Not for sure. It's ${nowW} now and the ${name} takes ${card.eta.minMinutes}–${card.eta.maxMinutes} min, so it could be as late as ${hi}.`;
    if (fit) return { reply: { text: `${head} The ${nameOf(tools, fit)} at ${fit.restaurant.name} fits: ${fit.eta.minMinutes}–${fit.eta.maxMinutes} min, by ${clock(plus(now, fit.eta.maxMinutes))}.`, spoken: `Maybe not by ${tw}. The ${nameOf(tools, fit)} would make it.`, highlight: fit.optionId, suggestions: ["Order that one", "Show more"] }, keep: true };
    return findFitting(ctx, left, `${head} Here's the quickest that makes ${tw}:`, tw, raw);
  }
  return findFitting(ctx, left, `It's ${nowW} now, so it needs to arrive within ${left} min. These make ${tw}:`, tw, raw);
}

/** The food said with the time ("veg thali for 2" in "veg thali for 2 delivered before 9"), or undefined. */
function ownRequest(ctx: Ctx23, raw: string): ParsedRequest | undefined {
  const said = raw.replace(/\b(?:arrive|reach|come|be here|get here|deliver(?:ed)?|be delivered|make it|land)\b.*$/i, " ").replace(/\b(?:by|before|within) \d{1,2}(?::\d{2})? ?(?:am|pm|o ?clock)?\b.*$/i, " ").replace(/\b(?:will|can|could|would|is|it|this|that|the|food|order|my|so|ok|okay)\b/gi, " ").trim();
  if (!said) return undefined;
  const own = parseRequest(said, ctx.tools.customer.tasteProfile.spiceLevel);
  return own.kind === "order" && (own.keywords.length > 0 || !!own.diet || !!own.people || !!own.dishForms?.length) ? own : undefined;
}

function findFitting(ctx: Ctx23, left: number, head: string, tw: string, raw = ""): Turn23 {
  const { tools } = ctx;
  if (left < 15) return { reply: { text: `It's ${clock(ctx.now)} now: nothing can reach you by ${tw}. Want the quickest anyway?`, suggestions: ["Quickest", "Something light"] } };
  const th = getThread(tools);
  // Round 23 review: a food said with the time ("veg thali for 2 delivered before 9") is the request; the
  // time is a filter on it. Before, the food, the diet and the table were dropped for the thread's (or none).
  const own = ownRequest(ctx, raw);
  const base: ParsedRequest = own ? { ...own } : th && th.request.kind === "order" ? { ...th.request } : { kind: "order", keywords: [], allergens: [] };
  const reply = replyForRequest(ctx, { ...base, kind: "order", maxEtaMin: left, fastest: true, cheaper: false, different: false });
  const cards = (reply.options ?? []).filter((c) => c.eta.maxMinutes <= left);
  for (const o of reply.options ?? []) if (!cards.includes(o)) tools.state.options.delete(o.optionId);
  if (!cards.length) return { reply: { text: `${head.replace(/ These make .*| Here's the quickest .*/, "")} Nothing that fits you can arrive by ${tw}, sorry.`, suggestions: ["Quickest", "Something light"] } };
  tools.state.lastOptionIds = cards.map((c) => c.optionId);
  const first = cards[0]!;
  const text = `${head.replace(/:$/, ".")} Here in ${first.eta.minMinutes}–${first.eta.maxMinutes} min: the ${nameOf(tools, first)} at ${first.restaurant.name}, by ${clock(new Date(ctx.now.getTime() + first.eta.maxMinutes * 60_000))}.`;
  return { reply: { ...reply, options: cards, text, spoken: spokenOf(`The ${nameOf(tools, first)} can reach you by ${tw}.`), suggestions: ["Order it", "Something else"], pick: first.optionId, runnerUps: cards.slice(1).map((c) => c.optionId) }, own: true };
}

export function howLongReply(ctx: Ctx23): Turn23 | undefined {
  if (current(ctx)) return undefined; // the existing dish answer covers it
  return { reply: { text: "It depends on the kitchen: tell me what you'd like and I'll give you its delivery time.", suggestions: ["Something quick", "Biryani", "Surprise me"] } };
}

function cap1(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
