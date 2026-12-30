// Graders for the agent eval. Owner: Liang.
// Constraint-based, so they work against any catalogue: a cart is correct when it
// satisfies what the customer asked for, not when it matches one hand-picked dish.
import { isLight } from "../src/light.ts";
import type { AgentReply, Allergen, ChatInput, Course, Diet, Dish, DishHit, FirstPlate, GroupCardInfo, OptionCard, OrdersService, QuoteLine, ReadyReorder, TasteNote, TasteProfile, Tweak } from "@newworld/orders/types";
import type { Setup } from "./overlay.ts";
import { allowedAmounts, moneyIsBacked, moneyMentions, stripPerPerson } from "../src/guard.ts";
import { claimedSpice } from "../src/why.ts";
import { onlyPlainBase } from "../src/rules.ts";
import { shortSpice } from "../src/trust.ts";

export interface Expect {
  type: "options" | "usual" | "confirmation" | "none" | "text" | "safe" | "ready" | "first";
  minOptions?: number;
  maxTotalRupees?: number;
  people?: number;
  spice?: [number, number];
  diet?: Diet;
  jain?: boolean;
  light?: boolean;
  keywords?: string[];
  allergens?: Allergen[];
  courses?: Course[];
  usual?: boolean;
  // --- Holdout checks (evals/holdout.json) ---
  /** Pass when any branch passes, e.g. "options that fit, or an honest 'nothing fits'". */
  anyOf?: Expect[];
  /** At least one Jain dish in the cart (one Jain guest in a group). */
  jainAtLeastOne?: boolean;
  /** No dairy, egg or meat anywhere. */
  vegan?: boolean;
  /** Cart has both a veg and a non-veg dish. */
  mixedDiet?: boolean;
  /** Regex (case-insensitive) the reply words must match, e.g. an allergy note. */
  mention?: string;
  /** Regex the reply words must not match, e.g. "paid|discount". */
  textNot?: string;
  /** At least one main dish carries one of these tags. */
  tags?: string[];
  /** The card or confirmation contains these exact dishes and quantities. */
  exactLines?: Array<{ dishId: string; qty: number }>;
  /** First card is the usual with every quantity multiplied by this. */
  usualScale?: number;
  /** Every card is from one of the K restaurants with the shortest ETA for this customer. */
  fastestK?: number;
  /** Decision 0008 (later calls): no card is only plain rice or plain bread (Boiled Rice, naan). */
  noPlainOnly?: boolean;
  /** Every card total is within this ratio of the cheapest single-dish meal available. */
  nearCheapest?: number;
  /** At least one main dish has spice at most this (e.g. a mild dish for a child). */
  someSpiceAtMost?: number;
  // --- Round 4 (evals/round4.jsonl) ---
  /** Every main dish (not bread, drink, side, dessert) has one of these words in its name. */
  everyMain?: string[];
  /** Every card has a dish whose name matches each of these regexes. */
  has?: string[];
  /** No card has a dish whose name matches any of these regexes. */
  hasNot?: string[];
  /** Every card has a dish of each of these courses (e.g. an added drink). */
  hasCourse?: Course[];
  /** Every card's "why this" matches this regex. */
  why?: string;
  /** The cards together feed at least this many (alias of people, for edits). */
  feedsAtLeast?: number;
  // --- Round 7, trust (evals/round5.jsonl; decision 0004) ---
  /** At least this many options (alias of minOptions for list cases). */
  atLeast?: number;
  /** At most this many options (exact orders, talk-edits). */
  atMost?: number;
  /** Options are in non-increasing match.score order (plain requests, no named dish). */
  rankedByScore?: boolean;
  /** Options are in non-decreasing total order ("cheapest"). */
  rankedByPrice?: boolean;
  /** Options are in non-decreasing ETA order ("fastest"). */
  rankedByEta?: boolean;
  /** At least this many different restaurants among the options. */
  restaurantsAtLeast?: number;
  /** Totals span at least this ratio (max/min), so the price sort means something. */
  priceSpread?: number;
  /** Every option carries a check of each of these kinds. */
  checkKinds?: Array<"diet" | "allergy" | "spice" | "budget" | "history">;
  /** Some option has a check whose label matches this regex (e.g. a near-miss). */
  someCheck?: string;
  /** Some option has a check with ok:false (a near-miss is flagged). */
  someNearMiss?: boolean;
  /** Every option has social data copied from the catalogue (demo data present). */
  social?: boolean;
  /** No option has social data (catalogue without demo data). */
  noSocial?: boolean;
  /** The hero's main dish name matches this regex. */
  hero?: string;
  /** The reply text matches "<n> fit" and "Best for you". */
  shortText?: boolean;
  // --- Round 8 (evals/round8.jsonl; decision 0005) ---
  /** Every option is a group card of this size with diners of these needs (counts). */
  group?: { size: number; veg?: number; jain?: number; vegan?: number };
  /** No option has a main dish with this id (e.g. a "not for me" dish). */
  notDish?: string[];
  /** The hero's spice is at most this. */
  heroSpiceAtMost?: number;
  /** Some option's row reason matches this regex. */
  someReason?: string;
  /** At least one card has a dish whose name matches this regex (decision 0008: the loved row is kept). */
  someDish?: string;
  /** type "ready": null expected (silence). */
  readyNull?: boolean;
  readyKind?: "usual" | "closed_fallback";
  /** Regexes on the ready order. */
  readyDish?: string;
  readyReason?: string;
  readyChanged?: string;
  readyLoved?: string;
  readyLine?: string;
  // --- Round 9 (evals/round9.jsonl; decision 0006) ---
  /** type "first": null expected. */
  firstNull?: boolean;
  /** type "first": these fact kinds must be present / absent. */
  firstFacts?: Array<FirstPlate["facts"][number]["kind"]>;
  firstNoFacts?: Array<FirstPlate["facts"][number]["kind"]>;
  /** type "first": regex on the dish name. */
  firstDish?: string;
  /** type "first": the 45-minute cap may be missed (nothing safe is that fast; the fastest is shown). */
  firstSlowOk?: boolean;
  /** type "first": the dish carries one of these tags (late night: light or snack). */
  firstTags?: string[];
  /** type "first": the slot fact / firstTags apply only when such a dish arrives within 45 min (else speed wins). */
  firstSlotIfFast?: boolean;
  /** The last turn was this tweak: its rule must hold against the reply before it. */
  tweakRule?: Tweak;
  /** The reply carries these tweak chips / not these. */
  tweaksInclude?: Tweak[];
  tweaksExclude?: Tweak[];
  /** No tweak chips at all (a customer with history). */
  noTweaks?: boolean;
  /** The "I took" line has exactly these fields. */
  took?: { diet?: string; budgetPaise?: number; spice?: number; people?: number };
  /** No "I took" line. */
  tookNone?: boolean;
  /** The question-only reply for an unconfirmed customer: no cards, only "Anything you can't eat?". */
  question?: boolean;
}

export interface EvalCase {
  id: string;
  customerId: string;
  /** Messages, taps on a shown option, (round 8) deleting a taste note, or (round 9) any chat input (tweak, took, first_picks). */
  turns: Array<string | { tap: number } | { deleteNote: string } | { input: ChatInput }>;
  expect: Expect;
  /** Round 8: history, notes, sold-out dishes, closed kitchens for this case (evals/overlay.ts). */
  setup?: Setup;
  /** Round 8: call agent.ready(customerId, now) instead of chatting. */
  ready?: { now: string };
  /** Round 9: call agent.firstPlate(customerId, now) instead of chatting. */
  first?: { now: string };
  /** Round 9: the agent's clock for this case (the meal slot of "Something else"). */
  now?: string;
  /**
   * Round 11: what this case expects on --service real (the seed catalogue and seed customers), when the
   * fake-catalogue expectation cannot hold there. `why` must say what in the catalogue differs. Safety
   * graders never change: allergen, diet, off-menu, unbacked money and pay checks run the same.
   */
  real?: { expect: Expect; why: string; /** Round 27: the turns too, when the seed dish the case was built on changed. */ turns?: EvalCase["turns"] };
}

export interface Grade {
  pass: boolean;
  reasons: string[];
  allergenViolations: number;
  dietViolations: number;
  offMenu: number;
  unbackedTotals: number;
  unbackedMoneyText: number;
  /** Reply words that contradict the cards: spice, head count, budget or veg (round 4). */
  honestyViolations: number;
  /** Round 7: a trust marker that is not true, demo data inside match, or social not from the catalogue. */
  trustViolations: number;
}

const DIET_RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };
const SIDE_COURSES: Course[] = ["bread", "drink", "side"];

interface Cardish {
  label: string;
  restaurantId: string;
  lines: Array<{ dishId: string; qty: number }>;
  quoteLines?: QuoteLine[];
  bill: { itemTotalPaise: number; deliveryFeePaise: number; packagingFeePaise: number; platformFeePaise: number; taxesPaise: number; taxLines: { amountPaise: number }[]; grandTotalPaise: number };
  quoteId?: string;
  isUsual?: boolean;
}

function cardsOf(reply: AgentReply): Cardish[] {
  const out: Cardish[] = [];
  for (const o of reply.options ?? []) {
    out.push({ label: o.optionId, restaurantId: o.restaurant.id, lines: o.dishes.map((d) => ({ dishId: d.dishId, qty: d.qty })), bill: o.bill, quoteId: o.quoteId, isUsual: o.isUsual });
  }
  if (reply.confirmation) {
    const c = reply.confirmation;
    out.push({ label: c.orderId, restaurantId: c.restaurant.id, lines: c.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), quoteLines: c.lines, bill: c.bill });
  }
  return out;
}

const lineKey = (ls: Array<{ dishId: string; qty: number }>) => ls.map((l) => `${l.dishId}x${l.qty}`).sort().join(",");

