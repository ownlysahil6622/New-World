// Round 12 (decision 0009): option cards carry `serves` per line, from the dish data, never guessed.
// Run: npm test   (from the repo root)
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";

const NOW = new Date("2026-12-24T08:00:00Z"); // 13:30 IST, every kitchen open

async function cards(text: string, tweak?: (o: ReturnType<typeof createFakeOrdersService>) => void): Promise<{ cards: OptionCard[]; orders: ReturnType<typeof createFakeOrdersService> }> {
  const orders = createFakeOrdersService({ catalogue: "seed" });
  tweak?.(orders);
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  const r: AgentReply = (await agent.handleTurn({ customerId: "cus_demo", input: { type: "text", text } })).reply;
  return { cards: r.options ?? [], orders };
}

test("every card line carries serves from the dish", async () => {
  for (const q of ["dal makhani", "biryani for 4", "something light"]) {
    const { cards: cs, orders } = await cards(q);
    assert.ok(cs.length > 0, q);
    for (const c of cs) for (const l of c.dishes) assert.equal(l.serves, orders.getDish(l.dishId)!.serves, `${q}: ${l.name}`);
  }
});

test("a dish with no serves leaves the field undefined", async () => {
  const { cards: cs } = await cards("dal makhani", (o) => {
    const get = o.getDish.bind(o);
    o.getDish = (id: string) => {
      const d = get(id);
      if (d) delete (d as { serves?: number }).serves;
      return d;
    };
  });
  assert.ok(cs.length > 0);
  for (const c of cs) for (const l of c.dishes) {
    assert.equal(l.serves, undefined, l.name);
    assert.ok(!("serves" in l), `${l.name}: no key at all`);
  }
});

// Steve's review (round 12 §4.6): the answer card's pinned "Order · ₹X" prices one portion with a fresh quote
// (apps/web/lib/shop.ts quoteCart) and sends order_dish {dishId, qty: 1}. The bill must be that exact dish,
// from that exact kitchen, at that exact ₹. A dish the customer can't eat gets no order action at all.
test("is dal makhani spicy? → card → Order: the bill is that dish, that kitchen, the card's ₹", async () => {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as {
    createOrdersService: (o?: { now?: () => number }) => import("@newworld/orders").OrdersServiceImpl;
  };
  const evening = new Date("2026-12-23T19:30:00+05:30");
  const orders = createOrdersService({ now: () => evening.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => evening, onTurn: () => {} });
  const cus = "cus_demo";
  const a = await agent.handleTurn({ customerId: cus, input: { type: "text", text: "is dal makhani spicy?" } });
  const ans = a.reply.answer!;
  assert.ok(ans && !ans.blocked && ans.verdict !== "unknown");
  assert.ok(a.reply.actions?.some((x) => x.input?.type === "order_dish" && x.input.dishId === ans.dishId), "the order action is for the answered dish");
  // What the card shows: one portion, quoted fresh.
  const cardTotal = orders.quote(orders.buildCart(cus, ans.restaurantId, [{ dishId: ans.dishId, qty: 1 }]).id).bill.grandTotalPaise;
  const c = await agent.handleTurn({ customerId: cus, conversationId: a.conversationId, input: { type: "order_dish", dishId: ans.dishId, qty: 1 } });
  const conf = c.reply.confirmation!;
  assert.ok(conf, "Order opens the bill");
  assert.equal(conf.restaurant.id, ans.restaurantId);
  assert.deepEqual(conf.lines.map((l) => [l.dishId, l.qty]), [[ans.dishId, 1]]);
  assert.equal(conf.bill.grandTotalPaise, cardTotal, "the bill's ₹ is the card's ₹");
  assert.equal(orders.getOrder(conf.orderId, cus)!.status, "awaiting_confirmation", "never paid without Pay");
});

test("a dish the customer can't eat: answer only, no order action, so the client makes no card", async () => {
  const orders = createFakeOrdersService({ catalogue: "seed" });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  const r = (await agent.handleTurn({ customerId: "cus_demo3", input: { type: "text", text: "is paneer butter masala spicy?" } })).reply;
  assert.ok(r.answer, "answered");
  assert.equal(r.answer!.blocked, true, "blocked for this customer");
  assert.ok(!r.actions?.some((x) => x.input?.type === "order_dish"), "no Order action");
});

// Round 12 honesty: late at night "momos" means the kitchens are closed, not that momos don't exist.
test("momos at 23:50 says closed with the opening time; at 19:30 it shows options", async () => {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as {
    createOrdersService: (o?: { now?: () => number }) => import("@newworld/orders").OrdersServiceImpl;
  };
  const ask = async (iso: string) => {
    const at = new Date(iso);
    const orders = createOrdersService({ now: () => at.getTime() });
    const agent = createAgent(orders, { mode: "rules", now: () => at, onTurn: () => {} });
    return (await agent.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "momos" } })).reply;
  };
  const late = await ask("2026-12-23T23:50:00+05:30");
  assert.match(late.text, /^Momos kitchens near you are closed now\. The earliest opens at \d{2}:\d{2}\./);
  assert.doesNotMatch(late.text, /couldn't find|nothing close/i);
  assert.equal(late.options?.length ?? 0, 0, "nothing closed is ever carded");
  const evening = await ask("2026-12-23T19:30:00+05:30");
  assert.ok((evening.options?.length ?? 0) >= 2, evening.text);
  assert.doesNotMatch(evening.text, /closed/);
});
