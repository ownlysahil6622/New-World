// Round 22: 8,000 composed dishes (1,000 each of pizza, Chinese, momos, dosa, salad, cakes, ice cream, desserts),
// a `kind` on every dish, variant fields, and seed safety checks that make a bad seed fail to load.
// Run: npm test   (from the repo root). Generator: python3 services/orders/scripts/menu-r22/gen.py
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  DISH_KINDS,
  dishSafetyProblems,
  baseRestaurants,
  loadCatalogue,
  seedCustomers,
  seedRestaurants,
  validateSeed,
} from "../src/index.ts";
import type { SeedDish, SeedRestaurantsFile } from "../src/types.ts";

// Round 27: the round 22 facts are about restaurants.json; the generated 100,000 are checked in menu-gen.test.ts.
const seed = baseRestaurants as SeedRestaurantsFile;
const all = seed.restaurants.flatMap((r) => r.dishes.map((d) => ({ r, d })));
const r22 = all.filter(({ d }) => /^dsh_[a-z0-9]+-r22-/.test(d.id));
const NEW_KITCHENS = 19;

describe("round 22 catalogue", () => {
  test("8,000 new dishes, 19 new kitchens, every menu at most 150 dishes", () => {
    assert.equal(r22.length, 8000);
    assert.equal(seed.restaurants.length, 129 + NEW_KITCHENS);
    for (const r of seed.restaurants) assert.ok(r.dishes.length <= 150, `${r.id}: ${r.dishes.length} dishes`);
  });

  test("1,000 per category, counted by kind", () => {
    const n = (kinds: string[]) => r22.filter(({ d }) => kinds.includes(d.kind!)).length;
    assert.equal(n(["pizza"]), 1000);
    assert.equal(n(["momos"]), 1000);
    assert.equal(n(["dosa"]), 1000);
    assert.equal(n(["salad"]), 1000);
    assert.equal(n(["cake", "pastry", "cheesecake"]), 1000);
    assert.equal(n(["ice_cream", "gelato", "sorbet", "kulfi", "sundae"]), 1000);
    assert.equal(n(["noodles", "fried_rice", "manchurian", "chinese_other", "soup"]), 1000);
    assert.equal(n(["dessert_other", "brownie"]), 1000);
  });

  test("every dish in the seed has a known kind; tricky names are classified right", () => {
    for (const { d } of all) assert.ok(d.kind && DISH_KINDS.includes(d.kind), `${d.id}: kind ${d.kind}`);
    const kindOf = (name: string) => all.find(({ d }) => d.name === name)?.d.kind;
    assert.equal(kindOf("Thai Fish Cakes") === "cake", false);
    assert.equal(kindOf("Buttermilk Pancakes") === "cake", false);
    assert.equal(kindOf("Pizza Burger"), "burger");
    assert.equal(kindOf("Masala Dosa"), "dosa");
  });

  test("variant fields: pizzas have crust and size, momos and dosas a style, cakes a weight", () => {
    for (const { d } of r22) {
      if (d.kind === "pizza") assert.ok(d.crust && d.size, d.id);
      if (d.kind === "momos" || d.kind === "dosa") assert.ok(d.style, d.id);
      if (d.kind === "cake" || d.kind === "cheesecake" || d.kind === "pastry") assert.ok(Number.isInteger(d.weightG) && d.weightG! > 0, d.id);
      if (d.size === "large") assert.ok(d.serves >= 3, `${d.id}: large pizza serves ${d.serves}`);
      if (d.weightG && d.weightG >= 1000) assert.ok(d.serves >= 8, `${d.id}: 1 kg cake serves ${d.serves}`);
    }
  });

  test("light only where it is honest: never cakes, pizzas, cheesecakes or brownies", () => {
    for (const { d } of r22)
      if (d.tags.includes("light")) assert.ok(!["cake", "pastry", "cheesecake", "brownie", "pizza"].includes(d.kind!), d.id);
  });

  test("keto and high_protein salads have no croutons, wonton strips or sweet dressing", () => {
    for (const { d } of r22) {
      if (d.kind !== "salad" || !(d.tags.includes("high_protein") || d.tags.includes("keto"))) continue;
      assert.doesNotMatch(d.description, /croutons|wonton|honey|orange-ginger/i, d.id);
    }
  });

  test("names are unique within each kitchen", () => {
    for (const r of seed.restaurants) {
      const names = r.dishes.map((d) => d.name.toLowerCase());
      assert.equal(new Set(names).size, names.length, r.id);
    }
  });
});

