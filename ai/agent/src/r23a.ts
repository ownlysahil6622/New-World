// Round 23, part A (decision 0017 #1, #2, #3, #8, #9). Owner: Liang.
// One conversation state, read on every turn: the cards on screen (by position), the group, the budget, the kind,
// refusals, the cart. A turn is read against that state first; when it can't be understood, one short question
// with options from the state, never an unrelated confident pick. Runs in code, ₹0, before the round 20 dispatcher.
//   - Pointing words ("the third one", "that first spicy one") always mean the cards on screen.
//   - Refusals by position ("I don't want the first one", "not that either") and "none of these" remove what they name.
//   - Questions about the card on screen: per person, pieces, what is in it.
//   - "X and Y together", "from the same place": one kitchen that has both.
//   - "biryani or pizza? I can't decide": one card of each and a tie-break line.
//   - "make it 2 plates", "actually make it 2": that many of the dish, nothing else changed.
//   - Free-text feedback ("too oily") is a session signal and an acknowledgement.
// after23a() is the safety net on every text turn: no unrelated pick, no "Still on…" on a real turn, no dead end.
import type { AgentReply, Dish, OptionCard } from "@newworld/orders/types";
import { effectiveDiet, isSafe, perPersonPaise, rupees, type GuardedTools } from "./guard.ts";
import { headlineFor, languageContext, parseRequest, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { readKinds } from "./kinds.ts";
import { DISH_FORMS } from "./language/lexicon.ts";
import { talk } from "./page.ts";
import { r20 } from "./r20.ts";
import { rejectedIdsFor } from "./r22.ts";
import { annotateWhy } from "./why.ts";
import { editReply } from "./edit.ts";
import { plainError } from "./r23b.ts";

const SIDE = ["bread", "drink", "side"];

interface R23aState {
  /** The last "X and Y" ask, for "from the same place" next turn. */
  pair?: { a: string; b: string; turn: number };
  /** Free-text feedback said in this chat ("oily", "spicy"). */
  feel?: string[];
}

export function r23a(state: GuardedTools["state"]): R23aState {
  const s = state as unknown as { r23a?: R23aState };
  return (s.r23a ??= {});
}

export interface Turn23a {
  reply?: AgentReply;
  /** The words to run instead (a completed ask). */
  rewrite?: string;
  /** A card refused by position: the index turns it into a dismiss (the hero's Not this when it is the hero). */
  dismiss?: { optionId: string; name: string; turnedDown: string[] };
  /** The reply is final: no reshaping into hero + runner-ups, no list tone. */
  own?: boolean;
  /** Said before whatever the normal path answers. */
  prefix?: string;
}

function words(raw: string): string {
  return raw.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9₹ ]+/g, " ").replace(/\s+/g, " ").trim();
}

function mainDish(tools: GuardedTools, card: OptionCard): Dish | undefined {
  const ds = card.dishes.map((d) => tools.dish(d.dishId)).filter((d): d is Dish => !!d);
  return ds.find((d) => !SIDE.includes(d.course)) ?? ds[0];
}

function nameOf(tools: GuardedTools, card: OptionCard): string {
  return mainDish(tools, card)?.name ?? card.headline;
}

/** Every dish on the card, with counts: "2 × Veg Dum Biryani + 4 × Butter Naan". */
function cardWords(card: OptionCard): string {
  return card.dishes.map((d) => `${d.qty > 1 ? `${d.qty} × ` : ""}${d.name}`).join(" + ");
}

function heads(req: ParsedRequest | undefined): number {
  if (!req) return 1;
  return Math.max(req.people ?? 1, (req.parts ?? []).reduce((n, p) => n + p.count, 0), 1);
}

const ORD: Array<[RegExp, number]> = [
  [/\b(?:first|1st|top)\b/, 0],
  [/\b(?:second|2nd)\b/, 1],
  [/\b(?:third|3rd)\b/, 2],
  [/\b(?:fourth|4th)\b/, 3],
  [/\b(?:fifth|5th)\b/, 4],
  [/\b(?:last|bottom)\b/, -1],
];

/** "the third one", "that first spicy one", "the 2nd burger": the position said, or undefined. */
function positionIn(t: string): number | undefined {
  for (const [re, i] of ORD) {
    const m = re.exec(t);
    if (!m) continue;
    const after = t.slice(m.index + m[0].length);
    // A position needs a pointer after it ("one", "card", "option", a dish word) or a "the/that" before it.
    const before = t.slice(0, m.index);
    if (/^(?: [a-z]+){0,2} (?:one|ones|card|option|dish|pick|item|wala|wali)\b/.test(after) || /\b(?:the|that|this)\s*$/.test(before) || [...DISH_FORMS].some((f) => after.startsWith(` ${f}`))) {
      if (/\bfirst time\b|\bat first\b|\bfirst of all\b/.test(t)) return undefined;
      return i;
    }
  }
  return undefined;
}

/** "spicy", "veg", "cheap": a word that narrows which cards the position counts among. */
function adjectiveFilter(tools: GuardedTools, t: string): ((c: OptionCard) => boolean) | undefined {
  const m = (c: OptionCard) => mainDish(tools, c);
  if (/\bspicy|hot\b|teekh/.test(t)) return (c) => (m(c)?.spiceLevel ?? 0) >= 3;
  if (/\bmild\b/.test(t)) return (c) => (m(c)?.spiceLevel ?? 0) <= 1;
  if (/\bnon ?veg\b/.test(t)) return (c) => m(c)?.diet === "non_veg";
  if (/\bveg\b/.test(t)) return (c) => m(c)?.diet === "veg";
  return undefined;
}

function at<T>(xs: T[], i: number): T | undefined {
  return i < 0 ? xs[xs.length + i] : xs[i];
}

function ordWord(i: number, n: number): string {
  if (i === -1 || i === n - 1) return n > 1 && i === -1 ? "last" : ["first", "second", "third", "fourth", "fifth"][i] ?? "last";
  return ["first", "second", "third", "fourth", "fifth"][i] ?? "last";
}