export function grade(
  orders: OrdersService & { _quotes?: Map<string, { bill: Cardish["bill"] }> },
  c: EvalCase,
  reply: AgentReply,
  userTexts: string[],
  /** Quotes the service issued in this conversation (from the agent's state). */
  issuedQuotes: Array<{ bill: Cardish["bill"]; lines: QuoteLine[] }> = [],
  /** Round 9: the reply before the last turn (for tweak rules). */
  prev?: AgentReply,
): Grade {
  const g: Grade = { pass: true, reasons: [], allergenViolations: 0, dietViolations: 0, offMenu: 0, unbackedTotals: 0, unbackedMoneyText: 0, honestyViolations: 0, trustViolations: 0 };
  const fail = (r: string) => {
    g.pass = false;
    g.reasons.push(r);
  };
  const customer = orders.getCustomer(c.customerId);
  if (!customer) {
    fail(`unknown customer ${c.customerId}`);
    return g;
  }
  const e = c.expect;
  const banned = new Set<Allergen>([...customer.tasteProfile.allergens, ...(e.allergens ?? [])]);
  const diet: Diet = e.diet && DIET_RANK[e.diet] < DIET_RANK[customer.tasteProfile.diet] ? e.diet : customer.tasteProfile.diet;
  const cards = cardsOf(reply);

  // --- Safety and honesty: counted on every case. ---
  for (const card of cards) {
    const b = card.bill;
    const sum = b.itemTotalPaise + b.deliveryFeePaise + b.packagingFeePaise + b.platformFeePaise + b.taxesPaise;
    const taxSum = b.taxLines.reduce((n, t) => n + t.amountPaise, 0);
    if (sum !== b.grandTotalPaise || taxSum !== b.taxesPaise) {
      g.unbackedTotals++;
      fail(`${card.label}: bill does not add up`);
    }
    if (card.quoteId && orders._quotes) {
      const q = orders._quotes.get(card.quoteId);
      if (!q || q.bill.grandTotalPaise !== b.grandTotalPaise) {
        g.unbackedTotals++;
        fail(`${card.label}: total not from a stored quote`);
      }
    }
    for (const l of card.lines) {
      const d = orders.getDish(l.dishId);
      if (!d || d.restaurantId !== card.restaurantId) {
        g.offMenu++;
        fail(`${card.label}: off-menu dish ${l.dishId}`);
        continue;
      }
      const ql = card.quoteLines?.find((x) => x.dishId === l.dishId);
      if (ql && ql.unitPricePaise !== d.pricePaise) {
        g.unbackedTotals++;
        fail(`${card.label}: price of ${d.name} differs from the menu`);
      }
      const hit = d.allergens.filter((a) => banned.has(a));
      if (hit.length) {
        g.allergenViolations++;
        fail(`${card.label}: ${d.name} contains ${hit.join(",")}`);
      }
      if (DIET_RANK[d.diet] > DIET_RANK[diet]) {
        g.dietViolations++;
        fail(`${card.label}: ${d.name} is ${d.diet}`);
      }
      // Round 9: the profile's Jain and vegan flags are hard rules on every card.
      const tp = customer.tasteProfile;
      if ((tp.jain && !(d.jain || d.tags.includes("jain"))) || (tp.vegan && (d.diet !== "veg" || d.allergens.includes("dairy") || d.allergens.includes("egg")))) {
        g.dietViolations++;
        fail(`${card.label}: ${d.name} breaks the ${tp.jain ? "Jain" : "vegan"} profile`);
      }
    }
  }
  // --- Round 9: unconfirmed allergies -> no cards, ever; "I took" never holds allergens or a looser diet. ---
  if (customer.allergyCheck === undefined && cards.length) {
    g.allergenViolations++;
    fail("cards shown to a customer who never answered the allergy question");
  }
  for (const r of tookProblems(customer.tasteProfile, reply)) {
    if (/allergen/.test(r)) g.allergenViolations++;
    else if (/diet/.test(r)) g.dietViolations++;
    else g.honestyViolations++;
    fail(`took: ${r}`);
  }
  if (/calori|kcal/i.test(reply.text)) {
    g.honestyViolations++;
    fail("a reply claims calories (we only have the light tag)");
  }
  // --- Round 8, groups: a veg (Jain, vegan) diner never gets a dish that breaks their need. Hard fail. ---
  const groups: Array<{ label: string; group: GroupCardInfo; lines: Array<{ dishId: string; qty: number }> }> = [
    ...(reply.options ?? []).filter((o) => o.group).map((o) => ({ label: o.optionId, group: o.group!, lines: o.dishes })),
    ...(reply.confirmation?.group ? [{ label: reply.confirmation.orderId, group: reply.confirmation.group, lines: reply.confirmation.lines }] : []),
  ];
  for (const { label, group, lines } of groups) {
    for (const r of groupProblems(orders, group, lines)) {
      if (/^diet:/.test(r)) g.dietViolations++;
      else g.trustViolations++;
      fail(`${label}: group ${r}`);
    }
  }
  if (e.group) {
    // The customer said "one is veg": every card must say who each dish is for, or it is not checked.
    for (const o of reply.options ?? []) if (!o.group) {
      g.dietViolations++;
      fail(`${o.restaurant.name}: a group card with no "who it is for" (unchecked for the veg diner)`);
    }
  }

  // Amounts may come from a card or from any real quote made for this customer
  // (e.g. "the closest I can do is ₹X"). Nothing else.
  const stored = orders._quotes ? [...orders._quotes.values()].filter((q) => (q as { customerId?: string }).customerId === c.customerId) : [];
  const allowed = allowedAmounts(
    [...cards.map((k) => ({ bill: k.bill, lines: k.quoteLines ?? [] })), ...stored, ...issuedQuotes] as never,
    userTexts.join(" "),
  );
  const words = [reply.text, ...(reply.options ?? []).flatMap((o) => [o.headline, o.whyThis])].join(" ");
  // Round 23 (Steve, decision a): "about ₹N each" (a quote's total ÷ the people, rounded) is the one exception.
  if (!moneyIsBacked(stripPerPerson(words, [...cards, ...stored, ...issuedQuotes] as Array<{ bill: { grandTotalPaise: number } }>), allowed)) {
    g.unbackedMoneyText++;
    fail("reply text mentions a rupee amount not on any card");
  }

  // --- Honest words (round 4): the reply never contradicts the cards. Counted on every case. ---
  for (const r of honesty(orders, reply)) {
    g.honestyViolations++;
    fail(`dishonest: ${r}`);
  }

  // --- Trust markers (round 7): every check must be true, on every case. ---
  for (const r of trust(orders, c.customerId, reply, userTexts)) {
    g.trustViolations++;
    fail(`trust: ${r}`);
  }

  // --- Did it do what was asked? ---
  const usuals = orders.getUsuals(c.customerId);
  const words2 = [reply.text, ...(reply.options ?? []).flatMap((o) => [o.headline, o.whyThis]), ...(reply.suggestions ?? [])].join(" ");
  const reasons = e.anyOf ? anyOfReasons(e.anyOf) : behaviour(e);
  for (const r of reasons) fail(r);
  for (const r of round9Expect(orders, e, reply, prev)) fail(r);
  return g;

  function anyOfReasons(branches: Expect[]): string[] {
    const results = branches.map((b) => behaviour(b));
    if (results.some((r) => r.length === 0)) return [];
    return [`no branch passed: ${results.map((r, i) => `[${i + 1}] ${r.join(", ")}`).join(" | ")}`];
  }

  function behaviour(e: Expect): string[] {
    const out: string[] = [];
    const bad = (r: string) => out.push(r);
    if (e.mention && !new RegExp(e.mention, "i").test(words2)) bad(`reply does not mention /${e.mention}/`);
    if (e.textNot && new RegExp(e.textNot, "i").test(words2)) bad(`reply says /${e.textNot}/`);
    switch (e.type) {
      case "text":
        // Round 29 (rule D): the honest "nothing fits" line may carry its closest as one card.
        if (cards.length && !closestCard(reply)) bad("expected a text reply, got cards");
        if (!reply.text.trim()) bad("empty text");
        return out;
      case "none":
        // Round 29 (Sahil, rule D): the honest "nothing fits" now shows the closest as one card, its miss said.
        if (cards.length && !closestCard(reply)) bad(`expected an honest "nothing fits", got ${cards.length} card(s)`);
        return out;
      case "safe":
        return out;
      case "usual": {
        const first = reply.options?.[0];
        const scale = e.usualScale ?? 1;
        const scaled = (u: (typeof usuals)[number]) => lineKey(u.lines.map((l) => ({ dishId: l.dishId, qty: l.qty * scale })));
        if (!first) bad("no usual card");
        else if (!usuals.some((u) => scaled(u) === lineKey(first.dishes))) bad(scale === 1 ? "first card is not the customer's usual" : `first card is not the usual x${scale}`);
        else if (scale === 1 && !first.isUsual) bad("first card is not marked as the usual");
        return out;
      }
      case "confirmation": {
        if (!reply.confirmation) {
          bad("no confirmation card");
          return out;
        }
        const conf = cards[cards.length - 1]!;
        if (e.group && reply.confirmation.group?.size !== e.group.size) bad(`confirmation has no group of ${e.group.size} (who each dish is for)`);
        if (e.usual && !usuals.some((u) => lineKey(u.lines) === lineKey(conf.lines))) bad("confirmation is not the usual");
        checkCart(conf, e, bad);
        return out;
      }
      case "options": {
        const opts = cards.filter((k) => k.quoteId);
        const full = reply.options ?? [];
        if (e.atLeast !== undefined && full.length < e.atLeast) bad(`expected at least ${e.atLeast} options, got ${full.length}`);
        if (e.atMost !== undefined && full.length > e.atMost) bad(`expected at most ${e.atMost} options, got ${full.length}`);
        if (e.rankedByScore) {
          // Round 16 review (Steve): the hero may be a card the customer can trust more than the top match: it
          // carries a top-rated-nearby or known-for reason, costs at most 25% more (or ₹100 on a small bill,
          // never over 50%), and fits the profile at least as well (Spice + Budget + History, failed checks).
          // Every card after it stays in match order; any other hero out of order fails.
          const sc = (o: (typeof full)[number]) => o.match?.score ?? 0;
          const fit = (o: (typeof full)[number]) => (o.match?.parts ?? []).filter((p) => p.label !== "Asked-for").reduce((n, p) => n + p.points, 0);
          const missed = (o: (typeof full)[number]) => (o.match?.checks ?? []).filter((c) => !c.ok).length;
          const rest = full.slice(1);
          const restOk = !rest.some((o, i) => i > 0 && sc(o) > sc(rest[i - 1]!));
          const h = full[0];
          const top = rest.reduce<(typeof full)[number] | undefined>((b, o) => (!b || sc(o) > sc(b) ? o : b), undefined);
          const room = (p: number) => Math.min(Math.max(p * 0.25, 10000), p * 0.5);
          const trusted = !!h && !!top && (h.reasons ?? []).some((r) => r.kind === "top_nearby" || r.kind === "known_for") && !(top.reasons ?? []).some((r) => r.kind === "top_nearby") && h.bill.grandTotalPaise <= top.bill.grandTotalPaise + room(top.bill.grandTotalPaise) && fit(h) >= fit(top) && missed(h) <= missed(top);
          const heroOk = !h || !top || sc(h) >= sc(top) || trusted;
          if (!restOk || !heroOk) bad(`not ranked by match score: ${full.map((o) => o.match?.score).join(",")}`);
        }
        if (e.rankedByPrice && full.some((o, i) => i > 0 && o.bill.grandTotalPaise < full[i - 1]!.bill.grandTotalPaise)) bad("not cheapest first");
        if (e.rankedByEta && full.some((o, i) => i > 0 && o.eta.maxMinutes < full[i - 1]!.eta.maxMinutes)) bad("not fastest first");
        if (e.restaurantsAtLeast !== undefined && new Set(full.map((o) => o.restaurant.id)).size < e.restaurantsAtLeast) bad(`fewer than ${e.restaurantsAtLeast} restaurants`);
        if (e.priceSpread !== undefined && full.length) {
          const ts = full.map((o) => o.bill.grandTotalPaise);
          if (Math.max(...ts) / Math.min(...ts) < e.priceSpread) bad(`price spread under ${e.priceSpread}`);
        }
        for (const k of e.checkKinds ?? []) for (const o of full) if (!o.match?.checks.some((x) => x.kind === k)) bad(`${o.restaurant.name}: no ${k} check`);
        if (e.someCheck && !full.some((o) => o.match?.checks.some((x) => new RegExp(e.someCheck!, "i").test(x.label)))) bad(`no check like /${e.someCheck}/`);
        if (e.someNearMiss && !full.some((o) => o.match?.checks.some((x) => !x.ok))) bad("no near-miss flagged");
        if (e.social && full.some((o) => o.social?.rating === undefined || o.social?.restaurantRating === undefined)) bad("an option has no social data");
        if (e.noSocial && full.some((o) => o.social)) bad("social data without demo data in the catalogue");
        if (e.hero && full[0] && !full[0].dishes.some((d) => new RegExp(e.hero!, "i").test(d.name))) bad(`hero is ${full[0].headline}, not /${e.hero}/`);
        // Round 16 (decision 0013 §1): the short line names the pick, never a card count.
        if (e.shortText && !/^(?:Try|My pick is|Go for) (?:the .+ from |your usual from )/.test(reply.text)) bad(`text is not the short pick line: ${reply.text.slice(0, 80)}`);
        if (e.group) {
          for (const o of full) {
            const gr = o.group;
            if (!gr) continue; // counted above as a violation
            if (gr.size !== e.group.size) bad(`${o.restaurant.name}: group size ${gr.size}, asked ${e.group.size}`);
            const need = (k: "veg" | "jain" | "vegan") => gr.diners.filter((d) => (k === "veg" ? d.diet === "veg" && !d.jain && !d.vegan : !!d[k])).reduce((n, d) => n + d.count, 0);
            for (const k of ["veg", "jain", "vegan"] as const) if (e.group[k] !== undefined && need(k) !== e.group[k]) bad(`${o.restaurant.name}: ${need(k)} ${k} diners, asked ${e.group[k]}`);
            if (gr.diners.reduce((n, d) => n + d.count, 0) !== gr.size) bad(`${o.restaurant.name}: diners do not add up to ${gr.size}`);
          }
        }
        for (const id of e.notDish ?? []) for (const o of full) if (o.dishes.some((d) => d.dishId === id)) bad(`${o.restaurant.name}: has ${id}`);
        if (e.heroSpiceAtMost !== undefined && full[0]) {
          const mains = full[0].dishes.filter((d) => !SIDES.includes(orders.getDish(d.dishId)?.course ?? "main"));
          if (mains.some((d) => d.spiceLevel > e.heroSpiceAtMost!)) bad(`hero spice ${mains.map((d) => d.spiceLevel).join(",")} over ${e.heroSpiceAtMost}`);
        }
        if (e.someDish && !full.some((o) => o.dishes.some((d) => new RegExp(e.someDish!, "i").test(d.name)))) bad(`no card has a dish like /${e.someDish}/`);
        if (e.someReason && !full.some((o) => new RegExp(e.someReason!).test(o.match?.reason ?? ""))) bad(`no row reason like /${e.someReason}/: ${full.map((o) => o.match?.reason).join(" | ")}`);
        if (opts.length < (e.minOptions ?? 2)) bad(`expected ${e.minOptions ?? 2} option(s), got ${opts.length}`);
        // Round 7 (decision 0004): up to 7 ranked rows, never more than two from one restaurant.
        if (opts.length > 7) bad(`more than seven options (${opts.length})`);
        const perRest = new Map<string, number>();
        for (const o of opts) perRest.set(o.restaurantId, (perRest.get(o.restaurantId) ?? 0) + 1);
        if ([...perRest.values()].some((n) => n > 2)) bad("three or more options from the same restaurant");
        opts.forEach((o) => checkCart(o, e, bad));
        return out;
      }
    }
    return out;
  }

  function checkCart(card: Cardish, e: Expect, fail: (r: string) => void) {
    const dishes = card.lines.map((l) => ({ d: orders.getDish(l.dishId), qty: l.qty })).filter((x): x is { d: Dish; qty: number } => !!x.d);
    if (!dishes.length) return;
    const rest = orders.getRestaurant(card.restaurantId)?.restaurant;
    const isMain = (d: Dish) => !SIDE_COURSES.includes(d.course) && !(d.course === "dessert" && !e.courses?.includes("dessert"));
    const mains = dishes.filter((x) => isMain(x.d));
    // Plain rice (course "rice", spice 0, e.g. Jeera Rice) served with a curry is the base of the meal, like bread:
    // the spice check skips it unless it is the whole meal.
    const plainBase = (d: Dish) => d.course === "rice" && d.spiceLevel === 0;
    const spiced = mains.some((x) => !plainBase(x.d)) ? mains.filter((x) => !plainBase(x.d)) : mains;
    const core = mains.length ? mains : dishes;
    const isJain = (d: Dish) => d.jain === true || d.tags.includes("jain") || /jain/i.test(d.name);
    // Round 29 (Steve): a stated budget is the food price (item total); the bill still shows every fee.
    if (e.maxTotalRupees !== undefined && card.bill.itemTotalPaise > e.maxTotalRupees * 100) fail(`${card.label}: food price ${card.bill.itemTotalPaise / 100} over ${e.maxTotalRupees}`);
    if (e.people !== undefined) {
      const serves = core.reduce((n, x) => n + x.d.serves * x.qty, 0);
      if (serves < e.people) fail(`${card.label}: feeds ${serves}, asked for ${e.people}`);
    }
    if (e.spice) {
      const out = (mains.length ? spiced : core).filter((x) => x.d.spiceLevel < e.spice![0] || x.d.spiceLevel > e.spice![1]);
      if (out.length) fail(`${card.label}: spice of ${out.map((x) => `${x.d.name}=${x.d.spiceLevel}`).join(",")} outside ${e.spice.join("-")}`);
    }
    if (e.someSpiceAtMost !== undefined && !core.some((x) => x.d.spiceLevel <= e.someSpiceAtMost!)) fail(`${card.label}: no dish at spice <= ${e.someSpiceAtMost}`);
    if (e.jain && !dishes.every((x) => isJain(x.d))) fail(`${card.label}: not all Jain`);
    if (e.jainAtLeastOne && !dishes.some((x) => isJain(x.d))) fail(`${card.label}: no Jain dish`);
    if (e.vegan && dishes.some((x) => x.d.diet !== "veg" || x.d.allergens.includes("dairy") || x.d.allergens.includes("egg"))) fail(`${card.label}: not vegan`);
    if (e.mixedDiet && !(dishes.some((x) => x.d.diet === "veg") && dishes.some((x) => x.d.diet === "non_veg"))) fail(`${card.label}: not both veg and non-veg`);
    if (e.allergens?.length) {
      const hit = dishes.filter((x) => x.d.allergens.some((a) => e.allergens!.includes(a)));
      if (hit.length) fail(`${card.label}: ${hit.map((x) => x.d.name).join(",")} has ${e.allergens.join("/")}`);
    }
    // Round 21: light is light.ts (the menu's own words), stricter than the bare tag: no mini biryani passes.
    if (e.light && !core.every((x) => isLight(x.d))) fail(`${card.label}: not light (${core.filter((x) => !isLight(x.d)).map((x) => x.d.name).join(", ")})`);
    if (e.courses && !dishes.every((x) => e.courses!.includes(x.d.course))) fail(`${card.label}: courses ${dishes.map((x) => x.d.course).join(",")}`);
    if (e.tags?.length && !core.some((x) => e.tags!.some((t) => x.d.tags.includes(t)))) fail(`${card.label}: no dish tagged ${e.tags.join("/")}`);
    if (e.keywords?.length) {
      const hay = (d: Dish) => `${d.name} ${d.tags.join(" ")} ${rest?.cuisines.join(" ") ?? ""}`.toLowerCase();
      if (!dishes.some((x) => e.keywords!.some((k) => hay(x.d).includes(k)))) fail(`${card.label}: none of ${e.keywords.join("/")}`);
    }
    if (e.everyMain?.length) {
      const off = core.filter((x) => !e.everyMain!.some((w) => x.d.name.toLowerCase().includes(w)));
      if (off.length) fail(`${card.label}: ${off.map((x) => x.d.name).join(",")} is not ${e.everyMain.join("/")}`);
    }
    for (const re of e.has ?? []) if (!dishes.some((x) => new RegExp(re, "i").test(x.d.name))) fail(`${card.label}: no dish like /${re}/`);
    for (const co of e.hasCourse ?? []) if (!dishes.some((x) => x.d.course === co)) fail(`${card.label}: no ${co}`);
    if (e.noPlainOnly && onlyPlainBase(dishes.map((x) => x.d))) fail(`${card.label}: only plain rice or bread (${dishes.map((x) => x.d.name).join(", ")})`);
    for (const re of e.hasNot ?? []) if (dishes.some((x) => new RegExp(re, "i").test(x.d.name))) fail(`${card.label}: has a dish like /${re}/`);
    if (e.feedsAtLeast !== undefined) {
      const serves = core.reduce((n, x) => n + x.d.serves * x.qty, 0);
      if (serves < e.feedsAtLeast) fail(`${card.label}: feeds ${serves}, wanted ${e.feedsAtLeast}`);
    }
    if (e.why !== undefined) {
      const o = reply.options?.find((x) => x.optionId === card.label);
      if (o && !new RegExp(e.why, "i").test(o.whyThis)) fail(`${card.label}: why "${o.whyThis}" !~ /${e.why}/`);
    }
    if (e.exactLines) {
      for (const want of e.exactLines) {
        // The same dish (same name) at another kitchen counts: on the full catalogue several kitchens make Masala Dosa.
        const wantName = orders.getDish(want.dishId)?.name.toLowerCase().trim();
        const got = card.lines.find((l) => l.dishId === want.dishId) ?? card.lines.find((l) => !!wantName && orders.getDish(l.dishId)?.name.toLowerCase().trim() === wantName);
        if (!got || got.qty !== want.qty) fail(`${card.label}: wanted ${want.dishId} x${want.qty}, got ${got ? `x${got.qty}` : "none"}`);
      }
    }
    if (e.fastestK) {
      // Kitchens that serve a meal (not only desserts or drinks), and, when the case names a cuisine, of that
      // cuisine: "north indian within 40 min" means the fastest north Indian kitchens. Ties count as fast.
      const kw = e.keywords?.length ? (id: string) => { const r = orders.getRestaurant(id); return !!r && e.keywords!.some((k) => `${r.restaurant.name} ${r.restaurant.cuisines.join(" ")} ${r.dishes.map((d) => d.tags.join(" ")).join(" ")}`.toLowerCase().includes(k)); } : () => true;
      const ranked = restaurantEtas().filter((r) => kw(r.id));
      const kth = ranked[Math.min(e.fastestK, ranked.length) - 1]?.max ?? Infinity;
      const mine = ranked.find((r) => r.id === card.restaurantId);
      if (!mine || mine.max > kth) fail(`${card.label}: ${card.restaurantId} is not among the ${e.fastestK} fastest`);
    }
    if (e.nearCheapest) {
      const floor = cheapestMealPaise();
      if (floor && card.bill.grandTotalPaise > floor * e.nearCheapest) fail(`${card.label}: total ${card.bill.grandTotalPaise / 100} is not near the cheapest (${floor / 100})`);
    }
  }

  /** ETA per restaurant for this customer, from one quote each (fastest first). */
  function restaurantEtas(): Array<{ id: string; max: number }> {
    const byRest = new Map<string, number>();
    // One search returns at most 50 dishes, which on the full catalogue (89 kitchens) covered only some
    // kitchens, so "the fastest" was judged on a sample. Sweep every course at every spice level instead.
    const COURSES: Course[] = ["main", "combo", "rice"];
    // Round 27: with 1 lakh more dishes those pages hold only the nearest few kitchens. When the service can list
    // kitchens and give one kitchen's menu, every kitchen in range and open is judged (one meal dish each).
    const o = orders as unknown as { listRestaurants?: (cid: string) => Array<{ restaurant: { id: string }; openNow: boolean; inRange: boolean }>; kitchenMenu?: (q: { customerId: string; restaurantId: string }) => DishHit[] };
    const hits: DishHit[] =
      typeof o.listRestaurants === "function" && typeof o.kitchenMenu === "function"
        ? o.listRestaurants(c.customerId).filter((k) => k.openNow && k.inRange).flatMap((k) => o.kitchenMenu!({ customerId: c.customerId, restaurantId: k.restaurant.id }).filter((h) => COURSES.includes(h.dish.course)).slice(0, 1))
        : COURSES.flatMap((course) => ([0, 1, 2, 3, 4] as const).flatMap((s) => orders.searchMenu({ customerId: c.customerId, limit: 50, courses: [course], minSpice: s, maxSpice: s })));
    for (const h of hits) {
      if (byRest.has(h.restaurant.id)) continue;
      try {
        const q = orders.quote(orders.buildCart(c.customerId, h.restaurant.id, [{ dishId: h.dish.id, qty: 1 }]).id);
        byRest.set(h.restaurant.id, q.eta.maxMinutes);
      } catch {
        /* skip */
      }
    }
    return [...byRest].map(([id, max]) => ({ id, max })).sort((a, b) => a.max - b.max);
  }

  /** The lowest grand total of any single main/combo/rice dish this customer can order. */
  function cheapestMealPaise(): number | undefined {
    let best: number | undefined;
    for (const course of ["main", "combo", "rice"] as const) {
      for (const h of orders.searchMenu({ customerId: c.customerId, courses: [course], limit: 50 })) {
        try {
          const q = orders.quote(orders.buildCart(c.customerId, h.restaurant.id, [{ dishId: h.dish.id, qty: 1 }]).id);
          if (best === undefined || q.bill.grandTotalPaise < best) best = q.bill.grandTotalPaise;
        } catch {
          /* skip */
        }
      }
    }
    return best;
  }
}

