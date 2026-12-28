// Order service unit tests. Run: npm test   (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  ALLERGENS,
  baseRestaurants,
  OrdersError,
  SeedValidationError,
  computeBill,
  computeEta,
  createOrdersService,
  deliveryFeePaise,
  distanceKm,
  loadCatalogue,
  seedCustomers,
  seedRestaurants,
  toApiError,
  validateSeed,
  type Allergen,
  type Bill,
  type Course,
  type Diet,
  type OrdersErrorCode,
  type SeedCustomersFile,
  type SeedRestaurantsFile,
} from "../src/index.ts";

const T0 = Date.parse("2026-12-23T13:00:00.000Z"); // 18:30 IST
const MIN = 60_000;

function setup(opts: { trackingSpeed?: number } = {}) {
  const clock = { t: T0 };
  const svc = createOrdersService({ now: () => clock.t, trackingSpeed: opts.trackingSpeed ?? 10 });
  return { svc, clock };
}

function throwsCode(fn: () => unknown, code: OrdersErrorCode) {
  assert.throws(fn, (e: unknown) => e instanceof OrdersError && e.code === code);
}

function assertBillInvariant(b: Bill) {
  for (const v of [b.itemTotalPaise, b.deliveryFeePaise, b.packagingFeePaise, b.platformFeePaise, b.taxesPaise, b.grandTotalPaise])
    assert.ok(Number.isInteger(v) && v >= 0, `not integer paise: ${v}`);
  assert.equal(b.taxesPaise, b.taxLines.reduce((s, t) => s + t.amountPaise, 0));
  assert.equal(b.grandTotalPaise, b.itemTotalPaise + b.deliveryFeePaise + b.packagingFeePaise + b.platformFeePaise + b.taxesPaise);
  assert.equal(b.platformFeePaise, 0);
  // Customers only ever see whole rupees.
  for (const v of [b.itemTotalPaise, b.deliveryFeePaise, b.packagingFeePaise, b.taxesPaise, b.grandTotalPaise, ...b.taxLines.map((t) => t.amountPaise)])
    assert.equal(v % 100, 0, `not whole rupees: ${v} paise`);
}

const allSeedDishes = baseRestaurants.restaurants.flatMap((r) => r.dishes.map((d) => ({ ...d, restaurantId: r.id })));
const COURSES: Course[] = ["starter", "main", "bread", "rice", "side", "dessert", "drink", "combo"];
const TEXTS = [undefined, "biryani", "chicken", "paneer", "dosa", "dinner", "sweet", "noodles", "prawn", "fish", "nut", "peanut", "egg", "jain", "comfort"];

// ---------------------------------------------------------------------------
describe("seed", () => {
  test("the bundled seed is valid", () => {
    assert.deepEqual(validateSeed(seedRestaurants, seedCustomers), []);
    const { svc } = setup();
    assert.deepEqual(svc.stats(), { restaurants: 148, dishes: 112380 }); // round 27: 12,203 + 100,000 generated; round 30: + 177 breakfast dishes
    assert.ok(svc.getCustomer("cus_demo"), "default UI customer exists");
    assert.ok(svc.getCustomer("cus_demo2"));
  });

  test("seed is in paise after load, never floats", () => {
    const cat = loadCatalogue(seedRestaurants, seedCustomers);
    for (const d of cat.dishes.values()) {
      assert.ok(Number.isInteger(d.pricePaise) && d.pricePaise > 0 && d.pricePaise % 100 === 0, d.id);
      assert.equal(typeof d.jain, "boolean");
    }
  });

  test("validation catches duplicate ids, unknown history dishes, bad prices and a missing default customer", () => {
    const rf = structuredClone(seedRestaurants) as SeedRestaurantsFile;
    const cf = structuredClone(seedCustomers) as SeedCustomersFile;
    const r0 = rf.restaurants[0]!;
    r0.dishes[1]!.id = r0.dishes[0]!.id; // duplicate dish id
    r0.dishes[2]!.priceRupees = 0; // non-positive price
    (r0.dishes[3]! as { allergens: string[] }).allergens = ["nuts"]; // not in the closed list
    rf.restaurants[1]!.id = r0.id; // duplicate restaurant id
    cf.customers[1]!.pastOrders[0]!.lines[0]!.dishId = "dsh_does-not-exist";
    cf.customers[0]!.id = "cus_someone";
    const problems = validateSeed(rf, cf).join("\n");
    assert.match(problems, /duplicate dish id/);
    assert.match(problems, /duplicate restaurant id/);
    assert.match(problems, /priceRupees must be a positive/);
    assert.match(problems, /unknown allergen "nuts"/);
    assert.match(problems, /unknown dish dsh_does-not-exist/);
    assert.match(problems, /default customer "cus_demo" missing/);
    assert.throws(() => loadCatalogue(rf, cf), SeedValidationError);
  });

  test("history dish must belong to the history restaurant", () => {
    const cf = structuredClone(seedCustomers) as SeedCustomersFile;
    cf.customers[0]!.pastOrders[0]!.restaurantId = "rst_saffron-handi";
    assert.match(validateSeed(seedRestaurants, cf).join("\n"), /is not from rst_saffron-handi/);
  });
});

