// Round 30: two live tests (Sahil, and a friend using the app for the first time). Owner: Liang.
// In code, ₹0, every mode:
//   a  A follow-up about a dish named in this chat resolves to that dish ("details of mini veg biryani", "is it for one
//      or two?", "how many people does it serve?", "how big is it?"), answered from the dish data: "Mini Veg Biryani
//      serves 1, about 350 g." Never "I can't find" a dish this chat already showed.
//   b  An honest closest: say what is missing and the price, and offer the best match that is within budget without
//      the missing ingredient ("Or, under ₹200: the Mini Veg Biryani at ₹149, without paneer"). An ask that a reply
//      drops is said, never dropped silently.
//   e  A vague ask ("suggest something for breakfast", "I'm hungry", "what's for dinner") gets the kinds of food on the
//      menu for that meal and diet first, with a chip for each. A specific ask goes straight to a dish, as before.
//   f  An open ask (no dish named) with three cards names all three: "Top pick: X, ₹129. Also Y and Z. Want one of
//      these, or something else?"
//   g  "The closest" only when something asked for is really missing.
// Every card here comes from the guarded search (diet and allergens always applied) and a real quote.
import { exploreShut } from "./r33.ts";
import { exploreReply } from "./r32.ts";
import type { AgentReply, Dish, DishHit, OptionCard } from "@newworld/orders/types";
import { spokenOf } from "./common23.ts";
import { formsOf, parseAsk, type Ask } from "./ask.ts";
import { mainOf, namesDishExactly } from "./convo.ts";
import { headlineFor, parseRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { s24 } from "./state.ts";
import { isAllIn } from "./guard.ts";
import { askWords, find29, ingredients, misses, nameOf, priceOf, rs, SOFT } from "./r29.ts";
import { currentCard, detailsAsk, detailsText } from "./voice.ts";
import { ist } from "./nudge.ts";

/** Round 30 state, plain JSON. */
interface S30 {
  /** Dish ids shown or talked about in this chat, newest last (cards, answers). */
  named?: string[];
  /** The turn a kinds-of-food reply went out (the next open ask gets dishes). */
  kindsTurn?: number;
  /** Review (Carmack): two cards asked as "The X, or the Y?" (no offer): a bare yes asks which one. */
  which?: { cards: [OptionCard, OptionCard]; turn: number; asked?: number };
}
function s30(ctx: PlanContext): S30 {
  const s = ctx.tools.state as { s30?: S30 };
  s.s30 ??= {};
  return s.s30;
}

/** Round 31: two cards asked as an either-or (rating or price), so a bare yes asks which one (which30). */
export function setWhich30(ctx: PlanContext, cards: [OptionCard, OptionCard]): void {
  s30(ctx).which = { cards, turn: s24(ctx.tools.state).turn ?? 0 };
}

const words = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// ---------------------------------------------------------------------------
// a: dishes named in this chat, and the follow-ups about them
// ---------------------------------------------------------------------------

/** After every reply: remember the dishes it showed or answered about. */
export function noteNamed(ctx: PlanContext, reply: AgentReply, extra: Array<string | undefined> = []): void {
  const st = s30(ctx);
  const ids = [...(reply.options ?? []).map((c) => mainOf(ctx.tools, c)?.id), reply.answer?.dishId, ...extra].filter((x): x is string => !!x);
  if (!ids.length) return;
  st.named = [...(st.named ?? []).filter((x) => !ids.includes(x)), ...ids].slice(-40);
}

const nameWords = (n: string) => words(n.replace(/\([^)]*\)/g, " ")).split(" ").filter(Boolean);
const sing = (w: string) => w.replace(/(?<=[a-z]{3})s$/, "");

/**
 * The dish of this chat that the words name ("details of mini veg biryani", "the mini veg biryani you mentioned"):
 * every word of its name in the message, the longest name first, then the most recent.
 */
export function chatDish(ctx: PlanContext, said: string): Dish | undefined {
  const t = new Set(words(said).split(" ").map(sing));
  let best: { d: Dish; n: number; at: number } | undefined;
  const named = s30(ctx).named ?? [];
  named.forEach((id, at) => {
    const d = ctx.tools.dish(id);
    if (!d) return;
    const ws = nameWords(d.name).map(sing);
    // Two words at least ("veg biryani"), so one food word ("biryani") is never "that dish".
    if (ws.length < 2 || !ws.every((w) => t.has(w))) return;
    if (!best || ws.length > best.n || (ws.length === best.n && at > best.at)) best = { d, n: ws.length, at };
  });
  return best?.d;
}

