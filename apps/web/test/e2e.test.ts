// End-to-end: the main flow through our own API routes, in rules mode (no ANTHROPIC_API_KEY).
// Needs the app running. Fastest:
//   AGENT_MODE=rules TRACKING_SPEED=300 npm run dev            (repo root)
//   npm run test:e2e -w @newworld/web                          (another terminal)
// BASE_URL (default http://localhost:3000), E2E_WAIT_MS (default 360000) for delivery.
import { test } from "node:test";
import assert from "node:assert/strict";
import type {
  ApiError,
  Bill,
  ChatResponse,
  ConfirmOrderResponse,
  GetCustomerResponse,
  GetOrderResponse,
  HealthResponse,
  NudgeResponse,
  SimulatePaymentResponse,
} from "@newworld/orders/types";
import type { LearnedResponse } from "../lib/server/learned.ts";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const WAIT_MS = Number(process.env.E2E_WAIT_MS ?? 360_000);
const CUSTOMER = "cus_demo";

async function req<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}
const ok = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const r = await req<T | ApiError>(method, path, body);
  assert.equal(r.status, 200, `${method} ${path} -> ${r.status} ${JSON.stringify(r.json)}`);
  return r.json as T;
};

function assertBill(b: Bill) {
  for (const v of Object.values(b)) if (typeof v === "number") assert.ok(Number.isInteger(v), "money is integer paise");
  const shown = [...Object.values(b).filter((v): v is number => typeof v === "number"), ...b.taxLines.map((t) => t.amountPaise)];
  for (const v of shown) assert.equal(v % 100, 0, `customers see whole rupees only, got ${v} paise`);
  assert.equal(b.taxesPaise, b.taxLines.reduce((n, t) => n + t.amountPaise, 0), "taxes = sum of tax lines");
  assert.equal(
    b.grandTotalPaise,
    b.itemTotalPaise + b.deliveryFeePaise + b.packagingFeePaise + b.platformFeePaise + b.taxesPaise,
    "grand total is the exact sum",
  );
}

