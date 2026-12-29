// Round 34, Part 2 (Liang): follow the conversation. Sahil's real chats replayed as regression tests, plus the
// Part 1 honesty fix ("None has onion" claimed while the menu can't confirm it). No test names a price; dishes are
// read from the cards and replies themselves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { clean20 } from "../src/ask20.ts";
import { readNo } from "../src/wishes.ts";
import { moreLike, suggestAsk, oneYes } from "../src/r33.ts";
import { describeAsk, whatElse } from "../src/r32.ts";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
const { createOrdersService } = (await import("@newworld/orders")) as any;

function chat(at: string, customerId = "cus_demo2") {
  const when = new Date(at);
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => when });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    return r.reply;
  };
  return { say, state: () => agent.conversation(conv!)! };
}
const names = (r: AgentReply) => (r.options ?? []).map((c: OptionCard) => c.headline);
const LUNCH = "2026-12-28T13:00:00+05:30";
const DINNER = "2026-12-28T20:00:00+05:30";

test("clean20 takes out fillers, repeats and stutters, and never a no: every Part 1 no-X phrase reads the same", () => {
  assert.equal(clean20("umm uh anything like that?"), "anything like that");
  assert.equal(clean20("so umm move move"), "move");
  assert.equal(clean20("not so spicy"), "not so spicy");
  const phrases = [
    "no onion", "without mushroom please", "not paneer", "I don't like brinjal", "I hate capsicum", "pyaz nahi",
    "mushroom bilkul nahi", "bina aloo ke", "baingan mat dalna", "anda mat daalna", "chicken nahi chahiye",
    "koi bhi mushroom nahi", "no onion and garlic", "no Chinese", "bored of chinese", "skip south indian today",
    "south indian is not what I want", "not south indian, north indian", "umm no no onion", "uh without without rice",
    "so I don't want egg", "achha chicken mat dalna",
  ];
  for (const p of phrases) {
    const a = readNo(p);
    const b = readNo(clean20(p));
    assert.deepEqual(b.foods.sort(), a.foods.sort(), p);
    assert.deepEqual(b.cuisines, a.cuisines, p);
    // "don't" is spelled out as "do not" by the word reader: the no is kept either way.
    for (const w of ["no", "not", "nahi", "mat", "bina", "without"]) if (new RegExp(`\\b${w}\\b`, "i").test(p)) assert.match(clean20(p), new RegExp(`\\b${w}\\b`), `${p} keeps "${w}"`);
    if (/\bdon't\b/i.test(p)) assert.match(clean20(p), /\b(?:don t|dont|do not)\b/, `${p} keeps "don't"`);
  }
});

test("Part 2 readers: open asks, more said another way, tell by position, suggest", () => {
  for (const s of ["any other option?", "koi aur option?", "aur kya option hai?", "hmm, other options? options?"]) assert.ok(whatElse(s), s);
  assert.ok(!whatElse("more options"), "more options stays the more path");
  for (const s of ["move", "umm move please", "something similar", "uh, anything like that?", "aise aur dikhao", "isse milta julta", "same type ka aur", "kuch aur dikhao"]) assert.ok(moreLike(s, { cards: true, busy: false }), s);
  assert.ok(!moreLike("move", { cards: false, busy: false }), "move without cards is not more");
  assert.ok(!moreLike("move", { cards: true, busy: true }), "move at a confirm is not more");
  assert.deepEqual(describeAsk("tell me about the first one"), { pos: 1 });
  assert.deepEqual(describeAsk("doosre wale ke baare mein batao"), { pos: 2 });
  for (const s of ["which one do you suggest and why?", "aap kaunsa suggest karoge?", "which is better between the two?", "which one would you pick?", "kaunsa better hai?"]) assert.ok(suggestAsk(s), s);
  assert.ok(oneYes("Yes. Yes. Yes, place it."));
});

test("Sahil chat 1 (lunch): dal makhani, order the rice box, which do you suggest, no get one, yes yes yes", async () => {
  const { say } = chat(LUNCH);
  const r1 = await say("dal makhani");
  assert.ok(r1.options!.length >= 2);
  const r2 = await say("Order the dal makhani rice box");
  assert.match(r2.text, /Dal Makhani Rice Box.*₹[\d,]+ in total.*\?/);
  assert.equal(r2.act, undefined, "confirm first");
  // "Which one do you suggest and why?" picks one of the dal dishes shown, with a reason from real data; no order.
  const r3 = await say("Which one do you suggest and why?");
  assert.equal(r3.act, undefined);
  assert.equal(r3.options?.length, 1);
  assert.ok(names(r1).concat(names(r2)).some((n) => n === r3.options![0]!.headline) || /dal makhani/i.test(r3.options![0]!.headline), r3.text);
  assert.match(r3.text, /cheaper|rated|₹[\d,]+ in total/);
  // "No, get one" orders one of the dish just suggested: the confirm (dish, quantity 1, total, address).
  const r4 = await say("No, get one");
  assert.equal(r4.act, undefined);
  assert.match(r4.text, new RegExp(`(?:one|One|1) ${r3.options![0]!.headline.split(" ")[0]}`), r4.text);
  assert.match(r4.text, /₹[\d,]+.*(?:home|Koramangala|address)/);
  assert.doesNotMatch(r4.text, /more|milder/);
  // "Yes. Yes. Yes, place it." is one yes: the pay step, never a swap or a new quantity.
  const r5 = await say("Yes. Yes. Yes, place it.");
  assert.doesNotMatch(r5.text, /Swapped|Two |2 ×/);
  assert.equal(r5.act?.kind, "order");
  assert.match(r5.text, /UPI/);
  assert.ok(r5.confirmation!.lines.every((l) => l.qty === 1), "quantity stays 1");
});

test("Sahil chat 2 (lunch): something for lunch, then any other option gives new food types", async () => {
  const { say } = chat(LUNCH);
  const r1 = await say("Something for lunch, can you recommend something?");
  assert.ok(!r1.options?.length, "types, no dishes");
  const r2 = await say("any other option?");
  assert.doesNotMatch(r2.text, /outside my kitchen|I can help you order food|More of what/);
  assert.ok(!r2.options?.length, "still types, no dishes");
  assert.notEqual(r2.text, r1.text);
  assert.match(r2.text, /\?/);
});

test("Sahil chat 3 (dinner chain): dinner gives food types; similar shows new dishes; under 300 leads with one not shown", async () => {
  const { say } = chat(DINNER);
  const key = (c: OptionCard) => `${c.restaurant.id}|${c.headline}`;
  const seen = new Set<string>();
  const first = await say("dinner");
  assert.ok(!first.options?.length, "a bare meal word gets kinds of food, no dishes");
  let last: AgentReply | undefined;
  for (const t of ["light", "without rice", "under 250", "veg", "no Chinese", "Indian", "paneer with roti"]) {
    last = await say(t);
    for (const c of last.options ?? []) seen.add(key(c));
  }
  assert.ok(last!.options?.length, "paneer with roti shows dishes");
  const sim = await say("similar options");
  assert.doesNotMatch(sim.text, /What are you in the mood for|I can help you order food|More of what/);
  assert.ok(sim.options?.length, "similar shows dishes straight away");
  for (const c of sim.options ?? []) assert.ok(!seen.has(key(c)), `similar repeats ${c.headline}`);
  for (const c of sim.options ?? []) seen.add(key(c));
  const r = await say("under 300");
  assert.ok(r.options?.length);
  assert.ok(!seen.has(key(r.options![0]!)), `under 300 leads with ${r.options![0]!.headline}, already shown`);
});

test("Part 1 honesty: a no-X the menu can't confirm is never claimed, said once per dish, in the customer's language", async () => {
  const { say } = chat(LUNCH);
  const r1 = await say("kuch spicy chahiye, veg, bina pyaaz");
  assert.ok(r1.options?.length);
  assert.doesNotMatch(r1.text, /None has onion|It has no onion/, r1.text);
  assert.doesNotMatch(r1.text, /\.\s*,/, "no sentence that starts with a comma");
  // Said once, in Hinglish (the customer wrote Hinglish).
  const notes = r1.text.match(/pakka nahi|can't confirm|can't promise|guarantee nahi/g) ?? [];
  assert.equal(notes.length, 1, r1.text);
  assert.match(r1.text, /pakka nahi|guarantee nahi/);
  // A new pick after a wish change carries the note again (once per dish whose onion is not confirmed).
  const r2 = await say("300 ke andar");
  if (r2.options?.length && r2.options[0]!.headline !== r1.options![0]!.headline) assert.match(r2.text, /pakka nahi|guarantee nahi|can't confirm|can't promise/, r2.text);
  assert.doesNotMatch(r2.text, /None has onion/);
});

test("Part 3 guard: a quantity changed at the confirm is billed as confirmed; a yes never swaps the dish", async () => {
  const { say } = chat(LUNCH);
  await say("dal makhani");
  await say("Order the dal makhani rice box");
  const r = await say("change quantity to 2");
  assert.match(r.text, /two .*₹([\d,]+)/i);
  const total = Number(/₹([\d,]+)/.exec(r.text)![1]!.replace(/,/g, "")) * 100;
  const y = await say("yeah go ahead");
  assert.equal(y.act?.kind, "order");
  assert.equal(y.confirmation!.bill.grandTotalPaise, total, "billed what was confirmed");
  assert.ok(y.confirmation!.lines.every((l) => l.qty === 2));
});
