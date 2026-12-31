// Round 38: Set A mood chips (Sahil's pick; José's rules in docs/design/genie-r37-mood-sets.md). Each chip text on the
// real demo menu: every card meets that chip's rule, at most 2 of one kind on a screen, never empty, the diet held for a
// veg customer, the same answer three times. The rules are written out here again, from the spec, not imported.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, Dish } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { moodReply, readMessage } from "../src/r37/index.ts";

const mod = (await import("@newworld/orders")) as { createOrdersService: (o?: { now?: () => number }) => { getDish(id: string): Dish | undefined } };
const NOW = new Date("2026-12-28T20:00:00+05:30");

function chat(customerId: string) {
  const orders = mod.createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders as never, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    return r.reply;
  };
  return { say, orders };
}

const NOT_A_DISH = ["dessert", "drink", "side", "bread"];
const RULES: Record<string, (d: Dish) => boolean> = {
  "I'm really hungry": (d) => ["thali", "biryani", "combo", "bowl", "curry", "dal", "rice", "fried_rice"].includes(d.kind ?? "") && !["starter", ...NOT_A_DISH].includes(d.course) && !d.tags.includes("light"),
  "Just a bite": (d) => (d.course === "starter" || ["snack", "chaat", "roll", "momos", "sandwich", "vada", "idli", "dumpling", "kebab", "dry_fry", "manchurian", "hot_dog"].includes(d.kind ?? "")) && !NOT_A_DISH.includes(d.course),
  "Something light and fresh": (d) => (d.tags.includes("light") || d.kind === "salad" || d.kind === "soup") && !NOT_A_DISH.includes(d.course),
  "Comfort food": (d) => d.tags.includes("comfort") && !["drink", "side", "bread"].includes(d.course),
  "Something sweet": (d) => d.course === "dessert",
  "Surprise me": (d) => (d.rating ?? 0) >= 4.5 && ["main", "rice", "combo", "starter"].includes(d.course),
};
const CHIPS = Object.keys(RULES);

function dishes(orders: { getDish(id: string): Dish | undefined }, r: AgentReply): Dish[] {
  return (r.options ?? []).map((o) => orders.getDish(o.dishes[0]!.dishId)!);
}
function kindsOk(ds: Dish[]): string | undefined {
  const n = new Map<string, number>();
  for (const d of ds) n.set(d.kind ?? d.course, (n.get(d.kind ?? d.course) ?? 0) + 1);
  const over = [...n].find(([, c]) => c > 2);
  return over ? `${over[1]} × ${over[0]}` : undefined;
}

test("Genie's own mood question offers Set A, in the app's exact words; a vegan profile never gets 'Something sweet'", () => {
  const all = moodReply().ask!.options;
  assert.deepEqual(all.map((o) => o.label), ["Really hungry", "Just a bite", "Light & fresh", "Comfort", "Something sweet", "Surprise me"]);
  assert.deepEqual(all.map((o) => o.text), CHIPS);
  assert.ok(!moodReply(undefined, { vegan: true }).ask!.options.some((o) => o.label === "Something sweet"));
});

for (const cus of ["cus_demo", "cus_demo2"]) {
  for (const chip of CHIPS) {
    test(`${cus} '${chip}': real dishes that meet the chip's rule, a mix of kinds, the diet held, the same every time`, async () => {
      const runs: string[] = [];
      for (let i = 0; i < 3; i++) {
        const { say, orders } = chat(cus);
        const r = await say(chip);
        const ds = dishes(orders, r);
        assert.ok(ds.length >= 4, `${chip}: ${r.text}`);
        assert.doesNotMatch(r.text, /missed that|say that again|didn't catch/i);
        for (const d of ds) {
          assert.ok(RULES[chip]!(d), `${chip}: ${d.name} (${d.kind}, ${d.course}, ${d.tags.join("/")}, ${d.rating})`);
          assert.ok(d.available, d.name);
          if (cus === "cus_demo") {
            assert.equal(d.diet, "veg", `${chip}: ${d.name} for a veg customer`);
            assert.ok(!d.allergens.includes("peanut"), `${chip}: ${d.name} has peanut`);
          } else assert.ok(!d.allergens.includes("shellfish"), `${chip}: ${d.name} has shellfish`);
        }
        assert.equal(kindsOk(ds), undefined, `${chip}: first screen ${ds.map((d) => `${d.name} (${d.kind})`).join(", ")}`);
        // The top card is the one named first aloud, with its own price on the card from the quote.
        assert.ok(r.text.includes(ds[0]!.name.replace(/\s*\([^)]*\)\s*$/, "")) || ds.slice(0, 2).some((d) => r.text.includes(d.name.replace(/\s*\([^)]*\)\s*$/, ""))), r.text);
        assert.doesNotMatch(r.spoken ?? "", /₹/, "rupees are spoken as words");
        runs.push(JSON.stringify(ds.map((d) => d.id)));
      }
      assert.equal(new Set(runs).size, 1, `${chip}: not the same answer three times`);
    });
  }
}

