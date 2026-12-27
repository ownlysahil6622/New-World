// Round 29: Sahil's live test (veg paneer burger, 4+, under ₹200, less spicy, for himself). Owner: Liang.
// Lead the customer to the order. Assertions read the card's own seed facts, never exact menu prices, so a
// repriced menu does not break them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { mergeFollowUp, parseRequest, priceAllIn } from "../src/rules.ts";
import { parseAsk } from "../src/ask.ts";
import { offerLine } from "../src/state.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const evening = new Date("2026-12-23T19:30:00+05:30");
const orders = createOrdersService({ now: () => evening.getTime() });
const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => evening });
async function chat(customerId: string, ...texts: string[]) {
  let conv: string | undefined;
  const out: any[] = [];
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    out.push(r.reply);
  }
  return out;
}
const hero = (r: any) => (r.options ?? []).find((o: any) => o.optionId === r.pick) ?? r.options?.[0];
const main = (card: any) => orders.getDish(card.dishes[0].dishId);
const SAHIL = [
  "Hey, I would like to order a burger.",
  "No, I don't want Kanda Bhaji burger. Can you recommend me veg burger with paneer in it?",
  "I want veg paneer burger.",
  "I want 4+ rated and also under 200.",
  "Also, one more condition that I don't want spicy. Less spicy is what I want.",
];
/** Every main on the card meets Sahil's ask: paneer burger, veg, 4+, under ₹X food price, mild, one plate. */
function meetsSahil(card: any, budget: number) {
  const d = main(card);
  assert.match(card.dishes.map((x: any) => x.name).join(" "), /paneer/i);
  assert.match(card.dishes.map((x: any) => x.name).join(" "), /burger/i);
  assert.equal(d.diet, "veg");
  assert.ok((d.rating ?? 0) >= 4, `rated ${d.rating}`);
  assert.ok((d.spiceLevel ?? 0) <= 1, `spice ${d.spiceLevel}`);
  assert.ok(card.bill.itemTotalPaise <= budget * 100, `food ₹${card.bill.itemTotalPaise / 100} over ₹${budget}`);
  assert.ok(card.dishes.every((x: any) => x.qty === 1), "one plate");
}

// --- "for two": the cause ---------------------------------------------------------------------------------

test("'one more condition' adds a limit, never a diner; 'add one more person' still adds one", () => {
  const prev = parseRequest("veg paneer burger under 200", 1);
  const a = mergeFollowUp(prev, parseRequest("Also, one more condition that I don't want spicy.", 1), "Also, one more condition that I don't want spicy.");
  assert.ok(!a?.people || a.people === 1, `people ${a?.people}`);
  const b = mergeFollowUp(prev, parseRequest("ek aur baat, kam teekha", 1), "ek aur baat, kam teekha");
  assert.ok(!b?.people || b.people === 1, `people ${b?.people}`);
  const c = mergeFollowUp(prev, parseRequest("add one more person", 1), "add one more person");
  assert.equal(c?.people, 2);
});

test("Sahil's flow never says 'for two' and never doubles the plate", async () => {
  const replies = await chat("cus_demo", ...SAHIL, "I am just ordering for myself, not for anyone else.");
  for (const r of replies) {
    assert.doesNotMatch(r.text, /for two|\bx2\b|×2/i, r.text);
    for (const o of r.options ?? []) assert.ok(o.dishes.every((d: any) => d.qty === 1), r.text);
  }
});

// --- A: not pushy ------------------------------------------------------------------------------------------

test("A: the offer asks, never pushes; chips are 'Order this' and 'Something else'", async () => {
  assert.equal(offerLine("Paneer Burger"), "Would you like to order the Paneer Burger, or shall I suggest something else?");
  const [a] = await chat("cus_demo", "paneer burger");
  assert.doesNotMatch(a.text, /Shall I open the bill/);
  assert.match(a.text, /Would you like to order the .+, or shall I suggest something else\?$/);
  assert.deepEqual(a.suggestions.slice(0, 2), ["Order this", "Something else"]);
});

// --- B, C: say back every ask, keep every ask -------------------------------------------------------------

