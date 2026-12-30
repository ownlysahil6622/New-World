// Round 13 (decision 0010): the conversation keeps its thread. Owner: Liang.
// A small thread state plus a follow-up router, in code, run before pick, edit and every engine
// (rules and the Claude hybrid alike). Deterministic, ₹0, no model call. Every card still comes from
// the planner and a quote, so every guard (diet, allergens, budget, quotes, Pay-only confirm) holds.
import { isAffirm } from "./state.ts";
import type { AgentReply, Allergen, ChatFocus, Dish, OptionCard, ReplyAction, ThreadAnchor } from "@newworld/orders/types";
const ALLERGENS: readonly Allergen[] = ["peanut", "tree_nut", "dairy", "gluten", "egg", "soy", "sesame", "mustard", "fish", "shellfish"];
import { bannedAllergens, formatEta, rupees, type GuardedTools } from "./guard.ts";
import { lastPlans, mealMissingBase, parseRequest, planCandidates, quoteCandidate, replyForRequest, type Candidate, type ParsedRequest, type Plan, type PlanContext } from "./rules.ts";
import { ALLERGEN_WORD, SPICE_WORD, defaultQty, dishKey } from "./answer.ts";
import { cardKey } from "./dismiss.ts";
import { mainDishId } from "./trust.ts";
import { annotateWhy } from "./why.ts";
import { normalise } from "./language/normalise.ts";
import { DISH_FORMS } from "./language/lexicon.ts";
import { pageIds, talk } from "./page.ts";
import { isLight, lightWhy } from "./light.ts";
import { word } from "./r32words.ts";

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export type FocusWhy = "pick" | "pronoun" | "question" | "recommend" | "compare";

/** An offer waiting for a tap or a yes (§2.1 widening, §2.6 switch). Only a tap or a yes changes the food (K6). */
export interface ThreadOffer {
  /** The chip label that accepts it, normalised. */
  label: string;
  kind: "switch" | "widen" | "more" | "focus" | "keep" | "fresh";
  request?: ParsedRequest;
  /** For "focus": the option to close on. */
  optionId?: string;
}

export interface Thread {
  /** The current ask: food, budget, spice, people, diet extras. */
  request: ParsedRequest;
  /** Round 22: the narrow ask ran out and the thread went on with the dish form alone (once). */
  broadened?: boolean;
  /** The short name we say back, singular: "biryani", "light food". */
  topic: string;
  /** Plural, for counts: "biryanis", "light dishes". */
  noun: string;
  /** True when the topic names a food (a dish form, dish or cuisine), so "more <food>" and "Still on biryani" work. */
  food: boolean;
  /** optionIds per page shown, in order (page 0 = the first list). */
  pages: string[][];
  /** dishKey of every main shown in this thread. */
  seen: Set<string>;
  /** dishKey of every main dismissed in this thread. */
  dismissed: Set<string>;
  /** Distinct mains that fit the request when page 0 was planned. */
  poolSize: number;
  /**
   * Every card shown in this thread (all pages, dismissed ones too), by optionId. The one source for
   * "that's every biryani near you: N", so a count we say always equals the cards the customer saw
   * ("5 fit" then "that's every biryani: 5"), never a separately computed pool.
   */
  shown?: Set<string>;
  /**
   * dishKeys shown in this thread before the latest refine ("cheaper", "milder"). "More" never shows them
   * again (no dish twice in one thread); the honest total still counts the ones that fit the refined ask.
   */
  earlier?: Set<string>;
  focus?: { dishId: string; optionId?: string; why: FocusWhy };
  /** The unsure flow (§2.5): step, answers so far. `compare` marks "mildest, cheapest or quickest?" with cards on screen. */
  asking?: { step: 1 | 2; answers: Partial<ParsedRequest>; compare?: boolean };
  /** "I'm not sure" with cards on screen, counted: the second one picks for them. */
  unsureCount?: number;
  offers?: ThreadOffer[];
  /** Overrides the noun phrase built from the request (unsure answers: "rich rice dishes"). */
  label?: string;
  /** Round 17: how many times in a row "more" has hit the end, so the honest end never repeats its sentences (R5). */
  ends?: number;
}

/** The thread's food, for "new versus refine": a different food (or meal) is a new thread. */
export function foodKey(r: ParsedRequest): string {
  const words = [...(r.dishForms ?? []), ...r.keywords, ...(r.named ?? []), ...(r.exact ?? []).map((e) => e.name)];
  return JSON.stringify([[...new Set(words)].sort(), r.meal ?? ""]);
}

const UNCOUNTED = /(?:rice|khichdi|upma|poha|pav bhaji|chole|rajma|dal|ice cream|pongal|sushi|food)$/;

// Round 15 review: a cuisine is not a countable dish ("3 more thais", "japaneses").
const CUISINE_WORD = /^(?:thai|korean|japanese|chinese|mexican|italian|lebanese|vietnamese|bengali|goan|tibetan|nepali|punjabi|gujarati|rajasthani|maharashtrian|andhra|kerala|chettinad|udupi|hyderabadi|kashmiri|mughlai|awadhi|mediterranean|continental|american|french|greek|turkish|arabian|burmese|indonesian|malaysian|sri lankan|bihari|odia|assamese|naga|manipuri|parsi|sindhi|konkani|mangalorean|coorgi|tamil|south indian|north indian|indian|asian|pan asian|middle eastern|european)$/;

function plural(word: string): string {
  if (UNCOUNTED.test(word) || word.includes(" ") || CUISINE_WORD.test(word)) return `${word} dishes`;
  if (/s$/.test(word)) return word;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

function topicOf(r: ParsedRequest): { topic: string; noun: string; food: boolean } {
  // Round 23: the kind said ("cake") names the topic, never a qualifier ("3 more birthdays").
  const kl = r.kindAsk && !r.kindAsk.mixed ? r.kindAsk.label.toLowerCase() : undefined;
  const w = kl ?? r.dishForms?.[0] ?? r.named?.[0] ?? r.exact?.[0]?.name ?? r.keywords.find((k) => k.length > 2 && !/^(?:birthday|bday|anniversary|party)$/.test(k));
  if (w) return { topic: w, noun: plural(w), food: true };
  if (r.light) return { topic: "light food", noun: "light dishes", food: false };
  if (r.meal) return { topic: r.meal, noun: `${r.meal} picks`, food: false };
  return { topic: "your pick", noun: "picks", food: false };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The top-bar anchor: dish · diet · budget · spice · people. Allergies never appear. */
export function anchorOf(th: Thread): ThreadAnchor {
  const r = th.request;
  const facets: ThreadAnchor["facets"] = [];
  facets.push({ key: "dish", label: cap(th.label ?? (th.food ? th.topic : th.topic === "your pick" ? "Anything" : th.topic)) });
  if (r.jain) facets.push({ key: "diet", label: "Jain" });
  else if (r.vegan) facets.push({ key: "diet", label: "vegan" });
  else if (r.diet === "veg") facets.push({ key: "diet", label: "veg" });
  if (r.budgetPaise) facets.push({ key: "budget", label: `under ${rupees(r.budgetPaise)}` });
  if (r.spice?.source === "said") facets.push({ key: "spice", label: SPICE_WORD[r.spice.target] ?? "medium" });
  if ((r.people ?? 1) > 1) facets.push({ key: "people", label: `for ${r.people}` });
  return { dishWord: th.food ? th.topic : th.label ?? th.topic, facets };
}

function getThread(tools: GuardedTools): Thread | undefined {
  return tools.state.thread as Thread | undefined;
}

/** Sets saved by an older build (or as plain arrays) come back as Sets. */
export function reviveThread(t: unknown): Thread | undefined {
  if (!t || typeof t !== "object") return undefined;
  const th = t as Thread & { seen: unknown; dismissed: unknown };
  const set = (v: unknown) => (v instanceof Set ? v : new Set(Array.isArray(v) ? (v as string[]) : []));
  th.seen = set(th.seen);
  th.dismissed = set(th.dismissed);
  th.shown = set(th.shown ?? th.pages?.flat());
  th.earlier = set(th.earlier);
  return th;
}

// ---------------------------------------------------------------------------
// Pool: every distinct main that fits the thread's request
// ---------------------------------------------------------------------------

const SIDE = new Set(["bread", "drink", "side", "dessert"]);

export function candKey(c: Candidate): string {
  const mains = c.lines.filter((l) => !l.side && !SIDE.has(l.hit.dish.course));
  return dishKey((mains[0] ?? c.lines[0])!.hit.dish.name);
}

/** The plan for this request: the one the engine just made when it is the same request, else a fresh plan. */
export function planFor(ctx: PlanContext, req: ParsedRequest): Plan {
  const p = lastPlans.get(ctx.tools.state);
  if (p && p.req === req) return p;
  const plan = planCandidates(ctx, req);
  lastPlans.set(ctx.tools.state, plan);
  return plan;
}

/** Best candidate per distinct main, best first. */
function poolOf(plan: Plan): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const c of plan.all ?? plan.candidates) {
    // Round 15 review: a candidate the card builder will always refuse (a plain side as a meal) is never
    // part of the pool, so it never counts as "left" for a Show 3 more chip or in "every X near you".
    if (mealMissingBase(c.lines.map((l) => l.hit.dish), plan.people, plan.req)) continue;
    const k = candKey(c);
    if (!byKey.has(k)) byKey.set(k, c);
  }
  return [...byKey.values()];
}

