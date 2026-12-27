// Round 4: "Fix it in one tap" (wallet credit) and tracking data. docs/decisions/0003.
// Run: npm test   (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  OrdersError,
  applyCredit,
  computeBill,
  creditForIssue,
  createOrdersService,
  type Bill,
  type OrdersErrorCode,
} from "../src/index.ts";

const T0 = Date.parse("2026-12-23T13:00:00.000Z"); // 18:30 IST
const MIN = 60_000;
const ME = "cus_demo";

function setup() {
  const clock = { t: T0 };
  const svc = createOrdersService({ now: () => clock.t, trackingSpeed: 10 });
  return { svc, clock };
}
type Svc = ReturnType<typeof setup>["svc"];

function throwsCode(fn: () => unknown, code: OrdersErrorCode) {
  assert.throws(fn, (e: unknown) => e instanceof OrdersError && e.code === code);
}

/** Dosa + filter coffee at Tulsi: items ₹109 (round 29b prices: 69 + 40), delivery ₹25, packaging ₹10, taxes ₹11 = ₹155. */
function quoteUsual(svc: Svc, customerId = ME) {
  const cart = svc.buildCart(customerId, "rst_tulsi-tiffin-room", [
    { dishId: "dsh_tt-masala-dosa", qty: 1 },
    { dishId: "dsh_tt-filter-coffee", qty: 1 },
  ]);
  return svc.quote(cart.id);
}

function pay(svc: Svc, quoteId: string, outcome: "success" | "failure" = "success", customerId = ME) {
  const { order } = svc.placeOrder(quoteId);
  const { payment } = svc.confirmOrder(order.id, customerId);
  return svc.simulatePayment(payment.id, customerId, outcome);
}

function deliveredOrder(svc: Svc, clock: { t: number }) {
  const { order } = pay(svc, quoteUsual(svc).id);
  clock.t += 30 * MIN; // speed 10: 30 real minutes is 300 demo minutes, well past the ETA
  const o = svc.getOrder(order.id, ME)!;
  assert.equal(o.status, "delivered");
  return o;
}

function assertCreditedBill(b: Bill) {
  assert.equal(
    b.grandTotalPaise,
    b.itemTotalPaise + b.deliveryFeePaise + b.packagingFeePaise + b.platformFeePaise + b.taxesPaise - (b.creditPaise ?? 0),
  );
  assert.ok(b.grandTotalPaise >= 0 && b.grandTotalPaise % 100 === 0);
  if (b.creditPaise !== undefined) assert.ok(b.creditPaise > 0 && b.creditPaise % 100 === 0);
}

// ---------------------------------------------------------------------------
describe("credit rules (pure)", () => {
  const bill = computeBill({ itemTotalPaise: 15500, packagingFeePaise: 1000, distanceKm: 2 });

  test("missing, wrong, spilled, quality: 50% of the item total, rounded up to a whole rupee", () => {
    for (const k of ["missing_item", "wrong_item", "spilled", "quality"] as const) assert.equal(creditForIssue(k, bill), 7800);
  });

  test("late: the delivery fee + ₹50", () => {
    assert.equal(creditForIssue("late", bill), bill.deliveryFeePaise + 5000);
  });

  test("never more than the order was worth", () => {
    const tiny = { ...bill, itemTotalPaise: 100, deliveryFeePaise: 2500, grandTotalPaise: 3000 };
    assert.equal(creditForIssue("late", tiny), 3000);
    // An order partly paid with credit is still worth its pre-credit total.
    const credited = applyCredit(bill, 5000);
    assert.equal(creditForIssue("missing_item", credited), 7800);
  });

  test("applyCredit: caps at the grand total, keeps taxes on pre-credit amounts, omits zero", () => {
    const some = applyCredit(bill, 5000);
    assert.equal(some.creditPaise, 5000);
    assert.equal(some.grandTotalPaise, bill.grandTotalPaise - 5000);
    assert.deepEqual(some.taxLines, bill.taxLines);
    assert.equal(some.taxesPaise, bill.taxesPaise);
    assertCreditedBill(some);
    const all = applyCredit(bill, 1_000_000);
    assert.equal(all.creditPaise, bill.grandTotalPaise);
    assert.equal(all.grandTotalPaise, 0);
    const none = applyCredit(some, 0);
    assert.equal("creditPaise" in none, false);
    assert.deepEqual(none, bill);
  });
});

