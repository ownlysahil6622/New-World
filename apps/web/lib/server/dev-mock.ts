// DEV MOCK. TEMPORARY. Delete at integration.
// Stands in for Werner's OrdersService and Liang's Agent only while
// createOrdersService / createAgent are not exported yet, so the chat UI can be driven
// end to end. Tiny fake catalogue, contract-shaped responses, fee rules from 0002.
import type {
  Address,
  Agent,
  Bill,
  Cart,
  CartLine,
  ChatResponse,
  ConfirmationCard,
  Customer,
  Dish,
  Eta,
  OptionCard,
  Order,
  OrderEvent,
  OrderStatus,
  OrdersService,
  Payment,
  Quote,
  Restaurant,
  Usual,
} from "@newworld/orders/types";

class MockError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const HOME: Address = {
  label: "Home",
  line: "12, 4th Cross, HAL 2nd Stage",
  area: "Indiranagar",
  location: { lat: 12.9719, lng: 77.6412 },
};

const R = (id: string, name: string, area: string, lat: number, lng: number, prep: number, pack: number, cuisines: string[], blurb: string): Restaurant => ({
  id, name, area, location: { lat, lng }, cuisines, prepTimeMinutes: prep, packagingFeePaise: pack * 100,
  openHours: { open: "00:00", close: "23:59" }, blurb,
});
const RESTAURANTS: Restaurant[] = [
  R("rst_mock-biryani-house", "Mock Biryani House", "Indiranagar", 12.9784, 77.6408, 20, 20, ["biryani", "andhra"], "Dum biryani, Andhra heat."),
  R("rst_mock-dosa-corner", "Mock Dosa Corner", "Domlur", 12.9609, 77.6387, 12, 10, ["south indian"], "Crisp dosas and filter coffee."),
  R("rst_mock-punjab-grill", "Mock Punjab Kitchen", "Koramangala", 12.9352, 77.6245, 25, 15, ["north indian"], "Slow dal, tandoor breads."),
];

const D = (id: string, restaurantId: string, name: string, price: number, diet: Dish["diet"], spice: Dish["spiceLevel"], allergens: Dish["allergens"], serves: number, course: Dish["course"], description: string, tags: string[]): Dish => ({
  id, restaurantId, name, description, pricePaise: price * 100, diet, spiceLevel: spice, allergens, serves, course, tags,
  photo: { placeholder: true, alt: name }, available: true,
});
const DISHES: Dish[] = [
  D("dsh_mock-chicken-dum-biryani", "rst_mock-biryani-house", "Chicken dum biryani", 320, "non_veg", 2, ["dairy"], 1, "main", "Long-grain rice sealed with marinated chicken, cooked on dum. Medium heat, comes with raita.", ["biryani", "chicken"]),
  D("dsh_mock-veg-dum-biryani", "rst_mock-biryani-house", "Veg dum biryani", 240, "veg", 2, ["dairy"], 1, "main", "Seasonal vegetables and rice layered with mint and fried onion.", ["biryani", "veg"]),
  D("dsh_mock-masala-dosa", "rst_mock-dosa-corner", "Masala dosa", 110, "veg", 1, [], 1, "main", "Thin rice-lentil crepe with spiced potato, sambar and two chutneys.", ["dosa", "light"]),
  D("dsh_mock-filter-coffee", "rst_mock-dosa-corner", "Filter coffee", 50, "veg", 0, ["dairy"], 1, "drink", "Strong decoction with hot milk, lightly sweet.", ["coffee"]),
  D("dsh_mock-idli-vada", "rst_mock-dosa-corner", "Idli vada combo", 120, "veg", 1, [], 1, "combo", "Two soft idlis and one crisp medu vada with sambar.", ["idli", "light"]),
  D("dsh_mock-dal-makhani", "rst_mock-punjab-grill", "Dal makhani", 280, "veg", 1, ["dairy"], 2, "main", "Black lentils simmered overnight with butter and cream. Rich, mild.", ["dal", "north indian"]),
  D("dsh_mock-butter-naan", "rst_mock-punjab-grill", "Butter naan", 60, "veg", 0, ["gluten", "dairy"], 1, "bread", "Tandoor naan brushed with butter.", ["naan"]),
  D("dsh_mock-paneer-tikka", "rst_mock-punjab-grill", "Paneer tikka", 300, "veg", 2, ["dairy"], 2, "starter", "Chargrilled paneer cubes in a yoghurt-chilli marinade, 8 pieces.", ["paneer", "tandoor"]),
];

