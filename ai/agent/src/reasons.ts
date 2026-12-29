// Round 16 (decision 0013 §4): reasons to trust a card, from data only. Owner: Liang.
// A reason is a claim the customer cares about plus the evidence that makes it true: no evidence, no
// reason. Every candidate must pass its test, re-checkable from the catalogue, the quotes of this
// conversation and the profile (evals/round16.ts re-runs each test independently). In code, ₹0, no model.
//
// Order (first that pass, up to 3 on a card, 5 on "Why this?"): top_nearby, known_for, taste, loved, fast,
// value. Round 18: evidence carries the number itself ("400 orders this week", "4.4 from 3,000"); the one
// "Ratings are sample data." footnote lives in the UI, not in every string. A runner-up's first reason is its contrast with the hero. A near miss (a bit milder than you
// like) is always shown, in the last slot when the card is full (decision 0004).
import type { Dish, OptionCard, Reason } from "@newworld/orders/types";
import { isSafe, rupees, type GuardedTools } from "./guard.ts";
import { mainDishId } from "./trust.ts";
import { DISH_FORMS } from "./language/lexicon.ts";
import type { Course } from "@newworld/orders/types";

export const CLAIM_MAX = 18;
export const EVIDENCE_MAX = 24;
/** Words a reason (or the advisor line) never uses (0013 §4). */
export const BANNED_REASON_WORDS = /\b(?:best|perfect|amazing|famous|authentic|healthy|safe)\b|#1|must[- ]try|match\s*%|\d+\s*%\s*match|!/i;

/** Tests' thresholds, shared with the eval's verifier. */
export const LOVED_MIN_RATING = 4.3;
export const LOVED_MIN_COUNT = 100;
export const TOP_MIN_COUNT = 100;
export const TOP_MIN_SET = 3;
export const KNOWN_MIN_COUNT = 50;
export const FAST_ETA = 25;
export const FAST_LEAD = 5;
export const VALUE_SHARE = 0.85;

const SPICE_WORD = ["not spicy", "mild", "medium", "hot", "very hot"];
const ALL_COURSES: Course[] = ["main", "combo", "rice", "bread", "side", "starter", "dessert", "drink"];

/** One quoted card of the answer (its ranked list), for value and fast. */
export interface TopEntry {
  optionId: string;
  quoteId: string;
  totalPaise: number;
  etaMax: number;
}

export interface ReasonCtx {
  /** The quoted, ranked list behind this answer (best first), for value and fast. */
  top: TopEntry[];
  /** The hero, when this card is a runner-up (its first reason is the contrast). */
  hero?: OptionCard;
  /** 3 on a card, 5 on "Why this?". */
  max?: number;
}

/** The dish form a dish name carries ("Smoky BBQ Chicken Burger" -> "burger"), longest first. */
export function dishForm(name: string): string | undefined {
  const n = name.toLowerCase();
  let best: string | undefined;
  for (const f of DISH_FORMS) {
    if (f.includes("-")) continue;
    if (new RegExp(`\\b${f}(?:s|es)?\\b`).test(n) && (!best || f.length > best.length)) best = f;
  }
  return best;
}

const FORM_CACHE = new WeakMap<GuardedTools, Map<string, Dish[]>>();

/** Every dish of this form the customer may eat, open and in range now (peek: nothing becomes cartable). */
export function formPool(tools: GuardedTools, form: string): Dish[] {
  let m = FORM_CACHE.get(tools);
  if (!m) FORM_CACHE.set(tools, (m = new Map()));
  const hit = m.get(form);
  if (hit) return hit;
  const re = new RegExp(`\\b${form}(?:s|es)?\\b`, "i");
  const byId = new Map<string, Dish>();
  // Round 17: the whole set, not the first 50 search hits per course (536 burgers fill those pages, and
  // "top of 36" would then count only the nearest). Every open kitchen in range, every dish the customer
  // may eat (the same guard test the cart uses). Words only: nothing here becomes cartable.
  const near = tools.kitchensNearby();
  if (near) {
    for (const k of near) for (const d of tools.kitchenMenu(k.id)) if (d.available && re.test(d.name) && isSafe(d, tools.customer, tools.state)) byId.set(d.id, d);
  } else {
    // Round 27: only dishes rated by TOP_MIN_COUNT or more count for "top of N" (the one caller), so ask for those
    // (the 1 lakh new dishes filled the nearest pages), split by spice when a course's page is full.
    const q = { text: form, minRatingCount: TOP_MIN_COUNT, limit: 50 } as const;
    for (const course of ALL_COURSES) {
      const page = tools.peekMenu({ ...q, courses: [course] });
      const pages = page.length >= 50 ? ([0, 1, 2, 3, 4] as const).map((s) => tools.peekMenu({ ...q, courses: [course], minSpice: s, maxSpice: s })) : [page];
      for (const h of pages.flat()) if (h.dish.available && re.test(h.dish.name)) byId.set(h.dish.id, h.dish);
    }
  }
  const out = [...byId.values()];
  m.set(form, out);
  return out;
}

