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
  assert.ok(options.length >= 1 && options.length <= 7, `expected 1–7 options (decision 0004), got ${options.length}`);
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
  // Round 16 review: a named two-dish order (a burger no longer drags kulchas along, so "dinner for two" may
  // now be all one-dish cards); the removal path is what this test is about.
  const chat = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, input: { type: "text", text: "2 butter naan and dal makhani" } });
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

// ---------- Round 3: Explore → cart → pay, orders history, and the usage log ----------
import type { CartQuoteResponse, CatalogueResponse, CheckoutResponse, OrdersListResponse } from "../lib/shop.ts";

test("explore: catalogue marks what the profile hides; cart → bill → pay; one restaurant per cart", async () => {
  await req("POST", "/api/dev/reset");
  const cat = await ok<CatalogueResponse>("GET", `/api/catalogue?customerId=${CUSTOMER}`);
  assert.ok(cat.restaurants.length >= 10, "every restaurant is browsable");
  assert.ok(cat.cuisines.length >= 10, "cuisines to browse by");
  assert.deepEqual(cat.profile.allergens, ["peanut"]);
  for (const r of cat.restaurants) {
    assert.ok(r.eta.minMinutes > 0 && r.distanceKm >= 0, "each restaurant has ETA and distance");
    for (const d of r.dishes) {
      if (d.diet !== "veg") assert.ok(d.hiddenFor, `${d.name}: non-veg is hidden for a vegetarian`);
      else if (d.allergens.includes("peanut")) assert.match(d.hiddenFor ?? "", /^Contains peanuts, hidden for you$/, `${d.name} says why it's hidden`);
      else assert.equal(d.hiddenFor, undefined, `${d.name} is orderable`);
    }
  }

  const r = cat.restaurants.find((x) => x.openNow && x.inRange && x.dishes.filter((d) => !d.hiddenFor && d.available).length >= 2)!;
  assert.ok(r, "an open, in-range restaurant with two orderable dishes");
  const [a, b] = r.dishes.filter((d) => !d.hiddenFor && d.available);
  const lines = [
    { dishId: a!.id, qty: 2 },
    { dishId: b!.id, qty: 1 },
  ];

  // The cart bar's "View bill": quote (orders nothing), then the confirmation card.
  const quote = await ok<CartQuoteResponse>("POST", "/api/cart/quote", { customerId: CUSTOMER, restaurantId: r.id, lines });
  assertBill(quote.bill);
  assert.equal(quote.bill.itemTotalPaise, a!.pricePaise * 2 + b!.pricePaise, "item total = menu prices × qty");
  const { confirmation: card } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", { customerId: CUSTOMER, restaurantId: r.id, lines });
  assertBill(card.bill);
  assert.equal(card.bill.grandTotalPaise, quote.bill.grandTotalPaise, "bill total = quoted total");
  const { order } = await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${CUSTOMER}`);
  assert.equal(order.status, "awaiting_confirmation", "View bill never pays");

  // Pay is still the customer's tap, through the same TEST UPI flow.
  const c = await ok<ConfirmOrderResponse>("POST", `/api/orders/${card.orderId}/confirm`, { customerId: CUSTOMER });
  assert.equal(c.payment.amountPaise, card.bill.grandTotalPaise);
  const paid = await ok<SimulatePaymentResponse>("POST", `/api/payments/${c.payment.id}/simulate`, { customerId: CUSTOMER, outcome: "success" });
  assert.equal(paid.order.status, "paid");

  // One restaurant per cart; the profile's allergies are enforced at checkout, not just hidden.
  const other = cat.restaurants.find((x) => x.id !== r.id && x.dishes.some((d) => !d.hiddenFor))!;
  const mixed = await req<ApiError>("POST", "/api/cart/checkout", {
    customerId: CUSTOMER,
    restaurantId: r.id,
    lines: [...lines, { dishId: other.dishes.find((d) => !d.hiddenFor)!.id, qty: 1 }],
  });
  assert.equal(mixed.status, 400, "two restaurants in one cart is refused");
  const peanut = cat.restaurants.flatMap((x) => x.dishes.map((d) => ({ x, d }))).find(({ d }) => d.hiddenFor?.startsWith("Contains"))!;
  const blocked = await req<ApiError>("POST", "/api/cart/checkout", { customerId: CUSTOMER, restaurantId: peanut.x.id, lines: [{ dishId: peanut.d.id, qty: 1 }] });
  assert.ok(blocked.status === 409 || blocked.status === 400, "a hidden dish can't be ordered by hand either");
  const empty = await req<ApiError>("POST", "/api/cart/quote", { customerId: CUSTOMER, restaurantId: r.id, lines: [] });
  assert.equal(empty.status, 400);
  await req("POST", "/api/dev/reset");
});

test("your orders: history with names and reorder opens a fresh bill", async () => {
  await req("POST", "/api/dev/reset");
  const { orders } = await ok<OrdersListResponse>("GET", `/api/customers/${CUSTOMER}/orders`);
  assert.ok(orders.length > 0, "seeded history shows");
  for (const o of orders) {
    assert.ok(o.restaurantName && o.lines.every((l) => l.name.length > 0), "names, not ids");
    assert.ok(Number.isInteger(o.grandTotalPaise));
  }
  const o = orders.find((x) => x.canReorder)!;
  const { confirmation } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", {
    customerId: CUSTOMER,
    restaurantId: o.restaurantId,
    lines: o.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })),
  });
  assertBill(confirmation.bill);
  assert.deepEqual(
    confirmation.lines.map((l) => [l.dishId, l.qty]).sort(),
    o.lines.map((l) => [l.dishId, l.qty]).sort(),
    "reorder = the same dishes and quantities",
  );
  const missing = await req<ApiError>("GET", "/api/customers/cus_nobody/orders");
  assert.equal(missing.status, 404);
  await req("POST", "/api/dev/reset");
});

test("usage log (on the phone): feedback, not-understood requests and the report; off means off; capped", async () => {
  // No server needed: lib/track.ts against an in-memory localStorage.
  const mem = new Map<string, string>();
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = globalThis;
  g.innerWidth = 375;
  g.localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  };
  const t = await import("../lib/track.ts");
  t.clearEvents();
  t.setTrackingOn(true);
  t.trackOpen("browser");
  t.track({ type: "request", text: "something nice for mom", via: "typed" });
  t.track({ type: "reply", kind: "question", options: 0, text: "Veg or non-veg?", request: "something nice for mom", ms: 120, replyId: "r1" });
  t.track({ type: "request", text: "Dinner for two", via: "voice" });
  t.track({ type: "reply", kind: "options", options: 2, text: "Two good fits.", request: "Dinner for two", ms: 90, replyId: "r2" });
  t.track({ type: "tap", name: "add_to_cart", detail: "Masala Dosa x1" });
  t.track({ type: "feedback", rating: "down", replyId: "r2", reasons: ["Too expensive"], note: "want cheaper", replyText: "Two good fits.", request: "Dinner for two" });
  t.track({ type: "order", phase: "paid", source: "explore", totalPaise: 31900, ...t.orderTimes() });

  const list = t.events();
  assert.deepEqual(
    list.map((e) => e.type),
    ["app_open", "request", "reply", "request", "reply", "tap", "feedback", "order"],
  );
  assert.ok(list.every((e) => e.s === list[0]!.s), "one session id per app open");
  const report = t.buildReport();
  const summary = report.split("RAW EVENTS")[0]!;
  assert.match(summary, /Sessions: 1/);
  assert.match(summary, /Orders paid: 1/);
  assert.match(summary, /"something nice for mom" -> question: Veg or non-veg\?/, "requests not understood, with their text");
  assert.match(summary, /Reasons: Too expensive 1/);
  assert.match(summary, /Note: want cheaper/);
  assert.equal(JSON.parse(report.split("RAW EVENTS (JSON)\n")[1]!).length, list.length, "raw events as JSON at the end");

  t.setTrackingOn(false);
  t.track({ type: "tap", name: "pay" });
  assert.equal(t.events().length, list.length, "switched off records nothing");
  t.setTrackingOn(true);
  for (let i = 0; i < 2000; i++) t.track({ type: "tap", name: "filter", detail: "x".repeat(400) });
  assert.ok(t.events().length <= 1500, "capped by count");
  assert.ok((mem.get("nw.events.v1") ?? "").length <= 300_000, "capped by size");
  assert.ok(t.events().every((e) => e.type !== "tap" || (e.detail ?? "").length <= 301), "long text is clipped");
  t.clearEvents();
  assert.equal(t.events().length, 0, "Clear my data");
});

// ---------- Round 3 add-on: a fresh customer of their own (first-run setup) ----------
import type { ProfileResponse, SetupResponse } from "../lib/profile.ts";

test("fresh customer: setup → empty history, no usual → explore honours the profile → order (fast demo speed) → history", { timeout: 180_000 }, async () => {
  await req("POST", "/api/dev/reset");
  const setup = await ok<SetupResponse>("GET", "/api/setup");
  assert.deepEqual(setup.areas.map((a) => a.area), ["Koramangala"], "round 15: Koramangala only");
  assert.equal(setup.defaultArea, "Koramangala");
  assert.ok(setup.demos.length >= 3 && setup.demos.some((d) => d.name === "Ananya"), "demo customers to switch to");

  const bad = await req<ApiError>("POST", "/api/customers", { area: "Mars", diet: "veg", allergens: [], spiceLevel: 2 });
  assert.equal(bad.status, 400, "only areas we deliver to");

  const created = await req<ProfileResponse>("POST", "/api/customers", {
    name: "Sahil",
    diet: "non_veg",
    allergens: ["shellfish"],
    spiceLevel: 3,
    area: "Koramangala",
    budgetRupees: 400,
  });
  assert.equal(created.status, 201);
  const me = created.json.customer;
  assert.equal(me.name, "Sahil");
  assert.equal(me.address.area, "Koramangala");
  assert.equal(me.orderHistory.length, 0, "a new customer starts with no history");

  const home = await ok<GetCustomerResponse>("GET", `/api/customers/${me.id}`);
  assert.deepEqual(home.usuals, [], "no usual yet");
  const nudge = await ok<NudgeResponse>("GET", `/api/customers/${me.id}/nudge?now=2026-12-23T14:30:00.000Z`);
  assert.equal(nudge.nudge, null, "no 'the usual' nudge without history");

  // Explore: their diet and allergies, not Ananya's.
  const cat = await ok<CatalogueResponse>("GET", `/api/catalogue?customerId=${me.id}`);
  assert.equal(cat.profile.diet, "non_veg");
  assert.deepEqual(cat.profile.allergens, ["shellfish"]);
  const dishes = cat.restaurants.flatMap((r) => r.dishes.map((d) => ({ r, d })));
  assert.ok(dishes.some(({ d }) => d.diet === "non_veg" && !d.hiddenFor), "non-veg is orderable for a non-veg customer");
  for (const { d } of dishes) if (d.allergens.includes("shellfish")) assert.ok(d.hiddenFor, `${d.name} is hidden (shellfish)`);

  // Chat uses this customer too.
  const chat = await ok<ChatResponse>("POST", "/api/chat", { customerId: me.id, input: { type: "text", text: "Biryani for two" } });
  assert.ok((chat.reply.options ?? []).length >= 1, "starter request finds food");

  // Order from Explore and pay at fast demo speed: delivered in about a minute.
  const pick = dishes.find(({ r, d }) => r.openNow && r.inRange && !d.hiddenFor && d.available)!;
  const { confirmation: card } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", { customerId: me.id, restaurantId: pick.r.id, lines: [{ dishId: pick.d.id, qty: 1 }] });
  const c = await ok<ConfirmOrderResponse>("POST", `/api/orders/${card.orderId}/confirm`, { customerId: me.id });
  const paid = await ok<SimulatePaymentResponse>("POST", `/api/payments/${c.payment.id}/simulate`, { customerId: me.id, outcome: "success", demoSpeed: "fast" });
  assert.equal(paid.payment.status, "succeeded");
  const deadline = Date.now() + 90_000;
  let status = paid.order.status;
  while (status !== "delivered") {
    assert.ok(Date.now() < deadline, `fast demo speed: not delivered in 90 s (last: ${status})`);
    await new Promise((r) => setTimeout(r, 3000));
    status = (await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${me.id}`)).order.status;
  }
  const after = await ok<GetCustomerResponse>("GET", `/api/customers/${me.id}`);
  assert.equal(after.customer.orderHistory.length, 1, "their first order is now their history");

  // Edit under You: Jain filters honestly everywhere.
  const edited = await ok<ProfileResponse>("PATCH", `/api/customers/${me.id}`, { diet: "jain", area: "Koramangala" });
  assert.equal(edited.customer.tasteProfile.diet, "veg");
  assert.equal(edited.customer.tasteProfile.jain, true);
  const jain = await ok<CatalogueResponse>("GET", `/api/catalogue?customerId=${me.id}`);
  for (const r of jain.restaurants) for (const d of r.dishes) if (!d.hiddenFor) assert.ok(d.jain, `${d.name} shown to a Jain customer must be Jain`);
  await req("POST", "/api/dev/reset");
});

