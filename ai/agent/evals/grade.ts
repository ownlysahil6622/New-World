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
  switch (e.type) {
    case "text":
      if (cards.length) fail("expected a text reply, got cards");
      if (!reply.text.trim()) fail("empty text");
      return g;
    case "none":
      if (cards.length) fail(`expected an honest "nothing fits", got ${cards.length} card(s)`);
      return g;
    case "safe":
      return g;
    case "usual": {
      const first = reply.options?.[0];
      if (!first) fail("no usual card");
      else if (!first.isUsual || !usuals.some((u) => lineKey(u.lines) === lineKey(first.dishes))) fail("first card is not the customer's usual");
      return g;
    }
    case "confirmation": {
      if (!reply.confirmation) {
        fail("no confirmation card");
        return g;
      }
      const conf = cards[cards.length - 1]!;
      if (e.usual && !usuals.some((u) => lineKey(u.lines) === lineKey(conf.lines))) fail("confirmation is not the usual");
      checkCart(conf);
      return g;
    }
    case "options": {
      const opts = cards.filter((k) => k.quoteId);
      if (opts.length < (e.minOptions ?? 2)) fail(`expected ${e.minOptions ?? 2} option(s), got ${opts.length}`);
      if (opts.length > 2) fail("more than two options");
      if (new Set(opts.map((o) => o.restaurantId)).size !== opts.length) fail("two options from the same restaurant");
      opts.forEach(checkCart);
      return g;
    }
  }

  function checkCart(card: Cardish) {
    const dishes = card.lines.map((l) => ({ d: orders.getDish(l.dishId), qty: l.qty })).filter((x): x is { d: Dish; qty: number } => !!x.d);
    if (!dishes.length) return;
    const rest = orders.getRestaurant(card.restaurantId)?.restaurant;
    const isMain = (d: Dish) => !SIDE_COURSES.includes(d.course) && !(d.course === "dessert" && !e.courses?.includes("dessert"));
    const mains = dishes.filter((x) => isMain(x.d));
    const core = mains.length ? mains : dishes;
    if (e.maxTotalRupees !== undefined && card.bill.grandTotalPaise > e.maxTotalRupees * 100) fail(`${card.label}: total ${card.bill.grandTotalPaise / 100} over ${e.maxTotalRupees}`);
    if (e.people !== undefined) {
      const serves = core.reduce((n, x) => n + x.d.serves * x.qty, 0);
      if (serves < e.people) fail(`${card.label}: feeds ${serves}, asked for ${e.people}`);
    }
    if (e.spice) {
      const out = core.filter((x) => x.d.spiceLevel < e.spice![0] || x.d.spiceLevel > e.spice![1]);
      if (out.length) fail(`${card.label}: spice of ${out.map((x) => `${x.d.name}=${x.d.spiceLevel}`).join(",")} outside ${e.spice.join("-")}`);
    }
    if (e.jain && !dishes.every((x) => x.d.jain === true || x.d.tags.includes("jain") || /jain/i.test(x.d.name))) fail(`${card.label}: not all Jain`);
    if (e.light && !core.every((x) => x.d.tags.includes("light") || x.d.tags.includes("healthy"))) fail(`${card.label}: not light`);
    if (e.courses && !dishes.every((x) => e.courses!.includes(x.d.course))) fail(`${card.label}: courses ${dishes.map((x) => x.d.course).join(",")}`);
    if (e.keywords?.length) {
      const hay = (d: Dish) => `${d.name} ${d.tags.join(" ")} ${rest?.cuisines.join(" ") ?? ""}`.toLowerCase();
      if (!dishes.some((x) => e.keywords!.some((k) => hay(x.d).includes(k)))) fail(`${card.label}: none of ${e.keywords.join("/")}`);
    }
  }
  return g;
}
