// Round 27 (Werner): the menu is restaurants.json + generated dishes, and the service holds it compactly.
//   node --test --experimental-strip-types services/orders/test/menu-gen.test.ts
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createOrdersService, createOrdersServiceFrom, baseRestaurants, seedCustomers, seedRestaurants } from "../src/index.ts";
import { composeMenu } from "../src/menu-gen/compose.ts";
import { generateDishes } from "../src/menu-gen/generate.ts";
import { manifestFor, readBaseMenu, readFullMenu, readManifest } from "../src/menu-gen/load.ts";
import { DishMap } from "../src/menu-index.ts";
import { loadCatalogue, validateSeed } from "../src/seed.ts";
import { copyDishes } from "../scripts/menu-gen/synthetic.ts";
import type { MenuSearchQuery, SeedRestaurantsFile } from "../src/types.ts";

describe("generated dishes", () => {
  test("the generator's output matches manifest.json (count, per kitchen, checksum)", () => {
    // Drift means the menu changed without anyone deciding it: rerun scripts/menu-gen/manifest.ts --write on purpose.
    assert.deepEqual(manifestFor(readBaseMenu()), readManifest());
  });

  test("the generator is deterministic and never adds kitchens", () => {
    const base = readBaseMenu();
    const a = generateDishes(base);
    assert.deepEqual(generateDishes(readBaseMenu()), a);
    const kitchens = new Set(base.restaurants.map((r) => r.id));
    for (const id of Object.keys(a)) assert.ok(kitchens.has(id), id);
  });

  test("generated dishes carry no image: a placeholder named after the dish (the app draws colour + icon)", () => {
    const base = readBaseMenu();
    for (const list of Object.values(generateDishes(base)))
      for (const d of list) assert.deepEqual(d.photo, { placeholder: true, alt: d.name }, d.id);
  });

  test("the service, the readers and the manifest see the same menu", () => {
    const full = readFullMenu();
    assert.deepEqual(seedRestaurants, full);
    const m = readManifest();
    const dishes = full.restaurants.reduce((n, r) => n + r.dishes.length, 0);
    const baseDishes = baseRestaurants.restaurants.reduce((n, r) => n + r.dishes.length, 0);
    assert.equal(dishes, baseDishes + m.count);
    assert.equal(full.restaurants.length, baseRestaurants.restaurants.length, "same kitchens");
    assert.deepEqual(createOrdersService().stats(), { restaurants: full.restaurants.length, dishes });
  });
});

describe("composeMenu", () => {
  const base = readBaseMenu();

  test("nothing generated: the base object itself (caches keyed on it still hit)", () => {
    assert.equal(composeMenu(base, {}), base);
    assert.equal(composeMenu(base, { [base.restaurants[0]!.id]: [] }), base);
  });

  test("appends per kitchen, after the kitchen's own dishes; the base is not changed", () => {
    const before = JSON.stringify(base);
    const gen = copyDishes(base, 500);
    const m = composeMenu(base, gen);
    assert.equal(JSON.stringify(base), before);
    assert.equal(m.restaurants.length, base.restaurants.length);
    for (let i = 0; i < base.restaurants.length; i++) {
      const b = base.restaurants[i]!, r = m.restaurants[i]!;
      const extra = gen[b.id] ?? [];
      assert.equal(r.id, b.id);
      assert.equal(r.dishes.length, b.dishes.length + extra.length);
      assert.deepEqual(r.dishes.slice(0, b.dishes.length), b.dishes);
      assert.deepEqual(r.dishes.slice(b.dishes.length), extra);
      if (!extra.length) assert.equal(r, b, "untouched kitchens are shared");
    }
    assert.deepEqual(validateSeed(m, seedCustomers), []);
  });

  test("a kitchen that is not in restaurants.json is refused", () => {
    assert.throws(() => composeMenu(base, { "rst_not-a-kitchen": [base.restaurants[0]!.dishes[0]!] }), /not in restaurants\.json/);
  });
});

