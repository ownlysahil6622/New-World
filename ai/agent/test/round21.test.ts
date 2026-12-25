// Round 21: what "light" means. Sahil tapped "Something light" and got a Mini Veg Biryani; the seed's `light` tag
// marks mini biryanis, cream-cheese rolls and burgers as light. light.ts decides from the menu's own words, and every
// path uses it: the mood chip, "light food", "not heavy", "light dinner", the Lighter tweak, "which is lightest?".
// Also the "A treat" chip, which gave a biryani box with a sweet on the side. Real seed, Wed 19:30 IST, rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AgentReply, Dish, OptionCard, OrdersService } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { heavyWord, isLight, isLightSide, lightForm, lightLine, lightWhy } from "../src/light.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

const dish = (over: Partial<Dish>): Dish =>
  ({ id: "d", restaurantId: "r", name: "X", description: "", pricePaise: 10000, diet: "veg", spiceLevel: 1, allergens: [], serves: 1, course: "main", tags: [], photo: { placeholder: true, alt: "" }, available: true, ...over }) as Dish;

async function talk(customerId: string) {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = res.conversationId;
    return res.reply;
  };
  const dishes = (c: OptionCard): Dish[] => c.dishes.map((d) => orders.getDish(d.dishId)!).filter(Boolean);
  const mains = (c: OptionCard): Dish[] => {
    const all = dishes(c);
    const m = all.filter((d) => !SIDE.has(d.course));
    return m.length ? m : all;
  };
  return { say, orders, dishes, mains };
}

// ---------------------------------------------------------------------------
// light.ts on dishes from the seed (names and descriptions verbatim)
// ---------------------------------------------------------------------------

test("light.ts: the tag alone is not enough; heavy words, portions and courses rule dishes out", () => {
  const miniBiryani = dish({ name: "Mini Veg Biryani", description: "A smaller veg dum biryani with mixed vegetables, mint and fried onions, cooked in ghee.", course: "rice", tags: ["light"], portion: "1 mini handi (400 g)" });
  assert.equal(isLight(miniBiryani), false, "a mini biryani is still a biryani");
  assert.equal(heavyWord(miniBiryani), "biryani");
  assert.equal(isLight(dish({ name: "Avocado Cream Cheese Roll (8)", description: "Eight inside-out rolls with avocado and cream cheese.", tags: ["light"] })), false);
  assert.equal(isLight(dish({ name: "Sweet Potato Chipotle Burger", description: "Roasted sweet potato and black bean patty in a bun.", tags: ["light"] })), false, "a burger in a bun is not light");
  assert.equal(isLight(dish({ name: "Grilled Chicken Lettuce-Wrap Burger", description: "Grilled chicken patty bound with oats, wrapped in iceberg leaves.", tags: ["light"] })), true, "a lettuce-wrap is");
  assert.equal(isLight(dish({ name: "Masala Corn Cup", description: "Steamed sweet corn with butter, lemon and chaat masala.", course: "starter", tags: ["light"] })), false);
  assert.equal(isLight(dish({ name: "Paneer Butter Masala", description: "Paneer in a rich tomato gravy." })), false);
  assert.equal(isLight(dish({ name: "Veg Platter", description: "Assorted.", course: "starter", serves: 2, tags: ["light"] })), false, "serves 2 is not one light portion");
  assert.equal(isLight(dish({ name: "Subz Yakhni Pulao", description: "x", portion: "1 handi (600 g)", tags: ["light"] })), false);
  assert.equal(isLight(dish({ name: "Fruit Bowl", description: "Seasonal fruit.", course: "dessert", tags: ["light"] })), false, "a dessert is never the light meal");
  assert.equal(isLight(dish({ name: "Spiced Buttermilk", description: "Thin salted buttermilk.", course: "drink", tags: ["light"] })), false, "a drink is not a meal");
  assert.equal(isLightSide(dish({ name: "Spiced Buttermilk", description: "Thin salted buttermilk.", course: "drink" })), true, "buttermilk is not butter");
  assert.equal(isLightSide(dish({ name: "Garlic Bread", description: "Toasted with garlic butter.", course: "bread" })), false);
  assert.equal(isLightSide(dish({ name: "Butter Naan", description: "Tandoor naan.", course: "bread" })), false);
  assert.equal(isLightSide(dish({ name: "Phulka", description: "Thin wheat rotis.", course: "bread" })), true);
});

test("light.ts: light forms by name count even untagged; stir-fried is not fried; feta on a salad is a salad", () => {
  assert.equal(isLight(dish({ name: "Veg Steamed Momos", description: "Eight momos.", course: "starter" })), true);
  assert.equal(lightForm(dish({ name: "Veg Steamed Momos" })), "steamed");
  assert.equal(isLight(dish({ name: "Tandoori Gobhi", description: "Florets in a yoghurt marinade, roasted.", course: "starter" })), true);
  assert.equal(isLight(dish({ name: "Rava Idli", description: "Semolina idli with curd." })), true);
  assert.equal(isLight(dish({ name: "Kanda Poha", description: "Flattened rice with onion." })), true);
  assert.equal(isLight(dish({ name: "Chilli Tofu", description: "Firm tofu stir-fried with peppers.", tags: ["light"] })), true, "stir-fried is not deep fried");
  assert.equal(isLight(dish({ name: "Greek Salad", description: "Tomato, cucumber, olives and feta.", tags: ["light"] })), true);
  assert.equal(isLight(dish({ name: "Quinoa Pumpkin Burger", description: "Patty with feta in a bun.", tags: ["light"] })), false);
  assert.equal(isLight(dish({ name: "Veg Pakora Platter", description: "Fried fritters." })), false);
  assert.equal(isLight(dish({ name: "Dahi Bhalla", description: "Soft lentil dumplings in sweet curd.", course: "starter", tags: ["light"] })), false, "bhallas are fried");
  assert.equal(isLight(dish({ name: "Kale Salad", description: "Kale. 720 kcal.", tags: ["light"] })), false, "over 600 printed kcal");
});

