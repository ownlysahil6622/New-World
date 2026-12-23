// Taste learning: small, explainable rules. Run: npm test (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createOrdersService, emptyTasteMemory, learnTaste, type LearnSignal } from "../src/index.ts";
import type { TasteProfile } from "../src/types.ts";

const T0 = Date.parse("2026-12-23T13:00:00.000Z");
const MIN = 60_000;
const AT = "2026-12-23T13:00:00.000Z";
const ids = (n: number) => `tin_${n}`;

const base: TasteProfile = { diet: "veg", allergens: ["peanut"], spiceLevel: 2, likes: [], dislikes: [], usualBudgetPerPersonPaise: 40000 };

function run(profile: TasteProfile, signals: LearnSignal[]) {
  let p = profile;
  let m = emptyTasteMemory();
  const all = [];
  for (const s of signals) {
    const r = learnTaste(p, m, s, AT, ids);
    p = r.profile;
    m = r.memory;
    all.push(...r.insights);
  }
  return { profile: p, memory: m, insights: all };
}

const delivered = (over: Partial<Extract<LearnSignal, { type: "delivered_order" }>> = {}): LearnSignal => ({
  type: "delivered_order",
  restaurantName: "Sarson Dhaba House",
  cuisines: ["north indian", "punjabi"],
  lines: [{ name: "Dal Makhani", qty: 1, spiceLevel: 1, course: "main", serves: 1 }, { name: "Butter Naan", qty: 2, spiceLevel: 0, course: "bread", serves: 1 }],
  grandTotalPaise: 50000,
  ...over,
});

describe("taste rules (pure)", () => {
  test("one 'less spicy' changes nothing; two in a row move spice one step, with a reason", () => {
    const one = run(base, [{ type: "less_spicy" }]);
    assert.equal(one.profile.spiceLevel, 2);
    assert.equal(one.insights.length, 0);
    const two = run(base, [{ type: "less_spicy" }, { type: "less_spicy" }]);
    assert.equal(two.profile.spiceLevel, 1);
    assert.equal(two.insights.length, 1);
    assert.equal(two.insights[0]!.field, "spiceLevel");
    assert.equal(two.insights[0]!.change, "Usual spice: medium → mild");
    assert.match(two.insights[0]!.because, /less spicy 2 times/);
  });

  test("opposite signals cancel: less, more, less does not move spice", () => {
    const r = run(base, [{ type: "less_spicy" }, { type: "more_spicy" }, { type: "less_spicy" }]);
    assert.equal(r.profile.spiceLevel, 2);
  });

  test("delivered orders: milder food twice lowers spice; a cuisine twice becomes a favourite", () => {
    const r = run(base, [delivered(), delivered()]);
    assert.equal(r.profile.spiceLevel, 1, "two medium->mild orders");
    assert.deepEqual(r.profile.likes, ["north indian"]);
    const fav = r.insights.find((i) => i.field === "likes")!;
    assert.equal(fav.change, "Favourite cuisine: north indian");
    assert.match(fav.because, /2 times/);
  });

  test("budget: median per-person spend of recent orders, only when it moves 10% or more", () => {
    // ₹500 for one person, twice -> ₹500/person vs ₹400 seeded -> changes.
    const r = run(base, [delivered(), delivered()]);
    assert.equal(r.profile.usualBudgetPerPersonPaise, 50000);
    assert.ok(r.insights.some((i) => i.change === "Usual spend: ₹400 → ₹500 per person"));
    // ₹420 is within 10% of ₹400 -> no change, no insight.
    const small = run(base, [delivered({ grandTotalPaise: 42000 }), delivered({ grandTotalPaise: 42000 })]);
    assert.equal(small.profile.usualBudgetPerPersonPaise, 40000);
    assert.ok(!small.insights.some((i) => i.field === "usualBudgetPerPersonPaise"));
    // Bread does not count as a person: dal + 2 naan feeds one.
  });

  test("'cheaper' twice lowers the usual spend by 10%", () => {
    const r = run(base, [{ type: "cheaper" }, { type: "cheaper" }]);
    assert.equal(r.profile.usualBudgetPerPersonPaise, 36000);
  });

  test("a dish removed twice becomes a dislike", () => {
    const one = run(base, [{ type: "removed_dish", dishId: "d1", dishName: "Mirchi Ka Salan" }]);
    assert.deepEqual(one.profile.dislikes, []);
    const two = run(base, [
      { type: "removed_dish", dishId: "d1", dishName: "Mirchi Ka Salan" },
      { type: "removed_dish", dishId: "d1", dishName: "Mirchi Ka Salan" },
    ]);
    assert.deepEqual(two.profile.dislikes, ["mirchi ka salan"]);
    assert.equal(two.insights[0]!.change, "Showing less of: Mirchi Ka Salan");
  });

  test("diet and allergens are never learned", () => {
    const r = run(base, [delivered(), delivered(), { type: "less_spicy" }, { type: "cheaper" }, { type: "cheaper" }]);
    assert.equal(r.profile.diet, "veg");
    assert.deepEqual(r.profile.allergens, ["peanut"]);
  });

  test("inputs are not mutated", () => {
    const p = structuredClone(base);
    const m = emptyTasteMemory();
    learnTaste(p, m, { type: "less_spicy" }, AT, ids);
    assert.deepEqual(p, base);
    assert.equal(m.spiceVotes, 0);
  });
});

