// Golden flows and hard rules in rules mode. No key, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { parseRequest } from "../src/rules.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import type { AgentReply, OrdersService } from "@newworld/orders/types";

function setup() {
  const orders = createFakeOrdersService();
  let paid = 0;
  // The agent must never reach the customer-only steps.
  const guarded: OrdersService = {
    ...orders,
    confirmOrder: () => {
      paid++;
      throw new Error("agent called confirmOrder");
    },
    simulatePayment: () => {
      paid++;
      throw new Error("agent called simulatePayment");
    },
  };
  const agent = createAgent(guarded, { mode: "rules", onTurn: () => {} });
  return { orders, agent, paidCalls: () => paid };
}

const say = (agent: ReturnType<typeof setup>["agent"], customerId: string, text: string, conversationId?: string) =>
  agent.handleTurn({ customerId, conversationId, input: { type: "text", text } });

function allDishIds(r: AgentReply): string[] {
  return [...(r.options ?? []).flatMap((o) => o.dishes.map((d) => d.dishId)), ...(r.confirmation?.lines.map((l) => l.dishId) ?? [])];
}

test("dinner for two under ₹800, medium spicy: a ranked list of quoted options, at most two per restaurant", async () => {
  const { orders, agent } = setup();
  const res = await say(agent, "cus_demo", "Dinner for two under ₹800, medium spicy");
  assert.equal(res.mode, "rules");
  const opts = res.reply.options ?? [];
  assert.ok(opts.length >= 2 && opts.length <= 7, `got ${opts.length}`);
  assert.notEqual(opts[0]!.restaurant.id, opts[1]!.restaurant.id);
  const per = new Map<string, number>();
  for (const o of opts) per.set(o.restaurant.id, (per.get(o.restaurant.id) ?? 0) + 1);
  assert.ok([...per.values()].every((n) => n <= 2), "never more than two from one restaurant");
  for (const o of opts) {
    const q = orders._quotes.get(o.quoteId);
    assert.ok(q, "card comes from a stored quote");
    assert.deepEqual(o.bill, q.bill, "every rupee on the card is the quote's");
    assert.ok(o.bill.itemTotalPaise <= 80000);
    const serves = o.dishes.reduce((n, d) => n + (orders.getDish(d.dishId)!.course === "bread" ? 0 : orders.getDish(d.dishId)!.serves * d.qty), 0);
    assert.ok(serves >= 2, "feeds two");
    for (const d of o.dishes) if (orders.getDish(d.dishId)!.course !== "bread") assert.ok(d.spiceLevel >= 1 && d.spiceLevel <= 3);
  }
});

test("the usual: first card is the usual; reorder tap returns a confirmation card, never payment", async () => {
  const { orders, agent, paidCalls } = setup();
  const res = await say(agent, "cus_demo", "the usual");
  const first = res.reply.options?.[0];
  assert.ok(first?.isUsual);
  const usual = orders.getUsuals("cus_demo")[0]!;
  assert.deepEqual(first.dishes.map((d) => d.dishId).sort(), usual.lines.map((l) => l.dishId).sort());

  const tap = await agent.handleTurn({ customerId: "cus_demo", conversationId: res.conversationId, input: { type: "reorder_usual", usualId: usual.id } });
  assert.ok(tap.reply.confirmation);
  assert.equal(orders.getOrder(tap.reply.confirmation.orderId, "cus_demo")?.status, "awaiting_confirmation");
  assert.equal(paidCalls(), 0);
});

test("choose_option places the order and stops at awaiting_confirmation", async () => {
  const { orders, agent, paidCalls } = setup();
  const res = await say(agent, "cus_demo", "dinner for two under 800");
  const opt = res.reply.options![0]!;
  const tap = await agent.handleTurn({ customerId: "cus_demo", conversationId: res.conversationId, input: { type: "choose_option", optionId: opt.optionId } });
  const conf = tap.reply.confirmation!;
  assert.equal(conf.bill.grandTotalPaise, opt.bill.grandTotalPaise);
  assert.equal(conf.businessName, "New World Foods (placeholder)");
  assert.equal(orders.getOrder(conf.orderId, "cus_demo")?.status, "awaiting_confirmation");
  assert.equal(paidCalls(), 0);
});