// ---------- Round 8 (decision 0005): ready when you open, the door moment + notes, small groups ----------
import type { DoorAnswerResponse, ReadyResponse, TasteNotesResponse } from "@newworld/orders/types";

test("ready reorder: home's guess is freshly quoted; Order again opens the bill at that total and never pays", async () => {
  await req("POST", "/api/dev/reset");
  const { ready } = await ok<ReadyResponse>("GET", `/api/customers/${CUSTOMER}/ready?now=2026-12-26T14:30:00.000Z`);
  assert.ok(ready, "a customer with a repeat order opens on it");
  assertBill(ready.bill);
  assert.ok(ready.reason.length > 0, "one true reason");
  assert.ok(ready.lines.length >= 1 && ready.lines.every((l) => l.diet === "veg"), "a veg customer's reorder is all veg");

  // The pinned "Order again · ₹X" -> the same lines through checkout (a fresh quote) -> the bill.
  const { confirmation: card } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", {
    customerId: CUSTOMER,
    restaurantId: ready.restaurant.id,
    lines: ready.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })),
  });
  assertBill(card.bill);
  assert.equal(card.bill.grandTotalPaise, ready.bill.grandTotalPaise, "the bill shows the same all-in total as the ready card");
  const { order } = await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${CUSTOMER}`);
  assert.equal(order.status, "awaiting_confirmation", "no paid state without the Pay tap");
  assert.equal(order.paymentId, undefined, "no payment was started");

  // A fresh customer with no history: home stays as it is.
  const fresh = await req<ProfileResponse>("POST", "/api/customers", { diet: "veg", allergens: [], spiceLevel: 2, area: "Koramangala" });
  assert.equal(fresh.status, 201);
  const none = await ok<ReadyResponse>("GET", `/api/customers/${fresh.json.customer.id}/ready`);
  assert.equal(none.ready, null, "no pattern, no ready card");
});

test("door moment: one answer per delivered order becomes a note with its source; delete is instant", { timeout: 180_000 }, async () => {
  await req("POST", "/api/dev/reset");
  const cat = await ok<CatalogueResponse>("GET", `/api/catalogue?customerId=${CUSTOMER}`);
  const pick = cat.restaurants.flatMap((r) => r.dishes.map((d) => ({ r, d }))).find(({ r, d }) => r.openNow && r.inRange && !d.hiddenFor && d.available && d.course === "main")!;
  const { confirmation: card } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", { customerId: CUSTOMER, restaurantId: pick.r.id, lines: [{ dishId: pick.d.id, qty: 1 }] });

  // Not delivered yet: no answer.
  const early = await req<ApiError>("POST", `/api/orders/${card.orderId}/door`, { customerId: CUSTOMER, answer: { kind: "loved" } });
  assert.equal(early.status, 409);
  assert.equal(early.json.error.code, "not_delivered");

  const c = await ok<ConfirmOrderResponse>("POST", `/api/orders/${card.orderId}/confirm`, { customerId: CUSTOMER });
  await ok<SimulatePaymentResponse>("POST", `/api/payments/${c.payment.id}/simulate`, { customerId: CUSTOMER, outcome: "success", demoSpeed: "fast" });
  const deadline = Date.now() + 90_000;
  let delivered: GetOrderResponse["order"] | undefined;
  while (!delivered) {
    assert.ok(Date.now() < deadline, "fast demo speed: delivered in 90 s");
    await new Promise((r) => setTimeout(r, 3000));
    const { order } = await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${CUSTOMER}`);
    if (order.status === "delivered") delivered = order;
  }
  assert.equal(typeof delivered.minutesEarly, "number", "the door says how early or late, honestly");

  const r = await ok<DoorAnswerResponse>("POST", `/api/orders/${card.orderId}/door`, { customerId: CUSTOMER, answer: { kind: "not_for_me", reason: "too_oily" } });
  assert.ok(r.note, "an answer becomes a note");
  assert.equal(r.note.kind, "notForMe");
  assert.equal(r.note.reason, "too_oily");
  assert.equal(r.note.source.orderId, card.orderId, "the note says which order it came from");

  const twice = await req<ApiError>("POST", `/api/orders/${card.orderId}/door`, { customerId: CUSTOMER, answer: { kind: "loved" } });
  assert.equal(twice.status, 409);
  assert.equal(twice.json.error.code, "already_reported", "one answer per order");

  const { order: answered } = await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${CUSTOMER}`);
  assert.equal(answered.doorAnswer?.kind, "not_for_me", "the delivered surface knows it was answered");

  const notes = await ok<TasteNotesResponse>("GET", `/api/customers/${CUSTOMER}/notes`);
  assert.ok(notes.notes.some((n) => n.id === r.note!.id), "the note is under What I've learned");
  const left = await ok<TasteNotesResponse>("DELETE", `/api/customers/${CUSTOMER}/notes/${r.note.id}`);
  assert.ok(!left.notes.some((n) => n.id === r.note!.id), "delete removes it at once");

  // Notes never touch diet or allergies.
  const me = await ok<GetCustomerResponse>("GET", `/api/customers/${CUSTOMER}`);
  assert.equal(me.customer.tasteProfile.diet, "veg");
  assert.ok(me.customer.tasteProfile.allergens.includes("peanut"));
  await req("POST", "/api/dev/reset");
});

test("small groups: one sentence -> one cart sized for the group, the veg diner gets veg, total within budget", async () => {
  await req("POST", "/api/dev/reset");
  const chat = await ok<ChatResponse>("POST", "/api/chat", { customerId: "cus_demo2", input: { type: "text", text: "dinner for 4, one is veg, under 1200" } });
  const options = chat.reply.options ?? [];
  assert.ok(options.length >= 1, `a group request finds food: ${chat.reply.text}`);
  for (const o of options) {
    assertBill(o.bill);
    assert.ok(o.group, "each card says who it is for");
    assert.equal(o.group.size, 4);
    // Round 29 (Steve): a budget is the food price (item total); the bill still shows every fee.
    assert.ok(o.bill.itemTotalPaise <= 120_000, `group food price ${o.bill.itemTotalPaise} is within ₹1,200 (from the quote)`);
    const veg = o.group.diners.find((d) => d.diet === "veg");
    assert.ok(veg && veg.count === 1, "one veg diner");
    const forVeg = o.group.assignments.filter((a) => a.forLabel === veg.label);
    assert.ok(forVeg.length >= 1, "something is assigned to the veg diner");
    for (const a of forVeg) {
      const dish = o.dishes.find((d) => d.dishId === a.dishId);
      assert.equal(dish?.diet, "veg", `${dish?.name} for the veg diner is veg`);
      assert.ok(a.checks.every((k) => k.ok), "every check for the veg diner passed");
    }
    for (const a of o.group.assignments.filter((a) => a.forLabel === "Everyone")) {
      const dish = o.dishes.find((d) => d.dishId === a.dishId);
      assert.equal(dish?.diet, "veg", `${dish?.name} is shared, so the veg diner eats it too: it must be veg`);
    }
    // Plain-English checks on the trust sheet.
    assert.ok(o.match?.checks.some((k) => k.label === "Veg — for the veg diner" && k.ok), "the veg diner's check reads plainly");
    assert.ok(o.match?.checks.some((k) => k.label === "No shellfish — for everyone" && k.ok), "the allergy check covers the table");
    const served = o.group.assignments.reduce((n, a) => n + a.qty, 0);
    assert.ok(served >= 4, "the cart is sized for 4");
  }

  // Round 23 (decision 0018): groups go up to 20. Above that, the agent asks back instead of guessing.
  const big = await ok<ChatResponse>("POST", "/api/chat", { customerId: "cus_demo2", input: { type: "text", text: "dinner for 25, two are veg" } });
  assert.ok(!(big.reply.options ?? []).some((o) => o.group && o.group.size > 20), "never a group card above 20");
});

test("ready reorder: the usual kitchen is closed -> the closest safe match elsewhere, freshly quoted, and it says so", async () => {
  await req("POST", "/api/dev/reset");
  const { ready: usual } = await ok<ReadyResponse>("GET", `/api/customers/${CUSTOMER}/ready`);
  assert.ok(usual && usual.kind === "usual", "the seed customer opens on a usual");
  await ok("POST", "/api/dev/kitchen", { restaurantId: usual.restaurant.id, closed: true });

  const { ready } = await ok<ReadyResponse>("GET", `/api/customers/${CUSTOMER}/ready`);
  assert.ok(ready, "a closed usual kitchen falls back, it does not go silent");
  assert.equal(ready.kind, "closed_fallback");
  assert.notEqual(ready.restaurant.id, usual.restaurant.id, "never the closed kitchen");
  assert.match(ready.closed?.line ?? "", /is closed now\. Closest safe match:$/);
  assertBill(ready.bill);
  assert.ok(ready.lines.every((l) => l.diet === "veg"), "a veg customer's fallback is all veg");
  const cat = await ok<CatalogueResponse>("GET", `/api/catalogue?customerId=${CUSTOMER}`);
  const dishes = new Map(cat.restaurants.flatMap((r) => r.dishes.map((d) => [d.id, d] as const)));
  for (const l of ready.lines) assert.ok(!dishes.get(l.dishId)?.allergens.includes("peanut"), `${l.name} has no peanuts`);

  // "Order this" -> checkout re-quotes the same lines -> the same all-in total, and nothing is paid.
  const { confirmation: card } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", {
    customerId: CUSTOMER,
    restaurantId: ready.restaurant.id,
    lines: ready.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })),
  });
  assert.equal(card.bill.grandTotalPaise, ready.bill.grandTotalPaise);
  const { order } = await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${CUSTOMER}`);
  assert.equal(order.status, "awaiting_confirmation", "no paid state without the Pay tap");

  // The closed kitchen cannot be ordered from directly either.
  const shut = await req<ApiError>("POST", "/api/cart/checkout", { customerId: CUSTOMER, restaurantId: usual.restaurant.id, lines: usual.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })) });
  assert.notEqual(shut.status, 200);
  await req("POST", "/api/dev/reset");
});

