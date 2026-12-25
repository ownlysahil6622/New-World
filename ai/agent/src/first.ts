// Round 9: the first order (decision 0006, build plan 0006 "Liang"). Owner: Liang.
// - firstPlate: one dish for a brand-new customer, priced by a fresh quote, with a reason made only of
//   facts the code checked. On-time (sample data) only chooses the kitchen; it is never stated.
// - Tweaks: Cheaper, Milder, Lighter, Different cuisine. One tap, no text parse, same safety path.
// - "I took:": what the first sentence set (diet, budget, spice, party size). Never allergens, never a looser diet.
// - "Something else" (first_picks): ranked picks for the current meal slot.
// Deterministic, no model call, ₹0.
import type {
  AgentReply,
  Allergen,
  DietChoice,
  Dish,
  DishHit,
  FirstPlate,
  FirstReasonFact,
  MealSlot,
  OptionCard,
  OrdersService,
  Quote,
  Restaurant,
  SpiceLevel,
  TasteProfile,
  TookLine,
  Tweak,
} from "@newworld/orders/types";
import { GuardedTools, allergiesConfirmed, newConversation, rupees } from "./guard.ts";
import { dishFits, ist, openAt, slotOf } from "./nudge.ts";
import { applyEdit } from "./edit.ts";
import { askedSpiceWord } from "./why.ts";
import { mergeFollowUp, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { isLight, isLightSide, lightLine } from "./light.ts";

/** A kitchen at or above this on-time % (sample data) is preferred for the first plate. Never stated. */
export const FIRST_ONTIME_MIN = 90;
/** Sample ordersThisWeek at or above this earns the labelled popularity line. */
export const POPULAR_MIN = 100;
/** Candidates priced, best first, until one quotes. */
const FIRST_TRY = 5;

export const ALLERGY_QUESTION = "Anything you can't eat?";

const ALLERGEN_SAY: Record<Allergen, string> = {
  peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg", soy: "soy",
  sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish",
};
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

function orWords(ws: string[]): string {
  return ws.length <= 1 ? (ws[0] ?? "") : `${ws.slice(0, -1).join(", ")} or ${ws[ws.length - 1]}`;
}

/** The profile's diet as the one setup screen shows it. */
export function profileChoice(p: TasteProfile): DietChoice {
  return p.jain ? "jain" : p.vegan ? "vegan" : p.diet;
}

const STRICT: Record<DietChoice, number> = { non_veg: 0, egg: 1, veg: 2, jain: 3, vegan: 3 };
/** A diet choice may equal the profile or be stricter; Jain and vegan are only themselves. */
export function dietAllowed(choice: DietChoice, p: TasteProfile): boolean {
  const base = profileChoice(p);
  if (base === "jain" || base === "vegan") return choice === base;
  return STRICT[choice] >= STRICT[base];
}

/** "Fits veg". Non-veg has nothing to fit, so no fact. */
export function dietFactText(p: TasteProfile): string | undefined {
  const c = profileChoice(p);
  return c === "jain" ? "Fits Jain" : c === "vegan" ? "Fits vegan" : c === "veg" ? "Fits veg" : c === "egg" ? "Fits eggetarian" : undefined;
}

/** "no peanuts" / "no peanuts or gluten". */
export function allergenFactText(avoided: Allergen[]): string {
  return `no ${orWords(avoided.map((a) => ALLERGEN_SAY[a]))}`;
}

/** Late night prefers light or snack food. */
const LATE_TAGS = ["light", "snack", "street food", "chaat"];

function slotTagFor(slot: FirstSlot | null): "breakfast" | "dinner" | undefined {
  return slot === "breakfast" ? "breakfast" : slot === "dinner" ? "dinner" : undefined;
}

/** 1 when the dish is tagged for this slot (late night: light or snack), -1 for breakfast-only food outside breakfast, else 0. */
function slotScore(d: Dish, slot: FirstSlot | null): number {
  if (slot === "late" && d.tags.some((x) => LATE_TAGS.includes(x))) return 1;
  const tag = slotTagFor(slot);
  if (tag && d.tags.includes(tag)) return 1;
  if (slot !== "breakfast" && d.tags.includes("breakfast") && !d.tags.includes("dinner")) return -1;
  return 0;
}

/**
 * The service accessor round 9 needs (requested from Carmack/Werner): true when the customer has ANY paid order,
 * whatever its status (paid, preparing, on the way, delivered). orderHistory alone only holds delivered orders.
 */
export interface PaidOrderAccessor {
  hasPaidOrder?(customerId: string): boolean;
}

/** History or any paid order: no longer a first-timer (no first plate, no tweak chips, no "I took"). */
export function hasOrdered(orders: OrdersService, c: { id: string; orderHistory: unknown[] }): boolean {
  if (c.orderHistory.length) return true;
  const acc = (orders as OrdersService & PaidOrderAccessor).hasPaidOrder;
  try {
    return typeof acc === "function" ? acc.call(orders, c.id) === true : false;
  } catch {
    return false;
  }
}

/** The first order must feel fast: the upper ETA of the first plate, in minutes (Steve, 2026-12-24). */
export const FIRST_ETA_MAX = 45;

/** The first plate's slot: the four meal slots, plus late night (23:00-06:00) so a 1 am first-timer is not met by nothing. */
export type FirstSlot = MealSlot | "late";
export function firstSlotOf(hour: number): FirstSlot {
  return slotOf(hour) ?? "late";
}

/** Optimistic upper-ETA estimate before quoting (prep + about 4 min a km + 10), to narrow the pool. The quote decides. */
function etaEstimate(r: Restaurant, km: number): number {
  return r.prepTimeMinutes + Math.round(4 * km) + 10;
}

/**
 * The first plate for a brand-new customer, or null: unknown or unconfirmed customer, any order history,
 * or nothing open that fits. `now` decides the slot and which kitchens are open (tests and `?now=` pin it).
 * Upper ETA at most FIRST_ETA_MAX; when no safe dish is that fast, the fastest safe dish.
 */
export function firstPlate(orders: OrdersService, customerId: string, now: Date | number = new Date()): FirstPlate | null {
  const c = orders.getCustomer(customerId);
  if (!c || !allergiesConfirmed(c) || hasOrdered(orders, c)) return null;
  const t = ist(typeof now === "number" ? new Date(now) : now);
  const slot = firstSlotOf(t.hour);
  const p = c.tasteProfile;
  const tools = new GuardedTools(orders, c, newConversation(c.id));

  // Candidates: safe (diet, allergens, Jain, vegan), available, a main or combo for one or two, no hotter
  // than the profile, from a kitchen open at `now`. Searched with openNow:false so `now` decides, not the server clock.
  const seen = new Map<string, DishHit>();
  const search = (extra: { tags?: string[]; maxSpice?: SpiceLevel; minSpice?: SpiceLevel }) => {
    for (const course of ["main", "combo"] as const) {
      for (const h of tools.searchMenu({ courses: [course], openNow: false, maxSpice: p.spiceLevel, limit: 50, ...extra })) seen.set(h.dish.id, h);
    }
  };
  for (let s = 0; s <= p.spiceLevel; s++) search({ minSpice: s as SpiceLevel, maxSpice: s as SpiceLevel });
  const tag = slotTagFor(slot);
  if (tag) search({ tags: [tag] });
  if (slot === "late") search({ tags: LATE_TAGS });

  const kitchen = new Map<string, Restaurant | undefined>();
  const kitchenOf = (id: string) => {
    if (!kitchen.has(id)) kitchen.set(id, orders.getRestaurant(id)?.restaurant);
    return kitchen.get(id);
  };
  const pool: Array<{ h: DishHit; d: Dish; r: Restaurant; est: number }> = [];
  for (const h of seen.values()) {
    const d = orders.getDish(h.dish.id);
    const r = kitchenOf(h.restaurant.id);
    if (!d || !r || !d.available || !dishFits(d, c)) continue;
    if ((d.course !== "main" && d.course !== "combo") || d.serves > 2 || d.spiceLevel > p.spiceLevel) continue;
    if (d.tags.includes("sweet") || d.tags.includes("party")) continue;
    if (!openAt(r.openHours, t.minutes)) continue;
    pool.push({ h, d, r, est: etaEstimate(r, h.distanceKm) });
  }
  if (!pool.length) return null;

  const plate = (d: Dish, r: Restaurant, q: Quote): FirstPlate => {
    const facts = firstFacts(d, p, q.bill.grandTotalPaise, q.eta.maxMinutes, slot);
    return {
      restaurant: { id: r.id, name: r.name, area: r.area },
      lines: q.lines.map((l) => ({ dishId: l.dishId, name: l.name, qty: l.qty, diet: orders.getDish(l.dishId)!.diet })),
      quoteId: q.id,
      bill: q.bill,
      eta: q.eta,
      facts,
      reason: reasonOf(facts),
    };
  };
  const priced = (d: Dish, r: Restaurant): Quote | undefined => {
    try {
      return tools.quote(tools.buildCart(r.id, [{ dishId: d.id, qty: 1 }]).id);
    } catch {
      return undefined; // closed by the service's clock, sold out, or refused: try the next
    }
  };

  // 1. Fast enough (estimate first, the quote decides). Among those, a kitchen with a strong on-time record when
  //    there is one; otherwise the best of the fast ones, no claim either way.
  const fast = pool.filter((x) => x.est <= FIRST_ETA_MAX);
  const strong = fast.filter((x) => (x.r.onTimePct ?? 0) >= FIRST_ONTIME_MIN);
  const ranked = (strong.length ? strong : fast).sort(
    (a, b) =>
      slotScore(b.d, slot) - slotScore(a.d, slot) ||
      (b.r.onTimePct ?? 0) - (a.r.onTimePct ?? 0) ||
      (b.d.rating ?? b.r.rating ?? 0) - (a.d.rating ?? a.r.rating ?? 0) ||
      a.d.id.localeCompare(b.d.id),
  );
  const tooSlow = new Set<string>();
  let tries = 0;
  for (const { d, r } of ranked) {
    if (tooSlow.has(r.id)) continue; // one kitchen's ETA is the same for every dish
    if (++tries > FIRST_TRY * 2) break;
    const q = priced(d, r);
    if (q && q.eta.maxMinutes <= FIRST_ETA_MAX) return plate(d, r, q);
    if (q) tooSlow.add(r.id);
  }
  // 2. Nothing safe is that fast: the fastest safe dish (by the quote), slot fit and id breaking ties.
  const quick = [...pool].sort((a, b) => a.est - b.est || slotScore(b.d, slot) - slotScore(a.d, slot) || a.d.id.localeCompare(b.d.id));
  let best: { d: Dish; r: Restaurant; q: Quote } | undefined;
  for (const { d, r } of quick.slice(0, FIRST_TRY)) {
    const q = priced(d, r);
    if (q && (!best || q.eta.maxMinutes < best.q.eta.maxMinutes)) best = { d, r, q };
  }
  return best ? plate(best.d, best.r, best.q) : null;
}

/** Every fact re-derives from the dish, the profile, the quote or the slot. No adjectives. */
export function firstFacts(d: Dish, p: TasteProfile, totalPaise: number, etaMax: number, slot: FirstSlot | null): FirstReasonFact[] {
  const facts: FirstReasonFact[] = [];
  const diet = dietFactText(p);
  if (diet) facts.push({ kind: "diet", text: diet });
  if (p.allergens.length && !d.allergens.some((a) => p.allergens.includes(a))) {
    facts.push({ kind: "allergens", text: allergenFactText(p.allergens), avoided: [...p.allergens] });
  }
  facts.push({ kind: "price", text: `${rupees(totalPaise)} all-in`, totalPaise });
  facts.push({ kind: "eta", text: `${etaMax} min`, minutes: etaMax });
  const tag = slotTagFor(slot);
  if (tag && d.tags.includes(tag)) facts.push({ kind: "slot", text: `Good for ${tag}`, tag });
  if ((d.ordersThisWeek ?? 0) >= POPULAR_MIN) facts.push({ kind: "popular", text: "Popular this week (sample data)", sample: true });
  return facts;
}

/** The reason line: every fact but popularity (shown on its own, labelled), joined with " · ". */
export function reasonOf(facts: FirstReasonFact[]): string {
  return facts.filter((f) => f.kind !== "popular").map((f) => f.text).join(" · ");
}

// ---------------------------------------------------------------------------
// "I took:"
// ---------------------------------------------------------------------------

const DIET_SAY: Record<DietChoice, string> = { veg: "veg", egg: "eggetarian", non_veg: "non-veg", jain: "Jain", vegan: "vegan" };

/** The spice window a took spice stands for (the same windows the language layer reads). */
export function spiceWindow(s: SpiceLevel): NonNullable<ParsedRequest["spice"]> {
  if (s === 0) return { min: 0, max: 0, target: 0, source: "said" };
  if (s === 1) return { min: 0, max: 1, target: 1, source: "said" };
  if (s === 2) return { min: 1, max: 3, target: 2, source: "said" };
  return { min: 3, max: 4, target: s, source: "said" };
}

/** Builds the line from fields. Drops any diet looser than the profile. Never holds allergens. */
export function tookLine(fields: TookLine["fields"], p: TasteProfile): TookLine | undefined {
  const f: TookLine["fields"] = {};
  if (fields.diet && fields.diet !== "non_veg" && dietAllowed(fields.diet, p)) f.diet = fields.diet;
  if (Number.isInteger(fields.budgetPaise) && fields.budgetPaise! > 0 && fields.budgetPaise! <= 10_000_000) f.budgetPaise = fields.budgetPaise;
  if (Number.isInteger(fields.spice) && fields.spice! >= 0 && fields.spice! <= 4) f.spice = fields.spice;
  if (Number.isInteger(fields.people) && fields.people! >= 1 && fields.people! <= 20) f.people = fields.people;
  if (f.diet === undefined && f.budgetPaise === undefined && f.spice === undefined && f.people === undefined) return undefined;
  const bits: string[] = [];
  if (f.diet) bits.push(DIET_SAY[f.diet]);
  if (f.budgetPaise) bits.push(`under ${rupees(f.budgetPaise)}`);
  if (f.spice !== undefined) bits.push(askedSpiceWord(f.spice));
  if (f.people) bits.push(`for ${f.people}`);
  const save: TookLine["save"] = {};
  if (f.diet) save.diet = f.diet;
  if (f.spice !== undefined) save.spiceLevel = f.spice;
  // Budget is saved per person, to the rupee. Party size is never saved.
  if (f.budgetPaise) save.usualBudgetPerPersonPaise = Math.round(f.budgetPaise / (f.people ?? 1) / 100) * 100;
  return { text: `I took: ${bits.join(" · ")}`, fields: f, save };
}

/** What the first sentence set, from the language layer's reading. Allergies are never read into it. */
export function tookFromRequest(req: ParsedRequest, p: TasteProfile): TookLine | undefined {
  if (req.kind !== "order") return undefined;
  const diet: DietChoice | undefined = req.vegan ? "vegan" : req.jain ? "jain" : req.diet === "veg" ? "veg" : req.diet === "egg" ? "egg" : undefined;
  return tookLine(
    {
      ...(diet ? { diet } : {}),
      ...(req.budgetPaise ? { budgetPaise: req.budgetPaise } : {}),
      ...(req.spice?.source === "said" ? { spice: req.spice.target } : {}),
      ...(req.people ? { people: req.people } : {}),
    },
    p,
  );
}

/** "I took" Edit -> Done: the last request again, with these fields overriding. No text parse. */
export function tookReply(ctx: PlanContext, raw: TookLine["fields"]): AgentReply {
  const { tools } = ctx;
  const p = tools.customer.tasteProfile;
  const took = tookLine(raw ?? {}, p);
  const f = took?.fields ?? {};
  const prev = (tools.state.lastRequest as ParsedRequest | undefined) ?? { kind: "order", keywords: [], allergens: [] };
  const req: ParsedRequest = {
    ...prev,
    kind: "order",
    clarify: undefined,
    cheaper: false,
    different: false,
    lessSpicy: false,
    moreSpicy: false,
    budgetPaise: f.budgetPaise,
    budgetInWords: undefined,
    people: f.people,
    spice: f.spice !== undefined ? spiceWindow(f.spice) : undefined,
    diet: f.diet === "jain" || f.diet === "vegan" || f.diet === "veg" ? "veg" : f.diet === "egg" ? "egg" : undefined,
    jain: f.diet === "jain" || undefined,
    vegan: f.diet === "vegan" || undefined,
    // Vegan is a diet that leaves out dairy and egg for this request (the profile is not touched).
    allergens: f.diet === "vegan" ? [...new Set([...prev.allergens, "dairy" as const, "egg" as const])] : prev.allergens,
  };
  // The customer's own correction: the conversation's diet is now exactly what they chose (never below the profile,
  // which effectiveDiet keeps as the floor).
  tools.state.dietOverride = req.diet;
  tools.state.tweaksSpent = [];
  const reply = replyForRequest(ctx, req);
  return took ? { ...reply, took } : reply;
}

// ---------------------------------------------------------------------------
// "Something else" on the first plate
// ---------------------------------------------------------------------------

export function firstPicksReply(ctx: PlanContext, now: Date, excludeDishId?: string): AgentReply {
  const slot = slotOf(ist(now).hour);
  const req: ParsedRequest = {
    kind: "order",
    keywords: [],
    allergens: [],
    ...(slot ? { meal: slot } : {}),
    ...(excludeDishId ? { excludeDishIds: [excludeDishId] } : {}),
  };
  ctx.tools.state.tweaksSpent = [];
  return replyForRequest(ctx, req);
}

// ---------------------------------------------------------------------------
// Tweaks
// ---------------------------------------------------------------------------

export const TWEAKS: Tweak[] = ["cheaper", "milder", "lighter", "different_cuisine"];

/** Hottest main dish across the cards (sides do not count). */
export function maxMainSpice(tools: GuardedTools, cards: OptionCard[]): number {
  let max = 0;
  for (const c of cards) {
    const ds = c.dishes.map((x) => ({ x, course: tools.dish(x.dishId)?.course ?? "main" }));
    const mains = ds.filter((d) => !SIDE.has(d.course));
    for (const d of mains.length ? mains : ds) max = Math.max(max, d.x.spiceLevel);
  }
  return max;
}

/** Tweaks that can still change something for these cards. */
export function availableTweaks(tools: GuardedTools, cards: OptionCard[]): Tweak[] {
  const spent = new Set(tools.state.tweaksSpent ?? []);
  const last = tools.state.lastRequest as ParsedRequest | undefined;
  return TWEAKS.filter((t) => {
    if (spent.has(t)) return false;
    if (t === "milder") return maxMainSpice(tools, cards) > 0;
    if (t === "lighter") return !last?.light;
    return true;
  });
}

/** Cards still live in this conversation (their option ids are still known). */
function liveCards(tools: GuardedTools, cards: OptionCard[] | undefined): OptionCard[] {
  return (cards ?? []).filter((c) => tools.state.options.has(c.optionId));
}

export interface TweakResult {
  reply: AgentReply;
  signal?: { type: "cheaper" } | { type: "less_spicy" };
  changed: boolean;
}

/**
 * One tap, one rule, the same safety path as any request (collectHits -> planCandidates -> quoteTopOptions ->
 * capToBudget -> guard). When the rule cannot be met the cards stay as they were and the reply says so.
 */
export function tweakReply(ctx: PlanContext, tweak: Tweak, shown: OptionCard[] | undefined): TweakResult {
  const { tools } = ctx;
  const st = tools.state;
  const before = liveCards(tools, shown);
  if (!before.length) {
    return { reply: { text: "Tell me what you feel like first, and I'll show you picks to tweak.", suggestions: ["Something light", "Biryani for one"] }, changed: false };
  }
  const saved = { ids: [...st.lastOptionIds], req: st.lastRequest, pending: st.pending };
  st.pending = undefined;
  const restore = () => {
    st.lastOptionIds = saved.ids;
    st.lastRequest = saved.req;
    st.pending = undefined;
  };
  const keep = (text: string): TweakResult => {
    restore();
    st.tweaksSpent = [...new Set([...(st.tweaksSpent ?? []), tweak])];
    return { reply: { text, options: before }, changed: false };
  };
  const prev = (saved.req as ParsedRequest | undefined) ?? { kind: "order" as const, keywords: [], allergens: [] };
  const base: ParsedRequest = { ...prev, kind: "order", clarify: undefined, cheaper: false, different: false, lessSpicy: false, moreSpicy: false };
  const done = (reply: AgentReply, signal?: TweakResult["signal"]): TweakResult => {
    st.tweaksSpent = [];
    return { reply, signal, changed: true };
  };

  if (tweak === "cheaper") {
    const oldTop = before[0]!.bill.grandTotalPaise;
    const e = applyEdit(ctx, { kind: "cheaper" });
    if (e?.reply.options?.length && e.reply.options[0]!.bill.grandTotalPaise < oldTop) return done(e.reply, { type: "cheaper" });
    restore();
    const r = replyForRequest(ctx, { ...base, cheaper: true });
    const ok = (r.options ?? []).filter((o) => o.bill.grandTotalPaise < oldTop);
    for (const o of r.options ?? []) if (!ok.includes(o)) st.options.delete(o.optionId);
    if (ok.length) {
      st.lastOptionIds = ok.map((o) => o.optionId);
      return done({ ...r, text: `Cheaper: from ${rupees(ok[0]!.bill.grandTotalPaise)} all in.`, options: ok }, { type: "cheaper" });
    }
    return keep("That's the cheapest that fits.");
  }

  if (tweak === "milder") {
    const oldMax = maxMainSpice(tools, before);
    if (oldMax <= 0) return keep("That's already no spice.");
    const e = applyEdit(ctx, { kind: "spice", dir: -1 });
    if (e?.reply.options?.length && maxMainSpice(tools, e.reply.options) < oldMax) return done(e.reply, { type: "less_spicy" });
    restore();
    const cap = (oldMax - 1) as SpiceLevel;
    const r = replyForRequest(ctx, { ...base, spice: { min: 0, max: cap, target: cap, source: "said" }, lessSpicy: true });
    const ok = (r.options ?? []).filter((o) => maxMainSpice(tools, [o]) <= cap);
    for (const o of r.options ?? []) if (!ok.includes(o)) st.options.delete(o.optionId);
    if (ok.length) {
      st.lastOptionIds = ok.map((o) => o.optionId);
      return done({ ...r, options: ok }, { type: "less_spicy" });
    }
    return keep("Nothing milder fits near you right now.");
  }

  if (tweak === "lighter") {
    const mainOfCard = (t: typeof tools, o: NonNullable<AgentReply["options"]>[number]) => o.dishes.map((d) => t.dish(d.dishId)).find((d) => !!d && !SIDE.has(d.course));
    const r = replyForRequest(ctx, mergeFollowUp(base, { kind: "order", keywords: [], allergens: [], light: true }, ""));
    // Lighter means light.ts on every main dish (round 21: the menu's words, not the bare tag). Never calories.
    const ok = (r.options ?? []).filter((o) =>
      o.dishes.every((d) => {
        const dish = tools.dish(d.dishId);
        return !!dish && (SIDE.has(dish.course) ? isLightSide(dish) : isLight(dish));
      }),
    );
    for (const o of r.options ?? []) if (!ok.includes(o)) st.options.delete(o.optionId);
    if (ok.length) {
      st.lastOptionIds = ok.map((o) => o.optionId);
      return done({ ...r, text: `Lighter: ${ok.length === 1 ? "one pick" : `${ok.length} picks`}, best first. ${rupees(ok[0]!.bill.grandTotalPaise)} all in for the first. ${lightLine(mainOfCard(tools, ok[0]!), ok.length)}`, options: ok });
    }
    return keep("Nothing lighter fits near you right now.");
  }

  // Different cuisine: leave out the cuisines of the kitchens shown (then, if that leaves nothing, just the top pick's).
  const cuisinesOf = (cards: OptionCard[]) => cards.flatMap((c) => tools.restaurant(c.restaurant.id)?.cuisines ?? []).map((x) => x.toLowerCase());
  for (const from of [before, before.slice(0, 1)]) {
    const excludeCuisines = [...new Set([...(prev.excludeCuisines ?? []), ...cuisinesOf(from)])];
    const r = replyForRequest(ctx, { ...base, excludeCuisines });
    if (r.options?.length) {
      const names = [...new Set(r.options.map((o) => tools.restaurant(o.restaurant.id)?.cuisines[0]).filter(Boolean))].slice(0, 3);
      return done({ ...r, text: `Something different${names.length ? `: ${names.join(", ")}` : ""}. ${rupees(r.options[0]!.bill.grandTotalPaise)} all in for the first.` });
    }
    restore();
  }
  return keep("That's every cuisine that fits near you right now.");
}
