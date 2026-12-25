// Round 9 (decision 0006, build plan 0006): the first order.
// - Silence never equals "no allergies", at every layer: service gate (buildCart, quote, placeOrder,
//   confirmOrder), HTTP 400 on create, the browser backend (static Pages build), the /ready seam.
// - Migration: seed, old snapshot and old saved setup input all count as confirmed.
// - First bill lines, firstOrder once only, payment = shown total.
// - Funnel math (counts only), the light-tag lint, chat input validation.
// Run: npm test   (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FIRST_BILL_ALL_IN,
  FIRST_BILL_NOTHING,
  FIRST_BILL_PROMISE,
  OrdersError,
  allergiesConfirmed,
  billAddsUp,
  createOrdersService,
  lightTagProblems,
  toApiError,
  type OrdersErrorCode,
  type OrdersStateSnapshot,
} from "../src/index.ts";
import type { Customer, FirstPlate, MetricEvent, ReadyReorder } from "../src/types.ts";
import { createProfile, setupInfo, updateProfile } from "../../../apps/web/lib/profile.ts";
import { handle } from "../../../apps/web/lib/server/http.ts";
import { parseChatInput } from "../../../apps/web/lib/server/chat-input.ts";
import { readyResponse } from "../../../apps/web/lib/server/ready.ts";
import { cleanMetric, summarizeFunnel, summarizeMetrics, type TrackEvent } from "../../../apps/web/lib/track.ts";

const T0 = Date.parse("2026-12-23T13:00:00.000Z"); // 18:30 IST
const TULSI = "rst_tulsi-tiffin-room"; // Koramangala, open all day
const DOSA = [
  { dishId: "dsh_tt-masala-dosa", qty: 1 },
  { dishId: "dsh_tt-filter-coffee", qty: 1 },
]; // both veg, dairy only

function setup() {
  const clock = { t: T0 };
  const svc = createOrdersService({ now: () => clock.t, trackingSpeed: 10 });
  return { svc, clock };
}
type Svc = ReturnType<typeof setup>["svc"];

function throwsCode(fn: () => unknown, code: OrdersErrorCode) {
  assert.throws(fn, (e: unknown) => e instanceof OrdersError && e.code === code, `expected ${code}`);
}

/** Test-only: the live customer record inside the service (exportState shares it). */
function live(svc: Svc, id: string): Customer {
  const st = svc.exportState() as unknown as { customers: Map<string, Customer> };
  return st.customers.get(id)!;
}

function newcomer(svc: Svc, allergens: string[] | null = []) {
  return svc.createCustomer({ area: "Koramangala", diet: "veg", spiceLevel: 2, ...(allergens && { allergens: allergens as never }) });
}