describe("trusted seed (the static page's build-validated menu)", () => {
  const T0 = Date.parse("2026-12-23T14:00:00.000Z");
  const QUERIES: Array<Omit<MenuSearchQuery, "customerId">> = [{ text: "paneer" }, { kind: "pizza", limit: 50 }, { courses: ["dessert"], maxPricePaise: 20000 }, {}];

  test("answers exactly as the validated load does", () => {
    const a = createOrdersServiceFrom({ restaurants: structuredClone(seedRestaurants), customers: seedCustomers, now: () => T0 });
    const b = createOrdersServiceFrom({ restaurants: structuredClone(seedRestaurants), customers: seedCustomers, now: () => T0, trustedSeed: true });
    for (const cid of ["cus_demo", "cus_demo2"])
      for (const q of QUERIES) {
        const x = a.searchMenu({ customerId: cid, ...q });
        const y = b.searchMenu({ customerId: cid, ...q });
        assert.deepEqual(y, x);
        assert.equal(y.total, x.total);
        assert.deepEqual(b.countMenu(cid, q), a.countMenu(cid, q));
      }
    assert.deepEqual(b.lookupDish({ customerId: "cus_demo2", name: "masala dosa" }), a.lookupDish({ customerId: "cus_demo2", name: "masala dosa" }));
  });

  test("still refuses what would corrupt the catalogue: duplicate ids, non-whole prices, unknown past-order dishes", () => {
    const dup = structuredClone(seedRestaurants) as SeedRestaurantsFile;
    dup.restaurants[1]!.dishes.push(structuredClone(dup.restaurants[0]!.dishes[0]!));
    assert.throws(() => loadCatalogue(dup, seedCustomers, { trustedSeed: true }), /duplicate/);
    const price = structuredClone(seedRestaurants) as SeedRestaurantsFile;
    price.restaurants[0]!.dishes[0]!.priceRupees = 9.5;
    assert.throws(() => loadCatalogue(price, seedCustomers, { trustedSeed: true }), /priceRupees/);
    const cust = structuredClone(seedCustomers);
    const po = cust.customers.find((c) => c.pastOrders.length)!.pastOrders[0]!;
    po.lines[0]!.dishId = "dsh_nope";
    assert.throws(() => loadCatalogue(structuredClone(seedRestaurants), cust, { trustedSeed: true }), /dsh_nope/);
  });

  test("full validation still runs everywhere else (a bad dish fails a normal load)", () => {
    const bad = structuredClone(seedRestaurants) as SeedRestaurantsFile;
    bad.restaurants[0]!.dishes[0]!.diet = "vegetarian" as never;
    assert.throws(() => createOrdersServiceFrom({ restaurants: bad, customers: seedCustomers }), /bad diet/);
  });
});

describe("one copy of each dish", () => {
  test("the catalogue's dish map is a view over the index, in menu order", () => {
    const cat = loadCatalogue(seedRestaurants, seedCustomers);
    assert.ok(cat.dishes instanceof DishMap);
    const ids = seedRestaurants.restaurants.flatMap((r) => r.dishes.map((d) => d.id));
    assert.equal(cat.dishes.size, ids.length);
    assert.deepEqual([...cat.dishes.keys()], ids);
    assert.equal(cat.dishes.get(ids[5]!), cat.index.dishes[5]);
    assert.equal(cat.dishes.get("dsh_nope"), undefined);
    assert.equal([...cat.dishes.values()].length, ids.length);
  });

  test("dishes are frozen and share the seed's arrays (no second copy of the menu)", () => {
    const seed = structuredClone(seedRestaurants) as SeedRestaurantsFile;
    const cat = loadCatalogue(seed, seedCustomers);
    const s0 = seed.restaurants[0]!.dishes[0]!;
    const d0 = cat.dishes.get(s0.id)!;
    assert.ok(Object.isFrozen(d0) && Object.isFrozen(d0.tags) && Object.isFrozen(d0.allergens));
    assert.equal(d0.tags, s0.tags);
    assert.equal(d0.pricePaise, s0.priceRupees * 100);
    assert.equal("priceRupees" in d0, false);
  });
});