const ETA_SPEED = () => Number(process.env.TRACKING_SPEED ?? 10) || 10;
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
const now = () => new Date();

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

interface State {
  customers: Map<string, Customer>;
  carts: Map<string, Cart>;
  quotes: Map<string, Quote>;
  orders: Map<string, Order & { paidAt?: string }>;
  payments: Map<string, Payment>;
  options: Map<string, OptionCard>;
}

function freshState(): State {
  const past = (daysAgo: number): string => new Date(Date.now() - daysAgo * 86400000).toISOString();
  const usualLines: CartLine[] = [{ dishId: "dsh_mock-chicken-dum-biryani", qty: 2 }];
  const demo: Customer = {
    id: "cus_demo",
    name: "Asha (demo)",
    phone: "+91 90000 00001",
    address: HOME,
    tasteProfile: { diet: "non_veg", allergens: ["peanut"], spiceLevel: 2, likes: ["biryani"], dislikes: [], usualBudgetPerPersonPaise: 40000 },
    orderHistory: [
      { orderId: "ord_past1", restaurantId: "rst_mock-biryani-house", lines: usualLines, grandTotalPaise: 74400, placedAt: past(5) },
      { orderId: "ord_past2", restaurantId: "rst_mock-biryani-house", lines: usualLines, grandTotalPaise: 74400, placedAt: past(12) },
    ],
  };
  return { customers: new Map([[demo.id, demo]]), carts: new Map(), quotes: new Map(), orders: new Map(), payments: new Map(), options: new Map() };
}

const g = globalThis as typeof globalThis & { __nwMock?: State };
const st = (): State => (g.__nwMock ??= freshState());

function billFor(r: Restaurant, lines: CartLine[], to: Address): { bill: Bill; eta: Eta; qlines: Quote["lines"] } {
  const qlines = lines.map((l) => {
    const d = DISHES.find((x) => x.id === l.dishId)!;
    return { dishId: d.id, name: d.name, qty: l.qty, unitPricePaise: d.pricePaise, lineTotalPaise: d.pricePaise * l.qty };
  });
  const itemTotal = qlines.reduce((n, l) => n + l.lineTotalPaise, 0);
  const dist = km(r.location, to.location);
  const delivery = 2500 + Math.max(0, Math.ceil(dist - 3)) * 800;
  const foodGst = Math.round((itemTotal + r.packagingFeePaise) * 0.05);
  const delGst = Math.round(delivery * 0.18);
  const taxLines = [
    { label: "GST on food and packaging (5%)", ratePct: 5, amountPaise: foodGst },
    { label: "GST on delivery (18%)", ratePct: 18, amountPaise: delGst },
  ];
  const taxes = foodGst + delGst;
  const bill: Bill = {
    itemTotalPaise: itemTotal, deliveryFeePaise: delivery, packagingFeePaise: r.packagingFeePaise, platformFeePaise: 0,
    taxesPaise: taxes, taxLines, grandTotalPaise: itemTotal + delivery + r.packagingFeePaise + taxes,
  };
  const mins = r.prepTimeMinutes + Math.ceil(dist * 4) + 5;
  return { bill, eta: { minMinutes: mins, maxMinutes: mins + 10 }, qlines };
}

const STEPS: Array<{ status: OrderStatus; atFraction: number; msg: (o: Order) => string }> = [
  { status: "accepted", atFraction: 0.02, msg: (o) => `${o.restaurantName} accepted your order` },
  { status: "preparing", atFraction: 0.1, msg: () => "Preparing your food" },
  { status: "picked_up", atFraction: 0.55, msg: (o) => `${o.rider?.name ?? "Your rider"} picked up your order` },
  { status: "arriving", atFraction: 0.85, msg: () => "Arriving in about 5 min" },
  { status: "delivered", atFraction: 1, msg: () => "Delivered. Enjoy your food." },
];

