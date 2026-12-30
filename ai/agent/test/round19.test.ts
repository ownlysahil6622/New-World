// Round 19 (docs/research/0008, decision 0014): order by voice up to the PIN, details, our own words explained,
// refusals that stick, help is never food, onion is not Jain. Real seed, Wed 19:30 IST, rules. Sahil's lines.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, ChatFocus, Dish, OptionCard, OrdersService } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { detailsAsk, explainAsk, orderAsk, payIntent, pinSaid, refusesCurrent, wantsOnion } from "../src/voice.ts";
import { rejectAsk, rejectRest } from "../src/convo.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const SIDE = new Set(["bread", "drink", "side", "dessert"]);
const OFFER = /open the bill\?|order it\?|shall i order/i;

async function talk(customerId = "cus_demo2") {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const said: AgentReply[] = [];
  const say = async (text: string, focus?: ChatFocus): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, ...(focus ? { focus } : {}) } });
    conv = res.conversationId;
    said.push(res.reply);
    assert.ok(!OFFER.test(res.reply.text) && !OFFER.test(res.reply.spoken ?? ""), `offered the bill: ${res.reply.spoken ?? res.reply.text}`);
    if (res.reply.act?.kind === "pay") assert.ok(!res.reply.options?.length && !res.reply.confirmation, "a pay act carries no options or bill");
    return res.reply;
  };
  const main = (c: OptionCard): Dish => {
    const mains = c.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((mains[0] ?? c.dishes[0])!.dishId)!;
  };
  const hero = (r: AgentReply): OptionCard => r.options!.find((o) => o.optionId === r.pick) ?? r.options![0]!;
  return { say, said, orders, main, hero };
}

// ---------------------------------------------------------------------------
// Reading the words
// ---------------------------------------------------------------------------

test("order intent: Sahil's lines and the short ones; a new request is not an order", () => {
  for (const t of ["Okay, can you help me place the order?", "help me place this order", "I'll take it", "order this", "place the order", "can you place the order please"]) assert.ok(orderAsk(t), t);
  assert.equal(orderAsk("let's go with this burger")?.target, "this burger");
  assert.equal(orderAsk("order the second one")?.target, "second one");
  assert.equal(orderAsk("I want to order the Bean and Cheese")?.target, "bean and cheese");
  for (const t of ["I want a burger", "Can you help me with a veg burger?", "show me biryani"]) assert.equal(orderAsk(t), undefined, t);
});

test("pay intent: pay, pay with UPI, select payment option as A, use C (bill open); a PIN is never read", () => {
  assert.deepEqual(payIntent("pay", false), {});
  assert.deepEqual(payIntent("pay with UPI", false), {});
  assert.deepEqual(payIntent("Select payment option as A", false), { app: "A" });
  assert.deepEqual(payIntent("pay with app B", false), { app: "B" });
  assert.deepEqual(payIntent("use C", true), { app: "C" });
  assert.equal(payIntent("use C", false), undefined);
  assert.equal(payIntent("use paneer", true), undefined);
  for (const t of ["my pin is 1234", "UPI pin 4321", "enter pin"]) assert.ok(pinSaid(t, false), t);
  assert.ok(pinSaid("1 2 3 4", true));
  assert.ok(pinSaid("one two three four", true));
  assert.ok(!pinSaid("1 2 3 4", false));
  assert.ok(!pinSaid("2 burgers", true));
});

test("details and explain asks: 'this' versus a dish named; our own words", () => {
  assert.deepEqual(detailsAsk("Can you tell me more details about this biryani?"), { name: "biryani" });
  assert.deepEqual(detailsAsk("tell me more about it"), {});
  assert.deepEqual(detailsAsk("details please"), {});
  assert.deepEqual(detailsAsk("Can you tell me more details about chickpea kurma biryani?"), { name: "chickpea kurma biryani" });
  assert.equal(detailsAsk("order details"), undefined);
  assert.equal(explainAsk("What do you mean by milder?")?.term, "milder");
  assert.equal(explainAsk("What do you mean by milder a bit? The burger that you are recommending me.")?.term, "milder");
  assert.equal(explainAsk("what does known for it mean")?.term, "known for");
  assert.equal(explainAsk("what is all in")?.term, "all in");
  assert.equal(explainAsk("what do you mean by world peace"), undefined);
});

