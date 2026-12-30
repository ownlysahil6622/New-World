// Round 4 (items 1-4): honest replies, the dish asked for, edits by talking, "why this". Owner: Liang.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { parseEdit } from "../src/edit.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { honesty } from "../evals/grade.ts";

function setup() {
  const orders = createFakeOrdersService();
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {} });
  let cid: string | undefined;
  const say = async (text: string, customerId = "cus_demo") => {
    const r = await agent.handleTurn({ customerId, conversationId: cid, input: { type: "text", text } });
    cid = r.conversationId;
    return r.reply;
  };
  return { orders, say };
}

test("live bug: 'zyada teekha nahi' never says mild when the card is medium, and both biryanis are chicken", async () => {
  const { orders, say } = setup();
  // Round 31 (decision 0028): "700 tak" is the whole bill; two chicken biryanis are ₹746 in total, so 800.
  const r = await say("do log ke liye chiken biryni, zyada teekha nahi, 800 tak");
  assert.ok(r.options?.length);
  // Round 9: the asked spice may be said back only as what did not fit ("(nothing mild fits)", the "I took" word).
  assert.doesNotMatch(r.text, /\bmild\b(?! fits\))/);
  // r37: the heat is checked on the card data (not too spicy = at most medium), not on the word "medium".
  for (const o of r.options!) for (const d of o.dishes) {
    assert.match(d.name, /Chicken.*Biryani/i);
    assert.ok(orders.getDish(d.dishId)!.spiceLevel <= 2, `${d.name} is too hot`);
  }
  assert.deepEqual(honesty(orders, r), []);
});

test("why this: short, facts only, at most two", async () => {
  const { say } = setup();
  const r = await say("dinner for two under 800");
  for (const o of r.options ?? []) {
    assert.ok(o.whyThis.length > 0 && o.whyThis.length <= 45, o.whyThis);
    assert.ok(o.whyThis.split(" · ").length <= 2);
    assert.doesNotMatch(o.whyThis, /top rated|rating/i, "no ratings in the data, so never claimed");
  }
});

test("edits: add a drink re-quotes the same card; picking in words only opens the bill", async () => {
  const { say } = setup();
  const a = await say("chicken biryani for two");
  const b = await say("add a drink");
  assert.equal(b.options?.length, 1);
  assert.equal(b.options![0]!.restaurant.id, a.options![0]!.restaurant.id);
  assert.ok(b.options![0]!.bill.grandTotalPaise > a.options![0]!.bill.grandTotalPaise);
  const c = await say("pehla wala");
  assert.ok(c.confirmation, "a bill to confirm");
  // Round 34 Part 2 (brief 3.1): a pick said in words ("pehla wala") is confirmed first like any order in words;
  // autoConfirm answers that yes, so the reply is the pay step.
  assert.match(c.text, /Tap Pay with UPI|Pay by UPI|UPI se pay/); // Part 4 (rule 3): "pehla wala" is Hinglish
});

test("edits: over the budget is never a card; yes shows it", async () => {
  const { say } = setup();
  // r37: under 700 the biryani plus a dessert now fits (₹515), so the cap is 450 (biryani ₹410, with phirni ₹515).
  // Over the cap: no card, or a card whose reply says it is over the 450 (any wording, ₹ or rupees).
  await say("chicken biryani for two under 450");
  const b = await say("add dessert");
  if (b.options?.length) assert.match(b.text, /(?:over|above|more than)[^.]*(?:₹450|450 rupees)/i, b.text);
  else assert.match(b.text, /450/);
  // r37 (Steve, safety 10): the over-budget card is already shown with its "Add it anyway?"; the yes opens its bill
  // (the confirm is answered by the fixture), so the customer said yes to the higher total knowingly.
  const c = await say("yes");
  if (b.options?.length) {
    assert.ok(c.confirmation, c.text);
    assert.equal(c.confirmation!.bill.grandTotalPaise, b.options[0]!.bill.grandTotalPaise);
  } else assert.equal(c.options?.length, 1);
});

test("parseEdit reads English and Hinglish follow-ups", () => {
  assert.deepEqual(parseEdit("thoda aur teekha"), { kind: "spice", dir: 1 });
  assert.deepEqual(parseEdit("zyada teekha nahi"), { kind: "spice", dir: -1 });
  assert.deepEqual(parseEdit("sasta wala"), { kind: "cheaper" });
  assert.deepEqual(parseEdit("ek aur"), { kind: "people", plus: 1 });
  assert.deepEqual(parseEdit("make it for three"), { kind: "people", to: 3 });
  assert.deepEqual(parseEdit("naan hata do"), { kind: "remove", what: "naan" });
  assert.deepEqual(parseEdit("add a coke"), { kind: "add", what: "coke", qty: 1 });
  assert.equal(parseEdit("chicken biryani for two under 700"), undefined);
});

// ---------- Review round 4 (Carmack): the suggested chips must work when tapped ----------

test("review r4: the 'Yes, show it' and 'No, keep it' chips do what they say", async () => {
  // r37: cap 450 so the dessert is over it (see above); "keep it" is checked on the cards, not the words "no change".
  const yes = setup();
  await yes.say("chicken biryani for two under 450");
  await yes.say("add dessert");
  const shown = await yes.say("Yes, show it");
  assert.equal(shown.options?.length, 1, shown.text);

  const no = setup();
  await no.say("chicken biryani for two under 450");
  await no.say("add dessert");
  const kept = await no.say("No, keep it");
  assert.equal(kept.confirmation, undefined);
  for (const o of kept.options ?? []) for (const d of o.dishes) assert.notEqual(no.orders.getDish(d.dishId)!.course, "dessert", d.name);
  assert.doesNotMatch(kept.text, /missed that|say that again/i);
});

// Round 29 (Sahil, rules C and D): the dish is kept (never a jump to another category to meet the budget), and the
// closest is one card with its miss said, never words alone. Before: 'A cheaper pick' switched to Bisi Bele Bath.
test("review r4: 'A cheaper pick' is a card, never words alone, and keeps the dish", async () => {
  const { orders, say } = setup();
  await say("paneer biryani for two under 500");
  const r = await say("A cheaper pick");
  assert.equal(r.options?.length, 1, r.text);
  assert.doesNotMatch(r.text, /nothing fits/i);
  assert.match(r.options![0]!.dishes.map((d) => d.name).join(" "), /paneer/i);
  assert.ok(r.options![0]!.bill.itemTotalPaise <= 50000 || /over your ₹500/.test(r.text), r.text);
  assert.deepEqual(honesty(orders, r), []);
});

test("review r4: a veg customer asking to add chicken hears why, and nothing non-veg is added", async () => {
  const { say } = setup();
  await say("paneer biryani", "cus_veg");
  const r = await say("add chicken tikka", "cus_veg");
  assert.match(r.text, /set to veg/);
  assert.equal(r.options, undefined);
});
