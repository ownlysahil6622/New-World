// Round 17 (John): the 1,000 burger and biryani dishes. "Cheapest" sees the whole price floor, and a kitchen
// name ending in "." never doubles the full stop. Real seed, Wed 19:30 IST, rules mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OrdersService } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { GuardedTools, newConversation, stop, tidyStops } from "../src/guard.ts";
import { collectHits, parseRequest } from "../src/rules.ts";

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
      const floor = tools.searchMenu({ courses: [course], maxPricePaise: 6000, limit: 50 });
      assert.ok(floor.length < 50, "the probe band is complete");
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
