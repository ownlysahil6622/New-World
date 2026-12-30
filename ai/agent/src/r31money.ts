// Round 31 (decision 0028, Sahil's voice spec docs/design/0031): money, prices, confirm and pay. Owner: Liang A.
//
// One pass at the end of every turn (index.ts), after every other shaper:
//   1. Prices are the total only: "₹165 in total", never "₹119 (₹165 all in)". Spoken prices are words: "one sixty-five".
//   2. A reply with picks names at most two by voice, and says how they differ.
//   3. A bill just opened is confirmed in one sentence: dish, quantity, total, address. The next yes asks how to pay
//      (UPI, "like last time" when the customer has a past order), the yes after that opens UPI. The PIN is typed.
//   4. A dish switched with an order in progress: "Swapped. …, ₹N in total, to your home. Good to go?"
//   5. "My usual" names the usual and says a price change since last time; no past order: ask what it is.
//   6. One add-on chip at most, only when it keeps the total in budget, gone after a no.
//   7. Nothing fits rating and price at once: say so, then one of each, in totals, and ask which matters more.
// Every ₹ comes from a quote, the open bill, past orders in the data, or the customer's own number.

import type { AgentReply, ConfirmationCard, OptionCard } from "@newworld/orders/types";
import { ratingOf, type Ask } from "./ask.ts";
import { cardFor, remember } from "./common23.ts";
import { mainOf } from "./convo.ts";
import { isAllIn, spendPaise } from "./guard.ts";
import { find29, misses, nameOf } from "./r29.ts";
import { setWhich30 } from "./r30.ts";
import { r20 } from "./r20.ts";
import { talk } from "./page.ts";
import { someoneElse } from "./r31talk.ts";
import type { PlanContext } from "./rules.ts";
import { isAffirm, s24 } from "./state.ts";
import { payIntent, voice } from "./voice.ts";
import { word } from "./r32words.ts";
import { oneYes } from "./r33.ts";

// ---------------------------------------------------------------------------
// Prices said naturally
// ---------------------------------------------------------------------------

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 0..99 in words: "seven", "forty", "sixty-five". */
function upTo99(n: number): string {
  if (n < 20) return ONES[n]!;
  return n % 10 ? `${TENS[Math.floor(n / 10)]}-${ONES[n % 10]}` : TENS[Math.floor(n / 10)]!;
}

/** 0..999 in plain words: "two hundred", "three hundred and five", "nine hundred and ninety-nine". */
function upTo999(n: number): string {
  if (n < 100) return upTo99(n);
  const h = Math.floor(n / 100);
  const r = n % 100;
  return r ? `${ONES[h]} hundred and ${upTo99(r)}` : `${ONES[h]} hundred`;
}

/**
 * A rupee amount the way people in India say a price: "one sixty-five" (₹165), "two hundred" (₹200), "three oh five"
 * (₹305), "fourteen ninety-five" (₹1,495), "fifteen hundred" (₹1,500), "two thousand" (₹2,000), "ninety-nine" (₹99).
 * Rounded to the rupee. No symbol and no "rupees": the sentence says "in total".
 */
export function sayRupees(paise: number): string {
  const n = Math.max(0, Math.round(paise / 100));
  if (n < 100) return upTo99(n);
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const r = n % 100;
    if (!r) return `${ONES[h]} hundred`;
    return r < 10 ? `${ONES[h]} oh ${ONES[r]}` : `${ONES[h]} ${upTo99(r)}`;
  }
  if (n < 10000) {
    const hi = Math.floor(n / 100);
    const r = n % 100;
    if (n % 1000 === 0) return `${ONES[n / 1000]} thousand`;
    // 1,005 or 2,050: the hundreds digit is 0, so "one thousand and five", "two thousand and fifty".
    if (hi % 10 === 0) return `${ONES[Math.floor(n / 1000)]} thousand and ${upTo99(r)}`;
    if (!r) return `${upTo99(hi)} hundred`;
    return r < 10 ? `${upTo99(hi)} oh ${ONES[r]}` : `${upTo99(hi)} ${upTo99(r)}`;
  }
  if (n < 100000) {
    const th = Math.floor(n / 1000);
    const r = n % 1000;
    return r ? `${upTo99(th)} thousand ${upTo999(r)}` : `${upTo99(th)} thousand`;
  }
  const lakh = Math.floor(n / 100000);
  const r = n % 100000;
  return `${upTo999(lakh)} lakh${r ? ` ${sayRupees(r * 100)}` : ""}`;
}

const rs = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
const amount = (s: string) => Number(s.replace(/,/g, "")) * 100;

/**
 * The text with every double price made one total: "₹119 (₹165 all in)" -> "₹165 in total", "₹119 before fees (₹165
 * all in)" -> "₹165 in total", "₹165 all in" -> "₹165 in total". A food-only price beside nothing ("Top pick: X, ₹119")
 * is left alone: the shapers that wrote those now write the total themselves.
 */
export function totalOnly(text: string): string {
  return text
    .replace(/₹\d+(?:,\d{2,3})* (?:before fees |for the food |food )?\((₹\d+(?:,\d{2,3})*) all[- ]in\)/g, "$1 in total")
    .replace(/(₹\d+(?:,\d{2,3})*) all[- ]in\b/g, "$1 in total")
    .replace(/\bin total(?:,? in total)+\b/g, "in total");
}

/**
 * A food-only price said alone ("…, veg, 209 rupees") becomes that card's total ("₹265 in total"): an amount that is
 * some card's item total and no card's total, and not the customer's own limit ("under ₹200", "your ₹200").
 */
export function itemsToTotals(s: string, bills: Array<{ itemTotalPaise: number; grandTotalPaise: number }>, allIn = true): string {
  if (!allIn || !bills.length) return s;
  const grand = new Set(bills.map((b) => b.grandTotalPaise));
  return s.replace(/(\b(?:under|below|over|max|upto|up to|within|your|than|of)\s+)?(?:₹(\d+(?:,\d{2,3})*)|\b(\d+(?:,\d{2,3})*) rupees\b)(?! (?:in total|all in|over\b|more\b|less\b))/gi, (m, pre: string | undefined, a?: string, b?: string) => {
    if (pre) return m;
    const p = amount((a ?? b)!);
    if (grand.has(p)) return m;
    const bill = bills.find((x) => x.itemTotalPaise === p && x.grandTotalPaise !== p);
    return bill ? `${rs(bill.grandTotalPaise)} in total` : m;
  });
}

/** Spoken: "165 rupees" / "₹165" said as words; double prices as one total; "(sample data)" and symbols never read. */
const COUNT_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

