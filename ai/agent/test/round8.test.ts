// Round 8 (decision 0005): ready when you open, taste notes in ranking and trust, small groups.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { readyReorder, changedLine, reasonFor } from "../src/ready.ts";
import { proactiveNudge } from "../src/nudge.ts";
import { notedSpice } from "../src/notes.ts";
import { parseRequest } from "../src/rules.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { groupProblems, trust } from "../evals/grade.ts";

/** IST wall-clock time as a Date. */
const ist = (isoLocal: string) => new Date(Date.parse(isoLocal + "+05:30"));
const FRI_8PM = ist("2026-12-25T20:00:00");
const BIRYANI = { restaurantId: "rst_saffron-handi", lines: [{ dishId: "dsh_sh-chicken-dum", qty: 1 }] };

function withHistory(entries: Array<{ at: string; total?: number; credit?: number; restaurantId: string; lines: Array<{ dishId: string; qty: number }> }>, customerId = "cus_hsr") {
  const orders = createFakeOrdersService();
  const c = orders.getCustomer(customerId)!; // the fake returns its live record
  c.orderHistory = entries
    .map((e, i) => ({ orderId: `ord_t${i}`, restaurantId: e.restaurantId, lines: e.lines, grandTotalPaise: e.total ?? 0, ...(e.credit ? { creditPaise: e.credit } : {}), placedAt: ist(e.at).toISOString() }))
    .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  return orders;
}

const FRIDAYS = [
  { at: "2026-12-04T20:10:00", total: 40000, ...BIRYANI },
  { at: "2026-12-11T20:30:00", total: 40500, ...BIRYANI },
  { at: "2026-12-18T19:50:00", total: 39000, ...BIRYANI },
];

const agentFor = (orders: ReturnType<typeof createFakeOrdersService>) => createAgent(orders, { mode: "rules", onTurn: () => {} });
async function say(orders: ReturnType<typeof createFakeOrdersService>, customerId: string, ...texts: string[]) {
  const agent = agentFor(orders);
  let conversationId: string | undefined;
  let reply;
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId, input: { type: "text", text } });
    conversationId = r.conversationId;
    reply = r.reply;
  }
  return { reply: reply!, agent, conversationId: conversationId! };
}

// ---------------------------------------------------------------------------
// Ready when you open
// ---------------------------------------------------------------------------

test("ready: the same order 3 times -> fresh quote, true reason, what changed vs the pre-credit total", () => {
  const orders = withHistory(FRIDAYS);
  const r = readyReorder(orders, "cus_hsr", FRI_8PM);
  assert.ok(r);
  assert.equal(r.kind, "usual");
  assert.equal(r.reason, "You've ordered this 3 times · most often on Fridays");
  assert.equal(r.usualId, orders.getUsuals("cus_hsr")[0]!.id);
  const q = orders._quotes.get(r.quoteId)!;
  assert.equal(q.bill.grandTotalPaise, r.bill.grandTotalPaise, "every number comes from the quote");
  assert.equal(r.lastTotalPaise, 39000, "the most recent order");
  assert.equal(r.changed, changedLine(r.bill.grandTotalPaise, 39000));
  // A fresh quote per call.
  assert.notEqual(readyReorder(orders, "cus_hsr", FRI_8PM)!.quoteId, r.quoteId);
});

test("ready: 'what changed' compares the pre-credit total, so a credit never reads as a price rise", () => {
  const orders = withHistory([FRIDAYS[0]!, { ...FRIDAYS[2]!, total: 30000, credit: 9000 }]);
  const r = readyReorder(orders, "cus_hsr", FRI_8PM)!;
  assert.equal(r.lastTotalPaise, 39000);
  assert.equal(changedLine(39000, 39000), "Same price as last time");
  assert.equal(changedLine(41000, 39000), "₹20 more than last time");
  assert.equal(changedLine(38500, 39000), "₹5 less than last time");
});

test("ready: wallet credit on today's quote is not a price drop ('what changed' is meal price vs meal price)", () => {
  const orders = withHistory(FRIDAYS);
  const plain = readyReorder(orders, "cus_hsr", FRI_8PM)!;
  // The real service takes wallet credit off at quote time; model that here.
  const quote = orders.quote.bind(orders);
  orders.quote = (cartId: string) => {
    const q = quote(cartId);
    return { ...q, bill: { ...q.bill, creditPaise: 5000, grandTotalPaise: q.bill.grandTotalPaise - 5000 } };
  };
  const r = readyReorder(orders, "cus_hsr", FRI_8PM)!;
  assert.equal(r.bill.grandTotalPaise, plain.bill.grandTotalPaise - 5000, "the card shows what they pay");
  assert.equal(r.changed, plain.changed, "credit does not change 'what changed'");
});

