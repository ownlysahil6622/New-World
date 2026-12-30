// Round 22: the menu grew to 12,203 dishes (desserts, pizza, Chinese, cakes, ice cream, dosa, salad, momos: about
// 1,000 each). The assistant matches on what a dish IS (kind) before name words, sizes cakes and pizzas for a table,
// asks one question when a word spans kinds, varies kitchens and names, counts truly, and never shows a dish the
// customer turned down again (Sahil's rule). Real seed, Wed 19:30 IST, rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, Dish, OptionCard, OrdersService } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { ambiguousWord, cakeFeeds, kindMatches, kindOf, qtyFor, readKinds, sizeOf, weightOf } from "../src/kinds.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

const dish = (over: Partial<Dish>): Dish =>
  ({ id: "d", restaurantId: "r", name: "X", description: "", pricePaise: 10000, diet: "veg", spiceLevel: 1, allergens: [], serves: 1, course: "main", tags: [], photo: { placeholder: true, alt: "" }, available: true, ...over }) as Dish;

async function talk(customerId: string) {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  let avoid: string[] = [];
  const say = async (text: string): Promise<AgentReply> => {
    const res = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, avoidDishIds: avoid } as never });
    conv = res.conversationId;
    if (res.reply.rejected?.length) avoid = [...new Set([...avoid, ...res.reply.rejected])];
    return res.reply;
  };
  const dishes = (c: OptionCard): Dish[] => c.dishes.map((d) => orders.getDish(d.dishId)!).filter(Boolean);
  const main = (c: OptionCard): Dish => {
    const all = dishes(c);
    return all.find((d) => !SIDE.has(d.course)) ?? all[0]!;
  };
  return { say, orders, dishes, main, avoided: () => avoid };
}

// ---------------------------------------------------------------------------
// kinds.ts: reading the words
// ---------------------------------------------------------------------------

test("round 22: a named sweet is a kind, so it is never empty (ice cream, kulfi, brownie, sundae, pastry)", () => {
  assert.deepEqual(readKinds("ice cream")?.kinds, ["ice_cream"]);
  assert.deepEqual(readKinds("malai kulfi")?.kinds, ["kulfi"]);
  assert.deepEqual(readKinds("a brownie please")?.kinds, ["brownie"]);
  assert.deepEqual(readKinds("hot fudge sundae")?.kinds, ["sundae"]);
  assert.deepEqual(readKinds("pastry")?.kinds, ["pastry"]);
  assert.equal(readKinds("fish cake"), undefined, "a fish cake is not a cake");
});

test("round 22: variants are filters (fried momos, thin crust, masala dosa), sizes are read (half kg, medium)", () => {
  assert.deepEqual(readKinds("fried momos")?.styles, ["fried"]);
  assert.equal(readKinds("thin crust pizza")?.crust, "thin");
  assert.ok(readKinds("masala dosa")?.styles?.includes("masala"));
  assert.equal(readKinds("half kg chocolate cake")?.weightG, 500);
  assert.equal(readKinds("medium pizza for 4")?.size, "medium");
  assert.equal(readKinds("birthday cake")?.whole, true);
});

test("round 22: Chinese is a cuisine: noodles, rice and manchurian together; 'no chinese' is not an ask", () => {
  const c = readKinds("chinese");
  assert.ok(c?.mixed);
  assert.deepEqual(c?.kinds, ["noodles", "fried_rice", "manchurian", "chinese_other"]);
  assert.equal(readKinds("no chinese, dinner for 2"), undefined);
});

test("round 22: chocolate and cheese span kinds (one question); a chocolate cake does not", () => {
  assert.equal(ambiguousWord("chocolate"), "chocolate");
  assert.equal(ambiguousWord("cheese"), "cheese");
  assert.equal(ambiguousWord("chocolate cake"), undefined);
  assert.equal(ambiguousWord("cheese pizza"), undefined);
});

test("round 22: sizes for a table: one cake sized for the table, N/2 mediums, never a dish per head", () => {
  assert.deepEqual(cakeFeeds(500, 1), { lo: 4, hi: 6 });
  assert.deepEqual(cakeFeeds(1000, 1), { lo: 8, hi: 12 });
  const cake500 = dish({ name: "Black Forest Cake (500 g)", kind: "cake", weightG: 500, course: "dessert" } as Partial<Dish>);
  const cake1k = dish({ name: "Truffle Cake (1 kg)", kind: "cake", weightG: 1000, course: "dessert" } as Partial<Dish>);
  const ask = readKinds("birthday cake for 6")!;
  assert.equal(qtyFor(cake500, 6, ask), 1, "half kg feeds 4 to 6: one cake");
  assert.equal(qtyFor(cake1k, 6, ask), 1);
  const medium = dish({ name: "Margherita Pizza (Medium, 10 inch)", kind: "pizza", size: "medium", serves: 2 } as Partial<Dish>);
  assert.equal(qtyFor(medium, 4, readKinds("medium pizza for 4")!), 2, "pizza for 4 = 2 mediums");
  assert.equal(sizeOf(dish({ name: "Pizza (10 inch)", serves: 1 })), "regular", "a 10-inch that feeds one is a one-person pizza");
  assert.equal(weightOf(dish({ name: "Chocolate Cake (1 kg)" })), 1000);
});

test("round 22: kind first, name second; add-ons are not the dish; cupcakes need the word", () => {
  assert.equal(kindOf(dish({ name: "Pizza Burger", kind: "burger" } as Partial<Dish>)), "burger");
  assert.equal(kindMatches(dish({ name: "Waffle Cone Add-On", kind: "waffle" } as Partial<Dish>), { kinds: ["waffle"] }), false);
  const cup = readKinds("cupcakes")!;
  assert.equal(kindMatches(dish({ name: "Honey Cake", kind: "cake" } as Partial<Dish>), cup), false);
  assert.equal(kindMatches(dish({ name: "Red Velvet Cupcakes (2)", kind: "cake" } as Partial<Dish>), cup), true);
});

