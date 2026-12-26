// Round 8 (decision 0005, build plan 0005): door moment + taste notes, small-group gate,
// history credit and minutesEarly, snapshot round-trip, local launch metrics.
// Run: npm test   (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  GROUP_SHARED_LABEL,
  OrdersError,
  createOrdersService,
  type GroupAssignment,
  type GroupRequest,
  type OrdersErrorCode,
} from "../src/index.ts";
import { summarizeMetrics, type TrackEvent } from "../../../apps/web/lib/track.ts";

const T0 = Date.parse("2026-12-23T13:00:00.000Z"); // 18:30 IST
const MIN = 60_000;
const ME = "cus_demo"; // veg, peanut allergy, Koramangala
const NONVEG = "cus_demo2"; // non-veg, shellfish allergy, Koramangala

function setup() {
  const clock = { t: T0 };
  const svc = createOrdersService({ now: () => clock.t, trackingSpeed: 10 });
  return { svc, clock };
}
type Svc = ReturnType<typeof setup>["svc"];

function throwsCode(fn: () => unknown, code: OrdersErrorCode) {
  assert.throws(fn, (e: unknown) => e instanceof OrdersError && e.code === code, `expected ${code}`);
}

function quoteDosa(svc: Svc) {
  const cart = svc.buildCart(ME, "rst_tulsi-tiffin-room", [
    { dishId: "dsh_tt-masala-dosa", qty: 1 },
    { dishId: "dsh_tt-filter-coffee", qty: 1 },
  ]);
  return svc.quote(cart.id);
}

function paidOrder(svc: Svc) {
  const { order } = svc.placeOrder(quoteDosa(svc).id);
  const { payment } = svc.confirmOrder(order.id, ME);
  svc.simulatePayment(payment.id, ME, "success");
  return order;
}

function deliveredOrder(svc: Svc, clock: { t: number }) {
  const order = paidOrder(svc);
  clock.t += 30 * MIN; // speed 10: well past the ETA
  const o = svc.getOrder(order.id, ME)!;
  assert.equal(o.status, "delivered");
  return o;
}

// ---------------------------------------------------------------------------
describe("door moment", () => {
  test("loved makes a note on the main dish, newest first", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    const res = svc.answerDoor(ME, o.id, { kind: "loved" });
    assert.ok(res.note);
    assert.equal(res.note.kind, "loved");
    assert.equal(res.note.dishId, "dsh_tt-masala-dosa"); // the main, not the coffee
    assert.equal(res.note.restaurantId, "rst_tulsi-tiffin-room");
    assert.deepEqual(res.note.source, { type: "door", orderId: o.id });
    assert.match(res.note.id, /^tn_/);
    assert.match(res.message, /Masala Dosa/i);
    assert.deepEqual(svc.getTasteNotes(ME), [res.note]);
    assert.equal(svc.getOrder(o.id, ME)!.doorAnswer?.kind, "loved");
  });

  test("not for me keeps the reason", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    const res = svc.answerDoor(ME, o.id, { kind: "not_for_me", reason: "too_spicy" });
    assert.equal(res.note?.kind, "notForMe");
    assert.equal(res.note?.reason, "too_spicy");
  });

  test("something wrong records the answer and writes no note", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    const res = svc.answerDoor(ME, o.id, { kind: "something_wrong" });
    assert.equal(res.note, undefined);
    assert.deepEqual(svc.getTasteNotes(ME), []);
    assert.equal(svc.getOrder(o.id, ME)!.doorAnswer?.kind, "something_wrong");
    // The report flow still works after it.
    assert.ok(svc.reportIssue(ME, o.id, "spilled").creditPaise > 0);
  });

  test("answering twice is already_reported", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    svc.answerDoor(ME, o.id, { kind: "loved" });
    throwsCode(() => svc.answerDoor(ME, o.id, { kind: "not_for_me" }), "already_reported");
    assert.equal(svc.getTasteNotes(ME).length, 1);
  });

  test("not delivered yet is not_delivered; someone else's order is not_found", () => {
    const { svc } = setup();
    const o = paidOrder(svc);
    throwsCode(() => svc.answerDoor(ME, o.id, { kind: "loved" }), "not_delivered");
    throwsCode(() => svc.answerDoor(NONVEG, o.id, { kind: "loved" }), "not_found");
    throwsCode(() => svc.answerDoor(ME, "ord_nope", { kind: "loved" }), "not_found");
  });

  test("bad answers are bad_request", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    throwsCode(() => svc.answerDoor(ME, o.id, { kind: "meh" } as never), "bad_request");
    throwsCode(() => svc.answerDoor(ME, o.id, { kind: "not_for_me", reason: "too_cold" } as never), "bad_request");
    throwsCode(() => svc.answerDoor(ME, o.id, undefined as never), "bad_request");
    assert.equal(svc.getOrder(o.id, ME)!.doorAnswer, undefined); // a bad answer uses nothing up
  });

  test("notes never change diet or allergens", () => {
    const { svc, clock } = setup();
    const before = structuredClone(svc.getCustomer(ME)!.tasteProfile);
    const o = deliveredOrder(svc, clock);
    svc.answerDoor(ME, o.id, { kind: "not_for_me", reason: "too_spicy" });
    const after = svc.getCustomer(ME)!.tasteProfile;
    assert.equal(after.diet, before.diet);
    assert.deepEqual(after.allergens, before.allergens);
    assert.equal(after.jain, before.jain);
    assert.equal(after.vegan, before.vegan);
    // And the service still refuses an unsafe cart after any note.
    throwsCode(() => svc.buildCart(ME, "rst_saffron-handi", [{ dishId: "dsh_sh-chicken-dum", qty: 1 }]), "allergen_conflict");
  });
});

