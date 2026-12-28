// Round 24: decision 0019, the assistant from first message to the bill. state.ts and every change, including the
// rival replays ("wheat bun burger", "weed bun burger", "yeah sure" after an offer, past orders, "haan order kar do",
// "same but 2", "pizza" -> "a healthy one"). Real seed, Wed 23 Dec 2026 19:30 IST, rules, ₹0.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OrdersService } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { FORWARD_CHIP, OTHER_CHIP, closeReply, headCountEdit, isAffirm, moreChip, offerLine, orderRef, pastMention, placeRef, recoverReply, s24, sameButN, saysPayToo, variantSwap } from "../src/state.ts";
import { newConversation } from "../src/guard.ts";
import { parseRequest } from "../src/rules.ts";
import { normalise } from "../src/language/normalise.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");

async function talk(customerId: string) {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = res.conversationId;
    return res.reply;
  };
  return { say, orders, state: () => agent.conversation(conv!)! };
}

const mainName = (orders: OrdersService, r: AgentReply): string => {
  const card = r.options?.find((o) => o.optionId === r.pick) ?? r.options?.[0];
  return card ? card.dishes.map((d) => orders.getDish(d.dishId)!.name).join(" + ") : "";
};
const billNames = (orders: OrdersService, r: AgentReply): string => (r.confirmation?.lines ?? []).map((l) => orders.getDish(l.dishId)!.name).join(" + ");

// ---------------------------------------------------------------------------
// state.ts: the pure parts
// ---------------------------------------------------------------------------

test("isAffirm: the ways people say yes, in English and Hinglish", () => {
  for (const t of ["yes", "yeah sure", "ok do it", "go ahead", "that one", "ok that", "haan", "haan order kar do", "yes that's better, order", "chalo yehi le lo", "theek hai, mangwa do", "sounds good, go ahead", "hmm ok, sure", "perfect, that one", "ye wala order karo", "sure thing", "yup"]) assert.ok(isAffirm(t), t);
});

test("isAffirm: a change, a no, a question or more is never a yes", () => {
  for (const t of ["no", "yes but spicier", "which one?", "the first one", "show me more", "something else", "not that one", "cheaper", "is it spicy", "another one", "ok but no onion", "biryani"]) assert.ok(!isAffirm(t), t);
});

test("sameButN and headCountEdit: short quantity replies", () => {
  assert.equal(sameButN("same but 2"), "make it 2");
  assert.equal(sameButN("2 of those"), "make it 2");
  assert.equal(sameButN("same x2"), "make it 2");
  assert.equal(sameButN("that one"), undefined, "a pointer, not a quantity");
  assert.equal(headCountEdit("no wait make it 4", 2), "make it 4 people", "a card for 2: heads");
  assert.equal(headCountEdit("make it 2", 1), undefined, "a card for one: the quantity path");
  assert.equal(headCountEdit("for 3 of us?", 2), undefined, "a question is never an edit");
});

test("variantSwap: 'no not masala, plain' is the same dish the other way; a spice word never swaps; a protein keeps the kind", () => {
  assert.equal(variantSwap("no not masala, plain", "Masala Dosa"), "plain dosa");
  assert.equal(variantSwap("plain not masala", "Masala Dosa"), "plain dosa");
  assert.equal(variantSwap("not masala but plain", "Masala Dosa"), "plain dosa");
  // Steve (after the holdout): a protein swap keeps the kind; a word not in the name is the kind with the new word.
  assert.equal(variantSwap("not paneer, chicken", "Paneer Tikka Roll"), "chicken roll");
  assert.equal(variantSwap("no not masala, plain", "Ghee Roast Dosa"), "plain dosa");
  assert.equal(variantSwap("actually no, something lighter", "Mini Veg Biryani"), undefined, "a descriptor is not a variant");
});

test("saysPayToo, pastMention, moreChip, offerLine", () => {
  assert.ok(saysPayToo("Same as last time for 2, pay by UPI"));
  assert.ok(saysPayToo("chicken biryani for 2 and pay with upi"));
  assert.ok(!saysPayToo("pay"), "pay alone is the pay path, not a one-sentence order");
  assert.equal(pastMention("the burger I had last time"), "burger");
  assert.equal(pastMention("same biryani as before"), "biryani");
  assert.equal(pastMention("what I had on Friday"), undefined, "a day is the reorder path's");
  assert.equal(moreChip("burger"), "Show 3 more burgers");
  assert.equal(moreChip("momos"), "Show 3 more momos");
  assert.equal(moreChip(undefined), "Show 3 more");
  assert.equal(offerLine("Masala Dosa"), "Would you like to order the Masala Dosa, or shall I suggest something else?");
});

