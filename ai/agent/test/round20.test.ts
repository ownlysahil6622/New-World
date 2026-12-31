// Round 20 (docs/research/0009 and Sahil's live test of round 19): the user test and interview. Real seed, Wed
// 19:30 IST, rules. Restaurant search, sorts that are never names, time and price asks, more of the same, the yes to
// an offer, category chips, reviews, past orders, why this order, no offers, quantities, and bill and pay intent.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, ChatBillContext, Dish, OptionCard, OrdersService } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { chainIn, goAhead, historyAsk, isMoreSame, isOfferAsk, isOpenStart, isOrderWhy, isPlaceAsk, isUnfinished, likesPick, othersYes, priceAsk, sortAsk, timeLimit } from "../src/ask20.ts";
import { payIntent } from "../src/voice.ts";
import { rejectAsk } from "../src/convo.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

async function talk(customerId = "cus_demo2", fake = false) {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders: OrdersService = fake ? (createFakeOrdersService({ now: () => NOW, catalogue: "seed17" }) as unknown as OrdersService) : createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  let bill: ChatBillContext | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, ...(bill ? { bill } : {}) } });
    conv = res.conversationId;
    const r = res.reply;
    if (r.confirmation) bill = { open: true, orderId: r.confirmation.orderId, ...(r.act?.kind === "order" ? { optionId: r.act.optionId } : {}), totalPaise: r.confirmation.bill.grandTotalPaise };
    if (r.act?.kind === "pay") assert.ok(!r.options?.length && !r.confirmation, "a pay act carries no options or bill");
    return r;
  };
  const main = (c: OptionCard): Dish => {
    const mains = c.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((mains[0] ?? c.dishes[0])!.dishId)!;
  };
  return { say, orders, main };
}

// ---------------------------------------------------------------------------
// Reading the words (0009 verbatim)
// ---------------------------------------------------------------------------

test("readers: time, floors, ranges, sorts, places, chains and the short asks", () => {
  assert.equal(timeLimit("Hi, I want something which can be delivered in 20 minutes"), 20);
  assert.equal(timeLimit("biryani for 2"), undefined);
  assert.deepEqual(priceAsk("Can you give me something which is more than 250 rupees?"), { minRupees: 250 });
  assert.deepEqual(priceAsk("between 200 and 300"), { minRupees: 200, maxRupees: 300 });
  assert.equal(priceAsk("not more than 400"), undefined, "a negated floor is a ceiling");
  assert.equal(priceAsk("300 se upar nahi"), undefined);
  assert.equal(sortAsk("Which is the nearest one?"), "nearest");
  assert.equal(sortAsk("show by delivery time"), "fastest");
  assert.equal(sortAsk("sort by rating"), "rating");
  assert.ok(isPlaceAsk("Can you show me the nearest burger place?"));
  assert.ok(isPlaceAsk("No, I want a proper burger place"));
  assert.ok(!isPlaceAsk("place the order"));
  assert.equal(chainIn("Is there a McDonald's nearby?")?.name, "McDonald's");
  assert.ok(isMoreSame("Is there any other option?"));
  assert.ok(isOpenStart("What should I eat today?"));
  assert.ok(isUnfinished("Hey, hi. So I want."));
  assert.ok(isOfferAsk("Which one has an offer?") && isOfferAsk("any discount?"));
  assert.equal(historyAsk("What did I order last time?"), "last");
  assert.equal(historyAsk("repeat my last order"), undefined, "a reorder is not a question");
  assert.equal(historyAsk("Something new I have not tried"), "new");
  assert.ok(isOrderWhy("Why are these in this order?"));
  assert.equal(othersYes("Yes, please show me other 4")?.n, 4);
});

test("readers: liking the pick, going ahead, paying after a 'No,'", () => {
  assert.ok(likesPick("Oh, I love it. Let's continue."));
  assert.ok(!likesPick("I don't love it"));
  assert.deepEqual(goAhead("No, I like Bun Tikki burger. We can go to order."), { target: "bun tikki burger" });
  assert.deepEqual(goAhead("that's the one"), { target: "" });
  assert.equal(goAhead("No, I like it but show me more"), undefined);
  assert.ok(payIntent("No, let's pay", true));
  assert.ok(payIntent("Okay, let's pay", true));
  assert.equal(rejectAsk("Not Tikki Chole burger, something else")?.name, "tikki chole burger");
});