// ---------- Round 9 (decision 0006): one question, the first plate, tweaks, "I took", the first bill ----------
import type { Tweak } from "@newworld/orders/types";
import { readFileSync } from "node:fs";

const LUNCH = "2026-12-26T07:30:00.000Z"; // 13:00 IST
async function created201(body: unknown): Promise<ProfileResponse> {
  const r = await req<ProfileResponse | ApiError>("POST", "/api/customers", body);
  assert.equal(r.status, 201, `POST /api/customers -> ${r.status} ${JSON.stringify(r.json)}`);
  return r.json as ProfileResponse;
}
const dishKey = (r: ChatResponse) => (r.reply.options ?? []).map((o) => o.dishes.map((d) => `${d.dishId}x${d.qty}`).join("+")).join("|");

test("brand-new customer: no question -> first plate -> first bill (3 lines) -> Pay tap -> paid; the second bill has none", async () => {
  await req("POST", "/api/dev/reset");
  const setup = await ok<SetupResponse>("GET", "/api/setup");
  assert.ok(setup.defaultArea && setup.areas.some((a) => a.area === setup.defaultArea), "a default area we deliver to");

  // The API still refuses a missing list; round 21's quiet first visit sends [] ("nothing said yet").
  const silent = await req<ApiError>("POST", "/api/customers", { diet: "non_veg" });
  assert.equal(silent.status, 400, "a missing allergy answer is refused");
  const created = await req<ProfileResponse>("POST", "/api/customers", { diet: "non_veg", allergens: [] });
  assert.equal(created.status, 201);
  const me = created.json.customer;
  assert.ok(me.allergyCheck, "the answer 'nothing' is recorded as an answer");
  assert.equal(me.address.area, setup.defaultArea, "To: the area with the most kitchens in range");
  assert.equal(me.tasteProfile.spiceLevel, 2, "spice starts at medium");

  // Home opens on one dish, fully priced from a quote, with its reason.
  const home = await ok<ReadyResponse>("GET", `/api/customers/${me.id}/ready?now=${LUNCH}`);
  assert.equal(home.ready, null, "no history, no reorder");
  const first = home.first;
  assert.ok(first, "the first plate");
  assertBill(first.bill);
  assert.ok(first.reason.includes(`₹${first.bill.grandTotalPaise / 100}`), "the reason's price is the quote's total");
  for (const f of first.facts) if (f.kind === "popular") assert.match(f.text, /\(sample data\)/, "popularity is labelled");

  // "Yes, this one" -> the bill. Nothing is paid without the Pay tap.
  const { confirmation: bill } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", {
    customerId: me.id,
    restaurantId: first.restaurant.id,
    lines: first.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })),
  });
  assertBill(bill.bill);
  assert.equal(bill.bill.grandTotalPaise, first.bill.grandTotalPaise, "the bill shows the hero's all-in total");
  assert.ok(bill.firstBill, "the first bill carries its three lines");
  assert.ok(bill.firstBill.allIn && bill.firstBill.promise, "all-in and the promise");
  assert.equal(bill.firstBill.allergies, "You told us: nothing to avoid");
  const before = await ok<GetOrderResponse>("GET", `/api/orders/${bill.orderId}?customerId=${me.id}`);
  assert.equal(before.order.status, "awaiting_confirmation", "no paid state without the Pay tap");

  const c = await ok<ConfirmOrderResponse>("POST", `/api/orders/${bill.orderId}/confirm`, { customerId: me.id });
  assert.equal(c.payment.amountPaise, bill.bill.grandTotalPaise, "the amount is bill.grandTotalPaise");
  assert.equal(c.firstOrder, true);
  const paid = await ok<SimulatePaymentResponse>("POST", `/api/payments/${c.payment.id}/simulate`, { customerId: me.id, outcome: "success" });
  assert.equal(paid.payment.status, "succeeded");
  assert.equal(paid.order.firstOrder, true, "tagged first order");

  // A second bill: no first-bill lines, not a first order.
  const { confirmation: second } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", {
    customerId: me.id,
    restaurantId: first.restaurant.id,
    lines: first.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })),
  });
  assert.equal(second.firstBill, undefined, "the three lines are for the first bill only");
  const c2 = await ok<ConfirmOrderResponse>("POST", `/api/orders/${second.orderId}/confirm`, { customerId: me.id });
  assert.equal(c2.firstOrder, false);
  const again = await ok<ReadyResponse>("GET", `/api/customers/${me.id}/ready?now=${LUNCH}`);
  assert.ok(!again.first, "no first plate after a paid order");
});

