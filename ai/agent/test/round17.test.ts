// Round 17 (John): the 1,000 burger and biryani dishes. "Cheapest" sees the whole price floor, and a kitchen
// name ending in "." never doubles the full stop. Real seed, Wed 19:30 IST, rules mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard, OrdersService } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { GuardedTools, newConversation, stop, tidyStops } from "../src/guard.ts";
import { collectHits, parseRequest } from "../src/rules.ts";
import { EVIDENCE_MAX, TOP_MIN_COUNT, ahead, dishForm, formPool, topNearby, trustStrength } from "../src/reasons.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");

async function realOrders(): Promise<OrdersService> {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  return createOrdersService({ now: () => NOW.getTime() });
}

test("cheapest: every dish the customer may eat at the price floor is in the planner's pool, not just the nearest 50", async () => {
  const orders = await realOrders();
  for (const id of ["cus_demo", "cus_demo2"]) {
    const c = orders.getCustomer(id)!;
    const tools = new GuardedTools(orders, c, newConversation(id));
    const req = parseRequest("cheapest thing you have", c.tasteProfile.spiceLevel);
    assert.equal(req.cheapest, true);
    const pool = new Set(collectHits(tools, req).map((h) => h.dish.id));
    for (const course of ["main", "combo", "rice"] as const) {
      // Round 27: with 112k dishes ₹60 holds more than one page of mains; the floor is the highest of these bands under a page.
      // Round 29 (real price brackets, mains from ₹49): lower bands too.
      const floor = [6000, 5000, 4000, 3000, 2000].map((max) => tools.searchMenu({ courses: [course], maxPricePaise: max, limit: 50 })).find((b) => b.length < 50)!;
      assert.ok(floor, "the probe band is complete");
      for (const h of floor) assert.ok(pool.has(h.dish.id), `${id}: ${h.dish.name} (₹${h.dish.pricePaise / 100}, ${h.restaurant.name}) is in the pool`);
    }
  }
});

test("cheapest: the hero is the cheapest card, with companions within 1.3x", async () => {
  const orders = await realOrders();
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  for (const id of ["cus_demo", "cus_demo2"]) {
    const r = (await agent.handleTurn({ customerId: id, input: { type: "text", text: "cheapest thing you have" } })).reply;
    const totals = (r.options ?? []).map((o) => o.bill.grandTotalPaise);
    assert.ok(totals.length >= 2, r.text);
    assert.equal(totals[0], Math.min(...totals));
    for (const t of totals) assert.ok(t <= totals[0]! * 1.3);
  }
});

test("a name that ends in '.' takes no second full stop, on screen or spoken", async () => {
  assert.equal(stop("from Mumbai Vada Pav Co."), "from Mumbai Vada Pav Co.");
  assert.equal(stop("from Smash & Bun"), "from Smash & Bun.");
  assert.equal(tidyStops("Try it from Mumbai Vada Pav Co.. It's good."), "Try it from Mumbai Vada Pav Co. It's good.");
  assert.equal(tidyStops("Hmm... ok."), "Hmm... ok.");
  const orders = await realOrders();
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId: "cus_demo2", conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    return r.reply;
  };
  for (const t of ["show me burgers from Mumbai Vada Pav Co.", "which one should I try?", "why this?"]) {
    const r = await say(t);
    for (const line of [r.text, r.spoken ?? ""]) assert.doesNotMatch(line, /(?<!\.)\.\.(?!\.)/, line);
  }
});

// --- Fix round (Sahil: "fix them") ---

async function talkTo(customerId = "cus_demo2") {
  const orders = await realOrders();
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    return r.reply;
  };
  const tools = () => new GuardedTools(orders, orders.getCustomer(customerId)!, newConversation(customerId));
  return { say, orders, tools };
}

test("trust ties: a rating tie goes to the dish more people rated; still tied, nobody is top", () => {
  assert.equal(ahead({ rating: 4.8, ratingCount: 956 }, { rating: 4.8, ratingCount: 120 }), true);
  assert.equal(ahead({ rating: 4.8, ratingCount: 120 }, { rating: 4.8, ratingCount: 956 }), false);
  assert.equal(ahead({ rating: 4.8, ratingCount: 500 }, { rating: 4.8, ratingCount: 500 }), false, "a full tie: nobody is ahead");
  assert.equal(ahead({ rating: 4.9, ratingCount: 101 }, { rating: 4.8, ratingCount: 3000 }), true, "the rating comes first");
});

