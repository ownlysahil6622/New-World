// Round 27 (first reply speed): the page starts on the base menu and adds the 100k generated dishes later,
// in one step, between turns (apps/web/lib/browser/backend.ts). These tests hold that swap to the same
// answers as a service built on the whole menu, with every customer, cart and kitchen state kept.
//   node --test --experimental-strip-types services/orders/test/extend-menu.test.ts
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createOrdersServiceFrom, seedCustomers } from "../src/index.ts";
import { OrdersError } from "../src/errors.ts";
import { composeMenu } from "../src/menu-gen/compose.ts";
import { generateDishes } from "../src/menu-gen/generate.ts";
import { readBaseMenu } from "../src/menu-gen/load.ts";
import { buildMenuIndex, buildMenuIndexSteps, drain } from "../src/menu-index.ts";
import { loadCatalogue, prepareCatalogue } from "../src/seed.ts";
import type { MenuSearchQuery, SeedRestaurantsFile } from "../src/types.ts";

const T0 = Date.parse("2026-12-23T14:00:00.000Z");
const base = readBaseMenu();
const whole = composeMenu(base, generateDishes(base));
const QUERIES: Array<Omit<MenuSearchQuery, "customerId">> = [
  { text: "butter chicken" }, { text: "paneer", limit: 50 }, { kind: "pizza", limit: 50 }, { courses: ["dessert"], maxPricePaise: 20000 }, {},
];

describe("extendMenu: base first, the generated dishes added in one step", () => {
  test("the stepped index build is the same index (yields change only timing)", () => {
    const small = loadCatalogue(base, seedCustomers, { trustedSeed: true });
    const rs = new Map(base.restaurants.map((r) => [r.id, r]));
    const a = buildMenuIndex(small.index.dishes, rs);
    const g = buildMenuIndexSteps(small.index.dishes, rs);
    let yields = 0;
    for (let r = g.next(); !r.done; r = g.next()) yields++;
    assert.ok(yields > 10, `only ${yields} yields`);
    const b = drain(buildMenuIndexSteps(small.index.dishes, rs));
    for (const w of ["paneer", "butter", "chicken", "dosa"]) {
      assert.deepEqual([...b.postings(b.wordId(w))], [...a.postings(a.wordId(w))]);
      assert.deepEqual([...b.namePostings(b.wordId(w))], [...a.namePostings(a.wordId(w))]);
    }
    assert.deepEqual([...b.byKind.keys()], [...a.byKind.keys()]);
    assert.deepEqual(b.wordText, a.wordText);
  });

  test("after extendMenu the service answers exactly as one built on the whole menu", () => {
    const full = createOrdersServiceFrom({ restaurants: whole, customers: seedCustomers, now: () => T0, trustedSeed: true });
    const grown = createOrdersServiceFrom({ restaurants: base, customers: seedCustomers, now: () => T0, trustedSeed: true });
    assert.equal(grown.stats().dishes, base.restaurants.reduce((n, r) => n + r.dishes.length, 0));
    const scope = grown.menuScope();
    // Before: the base only. A generated dish is not there yet.
    assert.equal(grown.searchMenu({ customerId: "cus_demo", text: "butter chicken", limit: 500 }).some((h) => h.dish.id.includes("-r27-")), false);
    drain(prepareCatalogue(whole, seedCustomers, { trustedSeed: true })); // what the page does in idle slices
    grown.extendMenu(whole);
    assert.notEqual(grown.menuScope(), scope, "per-menu caches start over");
    assert.equal(grown.stats().dishes, full.stats().dishes);
    for (const cid of ["cus_demo", "cus_demo2"])
      for (const q of QUERIES) {
        assert.deepEqual(grown.searchMenu({ customerId: cid, ...q }), full.searchMenu({ customerId: cid, ...q }));
        assert.deepEqual(grown.countMenu(cid, q), full.countMenu(cid, q));
      }
    assert.deepEqual(grown.lookupDish({ customerId: "cus_demo2", name: "masala dosa" }), full.lookupDish({ customerId: "cus_demo2", name: "masala dosa" }));
    // reset() keeps the bigger menu.
    grown.reset();
    assert.equal(grown.stats().dishes, full.stats().dishes);
  });

  test("customers, carts and closed kitchens made before the swap are kept", () => {
    const svc = createOrdersServiceFrom({ restaurants: base, customers: seedCustomers, now: () => T0, trustedSeed: true });
    const c = svc.createCustomer({ name: "Test", area: "Koramangala", diet: "veg", allergens: ["peanut"], spiceLevel: 2 });
    const hit = svc.searchMenu({ customerId: c.id, text: "dosa", limit: 1 })[0]!;
    const cart = svc.buildCart(c.id, hit.restaurant.id, [{ dishId: hit.dish.id, qty: 1 }]);
    const closed = base.restaurants.find((r) => r.id !== hit.restaurant.id)!.id;
    svc.setKitchenClosed(closed, true);
    const before = svc.quote(cart.id);
    const hours = JSON.stringify(svc.getRestaurant(closed)?.restaurant);
    svc.extendMenu(whole);
    assert.equal(svc.getCustomer(c.id)?.name, "Test");
    assert.deepEqual(svc.quote(cart.id).lines, before.lines);
    assert.equal(JSON.stringify(svc.getRestaurant(closed)?.restaurant), hours, "a closed kitchen stays closed");
  });

  test("a menu that is not a superset is refused and changes nothing", () => {
    const svc = createOrdersServiceFrom({ restaurants: base, customers: seedCustomers, now: () => T0, trustedSeed: true });
    const n = svc.stats().dishes;
    const lost = structuredClone(whole) as SeedRestaurantsFile;
    const ordered = new Set(seedCustomers.customers.flatMap((c) => c.pastOrders.flatMap((o) => o.lines.map((l) => l.dishId))));
    const k = lost.restaurants.find((r) => r.dishes.some((d) => !ordered.has(d.id)))!;
    k.dishes.splice(k.dishes.findIndex((d) => !ordered.has(d.id)), 1);
    assert.throws(() => svc.extendMenu(lost), (e: unknown) => e instanceof OrdersError && /missing or changed/.test(e.message));
    const repriced = structuredClone(whole) as SeedRestaurantsFile;
    repriced.restaurants[0]!.dishes[0]!.priceRupees += 10;
    assert.throws(() => svc.extendMenu(repriced), /missing or changed/);
    const fewer = { ...whole, restaurants: whole.restaurants.slice(1) };
    assert.throws(() => svc.extendMenu(fewer), /same kitchens/);
    assert.equal(svc.stats().dishes, n);
  });

  test("a cart holding a dish the page has not added yet quotes as unavailable, never a crash", () => {
    const big = createOrdersServiceFrom({ restaurants: whole, customers: seedCustomers, now: () => T0, trustedSeed: true });
    const c = big.createCustomer({ name: "Saved", area: "Koramangala", diet: "non_veg", allergens: [], spiceLevel: 2 });
    const gen = big.searchMenu({ customerId: c.id, text: "biryani", limit: 500 }).find((h) => h.dish.id.includes("-r27-"))!;
    const cart = big.buildCart(c.id, gen.restaurant.id, [{ dishId: gen.dish.id, qty: 1 }]);
    const small = createOrdersServiceFrom({ restaurants: base, customers: seedCustomers, now: () => T0, trustedSeed: true });
    small.importState(big.exportState());
    assert.throws(() => small.quote(cart.id), (e: unknown) => e instanceof OrdersError && e.code === "dish_unavailable");
    small.extendMenu(whole);
    assert.equal(small.quote(cart.id).lines[0]!.dishId, gen.dish.id);
  });
});
