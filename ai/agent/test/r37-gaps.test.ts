// Round 37: Steve's six real gaps, and the bug C ruling, on the one r37 path (rules mode, real seed). One test each.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, Dish } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { OLD_TEMPLATES } from "../src/r37/verify.ts";

const mod = (await import("@newworld/orders")) as { createOrdersService: (o?: { now?: () => number }) => { getDish(id: string): Dish | undefined } };
const NOW = new Date("2026-12-23T19:30:00+05:30");

function chat(customerId = "cus_demo2") {
  const orders = mod.createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders as never, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    for (const re of OLD_TEMPLATES) assert.doesNotMatch(r.reply.text, re, `old template: ${r.reply.text}`);
    assert.ok(r.reply.text.trim(), `"${text}" got no reply`);
    return r.reply;
  };
  return { say, dish: (id: string) => orders.getDish(id)! };
}
const total = (r: AgentReply) => r.confirmation?.bill.grandTotalPaise;
const billOpen = (r: AgentReply) => !!(r.confirmation || (r as { confirm?: unknown }).confirm || /Shall I place it\?|Order kar doon\?/.test(r.text));

test("1: '4 non-veg burgers for us' is one card with 4 of one non-veg burger; a yes opens that bill; a veg profile is asked first", async () => {
  const { say, dish } = chat();
  const r = await say("4 non-veg burgers for us");
  assert.equal(r.options?.length, 1, r.text);
  const card = r.options![0]!;
  assert.equal(card.dishes[0]!.qty, 4);
  const d = dish(card.dishes[0]!.dishId);
  assert.notEqual(d.diet, "veg", d.name);
  assert.match(d.name, /burger/i);
  // The allergy line ("Left out anything with shellfish.") may sit before the question.
  assert.match(r.text, /^4 × .+ from .+, ₹[\d,]+ together\.(?: Left out anything with [a-z ,]+\.)? Shall I get them\?$/, r.text);
  const yes = await say("yes");
  assert.ok(billOpen(yes), yes.text);
  assert.match(yes.text, /Four /, yes.text);
  // A veg profile: told plainly, no swapped cards.
  const v = await chat("cus_demo").say("4 non-veg burgers for us");
  assert.match(v.text, /set to veg/);
  assert.equal(v.options?.length ?? 0, 0);
  // Never a count: people, money or a question.
  for (const t of ["biryani for 2", "burger under 200", "do you have dosa"]) {
    const x = await chat().say(t);
    assert.ok((x.options ?? []).every((o) => o.dishes[0]!.qty === 1), `${t}: ${x.text}`);
  }
});

test("2: 'spicy wala nahi, classic wala' keeps the dish, every card milder than the one said aloud, the plain version first", async () => {
  const { say, dish } = chat();
  const a = await say("chicken biryani");
  const leadHeat = dish(a.options!.find((o) => o.optionId === a.pick)!.dishes[0]!.dishId).spiceLevel;
  const b = await say("spicy wala nahi, classic wala");
  assert.ok(b.options?.length, b.text);
  for (const o of b.options!) {
    const d = dish(o.dishes[0]!.dishId);
    assert.match(d.name, /chicken/i);
    assert.match(d.name, /biryani/i);
    assert.ok(d.spiceLevel < leadHeat || /mildest/.test(b.text), `${d.name} is ${d.spiceLevel}, lead was ${leadHeat}`);
  }
  assert.match(dish(b.options![0]!.dishes[0]!.dishId).name, /\b(?:classic|plain|regular|original|simple)\b/i, "the plain version first");
  // A pick by position bills that card.
  const c = await say("the first one");
  assert.ok(billOpen(c), c.text);
  assert.match(c.text, /biryani/i);
});