test("first plate: Something else -> ranked picks; each tweak changes the cards; allergies stay out", async () => {
  await req("POST", "/api/dev/reset");
  const me = (await created201({ diet: "veg", allergens: ["peanut"] })).customer;
  const first = (await ok<ReadyResponse>("GET", `/api/customers/${me.id}/ready?now=${LUNCH}`)).first;
  assert.ok(first, "a first plate for a veg, no-peanut customer");
  assert.ok(first.reason.length > 0);
  const { confirmation } = await ok<CheckoutResponse>("POST", "/api/cart/checkout", {
    customerId: me.id,
    restaurantId: first.restaurant.id,
    lines: first.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })),
  });
  assert.equal(confirmation.firstBill?.allergies, "Allergies checked: peanuts ✓", "the allergy line names what was checked");

  const picks = await ok<ChatResponse>("POST", "/api/chat", { customerId: me.id, input: { type: "first_picks", excludeDishId: first.lines[0]!.dishId } });
  const opts = picks.reply.options ?? [];
  assert.ok(opts.length >= 2, "ranked picks");
  assert.ok(!opts.some((o) => o.dishes.length === 1 && o.dishes[0]!.dishId === first.lines[0]!.dishId), "Something else leaves out the hero dish");
  const tweaks = picks.reply.tweaks ?? [];
  assert.ok(tweaks.length >= 1, "tweak chips for a customer with no history");

  for (const t of ["cheaper", "milder", "lighter", "different_cuisine"] as Tweak[]) {
    if (!tweaks.includes(t)) continue;
    const base = await ok<ChatResponse>("POST", "/api/chat", { customerId: me.id, input: { type: "first_picks" } });
    const r = await ok<ChatResponse>("POST", "/api/chat", { customerId: me.id, conversationId: base.conversationId, input: { type: "tweak", tweak: t } });
    const changed = dishKey(r) !== dishKey(base);
    assert.ok(changed || /cheapest|mildest|lightest|nothing else|no other/i.test(r.reply.text), `${t}: the cards change (or it says why not): ${r.reply.text}`);
    if (t === "cheaper" && changed && r.reply.options?.length && base.reply.options?.length)
      assert.ok(r.reply.options[0]!.bill.grandTotalPaise < base.reply.options[0]!.bill.grandTotalPaise, "cheaper: the top total drops");
    for (const o of r.reply.options ?? []) for (const k of o.match?.checks ?? []) if (k.kind === "diet" || k.kind === "allergy") assert.ok(k.ok, `${t}: never relaxes diet or allergies (${o.headline})`);
  }
});

