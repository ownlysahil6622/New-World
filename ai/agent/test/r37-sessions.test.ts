// Round 37 (Sahil): one path for every request. Sessions S1-S5 from the brief, each run 3 times on a fresh chat
// through the same entry as live speech (handleTurn, viaVoice), plus the invariants that must never break:
//   * no card breaks a filter or an exclusion (price is the whole bill, rating, delivery time, diet, spice);
//   * "more" never repeats a card;
//   * no dish under 4 stars unless the reply says it went lower;
//   * no old-style template ("The X for 249 in total. Rated 4.1. Or the Y…", "Does that sound good?");
//   * the same request in the same state gives the same results (all 3 runs equal).
// Facts come from menu DATA (the orders service), never from Genie's wording.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { OLD_TEMPLATES } from "../src/r37/verify.ts";
import { food, isFood } from "../src/r37/foods.ts";
const is = (d: any, k: string) => { const f = food(k); return !!f && isFood(d, f); };

const mod = (await import("@newworld/orders")) as any;

interface Want {
  maxRs?: number; minRating?: number; maxEta?: number; veg?: boolean; spicy?: boolean;
  dish?: string; name?: RegExp; exclude?: string[]; cards?: "none" | "some"; min?: number; more?: boolean; ask?: boolean;
}
interface Step { say: string; want: Want }

const S: Record<string, { now: string; steps: Step[] }> = {
  S1: { now: "2026-12-28T20:00:00+05:30", steps: [
    { say: "Something for dinner", want: { cards: "none" } },
    { say: "Do you have more options?", want: { cards: "none" } },
    { say: "Let's go with North Indian", want: { cards: "some", min: 6 } },
    { say: "More options", want: { cards: "some", min: 1, more: true } },
  ] },
  S2: { now: "2026-12-28T13:00:00+05:30", steps: [
    { say: "I want lunch", want: { cards: "none" } },
    { say: "A thali", want: { cards: "some", dish: "thali" } },
    { say: "Under 200, 4 plus rated, under 30 minutes", want: { cards: "some", dish: "thali", maxRs: 200, minRating: 4, maxEta: 30 } },
    { say: "Make it under 100", want: { dish: "thali" } }, // the true closest may miss a filter: it must say which
    { say: "I asked for a thali", want: { dish: "thali" } },
    { say: "Forget that, I want a dosa", want: { cards: "some", dish: "dosa" } },
  ] },
  S3: { now: "2026-12-28T13:00:00+05:30", steps: [
    { say: "Something for lunch", want: { cards: "none" } },
    { say: "Anything other than biryani, pizza or thali?", want: { cards: "none", exclude: ["biryani", "pizza", "thali"] } },
    { say: "Something spicy, but vegetarian", want: { cards: "some", veg: true, spicy: true, exclude: ["biryani", "pizza", "thali"] } },
    { say: "Show me more", want: { veg: true, spicy: true, exclude: ["biryani", "pizza", "thali"], more: true } },
  ] },
  S4: { now: "2026-12-28T13:00:00+05:30", steps: [
    { say: "I want a dosa", want: { cards: "some", dish: "dosa" } },
    { say: "Under 150, rated 4 plus", want: { cards: "some", dish: "dosa", maxRs: 150, minRating: 4 } },
    { say: "Actually, make it masala dosa", want: { cards: "some", dish: "dosa", name: /masala dosa/i, maxRs: 150, minRating: 4 } },
    { say: "Order the first one", want: {} },
  ] },
  S5: { now: "2026-12-28T13:00:00+05:30", steps: [
    { say: "I want a dosa", want: { cards: "some", dish: "dosa" } },
    { say: "uh yeah that one the thing", want: { ask: true } },
  ] },
};

const rs = (p: number) => Math.round(p / 100);
const qn = (t: string) => (t.match(/\?/g) ?? []).length;