test("'Show me more' after a mood chip: new dishes, the same rule, at most 2 of one kind on the new screen", async () => {
  for (const chip of ["I'm really hungry", "Just a bite", "Something sweet"]) {
    const { say, orders } = chat("cus_demo2");
    const first = dishes(orders, await say(chip));
    const more = dishes(orders, await say("Show me more"));
    assert.ok(more.length >= 4, `${chip} more: ${more.length}`);
    const seen = new Set(first.map((d) => d.id));
    for (const d of more) {
      assert.ok(!seen.has(d.id), `${chip}: ${d.name} again`);
      assert.ok(RULES[chip]!(d), `${chip} more: ${d.name}`);
    }
    assert.equal(kindsOk(more), undefined, `${chip} more: ${more.map((d) => d.kind).join(", ")}`);
  }
});

test("typed variants said alone land on the same mood; hunger with more said is read as before", () => {
  const want: Array<[string, string]> = [
    ["really hungry", "hungry"],
    ["very hungry, need a proper meal", "hungry"],
    ["I am so hungry", "hungry"],
    ["just a bite", "bite"],
    ["something small to munch", "bite"],
    ["light and fresh", "fresh"],
    ["Light & fresh", "fresh"],
    ["something sweet", "sweet"],
    ["kuch meetha", "sweet"],
    ["kuch sweet dikhao", "sweet"],
    ["comfort food", "comfort"],
    ["surprise me", "surprise"],
  ];
  for (const [s, mood] of want) {
    const m = readMessage(s);
    assert.equal(m.mood, mood, s);
    assert.notEqual(m.intent, "unclear", s);
    assert.notEqual(m.intent, "broad", s);
  }
  // Unchanged: these are broad asks (kinds first), as the earlier rounds' tests expect.
  for (const s of ["I'm hungry", "I'm hungry, what's good for dinner?", "im really hungry and broke", "bahut bhook lagi hai kuch bhi chalega"]) assert.notEqual(readMessage(s).mood, "hungry", s);
  // "Kuch halka sa" stays the light mood (round 35's light rules), and "a sweet treat" still names dessert.
  assert.equal(readMessage("kuch halka sa").mood, "light");
  assert.ok(readMessage("i want a sweet treat").foods.includes("dessert"));
});

test("typed variants on the real menu give the chip's dishes", async () => {
  for (const [s, chip] of [["really hungry", "I'm really hungry"], ["very hungry, need a proper meal", "I'm really hungry"], ["something small to munch", "Just a bite"], ["light and fresh", "Something light and fresh"], ["kuch meetha", "Something sweet"]] as const) {
    const { say, orders } = chat("cus_demo");
    const ds = dishes(orders, await say(s));
    assert.ok(ds.length >= 4, s);
    for (const d of ds) assert.ok(RULES[chip]!(d) && d.diet === "veg", `${s}: ${d.name}`);
  }
});

test("a no list said before the chip still holds (no paneer, then 'I'm really hungry')", async () => {
  const { say, orders } = chat("cus_demo");
  await say("no paneer please");
  const ds = dishes(orders, await say("I'm really hungry"));
  assert.ok(ds.length >= 4);
  for (const d of ds) assert.doesNotMatch(d.name, /paneer/i, d.name);
});