// ---------------------------------------------------------------------------
// The conversation
// ---------------------------------------------------------------------------

test("time: nothing can meet 20 min, so the line says so and leads with the quickest; 30 min is met", async () => {
  const { say } = await talk();
  const r = await say("Hi, I want to order something quick today, which can be delivered in 20 minutes");
  // r37: the no-match line. It says plainly that nothing fits within 20 minutes, and the closest card is shown with its
  // own real time, asked before the limit is relaxed (never a silent swap past the limit).
  assert.match(r.text, /within 20 min/i);
  assert.match(r.text, /no dish fit|nothing/i, r.text);
  assert.ok(r.options?.length, r.text);
  const lead = r.options!.find((o) => o.optionId === r.pick) ?? r.options![0]!;
  assert.ok(lead.eta.maxMinutes > 20, "the shown card really is over the limit, and that is said");
  assert.match(r.text, new RegExp(`${lead.eta.maxMinutes} minutes`));
  assert.ok(!r.act && !r.confirmation);
  const { say: say2, main } = await talk("cus_demo");
  // r37: a broad ask shows categories first; the time limit stays on the cards that follow.
  const r2 = await say2("I want something within 30 minutes");
  assert.match(r2.text, /within 30 minutes/i);
  assert.ok(!r2.options?.length && (r2.ask?.options.length ?? 0) >= 2, r2.text);
  const r3 = await say2(r2.ask!.options.find((o) => /south indian/i.test(o.label))?.text ?? r2.ask!.options[0]!.text);
  assert.ok(r3.options?.length, r3.text);
  for (const o of r3.options!) assert.ok(o.eta.maxMinutes <= 30, `${main(o).name} ${o.eta.maxMinutes}`);
});


for (const fake of [false, true]) {
  // r37: one path shows dishes, never place lists (as the McDonald's test below). Kept: every card is safe for a veg,
  // peanut-allergic customer; "which is the nearest one?" is a question about the cards, answered from their own data,
  // never a name search and never a pick; a position word then picks that card.
  test(`places (${fake ? "fake service, built from the menu" : "real service"}): burger dishes that are safe, 'nearest' is a question about the cards, a position picks one`, async () => {
    const { say, orders, main } = await talk("cus_demo", fake);
    const r = await say("Can you show me the nearest burger place?");
    assert.ok((r.options?.length ?? 0) >= 2, r.text);
    for (const o of r.options!) {
      const d = orders.getDish(main(o).id)!;
      assert.match(d.name, /burger/i);
      assert.equal(d.diet, "veg", `${d.name} for a veg customer`);
      assert.ok(!d.allergens.includes("peanut"), `${d.name} has peanuts`);
    }
    const w = await say("Which is the nearest one?");
    assert.doesNotMatch(w.text, /in the name/);
    assert.ok(!w.act && !w.confirmation, "a question never picks");
    const names = r.options!.map((o) => main(o).name);
    assert.ok(names.some((n) => w.text.includes(n)), `answers with a card on screen: ${w.text}`);
    assert.match(w.text, /nearest|closest|km|minutes/i);
    const p = await say("the second place");
    assert.equal(p.act?.kind, "order");
    assert.equal(p.act?.kind === "order" ? p.act.optionId : undefined, r.options![1]!.optionId);
  });
}

test("a real chain: we don't list it, similar places of ours, nothing invented", async () => {
  const { say } = await talk("cus_demo");
  const r = await say("Is there a McDonald's nearby?");
  // Round 37 rewrite: one path shows dishes, not place lists; the chain is named and the burgers are ours.
  assert.match(r.text, /^We don't list McDonald's\. Here are similar burgers near you/);
  assert.ok(r.options?.length);
});

test("a floor is a floor: 'more than 250' is over ₹250, never 'Under'", async () => {
  const { say } = await talk();
  await say("burger");
  const r = await say("Can you give me something which is more than 250 rupees?");
  assert.match(r.text, /over ₹250/i); // round 37: the r37 filter line ("All over ₹250: ...")
  for (const o of r.options!) assert.ok(o.bill.grandTotalPaise >= 25_000, `${o.headline} ₹${o.bill.grandTotalPaise / 100}`);
});