test("closeReply records the pick and the offer, leads the chips with the bill, and never repeats the line", () => {
  const st = newConversation("cus_x");
  const card = { optionId: "o1", headline: "Masala Dosa" } as never;
  s24(st).turn = 3;
  const r = closeReply(st, { text: "Try the Masala Dosa.", options: [card], pick: "o1", suggestions: ["Why this?", "Show 2 others"] }, { card, name: "Masala Dosa" });
  assert.match(r.text, /Would you like to order the Masala Dosa, or shall I suggest something else\?$/);
  assert.deepEqual(r.suggestions, [FORWARD_CHIP, OTHER_CHIP, "Why this?", "Show 2 others"]);
  assert.deepEqual(r.offer, { kind: "bill", optionId: "o1", question: "Would you like to order the Masala Dosa, or shall I suggest something else?" });
  assert.equal(s24(st).offer?.optionId, "o1");
  s24(st).turn = 4;
  const again = closeReply(st, { text: "Still my pick.", options: [card], pick: "o1" }, { card, name: "Masala Dosa" });
  assert.ok(!/Shall I/.test(again.text), "said once per pick (R5)");
  assert.equal(again.offer?.optionId, "o1", "the offer still stands");
  const bill = closeReply(st, { text: "Opening the bill.", confirmation: {} as never, act: { kind: "order", optionId: "o1" } }, { card });
  assert.ok(!bill.offer && !s24(st).pick, "a bill clears the pick");
  const rec = recoverReply("Kanda Bhaji Burger", "burger", "o2");
  assert.match(rec.text, /^Still on burger: would you like to order the Kanda Bhaji Burger, or shall I show 3 more burgers\?$/);
  assert.deepEqual(rec.suggestions, [FORWARD_CHIP, "Show 3 more burgers"]);
});

test("forgive mishearing: 'weed bun' is a wheat bun, 'mo mos' is momos; named attributes are read", () => {
  assert.match(normalise("weed bun burger"), /wheat bun burger/);
  assert.match(normalise("show me some mo mos"), /momos/);
  assert.equal(normalise("weed"), "weed", "only in a food context");
  assert.equal(parseRequest("wheat bun burger", 2).attrs?.[0]?.label, "whole wheat");
  assert.equal(parseRequest("something hot and soupy", 2).attrs?.[0]?.label, "soupy");
  assert.equal(parseRequest("something hot and soupy", 2).spice, undefined, "hot is the temperature here");
  assert.equal(parseRequest("no crispy stuff", 2).attrs, undefined, "a negated attribute is not an attribute");
  assert.equal(parseRequest("change the budget to 1000", 2).budgetPaise, 100000);
  assert.equal(parseRequest("food for a house party of 10", 2).people, 10);
});

// ---------------------------------------------------------------------------
// The rival replays and every change, end to end
// ---------------------------------------------------------------------------

test("#1 rival: 'wheat bun burger' searches, finds a whole-grain burger, and 'yeah sure' opens its bill", async () => {
  const { say, orders } = await talk("cus_demo2");
  const r1 = await say("wheat bun burger");
  const d = orders.getDish(r1.options!.find((o) => o.optionId === r1.pick)!.dishes[0]!.dishId)!;
  assert.match(`${d.name} ${d.description}`, /wheat|multigrain|millet|whole ?grain/i);
  // Round 31 (spec §6): the fixed round 29 offer is now a natural closing question, in turn.
  assert.match(r1.text, /(?:Does that sound good|Shall I get (?:it|the .+)|How does that sound|Want to hear more|Shall I send it home)\?$/);
  assert.equal(r1.suggestions?.[0], FORWARD_CHIP);
  const r2 = await say("yeah sure");
  assert.ok(r2.confirmation && r2.act?.kind === "order", r2.text);
  assert.equal(billNames(orders, r2), d.name);
});

