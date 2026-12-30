// In-memory OrdersService (docs/decisions/0002). No network, no real money.
//
// Design notes:
// - Callers can never mutate the store: reads return copies, except catalogue dishes, which are frozen
//   and shared (round 22, decision 0016: copying 12k dishes per turn was a quarter of the turn).
// - Tracking is derived from the clock on every read (status = f(paidAt, now)).
// - Retries are safe: placeOrder on the same quote, confirmOrder on an order already
//   awaiting payment, and replaying the same payment outcome all return the current state.
// - The agent's last possible step is placeOrder. Only confirmOrder creates a payment,
//   and only simulatePayment can mark it paid. Neither is exposed as an agent tool.
// - Wallet (round 4, docs/decisions/0003): reportIssue credits it once per delivered order;
//   every quote uses what is available automatically; it is debited only when a payment
//   succeeds. Credit on an order awaiting payment is held, so two open payments can never
//   spend the same rupee twice.
import { OrdersError } from "./errors.ts";
import {
  CONFIRM_TTL_MS,
  ISSUE_KINDS,
  QUOTE_TTL_MS,
  applyCredit,
  creditForIssue,
  preCreditTotalPaise,
  SERVICE_RADIUS_KM,
  computeBill,
  etaFor,
  distanceKm,
  formatRupees,
  travelMinutes,
} from "./pricing.ts";
import { ALLERGENS, DIETS, DISH_KINDS, loadCatalogue, type Catalogue } from "./seed.ts";
import { TopK, deepFreeze, intersectSorted, tokens, unionSorted, type Postings } from "./menu-index.ts";
import { checkGroupAssignments } from "./group.ts";
import { menuVersion } from "./genie.ts";
import { TASTE_NOTE, emptyTasteMemory, forgetLearned, learnTaste, watchingNotes, type LearnSignal, type TasteMemory } from "./taste.ts";
import type {
  GroupAssignment,
  GroupCheckResult,
  GroupRequest,
  Allergen,
  DishLookupHit,
  DishLookupQuery,
  AllergyCheck,
  Bill,
  Cart,
  CartLine,
  ConfirmationCard,
  ConfirmOrderResponse,
  Customer,
  FirstBillLines,
  Diet,
  Dish,
  DoorAnswer,
  DoorAnswerResponse,
  DishHit,
  IssueKind,
  LatLng,
  MenuCount,
  KitchenMenuQuery,
  MenuCountQuery,
  MenuSearchQuery,
  MenuSearchResult,
  NotForMeReason,
  Order,
  OrderEvent,
  OrderHistoryEntry,
  OrdersService,
  OrderStatus,
  Payment,
  Quote,
  QuoteLine,
  ReportIssueResponse,
  Restaurant,
  RestaurantCard,
  RestaurantCardQuery,
  Rider,
  SeedCustomersFile,
  SeedRestaurantsFile,
  SimulatePaymentResponse,
  SpiceLevel,
  TasteEditSignal,
  TasteInsight,
  TasteInsights,
  TasteNote,
  TasteProfile,
  Usual,
  WalletEntry,
  WalletResponse,
} from "./types.ts";

export const BUSINESS_NAME = "New World Foods (placeholder)" as const;
export const PAYEE_VPA = "newworldfoods.placeholder@upi" as const;
export const MAX_QTY_PER_LINE = 20;
const IST_OFFSET_MS = 330 * 60_000;

export interface OrdersServiceOptions {
  restaurants: SeedRestaurantsFile;
  customers: SeedCustomersFile;
  /** Clock in epoch ms. Injected in tests. Default Date.now. */
  now?: () => number;
  /** Demo speed-up for tracking. Default: TRACKING_SPEED env, else 10. */
  trackingSpeed?: number;
  /** Default SERVICE_RADIUS_KM (10). */
  serviceRadiusKm?: number;
  /** Round 27: see LoadOptions.trustedSeed in seed.ts. Only the static page sets it, for the build-validated menu. */
  trustedSeed?: boolean;
}

/** The contract interface plus read helpers the agent and routes may use. */
export interface OrdersServiceImpl extends OrdersService {
  /** Round 23 (decision 0018): always present on the real service. See OrdersService.checkGroupOrder. */
  checkGroupOrder(customerId: string, lines: GroupAssignment[], group: GroupRequest, quote?: Quote): GroupCheckResult;
  /** Stored quote (copy), or undefined if unknown. Use it to hydrate option cards. */
  getQuote(quoteId: string): Quote | undefined;
  getCart(cartId: string): Cart | undefined;
  /**
   * Every restaurant in the catalogue (copies), with this customer's distance and whether it is
   * open and in range now. For browsing; diet and allergens are applied per dish by the caller.
   */
  listRestaurants(customerId: string): Array<{ restaurant: Restaurant; distanceKm: number; openNow: boolean; inRange: boolean }>;
  /** Round 20: always present on the real service (optional only on the OrdersService contract). See types.ts. */
  listRestaurantCards(customerId: string, q?: RestaurantCardQuery): RestaurantCard[];
  /** Round 22: the hits plus a non-enumerable `total` (see MenuSearchResult in types.ts). */
  searchMenu(q: MenuSearchQuery): MenuSearchResult;
  /** Round 22: always present on the real service. See OrdersService.countMenu in types.ts. */
  countMenu(customerId: string, q?: MenuCountQuery): MenuCount;
  /** Round 27: always present on the real service. See OrdersService.kitchenMenu in types.ts. */
  kitchenMenu(q: KitchenMenuQuery): DishHit[];
  readonly trackingSpeed: number;
  /** Areas we deliver to (one per restaurant area), with a central point. For first-run setup. */
  listAreas(): ServiceArea[];
  /**
   * Round 9: the area a new customer starts in, so setup needs no area question: the area whose
   * centre has the most kitchens within the delivery radius (ties: alphabetical). Shown as
   * "To: <area> · Change".
   */
  defaultArea(): string;
  /**
   * A new customer with an empty history (first-run setup). Diet as given; area defaults to
   * defaultArea(). Round 9: allergies count as answered ONLY when `allergens` is an array (an empty
   * array is the answer "nothing"). Without it the customer is created unconfirmed and cannot order.
   */
  createCustomer(input: NewCustomerInput): Customer;
  /** Name and area only; diet and taste go through updateTasteProfile. */
  updateCustomer(customerId: string, patch: { name?: string; area?: string }): Customer;
  /**
   * simulatePayment with a demo tracking speed for this one order: "fast" delivers in about
   * a minute, "real" in real minutes. Without it the service default applies.
   */
  simulatePaymentAt(paymentId: string, customerId: string, outcome: "success" | "failure", speed?: "fast" | "real"): SimulatePaymentResponse;
  /**
   * Live mutable state (everything except the seed catalogue), for the browser-only build to
   * persist. Contains Maps; the caller serialises it. Do not mutate.
   */
  exportState(): OrdersStateSnapshot;
  /** Replaces the mutable state with one from exportState(). The catalogue stays from the seed. */
  importState(snapshot: OrdersStateSnapshot): void;
  /**
   * Round 27 (first reply speed, browser only): swaps in a bigger menu in one step, keeping every customer,
   * cart, order, wallet and kitchen state. `menu` must hold the same kitchens and every dish the service
   * has now, unchanged (the page starts on the base menu and adds the generated dishes once they are
   * indexed: see prepareCatalogue and apps/web/lib/browser/backend.ts). Call it between turns, never
   * during one. Throws bad_request (and changes nothing) when the menu is not a superset.
   */
  extendMenu(menu: SeedRestaurantsFile): void;
  /** Identity of the menu now in use, for per-menu caches (changes on extendMenu and reset). */
  menuScope(): object;
  /**
   * Round 37 (decision 0033): a short stable hash of the menu now in use (see menuVersion in genie.ts), for the
   * debug view and tests: which menu a reply came from. Equals menuVersion(seedFile) for the seed it runs on.
   */
  menuVersion(): string;
  /**
   * "Something wrong?" on a delivered order: instant wallet credit (rules in pricing.ts).
   * Only the order's own customer (else not_found), only once it is delivered (not_delivered),
   * only once per order (already_reported). Bad kind or note: bad_request.
   */
  reportIssue(customerId: string, orderId: string, kind: IssueKind, note?: string): ReportIssueResponse;
  /** The customer's wallet: balance and entries, newest first. Unknown customer: not_found. */
  getWallet(customerId: string): WalletResponse;
  /**
   * Dev and tests only (the route is 404 in production): closes a kitchen for the rest of the day,
   * or reopens it, until the next reset(). Lets a test reach "your usual kitchen is closed".
   */
  setKitchenClosed(restaurantId: string, closed: boolean): void;
}

export interface ServiceArea {
  area: string;
  restaurants: number;
  location: LatLng;
  /** Round 9: kitchens within the delivery radius of this area's centre. */
  kitchensInRange: number;
}

export interface NewCustomerInput {
  name?: string;
  /** Round 9: optional; defaults to defaultArea(). */
  area?: string;
  diet: Diet;
  jain?: boolean;
  vegan?: boolean;
  /** Round 9: the customer's answer. Omitted = never asked (unconfirmed); [] = "nothing". */
  allergens?: Allergen[];
  /** Default 2 (medium). */
  spiceLevel?: SpiceLevel;
  usualBudgetPerPersonPaise?: number;
}

/**
 * Round 9: has this customer answered "Anything you can't eat?" (even with "nothing")?
 * Silence never equals "no allergies": `allergens: []` without allergyCheck is "never asked".
 */
export function allergiesConfirmed(c: Pick<Customer, "allergyCheck"> | undefined): boolean {
  return !!c && c.allergyCheck !== undefined && c.allergyCheck !== null;
}

/** Plain words for the first-bill allergy line. */
const ALLERGEN_WORDS: Record<Allergen, string> = {
  gluten: "gluten",
  dairy: "dairy",
  egg: "egg",
  peanut: "peanuts",
  tree_nut: "tree nuts",
  soy: "soy",
  sesame: "sesame",
  mustard: "mustard",
  fish: "fish",
  shellfish: "shellfish",
};
export const FIRST_BILL_ALL_IN = "Every rupee shown, nothing added later.";
export const FIRST_BILL_PROMISE = "Late or wrong? Credit in one tap.";
export const FIRST_BILL_NOTHING = "You told us: nothing to avoid";

/** grandTotalPaise equals the sum of its parts (the Bill invariant in types.ts). */
export function billAddsUp(b: Bill): boolean {
  const taxes = b.taxLines.reduce((x, t) => x + t.amountPaise, 0);
  return (
    taxes === b.taxesPaise &&
    b.grandTotalPaise === b.itemTotalPaise + b.deliveryFeePaise + b.packagingFeePaise + b.platformFeePaise + b.taxesPaise - (b.creditPaise ?? 0)
  );
}

/** Snapshot key: set by round 9+ exportState (silence must survive a save and reload). */
const ALLERGY_AWARE = "allergyAware";

/** Opaque to callers: whatever exportState() returned, after a round trip through storage. */
export type OrdersStateSnapshot = { readonly __ordersState: true };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const MAX_CUSTOMERS = 5000;

const DIET_RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };

