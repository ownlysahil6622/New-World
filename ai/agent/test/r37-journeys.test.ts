// Round 37: Carmack's journey bugs (rules mode, real menu). One test per behaviour, never a fitted sentence.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, Dish } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";

const mod = (await import("@newworld/orders")) as { createOrdersService: (o?: { now?: () => number }) => { getDish(id: string): Dish | undefined } };
const MORNING = new Date("2026-12-28T09:00:00+05:30");
const EVENING = new Date("2026-12-28T20:00:00+05:30");

function chat(customerId: string, now = EVENING) {
  const orders = mod.createOrdersService({ now: () => now.getTime() });
  const agent = createAgent(orders as never, { mode: "rules", now: () => now, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    return r.reply;
  };
  return { say, orders };
}
const names = (r: AgentReply) => (r.options ?? []).map((o) => o.dishes[0]!.name);
const DEAD = /didn't catch|say that again|missed that|samajh nahi aaya|sunai nahi diya/i;

test("f5/f6: 'ok order it' with kinds of food on screen shows that kind and asks which dish, never 'didn't catch'", async () => {
  for (const [first, pick] of [["gluten free breakfast", "ok order it"], ["chawal aur roti nahi, breakfast me kya hai?", "pehla wala order karo"]] as const) {
    const { say } = chat("cus_demo2", MORNING);
    const a = await say(first);
    assert.ok(!a.options?.length, a.text);
    const b = await say(pick);
    assert.doesNotMatch(b.text, DEAD, b.text);
    assert.ok((b.options?.length ?? 0) >= 2, b.text);
    assert.match(b.text, /\?$/);
    assert.ok(!b.confirmation, b.text);
  }
});

test("f5: the no-list is said back once, not twice in other words", async () => {
  const { say } = chat("cus_demo2", MORNING);
  const a = await say("chawal aur roti nahi, breakfast me kya hai?");
  assert.equal((a.text.match(/\bno (?:rice|wheat)\b/gi) ?? []).length, 1, a.text);
});

test("f7: 'no rice' then 'biryani' finds the biryani the menu makes without rice, and a yes opens its bill", async () => {
  const { say, orders } = chat("cus_demo2", MORNING);
  await say("no rice");
  const b = await say("biryani");
  assert.ok(b.options?.length, b.text);
  for (const o of b.options!) assert.ok(!(orders.getDish(o.dishes[0]!.dishId)?.madeFrom ?? []).includes("rice"), o.dishes[0]!.name);
  const y = await say("yes");
  assert.doesNotMatch(y.text, DEAD, y.text);
  assert.ok(y.confirm || (y.options?.length ?? 0) > 0, y.text);
});

test("e2: 'price matters more' keeps the budget, drops the rating, offers one card; yes opens its bill inside the budget", async () => {
  const { say } = chat("cus_demo2");
  await say("veg burger rated 4.7 or more under 130");
  const p = await say("price matters more");
  assert.equal(p.options?.length, 1, p.text);
  assert.ok(p.options![0]!.bill.grandTotalPaise <= 13000, p.text);
  assert.match(p.text, /under ₹130/);
  const y = await say("yes");
  assert.ok(y.confirm, y.text);
});

test("k20: 'maybe later' lets the customer go warmly, with no question", async () => {
  const { say } = chat("cus_demo2");
  await say("paneer burger");
  const r = await say("maybe later");
  assert.match(r.text, /^No problem at all\.(?!.*\?)/, r.text);
});

test("k15: calories are not on the menu: said so about the dish on screen, never 'I can't find'", async () => {
  const { say } = chat("cus_demo2");
  await say("paneer burger");
  const r = await say("how many calories?");
  assert.match(r.text, /^The menu doesn't list calories.*, so I'd only be guessing\.$/, r.text);
});

test("k04: 'need something quick' puts the fastest first and says the minutes", async () => {
  const { say } = chat("cus_demo2");
  const r = await say("I have a meeting, need something quick");
  assert.ok(r.options?.length, r.text);
  assert.match(r.text, /\bminutes?\b/);
  const etas = r.options!.map((o) => o.eta.maxMinutes);
  assert.equal(etas[0], Math.min(...etas));
});

test("e9: another dish picked while an order is being confirmed is said as 'Swapped.'", async () => {
  const { say } = chat("cus_demo2");
  await say("veg biryani");
  const a = await say("the first one");
  assert.ok(a.confirm, a.text);
  assert.doesNotMatch(a.text, /^Swapped/);
  await say("actually make it the paneer biryani instead");
  const b = await say("the first one");
  assert.ok(b.confirm, b.text);
  assert.match(b.text, /^Swapped\./, b.text);
});

test("s1: a pick by price takes the card at that price; two at it ask which; none offers the nearest; paneer stays", async () => {
  const { say } = chat("cus_demo");
  const a = await say("veg paneer burger, 4 plus, under 200");
  const prices = (a.options ?? []).map((o) => Math.round(o.bill.grandTotalPaise / 100));
  const twice = prices.find((p, i) => prices.indexOf(p) !== i);
  if (twice !== undefined) {
    const t = await say(`the ${twice} one`);
    assert.match(t.text, /Which one\?$/, t.text);
    assert.ok(!t.confirm, t.text);
  }
  const { say: say2 } = chat("cus_demo");
  await say2("veg paneer burger, 4 plus, under 200");
  const n = await say2("Okay, the 272 burger is fine.");
  assert.match(n.text, /^Nothing on your screen is ₹272\. The nearest is the .*paneer.* at ₹\d+\. Shall I get it\?$/i, n.text);
  assert.equal(n.options?.length ?? 0, 0);
  // A budget said with a number is never read as a pick.
  const { say: say3 } = chat("cus_demo");
  await say3("veg paneer burger, 4 plus, under 200");
  const b = await say3("300 bhi chalega");
  assert.doesNotMatch(b.text, /Nothing on your screen/);
});

test("s2/s3: the dish restated with 'any other options?' keeps paneer and shows new ones", async () => {
  const { say } = chat("cus_demo");
  await say("veg burger with paneer in it");
  const a = await say("I want 4+ rated and also under 200.");
  const b = await say("Okay, I've already mentioned to you that I want a veg burger. I want under 200. Do you have any other options?");
  assert.ok(b.options?.length, b.text);
  for (const n of names(b)) assert.match(n, /paneer/i);
  const before = new Set(names(a));
  assert.ok(names(b).some((n) => !before.has(n)), b.text);
});

test("t2/t4: no paneer biryani under 200: the closest beside the in-budget mini biryani; yes asks which; 'the mini one' bills it", async () => {
  const { say } = chat("cus_demo2", MORNING);
  const a = await say("I want a veg paneer biryani under 200");
  assert.equal(a.options?.length, 2, a.text);
  assert.ok(a.options![0]!.bill.grandTotalPaise > 20000);
  assert.ok(a.options![1]!.bill.grandTotalPaise <= 20000);
  assert.match(a.text, /without paneer/);
  const y = await say("yes");
  assert.ok(!y.confirm && !y.confirmation, y.text);
  assert.match(y.text, /^Which one/);
  const m = await say("the mini one");
  assert.ok(m.confirm, m.text);
  assert.match(m.text, /Mini/);
  assert.ok(m.confirm!.totalPaise <= 20000, m.text);
});