// ---------------------------------------------------------------------------
describe("pricing rules", () => {
  test("delivery fee: ₹25 up to 3 km, then ₹8 per started km", () => {
    assert.equal(deliveryFeePaise(0), 2500);
    assert.equal(deliveryFeePaise(3), 2500);
    assert.equal(deliveryFeePaise(3.1), 3300);
    assert.equal(deliveryFeePaise(4), 3300);
    assert.equal(deliveryFeePaise(4.1), 4100);
    assert.equal(deliveryFeePaise(7), 5700);
    assert.equal(deliveryFeePaise(10), 8100);
  });

  test("GST: 5% on items + packaging, 18% on delivery, each rounded to the nearest rupee", () => {
    const b = computeBill({ itemTotalPaise: 12300, packagingFeePaise: 1000, distanceKm: 3.5 });
    assert.equal(b.deliveryFeePaise, 3300);
    assert.equal(b.taxLines[0]!.amountPaise, 700); // 5% of ₹133 = ₹6.65 -> ₹7
    assert.equal(b.taxLines[1]!.amountPaise, 600); // 18% of ₹33 = ₹5.94 -> ₹6
    assertBillInvariant(b);
    assert.equal(b.grandTotalPaise, 12300 + 3300 + 1000 + 0 + 700 + 600);
    // Half a rupee rounds up; under half rounds down.
    assert.equal(computeBill({ itemTotalPaise: 1000, packagingFeePaise: 0, distanceKm: 0 }).taxLines[0]!.amountPaise, 100); // ₹0.50
    assert.equal(computeBill({ itemTotalPaise: 900, packagingFeePaise: 0, distanceKm: 0 }).taxLines[0]!.amountPaise, 0); // ₹0.45
  });

  test("the bill is whole rupees for any whole-rupee cart, and refuses paise inputs", () => {
    for (let items = 100; items <= 300_000; items += 700)
      for (const km of [0, 2.9, 3.1, 6.4, 9.9]) assertBillInvariant(computeBill({ itemTotalPaise: items, packagingFeePaise: 1500, distanceKm: km }));
    assert.throws(() => computeBill({ itemTotalPaise: 12345, packagingFeePaise: 0, distanceKm: 1 }));
    assert.throws(() => computeBill({ itemTotalPaise: 12300, packagingFeePaise: 50, distanceKm: 1 }));
  });

  test("ETA: prep + 4 min/km + 5, as a 10-minute range", () => {
    assert.deepEqual(computeEta(30, 0.4), { minMinutes: 37, maxMinutes: 47 });
    assert.deepEqual(computeEta(15, 0), { minMinutes: 20, maxMinutes: 30 });
  });

  test("haversine distance is sane", () => {
    assert.equal(distanceKm({ lat: 12.97, lng: 77.59 }, { lat: 12.97, lng: 77.59 }), 0);
    const d = distanceKm({ lat: 12.9308, lng: 77.5838 }, { lat: 12.9352, lng: 77.6245 });
    assert.ok(d > 4 && d < 5, String(d));
  });
});

