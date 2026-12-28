// Round 30: Sahil's second live test (veg paneer biryani under ₹200, then "details of mini veg biryani", then "Pay.")
// and a friend's first test ("suggest me good thing for breakfast"). Owner: Liang.
// Assertions read the cards' own seed facts, never exact menu prices.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { servingAsk, servingLine } from "../src/r30.ts";
import { payIntent, sayPay } from "../src/voice.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const evening = new Date("2026-12-23T19:30:00+05:30");
const morning = new Date("2026-12-28T09:00:00+05:30");
function at(when: Date) {
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => when });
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
  return { orders, chat };
}
const E = at(evening);
const M = at(morning);
const hero = (r: any) => (r.options ?? []).find((o: any) => o.optionId === r.pick) ?? r.options?.[0];
const mainName = (o: { orders: any }, card: any) => o.orders.getDish(card.dishes[0].dishId).name as string;

const SAHIL = [
  "I would like to order a veg biryani",
  "I want biryani under 200, and that is supposed to be a veg paneer biryani",
  "Do you have something under 200?",
  "Can you give me details of mini veg biryani? Is it serving one person or two-person or more?",
  "No, the mini veg biryani that you mentioned above, can you give me details about it?",
  "Okay, I would like to order it",
];

// --- a: a dish named in this chat is the one asked about ---------------------------------------------------------

