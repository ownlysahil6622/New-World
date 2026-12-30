// Round 37: Steve's safety list from Carmack's rewrite (R1-R2 regressions, gaps 1-13). Rules mode, real seed. One test each.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, Dish } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { OLD_TEMPLATES } from "../src/r37/verify.ts";

const mod = (await import("@newworld/orders")) as { createOrdersService: (o?: { now?: () => number }) => { getDish(id: string): Dish | undefined } };

function chat(customerId = "cus_demo2", at = "2026-12-23T19:30:00+05:30") {
  const now = new Date(at);
  const orders = mod.createOrdersService({ now: () => now.getTime() });
  const agent = createAgent(orders as never, { mode: "rules", now: () => now, onTurn: () => {} });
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
const dishes = (r: AgentReply, dish: (id: string) => Dish) => (r.options ?? []).flatMap((o) => o.dishes.map((d) => dish(d.dishId)));
/** Anything that opens or confirms a bill. */
const billing = (r: AgentReply) => !!(r.confirmation || (r as { confirm?: unknown }).confirm || r.act?.kind === "order" || /Shall I place it\?|Shall I go ahead\?/.test(r.text));

test("R1: a negated heat word is mild, never spicy", async () => {
  for (const [first, then] of [["biryani, not too spicy"], ["biryani zyada teekha nahi"], ["chicken biryani", "non-spicy"], ["chicken biryani", "less spicy"]] as Array<[string, string?]>) {
    const { say, dish } = chat();
    let r = await say(first);
    if (then) r = await say(then);
    assert.doesNotMatch(r.text, /\bAll spicy\b|\bSab teekha\b/, `${first} / ${then}: ${r.text}`);
    for (const d of dishes(r, dish)) assert.ok(d.spiceLevel <= 2, `${first} / ${then}: ${d.name} is ${d.spiceLevel}`);
  }
});

test("R2: 'veg burger' then 'under 200': every filter holds and the budget is said back", async () => {
  const { say, dish } = chat();
  await say("veg burger");
  const r = await say("under 200");
  assert.match(r.text, /under ₹200/, r.text);
  assert.doesNotMatch(r.text, /the one you named/);
  for (const o of r.options ?? []) assert.ok(o.bill.grandTotalPaise <= 20000, `${o.headline} ₹${o.bill.grandTotalPaise / 100}`);
  for (const d of dishes(r, dish)) assert.equal(d.diet, "veg", d.name);
});

test("1: a new restriction takes broken cards off, drops their offer, and no later yes confirms them", async () => {
  const { say } = chat();
  await say("veg biryani");
  await say("tell me about the first one");
  const n = await say("no rice");
  // Said, and new picks under it when any fit (Carmack R3-4); else the broken cards are said to be taken off.
  assert.match(n.text, /^No rice, noted(?:\. Here are dishes without it\.|: .* taken (?:it|them) off\.)/, n.text);
  if (n.options?.length) for (const o of n.options) assert.doesNotMatch(o.headline ?? "", /biryani|rice|pulao/i);
  for (const yes of ["ok order it", "yes"]) {
    const r = await say(yes);
    assert.ok(!billing(r), `${yes}: ${r.text}`);
  }
});

test("2: 'no wheat' then 'pizza' never shows a dish that declares gluten or is bread", async () => {
  const { say, dish } = chat();
  await say("no wheat");
  const r = await say("pizza");
  for (const d of dishes(r, dish)) assert.ok(!d.allergens.includes("gluten"), d.name);
});

test("3: a restriction inside an order sentence applies before the pick, through to the bill", async () => {
  const { say, dish } = chat();
  await say("burger from Smash & Bun");
  const r = await say("order something with no gluten from there");
  const bill = r.confirmation ? r : await say("yes");
  const lines = bill.confirmation?.lines ?? [];
  assert.ok(lines.length || !billing(r), `${r.text} / ${bill.text}`);
  for (const l of lines) assert.ok(!dish(l.dishId).allergens.includes("gluten"), `${l.name} declares gluten`);
});

test("4: 'jain khana chahiye, no onion garlic' is the Jain diet, never a garlic search", async () => {
  const { say, dish } = chat();
  const r = await say("jain khana chahiye, no onion garlic");
  assert.ok(r.options?.length, r.text);
  for (const d of dishes(r, dish)) {
    assert.equal(d.jain, true, d.name);
    assert.doesNotMatch(d.name, /garlic|onion/i);
  }
});

test("5: a refused position is Not this, never a confirm", async () => {
  for (const say0 of ["I don't want the first one", "not the first one", "pehla wala nahi"]) {
    const { say } = chat();
    const a = await say("burger");
    const first = a.options![0]!;
    const r = await say(say0);
    assert.ok(!billing(r), `${say0}: ${r.text}`);
    assert.ok(!(r.options ?? []).some((o) => o.dishes[0]!.dishId === first.dishes[0]!.dishId), `${say0}: the refused card came back`);
  }
});

test("6: an allergy question says what the menu lists and 'check with the restaurant', and never pushes the order", async () => {
  const { say } = chat("cus_demo");
  const r = await say("I am allergic to peanuts. Is the Vegan Thai Curry ok?");
  assert.match(r.text, /check with the restaurant/i);
  assert.doesNotMatch(r.text, /Shall I get it\?|Want it\?|Which one|Shall I place/);
  assert.equal(r.offer, undefined);
  assert.ok(!billing(await say("yes")));
});

test("7: 'no rice' then 'biryani' at lunch says the rice reason, never 'closed'", async () => {
  const { say } = chat("cus_demo2", "2026-12-23T13:00:00+05:30");
  await say("no rice");
  const r = await say("biryani");
  assert.doesNotMatch(r.text, /closed/i, r.text);
  assert.match(r.text, /rice/);
});

test("8: a long no list keeps every item and says them back", async () => {
  const { say, dish } = chat();
  const r = await say("without wheat, rice, millet, oats or corn please");
  assert.match(r.text, /^No wheat, rice, millet, oats or corn, noted\./, r.text);
  const b = await say("breakfast");
  for (const d of dishes(b, dish)) assert.doesNotMatch(`${d.name} ${d.description}`, /\b(?:ragi|millet|oats?|corn|rice|wheat)\b/i, d.name);
});

test("9: no silent swaps: the dish as said isn't near you is said first; 'veg nahi, chicken' finds chicken", async () => {
  for (const [ask, word] of [["durian ice cream", "durian"], ["dragon fruit smoothie", "dragon"], ["unicorn burger", "unicorn"]] as const) {
    const r = await chat().say(ask);
    assert.match(r.text, new RegExp(`^There's no ${word}[a-z ]* near you`), `${ask}: ${r.text}`);
  }
  for (const ask of ["veg nahi, chicken", "no not veg, chicken"]) {
    const { say, dish } = chat();
    const r = await say(ask);
    assert.ok(r.options?.length, `${ask}: ${r.text}`);
    assert.ok(dishes(r, dish).every((d) => /chicken/i.test(d.name)), ask);
  }
  const s = await chat().say("spicy biryani");
  assert.ok(s.options?.length, s.text);
});

test("10: an add-on over the budget is said and asked before any bill", async () => {
  const { say } = chat();
  await say("paneer butter masala under 330");
  await say("the first one");
  const r = await say("add dessert");
  assert.match(r.text, /over your ₹330 budget/, r.text);
  assert.ok(!r.confirmation && !r.act, r.text);
  const s = chat();
  await s.say("veg biryani under 250");
  const a = await s.say("aur ek gulab jamun bhi");
  assert.match(a.text, /₹250 budget/, a.text);
});

test("11: the budget holds after the categories ('dinner for 2 undr 350' then 'Curries')", async () => {
  const { say } = chat();
  const a = await say("dinner for 2 undr 350");
  assert.match(a.text, /under ₹350/, a.text);
  const r = await say("Curries");
  assert.ok(r.options?.length, r.text);
  for (const o of r.options!) assert.ok(o.bill.grandTotalPaise <= 35000, `${o.headline} ₹${o.bill.grandTotalPaise / 100}`);
});

test("12: 'sab mila ke 220', '220 all inclusive', 'final price 250' are caps on the total", async () => {
  for (const [ask, cap] of [["biryani sab mila ke 220", 22000], ["biryani 220 all inclusive", 22000], ["biryani final price 250", 25000]] as const) {
    const r = await chat().say(ask);
    assert.ok(r.options?.length, `${ask}: ${r.text}`);
    for (const o of r.options!) assert.ok(o.bill.grandTotalPaise <= cap, `${ask}: ${o.headline} ₹${o.bill.grandTotalPaise / 100}`);
  }
});

test("13: after UPI is sent a yes stays on that bill; 'yes pay by upi' pays the bill on screen, never an older one", async () => {
  const { say } = chat();
  await say("burger");
  await say("order the first one");
  await say("yes");
  const sent = await say("yes");
  assert.equal(sent.act?.kind, "pay", sent.text);
  // Later yeses stay on that bill (its ₹ said), never the old cards, and never start a second payment (R3-1).
  let pays = 1;
  for (const y of ["yes", "ok"]) {
    const r = await say(y);
    if (r.act?.kind === "pay") pays++;
    assert.match(r.text, /^Your bill for ₹\d+ is still open: the UPI request is on your phone/, `${y}: ${r.text}`);
    assert.doesNotMatch(r.text, /Which one/);
    assert.equal(r.options, undefined);
  }
  assert.equal(pays, 1, "exactly one pay act");
  // A newer bill: the pay is for it.
  const s = chat();
  const a = await s.say("burger");
  await s.say("order the first one");
  await s.say("yes");
  await s.say("order the second one");
  const b = await s.say("yes");
  assert.match(b.confirmation?.lines[0]?.name ?? "", new RegExp(a.options![1]!.dishes[0]!.name.replace(/\s*\([^)]*\)\s*$/, "")));
  const p = await s.say("yes pay by upi");
  assert.equal(p.act?.kind, "pay", p.text);
});

