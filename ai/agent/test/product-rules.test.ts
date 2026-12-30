// Steve's round-2 product rules, both engines, plus card edits feeding taste learning.
//  (a) whenever diet or allergies left something out, the reply says so in one short line;
//  (b) when nothing fits, say why and offer one nearest alternative (or the change that works).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent as createAgent0, type TurnLog } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { proactiveNudge } from "../src/nudge.ts";
import { moneyMentions } from "../src/guard.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { mockClaude, rulesLikeHandler } from "../evals/mock-claude.ts";

function setup(mode: "rules" | "claude") {
  const orders = createFakeOrdersService();
  const logs: TurnLog[] = [];
  const agent = createAgent(orders, { mode, client: mockClaude(rulesLikeHandler).client, onTurn: (l) => logs.push(l) });
  const say = (customerId: string, text: string, conversationId?: string) => agent.handleTurn({ customerId, conversationId, input: { type: "text", text } });
  return { orders, agent, logs, say };
}

for (const mode of ["rules", "claude"] as const) {
  test(`${mode}: profile allergy filtered something -> one short "Left out" line`, async () => {
    const { say, logs } = setup(mode);
    const r = await say("cus_veg", "dinner for one");
    assert.ok(r.reply.options?.length);
    assert.match(r.reply.filtered ?? "", /^Left out .*peanuts\.$/);
    // Part 4 (cuts): the saved-allergy note is folded into the pick ("…, nothing with peanuts").
    assert.ok(r.reply.text.includes(r.reply.filtered!) || /nothing with [a-z ,]*peanuts|peanuts[a-z ]* wala kuch nahi/.test(r.reply.text), "the line is in the reply text");
    if (mode === "claude") assert.equal(logs.at(-1)!.engine, "claude");
  });

  test(`${mode}: allergy said in chat -> "Left out anything with dairy"`, async () => {
    const { say } = setup(mode);
    const a = await say("cus_demo", "lunch for one");
    const b = await say("cus_demo", "no dairy", a.conversationId);
    assert.match(b.reply.filtered ?? "", /dairy/);
    assert.match(b.reply.text, /dairy/);
  });

  // Round 29 (Sahil, rule D): the closest is one card on screen with one line ("Want it?"), never words alone; the
  // budget is the food price, so the ask is ₹80 (2 × ₹70 idli fits ₹150 now).
  test(`${mode}: nothing fits -> why, plus the closest real option as one card with its quoted total`, async () => {
    const { say, orders } = setup(mode);
    const r = await say("cus_demo", "dinner for two under 80");
    assert.equal(r.reply.options?.length, 1, r.reply.text);
    assert.match(r.reply.text, /(?:Nothing fits|No dish) .*under ₹80.*closest is .*₹[\d,]+ in total.* Want it\?$/i);
    const quoted = [...(orders as unknown as { _quotes: Map<string, { bill: { grandTotalPaise: number } }> })._quotes.values()].map((q) => q.bill.grandTotalPaise);
    assert.ok(quoted.includes(r.reply.options![0]!.bill.grandTotalPaise), "the closest total comes from a real quote");
    assert.deepEqual(r.reply.suggestions?.slice(0, 2), ["Order this", "Something else"]);
    assert.ok(r.reply.suggestions?.some((c) => /^Under ₹[\d,]+$/.test(c)), "a chip is the change that works");
  });

  test(`${mode}: asked-for dish ruled out by an allergy -> says which allergy, offers the closest`, async () => {
    const { say } = setup(mode);
    const r = await say("cus_hsr", "prawns ghee roast for 2 pls");
    // Round 29 (Sahil, rule D): the closest is one safe card.
    assert.equal(r.reply.options?.length, 1, r.reply.text);
    assert.match(r.reply.text, /prawn dish .* shellfish/);
    assert.match(r.reply.text, /closest is/);
  });
}

test("the closest-alternative chip works: 'Under ₹X' refines the last request into real options", async () => {
  const { say } = setup("rules");
  const r = await say("cus_demo", "dinner for two under 80");
  const chip = r.reply.suggestions!.find((c) => /^Under ₹/.test(c))!;
  const next = await say("cus_demo", chip, r.conversationId);
  assert.ok(next.reply.options?.length, `${chip} gives options`);
});

test("remove_dish: re-quotes the rest, sends removed_dish; twice becomes a dislike, diet and allergies untouched", async () => {
  const { say, agent, logs, orders } = setup("rules");
  const before = structuredClone(orders.getCustomer("cus_demo")!.tasteProfile);
  let removedName = "";
  for (let i = 0; i < 2; i++) {
    const r = await say("cus_demo", "dinner for two under 900");
    const card = r.reply.options!.find((o) => o.dishes.length > 1)!;
    assert.ok(card, "a card with two or more dishes");
    const gone = card.dishes[card.dishes.length - 1]!;
    removedName = gone.name;
    const res = await agent.handleTurn({ customerId: "cus_demo", conversationId: r.conversationId, input: { type: "remove_dish", optionId: card.optionId, dishId: gone.dishId } });
    const next = res.reply.options?.[0];
    assert.ok(next && !next.dishes.some((d) => d.dishId === gone.dishId), "the dish is gone");
    assert.ok(next.bill.grandTotalPaise < card.bill.grandTotalPaise, "total re-quoted");
    assert.equal(res.reply.confirmation, undefined, "a removal never orders anything");
    assert.equal(logs.at(-1)!.tasteSignal, "removed_dish");
  }
  const after = orders.getCustomer("cus_demo")!.tasteProfile;
  assert.ok(after.dislikes.includes(removedName.toLowerCase()), "removed twice -> shown less");
  assert.equal(after.diet, before.diet);
  assert.deepEqual(after.allergens, before.allergens);
});

test("paused learning: 'less spicy' twice changes nothing", async () => {
  const { say, orders } = setup("rules");
  orders.setLearningPaused("cus_demo", true);
  for (let i = 0; i < 2; i++) {
    const r = await say("cus_demo", "dinner for two under 900, medium spicy");
    await say("cus_demo", "less spicy", r.conversationId);
  }
  assert.equal(orders.getCustomer("cus_demo")!.tasteProfile.spiceLevel, 2);
  assert.equal(orders.getTasteInsights("cus_demo").paused, true);
});

test("forget: learned fields reset, diet and allergies stay, habit guesses stop", () => {
  const orders = createFakeOrdersService();
  const c = orders.getCustomer("cus_hsr")!;
  const ist = (s: string) => new Date(Date.parse(s + "+05:30"));
  c.orderHistory = ["2026-12-04T20:10:00", "2026-12-11T20:30:00", "2026-12-18T19:50:00"].map((at, i) => ({
    orderId: `ord_f${i}`, restaurantId: "rst_saffron-handi", lines: [{ dishId: "dsh_sh-chicken-dum", qty: 1 }], grandTotalPaise: 40000, placedAt: ist(at).toISOString(),
  }));
  assert.ok(proactiveNudge(orders, "cus_hsr", ist("2026-12-25T20:05:00")), "a habit before forgetting");
  const { diet, allergens } = c.tasteProfile;
  const t = orders.forgetTaste("cus_hsr");
  assert.equal(t.profile.diet, diet);
  assert.deepEqual(t.profile.allergens, allergens);
  assert.deepEqual([t.profile.likes, t.profile.dislikes, t.profile.usualBudgetPerPersonPaise], [[], [], undefined]);
  assert.equal(proactiveNudge(orders, "cus_hsr", ist("2026-12-25T20:05:00")), null, "no guesses from forgotten habits");
});
