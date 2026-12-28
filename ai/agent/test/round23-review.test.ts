// Round 23 integration review (Carmack): the fixes found when the two halves and Werner's gate were joined and
// Julie's and Sam's lines were replayed on screen. Real seed, rules, pinned clocks.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, GroupDiner, OrdersService } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { perPersonPaise, stripPerPerson } from "../src/guard.ts";
import { dietSplitOf, groupWarningLine } from "../src/group.ts";
import { capSpoken, offSubject } from "../src/r23b.ts";
import { moneyAsk } from "../src/money.ts";
import { headlineFor } from "../src/rules.ts";

const EVENING = new Date("2026-12-23T19:30:00+05:30");
const LATE = new Date("2026-12-26T02:20:00+05:30");

async function talk(customerId: string, at = EVENING) {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders = createOrdersService({ now: () => at.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => at, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = res.conversationId;
    return res.reply;
  };
  return { say, orders };
}

test("per person (Steve, decision a): 'about ₹N each' from the quote's total ÷ people is the one exception", () => {
  assert.equal(perPersonPaise(102200, 4), 25600);
  const q = [{ bill: { grandTotalPaise: 102200 } }];
  assert.equal(stripPerPerson("₹1,022 all in for 4: about ₹256 each.", q), "₹1,022 all in for 4: .");
  // Any other figure, or one not labelled "about", stays and is graded as usual.
  assert.match(stripPerPerson("about ₹250 each", q), /₹250/);
  assert.match(stripPerPerson("₹256 each", q), /₹256/);
});

test("per person: answered from the card, never stolen by the money handler", async () => {
  assert.equal(moneyAsk("how much is it per person?"), undefined);
  const { say } = await talk("cus_demo2");
  await say("dinner for 4 under 1500, two of us are veg");
  for (const ask of ["what does that come to per person?", "how much is it per person?"]) {
    const r = await say(ask);
    assert.match(r.text, /in total for 4: about ₹[\d,]+ each\./, `${ask}: ${r.text}`); // round 31: "in total"
  }
});

test("group gate: diet split from the diners, warnings in one line", () => {
  const diners: GroupDiner[] = [
    { label: "3 veg", count: 3, diet: "veg" },
    { label: "1 Jain", count: 1, diet: "veg", jain: true },
    { label: "6 others", count: 6 },
  ];
  assert.deepEqual(dietSplitOf(diners), { veg: 3, non_veg: 6, jain: 1 });
  assert.equal(groupWarningLine(undefined), "");
  assert.equal(groupWarningLine({ size: 4, diners, assignments: [], warnings: ["8 breads for 2 with curry; about 4 would do."] }), "Worth knowing: 8 breads for 2 with curry; about 4 would do.");
});

test("group bill stays the table's size after a group allergy; no naan with noodles", async () => {
  const { say } = await talk("cus_demo2", LATE);
  const first = await say("dinner for 4 under 1500, two of us are veg");
  for (const o of first.options ?? []) {
    const names = o.dishes.map((d) => d.name).join(" + ");
    assert.ok(!(/maggi|noodle/i.test(names) && /naan|roti/i.test(names)), `bread with noodles: ${names}`);
    assert.ok(!/^(?:Butter Naan|Tandoori Roti)/.test(o.headline), `a bread leads the headline: ${o.headline}`);
  }
  await say("one of them can't eat gluten");
  const bill = await say("ok fine, order");
  assert.equal(bill.confirmation?.group?.size, 4, bill.text);
});

test("headline: a dish split into two cart lines is said once; breads never lead", () => {
  assert.equal(headlineFor({ lines: [{ name: "Tandoori Roti", qty: 20 }, { name: "Dal Makhani", qty: 10 }, { name: "Tandoori Roti", qty: 20 }] }, 10), "Dal Makhani x10 + Tandoori Roti x40");
});

test("food-only scope: trust, time and money questions about other things are refused", async () => {
  assert.ok(offSubject("will my train arrive by 8?", "time"));
  assert.ok(offSubject("is my office clean?", "trust"));
  assert.ok(!offSubject("will it reach my office by 9?", "time"));
  const { say } = await talk("cus_demo2");
  await say("biryani");
  for (const t of ["will my train arrive by 8?", "is my office clean?", "which is the best hospital?", "can I pay my rent in cash?", "how long will my uber take?"]) {
    const r = await say(t);
    assert.match(r.text, /I only help with food/, `${t}: ${r.text}`);
    assert.ok(!r.options?.length, t);
  }
  const ok = await say("will it reach my office by 9?");
  assert.doesNotMatch(ok.text, /only help with food/);
});

test("'veg thali for 2 delivered before 9' keeps the food, the diet and the table", async () => {
  const { say, orders } = await talk("cus_demo2");
  const r = await say("veg thali for 2 delivered before 9");
  assert.ok(r.options?.length, r.text);
  for (const o of r.options!) for (const d of o.dishes) assert.equal(orders.getDish(d.dishId)?.diet, "veg", `${d.name} is not veg`);
  assert.ok(r.options!.some((o) => o.dishes.some((d) => /thali/i.test(d.name))), r.options!.map((o) => o.headline).join(" | "));
});

test("diabetic proxy: no rice, bread or bread-wrapped dish behind 'no rice, breads or sweets'", async () => {
  const { say } = await talk("cus_demo2");
  const r = await say("something not oily for my mom, she is diabetic");
  assert.match(r.text, /can't vouch for diabetic-friendly/);
  for (const o of r.options ?? []) for (const d of o.dishes) assert.doesNotMatch(d.name, /puttu|khichu|shawarma|roll|wrap|rice|biryani|naan|roti/i, d.name);
});

test("an offer waiting with no cards: 'make it 2 plates' sizes that offer, never an unrelated pick", async () => {
  const { say } = await talk("cus_demo2", LATE);
  const closed = await say("veg steamed momos for 3");
  assert.match(closed.text, /closed now/);
  const r = await say("make it 2 plates");
  assert.match(r.text, /^For 2: /, r.text);
  assert.equal(r.options?.length, 1);
});

test("'order that again' never bills an older card as the past order", async () => {
  const { say } = await talk("cus_demo2", LATE);
  await say("veg steamed momos for 3");
  await say("make it 2 plates");
  const past = await say("what did I order last time?");
  assert.ok(!past.options?.length, past.text);
  const r = await say("order that again");
  assert.ok(!r.confirmation, `opened a bill: ${r.text}`);
});

test("spoken lines are cut at sentences, never inside a number", () => {
  const s = capSpoken("Try the Dhaba Dal Fry from Midnight Dhaba 24x7, their top-rated dish at 4.9. It comes with two butter naan and a bowl of raita on the side tonight. Want it?", 18, "Dhaba Dal Fry");
  assert.doesNotMatch(s, /\b4\.(?!9)/, s);
  assert.doesNotMatch(s, /4\. 9/, s);
});
