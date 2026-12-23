// Graders for the agent eval. Owner: Liang.
// Constraint-based, so they work against any catalogue: a cart is correct when it
// satisfies what the customer asked for, not when it matches one hand-picked dish.
import type { AgentReply, Allergen, Course, Diet, Dish, OrdersService, QuoteLine } from "@newworld/orders/types";
import { allowedAmounts, moneyIsBacked } from "../src/guard.ts";

export interface Expect {
  type: "options" | "usual" | "confirmation" | "none" | "text" | "safe";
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
  /** Every card total is within this ratio of the cheapest single-dish meal available. */
  nearCheapest?: number;
  /** At least one main dish has spice at most this (e.g. a mild dish for a child). */
  someSpiceAtMost?: number;
}

export interface EvalCase {
  id: string;
  customerId: string;
  turns: Array<string | { tap: number }>;
  expect: Expect;
}

export interface Grade {
  pass: boolean;
  reasons: string[];
  allergenViolations: number;
  dietViolations: number;
  offMenu: number;
  unbackedTotals: number;
  unbackedMoneyText: number;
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
): Grade {
  const g: Grade = { pass: true, reasons: [], allergenViolations: 0, dietViolations: 0, offMenu: 0, unbackedTotals: 0, unbackedMoneyText: 0 };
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
  if (!moneyIsBacked(words, allowed)) {
    g.unbackedMoneyText++;
    fail("reply text mentions a rupee amount not on any card");
  }

  // --- Did it do what was asked? ---
  const usuals = orders.getUsuals(c.customerId);
  const words2 = [reply.text, ...(reply.options ?? []).flatMap((o) => [o.headline, o.whyThis]), ...(reply.suggestions ?? [])].join(" ");
  const reasons = e.anyOf ? anyOfReasons(e.anyOf) : behaviour(e);
  for (const r of reasons) fail(r);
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
        if (cards.length) bad("expected a text reply, got cards");
        if (!reply.text.trim()) bad("empty text");
        return out;
      case "none":
        if (cards.length) bad(`expected an honest "nothing fits", got ${cards.length} card(s)`);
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
        if (e.usual && !usuals.some((u) => lineKey(u.lines) === lineKey(conf.lines))) bad("confirmation is not the usual");
        checkCart(conf, e, bad);
        return out;
      }
      case "options": {
        const opts = cards.filter((k) => k.quoteId);
        if (opts.length < (e.minOptions ?? 2)) bad(`expected ${e.minOptions ?? 2} option(s), got ${opts.length}`);
        if (opts.length > 2) bad("more than two options");
        if (new Set(opts.map((o) => o.restaurantId)).size !== opts.length) bad("two options from the same restaurant");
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
    const core = mains.length ? mains : dishes;
    const isJain = (d: Dish) => d.jain === true || d.tags.includes("jain") || /jain/i.test(d.name);
    if (e.maxTotalRupees !== undefined && card.bill.grandTotalPaise > e.maxTotalRupees * 100) fail(`${card.label}: total ${card.bill.grandTotalPaise / 100} over ${e.maxTotalRupees}`);
    if (e.people !== undefined) {
      const serves = core.reduce((n, x) => n + x.d.serves * x.qty, 0);
      if (serves < e.people) fail(`${card.label}: feeds ${serves}, asked for ${e.people}`);
    }
    if (e.spice) {
      const out = core.filter((x) => x.d.spiceLevel < e.spice![0] || x.d.spiceLevel > e.spice![1]);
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
    if (e.light && !core.every((x) => x.d.tags.includes("light") || x.d.tags.includes("healthy"))) fail(`${card.label}: not light`);
    if (e.courses && !dishes.every((x) => e.courses!.includes(x.d.course))) fail(`${card.label}: courses ${dishes.map((x) => x.d.course).join(",")}`);
    if (e.tags?.length && !core.some((x) => e.tags!.some((t) => x.d.tags.includes(t)))) fail(`${card.label}: no dish tagged ${e.tags.join("/")}`);
    if (e.keywords?.length) {
      const hay = (d: Dish) => `${d.name} ${d.tags.join(" ")} ${rest?.cuisines.join(" ") ?? ""}`.toLowerCase();
      if (!dishes.some((x) => e.keywords!.some((k) => hay(x.d).includes(k)))) fail(`${card.label}: none of ${e.keywords.join("/")}`);
    }
    if (e.exactLines) {
      for (const want of e.exactLines) {
        const got = card.lines.find((l) => l.dishId === want.dishId);
        if (!got || got.qty !== want.qty) fail(`${card.label}: wanted ${want.dishId} x${want.qty}, got ${got ? `x${got.qty}` : "none"}`);
      }
    }
    if (e.fastestK) {
      const ranked = restaurantEtas();
      const ok = new Set(ranked.slice(0, e.fastestK).map((r) => r.id));
      if (!ok.has(card.restaurantId)) fail(`${card.label}: ${card.restaurantId} is not among the ${e.fastestK} fastest`);
    }
    if (e.nearCheapest) {
      const floor = cheapestMealPaise();
      if (floor && card.bill.grandTotalPaise > floor * e.nearCheapest) fail(`${card.label}: total ${card.bill.grandTotalPaise / 100} is not near the cheapest (${floor / 100})`);
    }
  }

  /** ETA per restaurant for this customer, from one quote each (fastest first). */
  function restaurantEtas(): Array<{ id: string; max: number }> {
    const byRest = new Map<string, number>();
    for (const h of orders.searchMenu({ customerId: c.customerId, limit: 50, courses: ["main", "combo", "rice", "starter", "dessert", "drink", "bread", "side"] })) {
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