/** Round 13 eval helper: distinct mains that fit a request (the "$pool" of decision 0010 §6). */
export function poolCount(ctx: PlanContext, req: ParsedRequest): number {
  return poolOf(planCandidates(ctx, req)).length;
}

// ---------------------------------------------------------------------------
// Keeping the thread in step with what the other paths showed
// ---------------------------------------------------------------------------

/** A new thread from a request and the cards of its first page. */
export function newThread(ctx: PlanContext, req: ParsedRequest, cards: OptionCard[], label?: string): Thread {
  const { tools } = ctx;
  const plan = planFor(ctx, req);
  const old = getThread(tools);
  const t = topicOf(req);
  const th: Thread = {
    request: req,
    ...t,
    pages: [cards.map((c) => c.optionId)],
    seen: new Set(cards.map((c) => cardKey(tools, c))),
    // Dismissals are conversation-wide (state.dismissed); the thread keeps its own copy for "more".
    dismissed: new Set(old && foodKey(old.request) === foodKey(req) ? old.dismissed : []),
    poolSize: poolOf(plan).length,
    shown: new Set(cards.map((c) => c.optionId)),
    ...(label ? { label } : {}),
  };
  tools.state.thread = th;
  return th;
}

/**
 * Called by the agent after every reply that did not come from the router, so the thread follows
 * requests, edits, taps and dismissals made on the other paths.
 */
export function syncThread(ctx: PlanContext, input: string, reply: AgentReply, requestBefore: unknown): void {
  const { tools } = ctx;
  const st = tools.state;
  const th = getThread(tools);
  if (input === "dismiss" || input === "undo_dismiss") {
    if (!th) return;
    for (const k of st.dismissed ?? []) th.dismissed.add(k);
    for (const c of reply.options ?? []) {
      th.seen.add(cardKey(tools, c));
      shownOf(th).add(c.optionId);
    }
    if (th.pages.length) th.pages[th.pages.length - 1] = [...st.lastOptionIds];
    return;
  }
  const req = st.lastRequest as ParsedRequest | undefined;
  const changed = req !== requestBefore;
  if (reply.options?.length) {
    const cards = reply.options;
    if (changed && req && req.kind === "order") {
      if (th && foodKey(th.request) === foodKey(req) && !th.asking) {
        // Refine: same food, a changed ask. A new page 0; dishes seen may come back if they still fit.
        const plan = planFor(ctx, req);
        const now = new Set(cards.map((c) => cardKey(tools, c)));
        th.earlier = new Set([...(th.earlier ?? []), ...th.seen].filter((k) => !now.has(k)));
        th.request = req;
        th.pages = [cards.map((c) => c.optionId)];
        th.seen = new Set(cards.map((c) => cardKey(tools, c)));
        th.poolSize = poolOf(plan).length;
        th.shown = new Set(cards.map((c) => c.optionId));
        th.focus = undefined;
      } else newThread(ctx, req, cards, th?.asking ? th.label : undefined);
    } else if (changed && req && req.kind !== "order") {
      st.thread = undefined;
    } else if (th) {
      // Round 23 (Guillermo): after a safety answer the list on screen is the safe alternatives, so the thread is
      // about them now: "Show 3 more" says "similar dishes with no tree nuts", never "butter chickens", and the
      // next page keeps the allergens out (they are also in the conversation's own allergen set).
      const safe = reply.text.match(/similar dish(?:es)? with no (.+?) listed/);
      if (safe) {
        const NUT: Record<string, Allergen[]> = { peanut: ["peanut"], peanuts: ["peanut"], "tree nut": ["tree_nut"], "tree nuts": ["tree_nut"], nuts: ["peanut", "tree_nut"] };
        const gone = safe[1]!.split(/,| or | and /).map((x) => x.trim()).flatMap((x) => NUT[x] ?? (ALLERGENS.includes(x.replace(/ /g, "_") as Allergen) ? [x.replace(/ /g, "_") as Allergen] : []));
        const base = { ...th.request, allergens: [...new Set([...th.request.allergens, ...gone])], named: undefined, exact: undefined };
        th.request = base;
        th.label = `dishes like the ${th.topic} with no ${safe[1]}`;
        th.topic = th.label;
        th.noun = th.label;
        th.food = false;
        th.pages = [cards.map((c) => c.optionId)];
        th.seen = new Set([...th.seen, ...cards.map((c) => cardKey(tools, c))]);
        th.shown = new Set(cards.map((c) => c.optionId));
        th.focus = undefined;
        const now = getThread(tools);
        if (now) now.offers = undefined;
        return;
      }
      // Edits, "similar" and taps: another page in the same thread.
      th.pages.push(cards.map((c) => c.optionId));
      for (const c of cards) {
        th.seen.add(cardKey(tools, c));
        shownOf(th).add(c.optionId);
      }
      th.focus = undefined;
    }
    const now = getThread(tools);
    if (now) {
      now.offers = undefined;
      now.asking = undefined;
      now.unsureCount = undefined;
    }
    return;
  }
  // A new food that found nothing ends the old thread: "still on biryani" would be wrong.
  if (changed && req && req.kind === "order" && th && foodKey(th.request) !== foodKey(req) && !reply.confirmation) st.thread = undefined;
}

function shownOf(th: Thread): Set<string> {
  th.shown ??= new Set(th.pages.flat());
  return th.shown;
}

/** A tap on a card (or "the first one"): that card is the focus. */
export function focusOption(tools: GuardedTools, optionId: string, why: FocusWhy): void {
  const th = getThread(tools);
  if (!th) return;
  const card = liveCard(tools, optionId);
  const dishId = card ? mainDishId(tools, card) : undefined;
  if (dishId) th.focus = { dishId, optionId, why };
}

/** A dish question answered: that dish is the focus, so "ok that" / "order it" mean it. Blocked dishes never are. */
export function focusAnswered(tools: GuardedTools, reply: AgentReply): void {
  const th = getThread(tools);
  const a = reply.answer;
  if (!th || !a || a.blocked) return;
  const card = onScreen(tools).find((c) => mainDishId(tools, c) === a.dishId);
  th.focus = { dishId: a.dishId, ...(card ? { optionId: card.optionId } : {}), why: "question" };
}

// ---------------------------------------------------------------------------
// Cards on screen
// ---------------------------------------------------------------------------

function liveCard(tools: GuardedTools, optionId: string): OptionCard | undefined {
  const c = ((tools.state.lastCards ?? []) as OptionCard[]).find((x) => x.optionId === optionId);
  return c && tools.state.options.has(c.optionId) ? c : undefined;
}

/** The last page, in screen order. */
function onScreen(tools: GuardedTools): OptionCard[] {
  return tools.state.lastOptionIds.map((id) => liveCard(tools, id)).filter((c): c is OptionCard => !!c);
}

function mainDish(tools: GuardedTools, card: OptionCard): Dish | undefined {
  const id = mainDishId(tools, card);
  return id ? tools.dish(id) : undefined;
}

function nameAt(tools: GuardedTools, card: OptionCard): string {
  const d = mainDish(tools, card);
  return `${d?.name ?? card.headline} at ${card.restaurant.name}`;
}

// ---------------------------------------------------------------------------
// Chips: what can still change (§3)
// ---------------------------------------------------------------------------

function remaining(tools: GuardedTools, th: Thread, pool: Candidate[]): Candidate[] {
  const skip = new Set([...th.seen, ...(th.earlier ?? []), ...th.dismissed, ...(tools.state.dismissed ?? [])]);
  return pool.filter((c) => !skip.has(candKey(c)));
}

/** Round 15 review: true only when "Show 3 more" would really show more (the chip is never a dead end). */
export function hasMore(ctx: PlanContext): boolean {
  const th = getThread(ctx.tools);
  if (!th) return false;
  const screen = new Set(onScreen(ctx.tools).map((c) => cardKey(ctx.tools, c)));
  return remaining(ctx.tools, th, poolOf(planFor(ctx, th.request))).some((c) => !screen.has(candKey(c)));
}

/** Round 19: how many unseen fits are left (not on screen), counted up to `cap`. */
export function moreCount(ctx: PlanContext, cap = 2): number {
  const th = getThread(ctx.tools);
  if (!th) return 0;
  const screen = new Set(onScreen(ctx.tools).map((c) => cardKey(ctx.tools, c)));
  return Math.min(cap, remaining(ctx.tools, th, poolOf(planFor(ctx, th.request))).filter((c) => !screen.has(candKey(c))).length);
}

/** Chips for a reply with cards in this thread: forward first, then one tweak that can still change something. */
export function threadChips(ctx: PlanContext, cards: OptionCard[]): string[] {
  const { tools } = ctx;
  const th = getThread(tools);
  if (!th) return [];
  const pool = poolOf(planFor(ctx, th.request));
  const chips: string[] = [];
  if (cards.length >= 2) chips.push("Which is best for me?");
  const spices = cards.map((c) => mainDish(tools, c)?.spiceLevel ?? 0);
  const mildest = Math.min(...spices);
  const cheapest = Math.min(...cards.map((c) => c.bill.grandTotalPaise));
  const left = remaining(tools, th, pool);
  const mains = (c: Candidate) => c.lines.filter((l) => !l.side && !SIDE.has(l.hit.dish.course));
  // Round 22: a dessert has no heat to lower (its mains list is empty): never a Milder chip for ice cream.
  if (pool.some((c) => mains(c).length > 0 && Math.max(...mains(c).map((l) => l.hit.dish.spiceLevel)) < mildest)) chips.push("Milder");
  else if (pool.some((c) => c.estPaise < cheapest - 2000)) chips.push("Cheaper");
  if (left.length) chips.push("Show 3 more");
  else if (chips.length < 3) chips.push("Something lighter");
  return chips.slice(0, 3);
}