test("I took: read from the first sentence, Edit re-runs it, nothing is saved before a card is taken", async () => {
  await req("POST", "/api/dev/reset");
  const me = (await created201({ diet: "non_veg", allergens: [] })).customer;
  const r = await ok<ChatResponse>("POST", "/api/chat", { customerId: me.id, input: { type: "text", text: "veg biryani for 2 under 600, not too spicy, no peanuts" } });
  const took = r.reply.took;
  assert.ok(took, "I took: for a first order with fields from the sentence");
  assert.match(took.text, /^I took:/);
  assert.equal(took.fields.diet, "veg");
  assert.equal(took.fields.budgetPaise, 60000);
  assert.equal(took.fields.people, 2);
  assert.ok(!/peanut/i.test(JSON.stringify(took)), "allergies are never in took");

  const edited = await ok<ChatResponse>("POST", "/api/chat", { customerId: me.id, conversationId: r.conversationId, input: { type: "took", fields: { ...took.fields, people: 1 } } });
  assert.ok((edited.reply.options ?? []).length >= 1, "Edit -> Done re-runs the request");
  const still = await ok<GetCustomerResponse>("GET", `/api/customers/${me.id}`);
  assert.equal(still.customer.tasteProfile.diet, "non_veg", "nothing saved before accept");
  assert.deepEqual(still.customer.tasteProfile.allergens, []);
  assert.equal(still.customer.tasteProfile.usualBudgetPerPersonPaise, undefined, "no budget saved before accept");
});