// ---------------------------------------------------------------------------
describe("quote", () => {
  test("hand-checked bill: Rohan's usual from Saffron Handi", () => {
    const { svc } = setup();
    const cart = svc.buildCart("cus_demo2", "rst_saffron-handi", [
      { dishId: "dsh_sh-chicken-dum-family", qty: 1 },
      { dishId: "dsh_sh-chicken-65", qty: 1 },
    ]);
    const q = svc.quote(cart.id);
    // Round 29b prices: 499 + 219 = ₹718 items, ₹25 packaging, 0 km -> ₹25 delivery.
    // GST 5% of 743 = 37.15 -> ₹37; 18% of 25 = 4.50 -> ₹5. Total 718+25+25+0+42 = ₹810.
    assert.deepEqual(
      { ...q.bill, taxLines: q.bill.taxLines.map((t) => t.amountPaise) },
      {
        itemTotalPaise: 71800,
        deliveryFeePaise: 2500,
        packagingFeePaise: 2500,
        platformFeePaise: 0,
        taxesPaise: 4200,
        taxLines: [3700, 500],
        grandTotalPaise: 81000,
      },
    );
    assert.deepEqual(q.eta, { minMinutes: 35, maxMinutes: 45 }); // 30 prep + 0 travel + 5
    assert.equal(Date.parse(q.expiresAt) - Date.parse(q.createdAt), 10 * MIN);
    assert.equal(q.lines.find((l) => l.dishId === "dsh_sh-chicken-65")!.lineTotalPaise, 21900);
  });

  test("bill invariant holds for every in-range single-dish cart, at qty 1 and 3", () => {
    const { svc } = setup();
    let n = 0;
    for (const cus of ["cus_demo", "cus_demo2"]) {
      for (const h of svc.searchMenu({ customerId: cus, limit: 50 })) {
        for (const qty of [1, 3]) {
          const q = svc.quote(svc.buildCart(cus, h.restaurant.id, [{ dishId: h.dish.id, qty }]).id);
          assertBillInvariant(q.bill);
          assert.equal(q.bill.itemTotalPaise, h.dish.pricePaise * qty);
          n++;
        }
      }
    }
    assert.ok(n > 50);
  });

  test("duplicate lines merge; bad quantities and cross-restaurant dishes are refused", () => {
    const { svc } = setup();
    const cart = svc.buildCart("cus_demo", "rst_tulsi-tiffin-room", [
      { dishId: "dsh_tt-idli-vada", qty: 1 },
      { dishId: "dsh_tt-idli-vada", qty: 2 },
    ]);
    assert.deepEqual(cart.lines, [{ dishId: "dsh_tt-idli-vada", qty: 3 }]);
    throwsCode(() => svc.buildCart("cus_demo", "rst_tulsi-tiffin-room", []), "bad_request");
    throwsCode(() => svc.buildCart("cus_demo", "rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-idli-vada", qty: 0 }]), "bad_request");
    throwsCode(() => svc.buildCart("cus_demo", "rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-idli-vada", qty: 1.5 }]), "bad_request");
    throwsCode(() => svc.buildCart("cus_demo", "rst_tulsi-tiffin-room", [{ dishId: "dsh_sh-raita", qty: 1 }]), "bad_request");
    throwsCode(() => svc.buildCart("cus_demo", "rst_tulsi-tiffin-room", [{ dishId: "dsh_made-up", qty: 1 }]), "bad_request");
    throwsCode(() => svc.buildCart("cus_nobody", "rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-idli-vada", qty: 1 }]), "not_found");
    throwsCode(() => svc.quote("crt_nope"), "not_found");
  });

  test("restaurants beyond 10 km cannot be ordered from and are not searched", () => {
    // Round 15: every kitchen is in Koramangala, so the rule is tested with Ananya seeded outside it.
    const livingAt = (lat: number, lng: number): SeedCustomersFile => ({
      ...seedCustomers,
      customers: seedCustomers.customers.map((c) => (c.id === "cus_demo" ? { ...c, address: { ...c.address, location: { lat, lng } } } : c)),
    });
    // Hebbal: 10.8-12.8 km from every kitchen. Nothing to order, nothing searched.
    const far = createOrdersService({ now: () => T0, customers: livingAt(13.0358, 77.597) });
    assert.throws(
      () => far.buildCart("cus_demo", "rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-idli-vada", qty: 1 }]),
      (e: unknown) => e instanceof OrdersError && e.code === "bad_request" && /km away/.test(e.message),
    );
    assert.equal(far.searchMenu({ customerId: "cus_demo", limit: 50, openNow: false }).length, 0);
    // Malleshwaram: 8.4-10.9 km. Kitchens 7-10 km away are searchable; the ones past 10 km are not.
    const edge = createOrdersService({ now: () => T0, customers: livingAt(13.0035, 77.571) });
    const hits = edge.searchMenu({ customerId: "cus_demo", limit: 50, openNow: false });
    assert.ok(hits.length > 0 && hits.every((h) => h.distanceKm <= 10));
    assert.ok(hits.some((h) => h.distanceKm > 7), "a restaurant 7-10 km away is searchable");
    const outside = edge.listRestaurants("cus_demo").filter((r) => !r.inRange);
    assert.ok(outside.length > 0 && outside.every((r) => r.distanceKm > 10));
    const o = seedRestaurants.restaurants.find((r) => r.id === outside[0]!.restaurant.id)!;
    assert.throws(
      () => edge.buildCart("cus_demo", o.id, [{ dishId: o.dishes.find((d) => d.available !== false)!.id, qty: 1 }]),
      (e: unknown) => e instanceof OrdersError && e.code === "bad_request" && /km away/.test(e.message),
    );
  });
});

