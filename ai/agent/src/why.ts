// Honest words from the cards themselves. Owner: Liang.
// Round 4 items 1 and 4: the reply's summary and each card's "why this" are built only from
// what is ON the cards (dishes, spice, serves, quoted totals, ETA) and the customer's own facts
// (usual, budget, profile spice). Never from what the request hoped for.
import type { Course, Diet, OptionCard, SpiceLevel } from "@newworld/orders/types";
import { isAllIn, rupees, formatEta, spendPaise, type GuardedTools } from "./guard.ts";
import { isLight } from "./light.ts";

export const SPICE_WORDS = ["no spice", "mild", "medium", "hot", "very hot"] as const;

/**
 * Round 9: the one word for a spice the customer ASKED for. "I took: mild" and the reply's "(nothing mild fits)"
 * both use it, so the two lines can never disagree.
 */
export function askedSpiceWord(level: number): string {
  const l = Math.max(0, Math.min(4, Math.round(level)));
  return l === 2 ? "medium spice" : SPICE_WORDS[l]!;
}

const SIDE: Course[] = ["bread", "drink", "side", "dessert"];

export interface CardFacts {
  /** Main dishes: not bread, drink, side or dessert (the whole card when it has no main). */
  mains: Array<{ name: string; qty: number; spice: SpiceLevel; serves: number; diet: Diet; jain: boolean; tags: string[]; light: boolean }>;
  hottest: SpiceLevel;
  mildest: SpiceLevel;
  feeds: number;
}

export function cardFacts(tools: GuardedTools, card: OptionCard): CardFacts {
  const all = card.dishes.map((d) => {
    const dish = tools.dish(d.dishId);
    return { name: d.name, qty: d.qty, spice: d.spiceLevel, serves: dish?.serves ?? 1, diet: d.diet, jain: dish?.jain === true, tags: dish?.tags ?? [], course: dish?.course ?? "main", light: !!dish && isLight(dish) };
  });
  const mains = all.filter((d) => !SIDE.includes(d.course));
  const core = mains.length ? mains : all;
  return {
    mains: core,
    hottest: Math.max(0, ...core.map((d) => d.spice)) as SpiceLevel,
    mildest: Math.min(4, ...core.map((d) => d.spice)) as SpiceLevel,
    feeds: core.reduce((n, d) => n + d.serves * d.qty, 0),
  };
}

export function peopleWords(n: number): string {
  return n === 1 ? "for one" : n === 2 ? "for two" : `for ${n}`;
}

/** "medium spice", "mild to medium spice", "no spice" for a set of cards. */
export function spiceSpan(facts: CardFacts[]): string {
  const lo = Math.min(...facts.map((f) => f.mildest));
  const hi = Math.max(...facts.map((f) => f.hottest));
  if (hi === 0) return "no spice";
  return lo === hi || lo === 0 ? `${SPICE_WORDS[hi]} spice` : `spice from ${SPICE_WORDS[lo]} to ${SPICE_WORDS[hi]}`;
}

export interface SummaryAsk {
  people: number;
  budgetPaise?: number;
  spice?: { min: number; max: number; target?: number; source: "said" | "usual" };
  veg?: boolean;
  jain?: boolean;
  vegan?: boolean;
  light?: boolean;
  breakfast?: boolean;
  /** Pre-verified words the planner enforces by construction (group parts, "no naan"). */
  extra?: string[];
}

/**
 * The words after "Two good fits" / "Only one thing fits", from the cards. Says only what every
 * card is: who it feeds, the budget it is under, its real spice (and that nothing milder or
 * hotter was there when the cards are outside what was asked), veg/Jain/light when true.
 */
export function cardSummary(tools: GuardedTools, cards: OptionCard[], ask: SummaryAsk): string {
  const facts = cards.map((c) => cardFacts(tools, c));
  const bits: string[] = [];
  if (facts.every((f) => f.feeds >= ask.people)) bits.push(peopleWords(ask.people));
  if (ask.budgetPaise && cards.every((c) => spendPaise(tools.state, c.bill) <= ask.budgetPaise!)) bits.push(`under ${rupees(ask.budgetPaise)}${isAllIn(tools.state) ? " in total" : ""}`);
  const dishes = cards.flatMap((c) => c.dishes);
  if (ask.jain && facts.every((f) => f.mains.every((m) => m.jain))) bits.push("Jain");
  else if (ask.vegan && dishes.every((d) => d.diet === "veg" && !d.allergens.includes("dairy") && !d.allergens.includes("egg"))) bits.push("vegan");
  else if (ask.veg && dishes.every((d) => d.diet === "veg")) bits.push("veg");
  bits.push(...(ask.extra ?? []));
  if (ask.breakfast && facts.every((f) => f.mains.every((m) => m.tags.includes("breakfast")))) bits.push("breakfast");
  if (ask.light && facts.every((f) => f.mains.every((m) => m.light))) bits.push("light");
  if (ask.spice) {
    const hi = Math.max(...facts.map((f) => f.hottest));
    const lo = Math.min(...facts.map((f) => f.mildest));
    let s = spiceSpan(facts);
    // Said back in the words "I took" uses for the ask (askedSpiceWord), so the two lines agree. Only when NO card
    // sits inside the asked window: with one mild card on screen, "(nothing mild fits)" would be a lie.
    const fitsAsk = (f: CardFacts) => f.hottest <= ask.spice!.max && f.mildest >= ask.spice!.min;
    if (ask.spice.source === "said" && (hi > ask.spice.max || lo < ask.spice.min) && !facts.some(fitsAsk)) {
      const asked = askedSpiceWord(ask.spice.target ?? (hi > ask.spice.max ? ask.spice.max : ask.spice.min));
      s += ` (nothing ${asked === "no spice" ? "spice-free" : asked} fits)`;
    } else if (hi > ask.spice.max) s += ", nothing milder";
    else if (lo < ask.spice.min) s += ", nothing hotter";
    bits.push(s);
  }
  return bits.join(", ");
}

