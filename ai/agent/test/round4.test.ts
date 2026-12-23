// Round 4 (items 1-4): honest replies, the dish asked for, edits by talking, "why this". Owner: Liang.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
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
  const r = await say("do log ke liye chiken biryni, zyada teekha nahi, 700 tak");
  assert.ok(r.options?.length);
  assert.doesNotMatch(r.text, /\bmild\b/);
  assert.match(r.text, /medium/);
  for (const o of r.options!) for (const d of o.dishes) assert.match(d.name, /Chicken/);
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
  assert.match(c.text, /Tap Pay with UPI/);
});

test("edits: over the budget is never a card; yes shows it", async () => {
  const { say } = setup();
  await say("chicken biryani for two under 700");
  const b = await say("add dessert");
  assert.equal(b.options, undefined);
  assert.match(b.text, /over your ₹700/);
  const c = await say("yes");
  assert.equal(c.options?.length, 1);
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