test("more of the same, a counted list with ratings, and yes to 'the other 4'", async () => {
  const { say, main } = await talk();
  await say("paneer burger");
  const m = await say("Is there any other option?");
  assert.doesNotMatch(m.text, /Still on/);
  // Round 36 (Sahil, fix 3): "other options" is a food request that shows other kinds of food, built from the menu.
  assert.ok((m.ask?.options.length ?? 0) >= 6 || m.options?.length, JSON.stringify(m.ask));
  const l = await say("List down 5 burgers with ratings");
  // r37: the count asked is the count shown; every card is a burger (the word "with" is not a dish word); one fit for
  // all, so the ranking falls to rating: highest first. The old "highest rated first" wording is dropped.
  assert.equal(l.options!.length, 5);
  for (const o of l.options!) assert.match(main(o).name, /burger/i);
  const rs = l.options!.map((o) => main(o).rating ?? 0);
  assert.deepEqual(rs, [...rs].sort((a, b) => b - a), "highest rated first");
  const y = await say("Yes, please show me other 4");
  // r37: "other 4" is "4 more": four new burgers, none already shown.
  const seen = new Set(l.options!.map((o) => main(o).id));
  assert.equal(y.options?.length, 4, y.text);
  for (const o of y.options!) assert.ok(!seen.has(main(o).id) && /burger/i.test(main(o).name), main(o).name);
});

// Round 31 (decision 0028 #4): with nothing known, the open start is the either-or ("Something light, or properly
// filling?"), not the category chips; two questions at most, then a pick. A food said goes straight to it.
test("open start: the either-or, two questions at most, then a pick; a food said gives the normal answer", async () => {
  const { say, main } = await talk();
  // r37: a broad ask shows categories first (one question with category chips, no cards), then a category gives cards.
  const v = await say("What should I eat today?");
  assert.ok(!v.options?.length && (v.ask?.options.length ?? 0) >= 2, v.text);
  assert.match(v.text, /\?/);
  const x = await say(v.ask!.options[0]!.text);
  assert.ok(x.options?.length && x.pick, x.text);
  const b = await say("burger");
  assert.match(main(b.options![0]!).name, /burger/i);
});



test("quantity: '4 non-veg burgers for us' is 4 on one bill; 'make it 4' sets it; a veg profile is told plainly", async () => {
  const { say, main } = await talk();
  const r = await say("4 non-veg burgers for us");
  assert.equal(r.options!.length, 1);
  assert.notEqual(main(r.options![0]!).diet, "veg");
  assert.equal(r.options![0]!.dishes.find((d) => d.dishId === main(r.options![0]!).id)!.qty, 4);
  await say("burger");
  const m = await say("make it 4");
  assert.equal(m.confirmation!.lines[0]!.qty, 4);
  const { say: vsay } = await talk("cus_demo");
  // r37: a veg profile asking for meat is told plainly and asked first; nothing non-veg is shown.
  const v = await vsay("4 non-veg burgers for us");
  assert.match(v.text, /^You're set to veg, so I can't (?:add|show) non-veg\..*\?$/);
  assert.ok(!v.options?.length && !v.confirmation);
});

