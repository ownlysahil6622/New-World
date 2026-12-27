// Trust markers on every card (decision 0004). Owner: Liang.
// "Checked for you" (match), "What others think" (social) and "Your history" (history).
//
// Rules:
//  - match.checks are REAL: computed here, in code, from the customer's profile, this
//    conversation (allergies or diet said in chat, the budget and spice they said) and the
//    quoted card. A check that says ok:true must be true; a near-miss says so with ok:false.
//  - match.score is deterministic, 0-100, and adds up in front of you: match.parts are Spice (30),
//    Budget (25), History (25) and Asked-for (20), summing exactly to the score. No hidden base.
//    Demo data (ratings, reviews, on-time, hygiene) never goes in.
//  - match.reason is one checkable fact for the list row ("₹76 under budget", "Ordered 2 times").
//  - social copies demo numbers from the catalogue when present, untouched. The UI labels it.
//  - No model call, no network: runs in the browser build too. ₹0 per order.
import { ratingOf } from "./ask.ts";
import type { Allergen, Course, MatchCheck, OptionCard, SpiceLevel } from "@newworld/orders/types";
import { bannedAllergens, effectiveDiet, formatEta, rupees, spendPaise, type GuardedTools } from "./guard.ts";
import { SPICE_WORDS } from "./why.ts";
import { lovedLine, lovedNote, notedSpice } from "./notes.ts";
import { dinerWords, needOf, suits, FOR_EVERYONE, GROUP_SHARED } from "./group.ts";

export interface TrustContext {
  /** The budget the customer said (a hard cap). */
  budgetPaise?: number;
  /** The spice window the customer said this conversation, if any. */
  spice?: { min: number; max: number; source: "said" | "usual" };
  people: number;
  /** Jain or vegan asked in chat for this request. */
  jain?: boolean;
  vegan?: boolean;
  /**
   * The planner's rank (0 = its first pick) of this cart for what was asked: dish, meal, course,
   * fullness for the budget. Real, never demo data. Gives the Asked-for part; absent means 20.
   */
  plannerRank?: (card: OptionCard) => number;
}

const SIDE: Course[] = ["bread", "drink", "side", "dessert"];

const ALLERGEN_LABEL: Record<Allergen, string> = {
  peanut: "No peanuts",
  tree_nut: "No tree nuts",
  dairy: "No dairy",
  gluten: "No gluten",
  egg: "No egg",
  soy: "No soy",
  sesame: "No sesame",
  mustard: "No mustard",
  fish: "No fish",
  shellfish: "No shellfish",
};

interface CardDishFacts {
  dishId: string;
  qty: number;
  course: Course;
  spice: SpiceLevel;
  diet: "veg" | "egg" | "non_veg";
  jain: boolean;
  allergens: Allergen[];
  text: string;
}

function facts(tools: GuardedTools, card: OptionCard): { all: CardDishFacts[]; mains: CardDishFacts[] } {
  const all = card.dishes.map((d) => {
    const dish = tools.dish(d.dishId);
    return {
      dishId: d.dishId,
      qty: d.qty,
      course: dish?.course ?? "main",
      spice: d.spiceLevel,
      diet: d.diet,
      jain: dish?.jain === true || !!dish?.tags.includes("jain"),
      allergens: d.allergens,
      text: `${d.name} ${(dish?.tags ?? []).join(" ")}`.toLowerCase(),
    };
  });
  return { all, mains: all.filter((d) => !SIDE.includes(d.course)) };
}

/** The dish the card is about: its first main, else its first dish. */
export function mainDishId(tools: GuardedTools, card: OptionCard): string | undefined {
  const f = facts(tools, card);
  return (f.mains[0] ?? f.all[0])?.dishId;
}

/** Times the customer ordered this dish (any past order that had it). */
export function timesOrdered(tools: GuardedTools, dishId: string | undefined): number {
  if (!dishId) return 0;
  return tools.customer.orderHistory.filter((o) => o.lines.some((l) => l.dishId === dishId)).length;
}