function derive(o: Order & { paidAt?: string }): Order {
  if (!o.paidAt) {
    if (o.status === "awaiting_confirmation" && Date.parse(o.confirmBy) < Date.now()) {
      o.status = "cancelled";
      o.timeline.push({ status: "cancelled", at: o.confirmBy, message: "Not confirmed in time, so nothing was ordered." });
    }
    return o;
  }
  const paidAt = Date.parse(o.paidAt);
  const totalMs = (o.eta.maxMinutes * 60000) / ETA_SPEED();
  const events: OrderEvent[] = o.timeline.filter((e) => !STEPS.some((s) => s.status === e.status));
  let status: OrderStatus = "paid";
  for (const s of STEPS) {
    const at = paidAt + s.atFraction * totalMs;
    if (Date.now() >= at) {
      events.push({ status: s.status, at: new Date(at).toISOString(), message: s.msg(o) });
      status = s.status;
    }
  }
  const wasDelivered = o.status === "delivered";
  o.timeline = events;
  o.status = status;
  if (status === "delivered" && !wasDelivered) {
    const c = st().customers.get(o.customerId);
    c?.orderHistory.unshift({ orderId: o.id, restaurantId: o.restaurantId, lines: o.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), grandTotalPaise: o.bill.grandTotalPaise, placedAt: o.createdAt });
  }
  return o;
}