test("trust ties: every top-rated-nearby burger and biryani is strictly ahead of its whole form pool, and says what earned it", async () => {
  const { tools } = await talkTo();
  const t = tools();
  for (const form of ["burger", "biryani"]) {
    const pool = formPool(t, form).filter((d) => d.rating !== undefined && (d.ratingCount ?? 0) >= TOP_MIN_COUNT);
    // A dish is ranked in its own form ("Double Egg Omelette Burger" is an omelette).
    const tops = pool.filter((d) => dishForm(d.name) === form && topNearby(t, d));
    assert.equal(tops.length <= 1, true, `${form}: one top at most`);
    for (const d of tops) {
      for (const x of pool) if (x.id !== d.id) assert.ok(ahead(d, x), `${d.name} vs ${x.name}`);
      const r = topNearby(t, d)!;
      const tied = pool.some((x) => x.id !== d.id && x.rating === d.rating);
      // Round 18: no "(sample)" in the string; the UI's one footnote says ratings are sample data.
      assert.match(r.evidence, tied ? new RegExp(`^${d.rating} from [\\d,]+$`) : new RegExp(`^${d.rating}, top of ${pool.length}$`));
      assert.ok(r.evidence.length <= EVIDENCE_MAX, r.evidence);
    }
  }
});

test("trust: 'Hey, I would like to get a burger today' leads with a card that carries a trust reason", async () => {
  const { say, tools } = await talkTo();
  const r = await say("Hey, I would like to get a burger today");
  const hero = r.options![0]!;
  assert.ok(hero.reasons?.some((x) => x.kind === "top_nearby" || x.kind === "known_for"), JSON.stringify(hero.reasons));
  assert.ok(trustStrength(tools(), hero) > 0);
  assert.match(r.text, /top seller|most ordered|what they sell most|top-rated|their top-rated/);
  assert.doesNotMatch(r.text, /sample/, "round 18: no sample label in the sentence");
});

test("a kitchen by name: only that kitchen, only the dish form asked, never the usual from elsewhere", async () => {
  const cases: Array<[string, RegExp, RegExp]> = [
    ["burger from Smash & Bun", /^Smash & Bun$/, /burger/i],
    ["burgers from Mumbai Vada Pav Co.", /^Mumbai Vada Pav Co\.$/, /burger/i],
    ["show me biryani from Saffron Handi Biryani", /^Saffron Handi Biryani$/, /biryani/i],
    // Said aloud, "&" is "and" (Steve's check).
    ["burger from smash and bun", /^Smash & Bun$/, /burger/i],
    ["burgers from griddle and grind", /^Griddle & Grind Burgers$/, /burger/i],
  ];
  for (const [text, kitchen, form] of cases) {
    const { say, orders } = await talkTo();
    const r = await say(text);
    assert.ok(r.options?.length, `${text}: ${r.text}`);
    for (const o of r.options!) {
      assert.match(o.restaurant.name, kitchen, `${text}: ${o.headline} from ${o.restaurant.name}`);
      assert.ok(o.dishes.some((d) => form.test(orders.getDish(d.dishId)!.name)), `${text}: ${o.headline}`);
    }
  }
});

test("a kitchen by name with fewer than asked says how many it has; without the dish it says so and shows nothing", async () => {
  const { say, orders } = await talkTo();
  const r = await say("show me 7 burgers from Smash & Bun");
  const n = r.options?.length ?? 0;
  assert.ok(n > 0 && r.options!.every((o) => o.restaurant.name === "Smash & Bun"));
  const has = new Set(orders.getRestaurant(r.options![0]!.restaurant.id)!.dishes.filter((d) => d.available && /burger/i.test(d.name) && !d.allergens.includes("shellfish")).map((d) => d.id));
  if (has.size < 7) assert.match(r.text, new RegExp(`^Smash & Bun has only ${n} burgers? that fits? you\\.`), r.text);
  const none = await (await talkTo()).say("biryani from Smash & Bun");
  assert.equal(none.options?.length ?? 0, 0);
  assert.match(none.text, /^Smash & Bun has no biryani that fits you\. Want to see what it does have\?$/);
});

test("the cheaper slot keeps the dish asked for: no burger beside a curry", async () => {
  const { say, orders } = await talkTo();
  const r = await say("butter chicken for two");
  const mainName = (o: OptionCard) => {
    const ds = o.dishes.map((d) => orders.getDish(d.dishId)!).filter((d) => !["bread", "drink", "side", "dessert"].includes(d.course));
    return ds[0]?.name ?? "";
  };
  const hero = r.options![0]!;
  const heroForm = dishForm(mainName(hero)) ?? "";
  for (const o of r.options!.slice(1)) {
    if (o.bill.grandTotalPaise <= hero.bill.grandTotalPaise * 0.85) assert.equal(dishForm(mainName(o)) ?? "", heroForm, `${o.headline} is the cheaper choice for ${hero.headline}`);
    assert.doesNotMatch(mainName(o), /burger/i, o.headline);
  }
});