function placeOrdered(tools: GuardedTools, restaurantId: string): number {
  return tools.customer.orderHistory.filter((o) => o.restaurantId === restaurantId).length;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The four parts of the match score and their maxima (decision 0004, later calls). They sum to 100. */
export const PART_MAX = { Spice: 30, Budget: 25, History: 25, "Asked-for": 20 } as const;
export type PartLabel = keyof typeof PART_MAX;

/**
 * Checked for you: real checks only, and a score that adds up in front of you.
 * score = Spice (0-30) + Budget (0-25) + History (0-25) + Asked-for (0-20), no hidden base.
 * Diet and allergy are a gate, not points: a card that fails one (impossible past the guards)
 * gets 0 on every part.
 */
export function matchFor(tools: GuardedTools, card: OptionCard, ctx: TrustContext): NonNullable<OptionCard["match"]> {
  const checks: MatchCheck[] = [];
  const { all, mains } = facts(tools, card);
  const profile = tools.customer.tasteProfile;
  const pts: Record<PartLabel, number> = { Spice: 0, Budget: 0, History: 0, "Asked-for": 0 };

  // Diet. Only shown when the customer has a diet to keep (veg, egg, Jain, vegan).
  const diet = effectiveDiet(tools.customer, tools.state);
  const jain = profile.jain || ctx.jain;
  const vegan = profile.vegan || ctx.vegan;
  if (jain) {
    const ok = all.every((d) => d.jain);
    checks.push({ kind: "diet", label: ok ? "Jain" : "Not all Jain", ok });
  } else if (vegan) {
    const ok = all.every((d) => d.diet === "veg" && !d.allergens.includes("dairy") && !d.allergens.includes("egg"));
    checks.push({ kind: "diet", label: ok ? "Vegan" : "Not vegan", ok });
  } else if (diet === "veg") {
    const ok = all.every((d) => d.diet === "veg");
    checks.push({ kind: "diet", label: ok ? "Veg" : "Not veg", ok });
  } else if (diet === "egg") {
    const ok = all.every((d) => d.diet !== "non_veg");
    checks.push({ kind: "diet", label: ok ? "Veg or egg" : "Has meat", ok });
  }

  // Round 8, groups: one diet check per diner with a need, true only if every dish for them suits it.
  for (const diner of card.group?.diners ?? []) {
    const need = needOf(diner);
    if (!need) continue;
    const theirs = (card.group?.assignments ?? []).filter((a) => a.forLabel === diner.label || a.forLabel === GROUP_SHARED);
    const ok = theirs.some((a) => a.forLabel === diner.label) && theirs.every((a) => {
      const d = tools.dish(a.dishId);
      return !!d && suits(d, diner);
    });
    const word = need === "veg" ? "Veg" : need === "Jain" ? "Jain" : "Vegan";
    checks.push({ kind: "diet", label: ok ? `${word} — for ${dinerWords(diner)}` : `No ${need} dish — for ${dinerWords(diner)}`, ok });
  }

  // Allergies: one check per declared allergy (profile and said in chat).
  for (const a of [...bannedAllergens(tools.customer, tools.state)].sort()) {
    const ok = !all.some((d) => d.allergens.includes(a));
    // On a group card the allergy rule covers the whole table: "No peanuts — for everyone".
    checks.push({ kind: "allergy", label: ok ? `${ALLERGEN_LABEL[a]}${card.group ? FOR_EVERYONE : ""}` : `Contains ${ALLERGEN_LABEL[a].slice(3)}`, ok });
  }
  const gateFailed = checks.some((c) => !c.ok);

  // Spice (30): the main dishes against what was asked, else the profile. 30 a match, 15 one step off, 0 further.
  // Nothing spicy to judge (a dessert, a drink): half, and no check line.
  // Round 23 (0017 #10): salads, desserts and keto dishes get no spice note (the points stay, so the rank does not move).
  const noNote = mains.length > 0 && ctx.spice?.source !== "said" && mains.every((d) => /\bsalad\b|\bketo\b/.test(d.text));
  if (mains.length) {
    const hot = Math.max(...mains.map((d) => d.spice));
    const mild = Math.min(...mains.map((d) => d.spice));
    const said = ctx.spice?.source === "said" ? ctx.spice : undefined;
    // Round 8: after "too spicy" (or "too bland") on the door moment, the level aimed for moves one step.
    const noted = said ? undefined : notedSpice(profile.spiceLevel, tools.notes());
    const level = noted?.shift ? noted.target : profile.spiceLevel;
    const lo = said ? said.min : level;
    const hi = said ? said.max : level;
    const whom = said ? "you asked" : noted?.shift ? "you noted" : "you like";
    if (mild >= lo && hot <= hi) {
      const label = said
        ? hot === mild ? `${cap(SPICE_WORDS[hot]!)}${hot ? " spice" : ""}, as you asked` : "Spice as you asked"
        : noted?.shift ? `${cap(SPICE_WORDS[hi]!)}, as you noted`
        : hi === 0 ? "No spice, as you like" : `Matches your ${SPICE_WORDS[hi]} spice`;
      if (!noNote) checks.push({ kind: "spice", label, ok: true });
      pts.Spice = 30;
    } else {
      const spicier = hot > hi;
      const off = spicier ? hot - hi : lo - mild;
      if (!noNote) checks.push({ kind: "spice", label: `${off === 1 ? "Slightly " : ""}${spicier ? (off === 1 ? "spicier" : "Spicier") : off === 1 ? "milder" : "Milder"} than ${whom}`, ok: false });
      pts.Spice = off === 1 ? 15 : 0;
    }
  } else {
    pts.Spice = 15;
  }

  // Budget (25): the stated cap first; otherwise the usual spend per person. Nothing known: full points.
  const total = card.bill.grandTotalPaise;
  if (ctx.budgetPaise) {
    if (spendPaise(tools.state, card.bill) <= ctx.budgetPaise) {
      const diff = Math.floor((ctx.budgetPaise - spendPaise(tools.state, card.bill)) / 100) * 100;
      checks.push({ kind: "budget", label: diff >= 100 ? `${rupees(diff)} under budget` : "Right at your budget", ok: true });
      pts.Budget = 25;
    } else {
      // Only reachable after the customer said yes to going over.
      const over = Math.ceil((spendPaise(tools.state, card.bill) - ctx.budgetPaise) / 100) * 100;
      checks.push({ kind: "budget", label: `${rupees(over)} over your budget`, ok: false });
      pts.Budget = 0;
    }
  } else if (profile.usualBudgetPerPersonPaise) {
    const usual = profile.usualBudgetPerPersonPaise * Math.max(1, ctx.people);
    if (total <= usual) {
      checks.push({ kind: "budget", label: "Within your usual spend", ok: true });
      pts.Budget = 25;
    } else {
      const over = Math.ceil((total - usual) / 100) * 100;
      checks.push({ kind: "budget", label: `${rupees(over)} above your usual spend`, ok: false });
      // 2 points off per 4% over: 10% over gives 20, 50% or more over gives 0.
      pts.Budget = Math.max(0, 25 - Math.round(((total - usual) / usual) * 50));
    }
  } else {
    pts.Budget = 25;
  }

  // History (25): this dish (15 + 2 a time, up to 25), else this place (10); plus 5 per liked cuisine or
  // tag on the card (up to 10); minus 10 for a disliked one. Clamped to 0-25.
  const times = timesOrdered(tools, mainDishId(tools, card));
  let hist = 0;
  if (times > 0) {
    checks.push({ kind: "history", label: times === 1 ? "You've ordered this before" : `You've ordered this ${times}×`, ok: true });
    hist = 15 + 2 * Math.min(times, 5);
  } else if (placeOrdered(tools, card.restaurant.id) > 0) {
    checks.push({ kind: "history", label: "From a place you order from", ok: true });
    hist = 10;
  }
  // Round 8: a loved note on this dish is said as a fact, inside History, with no extra points.
  const loved = lovedNote(tools.notes(), mainDishId(tools, card));
  if (loved) checks.push({ kind: "history", label: lovedLine(loved), ok: true });
  const likes = profile.likes.map((l) => l.toLowerCase());
  const dislikes = profile.dislikes.map((l) => l.toLowerCase());
  const cuisines = (tools.restaurant(card.restaurant.id)?.cuisines ?? []).join(" ").toLowerCase();
  const core = mains.length ? mains : all;
  const liked = likes.filter((l) => core.some((d) => d.text.includes(l)) || cuisines.includes(l)).length;
  hist += 5 * Math.min(2, liked);
  if (dislikes.some((x) => core.some((d) => d.text.includes(x)))) hist -= 10;
  pts.History = Math.max(0, Math.min(25, hist));

  // Asked-for (20): the planner's rank of this cart for what was asked (dish, meal, course, fullness
  // for the budget). 20 for its first pick, 3 less per place down. A card the customer built by
  // editing or picked as a usual is what they asked for: 20.
  const rank = ctx.plannerRank?.(card);
  pts["Asked-for"] = rank === undefined || rank < 0 ? 20 : Math.max(0, 20 - 3 * rank);

  if (gateFailed) for (const k of Object.keys(pts) as PartLabel[]) pts[k] = 0;
  const parts = (Object.keys(PART_MAX) as PartLabel[]).map((label) => ({ label, points: pts[label], max: PART_MAX[label] }));
  const score = parts.reduce((n, p) => n + p.points, 0);
  return { score, checks, parts };
}

/** "Matches your medium spice" -> "Medium, as you like"; "Mild spice, as you asked" -> "Mild, as you asked". */
export function shortSpice(label: string): string {
  const m = label.match(/^Matches your (.+) spice$/);
  if (m) return `${cap(m[1]!)}, as you like`;
  return label.replace(/ spice, as you asked$/, ", as you asked");
}

/** Short forms of the near-miss labels for a list row (spec: at most ~16 characters). */
function shortMiss(c: MatchCheck): string {
  return c.label
    .replace(/ than you (like|asked|noted)$/, "")
    .replace(/ over your budget$/, " over budget")
    .replace(/ above your usual spend$/, " over usual");
}

/**
 * One checkable fact for the list row, picked in code, in this order: a near-miss (said plainly),
 * history ("Ordered 3 times"), money under the stated budget, the fastest or cheapest in this list,
 * a spice match, the usual spend, the usual place, then the ETA. Never a vibe.
 */
export function reasonFor(card: OptionCard, list: OptionCard[]): string {
  const checks = card.match?.checks ?? [];
  const miss = checks.find((c) => !c.ok && (c.kind === "budget" || c.kind === "spice"));
  if (miss) return shortMiss(miss);
  // Round 8: "You loved this on 12 Dec", from a door-moment note on this dish.
  const loved = checks.find((c) => c.ok && c.kind === "history" && /^You loved this on /.test(c.label));
  if (loved) return loved.label;
  const times = card.history?.timesOrdered ?? 0;
  if (times >= 2) return `Ordered ${times} times`;
  if (times === 1) return "Ordered before";
  const under = checks.find((c) => c.ok && c.kind === "budget" && /under budget$/.test(c.label));
  if (under) return under.label;
  const others = list.filter((o) => o !== card);
  if (others.length && others.every((o) => card.eta.maxMinutes < o.eta.maxMinutes)) return `Fastest: ${formatEta(card)}`;
  if (others.length && others.every((o) => card.bill.grandTotalPaise < o.bill.grandTotalPaise)) return `Cheapest: ${rupees(card.bill.grandTotalPaise)}`;
  const spice = checks.find((c) => c.ok && c.kind === "spice");
  if (spice) return shortSpice(spice.label);
  if (checks.some((c) => c.ok && c.label === "Within your usual spend")) return "Within usual spend";
  if (checks.some((c) => c.ok && c.label === "From a place you order from")) return "Your usual place";
  return `Arrives ${formatEta(card)}`;
}

/** What others think: demo numbers copied from the catalogue when present. Never used in match. */
export function socialFor(tools: GuardedTools, card: OptionCard): OptionCard["social"] {
  const dish = tools.dish(mainDishId(tools, card) ?? "");
  const r = tools.restaurant(card.restaurant.id);
  const s: NonNullable<OptionCard["social"]> = {};
  // Round 25 (Steve): the card shows the rating the Ask filters on: the dish's own, else the kitchen's.
  const rating = ratingOf(dish, r);
  if (rating !== undefined) s.rating = rating;
  if (dish?.rating !== undefined && dish.ratingCount !== undefined) s.ratingCount = dish.ratingCount;
  else if (dish?.rating === undefined && r?.ratingCount !== undefined && rating !== undefined) s.ratingCount = r.ratingCount;
  if (dish?.ordersThisWeek !== undefined) s.ordersThisWeek = dish.ordersThisWeek;
  if (r?.rating !== undefined) s.restaurantRating = r.rating;
  if (r?.onTimePct !== undefined) s.onTimePct = r.onTimePct;
  if (r?.hygiene !== undefined) s.hygiene = r.hygiene;
  return Object.keys(s).length ? s : undefined;
}

/** Sets match, social and history on every card. Idempotent; mutates and returns the cards. */
export function annotateTrust(tools: GuardedTools, cards: OptionCard[], ctx: TrustContext): OptionCard[] {
  for (const card of cards) {
    card.match = matchFor(tools, card, ctx);
    const social = socialFor(tools, card);
    if (social) card.social = social;
    else delete card.social;
    card.history = { timesOrdered: timesOrdered(tools, mainDishId(tools, card)) };
  }
  for (const card of cards) card.match!.reason = reasonFor(card, cards);
  return cards;
}

/** Re-picks the row reasons after the list changes (filtered, re-ranked or merged). */
export function refreshReasons(cards: OptionCard[]): OptionCard[] {
  for (const card of cards) if (card.match) card.match.reason = reasonFor(card, cards);
  return cards;
}

export type RankBy = "match" | "fastest" | "cheapest";

/**
 * Best first. By how much of the asked-for dish is in the card's own dish names (when given), then match score, then (demo) dish rating, then ETA, then price; the sort is stable,
 * so remaining ties keep the planner's order (deterministic). "fastest" and "cheapest" honour a request that said so.
 * The same keys let the UI re-sort client-side (Cheapest = bill.grandTotalPaise, Fastest =
 * eta.maxMinutes, Top rated = social.rating) with no new request.
 */
export function rankOptions(cards: OptionCard[], by: RankBy = "match", asked?: (c: OptionCard) => number, leads?: (c: OptionCard) => number): OptionCard[] {
  // What was asked comes first: "butter chicken" puts Butter Chicken above a biryani you love.
  const fit = (c: OptionCard) => asked?.(c) ?? 0;
  // Round 27: then today's proven favourites, ahead of new, thinly rated dishes that fit no better.
  const lead = (c: OptionCard) => leads?.(c) ?? 1;
  const score = (c: OptionCard) => c.match?.score ?? 0;
  const rating = (c: OptionCard) => c.social?.rating ?? 0;
  const eta = (c: OptionCard) => c.eta.maxMinutes * 100 + c.eta.minMinutes;
  const price = (c: OptionCard) => c.bill.grandTotalPaise;
  const tie = (a: OptionCard, b: OptionCard) => rating(b) - rating(a) || eta(a) - eta(b) || price(a) - price(b);
  const keyed = [...cards];
  if (by === "fastest") keyed.sort((a, b) => eta(a) - eta(b) || score(b) - score(a) || price(a) - price(b));
  else if (by === "cheapest") keyed.sort((a, b) => price(a) - price(b) || score(b) - score(a) || eta(a) - eta(b));
  else keyed.sort((a, b) => fit(b) - fit(a) || lead(b) - lead(a) || score(b) - score(a) || tie(a, b));
  return keyed;
}