describe("seed safety checks (round 22)", () => {
  const good: SeedDish = structuredClone(r22.find(({ d }) => d.kind === "cake" && d.diet === "veg")!.d);
  const bad: Array<[string, Partial<SeedDish>, RegExp]> = [
    ["an Eggless cake that declares egg", { name: "Eggless Truffle Cake (500 g)", diet: "egg", allergens: ["gluten", "dairy", "egg"] }, /eggless but declares egg/],
    ["a cake without gluten", { kind: "cake", allergens: ["dairy"] }, /cake must declare gluten/],
    ["a momo plate without gluten", { kind: "momos", name: "Veg Steamed Momos (8 pcs)", allergens: ["sesame"] }, /momos must declare gluten/],
    ["an ice cream without dairy", { kind: "ice_cream", name: "Mango Ice Cream (Single Scoop)", allergens: [], tags: ["sweet"] }, /ice_cream must declare dairy/],
    ["a cheese burst pizza without dairy", { kind: "pizza", crust: "cheese_burst", allergens: ["gluten"], tags: [] }, /cheese burst must declare dairy/],
    ["a Jain dish with garlic", { jain: true, description: "Paneer in a garlic and tomato sauce." }, /Jain but the description mentions onion or garlic/],
    ["a chicken dish marked veg", { name: "Chicken Tikka Pizza (Regular, 7 inch)", kind: "pizza", diet: "veg" }, /name says meat or fish/],
    ["an egg dish marked veg", { name: "Egg Masala Dosa", kind: "dosa", diet: "veg" }, /name says egg but diet is veg/],
    ["offer text", { description: "Buy one get one on weekends." }, /offer or discount text/],
    ["percent off", { name: "Truffle Cake 20% off" }, /offer or discount text/],
  ];
  for (const [what, patch, re] of bad) {
    test(`rejects ${what}`, () => {
      assert.ok(dishSafetyProblems({ ...good, ...patch }).some((p) => re.test(p)), `expected ${re}`);
      const f = structuredClone(seed);
      Object.assign(f.restaurants[0]!.dishes[0]!, patch);
      assert.ok(validateSeed(f, seedCustomers).some((p) => re.test(p)));
      assert.throws(() => loadCatalogue(f, seedCustomers));
    });
  }

  test("allowed: eggless with no egg, vegan ice cream without dairy, Jain with 'no onion or garlic', eggplant", () => {
    assert.deepEqual(dishSafetyProblems(good), []);
    assert.deepEqual(dishSafetyProblems({ ...good, kind: "ice_cream", allergens: [], tags: ["sweet", "vegan"] }), []);
    assert.deepEqual(dishSafetyProblems({ ...good, jain: true, description: "Paneer and capsicum. No onion or garlic." }), []);
    assert.deepEqual(dishSafetyProblems({ ...good, name: "Eggplant Parmigiana", kind: "other" }), []);
  });

  test("a review that mentions an offer fails the seed", () => {
    const f = structuredClone(seed);
    f.restaurants[0]!.reviews![0]!.text = "Great at the offer price.";
    assert.ok(validateSeed(f, seedCustomers).some((p) => /review mentions an offer/.test(p)));
  });

  test("the shipped seed passes every safety check", () => {
    assert.deepEqual(all.flatMap(({ d }) => dishSafetyProblems(d)), []);
  });
});
