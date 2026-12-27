// Round 20 (research 0009): colour tiles instead of placeholder photos, restaurant cards, category chips.
//   node --test --experimental-strip-types apps/web/test/round20.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFullMenu } from "../../../services/orders/src/menu-gen/load.ts";
import { categoryOf, contrast, hashId, TILE_INK, TILE_PALETTE, tileIcon, tileShade } from "../app/chat/swatch.ts";
import { distance, restaurantView } from "../app/chat/rcard.ts";

type Seed = { restaurants: Array<{ dishes: Array<{ id: string; name: string }> }> };
// Round 27: the whole menu, restaurants.json plus the generated dishes.
const seed = readFullMenu() as unknown as Seed;
const dishes = seed.restaurants.flatMap((r) => r.dishes);

test("tile shade is deterministic per dish id and always from the palette", () => {
  for (const d of dishes.slice(0, 300)) {
    const a = tileShade(d.id);
    assert.equal(a, tileShade(d.id), d.id);
    assert.ok((TILE_PALETTE as readonly string[]).includes(a), a);
  }
  assert.equal(hashId("d_123"), hashId("d_123"));
  assert.equal(tileShade("d_kanda_bhaji_burger"), tileShade("d_kanda_bhaji_burger"));
});

test("tile shades spread over the menu: every shade is used, none takes more than a fifth", () => {
  const n = new Map<string, number>();
  for (const d of dishes) n.set(tileShade(d.id), (n.get(tileShade(d.id)) ?? 0) + 1);
  assert.equal(n.size, TILE_PALETTE.length);
  for (const [shade, k] of n) assert.ok(k / dishes.length < 0.2, `${shade}: ${k} of ${dishes.length}`);
});

test("the icon ink passes 4.5:1 on every tile shade", () => {
  for (const c of TILE_PALETTE) assert.ok(contrast(TILE_INK, c) >= 4.5, `${c}: ${contrast(TILE_INK, c).toFixed(2)}`);
});

test("icons follow the dish's form", () => {
  assert.equal(tileIcon("Kanda Bhaji Burger"), "burger");
  assert.equal(tileIcon("Hyderabadi Chicken Dum Biryani"), "bowl");
  assert.equal(tileIcon("Margherita Pizza"), "pizza");
  assert.equal(tileIcon("Paneer Tikka Kathi Roll"), "roll");
  assert.equal(tileIcon("Chicken Shawarma"), "roll");
  assert.equal(tileIcon("Veg Hakka Noodles"), "noodles");
  assert.equal(tileIcon("Gulab Jamun"), "dessert");
  assert.equal(tileIcon("Rice Kheer"), "dessert");
  assert.equal(tileIcon("Mango Lassi"), "drink");
  assert.equal(tileIcon("Masala Chai"), "drink");
  assert.equal(tileIcon("Masala Dosa"), "plate");
  assert.equal(tileIcon("Burgers"), "burger");
});

test("category labels split into name and count", () => {
  assert.deepEqual(categoryOf("Burgers · 90"), { name: "Burgers", count: 90 });
  assert.deepEqual(categoryOf("Rolls · 1,204"), { name: "Rolls", count: 1204 });
  assert.deepEqual(categoryOf("Biryani"), { name: "Biryani" });
});

test("a restaurant card reads name, cuisines, rating · distance · time, and up to 3 dishes with menu price", () => {
  const v = restaurantView({
    restaurantId: "r_1",
    name: "Smash & Bun",
    cuisines: ["burgers", "american", "fast_food", "shakes"],
    distanceKm: 1.84,
    eta: { minMinutes: 22, maxMinutes: 30 },
    rating: 4.34,
    ratingCount: 1240,
    topDishes: [
      { dishId: "d1", name: "Classic Smash Burger", priceRupees: 249, rating: 4.5 },
      { dishId: "d2", name: "Paneer Burger", priceRupees: 199 },
      { dishId: "d3", name: "Chicken Burger", priceRupees: 1299 },
      { dishId: "d4", name: "Fries", priceRupees: 99 },
    ],
  });
  assert.equal(v.name, "Smash & Bun");
  assert.equal(v.cuisines, "Burgers, American, Fast food");
  assert.equal(v.facts, "★ 4.3 (1.2k) · 1.8 km · 22–30 min");
  assert.deepEqual(
    v.dishes.map((d) => [d.name, d.price, d.rating]),
    [
      ["Classic Smash Burger", "₹249", "★ 4.5"],
      ["Paneer Burger", "₹199", undefined],
      ["Chicken Burger", "₹1,299", undefined],
    ],
  );
  assert.match(v.label, /^Restaurant: Smash & Bun/);
});

test("a restaurant without a rating leaves it out; short distances read in metres", () => {
  const v = restaurantView({ restaurantId: "r_2", name: "Tiny Grill", cuisines: [], distanceKm: 0.42, eta: { minMinutes: 15, maxMinutes: 20 }, topDishes: [] });
  assert.equal(v.facts, "400 m · 15–20 min");
  assert.equal(distance(0.04), "100 m");
  assert.deepEqual(v.dishes, []);
});

// ---------- Round 20 live test: talking while the bill is open ----------
import { payIntent } from "../app/chat/act.ts";
import { parseChatInput } from "../lib/server/chat-input.ts";

test("pay words while the bill is open: every way Sahil said it, plus the usual ones", () => {
  for (const t of ["Okay, let's pay", "Okay, let’s pay.", "No, let's pay", "okay lets pay", "pay", "pay now", "Let's pay.", "proceed", "Proceed to payment", "checkout", "check out", "pay with UPI", "I want to pay", "yes, pay", "go ahead and pay", "ok so let's pay now please", "take me to payment", "pay karo"]) {
    assert.deepEqual(payIntent(t), {}, t);
  }
  assert.deepEqual(payIntent("pay with app A"), { app: "A" });
  assert.deepEqual(payIntent("okay, let's pay with app b"), { app: "B" });
  assert.deepEqual(payIntent("use C please"), { app: "C" });
});

test("not pay words: questions and changes go to the agent with the bill as context", () => {
  for (const t of ["is it spicy?", "change to 2", "make it 2", "no", "okay", "how much is delivery?", "should I pay now?", "pay later", "what do I pay for packing?", "can I pay by card?", "no, not yet"]) {
    assert.equal(payIntent(t), null, t);
  }
});

test("a text turn carries the open bill; a malformed bill is dropped, never an error", () => {
  const ok = parseChatInput({ type: "text", text: "is it spicy?", bill: { open: true, orderId: "ord_1", optionId: "opt_9", totalPaise: 16700 } });
  assert.deepEqual(ok, { type: "text", text: "is it spicy?", bill: { open: true, orderId: "ord_1", optionId: "opt_9", totalPaise: 16700 } });
  assert.deepEqual(parseChatInput({ type: "text", text: "hi", bill: { open: "yes", orderId: 4 } }), { type: "text", text: "hi" });
  assert.deepEqual(parseChatInput({ type: "text", text: "hi" }), { type: "text", text: "hi" });
});
