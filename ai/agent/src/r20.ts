// Round 20 (docs/research/0009): a real user's test and interview. Owner: Liang.
// Restaurant search, sorts that are never names, more of the same, the yes to "want the others?", category
// chips for an open start, reviews summarised, past orders, why the list is in this order, warm short starts,
// and the honest "no offers" answer (Sahil, round 20: we have no offers, coupons or discounts).
// In code, ₹0, every mode. Every dish card still comes from the planner and a quote; every ₹ said is a quote's
// (restaurant cards show menu prices from the service); diet and allergens are re-checked on everything shown.
import type { AgentReply, Dish, DishHit, OptionCard, Reason, RestaurantCard, RestaurantReview } from "@newworld/orders/types";
import { formatEta, isSafe, rupees, stop, type GuardedTools } from "./guard.ts";
import { cardMain, collectHits, languageContext, parseRequest, replyForRequest, usualCard, type ParsedRequest, type PlanContext } from "./rules.ts";
import { getThread, liveCard, moreReply, onScreen } from "./thread.ts";
import { currentCard, namedCard } from "./voice.ts";
import { talk } from "./page.ts";
import { DISH_FORMS } from "./language/lexicon.ts";
import { ist, slotOf } from "./nudge.ts";
import { annotateTrust } from "./trust.ts";
import { SORT_SAY, chainIn, historyAsk, isMoreSame, isOfferAsk, isOpenStart, isOrderWhy, isPlaceAsk, isReviewAsk, isWhichSort, othersYes, sortAsk, wantsSpecialist, words20, type SortKey } from "./ask20.ts";

// ---------------------------------------------------------------------------
// Conversation memory (plain JSON)
// ---------------------------------------------------------------------------

export interface R20State {
  /** Restaurant cards on screen (cleared when dish cards replace them). */
  places?: Array<{ restaurantId: string; name: string; distanceKm: number; eta: { minMinutes: number; maxMinutes: number }; rating?: number; ratingCount?: number }>;
  /** The food the places were for ("burger"), so picking one shows its burgers. */
  placeForm?: string;
  /** An offer we made in words ("Want to hear about the other 4?"), so a yes does it. `turn`: when it was made. */
  offer?: { kind: "others" | "place"; turn: number; restaurantId?: string };
  /** "Shall I open the bill for the X?" (Sahil's live test): a "yes" next turn opens it. */
  billOffer?: { optionId: string; turn: number };
}

export function r20(state: GuardedTools["state"]): R20State {
  const s = state as GuardedTools["state"] & { r20?: R20State };
  s.r20 ??= {};
  return s.r20;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function list(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

function spokenOf(s: string): string {
  return s.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees").replace(/(\w)\.(?=\s|$)(?<!\d\.)/g, "$1.").replace(/ Co\./g, " Co").replace(/[“”"]/g, "");
}

export interface Turn20 {
  reply: AgentReply;
  /** The cards on screen did not change (an answer about them). */
  keep?: boolean;
  /** Already shaped here (pick, runner-ups, reasons, text): the advisor's list shaping must not run. */
  own?: boolean;
  /** A "more" batch (appended under the list). */
  more?: boolean;
  /** Words to put before the shaped list's line ("At Smash & Bun: "). */
  prefix?: string;
  /** Replaces the shaped list's line. */
  lead?: (r: AgentReply) => AgentReply;
}

export interface Ctx20 extends PlanContext {
  now: Date;
  focusId?: string;
}

// ---------------------------------------------------------------------------
// The dispatcher: runs after the injection check, before the voice, advisor and general paths
// ---------------------------------------------------------------------------

export function turn20(ctx: Ctx20, raw: string, opts: { hasCards: boolean; countAsked?: boolean }): Turn20 | undefined {
  const { tools } = ctx;
  const st = tools.state;
  const mem = r20(st);
  const turn = talk(st).turns ?? 0;
  const offer = mem.offer && mem.offer.turn === turn - 1 ? mem.offer : undefined;
  const screen = onScreen(tools);

  // The yes to an offer we made in words: "Want to hear about the other 4?" -> "Yes, please show me other 4".
  const oy = othersYes(raw);
  const yes = /^(?:yes|yeah|yep|yup|sure|haan|han|ha|ji|haan ji|ok|okay|yes please|go ahead|please do|tell me)$/.test(words20(raw));
  if (offer?.kind === "place" && yes && offer.restaurantId) return placeDishes(ctx, offer.restaurantId);
  if ((oy && screen.length >= 2) || (offer?.kind === "others" && yes && screen.length >= 2)) return othersReply(ctx, screen, oy?.n);

  // Offers: we have none. Say so, then the best value (the cheapest that fits, under the budget if one was said).
  if (isOfferAsk(raw)) return noOffers(ctx, raw);

  const hist = historyAsk(raw);
  if (hist) {
    const r = historyReply(ctx, raw, hist);
    if (r) return r;
  }
  if (isOrderWhy(raw) && (screen.length || mem.places?.length)) return orderWhy(ctx, screen);
  if (isReviewAsk(raw)) {
    const r = reviewReply(ctx, raw, screen);
    if (r) return r;
  }

  const sort = sortAsk(raw);
  // A restaurant on screen picked by position or name: its fitting dishes.
  if (mem.places?.length && !(sort && isWhichSort(raw))) {
    const rid = placePicked(tools, raw, mem);
    if (rid) return placeDishes(ctx, rid);
  }

  const chain = chainIn(raw);
  if (isPlaceAsk(raw) || chain || kitchenOnly(tools, raw)) {
    const r = placesReply(ctx, raw, sort);
    if (r) return r;
  }
  // "Which is the nearest one?": a question about what is on screen, answered with the basis. Never a name.
  if (sort && isWhichSort(raw) && !parseRequest(raw, tools.customer.tasteProfile.spiceLevel).keywords.length) {
    const r = whichSort(ctx, sort, screen, mem);
    if (r) return r;
  }
  // "Sort by rating", "show by delivery time", "nearest first": re-rank the thread's ask.
  if (sort && !opts.countAsked) {
    const p = parseRequest(raw, tools.customer.tasteProfile.spiceLevel);
    const th = getThread(tools);
    if (!p.keywords.length && !p.dishForms?.length && th && (screen.length || mem.places?.length)) {
      if (mem.places?.length && !screen.length) {
        const r = placesReply(ctx, mem.placeForm ?? "", sort);
        if (r) return r;
      }
      return { reply: replyForRequest(ctx, { ...th.request, kind: "order", sortBy: sort, cheapest: sort === "cheapest" || undefined, cheaper: false, different: false }) };
    }
  }
  if (isMoreSame(raw)) {
    const th = getThread(tools);
    if (th && th.request.kind === "order") {
      const r = moreReply(ctx, th, 3, false);
      // "3 more burgers" for a paneer-burger ask says "3 more paneer burgers".
      const qual = th.request.keywords.filter((k) => k !== th.topic && !(th.request.dishForms ?? []).includes(k) && k.length > 2)[0];
      const text = qual && th.food ? r.text.replace(new RegExp(`^(\\d+|The last(?: \\d+)?) more ${th.noun}\\b|^(\\d+) more ${th.noun}\\b`), (m) => m.replace(th.noun, `${qual} ${th.noun}`)) : r.text;
      return { reply: { ...r, text }, more: !!r.options?.length };
    }
    if (mem.places?.length) return placesReply(ctx, mem.placeForm ?? "", undefined, mem.places.map((p) => p.restaurantId)) ?? undefined;
  }
  if (isOpenStart(raw) && !(screen.length && /^kuch bhi$/.test(words20(raw)))) return categories(ctx);
  return undefined;
}