// ---------------------------------------------------------------------------
// The assistant on the real seed
// ---------------------------------------------------------------------------

test("round 22: 'cake', 'pizza', 'ice cream', 'kulfi': every card that kind, three kitchens, three names", async () => {
  const { say, main } = await talk("cus_demo2");
  for (const [ask, kinds] of [["cake", ["cake"]], ["pizza", ["pizza"]], ["ice cream", ["ice_cream"]], ["kulfi", ["kulfi"]]] as const) {
    const r = await say(ask);
    const cards = r.options ?? [];
    assert.ok(cards.length >= 2, `${ask}: ${r.text}`);
    for (const c of cards) assert.ok((kinds as readonly string[]).includes(kindOf(main(c)) ?? ""), `${ask}: ${main(c).name} is ${kindOf(main(c))}`);
    assert.equal(new Set(cards.map((c) => c.restaurant.id)).size, cards.length, `${ask}: one kitchen twice`);
  }
});

test("round 22: 'chocolate' spans kinds: categories first or only chocolate cards; then 'cake' shows chocolate cakes", async () => {
  // r37: a broad ask may show categories first (no cards) or cards that all fit; the flavour must carry into 'cake'.
  const { say, main } = await talk("cus_demo2");
  const q = await say("chocolate");
  if ((q.options?.length ?? 0) === 0) assert.ok((q.ask?.options.length ?? 0) >= 2, JSON.stringify(q.ask));
  else for (const c of q.options!) assert.match(main(c).name, /chocolate|choco/i, q.text);
  const r = await say("cake");
  assert.ok((r.options?.length ?? 0) >= 1, r.text);
  for (const c of r.options ?? []) {
    assert.equal(kindOf(main(c)), "cake");
    assert.match(main(c).name, /chocolate|choco/i);
  }
});

test("round 22: 'how many pizza places' gives a number, no cards", async () => {
  const { say } = await talk("cus_demo2");
  const r = await say("how many pizza places");
  assert.match(r.text, /\d+ places/);
  assert.equal(r.options?.length ?? 0, 0);
});

test("round 22 bug: after a card, 'I would like to have a burger today' is a new search, never the bill", async () => {
  const { say, main } = await talk("cus_demo");
  await say("Hey, I'm a vegetarian, can you recommend me vegetarian dish?");
  const r = await say("I would like to have a burger today");
  assert.equal(r.confirmation, undefined, r.text);
  assert.ok((r.options ?? []).length >= 1, r.text);
  for (const c of r.options!) assert.match(main(c).name, /burger/i);
});

test("round 22 (Sahil's rule): a dish turned down in words is returned in `rejected` and never shown again", async () => {
  const { say, dishes, avoided } = await talk("cus_demo2");
  await say("burger");
  const no = await say("I don't want Kanda Bhaji burger");
  assert.ok(no.rejected?.includes("dsh_vmv-kanda-bhaji-burger"), JSON.stringify(no.rejected));
  for (const t of ["show more", "burger", "something cheap"]) {
    const r = await say(t);
    for (const c of r.options ?? []) for (const d of dishes(c)) assert.ok(!avoided().includes(d.id), `${t}: ${d.name} came back`);
  }
  const again = await say("Kanda Bhaji burger");
  // r37: a refused dish asked again by name is shown with a plain note, never silently swapped for another one.
  assert.match(again.text, /turned (?:it )?down|said no to|didn't want|you refused/i);
  assert.ok(again.options?.some((c) => dishes(c).some((d) => d.id === "dsh_vmv-kanda-bhaji-burger")), again.text);
});

test("round 22: avoidDishIds from the app keep a dish out of every list, from the first turn", async () => {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  const first = await agent.handleTurn({ customerId: "cus_demo2", input: { type: "text", text: "burger" } });
  const top = first.reply.options![0]!.dishes[0]!.dishId;
  const res = await agent.handleTurn({ customerId: "cus_demo2", input: { type: "text", text: "burger", avoidDishIds: [top] } as never });
  for (const c of res.reply.options ?? []) for (const d of c.dishes) assert.notEqual(d.dishId, top);
});

test("round 22: desserts only when asked: no dessert on a biryani card, no dessert chip", async () => {
  // r37: never add sides unless asked; one dish per card. 'biryani' alone gets biryani cards only.
  const { say, dishes } = await talk("cus_demo2");
  const r = await say("biryani");
  assert.ok((r.options?.length ?? 0) >= 1, r.text);
  for (const c of r.options ?? []) {
    assert.equal(c.dishes.length, 1, "one dish per card");
    for (const d of dishes(c)) { assert.ok(!SIDE.has(d.course), d.name); assert.match(d.name, /biryani/i); }
  }
  for (const s of r.suggestions ?? []) assert.doesNotMatch(s, /dessert/i);
  assert.doesNotMatch(r.text, /dessert/i);
});

test("round 22: honest when a variant has nothing (durian ice cream), no swap to something else", async () => {
  // r37: cupcakes are on the menu now, so the empty variant is a flavour nobody sells. Never swapped silently:
  // either no cards, or the reply says there is no durian ice cream before showing anything else.
  const { say } = await talk("cus_demo2");
  const r = await say("durian ice cream");
  if ((r.options?.length ?? 0) > 0) assert.match(r.text, /\b(?:no|don't have|couldn't find|can't find)\b[^.]*durian/i, r.text);
  else assert.match(r.text, /durian/i);
});