export function spokenPrices(spoken: string): string {
  const s = totalOnly(spoken.replace(/(\d+(?:,\d{2,3})*) rupees\b/g, "₹$1"))
    .replace(/\s*\(sample data\)/g, "")
    .replace(/₹(\d+(?:,\d{2,3})*)/g, (_m, n: string) => sayRupees(amount(n)))
    .replace(/\brupees all in\b/g, "in total")
    // Counts by voice in words, never "x2" or "2 ×": "two Soya Chaap Biryanis".
    .replace(/\b(\d{1,2}) ?[×x] ?(?=[A-Z])/g, (_m, n: string) => `${COUNT_WORDS[+n] ?? n} `)
    .replace(/((?:[A-Z][\w'&-]*)(?: (?:[A-Z][\w'&-]*|with|and|of|in))*) ?[×x] ?(\d{1,2})\b/g, (_m, name: string, n: string) => `${COUNT_WORDS[+n] ?? n} ${name}`)
    .replace(/[“”"₹]/g, "");
  return s.replace(/\s{2,}/g, " ").trim();
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

interface S31 {
  /** The order in progress: "confirm" (the one-sentence confirmation was asked), "method" (how to pay was asked). */
  stage?: "confirm" | "method";
  /** The bill held back while the confirm question is asked (round 31 web contract): sent on the yes. */
  pending?: { optionId: string; conf: ConfirmationCard };
  /** Bills (order ids) already confirmed or shown, so showing the open bill again is never a new order. */
  seen?: string[];
  /** The bill the stage is about (order id), and what was in it, so a switch can say "Swapped". */
  orderId?: string;
  dishes?: string[];
  turn?: number;
  /** The add-on chip went out on this turn; a "no" right after drops it for the rest of the order. */
  addOnTurn?: number;
  addOnRefused?: boolean;
  addOnShown?: number;
  /** The turn "UPI only for now. Pay by UPI?" was asked at the confirm step: the yes is the confirm and the method. */
  payAsk?: number;
  /** The search (its words) and allergy line said last: the line is not said again for the same search. */
  leftOut?: string;
  /** "Which matters more, rating or price?" was asked: the two cards (rated first), so "price" / "rating" picks one. */
  rp?: { rated: string; cheap: string; turn: number; cards: OptionCard[] };
}
function s31(ctx: PlanContext): S31 {
  // state.m31 (state.s31 is Liang B's talk state, r31talk.ts).
  const s = ctx.tools.state as { m31?: S31 };
  s.m31 ??= {};
  return s.m31;
}

export interface Money31 {
  /** The customer's words this turn ("" for taps). */
  said: string;
  /** True on a text turn. */
  textTurn: boolean;
  /** Opens the bill for a card (index.ts orderCard). */
  order?: (card: OptionCard) => AgentReply;
  /** The card the customer tapped or has open (web: focus.optionId); a yes means that card. */
  focus?: string;
}

// ---------------------------------------------------------------------------
// Words for an order
// ---------------------------------------------------------------------------

const QTY = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plain = (name: string) => name.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
const plural0 = (name: string, n: number) => (n > 1 && !/s$/i.test(name) ? (/(?:x|ch|sh)$/i.test(name) ? `${name}es` : `${name}s`) : name);
// Part 3 follow-up (10): the size or portion the customer pays for stays in the confirm ("one Kokum Sherbet (Regular)").
const SIZE = /\b(?:regular|large|small|medium|mini|half|full|single|double|family|jumbo|cup|glass|bottle|can|pint|\d+\s*(?:inch|in|ml|l|litre|liter|g|gm|kg|pcs|pc|pieces?)|\d+\s*"|kulhad|plate|bowl|box|portion|serves?\s*\d+)\b/i;
const sizeOf = (name: string) => {
  const b = [...name.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]!.trim()).filter((x) => SIZE.test(x));
  return b.length ? ` (${b.join(", ")})` : "";
};
const plural = (name: string, n: number) => plural0(name, n);

/** "One Mini Veg Biryani", "Paneer Butter Masala and two Butter Naans". */
export function orderWords(lines: Array<{ name: string; qty: number }>): string {
  const parts = lines.map((l) => `${QTY[l.qty] ?? String(l.qty)} ${plural(plain(l.name), l.qty)}${sizeOf(l.name)}`);
  if (parts.length > 3) return `Your ${lines.reduce((n, l) => n + l.qty, 0)} dishes`;
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "Your order");
  return cap1(joined);
}

/** "to your home in Koramangala"; undefined when the data has no address label. */
export function addressWords(to: ConfirmationCard["deliverTo"] | undefined): string | undefined {
  if (!to?.label?.trim()) return undefined;
  const label = to.label.trim();
  const own = /^(?:home|office|work|hostel|flat|pg)$/i.test(label) ? `your ${label.toLowerCase()}` : label;
  return `to ${own}${to.area ? ` in ${to.area}` : ""}`;
}

/** "to your home in Koramangala", or "to Priya's address" when the order is for someone else (Liang B's flag). */
function whereTo(_ctx: PlanContext, conf: ConfirmationCard): string | undefined {
  // Delivery elsewhere is cut this round (Steve): always the saved address on the order.
  return addressWords(conf.deliverTo);
}

function confirmReply(ctx: PlanContext, conf: ConfirmationCard, optionId: string, base: AgentReply, swapped: boolean): AgentReply {
  const what = orderWords(conf.lines);
  const total = conf.bill.grandTotalPaise;
  const to = whereTo(ctx, conf);
  const lead = swapped ? "Swapped. " : "";
  // Over the budget said (ordered by name, or a closest taken): said once more, plainly, before the yes.
  // The budget on the wish list is the current one (a "300 is fine" after the search changed it); the ask is the fallback.
  const wl = (ctx.tools.state as { s24?: { wishes?: { budget?: { maxPaise?: number } } } }).s24?.wishes;
  const cap = wl ? wl.budget?.maxPaise : (s24(ctx.tools.state).ask as Ask | undefined)?.maxTotalPaise;
  // Round 36: the line just before said how far over it is ("₹7 over your ₹200"): said once, never again at the yes.
  const saidOver = /\bover your ₹/.test(talk(ctx.tools.state).lastText ?? "");
  const over = cap && !saidOver ? spendPaise(ctx.tools.state, conf.bill) - cap : 0;
  const food = isAllIn(ctx.tools.state) ? "" : " for the food";
  const overSay = (f: (p: number) => string) => (over >= 100 ? `, ${f(over)} over your ${f(cap!)}${food}` : "");
  const hi = isHi(ctx);
  // Round 32 (decision 0029): the confirm sentence in turn, never the same twice in a row; always the full total and
  // the address. One wording is chosen for the turn, then said with "₹207" on screen and "two oh seven" by voice.
  const lower1 = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  const tpl = to && !swapped ? word(ctx.tools.state, "confirm", hi, { what: lower1(what), whatHi: lower1(orderWordsHi(conf.lines)), total: "\u0001", over: "\u0002", overHi: "\u0002", to, toHi: toHi(to) }) : undefined;
  const say = (p: string, f: (p: number) => string) => {
    if (tpl) return tpl.replace("\u0001", p).replace("\u0002", hi ? (over >= 100 ? `, aapke ${f(cap!)} se ${f(over)} zyada` : "") : overSay(f));
    if (hi) {
      const head = `${orderWordsHi(conf.lines)}, ${p} total${over >= 100 ? `, aapke ${f(cap!)} se ${f(over)} zyada` : ""}`;
      return to ? (swapped ? `Badal diya. ${head}, ${toHi(to)}. Order kar doon?` : `${head}, ${toHi(to)}. Order kar doon?`) : `${swapped ? "Badal diya. " : ""}${head}. Kahan bhejna hai?`;
    }
    const head = `${what}, ${p} in total${overSay(f)}`;
    return to ? (swapped ? `${lead}${head}, ${to}. Shall I place it?` : `${head}, ${to}. Shall I place it?`) : `${lead}${head}. Where should it go?`;
  };
  const { offer: _o, close: _c, confirmation: _f, act: _a, options: _p, pick: _k, runnerUps: _r, ...rest } = base;
  const qty = conf.lines.reduce((n, l) => n + l.qty, 0);
  // A note the bill line led with stays ("There's no half or small size of the X near you, so it's the usual portion.").
  const note = /^((?:[^.?!]+\.\s*){1,2}?)\s*(?:Opening the bill|Done\.)/.exec(base.text)?.[1]?.trim();
  const lead0 = note && note.length < 180 && !/₹/.test(note) ? `${note} ` : "";
  return { ...rest, text: lead0 + say(rs(total), rs), spoken: lead0 + say(sayRupees(total), sayRupees), confirm: { optionId, qty, totalPaise: total, ...(to ? { to: to.replace(/^to /, "") } : {}) }, suggestions: ["Yes", "Change it"] };
}

// ---------------------------------------------------------------------------
// Two options, said with how they differ
// ---------------------------------------------------------------------------

const SPICE_SAID = ["not spicy", "mild", "medium spicy", "spicy", "very spicy"];

interface Facts {
  card: OptionCard;
  name: string;
  total: number;
  spice?: number;
  rating?: number;
  serves?: number;
  minutes: number;
}
/** By voice: "one sixty-five in total"; with a food-price budget, both, so the budget is heard honestly ("food one ninety, two eighty-six in total"). */
function priceSay(ctx: PlanContext, c: OptionCard): string {
  const b = c.bill;
  if (isAllIn(ctx.tools.state) || b.itemTotalPaise === b.grandTotalPaise) return `${sayRupees(b.grandTotalPaise)} in total`;
  return `food ${sayRupees(b.itemTotalPaise)}, ${sayRupees(b.grandTotalPaise)} in total`;
}

function facts(ctx: PlanContext, c: OptionCard): Facts {
  const d = mainOf(ctx.tools, c);
  return { card: c, name: nameOf(ctx, c), total: c.bill.grandTotalPaise, spice: d?.spiceLevel, rating: ratingOf(d, ctx.tools.restaurant(c.restaurant.id)), serves: d?.serves, minutes: c.eta.maxMinutes };
}

/**
 * How two picks differ, in the order a customer cares: heat, rating, time, size; then price alone (both prices are
 * said anyway). Each side is a short phrase said after the price: "with a real kick", "milder", "rated 4.6".
 */
export function differ(a: Pick<Facts, "total" | "spice" | "rating" | "serves" | "minutes">, b: Pick<Facts, "total" | "spice" | "rating" | "serves" | "minutes">): [string, string] {
  if (a.spice !== undefined && b.spice !== undefined && a.spice !== b.spice) {
    const side = (x: number, y: number) => (x > y ? (x >= 3 ? "with a real kick" : "a bit spicier") : x <= 1 ? (x === 0 ? "not spicy at all" : "mild") : "milder");
    return [side(a.spice, b.spice), side(b.spice, a.spice)];
  }
  if (a.rating !== undefined && b.rating !== undefined && Math.abs(a.rating - b.rating) >= 0.2) return [`rated ${a.rating}`, `rated ${b.rating}`];
  if (Math.abs(a.minutes - b.minutes) >= 8) return a.minutes < b.minutes ? ["here sooner", "a little slower to arrive"] : ["a little slower to arrive", "here sooner"];
  if (a.serves && b.serves && a.serves !== b.serves) return [`serves ${QTY[a.serves] ?? a.serves}`, `serves ${QTY[b.serves] ?? b.serves}`];
  return ["", ""];
}

/** The text's own closing question (the last sentence ending in "?"), if it has one. */
function closingOf(text: string): string | undefined {
  return /([^.?!]*\?)\s*$/.exec(text)?.[1]?.trim();
}
/** A lead-in like "Mild, then." or "Under ₹200 in total, then." */
const HEAD = /^((?:Same as I said: )?(?:[A-Z][A-Za-z ]{0,30} it is\.|[A-Z][^.?!]{0,50}, (?:then|sure)\.|Sorry(?: about that)?[^.]*\.|Got it\.))\s*/;

/** What a single pick is, in words: "rated 4.9 and mild" (only what was asked, or a rating worth saying). */
function oneLine(ctx: PlanContext, f: Facts): string {
  const ask = s24(ctx.tools.state).ask as Ask | undefined;
  const bits: string[] = [];
  if (f.rating !== undefined && (ask?.minRating !== undefined || f.rating >= 4.5)) bits.push(`rated ${f.rating}`);
  if (f.spice !== undefined && (ask?.spiceMax !== undefined || ask?.spiceMin !== undefined)) bits.push(SPICE_SAID[f.spice] ?? "spicy");
  return bits.length ? `, ${bits.join(" and ")}` : "";
}

function picksSpoken(ctx: PlanContext, reply: AgentReply): AgentReply {
  const opts = reply.options ?? [];
  const hero = opts.find((c) => c.optionId === reply.pick) ?? opts[0];
  if (!hero) return reply;
  const others = opts.filter((c) => c !== hero);
  // The second named: the one the line already names, else the next on screen.
  const second = others.find((c) => reply.text.includes(nameOf(ctx, c))) ?? others[0];
  const head = HEAD.exec(reply.text)?.[1]?.replace(/^Same as I said: /, "") ?? "";
  const a = facts(ctx, hero);
  const q0 = closingOf(reply.text);
  // One question: the line's own closing question (the offer a yes takes up), else the either-or.
  const q = q0 ?? (second ? "Which sounds more like you?" : "Does that sound good?");
  if (!second) {
    // Only a spoken line that reads the card's data out ("X from Y: paneer, veg, under …, rated …") is said again.
    if (reply.spoken && !/: [^.?]*,[^.?]*,/.test(reply.spoken)) return reply;
    const body = `The ${plain(a.name)} from ${hero.restaurant.name.replace(/\.$/, "")}${oneLine(ctx, a)}, ${priceSay(ctx, a.card)}.`;
    return { ...reply, spoken: spokenPrices([head, body, q].filter(Boolean).join(" ")) };
  }
  const b = facts(ctx, second);
  const [da, db] = differ(a, b);
  const food = !isAllIn(ctx.tools.state);
  const body = `The ${plain(a.name)} for ${priceSay(ctx, a.card)}${da ? `, ${da}` : ""}, or the ${plain(b.name)} for ${food ? priceSay(ctx, b.card) : sayRupees(b.total)}${db ? `, ${db}` : ""}.`;
  const spoken = spokenPrices([head, body, q].filter(Boolean).join(" "));
  // The line on screen names the same two (the third stays a card): "Also X and Y." -> "Also X."
  let text = reply.text;
  const third = others.filter((c) => c !== second).map((c) => nameOf(ctx, c));
  for (const n of third) {
    text = text.replace(new RegExp(`(Also [^.]*?)(?:,? and |, )${esc(n)}(?=[.,])`), "$1").replace(new RegExp(`Also ${esc(n)}(?:,? and | , )`), "Also ");
  }
  return { ...reply, text, spoken };
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------------------------------------------------------------------------
// Nothing fits rating and price at once (spec example 2)
// ---------------------------------------------------------------------------

function ratingOrPrice(ctx: PlanContext, reply: AgentReply): AgentReply {
  const { tools } = ctx;
  const ask = s24(tools.state).ask as Ask | undefined;
  if (!ask || ask.minRating === undefined || ask.maxTotalPaise === undefined) return reply;
  if (!reply.closest || reply.options?.length !== 1 || reply.confirmation || reply.act) return reply;
  const c = reply.options[0]!;
  const miss = misses(ctx, ask, c);
  if (miss.length !== 1 || (miss[0] !== "minRating" && miss[0] !== "maxTotalPaise")) return reply;
  const skip = new Set([mainOf(tools, c)?.id ?? ""]);
  // The other side: the closest meets rating but not price -> the best in budget (rating let go), and vice versa.
  const relaxed: Ask = miss[0] === "maxTotalPaise" ? { ...ask, minRating: undefined } : { ...ask, maxTotalPaise: undefined };
  const alt = find29(ctx, relaxed, skip);
  if (!alt || alt.miss.length) return reply;
  const altMiss = misses(ctx, ask, alt.card);
  if (altMiss.length !== 1 || altMiss[0] === miss[0]) {
    if (!altMiss.length) return reply; // a full fit after all: the engine's own reply stands
    tools.state.options.delete(alt.card.optionId);
    return reply;
  }
  const [rated, cheap] = miss[0] === "maxTotalPaise" ? [c, alt.card] : [alt.card, c];
  const fr = facts(ctx, rated);
  const fc = facts(ctx, cheap);
  if (fr.rating === undefined || fc.rating === undefined) return reply;
  const r = ask.minRating;
  const st = tools.state;
  st.lastCards = [...((st.lastCards ?? []) as OptionCard[]).filter((x) => x.optionId !== alt.card.optionId), alt.card];
  st.lastOptionIds = [rated.optionId, cheap.optionId];
  setWhich30(ctx, [rated, cheap]);
  s31(ctx).rp = { rated: rated.optionId, cheap: cheap.optionId, turn: s24(st).turn ?? 0, cards: [rated, cheap] };
  const allIn = isAllIn(st);
  const lead = `Nothing rated ${r}${Number.isInteger(r) ? "+" : " or more"} comes in under ${rs(ask.maxTotalPaise)}${allIn ? "" : " for the food"} right now.`;
  const price = (f: Facts) => (allIn ? rs(f.total) : rs(spendPaise(st, f.card.bill)));
  const left = reply.filtered && !lead.includes(reply.filtered) ? ` ${reply.filtered}` : "";
  const text = `${lead} There's the ${fr.name}, rated ${fr.rating} at ${price(fr)}${allIn ? " in total" : ""}, or the ${fc.name}, rated ${fc.rating} at ${price(fc)}.${left} Which matters more, rating or price?`;
  const spoken = spokenPrices(`${lead} There's one rated ${fr.rating} at ${price(fr)}, or one rated ${fc.rating} at ${price(fc)}. Which matters more, rating or price?`.replace(/ (\d)\.(\d)\b/g, " $1 point $2"));
  const { offer: _o, pick: _p, close: _c, ...rest } = reply;
  return { ...rest, text, spoken, options: [rated, cheap], runnerUps: [cheap.optionId], suggestions: [fr.name, fc.name, "Something else"] };
}

// ---------------------------------------------------------------------------
// "My usual" (spec example 10)
// ---------------------------------------------------------------------------

const USUAL = /\b(?:my usual|the usual|usual order|same as (?:always|usual)|mera usual|wahi purana|jo hamesha)\b/i;

function usual(ctx: PlanContext, reply: AgentReply, said: string): AgentReply {
  if (!USUAL.test(said) || reply.confirmation || reply.act) return reply;
  const { tools } = ctx;
  const hist = [...tools.customer.orderHistory].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  if (!hist.length) {
    if (reply.options?.some((c) => c.isUsual)) return reply;
    const text = "I don't have a past order for you yet. What's your usual?";
    return { text, spoken: text, suggestions: ["Biryani", "Burger", "Something light"] };
  }
  const key = (lines: Array<{ dishId: string; qty: number }>) => lines.map((l) => `${l.dishId}x${l.qty}`).sort().join("+");
  if ((reply.options?.length ?? 0) > 1 && reply.options!.some((c) => c.isUsual)) return reply; // several usuals: the engine's list
  let card = reply.options?.length === 1 ? reply.options[0] : undefined;
  let q = card ? tools.state.quotes.get(card.quoteId) : undefined;
  let last = card && q ? hist.find((h) => h.restaurantId === card!.restaurant.id && key(h.lines) === key(q!.lines)) : undefined;
  // The engine found no usual (one past order is not a habit to it): the last order, quoted now, is what "my usual" means.
  if (!last) {
    const h = hist[0]!;
    const made = cardFor(tools, h.restaurantId, h.lines, "Your usual");
    if (!made) return reply;
    remember(tools, [made]);
    tools.state.lastOptionIds = [made.optionId];
    card = made;
    q = tools.state.quotes.get(made.quoteId);
    last = h;
    reply = { text: "", options: [made], pick: made.optionId, suggestions: ["Order this", "Something else"] };
  }
  if (!card || !q) return reply;
  const now = card.bill.grandTotalPaise;
  const was = last.grandTotalPaise;
  const diff = Math.round((now - was) / 100) * 100;
  const what = orderWords(q.lines);
  const from = card.restaurant.name;
  const change = Math.abs(diff) < 100 ? "the same as last time" : `${rs(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than last time`;
  const text = `Your usual: ${what.charAt(0).toLowerCase()}${what.slice(1)} from ${from}. It's ${rs(now)} today, ${change}. Still good?`;
  const spoken = `Your usual: ${what.charAt(0).toLowerCase()}${what.slice(1)} from ${from}. It's ${sayRupees(now)} today, ${Math.abs(diff) < 100 ? "the same as last time" : `${sayRupees(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than last time`}. Still good?`;
  // "Still good?" is an offer of this card: the next bare "yes" orders it (index.ts reads billOffer).
  r20(tools.state).billOffer = { optionId: card.optionId, turn: talk(tools.state).turns ?? 0 };
  return { ...reply, text, spoken, offer: { kind: "bill", optionId: card.optionId, question: "Still good?" }, pick: card.optionId };
}

// ---------------------------------------------------------------------------
// One add-on, in budget, dropped after a no (spec §4)
// ---------------------------------------------------------------------------

const ADD_ON = /^(?:add (?:a |an |some )?(?:drink|side|dessert|raita|naan|bread|starter)s?|add .+|one more)$/i;
const NO = /^(?:no|nope|nah|nahi|na|no thanks|no thank you|not now|skip|nahi chahiye|bas|that'?s all|that'?s it|no need)\b/i;

function addOns(ctx: PlanContext, reply: AgentReply, said: string): AgentReply {
  const st = s31(ctx);
  const turn = s24(ctx.tools.state).turn ?? 0;
  if (st.addOnTurn !== undefined && st.addOnTurn === turn - 1 && NO.test(said.trim())) st.addOnRefused = true;
  const chips = reply.suggestions ?? [];
  const offered = chips.filter((s) => ADD_ON.test(s) && !/^add .+ instead$/i.test(s));
  if (!offered.length) return reply;
  const drop = (why: boolean) => (why ? { ...reply, suggestions: chips.filter((s) => !offered.includes(s)) } : reply);
  if (st.addOnRefused) return drop(true);
  // At most one add-on offer per order: the chip shows on one reply about this order.
  const hero = (reply.options ?? []).find((c) => c.optionId === reply.pick) ?? reply.options?.[0];
  const ask = s24(ctx.tools.state).ask as Ask | undefined;
  const budget = ask?.maxTotalPaise;
  if (budget !== undefined && hero) {
    const room = budget - spendPaise(ctx.tools.state, hero.bill);
    const menu = ctx.tools.safeKitchenMenu(hero.restaurant.id) ?? [];
    const cheapest = Math.min(...menu.filter((h) => h.dish.course === "drink" && h.dish.available !== false).map((h) => h.dish.pricePaise));
    // A drink adds its price and 5% GST; nothing on the menu, or no room: no add-on.
    if (!Number.isFinite(cheapest) || Math.ceil(cheapest * 1.05) > room) return drop(true);
  } else if (budget !== undefined) return drop(true);
  if ((st.addOnShown ?? 0) >= 1 && st.addOnTurn !== undefined && st.addOnTurn < turn - 1) return drop(true);
  st.addOnTurn = turn;
  st.addOnShown = (st.addOnShown ?? 0) + 1;
  return reply;
}

// ---------------------------------------------------------------------------
// Confirm, then how to pay, then UPI (spec §3.5 to §3.7)
// ---------------------------------------------------------------------------

const UPI_WORD = /^\s*(?:(?:by|via|with|using|through|on) )?upi(?: (?:please|pls|hi|only|se|karo|kar do))?\s*[.!]*\s*$/i;

/** The customer writes Hinglish (Liang B's state.s31.lang): the money lines answer in Hinglish too. */
function isHi(ctx: PlanContext): boolean {
  return (ctx.tools.state as { s31?: { lang?: string } }).s31?.lang === "hi";
}
const QTY_HI = ["", "Ek", "Do", "Teen", "Chaar", "Paanch", "Chhe", "Saat", "Aath", "Nau", "Das"];
function orderWordsHi(lines: Array<{ name: string; qty: number }>): string {
  if (lines.length > 3) return `Aapki ${lines.reduce((n, l) => n + l.qty, 0)} dishes`;
  const parts = lines.map((l, i) => `${i ? (QTY_HI[l.qty] ?? String(l.qty)).toLowerCase() : (QTY_HI[l.qty] ?? String(l.qty))} ${plain(l.name)}${sizeOf(l.name)}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} aur ${parts.at(-1)}` : (parts[0] ?? "Aapka order");
}
/** "to your home in Koramangala" -> "aapke Koramangala wale ghar pe"; "to Priya's address" -> "Priya ke address pe". */
function toHi(to: string): string {
  const own = /^to your (\w+)(?: in (.+))?$/.exec(to);
  if (own) {
    const place = own[1] === "home" ? "ghar" : own[1] === "office" || own[1] === "work" ? "office" : own[1]!;
    return `aapke ${own[2] ? `${own[2]} wale ` : ""}${place} pe`;
  }
  const their = /^to (.+)'s address$/.exec(to);
  if (their) return `${their[1]} ke address pe`;
  if (to === "to their address") return "unke address pe";
  return `${to.replace(/^to /, "")} pe`;
}

function payLine(conf: ConfirmationCard, app?: string, hi = false): { text: string; spoken: string } {
  const mins = conf.eta.maxMinutes;
  if (hi) {
    const via = app ? `UPI app ${app} pe` : "UPI pe";
    return {
      text: `Maine ${via} request bhej di hai${app ? "" : ": apna app chuniye"}. PIN daal ke approve kijiye; uske baad lagbhag ${mins} minute mein pahunch jayega. PIN daalne tak koi paisa nahi katega.`,
      spoken: `${via} request bhej di. PIN se approve kijiye; lagbhag ${mins} minute mein pahunch jayega.`,
    };
  }
  const to = app ? `UPI app ${app}` : "UPI";
  return {
    text: `I've sent the request to ${to}: ${app ? "" : "pick your app and "}approve it with your PIN. Once you do, it should be with you in about ${mins} minutes. Nothing is charged until you type your PIN.`,
    spoken: `Sent to ${to}. Approve it with your PIN; it should arrive in about ${mins} minutes.`,
  };
}

function methodReply(ctx: PlanContext, conf: ConfirmationCard): AgentReply {
  const past = ctx.tools.customer.orderHistory.length > 0;
  // The prototype takes UPI only, so every past order was paid by UPI (a fact of the data, not a guess).
  // Round 33: "Great." first, so the yes is heard (Sahil: "Great. How would you like to pay?"; UPI only for now).
  const text = isHi(ctx) ? (past ? "Badhiya. UPI se pay karein, pichhli baar ki tarah?" : "Badhiya. UPI se pay karein?") : past ? "Great. Pay by UPI, like last time?" : "Great. Pay by UPI?";
  return { text, spoken: text, confirmation: conf, suggestions: ["Yes", "Change it"] };
}

function payFlow(ctx: PlanContext, reply: AgentReply, o: Money31): AgentReply {
  const st = s31(ctx);
  const vs = voice(ctx.tools.state);
  const conf = vs.bill?.conf;
  const turn = s24(ctx.tools.state).turn ?? 0;
  // The bill went away (a new list, a change): the order in progress is over.
  if (!vs.bill && st.stage === "method") st.stage = undefined;
  const said = o.said.trim();
  // "Pay by UPI?" asked: a question ("pay?", "upi?", "can I pay by card?"), laughter or another method is never a pay.
  const aboutPay = OTHER_PAY.test(said) || /\b(?:pay|paying|payment|upi|gpay|phonepe|paytm)\b/i.test(said);
  const notPay = isQuestion31(said) || LAUGH.test(said) || OTHER_PAY.test(said);
  // Any other question with the bill open ("how much is delivery?", "can you show me?") is answered as before; the
  // "Pay by UPI?" question still stands for the next yes.
  if (conf && o.textTurn && notPay && !aboutPay && !LAUGH.test(said) && reply.act?.kind !== "pay" && st.stage === "method" && st.turn === turn - 1) st.turn = turn;
  if (conf && o.textTurn && notPay && (reply.act?.kind === "pay" || (st.stage === "method" && st.turn === turn - 1 && (aboutPay || LAUGH.test(said))))) {
    st.stage = "method";
    st.turn = turn;
    const hi = isHi(ctx);
    const lead = OTHER_PAY.test(said) ? (hi ? "Abhi sirf UPI chalta hai. " : "UPI only for now. ") : UPI_WORD.test(said.replace(/\?/g, "")) || /^pay\??$/i.test(said) ? (hi ? "Haan, UPI se. " : "Yes, by UPI. ") : "";
    const text = /^(?:Yes|Haan)/.test(lead) ? (hi ? "Haan, UPI se. Request bhej doon?" : "Yes, by UPI. Shall I send the request?") : `${lead}${hi ? "UPI se pay karein?" : "Pay by UPI?"}`;
    return { text, spoken: text, confirmation: conf, suggestions: ["Yes", "Change it"] };
  }
  // UPI opened, by any route: one line, facts from the bill.
  if (reply.act?.kind === "pay" && conf) {
    st.stage = undefined;
    st.addOnRefused = undefined;
    st.addOnShown = 0;
    const p = payLine(conf, reply.act.app, isHi(ctx));
    return { ...reply, ...p, suggestions: ["Change it"] };
  }
  const plainBill = !reply.act && !reply.options?.length && !reply.answer && !reply.ask;
  if (conf && o.textTurn && plainBill && st.stage === "method" && st.turn === turn - 1 && !BUT.test(said) && (isAffirm(said) || UPI_WORD.test(said))) {
    st.stage = undefined;
    const p = payLine(conf, undefined, isHi(ctx));
    return { ...p, act: { kind: "pay" }, suggestions: ["Change it"] };
  }
  return reply;
}

const SWITCH = /\b(?:instead|make it|change (?:it )?to|switch (?:it )?to|swap (?:it )?(?:for|with|to)?|rather have|actually (?:i want|i'?ll have|give me))\b/i;

const sing31 = (w: string) => w.replace(/(?<=[a-z]{3})(?:es|s)$/, "");

/** "About 35–45 minutes." from the order's own ETA. */
function etaWords(conf: ConfirmationCard, hi: boolean): string {
  const a = conf.eta.minMinutes;
  const b = conf.eta.maxMinutes;
  return hi ? `Lagbhag ${a}–${b} minute.` : `About ${a}–${b} minutes.`;
}

/** Delivery elsewhere is cut this round (Steve): forget any someone-else flag so nothing confirms "to their address". */
export function clearElsewhere(ctx: PlanContext): void {
  const st = ctx.tools.state as { deliverTo?: unknown; recipientName?: string; s31?: { recipient?: unknown; formTurn?: number } };
  st.deliverTo = undefined;
  st.recipientName = undefined;
  if (st.s31) {
    st.s31.recipient = undefined;
    st.s31.formTurn = undefined;
  }
}

/**
 * A short answer about a card from its own data, for a question asked at the confirm step or at "rating or price?":
 * veg, spice, size, time, price, or which dish it is. "" when the data has nothing to say to it.
 */
export function factAnswer(ctx: PlanContext, card: OptionCard | ConfirmationCard, said: string): string {
  const t = said.toLowerCase();
  const isCard = "optionId" in card && "dishes" in card;
  const d = isCard ? mainOf(ctx.tools, card as OptionCard) : ctx.tools.dish((card as ConfirmationCard).lines[0]?.dishId ?? "");
  const name = isCard ? nameOf(ctx, card as OptionCard) : plain(d?.name ?? (card as ConfirmationCard).lines[0]?.name ?? "order");
  if (ETA_Q.test(t)) return `About ${card.eta.minMinutes}–${card.eta.maxMinutes} minutes.`;
  if (d && /\b(?:veg|vegetarian|non[- ]?veg|egg|eggless|meat|chicken)\b/.test(t)) return d.diet === "veg" ? `Yes, the ${name} is veg.` : d.diet === "egg" ? `The ${name} has egg.` : `No, the ${name} is non-veg.`;
  if (d && /\b(?:spic\w*|hot|teekha|tikha|mild|chilli)\b/.test(t)) return `The ${name} is ${SPICE_SAID[d.spiceLevel] ?? "medium spicy"}.`;
  if (d && /\b(?:mini|half|small|full|size|big|large|serve\w*|portion|people|person|enough|kitne log)\b/.test(t)) return `It's the ${name}${d.serves ? `, serves ${d.serves}` : ""}.`;
  if (/\b(?:price|cost|how much|kitne|kitna|total|rupees|rs)\b/.test(t)) return `${rs(card.bill.grandTotalPaise)} in total.`;
  if (d) {
    const ws = t.replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !/^(?:the|this|that|one|is|it|its|and|you|have|with|got)$/.test(w)).map(sing31);
    const ns = name.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).map(sing31);
    if (ws.length && ws.every((w) => ns.includes(w))) return `Yes, it's the ${name}.`;
  }
  return "";
}

const SHELLFISH = /\b(prawns?|shrimps?|crabs?|lobsters?|crayfish|scampi|jhinga|jheenga|kekda|oysters?|mussels?|clams?|squid|calamari)\b/i;

/** "prawn biryani" for a shellfish-allergic customer: say plainly why there are none, before the alternatives. */
function shellfishSaid(ctx: PlanContext, reply: AgentReply, said: string): AgentReply {
  const m = SHELLFISH.exec(said);
  if (!m || reply.confirmation || reply.act) return reply;
  const al = new Set<string>([...ctx.tools.customer.tasteProfile.allergens, ...((ctx.tools.state as { extraAllergens?: Set<string> }).extraAllergens ?? [])]);
  if (!al.has("shellfish")) return reply;
  const w = m[1]!.toLowerCase();
  const base = w.replace(/s$/, "");
  const word = /^(?:jhinga|jheenga)$/.test(w) ? "Prawns" : w === "kekda" ? "Crab" : /^(?:prawn|crab|lobster|oyster|mussel|clam)$/.test(base) ? `${cap1(base)}s` : cap1(w);
  const verb = /s$/.test(word) || word === "Shrimp" ? "are" : "is";
  const line = `${word} ${verb} shellfish, so I've left ${verb === "are" ? "them" : "it"} out.`;
  if (reply.text.startsWith(line)) return reply;
  return { ...reply, text: `${line} ${reply.text.replace(/\s*Left out anything with shellfish\./, "")}`, ...(reply.spoken ? { spoken: `${line} ${reply.spoken}` } : {}) };
}

/** A question is never a yes or a pay: a "?", or a question word first ("is it veg", "kitna hai"). */
export function isQuestion31(said: string): boolean {
  const t = said.trim().toLowerCase();
  return /\?/.test(t) || /^(?:is|are|was|does|do|did|what|whats|what's|how|why|when|where|which|who|can|could|will|would|should|shall|any|kya|kitna|kitne|kitni|kab|kaun|kaunsa|kaise|kyun|kyu)\b/.test(t);
}
/** Laughter is never food, a yes or a pay ("haha", "haha yes", "lol"). */
export const LAUGH = /\b(?:(?:ha){2,}h?|ha(?:[\s,.!-]+ha)+|he(?:he)+|hihi+|lol+|lmao|rofl)\b/i;
/** "yes but cheaper", "haan par thoda kam spicy": a change, not a yes. */
const BUT = /\b(?:but|par|pr|lekin|magar|except|only if)\b/i;
/** Other ways to pay: the prototype takes UPI only. */
const OTHER_PAY = /\b(?:card|cards|credit|debit|cash|cod|net ?banking|wallet|paytm wallet|emi|pay later|amex|visa|mastercard)\b/i;
/** Another address than the saved one ("to my office", "deliver to my friend's place"). */
const OTHER_PLACE = /\b(?:to|at|on) (?:my|the|our|his|her|their) (?:office|work|workplace|college|hostel|friend'?s?|friends|parents'?|gym|other|new) ?(?:place|house|home|address|flat)?\b|\b(?:different|another|other|new) address\b|\boffice (?:pe|par|me|mein)\b/i;
/** How long it takes. */
const ETA_Q = /\b(?:how long|how much time|how many minutes|when will|kitni der|kitna time|kab tak|kab aayega|eta|arrive|delivery time|time lagega)\b/i;

const GO = /^(?:ok(?:ay)? )?(?:yes |haan )?(?:order (?:it|this|that)|place it|go ahead|confirm|send it|do it|book it)(?: please)?$/i;
const yesWords = (said: string) => isAffirm(said) || GO.test(said.trim().replace(/[.!]+$/, ""));

function liveCard(ctx: PlanContext, id: string | undefined): OptionCard | undefined {
  if (!id || !ctx.tools.state.options.has(id)) return undefined;
  return ((ctx.tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === id);
}

/**
 * The order step (round 31 web contract): a yes (or "the second one", a tap's yes with focus) gets the confirm
 * question with `confirm` and no bill; the yes after it gets the bill and "how to pay". A switch is confirmed again.
 */
function opened(ctx: PlanContext, reply: AgentReply, o: Money31): AgentReply {
  const st = s31(ctx);
  const turn = s24(ctx.tools.state).turn ?? 0;
  const vs = voice(ctx.tools.state);
  const said = o.said.trim();
  let r = reply;
  let focus = liveCard(ctx, o.focus);
  const q = isQuestion31(said);
  const laugh = LAUGH.test(said);
  // Round 33: "Yes. Yes. Yes, place it." (repeats, or a few background words after "place it") is one clear yes.
  const strictYes = (!q && !laugh && !BUT.test(said) && yesWords(said)) || (!laugh && st.stage === "confirm" && oneYes(said));
  // 0. "Which matters more, rating or price?" answered: "price" / "the cheaper one" or "rating" / "the better rated one"
  // shows that one and asks (a yes orders it). A question about them is answered, then the trade-off is asked again.
  const rp = st.rp;
  if (rp && rp.turn === turn - 1 && o.textTurn && !focus) {
    st.rp = undefined;
    const t = said.toLowerCase();
    const want = /\b(?:price|cheap\w*|budget|sasta|sasti|money|less|lower)\b/.test(t) ? rp.cheap : /\b(?:rating|rated|quality|better|best|taste|higher)\b/.test(t) ? rp.rated : undefined;
    const live = rp.cards.every((c) => ctx.tools.state.options.has(c.optionId));
    if (live && (q || laugh)) {
      const about = want ? rp.cards.find((c) => c.optionId === want)! : (rp.cards.find((c) => new RegExp(`\\b${nameOf(ctx, c).toLowerCase().split(" ")[0]}\\b`).test(t)) ?? undefined);
      const ans = about ? factAnswer(ctx, about, said) : "";
      st.rp = { ...rp, turn };
      remember(ctx.tools, rp.cards);
      ctx.tools.state.lastOptionIds = rp.cards.map((c) => c.optionId);
      const hiQ = isHi(ctx) ? "Rating zyada zaroori hai ya price?" : "Which matters more, rating or price?";
      const text = `${ans ? `${ans} ` : ""}${hiQ}`;
      return { text, spoken: spokenPrices(text), options: rp.cards, runnerUps: [rp.cards[1]!.optionId], suggestions: rp.cards.map((c) => nameOf(ctx, c)).concat("Something else") };
    }
    if (want && live && !q && !laugh) {
      const card = rp.cards.find((c) => c.optionId === want)!;
      const close = isHi(ctx) ? "Mangwa doon?" : "Shall I get it?";
      const text = `The ${nameOf(ctx, card)} it is, ${rs(card.bill.grandTotalPaise)} in total. ${close}`;
      r20(ctx.tools.state).billOffer = { optionId: card.optionId, turn: talk(ctx.tools.state).turns ?? 0 };
      // This card is the offer now (whatever this turn's own reply searched): a yes orders it.
      (s24(ctx.tools.state) as { offer?: unknown }).offer = { kind: "bill", optionId: card.optionId, turn };
      remember(ctx.tools, [card]);
      ctx.tools.state.lastOptionIds = [card.optionId];
      return { text, spoken: spokenPrices(text), options: [card], pick: card.optionId, runnerUps: [], offer: { kind: "bill", optionId: card.optionId, question: close }, suggestions: ["Order this", "Something else"] };
    }
  }
  // 1. The yes to the confirm question: the bill held back, then how to pay. "Pay" / "pay with app B" / "UPI" there
  // is a yes with the method said: the bill and the UPI request together (the PIN is still typed). A question, laughter
  // or "yes but…" is never that yes; another way to pay gets "UPI only for now. Pay by UPI?".
  const atConfirm = st.stage === "confirm" && st.turn === turn - 1 && !!st.pending && o.textTurn;
  // Part 3: the confirm asked a few turns ago, nothing new shown since, and now a plain yes ("theek hai, place karo"):
  // the order being confirmed is said again (dish, quantity, total, address), so the next yes pays for exactly it.
  const screenTurn = (ctx.tools.state as { s33?: { screen?: { turn: number } } }).s33?.screen?.turn ?? -1;
  if (!atConfirm && st.stage === "confirm" && st.pending && o.textTurn && st.turn !== undefined && st.turn < turn - 1 && screenTurn <= st.turn && strictYes && !r.confirmation && !r.options?.length) {
    st.turn = turn;
    return confirmReply(ctx, st.pending.conf, st.pending.optionId, { text: "" }, false);
  }
  const pi = atConfirm && !q && !laugh && !BUT.test(said) && !OTHER_PAY.test(said) ? (payIntent(said, true) ?? (UPI_WORD.test(said) ? {} : undefined)) : undefined;
  const payNow = pi ? (pi.app ? { app: pi.app } : {}) : st.payAsk === turn - 1 && strictYes ? {} : undefined;
  // "the paneer one" when the order being confirmed is the Jain Paneer Wrap: that one, so a yes, only when the words
  // name that card and no other card on screen (whole words), and it is not a question.
  const namesIt = (p: { optionId: string; conf: ConfirmationCard }) => {
    if (q || laugh) return false;
    const w = said.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((x) => x && !/^(?:the|one|that|this|wala|wali|vala|ok|okay|yes|haan|please|it|is|fine|same)$/.test(x)).map(sing31);
    if (!w.length || w.length > 3) return false;
    const has = (name: string) => { const ns = name.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z\s]/g, " ").split(/\s+/).map(sing31); return w.every((x) => ns.includes(x)); };
    if (!has(p.conf.lines.map((l) => l.name).join(" "))) return false;
    const others = ((ctx.tools.state.lastCards ?? []) as OptionCard[]).filter((c) => c.optionId !== p.optionId && ctx.tools.state.options.has(c.optionId));
    return !others.some((c) => has(c.dishes.map((d) => d.name).join(" ")));
  };
  if (atConfirm && (strictYes || payNow || namesIt(st.pending!)) && (!focus || focus.optionId === st.pending!.optionId)) {
    st.payAsk = undefined;
    // The bill is exactly what was confirmed: this turn's own bill only when it has the same dishes in the same
    // quantities (a "make it 2" confirmed is never billed as the card's one).
    const sig = (c: ConfirmationCard) => c.lines.map((l) => `${l.dishId}x${l.qty}`).sort().join("+");
    let conf = r.confirmation && r.act?.kind === "order" && r.act.optionId === st.pending!.optionId && sig(r.confirmation) === sig(st.pending!.conf) ? r.confirmation : st.pending!.conf;
    const optionId = st.pending!.optionId;
    const now = (ctx.clock?.() ?? new Date()).getTime();
    if (Date.parse(conf.confirmBy) <= now) {
      const card = liveCard(ctx, optionId);
      const fresh = card && o.order ? o.order(card) : undefined;
      if (!fresh?.confirmation) return { text: "That order timed out. Shall I find it again?", suggestions: ["Yes", "Something else"] };
      conf = fresh.confirmation;
    }
    st.seen = [...(st.seen ?? []), conf.orderId].slice(-20);
    st.pending = undefined;
    st.turn = turn;
    vs.bill = { optionId, turn, conf };
    if (payNow) {
      st.stage = undefined;
      return { ...payLine(conf, payNow.app, isHi(ctx)), confirmation: conf, act: { kind: "order", optionId, pay: payNow.app ? { app: payNow.app } : {} }, suggestions: ["Change it"] };
    }
    st.stage = "method";
    return { ...methodReply(ctx, conf), act: { kind: "order", optionId } };
  }
  // 1b. Anything else at the confirm question: never the bill. Another way to pay, another address, a question (answered
  // from the order's own data) or laughter: said, then the confirm question again.
  // An order changed this turn (an item added, a dish swapped, a new quantity) is confirmed below, never overridden
  // by the old confirm question.
  const changedBill = !!r.confirmation && !!st.pending && r.confirmation.lines.map((l) => `${l.dishId}x${l.qty}`).sort().join("+") !== st.pending.conf.lines.map((l) => `${l.dishId}x${l.qty}`).sort().join("+");
  if (atConfirm && !focus && !changedBill) {
    const p = st.pending!;
    const hi = isHi(ctx);
    const keep = (lead: string, payAsk = false): AgentReply => {
      st.turn = turn;
      st.payAsk = payAsk ? turn : undefined;
      if (payAsk) {
        const text = hi ? `${lead} UPI se pay karein?` : `${lead} Pay by UPI?`;
        return { text, spoken: text, suggestions: ["Yes", "Change it"] };
      }
      const c = confirmReply(ctx, p.conf, p.optionId, { text: "" }, false);
      return { ...c, text: `${lead ? `${lead} ` : ""}${c.text}`, spoken: `${lead ? `${spokenPrices(lead)} ` : ""}${c.spoken ?? ""}` };
    };
    if (OTHER_PAY.test(said) && !BUT.test(said)) return keep(hi ? "Abhi sirf UPI chalta hai." : "UPI only for now.", true);
    if (OTHER_PLACE.test(said) || someoneElse(said)) {
      clearElsewhere(ctx);
      st.turn = turn;
      const c = confirmReply(ctx, p.conf, p.optionId, { text: "" }, false);
      const to = addressWords(p.conf.deliverTo);
      const text = hi ? `Abhi main sirf aapke saved address pe hi deliver kar sakta hoon. ${to ? `${cap1(toHi(to))} hi bhej doon?` : "Wahin bhej doon?"}` : `I can only deliver to your saved address for now. ${to ? `Still ${to}?` : "Still there?"}`;
      return { ...c, text, spoken: text };
    }
    // A dish word that names this order but also another card on screen ("the paneer one"): asked again, not a yes.
    const dishy = said.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((x) => x && !/^(?:the|one|that|this|wala|wali|vala|please)$/.test(x)).map(sing31);
    if (!q && !laugh && dishy.length > 0 && dishy.length <= 3 && dishy.every((x) => p.conf.lines.some((l) => plain(l.name).toLowerCase().split(/\s+/).map(sing31).includes(x)))) return keep("");
    if (q || laugh) {
      const ans = laugh && !q ? "" : ETA_Q.test(said) ? etaWords(p.conf, hi) : factAnswer(ctx, p.conf, said);
      return keep(ans);
    }
  }
  // 2. A yes with a card tapped or open means that card, whatever the offer was.
  if (focus && o.order && o.textTurn && strictYes && !(r.act?.kind === "order" && r.act.optionId === focus.optionId)) {
    const next = o.order(focus);
    if (next.confirmation) r = next;
  }
  // 3. A switch said while an order is in progress: the new dish, confirmed with its total.
  const inProgress = !!st.stage && !!st.dishes;
  if (inProgress && o.order && o.textTurn && SWITCH.test(said) && !r.confirmation && !r.act && !r.closest && r.options?.length) {
    const ask = s24(ctx.tools.state).ask as Ask | undefined;
    const card = r.options.find((c) => c.optionId === r.pick) ?? r.options[0]!;
    if (!ask || !misses(ctx, ask, card).length) {
      const next = o.order(card);
      if (next.confirmation) r = next;
    }
  }
  // 4. A bill opened by words this turn (any route): held back, and the order said in one sentence. A bill already
  // seen (the open bill shown again) is not new; a tap on a card's own Order button (not text) opens it as before.
  if (!r.confirmation || !o.textTurn || (r.act && (r.act.kind !== "order" || r.act.pay))) return r;
  const conf = r.confirmation;
  if ((st.seen ?? []).includes(conf.orderId)) return r;
  const dishes = conf.lines.map((l) => `${l.dishId}x${l.qty}`);
  const optionId =
    r.act?.kind === "order"
      ? r.act.optionId
      : ((ctx.tools.state.lastCards ?? []) as OptionCard[]).filter((c) => c.restaurant.id === conf.restaurant.id && ctx.tools.state.options.has(c.optionId)).find((c) => {
          const q = ctx.tools.state.quotes.get(c.quoteId);
          return !!q && q.lines.map((l) => `${l.dishId}x${l.qty}`).join("+") === dishes.join("+");
        })?.optionId ??
        // A new quantity of the open bill ("two of them"): the same card, confirmed again.
        (vs.bill?.conf && vs.bill.conf.restaurant.id === conf.restaurant.id ? vs.bill.optionId : undefined) ??
        (st.pending && st.pending.conf.restaurant.id === conf.restaurant.id ? st.pending.optionId : undefined) ??
        // "2 kar do" on a card: the same dishes in a new quantity, from the card shown (confirmed in one sentence first).
        ((ctx.tools.state.lastCards ?? []) as OptionCard[]).filter((c) => c.restaurant.id === conf.restaurant.id && ctx.tools.state.options.has(c.optionId)).find((c) => {
          const q = ctx.tools.state.quotes.get(c.quoteId);
          const ids = (xs: string[]) => [...new Set(xs)].sort().join("+");
          return !!q && ids(q.lines.map((l) => l.dishId)) === ids(conf.lines.map((l) => l.dishId));
        })?.optionId;
  if (!optionId) return r;
  st.seen = [...(st.seen ?? []), conf.orderId].slice(-20);
  // "Swapped." only for another dish; a new quantity is confirmed again in plain words.
  const ids = (xs: string[]) => [...new Set(xs.map((x) => x.replace(/x\d+$/, "")))].sort().join("+");
  // An item added to the order ("add a coke") keeps every dish that was there: an addition, never "Swapped.".
  const kept = (st.dishes ?? []).every((x) => dishes.some((y) => y.replace(/x\d+$/, "") === x.replace(/x\d+$/, "")));
  const swapped = inProgress && ids(st.dishes ?? []) !== ids(dishes) && !kept;
  // A plain yes ("Yes. Yes. Yes, place it.") never swaps the dish or the quantity of the order in progress: that
  // order's own confirm is asked again (its yes then goes to payment).
  const yesish = oneYes(said) || (!isQuestion31(said) && !BUT.test(said) && (yesWords(said) || !!payIntent(said, true)));
  if (inProgress && st.pending && yesish && (swapped || st.dishes?.join("+") !== dishes.join("+"))) {
    st.turn = turn;
    return confirmReply(ctx, st.pending.conf, st.pending.optionId, { ...r, confirmation: undefined, act: undefined, options: undefined }, false);
  }
  st.stage = "confirm";
  st.orderId = conf.orderId;
  st.dishes = dishes;
  st.turn = turn;
  st.pending = { optionId, conf };
  // Any bill open before (the old dish, the old quantity) is no longer payable: the new one is confirmed first.
  vs.bill = undefined;
  return confirmReply(ctx, conf, optionId, r, swapped);
}

// ---------------------------------------------------------------------------
// The pass
// ---------------------------------------------------------------------------

/** Round 31: the money pass, last before the reply goes out. Never throws past index.ts (it is wrapped there). */
export function money31(ctx: PlanContext, reply: AgentReply, o: Money31): AgentReply {
  let r = reply;
  r = usual(ctx, r, o.said);
  // The answer to "rating or price?" is read before a new trade-off is made from this turn's reply.
  const rpWas = s31(ctx).rp;
  r = opened(ctx, r, o);
  if (s31(ctx).rp === rpWas || !rpWas) r = ratingOrPrice(ctx, r);
  r = payFlow(ctx, r, o);
  r = addOns(ctx, r, o.said);
  // Prices: the total only, on screen and by voice.
  // The repeat-back of a budget says what it is: "Under ₹200 in total, then." (convo.ts writes "Under ₹200, then.").
  if (isAllIn(ctx.tools.state)) r = { ...r, text: r.text.replace(/^((?:Same as I said: )?Under ₹\d+(?:,\d{2,3})*), then\./, "$1 in total, then.") };
  r = { ...r, text: totalOnly(r.text), ...(r.ask ? { ask: { ...r.ask, question: totalOnly(r.ask.question) } } : {}) };
  const picks = !!r.options?.length && !r.confirmation && !r.act && !r.ask && !r.answer && !r.closest && !(r as { compare?: unknown }).compare && (r.options.length >= 2 || !!r.pick) && !/^(?:The .+, or the .+\?|Which one|Just say which|Which matters more|Rating zyada)/.test(closingOf(r.text) ?? "");
  if (picks) r = picksSpoken(ctx, r);
  // Nothing fits: the voice says so first, then the closest with the limit it misses (the line on screen, said).
  else if (r.closest && r.options?.length && !r.confirmation && !r.act) r = { ...r, spoken: r.text.replace(/\s*Left out anything with [^.]+\./g, "").replace(/\s*\(sample data\)/g, "") };
  const bills = [...(r.options ?? []).map((c) => c.bill), ...(r.confirmation ? [r.confirmation.bill] : [])];
  if (r.spoken) r = { ...r, spoken: spokenPrices(itemsToTotals(r.spoken, bills, isAllIn(ctx.tools.state))) };
  return shellfishSaid(ctx, r, o.said);
}

// ---------------------------------------------------------------------------
// The last pass on every reply (integration): one total, and the allergy line once per search
// ---------------------------------------------------------------------------

const LEFT_OUT_LINE = /\s*Left out anything with [^.]+\./;

/**
 * Runs on every reply just before it goes out (index.ts), after every shaper: any "₹119 (₹165 all in)" or "₹165 all
 * in" left by an older path becomes "₹165 in total"; the voice says prices in words. "Left out anything with X." is
 * said on the first reply of a search (and again when the search or the allergy changes), not on every turn.
 */
export function final31(state: object, reply: AgentReply): AgentReply {
  let text = totalOnly(reply.text).replace(/\bor less all in\b/g, "or less in total");
  let spoken = reply.spoken !== undefined ? spokenPrices(totalOnly(reply.spoken)) : undefined;
  const st = ((state as { m31?: S31 }).m31 ??= {});
  const line = LEFT_OUT_LINE.exec(text)?.[0].trim();
  if (line) {
    const req = (state as { lastRequest?: { keywords?: string[]; dishForms?: string[] } }).lastRequest;
    const key = `${[...(req?.keywords ?? []), ...(req?.dishForms ?? [])].sort().join(",")}|${line}`;
    if (st.leftOut === key && !reply.confirmation) {
      text = text.replace(LEFT_OUT_LINE, "").trim();
      if (spoken) spoken = spoken.replace(LEFT_OUT_LINE, "").trim();
    } else st.leftOut = key;
  }
  const ask = reply.ask && reply.ask.question ? { ...reply.ask, question: totalOnly(reply.ask.question) } : reply.ask;
  if (text === reply.text && spoken === reply.spoken && ask === reply.ask) return reply;
  return { ...reply, text, ...(spoken !== undefined ? { spoken } : {}), ...(ask ? { ask } : {}) };
}

/**
 * Part 3: the order being confirmed, said again with a lead ("I can only deliver to your saved address."), as the
 * confirm question of this turn (its yes pays for exactly that order). Undefined when no confirm is open.
 */
export function reconfirm(ctx: PlanContext, lead: string): AgentReply | undefined {
  const st = s31(ctx);
  if (st.stage !== "confirm" || !st.pending) return undefined;
  st.turn = s24(ctx.tools.state).turn ?? 0;
  const c = confirmReply(ctx, st.pending.conf, st.pending.optionId, { text: "" }, false);
  return { ...c, text: `${lead} ${c.text}`.trim(), spoken: `${spokenPrices(lead)} ${c.spoken ?? ""}`.trim() };
}
