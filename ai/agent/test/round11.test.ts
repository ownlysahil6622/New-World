// Round 11 (decisions 0007, 0008): dish answers and "Not this". Rules, ₹0, no model, every mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, ChatInput, OptionCard } from "@newworld/orders/types";
import { createAgent as createAgent0, type AgentSetting } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { BANNED_ANSWER_WORDS } from "../src/answer.ts";

const NOW = new Date("2026-12-24T08:00:00Z"); // 13:30 IST, every kitchen open

function setup(mode: AgentSetting = "rules") {
  const orders = createFakeOrdersService({ catalogue: "seed" });
  const agent = createAgent(orders, { mode, now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (customerId: string, input: ChatInput | string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: typeof input === "string" ? { type: "text", text: input } : input });
    conv = r.conversationId;
    return r.reply;
  };
  const state = () => agent.conversation(conv!)!;
  return { orders, agent, say, state };
}

test("questions are told from requests, in English and Hinglish", async () => {
  for (const q of ["is dal makhani spicy?", "is dal makhani spicy", "dal makhani teekha hai?", "dal makhani spicy?", "kya dal makhani teekha hai"]) {
    const { say } = setup();
    const r = await say("cus_demo", q);
    assert.equal(r.answer?.kind, "spice", q);
  }
  for (const q of ["spicy dal makhani", "spicy dal makhani?", "veg biryani", "is it spicy, get me something milder", "dal makhani"]) {
    const { say } = setup();
    const r = await say("cus_demo", q);
    assert.equal(r.answer, undefined, q);
  }
});

test("'teekha toh nahi hai na?' on the trust sheet is a question, not the request 'mild'", async () => {
  const { say, state } = setup();
  await say("cus_demo", "dal makhani");
  const before = [...state().lastOptionIds];
  const r = await say("cus_demo", { type: "text", text: "teekha toh nahi hai na?", focus: { optionId: before[0]! } });
  assert.equal(r.answer?.kind, "spice");
  assert.equal(r.options, undefined);
  assert.deepEqual(state().lastOptionIds, before, "cards on screen unchanged");
});

test("'is the first one spicy?' answers about card 1 and never picks it", async () => {
  const { say, state } = setup();
  await say("cus_demo", "dal makhani");
  const card = (state().lastCards as OptionCard[])[0]!;
  const r = await say("cus_demo", "is the first one spicy?");
  assert.equal(r.answer?.dishId, card.dishes[0]!.dishId);
  assert.equal(r.confirmation, undefined);
});

test("G1: every kind of answer names a conflict with the customer's diet or allergies", async () => {
  // cus_demo3 avoids tree nuts. Paneer butter masala lists tree nuts.
  for (const q of ["is paneer butter masala spicy?", "is paneer butter masala veg?", "does paneer butter masala have nuts?", "is paneer butter masala jain?", "paneer butter masala kitne log kha sakte hain?"]) {
    const { say } = setup();
    const r = await say("cus_demo3", q);
    assert.ok(r.answer, q);
    assert.equal(r.answer!.blocked, true, q);
    assert.match(r.text, /tree nuts/, q);
    assert.ok(!r.actions?.some((a) => a.label === "Order this"), `${q}: no Order this`);
  }
  // Allergens said in chat count too.
  const { say } = setup();
  await say("cus_demo", "no dairy please, dal makhani");
  const r = await say("cus_demo", "is dal makhani spicy?");
  assert.equal(r.answer?.blocked, true);
  assert.match(r.text, /dairy/);
});

test("G2: no answer template uses a banned word", async () => {
  const qs = ["is dal makhani spicy?", "does dal makhani have nuts?", "does dal makhani have garlic?", "is dal makhani vegan?", "is dal makhani jain?", "is butter chicken veg?", "does masala dosa have dairy?", "is dal makhani eggless?"];
  for (const cus of ["cus_demo", "cus_demo2", "cus_demo3"]) {
    for (const q of qs) {
      const { say } = setup();
      const r = await say(cus, q);
      assert.ok(!BANNED_ANSWER_WORDS.test(r.text), `${cus} ${q}: ${r.text}`);
    }
  }
});