/** "Is it serving one person or two?", "how many people does it serve", "how big is it", "kitne log kha sakte hain". */
export function servingAsk(said: string): boolean {
  const t = words(said);
  const asks = /\bserv(?:e|es|ing|ed)\b|\bhow many (?:people|persons?|log|of us|plates?)\b|\b(?:one|1|single)(?:[ -]?(?:person|people|persons))? or (?:two|2|more)\b|\bhow (?:big|large|much food|filling)\b|\b(?:portion|quantity|kitne log|kitna bada|kitni quantity)\b|\b(?:enough|sufficient) for (?:one|1|two|2|me)\b/.test(t);
  if (!asks) return false;
  // A question, not an order for a party ("biryani for two people"): a "?", a question word, or "details".
  return /\?/.test(said) || /^(?:is|does|do|how|what|whats|will|would|can|could|kitne|kitna|kitni|kya|it|this|that)\b/.test(t) || /\b(?:details?|is it|does it|will it|how many|how big|how much)\b/.test(t);
}

/** "Mini Veg Biryani serves 1, about 350 g.": from the dish's own serves and portion. */
export function servingLine(d: Dish): string {
  const g = d.portion ? /~?\s*(\d{2,4})\s*(?:g|gm|grams?)\b/i.exec(d.portion)?.[1] : undefined;
  const ml = !g && d.portion ? /~?\s*(\d{2,4})\s*ml\b/i.exec(d.portion)?.[1] : undefined;
  const size = g ? `, about ${g} g` : ml ? `, about ${ml} ml` : d.portion ? ` (${d.portion.replace(/\s*\([^)]*\)/g, "").trim()})` : "";
  const n = Math.max(1, d.serves);
  return `${d.name.replace(/\s*\([^)]*\)\s*$/, "")} serves ${n}${size}.`;
}

/** A live card for this dish: the one already shown when still live, else a fresh quote. */
function cardFor(ctx: PlanContext, d: Dish): OptionCard | undefined {
  const { tools } = ctx;
  const shown = ((tools.state.lastCards ?? []) as OptionCard[]).filter((c) => tools.state.options.has(c.optionId) && mainOf(tools, c)?.id === d.id);
  const live = shown.find((c) => tools.state.lastOptionIds.includes(c.optionId)) ?? shown.at(-1);
  if (live) return live;
  if (!d.available) return undefined;
  try {
    tools.allowDish(d);
    const q = tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty: 1 }]).id);
    const card = tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, 1), "");
    tools.state.lastCards = [...((tools.state.lastCards ?? []) as OptionCard[]), card];
    return card;
  } catch {
    return undefined;
  }
}

export interface Pre30 {
  reply: AgentReply;
  /** The dish answered about: "order it" next turn means this one. */
  about?: { optionId?: string; dishId: string };
  /** A kinds-of-food reply (rule e). */
  kinds?: boolean;
}

/**
 * Before routing (a): details or a serving question about a dish this chat named, or (for a serving question) the
 * card in question. Undefined: the turn goes on as before.
 */
export function followUp30(ctx: PlanContext, said: string, focusId?: string): Pre30 | undefined {
  const det = detailsAsk(said);
  const serve = servingAsk(said);
  if (!det && !serve) return undefined;
  const { tools } = ctx;
  let d = chatDish(ctx, said);
  let card: OptionCard | undefined;
  if (!d) {
    // Only a serving question goes to the card in question, and only when it names no other food.
    if (!serve || det?.name) return undefined;
    const food = parseRequest(said, tools.customer.tasteProfile.spiceLevel);
    if (food.keywords.length || food.dishForms?.length || food.kindAsk) return undefined;
    card = currentCard(tools, focusId);
    d = card ? mainOf(tools, card) : undefined;
    if (!d) return undefined;
  }
  card ??= cardFor(ctx, d);
  // Review (Carmack): "mini veg biryani with paneer": a food word the dish lacks is said, never passed over.
  const dn = d;
  const lacks = (parseAsk(said, {}).ask.dish ?? []).filter((w) => !nameWords(dn.name).map(sing).includes(sing(w)) && !new RegExp(`\\b${w}(?:e?s)?\\b`, "i").test(`${dn.name} ${dn.description ?? ""}`));
  const lackLine = lacks.length ? `It has no ${and(lacks)}.` : "";
  const head = serve ? servingLine(d) : "";
  const det1 = det ? detailsText(tools, d, card) : undefined;
  // The "no paneer" line goes after the dish's own words, before any closing question.
  const withLack = (x?: string) => (x && lackLine ? (/\?\s*$/.test(x) ? x.replace(/([^.?!]*\?)\s*$/, `${lackLine} $1`) : `${x} ${lackLine}`) : x);
  const text = [head, withLack(det1?.text) ?? lackLine].filter(Boolean).join(" ");
  const spoken = [head, withLack(det1?.spoken) ?? lackLine].filter(Boolean).join(" ");
  const reply: AgentReply = card ? { text, spoken: spokenOf(spoken), options: [card], pick: card.optionId, suggestions: ["Order this", "Something else"] } : { text, spoken: spokenOf(spoken), suggestions: ["Something else"] };
  return { reply, about: { optionId: card?.optionId, dishId: d.id } };
}