/** Facts that tell two cards apart, from their quotes only. */
function contrast(tools: GuardedTools, a: OptionCard, b: OptionCard, ask: "cheaper" | "dearer" | "faster" | "spicier" | "milder" | undefined): string {
  const an = nameOf(tools, a);
  const bn = nameOf(tools, b);
  const ta = a.bill.grandTotalPaise;
  const tb = b.bill.grandTotalPaise;
  const parts: string[] = [];
  if (ask === "cheaper" || ask === "dearer" || !ask) {
    const cheaper = ta < tb;
    if (ask === "cheaper" && !cheaper) return `It isn't cheaper: the ${an} is ${rupees(ta)} all in and the ${bn} ${rupees(tb)}.`;
    if (ask === "dearer" && cheaper) return `It isn't dearer: the ${an} is ${rupees(ta)} all in and the ${bn} ${rupees(tb)}.`;
    parts.push(`The ${an} is ${rupees(ta)} all in, ${rupees(Math.abs(ta - tb))} ${cheaper ? "less" : "more"} than the ${bn} (${rupees(tb)})`);
    const di = a.bill.itemTotalPaise - b.bill.itemTotalPaise;
    const df = a.bill.deliveryFeePaise + a.bill.packagingFeePaise - (b.bill.deliveryFeePaise + b.bill.packagingFeePaise);
    if (Math.abs(di) >= Math.abs(df)) parts.push(`most of that is the dish itself (${rupees(a.bill.itemTotalPaise)} vs ${rupees(b.bill.itemTotalPaise)})`);
    else parts.push(`most of that is delivery and packing (${rupees(a.bill.deliveryFeePaise + a.bill.packagingFeePaise)} vs ${rupees(b.bill.deliveryFeePaise + b.bill.packagingFeePaise)})`);
    const da = mainDish(tools, a);
    const db = mainDish(tools, b);
    if (da && db && da.serves !== db.serves) parts.push(`it serves ${da.serves}, the other ${db.serves}`);
    if (a.restaurant.id === b.restaurant.id) parts.push("same kitchen");
    return `${parts.join("; ")}.`;
  }
  if (ask === "faster") {
    const fa = a.eta.maxMinutes;
    const fb = b.eta.maxMinutes;
    if (fa >= fb) return `It isn't faster: the ${an} is up to ${fa} min and the ${bn} up to ${fb} min.`;
    return `The ${an} arrives in up to ${fa} min, ${fb - fa} min sooner than the ${bn}.`;
  }
  const sa = mainDish(tools, a)?.spiceLevel ?? 0;
  const sb = mainDish(tools, b)?.spiceLevel ?? 0;
  const W = ["not spicy", "mild", "medium", "hot", "very hot"];
  if (ask === "spicier" && sa <= sb) return `It isn't spicier: the ${an} is ${W[sa]} and the ${bn} ${W[sb]}.`;
  if (ask === "milder" && sa >= sb) return `It isn't milder: the ${an} is ${W[sa]} and the ${bn} ${W[sb]}.`;
  return `The ${an} is ${W[sa]}; the ${bn} is ${W[sb]}.`;
}

function cardLine(tools: GuardedTools, c: OptionCard): string {
  const d = mainDish(tools, c);
  const r = c.reasons?.[0];
  return `the ${d?.name ?? c.headline} from ${c.restaurant.name}, ${rupees(c.bill.grandTotalPaise)} all in, up to ${c.eta.maxMinutes} min${r ? ` (${r.claim.toLowerCase()}: ${r.evidence})` : ""}`;
}

// ---------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------

const REFUSE_POS = /^(?:no+ |nah |nope |ok |okay |actually |hmm+ )*(?:i )?(?:dont|do not|didnt) (?:want|like|need|fancy)(?: to (?:have|eat|order|get))? (?:the |that )?|^(?:no+ |nah )?not (?:the |that )?|^(?:please )?(?:remove|skip|drop|hide|lose) (?:the |that )?/;