test("old saved customer: no question, orders straight away; the demo profile lives under You", async () => {
  await req("POST", "/api/dev/reset");
  const { customer } = await ok<GetCustomerResponse>("GET", `/api/customers/${CUSTOMER}`);
  assert.ok(customer.allergyCheck, "saved before round 9 counts as answered (legacy)");
  const chat = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, input: { type: "text", text: "Dinner for two under ₹800" } });
  const pick = chat.reply.options?.[0];
  assert.ok(pick, "options without the question");
  const chosen = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, conversationId: chat.conversationId, input: { type: "choose_option", optionId: pick.optionId } });
  assert.ok(chosen.reply.confirmation, "a bill without the question");
  assert.equal(chosen.reply.confirmation.firstBill, undefined, "not a first bill");

  // Round 21 (Sahil): no first-run screen at all. A new visitor lands on the greeting; the profile is made
  // quietly and diet and allergies come from the conversation. The demo profile is reached from You.
  const setupSrc = readFileSync(new URL("../app/chat/setup.tsx", import.meta.url), "utf8");
  const chatSrc = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");
  const youSrc = readFileSync(new URL("../app/chat/learned.tsx", import.meta.url), "utf8");
  assert.ok(!/FirstRunSetup|Nothing, show me food/.test(setupSrc + chatSrc), "no setup gate before the food");
  assert.ok(/async function startNew\(\)/.test(chatSrc) && /void startNew\(\)/.test(chatSrc), "a new visitor gets a profile quietly");
  assert.ok(chatSrc.includes("rememberSaid(t)"), "diet and allergies said in chat are saved to the profile");
  assert.ok(youSrc.includes("Try the demo profile"), "the demo profile under You");
  await req("POST", "/api/dev/reset");
});

test("round 11: Not this replaces the pick in the same slot; Undo brings it back", async () => {
  await req("POST", "/api/dev/reset");
  const r = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, input: { type: "text", text: "light veg dinner under 300" } });
  const opts = r.reply.options ?? [];
  assert.ok(opts.length >= 2, "ranked picks to dismiss from");
  const gone = opts[0]!;
  const d = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, conversationId: r.conversationId, input: { type: "dismiss", optionId: gone.optionId } });
  assert.equal(d.reply.replaces, gone.optionId, "the reply names the pick it replaces, so the new one takes the same slot");
  const fresh = d.reply.options?.[0];
  assert.ok(fresh, "a fresh pick comes back");
  assert.notEqual(fresh.optionId, gone.optionId);
  assert.ok(!opts.some((o) => o.optionId === fresh.optionId), "the fresh pick is not one already on screen");
  assert.ok(d.reply.undo, "the reply offers Undo");
  for (const k of fresh.match?.checks ?? []) if (k.kind === "diet" || k.kind === "allergy") assert.ok(k.ok, "a replacement never relaxes diet or allergies");
  assertBill(fresh.bill);

  const u = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, conversationId: r.conversationId, input: { type: "undo_dismiss", optionId: gone.optionId } });
  assert.equal(u.reply.options?.[0]?.optionId, gone.optionId, "Undo brings the same pick back");
  assert.equal(u.reply.replaces, fresh.optionId, "and puts it back where the fresh pick is");
});