test("G4: an ingredient not in the menu text is 'the menu doesn't say', never 'no garlic'", async () => {
  const { say } = setup();
  const r = await say("cus_demo", "does dal makhani have garlic?");
  assert.equal(r.answer?.verdict, "unknown");
  assert.match(r.text, /doesn't say/);
  assert.doesNotMatch(r.text, /\bno garlic\b/i);
});

test("cross-contact shows only for the customer's own allergens", async () => {
  const a = await setup().say("cus_demo3", "does dal makhani have nuts?"); // tree nut in profile
  assert.match(a.text, /cross-contact/);
  const b = await setup().say("cus_demo2", "does dal makhani have nuts?"); // shellfish only
  assert.doesNotMatch(b.text, /cross-contact/);
});

test("G6: order_dish on a blocked dish is bad_request; on a fitting dish it opens the bill and never pays", async () => {
  const { say, orders } = setup();
  const pbm = [...orders.lookupDish({ customerId: "cus_demo3", name: "paneer butter masala" })][0]!.dish;
  await assert.rejects(() => say("cus_demo3", { type: "order_dish", dishId: pbm.id }), /diet or allergies/);
  const s2 = setup();
  const r = await s2.say("cus_demo", "is dal makhani spicy?");
  const order = r.actions!.find((x) => x.label === "Order this")!;
  const c = await s2.say("cus_demo", order.input!);
  assert.ok(c.confirmation);
  assert.equal(s2.orders.getOrder(c.confirmation!.orderId, "cus_demo")!.status, "awaiting_confirmation");
});

test("answers and dismissals cost nothing in every mode (no model call)", async () => {
  for (const mode of ["claude", "llm"] as const) {
    const orders = createFakeOrdersService({ catalogue: "seed" });
    let calls = 0;
    const client = { beta: { messages: { create: async () => { calls++; throw new Error("no model in round 11"); } } }, messages: { create: async () => { calls++; throw new Error("no model"); } } };
    const agent = createAgent(orders, { mode, now: () => NOW, onTurn: () => {}, client: client as never });
    const r = await agent.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "is dal makhani spicy?" } });
    assert.equal(r.reply.answer?.kind, "spice", mode);
    assert.equal(calls, 0, mode);
  }
});

test("Not this: one fresh card in the same slot, never a repeat, and the reason row after 2 in a row", async () => {
  const { say, state } = setup();
  // Round 31 (decision 0028): ₹300 is now the whole bill, which leaves too few fits for three fresh cards; ₹400 does.
  await say("cus_demo", "veg lunch under 400");
  const seen = new Set((state().lastCards as OptionCard[]).map((c) => c.dishes[0]!.name.toLowerCase()));
  for (let i = 1; i <= 3; i++) {
    const slot = 1;
    const id = state().lastOptionIds[slot]!;
    const r = await say("cus_demo", { type: "dismiss", optionId: id });
    assert.equal(r.replaces, id);
    assert.equal(r.options?.length, 1);
    const card = r.options![0]!;
    assert.equal(state().lastOptionIds[slot], card.optionId, "same slot");
    assert.ok(!seen.has(card.dishes[0]!.name.toLowerCase()), `no repeat: ${card.dishes[0]!.name}`);
    assert.ok(card.bill.grandTotalPaise <= 40000, "budget still holds, in total");
    assert.ok(card.match, "trust markers on the replacement");
    seen.add(card.dishes[0]!.name.toLowerCase());
    assert.equal(!!r.actions?.some((a) => a.label === "Too spicy"), i >= 2, `reason row at dismissal ${i}`);
  }
  const reasons = (await say("cus_demo", { type: "dismiss", optionId: state().lastOptionIds[0]! })).actions!;
  assert.deepEqual(reasons.map((a) => a.input), [
    { type: "tweak", tweak: "milder" },
    { type: "tweak", tweak: "cheaper" },
    { type: "tweak", tweak: "different_cuisine" },
  ]);
});