/** "Still on biryani: ..." for anything we could not read while a thread is open (§3: no dead ends). */
export function threadFallback(ctx: PlanContext): AgentReply | undefined {
  const { tools } = ctx;
  const th = getThread(tools);
  if (!th) return undefined;
  const left = remaining(tools, th, poolOf(planFor(ctx, th.request))).length;
  const cards = onScreen(tools);
  const what = th.food ? th.topic : th.label ?? th.noun;
  // Round 20: the offer in words is a real offer: a "yes" shows 3 more (0009 #7: never a dead end).
  if (left) th.offers = [{ label: "show 3 more", kind: "more" }];
  if (left) return { text: `Still on ${what}: want 3 more, or something milder?`, suggestions: ["Show 3 more", "Milder", ...(cards.length >= 2 ? ["Which is best for me?"] : [])].slice(0, 3) };
  return { text: `Still on ${what}: want help picking one, or something different?`, suggestions: [...(cards.length >= 2 ? ["Which is best for me?"] : []), "Something different", "Something lighter"].slice(0, 3) };
}

// ---------------------------------------------------------------------------
// The confidence close (§4)
// ---------------------------------------------------------------------------

/** One summary line from dish fields and a fresh quote, plus Order this. undefined when the dish can't be quoted. */
export function closeReply(ctx: PlanContext, d: Dish, lead: string, opts: { qty?: number; optionId?: string; why?: FocusWhy; card?: OptionCard } = {}): AgentReply | undefined {
  const { tools } = ctx;
  let qty = opts.qty ?? defaultQty(tools, d);
  let q;
  // A card on screen closes on that card's own quote, every line of it (sides included), so the close,
  // the card and the bill all say the same ₹. A dish with no card (or a new quantity) gets a fresh quote.
  const opt = opts.card ? tools.state.options.get(opts.card.optionId) : undefined;
  try {
    tools.allowDish(d);
    if (opt && opts.qty === undefined) {
      q = tools.liveQuote(opt.quoteId);
      qty = q.lines.find((l) => l.dishId === d.id)?.qty ?? qty;
    } else q = tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty }]).id);
  } catch {
    return undefined;
  }
  const onCard = !!opt && opts.qty === undefined;
  const dishes = q.lines.map((l) => tools.dish(l.dishId)).filter((x): x is Dish => !!x);
  const kitchen = tools.restaurantName(d.restaurantId);
  const diets = new Set((onCard ? dishes : [d]).map((x) => x.diet));
  const diet = diets.has("non_veg") ? "non-veg" : diets.has("egg") ? "egg" : "veg";
  const avoided = [...bannedAllergens(tools.customer, tools.state)].filter((a) => !(onCard ? dishes : [d]).some((x) => x.allergens.includes(a)));
  const checks = [diet, ...avoided.map((a) => `no ${ALLERGEN_WORD[a]} listed`)].join(", ");
  const total = q.bill.grandTotalPaise;
  const extras = onCard ? q.lines.filter((l) => l.dishId !== d.id).map((l) => `${l.qty > 1 ? `${l.qty} ` : ""}${tools.dish(l.dishId)?.name ?? "side"}`) : [];
  // One dish: its own "serves" (per plate). A card with more than one main: what the whole card feeds.
  const mainLines = onCard ? q.lines.filter((l) => !SIDE.has(tools.dish(l.dishId)?.course ?? "main")) : [];
  const servesOf = mainLines.length > 1 ? mainLines.reduce((n, l) => n + (tools.dish(l.dishId)?.serves ?? 1) * l.qty, 0) : d.serves;
  const line = [
    `${d.name}${qty > 1 ? ` x${qty}` : ""}${extras.length ? ` + ${extras.join(" + ")}` : ""}, ${kitchen}`,
    checks,
    `${SPICE_WORD[d.spiceLevel]} (${d.spiceLevel} of 4)`,
    `serves ${servesOf}`,
    `${rupees(total)} all in`,
    formatEta(q),
  ].join(" · ");
  const st = tools.state;
  st.lastClose = { dishId: d.id, qty, quoteId: q.id, ...(onCard ? { optionId: opts.card!.optionId } : {}) };
  st.lastAsked = { dishId: d.id, restaurantId: d.restaurantId };
  const th = getThread(tools);
  if (th) {
    th.focus = { dishId: d.id, ...(opts.optionId ? { optionId: opts.optionId } : {}), why: opts.why ?? "pronoun" };
    th.offers = undefined;
    th.asking = undefined;
  }
  return {
    text: lead,
    close: { dishId: d.id, restaurantId: d.restaurantId, qty, line, quoteId: q.id, totalPaise: total, eta: { minMinutes: q.eta.minMinutes, maxMinutes: q.eta.maxMinutes } },
    ...(opts.optionId && tools.state.lastOptionIds.includes(opts.optionId) ? { highlight: opts.optionId } : {}),
    actions: [
      // order_dish on this dish and qty opens the bill on lastClose's quote (the card's, sides included).
      { label: "Order this", input: { type: "order_dish", dishId: d.id, qty } },
      { label: "Something like it", input: { type: "similar", dishId: d.id } },
    ],
    suggestions: [qty < 2 ? "Make it 2" : `Make it ${qty + 1}`, "What's in it?", "Show others"],
  };
}

// ---------------------------------------------------------------------------
// Reading the text
// ---------------------------------------------------------------------------

function clean(raw: string): string {
  return normalise(raw.slice(0, 300)).replace(/[?,.!;]/g, " ").replace(/\s+/g, " ").trim();
}

const POLITE = /^(?:ok(?:ay)?|hmm+|so|and|please|pls|can you|could you|just)\s+/;
const TAIL = /\s+(?:please|pls|yaar|na|bhai|then)$/;

function core(t: string): string {
  let s = t;
  for (let i = 0; i < 3; i++) s = s.replace(POLITE, "").replace(TAIL, "");
  return s.trim();
}