// ---------------------------------------------------------------------------
// e: a vague ask gets the kinds of food first
// ---------------------------------------------------------------------------

type Meal = "breakfast" | "lunch" | "snack" | "dinner" | "late";

/** Breakfast by family of dish (names), in the order a person would list them. */
const BREAKFAST: Array<{ label: string; chip: string; re: RegExp }> = [
  { label: "dosa", chip: "Dosa", re: /\bdosa|uttapam|pesarattu/i },
  { label: "idli and vada", chip: "Idli", re: /\bidli|\bvada\b/i },
  { label: "poha and upma", chip: "Poha", re: /\bpoha|\bupma|chow chow bath|khara bath/i },
  { label: "parathas", chip: "Paratha", re: /paratha|thepla/i },
  { label: "puris", chip: "Puri", re: /\bpuri|poori|bhature|kachori/i },
  { label: "pongal", chip: "Pongal", re: /pongal/i },
  { label: "puttu and appam", chip: "Appam", re: /\bputtu|appam/i },
  { label: "kulchas", chip: "Kulcha", re: /kulcha/i },
  { label: "chilla", chip: "Chilla", re: /chill?a\b|cheela/i },
  { label: "omelettes", chip: "Omelette", re: /omelette|omelet|\begg|bhurji|shakshuka|benedict/i },
  { label: "toast and sandwiches", chip: "Sandwich", re: /\btoast|sandwich|croissant/i },
  { label: "pancakes", chip: "Pancakes", re: /pancake|waffle/i },
  { label: "smoothie bowls", chip: "Smoothie bowl", re: /smoothie|granola|\boats|muesli|\bbowl\b/i },
];
/** Other meals, by the dish's kind. */
const KINDS: Array<{ label: string; chip: string; kinds: string[] }> = [
  { label: "biryani", chip: "Biryani", kinds: ["biryani"] },
  { label: "thalis", chip: "Thali", kinds: ["thali"] },
  { label: "curries with bread or rice", chip: "Curry", kinds: ["curry", "dal"] },
  { label: "dosas", chip: "Dosa", kinds: ["dosa", "uttapam", "idli", "vada"] },
  { label: "burgers", chip: "Burger", kinds: ["burger"] },
  { label: "pizza", chip: "Pizza", kinds: ["pizza"] },
  { label: "Chinese", chip: "Noodles", kinds: ["noodles", "fried_rice", "manchurian", "chinese_other"] },
  { label: "rolls", chip: "Rolls", kinds: ["roll"] },
  { label: "momos", chip: "Momos", kinds: ["momos", "dumpling"] },
  { label: "kebabs", chip: "Kebabs", kinds: ["kebab"] },
  { label: "bowls and salads", chip: "Bowl", kinds: ["bowl", "salad"] },
  { label: "pasta", chip: "Pasta", kinds: ["pasta"] },
  { label: "sandwiches", chip: "Sandwich", kinds: ["sandwich"] },
  { label: "chaat and snacks", chip: "Chaat", kinds: ["chaat", "snack"] },
  { label: "desserts", chip: "Dessert", kinds: ["cake", "pastry", "brownie", "ice_cream", "kulfi", "dessert_other"] },
];

const VAGUE = /\b(?:suggest|recommend|something|anything|what should i (?:eat|have|order|get)|what (?:is|s) (?:for|good)|whats (?:for|good)|hungry|bhook|bhukh|good (?:thing|things|food|stuff)|ideas?|kya (?:khau|khaun|khana|khaye|khayen|order karu)|kuch (?:accha|achha|acha) (?:khana|khilao|batao))\b/;
/** Words that make the ask specific enough for dishes (a mood, a limit, a repeat, a change). */
const NOT_VAGUE = /\b(?:else|other|another|different|more|same|usual|again|last time|before|new|surprise|light\w*|quick\w*|fast\w*|comfort\w*|sweet\w*|spic\w*|mild\w*|hot\w*|healthy|filling|cheap\w*|treat|heavy|under|below|budget|rated|rating|order|veg|vegan|vegetarian|jain|actually|instead|non veg|nonveg|protein|not|no|without|except|drinks?|dessert|with|for (?:my|him|her|them|us|someone|the|two|three|four|kids?)|people|friends?|family|mom|dad|party)\b|\d/;

