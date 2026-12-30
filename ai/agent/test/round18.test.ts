// Round 18 (docs/research/0007, Sahil's candid test): why with trust numbers, refuse by name, a food question
// is a search, lines that follow the conversation, no sample label in sentences. Real seed, Wed 19:30 IST, rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, Dish, OptionCard, OrdersService } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { ackFor, composeWhy, rejectAsk, searchAsk, whyAsk, type Marker } from "../src/convo.ts";
import { parseRequest } from "../src/rules.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

async function realOrders(): Promise<OrdersService> {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  return createOrdersService({ now: () => NOW.getTime() });
}

async function talk(customerId = "cus_demo2") {
  const orders = await realOrders();
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const said: AgentReply[] = [];
  const say = async (text: string): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = res.conversationId;
    said.push(res.reply);
    return res.reply;
  };
  const main = (c: OptionCard): Dish => {
    const mains = c.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((mains[0] ?? c.dishes[0])!.dishId)!;
  };
  return { say, said, orders, main };
}

// ---------------------------------------------------------------------------
// Reading the words
// ---------------------------------------------------------------------------

test("why asks: Sahil's lines and the short ones are a why; a dish named is carried; 'why so expensive' is not", () => {
  assert.deepEqual(whyAsk("can you tell me why are you recommending me Kanda Bhaji burger?"), { name: "kanda bhaji burger" });
  assert.deepEqual(whyAsk("Why are you recommending me Kanda Bhaji burger?"), { name: "kanda bhaji burger" });
  for (const t of ["Why are you recommending me this dish?", "why this?", "why this one", "kyun?", "why did you pick it", "why should I get this"]) assert.deepEqual(whyAsk(t), {}, t);
  for (const t of ["why so expensive?", "why is it spicy?", "is it spicy?"]) assert.equal(whyAsk(t), undefined, t);
});

test("refusals by name: the dish words, and whether more was asked for; 'not this one' stays the plain Not this", () => {
  assert.deepEqual(rejectAsk("I don't want Kanda Bhaji burger. Can you recommend me more?"), { name: "kanda bhaji burger", more: true, pointed: false });
  assert.deepEqual(rejectAsk("I don't want Kanda Bhaji burger. Recommend me other."), { name: "kanda bhaji burger", more: true, pointed: false });
  assert.deepEqual(rejectAsk("not the kanda bhaji one"), { name: "kanda bhaji", more: false, pointed: true });
  assert.equal(rejectAsk("no kanda bhaji")?.name, "kanda bhaji");
  assert.equal(rejectAsk("not this one"), undefined);
  assert.equal(rejectAsk("I don't like this. Recommend me something else"), undefined);
});

test("food questions: a dish form named in a question is a search; a question about the card is not", () => {
  assert.equal(searchAsk("Any paneer burger that you have?", 2), "paneer burger");
  assert.equal(searchAsk("do you have paneer burger", 2), "paneer burger");
  assert.equal(searchAsk("is there any chicken biryani?", 2), "chicken biryani");
  for (const t of ["is it spicy?", "does this have nuts?", "is the burger spicy?", "is there egg in the burger?", "I want a burger"]) assert.equal(searchAsk(t, 2), undefined, t);
});

test("acknowledgements: what changed, in a few words", () => {
  const p = (t: string) => parseRequest(t, 2);
  const biryani = p("biryani");
  assert.equal(ackFor(biryani, { ...biryani, budgetPaise: 20000 }), "Under ₹200, then.");
  assert.equal(ackFor(biryani, { ...biryani, diet: "veg" }), "Veg it is.");
  assert.equal(ackFor(p("burger"), p("paneer burger")), "Paneer burgers, sure.");
  assert.equal(ackFor(p("burger"), p("biryani"), { earlier: ["biryani", "burger"] }), "Back to biryani.");
  assert.equal(ackFor(undefined, biryani), "", "the first ask needs no acknowledgement");
  assert.equal(ackFor(biryani, biryani), "", "nothing changed, nothing said");
});

test("why composer: strongest trust first, one taste marker last, the kitchen's rating and on-time read as one, nothing said twice", () => {
  const ms: Marker[] = [
    { key: "orders", weight: 10, about: "dish", text: "It's the most ordered dish at Mumbai Vada Pav Co.: 400 orders this week" },
    { key: "rating", weight: 7, about: "dish", text: "People rate it 4.4 from 3,000" },
    { key: "place", weight: 5, about: "place", kitchen: "Mumbai Vada Pav Co.", text: "Mumbai Vada Pav Co. itself is rated 4.4 by 8,580 people" },
    { key: "spice", weight: 4.6, about: "you", text: "it's the medium heat you like" },
    { key: "ontime", weight: 3.5, about: "place", kitchen: "Mumbai Vada Pav Co.", text: "88% of Mumbai Vada Pav Co.'s orders arrive on time" },
  ];
  const a = composeWhy(ms, new Set(), 0)!;
  assert.equal(a.text, "It's the most ordered dish at Mumbai Vada Pav Co.: 400 orders this week. People rate it 4.4 from 3,000, and it's the medium heat you like.");
  const b = composeWhy(ms, new Set(a.used), 0)!;
  assert.equal(b.text, "Mumbai Vada Pav Co. is rated 4.4 by 8,580 people, and 88% of its orders arrive on time.");
  assert.equal(composeWhy(ms, new Set([...a.used, ...b.used]), 0), undefined);
});