describe("taste learning in the order service", () => {
  test("edits via recordTasteSignal show up in getTasteInsights", () => {
    const svc = createOrdersService({ now: () => T0, trackingSpeed: 10 });
    assert.equal(svc.recordTasteSignal("cus_demo2", { type: "less_spicy" }), undefined);
    let view = svc.getTasteInsights("cus_demo2");
    assert.deepEqual(view.learned, []);
    assert.match(view.watching[0]!, /Milder food: 1 of 2/);
    const insight = svc.recordTasteSignal("cus_demo2", { type: "less_spicy" });
    assert.equal(insight?.change, "Usual spice: medium → mild");
    view = svc.getTasteInsights("cus_demo2");
    assert.equal(view.profile.spiceLevel, 1);
    assert.equal(view.learned.length, 1);
    assert.match(view.note, /Diet and allergies change only when you change them/);
    assert.equal(svc.getCustomer("cus_demo2")!.tasteProfile.spiceLevel, 1);
  });

  test("removed_dish resolves the dish name; unknown dishes are refused", () => {
    const svc = createOrdersService({ now: () => T0, trackingSpeed: 10 });
    svc.recordTasteSignal("cus_demo2", { type: "removed_dish", dishId: "dsh_sh-raita" });
    svc.recordTasteSignal("cus_demo2", { type: "removed_dish", dishId: "dsh_sh-raita" });
    assert.deepEqual(svc.getCustomer("cus_demo2")!.tasteProfile.dislikes, ["extra raita"]);
    assert.throws(() => svc.recordTasteSignal("cus_demo2", { type: "removed_dish", dishId: "dsh_nope" }));
    assert.throws(() => svc.recordTasteSignal("cus_demo2", { type: "bogus" } as never));
  });

  test("a delivered order teaches once, never twice for the same order", () => {
    const clock = { t: T0 };
    const svc = createOrdersService({ now: () => clock.t, trackingSpeed: 10 });
    const deliver = () => {
      const cart = svc.buildCart("cus_demo2", "rst_backwater-spoon", [
        { dishId: "dsh_bw-chicken-roast", qty: 1 },
        { dishId: "dsh_bw-kerala-parotta", qty: 2 },
      ]);
      const { order } = svc.placeOrder(svc.quote(cart.id).id);
      svc.simulatePayment(svc.confirmOrder(order.id, "cus_demo2").payment.id, "cus_demo2", "success");
      clock.t += 2 * 60 * MIN;
      svc.getOrder(order.id, "cus_demo2");
      svc.getCustomer("cus_demo2");
    };
    deliver();
    assert.ok(!svc.getCustomer("cus_demo2")!.tasteProfile.likes.includes("kerala"), "one order is not a pattern");
    deliver();
    const view = svc.getTasteInsights("cus_demo2");
    assert.ok(view.profile.likes.includes("kerala"));
    assert.equal(view.learned.filter((i) => i.field === "likes").length, 1);
    svc.getTasteInsights("cus_demo2"); // re-reading never re-learns
    assert.equal(svc.getTasteInsights("cus_demo2").learned.filter((i) => i.field === "likes").length, 1);
  });

  test("reset forgets what was learned", () => {
    const svc = createOrdersService({ now: () => T0, trackingSpeed: 10 });
    svc.recordTasteSignal("cus_demo2", { type: "less_spicy" });
    svc.recordTasteSignal("cus_demo2", { type: "less_spicy" });
    svc.reset();
    assert.equal(svc.getTasteInsights("cus_demo2").learned.length, 0);
    assert.equal(svc.getCustomer("cus_demo2")!.tasteProfile.spiceLevel, 2);
  });
});