export function createMockOrdersService(): OrdersService {
  const svc: OrdersService = {
    searchMenu(q) {
      const c = st().customers.get(q.customerId);
      if (!c) return [];
      const ok = (d: Dish) =>
        d.available &&
        !d.allergens.some((a) => c.tasteProfile.allergens.includes(a)) &&
        (c.tasteProfile.diet === "non_veg" || d.diet === "veg" || (c.tasteProfile.diet === "egg" && d.diet === "egg"));
      return DISHES.filter(ok).map((dish) => {
        const r = RESTAURANTS.find((x) => x.id === dish.restaurantId)!;
        return { dish, restaurant: { id: r.id, name: r.name, area: r.area, cuisines: r.cuisines }, distanceKm: km(r.location, c.address.location) };
      });
    },
    getRestaurant(id) {
      const restaurant = RESTAURANTS.find((r) => r.id === id);
      return restaurant && { restaurant, dishes: DISHES.filter((d) => d.restaurantId === id) };
    },
    getDish: (id) => DISHES.find((d) => d.id === id),
    getCustomer: (id) => st().customers.get(id),
    getUsuals(customerId) {
      const c = st().customers.get(customerId);
      if (!c) return [];
      const groups = new Map<string, Usual>();
      for (const h of c.orderHistory) {
        const key = h.restaurantId + JSON.stringify(h.lines);
        const r = RESTAURANTS.find((x) => x.id === h.restaurantId)!;
        const u = groups.get(key) ?? {
          id: "usl_" + Buffer.from(key).toString("base64url").slice(0, 12), restaurantId: r.id, restaurantName: r.name,
          lines: h.lines.map((l) => ({ ...l, name: DISHES.find((d) => d.id === l.dishId)?.name ?? l.dishId })),
          timesOrdered: 0, lastOrderedAt: h.placedAt,
        };
        u.timesOrdered += 1;
        groups.set(key, u);
      }
      return [...groups.values()].filter((u) => u.timesOrdered >= 2);
    },
    updateTasteProfile(customerId, patch) {
      const c = st().customers.get(customerId);
      if (!c) throw new MockError("not_found", "Customer not found.");
      c.tasteProfile = { ...c.tasteProfile, ...patch };
      return c;
    },
    buildCart(customerId, restaurantId, lines) {
      const cart: Cart = { id: uid("crt"), customerId, restaurantId, lines, createdAt: now().toISOString() };
      st().carts.set(cart.id, cart);
      return cart;
    },
    quote(cartId) {
      const cart = st().carts.get(cartId);
      if (!cart) throw new MockError("not_found", "Cart not found.");
      const c = st().customers.get(cart.customerId)!;
      const r = RESTAURANTS.find((x) => x.id === cart.restaurantId)!;
      const { bill, eta, qlines } = billFor(r, cart.lines, c.address);
      const q: Quote = {
        id: uid("qte"), cartId, customerId: c.id, restaurantId: r.id, lines: qlines, bill, eta, deliverTo: c.address,
        createdAt: now().toISOString(), expiresAt: new Date(Date.now() + 600000).toISOString(),
      };
      st().quotes.set(q.id, q);
      return q;
    },
    placeOrder(quoteId) {
      const q = st().quotes.get(quoteId);
      if (!q) throw new MockError("not_found", "Quote not found.");
      if (Date.parse(q.expiresAt) < Date.now()) throw new MockError("quote_expired", "Quote expired.");
      const r = RESTAURANTS.find((x) => x.id === q.restaurantId)!;
      const order: Order = {
        id: uid("ord"), customerId: q.customerId, quoteId, restaurantId: r.id, restaurantName: r.name, lines: q.lines,
        bill: q.bill, eta: q.eta, deliverTo: q.deliverTo, status: "awaiting_confirmation",
        timeline: [{ status: "awaiting_confirmation", at: now().toISOString(), message: "Waiting for your tap" }],
        rider: { name: "Ravi", vehicle: "Scooter KA 01 AB 1234 (fake)" },
        createdAt: now().toISOString(), confirmBy: new Date(Date.now() + 600000).toISOString(),
      };
      st().orders.set(order.id, order);
      const confirmation: ConfirmationCard = {
        orderId: order.id, restaurant: { id: r.id, name: r.name, area: r.area }, lines: q.lines, bill: q.bill, eta: q.eta,
        deliverTo: q.deliverTo, confirmBy: order.confirmBy, businessName: "New World Foods (placeholder)",
      };
      return { order, confirmation };
    },
    confirmOrder(orderId, customerId) {
      const o = st().orders.get(orderId);
      if (!o || o.customerId !== customerId) throw new MockError("not_found", "Order not found.");
      derive(o);
      if (o.status !== "awaiting_confirmation" && o.status !== "payment_failed") {
        throw new MockError("order_not_confirmable", "This order can't be confirmed now.");
      }
      const payment: Payment = {
        id: uid("pay"), orderId, method: "upi_simulated", amountPaise: o.bill.grandTotalPaise,
        payeeVpa: "newworldfoods.placeholder@upi", payeeName: "New World Foods (placeholder)", status: "pending", createdAt: now().toISOString(),
      };
      st().payments.set(payment.id, payment);
      o.status = "awaiting_payment";
      o.paymentId = payment.id;
      o.timeline.push({ status: "awaiting_payment", at: now().toISOString(), message: "Waiting for UPI" });
      return { order: o, payment };
    },
    simulatePayment(paymentId, customerId, outcome) {
      const p = st().payments.get(paymentId);
      const o = p && st().orders.get(p.orderId);
      if (!p || !o || o.customerId !== customerId) throw new MockError("not_found", "Payment not found.");
      if (p.status !== "pending") throw new MockError("payment_not_pending", "Payment already completed.");
      p.status = outcome === "success" ? "succeeded" : "failed";
      p.completedAt = now().toISOString();
      if (outcome === "success") {
        o.status = "paid";
        o.paidAt = p.completedAt;
        o.timeline.push({ status: "paid", at: p.completedAt, message: "Payment received (test)" });
      } else {
        o.status = "payment_failed";
        o.timeline.push({ status: "payment_failed", at: p.completedAt, message: "Payment didn't go through. No money was taken." });
      }
      return { order: derive(o), payment: p };
    },
    getOrder(orderId, customerId) {
      const o = st().orders.get(orderId);
      return o && o.customerId === customerId ? derive(o) : undefined;
    },
    reset() {
      g.__nwMock = freshState();
    },
    stats: () => ({ restaurants: RESTAURANTS.length, dishes: DISHES.length }),
  };
  return svc;
}

// ---------------------------------------------------------------------------
// Mock agent: a few regexes, not Liang's rules engine. Just enough to drive the UI.
// ---------------------------------------------------------------------------

