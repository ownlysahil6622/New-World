// Trust: a veg dish is never drawn with egg, meat or fish; an egg dish never with meat or fish.
// Runs the real art choice (app/chat/art.ts) over every dish in the seed menu.
//   node --test --experimental-strip-types apps/web/test/tiles-art.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFullMenu } from "../../../services/orders/src/menu-gen/load.ts";
import { chooseArt, dietOf, familyFor, proteinsOf, type Diet } from "../app/chat/art.ts";

type SeedDish = { name: string; diet: Diet };
type Seed = { restaurants: Array<{ name: string; cuisines: string[]; dishes: SeedDish[] }> };
// Round 27: the whole menu, restaurants.json plus the generated dishes.
const seed = readFullMenu() as unknown as Seed;
const dishes = seed.restaurants.flatMap((r) => r.dishes.map((d) => ({ ...d, cuisines: r.cuisines, restaurant: r.name })));

test("the seed has the full menu", () => {
  assert.ok(dishes.length >= 2203, `expected at least 2,203 dishes, got ${dishes.length}`);
});

test("no veg dish is drawn with egg, meat or fish; no egg dish with meat or fish", () => {
  const bad: string[] = [];
  for (const d of dishes) {
    const family = familyFor(d.name, d.cuisines);
    // Both ways callers pass it: the diet itself, and the older boolean `veg`.
    const ways: Array<Diet | undefined> = [d.diet, dietOf(d.diet === "veg", undefined)];
    for (const diet of ways) {
      if (diet !== "veg" && diet !== "egg") continue;
      const shown = proteinsOf(chooseArt(family, d.name, diet));
      const banned = diet === "veg" ? shown : shown.filter((p) => p !== "egg");
      if (banned.length) bad.push(`${d.restaurant} / ${d.name} (${diet}): ${banned.join(", ")}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("the reported case: Paneer Bhurji Sandwich has no egg", () => {
  assert.deepEqual(proteinsOf(chooseArt(familyFor("Paneer Bhurji Sandwich"), "Paneer Bhurji Sandwich", "veg")), []);
});

test("a non-veg biryani shows meat, an egg biryani shows egg", () => {
  assert.deepEqual(proteinsOf(chooseArt("biryani", "Hyderabadi Dum Biryani", "non_veg")), ["meat"]);
  assert.deepEqual(proteinsOf(chooseArt("biryani", "Egg Biryani", "egg")), ["egg"]);
});

test("generic ideas never get an empty plate", () => {
  for (const idea of ["Dinner near Koramangala", "Something light under ₹250", "A late-night bite", "Something sweet", "Dessert", "Biryani for one", "Lunch", "Snack", "Breakfast"]) {
    const art = chooseArt(familyFor(idea), idea);
    assert.notEqual((art as { k: string }).k, "cloche", idea);
    assert.deepEqual(proteinsOf(art), [], `${idea} should be diet-neutral`);
  }
  assert.equal(chooseArt(familyFor("Dinner near Koramangala"), "Dinner near Koramangala").k, "spread");
});