// ---------------------------------------------------------------------------
describe("silence never equals no allergies: service", () => {
  test("createCustomer without allergens is unconfirmed, and buildCart refuses", () => {
    const { svc } = setup();
    const c = newcomer(svc, null);
    assert.equal(c.allergyCheck, undefined);
    assert.equal(allergiesConfirmed(c), false);
    throwsCode(() => svc.buildCart(c.id, TULSI, DOSA), "allergies_unconfirmed");
  });

  test("an empty allergens list is an answer: confirmed via setup, can order", () => {
    const { svc } = setup();
    const c = newcomer(svc, []);
    assert.deepEqual(c.tasteProfile.allergens, []);
    assert.equal(c.allergyCheck?.via, "setup");
    assert.ok(allergiesConfirmed(c));
    const q = svc.quote(svc.buildCart(c.id, TULSI, DOSA).id);
    assert.ok(q.bill.grandTotalPaise > 0);
  });

  test("quote, placeOrder and confirmOrder each hold the gate on their own", () => {
    const { svc } = setup();
    const c = newcomer(svc, []);
    const cart = svc.buildCart(c.id, TULSI, DOSA);
    const q = svc.quote(cart.id);
    const { order } = svc.placeOrder(q.id);
    const q2 = svc.quote(svc.buildCart(c.id, TULSI, DOSA).id);
    // Now pretend the answer was never given (e.g. a caller that skipped setup).
    delete live(svc, c.id).allergyCheck;
    throwsCode(() => svc.quote(cart.id), "allergies_unconfirmed");
    throwsCode(() => svc.placeOrder(q2.id), "allergies_unconfirmed");
    throwsCode(() => svc.placeOrder(q.id), "allergies_unconfirmed"); // even the retry path
    throwsCode(() => svc.confirmOrder(order.id, c.id), "allergies_unconfirmed");
    assert.equal(svc.getOrder(order.id, c.id)!.status, "awaiting_confirmation"); // no payment made
  });

  test("allergies_unconfirmed is HTTP 409", () => {
    const r = toApiError(new OrdersError("allergies_unconfirmed", "x"));
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, "allergies_unconfirmed");
  });

  test("answering later in the profile confirms (via profile); other patches do not", () => {
    const { svc } = setup();
    const c = newcomer(svc, null);
    svc.updateTasteProfile(c.id, { spiceLevel: 1 });
    assert.equal(svc.getCustomer(c.id)!.allergyCheck, undefined);
    const after = svc.updateTasteProfile(c.id, { allergens: ["peanut"] });
    assert.equal(after.allergyCheck?.via, "profile");
    svc.buildCart(c.id, TULSI, DOSA);
  });

  test("createCustomer rejects allergens that are not a list", () => {
    const { svc } = setup();
    throwsCode(() => svc.createCustomer({ area: "Koramangala", diet: "veg", allergens: "none" as never }), "bad_request");
  });
});

// ---------------------------------------------------------------------------
describe("silence never equals no allergies: HTTP and setup", () => {
  test("POST /api/customers without allergens -> 400; with [] -> created and confirmed", async () => {
    const { svc } = setup();
    const missing = await handle(() => Response.json(createProfile(svc, { diet: "veg" }), { status: 201 }));
    assert.equal(missing.status, 400);
    assert.equal(((await missing.json()) as { error: { code: string } }).error.code, "bad_request");
    const nul = await handle(() => Response.json(createProfile(svc, { diet: "veg", allergens: null }), { status: 201 }));
    assert.equal(nul.status, 400);
    const ok = await handle(() => Response.json(createProfile(svc, { allergens: [] }), { status: 201 }));
    assert.equal(ok.status, 201);
    const { customer } = (await ok.json()) as { customer: Customer };
    assert.equal(customer.allergyCheck?.via, "setup");
    assert.equal(customer.tasteProfile.diet, "non_veg"); // "Nothing, show me food" with no diet chip
    assert.equal(customer.tasteProfile.spiceLevel, 2); // medium
    assert.equal(customer.name, "You");
    assert.equal(customer.tasteProfile.usualBudgetPerPersonPaise, undefined);
  });

  test("area is optional and falls back to the area with the most kitchens in range", () => {
    const { svc } = setup();
    const info = setupInfo(svc);
    const best = Math.max(...info.areas.map((a) => a.kitchensInRange));
    const top = info.areas.filter((a) => a.kitchensInRange === best).map((a) => a.area);
    assert.equal(info.defaultArea, top[0]);
    // Round 15: Koramangala only, and every kitchen is in range of it.
    assert.equal(info.defaultArea, "Koramangala");
    assert.deepEqual(info.areas.map((a) => a.area), ["Koramangala"]);
    assert.equal(info.areas[0]!.kitchensInRange, info.areas[0]!.restaurants);
    const { customer } = createProfile(svc, { diet: "veg", allergens: ["peanut"] });
    assert.equal(customer.address.area, info.defaultArea);
    // "Change" can only pick an area we deliver to.
    assert.equal(updateProfile(svc, customer.id, { area: "Koramangala" }).customer.address.area, "Koramangala");
    throwsCode(() => updateProfile(svc, customer.id, { area: "Jayanagar" }), "bad_request");
  });

  test("the browser backend (static Pages build) uses the same gates", () => {
    // backend.ts uses bundler-style imports that node cannot load directly, so check its wiring:
    // it must route through the same tested functions and map the new error code to 409.
    const src = readFileSync(new URL("../../../apps/web/lib/browser/backend.ts", import.meta.url), "utf8");
    assert.match(src, /p\[0\] === "customers" && !p\[1\] && method === "POST"\) return createProfile\(orders, body\)/);
    assert.match(src, /input: parseChatInput\(body\.input\)/);
    assert.match(src, /return readyResponse\(agent, customer,/);
    assert.match(src, /allergies_unconfirmed: 409/);
    const http = readFileSync(new URL("../../../apps/web/lib/server/http.ts", import.meta.url), "utf8");
    assert.match(http, /allergies_unconfirmed: 409/);
    const route = readFileSync(new URL("../../../apps/web/app/api/chat/route.ts", import.meta.url), "utf8");
    assert.match(route, /input: parseChatInput\(body\.input\)/);
  });
});