function count(n: number): string {
  const s = n.toLocaleString("en-IN");
  return s.length <= 6 ? s : `${Math.round(n / 1000)}k`;
}

function main(tools: GuardedTools, card: OptionCard): Dish | undefined {
  const id = mainDishId(tools, card);
  return id ? tools.dish(id) : undefined;
}

// ---------------------------------------------------------------------------
// The tests, one per kind. Each returns a reason or undefined.
// ---------------------------------------------------------------------------

export function topNearby(tools: GuardedTools, d: Dish): Reason | undefined {
  const form = dishForm(d.name);
  if (!form || d.rating === undefined || (d.ratingCount ?? 0) < TOP_MIN_COUNT) return undefined;
  const set = formPool(tools, form).filter((x) => x.rating !== undefined && (x.ratingCount ?? 0) >= TOP_MIN_COUNT);
  if (set.length < TOP_MIN_SET || !set.some((x) => x.id === d.id)) return undefined;
  // Round 17: a rating tie goes to the dish more people rated (4.8 from 956 is ahead of 4.8 from 120);
  // still tied, nobody is top. The evidence says what earned it: the count when the count decided.
  if (!set.every((x) => x.id === d.id || ahead(d, x))) return undefined;
  const byCount = set.some((x) => x.id !== d.id && x.rating === d.rating);
  return { kind: "top_nearby", claim: "Top rated nearby", evidence: byCount ? `${d.rating} from ${count(d.ratingCount!)}` : `${d.rating}, top of ${set.length}` };
}

/** Strictly ahead on ratings: a higher rating, or the same rating from more people. */
export function ahead(d: Pick<Dish, "rating" | "ratingCount">, x: Pick<Dish, "rating" | "ratingCount">): boolean {
  return d.rating! > x.rating! || (d.rating === x.rating && (d.ratingCount ?? 0) > (x.ratingCount ?? 0));
}

export function knownFor(tools: GuardedTools, d: Dish): Reason | undefined {
  const menu = tools.kitchenMenu(d.restaurantId).filter((x) => x.available);
  const ordered = menu.filter((x) => x.ordersThisWeek !== undefined);
  if (d.ordersThisWeek !== undefined && ordered.length >= 2 && ordered.every((x) => x.id === d.id || x.ordersThisWeek! < d.ordersThisWeek!)) {
    return { kind: "known_for", claim: "Known for it", evidence: `${count(d.ordersThisWeek)} orders this week` };
  }
  const rated = menu.filter((x) => x.rating !== undefined && (x.ratingCount ?? 0) >= KNOWN_MIN_COUNT);
  if (d.rating !== undefined && (d.ratingCount ?? 0) >= KNOWN_MIN_COUNT && rated.length >= 2 && rated.every((x) => x.id === d.id || ahead(d, x))) {
    return { kind: "known_for", claim: "Known for it", evidence: `${d.rating}, top rated here` };
  }
  return undefined;
}

/** Taste: ordered before, their usual kitchen, their spice, or the diet they set. All that pass, strongest first. */
export function tasteReasons(tools: GuardedTools, card: OptionCard, d: Dish | undefined): Reason[] {
  const out: Reason[] = [];
  const history = tools.customer.orderHistory;
  const times = d ? history.filter((o) => o.lines.some((l) => l.dishId === d.id)).length : 0;
  if (times > 0) out.push({ kind: "taste", claim: "You've had it", evidence: times === 1 ? "ordered once before" : `ordered ${times} times` });
  const there = history.filter((o) => o.restaurantId === card.restaurant.id).length;
  if (!times && there > 0) out.push({ kind: "taste", claim: "Your usual place", evidence: there === 1 ? "1 order there" : `${there} orders there` });
  const spice = card.match?.checks.find((c) => c.kind === "spice");
  if (d && spice?.ok) {
    // Part 4 (honesty 4.4): "the heat you asked for" only when a heat was said this chat (it is on the wish list).
    const said = !!(tools.state as { s24?: { wishes?: { spice?: unknown } } }).s24?.wishes?.spice;
    const asked = /as you asked/.test(spice.label) && said;
    out.push({ kind: "taste", claim: asked ? "Spice as asked" : "Your kind of heat", evidence: `${SPICE_WORD[d.spiceLevel]}, ${d.spiceLevel} of 4` });
  }
  const p = tools.customer.tasteProfile;
  const set = p.jain ? "Jain" : p.vegan ? "Vegan" : p.diet === "veg" ? "Veg" : undefined;
  if (set && card.match?.checks.some((c) => c.kind === "diet" && c.ok)) out.push({ kind: "taste", claim: `${set}, as you set`, evidence: "your profile" });
  return out;
}