/** The meal a vague ask is for ("for breakfast"), else the time of day; undefined when the ask is not vague. */
export function vagueMeal(ctx: PlanContext, raw: string, now: Date): Meal | undefined {
  // Part 2 (brief 2.1): "I want to order food, any ideas?" is open (ordering food is not a food), and a bare meal word
  // ("dinner", "lunch please", "something for lunch") asks for kinds of food too.
  const t = words(raw).replace(/\b(?:i )?(?:want|would like|d like|wanna) to order (?:some )?(?:food|something|khana)\b|\border (?:some )?(?:food|khana)\b/g, "ideas").replace(/\s+/g, " ").trim();
  const bareMeal = /^(?:(?:ok |okay |hi |hey )?(?:for |some |something for |anything for |kuch )?(?:breakfast|brunch|lunch|dinner|supper|nashta|nasta)(?: (?:please|pls|time|ideas?|options?|chahiye|ke liye kuch|ke liye))?)$/.test(t);
  if (!t || (!bareMeal && (!VAGUE.test(t) || NOT_VAGUE.test(t))) || t.split(" ").length > 14) return undefined;
  const st = s30(ctx);
  const turn = s24(ctx.tools.state).turn ?? 0;
  // The kinds were just given: an open ask now wants dishes.
  if (st.kindsTurn !== undefined && st.kindsTurn >= turn - 1) return undefined;
  const r = parseRequest(raw, ctx.tools.customer.tasteProfile.spiceLevel);
  if (r.kind !== "order" || r.keywords.length || r.dishForms?.length || r.kindAsk || r.named?.length || r.exact?.length || r.budgetPaise || r.people || r.light || r.heavy || r.excludeKeywords?.length || r.excludeCuisines?.length || r.cuisines?.length) return undefined;
  if (r.meal === "dessert" || (r as { drinkAsk?: unknown }).drinkAsk) return undefined;
  // "What should I eat today?" with no meal named keeps the open start's category chips (round 20).
  if (!r.meal && /\bwhat should i\b/.test(t)) return undefined;
  if (parseAsk(raw, {}).ask.dish?.length) return undefined;
  if (r.meal) return r.meal;
  const h = ist(now).hour;
  return h >= 5 && h < 11 ? "breakfast" : h >= 11 && h < 16 ? "lunch" : h >= 16 && h < 19 ? "snack" : h >= 19 && h < 23 ? "dinner" : "late";
}

/** The open dishes near the customer for this meal (guarded search: diet and allergens apply), up to ~300. */
function openDishes(ctx: PlanContext, meal: Meal): DishHit[] {
  const { tools } = ctx;
  const ask = s24(tools.state).ask;
  const base: Record<string, unknown> = { openNow: true, limit: 50, ...(ask?.diet === "veg" || ask?.vegan || ask?.jain ? { diet: "veg" } : {}), ...(meal === "breakfast" ? { tags: ["breakfast"] } : {}) };
  const out: DishHit[] = [];
  const seen = new Set<string>();
  for (let page = 0; page < 6; page++) {
    let hits: DishHit[] = [];
    try {
      hits = tools.searchMenu({ ...base, ...(seen.size ? { excludeDishIds: [...seen].slice(-800) } : {}) } as never);
    } catch {
      break;
    }
    for (const h of hits) if (!seen.has(h.dish.id) && h.dish.available !== false && h.dish.course !== "drink") {
      seen.add(h.dish.id);
      out.push(h);
    }
    if (hits.length < 50) break;
  }
  return out;
}

// Review (Carmack): when a name has its own "and" ("Fruit and Curd Bowl"), the last join takes a comma ("X, and Y").
const and = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")}${xs.some((x) => / and /i.test(x)) ? "," : ""} and ${xs.at(-1)}`);

