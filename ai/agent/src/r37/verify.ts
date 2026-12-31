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

// ---------------------------------------------------------------------------------------------------------------
// Output invariants (Steve, fresh3): they hold whatever the parser understood, read from the raw words too.
// ---------------------------------------------------------------------------------------------------------------

const NEGATOR = /^(?:mat|nahi|nahin|nai|chhodo|chodo|hatao|hata|no|not|without|bina|except|skip|drop|nope|nako|exclude|minus)$/;
const NEG_PAIR = [["rule", "out"], ["not", "in"], ["chhod", "do"], ["rehne", "do"]];
const LIST_FILL = /^(?:ye|yeh|sab|sabhi|saare|sare|these|those|all|wagera|vagera|etc|aur|and|or|ya|dikhao|dikhana|ke|the)$/;
const POSITIVE = /^(?:chahiye|chaiye|want|bola|said|asked|please|pls|dikhao|do|de|dena|order|mangwa|mangwao|mangao|i|but)$/;

/**
 * Food keys the raw words rule out: any food word within 4 words of a negator (before or after it), never across a
 * comma or a word that asks for something ("chahiye", "want", "bola"). The parser may miss a wording; this does not.
 * `keep` is the dish asked for, which a correction may name next to a negator ("I said paneer tikka, not ...").
 */
export function rawExcluded(raw: string, foodKeysIn: (span: string) => string[], keep: string[] = []): string[] {
  const tok = raw.toLowerCase().replace(/[’']/g, "").replace(/,/g, " , ").replace(/[^a-z0-9, ]+/g, " ").split(/\s+/).filter(Boolean);
  const neg = tok.map((w, i) => NEGATOR.test(w) || NEG_PAIR.some(([a, b]) => w === a && tok[i + 1] === b));
  const out = new Set<string>();
  for (let i = 0; i < tok.length; i++) {
    if (!neg[i]) continue;
    // After the negator ("no pizza or pasta", "bina noodles").
    const after: string[] = [];
    for (let j = i + 1; j < tok.length && j <= i + 4; j++) {
      if (tok[j] === ",") break;
      if (POSITIVE.test(tok[j]!)) break;
      after.push(tok[j]!);
    }
    // Before it ("chaat aur pizza chhodo", "biryani kebab rolls ye sab mat dikhao").
    // Fillers ("ye sab", "these all", "wagera") don't count toward the four words.
    const before: string[] = [];
    for (let j = i - 1, n = 0; j >= 0 && n < 4; j--) {
      if (tok[j] === ",") break;
      if (POSITIVE.test(tok[j]!) || neg[j]) break;
      before.unshift(tok[j]!);
      if (!LIST_FILL.test(tok[j]!)) n++;
    }
    // "No no, rolls" and "nahi, X chahiye" are corrections, not a no-list: only words next to the negator count.
    for (const k of [...foodKeysIn(` ${after.join(" ")} `), ...foodKeysIn(` ${before.join(" ")} `)]) if (!keep.includes(k)) out.add(k);
  }
  return [...out];
}

/** Every word said next to a negator (the same window as rawExcluded): never a word that ranks or names a dish. */
export function negatedWords(raw: string): Set<string> {
  const tok = raw.toLowerCase().replace(/[’']/g, "").replace(/[,.;!?]/g, " , ").replace(/[^a-z0-9, ]+/g, " ").split(/\s+/).filter(Boolean);
  const neg = tok.map((w, i) => NEGATOR.test(w) || NEG_PAIR.some(([a, b]) => w === a && tok[i + 1] === b) || /^(?:jodna|jodo|nothing)$/.test(w));
  const out = new Set<string>();
  for (let i = 0; i < tok.length; i++) {
    if (!neg[i]) continue;
    out.add(tok[i]!);
    for (let j = i + 1; j < tok.length && j <= i + 4 && tok[j] !== "," && !POSITIVE.test(tok[j]!); j++) out.add(tok[j]!);
    for (let j = i - 1; j >= 0 && j >= i - 4 && tok[j] !== "," && !POSITIVE.test(tok[j]!) && !neg[j]; j--) out.add(tok[j]!);
  }
  return out;
}

const MEAT_RE = /\b(chicken|mutton|lamb|fish|prawns?|shrimps?|egg|eggs|anda|keema|kheema|beef|pork|meat|murgh|gosht|bacon|ham|sausage|pepperoni|tuna|salmon|crab|seafood)\b/;
/** A meat, fish or egg word said for the dish (not ruled out: "chicken nahi", "no egg", "eggless"). */
export function meatAsked(raw: string): string | undefined {
  const t = ` ${raw.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ")} `;
  const m = MEAT_RE.exec(t);
  if (!m) return undefined;
  const at = m.index;
  const before = t.slice(Math.max(0, at - 12), at);
  const after = t.slice(at + m[0].length, at + m[0].length + 14);
  if (/\b(?:no|not|without|bina|non)\s*$/.test(before) || /^\s*(?:nahi|nahin|mat|free|less|not)\b/.test(after)) {
    // Ruled out: look for another one further on.
    const rest = raw.slice(raw.toLowerCase().indexOf(m[1]!) + m[1]!.length);
    return rest.length < raw.length ? meatAsked(rest) : undefined;
  }
  return m[1] === "eggs" || m[1] === "anda" ? "egg" : m[1];
}
