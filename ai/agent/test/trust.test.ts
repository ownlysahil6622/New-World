// Round 7 (decision 0004): ranked list, real checks, a score that adds up, demo data kept out of match. Owner: Liang.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { PART_MAX } from "../src/trust.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { trust } from "../evals/grade.ts";

function setup(demoData = false) {
  const orders = createFakeOrdersService({ demoData });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {} });
  let cid: string | undefined;
  const say = async (text: string, customerId = "cus_demo") => {
    const r = await agent.handleTurn({ customerId, conversationId: cid, input: { type: "text", text } });
    cid = r.conversationId;
    return r.reply;
  };
  return { orders, say };
}

const key = (o: OptionCard) => `${o.restaurant.id}|${o.dishes.map((d) => `${d.dishId}x${d.qty}`).join(",")}`;

test("a choice request returns a hero and 2 runner-ups (round 16), at most 2 per restaurant, hero first", async () => {
  const { say } = setup(true);
  // Round 37 rewrite: a broad ask ("dinner for two") shows kinds of food, not cards, so the cards come from a dish ask.
  // r37 shows up to six cards (Sahil: "at least 6 dishes from different kitchens"), the first is the pick.
  const r = await say("paneer");
  const opts = r.options ?? [];
  assert.ok(opts.length >= 3 && opts.length <= 6, `got ${opts.length}`);
  assert.equal(r.pick, opts[0]!.optionId);
  assert.deepEqual(r.runnerUps, opts.slice(1).map((o) => o.optionId));
  const per = new Map<string, number>();
  for (const o of opts) per.set(o.restaurant.id, (per.get(o.restaurant.id) ?? 0) + 1);
  assert.ok([...per.values()].every((n) => n <= 2));
  for (const o of opts) assert.ok(o.match?.reason, "every card carries its checks and reason row");
});

test("the score adds up: Spice 30 + Budget 25 + History 25 + Asked-for 20, no hidden base", async () => {
  const { say } = setup(true);
  for (const [text, who] of [["dinner for two", "cus_demo"], ["dinner for two under 700", "cus_veg"], ["dinner for two", "cus_hsr"]] as const) {
    for (const o of (await say(text, who)).options ?? []) {
      const parts = o.match!.parts!;
      assert.deepEqual(parts.map((p) => [p.label, p.max]), Object.entries(PART_MAX));
      assert.equal(parts.reduce((n, p) => n + p.points, 0), o.match!.score);
    }
  }
});

test("the UI can sort Cheapest, Fastest and Top rated from the reply alone", async () => {
  const { say } = setup(true);
  const opts = (await say("dinner for two")).options ?? [];
  for (const o of opts) {
    assert.equal(typeof o.bill.grandTotalPaise, "number");
    assert.equal(typeof o.eta.maxMinutes, "number");
    assert.equal(typeof o.social?.rating, "number");
    assert.equal(typeof o.match?.score, "number");
  }
});

test("demo data never changes match: same carts score the same with and without ratings", async () => {
  // Round 37 rewrite: a broad ask ("dinner for two") shows kinds of food, not cards, so the cards come from a dish ask.
  const plain = (await setup(false).say("biryani under 900")).options ?? [];
  const demo = (await setup(true).say("biryani under 900")).options ?? [];
  const byKey = new Map(plain.map((o) => [key(o), o]));
  let compared = 0;
  for (const o of demo) {
    const p = byKey.get(key(o));
    if (!p) continue;
    compared++;
    assert.equal(o.match!.score, p.match!.score);
    assert.deepEqual(o.match!.checks, p.match!.checks);
    assert.deepEqual(o.match!.parts, p.match!.parts);
  }
  // r37 ranks by rating after fit, so the two lists differ more; the same carts must still score the same.
  assert.ok(compared >= 1, "some carts are the same either way");
  for (const o of plain) assert.equal(o.social, undefined, "no social without demo data");
});

test("deterministic: the same request gives the same order, scores and reasons", async () => {
  const a = (await setup(true).say("lunch for one")).options ?? [];
  const b = (await setup(true).say("lunch for one")).options ?? [];
  assert.deepEqual(a.map(key), b.map(key));
  assert.deepEqual(a.map((o) => o.match), b.map((o) => o.match));
});

