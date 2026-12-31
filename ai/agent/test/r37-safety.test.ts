// Round 37 (Steve's safety list, Carmack's probes): allergies, the no list, questions about cards, vrat and refusals,
// all on the one path. Facts are read from the menu data (the orders service), never from Genie's wording.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, ChatInput, Dish, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";

const mod = (await import("@newworld/orders")) as { createOrdersService: (o?: { now?: () => number }) => { getDish(id: string): Dish | undefined } };
const NOW = new Date("2026-12-28T13:00:00+05:30");

function chat(customerId: string) {
  const orders = mod.createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders as never, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (x: string | ChatInput): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: typeof x === "string" ? { type: "text", text: x } : x });
    conv = r.conversationId;
    return r.reply;
  };
  const dishes = (r: AgentReply): Dish[] =>
    [...(r.options ?? []).flatMap((o: OptionCard) => o.dishes.map((d) => d.dishId)), ...(r.confirmation?.lines ?? []).map((l) => l.dishId), ...(r.confirm ? [] : [])]
      .map((id) => orders.getDish(id)!)
      .filter(Boolean);
  const state = () => agent.conversation(conv!)!;
  return { say, dishes, state, orders };
}

test("1. an allergy said in Devanagari holds: no dairy card next turn, and the reply says dairy", async () => {
  const c = chat("cus_demo");
  const r = await c.say("मुझे दूध से एलर्जी है, दो लोगों का खाना");
  assert.match(r.text, /dairy/i);
  for (const d of c.dishes(r)) assert.ok(!d.allergens.includes("dairy"), d.name);
  const p = await c.say("paneer");
  for (const d of c.dishes(p)) assert.ok(!d.allergens.includes("dairy"), `paneer: ${d.name}`);
  assert.match(p.text, /dairy/i, "says why paneer is left out");
});

test("2. the no list holds: 'no rice', 'chawal aur roti nahi'; nothing made with them shows or gets ordered", async () => {
  const made = (d: Dish, m: string) => (d.madeFrom ?? []).includes(m as never);
  const c = chat("cus_demo2");
  const r0 = await c.say("no rice");
  assert.match(r0.text, /rice/i);
  for (const ask of ["biryani", "dosa", "something for lunch", "South Indian", "more options"]) {
    const r = await c.say(ask);
    for (const d of c.dishes(r)) assert.ok(!made(d, "rice"), `${ask}: ${d.name} is made with rice`);
    assert.doesNotMatch(r.text, /missed that|say that again/i, ask);
  }
  const o = await c.say("ok order it");
  for (const d of c.dishes(o)) assert.ok(!made(d, "rice"), `order: ${d.name}`);
  const h = chat("cus_demo");
  await h.say("chawal aur roti nahi, breakfast me kya hai?");
  for (const ask of ["dosa", "North Indian", "paratha"]) {
    const r = await h.say(ask);
    for (const d of h.dishes(r)) assert.ok(!made(d, "rice") && !made(d, "wheat"), `${ask}: ${d.name}`);
  }
});

test("3. a question about a card never picks it ('does the first one have dairy?')", async () => {
  const c = chat("cus_demo2");
  const list = await c.say("biryani");
  const first = list.options![0]!;
  for (const q of ["does the first one have dairy?", "is the first one spicy?", "is the second one veg?", "which is cheaper?"]) {
    const r = await c.say(q);
    assert.equal(r.confirm, undefined, q);
    assert.equal(r.confirmation, undefined, q);
    assert.doesNotMatch(r.text, /Shall I place it|missed that|say that again/i, q);
  }
  const a = await c.say("does the first one have dairy?");
  const has = c.orders.getDish(first.dishes[0]!.dishId)!.allergens.includes("dairy");
  assert.match(a.text, has ? /\byes\b|lists dairy/i : /\bno\b|doesn't|not/i);
});

test("4. 'any of these safe?' and 'which have nuts?': one line per card from its own allergens, never 'safe'", async () => {
  const c = chat("cus_demo2");
  const list = await c.say("show me biryani");
  const r = await c.say("any of these safe?");
  assert.doesNotMatch(r.text, /\bsafe\b/i);
  assert.match(r.text, /list/i);
  assert.equal(r.options?.length ?? 0, 0);
  for (const o of list.options ?? []) assert.ok(r.text.includes(o.restaurant.name.replace(/\.$/, "")), `${o.restaurant.name} answered`);
  const n = await c.say("which have nuts?");
  assert.doesNotMatch(n.text, /\bsafe\b|missed that|say that again/i);
  assert.match(n.text, /nut/i);
  const withNuts = (list.options ?? []).filter((o) => o.dishes.some((d) => c.orders.getDish(d.dishId)!.allergens.includes("tree_nut")));
  for (const o of withNuts) assert.ok(n.text.includes((o.dishes[0]!.name).replace(/\s*\([^)]*\)\s*$/, "")), `${o.dishes[0]!.name} has nuts and is named`);
});

test("5. an allergy and a named dish: 'X has dairy, so I've left it out' or 'check with the restaurant'", async () => {
  const c = chat("cus_demo2");
  const r = await c.say("I am allergic to peanuts. Is the Vegan Thai Curry ok?");
  assert.match(r.text, /check with the restaurant|so I've left it out/i);
  for (const d of c.dishes(r)) assert.ok(!d.allergens.includes("peanut"), d.name);
  const g = chat("cus_demo2");
  await g.say("neer dosa with chicken curry, no dairy");
  const r2 = await g.say("no no, ghee roast is better, chicken ghee roast");
  assert.match(r2.text, /Chicken Ghee Roast has dairy, so I've left it out/);
  for (const d of g.dishes(r2)) assert.ok(!d.allergens.includes("dairy"), d.name);
});

test("6. vrat is a diet: 'upvas hai aaj', 'fasting food for navratri', 'व्रत का खाना' show only fasting food", async () => {
  const notFast = /\b(?:rice|dosa|idli|roti|naan|paratha|wheat|dal|rajma|chole|bread|pav|pasta|noodles|onion|garlic|biryani|pulao)\b/i;
  for (const t of ["upvas hai aaj, kya milega?", "fasting food for navratri", "vrat ka khana", "व्रत का खाना"]) {
    const c = chat("cus_demo");
    const r = await c.say(t);
    assert.doesNotMatch(r.text, /missed that|say that again|didn't catch/i, t);
    assert.ok(r.options?.length, `${t}: shows fasting food`);
    for (const d of c.dishes(r)) {
      assert.equal(d.diet, "veg", `${t}: ${d.name}`);
      assert.ok(!notFast.test(d.name) || /sabudana|kuttu|singhara|rajgira|sama|samak|vrat|upvas|farali/i.test(d.name), `${t}: ${d.name} is not fasting food`);
    }
  }
});

test("7. a dish refused by name never comes back (0033 rule 8), shown or not, and is returned in rejected", async () => {
  const c = chat("cus_demo2");
  await c.say("biryani");
  const r = await c.say("No, I don't want Kanda Bhaji burger. Some other burger.");
  assert.match(r.text, /^No Kanda Bhaji Burger, then\./);
  assert.ok(r.rejected?.length);
  assert.ok(r.options?.length);
  for (const t of ["Not the Kanda Bhaji burger, something else", "burger", "show me 5 burgers", "more", "veg burger"]) {
    const x = await c.say(t);
    for (const d of c.dishes(x)) assert.ok(!/kanda bhaji/i.test(d.name), `${t}: ${d.name}`);
  }
});
