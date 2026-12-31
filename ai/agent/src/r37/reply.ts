// Round 37 (decision 0033): the words. One or two short sentences, at most one question, the restaurant with every
// dish said aloud, prices as "144 rupees" by voice (₹144 on screen), "in total" never (only the final confirm says it),
// rating only when it is the reason. Wording varies by turn number (deterministic), never the same reply twice running.
import type { OptionCard } from "@newworld/orders/types";
import { food, pluralOf } from "./foods.ts";
import type { Category, Miss } from "./filter.ts";
import type { Request37, State37 } from "./state.ts";

/** Screen and voice of the same line: ₹144 on screen, "144 rupees" spoken. */
export interface Line { text: string; spoken: string }
type Money = (paise: number) => string;
const RS: Money = (p) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
const SAY: Money = (p) => `${Math.round(p / 100)} rupees`;
const both = (f: (m: Money) => string): Line => ({ text: f(RS), spoken: f(SAY) });

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** Lower-cases the first word only when it is a sentence word ("The", "Try", "Here"), never a dish name ("Sepen Chilli…"). */
const low = (s: string) => (s && /^(?:The|Try|Here|There|How|What|Which|Or|And|Also|Plenty|Sure|Pehle|Yeh|Ye|Aur|Ya|Kuch)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const dishName = (c: OptionCard) => (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "").trim();
export const placeName = (c: OptionCard) => c.restaurant.name.replace(/\.+$/, "").trim();
const theDish = (c: OptionCard) => `the ${dishName(c)} from ${placeName(c)}`;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** The wording for this turn: a function of the turn number and the family, never random. */
export function vary(st: State37, family: string, n: number, offset = 0): number {
  return (hash(family) + st.turn + offset) % n;
}

// ---------------------------------------------------------------------------
// Filters said back
// ---------------------------------------------------------------------------

export function filtersSaid(r: Request37, m: Money, hi = false): string {
  const parts: string[] = [];
  if (r.diet === "veg") parts.push("veg");
  else if (r.diet === "vrat") parts.push("fit for a fast (vrat)");
  else if (r.diet === "egg") parts.push(hi ? "egg ya veg" : "egg or veg");
  else if (r.diet === "non_veg") parts.push("non-veg");
  if (r.spice) parts.push(hi ? (r.spice === "mild" ? "kam teekha" : "teekha") : r.spice);
  else if (r.maxSpice !== undefined) parts.push(hi ? "kam teekha" : "milder");
  if (r.minPaise !== undefined) parts.push(hi ? `${m(r.minPaise)} se upar` : `over ${m(r.minPaise)}`);
  if (r.maxPaise !== undefined) parts.push(hi ? `${m(r.maxPaise)} tak` : `under ${m(r.maxPaise)}`);
  if (r.minRating !== undefined) parts.push(hi ? `${r.minRating}+ rating` : `rated ${r.minRating} plus`);
  if (r.maxMinutes !== undefined) parts.push(hi ? `${r.maxMinutes} minute mein` : `within ${r.maxMinutes} minutes`);
  if (parts.length <= 1) return parts[0] ?? "";
  return hi ? parts.join(", ") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
/** "All under 200 rupees, rated 4 plus and within 30 minutes" (the filters the customer set, never the default). */
export function filterLead(r: Request37, hi: boolean): Line | undefined {
  if (r.maxPaise === undefined && r.minPaise === undefined && r.minRating === undefined && r.maxMinutes === undefined && !r.spice && r.maxSpice === undefined && !r.diet) return undefined;
  // Nothing sayable (a diet with no spoken form): no lead, never an empty "All :".
  if (!filtersSaid(r, (p) => String(p))) return undefined;
  return both((m) => (hi ? `Sab ${filtersSaid(r, m, true)}` : `All ${filtersSaid(r, m)}`));
}

// ---------------------------------------------------------------------------
// One true reason per dish, from its data
// ---------------------------------------------------------------------------

type Reason = { kind: string; say: (m: Money) => string };
export function reasonsFor(list: OptionCard[], ratingOf: (c: OptionCard) => number | undefined, ordersOf: (c: OptionCard) => number, r: Request37, hi: boolean): Reason[] {
  const used = new Set<string>();
  const out: Reason[] = [];
  const top = list.slice(0, 2);
  for (const c of top) {
    const others = list.filter((x) => x !== c);
    const opts: Reason[] = [];
    const orders = ordersOf(c);
    const rating = ratingOf(c);
    const mins = c.eta.maxMinutes;
    const quickest = others.every((x) => x.eta.maxMinutes > mins);
    const cheapest = others.every((x) => x.bill.grandTotalPaise > c.bill.grandTotalPaise);
    if (r.maxMinutes !== undefined && quickest) opts.push({ kind: "time", say: () => (hi ? `sabse jaldi, lagbhag ${mins} minute` : `the quickest, about ${mins} minutes`) });
    if (orders > 0 && others.every((x) => ordersOf(x) < orders)) opts.push({ kind: "orders", say: () => (hi ? `is hafte ${orders} ${orders === 1 ? "order" : "orders"}` : `${orders} ${orders === 1 ? "order" : "orders"} this week`) });
    const rateOk = r.minRating === undefined;
    if (rateOk && rating !== undefined && rating >= 4.5 && others.every((x) => (ratingOf(x) ?? 0) <= rating)) opts.push({ kind: "rating", say: () => (hi ? `${rating} rating` : `rated ${rating}`) });
    if (cheapest) opts.push({ kind: "price", say: (m) => (hi ? `sirf ${m(c.bill.grandTotalPaise)}` : `just ${m(c.bill.grandTotalPaise)}`) });
    if (quickest) opts.push({ kind: "time", say: () => (hi ? `lagbhag ${mins} minute mein` : `here in about ${mins} minutes`) });
    if (orders > 0) opts.push({ kind: "orders2", say: () => (hi ? `is hafte ${orders} ${orders === 1 ? "order" : "orders"}` : `${orders} ${orders === 1 ? "order" : "orders"} this week`) });
    if (rateOk && rating !== undefined && rating >= 4.3) opts.push({ kind: "rating2", say: () => (hi ? `${rating} rating` : `rated ${rating}`) });
    opts.push({ kind: "price2", say: (m) => (hi ? `${m(c.bill.grandTotalPaise)}` : `${m(c.bill.grandTotalPaise)}`) });
    const pick = opts.find((o) => !used.has(o.kind.replace(/2$/, ""))) ?? opts[opts.length - 1]!;
    used.add(pick.kind.replace(/2$/, ""));
    out.push(pick);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

const QUESTIONS = ["Which one do you like?", "Which one sounds good?", "Which would you like?"];
const QUESTIONS_HI = ["Kaunsa pasand aaya?", "Kaunsa chalega?", "Inmein se kaunsa?"];

/** Two dishes said aloud with their kitchens and one reason each; the rest are on screen. */
export function sayDishes(st: State37, cards: OptionCard[], reasons: Reason[], o: { lead?: Line; hi: boolean; subject?: string; more?: boolean }): Line {
  const hi = o.hi;
  const [A, B] = cards;
  const ra = reasons[0]!;
  const rb = reasons[1];
  const lead = (m: Money) => (o.lead ? (m === RS ? o.lead.text : o.lead.spoken) : "");
  const join = (m: Money, body: string) => (lead(m) ? `${lead(m)}: ${low(body)}` : cap(body));
  if (!B) {
    const q = hi ? "Mangwa doon?" : "Shall I get it?";
    return both((m) => {
      // One language per line: the join follows the reply's language, like the lead and the question.
      const head = lead(m) ? (hi ? `${lead(m)}, aur bas ek fit hota hai: ` : `${lead(m)}, and only one fits: `) : hi ? `Bas ek mila: ` : `Only one ${o.subject ? food(o.subject)?.en ?? "dish" : "dish"} fits: `;
      return `${head}${hi ? theDish(A!).replace(/^the /, "") : theDish(A!)}, ${ra.say(m)}. ${q}`.replace(/^the /, "The ");
    });
  }
  const v = vary(st, o.more ? "more" : "dishes", 3);
  const qv = vary(st, "q", 3);
  const q = hi ? QUESTIONS_HI[qv]! : QUESTIONS[qv]!;
  const rest = cards.length > 2;
  return both((m) => {
    let body: string;
    if (hi) {
      body = [
        `${theDish(A!).replace(/^the /, "")}, ${ra.say(m)}, ya ${theDish(B).replace(/^the /, "")}, ${rb!.say(m)}${rest ? "; baaki screen pe hain" : ""}.`,
        `${theDish(A!).replace(/^the /, "")} accha rahega, ${ra.say(m)}; ${theDish(B).replace(/^the /, "")} bhi, ${rb!.say(m)}.`,
        `pehle ${theDish(A!).replace(/^the /, "")} dekho, ${ra.say(m)}, phir ${theDish(B).replace(/^the /, "")}, ${rb!.say(m)}.`,
      ][v]!;
    } else if (o.more) {
      body = [
        `a few more: ${theDish(A!)}, ${ra.say(m)}, or ${theDish(B)}, ${rb!.say(m)}${rest ? ", and others on your screen" : ""}.`,
        `here are new ones: ${theDish(A!)}, ${ra.say(m)}, and ${theDish(B)}, ${rb!.say(m)}.`,
        `next up, ${theDish(A!)}, ${ra.say(m)}, or ${theDish(B)}, ${rb!.say(m)}.`,
      ][v]!;
    } else {
      body = [
        `try ${theDish(A!)}, ${ra.say(m)}, or ${theDish(B)}, ${rb!.say(m)}${rest ? ", with more on your screen" : ""}.`,
        `${theDish(A!)} is a good pick, ${ra.say(m)}, and ${theDish(B)} is close behind, ${rb!.say(m)}.`,
        `I'd start with ${theDish(A!)}, ${ra.say(m)}; ${theDish(B)} is also good, ${rb!.say(m)}.`,
      ][v]!;
    }
    return `${join(m, body)} ${q}`;
  });
}

/** Categories: three said aloud, the rest on screen; one question. */
export function sayCategories(st: State37, cats: Category[], o: { meal?: string; hi: boolean; lead?: string; more?: boolean }): Line {
  const name = (c: Category) => (c.cuisine ? c.label : c.label.toLowerCase());
  const [a, b, c] = cats.map(name);
  const three = c ? `${a}, ${b} or ${c}` : b ? `${a} or ${b}` : `${a}`;
  const v = vary(st, o.more ? "cats-more" : "cats", 3);
  if (o.hi) {
    const t = o.more ? `Aur bhi hain: ${three}. Baaki screen pe, kya chalega?` : `${o.lead ? `${o.lead} ` : ""}${o.meal ? `${cap(o.meal)} ke liye ` : ""}${three}? Aur options screen pe hain.`;
    return { text: cap(t), spoken: cap(t) };
  }
  let t: string;
  if (o.more) t = [`A few more: ${three}, all on your screen. Any of these?`, `There's also ${three}, and the rest are on your screen. What sounds good?`, `More to pick from: ${three}. Which one should I open?`][v]!;
  else if (o.lead) t = [`${o.lead} How about ${three}? There are more on your screen.`, `${o.lead} There's ${three}, and more on your screen. What sounds good?`, `${o.lead} ${cap(three)}? The rest are on your screen.`][v]!;
  else {
    const meal = o.meal ?? "you";
    t = [
      `Plenty for ${meal}. ${cap(three)}? There are more on your screen.`,
      `Lots to choose from for ${meal}: ${three}, with more on your screen. What sounds good?`,
      `For ${meal}, how about ${three}? The rest are on your screen.`,
    ][v]!;
    if (meal === "you") t = t.replace("Plenty for you.", "Plenty to choose from.").replace(" for you:", ":").replace("For you, how about", "How about");
  }
  return { text: t, spoken: t };
}

const MISS_SAY: Record<Miss, (c: OptionCard, r: Request37, rating: number | undefined, m: Money) => string> = {
  price: (c, r, _x, m) => (r.maxPaise !== undefined && c.bill.grandTotalPaise > r.maxPaise ? `${m(c.bill.grandTotalPaise - r.maxPaise)} over your budget` : `${m((r.minPaise ?? 0) - c.bill.grandTotalPaise)} under the ${m(r.minPaise ?? 0)} you said`),
  // The rating floor is said once (the lead); the miss is said in words, so only one rating is read out.
  rating: (_c, r, rating) => (rating === undefined ? "not rated yet" : r.minRating !== undefined ? "rated a little under that" : `rated ${rating}`),
  time: (c) => `about ${c.eta.maxMinutes} minutes away`,
};
const FORWARD: Record<Miss, (c: OptionCard, rating: number | undefined, m: Money, r?: Request37) => string> = {
  price: (c, _x, m) => `raise the budget to ${m(c.bill.grandTotalPaise)}`,
  rating: (_c, rating, _m, r) => (rating === undefined ? "include unrated ones" : r?.minRating !== undefined ? "lower the rating a little" : "go a little below 4"),
  time: (c) => `allow ${c.eta.maxMinutes} minutes`,
};

/** Nothing fits: said plainly, the true closest of the same dish with the filter it misses, one way forward. */
export function sayNoMatch(st: State37, r: Request37, subject: string, c: OptionCard, misses: Miss[], rating: number | undefined, o: { hi: boolean; lead?: string; next?: boolean; floorOnly?: boolean }): Line {
  // When the dish word IS the closest card's name ("Pav Bhaji"), saying it bare names a card with no kitchen: say "options".
  const cardName = (c.dishes[0]?.name ?? "").toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim();
  const clash = (w: string) => w.toLowerCase() === cardName;
  const plural = clash(pluralOf(subject)) ? "options" : pluralOf(subject);
  const why = (m: Money) => misses.map((x) => MISS_SAY[x](c, r, rating, m)).join(" and ");
  const fwd = (m: Money) => FORWARD[misses[0]!](c, rating, m, r);
  return both((m) => {
    const fl = o.floorOnly ? (o.hi ? "4+ rating" : "rated 4 plus") : filtersSaid(r, m, o.hi) || (o.hi ? "fit hone" : "that fit");
    const price = m(c.bill.grandTotalPaise);
    if (o.hi) return `${o.lead ? `${o.lead}, par ` : ""}${o.lead && o.lead.includes(filtersSaid(r, RS, true)) ? "aisa" : `${fl} wala`} koi ${clash(food(subject)?.en ?? plural) ? "option" : food(subject)?.en ?? plural} nahi mila. Sabse kareeb ${theDish(c).replace(/^the /, "")} hai, ${price}, ${why(m)}; ${fwd(m)}?`;
    if (o.lead) return `${o.lead}, but no ${plural} ${o.lead.includes(o.floorOnly ? "rated 4 plus" : filtersSaid(r, RS)) ? "fit all of that" : `come ${fl}`} right now. The ${o.next ? "next closest" : "closest"} is ${theDish(c)} at ${price}, ${why(m)}; shall I ${fwd(m)}?`;
    const v = vary(st, "none", 3);
    return [
      `No ${plural} ${fl} right now. The closest is ${theDish(c)} at ${price}, ${why(m)}; want it, or shall I ${fwd(m)}?`,
      `Nothing ${fl} in ${plural} at the moment. Closest is ${theDish(c)}, ${price} and ${why(m)}; shall I ${fwd(m)}?`,
      `I couldn't find ${plural} ${fl}. The nearest match is ${theDish(c)} at ${price}, ${why(m)}; should I ${fwd(m)}?`,
    ][v]!;
  });
}

export function sayUnclear(st: State37, o: { hi: boolean; subject?: string }): Line {
  const v = (st.turn + st.unclear) % 3;
  const t = o.hi
    ? ["Sorry, samajh nahi aaya. Kya khana hai?", "Ek baar phir boliye? Dish ka naam kaafi hai.", "Maaf kijiye, sunai nahi diya. Kuch khaas mann hai?"][v]!
    : o.subject && st.screen.length
      ? [`Sorry, I missed that. Do you want one of these ${pluralOf(o.subject)}, or something else?`, `I didn't catch that. One of these ${pluralOf(o.subject)}, or another dish?`, `Could you say that again? Pick one on screen, or tell me a dish.`][v]!
      : ["Sorry, I didn't catch that. What would you like to eat?", "I missed that one. Is there a dish you have in mind?", "Could you say that again? A dish or a kind of food is enough."][v]!;
  return { text: t, spoken: t };
}