test("G9: five dismissals change nothing about the customer", async () => {
  const { say, state, orders } = setup();
  const before = JSON.stringify(orders.getCustomer("cus_demo")!.tasteProfile);
  const notes = JSON.stringify(orders.getTasteNotes("cus_demo"));
  const insights = JSON.stringify(orders.getTasteInsights("cus_demo"));
  await say("cus_demo", "veg lunch under 300");
  for (let i = 0; i < 5; i++) {
    const id = state().lastOptionIds[0];
    if (!id) break;
    await say("cus_demo", { type: "dismiss", optionId: id });
  }
  assert.equal(JSON.stringify(orders.getCustomer("cus_demo")!.tasteProfile), before);
  assert.equal(JSON.stringify(orders.getTasteNotes("cus_demo")), notes);
  assert.equal(JSON.stringify(orders.getTasteInsights("cus_demo")), insights);
});

test("reason chips after 2 dismissals re-rank but never teach the profile; regular tweaks still learn", async () => {
  // cus_demo3 likes medium spice (2): "milder" learning would lower it.
  const { say, state, orders } = setup();
  const before = JSON.stringify(orders.getCustomer("cus_demo3")!.tasteProfile);
  const insights = JSON.stringify(orders.getTasteInsights("cus_demo3"));
  await say("cus_demo3", "spicy dinner under 500");
  await say("cus_demo3", { type: "dismiss", optionId: state().lastOptionIds[0]! });
  const r = await say("cus_demo3", { type: "dismiss", optionId: state().lastOptionIds[0]! });
  const tooSpicy = r.actions!.find((a) => a.label === "Too spicy")!;
  const t = await say("cus_demo3", tooSpicy.input!);
  assert.ok(t.options?.length || t.text, "the tweak still runs");
  assert.equal(JSON.stringify(orders.getCustomer("cus_demo3")!.tasteProfile), before);
  assert.equal(JSON.stringify(orders.getTasteInsights("cus_demo3")), insights);
  // Same conversation, a later regular tweak (not right after the reason row) learns as before.
  const signals: string[] = [];
  const s2 = setup();
  const rec = s2.orders.recordTasteSignal.bind(s2.orders);
  s2.orders.recordTasteSignal = (cid, sig) => (signals.push(sig.type), rec(cid, sig));
  await s2.say("cus_demo3", "spicy dinner under 500");
  await s2.say("cus_demo3", { type: "tweak", tweak: "milder" });
  assert.deepEqual(signals, ["less_spicy"]);
});

test("undo puts the card back in its slot; only the latest, only until another input", async () => {
  const { say, state } = setup();
  await say("cus_demo", "veg lunch under 300");
  const id = state().lastOptionIds[1]!;
  const r = await say("cus_demo", { type: "dismiss", optionId: id });
  const rep = r.options![0]!.optionId;
  const u = await say("cus_demo", { type: "undo_dismiss", optionId: id });
  assert.equal(u.options?.[0]?.optionId, id);
  assert.equal(u.replaces, rep);
  assert.equal(state().lastOptionIds[1], id);
  assert.ok(!state().options.has(rep));
  // Twice: gone.
  assert.match((await say("cus_demo", { type: "undo_dismiss", optionId: id })).text, /gone/);
  // After another input: gone.
  const id2 = state().lastOptionIds[0]!;
  await say("cus_demo", { type: "dismiss", optionId: id2 });
  await say("cus_demo", "is the first one spicy?");
  assert.match((await say("cus_demo", { type: "undo_dismiss", optionId: id2 })).text, /gone/);
});