test("3: 'half portion' gives the menu's own smaller size of the same dish, or says honestly the menu has none", async () => {
  // Has one: Andhra Paneer Biryani (Regular) and (Mini Handi) at the same kitchen.
  const { say, dish } = chat();
  const a = await say("andhra paneer biryani");
  const lead = a.options!.find((o) => o.optionId === a.pick)!;
  const b = await say("half portion is enough");
  assert.equal(b.options?.length, 1, b.text);
  const half = b.options![0]!;
  assert.equal(half.restaurant.id, lead.restaurant.id, "same kitchen");
  assert.match(half.dishes[0]!.name, /andhra paneer biryani/i);
  assert.match(half.dishes[0]!.name, /\b(?:half|mini|small|quarter)\b/i);
  assert.ok(half.bill.grandTotalPaise < lead.bill.grandTotalPaise);
  if ((dish(half.dishes[0]!.dishId).rating ?? 4) < 4) assert.match(b.text, /rated \d\.\d/, "under 4 is said");
  const yes = await say("yes");
  assert.ok(billOpen(yes), yes.text);
  // None on the menu: said, the dish kept, no other dish swapped in.
  const s2 = chat();
  await s2.say("butter chicken");
  const n = await s2.say("half portion is enough");
  assert.match(n.text, /doesn't come in a half or small portion on the menu/);
  assert.equal(n.options?.length ?? 0, 0);
});

test("4: a close on a card ('ok that one, order') opens that card's bill at the same ₹", async () => {
  const { say } = chat();
  const a = await say("burger");
  const second = a.options![1]!;
  const b = await say("tell me about the second one");
  assert.ok(!billOpen(b), `a question is never an order: ${b.text}`);
  assert.match(b.text, new RegExp(second.dishes[0]!.name.replace(/\s*\([^)]*\)\s*$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  const c = await say("ok that one, order");
  assert.ok(billOpen(c), c.text);
  assert.match(c.text, new RegExp(`₹${Math.round(second.bill.grandTotalPaise / 100)}\\b`), c.text);
  const t = total(c);
  if (t !== undefined) assert.equal(t, second.bill.grandTotalPaise);
});

test("5: 'why are these in this order?' is one answer from the real ranking, with the lead's own facts", async () => {
  const { say, dish } = chat();
  const a = await say("burger");
  const lead = dish(a.options![0]!.dishes[0]!.dishId);
  const b = await say("Why are these in this order?");
  assert.match(b.text, /^Closest fit to what you asked comes first, then rating, orders this week, price and delivery time\./, b.text);
  assert.ok(b.text.includes(lead.name.replace(/\s*\([^)]*\)\s*$/, "")), b.text);
  if (lead.rating !== undefined) assert.ok(b.text.includes(`rated ${lead.rating}`), b.text);
  // When the customer asked for the cheapest, that is the order said.
  const s2 = chat();
  await s2.say("the cheapest burger");
  assert.match((await s2.say("why is this one first?")).text, /^Cheapest first, as you asked/);
});

test("6: a yes to Genie's own offer runs that offer; a yes to an order offer opens the bill", async () => {
  // The veg question: yes runs it (veg biryanis).
  const v = chat("cus_demo");
  await v.say("chicken biryani");
  const vy = await v.say("yes");
  assert.ok(vy.options?.length && vy.options.every((o) => v.dish(o.dishes[0]!.dishId).diet === "veg"), vy.text);
  // A described card ("Shall I get it?"): yes opens its bill.
  const d = chat();
  const a = await d.say("burger");
  await d.say("tell me about the first one");
  const dy = await d.say("yes");
  assert.ok(billOpen(dy), dy.text);
  assert.match(dy.text, new RegExp(`₹${Math.round(a.options![0]!.bill.grandTotalPaise / 100)}\\b`));
  // An add-on offer ("Shall I get both?"): yes bills both.
  const s = chat();
  await s.say("veg biryani");
  await s.say("aur ek gulab jamun bhi");
  const sy = await s.say("yes please");
  assert.ok(billOpen(sy), sy.text);
  assert.match(sy.text, /Gulab Jamun/i);
  assert.match(sy.text, /Biryani/i);
  // Two cards said aloud: a bare yes asks which one (Steve's ruling), never guesses.
  const w = chat();
  await w.say("burger");
  assert.match((await w.say("yes")).text, /^Which one/);
});

test("C ruling: the dish named exactly is shown, under 4 with its rating said, first only when nothing named fits at 4 plus", async () => {
  // Copies rated 4 plus exist: one of them leads, no low-rating line.
  const a = await chat().say("neer dosa with chicken curry");
  assert.match(a.options![0]!.dishes[0]!.name, /^Neer Dosa with Chicken Curry/);
  assert.doesNotMatch(a.text, /under our usual 4/);
  // Only under 4 on the menu: shown first, rating said, offered.
  const s = chat();
  const b = await s.say("gochujang paneer burger");
  assert.match(b.options![0]!.dishes[0]!.name, /^Gochujang Paneer Burger/);
  assert.match(b.text, /^The Gochujang Paneer Burger is rated 3\.\d, under our usual 4, but it's the one you named\./, b.text);
  assert.ok(billOpen(await s.say("yes")));
  // The same request in the same state gives the same reply.
  assert.equal((await chat().say("gochujang paneer burger")).text, b.text);
});
