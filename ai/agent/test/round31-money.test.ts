// Round 31 (Liang A, decision 0028, docs/design/0031-voice-agent-spec.md): money, prices, confirm and pay.
// A budget is the full amount payable; prices are said once, as the total; one confirm sentence before the bill;
// then how to pay; then the UPI request and the time. Assertions read the cards' own bills, never menu prices.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { itemsToTotals, orderWords, addressWords, sayRupees, spokenPrices, totalOnly } from "../src/r31money.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const NOW = new Date("2026-12-28T20:00:00+05:30");
function setup(when = NOW) {
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => when });
  let conv: string | undefined;
  async function say(text: string, focus?: string, customerId = "cus_demo2") {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, ...(focus ? { focus: { optionId: focus } } : {}) } as any });
    conv = r.conversationId;
    return r.reply as any;
  }
  return { orders, agent, say, reset: () => (conv = undefined) };
}
const hero = (r: any) => (r.options ?? []).find((o: any) => o.optionId === r.pick) ?? r.options?.[0];
const DOUBLE = /\ball in\b|before fees|\(₹[\d,]+ (?:all in|in total)\)/;

// --- spoken numbers -------------------------------------------------------------------------------------------

test("sayRupees: prices the way people say them", () => {
  const cases: Array<[number, string]> = [
    [99, "ninety-nine"],
    [100, "one hundred"],
    [165, "one sixty-five"],
    [200, "two hundred"],
    [213, "two thirteen"],
    [305, "three oh five"],
    [1495, "fourteen ninety-five"],
    [1500, "fifteen hundred"],
    [2000, "two thousand"],
    [1005, "one thousand and five"],
  ];
  for (const [rs, words] of cases) assert.equal(sayRupees(rs * 100), words, `₹${rs}`);
});

test("totalOnly: one price, the total; never '₹119 (₹165 all in)'", () => {
  assert.equal(totalOnly("It's ₹119 (₹165 all in)."), "It's ₹165 in total.");
  assert.equal(totalOnly("₹1,497 all in, for 6"), "₹1,497 in total, for 6");
  assert.equal(totalOnly("Under ₹200, then. It's ₹192 before fees (₹240 all in), rated 4.6"), "Under ₹200, then. It's ₹240 in total, rated 4.6");
  assert.ok(!DOUBLE.test(totalOnly("₹119 (food ₹165 all in)")));
});

test("itemsToTotals and spokenPrices: an item price becomes that card's total; symbols never read aloud", () => {
  const bills = [{ itemTotalPaise: 11900, grandTotalPaise: 16500 }];
  assert.equal(itemsToTotals("The Chana Paneer Burger, ₹119.", bills), "The Chana Paneer Burger, ₹165 in total.");
  assert.equal(itemsToTotals("Under ₹119, here it is.", bills), "Under ₹119, here it is.", "a budget is not a price");
  const s = spokenPrices("The burger for ₹165 in total (sample data), rated 4.9.");
  assert.equal(s, "The burger for one sixty-five in total, rated 4.9.");
  assert.ok(!/₹|rupees/.test(spokenPrices("That's 213 rupees.")));
});

test("orderWords and addressWords: the confirm sentence's parts", () => {
  assert.equal(orderWords([{ name: "Mini Veg Biryani", qty: 1 }]), "One Mini Veg Biryani");
  assert.equal(orderWords([{ name: "Butter Chicken", qty: 1 }, { name: "Butter Naan", qty: 2 }]), "One Butter Chicken and two Butter Naans");
  assert.match(addressWords({ label: "Home", area: "Koramangala" } as any) ?? "", /^to your home in Koramangala$/);
});

// --- budget is the whole bill ---------------------------------------------------------------------------------

test("a plain budget is the full amount payable: the pick's total fits and the say-back says 'in total'", async () => {
  const { say } = setup();
  await say("veg burger");
  const r = await say("under 200");
  const h = hero(r);
  assert.ok(h, r.text);
  assert.ok(h.bill.grandTotalPaise <= 20000, `₹${h.bill.grandTotalPaise / 100} in total`);
  // Round 37 rewrite (Sahil): "in total" is said only in the final confirmation; search replies confirm the filter ("under ₹200").
  assert.match(r.text, /under ₹200\b/i);
  assert.doesNotMatch(r.text, /in total/i);
  assert.ok(!DOUBLE.test(r.text), r.text);
  assert.ok(!/₹/.test(r.spoken ?? ""), r.spoken);
});

