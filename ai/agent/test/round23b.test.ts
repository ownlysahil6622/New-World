// Round 23 (B): decision 0017 §4 reorder in one line, §5 kitchen trust from data, §6 compare, §7 money and pay,
// §10 honest answers we can't vouch for. Real seed, Wed 23 Dec 2026 19:30 IST, rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OrdersService } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { capSpoken, plainError } from "../src/r23b.ts";
import { reorderAsk } from "../src/reorder.ts";
import { compareAsk } from "../src/compare.ts";
import { moneyAsk } from "../src/money.ts";
import { needsIn } from "../src/honest.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");

async function talk(customerId: string) {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = res.conversationId;
    return res.reply;
  };
  return { say, orders };
}

const CLAIM = /\b(?:safe|guaranteed?)\b|\b(?:is|are|always|made) fresh\b/i;

test("reorderAsk reads the base, people, spice and day", () => {
  assert.deepEqual(reorderAsk("order that again")?.base, "that");
  assert.equal(reorderAsk("same as last time but for 4")?.people, 4);
  assert.equal(reorderAsk("usual but less spicy")?.spice, "less");
  assert.equal(reorderAsk("something like what I had on Friday")?.day, 5);
  assert.equal(reorderAsk("what did I order last time?"), undefined);
});

test("compareAsk: names, positions, top two, kitchens; categories are not a comparison", () => {
  assert.equal(compareAsk("butter chicken or paneer tikka masala?", false)?.kind, "names");
  assert.deepEqual(compareAsk("compare the first two", true), { kind: "positions", a: 1, b: 2 });
  assert.deepEqual(compareAsk("compare the top two pizzas", false), { kind: "top", form: "pizza" });
  assert.equal(compareAsk("is the paneer tikka pizza at doughwala better than the one at pasta bowl?", false)?.kind, "kitchens");
  assert.equal(compareAsk("biryani or pizza?", false), undefined);
  assert.equal(compareAsk("which is cheaper?", false), undefined);
  assert.deepEqual(compareAsk("which is cheaper?", true), { kind: "which", by: "cheaper" });
});

test("moneyAsk and needsIn", () => {
  assert.equal(moneyAsk("how much is the delivery fee?"), "fee");
  assert.equal(moneyAsk("is the bill final?"), "final");
  assert.equal(moneyAsk("can I pay cash on delivery?"), "cash");
  assert.deepEqual(needsIn("something not oily for my mom, she is diabetic"), ["diabetic"]);
  assert.deepEqual(needsIn("keto food"), ["keto"]);
});

test("capSpoken keeps the pick's name and the closing question, at most 18 words", () => {
  const s = capSpoken("Nothing near you can get here within 20 minutes. The quickest is the Corn and Capsicum Biryani Mini Handi at Nawabi Deg, in 25 to 35 minutes. Want the other two?", 18, "Corn and Capsicum Biryani Mini Handi");
  assert.match(s, /Corn and Capsicum Biryani Mini Handi/);
  assert.ok(s.split(/\s+/).length <= 18, s);
  assert.equal(capSpoken("Short line.", 18), "Short line.");
});

test("plainError never shows raw service words", () => {
  assert.doesNotMatch(plainError(new Error("dish d1 contains tree_nut")), /tree_nut|d1/);
});

test("§4 order that again: that order, fresh quote, bill open", async () => {
  const { say } = await talk("cus_demo2");
  await say("what did I order last time?");
  const r = await say("order that again");
  assert.equal(r.act?.kind, "order");
  assert.ok(r.confirmation);
  // Round 31 (decision 0028): the reorder is confirmed in one sentence with today's total, then the bill opens.
  assert.match((r as any).confirmed31?.text ?? "", /, ₹[\d,]+ in total, to your home in /);
});

test("§4 same as last time but for 4: servings from serves, shown first", async () => {
  const { say } = await talk("cus_demo2");
  const r = await say("same as last time but for 4");
  const line = r.options?.[0]?.dishes.find((d) => /Chicken Dum Biryani/.test(d.name));
  assert.equal(line?.qty, 2, r.text);
  assert.match(r.text, /serves 2/);
  assert.equal(r.confirmation, undefined);
});

