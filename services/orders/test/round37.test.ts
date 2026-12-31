// Round 37 (Werner, decision 0033): menuVersion, one ETA for search and quote, spice and meal helpers, data checks.
// Run: node --test --experimental-strip-types services/orders/test/round37.test.ts
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createOrdersServiceFrom, seedCustomers } from "../src/core.ts";
import { readBaseMenu, readFullMenu } from "../src/menu-gen/load.ts";
import { SPICY_MIN, isSpicy, kindMealFit, mealFit, menuVersion } from "../src/genie.ts";
import { computeEta, distanceKm, etaFor, etaWithin } from "../src/pricing.ts";
import { DISH_KINDS } from "../src/seed.ts";
import type { MealSlot, SeedRestaurantsFile } from "../src/types.ts";

const base = readBaseMenu();
const full = readFullMenu();
// 2026-12-30 13:00 IST: lunch time, most kitchens open.
const NOON = Date.parse("2026-12-30T07:30:00.000Z");

describe("menuVersion", () => {
  test("stable, short, order-independent, and the service agrees with the seed file", () => {
    const v = menuVersion(base);
    assert.match(v, /^[0-9a-f]{12}$/);
    assert.equal(menuVersion(readBaseMenu()), v, "same menu read twice, same version");
    const reversed: SeedRestaurantsFile = { ...base, restaurants: [...base.restaurants].reverse().map((r) => ({ ...r, dishes: [...r.dishes].reverse() })) };
    assert.equal(menuVersion(reversed), v, "order of dishes does not matter");
    const svc = createOrdersServiceFrom({ restaurants: base, customers: seedCustomers, now: () => NOON, trustedSeed: true });
    assert.equal(svc.menuVersion(), v);
  });

  test("changes with the menu: full vs base, a price, a rating, a kind", () => {
    const v = menuVersion(base);
    assert.notEqual(menuVersion(full), v);
    const tweak = (f: (d: SeedRestaurantsFile["restaurants"][number]["dishes"][number]) => void): string => {
      const m = readBaseMenu();
      f(m.restaurants[0]!.dishes[0]!);
      return menuVersion(m);
    };
    assert.notEqual(tweak((d) => (d.priceRupees += 1)), v);
    assert.notEqual(tweak((d) => (d.rating = d.rating === 4.5 ? 4.4 : 4.5)), v);
    assert.notEqual(tweak((d) => (d.kind = d.kind === "pizza" ? "burger" : "pizza")), v);
  });

  test("extendMenu changes the service's version to the full menu's", () => {
    const svc = createOrdersServiceFrom({ restaurants: base, customers: seedCustomers, now: () => NOON, trustedSeed: true });
    svc.extendMenu(full);
    assert.equal(svc.menuVersion(), menuVersion(full));
  });
});

describe("one ETA: etaFor", () => {
  const svc = createOrdersServiceFrom({ restaurants: base, customers: seedCustomers, now: () => NOON, trustedSeed: true });
  const cus = seedCustomers.customers.find((c) => c.id === "cus_demo")!;

  test("same as computeEta, by point or by km, and ignores the clock", () => {
    for (const r of base.restaurants) {
      const km = distanceKm(r.location, cus.address.location);
      const want = computeEta(r.prepTimeMinutes, km);
      assert.deepEqual(etaFor(r, cus.address.location), want);
      assert.deepEqual(etaFor(r, km), want);
      assert.deepEqual(etaFor(r, km, NOON + 6 * 3600_000), want);
    }
    assert.equal(etaWithin({ minMinutes: 20, maxMinutes: 30 }, 30), true);
    assert.equal(etaWithin({ minMinutes: 21, maxMinutes: 31 }, 30), false);
  });

  test("a restaurant card's ETA and the quote's ETA for the same kitchen are equal", () => {
    const cards = svc.listRestaurantCards(cus.id, { limit: 20 });
    assert.ok(cards.length > 5);
    let quoted = 0;
    for (const card of cards) {
      const r = base.restaurants.find((x) => x.id === card.restaurantId)!;
      assert.deepEqual(card.eta, etaFor(r, card.distanceKm, NOON));
      const dish = card.topDishes[0];
      if (!dish || quoted >= 5) continue;
      const cart = svc.buildCart(cus.id, card.restaurantId, [{ dishId: dish.dishId, qty: 1 }]);
      const q = svc.quote(cart.id);
      assert.deepEqual(q.eta, card.eta, `${card.name}: card ${JSON.stringify(card.eta)} vs quote ${JSON.stringify(q.eta)}`);
      quoted++;
    }
    assert.ok(quoted > 0);
  });

  test("a search hit's distance gives the same ETA as the quote", () => {
    const hits = svc.searchMenu({ customerId: cus.id, text: "dosa", limit: 10 });
    for (const h of hits.slice(0, 3)) {
      const r = base.restaurants.find((x) => x.id === h.restaurant.id)!;
      const q = svc.quote(svc.buildCart(cus.id, r.id, [{ dishId: h.dish.id, qty: 1 }]).id);
      assert.deepEqual(etaFor(r, h.distanceKm, NOON), q.eta);
    }
  });
});

