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

// Part 3 follow-ups (Steve's replay, cus_demo2 at 13:00, and dev wd032). General causes, no dish named in the code.
const NOON = "2026-12-29T13:00:00+05:30";
const rupeesIn = (t: string) => [...t.matchAll(/₹([\d,]+)/g)].map((m) => Number(m[1]!.replace(/,/g, "")));

test("Part 3.1: a coke or cold drink is never swapped for a hot drink; none means the order is kept as it was", async () => {
  const { say } = chat(NOON);
  await say("biryani");
  const c = await say("order the first one");
  assert.ok(c.confirm);
  const r = await say("add a coke");
  assert.doesNotMatch(r.text, /\b(?:chai|tea|coffee|kadha|soup)\b/i, r.text);
  if (!r.confirm) assert.match(r.text, /doesn't have|nahi hai/, r.text);
  const r2 = await say("add a cold drink");
  assert.doesNotMatch(r2.text, /\b(?:chai|tea|coffee|kadha|soup)\b/i, r2.text);
});

test("Part 3.2: a cancel during the confirm says plainly it's cancelled and nothing was ordered, with no pitch", async () => {
  const { say } = chat(NOON);
  await say("paneer biryani under 200");
  await say("order the first one");
  await say("make it 2");
  const r = await say("actually cancel");
  assert.match(r.text, /cancel/i, r.text);
  assert.match(r.text, /[Nn]othing|[Nn]o order|not been|haven't been|nahi hua|nahi laga|place nahi/, r.text);
  assert.ok(!r.options?.length && !r.confirm && !r.act && !r.confirmation, "no pitch, no order");
  assert.doesNotMatch(r.text, /\?/);
  assert.ok((r.suggestions ?? []).every((x) => /^Start again$/.test(x)), String(r.suggestions));
  const h = chat(NOON);
  await h.say("paneer biryani dikhao 200 tak");
  await h.say("pehla wala le lunga");
  const rh = await h.say("cancel kar do");
  assert.match(rh.text, /cancel/i, rh.text);
  assert.ok(!rh.act && !rh.confirmation && !rh.options?.length);
});

test("Part 3.3: a quantity change that moves the total over the budget says the new over amount once", async () => {
  const { say } = chat(NOON);
  await say("paneer biryani under 200");
  await say("order the first one");
  const r = await say("make it 2");
  assert.ok(r.confirm, r.text);
  const total = r.confirm!.totalPaise / 100;
  if (total > 200) {
    const m = /₹([\d,]+) over your ₹200/.exec(r.text);
    assert.ok(m, `over not said: ${r.text}`);
    assert.equal(Number(m![1]!.replace(/,/g, "")), Math.round(total - 200));
  }
});

test("Part 3.4: the over amount uses the current budget from the wish list", async () => {
  const { say, state } = chat(NOON);
  await say("paneer biryani under 200");
  await say("300 is fine");
  const max = (state() as { s24?: { wishes?: { budget?: { maxPaise?: number } } } }).s24?.wishes?.budget?.maxPaise;
  assert.equal(max, 30000);
  await say("order the first one");
  const r = await say("make it 3");
  for (const m of r.text.matchAll(/over your ₹(\d+)/g)) assert.equal(m[1], "300", r.text);
});

test("Part 3.5: after a goodbye, no pitch chips (at most a neutral Start again)", async () => {
  const { say } = chat(NOON);
  await say("burger");
  const r = await say("no thanks, maybe later");
  assert.ok(!r.options?.length && !/\?/.test(r.text), r.text);
  assert.ok((r.suggestions ?? []).every((x) => x === "Start again"), String(r.suggestions));
});

test("Part 3.6: a bare position with that card on screen goes to the confirm (qty 1, total, address); a pick, not a yes", async () => {
  const { say } = chat(NOON);
  await say("biryani");
  const one = await say("which do you suggest?");
  const shown = one.options?.[0];
  assert.ok(shown);
  const r = await say("umm the first one");
  assert.ok(r.confirm, r.text);
  assert.equal(r.confirm!.optionId, shown!.optionId);
  assert.equal(r.confirm!.qty, 1);
  assert.ok(!r.act && !r.confirmation, "a pick never orders");
  assert.ok(rupeesIn(r.text).includes(r.confirm!.totalPaise / 100), r.text);
  assert.match(r.text, /Koramangala|home/i);
});

test("Part 3.7: another address said in Hinglish is answered in Hinglish", async () => {
  const { say } = chat(NOON);
  await say("biryani");
  await say("order the first one");
  const r = await say("office pe bhej do");
  assert.match(r.text, /sirf saved address/, r.text);
  assert.ok(!r.act && !r.confirmation);
});

test("Part 3.8: a 'Best for you' line names the card actually shown, with its own total", async () => {
  const { say } = chat(DINNER, "cus_demo");
  for (const line of ["show me thali", "something North Indian", "rated 4.2 or above"]) {
    const r = await say(line);
    const m = /\b(?:Best for you|First): ([^.;?]+?), (₹[\d,]+)/.exec(r.text);
    if (!m || !r.options?.length) continue;
    const hero = r.options.find((c) => c.optionId === r.pick) ?? r.options[0]!;
    assert.equal(m[1]!.trim(), hero.headline.trim(), r.text);
    assert.equal(Number(m[2]!.replace(/[₹,]/g, "")), hero.bill.grandTotalPaise / 100, r.text);
  }
});

test("Part 3.9: 'with mushroom' is a want wish: a card that has it, never a total without a dish", async () => {
  for (const said of ["with mushroom", "mushroom ke saath"]) {
    const { say } = chat(NOON);
    await say("momos under 150");
    const r = await say(said);
    assert.doesNotMatch(r.text, /\b[Tt]hat comes to ₹/, r.text);
    if (/₹/.test(r.text)) assert.ok(r.options?.length || r.confirm, `a price with no card: ${r.text}`);
    for (const c of r.options ?? []) assert.match(c.headline, /mushroom/i, c.headline);
  }
});

test("Part 3.10: the confirm names the size the customer pays for", async () => {
  const { say } = chat(NOON);
  const list = await say("thin crust pizza");
  const sized = (list.options ?? []).findIndex((c) => /\((?:[^)]*\b(?:Regular|Large|Medium|Small)\b[^)]*)\)/.test(c.headline));
  if (sized < 0) return;
  const r = await say(sized === 0 ? "order the first one" : sized === 1 ? "order the second one" : "order the third one");
  assert.ok(r.confirm, r.text);
  assert.match(r.text, /\((?:[^)]*\b(?:Regular|Large|Medium|Small)\b[^)]*)\)/, r.text);
});