/** "more", "show me 3 more", "5 aur dikhao", "more biryani", "anything else": n (undefined = default), or null. */
function moreOf(t: string, th: Thread | undefined): { n?: number; anything?: boolean } | null {
  let s = core(t).replace(/^(?:show|give|get|send)(?: me| us)?\s+/, "").replace(/^(?:can i see|let me see|i want(?: to see)?|i d like)\s+/, "");
  if (/^anything else(?: (?:there|you have|nearby))?$|^what else(?: (?:is there|do you have|have you got))?$|^(?:aur )?kuch aur(?: hai)?$/.test(s)) return { anything: true };
  const food = th?.food ? th.topic : undefined;
  const foods = food ? `|${escapeRe(food)}s?|${escapeRe(th!.noun)}` : "";
  const m = new RegExp(
    `^(?:(\\d{1,2}) )?(?:more|aur|other|extra|few more|some more)(?: (?:options?|choices|picks|dishes|ones|of (?:these|those|them)|like (?:these|this|that)${foods}))*(?: (?:dikhao|dikha do|batao|bata do|chahiye|do|please|near me|nearby))*$`,
  ).exec(s);
  // "one more" / "ek aur" alone is one more plate or person (the edit path), not a page.
  if (m && m[1] === "1" && !/\b(?:dikhao|dikha do|batao|options?|choices|picks|dishes|show)\b/.test(t)) return null;
  if (m) return m[1] ? { n: Number(m[1]) } : {};
  const h = /^(?:(\d{1,2}) )?(?:aur|kuch aur) (?:dikhao|dikha do|batao|chahiye|options?)$/.exec(s);
  if (h) return h[1] ? { n: Number(h[1]) } : {};
  if (/^(?:any )?(?:other|more) options?$|^more options please$/.test(s)) return {};
  return null;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Criterion = "milder" | "spicier" | "cheaper" | "faster" | "bigger" | "rating" | "lighter";

const CRITERIA: Array<[RegExp, Criterion]> = [
  [/\b(?:less spicy|milder|mildest|least spicy|not spicy|kam teekha|kam teekhi|kam spicy|kam mirchi|less hot|least hot|less teekha)\b/, "milder"],
  [/\b(?:spiciest|spicier|more spicy|hottest|hotter|most spicy|zyada teekha|sabse teekha)\b/, "spicier"],
  [/\b(?:cheaper|cheapest|sasta|sasti|saste|least expensive|lowest price|less expensive|kam price|compare price|price)\b/, "cheaper"],
  [/\b(?:faster|fastest|quickest|quicker|arrive first|arrives first|come first|comes first|jaldi|soonest|earliest|quick)\b/, "faster"],
  [/\b(?:bigger|biggest|more food|most food|most filling|more filling|larger|largest|bada|badi|zyada khana)\b/, "bigger"],
  [/\b(?:lightest|lighter|least heavy|most light|sabse halka|halka|halki)\b/, "lighter"],
  [/\b(?:best rated|highest rated|best rating|top rated|most popular|highest rating)\b/, "rating"],
];

function criterionOf(t: string): Criterion | undefined {
  for (const [re, c] of CRITERIA) if (re.test(t)) return c;
  return undefined;
}

const WHICH = /\b(?:which|which one|which of these|kaunsa|konsa|kaun sa|kon sa|kaunsi|konsi|sabse)\b/;
const RECOMMEND =
  /^(?:which (?:one )?(?:is|would be|should i (?:get|order|pick|choose|have)) (?:the )?best(?: one)?(?: for me)?|which (?:one )?should i (?:get|order|pick|choose|have)|which one(?: for me)?|which is best|best one|you pick|you choose|your pick|pick (?:one )?for me|choose for me|you decide|what do you recommend|what would you (?:get|pick|recommend)|recommend one|which do you recommend|konsa lu|kaunsa lu|konsa lun|kaunsa best hai|konsa best hai|kaunsa accha hai|konsa accha hai|aap batao(?: konsa| kaunsa)?|tum bolo|tum batao|help me pick|help me choose|help me decide|kuch bhi|anything|anything is fine|kuch bhi chalega|surprise me)$/;
const UNSURE =
  /^(?:i m |im |i am )?(?:not sure|unsure|confused|so confused)(?: what (?:i want|to (?:get|eat|order|have)))?$|^(?:i )?(?:don t|dont|do not|dunno) know(?: what (?:i want|to (?:get|eat|order|have)))?$|^(?:kuch )?samajh nahi aa raha$|^pata nahi$|^kya khaun$|^kya khau$|^kya khana hai$|^help me (?:choose|decide|pick)$|^you tell me$|^no idea$/;
const ORDER_FOCUS = /^(?:ok(?:ay)? )?(?:order|get|book|i ll take|ill take|take|i ll have|let s get|lets get|i want)(?: me)? (?:that|this|it|that one|this one|the same|ye|wo|woh)(?: one)?(?: please| pls)?$/;
const BARE_FOCUS = /^(?:that one|this one|that|this|ye wala|yeh wala|wo wala|woh wala|ye|wo|this one please|that one please|ok this one|ok that one)$/;
const BACK = /^(?:back to the list|show others|show the others|show me the others|show the list|back|go back|see the others|other ones)$/;
const YES = /^(?:yes|yeah|yep|yup|ok|okay|sure|haan|han|ha|ji|haan ji|go ahead|do it|please do|yes please|sounds good|chalo|theek hai|thik hai)$/;
const LIGHTER = /^(?:something |kuch |a bit |thoda |little )?(?:lighter|light|halka|halki|less heavy|less oily)(?: one| option| food| khana| please| chahiye| dikhao| instead)*$/;
const SOMETHING_ELSE = /^(?:something else|something different|kuch aur|kuch alag|dusra kuch|other food|different food)$/;
const FOR_N = /\b(?:good|enough|ok|okay|fine|kaafi|kafi|chalega|sufficient|enough food)\b[a-z ]*\bfor (\d{1,2})\b|\bfor (\d{1,2})(?: people| of us| log| logon| persons)?$|\b(\d{1,2}) (?:log|logon|logo|people|jan|jane|bande)(?: ke liye)? (?:kaafi|kafi|chalega|enough|theek)|\b(\d{1,2}) (?:kaafi|kafi) hai\b|\b(?:enough|kaafi|kafi) for (?:us|all of us)\b/;
const MAKE_IT = /^(?:make it|make that|change it to|i ll take|take) (\d{1,2})(?: of (?:these|them|those))?$/;
/** "go back to the first one", "what about the chicken one": look at a card again (a close, never the bill). */
const LOOK = /^(?:ok(?:ay)? )?(?:go back to|back to|what about|how about|and what about|and|show me|let me see|lemme see|let s see|lets see)\s+/;
const NONE_OF_THESE = /^(?:none of (?:these|those|them)(?: (?:work|works|please|pls))?|not these|not any of these|i don t like (?:these|any of these|them)|i dont like (?:these|any of these|them)|nothing here|koi nahi|ye nahi|inme se koi nahi|none)$/;
/** A card named by a word or two: "the paneer one", "chicken wala". */
const NAMED_ONE = /^(?:(?:the|that|this) ([a-z][a-z ]{1,40}?) one|(?:the |that |this |wo |woh |ye |yeh )?([a-z][a-z ]{1,40}?) (?:wala|wali|waala|waali))$/;
const NOT_A_NAME = /^(?:sasta|sasti|saste|cheap|cheaper|cheapest|spicy|teekha|teekhi|mild|milder|halka|halki|bada|badi|chota|choti|big|small|large|veg|non veg|nonveg|accha|achha|best|better|new|old|same|light|lighter|heavy|quick|fast|first|second|third|fourth|fifth|last|other|next|pehla|pehli|pahla|pahli|doosra|doosri|dusra|dusri|teesra|teesri|tisra|aakhri|akhri|cheaper|milder|spicier|faster|bigger|cheapest|mildest|same|that|this|which|any|every|each|no|one|1st|2nd|3rd)$/;

/**
 * "is the chicken one spicy?", "mutton wala kitna hai": a question about a card named by a word. Resolved
 * against the cards on screen only. `focus` when exactly one card matches; `reply` (which one? / none has it)
 * otherwise. undefined when the text names no card this way (dish questions read it as before).
 */
export function namedQuestionFocus(tools: GuardedTools, raw: string): { focus?: ChatFocus; reply?: AgentReply } | undefined {
  const th = getThread(tools);
  const cards = onScreen(tools);
  if (!th || !cards.length) return undefined;
  const t = clean(raw);
  const m = /\b(?:the|that|this|wo|woh|ye|yeh)\s+([a-z][a-z ]{1,30}?)\s+(?:one|wala|wali|waala|waali)\b/.exec(t) ?? /^(?:is |does |how |what |kitna |kitni )?([a-z]+) (?:wala|wali|waala|waali)\b/.exec(t);
  if (!m || NOT_A_NAME.test(m[1]!) || /\b(?:for|of|to|just|only|another|any|make|more|ek|\d+)$/.test(m[1]!)) return undefined;
  const words = m[1]!.split(" ").filter((w) => w.length > 1);
  const hits = cards.filter((c) => {
    const hay = ` ${clean(`${c.dishes.map((d) => d.name).join(" ")} ${c.restaurant.name}`)} `;
    return words.every((w) => hay.includes(` ${w}`));
  });
  if (hits.length === 1) return { focus: { optionId: hits[0]!.optionId } };
  if (hits.length > 1) {
    const few = hits.slice(0, 3);
    return {
      reply: {
        text: `${hits.length > 3 ? `${hits.length} of these match. ` : ""}Which one: ${few.map((c) => `the ${nameAt(tools, c)}`).join(few.length > 2 ? ", " : " or ").replace(/, (the [^,]+)$/, " or $1")}?`,
        actions: few.map((c) => ({ label: mainDish(tools, c)?.name ?? c.headline, input: { type: "text" as const, text: raw, focus: { optionId: c.optionId } } })),
      },
    };
  }
  return { reply: { text: `None of the ${th.food ? th.noun : "dishes"} here has ${m[1]} in the name. Which one do you mean?`, suggestions: ["The first one", "Which is best for me?"] } };
}

/** "the chicken one" / "paneer wala" -> "chicken" / "paneer"; undefined for ordinals, sizes and numbers. */
function namedWord(rest: string): string | undefined {
  const m = NAMED_ONE.exec(rest);
  const w = m ? (m[1] ?? m[2])! : undefined;
  if (!w || NOT_A_NAME.test(w) || /\b(?:for|of|to|just|only|another|any|make|more|ek|\d+)$/.test(w)) return undefined;
  return w;
}

function hasWords(c: OptionCard, name: string): boolean {
  const hay = ` ${clean(`${c.dishes.map((d) => d.name).join(" ")} ${c.restaurant.name}`)} `;
  return name.split(" ").filter((w) => w.length > 1).every((w) => hay.includes(` ${w}`));
}

/** True when the text points at a card in the thread by name or position, so the router reads it before dish questions. */
export function threadFirst(tools: GuardedTools, raw: string): boolean {
  if (!getThread(tools) || !onScreen(tools).length) return false;
  const t = core(clean(raw));
  const rest = t.replace(LOOK, "");
  const pick = parseRequest(rest, tools.customer.tasteProfile.spiceLevel).kind === "pick";
  const named = namedWord(rest);
  // A name only counts when a card on screen has it; anything else reads as before ("sasta wala" is an edit).
  return (rest !== t && pick) || (!pick && !!named && onScreen(tools).some((c) => hasWords(c, named)));
}

const TELL_MORE = /^(?:tell me more|more about (?:it|this|that)|why this one|why that one|why this|why)$/;

// ---------------------------------------------------------------------------
// The router
// ---------------------------------------------------------------------------

export interface RouterCtx extends PlanContext {
  /** Opens the bill for a card on screen (the choose_option path). Never pays. */
  choose: (optionId: string) => AgentReply;
}

/**
 * The thread's answer to a follow-up, or undefined when the text is not one (the old path runs).
 * Runs after dish questions and "order it", before picks, edits and every engine.
 */
export function threadReply(ctx: RouterCtx, raw: string, focus?: ChatFocus): AgentReply | undefined {
  const { tools } = ctx;
  const th = getThread(tools);
  const t = clean(raw);
  if (!t) return undefined;
  const cards = onScreen(tools);

  // 0. An offer waiting for its chip or a yes.
  if (th?.offers?.length) {
    const hit = th.offers.find((o) => o.label === t) ?? (YES.test(t) || isAffirm(raw) ? th.offers[0] : undefined);
    if (hit) return takeOffer(ctx, th, hit);
  }
  // The unsure flow's answers.
  if (th?.asking && !th.asking.compare) {
    const r = answerAsking(ctx, th, t);
    if (r) return r;
  }
  if (th?.asking?.compare) {
    const c = /^(?:the )?(mildest|least spicy|cheapest|quickest|fastest|biggest)(?: one)?$/.exec(t);
    if (c && cards.length) return compareReply(ctx, th, cards, criterionOf(c[1]!)!);
  }

  // Focus sent by the UI (a card is open) wins for "order this" / "this one".
  const focusCard = focus?.optionId ? liveCard(tools, focus.optionId) : undefined;

  // 1. Back to the list.
  if (th && BACK.test(t) && cards.length) {
    th.focus = undefined;
    return { text: `Here are the ${th.food ? th.noun : "picks"} again.`, options: cards, suggestions: threadChips(ctx, cards) };
  }
  // 2. Pronoun with a verb: "order that one", "get this".
  if (ORDER_FOCUS.test(t)) {
    const oid = focusCard?.optionId ?? (th?.focus?.optionId && liveCard(tools, th.focus.optionId) ? th.focus.optionId : undefined);
    if (oid) return ctx.choose(oid);
  }
  // "Make it 2" after a close: the same dish, a new quantity, a fresh quote.
  const mk = MAKE_IT.exec(t);
  if (mk && th?.focus && tools.state.lastClose?.dishId === th.focus.dishId) {
    const d = tools.dish(th.focus.dishId);
    const n = Math.min(20, Math.max(1, Number(mk[1])));
    if (d) return closeReply(ctx, d, `${n} of the ${d.name}.`, { qty: n, optionId: th.focus.optionId, why: th.focus.why });
  }
  if (!th) {
    // Without a thread only the unsure flow starts one.
    if (UNSURE.test(t)) return startAsking(ctx);
    // "show me 3 more" with nothing on the table (a fresh start, a new chat): ask, never the generic fallback.
    const m = moreOf(t, undefined);
    if (m && !m.anything) return { text: "More of what? Tell me a dish or a mood and I'll find it.", suggestions: ["Biryani", "Something light", "Surprise me"] };
    return undefined;
  }

  // 3. Compare on screen.
  const crit = criterionOf(t);
  if (crit && cards.length >= 2 && (WHICH.test(t) || /^(?:the )?(?:cheaper|milder|faster|bigger|cheapest|mildest|fastest|biggest|quickest) one$/.test(t) || t === "compare price")) {
    return compareReply(ctx, th, cards, crit);
  }
  // 4. Recommend one: our phrases, or any "which ... best" with no other criterion ("which is best here").
  if (cards.length && (RECOMMEND.test(core(t)) || (WHICH.test(t) && /\b(?:best|better|good|accha|achha|badhiya)\b/.test(t) && !crit))) return recommendReply(ctx, th, cards);
  // Why this one / tell me more: the focus, closed.
  if (TELL_MORE.test(t) && th.focus) {
    const d = tools.dish(th.focus.dishId);
    const card = th.focus.optionId ? liveCard(tools, th.focus.optionId) : undefined;
    if (d) return closeReply(ctx, d, card ? whyLine(tools, card, cards) : `${d.name} at ${tools.restaurantName(d.restaurantId)}.`, { optionId: th.focus.optionId, why: th.focus.why, ...(card ? { card } : {}) });
  }
  // 5. For N people, about the cards on screen (a question about one dish went to questionReply).
  const forN = FOR_N.exec(t);
  if (forN && cards.length && !/^(?:make it|make that|plan it|change it)/.test(t) && (/\?\s*$/.test(raw.trim()) || /\b(?:good|enough|kaafi|kafi|chalega|sufficient|theek)\b/.test(t))) {
    const n = Number(forN[1] ?? forN[2] ?? forN[3] ?? forN[4] ?? 0) || Math.max(2, th.request.people ?? 2);
    return forNReply(ctx, th, cards, n);
  }
  // 6. More.
  const more = moreOf(t, th);
  if (more) return moreReply(ctx, th, more.n, !!more.anything);
  if (SOMETHING_ELSE.test(t) && th.food && cards.length) {
    const left = remaining(tools, th, poolOf(planFor(ctx, th.request))).length;
    th.offers = [
      { label: "different food", kind: "fresh" },
      { label: normalise(`more ${th.topic}`), kind: "more" },
    ];
    return { text: `Different food, or more ${th.topic}?`, suggestions: ["Different food", left ? `More ${th.topic}` : "Which is best for me?"] };
  }
  // 7. Unsure.
  if (UNSURE.test(t)) {
    if (!cards.length) return startAsking(ctx);
    th.unsureCount = (th.unsureCount ?? 0) + 1;
    if (th.unsureCount >= 2) return recommendReply(ctx, th, cards);
    th.asking = { step: 1, answers: {}, compare: true };
    return { text: "Want the mildest, the cheapest or the quickest?", suggestions: ["The mildest", "The cheapest", "The quickest"] };
  }
  // 8. A card by position or name, looked at again: "go back to the first one", "what about the chicken one".
  const rest = core(t).replace(LOOK, "");
  if (cards.length && rest !== core(t)) {
    const p = parseRequest(rest, tools.customer.tasteProfile.spiceLevel);
    // Round 15: an ordinal reads the page on screen; "go back to the first one" reads the whole list.
    const ids = /\bback\b/.test(t) ? tools.state.lastOptionIds : pageIds(tools.state);
    const id = p.kind === "pick" ? ids[(p.pick ?? 1) - 1] : undefined;
    const card = id ? liveCard(tools, id) : undefined;
    if (card) return closeOnCard(ctx, card, "pronoun");
  }
  const namedW = namedWord(rest);
  if (cards.length && namedW && parseRequest(rest, tools.customer.tasteProfile.spiceLevel).kind !== "pick") {
    const words = namedW.split(" ").filter((w) => w.length > 1 && w !== "the");
    const hits = cards.filter((c) => {
      const hay = ` ${clean(`${c.dishes.map((d) => d.name).join(" ")} ${c.restaurant.name}`)} `;
      return words.every((w) => hay.includes(` ${w}`));
    });
    if (focusCard && hits.includes(focusCard)) return closeOnCard(ctx, focusCard, "pronoun");
    // Round 29: "the paneer one" picks that card by its word: it comes up again as the one card, so the pick is in view.
    if (hits.length === 1) return showCard(closeOnCard(ctx, hits[0]!, "pronoun"), hits[0]!);
    if (hits.length > 1) {
      const few = hits.slice(0, 3);
      return {
        text: `${hits.length > 3 ? `${hits.length} of these match. ` : ""}${few.map((c, i) => `${i ? "the" : "The"} ${nameAt(tools, c)}`).join(few.length > 2 ? ", " : " or ").replace(/, (the [^,]+)$/, " or $1")}?`,
        actions: few.map((c) => ({ label: mainDish(tools, c)?.name ?? c.headline, input: { type: "text" as const, text: raw, focus: { optionId: c.optionId } } })),
      };
    }
    // Named, but nothing on screen has it: the old path reads it (an edit like "sasta wala", or a new request).
  }
  if (BARE_FOCUS.test(core(t))) {
    const card = focusCard ?? (th.focus?.optionId ? liveCard(tools, th.focus.optionId) : undefined);
    if (card) return closeOnCard(ctx, card, "pronoun");
    if (cards.length === 1) return closeOnCard(ctx, cards[0]!, "pronoun");
    if (cards.length) return { text: `Which one? Tap it, or say "the first one".`, suggestions: ["The first one", "Which is best for me?"] };
  }
  // "None of these": other ones that fit, or the honest end with one widening.
  if (NONE_OF_THESE.test(core(t))) return moreReply(ctx, th, 3, true);
  // 9. "Something lighter" that the food can't give: say so and offer the switch (§2.6).
  if (LIGHTER.test(t) && th.food && cards.length) return lighterReply(ctx, th, cards);
  return undefined;
}

// ---------------------------------------------------------------------------
// Intents
// ---------------------------------------------------------------------------

function showCard(r: AgentReply | undefined, card: OptionCard): AgentReply | undefined {
  return r && !r.options?.length ? { ...r, options: [card], pick: card.optionId, runnerUps: [] } : r;
}

function closeOnCard(ctx: PlanContext, card: OptionCard, why: FocusWhy, lead?: string): AgentReply | undefined {
  const d = mainDish(ctx.tools, card);
  if (!d) return undefined;
  return closeReply(ctx, d, lead ?? `The ${nameAt(ctx.tools, card)}.`, { optionId: card.optionId, why, card });
}

/** 1–2 reasons from card data only: the match reason, then the rating (sample data: the UI footnote says so). */
function whyLine(tools: GuardedTools, card: OptionCard, list: OptionCard[]): string {
  const bits: string[] = [];
  const reason = card.match?.reason;
  if (reason && !/%|\bover\b|\bnot\b|hotter|milder than|spicier than/i.test(reason)) bits.push(reason.charAt(0).toLowerCase() + reason.slice(1));
  const s = card.social;
  if (s?.rating !== undefined && s.ratingCount) bits.push(`${s.ratingCount.toLocaleString("en-IN")} people rate it ${s.rating}`);
  if (!bits.length) bits.push(`${rupees(card.bill.grandTotalPaise)} all in, ${formatEta(card)}`);
  void list;
  return `Get the ${nameAt(tools, card)}: ${bits.slice(0, 2).join(", and ")}.`;
}

function recommendReply(ctx: PlanContext, th: Thread, cards: OptionCard[]): AgentReply | undefined {
  const { tools } = ctx;
  // Best match first (the list's own order breaks ties), then the most rated.
  const ranked = cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (b.c.match?.score ?? 0) - (a.c.match?.score ?? 0) || a.i - b.i);
  const pick = ranked[0]!.c;
  th.unsureCount = undefined;
  return closeOnCard(ctx, pick, "recommend", whyLine(tools, pick, cards));
}