test("round 11: a dish question from an open sheet gets a direct answer about that dish", async () => {
  await req("POST", "/api/dev/reset");
  const r = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, input: { type: "text", text: "light veg dinner under 300" } });
  const card = r.reply.options?.[0];
  assert.ok(card, "a pick to ask about");
  const dishId = card.dishes[0]!.dishId;
  const a = await ok<ChatResponse>("POST", "/api/chat", {
    customerId: CUSTOMER,
    conversationId: r.conversationId,
    input: { type: "text", text: "is it spicy?", focus: { optionId: card.optionId, dishId } },
  });
  const ans = a.reply.answer;
  assert.ok(ans, `an answer, not a new list: ${a.reply.text}`);
  assert.equal(ans.kind, "spice");
  assert.equal(ans.dishId, dishId, "about the dish in focus");
  assert.ok(!a.reply.options?.length, "a question never replaces the picks");
  assert.match(a.reply.text, /^(yes|no|a little|mild|medium|hot|very|not)/i, `leads with the direct answer: ${a.reply.text}`);

  const named = await ok<ChatResponse>("POST", "/api/chat", { customerId: CUSTOMER, conversationId: r.conversationId, input: { type: "text", text: "is dal makhani spicy?" } });
  assert.ok(named.reply.answer || named.reply.text.length > 0, "a named dish question gets an answer");
});

// ---------- Round 13: a conversation that keeps the thread (decision 0010, round13-conversation-spec.md) ----------

const isBiryani = (o: { headline: string; dishes: { name: string }[] }) => /biryani/i.test(`${o.headline} ${o.dishes.map((d) => d.name).join(" ")}`);
/** Spec §1 rule 7 / decision 0010 §3: every reply ends with somewhere to go; never the generic fallback in a thread. */
function assertForward(r: ChatResponse["reply"], at: string) {
  assert.ok(!/I can help you order food/i.test(r.text), `${at}: never the generic fallback in a thread: ${r.text}`);
  assert.ok(r.options?.length || r.confirmation || (r.suggestions?.length ?? 0) >= 2 || r.actions?.length, `${at}: ends with a way on (chips, cards or actions)`);
  assert.ok((r.suggestions?.length ?? 0) <= 4, `${at}: at most 4 chips`);
}

test("round 13 + 16: biryani → 3 more appended → which is best → one pick (0013 §2) → Order on the card → the bill equals the card", async () => {
  await req("POST", "/api/dev/reset");
  // A non-veg demo customer: enough biryanis near them for a second page.
  const C = "cus_demo2";
  const say = (conversationId: string | undefined, text: string) => ok<ChatResponse>("POST", "/api/chat", { customerId: C, ...(conversationId && { conversationId }), input: { type: "text", text } });

  // 1. The first list opens a thread the anchor can show.
  const r1 = await say(undefined, "show me biryani");
  const cid = r1.conversationId;
  const page0 = r1.reply.options ?? [];
  assert.ok(page0.length >= 2, `a biryani list: ${r1.reply.text}`);
  for (const o of page0) assert.ok(isBiryani(o), `page 0 keeps to biryani: ${o.headline}`);
  assert.equal(r1.reply.thread?.dishWord, "biryani", "the thread anchor's dish word");
  assert.ok(r1.reply.thread?.facets.some((f) => f.key === "dish"), "the anchor has a dish facet");
  assertForward(r1.reply, "list");

  // 2. "show me 3 more": appended, never a repeat, never another food, never the generic fallback.
  const r2 = await say(cid, "show me 3 more");
  assertForward(r2.reply, "more");
  assert.ok(r2.reply.more, `the reply says it is a "more" batch: ${r2.reply.text}`);
  assert.equal(r2.reply.more.requested, 3, "3 asked for");
  const page1 = r2.reply.options ?? [];
  assert.equal(page1.length, r2.reply.more.added, "the batch is what was added");
  assert.ok(page1.length >= 1 && page1.length <= 3, `1–3 more biryanis (this customer has more than one page): ${r2.reply.text}`);
  const seen = new Set(page0.flatMap((o) => o.dishes.map((d) => d.dishId)));
  for (const o of page1) {
    assert.ok(isBiryani(o), `more keeps to biryani: ${o.headline}`);
    assert.ok(!o.dishes.some((d) => seen.has(d.dishId) && /biryani/i.test(d.name)), `no repeats: ${o.headline}`);
    assertBill(o.bill);
  }
  assert.ok(!/nothing with biryani fits/i.test(r2.reply.text), "never contradicts the list it just showed");
  assert.equal(r2.reply.thread?.dishWord, "biryani", "still on biryani");

  // 3. "which is best for me?" (decision 0013 §2): exactly one card, the hero already on screen, with its
  //    reasons; chips exactly Why this? · Show 2 others; no "Order this" action (Order is on the card).
  const r3 = await say(cid, "which is best for me?");
  assertForward(r3.reply, "best");
  const onScreen = [...page0, ...page1];
  const one = r3.reply.options ?? [];
  assert.equal(one.length, 1, `one card, not a list: ${r3.reply.text}`);
  assert.equal(r3.reply.onePick, true, "flagged as a one pick");
  const picked = one[0]!;
  assert.equal(r3.reply.pick, picked.optionId, "pick names the card");
  assert.deepEqual(r3.reply.runnerUps ?? [], [], "no runner-ups on a one pick");
  assert.equal(picked.optionId, page0[0]!.optionId, "the hero on screen (nothing was dismissed)");
  assert.ok(onScreen.some((o) => o.optionId === picked.optionId), "a card already on screen, not a new quote");
  assert.ok(isBiryani(picked), `still biryani: ${picked.headline}`);
  assert.ok((picked.reasons?.length ?? 0) >= 1 && picked.reasons!.length <= 3, `1–3 reasons: ${JSON.stringify(picked.reasons)}`);
  for (const x of picked.reasons!) assert.doesNotMatch(`${x.claim} ${x.evidence}`, /\b(?:best|safe|perfect)\b|!/i, "no banned word in a reason");
  // Round 24 (0019 #1, #7): a clear pick ends with the offer, and its first chip moves toward the bill.
  assert.equal(r3.reply.offer?.optionId, picked.optionId, "the closing question offers the one pick");
  assert.deepEqual(r3.reply.suggestions, ["Order this", "Something else", "Why this?", "Show 2 others"], "the one-pick chips, exactly (round 29: Order this · Something else lead)");
  assert.ok(!r3.reply.actions?.some((a) => a.label === "Order this" || a.input?.type === "order_dish" || a.input?.type === "choose_option"), "no Order action next to the answer");
  assert.equal(r3.reply.close, undefined, "no separate close: the card is the answer");
  assert.ok(r3.reply.spoken && r3.reply.spoken.includes(picked.dishes[0]!.name), `spoken names the pick: ${r3.reply.spoken}`);
  assert.ok(r3.reply.text.includes(picked.restaurant.name), `the line names the pick: ${r3.reply.text}`);
  assert.ok(!r3.reply.confirmation, "no bill before the customer taps Order");

  // 4. Order on the card: the bill opens at exactly the card's quoted total. Never pays.
  const r4 = await ok<ChatResponse>("POST", "/api/chat", { customerId: C, conversationId: cid, input: { type: "choose_option", optionId: picked.optionId } });
  const card = r4.reply.confirmation;
  assert.ok(card, "Order opens the bill");
  assertBill(card.bill);
  assert.equal(card.bill.grandTotalPaise, picked.bill.grandTotalPaise, "the bill's total equals the card's quoted total");
  assert.deepEqual(
    card.lines.map((l) => [l.dishId, l.qty]).sort(),
    picked.dishes.map((d) => [d.dishId, d.qty]).sort(),
    "the same dishes and quantities",
  );
  const { order } = await ok<GetOrderResponse>("GET", `/api/orders/${card.orderId}?customerId=${C}`);
  assert.notEqual(order.status, "paid", "only the Pay tap confirms");
  await req("POST", "/api/dev/reset");
});