export function loved(d: Dish): Reason | undefined {
  if (d.rating === undefined || d.rating < LOVED_MIN_RATING || (d.ratingCount ?? 0) < LOVED_MIN_COUNT) return undefined;
  return { kind: "loved", claim: "Well rated", evidence: `${d.rating} from ${count(d.ratingCount!)}` };
}

export function fast(card: OptionCard, top: TopEntry[]): Reason | undefined {
  const eta = card.eta.maxMinutes;
  if (eta <= FAST_ETA) return { kind: "fast", claim: "Quick", evidence: `here in ${eta} min` };
  const others = top.filter((t) => t.optionId !== card.optionId);
  if (others.length >= 1 && top.some((t) => t.optionId === card.optionId)) {
    const lead = Math.min(...others.map((t) => t.etaMax)) - eta;
    if (lead >= FAST_LEAD) return { kind: "fast", claim: "Quick", evidence: `fastest by ${lead} min` };
  }
  return undefined;
}

/** The lower median of a list of numbers (always one of them, so a gap to it is a gap between two quotes). */
export function lowerMedian(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)]!;
}

export function value(card: OptionCard, top: TopEntry[]): Reason | undefined {
  const top5 = top.slice(0, 5);
  if (!top5.some((t) => t.optionId === card.optionId)) return undefined;
  const others = top5.filter((t) => t.optionId !== card.optionId).map((t) => t.totalPaise);
  if (!others.length) return undefined;
  const total = card.bill.grandTotalPaise;
  const m = lowerMedian(others);
  const diff = Math.floor((m - total) / 100) * 100;
  const passes = total < Math.min(...others) || total <= m * VALUE_SHARE;
  if (!passes || diff < 1000) return undefined;
  return { kind: "value", claim: "Good value", evidence: `${rupees(diff)} under the rest` };
}

export function contrast(tools: GuardedTools, card: OptionCard, hero: OptionCard): Reason | undefined {
  const t = card.bill.grandTotalPaise;
  const h = hero.bill.grandTotalPaise;
  const less = Math.floor((h - t) / 100) * 100;
  if (less >= 2000) return { kind: "contrast", claim: `${rupees(less)} less`, evidence: `${rupees(t)} vs ${rupees(h)}` };
  const sooner = hero.eta.maxMinutes - card.eta.maxMinutes;
  if (sooner >= FAST_LEAD) return { kind: "contrast", claim: `${sooner} min sooner`, evidence: `${card.eta.maxMinutes} vs ${hero.eta.maxMinutes} min` };
  const a = main(tools, card);
  const b = main(tools, hero);
  if (a && b && a.spiceLevel !== b.spiceLevel) {
    return { kind: "contrast", claim: a.spiceLevel < b.spiceLevel ? "Milder" : "Spicier", evidence: `${a.spiceLevel} vs ${b.spiceLevel} of 4` };
  }
  if (a && b && a.rating !== undefined && b.rating !== undefined && (a.ratingCount ?? 0) >= LOVED_MIN_COUNT && (b.ratingCount ?? 0) >= LOVED_MIN_COUNT && Math.round((a.rating - b.rating) * 10) >= 2) {
    return { kind: "contrast", claim: "Rated higher", evidence: `${a.rating} vs ${b.rating}` };
  }
  return undefined;
}

/**
 * How strong a card's trust signal is, from the same tests its reasons use: 2 = top rated nearby,
 * 1 = known for it (its kitchen's top seller or top rated), 0 = neither. For choosing the hero.
 */
/** The trust signal of one dish: top rated nearby (2), known for it (1), neither (0). */
export function dishTrust(tools: GuardedTools, d: Dish): number {
  return topNearby(tools, d) ? 2 : knownFor(tools, d) ? 1 : 0;
}

export function trustStrength(tools: GuardedTools, card: OptionCard): number {
  const d = main(tools, card);
  if (!d) return 0;
  if (topNearby(tools, d)) return 2;
  if (knownFor(tools, d)) return 1;
  return 0;
}

/** Checks of the card's profile match that did not pass (a near miss on spice, say). Lower fits better. */
export function missedChecks(card: OptionCard): number {
  return card.match?.checks.filter((c) => !c.ok).length ?? 0;
}

/**
 * How well the card fits the customer's profile: the match score's Spice, Budget and History parts.
 * Asked-for is left out on purpose: it is the planner's own rank, the very order a trust swap overrides.
 */
export function profileFit(card: OptionCard): number {
  return (card.match?.parts ?? []).filter((p) => p.label !== "Asked-for").reduce((n, p) => n + p.points, 0);
}