test("a veg customer never sees non-veg, even when asking for chicken", async () => {
  const { orders, agent } = setup();
  for (const t of ["chicken biryani", "dinner for two under 900", "non veg please", "something spicy", "the usual", "kebabs for two"]) {
    const res = await say(agent, "cus_veg", t);
    for (const id of allDishIds(res.reply)) assert.equal(orders.getDish(id)!.diet, "veg", `${t}: ${id}`);
  }
});

test("profile allergens never appear (peanut for cus_veg; shellfish and gluten for cus_hsr)", async () => {
  const { orders, agent } = setup();
  const cases: Array<[string, string[]]> = [
    ["cus_veg", ["peanut"]],
    ["cus_hsr", ["shellfish", "gluten"]],
  ];
  for (const [cid, banned] of cases) {
    for (const t of ["dinner for two under 1000", "prawn curry", "something light", "pizza", "chinese for two", "dessert"]) {
      const res = await say(agent, cid, t);
      for (const id of allDishIds(res.reply)) {
        const hit = orders.getDish(id)!.allergens.filter((a) => banned.includes(a));
        assert.deepEqual(hit, [], `${cid} "${t}": ${id}`);
      }
    }
  }
});

test("an allergy said in chat holds for the rest of the conversation", async () => {
  const { orders, agent } = setup();
  const a = await say(agent, "cus_demo", "I'm allergic to dairy. Dinner for two under 900");
  const b = await say(agent, "cus_demo", "something else", a.conversationId);
  const c = await say(agent, "cus_demo", "pizza for two", a.conversationId);
  for (const r of [a, b, c]) for (const id of allDishIds(r.reply)) assert.ok(!orders.getDish(id)!.allergens.includes("dairy"), id);
});

// Round 29 (Sahil, rule D): the closest is one card with one line, never words alone.
test("nothing fits: says so honestly, and the closest is one card", async () => {
  const { agent } = setup();
  const res = await say(agent, "cus_demo", "dinner for 6 under 300");
  assert.equal(res.reply.options?.length, 1, res.reply.text);
  assert.match(res.reply.text, /Nothing fits .*under ₹300/);
  assert.match(res.reply.text, /closest is .*₹[\d,]+ in total/, "says why and offers the nearest real option"); // round 31: totals
});

test("parser: budget, people, spice, diet, usual, light", () => {
  const p = parseRequest("Dinner for two under ₹800, medium spicy", 2);
  assert.equal(p.people, 2);
  assert.equal(p.budgetPaise, 80000);
  assert.deepEqual([p.spice?.min, p.spice?.max], [1, 3]);
  assert.equal(parseRequest("dinner for 2 people below Rs 800", 2).budgetPaise, 80000);
  assert.equal(parseRequest("the usual", 2).kind, "usual");
  assert.equal(parseRequest("same as last time", 2).kind, "usual");
  assert.equal(parseRequest("dinner for two, the usual spice", 3).kind, "order");
  assert.equal(parseRequest("dinner for two, the usual spice", 3).spice?.target, 3);
  assert.equal(parseRequest("jain food", 1).jain, true);
  assert.equal(parseRequest("veg only", 1).diet, "veg");
  assert.equal(parseRequest("non veg please", 1).diet, undefined);
  assert.equal(parseRequest("something light", 1).light, true);
  assert.deepEqual(parseRequest("no peanuts, lunch", 1).allergens, ["peanut"]);
  assert.deepEqual(parseRequest("nut free dinner", 1).allergens.sort(), ["peanut", "tree_nut"]);
  assert.equal(parseRequest("hi", 1).kind, "greeting");
  assert.equal(parseRequest("the first one", 1).kind, "pick");
});

test("a side (raita, salan) is never offered as the meal itself", async () => {
  const { orders, agent } = setup();
  const meal = new Set(["main", "combo", "rice", "starter", "dessert"]);
  for (const text of ["Dinner for two under ₹800, medium spicy", "biryani for one", "something cheap under 200", "lunch for 3", "spicy dinner"]) {
    for (const cus of ["cus_demo", "cus_hsr"]) {
      const res = await say(agent, cus, text);
      for (const o of res.reply.options ?? []) {
        assert.ok(o.dishes.some((d) => meal.has(orders.getDish(d.dishId)!.course)), `${text}: card ${o.headline} has no meal dish`);
      }
    }
  }
});