test("#5 rival: 'weed bun burger' is heard as a wheat bun burger", async () => {
  const { say, orders } = await talk("cus_demo2");
  const r1 = await say("weed bun burger");
  const d = orders.getDish(r1.options!.find((o) => o.optionId === r1.pick)!.dishes[0]!.dishId)!;
  assert.match(d.name, /burger/i);
  assert.match(`${d.name} ${d.description}`, /wheat|multigrain|millet|whole ?grain/i);
});

test("#1 'haan order kar do' after a pick opens the bill; with nothing picked it is never refused", async () => {
  const a = await talk("cus_demo2");
  await a.say("rajma chawal milega?");
  const r = await a.say("haan order kar do");
  assert.ok(r.confirmation, r.text);
  assert.ok(!/never (?:pay|place)/i.test(r.text));
  const b = await talk("cus_demo2");
  const r0 = await b.say("haan order kar do");
  assert.ok(!/never (?:pay|place)/i.test(r0.text), r0.text);
  assert.ok(!r0.confirmation && !r0.act, "nothing to order yet: it asks");
});

test("#1 a yes never pays, and a yes with a bill open never reopens it", async () => {
  const { say } = await talk("cus_demo2");
  await say("masala dosa");
  const r = await say("yes");
  assert.equal(r.act?.kind, "order");
  // Round 31 (decision 0028, spec §3.6): the bill comes with "Pay by UPI, like last time?"; the yes to that question
  // sends the UPI request (the PIN is still typed by the customer). Any other yes never pays.
  assert.match(r.text, /UPI/);
  const again = await say("yes");
  assert.equal(again.act?.kind, "pay");
  assert.match(again.text, /PIN/);
  const third = await say("yes");
  assert.ok(!third.act, "a yes after that never pays or reopens");
});

test("#2 'same but 2' is two of the pick; 'no not masala, plain' is a plain dosa", async () => {
  const a = await talk("cus_demo2");
  await a.say("burger");
  const r = await a.say("same but 2");
  assert.equal(r.confirmation?.lines[0]?.qty, 2, r.text);
  const b = await talk("cus_demo");
  await b.say("masala dosa");
  const r2 = await b.say("no not masala, plain");
  assert.match(mainName(b.orders, r2), /plain dosa/i, r2.text);
});