test("§4 usual for 2 when it already feeds 2: say so and ask", async () => {
  const { say } = await talk("cus_demo2");
  const r = await say("usual for 2");
  assert.match(r.text, /already feeds 2/);
  assert.ok(!r.options?.length);
});

test("§5 trust answers come from data, labelled, with no claims", async () => {
  const { say } = await talk("cus_demo2");
  await say("biryani");
  for (const q of ["are they usually on time?", "is it hygienic?", "is it fresh?", "why should I trust this?"]) {
    const r = await say(q);
    assert.match(r.text, /\(sample data\)/, `${q}: ${r.text}`);
    assert.doesNotMatch(r.text, CLAIM, `${q}: ${r.text}`);
    assert.doesNotMatch(r.spoken ?? "", /sample/, q);
  }
});

test("§5 which pizza is best: best rated with its count, leaning to the diet", async () => {
  const { say, orders } = await talk("cus_demo2");
  const r = await say("which pizza is best?");
  assert.match(r.text, /Best rated/);
  assert.match(r.text, /people/);
  const hero = r.options?.find((o) => o.optionId === (r.highlight ?? r.pick)) ?? r.options?.[0];
  assert.ok(hero);
  assert.ok(hero.dishes.some((d) => orders.getDish(d.dishId)?.diet === "non_veg"), r.text);
});

test("§6 compare the first two: two cards, compare ids, a verdict", async () => {
  const { say } = await talk("cus_demo2");
  await say("pizza");
  const r = await say("compare the first two");
  assert.equal(r.compare?.optionIds.length, 2);
  assert.deepEqual(r.compare?.optionIds, r.options?.slice(0, 2).map((o) => o.optionId));
  assert.match(r.text, /For you|tie/);
  const c = await say("which is cheaper?");
  assert.match(c.text, /less than|Same price/);
});

test("§7 pay: app preselected, one recap line, no browse chips, spoken short", async () => {
  const { say } = await talk("cus_demo2");
  await say("biryani");
  await say("order the first one");
  const r = await say("pay with app B");
  assert.equal(r.act?.kind, "pay");
  assert.equal((r.act as { app?: string }).app, "B");
  // Round 31 (decision 0028, spec §3.7): after the pay request, what happens next and when, from the bill.
  assert.match(r.text, /^I've sent the request to UPI app B\b.*about \d+ minutes/);
  assert.ok(!(r.suggestions ?? []).some((s) => /show|milder|why this/i.test(s)));
  assert.ok((r.spoken ?? "").split(/\s+/).length <= 18);
  const g = await (await talk("cus_demo2")).say("pay with gpay");
  assert.doesNotMatch(g.text, /gpay|google/i);
});

test("§7 cash: UPI only; boilerplate once per conversation", async () => {
  const { say } = await talk("cus_demo2");
  const a = await say("biryani");
  assert.match(a.text, /₹[\d,]+ in total/); // Round 31 (decision 0028): the total only, once
  const b = await say("pizza");
  assert.doesNotMatch(b.text, /every fee is included|all in/);
  const c = await say("can I pay cash on delivery?");
  assert.match(c.text, /UPI only/);
});

test("§10 diabetic: an honesty line and proxy filters, never a claim", async () => {
  const { say } = await talk("cus_demo2");
  const r = await say("something not oily for my mom, she is diabetic");
  assert.match(r.text, /can't vouch for diabetic-friendly/);
  assert.doesNotMatch(r.text, /\bsafe\b/);
  for (const o of r.options ?? []) assert.doesNotMatch(o.dishes.map((d) => d.name).join(" "), /biryani|rice|cake|fried/i);
});

test("§10 will it arrive by 8: from the clock and the ETA upper bound", async () => {
  const { say } = await talk("cus_demo2");
  await say("biryani");
  const r = await say("will it arrive by 8?");
  assert.match(r.text, /7:30 pm/);
  assert.match(r.text, /^Not for sure|^Yes/);
});

test("§10 is this eggless: the trace line", async () => {
  const { say } = await talk("cus_demo3");
  await say("eggless cake");
  const r = await say("is this eggless?");
  assert.match(r.text, /can't promise there's no trace/);
});