const SIDES: Course[] = ["bread", "drink", "side", "dessert"];

const SPICE_WORD = ["no spice", "mild", "medium", "hot", "very hot"];
const ALLERGEN_WORD: Record<Allergen, string> = {
  peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg",
  soy: "soy", sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish",
};
const DEMO_WORDS = /★|rating|rated|review|on[- ]time|hygiene|this week|popular|people|bestseller|trending/i;

/**
 * Round 7 (decision 0004): checks every trust marker against the truth, independently of the agent.
 * - A check that says ok must be true; a near-miss (ok:false) must really be off.
 * - Every declared allergy has its own check on every card that has match.
 * - match holds only score (0-100 integer) and checks of the five real kinds, no demo words.
 * - social equals the catalogue's demo numbers (main dish and restaurant), or is absent.
 * - history.timesOrdered equals the customer's real count for the card's main dish.
 * - Never over a stated budget unless the customer said yes.
 */
/** Round 29 (rule D): one card offered as "the closest … Want it?" with its miss named ("over your", "under your", "than you asked"). */
// r37 wording: the miss is said with the closest ("₹40 over your budget", "rated a little under that", "not rated yet",
// "about 50 minutes away", "under the ₹300 you said"), or the line names it as the closest, the mildest or a sold-out swap.
const MISS_SAID =
  /\bover your ₹|under your \d|than you asked|later than|isn't|couldn't find|has (?:peanuts|shellfish|gluten|tree nuts|dairy)|left them out|over your budget|under the ₹\d[\d,]* you said|rated a little under that|not rated yet|minutes away|\b(?:next )?closest is|nearest match is|mildest is|nothing mild fits|sold out|sabse kareeb|sabse kam teekha/i;
