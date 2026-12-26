// Round 23 (decision 0017 §4-7, §10), shared helpers for Liang B's modules. Owner: Liang.
// Every ₹ said comes from a quote; every card is built by the guarded tools (diet and allergens checked).
import type { AgentReply, CartLine, Dish, OptionCard, Quote } from "@newworld/orders/types";
import { isSafe, type GuardedTools } from "./guard.ts";
import type { PlanContext } from "./rules.ts";
import { annotateTrust } from "./trust.ts";
import { mainOf } from "./convo.ts";
import { currentCard, screenCards } from "./voice.ts";

export interface Ctx23 extends PlanContext {
  now: Date;
  focusId?: string;
  /** Opens the bill for an option (index.ts confirmationReply). Never pays. */
  choose: (optionId: string) => AgentReply;
}

export interface Turn23 {
  reply?: AgentReply;
  /** Words to run through the normal path instead (e.g. "top rated pizza"). */
  rewrite?: string;
  /** The cards on screen did not change. */
  keep?: boolean;
  /** Shaped here: the advisor's list shaping must not run. */
  own?: boolean;
  /** Replaces the shaped list's line (a lead said before it). */
  lead?: (r: AgentReply) => AgentReply;
}

/** Plain JSON memory for round 23 (B), kept on the conversation. */
export interface R23BState {
  /** The two cards last compared ("which is cheaper?" then means these). */
  compare?: { ids: string[]; turn: number };
  /** Boilerplate already said in this conversation. */
  said?: string[];
}

export function r23b(state: GuardedTools["state"]): R23BState {
  const s = state as GuardedTools["state"] & { r23b?: R23BState };
  s.r23b ??= {};
  return s.r23b;
}

export function norm(s: string): string {
  return ` ${s.toLowerCase().replace(/[’`]/g, "'").replace(/'s\b/g, "s").replace(/[^a-z0-9₹: ]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function listWords(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

export const SPICE = ["no spice", "mild", "medium", "hot", "very hot"] as const;
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

export function isMainCourse(d: Pick<Dish, "course">): boolean {
  return !SIDE.has(d.course);
}

/** The cards on screen now (live options only). */
export function screen(tools: GuardedTools): OptionCard[] {
  return screenCards(tools);
}

export function current(ctx: Ctx23): OptionCard | undefined {
  return currentCard(ctx.tools, ctx.focusId);
}

export function dishOf(tools: GuardedTools, card: OptionCard): Dish | undefined {
  return mainOf(tools, card);
}

export function nameOf(tools: GuardedTools, card: OptionCard): string {
  return mainOf(tools, card)?.name ?? card.headline;
}

export function quoteOf(tools: GuardedTools, card: OptionCard): Quote | undefined {
  const o = tools.state.options.get(card.optionId);
  return o ? tools.state.quotes.get(o.quoteId) : undefined;
}

const ORD: Record<string, number> = { first: 1, "1st": 1, one: 1, second: 2, "2nd": 2, two: 2, third: 3, "3rd": 3, three: 3, fourth: 4, "4th": 4, four: 4, fifth: 5, "5th": 5, five: 5 };

/** "the 2nd one", "the third", "number 2": a 1-based position, or undefined. */
export function ordinalIn(t: string): number | undefined {
  const m = /\b(?:the )?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)\b|\b(?:number|no|option|card) ?([1-5])\b/.exec(t);
  if (!m) return undefined;
  return m[1] ? ORD[m[1]] : Number(m[2]);
}

/**
 * A card for these lines at this kitchen, built and quoted now (a fresh quote). Every dish is re-checked
 * against diet and allergens first; undefined when any is unsafe, sold out or the cart fails.
 */
export function cardFor(tools: GuardedTools, restaurantId: string, lines: CartLine[], headline: string): OptionCard | undefined {
  try {
    for (const l of lines) {
      const d = tools.dish(l.dishId);
      if (!d || !d.available || !isSafe(d, tools.customer, tools.state)) return undefined;
      tools.allowDish(d);
    }
    const q = tools.quote(tools.buildCart(restaurantId, lines).id);
    const card = tools.hydrateOption(q.id, headline.slice(0, 60), "");
    annotateTrust(tools, [card], { people: 1 });
    return card;
  } catch {
    return undefined;
  }
}

/** Adds cards to the screen memory (so "pay" and pointing words can find them later). */
export function remember(tools: GuardedTools, cards: OptionCard[]): void {
  const st = tools.state;
  const have = new Set(((st.lastCards ?? []) as OptionCard[]).map((c) => c.optionId));
  st.lastCards = [...((st.lastCards ?? []) as OptionCard[]), ...cards.filter((c) => !have.has(c.optionId))];
}

/** "Mini Veg Biryani at Saffron Handi Biryani". */
export function at(tools: GuardedTools, card: OptionCard): string {
  return `${nameOf(tools, card)} at ${card.restaurant.name}`;
}

export function etaWords(card: { eta: { minMinutes: number; maxMinutes: number } }): string {
  return `${card.eta.minMinutes}–${card.eta.maxMinutes} min`;
}

/** "7:30 pm" in India time. */
export function clock(d: Date): string {
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).replace(/\s?([ap])\.?m\.?/i, (_x, a: string) => ` ${a.toLowerCase()}m`);
}

/** Hours and minutes in India time. */
export function istParts(d: Date): { h: number; m: number; day: number; date: string } {
  const f = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour12: false, timeZone: "Asia/Kolkata" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return { h: Number(p.hour) % 24, m: Number(p.minute), day: days.indexOf(p.weekday!), date: `${p.year}-${p.month}-${p.day}` };
}

export function dayMonth(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

/** Words in a sentence, for the spoken cap. */
export function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

/** "₹272" -> "272 rupees" for voice; no quotes. */
export function spokenOf(s: string): string {
  return s.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees").replace(/[“”"]/g, "");
}