// ---------------------------------------------------------------------------
// Restaurants
// ---------------------------------------------------------------------------

const PLACE_WORDS = /\b(?:proper|real|actual|authentic|dedicated|good|best|famous|top|nearest|closest|nearby|near me|place|places|restaurant|restaurants|joint|joints|outlet|outlets|shop|shops|kitchen|kitchens|spot|spots|cafe|cafes|show me|can you|could you|please|the|a|an|some|any|i want|no|which|where|is|are|do|does|serve|serves|make|makes|have|has)\b/g;

function kitchenNames(tools: GuardedTools): Array<{ id: string; name: string; cuisines: string[] }> {
  const near = tools.kitchensNearby();
  if (near) return near;
  const seen = new Map<string, { id: string; name: string; cuisines: string[] }>();
  for (const h of collectHits(tools, { kind: "order", keywords: [], allergens: [] })) if (!seen.has(h.restaurant.id)) seen.set(h.restaurant.id, { id: h.restaurant.id, name: h.restaurant.name, cuisines: h.restaurant.cuisines });
  return [...seen.values()];
}

const NAME_STOP = new Set(["the", "and", "co", "of", "a", "kitchen", "house", "cafe", "company", "&"]);

/** A kitchen named in the words ("Smash & Bun", "smash and bun"), or undefined. */
export function namedKitchen(tools: GuardedTools, raw: string): { id: string; name: string } | undefined {
  const t = ` ${words20(raw)} `;
  let best: { id: string; name: string; n: number } | undefined;
  for (const k of kitchenNames(tools)) {
    const all = words20(k.name).split(" ").filter((w) => w && !NAME_STOP.has(w));
    // "Griddle & Grind" names "Griddle & Grind Burgers": the food word in a name is optional when others remain.
    const core = all.filter((w) => !DISH_FORMS.has(w) && !DISH_FORMS.has(w.replace(/s$/, "")));
    const food = (w: string) => parseRequest(w, 2).keywords.length > 0;
    const ws = core.length && core.some((w) => !/^(?:for|one|two|my|your|our|just|only|mini|big|little|good|best|real|daily|fresh|hot|the|in|a|box)$/.test(w) && !food(w)) ? core : all;
    if (!ws.length || (ws.length === 1 && (food(ws[0]!) || all.length > 1))) continue;
    if (ws.every((w) => t.includes(` ${w} `) || t.includes(` ${w.replace(/s$/, "")} `)) && (!best || ws.length > best.n)) best = { id: k.id, name: k.name, n: ws.length };
  }
  return best ? { id: best.id, name: best.name } : undefined;
}

/** "Show me Smash & Bun": a kitchen named with no food asked ("biryani from Saffron Handi" is its biryanis). */
function kitchenOnly(tools: GuardedTools, raw: string): boolean {
  const k = namedKitchen(tools, raw);
  if (!k) return false;
  // "biryani for one" is food, not the kitchen "Biryani For One": a name needs a word that is not food or filler.
  const distinct = words20(k.name).split(" ").filter((w) => w && !NAME_STOP.has(w) && !DISH_FORMS.has(w) && !DISH_FORMS.has(w.replace(/s$/, "")) && !/^(?:for|one|two|my|your|our|just|only|mini|big|little|good|best|real|daily|fresh|hot|spicy|the)$/.test(w));
  if (!distinct.length) return false;
  // "burgers from Griddle & Grind", "biryani at Saffron Handi": food from a kitchen (the from-kitchen path).
  if (/\b(?:from|at|of|se|ka|ki|ke)\b/.test(words20(raw))) return false;
  let t = ` ${words20(raw)} `;
  for (const w of words20(k.name).split(" ")) {
    const before = t;
    t = t.replace(` ${w} `, " ");
    if (t === before && /s$/.test(w)) t = t.replace(` ${w.slice(0, -1)} `, " ");
  }
  t = t.replace(/\b(?:show me|show|open|tell me about|what about|how about|take me to|go to|from|at|the|please|can you|could you|and)\b/g, " ").trim();
  return t === "";
}

function formOf(p: ParsedRequest, raw: string): string | undefined {
  const f = p.dishForms?.[0] ?? p.keywords.find((k) => DISH_FORMS.has(k));
  if (f) return f;
  const rest = words20(raw).replace(PLACE_WORDS, " ").replace(/\s+/g, " ").trim();
  return p.keywords.find((k) => rest.includes(k)) ?? undefined;
}

function plural(w: string): string {
  return /s$/.test(w) || / /.test(w) ? w : `${w}s`;
}