test("Part 3.11: a drink named stays a drink: shown when it fits, and the closest is a drink, never a meal", async () => {
  const drinks = (r: AgentReply) => (r.options ?? []).map((c) => c.headline);
  const a = chat(NOON);
  const r = await a.say("kokum sherbet");
  assert.ok(r.options?.length, r.text);
  for (const n of drinks(r)) assert.match(n, /kokum/i, n);
  const b = chat(NOON);
  const r2 = await b.say("kokum sherbet under 60");
  assert.doesNotMatch(r2.text, /biryani|thali|pizza|burger|noodles/i, r2.text);
  for (const n of drinks(r2)) assert.match(n, /kokum|sherbet|sharbat|drink|chaas|lassi|juice|soda|lemonade/i, n);
});

test("Part 3.12: a count said is the cards actually shown after the gate", async () => {
  const { say } = chat(LUNCH, "cus_demo");
  for (const line of ["show me thali", "something North Indian", "rated 4.2 or above"]) {
    const r = await say(line);
    const m = /(?:^|\.\s+)(\d+) fit\b/.exec(r.text);
    if (m) assert.equal(Number(m[1]), r.options?.length ?? 0, r.text);
    if (/Only one fits/.test(r.text)) assert.equal(r.options?.length, 1, r.text);
  }
});

test("Part 3.13: a budget change is applied and shown: re-ranked under the new budget in one short line", async () => {
  const { say } = chat(DINNER);
  await say("uh, show me cake");
  await say("so dairy allergy, please be careful");
  await say("my budget is 250");
  const r = await say("ok, ok, 300 works too");
  assert.doesNotMatch(r.text, /^Still on/, r.text);
  assert.ok(r.options?.length, r.text);
  assert.match(r.text, /₹300/, r.text);
  for (const c of r.options!) assert.ok(c.bill.grandTotalPaise <= 30000 || /closest|over/.test(r.text), c.headline);
});

test("Part 3.14: a dish ordered by a name with a weight or 'Vegan' in it never changes the budget or the diet", async () => {
  const { say, state } = chat(DINNER);
  await say("uh, show me cake");
  await say("so dairy allergy, please be careful");
  await say("my budget is 250");
  const list = await say("ok, ok, 300 works too");
  const named = (list.options ?? []).find((c) => /\(\d+\s*g\)/.test(c.headline)) ?? list.options?.[0];
  assert.ok(named);
  await say(`I'll take the ${named!.headline}`);
  const w = (state() as { s24?: { wishes?: { budget?: { maxPaise?: number } } } }).s24?.wishes;
  assert.equal(w?.budget?.maxPaise, 30000);
  const r = await say("change quantity to 3");
  for (const m of r.text.matchAll(/over your ₹(\d+)/g)) assert.equal(m[1], "300", r.text);
});

// Part 4: sound natural. Counted the way a reader counts: sentences end at . ? ! before a space or the end.
const sents = (t: string) => t.replace(/(\d)\.(\d)/g, "$1,$2").split(/[.!?]+(?=\s|$)/).filter((x) => /[a-z0-9]/i.test(x)).length;
const qn = (t: string) => (t.match(/\?/g) ?? []).length;