test("main flow: message → options → choose → confirm → pay (fail, then succeed) → delivered", { timeout: WAIT_MS + 60_000 }, async () => {
  await req("POST", "/api/dev/reset");

  const health = await ok<HealthResponse>("GET", "/api/health");
  assert.equal(health.agentMode, "rules", "run the e2e in rules mode (no key, or AGENT_MODE=rules)");

  const before = await ok<GetCustomerResponse>("GET", `/api/customers/${CUSTOMER}`);
  const historyBefore = before.customer.orderHistory.length;

  // 1. Message → options
  const chat = await ok<ChatResponse>("POST", "/api/chat", {
    customerId: CUSTOMER,
    input: { type: "text", text: "Dinner for two under ₹800, medium spicy" },
  });
  assert.equal(chat.mode, "rules");
  assert.ok(chat.reply.text.length > 0);
  const options = chat.reply.options ?? [];
  assert.ok(options.length >= 1 && options.length <= 2, `expected 1–2 options, got ${options.length}`);
  for (const o of options) assertBill(o.bill);
  const pick = options[0]!;

  // 2. Tap → confirmation card, same numbers as the card
  const chosen = await ok<ChatResponse>("POST", "/api/chat", {
    customerId: CUSTOMER,
    conversationId: chat.conversationId,
    input: { type: "choose_option", optionId: pick.optionId },
  });
  const card = chosen.reply.confirmation;
  assert.ok(card, "choose_option returns a confirmation card");
  assertBill(card.bill);
  assert.equal(card.bill.grandTotalPaise, pick.bill.grandTotalPaise, "confirmation total = option total");

  // 3. Pay tap → pending simulated payment for the exact grand total
  const c1 = await ok<ConfirmOrderResponse>("POST", `/api/orders/${card.orderId}/confirm`, { customerId: CUSTOMER });
  assert.equal(c1.order.status, "awaiting_payment");
  assert.equal(c1.payment.status, "pending");
  assert.equal(c1.payment.method, "upi_simulated");
  assert.equal(c1.payment.amountPaise, card.bill.grandTotalPaise);

  // 4. Simulated failure, then retry and succeed
  const failed = await ok<SimulatePaymentResponse>("POST", `/api/payments/${c1.payment.id}/simulate`, {
    customerId: CUSTOMER,
    outcome: "failure",
  });
  assert.equal(failed.order.status, "payment_failed");
  const again = await req<ApiError>("POST", `/api/payments/${c1.payment.id}/simulate`, { customerId: CUSTOMER, outcome: "success" });
  assert.equal(again.status, 409, "a completed payment cannot be simulated twice");
  assert.equal(again.json.error.code, "payment_not_pending");

  const c2 = await ok<ConfirmOrderResponse>("POST", `/api/orders/${card.orderId}/confirm`, { customerId: CUSTOMER });
  const paid = await ok<SimulatePaymentResponse>("POST", `/api/payments/${c2.payment.id}/simulate`, {
    customerId: CUSTOMER,
    outcome: "success",
  });
  assert.equal(paid.payment.status, "succeeded");

  // 5. Poll like the UI (every 3 s) until delivered
  const seen = new Set<string>();
  const deadline = Date.now() + WAIT_MS;
  let status = paid.order.status;
  while (status !== "delivered") {
    assert.ok(Date.now() < deadline, `not delivered within ${WAIT_MS} ms (last: ${status}); set TRACKING_SPEED higher`);
    await new Promise((r) => setTimeout(r, 3000));
    const { order } = await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${CUSTOMER}`);
    status = order.status;
    for (const e of order.timeline) {
      assert.ok(e.message.length > 0, "every tracking event has customer-facing text");
      seen.add(e.status);
    }
  }
  for (const s of ["paid", "preparing", "picked_up", "delivered"]) assert.ok(seen.has(s), `timeline has ${s}`);

  // 6. Delivered order joins the history (so it can become "the usual")
  const after = await ok<GetCustomerResponse>("GET", `/api/customers/${CUSTOMER}`);
  assert.equal(after.customer.orderHistory.length, historyBefore + 1);
  assert.equal(after.customer.orderHistory[0]?.orderId, card.orderId);
});

test("2030 open: one proactive guess, Yes opens the confirmation card and never pays", async () => {
  await req("POST", "/api/dev/reset");
  // Seeded history: masala dosa + filter coffee, 4 times, all at 19:30 IST. 20:00 IST is a confident guess.
  const evening = await ok<NudgeResponse>("GET", `/api/customers/${CUSTOMER}/nudge?now=2026-12-26T14:30:00.000Z`);
  const n = evening.nudge;
  assert.ok(n, "a confident habit gives one card");
  assert.ok(n.why.length > 0 && n.question.endsWith("?"));
  assert.ok(Number.isInteger(n.grandTotalPaise) && n.grandTotalPaise > 0 && n.grandTotalPaise % 100 === 0);

  // Not from 1 to 6 am, and no card for a customer with no habit at that hour.
  const night = await ok<NudgeResponse>("GET", `/api/customers/${CUSTOMER}/nudge?now=2026-12-26T21:30:00.000Z`);
  assert.equal(night.nudge, null, "no card at 3 am");
  const morning = await ok<NudgeResponse>("GET", `/api/customers/${CUSTOMER}/nudge?now=2026-12-26T04:30:00.000Z`);
  assert.equal(morning.nudge, null, "a weak guess is worse than silence");

  // Yes = reorder_usual: a confirmation card with the same total, order not yet confirmed or paid.
  const yes = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, input: { type: "reorder_usual", usualId: n.usualId } });
  const card = yes.reply.confirmation;
  assert.ok(card, "Yes opens the confirmation card");
  assertBill(card.bill);
  assert.equal(card.bill.grandTotalPaise, n.grandTotalPaise, "card total = proactive total");
  const { order } = await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${CUSTOMER}`);
  assert.equal(order.status, "awaiting_confirmation", "nothing is paid without a tap");
  assert.equal(order.paymentId, undefined);
});

