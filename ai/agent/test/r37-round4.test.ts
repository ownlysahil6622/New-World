// r37 Round 4 (Carmack's list, Steve approved): R4-1 to R4-9 in the r37 path.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, Dish } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { readMessage } from "../src/r37/understand.ts";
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
    return r.reply;
  };
  return { say, dish: (id: string) => orders.getDish(id)! };
}
const dishes = (r: AgentReply, dish: (id: string) => Dish) => (r.options ?? []).flatMap((o) => o.dishes.map((d) => dish(d.dishId)));

test("R4-1/2/3: a negated heat word negates only the heat; 'hot and soupy' is soup; 'zero spice' is spice 0", async () => {
  const a = readMessage("do log ke liye chicken biryani, zyada teekha nahi, 800 tak");
  assert.deepEqual([a.foods, a.sub, a.exclude, a.spice], [["biryani"], ["chicken"], [], "mild"]);
  assert.deepEqual(readMessage("paneer, teekha nahi").exclude, []);
  const s = readMessage("it's cold and raining, I want something hot and soupy");
  assert.equal(s.spice, undefined);
  assert.deepEqual(s.foods, ["soup"]);
  const { say, dish } = chat();
  const r = await say("ordering for my son, he wants noodles but absolutely zero spice, keep it veg");
  assert.ok(dishes(r, dish).length, r.text);
  for (const d of dishes(r, dish)) assert.equal(d.spiceLevel, 0, d.name);
  assert.doesNotMatch(r.text, /There's no/);
});

test("R4-4: 'chicken 65' then 'the mild one' stays on Chicken 65 and says none is mild", async () => {
  const { say, dish } = chat();
  await say("chicken 65");
  const r = await say("the mild one");
  assert.match(r.text, /hotter than mild/, r.text);
  for (const d of dishes(r, dish)) assert.match(d.name, /^Chicken 65\b(?! Biryani)/, d.name);
});

test("R4-5/R4-8/R4-9: a refused position is in rejected; 'no not chicken, mutton' keeps the kind; breakfast words lead breakfast", async () => {
  const a = chat();
  const s = await a.say("biryani");
  const r = await a.say("I dont want the first one");
  assert.deepEqual(r.rejected, s.options![0]!.dishes.map((d) => d.dishId));
  const b = chat();
  await b.say("chicken biryani");
  const m = await b.say("no not chicken, mutton");
  assert.ok(dishes(m, b.dish).every((d) => /mutton/i.test(d.name) && /biryani/i.test(d.name)), m.text);
  for (const t of ["something for the morning", "actually something breakfasty"]) assert.equal(readMessage(t).meal, "breakfast", t);
});

test("R4-7: a bare neutral word keeps a Hinglish chat in Hinglish", async () => {
  const { say } = chat();
  await say("kuch accha sa khana hai");
  const r = await say("veg");
  assert.doesNotMatch(r.text, /\b(?:I'd start with|Try the|sounds good|Which one)\b/, r.text);
});

test("SF5 (Steve): a new restriction that drops the open bill names the dish and why, then shows new picks; Hinglish in, Hinglish out", async () => {
  for (const [no, re] of [["no rice", /^The Veg Biryani Box has rice, so I've dropped that bill\. Here are dishes without rice: /], ["chawal nahi", /^Veg Biryani Box mein chawal hai, isliye woh bill hata diya\. Bina chawal ke yeh hain: /]] as const) {
    const { say, dish } = chat("cus_demo2", "2026-12-28T13:00:00+05:30");
    const a = await say("veg biryani");
    assert.match(a.options![0]!.dishes[0]!.name, /Veg Biryani Box/);
    const c = await say("the first one");
    const b = c.confirm ? await say("yes") : c;
    assert.ok(b.confirmation, b.text);
    const r = await say(no);
    assert.match(r.text, re, r.text);
    assert.ok(!r.act && !r.confirmation, "never pays or bills");
    assert.ok(r.options?.length, r.text);
    for (const d of dishes(r, dish)) assert.ok(!(d.madeFrom ?? []).includes("rice"), d.name);
    assert.doesNotMatch(r.text, /\b(?:Still|Abhi bhi) no\b/);
  }
});

test("Steve: the asked dish is the main part of the name; rice paper rolls are not rolls; ravioli and mac are pasta", async () => {
  const { say, dish } = chat();
  for (const d of dishes(await say("paneer roll"), dish)) assert.doesNotMatch(d.name, /rice paper|spring roll/i, d.name);
  const b = chat();
  for (const d of dishes(await b.say("fried rice"), b.dish)) assert.match(d.name.split(/ with | \+ |\bcombo\b/i)[0]!, /fried rice/i, d.name);
  assert.deepEqual(readMessage("spinach ravioli").foods, ["pasta"]);
  assert.deepEqual(readMessage("mac and cheese").foods, ["pasta"]);
});