test("B, C: each limit is kept across turns and said back on the card that meets them", async () => {
  const r = await chat("cus_demo", ...SAHIL);
  const last = r.at(-1);
  meetsSahil(hero(last), 200);
  assert.match(last.text, /paneer/);
  assert.match(last.text, /veg/);
  assert.match(last.text, /under ₹200 at ₹[\d,]+ \(₹[\d,]+ all in\)/);
  assert.match(last.text, /rated \d(?:\.\d)?/);
  assert.match(last.text, /mild|not spicy/);
});

test("C: raising the budget keeps the dish, diet, rating and spice", async () => {
  const r = await chat("cus_demo", ...SAHIL, "Okay, so I'll update my budget from 200 to 300. Can you show me the burger now?");
  meetsSahil(hero(r.at(-1)), 300);
});

test("C: 'less spicy', 'don't want spicy', 'zyada teekha nahi' are spice ceilings, never a heat ask", () => {
  for (const t of ["less spicy is what I want", "I don't want spicy", "kam teekha"]) assert.equal(parseAsk(t, {}).ask.spiceMax, 1, t);
  for (const t of ["zyada teekha nahi", "not too spicy"]) assert.equal(parseAsk(t, {}).ask.spiceMax, 2, t);
  for (const t of ["less spicy", "zyada teekha nahi"]) assert.equal(parseAsk(t, {}).ask.spiceMin, undefined, t);
});

test("G: 4+ is a 4.0 floor", () => {
  assert.equal(parseAsk("I want 4+ rated", {}).ask.minRating, 4);
});

// --- Budget = the food price ------------------------------------------------------------------------------

test("budget: 'under ₹X' is the food price; the reply shows both prices", () => {
  assert.equal(priceAllIn({ itemTotalPaise: 15900, grandTotalPaise: 20900 } as any), "₹159 (₹209 all in)");
  assert.equal(priceAllIn({ itemTotalPaise: 20900, grandTotalPaise: 20900 } as any), "₹209 all in");
});

// --- D: nothing fits -> the closest as a card, and a yes takes it ----------------------------------------

test("D: nothing fits shows the closest as a card with one line, and 'that's fine' orders it", async () => {
  const [, b, c] = await chat("cus_demo", "paneer wrap chahiye", "4.5 plus rating and under 60", "ok thats fine");
  assert.ok(b.options?.length, `no card: ${b.text}`);
  assert.match(b.text, /the closest is .+ Want it\?$/i);
  assert.match(b.text, /over your ₹60/);
  assert.deepEqual(b.suggestions.slice(0, 2), ["Order this", "Something else"]);
  assert.ok(c.confirmation, c.text);
});

test("D: a price said back as a yes orders the card on screen ('the 272 burger is fine')", async () => {
  const r = await chat("cus_demo", ...SAHIL);
  const card = hero(r.at(-1));
  const rupees = Math.round(card.bill.grandTotalPaise / 100);
  const [y] = await (async () => {
    let conv: string | undefined;
    for (const text of SAHIL) conv = (await agent.handleTurn({ customerId: "cus_demo", conversationId: conv, input: { type: "text", text } })).conversationId;
    return [(await agent.handleTurn({ customerId: "cus_demo", conversationId: conv, input: { type: "text", text: `Okay, the ${rupees} burger is fine.` } })).reply];
  })();
  assert.ok(y.confirmation, y.text);
});

// --- E: show me ---------------------------------------------------------------------------------------------

test("E: 'can you show me?' shows the card last offered, never 'outside my kitchen'", async () => {
  for (const ask of ["Can you show me?", "Can you show it to me?", "Can you show me the burger that you're recommending above?", "dikhao"]) {
    const r = await chat("cus_demo", ...SAHIL, ask);
    const before = hero(r.at(-2));
    const after = hero(r.at(-1));
    assert.ok(after, `${ask}: ${r.at(-1).text}`);
    assert.doesNotMatch(r.at(-1).text, /outside my kitchen|only help with food/i);
    assert.equal(main(after).id, main(before).id, ask);
  }
});

// --- F: a question about the card -------------------------------------------------------------------------

