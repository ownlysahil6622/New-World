// Round 37: Steve's probe bugs A-D (rules mode). One test each.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, Dish } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";

const mod = (await import("@newworld/orders")) as { createOrdersService: (o?: { now?: () => number }) => { getDish(id: string): Dish | undefined } };
const NOW = new Date("2026-12-23T19:30:00+05:30");

function chat(customerId: string, fake = false) {
  const orders = (fake ? (createFakeOrdersService as unknown as () => never)() : mod.createOrdersService({ now: () => NOW.getTime() })) as never as { getDish(id: string): Dish | undefined };
  const agent = createAgent(orders as never, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    return r.reply;
  };
  return { say, orders };
}
const names = (r: AgentReply) => (r.options ?? []).map((o) => o.dishes[0]!.name);

test("A: a veg profile asking 'chicken biryani' is told plainly, with one question and no swapped cards; yes shows veg biryanis", async () => {
  const { say, orders } = chat("cus_demo");
  const r = await say("chicken biryani");
  assert.match(r.text, /^You're set to veg, so I can't show non-veg like chicken biryanis\. Want veg biryanis instead\?$/, r.text);
  assert.equal(r.options?.length ?? 0, 0);
  const yes = await say("yes");
  assert.ok(yes.options?.length, yes.text);
  for (const o of yes.options!) {
    const d = orders.getDish(o.dishes[0]!.dishId)!;
    assert.equal(d.diet, "veg", d.name);
    assert.match(d.name, /biryani/i);
  }
});

test("B: a dish blocked by the allergy: why, no swapped dish, one question; the same every time", async () => {
  const seen = new Set<string>();
  for (const [first, dish] of [["I have a dairy allergy", "chicken ghee roast"], ["I have a dairy allergy", "butter chicken"], ["no dairy please", "butter chicken"]] as const) {
    for (let run = 0; run < 2; run++) {
      const { say } = chat("cus_demo2");
      await say(first);
      const r = await say(dish);
      assert.match(r.text, /^The .+ has dairy, so I've left it out\. Want a different chicken dish\?$/, r.text);
      assert.equal(r.options?.length ?? 0, 0, `${dish}: ${names(r)}`);
      assert.equal((r.text.match(/\?/g) ?? []).length, 1);
      seen.add(`${dish}|${r.text}`);
    }
  }
  assert.equal(seen.size, 2, "same request, same reply");
  const { say, orders } = chat("cus_demo2");
  await say("I have a dairy allergy");
  await say("butter chicken");
  const yes = await say("yes");
  assert.ok(yes.options?.length, yes.text);
  for (const o of yes.options!) assert.ok(!orders.getDish(o.dishes[0]!.dishId)!.allergens.includes("dairy"), o.dishes[0]!.name);
});

test("C: the dish the customer names leads when it fits ('neer dosa with chicken curry, no dairy')", async () => {
  const { say } = chat("cus_demo2");
  const r = await say("neer dosa with chicken curry, no dairy");
  const lead = names(r)[0] ?? "";
  for (const w of ["neer", "dosa", "chicken", "curry"]) assert.match(lead, new RegExp(w, "i"), `lead: ${lead}`);
});

test("D: after every kind was shown, 'something else' picks dishes and a new meal or dish word is a new search, never 'same picks'", async () => {
  const { say } = chat("cus_veg", true);
  const out: AgentReply[] = [];
  for (const t of ["something else", "something else", "something else", "snack", "dosa"]) out.push(await say(t));
  for (const r of out) assert.doesNotMatch(r.text, /same picks|nothing new/i, r.text);
  assert.ok(out[2]!.options?.length, `picks after every kind: ${out[2]!.text}`);
  assert.match(out[3]!.text, /snack/i);
  assert.ok(names(out[4]!).length && names(out[4]!).every((n) => /dosa/i.test(n)), names(out[4]!).join());
});