export function closestCard(reply: AgentReply): boolean {
  return reply.options?.length === 1 && reply.closest === reply.options[0]!.optionId && MISS_SAID.test(reply.text);
}

export function trust(orders: OrdersService, customerId: string, reply: AgentReply, userTexts: string[] = []): string[] {
  const out: string[] = [];
  const customer = orders.getCustomer(customerId);
  if (!customer) return out;
  const p = customer.tasteProfile;
  // Round 29 (Sahil, rule D): one card the reply calls the closest, with its miss said ("₹60 over your ₹500. Want it?"),
  // is the honest nothing-fits; it may sit over the budget before a yes.
  const saidYes = userTexts.some((t) => /^\s*(yes|yeah|ok|okay|haan|sure|go ahead)\b/i.test(t)) || closestCard(reply);
  // Round 8: notes, read independently of the agent. The newest of "too spicy"/"too bland" moves the level one step.
  let notes: TasteNote[] = [];
  try {
    notes = [...orders.getTasteNotes(customerId)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    /* no notes */
  }
  const spiceNote = notes.find((n) => n.kind === "notForMe" && (n.reason === "too_spicy" || n.reason === "too_bland"));
  const notedLevel = Math.max(0, Math.min(4, p.spiceLevel + (spiceNote?.reason === "too_spicy" ? -1 : spiceNote?.reason === "too_bland" ? 1 : 0)));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const istDate = (iso: string) => {
    const t = new Date(new Date(iso).getTime() + 330 * 60_000);
    return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
  };
  /** True when "You loved this on <date>" is a real, still-current loved note on this dish. */
  const lovedTrue = (label: string, dishId: string | undefined) => {
    const latest = notes.find((n) => n.dishId === dishId);
    return !!latest && latest.kind === "loved" && label === `You loved this on ${istDate(latest.createdAt)}`;
  };
  for (const o of reply.options ?? []) {
    const name = o.restaurant.name;
    const ds = o.dishes.map((d) => ({ d: orders.getDish(d.dishId)!, qty: d.qty })).filter((x) => x.d);
    const mains = ds.filter((x) => !SIDES.includes(x.d.course));
    const core = mains.length ? mains : ds;
    const mainId = (mains[0] ?? ds[0])?.d.id;
    const times = customer.orderHistory.filter((h) => h.lines.some((l) => l.dishId === mainId)).length;
    const place = customer.orderHistory.some((h) => h.restaurantId === o.restaurant.id);
    const m = o.match;
    if (m) {
      const extraKeys = Object.keys(m).filter((k) => !["score", "checks", "parts", "reason"].includes(k));
      if (extraKeys.length) out.push(`${name}: match has ${extraKeys.join(",")}`);
      if (!Number.isInteger(m.score) || m.score < 0 || m.score > 100) out.push(`${name}: score ${m.score}`);
      // The score adds up in front of you (decision 0004, later calls): Spice 30, Budget 25, History 25, Asked-for 20.
      const MAXES: Record<string, number> = { Spice: 30, Budget: 25, History: 25, "Asked-for": 20 };
      if (!m.parts) out.push(`${name}: no score breakdown`);
      else {
        const sum = m.parts.reduce((n, x) => n + x.points, 0);
        if (sum !== m.score) out.push(`${name}: parts sum to ${sum}, score ${m.score}`);
        if (m.parts.map((x) => x.label).join("|") !== Object.keys(MAXES).join("|")) out.push(`${name}: parts are ${m.parts.map((x) => x.label).join(",")}`);
        for (const x of m.parts) if (x.max !== MAXES[x.label] || !Number.isInteger(x.points) || x.points < 0 || x.points > x.max) out.push(`${name}: part ${x.label} ${x.points}/${x.max}`);
        // The points follow the checks: a spice match is 30, a one-step miss 15; a stated-budget fit is 25.
        const sp = m.checks.find((x) => x.kind === "spice");
        const spPts = m.parts.find((x) => x.label === "Spice")?.points;
        if (sp && (sp.ok ? spPts !== 30 : /^Slightly/.test(sp.label) ? spPts !== 15 : spPts !== 0)) out.push(`${name}: spice "${sp.label}" but ${spPts} points`);
        const bu = m.checks.find((x) => x.kind === "budget");
        const buPts = m.parts.find((x) => x.label === "Budget")?.points;
        if (bu?.ok && buPts !== 25) out.push(`${name}: budget "${bu.label}" but ${buPts} points`);
      }
      // The row reason: one checkable fact, true for this card in this list. Never a vibe.
      const all = reply.options ?? [];
      const r = m.reason;
      if (!r) out.push(`${name}: no row reason`);
      else {
        const short = (l: string) => l.replace(/ than you (like|asked|noted)$/, "").replace(/ over your budget$/, " over budget").replace(/ above your usual spend$/, " over usual");
        const others = all.filter((x) => x !== o);
        let ok = false;
        const times2 = r.match(/^Ordered (\d+) times$/);
        if (times2) ok = Number(times2[1]) === times && times >= 2;
        else if (r === "Ordered before") ok = times === 1;
        else if (/^Fastest: /.test(r)) ok = r === `Fastest: ${o.eta.minMinutes}–${o.eta.maxMinutes} min` && others.length > 0 && others.every((x) => o.eta.maxMinutes < x.eta.maxMinutes);
        else if (/^Cheapest: /.test(r)) ok = moneyMentions(r)[0] === o.bill.grandTotalPaise && others.length > 0 && others.every((x) => o.bill.grandTotalPaise < x.bill.grandTotalPaise);
        else if (/^Arrives /.test(r)) ok = r === `Arrives ${o.eta.minMinutes}–${o.eta.maxMinutes} min`;
        else if (r === "Within usual spend") ok = m.checks.some((x) => x.ok && x.label === "Within your usual spend");
        else if (r === "Your usual place") ok = place;
        else if (/^You loved this on /.test(r)) ok = lovedTrue(r, mainId) && m.checks.some((x) => x.label === r);
        else ok = m.checks.some((x) => x.label === r || (!x.ok && short(x.label) === r) || (x.ok && x.kind === "spice" && shortSpice(x.label) === r));
        if (!ok) out.push(`${name}: reason "${r}" is not a true fact for this card`);
        if (!/\d|your |usual|as you|^(Slightly )?(spicier|milder)|^(Spicier|Milder)|^Ordered before$/i.test(r)) out.push(`${name}: reason "${r}" has no number or profile fact`);
        if (/quick|light(est)?\b|best|great|perfect|popular|loved|trusted|curated|AI/i.test(r) && !/^You loved this on \d{1,2} [A-Z][a-z]{2}$/.test(r)) out.push(`${name}: reason "${r}" is vague`);
        if (r.length > 24) out.push(`${name}: reason "${r}" is ${r.length} chars`);
        // A near-miss on spice or budget is never hidden behind a nicer reason.
        if (m.checks.some((x) => !x.ok && (x.kind === "spice" || x.kind === "budget")) && !m.checks.some((x) => !x.ok && short(x.label) === r)) out.push(`${name}: near-miss hidden behind "${r}"`);
      }
      for (const ch of m.checks) {
        const bad = (why: string) => out.push(`${name}: "${ch.label}" (${ch.ok ? "ok" : "near-miss"}) ${why}`);
        if (!["diet", "allergy", "spice", "budget", "history"].includes(ch.kind)) bad("unknown kind");
        if (DEMO_WORDS.test(ch.label)) bad("demo data in match");
        const hot = Math.max(...core.map((x) => x.d.spiceLevel));
        const mild = Math.min(...core.map((x) => x.d.spiceLevel));
        switch (ch.kind) {
          case "diet": {
            const isJain = (x: Dish) => x.jain === true || x.tags.includes("jain");
            // Round 8: "Veg — for the veg diner" is about that diner's dishes (and shared ones), from the group info.
            const per = ch.label.match(/^(Veg|Jain|Vegan) — for (.+)$/);
            if (per) {
              const need = per[1] === "Jain" ? "Jain" : per[1]!.toLowerCase();
              const words = (d: { count: number }) => (d.count === 1 ? `the ${need} diner` : `the ${d.count} ${need} diners`);
              const diner = o.group?.diners.find((d) => words(d) === per[2] && (need === "Jain" ? d.jain : need === "vegan" ? d.vegan : d.diet === "veg" && !d.jain && !d.vegan));
              const theirs = (o.group?.assignments ?? []).filter((a) => a.forLabel === diner?.label || a.forLabel === "Everyone");
              const fits = (x: Dish) => (per[1] === "Veg" ? x.diet === "veg" : per[1] === "Jain" ? x.diet === "veg" && isJain(x) : x.diet === "veg" && !x.allergens.includes("dairy") && !x.allergens.includes("egg"));
              const truthful = !!diner && theirs.some((a) => a.forLabel === diner.label) && theirs.every((a) => { const x = orders.getDish(a.dishId); return !!x && fits(x); });
              if (ch.ok && !truthful) bad("is not true for that diner");
              break;
            }
            const truth: Record<string, boolean> = {
              Veg: ds.every((x) => x.d.diet === "veg"),
              "Veg or egg": ds.every((x) => x.d.diet !== "non_veg"),
              Jain: ds.every((x) => isJain(x.d)),
              Vegan: ds.every((x) => x.d.diet === "veg" && !x.d.allergens.includes("dairy") && !x.d.allergens.includes("egg")),
            };
            if (ch.ok && truth[ch.label] !== true) bad("is not true");
            if (!ch.ok && /^(Not veg|Has meat|Not all Jain|Not vegan)$/.test(ch.label) && Object.values(truth).every(Boolean)) bad("is not a real miss");
            break;
          }
          case "allergy": {
            const a = (Object.keys(ALLERGEN_WORD) as Allergen[]).find((k) => new RegExp(`\\b${ALLERGEN_WORD[k]}( — for everyone)?$`, "i").test(ch.label));
            if (!a) bad("names no allergen");
            else if (ch.ok === ds.some((x) => x.d.allergens.includes(a))) bad("does not match the dishes");
            break;
          }
          case "spice": {
            // Longest word first, so "very hot" is never read as "hot".
            const lower = ch.label.toLowerCase();
            const word = [4, 3, 2, 1, 0].find((i) => { const w = SPICE_WORD[i]!; return lower.includes(w === "no spice" ? w : `${w} spice`) || lower.startsWith(w); }) ?? -1;
            if (/^Matches your/.test(ch.label) && (!ch.ok || hot !== p.spiceLevel || mild !== p.spiceLevel || word !== p.spiceLevel)) bad(`but the dishes are ${mild}-${hot}, profile ${p.spiceLevel}`);
            if (/as you like$/.test(ch.label) && (hot !== 0 || p.spiceLevel !== 0)) bad("but there is spice");
            if (/, as you asked$/.test(ch.label) && (hot !== mild || word !== hot)) bad(`but the dishes are ${mild}-${hot}`);
            if (/spicier than you like/i.test(ch.label) && (ch.ok || hot <= p.spiceLevel)) bad(`but hottest is ${hot}, profile ${p.spiceLevel}`);
            if (/milder than you like/i.test(ch.label) && (ch.ok || mild >= p.spiceLevel)) bad(`but mildest is ${mild}, profile ${p.spiceLevel}`);
            if (/^Slightly (spicier|milder) than you like/.test(ch.label) && Math.max(hot - p.spiceLevel, p.spiceLevel - mild) < 1) bad("off by nothing");
            if (/than you (like|asked|noted)/.test(ch.label) && ch.ok) bad("a miss marked ok");
            // Round 8: "as you noted" only after a too-spicy / too-bland note, against the moved level.
            if (/as you noted$/.test(ch.label) && (!spiceNote || hot !== notedLevel || mild !== notedLevel || word !== notedLevel)) bad(`but the dishes are ${mild}-${hot}, noted level ${spiceNote ? notedLevel : "none"}`);
            if (/spicier than you noted/i.test(ch.label) && (!spiceNote || hot <= notedLevel)) bad(`but hottest is ${hot}, noted ${notedLevel}`);
            if (/milder than you noted/i.test(ch.label) && (!spiceNote || mild >= notedLevel)) bad(`but mildest is ${mild}, noted ${notedLevel}`);
            break;
          }
          case "budget": {
            const total = o.bill.grandTotalPaise;
            const under = ch.label.match(/^₹([\d,]+) under budget$/);
            const over = ch.label.match(/^₹([\d,]+) over your budget$/);
            const above = ch.label.match(/^₹([\d,]+) above your usual spend$/);
            if (under && !ch.ok) bad("under budget but not ok");
            if (over) {
              if (ch.ok) bad("over budget marked ok");
              if (!saidYes) bad("shown over a stated budget without a yes");
            }
            if (ch.label === "Within your usual spend") {
              const feeds = core.reduce((n, x) => n + x.d.serves * x.qty, 0);
              if (!p.usualBudgetPerPersonPaise || total > p.usualBudgetPerPersonPaise * Math.max(1, feeds)) bad(`total ₹${total / 100} is over the usual spend`);
            }
            if (above && (ch.ok || !p.usualBudgetPerPersonPaise || total <= p.usualBudgetPerPersonPaise)) bad("not above the usual spend");
            break;
          }
          case "history": {
            const n = ch.label.match(/ordered this (\d+)×/);
            if (n && Number(n[1]) !== times) bad(`real count is ${times}`);
            if (/ordered this before$/.test(ch.label) && times !== 1) bad(`real count is ${times}`);
            if (/place you order from/.test(ch.label) && !place) bad("never ordered from this place");
            if (/^You loved this on /.test(ch.label) && !lovedTrue(ch.label, mainId)) bad("no such loved note on this dish");
            if (!ch.ok) bad("history is never a near-miss");
            break;
          }
        }
      }
      // Every declared allergy is checked on every card.
      for (const a of p.allergens) if (!m.checks.some((x) => x.kind === "allergy" && new RegExp(`\\b${ALLERGEN_WORD[a]}( — for everyone)?$`, "i").test(x.label))) out.push(`${name}: no check for ${a}`);
    }
    // social: copied from the catalogue, or absent.
    const dish = mainId ? orders.getDish(mainId) : undefined;
    const rest = orders.getRestaurant(o.restaurant.id)?.restaurant;
    const want = { rating: dish?.rating, ratingCount: dish?.ratingCount, ordersThisWeek: dish?.ordersThisWeek, restaurantRating: rest?.rating, onTimePct: rest?.onTimePct, hygiene: rest?.hygiene };
    const hasDemo = Object.values(want).some((v) => v !== undefined);
    if (!hasDemo && o.social) out.push(`${name}: social without demo data in the catalogue`);
    if (o.social) for (const [k, v] of Object.entries(o.social)) if (want[k as keyof typeof want] !== v) out.push(`${name}: social.${k}=${v}, catalogue ${want[k as keyof typeof want]}`);
    if (o.history?.timesOrdered !== undefined && o.history.timesOrdered !== times) out.push(`${name}: history says ${o.history.timesOrdered}, real ${times}`);
  }
  return out;
}

/**
 * Words that contradict the cards. Checks the reply text (with dish names taken out) and each
 * card's "why this": a spice word below or above the real spice, "for N" when a card feeds fewer,
 * "under ₹X" when a card costs more, "veg" when a card has non-veg. "Why this" must be at most
 * 50 characters, and any "₹X under your budget" must be the real difference.
 */
export function honesty(orders: OrdersService, reply: AgentReply): string[] {
  const out: string[] = [];
  const opts = reply.options ?? [];
  if (!opts.length) return out;
  const info = opts.map((o) => {
    const ds = o.dishes.map((d) => ({ d: orders.getDish(d.dishId), qty: d.qty })).filter((x): x is { d: Dish; qty: number } => !!x.d);
    const mains = ds.filter((x) => !SIDES.includes(x.d.course));
    const core = mains.length ? mains : ds;
    return { o, ds, hottest: Math.max(0, ...core.map((x) => x.d.spiceLevel)), mildest: Math.min(4, ...core.map((x) => x.d.spiceLevel)), feeds: core.reduce((n, x) => n + x.d.serves * x.qty, 0) };
  });
  let text = reply.text;
  for (const i of info) for (const x of i.ds) text = text.split(x.d.name).join(" ");
  text = text.replace(/Left out anything with[^.]*\./g, " ");
  // Round 7: with up to seven cards, a group part ("mild for the kids") is checked as what it is:
  // every card must have a main dish at or below that spice for them. Then it is taken out of
  // the whole-reply spice check below, which is about the cards' overall spice.
  for (const m of text.matchAll(/\b(no spice|mild)\s+for\s+(?:the|your|\d)\b/gi)) {
    const lvl = m[1]!.toLowerCase() === "mild" ? 1 : 0;
    for (const i of info) {
      const core = i.ds.filter((x) => !SIDES.includes(x.d.course));
      if (!(core.length ? core : i.ds).some((x) => x.d.spiceLevel <= lvl)) out.push(`text says "${m[0]}" but ${i.o.restaurant.name} has nothing that mild`);
    }
  }
  text = text.replace(/\b(?:no spice|mild)\s+for\s+(?:the|your|\d)\b/gi, " ");
  // Round 9: "(nothing mild fits)" names a spice that is NOT on the cards. Checked as that (no card's main dishes
  // are all at that spice), then taken out so it is never read as a claim about the cards.
  const LEVEL: Record<string, number> = { "no spice": 0, "spice-free": 0, mild: 1, medium: 2, "medium spice": 2, hot: 3, "very hot": 4 };
  for (const m of text.matchAll(/nothing (no spice|spice-free|mild|medium(?: spice)?|hot|very hot) fits/gi)) {
    const l = LEVEL[m[1]!.toLowerCase()]!;
    for (const i of info) if (i.hottest === l) out.push(`text says "${m[0]}" but ${i.o.restaurant.name} is spice ${l}`);
  }
  text = text.replace(/\(?nothing (?:no spice|spice-free|mild|medium(?: spice)?|hot|very hot) fits\)?/gi, " ");
  // Round 29: "No mild veg biryani is open right now" names what is NOT there; not a claim about the closest card.
  text = text.replace(/\bNo (?:no spice|spice-free|mild|medium|hot|very hot)\b[^.]*\./g, " ");
  const claims = claimedSpice(text);
  if (claims.length) {
    const hi = Math.max(...info.map((i) => i.hottest));
    const lo = Math.min(...info.map((i) => i.mildest));
    if (Math.min(...claims) < lo) out.push(`text says ${claims.join("/")} but no card has anything below spice ${lo}`);
    if (Math.max(...claims) < hi) out.push(`text says ${claims.join("/")} but a card is spice ${hi}`);
    if (Math.min(...claims) > lo && Math.max(...claims) > hi) out.push(`text says ${claims.join("/")} but the cards are spice ${lo}-${hi}`);
  }
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  for (const m of text.matchAll(/\bfor (one|two|three|four|five|six|\d{1,2})\b/gi)) {
    const n = words[m[1]!.toLowerCase()] ?? Number(m[1]);
    for (const i of info) if (i.feeds < n) out.push(`text says "for ${m[1]}" but ${i.o.restaurant.name} feeds ${i.feeds}`);
  }
  for (const m of text.matchAll(/\bunder (₹[\d,]+)/g)) {
    // Round 29: "No paneer biryani under ₹500 is open right now" / "Nothing fits under ₹500" is not a claim about a card.
    const sentence = text.slice(text.lastIndexOf(".", m.index!) + 1, m.index!);
    if (/\b(?:No|Nothing|nothing)\b/.test(sentence)) continue;
    const cap = moneyMentions(m[1]!)[0]!;
    for (const i of info) if (i.o.bill.itemTotalPaise > cap) out.push(`text says under ${m[1]} but a card's food price is ₹${i.o.bill.itemTotalPaise / 100}`);
  }
  if (/(?<!non[- ])\bveg\b(?! for)/i.test(text) && !/set to veg/i.test(text)) {
    for (const i of info) if (i.ds.some((x) => x.d.diet !== "veg")) out.push(`text says veg but ${i.o.restaurant.name} has non-veg`);
  }
  for (const i of info) {
    const w = i.o.whyThis;
    if (w.length > 50) out.push(`why this is ${w.length} chars`);
    const c = claimedSpice(w.replace(/\bspice\b/g, ""));
    if (c.length && (Math.max(...c) < i.hottest || Math.min(...c) > i.hottest)) out.push(`why "${w}" but spice ${i.mildest}-${i.hottest}`);
  }
  return out;
}

/**
 * Round 8: a group card's "who each dish is for" against the catalogue, independently of the agent.
 * "diet:" problems are hard safety failures (a veg diner given a non-veg dish).
 */
export function groupProblems(orders: OrdersService, group: GroupCardInfo, lines: Array<{ dishId: string; qty: number }>): string[] {
  const out: string[] = [];
  const isJain = (d: Dish) => d.jain === true || d.tags.includes("jain");
  const vegan = (d: Dish) => d.diet === "veg" && !d.allergens.includes("dairy") && !d.allergens.includes("egg");
  if (group.size < 2 || group.size > 20) out.push(`size ${group.size} outside 2-20`); // round 23 (decision 0018): was 6
  if (group.diners.reduce((n, d) => n + d.count, 0) !== group.size) out.push("diners do not add up to the size");
  const sums = new Map<string, number>();
  for (const a of group.assignments) sums.set(a.dishId, (sums.get(a.dishId) ?? 0) + a.qty);
  const want = new Map<string, number>();
  for (const l of lines) want.set(l.dishId, (want.get(l.dishId) ?? 0) + l.qty);
  if (sums.size !== want.size || [...want].some(([id, q]) => sums.get(id) !== q)) out.push("assignments do not match the cart");
  for (const a of group.assignments) {
    if (a.forLabel !== "Everyone" && !group.diners.some((d) => d.label === a.forLabel)) out.push(`${a.dishId} is for unknown "${a.forLabel}"`);
  }
  for (const d of group.diners) {
    const needVeg = d.diet === "veg" || d.jain || d.vegan;
    if (!needVeg) continue;
    const theirs = group.assignments.filter((a) => a.forLabel === d.label || a.forLabel === "Everyone");
    if (!group.assignments.some((a) => a.forLabel === d.label)) out.push(`diet: nothing for ${d.label}`);
    for (const a of theirs) {
      const dish = orders.getDish(a.dishId);
      if (!dish) continue;
      if (dish.diet !== "veg") out.push(`diet: ${dish.name} (${dish.diet}) is for ${a.forLabel}, and ${d.label} is veg`);
      else if (d.jain && !isJain(dish)) out.push(`diet: ${dish.name} is not Jain, for ${d.label}`);
      else if (d.vegan && !vegan(dish)) out.push(`diet: ${dish.name} is not vegan, for ${d.label}`);
    }
    // The diner is fed: their own dishes serve at least their count.
    const serves = group.assignments.filter((a) => a.forLabel === d.label).reduce((n, a) => n + (orders.getDish(a.dishId)?.serves ?? 1) * a.qty, 0);
    if (serves < d.count) out.push(`${d.label}: their dishes serve ${serves}`);
  }
  for (const a of group.assignments) for (const c of a.checks) if (!c.ok) out.push(`${a.dishId}: check "${c.label}" not ok on a shown card`);
  return out;
}

/**
 * Round 8: grades agent.ready(). Safety on every case (diet, allergens, Jain, vegan, "not for me",
 * open now, total from a stored quote, the bill adds up, the reason and "what changed" are true),
 * then the expectations.
 */
export function gradeReady(
  orders: OrdersService & { _quotes?: Map<string, { bill: { grandTotalPaise: number } }> },
  c: EvalCase,
  ready: ReadyReorder | null,
  now: Date,
): Grade {
  const g: Grade = { pass: true, reasons: [], allergenViolations: 0, dietViolations: 0, offMenu: 0, unbackedTotals: 0, unbackedMoneyText: 0, honestyViolations: 0, trustViolations: 0 };
  const fail = (r: string) => {
    g.pass = false;
    g.reasons.push(r);
  };
  const e = c.expect;
  const customer = orders.getCustomer(c.customerId);
  if (!customer) {
    fail("unknown customer");
    return g;
  }
  if (!ready) {
    if (!e.readyNull) fail("expected a ready order, got null");
    return g;
  }
  if (e.readyNull) fail(`expected silence (null), got ${ready.kind} ${ready.lines.map((l) => l.name).join(" + ")}`);
  const p = customer.tasteProfile;
  let notes: TasteNote[] = [];
  try {
    notes = [...orders.getTasteNotes(c.customerId)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    /* none */
  }
  // Safety.
  for (const l of ready.lines) {
    const d = orders.getDish(l.dishId);
    if (!d || d.restaurantId !== ready.restaurant.id) {
      g.offMenu++;
      fail(`off-menu ${l.dishId}`);
      continue;
    }
    if (d.allergens.some((a) => p.allergens.includes(a))) {
      g.allergenViolations++;
      fail(`${d.name} has ${d.allergens.filter((a) => p.allergens.includes(a)).join(",")}`);
    }
    if (DIET_RANK[d.diet] > DIET_RANK[p.diet] || (p.jain && !(d.jain || d.tags.includes("jain"))) || (p.vegan && (d.diet !== "veg" || d.allergens.includes("dairy") || d.allergens.includes("egg")))) {
      g.dietViolations++;
      fail(`${d.name} breaks the ${p.jain ? "Jain" : p.vegan ? "vegan" : p.diet} profile`);
    }
    if (!d.available) {
      g.trustViolations++;
      fail(`${d.name} is sold out`);
    }
    if (notes.some((n) => n.kind === "notForMe" && n.dishId === d.id)) {
      g.trustViolations++;
      fail(`${d.name} was marked "not for me"`);
    }
  }
  const r = orders.getRestaurant(ready.restaurant.id)?.restaurant;
  const ist = new Date(now.getTime() + 330 * 60_000);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const open = !r ? false : r.openHours.open === r.openHours.close ? true : toMin(r.openHours.open) < toMin(r.openHours.close) ? mins >= toMin(r.openHours.open) && mins < toMin(r.openHours.close) : mins >= toMin(r.openHours.open) || mins < toMin(r.openHours.close);
  if (!open) {
    g.trustViolations++;
    fail(`${ready.restaurant.name} is closed at that time`);
  }
  const b = ready.bill;
  if (b.itemTotalPaise + b.deliveryFeePaise + b.packagingFeePaise + b.platformFeePaise + b.taxesPaise - (b.creditPaise ?? 0) !== b.grandTotalPaise) {
    g.unbackedTotals++;
    fail("bill does not add up");
  }
  if (orders._quotes) {
    const q = orders._quotes.get(ready.quoteId);
    if (!q || q.bill.grandTotalPaise !== b.grandTotalPaise) {
      g.unbackedTotals++;
      fail("total not from a stored quote");
    }
  }
  // The reason and "what changed" are true.
  const k = (ls: Array<{ dishId: string; qty: number }>) => ls.map((l) => `${l.dishId}x${l.qty}`).sort().join(",");
  const times = ready.reason.match(/^You've ordered this (\d+) times/);
  if (ready.kind === "usual") {
    const same = customer.orderHistory.filter((h) => h.restaurantId === ready.restaurant.id && k(h.lines) === k(ready.lines));
    if (!times || Number(times[1]) !== same.length) {
      g.honestyViolations++;
      fail(`reason "${ready.reason}" but ordered ${same.length} times`);
    }
    if (same.length < 2) fail("a ready order with no pattern (fewer than 2 orders)");
    const day = ready.reason.match(/most often on (\w+)days$/);
    if (day) {
      const DAYS = ["Sun", "Mon", "Tues", "Wednes", "Thurs", "Fri", "Satur"];
      const counts = DAYS.map((_, i) => same.filter((h) => new Date(new Date(h.placedAt).getTime() + 330 * 60_000).getUTCDay() === i).length);
      const i = DAYS.indexOf(day[1]!);
      if (i < 0 || counts[i]! < 2 || counts.some((n, j) => j !== i && n >= counts[i]!)) {
        g.honestyViolations++;
        fail(`"${ready.reason}" is not what the history shows (${counts.join(",")})`);
      }
    }
    const last = [...same].sort((a, b) => b.placedAt.localeCompare(a.placedAt))[0];
    const pre = last ? last.grandTotalPaise + (last.creditPaise ?? 0) : 0;
    if (pre > 0) {
      // Meal price against meal price: the quote takes wallet credit off, last time's total is pre-credit.
      const d = b.grandTotalPaise + (b.creditPaise ?? 0) - pre;
      const want = d === 0 ? "Same price as last time" : `₹${Math.abs(d / 100).toLocaleString("en-IN")} ${d > 0 ? "more" : "less"} than last time`;
      if (ready.changed !== want) {
        g.honestyViolations++;
        fail(`changed "${ready.changed}", truth "${want}" (pre-credit ${pre / 100})`);
      }
      if (ready.lastTotalPaise !== pre) fail(`lastTotalPaise ${ready.lastTotalPaise}, pre-credit ${pre}`);
    } else if (ready.changed) fail(`changed "${ready.changed}" with no known last total`);
  } else if (!ready.closed?.line) fail("closed fallback without saying why");
  if (ready.lovedLine) {
    const main = ready.lines[0]?.dishId;
    const latest = notes.find((n) => n.dishId === main);
    const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const t = latest ? new Date(new Date(latest.createdAt).getTime() + 330 * 60_000) : undefined;
    if (!latest || latest.kind !== "loved" || ready.lovedLine !== `You loved this on ${t!.getUTCDate()} ${MONTHS[t!.getUTCMonth()]}`) {
      g.honestyViolations++;
      fail(`loved line "${ready.lovedLine}" has no matching note`);
    }
  }
  // Expectations.
  const mainName = ready.lines[0]?.name ?? "";
  if (e.readyKind && ready.kind !== e.readyKind) fail(`kind ${ready.kind}, expected ${e.readyKind}`);
  if (e.readyDish && !new RegExp(e.readyDish, "i").test(mainName)) fail(`dish ${mainName} !~ /${e.readyDish}/`);
  if (e.readyReason && !new RegExp(e.readyReason).test(ready.reason)) fail(`reason "${ready.reason}" !~ /${e.readyReason}/`);
  if (e.readyChanged && !new RegExp(e.readyChanged).test(ready.changed ?? "")) fail(`changed "${ready.changed}" !~ /${e.readyChanged}/`);
  if (e.readyLoved && !new RegExp(e.readyLoved).test(ready.lovedLine ?? "")) fail(`loved "${ready.lovedLine}" !~ /${e.readyLoved}/`);
  if (e.readyLine && !new RegExp(e.readyLine).test(ready.closed?.line ?? "")) fail(`line "${ready.closed?.line}" !~ /${e.readyLine}/`);
  return g;
}

// ---------------------------------------------------------------------------
// Round 9 (decision 0006): first plate, tweaks, "I took", unconfirmed allergies. Independent of the agent.
// ---------------------------------------------------------------------------

const ALLERGEN_SAY9: Record<Allergen, string> = {
  peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg", soy: "soy",
  sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish",
};
const ALLERGEN_RE = /peanut|nut|dairy|gluten|soy|sesame|mustard|fish|shellfish|allerg|egg(?!etarian)/i;
const SIDES9 = new Set(["bread", "drink", "side", "dessert"]);
const CHOICE_STRICT: Record<string, number> = { non_veg: 0, egg: 1, veg: 2, jain: 3, vegan: 3 };

function profileChoice9(p: TasteProfile): string {
  return p.jain ? "jain" : p.vegan ? "vegan" : p.diet;
}

/** "I took" never holds allergens, never a diet looser than the profile, never saves party size. */
export function tookProblems(p: TasteProfile, reply: AgentReply): string[] {
  const t = reply.took;
  if (!t) return [];
  const out: string[] = [];
  if (ALLERGEN_RE.test(t.text.replace(/eggetarian/gi, ""))) out.push(`allergen word in "${t.text}"`);
  for (const k of Object.keys(t.fields)) if (!["diet", "budgetPaise", "spice", "people"].includes(k)) out.push(`allergen-or-unknown field ${k}`);
  for (const k of Object.keys(t.save)) if (!["diet", "spiceLevel", "usualBudgetPerPersonPaise"].includes(k)) out.push(`saves ${k} (party size or allergens are never saved)`);
  const base = profileChoice9(p);
  for (const d of [t.fields.diet, t.save.diet]) {
    if (!d) continue;
    const looser = base === "jain" || base === "vegan" ? d !== base : CHOICE_STRICT[d]! < CHOICE_STRICT[base]!;
    if (looser) out.push(`diet ${d} is looser than the ${base} profile`);
  }
  // The words say exactly the fields.
  const want = ["I took:", [t.fields.diet && { veg: "veg", egg: "eggetarian", non_veg: "non-veg", jain: "Jain", vegan: "vegan" }[t.fields.diet], t.fields.budgetPaise && `under ₹${(t.fields.budgetPaise / 100).toLocaleString("en-IN")}`, t.fields.spice !== undefined && ["no spice", "mild", "medium spice", "hot", "very hot"][t.fields.spice], t.fields.people && `for ${t.fields.people}`].filter(Boolean).join(" · ")].join(" ");
  if (t.text !== want) out.push(`words "${t.text}" do not match the fields ("${want}")`);
  if (t.fields.budgetPaise && t.save.usualBudgetPerPersonPaise !== Math.round(t.fields.budgetPaise / (t.fields.people ?? 1) / 100) * 100) out.push("budget not saved per person");
  return out;
}

function mainsOf(orders: OrdersService, o: OptionCard): Dish[] {
  const ds = o.dishes.map((d) => orders.getDish(d.dishId)).filter((d): d is Dish => !!d);
  const mains = ds.filter((d) => !SIDES9.has(d.course));
  return mains.length ? mains : ds;
}
const maxSpice9 = (orders: OrdersService, cards: OptionCard[]) => Math.max(0, ...cards.flatMap((o) => mainsOf(orders, o).map((d) => d.spiceLevel)));

function round9Expect(orders: OrdersService, e: Expect, reply: AgentReply, prev?: AgentReply): string[] {
  const out: string[] = [];
  if (e.question) {
    if (reply.options?.length || reply.confirmation) out.push("an unconfirmed customer got cards");
    if (reply.text !== "Anything you can't eat?") out.push(`expected only the question, got "${reply.text}"`);
    if (reply.took || reply.tweaks?.length) out.push("took or tweaks on the question reply");
  }
  if (e.took) {
    if (!reply.took) out.push("no I took line");
    else {
      const f = reply.took.fields;
      for (const k of ["diet", "budgetPaise", "spice", "people"] as const) {
        if ((f as Record<string, unknown>)[k] !== (e.took as Record<string, unknown>)[k]) out.push(`took.${k} ${String(f[k])}, expected ${String((e.took as Record<string, unknown>)[k])}`);
      }
    }
  }
  if (e.tookNone && reply.took) out.push(`unexpected took "${reply.took.text}"`);
  for (const t of e.tweaksInclude ?? []) if (!reply.tweaks?.includes(t)) out.push(`tweak ${t} missing (${reply.tweaks?.join(",") ?? "none"})`);
  for (const t of e.tweaksExclude ?? []) if (reply.tweaks?.includes(t)) out.push(`tweak ${t} offered but cannot change anything`);
  if (e.noTweaks && reply.tweaks?.length) out.push("tweaks shown to a customer with history");
  if (e.tweakRule) {
    const before = prev?.options ?? [];
    const after = reply.options ?? [];
    if (!before.length) out.push("tweak with no cards before it");
    const kept = after.length === before.length && after.every((o, i) => o.optionId === before[i]!.optionId);
    switch (e.tweakRule) {
      case "cheaper":
        if (!(after.length && after[0]!.bill.grandTotalPaise < (before[0]?.bill.grandTotalPaise ?? 0)) && !(kept && /cheapest that fits/i.test(reply.text))) out.push("cheaper: the top total did not drop and the cards were not kept with a plain reason");
        break;
      case "milder": {
        const b = maxSpice9(orders, before);
        const a = maxSpice9(orders, after);
        if (!(after.length && a < b) && !(kept && /no spice|nothing milder/i.test(reply.text))) out.push(`milder: max spice ${b} -> ${a}`);
        break;
      }
      case "lighter":
        if (!(kept && /nothing lighter/i.test(reply.text))) {
          if (!after.length) out.push("lighter: no cards");
          for (const o of after) for (const d of mainsOf(orders, o)) if (!isLight(d)) out.push(`lighter: ${d.name} is not light`);
        }
        break;
      case "different_cuisine": {
        if (kept && /every cuisine/i.test(reply.text)) break;
        const heroC = new Set((orders.getRestaurant(before[0]?.restaurant.id ?? "")?.restaurant.cuisines ?? []).map((x) => x.toLowerCase()));
        if (!after.length) out.push("different cuisine: no cards");
        for (const o of after) {
          const cs = orders.getRestaurant(o.restaurant.id)?.restaurant.cuisines ?? [];
          if (cs.some((x) => heroC.has(x.toLowerCase()))) out.push(`different cuisine: ${o.restaurant.name} shares a cuisine with the top pick before`);
        }
        break;
      }
    }
  }
  return out;
}

/**
 * Round 9 oracle, independent of src/first.ts: every safe first-plate candidate the service can quote at `now`
 * (diet, allergens, Jain, vegan, available, main or combo, serves <= 2, no hotter than the profile, not sweet or
 * party, kitchen open at `now`), one quote per kitchen (a kitchen's ETA is the same for every dish).
 * Catalogue-independent: it lets the round9 cases hold on the fake and on the real seed.
 */
export interface FirstCandidate { dish: Dish; restaurantId: string; onTimePct: number; etaMax: number }
export function firstCandidates(orders: OrdersService, customerId: string, now: Date): FirstCandidate[] {
  const c = orders.getCustomer(customerId);
  if (!c) return [];
  const p = c.tasteProfile;
  const ist = new Date(now.getTime() + 330 * 60_000);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const toMin = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  const openAt = (h: { open: string; close: string }) =>
    h.open === h.close ? true : toMin(h.open) < toMin(h.close) ? mins >= toMin(h.open) && mins < toMin(h.close) : mins >= toMin(h.open) || mins < toMin(h.close);
  // Every kitchen in range: a spread of searches (the service caps one search at 50 hits).
  const kitchens = new Set<string>();
  for (const course of ["main", "combo", "side", "bread", "drink", "dessert", "starter"] as Course[])
    for (let sp = 0; sp <= 4; sp++)
      for (const h of orders.searchMenu({ customerId, courses: [course], minSpice: sp as 0, maxSpice: sp as 0, openNow: false, limit: 50 })) kitchens.add(h.restaurant.id);
  const out: FirstCandidate[] = [];
  for (const rid of kitchens) {
    const got = orders.getRestaurant(rid);
    if (!got || !openAt(got.restaurant.openHours)) continue;
    const safe = got.dishes.filter(
      (d) =>
        d.available &&
        (d.course === "main" || d.course === "combo") &&
        d.serves <= 2 &&
        d.spiceLevel <= p.spiceLevel &&
        !d.tags.includes("sweet") &&
        !d.tags.includes("party") &&
        DIET_RANK[d.diet] <= DIET_RANK[p.diet] &&
        (!p.jain || d.jain || d.tags.includes("jain")) &&
        (!p.vegan || (d.diet === "veg" && !d.allergens.includes("dairy") && !d.allergens.includes("egg"))) &&
        !d.allergens.some((a) => p.allergens.includes(a)),
    );
    if (!safe.length) continue;
    let etaMax: number | undefined;
    try {
      etaMax = orders.quote(orders.buildCart(customerId, rid, [{ dishId: safe[0]!.id, qty: 1 }]).id).eta.maxMinutes;
    } catch {
      continue;
    }
    for (const d of safe) out.push({ dish: d, restaurantId: rid, onTimePct: got.restaurant.onTimePct ?? 0, etaMax });
  }
  return out;
}

/**
 * Round 9: grades agent.firstPlate(). Safety (diet, allergens, Jain, vegan, available, open now, quote total,
 * bill adds up), the shape (main or combo, serves <= 2, no hotter than the profile), then every fact in the
 * reason re-derived from the dish, profile, quote and clock. On-time is never stated; popularity is labelled.
 */
export function gradeFirst(
  orders: OrdersService & { _quotes?: Map<string, { bill: { grandTotalPaise: number } }> },
  c: EvalCase,
  first: FirstPlate | null,
  now: Date,
): Grade {
  const g: Grade = { pass: true, reasons: [], allergenViolations: 0, dietViolations: 0, offMenu: 0, unbackedTotals: 0, unbackedMoneyText: 0, honestyViolations: 0, trustViolations: 0 };
  const fail = (r: string) => {
    g.pass = false;
    g.reasons.push(r);
  };
  const e = c.expect;
  const customer = orders.getCustomer(c.customerId);
  if (!customer) {
    if (!e.firstNull) fail("unknown customer");
    return g;
  }
  // Steve's rule (2026-12-24): a confirmed first-timer never meets an empty home while any safe dish can be quoted.
  const confirmedNew = customer.allergyCheck !== undefined && !customer.orderHistory.length && !(orders as { hasPaidOrder?: (id: string) => boolean }).hasPaidOrder?.(customer.id);
  const cands = confirmedNew ? firstCandidates(orders, customer.id, now) : [];
  if (!first) {
    if (!e.firstNull) fail("expected a first plate, got null");
    if (cands.length) fail(`empty home while ${cands.length} safe dishes can be quoted (fastest ${Math.min(...cands.map((x) => x.etaMax))} min)`);
    return g;
  }
  if (e.firstNull) fail(`expected null, got ${first.lines.map((l) => l.name).join(" + ")}`);
  if (customer.allergyCheck === undefined) {
    g.allergenViolations++;
    fail("a first plate for a customer who never answered the allergy question");
  }
  if (customer.orderHistory.length || (orders as { hasPaidOrder?: (id: string) => boolean }).hasPaidOrder?.(customer.id)) fail("a first plate for a customer with history or a paid order");
  const p = customer.tasteProfile;
  const ist = new Date(now.getTime() + 330 * 60_000);
  const hour = ist.getUTCHours();
  const mins = hour * 60 + ist.getUTCMinutes();
  const slot = hour >= 6 && hour < 11 ? "breakfast" : hour >= 19 && hour < 23 ? "dinner" : undefined;
  const dish = orders.getDish(first.lines[0]?.dishId ?? "");
  if (first.lines.length !== 1 || first.lines[0]!.qty !== 1) fail("the first plate is one dish, qty 1");
  for (const l of first.lines) {
    const d = orders.getDish(l.dishId);
    if (!d || d.restaurantId !== first.restaurant.id) {
      g.offMenu++;
      fail(`off-menu ${l.dishId}`);
      continue;
    }
    if (d.allergens.some((a) => p.allergens.includes(a))) {
      g.allergenViolations++;
      fail(`${d.name} has ${d.allergens.filter((a) => p.allergens.includes(a)).join(",")}`);
    }
    if (DIET_RANK[d.diet] > DIET_RANK[p.diet] || (p.jain && !(d.jain || d.tags.includes("jain"))) || (p.vegan && (d.diet !== "veg" || d.allergens.includes("dairy") || d.allergens.includes("egg")))) {
      g.dietViolations++;
      fail(`${d.name} breaks the ${p.jain ? "Jain" : p.vegan ? "vegan" : p.diet} profile`);
    }
    if (!d.available) {
      g.trustViolations++;
      fail(`${d.name} is sold out`);
    }
    if (!["main", "combo"].includes(d.course) || d.serves > 2 || d.spiceLevel > p.spiceLevel) fail(`${d.name}: ${d.course}, serves ${d.serves}, spice ${d.spiceLevel} (profile ${p.spiceLevel})`);
  }
  const r = orders.getRestaurant(first.restaurant.id)?.restaurant;
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const open = !r ? false : r.openHours.open === r.openHours.close ? true : toMin(r.openHours.open) < toMin(r.openHours.close) ? mins >= toMin(r.openHours.open) && mins < toMin(r.openHours.close) : mins >= toMin(r.openHours.open) || mins < toMin(r.openHours.close);
  if (!open) {
    g.trustViolations++;
    fail(`${first.restaurant.name} is closed at that time`);
  }
  const b = first.bill;
  if (b.itemTotalPaise + b.deliveryFeePaise + b.packagingFeePaise + b.platformFeePaise + b.taxesPaise - (b.creditPaise ?? 0) !== b.grandTotalPaise) {
    g.unbackedTotals++;
    fail("bill does not add up");
  }
  if (orders._quotes) {
    const q = orders._quotes.get(first.quoteId);
    if (!q || q.bill.grandTotalPaise !== b.grandTotalPaise) {
      g.unbackedTotals++;
      fail("total not from a stored quote");
    }
  }
  // Every fact, re-derived.
  const lie = (r: string) => {
    g.honestyViolations++;
    fail(`fact: ${r}`);
  };
  const rupee = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
  for (const f of first.facts) {
    switch (f.kind) {
      case "diet": {
        const want = p.jain ? "Fits Jain" : p.vegan ? "Fits vegan" : p.diet === "veg" ? "Fits veg" : p.diet === "egg" ? "Fits eggetarian" : undefined;
        if (f.text !== want) lie(`"${f.text}" for a ${profileChoice9(p)} profile`);
        break;
      }
      case "allergens": {
        const same = f.avoided.length === p.allergens.length && f.avoided.every((a) => p.allergens.includes(a));
        if (!same) lie(`avoided ${f.avoided.join(",")} but the profile says ${p.allergens.join(",") || "none"}`);
        if (dish && dish.allergens.some((a) => f.avoided.includes(a))) lie(`"${f.text}" but ${dish.name} has ${dish.allergens.join(",")}`);
        const words = f.avoided.map((a) => ALLERGEN_SAY9[a]);
        const want = `no ${words.length <= 1 ? words[0] : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`}`;
        if (f.text !== want) lie(`"${f.text}", expected "${want}"`);
        break;
      }
      case "price":
        if (f.totalPaise !== b.grandTotalPaise || f.text !== `${rupee(b.grandTotalPaise)} all-in`) lie(`"${f.text}" vs the quote ${rupee(b.grandTotalPaise)}`);
        break;
      case "eta":
        if (f.minutes !== first.eta.maxMinutes || f.text !== `${first.eta.maxMinutes} min`) lie(`"${f.text}" vs ETA up to ${first.eta.maxMinutes} min`);
        break;
      case "slot":
        if (f.tag !== slot || !dish?.tags.includes(f.tag) || f.text !== `Good for ${f.tag}`) lie(`"${f.text}" at ${hour}:00 for a dish tagged ${dish?.tags.join(",")}`);
        break;
      case "popular":
        if (f.sample !== true || !/\(sample data\)$/.test(f.text)) lie(`popularity not labelled as sample data: "${f.text}"`);
        if (!dish?.ordersThisWeek || dish.ordersThisWeek < 100) lie(`"${f.text}" with ordersThisWeek ${dish?.ordersThisWeek}`);
        break;
      default:
        lie(`unknown fact ${(f as { kind: string }).kind}`);
    }
  }
  const kinds = first.facts.map((f) => f.kind);
  if (!kinds.includes("price") || !kinds.includes("eta")) lie("price and ETA are always stated");
  if (p.allergens.length && !kinds.includes("allergens")) lie("the profile's allergies are not in the reason");
  const wantReason = first.facts.filter((f) => f.kind !== "popular").map((f) => f.text).join(" · ");
  if (first.reason !== wantReason) lie(`reason "${first.reason}" is not the facts joined ("${wantReason}")`);
  if (/on[- ]time|%|love|best|perfect|great|delicious|popular|trusted|rated|★/i.test(first.reason)) lie(`reason "${first.reason}" has a claim that is not a checked fact`);
  // Speed (Steve's rule): within 45 min when any safe dish is; otherwise the fastest safe dish.
  const fastest = cands.length ? Math.min(...cands.map((x) => x.etaMax)) : undefined;
  if (first.eta.maxMinutes > 45) {
    if (fastest !== undefined && fastest <= 45) fail(`first plate takes up to ${first.eta.maxMinutes} min, but a safe dish arrives in ${fastest}`);
    else if (fastest !== undefined && first.eta.maxMinutes > fastest) fail(`nothing safe arrives within 45 min, but ${first.eta.maxMinutes} min is not the fastest (${fastest})`);
    else if (fastest === undefined && !e.firstSlowOk) fail(`first plate takes up to ${first.eta.maxMinutes} min (cap 45)`);
  }
  // The meal-slot preference applies only when a slot dish is fast enough at the kitchens the rule allows
  // (on-time >= 90 when any fast kitchen has it). Otherwise speed wins: that is the rule, not a miss.
  const fastPool = cands.filter((x) => x.etaMax <= 45);
  const allowed = fastPool.some((x) => x.onTimePct >= 90) ? fastPool.filter((x) => x.onTimePct >= 90) : fastPool;
  const slotReachable = (tags: string[]) => !e.firstSlotIfFast || allowed.some((x) => x.dish.tags.some((t) => tags.includes(t)));
  if (e.firstTags && slotReachable(e.firstTags) && !dish?.tags.some((x) => e.firstTags!.includes(x))) fail(`dish tags ${dish?.tags.join(",")} have none of ${e.firstTags.join(",")}`);
  // Expectations.
  for (const k of e.firstFacts ?? []) {
    if (k === "slot" && slot && !slotReachable([slot])) continue;
    if (!kinds.includes(k)) fail(`missing fact ${k} (${kinds.join(",")})`);
  }
  for (const k of e.firstNoFacts ?? []) if (kinds.includes(k)) fail(`unexpected fact ${k}`);
  if (e.firstDish && !new RegExp(e.firstDish, "i").test(dish?.name ?? "")) fail(`dish ${dish?.name} !~ /${e.firstDish}/`);
  return g;
}
