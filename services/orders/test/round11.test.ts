// Round 11 (decisions 0007, 0008): dish answers and "Not this", backend side.
// - lookupDish: read-only name search that still returns dishes the customer can't eat (with the
//   conflict), exact names never merged with longer names, typo tolerant, open kitchens first.
// - /api/chat validator (shared by both builds): focus, order_dish, similar, dismiss, undo_dismiss.
// - The three new metric events hold counts only.
// Run: npm test   (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { OrdersError, createOrdersService, type OrdersErrorCode } from "../src/index.ts";
import type { MetricEvent } from "../src/types.ts";
import { parseChatInput, ChatInputError } from "../../../apps/web/lib/server/chat-input.ts";
import { buildReport, cleanMetric, summarizeMetrics, type TrackEvent } from "../../../apps/web/lib/track.ts";

const T0 = Date.parse("2026-12-23T13:00:00.000Z"); // 18:30 IST
const T_LATE = Date.parse("2026-12-23T21:30:00.000Z"); // 03:00 IST: only 24x7 kitchens open

function setup(t = T0) {
  const clock = { t };
  return { svc: createOrdersService({ now: () => clock.t, trackingSpeed: 10 }), clock };
}

function throwsCode(fn: () => unknown, code: OrdersErrorCode) {
  assert.throws(fn, (e: unknown) => e instanceof OrdersError && e.code === code, `expected ${code}`);
}