// ---------------------------------------------------------------------------
describe("diet and allergens are enforced in code", () => {
  const dietOk: Record<Diet, Diet[]> = { veg: ["veg"], egg: ["veg", "egg"], non_veg: ["veg", "egg", "non_veg"] };

  test("no search ever returns a dish with a profile or excluded allergen, or outside the diet", () => {
    const { svc } = setup();
    let checked = 0;
    for (const cus of ["cus_demo", "cus_demo2"]) {
      for (const allergen of ALLERGENS) {
        for (const diet of ["veg", "egg", "non_veg"] as Diet[]) {
          svc.updateTasteProfile(cus, { diet, allergens: [allergen] });
          for (const text of TEXTS) {
            for (const extra of [undefined, ["gluten"] as Allergen[]]) {
              // Trying to loosen the diet in the query must not work.
              const hits = svc.searchMenu({ customerId: cus, text, excludeAllergens: extra, diet: "non_veg", limit: 50 });
              for (const h of hits) {
                assert.ok(!h.dish.allergens.includes(allergen), `${h.dish.id} leaks ${allergen}`);
                if (extra) assert.ok(!h.dish.allergens.includes("gluten"), `${h.dish.id} leaks gluten`);
                assert.ok(dietOk[diet].includes(h.dish.diet), `${h.dish.id} is ${h.dish.diet} for a ${diet} customer`);
                checked++;
              }
            }
          }
        }
      }
    }
    assert.ok(checked > 1000, `only ${checked} hits checked`);
  });

  test("seeded profiles: Ananya (veg, peanut) and Rohan (shellfish) are protected", () => {
    const { svc } = setup();
    for (const text of TEXTS) {
      for (const course of [undefined, ...COURSES]) {
        for (const h of svc.searchMenu({ customerId: "cus_demo", text, courses: course ? [course] : undefined, limit: 50 })) {
          assert.equal(h.dish.diet, "veg", h.dish.id);
          assert.ok(!h.dish.allergens.includes("peanut"), h.dish.id);
        }
        for (const h of svc.searchMenu({ customerId: "cus_demo2", text, courses: course ? [course] : undefined, limit: 50 }))
          assert.ok(!h.dish.allergens.includes("shellfish"), h.dish.id);
      }
    }
  });

  test("a query diet can tighten: egg query for a non-veg customer returns only veg and egg", () => {
    const { svc } = setup();
    const hits = svc.searchMenu({ customerId: "cus_demo2", diet: "egg", limit: 50 });
    assert.ok(hits.length > 0);
    assert.ok(hits.every((h) => h.dish.diet !== "non_veg"));
  });

  test("buildCart and quote re-check the profile", () => {
    const { svc } = setup();
    // Mirchi salan has peanut; Ananya is allergic.
    throwsCode(() => svc.buildCart("cus_demo", "rst_saffron-handi", [{ dishId: "dsh_sh-mirchi-salan", qty: 1 }]), "allergen_conflict");
    // Ananya is veg.
    throwsCode(() => svc.buildCart("cus_demo", "rst_saffron-handi", [{ dishId: "dsh_sh-chicken-dum", qty: 1 }]), "allergen_conflict");
    // Profile changes between cart and quote: the quote refuses.
    const cart = svc.buildCart("cus_demo2", "rst_saffron-handi", [{ dishId: "dsh_sh-chicken-65", qty: 1 }]);
    svc.updateTasteProfile("cus_demo2", { allergens: ["egg"] });
    throwsCode(() => svc.quote(cart.id), "allergen_conflict");
  });

  test("taste profile updates are validated", () => {
    const { svc } = setup();
    throwsCode(() => svc.updateTasteProfile("cus_demo", { allergens: ["nuts" as Allergen] }), "bad_request");
    throwsCode(() => svc.updateTasteProfile("cus_demo", { spiceLevel: 9 as 0 }), "bad_request");
    throwsCode(() => svc.updateTasteProfile("cus_demo", { diet: "vegan" as Diet }), "bad_request");
    throwsCode(() => svc.updateTasteProfile("cus_nobody", {}), "not_found");
    const c = svc.updateTasteProfile("cus_demo", { likes: ["South Indian "] });
    assert.deepEqual(c.tasteProfile.likes, ["south indian"]);
  });
});