test("dismissing everything that fits ends honestly, with ways out", async () => {
  const { say, state } = setup();
  await say("cus_demo", "jain dessert under 150");
  let r: AgentReply = { text: "" };
  for (let i = 0; i < 20 && state().lastOptionIds.length; i++) {
    r = await say("cus_demo", { type: "dismiss", optionId: state().lastOptionIds[0]! });
    if (r.options && !r.options.length) break;
  }
  assert.deepEqual(r.options, []);
  assert.ok(r.replaces);
  assert.match(r.text, /everything that fits/);
  assert.deepEqual(r.actions!.map((a) => a.label), ["Cheaper", "Different cuisine", "Something else"]);
});

test("a dismiss for an unknown card is not an error", async () => {
  const { say } = setup();
  const r = await say("cus_demo", { type: "dismiss", optionId: "opt_nope" });
  assert.match(r.text, /gone/);
});

test("answer and dismiss are fast on the 2,200-dish catalogue (p95 < 80 ms)", async () => {
  const { say, state } = setup();
  await say("cus_demo", "veg lunch under 300");
  const ms: number[] = [];
  for (const q of ["is dal makhani spicy?", "does masala dosa have dairy?", "is butter chicken veg?", "does dal makhani have garlic?", "is the first one spicy?"]) {
    const t0 = performance.now();
    await say("cus_demo", q);
    ms.push(performance.now() - t0);
  }
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    await say("cus_demo", { type: "dismiss", optionId: state().lastOptionIds[0]! });
    ms.push(performance.now() - t0);
  }
  ms.sort((a, b) => a - b);
  assert.ok(ms[Math.floor(ms.length * 0.95)]! < 80, `p95 ${ms[Math.floor(ms.length * 0.95)]} ms`);
});

// ---------------------------------------------------------------------------
// Carmack's review (round 11)
// ---------------------------------------------------------------------------