// ---------------------------------------------------------------------------
describe("migration: people saved before round 9 count as confirmed", () => {
  test("seed (demo) customers are confirmed as legacy", () => {
    const { svc } = setup();
    for (const id of ["cus_demo", "cus_demo2"]) {
      const c = svc.getCustomer(id)!;
      assert.equal(c.allergyCheck?.via, "legacy", id);
    }
  });

  test("an old browser snapshot (no allergyCheck anywhere) comes back confirmed", () => {
    const a = setup();
    const c = newcomer(a.svc, ["sesame"]);
    const old = structuredClone(a.svc.exportState()) as unknown as { customers: Map<string, Customer>; orders: Map<string, { order: { firstOrder?: boolean } }> };
    for (const x of old.customers.values()) delete x.allergyCheck;
    delete (old as unknown as Record<string, unknown>).allergyAware; // saved by a build before round 9
    const b = setup();
    b.svc.importState(old as unknown as OrdersStateSnapshot);
    for (const x of [c.id, "cus_demo"]) assert.equal(b.svc.getCustomer(x)!.allergyCheck?.via, "legacy", x);
    assert.deepEqual(b.svc.getCustomer(c.id)!.tasteProfile.allergens, ["sesame"]);
    b.svc.buildCart(c.id, TULSI, DOSA);
  });

  test("a round 9 snapshot keeps silence: a customer who never answered is still unconfirmed after reload", () => {
    const a = setup();
    const c = newcomer(a.svc, null);
    const saved = structuredClone(a.svc.exportState());
    const b = setup();
    b.svc.importState(saved);
    assert.equal(b.svc.getCustomer(c.id)!.allergyCheck, undefined);
    throwsCode(() => b.svc.buildCart(c.id, TULSI, DOSA), "allergies_unconfirmed");
    assert.equal(b.svc.getCustomer("cus_demo")!.allergyCheck?.via, "legacy");
  });

  test("server restart replay: an old saved ProfileInput (always had allergens) re-creates a confirmed customer", () => {
    const { svc } = setup();
    // Shape the pre-round-9 client saved and re-sends after a restart (Chat.tsx).
    const saved = { name: "Asha", area: "Koramangala", diet: "veg", allergens: [], spiceLevel: 1, budgetRupees: 300 };
    const { customer } = createProfile(svc, JSON.parse(JSON.stringify(saved)));
    assert.equal(customer.allergyCheck?.via, "setup");
    assert.equal(customer.tasteProfile.usualBudgetPerPersonPaise, 30000);
    svc.buildCart(customer.id, TULSI, DOSA);
  });
});

