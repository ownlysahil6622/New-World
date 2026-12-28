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

test("0006 conversation 1: burger -> a pick and 2 others with reasons; 'Hey, which one…' -> one pick, no reset", async () => {
  const s = talk();
  const r1 = await s.say("Hey, I would like to get a burger today");
  assert.equal(r1.options?.length, 3, r1.text);
  assert.equal(r1.pick, r1.options![0]!.optionId);
  assert.equal(r1.runnerUps?.length, 2);
  assert.match(r1.text, new RegExp(s.main(r1.options![0]!).name));
  assert.doesNotMatch(r1.text, /\b\d+ fit\b/);
  for (const o of r1.options!) assert.ok(o.reasons?.length, `${o.headline} has a reason`);
  assert.ok(r1.spoken && !/₹/.test(r1.spoken));
  fitReasons(r1);
  const r2 = await s.say("Hey, which one that you should think that I should try?");
  assert.equal(r2.onePick, true, r2.text);
  assert.equal(r2.options?.length, 1);
  assert.equal(r2.options![0]!.optionId, r1.pick, "the pick from the screen");
  assert.doesNotMatch(r2.text, /Tell me what you feel like/);
  // Round 24 (0019 #7): the first chip is the step toward the bill.
  assert.deepEqual(r2.suggestions, ["Order this", "Something else", "Why this?", "Show 2 others"]);
  assert.ok(!(r2.actions ?? []).some((a) => /order this/i.test(a.label)), "Order is on the card, not a chip");
});

test("0006 conversation 2: 5 burgers is 5, top 5 is 5 (said differently), which one / just one is one", async () => {
  const s = talk();
  const a = await s.say("I want a burger. Can you recommend me 5 burgers?");
  assert.equal(a.options?.length, 5, a.text);
  assert.equal(a.count, 5);
  for (const o of a.options!) assert.match(s.main(o).name, /burger/i);
  assert.ok(a.options!.every((o) => o.dishes.find((d) => d.dishId === s.main(o).id)!.qty === 1), "one burger per card, never 5 of each");
  const b = await s.say("Can you recommend me top 5 burgers?");
  assert.equal(b.options?.length, 5);
  assert.notEqual(b.text, a.text, "never the same line twice");
  const c = await s.say("Can you tell me which burger that should I order today?");
  assert.equal(c.options?.length, 1, c.text);
  assert.equal(c.onePick, true);
  const d = await s.say("Just give me one burger that you think is the best for me today to try.");
  assert.equal(d.options?.length, 1, d.text);
  assert.match(d.spoken ?? "", /I'd get/);
});

// --- Hero swap, why this, paging, greeting, cold start ---

test("Not this on the hero: runner-up 1 is the pick, options[0] is a fresh unseen card; twice -> one question", async () => {
  const s = talk();
  const r1 = await s.say("show me biryani");
  const r2 = await s.send({ type: "dismiss", optionId: r1.pick! });
  assert.equal(r2.replaces, r1.pick);
  assert.equal(r2.pick, r1.runnerUps![0]);
  assert.ok(!r1.options!.some((o) => o.optionId === r2.options![0]!.optionId), "options[0] was never on screen");
  assert.deepEqual(s.state().lastOptionIds, [r2.pick, ...r2.runnerUps!]);
  assert.ok(!(r2.options!.find((o) => o.optionId === r2.pick)!.reasons ?? []).some((x) => x.kind === "contrast"), "the new pick has its own reasons");
  const r3 = await s.send({ type: "dismiss", optionId: r2.pick! });
  assert.ok(r3.ask?.options.some((o) => /pricey/i.test(o.label)), "what was off?");
  const u = await s.send({ type: "undo_dismiss", optionId: r2.pick! });
  assert.equal(u.options?.[0]?.optionId, r2.pick, "undo puts the pick back");
});

test("Why this? explains the hero (even after a More batch); twice is one short line; with nothing on screen it asks", async () => {
  const s = talk();
  const r1 = await s.say("show me biryani");
  await s.say("more");
  const w = await s.say("Why this?");
  assert.equal(w.options?.length, 1);
  assert.equal(w.options![0]!.optionId, r1.pick, "the hero, not the first of the batch");
  assert.equal(w.replaces, r1.pick);
  assert.match(w.spoken ?? "", new RegExp(s.main(w.options![0]!).name.slice(0, 10)));
  assert.doesNotMatch(w.spoken ?? "", /\b\d{2}, on sample/, "a rating keeps its decimal point when spoken");
  // Round 18 (0007 #7): asked again, the markers not said yet (never the same reply); then a short end line.
  const w2 = await s.say("why this?");
  assert.notEqual(w2.text, w.text);
  const w3 = await s.say("why this?");
  const w4 = await s.say("why this?");
  assert.ok([w2, w3, w4].some((x) => /That's all I've got|That's everything I know|Nothing more to add/.test(x.text)), w3.text);
  assert.notEqual(w4.text, w3.text);
  const cold = await talk().say("Why this?");
  assert.ok(cold.ask && cold.ask.options.length >= 2, cold.text);
  assert.match(cold.text, /Nothing on screen yet/);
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