describe("taste notes", () => {
  test("delete removes the note and returns what is left; unknown is not_found", () => {
    const { svc, clock } = setup();
    const a = deliveredOrder(svc, clock);
    const b = deliveredOrder(svc, clock);
    const na = svc.answerDoor(ME, a.id, { kind: "loved" }).note!;
    const nb = svc.answerDoor(ME, b.id, { kind: "not_for_me" }).note!;
    assert.deepEqual(svc.getTasteNotes(ME).map((n) => n.id), [nb.id, na.id]);
    const left = svc.deleteTasteNote(ME, nb.id);
    assert.deepEqual(left.map((n) => n.id), [na.id]);
    assert.deepEqual(svc.getTasteNotes(ME).map((n) => n.id), [na.id]);
    throwsCode(() => svc.deleteTasteNote(ME, nb.id), "not_found");
    throwsCode(() => svc.deleteTasteNote(NONVEG, na.id), "not_found"); // not theirs
    throwsCode(() => svc.getTasteNotes("cus_nobody"), "not_found");
  });

  test("returned notes are copies", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    svc.answerDoor(ME, o.id, { kind: "loved" });
    svc.getTasteNotes(ME)[0]!.dishId = "dsh_hacked";
    assert.equal(svc.getTasteNotes(ME)[0]!.dishId, "dsh_tt-masala-dosa");
  });

  test("snapshot round-trip keeps notes and door answers", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    const note = svc.answerDoor(ME, o.id, { kind: "loved" }).note!;
    const snap = svc.exportState();
    const other = createOrdersService({ now: () => clock.t, trackingSpeed: 10 });
    other.importState(snap);
    assert.deepEqual(other.getTasteNotes(ME), [note]);
    throwsCode(() => other.answerDoor(ME, o.id, { kind: "loved" }), "already_reported");
  });

  test("an older snapshot with no notes imports with none", () => {
    const { svc, clock } = setup();
    deliveredOrder(svc, clock);
    const snap = svc.exportState() as unknown as Record<string, unknown>;
    delete snap.notes;
    const other = createOrdersService({ now: () => clock.t, trackingSpeed: 10 });
    other.importState(snap as never);
    assert.deepEqual(other.getTasteNotes(ME), []);
    assert.equal(other.getCustomer(ME)!.orderHistory.length, svc.getCustomer(ME)!.orderHistory.length);
  });
});

describe("delivered order extras", () => {
  test("minutesEarly is set on delivery: ETA's latest minute minus the actual, in demo minutes", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    assert.equal(typeof o.minutesEarly, "number");
    assert.equal(o.minutesEarly, o.eta.maxMinutes - o.eta.minMinutes);
  });

  test("history keeps the pre-credit total and the credit used", () => {
    const { svc, clock } = setup();
    const first = deliveredOrder(svc, clock);
    svc.reportIssue(ME, first.id, "late"); // credit in the wallet
    const second = deliveredOrder(svc, clock);
    const credit = second.bill.creditPaise;
    assert.ok(credit && credit > 0);
    const h = svc.getCustomer(ME)!.orderHistory.find((e) => e.orderId === second.id)!;
    assert.equal(h.creditPaise, credit);
    assert.equal(h.grandTotalPaise, second.bill.grandTotalPaise + credit);
    const h1 = svc.getCustomer(ME)!.orderHistory.find((e) => e.orderId === first.id)!;
    assert.equal(h1.creditPaise, undefined);
  });
});