test("past orders: last time, the usual, and something new excludes what was ordered", async () => {
  const { say, orders, main } = await talk();
  const tried = new Set(orders.getCustomer("cus_demo2")!.orderHistory.flatMap((o) => o.lines.map((l) => l.dishId)));
  assert.match((await say("What did I order last time?")).text, /^Last time, on \d+ \w+, you had /);
  assert.match((await say("what do I usually get?")).text, /^You usually get /);
  const n = await say("Something new I have not tried");
  assert.match(n.text, /haven't ordered before/);
  for (const o of n.options!) assert.ok(!tried.has(main(o).id), `${main(o).name} was ordered before`);
});

test("why this order: the basis, or the sort the customer chose", async () => {
  const { say, main } = await talk();
  // r37 (Liang is building this): the answer is the ranking basis (fit, then rating, popularity, price, delivery time),
  // never a description of one card; after a sort the customer chose, it names that sort.
  await say("burger");
  const w = await say("Why are these in this order?");
  assert.doesNotMatch(w.text, /^The .+ from .+: rated/, "a basis, not one card's description");
  assert.match(w.text, /rat(?:ed|ing)/i);
  assert.match(w.text, /match|fit|asked/i);
  const sorted = await say("sort by rating");
  assert.ok((sorted.options?.length ?? 0) >= 2, `the sort the customer chose is applied: ${sorted.text}`);
  const rs = sorted.options!.map((o) => main(o).rating ?? 0);
  assert.deepEqual(rs, [...rs].sort((x, y) => y - x));
  assert.match((await say("Why are these in this order?")).text, /highest rated first|by rating|rating first/i);
});

test("Sahil's live test: liking the pick offers the bill, 'we can go to order' orders it, 'No, let's pay' pays", async () => {
  const { say, main, orders } = await talk();
  await say("Hey, I would like to have a burger");
  await say("I don't want Kanda Bhaji burger");
  await say("Can you recommend me something under 200?");
  await say("I'm a vegetarian");
  const n = await say("Not Tikki Chole burger, something else");
  // r37: "something else" is broad, so other kinds of food may come first; the refused dish never comes back.
  assert.ok(n.options?.length || (n.ask?.options.length ?? 0) >= 2, n.text);
  assert.ok((n.options ?? []).every((o) => !/tikki chole/i.test(main(o).name)));
  const love = await say("Oh, I love it. Let's continue.");
  // r37: nothing single is on screen to love, so it asks; it never orders.
  assert.equal(love.act, undefined);
  assert.ok(!love.confirmation);
  const o0 = await say("No, I like Bun Tikki burger. We can go to order.");
  // r37: two kitchens make a "Bun Tikki Burger", so the named dish may come up as cards to choose from; never another dish.
  const o = o0.act?.kind === "order" ? o0 : await say("the first one");
  assert.ok(o0.act || (o0.options ?? []).every((c) => /bun.*tikki/i.test(main(c).name)), o0.text);
  assert.equal(o.act?.kind, "order");
  assert.match(orders.getDish(o.confirmation!.lines[0]!.dishId)!.name, /Bun Tikki/);
  const d = await say("how much is delivery?");
  assert.match(d.text, /^Delivery is ₹\d+\. Your bill: .* ₹\d+ in total/); // round 31: the total only
  for (const t of ["Okay, let's pay", "No, let's pay"]) {
    const p = await say(t);
    assert.equal(p.act?.kind, "pay", `${t}: ${p.text}`);
    assert.doesNotMatch(p.text, /Still on/);
  }
});

test("bill present: a yes to the offer opens it; an unclear turn never says 'Still on'; 'I would like to order X' opens X's bill", async () => {
  const { say } = await talk();
  // r37: with two or more cards said aloud a bare yes gets "which one?", so the customer says which (by position).
  await say("burger");
  const y0 = await say("yes");
  assert.ok(!y0.act && !y0.confirmation && /which one/i.test(y0.text), y0.text);
  await say("Oh, I love the first one. Let's continue.");
  assert.doesNotMatch((await say("hmm")).text, /Still on/);
  const { say: s2, orders, main } = await talk();
  await s2("veg burger");
  const r0 = await s2("I would like to order bun tikki burger");
  // r37: two kitchens make a "Bun Tikki Burger", so it may ask which; never another dish, never billed silently.
  assert.ok(r0.act || (r0.options ?? []).every((c) => /bun.*tikki/i.test(main(c).name)), r0.text);
  const r = r0.act ? r0 : await s2("the first one");
  assert.equal(r.act?.kind, "order");
  assert.match(orders.getDish(r.confirmation!.lines[0]!.dishId)!.name, /Bun Tikki/);
});

// Review r20 (Carmack): the hybrid path keeps the local reading's time limit, price floor and sort.
test("mergeWithLocal keeps maxEtaMin, minBudgetPaise and sortBy; a floor misread as a ceiling is dropped", async () => {
  const { mergeWithLocal } = await import("../src/hybrid.ts");
  const { parseRequest } = await import("../src/rules.ts");
  const local = parseRequest("burger more than 250 rupees in 30 minutes, highest rated first", 2);
  assert.equal(local.minBudgetPaise, 25000);
  const model = { kind: "order", keywords: ["burger"], allergens: [], budgetPaise: 25000 } as unknown as typeof local;
  const out = mergeWithLocal(model, local, undefined);
  assert.equal(out.minBudgetPaise, 25000);
  assert.equal(out.budgetPaise, undefined);
  assert.equal(out.maxEtaMin, local.maxEtaMin);
  assert.ok(local.maxEtaMin);
  assert.equal(out.sortBy, local.sortBy);
});