test("checks are true: allergy and diet on every row for a veg customer with a peanut allergy", async () => {
  const { orders, say } = setup(true);
  // Round 37 rewrite: a broad ask ("dinner for two") shows kinds of food, not cards, so the cards come from a dish ask.
  const r = await say("biryani under 700", "cus_veg");
  assert.ok(r.options?.length);
  for (const o of r.options!) {
    assert.ok(o.match!.checks.some((c) => c.kind === "diet" && c.label === "Veg" && c.ok));
    assert.ok(o.match!.checks.some((c) => c.kind === "allergy" && c.label === "No peanuts" && c.ok));
  }
  assert.deepEqual(trust(orders, "cus_veg", r), []);
});

test("the trust grader catches every kind of false marker", async () => {
  const { orders, say } = setup(true);
  const r = await say("biryani under 700", "cus_veg");
  assert.deepEqual(trust(orders, "cus_veg", r), [], "the real reply is clean");
  const tamper = (f: (o: OptionCard) => void, i = 0): string[] => {
    const copy = structuredClone(r) as AgentReply;
    f(copy.options![i]!);
    return trust(orders, "cus_veg", copy);
  };
  const realTimes = r.options![0]!.history?.timesOrdered ?? 0;
  const cases: Array<[string, (o: OptionCard) => void]> = [
    ["false spice match", (o) => o.match!.checks.push({ kind: "spice", label: "Matches your hot spice", ok: true })],
    ["false history count", (o) => o.match!.checks.push({ kind: "history", label: `You've ordered this ${realTimes + 4}×`, ok: true })],
    ["over budget without a yes", (o) => o.match!.checks.push({ kind: "budget", label: "₹50 over your budget", ok: false })],
    ["demo data in match", (o) => o.match!.checks.push({ kind: "spice", label: "Rated 4.5 by 1.2k", ok: true })],
    ["extra field in match", (o) => ((o.match as Record<string, unknown>).rating = 4.5)],
    ["social not from the catalogue", (o) => (o.social = { ...o.social, rating: 1.1 })],
    ["history not real", (o) => (o.history = { timesOrdered: realTimes + 2 })],
    ["a declared allergy without a check", (o) => (o.match!.checks = o.match!.checks.filter((c) => c.kind !== "allergy"))],
    ["a miss marked ok", (o) => o.match!.checks.push({ kind: "spice", label: "Slightly spicier than you like", ok: true })],
    ["parts that do not add up", (o) => (o.match!.score += 3)],
    ["a part over its max", (o) => (o.match!.parts![0]!.points = 31)],
    ["a vague reason", (o) => (o.match!.reason = "Quick and mild")],
    ["a false number in the reason", (o) => (o.match!.reason = "₹999 under budget")],
    ["a false history reason", (o) => (o.match!.reason = `Ordered ${realTimes + 5} times`)],
  ];
  for (const [what, f] of cases) assert.ok(tamper(f).length, what);
});

test("a near-miss on spice is flagged, scored as one, and shown as the row reason", async () => {
  const { say } = setup(true);
  // Kabir likes hot food; most dinners near him are milder.
  // Round 37 rewrite: a broad ask ("dinner for two") shows kinds of food, not cards, so the cards come from a dish ask.
  const r = await say("curry", "cus_hsr");
  const misses = (r.options ?? []).filter((o) => o.match!.checks.some((c) => c.kind === "spice" && !c.ok));
  assert.ok(misses.length);
  for (const o of misses) {
    const c = o.match!.checks.find((x) => x.kind === "spice")!;
    assert.match(c.label, /milder than you like|spicier than you like/i);
    assert.equal(o.match!.parts!.find((p) => p.label === "Spice")!.points, /^Slightly/.test(c.label) ? 15 : 0);
    assert.match(o.match!.reason!, /spicier|milder|over/i, "a near-miss is never hidden behind a nicer reason");
  }
});

// Round 37: "talk-edits and exact orders keep their one/two-card behaviour" is deleted. Talk edits ("add a drink" to a
// built meal) and multi-item exact orders were the old meal builder (rules/r30), deleted for one path; r37 cards are one
// menu dish each and every card is annotated (see the first test).