describe("spice and meal helpers", () => {
  test("isSpicy is spiceLevel 3+", () => {
    assert.equal(SPICY_MIN, 3);
    assert.equal(isSpicy({ spiceLevel: 3 }), true);
    assert.equal(isSpicy({ spiceLevel: 2 }), false);
  });

  test("mealFit: no sides, breads, drinks or sweets for lunch or dinner", () => {
    for (const meal of ["lunch", "dinner", "breakfast"] as MealSlot[]) {
      assert.equal(mealFit({ kind: "other", course: "side", tags: ["dinner"] }, meal), 0);
      assert.equal(mealFit({ kind: "bread", course: "bread", tags: [] }, meal), 0);
      assert.equal(mealFit({ kind: "ice_cream", course: "dessert", tags: [] }, meal), 0);
      assert.equal(mealFit({ kind: "drink", course: "drink", tags: [] }, meal), 0);
    }
    assert.equal(mealFit({ kind: "thali", course: "combo", tags: [] }, "lunch"), 2);
    assert.equal(mealFit({ kind: "biryani", course: "rice", tags: [] }, "dinner"), 2);
    assert.equal(mealFit({ kind: "dosa", course: "main", tags: ["breakfast"] }, "breakfast"), 2);
    assert.equal(mealFit({ kind: "kebab", course: "starter", tags: ["dinner"] }, "dinner"), 1, "a starter is never a whole dinner");
    assert.equal(mealFit({ kind: "chaat", course: "starter", tags: [] }, "snack"), 2);
  });

  test("every kind has a decided fit for every meal (no undefined)", () => {
    for (const k of DISH_KINDS) for (const m of ["breakfast", "lunch", "snack", "dinner"] as MealSlot[]) assert.ok([0, 1, 2].includes(kindMealFit(k, m)));
  });

  test("the full menu offers 6+ kinds that suit lunch and dinner, and plenty of veg spicy dishes rated 4+", () => {
    const dishes = full.restaurants.flatMap((r) => r.dishes);
    for (const meal of ["lunch", "dinner"] as MealSlot[]) {
      const fits = dishes.filter((d) => mealFit(d, meal) >= 1);
      const kinds = new Set(fits.map((d) => d.kind));
      assert.ok(kinds.size >= 12, `${meal}: ${kinds.size} kinds`);
      assert.ok(!kinds.has("ice_cream") && !kinds.has("drink") && !kinds.has("cake"), `${meal}: no sweets or drinks`);
      assert.ok(!fits.some((d) => ["side", "bread", "drink", "dessert"].includes(d.course)), `${meal}: no sides or breads`);
    }
    assert.ok(dishes.filter((d) => isSpicy(d) && d.diet === "veg" && (d.rating ?? 0) >= 4).length > 1000);
  });
});

describe("data checks: base and full menu", () => {
  for (const [label, m] of [["base", base], ["full", full]] as const) {
    test(`${label}: every dish has price, rating, ratingCount, ordersThisWeek, spice, diet, kind, course, tags`, () => {
      const gaps: string[] = [];
      for (const r of m.restaurants) {
        assert.ok(typeof r.prepTimeMinutes === "number" && r.openHours && r.location, `${r.id}: kitchen ETA/hours fields`);
        for (const d of r.dishes) {
          for (const f of ["priceRupees", "rating", "ratingCount", "ordersThisWeek", "spiceLevel", "diet", "kind", "course"] as const)
            if (d[f] === undefined || d[f] === null) gaps.push(`${d.id}.${f}`);
          if (!Array.isArray(d.tags)) gaps.push(`${d.id}.tags`);
          if (!Number.isInteger(d.priceRupees) || d.priceRupees <= 0) gaps.push(`${d.id}.priceRupees=${d.priceRupees}`);
          if (![0, 1, 2, 3, 4].includes(d.spiceLevel)) gaps.push(`${d.id}.spiceLevel=${d.spiceLevel}`);
        }
      }
      assert.deepEqual(gaps.slice(0, 20), []);
    });
  }
});
