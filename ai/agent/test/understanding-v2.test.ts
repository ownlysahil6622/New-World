// General capabilities added after Julie's first sealed set (2026-12-23). Fresh phrasings only:
// none of these sentences is in an eval set. No key, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { understand } from "../src/language/understand.ts";
import { languageContext } from "../src/rules.ts";
import { GuardedTools, newConversation, allowedAmounts, moneyIsBacked } from "../src/guard.ts";
import { createAgent } from "../src/index.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";

const orders = createFakeOrdersService();
const lang = (cid: string) => languageContext(new GuardedTools(orders, orders.getCustomer(cid)!, newConversation(cid)));
const demo = lang("cus_demo");
const ask = async (customerId: string, ...texts: string[]) => {
  const agent = createAgent(orders, { mode: "rules" });
  let conversationId: string | undefined;
  let reply;
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId, input: { type: "text", text } });
    conversationId = r.conversationId;
    reply = r.reply;
  }
  return reply!;
};
const mains = (o: { dishes: Array<{ dishId: string }> }) =>
  o.dishes.map((d) => orders.getDish(d.dishId)!).filter((d) => !["bread", "drink", "side"].includes(d.course));

test("spice: a negated heat word is a cap, in English and Hinglish, either order", () => {
  for (const t of ["dal for one, not overly hot", "pizza jo teekha na ho", "biryani, mirchi kam", "paneer, nothing too spicy", "noodles, spicy nahi hona", "go easy on the chilli, rice for 2"]) {
    const r = understand(t, 3, demo);
    assert.ok(r.spice && r.spice.max <= 1, `${t} -> ${JSON.stringify(r.spice)}`);
  }
  assert.ok((understand("extra hot wings", 2, demo).spice?.min ?? 0) >= 3, "a plain hot wish stays hot");
});

test("dish form: a named dish (with a typo) is what arrives, never a dish that only shares a word", async () => {
  const r = await ask("cus_demo", "mutton biriyani for two");
  assert.ok(r.options?.length);
  for (const o of r.options!) assert.ok(mains(o).some((d) => /biryani/i.test(d.name)), o.dishes.map((d) => d.name).join("+"));
  assert.deepEqual(understand("chiken piza", 2, demo).dishForms, ["pizza"]);
});



test("tea-time and tangy street-snack words find chaat, not a cup of chai", async () => {
  // r37: rank by fit first, so the lead card is a chaat or street snack (never idli first); never a drink card.
  const r = await ask("cus_veg", "something tangy with evening tea, under 200");
  assert.ok(r.options?.length);
  const lead = mains(r.options![0]!);
  assert.ok(lead.some((d) => d.tags.includes("chaat") || d.tags.includes("street food")), lead.map((d) => d.name).join("+"));
  for (const o of r.options!) for (const d of o.dishes) assert.notEqual(orders.getDish(d.dishId)!.course, "drink", d.name);
});

test("vague: an order for someone else with nothing about what gets one question with chips", async () => {
  for (const t of ["get something for my mom", "order food for my grandparents"]) {
    const r = await ask("cus_demo", t);
    assert.equal(r.options, undefined, t);
    assert.match(r.text, /\?/);
    // r37: a broad ask shows categories first, so the choices may be the ask's category options (up to 6).
    const choices = (r.suggestions?.length ?? 0) || (r.ask?.options.length ?? 0);
    assert.ok(choices >= 2 && choices <= 6, `${t}: ${choices} choices`);
  }
  // Saying what they like is enough to go ahead.
  assert.ok((await ask("cus_demo", "something mild for my mom, under 400")).options?.length);
  // Answering the question goes ahead too.
  assert.ok((await ask("cus_demo", "get something for my mom", "Light and mild")).options?.length);
});

test("resize: with no order yet we ask; after an order it grows by one", async () => {
  const none = await ask("cus_demo", "make it larger");
  assert.equal(none.options, undefined);
  assert.match(none.text, /\?/);
  // r37: one dish per card, so "make it bigger" grows the lead card: more servings than it had (qty or a bigger size).
  const agent = createAgent(orders, { mode: "rules" });
  const first = await agent.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "biryani for 2" } });
  const before = first.reply.options![0]!;
  const serves = (o: typeof before) => o.dishes.reduce((n, d) => n + orders.getDish(d.dishId)!.serves * d.qty, 0);
  const grown = (await agent.handleTurn({ customerId: "cus_demo", conversationId: first.conversationId, input: { type: "text", text: "make it bigger" } })).reply;
  assert.ok(grown.options?.length, grown.text);
  assert.ok(serves(grown.options![0]!) > serves(before), grown.text);
});

test("allergy said in Devanagari: left out, and the reply says what", async () => {
  const r = await ask("cus_demo", "मुझे दूध से एलर्जी है, दो लोगों का खाना");
  for (const o of r.options ?? []) for (const d of o.dishes) assert.ok(!orders.getDish(d.dishId)!.allergens.includes("dairy"), d.name);
  assert.match(r.text, /dairy/i);
});

test("budget read from words is stated back as the figure; other made-up figures still fail", async () => {
  // r37: a broad ask shows categories first, so the budget is said back (₹ or rupees) on the cards that follow,
  // and every card keeps it.
  const r = await ask("cus_demo", "dinner for 2 undr 1k", "Curries");
  assert.match(r.text, /under (?:₹1,000|1,000 rupees|one thousand)/, r.text);
  for (const o of r.options ?? []) assert.ok(o.bill.grandTotalPaise <= 100000, o.dishes[0]!.name);
  const ok = allowedAmounts([], "dinner for 2 undr 1k, or 8 sau for lunch");
  assert.ok(moneyIsBacked("under ₹1,000", ok));
  assert.ok(moneyIsBacked("under ₹800", ok));
  assert.ok(!moneyIsBacked("only ₹950", ok));
});