function compareReply(ctx: PlanContext, th: Thread, cards: OptionCard[], crit: Criterion): AgentReply {
  const { tools } = ctx;
  th.asking = undefined;
  const val = (c: OptionCard): number => {
    const d = mainDish(tools, c);
    switch (crit) {
      case "milder":
        return d?.spiceLevel ?? 0;
      case "spicier":
        return -(d?.spiceLevel ?? 0);
      case "cheaper":
        return c.bill.grandTotalPaise;
      case "faster":
        return c.eta.maxMinutes * 1000 + c.eta.minMinutes;
      case "bigger": {
        const serves = c.dishes.filter((x) => !SIDE.has(tools.dish(x.dishId)?.course ?? "main")).reduce((n, x) => n + (tools.dish(x.dishId)?.serves ?? 1) * x.qty, 0);
        return -serves;
      }
      case "rating":
        return -(d?.rating ?? 0);
      case "lighter":
        // Tagged light or healthy first, then the mildest.
        return (d && isLight(d) ? 0 : 10) + (d?.spiceLevel ?? 0);
    }
  };
  const best = Math.min(...cards.map(val));
  // Ties: the cheaper first.
  const winners = cards.filter((c) => val(c) === best).sort((a, b) => a.bill.grandTotalPaise - b.bill.grandTotalPaise);
  const w = winners[0]!;
  const d = mainDish(tools, w);
  th.focus = d ? { dishId: d.id, optionId: w.optionId, why: "compare" } : th.focus;
  const total = rupees(w.bill.grandTotalPaise);
  const fact = (c: OptionCard, solo = false): string => {
    const dd = mainDish(tools, c);
    switch (crit) {
      case "milder":
      case "spicier":
        return `${SPICE_WORD[dd?.spiceLevel ?? 0]}, ${dd?.spiceLevel ?? 0} of 4`;
      case "cheaper":
        return `${rupees(c.bill.grandTotalPaise)} all in`;
      case "faster":
        return formatEta(c);
      case "bigger":
        return `serves ${-val(c)}`;
      case "lighter":
        // Round 21: the form ("steamed") only for one dish; a tie line speaks for several cards.
        return `${dd && isLight(dd) ? (solo ? `light (${lightWhy(dd)}), ` : "light, ") : ""}${SPICE_WORD[dd?.spiceLevel ?? 0]}, ${dd?.spiceLevel ?? 0} of 4`;
      case "rating":
        return dd?.rating !== undefined && dd.ratingCount ? `rated ${dd.rating} by ${dd.ratingCount.toLocaleString("en-IN")} people` : "no ratings yet";
    }
  };
  const word = { milder: "the mildest", spicier: "the spiciest", cheaper: "the cheapest", faster: "the quickest to you", bigger: "the most food", rating: "the best rated", lighter: "the lightest" }[crit];
  let text: string;
  if (winners.length === cards.length && cards.length > 2) {
    text = `They're all the same on that: ${fact(w)}. The ${nameAt(tools, w)} is the cheapest, ${total} all in.`;
    if (crit === "cheaper") text = `They're all ${total} all in.`;
  } else if (winners.length >= 2) {
    const [a, b] = winners;
    const diff = b!.bill.grandTotalPaise - a!.bill.grandTotalPaise;
    text = `Two are ${word.replace(/^the /, "equally ").replace("equally mildest", "equally mild").replace("equally spiciest", "equally hot").replace("equally cheapest", "the same price").replace("equally quickest to you", "equally quick").replace("equally most food", "the same size").replace("equally best rated", "rated the same").replace("equally lightest", "equally light")} (${fact(a!)}): the ${nameAt(tools, a!)} and the ${nameAt(tools, b!)}.${diff > 0 ? ` The first is ${rupees(diff)} cheaper.` : ""}`;
  } else {
    const tail = crit === "cheaper" ? "" : `, ${total} all in`;
    text = `The ${nameAt(tools, w)} is ${word} here: ${fact(w, true)}${tail}.`;
  }
  const other: Criterion = crit === "cheaper" ? "milder" : "cheaper";
  return {
    text,
    highlight: w.optionId,
    actions: [{ label: "Order this", input: { type: "choose_option", optionId: w.optionId } }],
    suggestions: ["Tell me more", other === "cheaper" ? "Which is cheapest?" : "Which is mildest?", "Show others"],
  };
}