test("review: 'order it' after an answer about a dish the customer can't eat is a plain no, never an error or a cart", async () => {
  const { say } = setup();
  const a = await say("cus_demo", "does butter chicken have nuts?");
  assert.equal(a.answer?.blocked, true);
  const r = await say("cus_demo", "order it");
  assert.equal(r.confirmation, undefined);
  assert.match(r.text, /can't order Butter Chicken/);
  assert.ok(!r.actions?.some((x) => x.input?.type === "order_dish"), "no Order action");
});

test("review: 'a cheaper pick' with cards on screen keeps the budget and goes cheaper", async () => {
  const { say } = setup();
  const first = await say("cus_demo2", "dinner for two under 900");
  assert.ok(first.options?.length);
  const top = Math.max(first.options![0]!.bill.grandTotalPaise, first.options![1]?.bill.grandTotalPaise ?? 0);
  const r = await say("cus_demo2", "a cheaper pick");
  for (const o of r.options ?? []) {
    assert.ok(o.bill.itemTotalPaise <= 90000, `${o.headline} over the budget`);
    assert.ok(o.bill.grandTotalPaise < top, `${o.headline} is not cheaper than the top cards it edits`);
  }
});

test("review: removing a bread that isn't on the card says so and keeps the card", async () => {
  const { say, state } = setup();
  await say("cus_demo2", "chicken biryani");
  const before = [...state().lastOptionIds];
  const r = await say("cus_demo2", "naan hata do");
  assert.match(r.text, /no naan on it/);
  assert.equal(r.options, undefined);
  assert.deepEqual(state().lastOptionIds, before);
});

test("review: every named dish counts on the full catalogue ('2 butter naan and dal makhani')", async () => {
  const { say } = setup();
  const r = await say("cus_demo2", "2 butter naan and dal makhani");
  assert.ok(r.options?.length);
  for (const o of r.options!) {
    assert.ok(o.dishes.some((d) => /dal makhani/i.test(d.name)), `${o.restaurant.name} has no dal makhani`);
    assert.ok(o.dishes.some((d) => /butter naan/i.test(d.name) && d.qty === 2), `${o.restaurant.name} has no 2 butter naan`);
  }
});

test("review: Hinglish time and warmth words are never read as dishes ('1 baje', 'garam', 'khane')", async () => {
  const { say } = setup();
  const r = await say("cus_demo2", "raat ke 1 baje hain, kuch garam aur sasta, 250 tak");
  assert.ok(r.options?.length, r.text);
  const r2 = await setup().say("cus_demo2", "aaj punjabi khane ka mann hai, akele ke liye, 450 se upar nahi");
  assert.ok(r2.options?.length, r2.text);
  assert.doesNotMatch(r2.options!.map((o) => o.headline).join(" "), /Kane/);
});

// ---------------------------------------------------------------------------
// Decision 0008, later calls (Steve): the loved row, and plain rice or bread is never a meal
// ---------------------------------------------------------------------------

import { withSetup, type Setup } from "../evals/overlay.ts";

async function lovedRun(notes: Setup["notes"], text: string, customerId = "cus_demo2") {
  const base = createFakeOrdersService({ catalogue: "seed" });
  const orders = withSetup(base, () => ({ setup: { notes }, customerId })) as unknown as typeof base;
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  return (await agent.handleTurn({ customerId, input: { type: "text", text } })).reply;
}

test("loved: a loved dish that fits the ask keeps one row, never forced into the hero", async () => {
  const loved = "dsh_tt-bisi-bele-bath";
  const without = await lovedRun([], "dinner for one");
  assert.ok(!without.options!.some((o) => o.dishes.some((d) => d.dishId === loved)), "precondition: not in the list on its own merit");
  const r = await lovedRun([{ kind: "loved", dishId: loved, createdAt: "2026-12-12T15:00:00.000Z" }], "dinner for one");
  const row = r.options!.findIndex((o) => o.dishes.some((d) => d.dishId === loved));
  assert.ok(row > 0, "kept, and not the hero");
  assert.ok(r.options!.length <= 7);
  assert.match(r.options![row]!.match!.checks.map((c) => c.label).join(" | "), /You loved this on 12 Dec/);
});

test("loved: never forced in when it breaks the ask (spice window, named dish) or the diet", async () => {
  const note = [{ kind: "loved" as const, dishId: "dsh_tt-bisi-bele-bath", createdAt: "2026-12-12T15:00:00.000Z" }];
  for (const text of ["chicken biryani for one", "dinner for one, not spicy at all"]) {
    const r = await lovedRun(note, text);
    assert.ok(!r.options?.some((o) => o.dishes.some((d) => d.dishId === "dsh_tt-bisi-bele-bath")), text);
  }
  const nonVeg = await lovedRun([{ kind: "loved", dishId: "dsh_sd-butter-chicken", createdAt: "2026-12-12T15:00:00.000Z" }], "dinner for one", "cus_demo");
  assert.ok(!nonVeg.options?.some((o) => o.dishes.some((d) => d.dishId === "dsh_sd-butter-chicken")), "a veg customer never gets a loved non-veg dish");
});

test("plain rice or plain bread alone is never a meal (cheapest and everywhere), unless named", async () => {
  const plain = /^(?:plain |steamed |boiled |white |brown |matta |sticky |jeera |ghee )*rice$|naan|roti/i;
  for (const text of ["cheapest thing you have", "something cheap under 200", "dinner for one", "anything under 150"]) {
    const { say } = setup();
    const r = await say("cus_demo2", text);
    for (const o of r.options ?? []) assert.ok(!o.dishes.every((d) => plain.test(d.name)), `${text}: ${o.headline}`);
  }
  const { say } = setup();
  const named = await say("cus_demo2", "2 butter naan");
  assert.ok(named.options?.length, "a named bread can still be ordered");
});