test("F: 'does it have paneer? is it 4+ and under 300?' is answered for that card, yes or no each", async () => {
  const r = await chat("cus_demo", ...SAHIL, "Does it have a paneer? Is it 4+ rated and under 300?");
  const t = r.at(-1).text;
  assert.match(t, /paneer/);
  assert.match(t, /4\+/);
  assert.match(t, /under ₹300/);
  assert.equal(main(hero(r.at(-1))).id, main(hero(r.at(-2))).id);
});

test("F: when the card fails the question, the reply says no and leads to one that fits", async () => {
  const r = await chat("cus_demo", "aloo tikki burger", "Does it have paneer?");
  const t = r.at(-1).text;
  assert.match(t, /no paneer|doesn't have paneer/i);
  const card = hero(r.at(-1));
  if (card) assert.match(card.dishes.map((d: any) => d.name).join(" "), /paneer/i);
});

// --- for myself -----------------------------------------------------------------------------------------------

test("'I am just ordering for myself' keeps one plate and the same search", async () => {
  const r = await chat("cus_demo", ...SAHIL, "I am just ordering for myself, not for anyone else.");
  const last = r.at(-1);
  meetsSahil(hero(last), 200);
  assert.doesNotMatch(last.text, /Still on|Want help picking/);
});

// --- After the bill opens: "show me" shows it again (Sahil's chat replay) -----------------------------------

/** Like chat(), but passes the open bill back the way the app does after a confirmation. */
async function chatWithBill(customerId: string, ...texts: string[]) {
  let conv: string | undefined;
  let bill: any;
  const out: any[] = [];
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, ...(bill ? { bill } : {}) } });
    conv = r.conversationId;
    const rep = r.reply as any;
    if (rep.confirmation) bill = { open: true, orderId: rep.confirmation.orderId, ...(rep.act?.kind === "order" ? { optionId: rep.act.optionId } : {}), totalPaise: rep.confirmation.bill.grandTotalPaise };
    out.push(rep);
  }
  return out;
}

test("a: with the bill open, 'can you show me?' shows the order being placed again, never 'outside my kitchen'", async () => {
  for (const [yes, ask] of [["yes", "Can you show me?"], ["that's fine", "Can you show it to me?"], ["ok", "show me the bill"], ["haan", "dikhao"]] as const) {
    const r = await chatWithBill("cus_demo", "I want veg paneer burger.", yes, ask);
    const bill = r[1].confirmation;
    assert.ok(bill, `${yes}: ${r[1].text}`);
    const last = r.at(-1);
    assert.doesNotMatch(last.text, /outside my kitchen|only help with food/i, ask);
    assert.match(last.text, /^Here it is: .+paneer burger/i, last.text);
    assert.ok(last.confirmation, `${ask}: the bill comes back`);
    assert.deepEqual(last.confirmation.lines.map((l: any) => l.dishId), bill.lines.map((l: any) => l.dishId));
    assert.equal(last.suggestions?.[0], "Pay now");
  }
  // A new food with the bill open is a new search, not the bill.
  const p = await chatWithBill("cus_demo", "I want veg paneer burger.", "yes", "show me pizza");
  assert.ok(!p.at(-1).confirmation && p.at(-1).options?.some((o: any) => /pizza/i.test(o.dishes.map((d: any) => d.name).join(" "))), p.at(-1).text);
});

// --- The fee promise is folded into the price ----------------------------------------------------------------

test("b: a first reply never says the bare 'All in: every fee is included.'; the price carries it, once", async () => {
  for (const [cus, first] of [["cus_demo", "I want veg paneer burger."], ["cus_demo", "Hey, I would like to order a burger."], ["cus_demo2", "biryani"], ["cus_demo2", "pizza"]] as const) {
    const [a, b] = await chat(cus, first, "something else");
    assert.doesNotMatch(a.text, /All in: every fee is included|Prices are all in/, a.text);
    const card = hero(a);
    assert.ok(card, a.text);
    // The pick's own price, with what it costs all in.
    assert.ok(a.text.includes(priceAllIn(card.bill)) || a.text.includes(`${"₹"}${(card.bill.grandTotalPaise / 100).toLocaleString("en-IN")} all in`), `${first}: ${a.text}`);
    assert.doesNotMatch(b.text, /every fee is included/);
  }
});