// ---------------------------------------------------------------------------
describe("menu search filters", () => {
  const unavailable = allSeedDishes.filter((d) => !d.available);

  test("unavailable dishes are never returned and cannot be carted", () => {
    assert.equal(unavailable.length, 4);
    const { svc } = setup();
    for (const cus of ["cus_demo", "cus_demo2"]) {
      svc.updateTasteProfile(cus, { diet: "non_veg", allergens: [] });
      const seen = new Set<string>();
      for (const text of [...TEXTS, ...unavailable.map((d) => d.name)])
        for (const h of svc.searchMenu({ customerId: cus, text, limit: 50 })) seen.add(h.dish.id);
      for (const d of unavailable) assert.ok(!seen.has(d.id), `${d.id} returned`);
    }
    const sold = unavailable.find((d) => d.restaurantId === "rst_backwater-spoon")!; // in range for Rohan
    throwsCode(() => svc.buildCart("cus_demo2", sold.restaurantId, [{ dishId: sold.id, qty: 1 }]), "dish_unavailable");
  });

  test("jain, spice, price, tags, courses, cuisines and limit all filter", () => {
    const { svc } = setup();
    const c = "cus_demo2";
    const jain = svc.searchMenu({ customerId: c, jain: true, limit: 50 });
    assert.ok(jain.length > 0 && jain.every((h) => h.dish.jain === true && h.dish.diet === "veg"));
    const mild = svc.searchMenu({ customerId: c, maxSpice: 1, limit: 50 });
    assert.ok(mild.length > 0 && mild.every((h) => h.dish.spiceLevel <= 1));
    const hot = svc.searchMenu({ customerId: c, minSpice: 3, limit: 50 });
    assert.ok(hot.length > 0 && hot.every((h) => h.dish.spiceLevel >= 3));
    const cheap = svc.searchMenu({ customerId: c, maxPricePaise: 10000, limit: 50 });
    assert.ok(cheap.length > 0 && cheap.every((h) => h.dish.pricePaise <= 10000));
    const party = svc.searchMenu({ customerId: c, tags: ["party"], limit: 50 });
    assert.ok(party.length > 0 && party.every((h) => h.dish.tags.includes("party")));
    const desserts = svc.searchMenu({ customerId: c, courses: ["dessert"], limit: 50 });
    assert.ok(desserts.length > 0 && desserts.every((h) => h.dish.course === "dessert"));
    const kerala = svc.searchMenu({ customerId: c, cuisines: ["Kerala"], limit: 50 });
    assert.ok(kerala.length > 0 && kerala.every((h) => h.restaurant.cuisines.includes("kerala")));
    assert.equal(svc.searchMenu({ customerId: c, limit: 3 }).length, 3);
    assert.equal(svc.searchMenu({ customerId: c, limit: 500 }).length <= 50, true);
    const biryani = svc.searchMenu({ customerId: c, text: "biryani", limit: 5 });
    assert.ok(biryani.length > 0 && biryani.every((h) => /biryani/i.test(h.dish.name + h.restaurant.cuisines.join(" "))));
    throwsCode(() => svc.searchMenu({ customerId: "cus_nobody" }), "not_found");
  });

  test("results cannot change the store (round 22: dishes are frozen and shared, not copied)", () => {
    const { svc } = setup();
    const h = svc.searchMenu({ customerId: "cus_demo", limit: 1 })[0]!;
    assert.throws(() => h.dish.allergens.push("peanut"), TypeError);
    assert.throws(() => { h.dish.pricePaise = 1; }, TypeError);
    const again = svc.getDish(h.dish.id)!;
    assert.ok(!again.allergens.includes("peanut"));
    assert.notEqual(again.pricePaise, 1);
  });
});

// ---------------------------------------------------------------------------
describe("usuals", () => {
  test("Ananya's usual is masala dosa + filter coffee at Tulsi, 3 times", () => {
    const { svc } = setup();
    const u = svc.getUsuals("cus_demo");
    assert.equal(u.length, 1);
    assert.equal(u[0]!.restaurantId, "rst_tulsi-tiffin-room");
    assert.deepEqual(
      u[0]!.lines.map((l) => [l.dishId, l.qty]),
      [["dsh_tt-filter-coffee", 1], ["dsh_tt-masala-dosa", 1]],
    );
    assert.equal(u[0]!.timesOrdered, 3); // the order with kesari bath is a different set
    assert.equal(u[0]!.lastOrderedAt, "2026-12-13T14:00:00.000Z");
    assert.match(u[0]!.id, /^usl_/);
  });

  test("Rohan's usual is chicken dum biryani (serves 2) + chicken 65 at Saffron Handi, 3 times", () => {
    const { svc } = setup();
    const u = svc.getUsuals("cus_demo2");
    assert.equal(u.length, 1);
    assert.equal(u[0]!.restaurantName, "Saffron Handi Biryani");
    assert.deepEqual(
      u[0]!.lines.map((l) => [l.dishId, l.qty]),
      [["dsh_sh-chicken-65", 1], ["dsh_sh-chicken-dum-family", 1]],
    );
    assert.equal(u[0]!.timesOrdered, 3);
  });

  test("usual ids are stable across service instances", () => {
    assert.equal(setup().svc.getUsuals("cus_demo")[0]!.id, setup().svc.getUsuals("cus_demo")[0]!.id);
  });

  test("history is newest first and seeded totals are in paise", () => {
    const { svc } = setup();
    const h = svc.getCustomer("cus_demo")!.orderHistory;
    assert.equal(h.length, 7);
    for (let i = 1; i < h.length; i++) assert.ok(h[i - 1]!.placedAt >= h[i]!.placedAt);
    assert.ok(h.every((e) => Number.isInteger(e.grandTotalPaise) && e.grandTotalPaise > 0));
  });
});