export function createMockAgent(orders: OrdersService): Agent {
  function card(customerId: string, restaurantId: string, lines: CartLine[], headline: string, whyThis: string, isUsual = false): OptionCard {
    const cart = orders.buildCart(customerId, restaurantId, lines);
    const q = orders.quote(cart.id);
    const r = RESTAURANTS.find((x) => x.id === restaurantId)!;
    const opt: OptionCard = {
      optionId: uid("opt"), quoteId: q.id, restaurant: { id: r.id, name: r.name, area: r.area }, headline, whyThis,
      dishes: lines.map((l) => {
        const d = DISHES.find((x) => x.id === l.dishId)!;
        return { dishId: d.id, name: d.name, qty: l.qty, description: d.description, diet: d.diet, spiceLevel: d.spiceLevel, allergens: d.allergens, photo: d.photo };
      }),
      bill: q.bill, eta: q.eta, isUsual,
    };
    st().options.set(opt.optionId, opt);
    return opt;
  }

  return {
    mode: "rules",
    async handleTurn({ customerId, conversationId, input }): Promise<ChatResponse> {
      await new Promise((r) => setTimeout(r, 700)); // feel the typing indicator
      const conv = conversationId ?? uid("cnv");
      const reply = (r: ChatResponse["reply"]): ChatResponse => ({ conversationId: conv, reply: r, mode: "rules" });

      if (input.type === "choose_option") {
        const opt = st().options.get(input.optionId);
        if (!opt) throw new MockError("not_found", "That option has expired.");
        const { confirmation } = orders.placeOrder(opt.quoteId);
        return reply({ text: "Here's everything you'll pay. Nothing hidden.", confirmation });
      }
      if (input.type === "reorder_usual" || (input.type === "text" && /usual|same as last/i.test(input.text))) {
        const u = orders.getUsuals(customerId)[0];
        if (!u) return reply({ text: "You don't have a usual yet. Tell me what you feel like.", suggestions: ["Dinner under ₹500", "Something light"] });
        const lines = u.lines.map(({ dishId, qty }) => ({ dishId, qty }));
        if (input.type === "reorder_usual") {
          const cart = orders.buildCart(customerId, u.restaurantId, lines);
          const { confirmation } = orders.placeOrder(orders.quote(cart.id).id);
          return reply({ text: "Here's everything you'll pay. Nothing hidden.", confirmation });
        }
        return reply({ text: `Your usual from ${u.restaurantName}:`, options: [card(customerId, u.restaurantId, lines, `${u.lines[0]?.name} ×${u.lines[0]?.qty}`, `Ordered ${u.timesOrdered} times`, true)] });
      }
      const text = input.type === "text" ? input.text : "";
      if (/nothing|impossible/i.test(text)) {
        return reply({ text: "I couldn't find anything that fits all of that right now.", suggestions: ["Raise budget to ₹1,000", "Any spice level", "Show what's close"] });
      }
      if (/light/i.test(text)) {
        return reply({
          text: "Two light options near you:",
          options: [
            card(customerId, "rst_mock-dosa-corner", [{ dishId: "dsh_mock-idli-vada", qty: 1 }, { dishId: "dsh_mock-filter-coffee", qty: 1 }], "Idli vada and filter coffee", "Light, mild, quick from Domlur"),
            card(customerId, "rst_mock-biryani-house", [{ dishId: "dsh_mock-veg-dum-biryani", qty: 1 }], "Veg dum biryani", "One portion, medium spice"),
          ],
          suggestions: ["Less spicy", "Veg only"],
        });
      }
      return reply({
        text: "Two good fits for dinner:",
        options: [
          card(customerId, "rst_mock-biryani-house", [{ dishId: "dsh_mock-chicken-dum-biryani", qty: 2 }], "Chicken dum biryani for two", "Medium spice, your usual place", true),
          card(customerId, "rst_mock-punjab-grill", [{ dishId: "dsh_mock-dal-makhani", qty: 1 }, { dishId: "dsh_mock-butter-naan", qty: 3 }], "Dal makhani and butter naan", "Mild and filling, feeds two"),
        ],
        suggestions: ["Less spicy", "Veg only", "Something light"],
      });
    },
  };
}
