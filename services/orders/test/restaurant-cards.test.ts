// Round 20: restaurant cards ("nearest burger place", "a proper burger place", "show me Smash & Bun").
// Diet and allergens are filtered exactly as dish search does; distance and ETA are the service's own.
// Run: npm test   (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  OrdersError,
  createOrdersService,
  dietAllows,
  distanceKm,
  isOpenAt,
  seedCustomers,
  seedRestaurants,
  type OrdersErrorCode,
  type SeedRestaurantsFile,
} from "../src/index.ts";

const seed = seedRestaurants;
const T0 = Date.parse("2026-12-23T13:00:00.000Z"); // 18:30 IST
const ME = "cus_demo"; // veg, no peanuts
const TULSI = "rst_tulsi-tiffin-room";

function throwsCode(fn: () => unknown, code: OrdersErrorCode) {
  assert.throws(fn, (e: unknown) => e instanceof OrdersError && e.code === code);
}

function setup() {
  const svc = createOrdersService({ now: () => T0, trackingSpeed: 10 });
  return { svc };
}

// ---------------------------------------------------------------------------
describe("listRestaurantCards", () => {
  const { svc } = setup();

  /** Independent re-statement of the dish-search rules for a customer without Jain/vegan flags. */
  function canEat(customerId: string, d: SeedRestaurantsFile["restaurants"][number]["dishes"][number]) {
    const tp = seedCustomers.customers.find((c) => c.id === customerId)!.tasteProfile;
    return d.available && dietAllows(tp.diet, d.diet) && !d.allergens.some((a) => tp.allergens.includes(a));
  }
  function expectedBurgerPlaces(customerId: string) {
    const home = seedCustomers.customers.find((c) => c.id === customerId)!.address.location;
    return seed.restaurants
      .filter((r) => distanceKm(r.location, home) <= 10 && isOpenAt(r.openHours, T0))
      .filter((r) => r.dishes.some((d) => canEat(customerId, d) && (/\bburgers?\b/i.test(d.name) || d.tags.includes("burger"))))
      .map((r) => r.id)
      .sort();
  }

  test("burger places for a veg, no-peanut customer: exactly the places with a burger they can eat", () => {
    const cards = svc.listRestaurantCards(ME, { dishForm: "burger", limit: 20 });
    const want = expectedBurgerPlaces(ME);
    assert.ok(want.length >= 5);
    if (want.length <= 20) assert.deepEqual(cards.map((c) => c.restaurantId).sort(), want);
    else for (const c of cards) assert.ok(want.includes(c.restaurantId), c.restaurantId);
    for (const c of cards) {
      assert.ok(c.topDishes.length >= 1 && c.topDishes.length <= 3, c.name);
      for (const t of c.topDishes) {
        const d = svc.getDish(t.dishId)!;
        assert.equal(d.restaurantId, c.restaurantId);
        assert.equal(d.diet, "veg", `${t.name} at ${c.name}`);
        assert.ok(!d.allergens.includes("peanut"), t.name);
        assert.equal(t.priceRupees * 100, d.pricePaise);
      }
      assert.ok(/burger/i.test(c.topDishes[0]!.name), `${c.name}: lead dish ${c.topDishes[0]!.name} is a burger`);
    }
  });

  test("a non-veg customer sees non-veg burgers too; the veg customer never does", () => {
    const veg = svc.listRestaurantCards(ME, { dishForm: "burgers", limit: 20 });
    const nonVeg = svc.listRestaurantCards("cus_demo2", { dishForm: "burger", limit: 20 });
    const wantNonVeg = expectedBurgerPlaces("cus_demo2");
    for (const c of nonVeg) assert.ok(wantNonVeg.includes(c.restaurantId), c.restaurantId);
    assert.equal(nonVeg.length, Math.min(20, wantNonVeg.length));
    assert.ok(nonVeg.flatMap((c) => c.topDishes).some((t) => svc.getDish(t.dishId)!.diet === "non_veg"));
    assert.ok(veg.flatMap((c) => c.topDishes).every((t) => svc.getDish(t.dishId)!.diet === "veg"));
    // The query can tighten, never loosen.
    const tightened = svc.listRestaurantCards("cus_demo2", { dishForm: "burger", diet: "veg", limit: 20 });
    assert.ok(tightened.flatMap((c) => c.topDishes).every((t) => svc.getDish(t.dishId)!.diet === "veg"));
    const loosened = svc.listRestaurantCards(ME, { dishForm: "burger", diet: "non_veg", limit: 20 });
    assert.ok(loosened.flatMap((c) => c.topDishes).every((t) => svc.getDish(t.dishId)!.diet === "veg"));
    const noDairy = svc.listRestaurantCards(ME, { dishForm: "burger", excludeAllergens: ["dairy"], limit: 20 });
    assert.ok(noDairy.flatMap((c) => c.topDishes).every((t) => !svc.getDish(t.dishId)!.allergens.includes("dairy")));
  });

  test("sorts: nearest (default), rating, fastest; limit; distance and ETA are the service's own", () => {
    const near = svc.listRestaurantCards(ME, { dishForm: "burger", limit: 20 });
    for (let i = 1; i < near.length; i++) assert.ok(near[i - 1]!.distanceKm <= near[i]!.distanceKm);
    const rated = svc.listRestaurantCards(ME, { dishForm: "burger", sort: "rating", limit: 20 });
    for (let i = 1; i < rated.length; i++) assert.ok((rated[i - 1]!.rating ?? 0) >= (rated[i]!.rating ?? 0));
    const fast = svc.listRestaurantCards(ME, { dishForm: "burger", sort: "fastest", limit: 20 });
    for (let i = 1; i < fast.length; i++) assert.ok(fast[i - 1]!.eta.minMinutes <= fast[i]!.eta.minMinutes);
    assert.equal(svc.listRestaurantCards(ME, { dishForm: "burger" }).length, Math.min(5, near.length));
    assert.equal(svc.listRestaurantCards(ME, { dishForm: "burger", limit: 2 }).length, 2);
    // A card's ETA matches the quote for that kitchen.
    const tulsi = svc.listRestaurantCards(ME, { keywords: ["idli"], limit: 20 }).find((c) => c.restaurantId === TULSI)!;
    assert.deepEqual(tulsi.eta, svc.quote(svc.buildCart(ME, TULSI, [{ dishId: "dsh_tt-idli-vada", qty: 1 }]).id).eta);
    assert.ok(!("offer" in tulsi), "no offers (Sahil, round 20)");
  });

  test("price bounds, name and keywords", () => {
    const cheap = svc.listRestaurantCards(ME, { dishForm: "burger", maxPricePaise: 15000, limit: 20 });
    assert.ok(cheap.flatMap((c) => c.topDishes).every((t) => t.priceRupees <= 150));
    const dear = svc.listRestaurantCards(ME, { dishForm: "burger", minPricePaise: 25000, limit: 20 });
    assert.ok(dear.flatMap((c) => c.topDishes).every((t) => t.priceRupees >= 250));
    // By name ("show me Smash & Bun"), typo-tolerant; combined with a dish form.
    assert.deepEqual(svc.listRestaurantCards(ME, { name: "smash and bun" }).map((c) => c.restaurantId), ["rst_smash-and-bun"]);
    assert.deepEqual(svc.listRestaurantCards(ME, { name: "Smash & Bun", dishForm: "burger" }).map((c) => c.restaurantId), ["rst_smash-and-bun"]);
    assert.deepEqual(svc.listRestaurantCards(ME, { name: "smassh bun" }).map((c) => c.restaurantId), ["rst_smash-and-bun"]);
    const kw = svc.listRestaurantCards(ME, { keywords: ["idli"], limit: 20 });
    assert.ok(kw.length >= 3);
    for (const c of kw) {
      const d = svc.getDish(c.topDishes[0]!.dishId)!;
      assert.match(`${d.name} ${d.tags.join(" ")} ${d.description}`, /idli/i, `${c.name}: ${d.name}`);
    }
    assert.deepEqual(svc.listRestaurantCards(ME, { dishForm: "zzzqqq" }), []);
  });

  test("errors: unknown customer, bad sort", () => {
    throwsCode(() => svc.listRestaurantCards("cus_nobody", {}), "not_found");
    throwsCode(() => svc.listRestaurantCards(ME, { sort: "cheapest" as "nearest" }), "bad_request");
  });
});