/** e: "For breakfast there's dosa, idli and vada, poha and upma, parathas and omelettes. What sounds good?" + chips. */
export function kindsReply(ctx: PlanContext, raw: string, meal: Meal): Pre30 | undefined {
  // Round 32 (decision 0029): exploring offers two or three kinds of food and no dishes ("Lunch, nice. A wrap, a thali
  // or a rice bowl?"). The meal holds for the next ask.
  // Round 33: once dishes were shown in this chat, never back to the kinds of food.
  if (exploreShut(ctx.tools.state)) return undefined;
  const ex = exploreReply(ctx, meal);
  if (ex) {
    const req0 = parseRequest(raw, ctx.tools.customer.tasteProfile.spiceLevel);
    ctx.tools.state.lastRequest = { ...req0, kind: "order", ...(meal === "breakfast" || meal === "lunch" || meal === "dinner" ? { meal } : {}) } as ParsedRequest;
    ctx.tools.state.lastOptionIds = [];
    s30(ctx).kindsTurn = s24(ctx.tools.state).turn ?? 0;
    return { reply: ex, kinds: true };
  }
  const hits = openDishes(ctx, meal);
  if (hits.length < 3) return undefined;
  const fams = meal === "breakfast" ? BREAKFAST.map((f) => ({ ...f, n: hits.filter((h) => f.re.test(h.dish.name)).length })) : KINDS.map((f) => ({ ...f, n: hits.filter((h) => !!h.dish.kind && f.kinds.includes(h.dish.kind)).length }));
  // The families with real dishes open now, the most dishes first, five at most; said in the list's own order.
  const top = fams
    .filter((f) => f.n >= 1)
    .sort((a, b) => b.n - a.n)
    .slice(0, 5);
  if (top.length < 2) return undefined;
  const order = (meal === "breakfast" ? BREAKFAST : KINDS).map((f) => f.label);
  top.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
  const when = meal === "breakfast" ? "For breakfast" : meal === "lunch" ? "For lunch" : meal === "dinner" ? "For dinner" : meal === "snack" ? "Right now" : "At this hour";
  const veg = s24(ctx.tools.state).ask?.diet === "veg" ? "veg " : "";
  const text = `${when} there's ${veg}${and(top.map((f) => f.label))}. What sounds good?`;
  const tail = meal === "breakfast" ? " for breakfast" : "";
  const options = top.map((f) => ({ label: f.chip, text: `${veg}${f.chip.toLowerCase()}${tail}` }));
  // The meal holds for the next ask ("I need some veg options" is still breakfast).
  const req = parseRequest(raw, ctx.tools.customer.tasteProfile.spiceLevel);
  ctx.tools.state.lastRequest = { ...req, kind: "order", ...(meal === "breakfast" || meal === "lunch" || meal === "dinner" ? { meal } : {}) } as ParsedRequest;
  ctx.tools.state.lastOptionIds = [];
  s30(ctx).kindsTurn = s24(ctx.tools.state).turn ?? 0;
  return { reply: { text, spoken: text, ask: { question: text, options }, suggestions: options.map((o) => o.label) }, kinds: true };
}

// ---------------------------------------------------------------------------
// After the reply: b (an honest closest, never a silent drop), g (closest only when missing), f (three named)
// ---------------------------------------------------------------------------

const HEAD = /^((?:(?:Same as I said: )?)(?:[A-Z][A-Za-z ]{0,30} it is\.|[A-Z][^.]{0,40}, then\.|Sorry about that\.|Got it\.)\s*)/;

export function post30(ctx: PlanContext, reply: AgentReply, o: { said: string; askBefore?: Ask; foodSaid: boolean; textTurn: boolean; modelWords?: boolean }): AgentReply {
  if (!o.textTurn || reply.confirmation || reply.act || reply.compare || reply.restaurants?.length || reply.ask) return reply;
  let r = reply;
  r = closestAlt(ctx, r, o.askBefore);
  r = dropped(ctx, r, o);
  r = closestWord(ctx, r);
  r = threeNamed(ctx, r, !!o.modelWords);
  return r;
}

