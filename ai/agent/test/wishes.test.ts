// Round 34, Part 1 (Liang): one wish list. Each message adds, changes or removes a wish; the rest stay.
// The merge table runs through the real agent and reads the stored list (state.s24.wishes); the "no X" table reads
// the pure reader. No test names a dish or a price: they read the list and the cards' own data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { readNo, readLift, wishesOf, type Wishes } from "../src/wishes.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const dinner = new Date("2026-12-28T20:00:00+05:30");

async function lists(customerId: string, ...texts: string[]): Promise<Wishes[]> {
  const orders = createOrdersService({ now: () => dinner.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => dinner });
  let conv: string | undefined;
  const out: Wishes[] = [];
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    out.push(JSON.parse(JSON.stringify(wishesOf(agent.conversation(conv)!))));
  }
  return out;
}

const avoids = (w: Wishes) => w.avoid.map((a) => a.word).sort();

test("merge: each message changes only what it says; the rest of the list stays", async () => {
  const w = await lists("cus_demo2", "something for dinner", "light", "without rice", "under 250", "veg", "no Chinese", "Indian", "paneer with roti", "under 300 is fine");
  assert.equal(w[1]!.light, true, "light added");
  assert.deepEqual(avoids(w[2]!), ["rice"], "no rice added");
  assert.equal(w[2]!.light, true, "light stays");
  assert.equal(w[3]!.budget?.maxPaise, 25000);
  assert.equal(w[4]!.diet, "veg");
  // Decision 0031: "Chinese" includes Indo-Chinese.
  assert.deepEqual(w[5]!.noCuisines?.slice().sort(), ["chinese", "indo chinese"]);
  assert.deepEqual(w[6]!.cuisines, ["indian"]);
  // Paneer and roti are both wanted (the wish bench reads "paneer with roti" as want paneer + want roti).
  assert.ok(w[7]!.want.some((x) => x.word === "paneer") && w[7]!.want.some((x) => x.word === "roti"), JSON.stringify(w[7]));
  // "Under 300 is fine" changes only the budget.
  const last = w[8]!;
  assert.equal(last.budget?.maxPaise, 30000);
  for (const k of ["light", "diet", "noCuisines", "cuisines", "kinds", "want"] as const) assert.deepEqual(last[k], w[7]![k], `${k} kept`);
  assert.deepEqual(avoids(last), ["rice"]);
});

test("merge: the order of wishes does not matter", async () => {
  const a = (await lists("cus_demo2", "veg", "under 250", "no mushroom", "light")).at(-1)!;
  const b = (await lists("cus_demo2", "light", "no mushroom", "veg", "under 250")).at(-1)!;
  for (const w of [a, b]) {
    assert.equal(w.diet, "veg");
    assert.equal(w.budget?.maxPaise, 25000);
    assert.equal(w.light, true);
    assert.deepEqual(avoids(w), ["mushroom"]);
  }
});

test("merge: a wish is removed only in words; diet and allergies only tighten", async () => {
  const w = await lists("cus_demo2", "no onion please", "onion is fine now", "not too heavy", "something filling actually");
  assert.deepEqual(avoids(w[0]!), ["onion"]);
  assert.equal(w[0]!.jain, undefined, "a lone onion is an avoid, not Jain");
  assert.deepEqual(avoids(w[1]!), [], "lifted in words");
  assert.equal(w[2]!.light, true);
  assert.ok(!w[3]!.light, "filling removes light");
  const v = await lists("cus_demo2", "veg", "under 300");
  assert.equal(v[1]!.diet, "veg", "a budget never drops the diet");
});

test("merge: 'something else' drops the food and keeps the limits", async () => {
  const w = await lists("cus_demo2", "veg biryani under 300", "actually something else");
  assert.ok(w[0]!.kinds?.includes("biryani"));
  assert.ok(!w[1]!.kinds?.length, JSON.stringify(w[1]));
  assert.equal(w[1]!.budget?.maxPaise, 30000);
  assert.equal(w[1]!.diet, "veg");
});

test("no X: English and Hinglish forms, for foods, ingredients and cuisines", () => {
  const foods: Array<[string, string[]]> = [
    ["no onion", ["onion"]],
    ["without mushroom please", ["mushroom"]],
    ["not paneer", ["paneer"]],
    ["I don't like brinjal", ["brinjal"]],
    ["I hate capsicum", ["capsicum"]],
    ["pyaz nahi", ["onion"]],
    ["mushroom bilkul nahi", ["mushroom"]],
    ["bina aloo ke", ["potato"]],
    ["baingan mat dalna", ["brinjal"]],
    ["anda mat daalna", ["egg"]],
    ["chicken nahi chahiye", ["chicken"]],
    ["koi bhi mushroom nahi", ["mushroom"]],
    ["no onion and garlic", ["onion", "garlic"]],
  ];
  for (const [t, want] of foods) assert.deepEqual(readNo(t).foods.sort(), want.sort(), t);
  const cuisines: Array<[string, string[]]> = [
    ["no Chinese", ["chinese"]],
    ["bored of chinese", ["chinese"]],
    ["skip south indian today", ["south indian"]],
    ["south indian is not what I want", ["south indian"]],
    ["not south indian, north indian", ["south indian"]],
  ];
  for (const [t, want] of cuisines) assert.deepEqual(readNo(t).cuisines, want, t);
  // A dish refused by name is not a "no" to its ingredients.
  assert.deepEqual(readNo("I don't want Kanda Bhaji burger", ["Kanda Bhaji Burger"]).foods, []);
  // Lifts.
  assert.deepEqual(readLift("rice is fine").foods, ["rice"]);
  assert.deepEqual(readLift("paneer chalega").foods, ["paneer"]);
  assert.deepEqual(readNo("rice is fine").foods, []);
});