function forNReply(ctx: PlanContext, th: Thread, cards: OptionCard[], n: number): AgentReply {
  const { tools } = ctx;
  th.request = { ...th.request, people: n };
  const serves = cards.map((c) => mainDish(tools, c)?.serves ?? 1);
  const same = serves.every((s) => s === serves[0]);
  const s0 = serves[0]!;
  let text: string;
  if (same) text = s0 >= n ? `Yes, each of these serves ${s0}.` : `Each of these serves ${s0}, so for ${n} take ${Math.ceil(n / s0)} of one.`;
  else {
    const big = cards.find((c, i) => serves[i]! >= n);
    text = big ? `Most serve ${Math.min(...serves)}; the ${nameAt(tools, big)} serves ${mainDish(tools, big)?.serves}.` : `These serve ${Math.min(...serves)} to ${Math.max(...serves)}, so for ${n} take more than one.`;
  }
  return { text, actions: [{ label: `Plan it for ${n}`, input: { type: "text", text: `make it for ${n}` } }], suggestions: [`Make it for ${n}`, "Which is biggest?", "Show others"] };
}

/** §2.1: the next unseen fits, honest when they run out, then one widening offered (never applied). */
export function moreReply(ctx: PlanContext, th: Thread, asked: number | undefined, anything: boolean): AgentReply {
  const { tools } = ctx;
  const plan = planFor(ctx, th.request);
  const pool = poolOf(plan);
  th.poolSize = pool.length;
  const want = Math.min(7, Math.max(1, asked ?? 3));
  const cards: OptionCard[] = [];
  let failed = 0;
  // Variety within a batch: other kitchens first, never more than two rows from one kitchen.
  const rest = remaining(tools, th, pool);
  const firstPass: Candidate[] = [];
  const kitchens = new Map<string, number>();
  for (const c of rest) {
    const n = kitchens.get(c.restaurantId) ?? 0;
    if (n === 0) firstPass.push(c);
    kitchens.set(c.restaurantId, n + 1);
  }
  const ordered = [...firstPass, ...rest.filter((c) => !firstPass.includes(c))];
  const used = new Map<string, number>();
  const tried = new Set<Candidate>();
  const keys = new Set<string>();
  // Pass 1 keeps at most two rows per kitchen; pass 2 fills the batch when only one kitchen has more,
  // so "the last 2" is never said while a third is still there.
  for (const capped of [true, false]) {
    for (const c of ordered) {
      if (cards.length >= want) break;
      if (tried.has(c) || keys.has(candKey(c))) continue;
      if (capped && (used.get(c.restaurantId) ?? 0) >= 2) continue;
      tried.add(c);
      const card = quoteCandidate(tools, plan, c);
      if (!card) {
        th.seen.add(candKey(c)); // can't be quoted now: never offered as "left"
        failed++;
        continue;
      }
      cards.push(card);
      keys.add(candKey(c));
      used.set(c.restaurantId, (used.get(c.restaurantId) ?? 0) + 1);
    }
  }
  void failed;
  for (const c of cards) shownOf(th).add(c.optionId);
  // Honest count (bug fix): the cards actually shown in this thread, the same unit as "5 fit".
  // Dishes shown before a refine that still fit the refined ask are part of "every ..." too.
  const poolKeys = new Set(pool.map(candKey));
  const total = shownOf(th).size + [...(th.earlier ?? [])].filter((k) => poolKeys.has(k) && !th.seen.has(k)).length;
  const left = remaining(tools, th, pool).filter((c) => !cards.some((x) => cardKey(tools, x) === candKey(c))).length;
  const all = `That's every ${th.food && !/ dishes$/.test(th.noun) ? th.topic : th.noun.replace(/ dishes$/, " dish").replace(/s$/, "")} near you: ${total}.`;
  if (cards.length) {
    const people = Math.max(1, th.request.people ?? 1);
    annotateWhy(tools, cards, { budgetPaise: th.request.budgetPaise, spice: th.request.spice, people });
    th.pages.push(cards.map((c) => c.optionId));
    for (const c of cards) th.seen.add(cardKey(tools, c));
    th.ends = 0;
    th.focus = undefined;
    th.offers = undefined;
    // The batch is appended under the list (Jony §2): everything shown in this thread is on screen, so
    // compare, recommend, "the first one" and Not this read the whole list. The agent appends lastCards too.
    tools.state.lastOptionIds = [...onScreen(tools).map((c) => c.optionId), ...cards.map((c) => c.optionId)];
    const top = cards[0]!;
    const n = cards.length;
    const noun = n === 1 ? th.noun.replace(/ dishes$/, " dish").replace(/ies$/, "y").replace(/s$/, "") : th.noun;
    const text =
      !left
        ? `${n === 1 ? `The last ${noun}` : `The last ${n} ${noun}`} near you. ${all}`
        : moreLine(tools, top, n);
    const chips = ["Which is best for me?", ...(left ? ["Show 3 more"] : widenings(ctx, th).map((o) => o.chip)), "Something lighter"];
    if (!left) th.offers = widenings(ctx, th).map((o) => o.offer);
    return { text, options: cards, suggestions: [...new Set(chips)].slice(0, 3), more: { requested: want, added: n, totalNearby: total } };
  }
  // Round 22: "paneer burger" ran out, "any other option?": other burgers are the same food, not a widening (K6
  // holds: still burgers). Said plainly, with the count of the narrower ask first.
  const forms = th.request.dishForms ?? [];
  const extra = th.request.keywords.filter((k) => !forms.includes(k));
  if (forms.length && (extra.length || th.request.named?.length) && !th.broadened) {
    const broader: ParsedRequest = { ...th.request, keywords: [...forms], named: undefined, exact: undefined };
    const saved = th.request;
    th.request = broader;
    th.broadened = true;
    const r = moreReply(ctx, th, asked, anything);
    if (r.options?.length) {
      tools.state.lastRequest = broader;
      return { ...r, text: `That's every ${[...extra, ...(saved.named ?? [])].slice(0, 1).concat(extra.length ? [forms[0]!] : []).join(" ")} near you: ${total}. Here are other ${forms[0]}s; closest: ${r.options[0] ? headOf(tools, r.options[0]) : ""}.` };
    }
    th.request = saved;
  }
  // None left: the real count, then one widening as a question with chips. Never other food without a yes (K6).
  const widen = widenings(ctx, th);
  th.offers = [...widen.map((o) => o.offer), { label: "something different", kind: "fresh" }];
  const shown = onScreen(tools).length;
  // "More" again at the end: the same count, never the same sentences as the turn before (decision 0011 R5).
  th.ends = (th.ends ?? 0) + 1;
  const again = th.ends % 2 === 0;
  const head = again ? `No more ${th.noun}: that's all ${total} near you.` : all;
  if (anything && !widen.length) {
    return { text: `${head} ${again ? "Want something different, or help choosing one of these?" : "Something different, or shall I help you pick from these?"}`, suggestions: ["Something different", ...(shown >= 2 ? ["Which is best for me?"] : [])], more: { requested: want, added: 0, totalNearby: total } };
  }
  const ask = widen.length
    ? again ? `Shall I look at ${orWords(widen.map((o) => o.say))} instead?` : `Want ${orWords(widen.map((o) => o.say))}?`
    : again ? `Want something different, or help choosing one of these?` : `Something different, or help picking from these?`;
  const chips = [...widen.map((o) => o.chip), shown >= 2 ? "Which is best for me?" : "Something different"];
  return { text: `${head} ${ask}`, suggestions: [...new Set(chips)].slice(0, 3), more: { requested: want, added: 0, totalNearby: total } };
}