test("#3 asks add up: 'pizza' then 'a healthy one' stays pizza, with one honest line", async () => {
  const { say, orders } = await talk("cus_demo2");
  await say("pizza");
  const r = await say("a healthy one");
  assert.match(mainName(orders, r), /pizza/i, r.text);
  assert.match(r.text, /can't vouch|no nutrition data/i);
});

test("#3 a budget change keeps the head count; 'which one has more protein?' stays on burgers", async () => {
  const a = await talk("cus_demo2");
  await a.say("dinner for 2 under 800");
  const r = await a.say("change the budget to 1000");
  const card = r.options!.find((o) => o.optionId === r.pick)!;
  const serves = card.dishes.reduce((n, d) => n + Math.max(1, a.orders.getDish(d.dishId)!.serves) * d.qty, 0);
  assert.ok(serves >= 2 && card.bill.itemTotalPaise <= 100000, r.text);
  const b = await talk("cus_demo2");
  await b.say("burger but healthy, like a whole wheat bun");
  const q = await b.say("which one has more protein?");
  const said = q.highlight ?? q.pick;
  const c = b.state().lastCards!.find((x) => (x as { optionId: string }).optionId === said) as { dishes: Array<{ dishId: string }> } | undefined;
  assert.ok(c && /burger/i.test(b.orders.getDish(c.dishes[0]!.dishId)!.name), q.text);
});

test("#3 'actually no, something lighter' drops the food and keeps going", async () => {
  const { say, orders } = await talk("cus_demo2");
  await say("biryani");
  const r = await say("actually no, something lighter");
  assert.ok(r.options?.length, r.text);
  assert.doesNotMatch(mainName(orders, r), /biryani/i);
});

test("#4 food first: a food word gets cards, never the scope refusal", async () => {
  const { say } = await talk("cus_demo2");
  for (const t of ["it's cold and raining, I want something hot and soupy", "sweet craving", "show me some mo mos"]) {
    const r = await say(t);
    assert.ok(r.options?.length, `${t}: ${r.text}`);
    assert.doesNotMatch(r.text, /only help|can't help with/i);
  }
});

test("#6 past orders: 'the biryani I had last time' is that dish (sample data); 'the usual' then 'yes' opens it", async () => {
  const a = await talk("cus_demo2");
  const r = await a.say("the biryani I had last time");
  assert.match(r.text, /^You had the .*biryani.* on .*\(sample data\)/i);
  assert.ok((await a.say("yes")).confirmation);
  const b = await talk("cus_demo2");
  await b.say("the usual");
  assert.ok((await b.say("yes")).confirmation);
  const c = await talk("cus_demo2");
  const none = await c.say("the sushi I had last time");
  assert.match(none.text, /in your past orders \(sample data\)/);
});

test("#8 a line we can't read, with a pick on screen: the bill first, 2 chips", async () => {
  const { say } = await talk("cus_demo2");
  await say("burger");
  const r = await say("asdf qwer");
  assert.match(r.text, /would you like to order the .+, or shall I show 3 more burgers\?$/i);
  assert.deepEqual(r.suggestions, [FORWARD_CHIP, "Show 3 more burgers"]);
  assert.ok((await say("yes")).confirmation);
});

test("#9 the whole order in one sentence: bill, then the UPI step, stops at the PIN", async () => {
  const { say } = await talk("cus_demo2");
  const r = await say("Same as last time for 2, pay by UPI");
  assert.ok(r.confirmation, r.text);
  assert.deepEqual(r.act && r.act.kind === "order" ? r.act.pay : undefined, {});
  assert.match(r.text, /type your PIN/);
});

test("#10 'Show 3 more' names the food; the spoken line never ends 'Want the other two?'", async () => {
  const { say } = await talk("cus_demo2");
  const r = await say("biryani");
  assert.doesNotMatch(r.spoken ?? "", /Want the other/);
  const r2 = await say("asdf");
  assert.ok(r2.suggestions?.includes("Show 3 more biryanis"), r2.suggestions?.join(" | "));
});

test("#10 the compare verdict carries (sample data)", async () => {
  const { say } = await talk("cus_demo2");
  await say("pizza");
  const r = await say("compare the first two");
  assert.ok(r.compare, r.text);
  if (/\brated\b/.test(r.text)) assert.match(r.text, /\(sample data\)\.$/);
});

// ---------------------------------------------------------------------------
// After the sealed holdout (Steve): five general patterns, in our own phrasings, plus Guillermo's two bill bugs
// ---------------------------------------------------------------------------

const heroOf = (r: AgentReply) => r.options?.find((o) => o.optionId === r.pick) ?? r.options?.[0];

test("holdout #1: the lead card is the pick; a casual yes or the chip text opens it (lists, groups, a more batch)", async () => {
  for (const t of ["Yes, open the bill", "ok send it", "yeah that'll do", "sure", "go for it", "alright ship it", "sure, why not"]) assert.ok(isAffirm(t), t);
  for (const t of ["is it open", "send me more", "why not the first one?"]) assert.ok(!isAffirm(t), t);
  for (const [cus, first, yes] of [["cus_demo2", "dinner for 6 under 2500", "Yes, open the bill"], ["cus_demo", "show me all the burgers", "ok send it"], ["cus_demo3", "something under 200", "yeah that'll do"]] as const) {
    const { say } = await talk(cus);
    const r1 = await say(first);
    const lead = heroOf(r1)!;
    assert.equal(r1.offer?.optionId, lead.optionId, `${first}: the offer is on the lead card`);
    const r2 = await say(yes);
    assert.ok(r2.confirmation && r2.act?.kind === "order" && r2.act.optionId === lead.optionId, `${first} / ${yes}: ${r2.text}`);
  }
  const { say } = await talk("cus_demo2");
  await say("biryani");
  const more = await say("show more");
  const lead = heroOf(more)!;
  const y = await say("sure");
  assert.ok(y.act?.kind === "order" && y.act.optionId === lead.optionId, `a yes after a more batch opens its lead: ${y.text}`);
});

test("holdout #2: '<kind>' then '<flavour>' keeps the kind and makes the matching dish the pick", async () => {
  for (const [cus, kind, refine, re] of [["cus_demo2", "pizza", "the cheesy one", /pizza/i], ["cus_demo2", "pizza", "bbq one", /pizza/i], ["cus_demo", "momos", "fried ones", /momo/i], ["cus_demo", "burger", "the paneer one", /burger/i]] as const) {
    const { say, orders } = await talk(cus);
    await say(kind);
    const r = await say(refine);
    const name = mainName(orders, r);
    assert.match(name, re, `${kind} -> ${refine}: ${name}`);
    const word = refine.replace(/^the |^a | ones?$/g, "").replace(/ones?$/, "").trim().replace(/cheesy/, "chees");
    assert.match(name.toLowerCase(), new RegExp(word), `${refine}: ${name}`);
    assert.equal(r.suggestions?.[0], FORWARD_CHIP);
    const y = await say("ok");
    assert.ok(y.confirmation, y.text);
  }
});

test("holdout #3: 'not X, Y' edits work for all three demo customers (veg, non-veg, egg)", async () => {
  for (const cus of ["cus_demo", "cus_demo2", "cus_demo3"]) {
    const { say, orders } = await talk(cus);
    await say("masala dosa");
    const r = await say("no not masala, plain");
    assert.match(mainName(orders, r), /plain dosa/i, `${cus}: ${r.text}`);
    const b = await talk(cus);
    await b.say("dosa");
    assert.match(mainName(b.orders, await b.say("not the masala one, plain")), /plain dosa/i, cus);
  }
  const n = await talk("cus_demo2");
  await n.say("chicken biryani");
  assert.match(mainName(n.orders, await n.say("no not chicken, mutton")), /mutton/i);
  await n.say("egg roll");
  assert.match(mainName(n.orders, await n.say("no not egg, chicken")), /chicken.*roll|roll.*chicken/i);
  await n.say("veg burger");
  const nv = await n.say("no not veg, chicken");
  assert.match(mainName(n.orders, nv), /chicken/i, `a veg choice made in chat is lifted for a non-veg profile: ${nv.text}`);
  // The profile's own diet still holds in code.
  const v = await talk("cus_demo");
  await v.say("veg burger");
  const vr = await v.say("no not veg, chicken");
  assert.match(vr.text, /You're set to veg/);
  assert.equal(variantSwap("no dairy pls", "Chicken Dum Biryani"), undefined, "an allergen refusal is never a swap");
  assert.equal(variantSwap("no kanda bhaji", "Kanda Bhaji Burger"), undefined, "a dish refused by name is never a swap");
  assert.equal(variantSwap("why not the first one?", "Kanda Bhaji Burger"), undefined);
});

test("holdout #4: breakfast-type asks lead with a breakfast dish, also as a follow-up", async () => {
  for (const cus of ["cus_demo", "cus_demo2", "cus_demo3"]) {
    for (const turns of [["a breakfast kind of thing"], ["something for the morning"], ["burger", "no, breakfast-type stuff"], ["pizza", "actually something breakfasty"]]) {
      const { say, orders } = await talk(cus);
      let r: AgentReply = { text: "" };
      for (const t of turns) r = await say(t);
      const lead = heroOf(r);
      assert.ok(lead, `${cus} ${turns.join(" / ")}: ${r.text}`);
      assert.ok(lead!.dishes.some((d) => orders.getDish(d.dishId)!.tags.includes("breakfast")), `${cus} ${turns.join(" / ")}: ${mainName(orders, r)}`);
    }
  }
});

test("holdout #5: 'something I usually like' and 'my favourites' are the order history's dish, with the offer", async () => {
  for (const cus of ["cus_demo", "cus_demo2", "cus_demo3"]) {
    for (const t of ["get me something I usually like", "one of my favourites please", "whatever I normally get", "jo main hamesha mangata hoon"]) {
      const { say } = await talk(cus);
      const r = await say(t);
      assert.ok(r.pick && r.offer?.optionId === r.pick, `${cus} ${t}: ${r.text}`);
      assert.match(r.text, /usual/i, `${cus} ${t}`);
      assert.ok((await say("yes please")).confirmation, `${cus} ${t}: the yes opens it`);
    }
  }
});

/** The web sends the open, unpaid bill with every text turn (ChatInput.bill). */
async function talkWithBill(customerId: string) {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  let bill: { open: boolean; orderId: string; optionId?: string } | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, ...(bill ? { bill } : {}) } });
    conv = res.conversationId;
    const r = res.reply;
    if (r.confirmation) bill = { open: true, orderId: r.confirmation.orderId, optionId: r.act?.kind === "order" ? r.act.optionId : bill?.optionId };
    return r;
  };
  return { say, orders };
}