/** The near miss from the card's own spice check (decision 0004), or undefined. */
export function nearMiss(card: OptionCard, d: Dish | undefined): Reason | undefined {
  const c = card.match?.checks.find((x) => x.kind === "spice" && !x.ok);
  if (!c || !d) return undefined;
  const milder = /milder/i.test(c.label);
  const slight = /^Slightly/i.test(c.label);
  const claim = slight ? (milder ? "A bit milder" : "A bit spicier") : milder ? "Milder than usual" : "Spicier than usual";
  return { kind: "near", claim, evidence: `${SPICE_WORD[d.spiceLevel]}, ${d.spiceLevel} of 4`, near: true };
}

function fits(r: Reason): boolean {
  return r.claim.length <= CLAIM_MAX && r.evidence.length <= EVIDENCE_MAX && !BANNED_REASON_WORDS.test(`${r.claim} ${r.evidence}`);
}

/** Every reason the data supports for this card, in contract order (contrast first, near last). */
export function allReasons(tools: GuardedTools, card: OptionCard, ctx: ReasonCtx): { ordered: Reason[]; near?: Reason } {
  const d = main(tools, card);
  const out: Reason[] = [];
  if (ctx.hero && ctx.hero.optionId !== card.optionId) {
    const c = contrast(tools, card, ctx.hero);
    if (c) out.push(c);
  }
  if (d) {
    const tn = topNearby(tools, d);
    if (tn) out.push(tn);
    const kf = knownFor(tools, d);
    if (kf) out.push(kf);
  }
  out.push(...tasteReasons(tools, card, d));
  // "Well rated · 4.8" under "Top rated nearby · 4.8" says the same number twice: the slot goes to news.
  if (d && !out.some((r) => r.kind === "top_nearby")) {
    const lv = loved(d);
    if (lv) out.push(lv);
  }
  const f = fast(card, ctx.top);
  if (f) out.push(f);
  const v = value(card, ctx.top);
  if (v) out.push(v);
  const near = nearMiss(card, d);
  return { ordered: out.filter(fits), near: near && fits(near) ? near : undefined };
}

/**
 * Up to `max` reasons (3 on a card, 5 on "Why this?"), strongest first. On a card, one taste reason only
 * (the strongest); "Why this?" shows them all. A near miss is always one of them.
 */
export function reasonsFor(tools: GuardedTools, card: OptionCard, ctx: ReasonCtx): Reason[] {
  const max = ctx.max ?? 3;
  const { ordered, near } = allReasons(tools, card, ctx);
  let list = ordered;
  if (max <= 3) {
    let tasteSeen = false;
    list = ordered.filter((r) => (r.kind === "taste" ? (tasteSeen ? false : (tasteSeen = true)) : true));
  }
  const room = near ? max - 1 : max;
  const picked = list.slice(0, room);
  return near ? [...picked, near] : picked;
}

/** The top reason as words for the assistant line and `spoken`. Never a count, never a banned word. */
export function sayReason(tools: GuardedTools, card: OptionCard, r: Reason | undefined): string | undefined {
  if (!r) return undefined;
  const d = main(tools, card);
  switch (r.kind) {
    case "top_nearby":
      return `It's the top-rated ${d ? dishForm(d.name) ?? "dish" : "dish"} near you`;
    case "known_for":
      return /orders this week/.test(r.evidence) ? `It's their top seller, with ${r.evidence}` : "It's their top-rated dish";
    case "taste":
      if (r.claim === "You've had it") return /once/.test(r.evidence) ? "You've ordered it before" : `You've ordered it ${r.evidence.replace(/\D+/g, "")} times`;
      if (r.claim === "Your usual place") return "It's from a place you order from";
      // No spice word in the line: a spice word in list text reads as true of every card (round 4 honesty).
      if (r.claim === "Spice as asked") return "It's the heat you asked for";
      if (r.claim === "Your kind of heat") return "It's the heat you like";
      return `It's ${r.claim.split(",")[0]!.toLowerCase()}, as you set`;
    case "loved":
      return `People rate it ${d?.rating ?? r.evidence.split(" ")[0]} from ${r.evidence.split(" from ")[1] ?? "many"}`;
    case "fast":
      return /fastest/.test(r.evidence) ? `It's the quickest here, by ${r.evidence.replace(/\D+/g, "")} min` : `It's ${r.evidence}`;
    case "value":
      return `It's ${r.evidence.replace(/ under the rest$/, "")} under the others`;
    case "near":
      return r.claim.startsWith("A bit") ? `It's ${r.claim.toLowerCase()} than you like` : `It's ${r.claim.toLowerCase().replace(/ than usual$/, "")} than you usually have`;
    case "contrast":
      return `It's ${r.claim.toLowerCase()}`;
  }
}