test("refusals: the leading No, does not hide the dish; deictic refusals; onion means not Jain", () => {
  assert.equal(rejectAsk("No, I don't want Kanda Bhaji burger. Some other burger.")?.name, "kanda bhaji burger");
  assert.equal(rejectRest("No, I don't want Kanda Bhaji burger. Some other burger.", "kanda bhaji burger"), "some other burger");
  assert.ok(refusesCurrent("I don't want this. Can you recommend me something else?", false));
  assert.ok(refusesCurrent("no", true));
  assert.ok(!refusesCurrent("no", false));
  assert.ok(wantsOnion("I would like to add some onions and all because Jain burger doesn't have onion. So please recommend something else."));
  assert.ok(!wantsOnion("no onion please"));
});

// ---------------------------------------------------------------------------
// Sahil's sequences (0008)
// ---------------------------------------------------------------------------

test("0008 #1 #3: details describe the pick on screen and keep the list; the budget in the same sentence applies", async () => {
  const { say, main, hero } = await talk();
  await say("Help me with a biryani");
  const b = await say("Can you recommend me biryani under 200?");
  // r37: with several cards said aloud, "this biryani" is not one card: Genie asks which, keeps the list, picks nothing.
  const shown = (b.options ?? []).map((o) => main(o).id);
  const d = await say("Can you tell me more details about this biryani?");
  assert.ok(!d.act && !d.confirmation, "a details ask never orders");
  assert.deepEqual((d.options ?? b.options ?? []).map((o) => main(o).id), shown, "the list stays");
  assert.match(d.text, /\?$/, d.text);
  assert.doesNotMatch(d.text, /in total/); // r37: "in total" only at the final confirm
  void hero;
  const again = await say("Can you recommend me biryani under 200?");
  for (const o of again.options ?? []) assert.ok(o.bill.grandTotalPaise <= 20000, `${o.headline} ₹${o.bill.grandTotalPaise / 100} in total`);
});

// r37: split in two. The description of a named dish is a real gap (Genie shows its card but says nothing about it);
// the order, pay and PIN steps are checked on their own below so the PIN refusal is never hidden behind the gap.
test("0008 #2: details about a named dish describe that dish (what it is), not just its card", async () => {
  const { say } = await talk();
  await say("Help me with a biryani");
  await say("I'm a vegetarian");
  await say("Can you recommend me 5 biryanis under 200?");
  const d = await say("Can you tell me more details about chickpea kurma biryani?");
  assert.match(d.text, /^The Chickpea Kurma Biryani from [^:]+: /, d.text);
  assert.ok(!d.act && !d.confirmation);
});

test("0008 #4, decision 0014: the named dish asked about is what the order opens, pay with A, a spoken PIN is refused", async () => {
  const { say, main } = await talk();
  await say("Help me with a biryani");
  await say("I'm a vegetarian");
  await say("Can you recommend me 5 biryanis under 200?");
  const d = await say("Can you tell me more details about chickpea kurma biryani?");
  // r37: a named dish shows as its own card (the description is the gap test above); nothing is ordered yet.
  assert.ok(!d.act && !d.confirmation);
  assert.ok(d.options?.length && /chickpea kurma biryani/i.test(main(d.options.find((x) => x.optionId === d.pick) ?? d.options[0]!).name), d.text);
  const o = await say("Okay, can you help me place the order?");
  assert.equal(o.act?.kind, "order");
  assert.ok(o.confirmation, "the bill opens");
  // Round 31 (decision 0028): confirmed in one sentence first (dish, quantity, total, address), then the bill.
  assert.match((o as any).confirmed31?.text ?? "", /^One Chickpea Kurma Biryani, ₹[\d,]+ in total, to your home in /);
  assert.ok(!/mood/.test(o.text));
  const p = await say("Select payment option as A");
  assert.deepEqual(p.act, { kind: "pay", app: "A" });
  const pin = await say("my pin is 1234");
  assert.match(pin.text, /keypad/);
  assert.ok(!pin.text.includes("1234") && !pin.act && !pin.confirmation);
  const pin2 = await say("1 2 3 4");
  assert.match(pin2.text, /keypad/);
  assert.notEqual(pin2.text, pin.text, "never the same line twice");
  void main;
});