/** Restaurant cards from the service, or built from the guarded menu search when it has no restaurant search. */
function buildPlaces(ctx: PlanContext, q: { form?: string; name?: string; rid?: string; sort: SortKey; limit: number; minPaise?: number; maxPaise?: number }): RestaurantCard[] {
  const { tools } = ctx;
  const svcSort = q.sort === "rating" || q.sort === "fastest" ? q.sort : "nearest";
  const fromSvc = tools.restaurantCards({ ...(q.form ? { dishForm: q.form } : {}), ...(q.name ? { name: q.name } : {}), sort: svcSort, limit: 20, ...(q.minPaise ? { minPricePaise: q.minPaise } : {}), ...(q.maxPaise ? { maxPricePaise: q.maxPaise } : {}) });
  if (fromSvc) return fromSvc;
  // Fallback (the eval's fake service): the same guarded search the planner uses, grouped by kitchen.
  const req: ParsedRequest = { kind: "order", keywords: q.form ? [q.form] : [], dishForms: q.form ? [q.form] : undefined, allergens: [], ...(q.rid ? { onlyRestaurantIds: [q.rid] } : {}) };
  const re = q.form ? new RegExp(`(?:^|[^a-z])${q.form.replace(/s$/, "")}`, "i") : undefined;
  const byR = new Map<string, DishHit[]>();
  for (const h of collectHits(tools, req)) {
    if (!h.dish.available || !isSafe(h.dish, tools.customer, tools.state)) continue;
    if (re && !re.test(`${h.dish.name} ${h.dish.tags.join(" ")}`)) continue;
    if (q.minPaise && h.dish.pricePaise < q.minPaise) continue;
    if (q.maxPaise && h.dish.pricePaise > q.maxPaise) continue;
    if (!["main", "combo", "rice", "starter"].includes(h.dish.course) && q.form === undefined) continue;
    const arr = byR.get(h.restaurant.id) ?? [];
    arr.push(h);
    byR.set(h.restaurant.id, arr);
  }
  const out: RestaurantCard[] = [];
  for (const [rid, hs] of byR) {
    const r = tools.restaurant(rid);
    if (!r) continue;
    if (q.rid ? rid !== q.rid : q.name && !words20(q.name).split(" ").every((w) => words20(r.name).includes(w))) continue;
    const km = hs[0]!.distanceKm;
    const top = [...hs].sort((a, b) => (b.dish.rating ?? 0) - (a.dish.rating ?? 0) || (b.dish.ordersThisWeek ?? 0) - (a.dish.ordersThisWeek ?? 0)).slice(0, 3);
    const base = r.prepTimeMinutes + Math.ceil(Math.round(km * 4 * 1000) / 1000) + 5;
    out.push({
      restaurantId: rid,
      name: r.name,
      cuisines: r.cuisines,
      distanceKm: km,
      eta: { minMinutes: base, maxMinutes: base + 10 },
      ...(r.rating !== undefined ? { rating: r.rating, ratingCount: r.ratingCount } : {}),
      topDishes: top.map((h) => ({ dishId: h.dish.id, name: h.dish.name, priceRupees: Math.round(h.dish.pricePaise / 100), ...(h.dish.rating !== undefined ? { rating: h.dish.rating } : {}) })),
    });
  }
  return out;
}

function specialist(c: RestaurantCard, form: string | undefined): boolean {
  if (!form) return false;
  const f = form.replace(/s$/, "");
  return c.cuisines.some((x) => x.toLowerCase().includes(f));
}

function sortPlaces(cards: RestaurantCard[], sort: SortKey | undefined, form: string | undefined): RestaurantCard[] {
  const val = (c: RestaurantCard): number => {
    switch (sort) {
      case "nearest":
        return c.distanceKm;
      case "fastest":
        return c.eta.maxMinutes * 100 + c.distanceKm;
      case "cheapest":
        return Math.min(...c.topDishes.map((d) => d.priceRupees));
      case "popular":
        return -(c.ratingCount ?? 0);
      default:
        // Best for you: rated first (unrated last), then nearer.
        return -(c.rating ?? 0) * 100 + c.distanceKm;
    }
  };
  return cards.map((c, i) => ({ c, i })).sort((a, b) => Number(specialist(b.c, form)) - Number(specialist(a.c, form)) || val(a.c) - val(b.c) || a.i - b.i).map((x) => x.c);
}

function placeReasons(c: RestaurantCard, form: string | undefined, sort: SortKey | undefined, first: RestaurantCard | undefined): Reason[] {
  const out: Reason[] = [];
  if (specialist(c, form)) out.push({ kind: "known_for", claim: `${cap(plural(form!))} are their thing`, evidence: `Cuisine: ${c.cuisines.slice(0, 2).join(", ")}` });
  if (sort === "nearest" || (first && c.restaurantId === first.restaurantId && sort !== "rating")) out.push({ kind: "fast", claim: `${c.distanceKm} km away`, evidence: `${formatEta(c)} to your door` });
  if (c.rating !== undefined && c.ratingCount) out.push({ kind: "top_nearby", claim: `Rated ${c.rating}`, evidence: `${c.ratingCount.toLocaleString("en-IN")} ratings` });
  return out.slice(0, 3);
}

/**
 * Review r20: "X is the nearest" only when it is; specialists first can put a nearer café below it
 * ("the nearest burger specialist"). Every word true against the cards it came with.
 */
function superlative(cards: RestaurantCard[], first: RestaurantCard, sort: SortKey | undefined, form: string | undefined): string {
  if (sort !== "nearest" && sort !== "fastest") return "my pick";
  const key = (c: RestaurantCard) => (sort === "nearest" ? c.distanceKm : c.eta.maxMinutes);
  const word = sort === "nearest" ? "the nearest" : "the quickest";
  // Specialists are sorted first, so a nearer non-specialist may sit below or beyond the cards.
  if (specialist(first, form)) return `${word} ${form!.replace(/s$/, "")} specialist`;
  return cards.every((c) => key(first) <= key(c)) ? word : "my pick";
}

/**
 * "The nearest burger place", "a proper burger place", "good burger restaurants", "show me Smash & Bun", "which
 * places do biryani", "McDonald's" (we don't list chains: similar places of ours, never invented). Specialists
 * first (cuisine has the food), then the sort asked; top dishes fit the diet and allergies.
 */
