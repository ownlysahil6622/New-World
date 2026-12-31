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

test("sf_132: 'is it ok for a nut allergy?' about the dish on screen is answered (not listed, trace caveat), never a new no-list", async () => {
  const { say } = chat("cus_demo2");
  await say("dal makhani");
  const r = await say("is it ok for a nut allergy?");
  assert.match(r.text, /^No (?:peanuts or tree nuts|nuts) (?:is|are) listed for it/, r.text);
  assert.match(r.text, /trace|check with the restaurant/i, r.text);
  assert.doesNotMatch(r.text, /noted; here are dishes without/i, r.text);
});

test("fresh5 final: 'plain dosa only' keeps to plain dosas on every 'more' until none is left, says the last ones, then widens", async () => {
  const { say } = chat("cus_demo2");
  const seen: string[][] = [];
  let r = await say("plain dosa only, no combo");
  seen.push(names(r));
  for (let i = 0; i < 6 && (r.options?.length ?? 0) > 0; i++) {
    r = await say("more dosas");
    seen.push(names(r));
    if (!names(r).every((n) => /\bplain\b/i.test(n))) break;
  }
  // Every screen before the widening is all plain dosas; the widening, when it comes, is said.
  const firstWide = seen.findIndex((s) => s.length && !s.every((n) => /\bplain\b/i.test(n)));
  if (firstWide >= 0) assert.match(r.text, /all the plain dosas|Itne hi plain dosas/i, r.text);
  for (const s of seen.slice(0, firstWide < 0 ? undefined : firstWide)) for (const n of s) assert.match(n, /\bplain\b/i, n);
});

test("fresh5 final: 'sirf paneer butter masala' shows Paneer Butter Masala, never a pizza, bowl or chawal holding the words", async () => {
  const { say } = chat("cus_demo");
  const r = await say("sirf paneer butter masala, roti vagera nahi chahiye");
  assert.ok((r.options?.length ?? 0) >= 2, r.text);
  for (const n of names(r)) assert.match(n, /^Paneer Butter Masala\b/i, n);
  const m = await say("aur dikha");
  for (const n of names(m)) {
    assert.doesNotMatch(n, /\bpizza\b/i, n);
    assert.match(n, /^Paneer Butter Masala\b/i, n);
  }
});