/** Part 4: the next batch said from Jony's "more" pool, in the customer's language (no "Closest match:"). */
function moreLine(tools: GuardedTools, top: OptionCard, n: number): string {
  const hi = (tools.state as { s31?: { lang?: string } }).s31?.lang === "hi";
  const dish = mainDish(tools, top)?.name ?? top.headline;
  const place = top.restaurant.name;
  const total = rupees(top.bill.grandTotalPaise);
  if (n === 1) return hi ? `Ek aur: ${place} ka ${dish}, total ${total}. Chalega?` : `One more: the ${dish} from ${place}, ${total} in total. Want it?`;
  const en = ["", "one", "two", "three"][n] ?? String(n);
  const hw = ["", "ek", "do", "teen"][n] ?? String(n);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return word(tools.state, "more", hi, { dish, place, total, n: en, N: cap(en), nHi: hw, NHi: cap(hw) });
}

function headOf(tools: GuardedTools, c: OptionCard): string {
  return nameAt(tools, c);
}

function orWords(ws: string[]): string {
  return ws.length <= 1 ? (ws[0] ?? "") : `${ws.slice(0, -1).join(", ")} or ${ws[ws.length - 1]}`;
}

/** Similar dishes, in the order a customer would most likely accept them (§2.1 ladder, step 1). */
const SIMILAR: Record<string, string[]> = {
  biryani: ["pulao", "fried rice", "tehri"],
  pulao: ["biryani", "fried rice"],
  "fried rice": ["noodles", "pulao"],
  dosa: ["uttapam", "idli"],
  idli: ["dosa", "vada"],
  pizza: ["pasta", "garlic bread"],
  pasta: ["pizza"],
  ramen: ["noodles", "pho"],
  noodles: ["fried rice", "ramen"],
  burger: ["sandwich", "wrap"],
  momos: ["noodles", "dim sum"],
  thali: ["meals"],
  paneer: ["dal"],
};

interface Widening {
  chip: string;
  say: string;
  offer: ThreadOffer;
}

function widenings(ctx: PlanContext, th: Thread): Widening[] {
  const { tools } = ctx;
  const r = th.request;
  const out: Widening[] = [];
  // 1. Similar dishes, only ones that fit this customer and are on a menu near them.
  if (th.food) {
    for (const sim of SIMILAR[th.topic] ?? []) {
      if (out.length >= 2) break;
      const hit = tools
        .searchMenu({ text: sim, courses: ["main", "rice", "combo"], diet: r.diet, excludeAllergens: r.allergens, limit: 10 })
        .some((h) => h.dish.name.toLowerCase().includes(sim) && h.dish.available);
      if (!hit) continue;
      const req: ParsedRequest = { ...r, kind: "order", keywords: [sim], dishForms: DISH_FORMS.has(sim) ? [sim] : undefined, named: undefined, exact: undefined, different: false, cheaper: false };
      out.push({ chip: `${cap(sim)} nearby`, say: sim, offer: { label: normalise(`${sim} nearby`), kind: "switch", request: req } });
    }
  }
  // 2. A longer wait: kitchens the "fastest" ask left out.
  if (r.fastest) {
    out.push({ chip: "A longer wait", say: `a longer wait for ${th.topic}`, offer: { label: "a longer wait", kind: "widen", request: { ...r, fastest: false } } });
  }
  // 3. A bit over budget.
  if (r.budgetPaise) {
    const up = Math.ceil((r.budgetPaise * 1.25) / 5000) * 5000;
    // Round 25 (fuzz): no invented figure. "Up to ₹350" was 1.25 × the budget, a ₹ from no quote; the widened
    // search quotes its own cards.
    out.push({ chip: `${cap(th.topic)} a bit over budget`, say: `${th.topic} a bit over your budget`, offer: { label: normalise(`${th.topic} a bit over budget`), kind: "widen", request: { ...r, budgetPaise: up } } });
  }
  // 4. Relax spice.
  if (r.spice?.source === "said" && r.spice.max < 4) {
    out.push({ chip: "Spicier ones too", say: "spicier ones too", offer: { label: "spicier ones too", kind: "widen", request: { ...r, spice: { ...r.spice, max: (r.spice.max + 1) as 1 } } } });
  }
  return out.slice(0, 2);
}

function takeOffer(ctx: RouterCtx, th: Thread, o: ThreadOffer): AgentReply | undefined {
  const { tools } = ctx;
  th.offers = undefined;
  switch (o.kind) {
    case "switch": {
      if (!o.request) return undefined;
      const reply = replyForRequest(ctx, o.request);
      if (reply.options?.length) newThread(ctx, o.request, reply.options);
      else tools.state.thread = undefined;
      return withThreadChips(ctx, reply);
    }
    case "widen": {
      if (!o.request) return undefined;
      th.request = o.request;
      tools.state.lastRequest = o.request;
      return moreReply(ctx, th, 3, false);
    }
    case "more":
      return moreReply(ctx, th, 3, false);
    case "focus": {
      const card = o.optionId ? liveCard(tools, o.optionId) : undefined;
      return card ? closeOnCard(ctx, card, "compare") : undefined;
    }
    case "keep": {
      const cards = onScreen(tools);
      return { text: `OK, still on ${th.topic}.`, suggestions: threadChips(ctx, cards).length ? threadChips(ctx, cards) : [...(cards.length >= 2 ? ["Which is best for me?"] : []), ...(hasMore(ctx) ? ["Show 3 more"] : []), "Something different"] };
    }
    case "fresh": {
      tools.state.thread = undefined;
      return { text: "What would you like instead?", suggestions: ["The usual", "Something light", "Dosa"] };
    }
  }
}

function withThreadChips(ctx: PlanContext, reply: AgentReply): AgentReply {
  if (!reply.options?.length || !getThread(ctx.tools)) return reply;
  const chips = threadChips(ctx, reply.options);
  return chips.length ? { ...reply, suggestions: chips } : reply;
}