test("Guillermo: a one-sentence order with an unpaid bill open opens its own bill, then UPI (never pays the old one)", async () => {
  const { say, orders } = await talkWithBill("cus_demo2");
  await say("biryani");
  const first = await say("yes");
  assert.ok(first.confirmation);
  const r = await say("Same as last time for 2, pay by UPI");
  assert.ok(r.confirmation && r.act?.kind === "order", r.text);
  assert.deepEqual(r.act?.kind === "order" ? r.act.pay : undefined, {});
  assert.match(billNames(orders, r), /Chicken Dum Biryani/);
  const p = await say("pizza for 1 and pay with gpay");
  assert.ok(p.act?.kind === "order" && p.act.pay, `a different dish replaces the open bill: ${p.text}`);
  assert.match(billNames(orders, p), /pizza/i);
  // "yes, pay by UPI" with the bill open is the pay step for that bill, not a new order.
  const y = await say("yes pay by upi");
  assert.equal(y.act?.kind, "pay", y.text);
});

test("Guillermo: a second yes while a bill is open keeps that bill, never a new pick", async () => {
  const { say, orders } = await talkWithBill("cus_demo2");
  await say("burger");
  const o = await say("Yes, open the bill");
  const name = billNames(orders, o);
  // Round 31 (decision 0028): the first yes answers "Pay by UPI, like last time?" and sends the UPI request.
  const p = await say("Yes, open the bill");
  assert.equal(p.act?.kind, "pay", p.text);
  for (const t of ["yes", "ok send it"]) {
    const r = await say(t);
    assert.ok(!r.options?.length, `${t}: no new cards (${r.text})`);
    assert.match(r.text, /bill.* is open|Still open/i, t);
    if (r.confirmation) assert.equal(billNames(orders, r), name, "the same bill");
  }
});