// ---------------------------------------------------------------------------
describe("reportIssue", () => {
  test("delivered order: instant credit into the wallet, with a plain message", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    assert.deepEqual(svc.getWallet(ME), { balancePaise: 0, entries: [] });
    const r = svc.reportIssue(ME, o.id, "missing_item", "  No coffee in the bag  ");
    assert.equal(r.creditPaise, 5500);
    assert.equal(r.walletPaise, 5500);
    assert.match(r.message, /₹55 is in your wallet/);
    const w = svc.getWallet(ME);
    assert.equal(w.balancePaise, 5500);
    assert.equal(w.entries.length, 1);
    assert.equal(w.entries[0]!.amountPaise, 5500);
    assert.equal(w.entries[0]!.orderId, o.id);
    assert.match(w.entries[0]!.reason, /Missing item/);
    const after = svc.getOrder(o.id, ME)!;
    assert.deepEqual(after.issue, { kind: "missing_item", creditPaise: 5500, at: new Date(clock.t).toISOString(), note: "No coffee in the bag" });
  });

  test("late: delivery fee + ₹50", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    assert.equal(svc.reportIssue(ME, o.id, "late").creditPaise, o.bill.deliveryFeePaise + 5000);
  });

  test("only once per order", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    svc.reportIssue(ME, o.id, "spilled");
    throwsCode(() => svc.reportIssue(ME, o.id, "spilled"), "already_reported");
    throwsCode(() => svc.reportIssue(ME, o.id, "late"), "already_reported");
    assert.equal(svc.getWallet(ME).balancePaise, 5500);
  });

  test("only a delivered order", () => {
    const { svc } = setup();
    const { order } = svc.placeOrder(quoteUsual(svc).id);
    throwsCode(() => svc.reportIssue(ME, order.id, "missing_item"), "not_delivered");
    const { payment } = svc.confirmOrder(order.id, ME);
    svc.simulatePayment(payment.id, ME, "success");
    throwsCode(() => svc.reportIssue(ME, order.id, "late"), "not_delivered"); // paid, still on its way
    assert.equal(svc.getWallet(ME).balancePaise, 0);
  });

  test("only the order's own customer; unknown orders look the same", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    throwsCode(() => svc.reportIssue("cus_demo2", o.id, "missing_item"), "not_found");
    throwsCode(() => svc.reportIssue(ME, "ord_nope", "missing_item"), "not_found");
    assert.equal(svc.getWallet("cus_demo2").balancePaise, 0);
    // The owner can still report after someone else tried.
    assert.equal(svc.reportIssue(ME, o.id, "quality").creditPaise, 5500);
    throwsCode(() => svc.getWallet("cus_nobody"), "not_found");
  });

  test("bad kind or note is a bad request and changes nothing", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    throwsCode(() => svc.reportIssue(ME, o.id, "cold" as never), "bad_request");
    throwsCode(() => svc.reportIssue(ME, o.id, "late", 42 as never), "bad_request");
    assert.equal(svc.reportIssue(ME, o.id, "late", "x".repeat(1000)).creditPaise > 0, true);
    assert.equal(svc.getOrder(o.id, ME)!.issue!.note!.length, 280);
  });
});