test("learned panel: read, edit in place, forget (allergies stay)", async () => {
  await req("POST", "/api/dev/reset");
  const first = await ok<LearnedResponse>("GET", `/api/customers/${CUSTOMER}/learned`);
  assert.ok(first.learned.favourites.length > 0, "favourites learned from orders");
  assert.ok(first.learned.favourites.every((f) => f.source.length > 0), "every item says where it came from");
  assert.deepEqual(first.learned.allergens, ["peanut"]);

  const add = await ok<LearnedResponse>("PATCH", `/api/customers/${CUSTOMER}/learned`, { addAvoid: "Mushrooms" });
  assert.equal(add.said, "Got it. No more mushrooms.");
  const item = add.learned.avoid.find((a) => a.label === "Mushrooms");
  assert.ok(item && item.source === "you told me");
  const cust = await ok<GetCustomerResponse>("GET", `/api/customers/${CUSTOMER}`);
  assert.ok(cust.customer.tasteProfile.dislikes.includes("mushrooms"), "edit applies to the taste profile at once");

  const spice = await ok<LearnedResponse>("PATCH", `/api/customers/${CUSTOMER}/learned`, { spiceLevel: 3 });
  assert.equal(spice.learned.spice.level, 3);
  const budget = await ok<LearnedResponse>("PATCH", `/api/customers/${CUSTOMER}/learned`, { budget: { minPaise: 30000, maxPaise: 50000 } });
  assert.deepEqual([budget.learned.budget?.minPaise, budget.learned.budget?.maxPaise], [30000, 50000]);
  const bad = await req<ApiError>("PATCH", `/api/customers/${CUSTOMER}/learned`, { spiceLevel: 9 });
  assert.equal(bad.status, 400);

  const gone = await ok<LearnedResponse>("POST", `/api/customers/${CUSTOMER}/learned/forget`, {});
  assert.equal(gone.learned.favourites.length, 0);
  assert.equal(gone.learned.avoid.length, 0);
  assert.deepEqual(gone.learned.allergens, ["peanut"], "allergies are never forgotten by accident");
  const after = await ok<NudgeResponse>("GET", `/api/customers/${CUSTOMER}/nudge?now=2026-12-26T14:30:00.000Z`);
  assert.equal(after.nudge, null, "no guesses after forgetting");
  await req("POST", "/api/dev/reset");
});

test("card edits: removing a dish re-quotes the rest and never orders; replies say what allergies left out", async () => {
  await req("POST", "/api/dev/reset");
  const chat = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, input: { type: "text", text: "Dinner for two under ₹900" } });
  const cust = await ok<GetCustomerResponse>("GET", `/api/customers/${CUSTOMER}`);
  if (cust.customer.tasteProfile.allergens.length) assert.match(chat.reply.filtered ?? "", /^Left out /, "allergy filter is said in one line");
  const card = chat.reply.options?.find((o) => o.dishes.length > 1);
  assert.ok(card, "a card with two or more dishes");
  const gone = card.dishes[card.dishes.length - 1]!;
  const res = await ok<ChatResponse>("POST", "/api/chat", {
    customerId: CUSTOMER,
    conversationId: chat.conversationId,
    input: { type: "remove_dish", optionId: card.optionId, dishId: gone.dishId },
  });
  const next = res.reply.options?.[0];
  assert.ok(next && !next.dishes.some((d) => d.dishId === gone.dishId), "dish removed");
  assertBill(next.bill);
  assert.equal(res.reply.confirmation, undefined, "a removal never opens payment");
  const bad = await req<ApiError>("POST", "/api/chat", { customerId: CUSTOMER, conversationId: chat.conversationId, input: { type: "remove_dish", optionId: card.optionId } });
  assert.equal(bad.status, 400);
  await req("POST", "/api/dev/reset");
});

test("API errors use the ApiError shape", async () => {
  const bad = await req<ApiError>("POST", "/api/chat", { customerId: CUSTOMER, input: { type: "nope" } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "bad_request");
  const nobody = await req<ApiError>("POST", "/api/chat", { customerId: "cus_nobody", input: { type: "text", text: "hi" } });
  assert.equal(nobody.status, 404, "unknown customer is a 404");
  assert.equal(nobody.json.error.code, "not_found");
  const missing = await req<ApiError>("GET", `/api/orders/ord_does-not-exist?customerId=${CUSTOMER}`);
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error.code, "not_found");
});