/** b: the closest misses a limit, and a dish without the asked ingredient meets every limit: offer it too, said plainly. */
function closestAlt(ctx: PlanContext, reply: AgentReply, before?: Ask): AgentReply {
  const { tools } = ctx;
  const now = s24(tools.state).ask;
  // "Do you have something under 200?" lets go of nothing the closest still shows: the dish asked before stands.
  const ask = now && !now.dish?.length && before?.dish?.length ? { ...now, dish: before.dish } : now;
  if (!ask || !reply.closest || reply.options?.length !== 1) return reply;
  const c = reply.options[0]!;
  const ing = ingredients(ask);
  const forms = formsOf(ask);
  if (!ing.length || !forms.length) return reply;
  const miss = misses(ctx, ask, c);
  if (!miss.length || !miss.every((k) => SOFT.includes(k))) return reply;
  const main = mainOf(tools, c);
  const alt = find29(ctx, { ...ask, dish: forms }, new Set([main?.id ?? ""]));
  if (!alt || alt.miss.length) return reply;
  // The alternative has the ingredient after all: then it is no "without" (find29 found the closest first: never here).
  if (!misses(ctx, { dish: ing }, alt.card).includes("dish")) {
    tools.state.options.delete(alt.card.optionId);
    return reply;
  }
  const cap = ask.maxTotalPaise ?? ask.maxItemPaise;
  const within = cap !== undefined ? `under ${rs(cap)}${isAllIn(tools.state) ? " in total" : ""}` : "within all you asked";
  // Review (Carmack): the food price said as such, the bill beside it (decision 0025).
  // Round 31 (decision 0028): the total only; a food-only budget still shows the food price beside it.
  const altPrice = isAllIn(tools.state) || alt.card.bill.itemTotalPaise === alt.card.bill.grandTotalPaise ? `${rs(alt.card.bill.grandTotalPaise)} in total` : `${rs(alt.card.bill.itemTotalPaise)} for the food, ${rs(alt.card.bill.grandTotalPaise)} in total`;
  const altLine = `Or, ${within}: the ${nameOf(ctx, alt.card)} from ${alt.card.restaurant.name}, ${altPrice}, without ${and(ing)}.`;
  const st = tools.state;
  st.lastCards = [...((st.lastCards ?? []) as OptionCard[]).filter((x) => x.optionId !== alt.card.optionId), alt.card];
  st.lastOptionIds = [c.optionId, alt.card.optionId];
  // Say what is missing: "No paneer biryani under ₹200 near you right now; the closest is …".
  const what = askWords(ask, []).what;
  reply = { ...reply, text: reply.text.replace(/^((?:Same as I said: )?)[Nn]othing fits (?=under|below|within|rated|at)/, `$1No ${what} `) };
  // Review (Carmack, blocker): the closest is over the budget, so a bare yes must not open it. The question names
  // both, there is no offer, and a yes gets "Which one?" (which30); each chip is a dish name and orders that dish.
  const nA = nameOf(ctx, c);
  const nB = nameOf(ctx, alt.card);
  const q = `The ${nA}, or the ${nB}?`;
  const text = `${reply.text.replace(/\s*Want it\?\s*$/, "")} ${altLine} ${q}`;
  const spoken = reply.spoken ? `${reply.spoken.replace(/\s*Want it\?\s*$/, "")} ${spokenOf(altLine.replace(/ \(₹[\d,]+ all in\)/g, ""))} ${q}` : undefined;
  s30(ctx).which = { cards: [c, alt.card], turn: s24(tools.state).turn ?? 0 };
  const { offer: _o, pick: _p, ...rest } = reply;
  return { ...rest, text, ...(spoken ? { spoken } : {}), options: [c, alt.card], runnerUps: [alt.card.optionId], suggestions: [nA, nB, "Something else"] };
}

/** b: the ask before this turn named an ingredient the lead card lacks, and the customer never let it go: say so. */
function dropped(ctx: PlanContext, reply: AgentReply, o: { said: string; askBefore?: Ask; foodSaid: boolean }): AgentReply {
  const { tools } = ctx;
  const before = o.askBefore;
  if (!before || !reply.options?.length || reply.closest) return reply;
  const ing = ingredients(before);
  const forms = formsOf(before);
  if (!ing.length) return reply;
  const t = words(o.said);
  // Their own words changed the food, or let the ingredient go ("without paneer", "any veg biryani is fine").
  if (o.foodSaid || reply.count || (reply.options.length > 1 && !reply.pick)) return reply;
  // "something else", "another", "different": they moved on themselves.
  if (ing.some((w) => t.includes(w)) || /\b(?:any|anything|whatever|doesnt matter|forget|skip|leave|else|other|another|different|instead)\b/.test(t)) return reply;
  const lead = reply.options.find((c) => c.optionId === reply.pick) ?? reply.options[0]!;
  // Only the silent drop: still the dish asked for (a biryani), without the ingredient (no paneer). Another food is a new ask.
  if (!forms.length || misses(ctx, { dish: forms }, lead).includes("dish")) return reply;
  const lacks = ing.filter((w) => misses(ctx, { dish: [w] }, lead).includes("dish"));
  if (!lacks.length) return reply;
  if (lacks.every((w) => new RegExp(`\\b(?:no|without|not) ${w}\\b`, "i").test(reply.text))) return reply;
  const now = s24(tools.state).ask ?? {};
  const full: Ask = { ...now, dish: [...lacks, ...forms] };
  // One with the ingredient meets every limit after all: that one leads, said back.
  const fit = find29(ctx, full);
  if (fit && !fit.miss.length) {
    for (const c of reply.options) tools.state.options.delete(c.optionId);
    s24(tools.state).ask = full;
    tools.state.lastOptionIds = [fit.card.optionId];
    tools.state.lastCards = [...((tools.state.lastCards ?? []) as OptionCard[]), fit.card];
    const text = `${nameOf(ctx, fit.card)} from ${fit.card.restaurant.name}: ${and(lacks)}, ${priceOf(fit.card)}${askWords(full, SOFT).list ? `, ${askWords(full, SOFT).list}` : ""}.`;
    return { text, spoken: spokenOf(text.replace(/ \(₹[\d,]+ all in\)/g, "")), options: [fit.card], pick: fit.card.optionId, suggestions: ["Order this", "Something else"] };
  }
  if (fit) tools.state.options.delete(fit.card.optionId);
  const limits = askWords(full, SOFT).list;
  const what = [...lacks, ...forms].join(" ");
  const note = `No ${what}${limits ? ` ${limits}` : ""} right now, so this one has no ${and(lacks)}.`;
  const h = HEAD.exec(reply.text)?.[1] ?? "";
  return { ...reply, text: `${h}${note} ${reply.text.slice(h.length)}`, ...(reply.spoken ? { spoken: `${note} ${reply.spoken}` } : {}) };
}