// ---------------------------------------------------------------------------
describe("checkGroupCart: the one hard group gate", () => {
  const four: GroupRequest = {
    size: 4,
    diners: [
      { label: "1 veg", count: 1, diet: "veg" },
      { label: "3 others", count: 3 },
    ],
  };
  const goodLines: GroupAssignment[] = [
    { dishId: "dsh_sh-veg-dum", qty: 1, forLabel: "1 veg", checks: [] },
    { dishId: "dsh_sh-chicken-dum", qty: 3, forLabel: "3 others", checks: [] },
  ];

  test("veg dish for the veg diner passes, with the checks for the trust sheet", () => {
    const { svc } = setup();
    const checks = svc.checkGroupCart(NONVEG, goodLines, four);
    assert.ok(checks.every((c) => c.ok));
    assert.ok(checks.some((c) => c.kind === "diet" && c.label === "Veg — for the veg diner"));
    assert.ok(checks.some((c) => c.kind === "allergy" && c.label === "No shellfish — for everyone"));
    assert.ok(checks.some((c) => /Sized for 4/.test(c.label)));
  });

  test("a non-veg dish for the veg diner is rejected", () => {
    const { svc } = setup();
    const lines = [{ ...goodLines[0]!, dishId: "dsh_sh-chicken-dum" }, goodLines[1]!];
    throwsCode(() => svc.checkGroupCart(NONVEG, lines, four), "bad_request");
    // An egg dish is not veg either.
    throwsCode(() => svc.checkGroupCart(NONVEG, [{ ...goodLines[0]!, dishId: "dsh_sh-egg-biryani" }, goodLines[1]!], four), "bad_request");
  });

  test("a shared dish must suit every diner", () => {
    const { svc } = setup();
    assert.ok(svc.checkGroupCart(NONVEG, [...goodLines, { dishId: "dsh_sh-raita", qty: 2, forLabel: GROUP_SHARED_LABEL, checks: [] }], four).length);
    throwsCode(
      () => svc.checkGroupCart(NONVEG, [...goodLines, { dishId: "dsh_sh-chicken-65", qty: 1, forLabel: GROUP_SHARED_LABEL, checks: [] }], four),
      "bad_request",
    );
  });

  test("Jain and vegan diners get only matching dishes", () => {
    const { svc } = setup();
    const jain: GroupRequest = { size: 2, diners: [{ label: "1 Jain", count: 1, jain: true }, { label: "1 other", count: 1 }] };
    const other: GroupAssignment = { dishId: "dsh_sh-chicken-dum", qty: 1, forLabel: "1 other", checks: [] };
    throwsCode(() => svc.checkGroupCart(NONVEG, [{ dishId: "dsh_sh-veg-dum", qty: 1, forLabel: "1 Jain", checks: [] }, other], jain), "bad_request");
    // Round 23: a drink alone no longer feeds the Jain diner; servings must be covered by a Jain main.
    assert.ok(svc.checkGroupCart(NONVEG, [{ dishId: "dsh_sh-jain-paneer-biryani", qty: 1, forLabel: "1 Jain", checks: [] }, { dishId: "dsh_sh-lime-soda", qty: 1, forLabel: "1 Jain", checks: [] }, other], jain).length);
    const vegan: GroupRequest = { size: 2, diners: [{ label: "1 vegan", count: 1, vegan: true }, { label: "1 other", count: 1 }] };
    throwsCode(() => svc.checkGroupCart(NONVEG, [{ dishId: "dsh_sh-veg-dum", qty: 1, forLabel: "1 vegan", checks: [] }], vegan), "bad_request"); // dairy
  });

  test("size outside 2-20 (round 23; was 2-6), or diners that don't add up, is bad_request", () => {
    const { svc } = setup();
    throwsCode(() => svc.checkGroupCart(NONVEG, goodLines, { size: 21, diners: [{ label: "1 veg", count: 1, diet: "veg" }, { label: "3 others", count: 20 }] }), "bad_request");
    throwsCode(() => svc.checkGroupCart(NONVEG, goodLines, { size: 1, diners: [{ label: "1 veg", count: 1, diet: "veg" }] }), "bad_request");
    throwsCode(() => svc.checkGroupCart(NONVEG, goodLines, { ...four, size: 5 }), "bad_request");
    throwsCode(() => svc.checkGroupCart(NONVEG, [{ ...goodLines[0]!, forLabel: "the dog" }], four), "bad_request");
  });

  test("profile allergies apply to everyone", () => {
    const { svc } = setup();
    const lines: GroupAssignment[] = [{ dishId: "dsh_cg-chilli-garlic-prawns", qty: 4, forLabel: "3 others", checks: [] }];
    throwsCode(() => svc.checkGroupCart(NONVEG, lines, four), "allergen_conflict");
  });

  test("budget is checked against the quote's grand total", () => {
    const { svc } = setup();
    const cart = svc.buildCart(NONVEG, "rst_saffron-handi", goodLines.map(({ dishId, qty }) => ({ dishId, qty })));
    const q = svc.quote(cart.id);
    const total = q.bill.grandTotalPaise;
    const ok = svc.checkGroupCart(NONVEG, goodLines, { ...four, budgetPaise: total }, q);
    assert.ok(ok.some((c) => c.kind === "budget" && c.ok));
    throwsCode(() => svc.checkGroupCart(NONVEG, goodLines, { ...four, budgetPaise: total - 100 }, q), "bad_request");
    // A quote for different dishes does not pass.
    const five: GroupRequest = { size: 5, diners: [{ label: "1 veg", count: 2, diet: "veg" }, { label: "3 others", count: 3 }] };
    throwsCode(() => svc.checkGroupCart(NONVEG, [{ ...goodLines[0]!, qty: 2 }, goodLines[1]!], five, q), "bad_request");
    // The customer's own veg profile applies to the whole table: chicken fails for a veg customer.
    throwsCode(() => svc.checkGroupCart(ME, goodLines, four), "allergen_conflict");
    // Someone else's quote is not_found.
    throwsCode(() => svc.checkGroupCart(ME, [goodLines[0]!, { ...goodLines[1]!, dishId: "dsh_sh-veg-dum" }], four, q), "not_found");
  });
});