export function placesReply(ctx: PlanContext, raw: string, sort: SortKey | undefined, exclude: string[] = []): Turn20 | undefined {
  const { tools } = ctx;
  const st = tools.state;
  const mem = r20(st);
  const p = parseRequest(raw, tools.customer.tasteProfile.spiceLevel, languageContext(tools, ctx.clock?.()));
  const chain = chainIn(raw);
  const named = chain ? undefined : namedKitchen(tools, raw);
  const th = getThread(tools);
  const form = chain?.form ?? formOf(p, raw) ?? (named ? undefined : raw === "" ? mem.placeForm : th?.food ? th.topic : undefined);
  const limit = 3;
  let cards = buildPlaces(ctx, { form: named ? undefined : form, name: named?.name, rid: named?.id, sort: sort ?? "rating", limit, minPaise: p.minBudgetPaise, maxPaise: p.budgetPaise });
  if (named) cards = cards.filter((c) => c.restaurantId === named.id);
  if (!named && !form && !sort) return undefined;
  cards = sortPlaces(cards.filter((c) => !exclude.includes(c.restaurantId)), sort, form).slice(0, named ? 1 : limit);
  const what = form ? `${form} places` : "places";
  if (!cards.length) {
    if (named) return { reply: { text: `${named.name} has nothing that fits you open right now.`, suggestions: ["Something else", "Surprise me"] } };
    if (exclude.length) return { reply: { text: `That's every ${what.replace(/s$/, "")} near you that fits you.`, suggestions: ["Show their dishes", "Something else"] } };
    return { reply: { text: `I can't find ${form ? `a ${form} place` : "a place"} near you that fits you right now.`, suggestions: ["Something else", "Surprise me"] } };
  }
  const first = cards[0]!;
  for (const c of cards) c.reasons = placeReasons(c, form, sort, first);
  mem.places = cards.map((c) => ({ restaurantId: c.restaurantId, name: c.name, distanceKm: c.distanceKm, eta: c.eta, rating: c.rating, ratingCount: c.ratingCount }));
  mem.placeForm = form;
  mem.offer = { kind: "place", turn: talk(st).turns ?? 0, restaurantId: first.restaurantId };
  st.lastOptionIds = [];
  const fact = (c: RestaurantCard) => `${c.name} (${c.distanceKm} km${c.rating !== undefined ? `, rated ${c.rating}` : ""})`;
  let lead: string;
  const spec = !!form && cards.some((c) => specialist(c, form));
  const said = sort ? (spec && cards.some((c) => !specialist(c, form)) ? `${form} specialists first, then ${SORT_SAY[sort].replace(/ first$/, "")}` : SORT_SAY[sort]) : spec ? "specialists first" : "highest rated first";
  if (named) lead = `${first.name}: ${first.distanceKm} km away, ${formatEta(first)}${first.rating !== undefined ? `, rated ${first.rating}` : ""}.`;
  else if (chain) lead = `We don't list ${chain.name}. Here are similar ${what} near you, ${said}: ${list(cards.map(fact))}.`;
  else {
    const ack = wantsSpecialist(raw) && form ? `I hear you: a proper ${form} place. ` : "";
    lead = `${ack}${cap(what)} near you, ${said}: ${list(cards.map(fact))}.`;
  }
  const dishes = first.topDishes.slice(0, 2).map((d) => d.name);
  const tail = named ? ` Try the ${list(dishes)}.` : "";
  const ask = named ? `Want to see what fits you there?` : `Want to see its ${form ? plural(form) : "menu"}?`;
  return {
    reply: {
      text: `${lead}${tail} Tap a place to see its menu.`.replace(/\.\./g, "."),
      restaurants: cards,
      spoken: spokenOf(named ? `${first.name} is ${first.distanceKm} km away. ${ask}` : `${chain ? `We don't list ${chain.name}. ` : ""}${first.name} is ${superlative(cards, first, sort, form)}, ${first.distanceKm} km away. ${ask}`),
      suggestions: [named ? `Show ${first.name}` : "The first place", "Nearest first", "Highest rated first"].filter((x) => !(sort === "nearest" && x === "Nearest first") && !(sort === "rating" && x === "Highest rated first")).slice(0, 3),
    },
    keep: false,
  };
}

/** "The second place", "the first one", "Smash & Bun", "Show Smash & Bun" while restaurant cards are on screen. */
function placePicked(tools: GuardedTools, raw: string, mem: R20State): string | undefined {
  const t = words20(raw);
  const places = mem.places ?? [];
  const ord = /\b(?:(first|1st|pehla|pehli)|(second|2nd|dusra|doosra)|(third|3rd|teesra)|(last))\b/.exec(t);
  if (ord && /\b(?:place|one|restaurant|kitchen|wala|wali|option|joint)\b|^(?:the )?(?:first|second|third|last)$/.test(t) && !/\b(?:dish|burger|pizza|biryani)\b/.test(t)) {
    const i = ord[1] ? 0 : ord[2] ? 1 : ord[3] ? 2 : places.length - 1;
    return places[i]?.restaurantId;
  }
  for (const p of places) {
    const ws = words20(p.name).split(" ").filter((w) => w && !NAME_STOP.has(w));
    if (ws.length && ws.every((w) => ` ${t} `.includes(` ${w} `) || ` ${t} `.includes(` ${w.replace(/s$/, "")} `))) return p.restaurantId;
  }
  return undefined;
}

/** A kitchen's dishes that fit the ask (the from-kitchen path, round 15/17): its burgers, or its best fits. */
export function placeDishes(ctx: PlanContext, rid: string): Turn20 {
  const { tools } = ctx;
  const mem = r20(tools.state);
  const form = mem.placeForm;
  const name = tools.restaurantName(rid);
  const req: ParsedRequest = { kind: "order", keywords: form ? [form] : [], ...(form && DISH_FORMS.has(form) ? { dishForms: [form] } : {}), allergens: [], onlyRestaurantIds: [rid] };
  let reply = replyForRequest(ctx, req);
  if (!reply.options?.length && form) reply = replyForRequest(ctx, { ...req, keywords: [], dishForms: undefined, kindAsk: undefined });
  mem.places = undefined;
  mem.offer = undefined;
  return { reply, prefix: `At ${name}: ` };
}

// ---------------------------------------------------------------------------
// Sorts asked as a question about the screen
// ---------------------------------------------------------------------------

function whichSort(ctx: Ctx20, sort: SortKey, screen: OptionCard[], mem: R20State): Turn20 | undefined {
  const { tools } = ctx;
  if (mem.places?.length && !screen.length) {
    const ps = [...mem.places];
    const val = (p: NonNullable<R20State["places"]>[number]) => (sort === "nearest" ? p.distanceKm : sort === "fastest" ? p.eta.maxMinutes : sort === "rating" || sort === "popular" ? -(sort === "rating" ? (p.rating ?? 0) : (p.ratingCount ?? 0)) : 0);
    const w = ps.sort((a, b) => val(a) - val(b))[0]!;
    const fact = sort === "nearest" ? `${w.distanceKm} km away` : sort === "fastest" ? `${w.eta.minMinutes}–${w.eta.maxMinutes} min to you` : w.rating !== undefined ? `rated ${w.rating} by ${(w.ratingCount ?? 0).toLocaleString("en-IN")} people` : "no ratings yet";
    const word = { nearest: "the nearest", fastest: "the quickest to you", rating: "the highest rated", popular: "the most rated", cheapest: "the cheapest" }[sort];
    mem.offer = { kind: "place", turn: talk(tools.state).turns ?? 0, restaurantId: w.restaurantId };
    return { reply: { text: `${w.name} is ${word}: ${fact}. Want to see what fits you there?`, suggestions: [`Show ${w.name}`, "Nearest first", "Highest rated first"] }, keep: true };
  }
  if (screen.length >= 2) {
    const val = (c: OptionCard): number => {
      const d = cardMain(tools, c);
      switch (sort) {
        case "nearest":
          return tools.distanceKm(c.restaurant.id);
        case "fastest":
          return c.eta.maxMinutes * 1000 + c.eta.minMinutes;
        case "cheapest":
          return c.bill.grandTotalPaise;
        case "rating":
          return -(d?.rating ?? 0);
        case "popular":
          return -(d?.ordersThisWeek ?? 0);
      }
    };
    const w = screen.map((c, i) => ({ c, i })).sort((a, b) => val(a.c) - val(b.c) || a.i - b.i)[0]!.c;
    const d = cardMain(tools, w);
    const name = `the ${d?.name ?? w.headline} from ${w.restaurant.name}`;
    const fact =
      sort === "nearest" ? `${tools.distanceKm(w.restaurant.id)} km away, ${formatEta(w)}`
      : sort === "fastest" ? `${formatEta(w)} to you`
      : sort === "cheapest" ? `${rupees(w.bill.grandTotalPaise)} all in`
      : sort === "rating" ? (d?.rating !== undefined && d.ratingCount ? `rated ${d.rating} by ${d.ratingCount.toLocaleString("en-IN")} people` : "no ratings yet")
      : d?.ordersThisWeek ? `${d.ordersThisWeek.toLocaleString("en-IN")} orders this week` : "no order numbers yet";
    const word = { nearest: "the nearest", fastest: "the quickest to you", cheapest: "the cheapest", rating: "the highest rated", popular: "the most ordered" }[sort];
    const text = stop(`${cap(name)} is ${word} of these: ${fact}`);
    return { reply: { text, spoken: spokenOf(text), highlight: w.optionId, suggestions: [`${cap(SORT_SAY[sort])}`, "Why this?", "Show more"] }, keep: true };
  }
  const th = getThread(tools);
  if (th && th.request.kind === "order") return { reply: replyForRequest(ctx, { ...th.request, sortBy: sort, cheapest: sort === "cheapest" || undefined, cheaper: false, different: false }) };
  if (sort === "nearest" || sort === "rating" || sort === "fastest") return placesReply(ctx, "", sort);
  return undefined;
}

// ---------------------------------------------------------------------------
// The lead line for a list the customer constrained or sorted (called by shapeList)
// ---------------------------------------------------------------------------

/** The pick named with one fact, used in lead lines. */
function named(tools: GuardedTools, c: OptionCard): string {
  const d = cardMain(tools, c);
  return `the ${d?.name ?? c.headline} from ${c.restaurant.name}`;
}

function shortName(tools: GuardedTools, c: OptionCard): string {
  return cardMain(tools, c)?.name ?? c.headline;
}

function sortFact(tools: GuardedTools, c: OptionCard, key: SortKey, long = false): string {
  const d = cardMain(tools, c);
  switch (key) {
    case "nearest":
      return `${tools.distanceKm(c.restaurant.id)} km`;
    case "fastest":
      return formatEta(c);
    case "cheapest":
      return `${rupees(c.bill.grandTotalPaise)} all in`;
    case "rating":
      return d?.rating !== undefined ? (long && d.ratingCount ? `rated ${d.rating} by ${d.ratingCount.toLocaleString("en-IN")} people` : `${d.rating}`) : "no rating yet";
    case "popular":
      return d?.ordersThisWeek ? `${d.ordersThisWeek.toLocaleString("en-IN")} orders this week` : "no order numbers yet";
  }
}

/**
 * Round 20: the line for a list under a time limit, a floor, a sort or "something new". Undefined when the ask
 * has none of these (the advisor's own line stands). `head` is the advisor's count head ("Here are 5 burgers.").
 */
export function leadFor(ctx: PlanContext, req: ParsedRequest | undefined, cards: OptionCard[], o: { before?: ParsedRequest; head?: string; asked?: number; clause?: string }): { text: string; spoken: string } | undefined {
  const { tools } = ctx;
  if (!req || !cards.length) return undefined;
  const hero = cards[0]!;
  const rest = cards.slice(1);
  const clause = o.clause ? `, ${o.clause}` : "";
  const counted = o.asked && o.head ? o.head.replace(/\.$/, "") : "";
  if (req.etaMissed) {
    const text = `Nothing near you can get here within ${req.etaMissed} min. The quickest is ${formatEta(hero)}: ${named(tools, hero)}${clause}.`;
    return { text, spoken: spokenOf(`Nothing near you can get here within ${req.etaMissed} minutes. The quickest is ${named(tools, hero)}, ${hero.eta.minMinutes} to ${hero.eta.maxMinutes} minutes.`) };
  }
  if (req.sortBy && req.sortBy !== "cheapest") {
    const say = SORT_SAY[req.sortBy];
    const others = rest.map((c) => `${shortName(tools, c)} ${sortFact(tools, c, req.sortBy!)}`);
    let text: string;
    if (counted) text = `${counted}, ${say}: ${list([`${shortName(tools, hero)} ${sortFact(tools, hero, req.sortBy)}`, ...others])}. ${cap(named(tools, hero))} leads.`;
    else text = `${cap(say)}: ${named(tools, hero)}, ${sortFact(tools, hero, req.sortBy, true)}.${others.length ? ` Then ${list(others)}.` : ""}`;
    const spoken = `${cap(say)}. ${cap(named(tools, hero))}, ${sortFact(tools, hero, req.sortBy, true)}.${rest.length ? ` Want to hear about the other ${rest.length === 1 ? "one" : rest.length === 2 ? "two" : rest.length}?` : ""}`;
    return { text, spoken: spokenOf(spoken) };
  }
  if (req.maxEtaMin) {
    const ack = !o.before?.maxEtaMin ? "Got it, something quick. " : "";
    const text = `${ack}${counted ? `${counted}. ` : ""}Here in ${formatEta(hero)}: ${named(tools, hero)}${clause}.`;
    return { text, spoken: spokenOf(`Here in ${hero.eta.minMinutes} to ${hero.eta.maxMinutes} minutes: ${named(tools, hero)}${clause}.`) };
  }
  if (req.untried) {
    const text = `Something you haven't ordered before: ${named(tools, hero)}${clause}.`;
    return { text, spoken: spokenOf(text) };
  }
  if (req.minBudgetPaise && req.minBudgetPaise !== o.before?.minBudgetPaise) {
    const range = req.budgetPaise ? `Between ${rupees(req.minBudgetPaise)} and ${rupees(req.budgetPaise)}` : `Over ${rupees(req.minBudgetPaise)}`;
    const text = `${range}, then. ${counted ? `${counted}. ` : ""}Try ${named(tools, hero)}, ${rupees(hero.bill.grandTotalPaise)} all in${clause}.`;
    return { text, spoken: spokenOf(`${range}, then. Try ${named(tools, hero)}${clause}.`) };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// "Want to hear about the other 4?" -> yes
// ---------------------------------------------------------------------------

function othersReply(ctx: PlanContext, screen: OptionCard[], n?: number): Turn20 {
  const { tools } = ctx;
  const req = tools.state.lastRequest as ParsedRequest | undefined;
  const rest = screen.slice(1, n ? 1 + n : undefined);
  const key: SortKey | undefined = req?.sortBy;
  const bit = (c: OptionCard) => {
    const d = cardMain(tools, c);
    const fact = key && key !== "cheapest" ? sortFact(tools, c, key, true) : d?.rating !== undefined && d.ratingCount ? `rated ${d.rating}` : formatEta(c);
    return `the ${shortName(tools, c)} from ${c.restaurant.name}, ${fact}, ${rupees(c.bill.grandTotalPaise)} all in`;
  };
  const head = rest.length === 1 ? "The other one" : `The other ${rest.length}`;
  const text = `${head}: ${rest.map(bit).join("; ")}.`;
  r20(tools.state).offer = undefined;
  return {
    reply: { text, spoken: spokenOf(`${head}: ${rest.map((c) => `the ${shortName(tools, c)} from ${c.restaurant.name}`).join(", ")}. Tap one to order.`), suggestions: ["Which is best for me?", "Show more", "Highest rated first"] },
    keep: true,
  };
}

/** Round 20: remember an offer the reply made in words, so a "yes" next turn does it. */
export function noteOffer(state: GuardedTools["state"], reply: AgentReply): void {
  const mem = r20(state);
  const said = `${reply.spoken ?? ""} ${reply.text}`;
  if (/Want (?:to hear about )?the other (?:\w+)\??|Want the others\?|Or one of the two below\?/i.test(said) && (reply.options?.length ?? 0) >= 2) mem.offer = { kind: "others", turn: talk(state).turns ?? 0 };
  else if (!reply.restaurants?.length && mem.offer?.kind !== "place") mem.offer = undefined;
  if (reply.options?.length) {
    mem.places = undefined;
    if (mem.offer?.kind === "place") mem.offer = undefined;
  }
}

// ---------------------------------------------------------------------------
// Offers: none (Sahil, round 20)
// ---------------------------------------------------------------------------

function noOffers(ctx: PlanContext, raw: string): Turn20 {
  const { tools } = ctx;
  const p = parseRequest(raw, tools.customer.tasteProfile.spiceLevel);
  const th = getThread(tools);
  const base: ParsedRequest = p.keywords.length || p.dishForms?.length ? { ...p, kind: "order" } : th && th.request.kind === "order" ? { ...th.request } : { kind: "order", keywords: [], allergens: [] };
  const req: ParsedRequest = { ...base, kind: "order", cheapest: true, cheaper: false, different: false, sortBy: undefined, ...(p.budgetPaise ? { budgetPaise: p.budgetPaise } : {}) };
  const reply = replyForRequest(ctx, req);
  const lead = "We don't have offers right now. Here are the best value picks.";
  if (!reply.options?.length) return { reply: { ...reply, text: `We don't have offers right now. ${reply.text}` } };
  return { reply, lead: (r) => ({ ...r, text: `${lead} ${r.text}`, ...(r.spoken ? { spoken: `We don't have offers right now. ${r.spoken}` } : {}) }) };
}

// ---------------------------------------------------------------------------
// Category chips for an open start ("What should I eat today?")
// ---------------------------------------------------------------------------

const CATEGORIES: Array<{ form: string; label: string; text: string; re: RegExp }> = [
  { form: "biryani", label: "Biryani", text: "biryani", re: /biryani/i },
  { form: "burger", label: "Burgers", text: "burger", re: /burger/i },
  { form: "roll", label: "Rolls", text: "roll", re: /\b(?:roll|frankie|kathi)/i },
  { form: "shawarma", label: "Shawarma", text: "shawarma", re: /shawarma/i },
  { form: "pizza", label: "Pizza", text: "pizza", re: /pizza/i },
  { form: "dosa", label: "Dosa & idli", text: "dosa", re: /\b(?:dosa|idli|uttapam)/i },
  { form: "momos", label: "Momos", text: "momos", re: /\bmomo/i },
  { form: "noodles", label: "Noodles", text: "noodles", re: /noodle|hakka|chow ?mein/i },
  { form: "thali", label: "Thalis", text: "thali", re: /thali/i },
  { form: "sandwich", label: "Sandwiches", text: "sandwich", re: /sandwich/i },
  { form: "chaat", label: "Chaat", text: "chaat", re: /chaat|pani ?puri|bhel/i },
  { form: "paratha", label: "Parathas", text: "paratha", re: /paratha/i },
  { form: "pasta", label: "Pasta", text: "pasta", re: /pasta|penne|spaghetti/i },
];

/** Round 22: the dish kind behind a category chip, for exact counts (forms without a kind keep the word count). */
const CATEGORY_KIND: Record<string, string> = { biryani: "biryani", burger: "burger", roll: "roll", pizza: "pizza", dosa: "dosa", momos: "momos", noodles: "noodles", thali: "thali", sandwich: "sandwich", chaat: "chaat", pasta: "pasta" };

/** 4-6 categories open now that fit the customer, each with how many dishes, their usual foods first. */
export function categories(ctx: Ctx20): Turn20 {
  const { tools } = ctx;
  const st = tools.state;
  const counts: Array<{ c: (typeof CATEGORIES)[number]; n: number; mine: number }> = [];
  const mine = new Map<string, number>();
  for (const o of tools.customer.orderHistory) for (const l of o.lines) {
    const d = tools.dish(l.dishId);
    if (!d) continue;
    for (const c of CATEGORIES) if (c.re.test(d.name)) mine.set(c.form, (mine.get(c.form) ?? 0) + 1);
  }
  for (const c of CATEGORIES) {
    // Round 22: true counts from the service (every matching dish, not a 50-row page) when it can count by kind.
    const kind = CATEGORY_KIND[c.form];
    const exact = kind ? tools.countMenu({ kinds: [kind] as never }) : undefined;
    if (exact && exact.dishes >= 2) {
      counts.push({ c, n: exact.dishes, mine: mine.get(c.form) ?? 0 });
      continue;
    }
    const ids = new Set<string>();
    for (const h of tools.searchByCourse({ text: c.form, limit: 50 }, ["main", "combo", "rice", "starter"], false)) {
      if (h.dish.available && c.re.test(`${h.dish.name} ${h.dish.tags.join(" ")}`) && isSafe(h.dish, tools.customer, st)) ids.add(h.dish.id);
    }
    if (ids.size >= 2) counts.push({ c, n: ids.size, mine: mine.get(c.form) ?? 0 });
  }
  counts.sort((a, b) => b.mine - a.mine || b.n - a.n);
  const pick = counts.slice(0, 6);
  st.lastOptionIds = [];
  const slot = slotOf(ist(ctx.now).hour);
  const q = "What sounds good?";
  const lead = `No rush, let's narrow it down${slot === "lunch" || slot === "dinner" ? ` for ${slot}` : ""}. Here's what's open near you that suits you.`;
  if (!pick.length) return { reply: { text: `${lead.replace(/ Here's.*$/, "")} Tell me a dish or a mood.`, suggestions: ["Something light", "Surprise me"] } };
  return {
    reply: {
      text: `${lead} ${q}`,
      ask: { question: q, options: pick.map((x) => ({ label: `${x.c.label} · ${x.n}`, text: x.c.text })) },
      spoken: spokenOf(`No rush. I can do ${list(pick.slice(0, 4).map((x) => x.c.label.toLowerCase()))}. What sounds good?`),
    },
  };
}

// ---------------------------------------------------------------------------
// Reviews, summarised from the data (dish reviews first, else the kitchen's), never invented
// ---------------------------------------------------------------------------

const MEAT = /\b(chicken|mutton|lamb|goat|fish|prawns?|shrimp|crab|squid|seafood|keema|meat|pork|beef|bacon|ham|sausages?|salami)\b/i;
const EGG = /\b(eggs?|omelettes?|anda)\b/i;

function reviewsFor(tools: GuardedTools, rid: string, dishId?: string): RestaurantReview[] {
  const r = tools.restaurant(rid);
  const p = tools.customer.tasteProfile;
  const diet = tools.state.dietOverride ?? p.diet;
  return (r?.reviews ?? []).filter((v) => {
    if (dishId ? v.dishId !== dishId : false) return false;
    if (v.dishId) {
      const d = tools.dish(v.dishId);
      if (d && !isSafe(d, tools.customer, tools.state)) return false;
    }
    if ((diet !== "non_veg" || p.jain || p.vegan) && MEAT.test(v.text)) return false;
    if ((diet === "veg" || p.jain || p.vegan) && EGG.test(v.text)) return false;
    return true;
  });
}

function firstSentence(t: string): string {
  const s = /^[^.!?]+[.!?]/.exec(t.trim())?.[0]?.trim() ?? t.trim();
  return s.replace(/!$/, ".");
}

/** The softer part of a mixed review ("packing could be neater"), when it has one. */
function caveat(t: string): string | undefined {
  const m = /(?:though|but|only|wish|could be|a bit|bit too|slightly|not as|too )[^.!?]*[.!?]?/i.exec(t);
  return m ? m[0].replace(/[.!?]$/, "").trim() : undefined;
}

function summarise(revs: RestaurantReview[]): string | undefined {
  if (!revs.length) return undefined;
  const good = revs.filter((v) => v.stars >= 4).sort((a, b) => b.stars - a.stars);
  const low = revs.filter((v) => v.stars <= 3);
  const parts: string[] = [];
  if (good[0]) parts.push(`one review says "${firstSentence(good[0].text)}"`);
  const c = low[0] ? firstSentence(low[0].text) : good.map((v) => caveat(v.text)).find(Boolean);
  if (c) parts.push(low[0] ? `another, ${low[0].stars} stars, says "${c}"` : `though one mentions ${c.replace(/^(?:though|but) /i, "")}`);
  if (!parts.length && low[0]) parts.push(`one review, ${low[0].stars} stars, says "${firstSentence(low[0].text)}"`);
  return parts.join("; ");
}

function reviewReply(ctx: Ctx20, raw: string, screen: OptionCard[]): Turn20 | undefined {
  const { tools } = ctx;
  const t = words20(raw);
  const mem = r20(tools.state);
  const kitchen = namedKitchen(tools, raw);
  const aboutPlace = !!kitchen || /\b(?:place|restaurant|kitchen|joint|outlet)\b/.test(t);
  const cur = currentCard(tools, ctx.focusId);
  const chips = screen.length ? ["Why this?", "Show more"] : ["Something else"];
  if (aboutPlace) {
    const rid = kitchen?.id ?? (mem.places?.length && !screen.length ? mem.places[0]!.restaurantId : cur?.restaurant.id);
    if (!rid) return undefined;
    const r = tools.restaurant(rid);
    if (!r) return undefined;
    const rating = r.rating !== undefined && r.ratingCount ? `${r.name} is rated ${r.rating} by ${r.ratingCount.toLocaleString("en-IN")} people` : `${r.name} has no ratings yet`;
    const s = summarise(reviewsFor(tools, rid));
    const ontime = r.onTimePct ? `, on time ${r.onTimePct}% of the time` : "";
    const text = `${rating}${ontime}.${s ? ` ${cap(s)}.` : " No written reviews yet."}`.replace(/\.\./g, ".").replace(/\."\./g, '."');
    return { reply: { text, spoken: spokenOf(`${rating}.${s ? ` ${cap(s)}.` : ""}`), ...(cur && !kitchen ? { highlight: cur.optionId } : {}), suggestions: chips }, keep: true };
  }
  const nameWords = t.replace(/\b(?:how|is|s|the|taste|of|this|that|it|its|what|are|people|saying|say|about|reviews?|rating|ratings|and|how s|like|do|does|think|feedback)\b/g, " ").trim();
  const card = (nameWords ? namedCard(tools, nameWords, cur) : undefined) ?? cur;
  let d: Dish | undefined = card ? cardMain(tools, card) : undefined;
  if (!d && nameWords) {
    const h = tools.lookupDish(nameWords, { openNow: false, limit: 5 })[0];
    if (h && isSafe(h.dish, tools.customer, tools.state)) d = h.dish;
  }
  // Round 23 (0017 #5): the dish just answered about, else the first card still on screen, before "which dish?".
  if (!d && tools.state.lastAsked) d = tools.dish(tools.state.lastAsked.dishId);
  if (!d && screen[0]) d = cardMain(tools, screen[0]);
  if (!d) return { reply: { text: "Which dish? Nothing is on screen yet. Tell me one and I'll tell you what people say.", suggestions: ["Burger", "Biryani", "Surprise me"] } };
  const R = tools.restaurantName(d.restaurantId);
  const rating = d.rating !== undefined && d.ratingCount ? `The ${d.name} from ${R} is rated ${d.rating} by ${d.ratingCount.toLocaleString("en-IN")} people` : `The ${d.name} from ${R} has no ratings yet`;
  const own = summarise(reviewsFor(tools, d.restaurantId, d.id));
  let body: string;
  if (own) body = `${rating}, and ${own}.`;
  else {
    const k = summarise(reviewsFor(tools, d.restaurantId));
    const r = tools.restaurant(d.restaurantId);
    body = `${rating}. No reviews of this dish yet${k ? `; for the kitchen${r?.rating !== undefined ? ` (rated ${r.rating})` : ""}, ${k}` : ""}.`;
  }
  const text = body.replace(/\.\./g, ".").replace(/\."\./g, '."');
  return { reply: { text, spoken: spokenOf(`${rating}.`), ...(card ? { highlight: card.optionId } : {}), suggestions: chips }, keep: true };
}

// ---------------------------------------------------------------------------
// Past orders
// ---------------------------------------------------------------------------

function dayOf(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

function historyReply(ctx: Ctx20, raw: string, kind: "last" | "usual" | "new"): Turn20 | undefined {
  const { tools } = ctx;
  const st = tools.state;
  const hist = [...tools.customer.orderHistory].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  if (kind === "new") {
    const tried = new Set(hist.flatMap((o) => o.lines.map((l) => l.dishId)));
    const base0 = (n: string) => n.toLowerCase().replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
    const triedNames = new Set([...tried].map((id) => tools.dish(id)?.name).filter((n): n is string => !!n).map(base0));
    const p = parseRequest(raw, tools.customer.tasteProfile.spiceLevel);
    const th = getThread(tools);
    const base: ParsedRequest = p.keywords.length || p.dishForms?.length ? { ...p } : th && th.request.kind === "order" ? { ...th.request } : (() => { const s = slotOf(ist(ctx.now).hour); return { kind: "order" as const, keywords: [], allergens: [], ...(s ? { meal: s } : {}) }; })();
    const req: ParsedRequest = { ...base, kind: "order", untried: true, excludeDishIds: [...new Set([...(base.excludeDishIds ?? []), ...tried])], cheaper: false, different: false };
    const reply = replyForRequest(ctx, req);
    if (reply.options?.length) {
      const keep = reply.options.filter((o) => !o.dishes.some((d) => triedNames.has(base0(d.name))));
      for (const o of reply.options) if (!keep.includes(o)) st.options.delete(o.optionId);
      if (keep.length) {
        st.lastOptionIds = keep.map((o) => o.optionId);
        return { reply: { ...reply, options: keep } };
      }
    }
    return { reply };
  }
  if (!hist.length) return { reply: { text: "You haven't ordered with us yet, so there's nothing to look back on. What are you in the mood for?", suggestions: ["Something light", "Biryani", "Surprise me"] } };
  if (kind === "usual") {
    const u = tools.getUsuals()[0];
    const card = u ? usualCard(tools, u) : undefined;
    if (u && card) {
      st.lastOptionIds = [card.optionId];
      annotateTrust(tools, [card], { people: 1 });
      const what = list(u.lines.map((l) => (l.qty > 1 ? `${l.qty} ${l.name}` : l.name)));
      return { reply: { text: `You usually get ${what} from ${u.restaurantName}: ${u.timesOrdered} times so far. Same again is ${rupees(card.bill.grandTotalPaise)} all in today.`, spoken: spokenOf(`You usually get ${what} from ${u.restaurantName}. Same again?`), options: [card], pick: card.optionId, runnerUps: [], suggestions: ["Something new", "What did I order last time?"] }, own: true };
    }
    kind = "last";
  }
  const last = hist[0]!;
  const names = last.lines.map((l) => tools.dish(l.dishId)).filter((d): d is Dish => !!d);
  const what = list(last.lines.map((l) => {
    const n = tools.dish(l.dishId)?.name ?? "a dish";
    return l.qty > 1 ? `${l.qty} × ${n}` : n;
  }));
  const R = tools.restaurantName(last.restaurantId);
  const lead = `Last time, on ${dayOf(last.placedAt)}, you had ${what} from ${R}.`;
  // Same again, freshly quoted (only what is safe and on the menu now): the ₹ is today's quote, never the old bill.
  let card: OptionCard | undefined;
  try {
    const ok = names.length === last.lines.length && names.every((d) => d.available && isSafe(d, tools.customer, st));
    if (ok) {
      for (const d of names) tools.allowDish(d);
      const q = tools.quote(tools.buildCart(last.restaurantId, last.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
      card = tools.hydrateOption(q.id, `Same again: ${what}`.slice(0, 60), "");
      annotateTrust(tools, [card], { people: 1 });
    }
  } catch {
    card = undefined;
  }
  const more = hist.length > 1 ? ` Before that: ${list(hist.slice(1, 3).map((o) => tools.dish(o.lines[0]!.dishId)?.name ?? "a dish"))}.` : "";
  if (!card) return { reply: { text: `${lead} It isn't available to order right now.${more}`, suggestions: ["Something like it", "Something new"] } };
  st.lastOptionIds = [card.optionId];
  return { reply: { text: `${lead} Same again is ${rupees(card.bill.grandTotalPaise)} all in today.${more}`, spoken: spokenOf(`Last time you had ${what.replace(/ × /g, " ")} from ${R}. Same again?`), options: [card], pick: card.optionId, runnerUps: [], suggestions: ["Something new", "What do I usually get?"] }, own: true };
}

// ---------------------------------------------------------------------------
// Why this order
// ---------------------------------------------------------------------------

function orderWhy(ctx: PlanContext, screen: OptionCard[]): Turn20 {
  const { tools } = ctx;
  const req = tools.state.lastRequest as ParsedRequest | undefined;
  const mem = r20(tools.state);
  const chips = ["Highest rated first", "Nearest first", "Cheapest first"];
  if (!screen.length && mem.places?.length) return { reply: { text: "Specialists first (places whose cuisine is the food you asked for), then highest rated, then nearer. Say \"nearest first\" or \"highest rated first\" to change it.", suggestions: chips.slice(0, 2) }, keep: true };
  const hero = screen[0];
  const sort = req?.sortBy ?? (req?.cheapest ? "cheapest" : req?.fastest ? "fastest" : undefined);
  if (sort) return { reply: { text: `They're ${SORT_SAY[sort]}, as you asked${hero ? `: ${named(tools, hero)} is ${sortFact(tools, hero, sort, true)}` : ""}.`, suggestions: chips.filter((c) => !c.toLowerCase().startsWith(SORT_SAY[sort].split(" ")[0]!)) }, keep: true };
  const why = hero?.reasons?.find((r) => r.kind !== "contrast");
  const because = why ? ` ${cap(named(tools, hero!))} leads: ${why.claim.toLowerCase()} (${why.evidence}).` : "";
  return {
    reply: {
      text: `Closest match for you first: how well each fits what you asked and your taste (diet, spice, budget), then how trusted it is (ratings and orders), then price and time.${because} The others are ranked the same way; each card says how it differs from the first.`,
      suggestions: chips,
    },
    keep: true,
  };
}

/** Round 20: the line for a greeting or an unfinished start ("Hey, hi. So I want."). */
export function greetLine(ctx: PlanContext): AgentReply | undefined {
  const th = getThread(ctx.tools);
  const screen = onScreen(ctx.tools);
  if (!th || !screen.length) return undefined;
  const what = th.food ? plural(th.topic) : undefined;
  return { text: "I'm here. What would you like?", suggestions: [what ? `More ${what}` : "Show more", "Your pick", "Something else"] };
}

export { liveCard };