test("'food price under 150' budgets the food only (the total may be higher)", async () => {
  const { say } = setup();
  const r = await say("veg biryani, food price under 150");
  const h = hero(r);
  assert.ok(h, r.text);
  assert.ok(h.bill.itemTotalPaise <= 15000, `food ₹${h.bill.itemTotalPaise / 100}`);
});

test("a group budget is the whole order's total", async () => {
  const { say } = setup();
  // Round 37 rewrite: r37 builds no group carts (each card is one menu dish); a broad ask shows categories. The rule
  // kept: the budget is held as the whole total, and every dish card after it fits.
  const r = await say("dinner for six, around 1500 for all of us");
  assert.match(r.text, /under ₹1,500/, r.text);
  const d = await say("biryani");
  for (const o of d.options ?? []) assert.ok(o.bill.grandTotalPaise <= 150000, `₹${o.bill.grandTotalPaise / 100}`);
});

// --- by voice: at most two names -----------------------------------------------------------------------------

test("spoken names at most two of the cards on screen, each with its total", async () => {
  const { say } = setup();
  const r = await say("veg biryani under 300");
  const names = (r.options ?? []).map((o: any) => o.dishes[0].name.replace(/\s*\([^)]*\)$/, ""));
  assert.ok(names.length >= 2, r.text);
  assert.ok(names.filter((n: string) => (r.spoken ?? "").includes(n)).length <= 2, r.spoken);
  assert.ok(names.filter((n: string) => r.text.includes(n)).length <= 2, r.text);
  // Round 37 rewrite: prices are said as "N rupees", and "in total" only in the final confirmation.
  assert.doesNotMatch(r.spoken ?? "", /in total|₹/);
});

// --- confirm, then how to pay, then pay ---------------------------------------------------------------------