// ---------------------------------------------------------------------------
describe("local launch metrics", () => {
  const at = (iso: string, s: string, m: Extract<TrackEvent, { type: "metric" }>["m"]): TrackEvent => ({ t: iso, s, type: "metric", m });

  test("empty log: counts only", () => {
    const sum = summarizeMetrics([], T0);
    const zero = { setup_shown: 0, setup_done: 0, first_food_shown: 0, tweak_used: 0, bill_opened: 0, dish_question: 0, dismissed: 0, undo_dismiss: 0 };
    assert.deepEqual(sum.counts, { first_message: 0, first_pick_accepted: 0, paid: 0, reorder: 0, door_answer: 0, ...zero });
    assert.deepEqual(Object.keys(sum).sort(), ["counts", "funnel"]); // round 9 adds the funnel; no figures yet
  });

  test("median time, first pick accepted, reorder within 30 days", () => {
    const d = (day: number) => new Date(Date.parse("2026-11-01T12:00:00Z") + day * 86_400_000).toISOString();
    const list: TrackEvent[] = [
      at(d(0), "a", { type: "first_message" }),
      at(d(0), "a", { type: "first_pick_accepted", source: "chat" }),
      at(d(0), "a", { type: "paid", source: "chat", msFromFirstMessage: 40_000, totalPaise: 20300 }),
      at(d(10), "b", { type: "first_message" }),
      at(d(10), "b", { type: "paid", source: "chat", msFromFirstMessage: 90_000, totalPaise: 20300 }),
      at(d(12), "c", { type: "first_pick_accepted", source: "ready" }),
      at(d(12), "c", { type: "reorder", via: "ready" }),
      at(d(12), "c", { type: "paid", source: "ready", msFromFirstMessage: 20_000, totalPaise: 20300 }),
      at(d(12), "c", { type: "door_answer", kind: "loved" }),
      { t: d(12), s: "c", type: "tap", name: "x" },
    ];
    const now = Date.parse(d(20));
    const sum = summarizeMetrics(list, now);
    assert.equal(sum.medianSecondsToOrder, 40);
    assert.equal(sum.firstPickAcceptedPct, 67); // sessions a, c of a, b, c
    // Paid d0 -> d10 (yes), d10 -> d12 (yes), d12 has no follow-up and is only 8 days old: left out.
    assert.equal(sum.reorderWithin30dPct, 100);
    assert.deepEqual(sum.counts, {
      first_message: 2, first_pick_accepted: 2, paid: 3, reorder: 1, door_answer: 1,
      setup_shown: 0, setup_done: 0, first_food_shown: 0, tweak_used: 0, bill_opened: 0,
      dish_question: 0, dismissed: 0, undo_dismiss: 0, // round 11
    });
    // 40 days later the last order counts as "no reorder".
    assert.equal(summarizeMetrics(list, Date.parse(d(60))).reorderWithin30dPct, 67);
  });
});