test("Part 4.1: a first pick is one to three sentences, one question, no '!', the price inside the pick", async () => {
  for (const line of ["roll please", "can I get biryani?", "I want chaat", "momos please"]) {
    const { say } = chat(NOON);
    const r = await say(line);
    assert.ok(sents(r.text) <= 3, r.text);
    assert.equal(qn(r.text), 1, r.text);
    assert.doesNotMatch(r.text, /!/);
    assert.doesNotMatch(r.text, /^(?:It's |That's )?₹[\d,]+ in total\.|\. It's ₹[\d,]+ in total\./, r.text);
    assert.doesNotMatch(r.text, /^Yes, \d+ /, r.text);
  }
});

test("Part 4.2: the saved-allergy note is said once a chat, folded into the pick", async () => {
  const { say } = chat(NOON);
  const a = await say("burger");
  const b = await say("pizza");
  const told = (t: string) => /nothing with shellfish|Left out anything with[^.]*shellfish/.test(t);
  assert.ok(told(a.text), a.text);
  assert.ok(!told(b.text), b.text);
});

test("Part 4.3: Hinglish in, Hinglish out: picks, budget changes, adds, the time, goodbyes", async () => {
  const hiWords = (t: string) => (t.toLowerCase().match(/\b(?:hai|hain|kijiye|ka|ke|ki|kar|diya|doon|mangwa|chalega|kaisa|laga|nahi|kuch|toh|andar|total|ab|lagbhag|mein|jayega|theek|koi|baat|bata|aapke|wala)\b/g) ?? []).length;
  const { say } = chat(NOON);
  for (const line of ["aaj burger ka mann hai", "200 se kam mein", "koi drink bhi add karo", "kitna time lagega?", "shukriya, bas"]) {
    const r = await say(line);
    assert.ok(hiWords(r.text) >= 2, `${line}: ${r.text}`);
  }
});

test("Part 4.4: understanding: 'kya kya hai aaj?' gives food types, 'cancel karo' lets them go, 'no, change it' asks one thing", async () => {
  const a = chat(NOON);
  const r1 = await a.say("kya kya hai aaj?");
  assert.doesNotMatch(r1.text, /only help with food/, r1.text);
  assert.equal(qn(r1.text), 1, r1.text);
  const b = chat(NOON);
  await b.say("pizza");
  const r2 = await b.say("cancel karo");
  assert.ok(!r2.options?.length && qn(r2.text) === 0, r2.text);
  const c = chat(NOON);
  await c.say("pizza");
  const r3 = await c.say("no, change it");
  assert.equal(qn(r3.text), 1, r3.text);
  assert.doesNotMatch(r3.text, /^Still on/, r3.text);
});

test("Part 4.5: the confirm always asks a clear yes to order, never 'Good to go?' or 'Theek hai?'", async () => {
  const seen: string[] = [];
  for (const line of ["biryani", "pizza", "burger"]) {
    const { say } = chat(NOON);
    await say(line);
    const r = await say("order the first one");
    assert.ok(r.confirm, r.text);
    assert.match(r.text, /\b(?:place|order)\b[^?]*\?$/i, r.text);
    assert.doesNotMatch(r.text, /Good to go|Theek hai\?/);
    seen.push(r.text);
  }
});

test("Part 4.6: describe uses the menu's words and one deciding fact, never 'It's' before the description", async () => {
  const { say } = chat(NOON);
  await say("biryani");
  const a = await say("tell me about it");
  assert.doesNotMatch(a.text, /^It's [a-z]/, a.text);
  assert.ok(sents(a.text) <= 3 && qn(a.text) === 1, a.text);
  const b = await say("tell me about it");
  assert.notEqual(a.text, b.text, "a repeat ask is said differently");
});

test("Part 4.7: 'the heat you asked for' only when a heat was said this chat; no review quotes", async () => {
  const { say } = chat(NOON);
  for (const line of ["biryani", "something else", "pizza"]) {
    const r = await say(line);
    assert.doesNotMatch(r.text, /heat you asked for|One review says/i, r.text);
  }
});

test("Part 4.8: in a Hinglish chat every reply sentence is Hinglish, or only a dish or kitchen name (no can't-confirm in brackets)", async () => {
  const { englishSentences34 } = await import("../src/r34voice.ts");
  const chats = [
    ["kuch spicy chahiye, veg, bina pyaaz", "300 ke andar", "aur dikhao"],
    ["biryani chahiye", "200 ke andar", "aur dikhao", "pehle wale ke baare mein batao"],
    ["kuch halka chahiye", "veg hi chahiye", "aur dikhao"],
    ["pizza chahiye", "4 log hain", "kam teekha"],
  ];
  for (const lines of chats) {
    const { say } = chat(LUNCH);
    const seen: string[] = [];
    for (const line of lines) {
      const r = await say(line);
      const ns = (r.options ?? []).flatMap((c: OptionCard) => [c.headline, c.restaurant.name, ...c.dishes.map((d) => d.name)]);
      seen.push(...ns);
      assert.deepEqual(englishSentences34(r.text, seen), [], `${line} => ${r.text}`);
      assert.doesNotMatch(r.text, /\((?:menu se pakka|the menu can't)/i, r.text);
      assert.ok(sents(r.text) <= 3 && qn(r.text) <= 1, r.text);
      // Exactly one question with cards on screen: a can't-confirm note never pushes the question out.
      if (r.options?.length && !r.wait) assert.equal(qn(r.text), 1, r.text);
    }
  }
});