// ---------------------------------------------------------------------------
describe("order lifecycle", () => {
  function placeUsual(svc: ReturnType<typeof setup>["svc"]) {
    const cart = svc.buildCart("cus_demo", "rst_tulsi-tiffin-room", [
      { dishId: "dsh_tt-masala-dosa", qty: 1 },
      { dishId: "dsh_tt-filter-coffee", qty: 1 },
    ]);
    return svc.placeOrder(svc.quote(cart.id).id);
  }

  test("placeOrder creates an unpaid order and no payment", () => {
    const { svc } = setup();
    const { order, confirmation } = placeUsual(svc);
    assert.equal(order.status, "awaiting_confirmation");
    assert.equal(order.paymentId, undefined);
    assert.equal(Date.parse(order.confirmBy) - T0, 10 * MIN);
    assert.equal(confirmation.orderId, order.id);
    assert.equal(confirmation.businessName, "New World Foods (placeholder)");
    assert.equal(confirmation.bill.grandTotalPaise, 15500); // round 29b: 109 + 10 + 25 + 6 (5.95) + 5 (4.50)
    assert.equal(svc.getOrder(order.id, "cus_demo")!.status, "awaiting_confirmation");
  });

  test("an order cannot be paid without the customer's confirmation", () => {
    const { svc } = setup();
    const { order } = placeUsual(svc);
    // There is no payment to simulate until the customer confirms; guessed ids fail.
    throwsCode(() => svc.simulatePayment("pay_guess", "cus_demo", "success"), "not_found");
    throwsCode(() => svc.simulatePayment(order.id, "cus_demo", "success"), "not_found");
    assert.equal(svc.getOrder(order.id, "cus_demo")!.status, "awaiting_confirmation");
    // Another customer cannot confirm or even see it.
    throwsCode(() => svc.confirmOrder(order.id, "cus_demo2"), "not_found");
    assert.equal(svc.getOrder(order.id, "cus_demo2"), undefined);
    // The customer confirms, then pays.
    const { payment } = svc.confirmOrder(order.id, "cus_demo");
    assert.equal(payment.status, "pending");
    assert.equal(payment.amountPaise, order.bill.grandTotalPaise);
    assert.equal(payment.payeeVpa, "newworldfoods.placeholder@upi");
    throwsCode(() => svc.simulatePayment(payment.id, "cus_demo2", "success"), "not_found");
    const paid = svc.simulatePayment(payment.id, "cus_demo", "success");
    assert.equal(paid.order.status, "paid");
    assert.equal(paid.payment.status, "succeeded");
    assert.ok(paid.order.rider);
  });

  test("confirm and pay are retry-safe; failure can be retried", () => {
    const { svc } = setup();
    const { order } = placeUsual(svc);
    const a = svc.confirmOrder(order.id, "cus_demo");
    const b = svc.confirmOrder(order.id, "cus_demo");
    assert.equal(a.payment.id, b.payment.id);
    const failed = svc.simulatePayment(a.payment.id, "cus_demo", "failure");
    assert.equal(failed.order.status, "payment_failed");
    assert.equal(svc.simulatePayment(a.payment.id, "cus_demo", "failure").payment.status, "failed"); // replay ok
    throwsCode(() => svc.simulatePayment(a.payment.id, "cus_demo", "success"), "payment_not_pending");
    const retry = svc.confirmOrder(order.id, "cus_demo");
    assert.notEqual(retry.payment.id, a.payment.id);
    assert.equal(svc.simulatePayment(retry.payment.id, "cus_demo", "success").order.status, "paid");
    assert.equal(svc.simulatePayment(retry.payment.id, "cus_demo", "success").order.status, "paid"); // replay ok
    throwsCode(() => svc.confirmOrder(order.id, "cus_demo"), "order_not_confirmable");
  });

  test("placeOrder is idempotent per quote and refuses expired quotes", () => {
    const { svc, clock } = setup();
    const cart = svc.buildCart("cus_demo", "rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-idli-vada", qty: 1 }]);
    const q = svc.quote(cart.id);
    assert.equal(svc.placeOrder(q.id).order.id, svc.placeOrder(q.id).order.id);
    const q2 = svc.quote(cart.id);
    clock.t += 10 * MIN + 1;
    throwsCode(() => svc.placeOrder(q2.id), "quote_expired");
    throwsCode(() => svc.placeOrder("qte_nope"), "not_found");
  });

  test("unconfirmed orders cancel after 10 minutes and cannot be confirmed", () => {
    const { svc, clock } = setup();
    const { order } = placeUsual(svc);
    clock.t += 10 * MIN + 1;
    const o = svc.getOrder(order.id, "cus_demo")!;
    assert.equal(o.status, "cancelled");
    assert.equal(o.timeline.at(-1)!.status, "cancelled");
    throwsCode(() => svc.confirmOrder(order.id, "cus_demo"), "order_not_confirmable");
  });

  test("tracking follows the clock: paid -> accepted -> preparing -> picked_up -> arriving -> delivered", () => {
    const speed = 10;
    const { svc, clock } = setup({ trackingSpeed: speed });
    const { order } = placeUsual(svc);
    const { payment } = svc.confirmOrder(order.id, "cus_demo");
    svc.simulatePayment(payment.id, "cus_demo", "success");
    const seen: string[] = [];
    // ETA min is 20 real minutes -> 2 demo minutes at speed 10. Step in 5 s.
    for (let i = 0; i <= 40; i++) {
      const o = svc.getOrder(order.id, "cus_demo")!;
      if (seen.at(-1) !== o.status) seen.push(o.status);
      clock.t += 5_000;
    }
    assert.deepEqual(seen, ["paid", "accepted", "preparing", "picked_up", "arriving", "delivered"]);
    const o = svc.getOrder(order.id, "cus_demo")!;
    assert.deepEqual(
      o.timeline.map((e) => e.status),
      ["awaiting_confirmation", "awaiting_payment", "paid", "accepted", "preparing", "picked_up", "arriving", "delivered"],
    );
    for (let i = 1; i < o.timeline.length; i++) assert.ok(o.timeline[i - 1]!.at <= o.timeline[i]!.at);
    assert.ok(o.timeline.every((e) => e.message.length > 0));
    // Delivered at ETA min / speed after payment.
    const paidAt = Date.parse(o.timeline.find((e) => e.status === "paid")!.at);
    assert.equal(Date.parse(o.timeline.at(-1)!.at) - paidAt, (order.eta.minMinutes * MIN) / speed);
  });

  test("tracking speed changes how fast it plays out", () => {
    const { svc, clock } = setup({ trackingSpeed: 1 });
    const { order } = placeUsual(svc);
    svc.simulatePayment(svc.confirmOrder(order.id, "cus_demo").payment.id, "cus_demo", "success");
    clock.t += 5 * MIN;
    assert.equal(svc.getOrder(order.id, "cus_demo")!.status, "preparing");
    clock.t += 60 * MIN;
    assert.equal(svc.getOrder(order.id, "cus_demo")!.status, "delivered");
  });

  test("a delivered order joins history once and can become a new usual", () => {
    const { svc, clock } = setup();
    const before = svc.getCustomer("cus_demo2")!.orderHistory.length;
    // Rohan has ordered this Backwater Spoon meal once; a second time makes it a usual.
    const cart = svc.buildCart("cus_demo2", "rst_backwater-spoon", [
      { dishId: "dsh_bw-chicken-roast", qty: 1 },
      { dishId: "dsh_bw-kerala-parotta", qty: 2 },
    ]);
    const { order } = svc.placeOrder(svc.quote(cart.id).id);
    svc.simulatePayment(svc.confirmOrder(order.id, "cus_demo2").payment.id, "cus_demo2", "success");
    clock.t += 2 * 60 * MIN;
    assert.equal(svc.getOrder(order.id, "cus_demo2")!.status, "delivered");
    svc.getOrder(order.id, "cus_demo2");
    const after = svc.getCustomer("cus_demo2")!;
    assert.equal(after.orderHistory.length, before + 1);
    assert.equal(after.orderHistory[0]!.orderId, order.id);
    const usuals = svc.getUsuals("cus_demo2");
    assert.equal(usuals.length, 2);
    assert.ok(usuals.some((u) => u.restaurantId === "rst_backwater-spoon" && u.timesOrdered === 2));
  });

  test("reset clears orders and restores the seed", () => {
    const { svc } = setup();
    const { order } = placeUsual(svc);
    svc.updateTasteProfile("cus_demo", { spiceLevel: 4 });
    svc.reset();
    assert.equal(svc.getOrder(order.id, "cus_demo"), undefined);
    assert.equal(svc.getCustomer("cus_demo")!.tasteProfile.spiceLevel, 1);
  });

  test("toApiError maps codes to HTTP status and hides internals", () => {
    assert.equal(toApiError(new OrdersError("quote_expired", "x")).status, 409);
    assert.equal(toApiError(new OrdersError("not_found", "x")).status, 404);
    const internal = toApiError(new Error("db password is hunter2"));
    assert.equal(internal.status, 500);
    assert.doesNotMatch(internal.body.error.message, /hunter2/);
  });
});