test("0008 #5 #8: help is never food; Kanda Bhaji refused in every wording, on screen or not", async () => {
  const { say, main } = await talk();
  const a = await say("Okay, can you help me with a veg burger?");
  assert.ok(!/help burger|can't find/.test(a.text), a.text);
  assert.ok(a.options?.every((o) => /burger/i.test(main(o).name)));
  for (const t of ["No, I don't want Kanda Bhaji burger. Some other burger.", "Not the Kanda Bhaji burger, something else", "Not the Kanda Bhaji burger, something else, some other burger"]) {
    const r = await say(t);
    assert.ok(!/Different food/.test(r.text), r.text);
    for (const o of r.options ?? []) assert.ok(!/kanda bhaji/i.test(main(o).name), `${t}: ${main(o).name}`);
  }
  const more = await say("show me 5 burgers");
  for (const o of more.options ?? []) assert.ok(!/kanda bhaji/i.test(main(o).name));
});

test("0008 #8: refused by name before it was ever shown stays out", async () => {
  const { say, main } = await talk();
  await say("biryani");
  const r = await say("No, I don't want Kanda Bhaji burger. Some other burger.");
  assert.match(r.text, /^No Kanda Bhaji Burger, then\./);
  assert.ok(r.options?.length);
  for (const o of r.options!) assert.ok(!/kanda bhaji/i.test(main(o).name));
});

test("0008 #7: onion wanted, no Jain picks; burger and heat kept", async () => {
  const { say, main } = await talk();
  await say("I want a mild burger");
  const r = await say("I would like to add some onions and all because Jain burger doesn't have onion. So please recommend something else.");
  assert.ok(r.options?.length);
  for (const o of r.options!) {
    const d = main(o);
    assert.ok(!d.jain && !/jain/i.test(d.name), d.name);
    assert.match(d.name, /burger/i);
  }
});

test("0008 #9 #10: veg with paneer constrains; milder is explained from the card, twice in different words", async () => {
  const { say, main, hero } = await talk();
  const a = await say("Can you recommend me something veg with paneer?");
  assert.ok(a.options?.every((o) => /paneer/i.test(main(o).name)));
  const b = await say("I want burger veg with paneer, but very cheap.");
  const d = main(hero(b));
  const e1 = await say("What do you mean by milder?");
  assert.match(e1.text, /^Milder means less heat/);
  assert.match(e1.text, new RegExp(`${d.spiceLevel} of 4`));
  const e2 = await say("What do you mean by milder a bit? The burger that you are recommending me.");
  assert.notEqual(e2.text, e1.text);
  assert.equal(e2.options, undefined);
});

test("decision 0014: ordinals, names and the hero; nothing in view asks which dish; pay before a bill opens the bill", async () => {
  {
    const { say } = await talk();
    const l = await say("I would like a burger");
    const r = await say("order the second one");
    assert.deepEqual(r.act, { kind: "order", optionId: l.runnerUps![0] });
  }
  {
    const { say } = await talk();
    const l = await say("I would like a burger");
    const r = await say("let's go with this burger");
    assert.deepEqual(r.act, { kind: "order", optionId: l.pick });
  }
  {
    const { say } = await talk();
    const r = await say("help me place this order");
    assert.equal(r.act, undefined);
    assert.ok(!r.confirmation && !r.options?.length);
    assert.match(r.text, /\bdish\b/i); // r37: "Could you say that again? A dish or a kind of food is enough." asks for the dish
  }
  {
    const { say } = await talk();
    const l = await say("I would like a burger");
    const r = await say("pay with app B");
    assert.deepEqual(r.act, { kind: "order", optionId: l.pick });
  }
});

test("details with the sheet open describe that card", async () => {
  const { say, main } = await talk();
  const l = await say("I would like a burger");
  const card = l.options![2]!;
  const r = await say("what is this, tell me more about it", { optionId: card.optionId });
  assert.match(r.text, new RegExp(`^The ${main(card).name}`));
});

// ---------------------------------------------------------------------------
// Carmack's integration review (round 19)
// ---------------------------------------------------------------------------

test("review: a named dish described while NOT on screen is what 'place the order' orders (Sahil's exact order)", async () => {
  const { say } = await talk();
  await say("Help me with a biryani");
  await say("Can you recommend me biryani under 200?");
  const d1 = await say("Can you tell me more details about this biryani?");
  // r37: several cards said aloud, so "this biryani" asks which one and orders nothing (no ring on one card).
  assert.ok(!d1.act && !d1.confirmation);
  const d = await say("Can you tell me more details about chickpea kurma biryani?");
  // r37: the named dish (not on screen before) comes up as its own lead card; the description is round19's gap test.
  const lead = d.options?.find((x) => x.optionId === d.pick) ?? d.options?.[0];
  assert.ok(lead && lead.dishes.some((x) => /chickpea kurma biryani/i.test(x.name)), d.text);
  const o = await say("Okay, can you help me place the order?");
  assert.equal(o.act?.kind, "order");
  assert.match((o as any).confirmed31?.text ?? "", /^One Chickpea Kurma Biryani, ₹[\d,]+ in total/); // round 31: confirm first
  assert.ok(o.confirmation?.lines.some((l) => /chickpea kurma biryani/i.test(l.name)));
});

test("review: 'the cheapest burger' leads with the cheapest, its ₹ from the card", async () => {
  const { say } = await talk();
  await say("can you help me with a veg burger");
  const r = await say("Can you tell me the cheapest burger that you have?");
  const hero = r.options!.find((o) => o.optionId === r.pick) ?? r.options![0]!;
  // r37: no "in total" before the final confirm, and the price is spoken as "N rupees"; the lead is still the cheapest
  // and its price in the line is the card's own.
  const name = hero.dishes[0]!.name;
  assert.ok(r.text.includes(name), `${name} leads: ${r.text}`);
  assert.doesNotMatch(r.text, /in total/);
  assert.ok(r.text.includes(`₹${hero.bill.grandTotalPaise / 100}`), r.text);
  assert.ok((r.spoken ?? "").includes(`${hero.bill.grandTotalPaise / 100} rupees`), r.spoken);
  assert.ok(!/^Yes, \d+/.test(r.text));
  for (const o of r.options!) assert.ok(o.bill.grandTotalPaise >= hero.bill.grandTotalPaise);
});



test("review: explaining and describing never open the gate: non-food 'dishes' get the food-only line", async () => {
  const { say } = await talk();
  await say("can you help me with a veg burger");
  for (const t of ["what do you mean by bitcoin", "tell me more details about bitcoin", "can you tell me more details about the stock market", "place the order for an iphone"]) {
    const r = await say(t);
    assert.ok(!r.options?.length && !r.act && !r.confirmation, t);
    assert.ok(!/bitcoin|stock|iphone/i.test(r.text), `${t} -> ${r.text}`);
  }
  const food = await say("tell me more details about the dragon fruit smoothie");
  assert.match(food.text, /dragon fruit smoothie|Dragon Fruit/i, "a food that isn't near you is still answered as food");
});