// ---------------------------------------------------------------------------
describe("confident first pay", () => {
  function firstOrderFor(svc: Svc, customerId: string) {
    return svc.placeOrder(svc.quote(svc.buildCart(customerId, TULSI, DOSA).id).id);
  }

  test("first bill: three checked lines; the allergy line equals the profile", () => {
    const { svc } = setup();
    const c = newcomer(svc, ["peanut", "tree_nut"]);
    const { order, confirmation } = firstOrderFor(svc, c.id);
    assert.equal(order.firstOrder, true);
    assert.deepEqual(confirmation.firstBill, {
      allIn: FIRST_BILL_ALL_IN,
      allergies: "Allergies checked: peanuts, tree nuts ✓",
      promise: FIRST_BILL_PROMISE,
    });
    assert.ok(billAddsUp(confirmation.bill));
  });

  test("said nothing -> 'You told us: nothing to avoid'", () => {
    const { svc } = setup();
    const c = newcomer(svc, []);
    assert.equal(firstOrderFor(svc, c.id).confirmation.firstBill?.allergies, FIRST_BILL_NOTHING);
  });

  test("no first bill for a customer with history", () => {
    const { svc } = setup();
    const cart = svc.buildCart("cus_demo", TULSI, DOSA);
    const { order, confirmation } = svc.placeOrder(svc.quote(cart.id).id);
    assert.equal(order.firstOrder, false);
    assert.equal(confirmation.firstBill, undefined);
  });

  test("payment amount equals the total shown on the bill", () => {
    const { svc } = setup();
    const c = newcomer(svc, []);
    const { confirmation } = firstOrderFor(svc, c.id);
    const res = svc.confirmOrder(confirmation.orderId, c.id);
    assert.equal(res.payment.amountPaise, confirmation.bill.grandTotalPaise);
    assert.equal(res.firstOrder, true);
    assert.equal(res.order.status, "awaiting_payment"); // still needs the customer's own Pay
  });

  test("firstOrder is true once only, even with two orders open at once", () => {
    const { svc } = setup();
    const c = newcomer(svc, []);
    const a = firstOrderFor(svc, c.id);
    const b = firstOrderFor(svc, c.id);
    assert.equal(a.order.firstOrder, true);
    assert.equal(b.order.firstOrder, true); // nothing paid yet
    const pa = svc.confirmOrder(a.order.id, c.id);
    assert.equal(svc.simulatePayment(pa.payment.id, c.id, "success").order.firstOrder, true);
    const pb = svc.confirmOrder(b.order.id, c.id);
    assert.equal(pb.firstOrder, false);
    assert.equal(svc.simulatePayment(pb.payment.id, c.id, "success").order.firstOrder, false);
    // A third order: no first bill.
    const third = firstOrderFor(svc, c.id);
    assert.equal(third.order.firstOrder, false);
    assert.equal(third.confirmation.firstBill, undefined);
  });

  test("a failed first payment keeps it the first order", () => {
    const { svc } = setup();
    const c = newcomer(svc, []);
    const a = firstOrderFor(svc, c.id);
    const p1 = svc.confirmOrder(a.order.id, c.id);
    svc.simulatePayment(p1.payment.id, c.id, "failure");
    const p2 = svc.confirmOrder(a.order.id, c.id);
    assert.equal(p2.firstOrder, true);
    assert.equal(svc.simulatePayment(p2.payment.id, c.id, "success").order.firstOrder, true);
  });

  test("placeOrder re-checks the profile: an allergy added after the quote blocks the order", () => {
    const { svc } = setup();
    const c = newcomer(svc, []);
    const q = svc.quote(svc.buildCart(c.id, TULSI, DOSA).id);
    svc.updateTasteProfile(c.id, { allergens: ["dairy"] });
    throwsCode(() => svc.placeOrder(q.id), "allergen_conflict");
  });
});