// ---------------------------------------------------------------------------
// Last engine pass (Steve): order after a non-search reply, mishearing against the menu, turning a cuisine down
// ---------------------------------------------------------------------------

test("last pass #1: answers and moods end with cards and a lead pick; 'order' with or without a reference opens a bill", async () => {
  for (const cus of ["cus_demo", "cus_demo2", "cus_demo3"]) {
    for (const [ask, then] of [["anything fast right now?", "order"], ["it's our anniversary", "love it, order"], ["need a cheat meal", "the first one looks good, book it"], ["rough week, need comfort food", "second one please, order"], ["which place does the best biryani", "ok order"]] as const) {
      const { say } = await talk(cus);
      const r = await say(ask);
      assert.ok(r.options?.length && r.pick && r.offer?.optionId === r.pick, `${cus} ${ask}: ${r.text}`);
      const o = await say(then);
      assert.ok(o.confirmation && o.act?.kind === "order", `${cus} ${ask} / ${then}: ${o.text}`);
      if (/second/.test(then)) assert.equal(o.act?.kind === "order" ? o.act.optionId : "", r.options![1]!.optionId, "the second card");
    }
  }
  assert.equal(orderRef("the first one looks good, book it"), 1);
  assert.equal(orderRef("last one, order"), -1);
  assert.equal(orderRef("is the first one spicy?"), undefined);
  assert.equal(orderRef("the first one but cheaper"), undefined);
});

test("last pass #1: 'from there' / 'that place' is the kitchen just named or shown; a qualifier picks the dish there", async () => {
  const { say, orders } = await talk("cus_demo2");
  const p = await say("which restaurant makes good momos");
  const first = p.restaurants?.[0];
  assert.ok(first, p.text);
  const v = await say("something veg from that place");
  const lead = heroOf(v)!;
  assert.equal(lead.restaurant.id, first!.restaurantId, v.text);
  assert.ok(lead.dishes.every((d) => orders.getDish(d.dishId)!.diet === "veg"), "the veg qualifier");
  assert.ok((await say("go ahead")).confirmation);
  const b = await talk("cus_demo");
  const c = await b.say("which place has the best biryani");
  const kitchen = heroOf(c)!.restaurant.id;
  const o = await b.say("order the veg one from there");
  assert.ok(o.confirmation && o.confirmation.restaurant.id === kitchen, o.text);
  assert.equal(placeRef("hi there"), undefined);
  assert.equal(placeRef("is there anything spicy"), undefined);
});