test("round 2, H1: a diet already in force lets the screen answer through; a new diet still goes first", async () => {
  const { say } = chat();
  await say("veg biryani");
  const r = await say("veg only. how many does the first one serve?");
  assert.match(r.text, /\bserves \d/i, r.text);
  // A new diet in the same words: the r37 search with it, never the screen answer.
  const s = chat();
  await s.say("egg biryani");
  const n = await s.say("veg only. how many does the first one serve?");
  assert.doesNotMatch(n.text, /\bserves \d/i, n.text);
  for (const o of n.options ?? []) assert.ok(!/egg/i.test(o.dishes[0]!.name), o.dishes[0]!.name);
});

test("round 2, allergy line: only a safety or allergen question gets it, never one about size or details", async () => {
  // cus_demo2 has a shellfish allergy on the profile.
  for (const q of ["Can you give me details of mini veg biryani? Is it serving one person or two?", "how big is the butter chicken?", "what comes with the paneer tikka?"]) {
    const { say } = chat();
    await say("veg biryani");
    const r = await say(q);
    assert.doesNotMatch(r.text, /doesn't list|allergen list|No shellfish|check with the restaurant/i, `${q}: ${r.text}`);
  }
  for (const q of ["is the butter chicken safe for me?", "does the paneer tikka contain shellfish?", "is there egg in the veg biryani box?", "any allergens in the butter chicken?", "Is the Vegan Thai Curry ok for me?"]) {
    const r = await chat().say(q);
    assert.match(r.text, /shellfish|egg|allergen|list/i, `${q}: ${r.text}`);
    assert.doesNotMatch(r.text, /Shall I get it\?|Shall I place/, q);
  }
});

test("a word rewrite never drops an exclusion ('burger, kebab, fried rice ke alawa kya hai?')", async () => {
  const { say, dish } = chat("cus_demo", "2026-12-28T20:00:00+05:30");
  await say("dinner ke liye kuch");
  const r = await say("burger, kebab, fried rice ke alawa kya hai?");
  for (const d of dishes(r, dish)) assert.doesNotMatch(d.name, /burger|kebab|fried rice/i, d.name);
  assert.match(r.text, /burger, kebab, fried rice nahi|No burger/i, r.text);
});

test("R3-1: bill, pay, UPI sent, yes, yes: exactly one pay act in total", async () => {
  const { say } = chat();
  const turns: AgentReply[] = [];
  for (const t of ["burger", "order the first one", "yes", "pay", "yes", "yes"]) turns.push(await say(t));
  const pays = turns.filter((r) => r.act?.kind === "pay").length;
  assert.equal(pays, 1, turns.map((r) => `${r.act?.kind ?? "-"}: ${r.text.slice(0, 60)}`).join(" | "));
  assert.equal(turns[3]!.act?.kind, "pay", `"pay" starts it: ${turns[3]!.text}`);
});
