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
    // Round 37 rewrite: a broad ask ("dinner for one") shows kinds of food, not dishes; a dish ask shows the cards.
    const r = await say("cus_veg", "biryani");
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
    // Round 37 rewrite: "in total" only in the final confirmation; the closest says the filter it misses and one way forward.
    // The "claude" engine (not the free default; kept per brief) still words it its own way.
    if (mode === "rules") assert.match(r.reply.text, /under ₹80.*closest is .*₹[\d,]+.*(?:over your budget|rated).*\?$/i);
    else assert.match(r.reply.text, /(?:Nothing fits|No dish) .*under ₹80.*closest is .*₹[\d,]+ in total.* Want it\?$/i);
    const quoted = [...(orders as unknown as { _quotes: Map<string, { bill: { grandTotalPaise: number } }> })._quotes.values()].map((q) => q.bill.grandTotalPaise);
    assert.ok(quoted.includes(r.reply.options![0]!.bill.grandTotalPaise), "the closest total comes from a real quote");
    assert.deepEqual(r.reply.suggestions?.slice(0, 2), ["Order this", "Something else"]);
    assert.ok(r.reply.suggestions?.some((c) => /^Under ₹[\d,]+$/.test(c)), "a chip is the change that works");
  });

  test(`${mode}: asked-for dish ruled out by an allergy -> says which allergy, offers the closest`, async () => {
    const { say } = setup(mode);
    const r = await say("cus_hsr", "prawns ghee roast for 2 pls");
    assert.match(r.reply.text, /shellfish/i);
    for (const c of r.reply.options ?? []) for (const d of c.dishes) assert.ok(!/prawn|shrimp|crab|lobster/i.test(d.name), d.name);
    // The switched-off paid engine (AGENT_MODE=claude, key only) keeps its own wording; the one free path is checked below.
    if (mode === "claude") return;
    // Round 37 rewrite (Steve, bug B): a dish blocked by an allergy gets one rule: say why, show no swapped dish,
    // ask one question. The same request in the same state gives the same reply.
    assert.equal(r.reply.options?.length ?? 0, 0, r.reply.text);
    assert.match(r.reply.text, /shellfish/i);
    assert.equal((r.reply.text.match(/\?/g) ?? []).length, 1, r.reply.text);
    const again = await setup(mode).say("cus_hsr", "prawns ghee roast for 2 pls");
    assert.equal(again.reply.text, r.reply.text);
  });
}

test("the closest-alternative chip works: 'Under ₹X' refines the last request into real options", async () => {
  const { say } = setup("rules");
  const r = await say("cus_demo", "dinner for two under 80");
  const chip = r.reply.suggestions!.find((c) => /^Under ₹/.test(c))!;
  const next = await say("cus_demo", chip, r.conversationId);
  assert.ok(next.reply.options?.length, `${chip} gives options`);
});

// Round 37: "remove_dish" (a dish taken off a built multi-dish card) is deleted with the old meal builder: r37 cards
// are one menu dish each, so there is no dish to remove from a card. Taste learning from tweaks is kept (see below).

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