// ---------------------------------------------------------------------------
describe("ready + first plate seam", () => {
  const plate = { reason: "x" } as unknown as FirstPlate;
  const usual = { kind: "usual" } as unknown as ReadyReorder;
  function agent(ready: ReadyReorder | null, calls: string[]) {
    return {
      ready: () => (calls.push("ready"), ready),
      firstPlate: () => (calls.push("first"), plate),
    };
  }

  test("ready wins: firstPlate is not even called", () => {
    const { svc } = setup();
    const calls: string[] = [];
    const c = newcomer(svc, []);
    assert.deepEqual(readyResponse(agent(usual, calls), c, new Date(T0)), { ready: usual, first: null });
    assert.deepEqual(calls, ["ready"]);
  });

  test("new confirmed customer gets the first plate", () => {
    const { svc } = setup();
    const calls: string[] = [];
    const c = newcomer(svc, []);
    assert.deepEqual(readyResponse(agent(null, calls), c, new Date(T0)), { ready: null, first: plate });
  });

  test("unconfirmed customer: first is null and the agent is never asked", () => {
    const { svc } = setup();
    const calls: string[] = [];
    const c = newcomer(svc, null);
    assert.deepEqual(readyResponse(agent(null, calls), c, new Date(T0)), { ready: null, first: null });
    assert.deepEqual(calls, ["ready"]);
  });

  test("customer with history: no first plate", () => {
    const { svc } = setup();
    const calls: string[] = [];
    assert.deepEqual(readyResponse(agent(null, calls), svc.getCustomer("cus_demo")!, new Date(T0)), { ready: null, first: null });
  });

  test("an agent build without firstPlate leaves `first` out", () => {
    const { svc } = setup();
    const c = newcomer(svc, []);
    assert.deepEqual(readyResponse({ ready: () => null }, c, new Date(T0)), { ready: null });
  });
});

// ---------------------------------------------------------------------------
describe("first-order funnel (device only, counts only)", () => {
  const ev = (s: string, m: MetricEvent): TrackEvent => ({ t: "2026-12-24T10:00:00.000Z", s, type: "metric", m });

  test("step counts, drop per step, new -> first paid %, median seconds", () => {
    const list: TrackEvent[] = [
      ...["a", "b", "c", "d"].map((s) => ev(s, { type: "setup_shown" })),
      ev("a", { type: "setup_done", answer: "nothing", allergenCount: 0 }),
      ev("b", { type: "setup_done", answer: "chose", allergenCount: 2 }),
      ev("c", { type: "setup_done", answer: "nothing", allergenCount: 0 }),
      ev("a", { type: "first_food_shown", via: "hero" }),
      ev("b", { type: "first_food_shown", via: "chat" }),
      ev("a", { type: "first_pick_accepted", source: "hero" }),
      ev("b", { type: "first_pick_accepted", source: "first_picks" }),
      ev("b", { type: "tweak_used", tweak: "cheaper" }),
      ev("a", { type: "bill_opened", first: true }),
      ev("b", { type: "bill_opened", first: true }),
      ev("b", { type: "bill_opened", first: false }), // not a first bill: not counted
      ev("a", { type: "paid", source: "hero", totalPaise: 23300, firstOrder: true, msFromFirstOpen: 40_000 }),
      ev("b", { type: "paid", source: "chat", totalPaise: 23300, firstOrder: true, msFromFirstOpen: 80_000 }),
      ev("b", { type: "paid", source: "chat", totalPaise: 23300, firstOrder: false }), // a second order: not counted
    ];
    const f = summarizeMetrics(list).funnel;
    assert.deepEqual(f.steps, [
      { step: "setup_shown", count: 4 },
      { step: "setup_done", count: 3, dropPct: 25 },
      { step: "first_food_shown", count: 2, dropPct: 33 },
      { step: "first_pick_accepted", count: 2, dropPct: 0 },
      { step: "bill_opened", count: 2, dropPct: 0 }, // tweaks are a side count, not a step
      { step: "paid", count: 2, dropPct: 0 },
    ]);
    assert.equal(f.newToFirstPaidPct, 50);
    assert.equal(f.medianSecondsToFirstPaid, 60);
    assert.equal(f.tweaksUsed, 1);
    assert.ok(f.steps.every((s) => (s.step as string) !== "tweak_used"), "a tweak is never a funnel step");
  });

  test("empty: no figures, zero counts", () => {
    const f = summarizeFunnel([]);
    assert.equal(f.newToFirstPaidPct, undefined);
    assert.equal(f.medianSecondsToFirstPaid, undefined);
    assert.equal(f.tweaksUsed, 0);
    assert.ok(f.steps.every((s) => s.count === 0 && s.dropPct === undefined));
  });

  test("funnel events hold counts only: allergen names and extra fields are stripped", () => {
    const sneaky = { type: "setup_done", answer: "chose", allergenCount: 2, allergens: ["peanut", "sesame"], name: "Asha" } as unknown as MetricEvent;
    assert.deepEqual(cleanMetric(sneaky), { type: "setup_done", answer: "chose", allergenCount: 2 });
    assert.equal(JSON.stringify(cleanMetric(sneaky)).includes("peanut"), false);
    assert.equal(cleanMetric({ type: "setup_done", answer: "maybe", allergenCount: 1 } as unknown as MetricEvent), undefined);
    assert.equal(cleanMetric({ type: "tweak_used", tweak: "spicier" } as unknown as MetricEvent), undefined);
    assert.deepEqual(cleanMetric({ type: "first_food_shown", via: "hero", dish: "Dosa" } as unknown as MetricEvent), { type: "first_food_shown", via: "hero" });
  });
});

