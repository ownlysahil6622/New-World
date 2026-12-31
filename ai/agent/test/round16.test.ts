// Round 16 (decision 0013): the advisor. Full seed catalogue with sample ratings, Wednesday 19:30 IST, rules mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { countOf, isWhyThis, onePickKind, stripGreeting } from "../src/advisor.ts";
import { BANNED_REASON_WORDS, CLAIM_MAX, EVIDENCE_MAX, dishForm, lowerMedian } from "../src/reasons.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

function talk(customerId = "cus_demo2") {
  const orders = createFakeOrdersService({ catalogue: "seed", demoData: true, now: () => NOW });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const send = async (input: Parameters<typeof agent.handleTurn>[0]["input"]): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input });
    conv = r.conversationId;
    return r.reply;
  };
  const say = (text: string) => send({ type: "text", text });
  const main = (c: OptionCard) => {
    const m = c.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((m[0] ?? c.dishes[0])!.dishId)!;
  };
  return { say, send, main, orders, state: () => agent.conversation(conv!)! };
}

const fitReasons = (r: AgentReply) => {
  for (const o of r.options ?? [])
    for (const x of o.reasons ?? []) {
      assert.ok(x.claim.length <= CLAIM_MAX, x.claim);
      assert.ok(x.evidence.length <= EVIDENCE_MAX, x.evidence);
      assert.doesNotMatch(`${x.claim} ${x.evidence}`, BANNED_REASON_WORDS);
    }
};

// --- Parsing: counts, people, one pick, greetings ---

test("counts: a number before a food is cards; people words stay people", () => {
  assert.equal(countOf("I want a burger. Can you recommend me 5 burgers?")?.count, 5);
  assert.equal(countOf("Can you recommend me top 5 burgers?")?.count, 5);
  assert.equal(countOf("show me 10 biryanis")?.count, 10);
  const p = countOf("show me 3 pizzas for 2")!;
  assert.equal(p.count, 3);
  assert.match(p.text, /for 2$/, "the people part is kept");
  for (const t of ["biryani for 5", "dinner for 5 of us", "family of 4, dinner please", "3 more", "show me 3 more", "more", "ready in 20 min"]) assert.equal(countOf(t), undefined, t);
  assert.deepEqual(countOf("just one burger,")?.order, true, "just one = one pick, punctuation and all");
  assert.equal(countOf("get me 2 burgers")?.order, true, "an order verb with a number is a quantity");
});

test("one pick: Sahil's phrasings, with or without hey/ok and punctuation", () => {
  for (const t of [
    "which one that you should think that I should try?",
    "Can you tell me which burger that should I order today?",
    "Just give me one burger that you think is the best for me today to try.",
    "which one should I try?",
    "ok you pick",
    "konsa best hai",
    "what's best for me?",
    "just one",
  ])
    assert.ok(onePickKind(stripGreeting(t).text), t);
  for (const t of ["show me biryani", "3 more", "is it spicy?", "cheaper"]) assert.equal(onePickKind(t), undefined, t);
  assert.equal(stripGreeting("hey").bare, true);
  assert.equal(stripGreeting("Hey, which one should I try?").text, "which one should I try?");
  assert.ok(isWhyThis("Why this?") && isWhyThis("why this one") && isWhyThis("why?"));
});

test("reasons helpers: dish forms and the lower median are plain facts", () => {
  assert.equal(dishForm("Smoky BBQ Chicken Burger"), "burger");
  assert.equal(dishForm("Chicken Dum Biryani (Serves 2)"), "biryani");
  assert.equal(lowerMedian([300, 100, 200, 400]), 200, "always one of the quotes");
});

// --- Sahil's two conversations (docs/research/0006) ---

test("0006 conversation 1: burger -> a ranked list led by the pick; 'Hey, which one…' -> one pick, no reset", async () => {
  // r37: a dish ask shows up to 6 ranked one-dish cards (not a pick and 2 others); the lead is the pick and is named.
  // The one-pick answer is a highlight on a card on screen (or that one card), never a new search or a reset.
  const s = talk();
  const r1 = await s.say("Hey, I would like to get a burger today");
  assert.ok((r1.options?.length ?? 0) >= 2 && r1.options!.length <= 6, r1.text);
  assert.equal(r1.pick, r1.options![0]!.optionId);
  for (const o of r1.options!) assert.match(s.main(o).name, /burger/i);
  assert.ok(r1.text.includes(s.main(r1.options![0]!).name.replace(/\s*\([^)]*\)\s*$/, "")), r1.text);
  assert.doesNotMatch(r1.text, /\b\d+ fit\b/);
  assert.ok(r1.spoken && !/₹/.test(r1.spoken));
  fitReasons(r1);
  const r2 = await s.say("Hey, which one that you should think that I should try?");
  const one = r2.highlight ?? (r2.options?.length === 1 ? r2.options[0]!.optionId : undefined);
  assert.ok(one && r1.options!.some((o) => o.optionId === one), `one pick from the screen: ${r2.text}`);
  assert.doesNotMatch(r2.text, /Tell me what you feel like|missed that|say that again/);
  assert.equal(r2.suggestions?.[0], "Order this", "the first chip is the step toward the bill");
  assert.equal(r2.confirmation, undefined, "never ordered before the tap");
});