// ---------------------------------------------------------------------------
describe("lookupDish: read-only catalogue search by name", () => {
  test("exact name wins and is never merged with longer names (Masala Dosa, not Benne Masala Dosa)", () => {
    const { svc } = setup();
    const hits = svc.lookupDish({ customerId: "cus_demo", name: "masala dosa" });
    assert.ok(hits.length > 0);
    assert.ok(hits.every((h) => h.dish.name.toLowerCase() === "masala dosa" && h.match === "exact"));
  });

  test("returns dishes searchMenu hides, with the customer's conflict (veg customer, Butter Chicken)", () => {
    const { svc } = setup();
    assert.equal(svc.searchMenu({ customerId: "cus_demo", text: "butter chicken", limit: 50 }).some((h) => h.dish.name === "Butter Chicken"), false);
    const hits = svc.lookupDish({ customerId: "cus_demo", name: "Butter Chicken" });
    assert.ok(hits.length > 0);
    for (const h of hits) assert.match(h.conflict ?? "", /non-veg/);
  });

  test("allergen conflict comes from the profile (egg + tree nut customer, Paneer Butter Masala)", () => {
    const { svc } = setup();
    const hits = svc.lookupDish({ customerId: "cus_demo3", name: "paneer butter masala" });
    assert.ok(hits.length > 0);
    for (const h of hits) assert.match(h.conflict ?? "", /tree_nut/);
  });

  test("a dish the customer can eat has no conflict", () => {
    const { svc } = setup();
    const hits = svc.lookupDish({ customerId: "cus_demo3", name: "dal makhani" });
    assert.ok(hits.length > 0);
    assert.ok(hits.every((h) => h.conflict === undefined));
  });

  test("typos and voice slips still find the dish (close match)", () => {
    const { svc } = setup();
    const hits = svc.lookupDish({ customerId: "cus_demo", name: "dal makhni" });
    assert.ok(hits.length > 0);
    assert.ok(hits.every((h) => h.match === "close" && /dal makhani/i.test(h.dish.name)));
  });

  test("not found is an empty list, not an error", () => {
    const { svc } = setup();
    assert.deepEqual(svc.lookupDish({ customerId: "cus_demo", name: "unicorn sushi" }), []);
    assert.deepEqual(svc.lookupDish({ customerId: "cus_demo", name: "?!" }), []);
  });

  test("open kitchens only by default; openNow:false adds closed ones, open first", () => {
    const { svc } = setup(T_LATE);
    const open = svc.lookupDish({ customerId: "cus_demo2", name: "chicken 65" });
    assert.ok(open.every((h) => h.openNow));
    const all = svc.lookupDish({ customerId: "cus_demo2", name: "chicken 65", openNow: false });
    assert.ok(all.length > open.length, "a closed kitchen appears with openNow:false");
    const firstClosed = all.findIndex((h) => !h.openNow);
    assert.ok(firstClosed >= 0 && all.slice(firstClosed).every((h) => !h.openNow), "open kitchens come first");
  });

  test("respects the delivery radius and the limit", () => {
    const { svc } = setup();
    const hits = svc.lookupDish({ customerId: "cus_demo", name: "dosa", limit: 2 });
    assert.ok(hits.length <= 2);
    for (const h of svc.lookupDish({ customerId: "cus_demo", name: "dosa", limit: 50 })) assert.ok(h.distanceKm <= 10);
  });

  test("never changes state, and its dishes cannot be changed (round 22: frozen, shared)", () => {
    const { svc } = setup();
    const before = structuredClone(svc.exportState());
    const hits = svc.lookupDish({ customerId: "cus_demo", name: "butter chicken" });
    assert.throws(() => { hits[0]!.dish.name = "tampered"; }, TypeError);
    assert.throws(() => { hits[0]!.dish.allergens.length = 0; }, TypeError);
    assert.deepEqual(svc.exportState(), before);
    assert.notEqual(svc.getDish(hits[0]!.dish.id)!.name, "tampered");
  });

  test("clear errors: bad_request for a missing or huge name, not_found for an unknown customer", () => {
    const { svc } = setup();
    throwsCode(() => svc.lookupDish({ customerId: "cus_demo", name: "  " }), "bad_request");
    throwsCode(() => svc.lookupDish({ customerId: "cus_demo", name: "x".repeat(101) }), "bad_request");
    throwsCode(() => svc.lookupDish({ customerId: "cus_nobody", name: "dal makhani" }), "not_found");
    throwsCode(() => svc.lookupDish(undefined as never), "bad_request");
  });

  test("the browser build uses the same service, so it gets lookupDish too", () => {
    const src = readFileSync(new URL("../../../apps/web/lib/browser/backend.ts", import.meta.url), "utf8");
    // Round 22: built with createOrdersServiceFrom over the fetched menu (same service, seed not bundled).
    assert.match(src, /createOrdersService(?:From)?\(/);
  });
});

// ---------------------------------------------------------------------------
describe("chat input validation (round 11)", () => {
  test("text keeps a well-formed focus and drops a malformed one", () => {
    assert.deepEqual(parseChatInput({ type: "text", text: "is it spicy?", focus: { optionId: "opt_1", extra: "x" } }), {
      type: "text",
      text: "is it spicy?",
      focus: { optionId: "opt_1" },
    });
    assert.deepEqual(parseChatInput({ type: "text", text: "is it spicy?", focus: { dishId: "dsh_a" } }), { type: "text", text: "is it spicy?", focus: { dishId: "dsh_a" } });
    for (const focus of [null, "opt_1", [], {}, { optionId: 5 }, { dishId: "x".repeat(101) }])
      assert.deepEqual(parseChatInput({ type: "text", text: "hi", focus }), { type: "text", text: "hi" });
  });

  test("accepts dismiss, undo_dismiss, order_dish and similar", () => {
    assert.deepEqual(parseChatInput({ type: "dismiss", optionId: "opt_1" }), { type: "dismiss", optionId: "opt_1" });
    assert.deepEqual(parseChatInput({ type: "undo_dismiss", optionId: "opt_1" }), { type: "undo_dismiss", optionId: "opt_1" });
    assert.deepEqual(parseChatInput({ type: "order_dish", dishId: "dsh_a" }), { type: "order_dish", dishId: "dsh_a" });
    assert.deepEqual(parseChatInput({ type: "order_dish", dishId: "dsh_a", qty: 2 }), { type: "order_dish", dishId: "dsh_a", qty: 2 });
    assert.deepEqual(parseChatInput({ type: "similar", dishId: "dsh_a" }), { type: "similar", dishId: "dsh_a" });
    for (const tweak of ["milder", "cheaper", "without_allergen", "veg"] as const)
      assert.deepEqual(parseChatInput({ type: "similar", dishId: "dsh_a", tweak }), { type: "similar", dishId: "dsh_a", tweak });
  });

  test("unknown fields are dropped", () => {
    assert.deepEqual(parseChatInput({ type: "dismiss", optionId: "opt_1", reason: "too spicy", allergens: ["peanut"] }), { type: "dismiss", optionId: "opt_1" });
  });

  test("rejects bad values with bad_request", () => {
    const bad = [
      { type: "dismiss" },
      { type: "dismiss", optionId: "" },
      { type: "undo_dismiss", optionId: "x".repeat(101) },
      { type: "order_dish" },
      { type: "order_dish", dishId: "dsh_a", qty: 0 },
      { type: "order_dish", dishId: "dsh_a", qty: 1.5 },
      { type: "order_dish", dishId: "dsh_a", qty: 21 },
      { type: "similar", dishId: "dsh_a", tweak: "spicier" },
      { type: "similar" },
      { type: "pay_now", orderId: "ord_1" },
    ];
    for (const b of bad) assert.throws(() => parseChatInput(b), (e: unknown) => e instanceof ChatInputError && e.code === "bad_request", JSON.stringify(b));
  });

  test("both builds use the one validator", () => {
    const route = readFileSync(new URL("../../../apps/web/app/api/chat/route.ts", import.meta.url), "utf8");
    const browser = readFileSync(new URL("../../../apps/web/lib/browser/backend.ts", import.meta.url), "utf8");
    assert.match(route, /input: parseChatInput\(body\.input\)/);
    assert.match(browser, /input: parseChatInput\(body\.input\)/);
  });
});

// ---------------------------------------------------------------------------
describe("round 11 metrics: counts only, on the device", () => {
  test("the three events keep only enums and booleans", () => {
    const q = { type: "dish_question", kind: "allergen", resolved: true, dish: "Dal Makhani", allergen: "peanut", text: "does it have nuts?" } as unknown as MetricEvent;
    assert.deepEqual(cleanMetric(q), { type: "dish_question", kind: "allergen", resolved: true });
    assert.equal(/peanut|dal|nuts/i.test(JSON.stringify(cleanMetric(q))), false);
    assert.deepEqual(cleanMetric({ type: "dismissed", replaced: true, dishId: "dsh_a" } as unknown as MetricEvent), { type: "dismissed", replaced: true });
    assert.deepEqual(cleanMetric({ type: "dismissed" } as unknown as MetricEvent), { type: "dismissed", replaced: false });
    assert.deepEqual(cleanMetric({ type: "undo_dismiss", optionId: "opt_1" } as unknown as MetricEvent), { type: "undo_dismiss" });
  });

  test("an unknown question kind is dropped, not guessed", () => {
    assert.equal(cleanMetric({ type: "dish_question", kind: "peanut", resolved: true } as unknown as MetricEvent), undefined);
  });

  test("the summary counts them", () => {
    const t = new Date(T0).toISOString();
    const ev = (m: MetricEvent): TrackEvent => ({ t, s: "s1", type: "metric", m });
    const s = summarizeMetrics(
      [
        ev({ type: "dish_question", kind: "spice", resolved: true }),
        ev({ type: "dish_question", kind: "unknown", resolved: false }),
        ev({ type: "dismissed", replaced: true }),
        ev({ type: "undo_dismiss" }),
      ],
      T0,
    );
    assert.equal(s.counts.dish_question, 2);
    assert.equal(s.counts.dismissed, 1);
    assert.equal(s.counts.undo_dismiss, 1);
  });

  test("the usage report shows them (review: they were counted but never shown)", () => {
    const t = new Date(T0).toISOString();
    const ev = (m: MetricEvent): TrackEvent => ({ t, s: "s1", type: "metric", m });
    const summary = buildReport([
      ev({ type: "dish_question", kind: "spice", resolved: true }),
      ev({ type: "dish_question", kind: "unknown", resolved: false }),
      ev({ type: "dismissed", replaced: true }),
      ev({ type: "dismissed", replaced: false }),
      ev({ type: "undo_dismiss" }),
    ]).split("RAW EVENTS")[0]!;
    assert.match(summary, /Dish questions: 2 \(1 answered\) · Not this: 2 · Undo: 1/);
  });
});