test("listRestaurants: every restaurant, nearest first, with distance and open/in-range flags", () => {
  const svc = createOrdersService({ now: () => T0 });
  const list = svc.listRestaurants("cus_demo");
  assert.equal(list.length, svc.stats().restaurants);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1]!.distanceKm <= list[i]!.distanceKm, "sorted by distance");
  for (const x of list) {
    assert.equal(typeof x.openNow, "boolean");
    assert.equal(x.inRange, x.distanceKm <= 10);
  }
  // Round 22: frozen snapshots, so changing the result throws and never changes the catalogue.
  assert.throws(() => { list[0]!.restaurant.name = "changed"; }, TypeError);
  assert.notEqual(svc.listRestaurants("cus_demo")[0]!.restaurant.name, "changed");
  assert.throws(() => svc.listRestaurants("cus_nobody"), OrdersError);
});

test("createCustomer: empty history, honest filters (Jain, vegan) and a fast demo speed", () => {
  let t = T0;
  const svc = createOrdersService({ now: () => t });
  const areas = svc.listAreas();
  assert.deepEqual(areas.map((a) => a.area), ["Koramangala"], "round 15: one area");
  assert.throws(() => svc.createCustomer({ area: "Mars", diet: "veg", allergens: [], spiceLevel: 2 }), OrdersError);

  const c = svc.createCustomer({ name: " Sahil ", area: "Koramangala", diet: "non_veg", allergens: ["peanut"], spiceLevel: 3 });
  assert.equal(c.name, "Sahil");
  assert.equal(c.orderHistory.length, 0);
  assert.deepEqual(svc.getUsuals(c.id), []);
  const hits = svc.searchMenu({ customerId: c.id, limit: 50 });
  assert.ok(hits.some((h) => h.dish.diet === "non_veg"), "non-veg customer sees non-veg");
  assert.ok(hits.every((h) => !h.dish.allergens.includes("peanut")));

  const jain = svc.createCustomer({ area: "Koramangala", diet: "non_veg", jain: true, allergens: [], spiceLevel: 1 });
  assert.equal(jain.tasteProfile.diet, "veg", "Jain is vegetarian");
  const jh = svc.searchMenu({ customerId: jain.id, limit: 50 });
  assert.ok(jh.length > 0 && jh.every((h) => h.dish.jain));

  const vegan = svc.createCustomer({ area: "Koramangala", diet: "veg", vegan: true, allergens: [], spiceLevel: 2 });
  for (const h of svc.searchMenu({ customerId: vegan.id, limit: 50 }))
    assert.ok(h.dish.diet === "veg" && !h.dish.allergens.includes("dairy") && !h.dish.allergens.includes("egg"));

  const moved = svc.updateCustomer(c.id, { area: "Koramangala", name: "" });
  assert.equal(moved.address.area, "Koramangala");
  assert.equal(moved.name, "You");
  assert.throws(() => svc.updateCustomer(c.id, { area: "Indiranagar" }), OrdersError, "round 15: Koramangala only");

  // Fast demo speed: an order is delivered in about a minute.
  const hit = svc.searchMenu({ customerId: c.id, limit: 1 })[0]!;
  const q = svc.quote(svc.buildCart(c.id, hit.restaurant.id, [{ dishId: hit.dish.id, qty: 1 }]).id);
  const { order } = svc.placeOrder(q.id);
  const { payment } = svc.confirmOrder(order.id, c.id);
  svc.simulatePaymentAt(payment.id, c.id, "success", "fast");
  t += 61 * 1000;
  assert.equal(svc.getOrder(order.id, c.id)!.status, "delivered");
  assert.equal(svc.getCustomer(c.id)!.orderHistory.length, 1);
});