/** §2.6: "something lighter" on a food that is never light. */
function lighterReply(ctx: PlanContext, th: Thread, cards: OptionCard[]): AgentReply | undefined {
  const { tools } = ctx;
  const refined: ParsedRequest = { ...th.request, light: true, different: false, cheaper: false };
  if (planCandidates(ctx, refined).candidates.length) return undefined; // the food can be light: the normal refine path
  const dishless: ParsedRequest = { ...refined, keywords: [], dishForms: undefined, kindAsk: undefined, named: undefined, exact: undefined };
  const alt = planCandidates(ctx, dishless);
  if (!alt.candidates.length) return undefined;
  const lightest = [...cards].sort((a, b) => (mainDish(tools, a)?.spiceLevel ?? 0) - (mainDish(tools, b)?.spiceLevel ?? 0) || a.bill.grandTotalPaise - b.bill.grandTotalPaise)[0]!;
  const d = mainDish(tools, lightest);
  const examples = [...new Set(poolOf(alt).map((c) => (c.lines.find((l) => !l.side && !SIDE.has(l.hit.dish.course)) ?? c.lines[0])!.hit.dish.name))].slice(0, 2);
  const facts = d ? `${SPICE_WORD[d.spiceLevel]}, serves ${d.serves}, ${rupees(lightest.bill.grandTotalPaise)} all in` : `${rupees(lightest.bill.grandTotalPaise)} all in`;
  th.focus = d ? { dishId: d.id, optionId: lightest.optionId, why: "compare" } : th.focus;
  th.offers = [
    { label: "switch to light", kind: "switch", request: dishless },
    { label: normalise(`lightest ${th.topic}`), kind: "focus", optionId: lightest.optionId },
    { label: "keep these", kind: "keep" },
  ];
  return {
    text: `${cap(th.topic)} isn't really light. The lightest here is the ${nameAt(tools, lightest)} (${facts}). Or shall I switch to light food, like ${orWords(examples)}?`,
    highlight: lightest.optionId,
    suggestions: [`Lightest ${th.topic}`, "Switch to light", "Keep these"],
  };
}

// ---------------------------------------------------------------------------
// Unsure (§2.5): at most two questions, then food
// ---------------------------------------------------------------------------

const Q1 = { text: "Hungry for something rich, or something light?", chips: ["Rich", "Light", "Surprise me"] };
const Q2 = { text: "Rice, bread or a bowl?", chips: ["Rice", "Bread", "Bowl"] };

const SHAPE: Record<string, { keywords: string[]; say: string }> = {
  rice: { keywords: ["biryani", "pulao", "rice", "khichdi", "bisi bele"], say: "rice" },
  bread: { keywords: ["paratha", "kulcha", "bhature", "thali", "parotta", "puri"], say: "bread" },
  bowl: { keywords: ["bowl", "khichdi", "noodles", "soup", "salad", "ramen"], say: "bowl" },
};

function startAsking(ctx: PlanContext): AgentReply {
  const { tools } = ctx;
  const th: Thread = {
    request: { kind: "order", keywords: [], allergens: [] },
    topic: "your pick",
    noun: "picks",
    food: false,
    pages: [],
    seen: new Set(),
    dismissed: new Set(),
    poolSize: 0,
    asking: { step: 1, answers: {} },
  };
  tools.state.thread = th;
  tools.state.lastOptionIds = [];
  return { text: Q1.text, suggestions: Q1.chips };
}

function answerAsking(ctx: PlanContext, th: Thread, t: string): AgentReply | undefined {
  const a = th.asking!;
  const s = core(t).replace(/^(?:something |kuch |i want |i d like |maybe )/, "");
  let surprise = /^(?:surprise me|not sure surprise me|anything|kuch bhi|you choose|you pick|you decide|either|dont know|don t know|not sure)$/.test(s);
  if (a.step === 1 && !surprise) {
    if (/^(?:rich|heavy|filling|indulgent|creamy|rich one|pet bhar)$/.test(s)) a.answers.heavy = true;
    else if (/^(?:light|lighter|halka|halki|light one|healthy)$/.test(s)) a.answers.light = true;
    else return undefined; // not an answer: the old path reads it (a typed food starts its own thread)
    a.step = 2;
    return { text: Q2.text, suggestions: Q2.chips };
  }
  if (a.step === 2 && !surprise) {
    const k = /^(?:rice|chawal)$/.test(s) ? "rice" : /^(?:bread|roti|naan)$/.test(s) ? "bread" : /^(?:bowl|a bowl)$/.test(s) ? "bowl" : undefined;
    if (!k) {
      if (/^(?:surprise me|anything)$/.test(s)) surprise = true;
      else return undefined;
    } else {
      // Rich rice is biryani and pulao, never curd rice; light rice is the other way round.
      a.answers.keywords = k === "rice" && a.answers.heavy ? ["biryani", "pulao", "ghee rice", "bisi bele"] : k === "rice" && a.answers.light ? ["curd rice", "khichdi", "lemon rice", "pulao"] : SHAPE[k]!.keywords;
      th.label = `${a.answers.heavy ? "rich " : a.answers.light ? "light " : ""}${SHAPE[k]!.say} dishes`;
    }
  }
  if (surprise && !th.label) th.label = a.answers.light ? "light dishes" : a.answers.heavy ? "rich dishes" : "picks for you";
  const req: ParsedRequest = { kind: "order", keywords: [], allergens: [], ...a.answers };
  let reply = replyForRequest(ctx, req);
  // A light bowl may not exist: keep the shape's spirit and drop the mood before giving up.
  if (!reply.options?.length && req.keywords.length && (req.light || req.heavy)) {
    const looser: ParsedRequest = { ...req, light: undefined, heavy: undefined };
    const r2 = replyForRequest(ctx, looser);
    if (r2.options?.length) reply = r2;
  }
  const used = ctx.tools.state.lastRequest as ParsedRequest;
  const label = th.label;
  if (reply.options?.length) {
    const nt = newThread(ctx, used, reply.options, label);
    nt.food = false;
    nt.topic = label ?? nt.topic;
    nt.noun = label ?? nt.noun;
    const n = reply.options.length;
    const hero = reply.options[0]!;
    return withThreadChips(ctx, { ...reply, text: `${n} ${label ?? "picks"}${/for you$/.test(label ?? "") ? "" : " near you"}. Best for you: ${nameAt(ctx.tools, hero)}, ${rupees(hero.bill.grandTotalPaise)} all in.${reply.filtered ? ` ${reply.filtered}` : ""}` });
  }
  ctx.tools.state.thread = undefined;
  return reply;
}

/** For the agent: a deictic question ("is it spicy?") with no focus of its own reads the thread's focus. */
export function threadFocusFor(tools: GuardedTools, raw: string): ChatFocus | undefined {
  const th = getThread(tools);
  if (!th) return undefined;
  const t = clean(raw);
  if (!/\b(?:it|this|that|that one|this one|ye|yeh|wo|woh|isme|iska|iske)\b/.test(t)) return undefined;
  if (/\b(?:first|second|third|fourth|last|pehla|doosra|teesra|1st|2nd|3rd)\b/.test(t)) return undefined;
  if (th.focus) return th.focus.optionId && liveCard(tools, th.focus.optionId) ? { optionId: th.focus.optionId } : { dishId: th.focus.dishId };
  // Round 15 (decision 0011 §3): right after a list, "it" is the highlighted card, else the hero (best match).
  const card = targetCard(tools);
  return card ? { optionId: card.optionId } : undefined;
}

/** What "it" means with no focus: the highlighted card on screen, else the hero of the page on screen. */
export function targetCard(tools: GuardedTools): OptionCard | undefined {
  const th = getThread(tools);
  if (th?.focus?.optionId) {
    const f = liveCard(tools, th.focus.optionId);
    if (f && tools.state.lastOptionIds.includes(f.optionId)) return f;
  }
  const h = talk(tools.state).highlight;
  const hc = h ? liveCard(tools, h) : undefined;
  if (hc && tools.state.lastOptionIds.includes(hc.optionId)) return hc;
  const first = pageIds(tools.state)[0];
  return first ? liveCard(tools, first) : undefined;
}

export { getThread, onScreen, liveCard, mainDish, nameAt };

/** Typed "start fresh" / "start over" / "new search": the same as the ✕ on the anchor. */
// Round 36: "let's start again", "reset everything", "sab reset karo" start over too.
export const START_FRESH = /^(?:(?:lets |let s |let us )?start (?:fresh|over|again|from scratch)|fresh start|new search|start a new search|reset(?: (?:it|this|all|everything))?|clear(?: (?:it|this|all|everything))?|forget everything|sab (?:reset|clear) (?:karo|kar do)|naye se|shuru se|phir se shuru)$/;

export function isStartFresh(raw: string): boolean {
  return START_FRESH.test(core(clean(raw)));
}

/**
 * Round 13: "Start fresh". The thread ends: the ask, pages, focus, offers, the last request and the cards
 * on screen go, so the next message starts clean ("more" has nothing to add to, "cheaper" has nothing to
 * refine). Conversation-level facts stay: diet, allergies said in chat, dismissals, allergy confirmation.
 */
export function startFresh(tools: GuardedTools): AgentReply {
  const st = tools.state;
  st.thread = undefined;
  st.lastRequest = undefined;
  st.lastOptionIds = [];
  st.lastCards = undefined;
  st.pending = undefined;
  st.lastAsked = undefined;
  st.lastClose = undefined;
  st.lastDismissal = undefined;
  st.tweaksSpent = [];
  // Round 27: the ✕ also ends what was asked for (rating, budget, dish) and any open offer, so nothing carries
  // into the new request. Diet stays: it only ever tightens.
  const s24 = (st as { s24?: { ask?: object; offer?: unknown; pick?: unknown; lastOffer?: unknown; spiceNum?: boolean } }).s24;
  if (s24) {
    s24.ask = {};
    s24.offer = undefined;
    s24.pick = undefined;
    s24.lastOffer = undefined;
    s24.spiceNum = undefined;
  }
  return { text: "Fresh start. What are you hungry for?", suggestions: ["Something light", "Biryani", "Surprise me"], thread: null };
}

export function hasThread(tools: GuardedTools): boolean {
  return !!getThread(tools);
}

export type { ReplyAction };