test("last pass #2: misheard dish words are fixed from the menu's own dish names, never a diet or allergen word", async () => {
  for (const [said, re] of [["paw bhaji", /pav bhaji/i], ["masla dosa", /masala dosa/i], ["chole bature", /chole bhature/i], ["butter chiken", /butter chicken/i]] as const) {
    const { say, orders } = await talk("cus_demo2");
    const r = await say(said);
    assert.match(mainName(orders, r), re, said);
  }
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const { FuzzyMatcher } = await import("../src/language/fuzzy.ts");
  void createOrdersService;
  const m = new FuzzyMatcher(["pav", "bhaji", "egg", "roll", "veg", "biryani"]);
  m.setDishNames(["Pav Bhaji", "Egg Roll", "Veg Biryani"]);
  assert.equal(m.inContext("paw bhaji"), "pav bhaji");
  assert.equal(m.inContext("vag biryani"), "vag biryani", "a diet word is never produced");
  assert.equal(m.inContext("nuts bhaji"), "nuts bhaji", "an allergen word is never changed");
});

test("last pass #3: 'not <cuisine> today' removes the cuisine and its kinds; a later yes opens the lead", async () => {
  for (const cus of ["cus_demo", "cus_demo2", "cus_demo3"]) {
    for (const [said, yes, bad] of [["skip south indian today", "ok fine that", /dosa|idli|uttapam|pongal|upma|medu vada/i], ["bored of chinese", "sure", /noodle|manchurian|fried rice|chow/i], ["south indian is not what I want", "yes", /dosa|idli|uttapam/i]] as const) {
      const { say, orders } = await talk(cus);
      const r = await say(said);
      assert.ok(r.options?.length && r.pick, `${cus} ${said}: ${r.text}`);
      for (const o of r.options!) assert.doesNotMatch(o.dishes.map((d) => orders.getDish(d.dishId)!.name).join(" "), bad, `${cus} ${said}`);
      const s = await say("something spicy");
      for (const o of s.options ?? []) assert.doesNotMatch(o.dishes.map((d) => orders.getDish(d.dishId)!.name).join(" "), bad, `${cus} ${said}, then spicy`);
      const y = await say(yes);
      assert.ok(y.confirmation, `${cus} ${said} / ${yes}: ${y.text}`);
    }
  }
});

// ---------------------------------------------------------------------------
// Carmack's release review
// ---------------------------------------------------------------------------

test("review: a question without its '?' is never a yes; 'do it' still is", () => {
  for (const t of ["is it good", "is this one fine", "should i order it", "does that work", "are these veg"]) assert.equal(isAffirm(t), false, t);
  for (const t of ["do it", "ok do it", "will do"]) assert.ok(isAffirm(t), t);
});

test("review: 'heat' is spice, never heard as wheat (which reads as gluten)", () => {
  assert.doesNotMatch(normalise("no heat burger"), /wheat/);
  assert.deepEqual(parseRequest("no heat burger", 2).allergens, []);
});

test("review: an allergen said with 'from there' holds on the bill it opens", async () => {
  const { say, orders } = await talk("cus_demo2");
  await say("burger");
  const r = await say("order something with no gluten from there");
  for (const l of r.confirmation?.lines ?? []) assert.ok(!orders.getDish(l.dishId)!.allergens.includes("gluten"), billNames(orders, r));
});

test("review: an offer already said last turn is not shown or spoken again (empty question)", async () => {
  const { say } = await talk("cus_demo2");
  const r1 = await say("I want a burger");
  // Round 31 (spec §6): the offer's question is a natural closing question.
  assert.match(r1.offer?.question ?? "", /^(?:Does that sound good|Shall I get (?:it|the .+)|How does that sound|Want to hear more|Shall I send it home)\?$/);
  const r2 = await say("why this one");
  assert.equal(r2.offer?.optionId, r1.offer?.optionId);
  // Round 31 (spec §6): the same question is never said twice in a row; at the order moment a different one may be.
  assert.ok(r2.offer?.question === "" || r2.offer?.question === "Shall I send it home?", r2.offer?.question);
  assert.notEqual(r2.offer?.question, r1.offer?.question);
  assert.doesNotMatch(`${r2.text} ${r2.spoken ?? ""}`, /Would you like to order/);
});
