// Round 37 (decision 0033): every card is checked again, from its own quote, just before the reply goes out.
// A card that breaks a filter, an exclusion, the diet, the spice ask or the shown list is dropped (never padded).
import { etaWithin, isSpicy } from "@newworld/orders/core";
import type { OptionCard } from "@newworld/orders/types";
import { isSafe, spendPaise } from "../guard.ts";
import type { PlanContext } from "../rules.ts";
import { excludedBy, fastOk } from "./foods.ts";
import { chatOk } from "./safety37.ts";
import { subjectTest } from "./filter.ts";
import { floorOf, type Request37 } from "./state.ts";

export type Break = "price" | "rating" | "time" | "diet" | "spice" | "excluded" | "subject" | "shown" | "unsafe" | "gone";

/** Why this card does not fit the request (empty when it does). `allow` lists the misses already said aloud. */
export function breaks(ctx: PlanContext, r: Request37, card: OptionCard, o: { shown?: Set<string>; allow?: Break[]; floorRelaxed?: boolean } = {}): Break[] {
  const tools = ctx.tools;
  const out: Break[] = [];
  const main = card.dishes[0];
  const d = main ? tools.dish(main.dishId) : undefined;
  if (!d) return ["gone"];
  const tags = (tools.restaurant(card.restaurant.id)?.cuisines ?? []).map((c) => c.toLowerCase());
  for (const x of card.dishes) {
    const dx = tools.dish(x.dishId);
    if (!dx || !isSafe(dx, tools.customer, tools.state) || !chatOk(tools.state, dx)) out.push("unsafe");
  }
  if (!subjectTest(r, { combos: true })(d, tags)) out.push("subject");
  if (r.diet === "veg" && d.diet !== "veg") out.push("diet");
  if (r.diet === "vrat" && !fastOk(d)) out.push("diet");
  if (r.diet === "jain" && d.jain !== true) out.push("diet");
  if (r.notJain && (d.jain === true || /\bjain\b/i.test(d.name))) out.push("diet");
  if (r.diet === "non_veg" && d.diet !== "non_veg") out.push("diet");
  if (r.spice === "spicy" && !isSpicy(d)) out.push("spice");
  if (r.spice === "mild" && d.spiceLevel > 1) out.push("spice");
  if (r.maxSpice !== undefined && d.spiceLevel > r.maxSpice) out.push("spice");
  if (excludedBy(d, tags, r.exclude)) out.push("excluded");
  if (r.maxPaise !== undefined && spendPaise(tools.state, card.bill) > r.maxPaise) out.push("price");
  else if (r.minPaise !== undefined && spendPaise(tools.state, card.bill) < r.minPaise) out.push("price");
  const floor = o.floorRelaxed ? undefined : floorOf(r);
  if (floor !== undefined && !(d.rating !== undefined && d.rating >= floor)) out.push("rating");
  if (r.maxMinutes !== undefined && !etaWithin(card.eta, r.maxMinutes)) out.push("time");
  if (o.shown?.has(d.id)) out.push("shown");
  const allow = new Set(o.allow ?? []);
  return out.filter((b) => !allow.has(b));
}

/** Old reply shapes that must never come back (round 36 and earlier): checked by the tests on every reply. */
export const OLD_TEMPLATES: RegExp[] = [
  /\bfor ₹?\d[\d,]* in total\. Rated \d/i,
  /\. Or the .+ for ₹?\d/i,
  /\bDoes that sound good\?/,
  /^(?:Checking|One sec|Let me look|Looking now|Just a moment)\b/i,
  /^Still on\b/,
  /^Same as I said:/,
  /^(?:Thali|Dinner|Lunch|Hot|Dosa|Biryani)[.,] (?:show|nice|then)\b/i,
];
export function oldTemplate(text: string): RegExp | undefined {
  return OLD_TEMPLATES.find((re) => re.test(text));
}