/** g: "the closest" for a card that meets every ask is a full match: "Try the X". */
function closestWord(ctx: PlanContext, reply: AgentReply): AgentReply {
  if (reply.closest || !reply.options?.length || !/\bclosest\b/i.test(reply.text)) return reply;
  if (/\b(?:Nothing|No [^.]{0,60}\b(?:fits|is|are)|isn't|is not|aren't|over your|under your|hotter than|milder than|later than)\b/.test(reply.text)) return reply;
  const ask = s24(ctx.tools.state).ask;
  const lead = reply.options.find((c) => c.optionId === reply.pick) ?? reply.options[0]!;
  if (ask && misses(ctx, ask, lead).length) return reply;
  const fix = (s: string) => s.replace(/\b[Tt]he closest (?:match |one |option )?(?:is|would be) (?:the )?/g, (m) => (m[0] === "T" ? "Try the " : "try the ")).replace(/\bClosest: /g, "Try: ");
  return { ...reply, text: fix(reply.text), ...(reply.spoken ? { spoken: fix(reply.spoken) } : {}) };
}

/** f: an open ask (no dish named) answered with three cards: the line names all three. */
function threeNamed(ctx: PlanContext, reply: AgentReply, modelWords: boolean): AgentReply {
  const { tools } = ctx;
  const opts = reply.options ?? [];
  // Claude's own words stay Claude's (it is told to name the picks); code only shapes its own lines.
  if (modelWords) return reply;
  // Open-ish: the chat began vague (the kinds were given), or a meal with no other ask ("veg breakfast options").
  const turn = s24(tools.state).turn ?? 0;
  const k = s30(ctx).kindsTurn;
  const lr0 = tools.state.lastRequest as ParsedRequest | undefined;
  const opened = (k !== undefined && k >= turn - 3) || !!lr0?.meal;
  if (!opened) return reply;
  if (lr0 && (lr0.budgetPaise || lr0.maxEtaMin || lr0.light || lr0.heavy || lr0.cheapest || lr0.fastest || lr0.untried || lr0.spice || lr0.people)) return reply;
  if (/\b(?:Nothing|closest|isn't|is not|aren't|over your|under your|hotter than|milder than|later than|haven't)\b/.test(reply.text)) return reply;
  if (opts.length < 3 || !reply.pick || reply.closest || reply.count || reply.onePick || reply.more || reply.answer || reply.close || reply.highlight) return reply;
  const ask = s24(tools.state).ask;
  if (ask?.dish?.length) return reply;
  const lr = tools.state.lastRequest as ParsedRequest | undefined;
  if (lr && (lr.keywords.length || lr.dishForms?.length || lr.kindAsk || lr.named?.length || lr.exact?.length || lr.onlyRestaurantIds?.length || lr.sortBy)) return reply;
  if (opts.some((c) => c.group || c.isUsual)) return reply;
  const lead = opts.find((c) => c.optionId === reply.pick)!;
  if (!lead) return reply;
  const others = opts.filter((c) => c !== lead).slice(0, 2);
  if (ask && [lead, ...others].some((c) => misses(ctx, ask, c).length)) return reply;
  // A reply that says what is missing ("No paneer biryani …") keeps its own words.
  if (/^(?:Same as I said: )?No [a-z]/.test(reply.text)) return reply;
  const head = HEAD.exec(reply.text)?.[1]?.replace(/^Same as I said: /, "") ?? "";
  const allergy = /(Left out anything with [^.]+\.)/.exec(reply.text)?.[1];
  const line = `Top pick: ${nameOf(ctx, lead)}, ${rs(lead.bill.grandTotalPaise)} in total. Also ${and(others.map((c) => nameOf(ctx, c)))}.`;
  const q = "Want one of these, or something else?";
  const text = [head.trim(), line, allergy, q].filter(Boolean).join(" ");
  const spoken = spokenOf([head.trim(), line, q].filter(Boolean).join(" "));
  return { ...reply, options: [lead, ...others], pick: lead.optionId, runnerUps: others.map((c) => c.optionId), text, spoken, offer: { kind: "bill", optionId: lead.optionId, question: q }, suggestions: ["Order this", "Something else", ...(reply.suggestions ?? []).filter((s) => !/^(?:Order this|Something else)$/.test(s))].slice(0, 4) };
}

// ---------------------------------------------------------------------------
// Review (Carmack): "The X, or the Y?" answered
// ---------------------------------------------------------------------------

const PICK_FILLER = /^(?:first|second|last|1st|2nd|pehla|pehli|doosra|doosri|dusra|dusri|top|wala|wali|the|a|an|one|that|this|wala|wali|vala|please|pls|ok|okay|yes|yeah|haan|ha|order|it|i|ll|will|take|want|have|get|go|with|give|me|de|do|dedo|karo|kar|mangwa|chahiye|bhai|sure)$/;

/**
 * Right after "The X, or the Y?": a dish named ("the mini one", a chip "Mini Veg Biryani") or the first / second
 * orders that card; a bare yes asks "Which one?" again. Undefined: the turn goes on as before.
 */
export function which30(ctx: PlanContext, said: string, ref?: number): { order?: OptionCard; reply?: AgentReply } | undefined {
  const { tools } = ctx;
  const st = s30(ctx);
  const w = st.which;
  const turn = s24(tools.state).turn ?? 0;
  if (!w || w.turn < turn - 1) return undefined;
  // A question ("do you have something under 200?", "details of the mini one?") is not a choice.
  if (/\?/.test(said) || /^(?:do|does|is|are|can|could|what|whats|how|which|why|tell|details?|give)\b/.test(words(said))) return undefined;
  const pair = w.cards;
  if (!pair.every((c) => tools.state.options.has(c.optionId))) return undefined;
  const names = pair.map((c) => nameWords(nameOf(ctx, c)).map(sing)) as [string[], string[]];
  const t = words(said).split(" ").map(sing);
  const own = (i: 0 | 1) => names[i].filter((x) => !names[1 - i]!.includes(x));
  const hit = ([0, 1] as const).filter((i) => own(i).some((x) => t.includes(x)));
  const cheaper = /\b(?:cheaper|cheapest|sasta|sasti|in budget|within budget|under budget|the other one)\b/.test(words(said));
  // Review (Carmack): a bare place ("the second one", "second", "pehla", "doosra wala", "last") picks it.
  const tw = words(said);
  const place = /\b(?:first|1st|pehla|pehli|pahla|top)\b/.test(tw) ? 1 : /\b(?:second|2nd|doosra|doosri|dusra|dusri|last|aakhri|akhri|other)\b/.test(tw) ? 2 : undefined;
  let pick: OptionCard | undefined;
  if (hit.length === 1) pick = pair[hit[0]!];
  // Integration (round 31, Steve): a dish named in full that is not that card ("order the mini veg biryani" when the
  // pair is Paneer Biryani / Veg Biryani Half) is that dish, found by name elsewhere; not a loose match on "veg".
  if (pick) {
    const named = t.filter((x) => !PICK_FILLER.test(x) && !/^(?:would|like|to|wanna|want|need|can|could|you|let|s|lets|just|now|instead|actually)$/.test(x)).join(" ");
    if (named.split(" ").length >= 2 && !namesDishExactly(named, nameOf(ctx, pick)) && tools.lookupDish(named, { openNow: true, limit: 5 }).some((h) => namesDishExactly(named, h.dish.name))) return undefined;
  }
  if (pick) { /* chosen */ }
  else if (!hit.length && place !== undefined && ref === undefined) pick = place === 1 ? pair[0] : pair[1];
  else if (!hit.length && ref !== undefined && (ref === 1 || ref === 2 || ref === -1)) pick = ref === 1 ? pair[0] : pair[1];
  else if (!hit.length && cheaper) pick = pair[1];
  if (pick) {
    st.which = undefined;
    return { order: pick };
  }
  // A bare yes ("yes", "haan", "ok order it"): which one? Anything else goes on as before.
  const rest = t.filter((x) => !PICK_FILLER.test(x) && !/^(?:yup|yep|sure|fine|done|ji|chalo|theek|thik|hai|now|kardo|krdo)$/.test(x));
  if (hit.length > 1 || rest.length) return undefined;
  const asked = (w.asked ?? 0) + 1;
  st.which = { cards: pair, turn, asked };
  const q = `${asked % 2 === 0 ? "Just say which" : "Which one"}: the ${nameOf(ctx, pair[0])}, or the ${nameOf(ctx, pair[1])}?`;
  return { reply: { text: q, spoken: spokenOf(q), options: pair, runnerUps: [pair[1].optionId], suggestions: [nameOf(ctx, pair[0]), nameOf(ctx, pair[1])] } };
}