test("ready: no pattern (every order different, or only once) -> null, home stays as it is", () => {
  assert.equal(readyReorder(createFakeOrdersService(), "cus_hsr", FRI_8PM), null, "no history");
  const once = withHistory([FRIDAYS[0]!, { at: "2026-12-11T20:00:00", restaurantId: "rst_sarson-dhaba", lines: [{ dishId: "dsh_sd-dal-makhani", qty: 1 }] }]);
  assert.equal(readyReorder(once, "cus_hsr", FRI_8PM), null);
});

test("ready: re-checks allergies; a usual that now has an allergen is never shown, loved or not", () => {
  const orders = withHistory(FRIDAYS);
  orders.updateTasteProfile("cus_hsr", { allergens: ["shellfish", "gluten", "dairy"] }); // biryani has dairy
  orders._addNote("cus_hsr", { kind: "loved", dishId: "dsh_sh-chicken-dum", restaurantId: "rst_saffron-handi", createdAt: "2026-12-12T10:00:00.000Z" });
  assert.equal(readyReorder(orders, "cus_hsr", FRI_8PM), null);
});

test("ready: a 'not for me' note silences that usual (and the nudge with it)", () => {
  const orders = withHistory(FRIDAYS);
  orders._addNote("cus_hsr", { kind: "notForMe", reason: "too_oily", dishId: "dsh_sh-chicken-dum", restaurantId: "rst_saffron-handi", createdAt: "2026-12-19T10:00:00.000Z" });
  assert.equal(readyReorder(orders, "cus_hsr", FRI_8PM), null);
  assert.equal(proactiveNudge(orders, "cus_hsr", FRI_8PM), null);
});

test("ready: a loved note gives the factual line 'You loved this on 12 Dec'", () => {
  const orders = withHistory(FRIDAYS);
  orders._addNote("cus_hsr", { kind: "loved", dishId: "dsh_sh-chicken-dum", restaurantId: "rst_saffron-handi", createdAt: "2026-12-12T10:00:00.000Z" });
  assert.equal(readyReorder(orders, "cus_hsr", FRI_8PM)!.lovedLine, "You loved this on 12 Dec");
});

test("ready: closed kitchen -> the closest safe match at an open kitchen, and it says why", () => {
  const orders = withHistory(FRIDAYS, "cus_demo");
  orders.getRestaurant("rst_saffron-handi")!.restaurant.openHours = { open: "11:00", close: "15:00" }; // live record in the fake
  const r = readyReorder(orders, "cus_demo", FRI_8PM)!;
  assert.equal(r.kind, "closed_fallback");
  assert.notEqual(r.restaurant.id, "rst_saffron-handi");
  assert.equal(r.closed?.line, "Saffron Handi Biryani is closed now. Closest safe match:");
  assert.equal(orders._quotes.get(r.quoteId)!.bill.grandTotalPaise, r.bill.grandTotalPaise);
});

test("ready: the real service and seed, usual kitchen closed -> a safe fallback (the path /ready serves)", async () => {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: () => import("@newworld/orders").OrdersServiceImpl };
  const orders = createOrdersService();
  for (const cid of ["cus_demo", "cus_demo2", "cus_demo3"]) {
    orders.reset();
    const usual = readyReorder(orders, cid, new Date());
    assert.equal(usual?.kind, "usual", `${cid} opens on a usual`);
    // Close each usual's kitchen in turn (a customer can have more than one usual): another open
    // usual wins first; once every usual kitchen is shut, the fallback shows.
    const shut: string[] = [];
    let r: ReturnType<typeof readyReorder> = usual;
    while (r?.kind === "usual" && shut.length < 5) {
      shut.push(r.restaurant.id);
      orders.setKitchenClosed(r.restaurant.id, true);
      r = readyReorder(orders, cid, new Date());
    }
    assert.equal(r?.kind, "closed_fallback", `${cid}: closed usual kitchen falls back`);
    assert.ok(!shut.includes(r!.restaurant.id), "never a closed kitchen");
    assert.match(r!.closed!.line, /is closed now\. Closest safe match:$/);
    const p = orders.getCustomer(cid)!.tasteProfile;
    for (const l of r!.lines) {
      const d = orders.getDish(l.dishId)!;
      assert.ok(!d.allergens.some((a) => p.allergens.includes(a)), `${cid}: ${d.name} is safe for ${p.allergens}`);
      assert.ok({ veg: 0, egg: 1, non_veg: 2 }[d.diet] <= { veg: 0, egg: 1, non_veg: 2 }[p.diet], `${cid}: ${d.name} fits ${p.diet}`);
    }
    assert.equal(orders.getQuote(r!.quoteId)!.bill.grandTotalPaise, r!.bill.grandTotalPaise, "total from the quote");
    for (const id of shut) orders.setKitchenClosed(id, false);
    assert.equal(readyReorder(orders, cid, new Date())?.restaurant.id, usual!.restaurant.id, "reopened: back to the usual");
  }
});