test("a: 'details of mini veg biryani, is it for one or two?' answers for the dish the chat named, serving first", async () => {
  for (const o of [E, M]) {
    const r = await o.chat("cus_demo2", ...SAHIL);
    for (const i of [3, 4]) {
      assert.doesNotMatch(r[i].text, /can't find/i);
      assert.equal(mainName(o, hero(r[i])), "Mini Veg Biryani", r[i].text);
    }
    assert.match(r[3].text, /^Mini Veg Biryani serves 1, about \d+ g\./);
    assert.equal(r[5].act?.kind, "order");
    const billed = r[5].confirmation.lines.map((l: any) => o.orders.getDish(l.dishId).name);
    assert.deepEqual(billed, ["Mini Veg Biryani"]);
  }
});

test("a: 'how many people does it serve?' about the card on screen, from its own data", async () => {
  const r = await E.chat("cus_demo2", "veg biryani", "how many people does it serve?");
  const d = E.orders.getDish(hero(r[0]).dishes[0].dishId);
  assert.match(r[1].text, new RegExp(`^${d.name.replace(/\s*\([^)]*\)\s*$/, "").replace(/[()]/g, ".")} serves ${Math.max(1, d.serves)}\\b`));
});

test("a: servingAsk reads questions, never a party order", () => {
  for (const s of ["Is it serving one person or two-person or more?", "how many people does it serve", "how big is it?", "is it enough for two?", "kitne log kha sakte hain"]) assert.ok(servingAsk(s), s);
  for (const s of ["biryani for two people", "I want a big pizza", "order 2 biryanis", "veg thali for 4"]) assert.ok(!servingAsk(s), s);
  assert.equal(servingLine({ name: "Mini Veg Biryani", serves: 1, portion: "1 mini handi (400 g)" } as any), "Mini Veg Biryani serves 1, about 400 g.");
  assert.equal(servingLine({ name: "Family Pack (Serves 4)", serves: 4, portion: "1 kg" } as any), "Family Pack serves 4 (1 kg).");
});

// --- b, g: an honest closest; "closest" only when something is missing ------------------------------------------

test("b: no paneer biryani under ₹200: what is missing, the closest's price, and the in-budget one without paneer", async () => {
  const r = await M.chat("cus_demo2", "I want biryani under 200, and that is supposed to be a veg paneer biryani");
  const x = r[0];
  assert.ok(x.closest && x.closest === x.pick, "closest flag on the pick");
  assert.equal(x.options.length, 2);
  assert.match(x.text, /^No paneer biryani under ₹200/);
  assert.match(x.text, /₹\d+ over your ₹200/);
  const alt = x.options.find((o: any) => o.optionId !== x.pick);
  assert.ok(alt.bill.itemTotalPaise <= 20000, "the alternative is within budget");
  assert.doesNotMatch(mainName(M, alt), /paneer/i);
  assert.match(x.text, new RegExp(`${mainName(M, alt)}[^.]*without paneer`));
  assert.equal(x.offer?.optionId, x.pick);
  assert.equal(x.suggestions[0], "Order this");
});

test("g: a full match is never called the closest", async () => {
  const r = await E.chat("cus_demo2", "veg paneer biryani under 200");
  assert.ok(!r[0].closest);
  assert.doesNotMatch(r[0].text, /closest/i);
  assert.match(mainName(E, hero(r[0])), /paneer/i);
});

// --- c: a spoken pay with the bill open pays; never without one -----------------------------------------------

test("c: 'Pay.', 'Pay. Pay.', 'pay pay', 'haan pay karo' with the bill open: the UPI step", async () => {
  for (const said of ["Pay.", "Pay. Pay.", "Pay. Pay. Pay.", "pay pay", "pay now", "ok pay", "haan pay karo", "payment kar do"]) {
    const r = await E.chat("cus_demo2", "veg biryani", "order it", said);
    assert.equal(r[1].act?.kind, "order");
    assert.equal(r[2].act?.kind, "pay", `${said}: ${r[2].text}`);
  }
});

test("c: pay words never pay without an open bill, and other words never pay", async () => {
  for (const said of ["Pay. Pay.", "pay pay", "haan pay karo"]) {
    const r = await E.chat("cus_demo2", "veg biryani", said);
    assert.notEqual(r[1].act?.kind, "pay", said);
    assert.equal(payIntent(said, false), undefined, said);
  }
  for (const said of ["pay later", "don't pay", "who pays the delivery?", "pay attention"]) assert.ok(!sayPay(said), said);
});

// --- e: a vague ask gets the kinds first ---------------------------------------------------------------------------

test("e: 'suggest me good thing for breakfast': the kinds of breakfast on the menu, with chips, no cards", async () => {
  const r = await M.chat("cus_demo2", "Hi, suggest me good thing for breakfast");
  assert.match(r[0].text, /^For breakfast there's .+\. What sounds good\?$/);
  assert.ok(!r[0].options?.length);
  assert.ok(r[0].ask.options.length >= 2);
  assert.deepEqual(r[0].suggestions, r[0].ask.options.map((o: any) => o.label));
  assert.doesNotMatch(r[0].text, /closest/i);
});

test("e: a veg customer never hears omelettes", async () => {
  const r = await M.chat("cus_demo", "what should I eat for breakfast?");
  assert.match(r[0].text, /^For breakfast there's/);
  assert.doesNotMatch(r[0].text, /omelette|egg/i);
});

test("e: a specific ask still goes straight to a dish; a mood chip is not vague", async () => {
  for (const said of ["veg biryani", "paneer burger under 200", "something light", "surprise me"]) {
    const r = await E.chat("cus_demo2", said);
    assert.ok(!/^(?:For|Right now|At this hour) .*there's/.test(r[0].text), `${said}: ${r[0].text}`);
  }
});

// --- f: an open ask shows three, and the line names them ---------------------------------------------------------

test("f: 'I need some veg options' after the kinds: three cards, the line names all three, offer on the top pick", async () => {
  const r = await M.chat("cus_demo2", "Hi, suggest me good thing for breakfast", "I need some veg options", "No, something else");
  for (const x of [r[1], r[2]]) {
    assert.equal(x.options.length, 3);
    assert.ok(!x.onePick && !x.count && !x.closest);
    assert.equal(x.pick, x.options[0].optionId);
    assert.deepEqual(x.runnerUps, x.options.slice(1).map((o: any) => o.optionId));
    assert.match(x.text, /Top pick: .+, ₹\d+\. Also .+ and .+\./);
    assert.match(x.text, /Want one of these, or something else\?$/);
    for (const c of x.options) {
      const n = mainName(M, c).replace(/\s*\([^)]*\)\s*$/, "");
      assert.ok(x.text.includes(n), `${n} in: ${x.text}`);
      assert.ok(x.spoken.includes(n), `${n} spoken`);
      assert.equal(M.orders.getDish(c.dishes[0].dishId).diet, "veg");
    }
    assert.equal(x.offer?.optionId, x.pick);
    assert.equal(x.suggestions[0], "Order this");
    assert.doesNotMatch(x.text, /closest/i);
  }
  const names = (x: any) => x.options.map((c: any) => c.dishes[0].dishId);
  assert.ok(!names(r[2]).some((id: string) => names(r[1]).includes(id)), "something else is three others");
});

test("f: 'yes' after the three opens the top pick's bill", async () => {
  const r = await M.chat("cus_demo2", "Hi, suggest me good thing for breakfast", "I need some veg options", "yes");
  assert.equal(r[2].act?.kind, "order");
  assert.equal(r[2].act.optionId, r[1].pick);
});