// ---------------------------------------------------------------------------
describe("chat input validation (tweak, took, first_picks)", () => {
  test("accepts the three new inputs", () => {
    assert.deepEqual(parseChatInput({ type: "tweak", tweak: "lighter" }), { type: "tweak", tweak: "lighter" });
    assert.deepEqual(parseChatInput({ type: "first_picks", excludeDishId: "dsh_x" }), { type: "first_picks", excludeDishId: "dsh_x" });
    assert.deepEqual(parseChatInput({ type: "first_picks" }), { type: "first_picks" });
    assert.deepEqual(parseChatInput({ type: "took", fields: { diet: "veg", budgetPaise: 60000, spice: 1, people: 2 } }), {
      type: "took",
      fields: { diet: "veg", budgetPaise: 60000, spice: 1, people: 2 },
    });
  });

  test("a took input never carries allergens or unknown fields", () => {
    const got = parseChatInput({ type: "took", fields: { diet: "jain", allergens: [], avoid: ["peanut"] } });
    assert.deepEqual(got, { type: "took", fields: { diet: "jain" } });
  });

  test("rejects bad values with bad_request", () => {
    for (const bad of [
      { type: "tweak", tweak: "spicier" },
      { type: "took", fields: { spice: 7 } },
      { type: "took", fields: { budgetPaise: -1 } },
      { type: "took", fields: { people: 0 } },
      { type: "took" },
      { type: "nope" },
    ])
      assert.throws(() => parseChatInput(bad), (e: unknown) => (e as { code?: string }).code === "bad_request", JSON.stringify(bad));
  });
});

// ---------------------------------------------------------------------------
describe("light tag lint", () => {
  test("light excludes party, serves > 2 and fried names", () => {
    const d = (over: object) => ({ id: "dsh_x", name: "Curd Rice", tags: ["light"], serves: 1, ...over });
    assert.deepEqual(lightTagProblems(d({})), []);
    assert.equal(lightTagProblems(d({ tags: ["light", "party"] })).length, 1);
    assert.equal(lightTagProblems(d({ serves: 4 })).length, 1);
    assert.equal(lightTagProblems(d({ name: "Jain Fried Rice" })).length, 1);
    assert.deepEqual(lightTagProblems(d({ tags: ["party"], serves: 4, name: "Fried Rice" })), []); // not tagged light
  });
});