// ---------------------------------------------------------------------------
describe("wallet on the next bill", () => {
  test("the next quote uses the credit automatically; spent only when the payment succeeds", () => {
    const { svc, clock } = setup();
    const o = deliveredOrder(svc, clock);
    svc.reportIssue(ME, o.id, "missing_item"); // ₹55
    const q = quoteUsual(svc);
    assert.equal(q.bill.creditPaise, 5500);
    assert.equal(q.bill.grandTotalPaise, 15500 - 5500);
    assertCreditedBill(q.bill);
    // Quoting is free: two open quotes both show the credit, the wallet is untouched.
    assert.equal(quoteUsual(svc).bill.creditPaise, 5500);
    assert.equal(svc.getWallet(ME).balancePaise, 5500);

    const { order } = svc.placeOrder(q.id);
    assert.equal(order.bill.creditPaise, 5500);
    const { payment } = svc.confirmOrder(order.id, ME);
    assert.equal(payment.amountPaise, 10000, "UPI amount is the total after credit");
    assert.equal(svc.getWallet(ME).balancePaise, 5500, "not spent before payment");
    const paid = svc.simulatePayment(payment.id, ME, "success");
    assert.match(paid.order.timeline.at(-1)!.message, /plus ₹55 from your credit/);
    const w = svc.getWallet(ME);
    assert.equal(w.balancePaise, 0);
    assert.deepEqual(
      w.entries.map((e) => e.amountPaise),
      [-5500, 5500],
    );
    assert.equal(w.entries[0]!.orderId, order.id);
    // Replaying the success does not spend twice.
    svc.simulatePayment(payment.id, ME, "success");
    assert.equal(svc.getWallet(ME).balancePaise, 0);
    // Nothing left: the next quote has no credit line.
    assert.equal("creditPaise" in quoteUsual(svc).bill, false);
  });

  test("a failed payment spends nothing; the retry still uses the credit", () => {
    const { svc, clock } = setup();
    svc.reportIssue(ME, deliveredOrder(svc, clock).id, "late"); // ₹75
    const { order } = svc.placeOrder(quoteUsual(svc).id);
    const a = svc.confirmOrder(order.id, ME);
    svc.simulatePayment(a.payment.id, ME, "failure");
    assert.equal(svc.getWallet(ME).balancePaise, 7500);
    const b = svc.confirmOrder(order.id, ME);
    assert.equal(b.payment.amountPaise, 15500 - 7500);
    svc.simulatePayment(b.payment.id, ME, "success");
    assert.equal(svc.getWallet(ME).balancePaise, 0);
  });

  test("an expired payment spends nothing", () => {
    const { svc, clock } = setup();
    svc.reportIssue(ME, deliveredOrder(svc, clock).id, "late");
    const { order } = svc.placeOrder(quoteUsual(svc).id);
    svc.confirmOrder(order.id, ME);
    clock.t += 11 * MIN;
    assert.equal(svc.getOrder(order.id, ME)!.status, "cancelled");
    assert.equal(svc.getWallet(ME).balancePaise, 7500);
    assert.equal(quoteUsual(svc).bill.creditPaise, 7500);
  });

  test("two open bills cannot spend the same credit twice", () => {
    const { svc, clock } = setup();
    svc.reportIssue(ME, deliveredOrder(svc, clock).id, "late"); // ₹75
    const a = svc.placeOrder(quoteUsual(svc).id).order;
    const b = svc.placeOrder(quoteUsual(svc).id).order;
    assert.equal(a.bill.creditPaise, 7500);
    assert.equal(b.bill.creditPaise, 7500);
    const pa = svc.confirmOrder(a.id, ME); // holds ₹75
    const pb = svc.confirmOrder(b.id, ME); // nothing left to hold: full price, and the order says so
    assert.equal(pa.payment.amountPaise, 8000);
    assert.equal(pb.payment.amountPaise, 15500);
    assert.equal(pb.order.bill.creditPaise, undefined);
    assert.match(pb.order.timeline.at(-2)!.message, /credit was used on another order/);
    svc.simulatePayment(pa.payment.id, ME, "success");
    svc.simulatePayment(pb.payment.id, ME, "success");
    assert.equal(svc.getWallet(ME).balancePaise, 0);
  });

  test("credit is per customer", () => {
    const { svc, clock } = setup();
    svc.reportIssue(ME, deliveredOrder(svc, clock).id, "late");
    const other = svc.quote(svc.buildCart("cus_demo2", "rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-masala-dosa", qty: 1 }]).id);
    assert.equal(other.bill.creditPaise, undefined);
  });
});

// ---------------------------------------------------------------------------
describe("tracking data (item 5)", () => {
  test("deliveredAt is set from the clock-derived timeline; rider has a fake masked phone", () => {
    const { svc, clock } = setup();
    const { order } = pay(svc, quoteUsual(svc).id);
    assert.match(order.rider!.phoneMasked, /^\+91 9•••• ••\d{3}$/);
    assert.equal(order.deliveredAt, undefined);
    clock.t += 30 * MIN;
    const o = svc.getOrder(order.id, ME)!;
    const ev = o.timeline.find((e) => e.status === "delivered")!;
    assert.equal(o.deliveredAt, ev.at);
    assert.ok(Date.parse(o.deliveredAt!) <= clock.t);
  });

  test("fast demo speed still delivers in about a minute, with deliveredAt", () => {
    const { svc, clock } = setup();
    const { order } = svc.placeOrder(quoteUsual(svc).id);
    const { payment } = svc.confirmOrder(order.id, ME);
    svc.simulatePaymentAt(payment.id, ME, "success", "fast");
    clock.t += 61_000;
    const o = svc.getOrder(order.id, ME)!;
    assert.equal(o.status, "delivered");
    assert.ok(o.deliveredAt);
  });
});