/** A customer with diet `limit` may eat a dish with diet `dish`. */
export function dietAllows(limit: Diet, dish: Diet): boolean {
  return DIET_RANK[dish] <= DIET_RANK[limit];
}

function stricterDiet(a: Diet, b: Diet | undefined): Diet {
  if (!b) return a;
  return DIET_RANK[b] < DIET_RANK[a] ? b : a;
}

function newId(prefix: string): string {
  return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

/** FNV-1a, stable across runs. */
function stableHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function normaliseLines(lines: CartLine[]): CartLine[] {
  if (!Array.isArray(lines) || lines.length === 0) throw new OrdersError("bad_request", "The cart is empty.");
  const merged = new Map<string, number>();
  for (const l of lines) {
    if (!l || typeof l.dishId !== "string") throw new OrdersError("bad_request", "Each line needs a dishId.");
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_QTY_PER_LINE)
      throw new OrdersError("bad_request", `Quantity for ${l.dishId} must be a whole number from 1 to ${MAX_QTY_PER_LINE}.`);
    merged.set(l.dishId, (merged.get(l.dishId) ?? 0) + l.qty);
  }
  return [...merged].map(([dishId, qty]) => ({ dishId, qty })).sort((a, b) => a.dishId.localeCompare(b.dishId));
}

function linesKey(restaurantId: string, lines: CartLine[]): string {
  const sorted = [...lines].sort((a, b) => a.dishId.localeCompare(b.dishId));
  return restaurantId + "|" + sorted.map((l) => `${l.dishId}x${l.qty}`).join(",");
}

/** Open now, in Bengaluru time. open === close means open all day. close < open wraps midnight. */
// Round 16 review (latency): searchMenu asks this for every kitchen on every call; the clock and the
// "HH:MM" strings are worked out once instead of once per kitchen.
let lastNowMs = NaN;
let lastNowMin = 0;
const HHMM = new Map<string, number>();
const toMin = (s: string) => {
  let m = HHMM.get(s);
  if (m === undefined) HHMM.set(s, (m = Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))));
  return m;
};
export function isOpenAt(openHours: { open: string; close: string }, nowMs: number): boolean {
  if (openHours.open === openHours.close) return true;
  if (nowMs !== lastNowMs) {
    const ist = new Date(nowMs + IST_OFFSET_MS);
    lastNowMin = ist.getUTCHours() * 60 + ist.getUTCMinutes();
    lastNowMs = nowMs;
  }
  const t = lastNowMin;
  const o = toMin(openHours.open);
  const c = toMin(openHours.close);
  return o < c ? t >= o && t < c : t >= o || t < c;
}

/**
 * Round 16 review (latency): a deep copy for the catalogue's plain data (dishes, kitchens: strings,
 * numbers, booleans, arrays and plain objects only). The same contract as structuredClone (the caller
 * gets its own copy, and the catalogue can never be changed through it) at a fraction of the cost, which
 * mattered because one agent turn copies a few thousand dishes out of searchMenu and getRestaurant.
 */
function plainClone<T>(v: T): T {
  if (Array.isArray(v)) return v.map(plainClone) as T;
  if (v !== null && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v)) o[k] = plainClone((v as Record<string, unknown>)[k]);
    return o as T;
  }
  return v;
}

/** Round 11: small edit distance for typo-tolerant name lookup. Stops early past `max`. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]!);
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length]! <= max;
}

/** A query word matches a name word exactly, or within 1 edit (words of 5+ letters). */
function wordMatches(q: string, nameWords: readonly string[]): boolean {
  return nameWords.some((w) => w === q || (q.length >= 5 && w.length >= 4 && within(q, w, 1)));
}

const MAX_LOOKUP_NAME = 100;
/** Same order as String#localeCompare (default locale), several times faster in a hot sort. */
const collate = new Intl.Collator().compare;
/** Words ignored in a restaurant name query ("Smash and Bun" = "Smash & Bun"). */
const NAME_FILLER = new Set(["and", "the", "n"]);

// Fake riders. Phone numbers are masked and fake: the app never shows or stores a real one.
const RIDERS: Rider[] = [
  { name: "Ravi", vehicle: "Scooter KA 01 AB 1234 (fake)", phoneMasked: "+91 9•••• ••321" },
  { name: "Imran", vehicle: "Scooter KA 03 MN 4521 (fake)", phoneMasked: "+91 9•••• ••457" },
  { name: "Lakshmi", vehicle: "E-bike KA 05 EV 7788 (fake)", phoneMasked: "+91 9•••• ••802" },
  { name: "Suresh", vehicle: "Scooter KA 51 HX 3090 (fake)", phoneMasked: "+91 9•••• ••163" },
];
const MAX_NOTE_CHARS = 280;
const MAX_NOTES = 200;

const NOT_FOR_ME_REASONS = ["too_spicy", "too_bland", "too_oily", "too_small"] as const;
const REASON_WORDS: Record<NotForMeReason, string> = {
  too_spicy: "too spicy",
  too_bland: "too bland",
  too_oily: "too oily",
  too_small: "too small",
};

/** Validates a door answer from the wire. Throws bad_request. */
function parseDoorAnswer(answer: unknown): DoorAnswer {
  const a = answer as { kind?: unknown; reason?: unknown } | null;
  if (!a || typeof a !== "object") throw new OrdersError("bad_request", "answer is required.");
  if (a.kind === "loved" || a.kind === "something_wrong") return { kind: a.kind };
  if (a.kind === "not_for_me") {
    if (a.reason === undefined || a.reason === null) return { kind: "not_for_me" };
    if (!(NOT_FOR_ME_REASONS as readonly unknown[]).includes(a.reason))
      throw new OrdersError("bad_request", `reason must be one of: ${NOT_FOR_ME_REASONS.join(", ")}.`);
    return { kind: "not_for_me", reason: a.reason as NotForMeReason };
  }
  throw new OrdersError("bad_request", "answer.kind must be loved, not_for_me or something_wrong.");
}

const MAIN_COURSE_RANK: Record<string, number> = { main: 0, combo: 0, rice: 1, starter: 2, bread: 3, side: 4, dessert: 5, drink: 6 };
const MAX_WALLET_ENTRIES = 50;

const ISSUE_WORDS: Record<IssueKind, string> = {
  missing_item: "Missing item",
  wrong_item: "Wrong item",
  spilled: "Spilled or damaged",
  quality: "Food quality",
  late: "Late delivery",
};

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

interface OrderRecord {
  order: Order;
  paidAtMs?: number;
  prepTimeMinutes: number;
  distanceKm: number;
  addedToHistory: boolean;
  /** Demo tracking speed chosen at payment; default the service speed. */
  speed?: number;
}

interface Wallet {
  balancePaise: number;
  /** Newest first. */
  entries: WalletEntry[];
}

interface State {
  cat: Catalogue;
  customers: Map<string, Customer>;
  carts: Map<string, Cart>;
  quotes: Map<string, Quote>;
  orders: Map<string, OrderRecord>;
  orderByQuote: Map<string, string>;
  payments: Map<string, Payment>;
  /** Taste-learning counters per customer (see taste.ts). */
  taste: Map<string, TasteMemory>;
  /** Wallet per customer (round 4). Missing in state saved before round 4: starts empty. */
  wallets: Map<string, Wallet>;
  /** Taste notes per customer, newest first (round 8). Missing in older saved state: starts empty. */
  notes: Map<string, TasteNote[]>;
}

