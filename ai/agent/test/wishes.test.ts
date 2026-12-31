// Round 34, Part 1 (Liang): one wish list. Each message adds, changes or removes a wish; the rest stay.
// The merge table runs through the real agent and reads the stored list (state.s24.wishes); the "no X" table reads
// the pure reader. No test names a dish or a price: they read the list and the cards' own data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { readNo, readLift } from "../src/wishes.ts";
import { state37 } from "../src/r37/state.ts";
import { safe37 } from "../src/r37/safety37.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const dinner = new Date("2026-12-28T20:00:00+05:30");

// Round 37 rewrite (Steve): the merge tests read the one r37 state (state37: the request; safe37: the chat's no list and
// disliked ingredients), not the retired s24 wish list. Same behaviour: each message changes only what it says.
interface R37View {
  light: boolean;
  avoid: string[];
  maxPaise?: number;
  diet?: string;
  exclude: string[];
  dish?: string;
  tag?: string;
  mood?: string;
}
async function lists(customerId: string, ...texts: string[]): Promise<R37View[]> {
  const orders = createOrdersService({ now: () => dinner.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => dinner });
  let conv: string | undefined;
  const out: R37View[] = [];
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    const s = agent.conversation(conv)!;
    const q = state37(s).req;
    const x = safe37(s);
    out.push(JSON.parse(JSON.stringify({ light: q.mood === "light", avoid: [...(x.avoid ?? []), ...x.noMade].sort(), maxPaise: q.maxPaise, diet: q.diet, exclude: [...q.exclude].sort(), dish: q.dish, tag: q.tag, mood: q.mood })));
  }
  return out;
}

test("merge: each message changes only what it says; the rest of the list stays", async () => {
  const w = await lists("cus_demo2", "something for dinner", "light", "without rice", "under 250", "veg", "no Chinese", "Indian", "paneer with roti", "under 300 is fine");
  assert.equal(w[1]!.light, true, "light added");
  assert.deepEqual(w[2]!.avoid, ["rice"], "no rice added");
  assert.equal(w[2]!.light, true, "light stays");
  assert.equal(w[3]!.maxPaise, 25000);
  assert.equal(w[4]!.diet, "veg");
  assert.deepEqual(w[5]!.exclude, ["chinese"]);
  // "Indian" is the cuisine asked; the budget, diet and no list stay.
  assert.equal(w[6]!.tag, "indian");
  assert.equal(w[6]!.maxPaise, 25000);
  assert.equal(w[6]!.diet, "veg");
  // "Paneer with roti": paneer is the dish (roti ranks the combos); the limits stay.
  assert.equal(w[7]!.dish, "paneer");
  assert.equal(w[7]!.diet, "veg");
  assert.deepEqual(w[7]!.exclude, ["chinese"]);
  // "Under 300 is fine" changes only the budget.
  const last = w[8]!;
  assert.equal(last.maxPaise, 30000);
  for (const k of ["diet", "exclude", "dish", "mood"] as const) assert.deepEqual(last[k], w[7]![k], `${k} kept`);
  assert.deepEqual(last.avoid, ["rice"]);
});

test("merge: the order of wishes does not matter", async () => {
  const a = (await lists("cus_demo2", "veg", "under 250", "no mushroom", "light")).at(-1)!;
  const b = (await lists("cus_demo2", "light", "no mushroom", "veg", "under 250")).at(-1)!;
  for (const w of [a, b]) {
    assert.equal(w.diet, "veg");
    assert.equal(w.maxPaise, 25000);
    assert.equal(w.light, true);
    assert.deepEqual(w.avoid, ["mushroom"]);
  }
});

test("merge: a wish is removed only in words; diet and allergies only tighten", async () => {
  const w = await lists("cus_demo2", "no onion please", "onion is fine now", "not too heavy", "something filling actually");
  assert.deepEqual(w[0]!.avoid, ["onion"]);
  assert.deepEqual(w[1]!.avoid, [], "lifted in words");
  assert.equal(w[2]!.light, true);
  assert.ok(!w[3]!.light, "filling removes light");
  const v = await lists("cus_demo2", "veg", "under 300");
  assert.equal(v[1]!.diet, "veg", "a budget never drops the diet");
});

test("merge: 'something else' drops the food and keeps the limits", async () => {
  const w = await lists("cus_demo2", "veg biryani under 300", "actually something else");
  assert.equal(w[0]!.dish, "biryani");
  assert.equal(w[1]!.dish, undefined, JSON.stringify(w[1]));
  assert.equal(w[1]!.maxPaise, 30000);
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
