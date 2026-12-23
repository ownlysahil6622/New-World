// A meal for two or more is never two dry dishes (or a curry) with no bread or rice.
// Checked in rules mode and on the Claude path (mocked client).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { isDryDish, isMealBase, mealMissingBase, parseRequest } from "../src/rules.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { mockClaude, rulesLikeHandler } from "../evals/mock-claude.ts";
import type { AgentReply, OrdersService } from "@newworld/orders/types";

const d = (name: string, course: "main" | "starter" | "bread" | "rice" | "combo" | "side" | "drink" | "dessert") => ({ name, course });

test("dry dishes and bases are told apart by course and name", () => {
  for (const x of [d("Chicken Ghee Roast", "main"), d("Prawn Sukka", "main"), d("Kodi Vepudu", "starter"), d("Beef Ularthiyathu", "main"), d("Paneer Tikka (6 pcs)", "starter"), d("Gobi Manchurian (Dry)", "starter")])
    assert.ok(isDryDish(x), x.name);
  for (const x of [d("Chilli Chicken (Gravy)", "main"), d("Meen Curry", "main"), d("Paneer Tikka Protein Bowl", "main")]) assert.ok(!isDryDish(x), x.name);
  for (const x of [d("Neer Dosa (4 pcs)", "bread"), d("Boiled Red Rice", "rice"), d("Chicken Dum Biryani", "rice"), d("Masala Dosa", "main"), d("Fish Thali", "combo")])
    assert.ok(isMealBase(x), x.name);
});

test("mealMissingBase: two dry dishes for two is incomplete; bread or rice fixes it; one person, snacks and chaat are exempt", () => {
  const pair = [d("Chicken Ghee Roast", "main"), d("Prawn Sukka", "main")];
  assert.equal(mealMissingBase(pair, 2), true);
  assert.equal(mealMissingBase([...pair, d("Neer Dosa (4 pcs)", "bread")], 2), false);
  assert.equal(mealMissingBase([...pair, d("Boiled Red Rice", "rice")], 3), false);
  assert.equal(mealMissingBase([d("Nadan Chicken Roast", "main"), d("Meen Curry", "main")], 2), true, "a curry still needs rice or bread");
  assert.equal(mealMissingBase(pair, 1), false);
  assert.equal(mealMissingBase(pair, 2, { meal: "snack", keywords: [] }), false);
  assert.equal(mealMissingBase([d("Pani Puri (8 pcs)", "starter")], 2, { keywords: ["chaat"] }), false);
  assert.equal(mealMissingBase([d("Chicken Dum Biryani (Serves 2)", "rice")], 2), false);
});

const REQUESTS = [
  "kerala dinner for 2", "kebabs for two", "coastal dinner for 2", "andhra dinner for 2", "dinner for 3 high protein",
  "dinner for 2 chicken", "dinner for 4 non veg under 2000", "seafood for two", "dinner for 2 spicy", "chicken dinner for 2 under 900",
  "mangalorean food for 2", "dinner for two under 800, medium spicy", "fish for 3", "tikka for 2", "paneer dinner for 2",
];

function assertComplete(orders: OrdersService, r: AgentReply, people: number, label: string) {
  for (const o of r.options ?? []) {
    const dishes = o.dishes.map((x) => orders.getDish(x.dishId)!);
    assert.ok(!mealMissingBase(dishes, people), `${label}: ${o.restaurant.name}: ${dishes.map((x) => x.name).join(" + ")} has no bread or rice`);
  }
}

test("rules mode: no meal-for-N card is dry-only or curry-only, across customers and requests", async () => {
  const orders = createFakeOrdersService();
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {} });
  let cards = 0;
  for (const c of ["cus_demo", "cus_veg", "cus_hsr"])
    for (const t of REQUESTS) {
      const res = await agent.handleTurn({ customerId: c, input: { type: "text", text: t } });
      cards += res.reply.options?.length ?? 0;
      assertComplete(orders, res.reply, parseRequest(t, 2).people ?? 1, `${c} "${t}"`);
    }
  assert.ok(cards > 40, `checked ${cards} cards`);
});

test("rules mode: a Kerala dinner for two (dry beef fry + chicken roast) comes with parotta or rice", async () => {
  const orders = createFakeOrdersService();
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {} });
  const res = await agent.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "kerala dinner for 2" } });
  const k = res.reply.options?.find((o) => o.restaurant.id === "rst_backwater-spoon");
  assert.ok(k, "Backwater Spoon is shown");
  assert.ok(k.dishes.some((x) => ["bread", "rice", "combo"].includes(orders.getDish(x.dishId)!.course)), JSON.stringify(k.dishes.map((x) => x.name)));
  const parotta = k.dishes.find((x) => /parotta/i.test(x.name));
  if (parotta) assert.equal(parotta.qty, 2, "two packs of 2 pcs for two people, not eight pieces");
});

test("claude path (mocked): the same carts, so the same rule holds", async () => {
  const orders = createFakeOrdersService();
  const { client } = mockClaude(rulesLikeHandler);
  const agent = createAgent(orders, { mode: "claude", client, onTurn: () => {} });
  for (const c of ["cus_demo", "cus_hsr"])
    for (const t of REQUESTS) {
      const res = await agent.handleTurn({ customerId: c, input: { type: "text", text: t } });
      assert.equal(res.mode, "llm", "answered by the Claude path, not the fallback");
      assertComplete(orders, res.reply, parseRequest(t, 2).people ?? 1, `${c} "${t}"`);
    }
});