test("light.ts: the reason says only what the checks proved, never calories", () => {
  assert.equal(lightWhy(dish({ name: "Veg Steamed Momos" })), "steamed");
  assert.equal(lightWhy(dish({ name: "Dal Khichdi" })), "soft and simple");
  assert.equal(lightWhy(dish({ name: "Chilli Tofu", description: "x. 400 kcal" })), "one portion, nothing fried");
  assert.equal(lightLine(dish({ name: "Tomato Soup" }), 3), "Why light: it's a soup; all 3 are one portion, nothing deep-fried, no butter, cream or cheese.");
  assert.equal(lightLine(dish({ name: "Chilli Tofu" }), 1), "Why light: one portion, nothing deep-fried, no butter, cream or cheese.");
  assert.doesNotMatch(lightLine(dish({ name: "Kale Salad", description: "Kale. 300 kcal." }), 2), /kcal|calori/i);
});

test("light.ts on the seed: no biryani, pizza, thali or garlic bread is ever light; plenty is", () => {
  const seed = JSON.parse(readFileSync(new URL("../../../services/orders/seed/restaurants.json", import.meta.url), "utf8")) as { restaurants: Array<{ dishes: Dish[] }> };
  const all = seed.restaurants.flatMap((r) => r.dishes);
  const light = all.filter((d) => isLight(d));
  assert.ok(light.length > 400, `light dishes: ${light.length}`);
  for (const d of light) {
    assert.doesNotMatch(d.name, /biryani|pizza|thali|garlic bread|\bmeals\b|(?<!lettuce-wrap )burger/i, d.name);
    assert.ok(d.serves === 1, `${d.name} serves ${d.serves}`);
    assert.ok(!["dessert", "drink", "bread"].includes(d.course), `${d.name} is a ${d.course}`);
  }
});

// ---------------------------------------------------------------------------
// The conversation (Sahil's taps)
// ---------------------------------------------------------------------------

for (const cus of ["cus_demo", "cus_demo2"]) {
  test(`${cus}: the 'Something light' chip, light food, not heavy, light dinner: every card light, the why honest`, async () => {
    for (const words of ["something light", "light food", "not heavy", "light dinner"]) {
      const { say, mains, dishes } = await talk(cus);
      const r = await say(words);
      assert.ok(r.options && r.options.length >= 2, `${words}: ${r.text}`);
      for (const c of r.options!) {
        for (const d of mains(c)) assert.ok(isLight(d), `${cus} ${words}: ${d.name} (${heavyWord(d) ?? d.course})`);
        for (const d of dishes(c).filter((x) => SIDE.has(x.course))) assert.ok(isLightSide(d), `${cus} ${words}: side ${d.name}`);
      }
      assert.match(r.text, /Why light: /, words);
      assert.doesNotMatch(r.text, /These are light\.|kcal|calori/i, words);
      const hero = mains(r.options![0]!)[0]!;
      const form = lightForm(hero);
      if (form) assert.match(r.text, new RegExp(`it's ${form}`), `${words}: ${hero.name}`);
      const more = await say("Show 3 more");
      for (const c of more.options ?? []) for (const d of mains(c)) assert.ok(isLight(d), `${cus} ${words} more: ${d.name}`);
    }
  });

  test(`${cus}: the 'A treat' chip is a sweet, never a biryani or a rice plate with a sweet on the side`, async () => {
    const { say, mains } = await talk(cus);
    const r = await say("something sweet");
    assert.ok(r.options?.length, r.text);
    for (const c of r.options!) for (const d of mains(c)) {
      assert.ok(d.course === "dessert" || d.tags.includes("sweet"), d.name);
      assert.doesNotMatch(`${d.name} ${d.description}`, /biryani|thali|\bmeals?\b|\boota\b/i, d.name);
    }
  });
}

test("the mood chips on the landing still come up, light included, and lead to real cards", async () => {
  for (const cus of ["cus_demo", "cus_demo2"]) {
    const { say } = await talk(cus);
    const r = await say("hi");
    const labels = r.ask?.options.map((o) => o.label) ?? [];
    assert.ok(labels.includes("Something light"), `${cus}: ${labels.join(" | ")}`);
    for (const o of r.ask!.options) {
      if (o.text === "the usual" || o.text === "surprise me") continue;
      const t = await talk(cus);
      const rr = await t.say(o.text);
      assert.ok(rr.options?.length, `${cus} ${o.label}: ${rr.text}`);
      assert.doesNotMatch(rr.options![0]!.headline, o.text === "something light" ? /biryani/i : /^$/, `${cus} ${o.label}`);
    }
  }
});

test("which is lightest? a tie line never gives one card's form as every card's", async () => {
  const { say } = await talk("cus_demo2");
  await say("something light");
  const r = await say("which is lightest?");
  assert.doesNotMatch(r.text, /all the same on that: light \(/, r.text);
});

test("light biryani: never called light; the closest is offered honestly", async () => {
  const { say } = await talk("cus_demo2");
  const r = await say("light biryani");
  assert.doesNotMatch(r.text, /Why light/);
  assert.match(r.text, /biryani/i);
});