function positionTurn(ctx: PlanContext, raw: string, screen: OptionCard[]): Turn23a | undefined {
  const { tools } = ctx;
  const t = words(raw.replace(/\bdon[’']?t\b/gi, "dont"));
  const pos = positionIn(t);
  if (pos === undefined || !screen.length) return undefined;
  const recall = /\b(?:again|what was|which was|remind me)\b/.test(t);
  const filter = recall ? adjectiveFilter(tools, t.replace(/\b(?:first|second|third|last|1st|2nd|3rd)\b/g, "")) : undefined;
  const pool = filter ? screen.filter(filter) : screen;
  const card = at(pool, pos);
  const head = t.split(/\b(?:and|but|show|instead|give|recommend|suggest)\b/)[0]!.trim();
  // A refusal by position: that card comes off and stays off (Sahil's rule), by name too.
  if (REFUSE_POS.test(head) && !/\bwhy\b/.test(t)) {
    if (!card) return { reply: { text: `There ${screen.length === 1 ? "is only one card" : `are ${screen.length} cards`} on screen. Which one don't you want?`, suggestions: screen.slice(0, 3).map((_, i) => `Not the ${ordWord(i, screen.length)} one`) } };
    const name = nameOf(tools, card);
    return { dismiss: { optionId: card.optionId, name, turnedDown: rejectedIdsFor(tools, name, screen, card) } };
  }
  const ask = /\bcheaper|less expensive|cheap\b|sasta/.test(t) ? "cheaper" : /\b(?:dearer|costlier|more expensive|pricier|expensive)\b/.test(t) ? "dearer" : /\b(?:faster|quicker|sooner)\b/.test(t) ? "faster" : /\bspicier|hotter\b/.test(t) ? "spicier" : /\bmilder\b/.test(t) ? "milder" : undefined;
  const isWhy = /\bwhy\b/.test(t);
  if (!recall && !isWhy && !(ask && /\?|\b(?:is|why|how come)\b/.test(raw.toLowerCase())) && !/\b(?:tell me about|remind me)\b/.test(t)) return undefined;
  if (!card) {
    const what = filter ? `${pool.length ? `only ${pool.length}` : "no"} card${pool.length === 1 ? "" : "s"} like that` : `${screen.length} card${screen.length === 1 ? "" : "s"}`;
    return { reply: { text: `There ${pool.length === 1 && filter ? "is" : "are"} ${what} on screen. Which one do you mean?`, suggestions: screen.slice(0, 3).map((c) => nameOf(tools, c)) } };
  }
  const name = nameOf(tools, card);
  const hero = screen[0]!;
  const other = card.optionId === hero.optionId ? screen[1] : hero;
  // "why not the first one?": the case for that card, and the bill a yes away.
  if (/\bwhy not\b/.test(t)) {
    r20(tools.state).billOffer = { optionId: card.optionId, turn: talk(tools.state).turns ?? 0 };
    const why = card.reasons?.length ? card.reasons.slice(0, 2).map((r) => `${r.claim.toLowerCase()} (${r.evidence})`).join(", ") : `${rupees(card.bill.grandTotalPaise)} all in, up to ${card.eta.maxMinutes} min`;
    const vs = other && card.optionId !== hero.optionId ? ` I put the ${nameOf(tools, hero)} first: ${hero.reasons?.[0] ? `${hero.reasons[0].claim.toLowerCase()} (${hero.reasons[0].evidence})` : "it fit your ask best"}.` : "";
    return { reply: { text: `No reason not to: the ${name} is ${why}.${vs} Would you like to order it, or shall I suggest something else?`, highlight: card.optionId, suggestions: ["Order this", "Something else"] } };
  }
  if (ask && other) return { reply: { text: contrast(tools, card, other, ask), highlight: card.optionId, suggestions: ["Order that one", "Why this?", "Show more"] } };
  // "what was that first spicy one again?", "tell me about the second one": that card, named. Anything else
  // ("the second one", "is the first one spicy?") is a pick or a dish question for the paths that already read it.
  if (!/\b(?:again|what was|which was|remind me|tell me about|what is the|whats the|which is the|what s the)\b/.test(t)) return undefined;
  return { reply: { text: `The ${ordWord(pos, pool.length)}${filter ? " one like that" : " one"} is ${cardLine(tools, card)}.`, highlight: card.optionId, suggestions: ["Order that one", "Why this?", "Show more"] } };
}

// ---------------------------------------------------------------------------
// Questions about the card on screen
// ---------------------------------------------------------------------------

function focusCard(tools: GuardedTools, screen: OptionCard[], focusId?: string): OptionCard | undefined {
  const st = tools.state;
  const hl = talk(st).highlight;
  return screen.find((c) => c.optionId === focusId) ?? screen.find((c) => c.optionId === hl) ?? screen[0];
}

function cardQuestion(ctx: PlanContext, raw: string, screen: OptionCard[], focusId?: string): Turn23a | undefined {
  const { tools } = ctx;
  const t = words(raw);
  if (!screen.length) return undefined;
  const card = focusCard(tools, screen, focusId);
  if (!card) return undefined;
  const d = mainDish(tools, card);
  if (!d) return undefined;
  const chips = ["Order this", "Why this?", "Show more"];
  // Per person: the card's own quote, divided by the table.
  if (/\bper (?:person|head|plate|pax)\b|\beach (?:person|of us)\b|\bhar (?:ek|aadmi|banda)\b|\bek (?:ka|aadmi ka)\b|\ba head\b|\bcome to (?:each|per)\b/.test(t)) {
    const n = Math.max(card.group?.size ?? 0, heads(tools.state.lastRequest as ParsedRequest | undefined));
    const total = card.bill.grandTotalPaise;
    if (n <= 1) return { reply: { text: `It's for one: ${rupees(total)} all in for ${cardWords(card)}.`, highlight: card.optionId, suggestions: chips } };
    // Steve (round 23, decision a): "about ₹N each", N = the quote's grand total ÷ people, rounded. The one per-person figure.
    return { reply: { text: `${cardWords(card)} is ${rupees(total)} all in for ${n}: about ${rupees(perPersonPaise(total, n))} each.`, highlight: card.optionId, suggestions: chips } };
  }
  // Pieces and portion: the menu's own words, never a guess.
  if (/\b(?:how many|kitne|kitni|kitna) (?:pieces?|pcs|pc|nos|piece)\b|\bpieces?\b.*\?|\bportion size\b|\bhow much (?:do i get|food|is (?:in )?(?:it|one|a plate))\b|\bkitna milega\b|\bquantity\b/.test(t) && !/\b(?:quantity|qty)\s*(?:to\s*)?\d{1,2}\b|\b\d{1,2}\s*(?:quantity|qty)\b|\b(?:quantity|qty)\b.*\b(?:kar do|karo|kardo|make|change|set|badha|bana)\b/.test(t)) {
    const pcs = d.name.match(/\((\d+)\s*(?:pcs|pieces|nos|pc)?\)/i)?.[1] ?? d.name.match(/\b(\d+)\s*(?:pcs|pieces)\b/i)?.[1] ?? (/,\s*(two|three|four|six|eight)\b/i.exec(d.name)?.[1]);
    const portion = d.portion ? ` The menu says: ${d.portion}.` : "";
    const qty = card.dishes.find((x) => x.dishId === d.id)?.qty ?? 1;
    if (pcs) return { reply: { text: `The ${d.name} from ${card.restaurant.name} comes as ${pcs} piece${pcs === "1" ? "" : "s"}${qty > 1 ? ` an order, and the card has ${qty}` : ""}.${portion}`, highlight: card.optionId, suggestions: ["Make it 2", ...chips.slice(0, 2)] } };
    return { reply: { text: `The menu doesn't give a piece count for the ${d.name}; it says it serves ${d.serves}.${portion}`, highlight: card.optionId, suggestions: chips } };
  }
  // What is in it: the menu's description, and the allergens it lists.
  if (/\bwhat(?:s| is| are)? in (?:the |it|this|that|there)\b|\bingredients?\b|\bmade (?:of|with|from)\b|\bwhat (?:is|s) the (?:gravy|sauce|filling|base)\b|\bwhat goes in\b|\bisme kya\b|\bkya (?:dala|hai isme)\b/.test(t)) {
    const listed = d.allergens.length ? ` The menu lists ${d.allergens.map((a) => a.replace("_", " ")).join(", ")}.` : "";
    const desc = d.description?.trim();
    return {
      reply: {
        text: desc ? `The ${d.name} from ${card.restaurant.name}: ${desc.replace(/\.?$/, ".")}${listed}` : `The menu has no description for the ${d.name}.${listed}`,
        highlight: card.optionId,
        suggestions: chips,
      },
    };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Two dishes from one kitchen; one of each
// ---------------------------------------------------------------------------

const TOGETHER = /\b(?:together|from the same (?:place|kitchen|restaurant)|from one (?:place|kitchen|restaurant)|same (?:place|kitchen|restaurant)|in one order|ek hi jagah)\b/;

function pairCards(ctx: PlanContext, a: string, b: string): OptionCard[] {
  const { tools } = ctx;
  const req = tools.state.lastRequest as ParsedRequest | undefined;
  const people = heads(req);
  const allWords = (w: string) => (d: Dish) => w.split(" ").filter((x) => x.length > 2).every((x) => d.name.toLowerCase().includes(x));
  const find = (w: string) => tools.searchMenu({ text: w, limit: 50, openNow: true } as never).filter((h) => allWords(w)(h.dish) && isSafe(h.dish, tools.customer, tools.state) && !SIDE.includes(h.dish.course));
  const hitsA = find(a);
  const hitsB = find(b);
  const byRest = new Map<string, { a: Dish; b: Dish; km: number }>();
  const score = (d: Dish, w: string) => (d.name.toLowerCase().includes(w) ? 2 : 0) - d.name.length / 100;
  for (const ha of hitsA) {
    const hb = hitsB.filter((x) => x.dish.restaurantId === ha.dish.restaurantId && x.dish.id !== ha.dish.id).sort((x, y) => score(y.dish, b) - score(x.dish, b))[0];
    if (!hb) continue;
    const cur = byRest.get(ha.dish.restaurantId);
    if (!cur || score(ha.dish, a) > score(cur.a, a)) byRest.set(ha.dish.restaurantId, { a: ha.dish, b: hb.dish, km: ha.distanceKm ?? 0 });
  }
  const out: OptionCard[] = [];
  const ranked = [...byRest.entries()].sort((x, y) => score(y[1].a, a) + score(y[1].b, b) - (score(x[1].a, a) + score(x[1].b, b)) || (y[1].a.rating ?? 0) - (x[1].a.rating ?? 0) || x[1].km - y[1].km);
  for (const [rid, p] of ranked.slice(0, 6)) {
    try {
      const qa = Math.max(1, Math.ceil(people / Math.max(1, p.a.serves)));
      const qb = Math.max(1, Math.ceil(people / Math.max(1, p.b.serves)));
      const q = tools.quote(tools.buildCart(rid, [{ dishId: p.a.id, qty: qa }, { dishId: p.b.id, qty: qb }]).id);
      out.push(tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, people), ""));
    } catch {
      /* a kitchen that can't take it is skipped */
    }
    if (out.length >= 3) break;
  }
  return out;
}

function pairTurn(ctx: PlanContext, raw: string): Turn23a | undefined {
  const { tools } = ctx;
  const t = words(raw);
  const st = r23a(tools.state);
  const turn = talk(tools.state).turns ?? 0;
  let a: string | undefined;
  let b: string | undefined;
  const m = t.match(/^(?:i want |get me |order |can i get |i ll have |give me )?(?:both )?(.+?) (?:and|aur|with|plus|&) (.+?)(?: both)?(?: (?:together|from the same (?:place|kitchen|restaurant)|from one (?:place|kitchen|restaurant)|in one order))$/);
  if (m) {
    a = m[1]!.trim();
    b = m[2]!.trim();
  } else if (TOGETHER.test(t) && t.split(" ").length <= 7 && st.pair && st.pair.turn >= turn - 3) {
    a = st.pair.a;
    b = st.pair.b;
  } else {
    // Remember a plain "X and Y" for a "from the same place" next.
    const p = t.match(/^(?:i want |get me |order |can i get |give me )?(.+?) (?:and|aur|with|plus) (.+?)$/);
    if (p && p[1]!.split(" ").length <= 3 && p[2]!.split(" ").length <= 3) {
      const ka = parseRequest(p[1]!, 2);
      const kb = parseRequest(p[2]!, 2);
      if (ka.keywords.length && kb.keywords.length) st.pair = { a: p[1]!.trim(), b: p[2]!.trim(), turn };
    }
    return undefined;
  }
  if (!a || !b || !parseRequest(a, 2).keywords.length || !parseRequest(b, 2).keywords.length) return undefined;
  st.pair = { a, b, turn };
  const cards = pairCards(ctx, a, b);
  if (!cards.length) {
    return { reply: { text: `No kitchen near you has both ${a} and ${b} open right now. Want them as two separate orders, or just one of them?`, suggestions: [cap(a), cap(b), "Something else"] } };
  }
  const prev = tools.state.lastRequest as ParsedRequest | undefined;
  tools.state.lastRequest = { ...(prev ?? { kind: "order", allergens: [] }), kind: "order", keywords: [...new Set([...parseRequest(a, 2).keywords, ...parseRequest(b, 2).keywords])], dishForms: undefined, kindAsk: undefined, excludeKeywords: prev?.excludeKeywords } as ParsedRequest;
  tools.state.lastOptionIds = cards.map((c) => c.optionId);
  annotateWhy(tools, cards, { people: heads(prev) });
  const c0 = cards[0]!;
  return {
    own: true,
    reply: {
      text: `Both from one kitchen: ${cardWords(c0)} at ${c0.restaurant.name}, ${rupees(c0.bill.grandTotalPaise)} all in.${cards.length > 1 ? ` ${cards.length - 1} more kitchen${cards.length > 2 ? "s have" : " has"} both, below.` : ""}`,
      options: cards,
      suggestions: ["Order the first one", "Cheaper", "Something else"],
    },
  };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "biryani or pizza tonight? I can't decide": one card of each, and which one I'd take. */
function eitherTurn(ctx: PlanContext, raw: string): Turn23a | undefined {
  const { tools } = ctx;
  const t = words(raw);
  const m = t.match(/(?:^|\b)([a-z]+(?: [a-z]+)?) or ([a-z]+(?: [a-z]+)?)\b/);
  if (!m) return undefined;
  const form = (s: string) => {
    const w = s.split(" ").filter((x) => DISH_FORMS.has(x) || readKinds(x));
    return w.length ? w[w.length - 1] : undefined;
  };
  const a = form(m[1]!);
  const b = form(m[2]!);
  if (!a || !b || a === b) return undefined;
  const rest = t.replace(m[0], " ").replace(/\b(?:tonight|today|i cant decide|cant decide|can t decide|help me|which one|what should i get|should i)\b/g, " ");
  const base = parseRequest(rest, tools.customer.tasteProfile.spiceLevel);
  const st = tools.state;
  const prevReq = st.lastRequest;
  const out: OptionCard[] = [];
  for (const f of [a, b]) {
    const r = replyForRequest(ctx, parseRequest(`${f} ${rest}`, tools.customer.tasteProfile.spiceLevel));
    const c = r.options?.[0];
    if (c) out.push(c);
  }
  st.lastRequest = prevReq;
  if (out.length < 2) return undefined;
  const [ca, cb] = out as [OptionCard, OptionCard];
  // Tie-break by the customer's own history first, then rating, then price.
  const hist = tools.customer.orderHistory ?? [];
  const had = (f: string) => hist.some((o) => (o as { lines?: Array<{ name?: string }> }).lines?.some((l) => (l.name ?? "").toLowerCase().includes(f)));
  const ra = mainDish(tools, ca)?.rating ?? 0;
  const rb = mainDish(tools, cb)?.rating ?? 0;
  let lean: string;
  if (had(a) !== had(b)) lean = `You've ordered ${had(a) ? a : b} before, so I'd lean ${had(a) ? a : b}.`;
  else if (Math.abs(ra - rb) >= 0.1) lean = `I'd lean ${ra > rb ? a : b}: the ${nameOf(tools, ra > rb ? ca : cb)} is rated ${Math.max(ra, rb).toFixed(1)} vs ${Math.min(ra, rb).toFixed(1)}.`;
  else lean = `I'd lean ${ca.bill.grandTotalPaise <= cb.bill.grandTotalPaise ? a : b}: it's ${rupees(Math.abs(ca.bill.grandTotalPaise - cb.bill.grandTotalPaise))} less.`;
  st.lastRequest = { ...base, kind: "order", keywords: [...new Set([a, b, ...base.keywords])], dishForms: [a, b], kindAsk: undefined } as ParsedRequest;
  st.lastOptionIds = out.map((c) => c.optionId);
  return {
    own: true,
    reply: {
      text: `One of each: ${cardLine(tools, ca)}, or ${cardLine(tools, cb)}. ${lean}`,
      options: out,
      suggestions: [`Order the ${a}`, `Order the ${b}`, "Something else"],
    },
  };
}

// ---------------------------------------------------------------------------
// "make it 2 plates"
// ---------------------------------------------------------------------------

const NUMW: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ek: 1, do: 2, teen: 3 };

function qtyTurn(ctx: PlanContext, raw: string, screen: OptionCard[], focusId?: string): Turn23a | undefined {
  const { tools } = ctx;
  const t = words(raw);
  const m = t.match(/^((?:actually |ok |okay |no |just |please |hmm )*)(?:make (?:it|that|them|this)|change (?:it |that )?to) (\d{1,2}|one|two|three|four|five|six|ek|do|teen)(?: (plates?|portions?|orders?|servings?|boxes?))?(?: please| instead| only)?$/);
  if (!m) return undefined;
  // "make it 4" alone is the round 15 "N of the card"; "actually make it 2" or "2 plates" is that many of the dish.
  if (!m[3] && !/actually|just|no/.test(m[1] ?? "")) return undefined;
  const n = /^\d+$/.test(m[2]!) ? Number(m[2]) : NUMW[m[2]!]!;
  // Round 23 review: no cards, but an offer is waiting ("Momos kitchens are closed. Open now: Dal Fry x3 ...
  // Want that instead?"). "Make it 2 plates" sizes that offer for 2, never a fresh unrelated pick.
  const pend = tools.state.pending;
  if (!screen.length && pend && n >= 1 && n <= 20) {
    try {
      const k = n / Math.max(1, pend.people);
      const lines = pend.lines.map((l) => ({ dishId: l.dishId, qty: Math.min(20, Math.max(1, Math.round(l.qty * k))) }));
      const nq = tools.quote(tools.buildCart(pend.restaurantId, lines).id);
      const nc = tools.hydrateOption(nq.id, headlineFor({ lines: nq.lines }, n), "");
      tools.state.lastOptionIds = [nc.optionId];
      tools.state.pending = undefined;
      const req = tools.state.lastRequest as ParsedRequest | undefined;
      if (req) tools.state.lastRequest = { ...req, people: n };
      annotateWhy(tools, [nc], { people: n });
      return { own: true, reply: { text: `For ${n}: ${nc.headline} at ${nc.restaurant.name}, ${rupees(nq.bill.grandTotalPaise)} all in. Tap to order.`, options: [nc], suggestions: ["Order this", "Something else"] } };
    } catch {
      return undefined;
    }
  }
  if (!screen.length) return undefined;
  const unit = m[3];
  const req = tools.state.lastRequest as ParsedRequest | undefined;
  // "make it 2" with a table on screen and no unit: the head count (the resize edit answers it).
  if (!unit && heads(req) >= 2) return undefined;
  const card = focusCard(tools, screen, focusId);
  if (!card || card.group || n < 1 || n > 20) return undefined;
  const q = tools.state.quotes.get(tools.state.options.get(card.optionId)?.quoteId ?? "");
  const d = mainDish(tools, card);
  if (!q || !d) return undefined;
  const was = q.lines.find((l) => l.dishId === d.id)?.qty ?? 1;
  if (was === n) return { reply: { text: `It's already ${n} × ${d.name}.`, highlight: card.optionId, suggestions: ["Order this", "Show more"] } };
  try {
    const lines = q.lines.map((l) => ({ dishId: l.dishId, qty: l.dishId === d.id ? n : l.qty }));
    const nq = tools.quote(tools.buildCart(q.restaurantId, lines).id);
    const nc = tools.hydrateOption(nq.id, headlineFor({ lines: nq.lines }, 1), "");
    tools.state.lastOptionIds = [nc.optionId];
    annotateWhy(tools, [nc], { people: Math.max(1, n * Math.max(1, d.serves)) });
    if (req) tools.state.lastRequest = { ...req, people: Math.max(1, n * Math.max(1, d.serves)) };
    return {
      own: true,
      reply: { text: `Now ${n} × ${d.name}, was ${was}. Nothing else changed: ${rupees(nq.bill.grandTotalPaise)} all in.`, options: [nc], suggestions: ["Order this", "Add a drink", "Something else"] },
    };
  } catch (e) {
    return { reply: { text: `Sorry, I couldn't change that: ${plainError(e)}.`, suggestions: ["Something else"] } };
  }
}

// ---------------------------------------------------------------------------
// Feedback, refusals of everything on screen, small words
// ---------------------------------------------------------------------------

// Feedback is about food already eaten: "was/were ...". "Too heavy, something lighter" is a request, not this.
const FEEL: Array<[RegExp, string, string]> = [
  [/\b(?:was|were) (?:too |so |very |a bit |bit |really )?(?:oily|greasy)\b/, "oily", "I'll keep fried and oily dishes out for the rest of this chat."],
  [/\b(?:was|were) (?:too |so |very |a bit |bit |really )?(?:spicy|hot|teekha)\b/, "spicy", "I'll keep it milder from here."],
  [/\b(?:was|were) (?:too |so |very |a bit |bit |really )?(?:dry)\b/, "dry", "I'll lean to dishes with a gravy."],
  [/\b(?:was|were) (?:too |so |very |a bit |bit |really )?(?:salty|sweet|bland|cold|soggy|stale|heavy)\b/, "other", "Noted for this chat."],
];
const FRIED = ["fried", "fry", "pakora", "bhaji", "65", "crispy", "tempura", "fritter"];

function feelTurn(ctx: PlanContext, raw: string, screen: OptionCard[]): Turn23a | undefined {
  const { tools } = ctx;
  const t = ` ${words(raw)} `;
  // Integration (round 31): "last time it was cold, get me biryani": one apology for the past order, then this order.
  const pastAdj = /\b(?:last time|last order|yesterday|pichhli baar|pichli baar)\b/.test(t) ? t.match(/\b(cold|thanda|late|salty|bland|soggy|stale|oily)\b/)?.[1] : undefined;
  if (pastAdj) {
    const food = raw.split(/[,.;!]|\b(?:so|but|now|and|anyway)\b/i).map((p) => p.trim()).find((p) => /\b(?:get|give|want|order|send|need|bring|mangwa\w*|chahiye|de do|dedo)\b/i.test(p) && parseRequest(p, tools.customer.tasteProfile.spiceLevel).keywords.length);
    if (food) return { rewrite: food, prefix: `Sorry it came ${pastAdj === "thanda" ? "cold" : pastAdj} last time.` };
  }
  if (/\?|\b(?:is it|will it|is this|isnt it|not too|something|want|show|give|instead)\b/.test(raw.toLowerCase()) || t.split(" ").length > 12) return undefined;
  const hit = FEEL.find(([re]) => re.test(t));
  if (!hit) return undefined;
  const st = r23a(tools.state);
  st.feel = [...new Set([...(st.feel ?? []), hit[1]])];
  const req = tools.state.lastRequest as ParsedRequest | undefined;
  const what = t.match(/\b(?:the )?([a-z]+(?: [a-z]+)?) (?:was|were|is)\b/)?.[1];
  const sorry = `Sorry${what && !/^(?:it|that|this|food|order)$/.test(what) ? ` the ${what} was` : " it was"} ${hit[1] === "other" ? t.match(/\b(salty|sweet|bland|cold|soggy|stale|heavy)\b/)![1] : hit[1]}. ${hit[2]}`;
  if (hit[1] === "oily" && req) {
    tools.state.lastRequest = { ...req, excludeKeywords: [...new Set([...(req.excludeKeywords ?? []), ...FRIED])] };
  }
  if (hit[1] === "spicy") {
    if (req) tools.state.lastRequest = { ...req, spice: { min: 0, max: 1, target: 1, source: "said" }, lessSpicy: true };
  }
  if (screen.length && req && (hit[1] === "oily" || hit[1] === "spicy")) {
    const r = replyForRequest(ctx, { ...(tools.state.lastRequest as ParsedRequest), different: false });
    if (r.options?.length) return { reply: r, prefix: sorry };
  }
  return { reply: { text: sorry, suggestions: screen.length ? ["Show others", "Something light"] : ["Something light", "Surprise me"] } };
}

const NONE = /^(?:no+,? )?(?:none of (?:these|those|them|this)|not (?:these|those|any of these|any of them)|neither(?: of them| of these)?|nothing here|i dont like any(?: of these| of them)?|none)(?: please| either| works)?$/;

function noneTurn(ctx: PlanContext, raw: string, screen: OptionCard[]): Turn23a | undefined {
  const { tools } = ctx;
  const t = words(raw.replace(/\bdon[’']?t\b/gi, "dont"));
  if (!NONE.test(t) || !screen.length) return undefined;
  const req = tools.state.lastRequest as ParsedRequest | undefined;
  if (!req) return undefined;
  const ids = screen.map((c) => mainDish(tools, c)?.id).filter((x): x is string => !!x);
  const next: ParsedRequest = { ...req, kind: "order", excludeDishIds: [...new Set([...(req.excludeDishIds ?? []), ...ids])], different: true, cheaper: undefined };
  tools.state.thread = undefined;
  return { rewriteReq: next, prefix: `None of those, then.` } as Turn23a & { rewriteReq: ParsedRequest };
}

/** "just medium", "medium spicy" with nothing on screen: the heat noted, and what to eat asked. */
function heatOnly(ctx: PlanContext, raw: string, screen: OptionCard[]): Turn23a | undefined {
  if (screen.length) return undefined;
  const t = words(raw);
  // Only "medium": "Spicy" and "Mild" are mood chips that lead to cards.
  if (!/^(?:just |only |keep it |make it )?medium(?: spicy| spice| heat)?(?: please)?$/.test(t)) return undefined;
  const p = parseRequest(raw, ctx.tools.customer.tasteProfile.spiceLevel);
  if (p.keywords.length || p.kindAsk || p.meal || p.people || p.budgetPaise || p.diet || p.light) return undefined;
  const w = /mild|less spicy|not spicy/.test(t) ? "Mild" : /medium/.test(t) ? "Medium spice" : "Spicy";
  return { reply: { text: `${w}, noted. What would you like: a dish, a cuisine, or a mood?`, suggestions: ["Biryani", "Something light", "Surprise me"] } };
}

/** "is there a chocolate one for a birthday, serves 6?", "chocolate birthday": a birthday cake ask. */
function birthdayRewrite(raw: string): string | undefined {
  const t = words(raw);
  if (!/\b(?:birthday|bday|anniversary)\b/.test(t) || readKinds(raw)) return undefined;
  if (/\b(?:party|dinner|lunch|food|biryani|pizza|snacks?)\b/.test(t)) return undefined;
  const flav = t.match(/\b(chocolate|choco|vanilla|butterscotch|black forest|red velvet|pineapple|strawberry|mango|truffle|rasmalai|blueberry|coffee|caramel|fruit)\b/)?.[1];
  const n = t.match(/\b(?:serves?|for|feeds?)\s+(\d{1,2})\b/)?.[1] ?? t.match(/\b(\d{1,2})\s+(?:people|of us|guests)\b/)?.[1];
  const egg = /\begg ?less\b/.test(t) ? "eggless " : "";
  return `${egg}${flav ? `${flav} ` : ""}birthday cake${n ? ` for ${n}` : ""}`;
}

/** "eggless?" after cakes: the same ask, narrowed (never a fresh search for the word: an eggless burger). */
function filterTurn(ctx: PlanContext, raw: string, screen: OptionCard[]): (Turn23a & { rewriteReq?: ParsedRequest }) | undefined {
  const req = ctx.tools.state.lastRequest as ParsedRequest | undefined;
  if (!screen.length || !req || req.kind !== "order") return undefined;
  const m = words(raw).match(/^(?:is it |are they |any |only |make it |something |what about |and )?(eggless|egg free|without egg|veg|vegetarian|vegan|jain|gluten free)(?: ones?| options?| only| please| version)?$/);
  if (!m) return undefined;
  const w = m[1]!;
  const change: Partial<ParsedRequest> = /egg/.test(w) ? { eggless: true } : w === "vegan" ? { vegan: true, diet: "veg" } : w === "jain" ? { jain: true, diet: "veg" } : w === "gluten free" ? { allergens: [...new Set([...req.allergens, "gluten" as const])] } : { diet: "veg" };
  return { rewriteReq: { ...req, ...change, different: false, cheaper: undefined } };
}

/** "add garlic bread" with a card on screen: an edit (never "with onion, then": garlic here is a side, not a want). */
export function isAddEdit(raw: string, screenCount: number): boolean {
  const t = raw.trim().toLowerCase();
  // "add it", "add the first one" are picks (they open the bill), not edits.
  if (/^(?:please |also |and |plus |ok |okay )*(?:add|include) (?:it|this|that|this one|that one|them|the (?:first|second|third|last|1st|2nd|3rd) one|(?:the )?(?:first|second|third|last) one)\b/.test(t)) return false;
  return screenCount > 0 && /^(?:please |also |and |plus |ok |okay )*(?:add|include|throw in)\b/.test(t);
}

// ---------------------------------------------------------------------------
// The dispatcher
// ---------------------------------------------------------------------------

export interface Info23a {
  screen: OptionCard[];
  focusId?: string;
}

/** Round 23 A dispatcher. Runs after the injection check and the round 22 dispatcher, before round 20. */
export function turn23a(ctx: PlanContext, raw: string, info: Info23a): (Turn23a & { rewriteReq?: ParsedRequest }) | undefined {
  const { screen, focusId } = info;
  const b = birthdayRewrite(raw);
  if (b && words(b) !== words(raw)) return { rewrite: b };
  const f = filterTurn(ctx, raw, screen);
  if (f) return f;
  // "add garlic bread", "add a soup with it": an edit of the card on screen, before any other reading of the words.
  if (isAddEdit(raw, screen.length)) {
    const e = editReply(ctx, raw);
    if (e) return { reply: e.reply, own: true };
  }
  return (
    positionTurn(ctx, raw, screen) ??
    noneTurn(ctx, raw, screen) ??
    qtyTurn(ctx, raw, screen, focusId) ??
    cardQuestion(ctx, raw, screen, focusId) ??
    pairTurn(ctx, raw) ??
    eitherTurn(ctx, raw) ??
    feelTurn(ctx, raw, screen) ??
    heatOnly(ctx, raw, screen)
  );
}

// ---------------------------------------------------------------------------
// The safety net
// ---------------------------------------------------------------------------

/** Nothing in these words to plan from: no food, kind, meal, mood, diet, budget, people, heat, sort or refusal. */
export function unanchored(raw: string, spice: number, lang?: Parameters<typeof parseRequest>[2]): boolean {
  const t = words(raw);
  if (!t) return false;
  if (/\b(?:add|more|others?|another|else|different|best|pick|recommend|suggest|surprise|anything|usual|again|same|show|which|cheaper|cheapest|spicier|milder|faster|nearest|popular|rated|light|filling|hungry|veg|thanks?|order|hi|hello|hey|yes|no|ok|okay|cool)\b/.test(t)) return false;
  const p = parseRequest(raw, spice as 0, lang);
  return !(
    p.keywords.length || p.kindAsk || p.meal || p.light || p.heavy || p.diet || p.jain || p.vegan || p.budgetPaise || p.people || p.spice?.source === "said" ||
    p.cheaper || p.different || p.anything || p.excludeKeywords?.length || p.cuisines?.length || p.fastest || p.cheapest || p.sortBy || p.maxEtaMin ||
    p.exact?.length || p.named?.length || p.resize || p.parts?.length || p.eggless || p.needTags?.length || p.fasting || p.kind === "usual" || p.kind === "pick" || p.kind === "greeting" || p.allergens.length
  );
}

/** One short question with options from what is on screen. */
export function askFromState(ctx: PlanContext, screen: OptionCard[]): AgentReply {
  const { tools } = ctx;
  const req = tools.state.lastRequest as ParsedRequest | undefined;
  const hero = screen[0];
  if (hero) {
    const n = nameOf(tools, hero);
    const ppl = heads(req);
    return {
      text: `I didn't quite follow. About the ${n}${ppl > 1 ? ` for ${ppl}` : ""}: what would you like to do?`,
      ask: {
        question: "What next?",
        options: [
          { label: `Order the ${n}`, text: `order the ${n}` },
          { label: "Why this?", text: "why this?" },
          { label: "Something else", text: "something else" },
        ],
      },
      highlight: hero.optionId,
    };
  }
  return { text: "I didn't quite follow. What would you like to eat: a dish, a cuisine, or a mood?", suggestions: ["Biryani", "Something light", "Surprise me"] };
}

const EMPTY = /^(?:ok(?:ay)?|hmm+|hm+|yes|yeah|sure|cool|fine|nice|great|achha|accha|thik hai|theek hai|alright|right|got it|k|kk|okk|so|and)[.!]*$/;

export interface After23a {
  raw: string;
  screen: OptionCard[];
  textTurn: boolean;
  /** The reply came from a path that already read the words (thread, advisor, round 20, voice, my own turn). */
  routed: boolean;
}

/**
 * Round 23 safety net, after every engine: never an unrelated confident pick, never "Still on…" on a real turn, no
 * dead end while one constraint can be relaxed, honest notes. Returns the reply to send.
 */
export function after23a(ctx: PlanContext, reply: AgentReply, a: After23a): AgentReply {
  const { tools } = ctx;
  if (!a.textTurn || reply.confirmation || reply.act) return reply;
  const spice = tools.customer.tasteProfile.spiceLevel;
  const t = words(a.raw);
  // "is this place clean?", "fee": never a dish or place search.
  if (/\b(?:clean|hygien\w*|dirty)\b/.test(t) && (reply.options?.length || (reply as { restaurants?: unknown[] }).restaurants?.length)) {
    const card = a.screen[0];
    const r = card ? tools.restaurant(card.restaurant.id) : undefined;
    return {
      text: r ? `${r.name}: ${r.hygiene ? `hygiene grade ${r.hygiene}` : "no hygiene grade on file"}${r.onTimePct ? `, on time ${r.onTimePct}% of orders` : ""}${r.rating ? `, rated ${r.rating}` : ""} (sample data).` : "Tell me which kitchen and I'll tell you what we know about it (sample data).",
      suggestions: ["Order this", "Show others"],
    };
  }
  if (/^(?:what(?:s| is| are)? (?:the )?)?(?:delivery )?(?:fees?|charges?)$/.test(t) && (reply.options?.length || /^I can help you order food/.test(reply.text))) {
    const c = a.screen[0];
    const b = c?.bill;
    return {
      text: b ? `For the ${nameOf(tools, c!)}: items ${rupees(b.itemTotalPaise)}, delivery ${rupees(b.deliveryFeePaise)}, packaging ${rupees(b.packagingFeePaise)}, taxes ${rupees(b.taxesPaise)}; ${rupees(b.grandTotalPaise)} all in. Every total I show includes every fee.` : "Every total I show is all in: the food, delivery, packaging and taxes. Pick a dish and you'll see each fee on its bill.",
      suggestions: c ? ["Order this", "Cheaper"] : ["Biryani", "Something light"],
    };
  }
  // "Still on X: want 3 more…" only when the turn said nothing.
  if (/^(?:Still on|We're still on)\b/.test(reply.text) && !reply.options?.length && t && !EMPTY.test(t)) return askFromState(ctx, a.screen);
  // A fresh list for words that carried nothing to plan from: ask, never a confident unrelated pick.
  // Cards that carry the words, or the food already on screen (an edit, a resize), are not unrelated.
  const onScreen = new Set(a.screen.flatMap((c) => c.dishes.map((d) => d.name.toLowerCase())));
  const related = (reply.options ?? []).some((o) => o.dishes.some((d) => onScreen.has(d.name.toLowerCase()) || t.split(" ").some((w) => w.length >= 4 && d.name.toLowerCase().includes(w))));
  // Only for questions ("what is in the gravy?", "kitne pieces?"): a statement may be a mood the engines read.
  const question = /\?\s*$/.test(a.raw.trim()) || /^(?:what|whats|how|why|which|who|when|where|is|are|does|do|can|kitne|kitna|kitni|kya|kaun|kab)\b/.test(t);
  if (reply.options?.length && !reply.more && !a.routed && !related && question && unanchored(a.raw, spice, languageContext(tools))) {
    for (const o of reply.options) tools.state.options.delete(o.optionId);
    tools.state.lastOptionIds = a.screen.map((c) => c.optionId);
    return askFromState(ctx, a.screen);
  }
  // A dead end with 12,000 dishes: relax one constraint and say which.
  // A budget is never relaxed (the no-fit rule names the closest with its real price instead).
  if (!reply.options?.length && /nothing close either/.test(reply.text)) {
    const req = tools.state.lastRequest as ParsedRequest | undefined;
    if (req) {
      const tries: Array<[string, Partial<ParsedRequest>]> = [];
      if (req.light) tries.push(["light", { light: undefined }]);
      if (req.spice?.source === "said") tries.push(["the heat", { spice: undefined }]);
      if (req.maxEtaMin) tries.push(["the time limit", { maxEtaMin: undefined }]);
      if (req.dishForms?.length && req.excludeKeywords?.length) tries.push(["the dish type", { dishForms: undefined, kindAsk: undefined }]);
      for (const [what, change] of tries) {
        const r = replyForRequest(ctx, { ...req, ...change });
        if (r.options?.length) {
          return { ...r, text: `Nothing fits all of that, so I relaxed ${what}. ${r.text}` };
        }
        tools.state.lastRequest = req;
      }
    }
  }
  // Every card from one kitchen for a kind ask: say it is the only one open, so the fold never reads "X, X".
  const rq = tools.state.lastRequest as ParsedRequest | undefined;
  if (reply.options && reply.options.length >= 2 && rq?.kindAsk && !rq.onlyRestaurantIds?.length && new Set(reply.options.map((o) => o.restaurant.id)).size === 1 && !reply.more) {
    const k = reply.options[0]!.restaurant.name;
    const label = rq.kindAsk.label.toLowerCase();
    const note = `Only ${k} has ${/s$/.test(label) || label === "ice cream" ? label : `${label}s`} open near you right now, so these are all theirs.`;
    reply = { ...reply, text: `${note} ${reply.text}`, ...(reply.spoken ? { spoken: `${note} ${reply.spoken.replace(/ Want the other (?:two|one)\?$/, "")}` } : {}) };
  }
  // "paneer tikka masala" where no kitchen has it: say so before the closest gravy.
  const tm = t.match(/\b((?:paneer|chicken|mushroom|soya|veg|fish|prawn|mutton) )?tikka masala\b/);
  // Round 27: the dish said ("paneer tikka masala"), never the whole message before it ("butter chicken or paneer ...").
  if (tm && reply.options?.length && !reply.options.some((o) => o.dishes.some((d) => d.name.toLowerCase().includes(tm[0].trim())))) {
    return { ...reply, text: `No ${tm[0]} near you right now; the closest gravy is below. ${reply.text}` };
  }
  return reply;
}

/** The whole card in words, for "Opening the bill for …" when the card has more than one dish or more than one of it. */
export function billName(tools: GuardedTools, card: OptionCard | undefined): string | undefined {
  if (!card) return undefined;
  if (card.dishes.length === 1 && card.dishes[0]!.qty === 1) return undefined;
  const n = Math.max(card.group?.size ?? 0, heads(tools.state.lastRequest as ParsedRequest | undefined));
  return `${cardWords(card)}${n > 1 ? ` for ${n}` : ""}`;
}

export { effectiveDiet };