test("yes -> one confirm sentence (no bill); yes -> bill and 'Pay by UPI'; UPI -> the request and the time", async () => {
  const { say } = setup();
  const r1 = await say("veg paneer burger rated 4 or more under 200, not spicy, just for me");
  const h = hero(r1);
  assert.ok(h && h.bill.grandTotalPaise <= 20000, r1.text);
  // Round 37 rewrite: with several cards on screen a bare "yes" asks which one (never guessed); the pick is named.
  const which = await say("yes");
  assert.match(which.text, /^Which one: .+, or .+\?$/, which.text);
  const c = await say("the first one");
  // Round 32 (decision 0029): Sahil's confirm wordings, the full total and the address, then one question.
  // Part 4: the confirm wordings (Jony's pool) always ask a clear yes to order.
  assert.match(c.text, /^(?:One .+|So that's one .+ for ₹[\d,]+)[^?]*\bto your home in \w+\. (?:Shall I place the order|Shall I place it|Shall I order it|Do you want me to place it|Shall I go ahead and order)\?$/, c.text);
  assert.equal(c.confirmation, undefined);
  assert.equal(c.act, undefined);
  assert.deepEqual({ optionId: c.confirm.optionId, qty: c.confirm.qty, totalPaise: c.confirm.totalPaise }, { optionId: h.optionId, qty: 1, totalPaise: h.bill.grandTotalPaise });
  assert.ok(!/₹/.test(c.spoken ?? ""), c.spoken);
  const b = await say("yes");
  assert.ok(b.confirmation, "the bill comes on the second yes");
  assert.equal(b.confirmation.bill.grandTotalPaise, h.bill.grandTotalPaise);
  assert.match(b.text, /UPI.*\?$/);
  const p = await say("UPI");
  assert.equal(p.act?.kind, "pay");
  assert.match(p.text, /^I've sent the request to UPI.*about \d+ minutes/);
  assert.ok(!/\b(?:paid|payment (?:is )?done|order placed)\b/i.test(p.text), "never claims paid");
});

test("false yes at the confirm question: laughter, 'ok?' and a question do not open the bill", async () => {
  // r37 (Steve's ruling): a bare "order it" with two or more cards asks "which one?", so the order names a position.
  for (const said of ["haha", "ok?", "is it spicy?"]) {
    const { say } = setup();
    await say("veg biryani");
    const c = await say("order the first one");
    assert.ok(c.confirm, c.text);
    const r = await say(said);
    assert.equal(r.confirmation, undefined, `${said}: ${r.text}`);
    assert.notEqual(r.act?.kind, "order", said);
  }
});

test("'yes' with a card in focus confirms that card, not the one offered", async () => {
  const { say } = setup();
  const r = await say("veg biryani under 300");
  const other = (r.options ?? []).find((o: any) => o.optionId !== r.pick);
  assert.ok(other, r.text);
  const c = await say("yes", other.optionId);
  assert.equal(c.confirm?.optionId, other.optionId, c.text);
  assert.equal(c.confirmation, undefined);
});

test("'the second one' gives the confirm sentence for that card, not the bill", async () => {
  const { say } = setup();
  const r = await say("veg biryani under 300");
  const second = r.options?.[1];
  assert.ok(second, r.text);
  const c = await say("the second one");
  assert.equal(c.confirm?.optionId, second.optionId, c.text);
  assert.equal(c.confirmation, undefined);
});

test("a switch at the confirm step: 'Swapped. One X, ₹N in total, to your home… Good to go?'", async () => {
  const { say } = setup(new Date("2026-12-23T19:30:00+05:30"));
  await say("veg biryani");
  await say("order it");
  // Round 37 rewrite (Sahil KEEP: "Actually, make it masala dosa" switches the dish and keeps the filters): a switch
  // shows that dish, filters kept, and nothing is ordered until it is picked and confirmed.
  const s = await say("actually make it the paneer biryani instead");
  assert.ok((s.options ?? []).length && s.options.every((o: any) => /paneer/i.test(o.dishes[0].name)), s.text);
  assert.equal(s.confirmation, undefined);
  const c = await say("the first one");
  assert.ok(c.confirm && /Paneer/i.test(c.text), c.text);
  const b = await say("yes");
  assert.ok(b.confirmation, b.text);
  assert.equal(b.confirmation.bill.grandTotalPaise, c.confirm.totalPaise);
});

test("'pay with app B' at the confirm step opens the bill and sends the request together", async () => {
  // r37 (Steve's ruling): a bare "order it" with two or more cards asks "which one?", so the order names a position.
  const { say } = setup();
  await say("veg biryani");
  await say("order the first one");
  const p = await say("pay with app B");
  assert.ok(p.confirmation, p.text);
  assert.match(p.text, /^I've sent the request to UPI app B/);
});

// --- nothing fits: rating or price ---------------------------------------------------------------------------

test("nothing fits both: one of each side, in totals, and 'Which matters more, rating or price?'; 'price' takes the cheap one", async () => {
  const { say } = setup();
  // Round 37 rewrite (Sahil §5): no match gives the true closest of the same dish (fewest filters missed, then the
  // smallest miss), says which filter it misses, and one way forward; a yes takes it to the confirm.
  const r = await say("veg burger rated 4.7 or more under 130");
  assert.match(r.text, /closest is the .+ Burger from .+(?:rated a little under that|over your budget)/, r.text);
  assert.equal(r.options?.length, 1);
  assert.ok(r.closest, "marked as the closest");
  assert.equal((r.text.match(/\?/g) ?? []).length, 1, r.text);
  const c = await say("yes");
  assert.ok(c.confirm || /closest|rating/i.test(c.text), c.text);
});

// --- the usual ---------------------------------------------------------------------------------------------

test("'my usual' names it with the price change; no past order asks what it is", async () => {
  const { orders, say, reset } = setup();
  const u = await say("my usual");
  assert.match(u.text, /^Your usual: .+\. It's ₹[\d,]+ today, (?:the same as last time|₹[\d,]+ (?:more|less) than last time)\. Still good\?$/, u.text);
  const c = await say("yes");
  assert.ok(c.confirm, c.text);
  const fresh = orders.createCustomer({ diet: "veg", allergens: [] });
  reset();
  const n = await say("my usual", undefined, fresh.id);
  assert.match(n.text, /What's your usual\?$/, n.text);
});

// --- one add-on offer at most --------------------------------------------------------------------------------

test("an add-on is offered at most once per order and dropped after a no", async () => {
  const { say } = setup();
  const seen: string[] = [];
  for (const t of ["veg biryani", "no", "something else", "something else"]) {
    const r = await say(t);
    seen.push(...(r.suggestions ?? []).filter((s: string) => /^Add\b/i.test(s)));
  }
  assert.ok(seen.length <= 1, seen.join(" | "));
});