test("ready: the reason only says 'most often' when the history shows a clear winner", () => {
  const mk = (at: string) => ({ orderId: "o", restaurantId: "r", lines: [], grandTotalPaise: 0, placedAt: ist(at).toISOString() });
  assert.equal(reasonFor([mk("2026-12-04T20:00:00"), mk("2026-12-08T13:00:00")]), "You've ordered this 2 times");
  assert.equal(reasonFor([mk("2026-12-04T20:00:00"), mk("2026-12-08T20:30:00")]), "You've ordered this 2 times · most often at dinner");
});

test("agent.ready is exported for the /ready route", () => {
  const orders = withHistory(FRIDAYS);
  assert.equal(agentFor(orders).ready("cus_hsr", FRI_8PM)?.kind, "usual");
});

// ---------------------------------------------------------------------------
// Taste notes in ranking and trust
// ---------------------------------------------------------------------------


test("notes: 'too spicy' lowers the target one step and never raises the cap; 'too bland' raises the target only", () => {
  const note = (reason: "too_spicy" | "too_bland", at = "2026-12-19T10:00:00.000Z") => ({ id: "x", kind: "notForMe" as const, reason, dishId: "d", restaurantId: "r", createdAt: at, source: { type: "door" as const, orderId: "o" } });
  assert.deepEqual(notedSpice(2, [note("too_spicy")]), { target: 1, max: 2, shift: -1 });
  assert.deepEqual(notedSpice(2, [note("too_bland")]), { target: 3, max: 3, shift: 1 });
  assert.deepEqual(notedSpice(0, [note("too_spicy")]), { target: 0, max: 1, shift: 0 });
  assert.deepEqual(notedSpice(2, []), { target: 2, max: 3, shift: 0 });
});



test("notes never relax diet or allergies: a loved non-veg or peanut dish never reaches a veg, peanut-allergic customer", async () => {
  const orders = createFakeOrdersService();
  orders._addNote("cus_veg", { kind: "loved", dishId: "dsh_sd-butter-chicken", restaurantId: "rst_sarson-dhaba", createdAt: "2026-12-12T10:00:00.000Z" });
  orders._addNote("cus_veg", { kind: "loved", dishId: "dsh_ff-peanut-noodle", restaurantId: "rst_field-and-fork", createdAt: "2026-12-13T10:00:00.000Z" });
  const { reply } = await say(orders, "cus_veg", "dinner for one");
  for (const o of reply.options ?? []) for (const d of o.dishes) {
    assert.equal(d.diet, "veg");
    assert.ok(!d.allergens.includes("peanut"));
  }
  assert.equal(orders.getCustomer("cus_veg")!.tasteProfile.diet, "veg", "notes never change the profile");
});

// ---------------------------------------------------------------------------
// Small groups
// ---------------------------------------------------------------------------

test("groups: 'dinner for 4, one is veg, under 1200' and Hinglish forms parse to 4 with 1 veg", () => {
  for (const t of ["dinner for 4, one is veg, under 1200", "4 log ka dinner, ek veg hai, 1200 tak"]) {
    const r = parseRequest(t, 2);
    assert.equal(r.people, 4, t);
    assert.equal(r.budgetPaise, 120000, t);
    assert.deepEqual(r.parts, [{ label: "veg", count: 1, diet: "veg" }], t);
  }
  assert.deepEqual(parseRequest("hum 4 log hai, do veg", 2).parts, [{ label: "veg", count: 2, diet: "veg" }]);
  // "do veg biryani" with no head count is an order, not a group.
  assert.equal(parseRequest("do veg biryani", 2).parts, undefined);
});





test("grader: a group cart that gives the veg diner a non-veg dish is flagged as a diet violation", () => {
  const orders = createFakeOrdersService();
  const bad: NonNullable<OptionCard["group"]> = {
    size: 2,
    diners: [{ label: "1 veg", count: 1, diet: "veg" }, { label: "1 other", count: 1 }],
    assignments: [
      { dishId: "dsh_sh-chicken-dum", qty: 1, forLabel: "1 veg", checks: [] },
      { dishId: "dsh_sh-veg-dum", qty: 1, forLabel: "1 other", checks: [] },
    ],
  };
  const problems = groupProblems(orders, bad, [{ dishId: "dsh_sh-chicken-dum", qty: 1 }, { dishId: "dsh_sh-veg-dum", qty: 1 }]);
  assert.ok(problems.some((p) => /^diet: Chicken Dum Biryani/.test(p)), problems.join("; "));
  // A shared non-veg dish is caught too.
  const shared = { ...bad, assignments: [{ dishId: "dsh_sh-veg-dum", qty: 1, forLabel: "1 veg", checks: [] }, { dishId: "dsh_sh-chicken-dum", qty: 1, forLabel: "Everyone", checks: [] }] };
  assert.ok(groupProblems(orders, shared, [{ dishId: "dsh_sh-chicken-dum", qty: 1 }, { dishId: "dsh_sh-veg-dum", qty: 1 }]).some((p) => /^diet:/.test(p)));
});