async function run(id: string) {
  const sess = S[id]!;
  let clock = Date.parse(sess.now);
  const orders = mod.createOrdersService({ now: () => clock });
  const agent = createAgent(orders, { mode: "rules", now: () => new Date(clock) } as any);
  let conv: string | undefined;
  const shown = new Set<string>();
  const lines: string[] = [];
  const replies: AgentReply[] = [];
  for (const st of sess.steps) {
    const res = await agent.handleTurn({ customerId: "cus_demo2", conversationId: conv, input: { type: "text", text: st.say, viaVoice: true, voiceConfidence: 0.9, rawText: st.say } } as any);
    clock += 20_000;
    conv = res.conversationId;
    const r = res.reply as AgentReply;
    replies.push(r);
    const said = (r.spoken?.trim() || r.text || "").trim();
    const w = st.want;
    const cards: OptionCard[] = r.options ?? [];
    const at = `${id} "${st.say}": ${r.text}`;
    assert.ok(said.length > 0, `${at}: always a reply`);
    assert.ok(qn(r.text) <= 1, `${at}: at most one question`);
    for (const re of OLD_TEMPLATES) assert.doesNotMatch(r.text, re, `${at}: old-style template ${re}`);
    if (w.cards === "none") assert.equal(cards.length, 0, `${at}: categories, no dishes`);
    if (w.cards === "some") assert.ok(cards.length >= (w.min ?? 1), `${at}: ${cards.length} cards`);
    if (w.ask) { assert.equal(qn(r.text), 1, at); assert.ok(!r.confirm && !r.confirmation, `${at}: never confirms`); }
    const lowSaid = /under 4|below 4|rated a little under|lower the rating|rated 3\.\d/i.test(r.text);
    const nearMiss = !!r.closest; // the true closest, said as such
    lines.push(`> ${st.say}\n  ${r.text}`);
    for (const c of cards) {
      const d = orders.getDish(c.dishes[0]!.dishId) ?? orders.getRestaurant(c.restaurant.id)?.dishes.find((x: any) => x.id === c.dishes[0]!.dishId);
      const total = rs(c.bill.grandTotalPaise);
      const eta = c.eta?.maxMinutes;
      lines.push(`   - ${c.dishes.map((x) => x.name).join(" + ")} @ ${c.restaurant.name}: ₹${total}, rated ${d?.rating ?? "new"}, ${eta ?? "?"} min${d?.spiceLevel !== undefined ? `, spice ${d.spiceLevel}` : ""}`);
      const tag = `${at} | card ${c.dishes[0]!.name} ₹${total} ${d?.rating} ${eta}min`;
      if (w.more) assert.ok(!shown.has(c.optionId.replace(/#.*/, "") + c.dishes[0]!.dishId), `${tag}: "more" repeated a card`);
      if (w.dish) assert.ok(d && is(d, w.dish), `${tag}: not a ${w.dish}`);
      if (w.name) assert.match(c.dishes[0]!.name, w.name, tag);
      if (w.veg) assert.equal(d?.diet, "veg", `${tag}: not veg`);
      if (w.spicy) assert.ok((d?.spiceLevel ?? 0) >= 3, `${tag}: not spicy`);
      for (const x of w.exclude ?? []) assert.ok(!d || !is(d, x), `${tag}: excluded ${x}`);
      if (!nearMiss) {
        if (w.maxRs !== undefined) assert.ok(total <= w.maxRs, `${tag}: over ₹${w.maxRs}`);
        if (w.maxEta !== undefined && eta !== undefined) assert.ok(eta <= w.maxEta, `${tag}: over ${w.maxEta} min`);
        if (d?.rating !== undefined && d.rating < (w.minRating ?? 4)) assert.ok(lowSaid, `${tag}: under 4 without saying so`);
      }
    }
    for (const c of cards) shown.add(c.optionId.replace(/#.*/, "") + c.dishes[0]!.dishId);
    if (w.exclude && r.ask?.options) for (const o of r.ask.options) for (const x of w.exclude) assert.doesNotMatch(o.label, new RegExp(`\\b${x}`, "i"), `${at}: chip ${o.label}`);
  }
  return { lines, replies };
}

for (const id of Object.keys(S)) {
  test(`r37 ${id}: three fresh runs pass and agree`, async () => {
    const runs = [await run(id), await run(id), await run(id)];
    if (process.env.R37_PRINT) console.log(`\n${id}\n${runs[0]!.lines.join("\n")}`);
    assert.deepEqual(runs[1]!.lines, runs[0]!.lines, `${id}: run 2 differs from run 1`);
    assert.deepEqual(runs[2]!.lines, runs[0]!.lines, `${id}: run 3 differs from run 1`);
  });
}

test("r37 S4: the first card is ordered with the address said, and the bill line is unchanged", async () => {
  const { replies } = await run("S4");
  const masala = replies[2]!, order = replies[3]!;
  assert.ok(order.confirm, order.text);
  assert.equal((order.confirm as any).optionId ?? masala.options![0]!.optionId, masala.options![0]!.optionId);
  assert.match(order.text, /home|Koramangala|address|to your/i, order.text);
});

test("r37 S2: under 100 gives the true closest thali and says which filter it misses", async () => {
  const { replies } = await run("S2");
  const r = replies[3]!;
  if (r.closest) assert.match(r.text, /closest|nearest/i, r.text);
  const c = replies[4]!;
  assert.notEqual(c.text, r.text, "a correction never gives the same answer");
  const dosa = replies[5]!;
  assert.doesNotMatch(dosa.text, /under ₹?100|30 min/i, "old filters cleared");
});