// ---------------------------------------------------------------------------
// Sahil's sequence, end to end
// ---------------------------------------------------------------------------

test("0007 burger: why answers with this dish's and this place's real numbers, twice without repeating", async () => {
  // r37: the lead is the top of the ranking (fit, then rating, popularity, price, ETA), so it is no longer the Kanda
  // Bhaji Burger; the customer asks why by the lead's own name. The why is about that card, from its real numbers,
  // never a new search for the name.
  const { say, main } = await talk();
  const r1 = await say("I would like to have a burger today");
  const hero = main(r1.options![0]!);
  assert.doesNotMatch(r1.text, /sample|It's what they sell most/);
  assert.match(r1.text, new RegExp(`${hero.ordersThisWeek} orders this week|rated ${hero.rating}`));
  const w1 = await say(`So can you tell me why are you recommending me ${hero.name}?`);
  assert.ok(!w1.options?.length || (w1.options.length === 1 && w1.options[0]!.optionId === r1.pick), `about the lead card, not a new search: ${w1.text}`);
  assert.ok(w1.text.includes(hero.name), w1.text);
  assert.match(w1.text, new RegExp(`${hero.ordersThisWeek} orders this week|${hero.rating}`));
  assert.doesNotMatch(w1.text, /^(?:Try|Still|My pick)/);
  const w2 = await say(`Why are you recommending me ${hero.name}?`);
  assert.ok(!w2.options?.length || (w2.options.length === 1 && w2.options[0]!.optionId === r1.pick), `still about the lead: ${w2.text}`);
  assert.match(w2.text, new RegExp(`${hero.ordersThisWeek} orders this week|${hero.rating}`));
  for (const r of [r1, w1, w2]) {
    assert.doesNotMatch(r.text, /sample/i);
    assert.doesNotMatch(r.spoken ?? "", /sample|₹/i);
  }
});

test("0007 burger: refusing the Kanda Bhaji burger by name drops it for the thread, says so, and the paneer question is a search", async () => {
  const { say, main } = await talk();
  await say("I would like to have a burger today");
  const no1 = await say("Okay, I don't want Kanda Bhaji burger. Can you recommend me more?");
  assert.match(no1.text, /^No Kanda Bhaji Burger, then\. /);
  // r37: "recommend me more" after the refusal is a request: burgers come, never "say that again".
  assert.ok(no1.options?.length, `cards after 'recommend me more': ${no1.text}`);
  const pick = no1.options!.find((o) => o.optionId === no1.pick)!;
  assert.doesNotMatch(main(pick).name, /Kanda Bhaji/);
  for (const o of no1.options ?? []) assert.doesNotMatch(main(o).name, /Kanda Bhaji Burger/);
  const no2 = await say("I don't want Kanda Bhaji burger. Recommend me other.");
  // r37: no fixed "already gone" wording; the refusal holds and other burgers come.
  assert.ok(no2.options?.length, `cards after 'recommend me other': ${no2.text}`);
  for (const o of no2.options ?? []) assert.doesNotMatch(main(o).name, /Kanda Bhaji Burger/);
  const q = await say("Okay, any paneer burger that you have?");
  // Part 4 (cuts): no count opener ("Yes, 12 paneer burgers near you."); the paneer burgers are the answer.
  assert.ok(q.options?.length && /paneer/i.test(q.text), q.text);
  assert.ok(q.options!.length >= 1 && q.options!.every((o) => /paneer/i.test(main(o).name)), "every card is a paneer burger");
  const five = await say("Okay, give me top 5 veg burgers.");
  assert.equal(five.options?.length, 5);
  for (const o of five.options!) assert.doesNotMatch(main(o).name, /Kanda Bhaji Burger/, "refused by name stays out");
});

test("0007 biryani: the budget is acknowledged, and 'why this dish' answers why with its numbers, not 'Still on biryani'", async () => {
  const { say, main } = await talk();
  await say("Okay, let's restart. Help me get a biryani.");
  const b = await say("My budget is under 200.");
  // r37: the budget is said back ("under ₹200", spoken "200 rupees"); "in total" only at the final confirm. It still
  // holds on the whole bill.
  assert.match(b.text, /\bunder ₹200\b/i);
  assert.doesNotMatch(b.text, /in total/i);
  assert.ok(b.options!.every((o) => o.bill.grandTotalPaise <= 20000));
  const hero = main(b.options![0]!);
  const w = await say("Why are you recommending me this dish?");
  assert.doesNotMatch(w.text, /^Still on/);
  assert.match(w.text, new RegExp(`${hero.ordersThisWeek} orders this week|${hero.rating}`));
  // r37: asked again, each why is about the same card from its data, and never opens as if it showed new cards.
  for (const t of ["why this?", "kyun?", "kyun?"]) {
    const x = await say(t);
    assert.ok(!x.options?.length, "a why is never a new card");
    assert.doesNotMatch(x.text, /^(Here are the options|Have a look at these|Here's what I have)\b/, `no cards, so no "here are" opener: ${x.text}`);
  }
  const veg = await say("Help me with veg biryani.");
  assert.match(veg.text, /\bveg\b/i); // r37: no "Veg it is." template; the line says veg and every card is veg
  for (const o of veg.options ?? []) assert.equal(main(o).diet, "veg", main(o).name);
});

test("a named why for a dish not on screen: about that dish if found, never praise for one the customer can't eat, else can't find", async () => {
  const s = await talk("cus_demo2");
  await s.say("I would like to have a burger today");
  const none = await s.say("why are you recommending me the unicorn burger?");
  assert.match(none.text, /can't find/);
  assert.ok(!none.options?.length);
  const veg = await talk("cus_demo");
  await veg.say("biryani");
  const bc = await veg.say("Why are you recommending me butter chicken?");
  assert.match(bc.text, /wouldn't pick|can't find/);
  assert.ok(!bc.options?.length);
});

test("a question about the card stays an answer; 'no onion' and 'I don't want chicken' stay rules, not a refusal of one card", async () => {
  const s = await talk();
  await s.say("I would like to have a burger today");
  const a = await s.say("is it spicy?");
  assert.equal(a.answer?.kind, "spice");
  const s2 = await talk();
  await s2.say("I would like to have a burger today");
  const c = await s2.say("I don't want chicken");
  assert.doesNotMatch(c.text, /^No Chicken/);
  for (const o of c.options ?? []) assert.doesNotMatch(s2.main(o).name, /chicken/i);
});

test("lines vary: consecutive answers never open with the same sentence, and spoken never says ₹ or sample", async () => {
  const { say, said } = await talk();
  for (const t of ["burger", "veg burger", "biryani", "under 300", "pizza", "back to biryani", "milder"]) await say(t);
  const first = (t: string) => t.split(/(?<=[.?])\s+(?=[A-Z])/)[0];
  for (let i = 1; i < said.length; i++) assert.notEqual(first(said[i]!.text), first(said[i - 1]!.text), said[i]!.text);
  for (const r of said) {
    assert.doesNotMatch(r.text, /sample/i);
    assert.doesNotMatch(r.spoken ?? "", /sample|₹/);
  }
});

// ---------------------------------------------------------------------------
// Round 18 review (Carmack): acknowledgements only for real changes, the diet in the count line, voice ₹,
// "already gone" with cards, and the open sheet never swallowing a why, a search or a refusal.
// ---------------------------------------------------------------------------


test("review: a budget is spoken '200 rupees', and a second refusal brings the next cards", async () => {
  const { say, main } = await talk();
  await say("Help me get a biryani");
  const b = await say("My budget is under 200");
  // r37: prices are spoken as "N rupees"; "in total" only at the final confirm.
  assert.match(b.spoken ?? "", /\bunder 200 rupees\b/i);
  assert.doesNotMatch(b.spoken ?? "", /in total/i);
  await say("I would like to have a burger today");
  await say("I don't want Kanda Bhaji burger. Can you recommend me more?");
  const no2 = await say("I don't want Kanda Bhaji burger. Recommend me other.");
  // r37: no fixed "already gone" sentence; the second refusal still brings the next cards and names the first.
  assert.ok((no2.options?.length ?? 0) >= 1, `cards after a second refusal: ${no2.text}`);
  assert.match(no2.text, new RegExp(main(no2.options![0]!).name));
  for (const o of no2.options!) assert.doesNotMatch(main(o).name, /Kanda Bhaji Burger/);
});

test("review: with a sheet open, a why is about the sheet's card, a food question is a search, 'any nuts in it?' stays on the dish", async () => {
  const orders = await realOrders();
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  const r1 = await agent.handleTurn({ customerId: "cus_demo2", input: { type: "text", text: "I would like to have a burger today" } });
  const conv = r1.conversationId;
  const second = r1.reply.runnerUps![0]!;
  const say = async (text: string, optionId: string) => (await agent.handleTurn({ customerId: "cus_demo2", conversationId: conv, input: { type: "text", text, focus: { optionId } } })).reply;
  const w = await say("Why are you recommending me this dish?", second);
  // r37: no highlight required; the why must be about the sheet's card (its name in the line), not the lead.
  const secondCard = r1.reply.options!.find((o) => o.optionId === second)!;
  assert.ok(w.highlight === second || w.text.includes(orders.getDish(secondCard.dishes[0]!.dishId)!.name), `about the sheet's card: ${w.text}`);
  assert.ok(!w.answer, "a why is the advisor's answer, not a dish question");
  const q = await say("Any paneer burger that you have?", second);
  // Part 4 (cuts): no "Yes, N … near you." opener; the search answers with paneer burgers.
  assert.ok(q.options?.length && /paneer/i.test(q.text), q.text);
  const n = await say("any nuts in it?", q.options![0]!.optionId);
  assert.ok(n.answer, `a dish question stays on the dish: ${n.text}`);
});