/** For the grader and tests: the spice level a word in reply text claims, if any. */
export function claimedSpice(text: string): number[] {
  const out: number[] = [];
  const t = text.toLowerCase();
  if (/\bno spice\b/.test(t)) out.push(0);
  if (/\bmild\b/.test(t)) out.push(1);
  if (/\bmedium\b/.test(t)) out.push(2);
  if (/(?<!very )\bhot\b/.test(t)) out.push(3);
  if (/\bvery hot\b/.test(t)) out.push(4);
  return out;
}

// ---------------------------------------------------------------------------
// "Why this": one short line, at most two facts, at most ~45 characters.
// ---------------------------------------------------------------------------

export const WHY_MAX = 45;

export interface WhyContext {
  budgetPaise?: number;
  /** The spice window the customer said this conversation, if any. */
  spice?: { min: number; max: number; source: "said" | "usual" };
  people: number;
}

/** Sets `whyThis` on every card, from facts only. Mutates and returns the cards. */
export function annotateWhy(tools: GuardedTools, cards: OptionCard[], ctx: WhyContext): OptionCard[] {
  const usuals = tools.getUsuals();
  const usualKey = new Set(usuals.map((u) => key(u.lines)));
  const usualRests = new Set(usuals.map((u) => u.restaurantId));
  const profileSpice = tools.customer.tasteProfile.spiceLevel;
  for (const card of cards) {
    const facts: string[] = [];
    const f = cardFacts(tools, card);
    const others = cards.filter((c) => c !== card);
    if (card.isUsual || usualKey.has(key(card.dishes))) facts.push("Your usual");
    else if (usualRests.has(card.restaurant.id)) facts.push("Your usual place");
    if (ctx.budgetPaise && spendPaise(tools.state, card.bill) <= ctx.budgetPaise) {
      const diff = ctx.budgetPaise - spendPaise(tools.state, card.bill);
      facts.push(diff >= 100 ? `${rupees(Math.floor(diff / 100) * 100)} under your budget` : "Right at your budget");
    }
    const sameSpice = f.hottest === f.mildest;
    if (ctx.spice?.source === "said") {
      if (f.hottest <= ctx.spice.max && f.mildest >= ctx.spice.min && sameSpice) facts.push(`${cap(SPICE_WORDS[f.hottest])}, as you asked`);
    } else if (sameSpice && f.hottest === profileSpice && f.hottest > 0) {
      facts.push(`Matches your ${SPICE_WORDS[f.hottest]} spice`);
    }
    if (others.length && others.every((o) => card.eta.maxMinutes < o.eta.maxMinutes)) facts.push(`Fastest: ${formatEta(card)}`);
    if (others.length && others.every((o) => card.bill.grandTotalPaise < o.bill.grandTotalPaise) && !ctx.budgetPaise) {
      const gap = Math.min(...others.map((o) => o.bill.grandTotalPaise)) - card.bill.grandTotalPaise;
      if (gap >= 100) facts.push(`${rupees(Math.floor(gap / 100) * 100)} cheaper`);
    }
    if (ctx.people > 1 && f.feeds >= ctx.people) facts.push(`Feeds ${ctx.people}`);
    facts.push(`Arrives in ${formatEta(card)}`);
    card.whyThis = joinFacts(facts);
  }
  return cards;
}

function joinFacts(facts: string[]): string {
  const [a, b] = facts;
  if (!a) return "";
  if (b && `${a} · ${b}`.length <= WHY_MAX) return `${a} · ${b}`;
  // Second fact too long: try the next ones that fit.
  for (const c of facts.slice(2)) if (`${a} · ${c}`.length <= WHY_MAX) return `${a} · ${c}`;
  return a.length <= WHY_MAX ? a : a.slice(0, WHY_MAX - 1).trimEnd() + "…";
}

function key(lines: Array<{ dishId: string; qty: number }>): string {
  return lines.map((l) => `${l.dishId}x${l.qty}`).sort().join(",");
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