// ---------------------------------------------------------------------------
test("old saved state (before round 4) loads: empty wallet, masked phone and deliveredAt filled in", () => {
  const { svc, clock } = setup();
  const delivered = deliveredOrder(svc, clock);
  const { order: open } = pay(svc, quoteUsual(svc).id); // paid, not yet delivered
  // Simulate a pre-round-4 snapshot: no wallets, no phoneMasked, no deliveredAt.
  const snap = structuredClone(svc.exportState()) as unknown as Record<string, unknown> & {
    orders: Map<string, { order: { rider?: { phoneMasked?: string }; deliveredAt?: string } }>;
  };
  delete snap.wallets;
  for (const rec of snap.orders.values()) {
    delete rec.order.rider?.phoneMasked;
    delete rec.order.deliveredAt;
  }
  // Through JSON like the browser build's localStorage (Maps tagged).
  const replacer = (_k: string, v: unknown) => (v instanceof Map ? { __map: [...v.entries()] } : v);
  const reviver = (_k: string, v: unknown) =>
    v && typeof v === "object" && Array.isArray((v as { __map?: unknown }).__map) ? new Map((v as { __map: [unknown, unknown][] }).__map) : v;
  const old = JSON.parse(JSON.stringify(snap, replacer), reviver);

  const svc2 = createOrdersService({ now: () => clock.t, trackingSpeed: 10 });
  svc2.importState(old);
  assert.deepEqual(svc2.getWallet(ME), { balancePaise: 0, entries: [] });
  const d = svc2.getOrder(delivered.id, ME)!;
  assert.equal(d.deliveredAt, d.timeline.find((e) => e.status === "delivered")!.at);
  assert.match(d.rider!.phoneMasked, /^\+91 9/);
  assert.match(svc2.getOrder(open.id, ME)!.rider!.phoneMasked, /^\+91 9/);
  // And the new features work on old orders.
  assert.equal(svc2.reportIssue(ME, delivered.id, "missing_item").creditPaise, 5500);
  assert.equal(svc2.quote(svc2.buildCart(ME, "rst_tulsi-tiffin-room", [{ dishId: "dsh_tt-masala-dosa", qty: 1 }]).id).bill.creditPaise, 5500);
});

// Review r4 (Carmack): a bill fully covered by credit is a ₹0 payment that succeeds like any other.
test("credit covers the whole bill: ₹0 payment, wallet debited on success, history keeps what it was worth", () => {
  const { svc, clock } = setup();
  const big = svc.quote(
    svc.buildCart(ME, "rst_tulsi-tiffin-room", [
      { dishId: "dsh_tt-masala-dosa", qty: 4 },
      { dishId: "dsh_tt-filter-coffee", qty: 4 },
    ]).id,
  );
  const first = pay(svc, big.id).order;
  clock.t += 30 * MIN;
  const r = svc.reportIssue(ME, first.id, "missing_item");
  assert.ok(r.creditPaise > 15500, `credit ${r.creditPaise} covers the ₹155 usual`);

  const q = quoteUsual(svc);
  assert.equal(q.bill.creditPaise, 15500);
  assert.equal(q.bill.grandTotalPaise, 0);
  assertCreditedBill(q.bill);
  const { order } = svc.placeOrder(q.id);
  const { payment } = svc.confirmOrder(order.id, ME);
  assert.equal(payment.amountPaise, 0);
  const paid = svc.simulatePayment(payment.id, ME, "success");
  assert.equal(paid.payment.status, "succeeded");
  assert.equal(svc.getWallet(ME).balancePaise, r.creditPaise - 15500);

  clock.t += 30 * MIN;
  assert.equal(svc.getOrder(order.id, ME)!.status, "delivered");
  const hist = svc.getCustomer(ME)!.orderHistory.find((h) => h.orderId === order.id);
  assert.equal(hist?.grandTotalPaise, 15500, "history and Order again show what it was worth, not ₹0");
});
