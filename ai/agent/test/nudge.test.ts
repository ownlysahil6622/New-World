// Proactive nudge: at most one suggestion from time, day and history, or nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { proactiveNudge, slotOf } from "../src/nudge.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";

/** IST wall-clock time as a Date. */
const ist = (isoLocal: string) => new Date(Date.parse(isoLocal + "+05:30"));

function withHistory(entries: Array<{ at: string; restaurantId: string; lines: Array<{ dishId: string; qty: number }> }>, customerId = "cus_hsr") {
  const orders = createFakeOrdersService();
  const c = orders.getCustomer(customerId)!; // the fake returns its live record
  c.orderHistory = entries
    .map((e, i) => ({ orderId: `ord_t${i}`, restaurantId: e.restaurantId, lines: e.lines, grandTotalPaise: 40000, placedAt: ist(e.at).toISOString() }))
    .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  return orders;
}

const BIRYANI = { restaurantId: "rst_saffron-handi", lines: [{ dishId: "dsh_sh-chicken-dum", qty: 1 }] };
// Fridays: 4, 11 and 18 Dec 2026.
const FRIDAY_DINNERS = [
  { at: "2026-12-04T20:10:00", ...BIRYANI },
  { at: "2026-12-11T20:30:00", ...BIRYANI },
  { at: "2026-12-18T19:50:00", ...BIRYANI },
];

test("Friday 8 pm with two or more Friday biryani dinners -> 'Friday, 8 pm — your usual ...?'", () => {
  const orders = withHistory(FRIDAY_DINNERS);
  const n = proactiveNudge(orders, "cus_hsr", ist("2026-12-25T20:05:00"));
  assert.ok(n);
  assert.equal(n.text, "Friday, 8 pm — your usual Chicken Dum Biryani?");
  assert.equal(n.slot, "dinner");
  assert.match(n.why, /3 Friday dinners/);
  assert.equal(n.usualId, orders.getUsuals("cus_hsr")[0]!.id, "the tap reorders that usual");
});

test("same time, different weekday with only two dinners: nothing (weak guess is worse than silence)", () => {
  const orders = withHistory(FRIDAY_DINNERS.slice(0, 2));
  assert.equal(proactiveNudge(orders, "cus_hsr", ist("2026-12-23T20:05:00")), null); // Wednesday
});

test("three dinners of the same usual on any days -> 'Dinner time — ...'", () => {
  const orders = withHistory(FRIDAY_DINNERS);
  const n = proactiveNudge(orders, "cus_hsr", ist("2026-12-23T20:05:00")); // Wednesday
  assert.equal(n?.text, "Dinner time — your usual Chicken Dum Biryani?");
});

test("no nudge at 3 am, at breakfast for a dinner habit, or after already ordering this slot today", () => {
  const orders = withHistory(FRIDAY_DINNERS);
  assert.equal(proactiveNudge(orders, "cus_hsr", ist("2026-12-25T03:00:00")), null);
  assert.equal(proactiveNudge(orders, "cus_hsr", ist("2026-12-25T08:30:00")), null);
  const fed = withHistory([...FRIDAY_DINNERS, { at: "2026-12-25T19:15:00", ...BIRYANI }]);
  assert.equal(proactiveNudge(fed, "cus_hsr", ist("2026-12-25T20:30:00")), null);
});

test("never nudges a usual the customer can no longer eat", () => {
  // Kabir is allergic to gluten: a Chicken 65 habit (egg, gluten) is never suggested.
  const orders = withHistory(FRIDAY_DINNERS.map((e) => ({ ...e, lines: [{ dishId: "dsh_sh-chicken-65", qty: 1 }] })));
  assert.equal(proactiveNudge(orders, "cus_hsr", ist("2026-12-25T20:05:00")), null);
});

test("unknown customer or no history: null; deterministic for the same input", () => {
  const orders = createFakeOrdersService();
  assert.equal(proactiveNudge(orders, "cus_nobody", new Date()), null);
  assert.equal(proactiveNudge(orders, "cus_hsr", ist("2026-12-25T20:05:00")), null);
  const o2 = withHistory(FRIDAY_DINNERS);
  const at = ist("2026-12-25T20:05:00");
  assert.deepEqual(proactiveNudge(o2, "cus_hsr", at), proactiveNudge(o2, "cus_hsr", at));
});

test("agent.nudge() exposes it, with no model call", () => {
  const orders = withHistory(FRIDAY_DINNERS);
  let calls = 0;
  const client = { messages: { create: async () => (calls++, {}) } } as never;
  const agent = createAgent(orders, { mode: "claude", client, onTurn: () => {} });
  assert.ok(agent.nudge("cus_hsr", ist("2026-12-25T20:05:00")));
  assert.equal(calls, 0);
});

test("slots", () => {
  assert.equal(slotOf(7), "breakfast");
  assert.equal(slotOf(13), "lunch");
  assert.equal(slotOf(17), "snack");
  assert.equal(slotOf(20), "dinner");
  assert.equal(slotOf(23), null);
  assert.equal(slotOf(2), null);
});

test("a restaurant open all day (00:00–00:00) is open, as in the order service", () => {
  const orders = withHistory(FRIDAY_DINNERS);
  const r = orders.getRestaurant("rst_saffron-handi")!.restaurant;
  r.openHours = { open: "00:00", close: "00:00" };
  assert.ok(proactiveNudge(orders, "cus_hsr", ist("2026-12-25T20:05:00")));
});