test("0006 conversation 2: 5 burgers is 5, top 5 is 5 (said differently), which one / just one is one", async () => {
  const s = talk();
  const a = await s.say("I want a burger. Can you recommend me 5 burgers?");
  assert.equal(a.options?.length, 5, a.text); // r37: the count asked is the cards shown (no separate `count` field)
  for (const o of a.options!) assert.match(s.main(o).name, /burger/i);
  assert.ok(a.options!.every((o) => o.dishes.find((d) => d.dishId === s.main(o).id)!.qty === 1), "one burger per card, never 5 of each");
  const b = await s.say("Can you recommend me top 5 burgers?");
  assert.equal(b.options?.length, 5);
  assert.notEqual(b.text, a.text, "never the same line twice");
  // r37: "which one" / "just one" names one card: a highlight on a card on screen, or one card.
  const oneOf = (r: AgentReply) => r.highlight ?? (r.options?.length === 1 ? r.options[0]!.optionId : undefined);
  const c = await s.say("Can you tell me which burger that should I order today?");
  assert.ok(oneOf(c), c.text);
  const d = await s.say("Just give me one burger that you think is the best for me today to try.");
  assert.ok(oneOf(d), d.text);
});

// --- Hero swap, why this, paging, greeting, cold start ---

test("Not this on the hero: a fresh unseen card takes its slot; twice -> what was off; undo puts it back", async () => {
  // r37: Not this swaps one fresh card into the same slot (decision 0010 / round 11), the rest stay; after two in a
  // row the reason row asks what was off (Too spicy / Too pricey / Different cuisine).
  const s = talk();
  const r1 = await s.say("show me biryani");
  const r2 = await s.send({ type: "dismiss", optionId: r1.pick! });
  assert.equal(r2.replaces, r1.pick);
  assert.equal(r2.options?.length, 1);
  const fresh = r2.options![0]!;
  assert.ok(!r1.options!.some((o) => o.optionId === fresh.optionId || o.dishes[0]!.dishId === fresh.dishes[0]!.dishId), "a card never on screen");
  assert.deepEqual(s.state().lastOptionIds, [fresh.optionId, ...r1.options!.slice(1).map((o) => o.optionId)], "same slot, the rest stay");
  const r3 = await s.send({ type: "dismiss", optionId: fresh.optionId });
  assert.ok(r3.actions?.some((a) => /pricey/i.test(a.label)), "what was off?");
  const u = await s.send({ type: "undo_dismiss", optionId: fresh.optionId });
  assert.equal(u.options?.[0]?.optionId, fresh.optionId, "undo puts the card back");
});

test("Why this? explains the pick from its own data; asked again never pretends to show cards; with nothing on screen it asks", async () => {
  // r37: after a More batch the batch's lead is the pick on screen, so "Why this?" explains that card from its
  // rating and orders (no new card). Asked again, it never opens with a line about cards it isn't showing. With
  // nothing on screen it says so (never the "food only" refusal: a why is a food question).
  const s = talk();
  await s.say("show me biryani");
  const m = await s.say("more");
  const w = await s.say("Why this?");
  const pick = m.options!.find((o) => o.optionId === (w.pick ?? m.pick))!;
  assert.ok(pick, w.text);
  assert.ok(w.text.includes(s.main(pick).name), w.text);
  assert.match(w.text, /rated \d\.\d|\d+ orders this week/, "its real numbers");
  assert.doesNotMatch(w.spoken ?? "", /\b\d{2}, on sample/, "a rating keeps its decimal point when spoken");
  for (let i = 0; i < 3; i++) {
    const again = await s.say("why this?");
    assert.ok(!again.options?.length, "a why is never a new card");
    assert.doesNotMatch(again.text, /^(Here are the options|Have a look at these|Here's what I have)\b/, `no cards, so no "here are" opener: ${again.text}`);
  }
  const cold = await talk().say("Why this?");
  assert.doesNotMatch(cold.text, /only help with food/i, `a why is not off-topic: ${cold.text}`);
  assert.ok((cold.ask?.options.length ?? cold.suggestions?.length ?? 0) >= 2, cold.text);
});

test("'more', '3 more' and 'show 3 more' stay the 0010 batch; Show 2 others after a pick adds at most 2", async () => {
  for (const t of ["more", "3 more", "show me 3 more"]) {
    const s = talk();
    await s.say("show me biryani");
    const m = await s.say(t);
    assert.ok(m.more, `${t}: a batch, not a pick (${m.text})`);
    assert.ok(!m.onePick);
  }
  const s = talk();
  const r1 = await s.say("show me biryani");
  await s.say("which one should I try?");
  const two = await s.say("show 2 others");
  const fresh = (two.options ?? []).filter((o) => !r1.options!.some((x) => x.optionId === o.optionId));
  assert.ok(fresh.length <= 2);
});

test("a greeting mid-thread keeps the thread; cold start asks with options and no cards", async () => {
  const s = talk();
  await s.say("show me burgers");
  const before = [...s.state().lastOptionIds];
  const h = await s.say("hey");
  assert.doesNotMatch(h.text, /Tell me what you feel like/);
  assert.deepEqual(s.state().lastOptionIds, before);
  const c = await talk().say("I'm hungry");
  assert.ok(c.ask && c.ask.options.length >= 2 && c.ask.options.length <= 6, c.text);
  assert.equal(c.options, undefined);
});

test("safety holds on every advisor answer: veg + peanut customer, a count list and a one pick", async () => {
  for (const t of ["show me 5 desserts", "which one should I try?", "show me burgers"]) {
    const s = talk("cus_demo");
    const r = await s.say(t);
    for (const o of r.options ?? [])
      for (const d of o.dishes.map((x) => s.orders.getDish(x.dishId)!)) {
        assert.equal(d.diet, "veg", `${t}: ${d.name}`);
        assert.ok(!d.allergens.includes("peanut"), `${t}: ${d.name}`);
      }
    assert.equal(r.confirmation, undefined, "never ordered without a tap");
  }
});
