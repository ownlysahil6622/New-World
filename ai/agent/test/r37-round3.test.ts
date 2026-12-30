// r37 Round 3 (Carmack's list, Steve approved): qualifiers rank, Jain ends with onion, "which place makes X" searches X.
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
    return r.reply;
  };
  return { say, dish: (id: string) => orders.getDish(id)! };
}
const dishes = (r: AgentReply, dish: (id: string) => Dish) => (r.options ?? []).flatMap((o) => o.dishes.map((d) => dish(d.dishId)));

test("R3-2: a qualifier lifts the dish that carries it, synonyms count, and never changes the dish", async () => {
  for (const [said, re] of [["wheat bun burger", /wheat|multigrain|millet|whole ?grain|atta/i], ["weed bun burger", /wheat|multigrain|millet|whole ?grain|atta/i], ["cheesy pizza", /chees/i], ["bbq pizza", /bbq|barbe/i]] as const) {
    const { say, dish } = chat();
    const r = await say(said);
    const ds = dishes(r, dish);
    assert.ok(ds.length, `${said}: ${r.text}`);
    assert.match(`${ds[0]!.name} ${ds[0]!.description ?? ""}`, re, `${said}: first is ${ds[0]!.name}`);
    assert.ok(ds.every((d) => (said.includes("burger") ? /burger/i : /pizza/i).test(d.name)), `${said}: same dish`);
    assert.doesNotMatch(r.text, /There's no/, `${said}: found, so no 'there's no' line: ${r.text}`);
  }
  const { say, dish } = chat();
  await say("masala dosa");
  const p = await say("the plain one is fine");
  const pd = dishes(p, dish);
  assert.ok(pd.length && pd.every((d) => /masala dosa/i.test(d.name)), p.text);
  assert.doesNotMatch(pd[0]!.name, /\bjain\b/i, "'plain' never leads with a Jain card");
});

test("R3-3: 'not jain', 'with onion', 'onion wala' end the Jain preference and say so; no Jain dish after", async () => {
  for (const [first, then, re] of [["jain thali", "not jain", /^Okay, not Jain any more/], ["jain dosa", "onion wala chalega", /^Theek hai, ab Jain nahi/], ["jain dosa", "with onion please", /^Okay, not Jain any more/]] as const) {
    const { say, dish } = chat();
    const a = await say(first);
    assert.ok(dishes(a, dish).every((d) => d.jain), `${first}: all Jain`);
    const r = await say(then);
    assert.match(r.text, re, `${then}: ${r.text}`);
    const ds = dishes(r, dish);
    assert.ok(ds.length, r.text);
    for (const d of ds) assert.ok(!d.jain && !/\bjain\b/i.test(d.name), `${then}: ${d.name}`);
    assert.ok(ds.every((d) => (first.includes("thali") ? /thali|meals?|set|sadya/i : /dosa/i).test(d.name)), `${then}: dish kept`);
  }
  // "With onion" on a dish that was never Jain: no Jain line.
  const { say } = chat();
  await say("masala dosa");
  assert.doesNotMatch((await say("with onion")).text, /Jain/);
});

test("which restaurant makes good X / who has X: a search for X, never another dish", async () => {
  for (const said of ["which restaurant makes good momos", "who makes good momos", "which restaurant has good momos", "which place has the best biryani"]) {
    const { say, dish } = chat();
    const r = await say(said);
    const ds = dishes(r, dish);
    assert.ok(ds.length >= 2, `${said}: ${r.text}`);
    assert.ok(ds.every((d) => (said.includes("momos") ? /momo/i : /biryani/i).test(d.name)), `${said}: ${ds.map((d) => d.name).join(", ")}`);
    assert.doesNotMatch(r.text, /There's no|can't find/i, said);
  }
});