function trackingSpeedFromEnv(): number {
  const raw = globalThis.process?.env?.TRACKING_SPEED;
  const n = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 10;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/** menuVersion per catalogue index (one per loaded menu; shared by services on the same seed). */
const MENU_VERSIONS = new WeakMap<object, string>();

export function createOrdersServiceFrom(opts: OrdersServiceOptions): OrdersServiceImpl {
  const now = opts.now ?? Date.now;
  const speed = opts.trackingSpeed ?? trackingSpeedFromEnv();
  if (!(speed > 0)) throw new Error("trackingSpeed must be > 0");
  const radiusKm = opts.serviceRadiusKm ?? SERVICE_RADIUS_KM;
  const iso = (ms: number) => new Date(ms).toISOString();

  /** The menu the service runs on; extendMenu swaps it (and reset() keeps the bigger one). */
  let seedMenu: SeedRestaurantsFile = opts.restaurants;
  let s: State = init();
  /** Opening hours of kitchens closed by setKitchenClosed, to reopen them. */
  const savedHours = new Map<string, { open: string; close: string }>();

  function init(): State {
    const cat = loadCatalogue(seedMenu, opts.customers, { trustedSeed: opts.trustedSeed });
    const customers = new Map<string, Customer>();
    for (const sc of cat.seedCustomers) {
      const history: OrderHistoryEntry[] = sc.pastOrders
        .map((po, i) => {
          const r = cat.restaurants.get(po.restaurantId)!;
          const km = distanceKm(r.location, sc.address.location);
          const itemTotal = po.lines.reduce((sum, l) => sum + cat.dishes.get(l.dishId)!.pricePaise * l.qty, 0);
          return {
            orderId: `ord_seed_${stableHash(sc.id + i + po.placedAt)}`,
            restaurantId: po.restaurantId,
            lines: po.lines.map((l) => ({ ...l })),
            grandTotalPaise: computeBill({ itemTotalPaise: itemTotal, packagingFeePaise: r.packagingFeePaise, distanceKm: km })
              .grandTotalPaise,
            placedAt: po.placedAt,
          };
        })
        .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
      customers.set(sc.id, {
        id: sc.id,
        name: sc.name,
        phone: sc.phone,
        address: structuredClone(sc.address),
        tasteProfile: structuredClone(sc.tasteProfile),
        orderHistory: history,
        // Round 9 migration: seeded (demo) customers were set up before the allergy question existed.
        allergyCheck: { confirmedAt: iso(now()), via: "legacy" },
      });
    }
    return {
      cat,
      customers,
      carts: new Map(),
      quotes: new Map(),
      orders: new Map(),
      orderByQuote: new Map(),
      payments: new Map(),
      taste: new Map(),
      wallets: new Map(),
      notes: new Map(),
    };
  }

  /** Applies one learning signal to a customer and stores the result. */
  function learn(c: Customer, signal: LearnSignal): TasteInsight[] {
    const memory = s.taste.get(c.id) ?? emptyTasteMemory();
    const r = learnTaste(c.tasteProfile, memory, signal, iso(now()), (n) => `tin_${stableHash(c.id + n)}${n.toString(36)}`);
    c.tasteProfile = r.profile;
    s.taste.set(c.id, r.memory);
    return r.insights;
  }

  function insightsOf(c: Customer): TasteInsights {
    const memory = s.taste.get(c.id) ?? emptyTasteMemory();
    return structuredClone({
      customerId: c.id,
      profile: c.tasteProfile,
      learned: memory.learned,
      watching: watchingNotes(memory),
      note: TASTE_NOTE,
      paused: !!memory.paused,
      ...(memory.forgottenAt ? { forgottenAt: memory.forgottenAt } : {}),
    });
  }

  /** One entry per restaurant area, centred on its restaurants. */
  function areas(): ServiceArea[] {
    const by = new Map<string, LatLng[]>();
    for (const r of s.cat.restaurants.values()) by.set(r.area, [...(by.get(r.area) ?? []), r.location]);
    const all = [...s.cat.restaurants.values()];
    return [...by]
      .map(([area, pts]) => {
        const location = {
          lat: Math.round((pts.reduce((x, p) => x + p.lat, 0) / pts.length) * 1e4) / 1e4,
          lng: Math.round((pts.reduce((x, p) => x + p.lng, 0) / pts.length) * 1e4) / 1e4,
        };
        return { area, restaurants: pts.length, location, kitchensInRange: all.filter((r) => distanceKm(r.location, location) <= radiusKm).length };
      })
      .sort((a, b) => a.area.localeCompare(b.area));
  }

  function defaultAreaName(): string {
    const list = areas();
    // Most kitchens in range; ties go to the first alphabetically (areas() is sorted), so it is stable.
    return list.reduce((best, a) => (a.kitchensInRange > best.kitchensInRange ? a : best), list[0]!).area;
  }

  /** Round 9 gate: no cart, quote, order or payment for a customer who never answered the allergy question. */
  function mustConfirmAllergies(c: Customer): void {
    if (!allergiesConfirmed(c))
      throw new OrdersError("allergies_unconfirmed", "Before we order: anything you can't eat? Answer once (\"nothing\" is fine) and I'll keep you safe.");
  }

  /** Any of this customer's orders paid (now or before), other than `exceptOrderId`. */
  function hasPaidOrder(customerId: string, exceptOrderId?: string): boolean {
    for (const rec of s.orders.values())
      if (rec.order.customerId === customerId && rec.order.id !== exceptOrderId && rec.paidAtMs !== undefined) return true;
    return false;
  }

  /** First order = no history and no other paid order. */
  function isFirstOrder(c: Customer, orderId?: string): boolean {
    return c.orderHistory.length === 0 && !hasPaidOrder(c.id, orderId);
  }

  /**
   * The three first-bill lines, each one checked here. Undefined if a check cannot be backed
   * (we say nothing rather than claim something we did not check).
   */
  function firstBillFor(o: Order, c: Customer): FirstBillLines | undefined {
    if (!billAddsUp(o.bill)) return undefined;
    const avoid = c.tasteProfile.allergens;
    for (const l of o.lines) {
      const d = s.cat.dishes.get(l.dishId);
      if (!d || d.allergens.some((a) => avoid.includes(a))) return undefined;
    }
    return {
      allIn: FIRST_BILL_ALL_IN,
      allergies: avoid.length ? `Allergies checked: ${avoid.map((a) => ALLERGEN_WORDS[a]).join(", ")} ✓` : FIRST_BILL_NOTHING,
      promise: FIRST_BILL_PROMISE,
    };
  }

  function mustCustomer(id: string): Customer {
    const c = s.customers.get(id);
    if (!c) throw new OrdersError("not_found", `No customer ${id}.`);
    return c;
  }

  function mustRestaurant(id: string): Restaurant {
    const r = s.cat.restaurants.get(id);
    if (!r) throw new OrdersError("not_found", `No restaurant ${id}.`);
    return r;
  }

  function walletOf(customerId: string): Wallet {
    let w = s.wallets.get(customerId);
    if (!w) {
      w = { balancePaise: 0, entries: [] };
      s.wallets.set(customerId, w);
    }
    return w;
  }

  function addWalletEntry(w: Wallet, entry: WalletEntry): void {
    w.balancePaise = Math.max(0, w.balancePaise + entry.amountPaise);
    w.entries.unshift(entry);
    if (w.entries.length > MAX_WALLET_ENTRIES) w.entries.length = MAX_WALLET_ENTRIES;
  }

  /**
   * Credit this customer can use on a new bill: the balance minus credit already held by their
   * other orders that are awaiting payment (so two open payments cannot spend it twice).
   */
  function availableCredit(customerId: string, exceptOrderId?: string): number {
    const balance = s.wallets.get(customerId)?.balancePaise ?? 0;
    if (balance <= 0) return 0;
    let held = 0;
    for (const rec of s.orders.values()) {
      const o = rec.order;
      if (o.customerId !== customerId || o.id === exceptOrderId) continue;
      sync(rec); // an expired payment no longer holds credit
      if (o.status === "awaiting_payment") held += o.bill.creditPaise ?? 0;
    }
    return Math.max(0, balance - held);
  }

  /** Diet + allergen check against the customer's profile (and any extra exclusions). */
  function dishConflict(dish: Dish, diet: Diet, allergens: readonly Allergen[], strict?: { jain?: boolean; vegan?: boolean }): string | undefined {
    if (!dietAllows(diet, dish.diet)) return `${dish.name} is ${dish.diet.replace("_", "-")}, which does not fit a ${diet.replace("_", "-")} diet.`;
    const hit = dish.allergens.filter((a) => allergens.includes(a));
    if (hit.length) return `${dish.name} contains ${hit.join(", ")}.`;
    if (strict?.jain && !dish.jain) return `${dish.name} is not marked Jain.`;
    if (strict?.vegan && (dish.diet !== "veg" || dish.allergens.some((a) => a === "dairy" || a === "egg")))
      return `${dish.name} is not vegan.`;
    return undefined;
  }
  /** The customer's own hard rules: diet, allergens, Jain, vegan. */
  function profileConflict(dish: Dish, tp: TasteProfile, extraAllergens: readonly Allergen[] = [], diet: Diet = tp.diet): string | undefined {
    return dishConflict(dish, diet, [...tp.allergens, ...extraAllergens], tp);
  }

  // ---------------------------------------------------------------------------
  // Round 22: menu matching over the index (searchMenu and countMenu share it, so counts and pages agree)
  // ---------------------------------------------------------------------------

  /** !dishConflict(...), without building a message or an array: the hot loop calls it 12k times. */
  function dishFits(d: Dish, diet: Diet, excl: ReadonlySet<Allergen>, strict: { jain?: boolean; vegan?: boolean }): boolean {
    if (DIET_RANK[d.diet] > DIET_RANK[diet]) return false;
    for (const a of d.allergens) if (excl.has(a)) return false;
    if (strict.jain && !d.jain) return false;
    if (strict.vegan) {
      if (d.diet !== "veg") return false;
      for (const a of d.allergens) if (a === "dairy" || a === "egg") return false;
    }
    return true;
  }

  /** The kitchen part of a DishHit, built once per kitchen object (reset() makes new kitchens). */
  const hitRestaurants = new WeakMap<Restaurant, DishHit["restaurant"]>();
  function hitRestaurant(r: Restaurant): DishHit["restaurant"] {
    let h = hitRestaurants.get(r);
    if (!h) {
      h = Object.freeze({
        id: r.id, name: r.name, area: r.area, cuisines: Object.freeze([...r.cuisines]) as string[],
        rating: r.rating, ratingCount: r.ratingCount, onTimePct: r.onTimePct, hygiene: r.hygiene,
      });
      hitRestaurants.set(r, h);
    }
    return h;
  }

  /**
   * Round 22 (latency): a frozen copy of a kitchen, rebuilt only when setKitchenClosed swaps its hours.
   * listRestaurants used to structuredClone all 148 kitchens (with reviews) on every call.
   */
  const kitchenSnaps = new WeakMap<Restaurant, { hours: Restaurant["openHours"]; snap: Restaurant }>();
  function kitchenSnapshot(r: Restaurant): Restaurant {
    const hit = kitchenSnaps.get(r);
    if (hit && hit.hours === r.openHours) return hit.snap;
    const snap = deepFreeze(plainClone(r));
    kitchenSnaps.set(r, { hours: r.openHours, snap });
    return snap;
  }

  /**
   * Round 22 (latency): what this customer may eat right now, as one byte per dish (open, in range,
   * available, diet / allergens / Jain / vegan), plus each kitchen's distance. One turn asks the menu
   * many times with the same hard rules and different filters, so this is kept for the last few rule
   * sets and only the query's own filters run per call. Any reset or setKitchenClosed starts it over.
   */
  interface FitView { fit: Uint8Array; km: Float64Array; rs: Array<Restaurant | undefined> }
  let fitEpoch = 0;
  const fitViews = new Map<string, FitView>();
  function fitView(c: Customer, diet: Diet, excl: ReadonlySet<Allergen>, openNow: boolean): FitView {
    const ix = s.cat.index;
    const t = now();
    const tp = c.tasteProfile;
    const minute = Math.floor(t / 60_000);
    const loc = c.address.location;
    const key = `${fitEpoch}|${minute}|${loc.lat},${loc.lng}|${diet}|${[...excl].sort().join(",")}|${tp.jain ? 1 : 0}${tp.vegan ? 1 : 0}${openNow ? 1 : 0}`;
    const hit = fitViews.get(key);
    if (hit) return hit;
    const n = ix.restIds.length;
    const km = new Float64Array(n).fill(NaN);
    const rs = new Array<Restaurant | undefined>(n);
    for (let k = 0; k < n; k++) {
      const r = s.cat.restaurants.get(ix.restIds[k]!);
      if (!r) continue;
      const d = distanceKm(r.location, loc);
      if (d > radiusKm) continue;
      if (openNow && !isOpenAt(r.openHours, t)) continue;
      km[k] = d;
      rs[k] = r;
    }
    const fit = new Uint8Array(ix.dishes.length);
    for (let i = 0; i < fit.length; i++) {
      const d = ix.dishes[i]!;
      if (rs[ix.restOrd[i]!] && d.available && dishFits(d, diet, excl, tp)) fit[i] = 1;
    }
    const v = { fit, km, rs };
    if (fitViews.size >= 16) fitViews.delete(fitViews.keys().next().value!);
    fitViews.set(key, v);
    return v;
  }

  interface PreparedMenu {
    ix: Catalogue["index"];
    tp: TasteProfile;
    q: MenuCountQuery;
    view: FitView;
    /** Kitchens allowed by q.cuisines (by kitchen position), when given. */
    rAllow?: Uint8Array;
    /** Query words as index word ids (-1: no dish has it), duplicates kept. */
    qIds: number[];
    tags?: string[];
    likes: number[];
    dislikes: number[];
    /** Candidate dish positions (ascending), or undefined for "every dish". */
    cand?: Postings;
    excludeIds?: Set<string>;
    kinds?: Set<string>;
  }

  function prepareMenu(customerId: string, q: MenuCountQuery): PreparedMenu {
    const c = mustCustomer(customerId);
    const tp = c.tasteProfile;
    const ix = s.cat.index;
    // Hard rules from the profile; the query can only tighten them.
    const diet = stricterDiet(tp.diet, q.diet);
    const excl = new Set<Allergen>([...tp.allergens, ...(q.excludeAllergens ?? [])]);
    const view = fitView(c, diet, excl, q.openNow ?? true);
    let rAllow: Uint8Array | undefined;
    if (q.cuisines?.length) {
      const cuisines = q.cuisines.map((x) => x.toLowerCase());
      rAllow = new Uint8Array(ix.restIds.length);
      view.rs.forEach((r, k) => {
        if (r && r.cuisines.some((x) => cuisines.includes(x))) rAllow![k] = 1;
      });
    }
    const qTokens = q.text ? tokens(q.text) : [];
    // Kinds: `kind` and `kinds` both apply when both are given.
    let kinds: Set<string> | undefined;
    if (q.kinds?.length) kinds = new Set(q.kinds);
    if (q.kind !== undefined) kinds = kinds ? (kinds.has(q.kind) ? new Set([q.kind]) : new Set()) : new Set([q.kind]);
    // Candidates: intersect the posting lists we have (text words: any word; kinds: any; courses: any).
    const qIds = ix.wordIds(qTokens);
    const lists: Postings[] = [];
    if (qIds.length) lists.push(unionSorted(qIds.map((w) => ix.postings(w))));
    if (kinds) lists.push(unionSorted([...kinds].map((k) => ix.byKind.get(k) ?? [])));
    if (q.courses?.length) lists.push(unionSorted(q.courses.map((k) => ix.byCourse.get(k) ?? [])));
    let cand: Postings | undefined;
    if (lists.length) {
      lists.sort((a, b) => a.length - b.length);
      cand = lists[0]!;
      for (let k = 1; k < lists.length && cand.length; k++) cand = intersectSorted(cand, lists[k]!);
    }
    return {
      ix, tp, q, view, rAllow, qIds, cand, kinds,
      tags: q.tags?.length ? q.tags.map((x) => x.toLowerCase()) : undefined,
      likes: ix.wordIds(tp.likes.flatMap(tokens)).filter((w) => w >= 0),
      dislikes: ix.wordIds(tp.dislikes.flatMap(tokens)).filter((w) => w >= 0),
      excludeIds: q.excludeDishIds?.length ? new Set(q.excludeDishIds) : undefined,
    };
  }

  /**
   * Round 27 (latency at 112k): the word part of the score, added up along posting lists instead of looked
   * up per candidate. A query word is worth 4 in the search words and 10 in the name or tags (name words
   * are search words too, so +4 then +6). One scratch array per service, cleared after each use.
   */
  let wordScore: Int32Array | undefined;
  function addWordScores(ix: Catalogue["index"], qIds: readonly number[], sign: 1 | -1): Int32Array {
    const acc = (wordScore = wordScore && wordScore.length === ix.dishes.length ? wordScore : new Int32Array(ix.dishes.length));
    for (const w of qIds) {
      if (w < 0) continue;
      const p = ix.postings(w);
      for (let j = 0; j < p.length; j++) acc[p[j]!]! += sign * 4;
      const np = ix.namePostings(w);
      for (let j = 0; j < np.length; j++) acc[np[j]!]! += sign * 6;
    }
    return acc;
  }
  /** Likes (+3 if any) and dislikes (-5 if any) per dish, kept for the last few profiles. */
  const tasteMasks = new Map<string, Int8Array>();
  function tasteMask(ix: Catalogue["index"], likes: readonly number[], dislikes: readonly number[]): Int8Array | undefined {
    if (!likes.length && !dislikes.length) return undefined;
    const key = `${ix.dishes.length}|${likes.join(",")}|${dislikes.join(",")}`;
    let m = tasteMasks.get(key);
    if (!m) {
      m = new Int8Array(ix.dishes.length);
      const like = new Uint8Array(ix.dishes.length);
      for (const w of likes) for (const i of ix.postings(w)) like[i] = 1;
      for (let i = 0; i < like.length; i++) if (like[i]) m[i] = 3;
      like.fill(0);
      for (const w of dislikes) for (const i of ix.postings(w)) like[i] = 1;
      for (let i = 0; i < like.length; i++) if (like[i]) m[i]! -= 5;
      if (tasteMasks.size >= 8) tasteMasks.delete(tasteMasks.keys().next().value!);
      tasteMasks.set(key, m);
    }
    return m;
  }

  /** Calls `fn` for every dish that passes every filter, with searchMenu's score (higher first). */
  function eachMatch(m: PreparedMenu, fn: (i: number, r: Restaurant, km: number, score: number) => void): void {
    const words = m.qIds.length ? addWordScores(m.ix, m.qIds, 1) : undefined;
    try {
      eachMatchScored(m, words, tasteMask(m.ix, m.likes, m.dislikes), fn);
    } finally {
      if (words) addWordScores(m.ix, m.qIds, -1);
    }
  }

  /** Round 27: see eachMatchScored. Worth about 16 km of distance (0.3 a km); +3 more when the name is exactly the words. */
  const PHRASE_BONUS = 5;
  function eachMatchScored(m: PreparedMenu, words: Int32Array | undefined, taste: Int8Array | undefined, fn: (i: number, r: Restaurant, km: number, score: number) => void): void {
    const { ix, q, tp, tags, kinds, excludeIds, rAllow } = m;
    const { fit, km, rs } = m.view;
    const restOrd = ix.restOrd;
    const courses = q.courses?.length ? q.courses : undefined;
    const { style, crust, size, jain, minSpice, maxSpice, maxPricePaise, minRatingCount } = q;
    const n = m.cand ? m.cand.length : ix.dishes.length;
    // Two or more query words, all known: a name holding them side by side gets PHRASE_BONUS (each is then a name word, 10).
    const phrase = m.qIds.length >= 2 && m.qIds.every((w) => w >= 0) ? m.qIds : undefined;
    const phraseMin = phrase ? 10 * new Set(phrase).size : 0;
    for (let j = 0; j < n; j++) {
      const i = m.cand ? m.cand[j]! : j;
      if (!fit[i]) continue;
      const k = restOrd[i]!;
      if (rAllow && !rAllow[k]) continue;
      const d = ix.dishes[i]!;
      // The cheap filters first (round 16 review, latency).
      if (courses && !courses.includes(d.course)) continue;
      if (kinds && !(d.kind && kinds.has(d.kind))) continue;
      if (style !== undefined && d.style !== style) continue;
      if (crust !== undefined && d.crust !== crust) continue;
      if (size !== undefined && d.size !== size) continue;
      if (jain && !d.jain) continue;
      if (minSpice !== undefined && d.spiceLevel < minSpice) continue;
      if (maxSpice !== undefined && d.spiceLevel > maxSpice) continue;
      if (maxPricePaise !== undefined && d.pricePaise > maxPricePaise) continue;
      if (minRatingCount !== undefined && !((d.ratingCount ?? 0) >= minRatingCount)) continue;
      if (excludeIds?.has(d.id)) continue;
      if (tags && !d.tags.some((x) => tags.includes(x))) continue;
      let score = 0;
      if (words) {
        // Every word found scores 4 or 10, so 0 means no query word in this dish.
        score = words[i]!;
        if (score === 0) continue;
        // Round 27: the words said side by side in the dish's name ("butter chicken") beat the same words apart
        // ("Chicken Curry with 2 Butter Naan"): with 100,000 more dishes the apart ones filled every page.
        // The whole name said ("Masala Dosa") beats it inside a longer name ("Benne Mushroom Masala Dosa").
        if (phrase && score >= phraseMin && ix.nameHasRun(i, phrase)) score += ix.nameLength(i) === phrase.length ? PHRASE_BONUS + 3 : PHRASE_BONUS;
      }
      if (taste) score += taste[i]!;
      score -= Math.abs(d.spiceLevel - tp.spiceLevel);
      const dk = km[k]!;
      score -= dk * 0.3;
      fn(i, rs[k]!, dk, score);
    }
  }

  // ---------------------------------------------------------------------------
  // Order lifecycle (derived from the clock)
  // ---------------------------------------------------------------------------

  function event(status: OrderStatus, atMs: number, message: string): OrderEvent {
    return { status, at: iso(atMs), message };
  }

  /** Tracking schedule in real minutes after payment, compressed by `speed`. */
  function trackingPlan(rec: OrderRecord): Array<{ status: OrderStatus; afterMin: number; message: string }> {
    const o = rec.order;
    const rider = o.rider?.name ?? "Your rider";
    const deliveredAt = o.eta.minMinutes;
    const pickedUp = 2 + rec.prepTimeMinutes;
    const arriving = Math.max(pickedUp + 1, deliveredAt - Math.max(2, Math.round(travelMinutes(rec.distanceKm) / 3)));
    return [
      { status: "accepted", afterMin: 1, message: `${o.restaurantName} accepted your order.` },
      { status: "preparing", afterMin: 2, message: `${o.restaurantName} is cooking your food.` },
      { status: "picked_up", afterMin: pickedUp, message: `${rider} picked up your order and is on the way.` },
      {
        status: "arriving",
        afterMin: arriving,
        message: `${rider} is almost there, about ${Math.max(1, deliveredAt - arriving)} min away.`,
      },
      { status: "delivered", afterMin: deliveredAt, message: "Delivered. Enjoy your meal." },
    ];
  }

  /** Bring one order up to date with the clock. Idempotent. */
  function sync(rec: OrderRecord): void {
    const o = rec.order;
    const t = now();
    // State saved before round 4: riders had no masked phone, delivered orders no deliveredAt.
    if (o.rider && !o.rider.phoneMasked) o.rider.phoneMasked = RIDERS.find((r) => r.name === o.rider!.name)?.phoneMasked ?? RIDERS[0]!.phoneMasked;
    if (o.status === "delivered" && !o.deliveredAt) {
      const ev = o.timeline.find((e) => e.status === "delivered");
      if (ev) o.deliveredAt = ev.at;
    }
    const confirmBy = Date.parse(o.confirmBy);
    if (
      (o.status === "awaiting_confirmation" || o.status === "awaiting_payment" || o.status === "payment_failed") &&
      t > confirmBy
    ) {
      o.status = "cancelled";
      o.timeline.push(event("cancelled", confirmBy, "Not paid within 10 minutes, so we cancelled it. Nothing was charged."));
      if (o.paymentId) {
        const p = s.payments.get(o.paymentId);
        if (p && p.status === "pending") {
          p.status = "failed";
          p.completedAt = iso(confirmBy);
        }
      }
      return;
    }
    if (rec.paidAtMs === undefined) return;
    const have = new Set(o.timeline.map((e) => e.status));
    for (const step of trackingPlan(rec)) {
      const at = rec.paidAtMs + (step.afterMin * 60_000) / (rec.speed ?? speed);
      if (at > t) break;
      if (!have.has(step.status)) o.timeline.push(event(step.status, at, step.message));
      o.status = step.status;
      if (step.status === "delivered" && !o.deliveredAt) o.deliveredAt = iso(at);
    }
    if (o.status === "delivered" && o.minutesEarly === undefined && o.deliveredAt) {
      // In demo minutes (the tracking clock is compressed): ETA's latest minute minus the actual. Negative = late.
      const tookMin = ((Date.parse(o.deliveredAt) - rec.paidAtMs) * (rec.speed ?? speed)) / 60_000;
      o.minutesEarly = Math.round(o.eta.maxMinutes - tookMin);
    }
    if (o.status === "delivered" && !rec.addedToHistory) {
      rec.addedToHistory = true;
      const c = s.customers.get(o.customerId);
      c?.orderHistory.unshift({
        orderId: o.id,
        restaurantId: o.restaurantId,
        lines: o.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })),
        // What the order was worth (credit is a payment, not a cheaper meal): "Order again" and usuals stay honest.
        grandTotalPaise: preCreditTotalPaise(o.bill),
        placedAt: o.createdAt,
        ...(o.bill.creditPaise ? { creditPaise: o.bill.creditPaise } : {}),
      });
      c?.orderHistory.sort((a, b) => b.placedAt.localeCompare(a.placedAt));
      const r = s.cat.restaurants.get(o.restaurantId);
      if (c && r) {
        learn(c, {
          type: "delivered_order",
          restaurantName: r.name,
          cuisines: r.cuisines,
          // Learn the budget from what the order was worth, not what credit left to pay.
          grandTotalPaise: preCreditTotalPaise(o.bill),
          lines: o.lines.flatMap((l) => {
            const d = s.cat.dishes.get(l.dishId);
            return d ? [{ name: d.name, qty: l.qty, spiceLevel: d.spiceLevel, course: d.course, serves: d.serves }] : [];
          }),
        });
      }
    }
  }

  function syncCustomer(customerId: string): void {
    for (const rec of s.orders.values()) if (rec.order.customerId === customerId) sync(rec);
  }

  function mustOrderFor(orderId: string, customerId: string): OrderRecord {
    const rec = s.orders.get(orderId);
    // Same answer for "no such order" and "not yours": do not leak other customers' ids.
    if (!rec || rec.order.customerId !== customerId) throw new OrdersError("not_found", `No order ${orderId}.`);
    sync(rec);
    return rec;
  }

  /** The order's main dish: the first main/combo line, else the priciest line. */
  function mainDishOf(o: Order): { dishId: string; name: string } {
    const ranked = [...o.lines].sort((a, b) => {
      const ra = MAIN_COURSE_RANK[s.cat.dishes.get(a.dishId)?.course ?? "side"] ?? 9;
      const rb = MAIN_COURSE_RANK[s.cat.dishes.get(b.dishId)?.course ?? "side"] ?? 9;
      return ra - rb || b.lineTotalPaise - a.lineTotalPaise;
    });
    return { dishId: ranked[0]!.dishId, name: ranked[0]!.name };
  }

  function confirmationCard(o: Order): ConfirmationCard {
    const r = s.cat.restaurants.get(o.restaurantId)!;
    const c = s.customers.get(o.customerId);
    const firstBill = o.firstOrder && c && isFirstOrder(c, o.id) ? firstBillFor(o, c) : undefined;
    return structuredClone({
      orderId: o.id,
      restaurant: { id: r.id, name: r.name, area: r.area },
      lines: o.lines,
      bill: o.bill,
      eta: o.eta,
      deliverTo: o.deliverTo,
      confirmBy: o.confirmBy,
      businessName: BUSINESS_NAME,
      ...(firstBill && { firstBill }),
    });
  }

  /** updateTasteProfile with the source of an allergy answer (setup or profile). */
  function applyTaste(customerId: string, patch: Partial<TasteProfile>, via: AllergyCheck["via"]): Customer {
    const c = mustCustomer(customerId);
    if (!patch || typeof patch !== "object") throw new OrdersError("bad_request", "Send the fields to change.");
    const next: TasteProfile = { ...c.tasteProfile };
    if (patch.diet !== undefined) {
      if (!DIETS.includes(patch.diet)) throw new OrdersError("bad_request", `Unknown diet "${patch.diet}".`);
      next.diet = patch.diet;
    }
    if (patch.allergens !== undefined) {
      if (!Array.isArray(patch.allergens) || patch.allergens.some((a) => !ALLERGENS.includes(a)))
        throw new OrdersError("bad_request", `Allergens must come from: ${ALLERGENS.join(", ")}.`);
      next.allergens = [...new Set(patch.allergens)];
    }
    if (patch.spiceLevel !== undefined) {
      if (!(Number.isInteger(patch.spiceLevel) && patch.spiceLevel >= 0 && patch.spiceLevel <= 4))
        throw new OrdersError("bad_request", "spiceLevel must be 0 to 4.");
      next.spiceLevel = patch.spiceLevel;
    }
    for (const k of ["likes", "dislikes"] as const) {
      const v = patch[k];
      if (v === undefined) continue;
      if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || x.length > 40) || v.length > 30)
        throw new OrdersError("bad_request", `${k} must be a short list of words.`);
      next[k] = v.map((x) => x.trim().toLowerCase()).filter(Boolean);
    }
    if ((patch.usualBudgetPerPersonPaise as number | null | undefined) === null) {
      // "No usual budget" in the profile sheet.
      delete next.usualBudgetPerPersonPaise;
    } else if (patch.usualBudgetPerPersonPaise !== undefined) {
      if (!Number.isInteger(patch.usualBudgetPerPersonPaise) || patch.usualBudgetPerPersonPaise <= 0)
        throw new OrdersError("bad_request", "usualBudgetPerPersonPaise must be a positive whole number of paise.");
      next.usualBudgetPerPersonPaise = patch.usualBudgetPerPersonPaise;
    }
    for (const k of ["jain", "vegan"] as const) {
      const v = patch[k];
      if (v === undefined) continue;
      if (typeof v !== "boolean") throw new OrdersError("bad_request", `${k} must be true or false.`);
      if (v) next[k] = true;
      else delete next[k];
    }
    // Jain and vegan are vegetarian diets.
    if (next.jain || next.vegan) next.diet = "veg";
    c.tasteProfile = next;
    // Round 9: sending allergens (even []) is an answer to the allergy question.
    if (patch.allergens !== undefined) c.allergyCheck = { confirmedAt: iso(now()), via };
    syncCustomer(customerId);
    return structuredClone(c);
  }

  // ---------------------------------------------------------------------------
  // The service
  // ---------------------------------------------------------------------------

  const service: OrdersServiceImpl = {
    trackingSpeed: speed,

    searchMenu(q: MenuSearchQuery): MenuSearchResult {
      if (!q || typeof q.customerId !== "string") throw new OrdersError("bad_request", "customerId is required.");
      const m = prepareMenu(q.customerId, q);
      const limit = Math.max(1, Math.min(50, Math.floor(q.limit ?? 20)));
      const perR = q.maxPerRestaurant === undefined ? 0 : Math.max(1, Math.floor(q.maxPerRestaurant));
      type Scored = { i: number; score: number; km: number; r: Restaurant };
      const cmp = (a: Scored, b: Scored) => b.score - a.score || collate(m.ix.dishes[a.i]!.id, m.ix.dishes[b.i]!.id);
      const top = new TopK<Scored>(limit, cmp);
      const byR = perR ? new Map<string, TopK<Scored>>() : undefined;
      let total = 0;
      const probe: Scored = { i: 0, score: 0, km: 0, r: undefined as unknown as Restaurant };
      eachMatch(m, (i, r, km, score) => {
        total++;
        let t = top;
        if (byR) {
          const got = byR.get(r.id);
          if (!got) byR.set(r.id, (t = new TopK<Scored>(perR, cmp)));
          else t = got;
        }
        // Round 27: most matches lose to the page's current last; compare before allocating one.
        const last = t.items.length >= (byR ? perR : limit) ? t.items[t.items.length - 1] : undefined;
        if (last) {
          probe.i = i, probe.score = score, probe.km = km, probe.r = r;
          if (cmp(probe, last) >= 0) return;
        }
        t.offer({ i, score, km, r });
      });
      if (byR) for (const t of byR.values()) for (const x of t.items) top.offer(x);
      const hits = top.items.map(({ i, km, r }): DishHit => ({ dish: m.ix.dishes[i]!, restaurant: hitRestaurant(r), distanceKm: km }));
      Object.defineProperty(hits, "total", { value: total, enumerable: false });
      return hits as MenuSearchResult;
    },

    countMenu(customerId: string, q: MenuCountQuery = {}): MenuCount {
      if (typeof customerId !== "string") throw new OrdersError("bad_request", "customerId is required.");
      if (q === null || typeof q !== "object") throw new OrdersError("bad_request", "Bad menu query.");
      const m = prepareMenu(customerId, q);
      let dishes = 0;
      const kitchens = new Set<string>();
      eachMatch(m, (_i, r) => {
        dishes++;
        kitchens.add(r.id);
      });
      return { dishes, kitchens: kitchens.size };
    },

    kitchenMenu(q: KitchenMenuQuery): DishHit[] {
      if (!q || typeof q.customerId !== "string") throw new OrdersError("bad_request", "customerId is required.");
      if (typeof q.restaurantId !== "string") throw new OrdersError("bad_request", "restaurantId is required.");
      const m = prepareMenu(q.customerId, { diet: q.diet, excludeAllergens: q.excludeAllergens, openNow: q.openNow, excludeDishIds: q.excludeDishIds });
      m.cand = m.ix.byRestaurant.get(q.restaurantId) ?? [];
      const hits: DishHit[] = [];
      eachMatch(m, (i, r, km) => hits.push({ dish: m.ix.dishes[i]!, restaurant: hitRestaurant(r), distanceKm: km }));
      return hits;
    },

    lookupDish(q: DishLookupQuery): DishLookupHit[] {
      // Read-only by design (decision 0007 §1.3 rule 5): no state is touched, nothing is hidden for
      // diet or allergies. Callers must never cart from these hits without the agent's safety checks.
      if (!q || typeof q.customerId !== "string") throw new OrdersError("bad_request", "customerId is required.");
      if (typeof q.name !== "string" || q.name.trim() === "") throw new OrdersError("bad_request", "name is required.");
      if (q.name.length > MAX_LOOKUP_NAME) throw new OrdersError("bad_request", "name is too long.");
      const c = mustCustomer(q.customerId);
      const tp = c.tasteProfile;
      const qWords = tokens(q.name);
      if (!qWords.length) return [];
      const ix = s.cat.index;
      const qIds = ix.wordIds(qWords);
      const onlyOpen = q.openNow ?? true;
      const limit = Math.max(1, Math.min(50, Math.floor(q.limit ?? 10)));
      const t = now();
      // Round 22: candidates from the name-word index (every query word must hit a name word, typos
      // allowed), not a tokenise-everything scan of 12k names.
      let cand: Postings | undefined;
      for (const w of new Set(qWords)) {
        const lists: Postings[] = [];
        for (const [id, l] of ix.byNameWord) {
          const v = ix.wordText[id]!;
          if (v === w || (w.length >= 5 && v.length >= 4 && within(w, v, 1))) lists.push(l);
        }
        const u = unionSorted(lists);
        cand = cand ? intersectSorted(cand, u) : u;
        if (!cand.length) return [];
      }
      const kitchens = new Map<string, { km: number; open: boolean } | null>();
      const exact: DishLookupHit[] = [];
      const close: DishLookupHit[] = [];
      for (const i of cand!) {
        const d = ix.dishes[i]!;
        if (!d.available) continue;
        let k = kitchens.get(d.restaurantId);
        if (k === undefined) {
          const r = s.cat.restaurants.get(d.restaurantId)!;
          const km = distanceKm(r.location, c.address.location);
          const open = isOpenAt(r.openHours, t);
          kitchens.set(d.restaurantId, (k = km > radiusKm || (onlyOpen && !open) ? null : { km, open }));
        }
        if (!k) continue;
        const isExact = ix.nameIs(i, qIds);
        const conflict = profileConflict(d, tp);
        const hit: DishLookupHit = {
          dish: d,
          restaurant: hitRestaurant(s.cat.restaurants.get(d.restaurantId)!),
          distanceKm: k.km,
          match: isExact ? "exact" : "close",
          openNow: k.open,
          ...(conflict ? { conflict } : {}),
        };
        (isExact ? exact : close).push(hit);
      }
      const pool = exact.length ? exact : close;
      const nWords = (h: DishLookupHit) => ix.nameLength(ix.pos.get(h.dish.id)!);
      pool.sort(
        (a, b) =>
          Number(b.openNow) - Number(a.openNow) ||
          // Close matches: fewer extra words first ("Dal Makhani" before "Dal Makhani Thali").
          nWords(a) - nWords(b) ||
          a.distanceKm - b.distanceKm ||
          collate(a.dish.id, b.dish.id),
      );
      return pool.slice(0, limit);
    },

    listRestaurantCards(customerId: string, q: RestaurantCardQuery = {}): RestaurantCard[] {
      if (typeof customerId !== "string") throw new OrdersError("bad_request", "customerId is required.");
      if (q === null || typeof q !== "object") throw new OrdersError("bad_request", "Bad restaurant query.");
      if (q.sort !== undefined && !["nearest", "rating", "fastest"].includes(q.sort))
        throw new OrdersError("bad_request", `Unknown sort "${String(q.sort)}".`);
      if (q.kind !== undefined && !(DISH_KINDS as readonly string[]).includes(q.kind))
        throw new OrdersError("bad_request", `Unknown kind "${String(q.kind)}".`);
      const c = mustCustomer(customerId);
      const tp = c.tasteProfile;
      // The same hard rules as searchMenu: the profile, tightened (never loosened) by the query.
      const diet = stricterDiet(tp.diet, q.diet);
      const excl = new Set<Allergen>([...tp.allergens, ...(q.excludeAllergens ?? [])]);
      const openNow = q.openNow ?? true;
      const limit = Math.max(1, Math.min(20, Math.floor(q.limit ?? 5)));
      const kind = q.kind;
      const minKind = kind ? Math.max(1, Math.floor(q.minKindDishes ?? 2)) : 0;
      const form = q.dishForm ? tokens(q.dishForm)[0] : undefined;
      const formRe = form ? new RegExp(`\\b${form.replace(/[^a-z0-9]/g, "")}(?:s|es)?\\b`) : undefined;
      const kTokens = (q.keywords ?? []).flatMap((k) => (typeof k === "string" ? tokens(k) : []));
      const kIds = s.cat.index.wordIds(kTokens);
      if (q.name !== undefined && (typeof q.name !== "string" || q.name.length > MAX_LOOKUP_NAME))
        throw new OrdersError("bad_request", "name must be a short string.");
      const nameWords = q.name ? tokens(q.name).filter((w) => !NAME_FILLER.has(w)) : [];
      const t = now();
      const ix = s.cat.index;

      const cards: RestaurantCard[] = [];
      for (const r of s.cat.restaurants.values()) {
        // Round 22 specialist rule first (cheapest): a pizza place has 2+ pizzas on the menu.
        if (kind && (ix.kindCount.get(r.id)?.get(kind) ?? 0) < minKind) continue;
        if (nameWords.length) {
          const rWords = tokens(r.name);
          if (!nameWords.every((w) => wordMatches(w, rWords))) continue;
        }
        const km = distanceKm(r.location, c.address.location);
        if (km > radiusKm) continue;
        if (openNow && !isOpenAt(r.openHours, t)) continue;
        const fits: Array<{ d: Dish; score: number }> = [];
        for (const i of ix.byRestaurant.get(r.id) ?? []) {
          const d = ix.dishes[i]!;
          if (kind && d.kind !== kind) continue;
          if (!d.available) continue;
          if (!dishFits(d, diet, excl, tp)) continue;
          if (q.maxPricePaise !== undefined && d.pricePaise > q.maxPricePaise) continue;
          if (q.minPricePaise !== undefined && d.pricePaise < q.minPricePaise) continue;
          let score = 0;
          if (formRe) {
            if (formRe.test(d.name.toLowerCase())) score += 10;
            else if (d.tags.some((x) => tokens(x).includes(form!))) score += 6;
            else continue;
          }
          if (kIds.length) {
            let matched = 0;
            for (const w of kIds) {
              if (ix.inName(i, w)) (matched++, (score += 10));
              else if (ix.hay(i, w)) (matched++, (score += 4));
            }
            if (matched === 0) continue;
          }
          fits.push({ d, score });
        }
        if (!fits.length) continue;
        fits.sort(
          (a, b) =>
            b.score - a.score ||
            (b.d.ordersThisWeek ?? 0) - (a.d.ordersThisWeek ?? 0) ||
            (b.d.rating ?? 0) - (a.d.rating ?? 0) ||
            collate(a.d.id, b.d.id),
        );
        cards.push({
          restaurantId: r.id,
          name: r.name,
          cuisines: [...r.cuisines],
          distanceKm: km,
          eta: etaFor(r, km, t),
          ...(r.rating !== undefined ? { rating: r.rating } : {}),
          ...(r.ratingCount !== undefined ? { ratingCount: r.ratingCount } : {}),
          topDishes: fits.slice(0, 3).map(({ d }) => ({
            dishId: d.id,
            name: d.name,
            priceRupees: d.pricePaise / 100,
            ...(d.rating !== undefined ? { rating: d.rating } : {}),
          })),
        });
      }
      // Round 22: a strict total order. Every sort ends on name then id, so equal kitchens never swap
      // between calls, and the whole list is sorted before the limit (no "first N found, then sorted").
      const byName = (a: RestaurantCard, b: RestaurantCard) => collate(a.name, b.name) || collate(a.restaurantId, b.restaurantId);
      const sort = q.sort ?? "nearest";
      cards.sort((a, b) =>
        sort === "rating"
          ? (b.rating ?? 0) - (a.rating ?? 0) || (b.ratingCount ?? 0) - (a.ratingCount ?? 0) || a.distanceKm - b.distanceKm || byName(a, b)
          : sort === "fastest"
            ? a.eta.minMinutes - b.eta.minMinutes || a.eta.maxMinutes - b.eta.maxMinutes || a.distanceKm - b.distanceKm || byName(a, b)
            : a.distanceKm - b.distanceKm || byName(a, b),
      );
      return cards.slice(0, limit);
    },

    getRestaurant(id) {
      const r = s.cat.restaurants.get(id);
      if (!r) return undefined;
      // Round 22: the kitchen is copied (setKitchenClosed changes it); the dishes are the frozen shared ones.
      return { restaurant: plainClone(r), dishes: [...(s.cat.dishesByRestaurant.get(id) ?? [])] };
    },

    getDish(id) {
      // Round 22: frozen, shared. Read it; never change it.
      return s.cat.dishes.get(id);
    },

    getCustomer(id) {
      if (!s.customers.has(id)) return undefined;
      syncCustomer(id);
      return structuredClone(s.customers.get(id));
    },

    hasPaidOrder(customerId: string): boolean {
      return hasPaidOrder(customerId);
    },

    getUsuals(customerId): Usual[] {
      const c = mustCustomer(customerId);
      syncCustomer(customerId);
      const groups = new Map<string, { entries: OrderHistoryEntry[] }>();
      for (const h of c.orderHistory) {
        const key = linesKey(h.restaurantId, h.lines);
        const g = groups.get(key) ?? { entries: [] };
        g.entries.push(h);
        groups.set(key, g);
      }
      const usuals: Usual[] = [];
      for (const [key, g] of groups) {
        if (g.entries.length < 2) continue;
        const first = g.entries[0]!;
        const r = s.cat.restaurants.get(first.restaurantId);
        if (!r) continue;
        // Only offer what can actually be ordered now: available and still fits the profile.
        const dishes = first.lines.map((l) => s.cat.dishes.get(l.dishId));
        if (dishes.some((d) => !d || !d.available || profileConflict(d, c.tasteProfile))) continue;
        const lastOrderedAt = g.entries.map((e) => e.placedAt).sort().at(-1)!;
        usuals.push({
          id: `usl_${stableHash(key)}`,
          restaurantId: r.id,
          restaurantName: r.name,
          lines: [...first.lines]
            .sort((a, b) => a.dishId.localeCompare(b.dishId))
            .map((l) => ({ dishId: l.dishId, qty: l.qty, name: s.cat.dishes.get(l.dishId)!.name })),
          timesOrdered: g.entries.length,
          lastOrderedAt,
        });
      }
      usuals.sort((a, b) => b.timesOrdered - a.timesOrdered || b.lastOrderedAt.localeCompare(a.lastOrderedAt));
      return structuredClone(usuals);
    },

    updateTasteProfile(customerId, patch: Partial<TasteProfile>) {
      return applyTaste(customerId, patch, "profile");
    },

    recordTasteSignal(customerId, signal: TasteEditSignal) {
      const c = mustCustomer(customerId);
      syncCustomer(customerId);
      let resolved: LearnSignal;
      switch (signal?.type) {
        case "less_spicy":
        case "more_spicy":
        case "cheaper":
          resolved = { type: signal.type };
          break;
        case "removed_dish": {
          const d = s.cat.dishes.get(signal.dishId);
          if (!d) throw new OrdersError("not_found", `No dish ${signal.dishId}.`);
          resolved = { type: "removed_dish", dishId: d.id, dishName: d.name };
          break;
        }
        default:
          throw new OrdersError("bad_request", "Unknown taste signal.");
      }
      const out = learn(c, resolved);
      return out.length ? structuredClone(out[out.length - 1]) : undefined;
    },

    getTasteInsights(customerId): TasteInsights {
      const c = mustCustomer(customerId);
      syncCustomer(customerId);
      return insightsOf(c);
    },

    setLearningPaused(customerId, paused: boolean) {
      const c = mustCustomer(customerId);
      if (typeof paused !== "boolean") throw new OrdersError("bad_request", "paused must be true or false.");
      s.taste.set(customerId, { ...(s.taste.get(customerId) ?? emptyTasteMemory()), paused });
      return insightsOf(c);
    },

    forgetTaste(customerId) {
      const c = mustCustomer(customerId);
      syncCustomer(customerId);
      const r = forgetLearned(c.tasteProfile, s.taste.get(customerId) ?? emptyTasteMemory(), iso(now()));
      c.tasteProfile = r.profile;
      s.taste.set(customerId, r.memory);
      return insightsOf(c);
    },

    buildCart(customerId, restaurantId, lines) {
      const c = mustCustomer(customerId);
      mustConfirmAllergies(c);
      const r = mustRestaurant(restaurantId);
      const norm = normaliseLines(lines);
      for (const l of norm) {
        const d = s.cat.dishes.get(l.dishId);
        if (!d) throw new OrdersError("bad_request", `Dish ${l.dishId} is not on any menu.`);
        if (d.restaurantId !== r.id) throw new OrdersError("bad_request", `${d.name} is not from ${r.name}. One cart is one restaurant.`);
        if (!d.available) throw new OrdersError("dish_unavailable", `${d.name} is not available right now.`);
        const conflict = profileConflict(d, c.tasteProfile);
        if (conflict) throw new OrdersError("allergen_conflict", conflict);
      }
      const km = distanceKm(r.location, c.address.location);
      if (km > radiusKm)
        throw new OrdersError("bad_request", `${r.name} is ${km} km away. We deliver up to ${radiusKm} km.`);
      if (!isOpenAt(r.openHours, now())) throw new OrdersError("bad_request", `${r.name} is closed right now.`);
      const cart: Cart = { id: newId("crt"), customerId, restaurantId, lines: norm, createdAt: iso(now()) };
      s.carts.set(cart.id, cart);
      return structuredClone(cart);
    },

    quote(cartId) {
      const cart = s.carts.get(cartId);
      if (!cart) throw new OrdersError("not_found", `No cart ${cartId}.`);
      const c = mustCustomer(cart.customerId);
      mustConfirmAllergies(c);
      const r = mustRestaurant(cart.restaurantId);
      const qLines: QuoteLine[] = cart.lines.map((l) => {
        const d = s.cat.dishes.get(l.dishId);
        // Round 27: a cart saved with a generated dish, quoted before the page has added those dishes again.
        if (!d) throw new OrdersError("dish_unavailable", "That dish is still loading. Try again in a moment.");
        // Re-check at pricing time: availability or the profile may have changed since the cart.
        if (!d.available) throw new OrdersError("dish_unavailable", `${d.name} is not available right now.`);
        const conflict = profileConflict(d, c.tasteProfile);
        if (conflict) throw new OrdersError("allergen_conflict", conflict);
        return { dishId: d.id, name: d.name, qty: l.qty, unitPricePaise: d.pricePaise, lineTotalPaise: d.pricePaise * l.qty };
      });
      const km = distanceKm(r.location, c.address.location);
      const itemTotal = qLines.reduce((sum, l) => sum + l.lineTotalPaise, 0);
      const t = now();
      const q: Quote = {
        id: newId("qte"),
        cartId: cart.id,
        customerId: c.id,
        restaurantId: r.id,
        lines: qLines,
        // Wallet credit comes off automatically (spent only when a payment succeeds).
        bill: applyCredit(
          computeBill({ itemTotalPaise: itemTotal, packagingFeePaise: r.packagingFeePaise, distanceKm: km }),
          availableCredit(c.id),
        ),
        eta: etaFor(r, km, t),
        deliverTo: structuredClone(c.address),
        createdAt: iso(t),
        expiresAt: iso(t + QUOTE_TTL_MS),
      };
      s.quotes.set(q.id, q);
      return structuredClone(q);
    },

    getQuote(quoteId) {
      const q = s.quotes.get(quoteId);
      return q ? structuredClone(q) : undefined;
    },

    getCart(cartId) {
      const c = s.carts.get(cartId);
      return c ? structuredClone(c) : undefined;
    },

    listRestaurants(customerId) {
      const c = mustCustomer(customerId);
      const t = now();
      return [...s.cat.restaurants.values()]
        .map((r) => {
          const km = distanceKm(r.location, c.address.location);
          return { restaurant: kitchenSnapshot(r), distanceKm: km, openNow: isOpenAt(r.openHours, t), inRange: km <= radiusKm };
        })
        .sort((a, b) => a.distanceKm - b.distanceKm || a.restaurant.name.localeCompare(b.restaurant.name));
    },

    placeOrder(quoteId) {
      const q = s.quotes.get(quoteId);
      if (!q) throw new OrdersError("not_found", `No quote ${quoteId}.`);
      const c = mustCustomer(q.customerId);
      mustConfirmAllergies(c);
      // Retry-safe: the same quote always gives the same order.
      const existing = s.orderByQuote.get(quoteId);
      if (existing) {
        const rec = s.orders.get(existing)!;
        sync(rec);
        return { order: structuredClone(rec.order), confirmation: confirmationCard(rec.order) };
      }
      const t = now();
      if (t > Date.parse(q.expiresAt)) throw new OrdersError("quote_expired", "Those prices are more than 10 minutes old. Let me get fresh ones.");
      const r = mustRestaurant(q.restaurantId);
      // Re-check the profile at the last step the agent can take (it may have changed since the quote).
      for (const l of q.lines) {
        const d = s.cat.dishes.get(l.dishId);
        const conflict = d ? profileConflict(d, c.tasteProfile) : undefined;
        if (conflict) throw new OrdersError("allergen_conflict", conflict);
      }
      const order: Order = {
        id: newId("ord"),
        customerId: q.customerId,
        quoteId: q.id,
        restaurantId: r.id,
        restaurantName: r.name,
        lines: structuredClone(q.lines),
        bill: structuredClone(q.bill),
        eta: structuredClone(q.eta),
        deliverTo: structuredClone(q.deliverTo),
        status: "awaiting_confirmation",
        timeline: [event("awaiting_confirmation", t, `Ready when you are: ${formatRupees(q.bill.grandTotalPaise)} all in. Tap Pay with UPI to confirm.`)],
        firstOrder: isFirstOrder(c),
        createdAt: iso(t),
        confirmBy: iso(t + CONFIRM_TTL_MS),
      };
      s.orders.set(order.id, {
        order,
        prepTimeMinutes: r.prepTimeMinutes,
        distanceKm: distanceKm(r.location, c.address.location),
        addedToHistory: false,
      });
      s.orderByQuote.set(q.id, order.id);
      return { order: structuredClone(order), confirmation: confirmationCard(order) };
    },

    confirmOrder(orderId, customerId): ConfirmOrderResponse {
      const rec = mustOrderFor(orderId, customerId);
      const o = rec.order;
      const t = now();
      const cust = mustCustomer(customerId);
      mustConfirmAllergies(cust);
      // Still the first? Another order may have been paid since this one was placed.
      o.firstOrder = !!o.firstOrder && isFirstOrder(cust, o.id);
      if (o.status === "awaiting_payment") {
        // Retry-safe: the customer tapped Pay again; give back the same pending payment.
        const p = s.payments.get(o.paymentId!)!;
        return structuredClone({ order: o, payment: p, firstOrder: o.firstOrder });
      }
      if (o.status !== "awaiting_confirmation" && o.status !== "payment_failed") {
        throw new OrdersError(
          "order_not_confirmable",
          o.status === "cancelled" ? "This order was cancelled. Ask me again for fresh options." : "This order is already paid.",
        );
      }
      // Last check before money moves: the profile may have changed since the card was made
      // (an allergy added in "Your profile", a switch to Jain). The card stays unpaid.
      for (const l of o.lines) {
        const d = s.cat.dishes.get(l.dishId);
        const conflict = d ? profileConflict(d, cust.tasteProfile) : undefined;
        if (conflict) throw new OrdersError("allergen_conflict", `${conflict} Your profile changed since this bill was made, so I won't take payment for it.`);
      }
      // Credit on the bill must still be there: another order may have used it since the quote.
      // Never raise the credit here (the card the customer saw stays the most they pay for credit).
      const usedCredit = o.bill.creditPaise ?? 0;
      if (usedCredit > 0) {
        const avail = availableCredit(customerId, o.id);
        if (avail < usedCredit) {
          o.bill = applyCredit(o.bill, avail);
          o.timeline.push(
            event(
              "awaiting_confirmation",
              t,
              `Some of your credit was used on another order, so this one is now ${formatRupees(o.bill.grandTotalPaise)}.`,
            ),
          );
        }
      }
      const payment: Payment = {
        id: newId("pay"),
        orderId: o.id,
        method: "upi_simulated",
        amountPaise: o.bill.grandTotalPaise,
        payeeVpa: PAYEE_VPA,
        payeeName: BUSINESS_NAME,
        status: "pending",
        createdAt: iso(t),
      };
      s.payments.set(payment.id, payment);
      o.paymentId = payment.id;
      o.status = "awaiting_payment";
      o.confirmBy = iso(Math.max(Date.parse(o.confirmBy), t + CONFIRM_TTL_MS));
      o.timeline.push(event("awaiting_payment", t, `Waiting for your UPI payment of ${formatRupees(payment.amountPaise)}.`));
      return structuredClone({ order: o, payment, firstOrder: o.firstOrder });
    },

    simulatePayment(paymentId, customerId, outcome): SimulatePaymentResponse {
      if (outcome !== "success" && outcome !== "failure") throw new OrdersError("bad_request", 'outcome must be "success" or "failure".');
      const p = s.payments.get(paymentId);
      if (!p) throw new OrdersError("not_found", `No payment ${paymentId}.`);
      const rec = mustOrderFor(p.orderId, customerId); // also checks ownership, syncs expiry
      const o = rec.order;
      const want = outcome === "success" ? "succeeded" : "failed";
      if (p.status !== "pending") {
        // Retry-safe: replaying the outcome that already happened returns the current state.
        if (p.status === want && o.paymentId === p.id) return structuredClone({ order: o, payment: p });
        throw new OrdersError("payment_not_pending", "This payment is already finished.");
      }
      if (o.status !== "awaiting_payment" || o.paymentId !== p.id)
        throw new OrdersError("order_not_confirmable", "This order cannot take a payment now.");
      const t = now();
      p.completedAt = iso(t);
      if (outcome === "failure") {
        p.status = "failed";
        o.status = "payment_failed";
        o.confirmBy = iso(t + CONFIRM_TTL_MS);
        o.timeline.push(event("payment_failed", t, "The payment did not go through. No money was taken. You can try again."));
        return structuredClone({ order: o, payment: p });
      }
      p.status = "succeeded";
      o.status = "paid";
      // First order is true once only: if another order was paid first, this one is not.
      const payer = s.customers.get(o.customerId);
      o.firstOrder = !!o.firstOrder && !!payer && isFirstOrder(payer, o.id);
      rec.paidAtMs = t;
      o.rider = { ...RIDERS[parseInt(stableHash(o.id), 36) % RIDERS.length]! };
      // The wallet is spent here and only here: a failed or expired payment spends nothing.
      const credit = o.bill.creditPaise ?? 0;
      if (credit > 0) {
        addWalletEntry(walletOf(o.customerId), {
          at: iso(t),
          amountPaise: -credit,
          reason: `Used on your order from ${o.restaurantName}`,
          orderId: o.id,
        });
      }
      const fromCredit = credit > 0 ? ` (plus ${formatRupees(credit)} from your credit)` : "";
      o.timeline.push(event("paid", t, `Paid ${formatRupees(p.amountPaise)}${fromCredit} to ${BUSINESS_NAME} (simulated, no real money).`));
      sync(rec);
      return structuredClone({ order: o, payment: p });
    },

    getOrder(orderId, customerId) {
      const rec = s.orders.get(orderId);
      if (!rec || rec.order.customerId !== customerId) return undefined;
      sync(rec);
      return structuredClone(rec.order);
    },

    listAreas() {
      return areas();
    },

    defaultArea() {
      return defaultAreaName();
    },

    createCustomer(input) {
      if (!input || typeof input !== "object") throw new OrdersError("bad_request", "Send the profile.");
      // In-memory prototype: a public POST must not grow memory without bound.
      if (s.customers.size >= MAX_CUSTOMERS) throw new OrdersError("bad_request", "Too many profiles on this demo server. Try again after a restart.");
      const areaName = input.area === undefined || input.area === null || input.area === "" ? defaultAreaName() : input.area;
      const where = areas().find((a) => a.area === areaName);
      if (!where) throw new OrdersError("bad_request", `We don't deliver to "${String(input.area)}" yet.`);
      if (input.allergens !== undefined && !Array.isArray(input.allergens))
        throw new OrdersError("bad_request", "allergens must be a list (an empty list means nothing to avoid).");
      const name = typeof input.name === "string" ? input.name.trim().slice(0, 40) : "";
      const id = newId("cus");
      const c: Customer = {
        id,
        name: name || "You",
        phone: "",
        address: { label: "Home", line: `${where.area}, Bengaluru`, area: where.area, location: { ...where.location } },
        tasteProfile: { diet: "veg", allergens: [], spiceLevel: 2, likes: [], dislikes: [] },
        orderHistory: [],
      };
      s.customers.set(id, c);
      try {
        // Same validation as any later edit.
        // Round 9: no silent default. Allergens are set (and the check recorded) only when the
        // customer actually answered; otherwise the customer stays unconfirmed and cannot order.
        applyTaste(
          id,
          {
            diet: input.diet,
            ...(Array.isArray(input.allergens) && { allergens: input.allergens }),
            spiceLevel: input.spiceLevel ?? 2,
            jain: input.jain ?? false,
            vegan: input.vegan ?? false,
            ...(input.usualBudgetPerPersonPaise !== undefined && { usualBudgetPerPersonPaise: input.usualBudgetPerPersonPaise }),
          },
          "setup",
        );
      } catch (e) {
        s.customers.delete(id);
        throw e;
      }
      return structuredClone(s.customers.get(id)!);
    },

    updateCustomer(customerId, patch) {
      const c = mustCustomer(customerId);
      if (patch.name !== undefined) {
        if (typeof patch.name !== "string") throw new OrdersError("bad_request", "name must be text.");
        c.name = patch.name.trim().slice(0, 40) || "You";
      }
      if (patch.area !== undefined) {
        const where = areas().find((a) => a.area === patch.area);
        if (!where) throw new OrdersError("bad_request", `We don't deliver to "${String(patch.area)}" yet.`);
        c.address = { label: "Home", line: `${where.area}, Bengaluru`, area: where.area, location: { ...where.location } };
      }
      return structuredClone(c);
    },

    simulatePaymentAt(paymentId, customerId, outcome, speed) {
      const res = service.simulatePayment(paymentId, customerId, outcome);
      const p = s.payments.get(paymentId);
      const rec = p ? s.orders.get(p.orderId) : undefined;
      if (!rec || rec.paidAtMs === undefined || !speed) return res;
      // Fast: the whole timeline in about a minute, whatever the ETA. Real: real minutes.
      rec.speed = speed === "fast" ? Math.max(service.trackingSpeed, rec.order.eta.minMinutes) : 1;
      sync(rec);
      return structuredClone({ order: rec.order, payment: p! });
    },

    reportIssue(customerId, orderId, kind, note) {
      if (!ISSUE_KINDS.includes(kind)) throw new OrdersError("bad_request", `kind must be one of: ${ISSUE_KINDS.join(", ")}.`);
      if (note !== undefined && note !== null && typeof note !== "string") throw new OrdersError("bad_request", "note must be text.");
      const rec = mustOrderFor(orderId, customerId); // not_found for unknown and for someone else's
      const o = rec.order;
      if (o.status !== "delivered")
        throw new OrdersError("not_delivered", "You can report a problem once the order is delivered.");
      if (o.issue)
        throw new OrdersError("already_reported", "You already told us about this order. The credit is in your wallet.");
      const t = iso(now());
      const creditPaise = creditForIssue(kind, o.bill);
      const cleanNote = typeof note === "string" ? note.trim().slice(0, MAX_NOTE_CHARS) : "";
      o.issue = { kind, creditPaise, at: t, ...(cleanNote && { note: cleanNote }) };
      const w = walletOf(customerId);
      if (creditPaise > 0) {
        addWalletEntry(w, { at: t, amountPaise: creditPaise, reason: `${ISSUE_WORDS[kind]}, order from ${o.restaurantName}`, orderId: o.id });
      }
      return {
        creditPaise,
        message:
          creditPaise > 0
            ? `Sorry about that. ${formatRupees(creditPaise)} is in your wallet and comes off your next order automatically.`
            : "Sorry about that. Thanks for telling us.",
        walletPaise: w.balancePaise,
      };
    },

    getTasteNotes(customerId) {
      mustCustomer(customerId);
      return structuredClone(s.notes.get(customerId) ?? []);
    },

    deleteTasteNote(customerId, noteId) {
      mustCustomer(customerId);
      const list = s.notes.get(customerId) ?? [];
      const i = list.findIndex((n) => n.id === noteId);
      if (i < 0) throw new OrdersError("not_found", `No note ${String(noteId)}.`);
      list.splice(i, 1);
      s.notes.set(customerId, list);
      return structuredClone(list);
    },

    answerDoor(customerId, orderId, answer) {
      const a = parseDoorAnswer(answer);
      const rec = mustOrderFor(orderId, customerId); // not_found for unknown and for someone else's
      const o = rec.order;
      if (o.status !== "delivered") throw new OrdersError("not_delivered", "You can answer once the order is delivered.");
      if (o.doorAnswer) throw new OrdersError("already_reported", "You already told us about this order.");
      const t = iso(now());
      o.doorAnswer = { kind: a.kind, at: t };
      if (a.kind === "something_wrong") return { message: "Sorry. Tell us what went wrong and we'll fix it." };
      const main = mainDishOf(o);
      const note: TasteNote = {
        id: newId("tn"),
        kind: a.kind === "loved" ? "loved" : "notForMe",
        ...(a.kind === "not_for_me" && a.reason ? { reason: a.reason } : {}),
        dishId: main.dishId,
        restaurantId: o.restaurantId,
        createdAt: t,
        source: { type: "door", orderId: o.id },
      };
      const list = s.notes.get(customerId) ?? [];
      list.unshift(note);
      if (list.length > MAX_NOTES) list.length = MAX_NOTES;
      s.notes.set(customerId, list);
      const message =
        a.kind === "loved"
          ? `Noted: you loved ${main.name}.`
          : `Noted: ${main.name} was not for you${a.reason ? ` (${REASON_WORDS[a.reason]})` : ""}. I won't suggest it again.`;
      return { note: structuredClone(note), message };
    },

    checkGroupCart(customerId, lines, group, quote) {
      const c = mustCustomer(customerId);
      return checkGroupAssignments(c, (id) => s.cat.dishes.get(id), lines, group, quote).checks;
    },

    checkGroupOrder(customerId, lines, group, quote) {
      const c = mustCustomer(customerId);
      return structuredClone(checkGroupAssignments(c, (id) => s.cat.dishes.get(id), lines, group, quote));
    },

    getWallet(customerId) {
      mustCustomer(customerId);
      syncCustomer(customerId);
      const w = s.wallets.get(customerId);
      return structuredClone({ balancePaise: w?.balancePaise ?? 0, entries: w?.entries ?? [] });
    },

    reset() {
      s = init();
      savedHours.clear();
      fitEpoch++;
      fitViews.clear();
    },

    setKitchenClosed(restaurantId, closed) {
      const r = s.cat.restaurants.get(restaurantId);
      if (!r) throw new OrdersError("not_found", `No restaurant ${String(restaurantId)}.`);
      fitEpoch++;
      fitViews.clear();
      if (closed) {
        if (!savedHours.has(restaurantId)) savedHours.set(restaurantId, r.openHours);
        // A one-minute window at 03:00: closed at every hour a test or demo runs.
        r.openHours = { open: "03:00", close: "03:01" };
      } else if (savedHours.has(restaurantId)) {
        r.openHours = savedHours.get(restaurantId)!;
        savedHours.delete(restaurantId);
      }
    },

    exportState() {
      const { cat: _cat, ...rest } = s;
      // Round 9 marker: this snapshot knows about the allergy question, so a customer in it without
      // allergyCheck truly never answered and must NOT be migrated as confirmed on the way back in.
      return { ...rest, [ALLERGY_AWARE]: true } as unknown as OrdersStateSnapshot;
    },

    importState(snapshot) {
      const fresh = init();
      const { [ALLERGY_AWARE]: allergyAware, ...saved } = snapshot as unknown as Omit<State, "cat"> & { [ALLERGY_AWARE]?: boolean };
      s = { ...fresh, ...saved, cat: fresh.cat };
      fitEpoch++;
      fitViews.clear();
      // A snapshot saved by an older build may predate a seed customer (Meera, round 3): add any
      // seed customer it lacks, so the demo picker never points at a customer that isn't there.
      // Anything that did not come back as a Map (hand-edited or corrupt storage) starts fresh.
      for (const k of Object.keys(fresh) as (keyof State)[]) {
        if (k !== "cat" && !(s[k] instanceof Map)) (s as unknown as Record<string, unknown>)[k] = fresh[k];
      }
      for (const [id, c] of fresh.customers) if (!s.customers.has(id)) s.customers.set(id, c);
      // Round 9 migration (no VERSION bump): anyone saved before the allergy question existed went
      // through the old setup, which always asked allergies, so they count as confirmed ("legacy").
      // Only for snapshots from before round 9: in a newer one, no allergyCheck means never answered.
      if (!allergyAware) for (const c of s.customers.values()) if (!c.allergyCheck) c.allergyCheck = { confirmedAt: iso(now()), via: "legacy" };
      for (const rec of s.orders.values()) if (rec.order.firstOrder === undefined) rec.order.firstOrder = false;
    },

    stats() {
      return { restaurants: s.cat.restaurants.size, dishes: s.cat.dishes.size };
    },

    extendMenu(menu) {
      if (menu === seedMenu) return;
      const kitchens = new Set(menu.restaurants.map((r) => r.id));
      if (kitchens.size !== s.cat.restaurants.size || [...s.cat.restaurants.keys()].some((id) => !kitchens.has(id)))
        throw new OrdersError("bad_request", "extendMenu: the new menu must have the same kitchens.");
      const cat = loadCatalogue(menu, opts.customers, { trustedSeed: opts.trustedSeed });
      for (const d of s.cat.dishes.values()) {
        const n = cat.dishes.get(d.id);
        if (!n || n.restaurantId !== d.restaurantId || n.pricePaise !== d.pricePaise || n.name !== d.name)
          throw new OrdersError("bad_request", `extendMenu: dish ${d.id} is missing or changed in the new menu.`);
      }
      seedMenu = menu;
      // Kitchens (hours closed by setKitchenClosed) and seed customers stay; dishes and the index are new.
      s.cat = { ...cat, restaurants: s.cat.restaurants, seedCustomers: s.cat.seedCustomers };
      fitEpoch++;
      fitViews.clear();
    },

    menuScope() {
      return s.cat.index;
    },

    menuVersion() {
      const ix = s.cat.index;
      let v = MENU_VERSIONS.get(ix);
      if (v === undefined) MENU_VERSIONS.set(ix, (v = menuVersion(s.cat.dishes.values(), s.cat.restaurants.values())));
      return v;
    },
  };
  return service;
}