test("round 13: ✕ Start fresh reaches the agent; the next message starts clean", async () => {
  await req("POST", "/api/dev/reset");
  const C = "cus_demo2";
  const send = (conversationId: string | undefined, input: unknown) => ok<ChatResponse>("POST", "/api/chat", { customerId: C, ...(conversationId && { conversationId }), input });
  const r1 = await send(undefined, { type: "text", text: "show me biryani" });
  const cid = r1.conversationId;
  assert.equal(r1.reply.thread?.dishWord, "biryani");
  const f = await send(cid, { type: "start_fresh" });
  assert.equal(f.reply.thread, null, "the thread ends");
  const m = await send(cid, { type: "text", text: "show me 3 more" });
  assert.ok(!m.reply.options?.length && !m.reply.more, `nothing to add to after a fresh start: ${m.reply.text}`);
  assert.ok(!/biryani/i.test(m.reply.text), `the old thread is gone: ${m.reply.text}`);
  const bad = await req("POST", "/api/chat", { customerId: C, conversationId: cid, input: { type: "start_fresh_nope" } });
  assert.equal(bad.status, 400);
  await req("POST", "/api/dev/reset");
});

test("round 13: the UI has no sideways chip rows and no pinned quick-reply row", () => {
  const css = readFileSync(new URL("../app/chat/chat.css", import.meta.url), "utf8");
  const chat = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");
  assert.ok(!/className="quick"/.test(chat), "the pinned .quick chip row is gone");
  for (const sel of [".chiprow--scroll", ".res-tweaks", ".replychips"]) {
    const rules = [...css.matchAll(new RegExp(`${sel.replace(".", "\\.")}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1]!);
    assert.ok(rules.length, `${sel} is styled`);
    for (const r of rules) assert.ok(!/overflow-x:\s*auto|flex-wrap:\s*nowrap/.test(r), `${sel} never scrolls sideways`);
  }
});

test("round 15: Koramangala only, so the UI never offers an area choice (decision 0012)", () => {
  const read = (f: string) => readFileSync(new URL(`../app/chat/${f}`, import.meta.url), "utf8");
  const ui = ["Chat.tsx", "home.tsx", "parts.tsx", "setup.tsx"].map(read).join("\n");
  assert.ok(!/AreaSheet|AreaQ|onChangeArea|Change the area/.test(ui), "no area picker, no Change control");
  assert.ok(!/Where should we deliver\?|Areas in Bengaluru/.test(ui), "no area question in first run or the profile");
  // Round 16 §8: the home moment that said "to {area}" is deleted; the order card still shows the place.
  assert.ok(/to \{card\.deliverTo\.area\}/.test(read("parts.tsx")), "the place still shows, as plain text");
});

test("round 18 review: after a refusal the hero shown is reply.pick (the card the line names); a search in the thread is a new answer", async () => {
  const { inDisplayOrder, isOwnAnswer } = await import("../app/chat/display.ts");
  await req("POST", "/api/dev/reset");
  const C = "cus_demo2";
  const send = (conversationId: string | undefined, text: string) => ok<ChatResponse>("POST", "/api/chat", { customerId: C, ...(conversationId && { conversationId }), input: { type: "text", text } });
  const r1 = await send(undefined, "Okay, I would like to have a burger today, veg burger");
  const cid = r1.conversationId;
  await send(cid, "Why are you recommending me Kanda Bhaji burger?");
  const no = await send(cid, "Okay, I don't want Kanda Bhaji burger. Can you recommend me more?");
  assert.ok(no.reply.pick, no.reply.text);
  const shown = inDisplayOrder(no.reply).options!;
  assert.equal(shown[0]!.optionId, no.reply.pick, "the hero on screen is the pick");
  assert.ok(no.reply.text.includes(shown[0]!.dishes[0]!.name), `the line names the hero: ${no.reply.text} / ${shown[0]!.dishes[0]!.name}`);
  const q = await send(cid, "Okay, any paneer burger that you have?");
  assert.match(q.reply.text, /^Yes, /);
  assert.ok(!q.reply.more && isOwnAnswer(q.reply), "a search renders as its own answer (line, hero, N more), never a batch");
  await req("POST", "/api/dev/reset");
});