test("review r3: pay re-checks the profile; budget can be cleared; old snapshots gain new seed customers", () => {
  const svc = createOrdersService({ now: () => T0 });
  const c = svc.createCustomer({ area: "Koramangala", diet: "non_veg", allergens: [], spiceLevel: 2, usualBudgetPerPersonPaise: 40000 });
  const hit = svc.searchMenu({ customerId: c.id, limit: 50 }).find((h) => h.dish.allergens.includes("dairy"))!;
  const q = svc.quote(svc.buildCart(c.id, hit.restaurant.id, [{ dishId: hit.dish.id, qty: 1 }]).id);
  const { order } = svc.placeOrder(q.id);
  // Dairy allergy added after the bill was shown: Pay must refuse.
  svc.updateTasteProfile(c.id, { allergens: ["dairy"] });
  assert.throws(() => svc.confirmOrder(order.id, c.id), (e: unknown) => e instanceof OrdersError && e.code === "allergen_conflict");

  svc.updateTasteProfile(c.id, { usualBudgetPerPersonPaise: null as unknown as undefined });
  assert.equal(svc.getCustomer(c.id)!.tasteProfile.usualBudgetPerPersonPaise, undefined);

  // A snapshot from an older build without one seed customer still loads, and gains it back.
  const snap = svc.exportState() as unknown as { customers: Map<string, unknown> };
  const seedIds = [...snap.customers.keys()].filter((id) => !id.startsWith("cus_") || id !== c.id);
  const dropped = seedIds.find((id) => id !== c.id)!;
  const old = { ...snap, customers: new Map([...snap.customers].filter(([id]) => id !== dropped)) };
  const svc2 = createOrdersService({ now: () => T0 });
  svc2.importState(old as never);
  assert.ok(svc2.getCustomer(dropped), "missing seed customer restored");
  assert.ok(svc2.getCustomer(c.id), "own customer kept");
});
