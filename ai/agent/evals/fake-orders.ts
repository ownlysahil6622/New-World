// In-memory OrdersService test double for ai/agent tests and evals. Owner: Liang.
// Implements the contract in services/orders/src/types.ts and the pricing rules in
// docs/decisions/0002 so the agent can be built and measured while Werner ships the
// real service. The agent never imports this file; only tests and the eval runner do.
// Fixtures: evals/fixtures/catalogue.json (a contract-format snapshot of the seed menu)
// and evals/fixtures/customers.json.
import { readFileSync } from "node:fs";
import type {
  Address,
  Allergen,
  Cart,
  CartLine,
  ConfirmationCard,
  ConfirmOrderResponse,
  Customer,
  Diet,
  Dish,
  DishHit,
  DishLookupHit,
  DishLookupQuery,
  DoorAnswer,
  DoorAnswerResponse,
  GroupAssignment,
  GroupRequest,
  MatchCheck,
  LatLng,
  MenuSearchQuery,
  Order,
  OrdersService,
  Quote,
  QuoteLine,
  Restaurant,
  SeedCustomersFile,
  SeedRestaurantsFile,
  SimulatePaymentResponse,
  TasteEditSignal,
  TasteInsight,
  TasteInsights,
  TasteNote,
  TasteProfile,
  Usual,
} from "@newworld/orders/types";
// Round 8: the same hard group gate the real service runs (single source of truth).
import { checkGroupAssignments } from "@newworld/orders/group";
// Round 27: the real service's posting-list helpers (the fake keeps its own matching rules, see FakeIndex).
import { TopK, intersectSorted, unionSorted, type Postings } from "@newworld/orders/menu-index";
import { readFullMenu } from "@newworld/orders/menu";
import { ist, openAt } from "../src/nudge.ts";
import { TASTE_NOTE, emptyTasteMemory, forgetLearned, learnTaste, watchingNotes, type LearnSignal, type TasteMemory } from "@newworld/orders/taste";

export class FakeOrdersError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const DIET_RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };
// Matches SERVICE_RADIUS_KM in services/orders/src/pricing.ts (10 km). Was 7, which hid h21-style
// matches the real service would return.
const RADIUS_KM = 10;
const QUOTE_TTL_MS = 10 * 60 * 1000;
/** Same order as String#localeCompare (default locale), several times faster in a hot comparison (as in the real service). */
const collate = new Intl.Collator().compare;

function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function readJson<T>(rel: string): T {
  return JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8")) as T;
}

/**
 * Round 27: menus parsed once per process (76 fakes in the tests, 112k dishes in the scale bench).
 * Read-only: every fake builds its own Dish and kitchen objects from them.
 */
const MENUS = new Map<string, SeedRestaurantsFile>();
function readMenu(which: "seed17" | "seed" | "fixture"): SeedRestaurantsFile {
  let m = MENUS.get(which);
  if (!m) {
    // seed17 is the live menu: restaurants.json plus the generated dishes, as the real service loads it.
    m = which === "seed17" ? readFullMenu() : readJson<SeedRestaurantsFile>(which === "seed" ? "./fixtures/catalogue-seed.json" : "./fixtures/catalogue.json");
    MENUS.set(which, m);
  }
  return m;
}

/**
 * Round 27 (Werner): the fake's menu index, built once per menu and shared by every fake over it.
 * At 112k dishes the fake's full scan (a lower-cased text per dish, substring tests, a sort of every
 * hit) made an agent turn take seconds. The fake keeps its own matching rules, which differ from the
 * real service on purpose (older evals were written against them): a query word of 3+ letters matches
 * when it is a SUBSTRING of the dish's name, tags, kitchen cuisines or description. Every such text
 * splits into [a-z0-9] runs, and a word with no separator in it is a substring of the text exactly when
 * it is a substring of one run, so: runs -> dishes, and a query word -> the union of the runs holding it.
 */
interface FakeIndex {
  /** Text runs (3+ chars) -> dish positions, ascending. */
  runs: Map<string, Int32Array>;
  /** Query word -> dish positions whose text contains it (memo). */
  wordMemo: Map<string, Postings>;
  byKind: Map<string, Int32Array>;
  byCourse: Map<string, Int32Array>;
  /** lookupDish words (2+ chars, as written) of dish names -> dish positions. */
  byNameWord: Map<string, Int32Array>;
  /** Each dish's kitchen, as a position in seedR.restaurants. */
  restOrd: Int32Array;
}
const FAKE_INDEX = new WeakMap<SeedRestaurantsFile, FakeIndex>();
function toPostings(m: Map<string, number[]>): Map<string, Int32Array> {
  return new Map([...m].map(([k, v]) => [k, Int32Array.from(v)]));
}
function fakeIndexFor(seedR: SeedRestaurantsFile): FakeIndex {
  let ix = FAKE_INDEX.get(seedR);
  if (ix) return ix;
  const runs = new Map<string, number[]>();
  const byKind = new Map<string, number[]>();
  const byCourse = new Map<string, number[]>();
  const byNameWord = new Map<string, number[]>();
  const add = (m: Map<string, number[]>, k: string, i: number) => {
    const l = m.get(k);
    if (!l) m.set(k, [i]);
    else if (l[l.length - 1] !== i) l.push(i);
  };
  let i = 0;
  const ords: number[] = [];
  for (const [k, r] of seedR.restaurants.entries()) {
    for (const d of r.dishes) {
      ords.push(k);
      const hay = `${d.name} ${d.tags.join(" ")} ${r.cuisines.join(" ")} ${d.description}`.toLowerCase();
      for (const run of hay.split(/[^a-z0-9]+/)) if (run.length > 2) add(runs, run, i);
      if (d.kind) add(byKind, d.kind, i);
      add(byCourse, d.course, i);
      for (const w of d.name.toLowerCase().split(/[^a-z0-9]+/)) if (w.length > 1) add(byNameWord, w, i);
      i++;
    }
  }
  ix = { runs: toPostings(runs), wordMemo: new Map(), byKind: toPostings(byKind), byCourse: toPostings(byCourse), byNameWord: toPostings(byNameWord), restOrd: Int32Array.from(ords) };
  FAKE_INDEX.set(seedR, ix);
  return ix;
}
/** Dishes whose search text contains `w` (substring), ascending. */
function wordPostings(ix: FakeIndex, w: string): Postings {
  let p = ix.wordMemo.get(w);
  if (!p) {
    const lists: Postings[] = [];
    for (const [run, l] of ix.runs) if (run.includes(w)) lists.push(l);
    p = unionSorted(lists);
    if (ix.wordMemo.size > 5000) ix.wordMemo.clear();
    ix.wordMemo.set(w, p);
  }
  return p;
}

export interface FakeOrdersOptions {
  now?: () => Date;
  /**
   * Round 7: add sample trust data (decision 0004) the way the seed does: dish rating, ratingCount,
   * ordersThisWeek; restaurant rating, ratingCount, onTimePct, hygiene, reviews. Deterministic
   * (hash of the id), so evals are stable. Off by default: the agent must work without it.
   */
  demoData?: boolean;
  /**
   * Round 11: "seed" loads fixtures/catalogue-seed.json and customers-seed.json, a snapshot of the full
   * seed (89 kitchens, 2,200 dishes; cus_demo veg + peanut, cus_demo2, cus_demo3), for the dish-answer evals
   * and the p95 on the real catalogue size. Default "fixture" (the 203-dish set every older eval uses).
   */
  catalogue?: "fixture" | "seed" | "seed17";
  /** Round 27: a menu and customers given directly (benchmarks at 112k dishes). Wins over `catalogue`. */
  menu?: { restaurants: SeedRestaurantsFile; customers: SeedCustomersFile };
}

/** Deterministic 0..1 from a string (FNV-1a). */
function unit(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10_000) / 10_000;
}

export function createFakeOrdersService(opts: FakeOrdersOptions = {}): OrdersService & {
  /** Test hook: every quote ever created. */
  _quotes: Map<string, Quote>;
  /** Test hook: feed the taste learner directly (e.g. a delivered order). */
  _learn(customerId: string, signal: LearnSignal): TasteInsight[];
  /** Round 9: any paid order (any status). */
  hasPaidOrder(customerId: string): boolean;
  /** Test hook (round 9): mark a paid-but-undelivered order. */
  _markPaid(customerId: string): void;
  /** Test hook (round 9): add a first-time customer; omit allergens for "never asked". */
  _addCustomer(input: { id: string; diet?: Diet; jain?: boolean; vegan?: boolean; allergens?: Allergen[]; spiceLevel?: TasteProfile["spiceLevel"]; addressFrom?: string }): Customer;
  /** Test hook (round 8): add a taste note as if the customer answered the door moment. */
  _addNote(customerId: string, note: Omit<TasteNote, "id" | "source"> & { id?: string; orderId?: string }): TasteNote;
} {
  const now = opts.now ?? (() => new Date());
  // Round 17: "seed17" reads the live seed menus (4,203 dishes, 1,000 burgers and biryanis added to existing
  // kitchens) with the snapshot's seed customers, so the round 17 set runs on the same dishes on both services.
  const full = !!opts.menu || opts.catalogue === "seed" || opts.catalogue === "seed17";
  const seedR = opts.menu?.restaurants ?? readMenu(opts.catalogue === "seed17" ? "seed17" : full ? "seed" : "fixture");
  const fix = fakeIndexFor(seedR);
  const seedC = opts.menu?.customers ?? readJson<SeedCustomersFile>(full ? "./fixtures/customers-seed.json" : "./fixtures/customers.json");

  let restaurants = new Map<string, Restaurant>();
  let dishes = new Map<string, Dish>();
  /** Round 27: dishes by index position (see FakeIndex), and their seed `available` for reset(). */
  let dishList: Dish[] = [];
  let seedAvailable: boolean[] = [];
  let customers = new Map<string, Customer>();
  let carts = new Map<string, Cart>();
  const quotes = new Map<string, Quote>();
  let orders = new Map<string, Order>();
  let taste = new Map<string, TasteMemory>();
  let notes = new Map<string, TasteNote[]>();
  let byRestaurant = new Map<string, Dish[]>();
  const doorAnswered = new Set<string>();
  const paidCustomers = new Set<string>();
  let seq = 0;
  const id = (p: string) => `${p}_${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  function load() {
    restaurants = new Map();
    customers = new Map();
    carts = new Map();
    quotes.clear();
    orders = new Map();
    taste = new Map();
    notes = new Map();
    doorAnswered.clear();
    paidCustomers.clear();
    for (const r of seedR.restaurants) {
      const { dishes: ds, packagingFeeRupees, ...rest } = r;
      const demoR = opts.demoData
        ? {
            rating: Math.round((3.8 + 1.1 * unit(`${r.id}:r`)) * 10) / 10,
            ratingCount: 200 + Math.round(4800 * unit(`${r.id}:n`)),
            onTimePct: 82 + Math.round(16 * unit(`${r.id}:t`)),
            hygiene: (unit(`${r.id}:h`) < 0.7 ? "A" : "B") as "A" | "B",
            reviews: [{ dishId: ds[0]?.id, name: "Sample reviewer", stars: 4, text: "Sample review text." }],
          }
        : {};
      restaurants.set(r.id, { ...rest, packagingFeePaise: packagingFeeRupees * 100, ...demoR });
    }
    // Round 27: dish objects are built once per fake (112k of them); reset() puts back only what tests
    // change on them (available). Nothing else on a dish is ever written: the real service freezes them.
    if (dishList.length) {
      for (let i = 0; i < dishList.length; i++) dishList[i]!.available = seedAvailable[i]!;
    } else {
      for (const r of seedR.restaurants) for (const d of r.dishes) {
        const { priceRupees, ...drest } = d;
        const demoD = opts.demoData
          ? {
              rating: Math.round((3.6 + 1.3 * unit(`${d.id}:r`)) * 10) / 10,
              ratingCount: 20 + Math.round(2400 * unit(`${d.id}:n`)),
              ordersThisWeek: 3 + Math.round(400 * unit(`${d.id}:w`)),
            }
          : {};
        // Contract: Dish.jain is always set by the service (true for Jain dishes), as the real seed loader does.
        const dish: Dish = { ...drest, jain: drest.jain ?? drest.tags.includes("jain"), restaurantId: r.id, pricePaise: priceRupees * 100, ...demoD };
        dishes.set(d.id, dish);
        dishList.push(dish);
        seedAvailable.push(dish.available);
      }
      byRestaurant = new Map();
      for (const d of dishes.values()) {
        const arr = byRestaurant.get(d.restaurantId) ?? [];
        arr.push(d);
        byRestaurant.set(d.restaurantId, arr);
      }
    }
    for (const c of seedC.customers) {
      customers.set(c.id, {
        id: c.id,
        name: c.name,
        phone: c.phone,
        address: c.address,
        tasteProfile: structuredClone(c.tasteProfile),
        orderHistory: c.pastOrders.map((o, i) => ({
          orderId: `ord_seed_${c.id}_${i}`,
          restaurantId: o.restaurantId,
          lines: o.lines,
          grandTotalPaise: 0,
          placedAt: o.placedAt,
        })),
        // Round 9: customers saved before the allergy question count as answered (the service's legacy migration).
        allergyCheck: { confirmedAt: "2026-12-01T00:00:00.000Z", via: "legacy" },
      });
    }
  }
  load();

  function mustCustomer(cid: string): Customer {
    const c = customers.get(cid);
    if (!c) throw new FakeOrdersError("not_found", `customer ${cid}`);
    return c;
  }

  function dishAllowed(d: Dish, p: TasteProfile, extraAllergens: Allergen[] = [], diet?: Diet): boolean {
    const strictest = diet && DIET_RANK[diet] < DIET_RANK[p.diet] ? diet : p.diet;
    if (DIET_RANK[d.diet] > DIET_RANK[strictest]) return false;
    const banned = new Set([...p.allergens, ...extraAllergens]);
    if (d.allergens.some((a) => banned.has(a))) return false;
    // Same hard rules as the real service: the profile's Jain and vegan flags.
    if (p.jain && !d.jain) return false;
    if (p.vegan && (d.diet !== "veg" || d.allergens.some((a) => a === "dairy" || a === "egg"))) return false;
    return true;
  }

  /** dishAllowed with the banned set built once (the menu loops call it per dish). */
  function allowedFor(p: TasteProfile, extraAllergens: Allergen[] = [], diet?: Diet): (d: Dish) => boolean {
    const strictest = diet && DIET_RANK[diet] < DIET_RANK[p.diet] ? diet : p.diet;
    const banned = new Set([...p.allergens, ...extraAllergens]);
    return (d) => {
      if (DIET_RANK[d.diet] > DIET_RANK[strictest]) return false;
      if (d.allergens.some((a) => banned.has(a))) return false;
      if (p.jain && !d.jain) return false;
      if (p.vegan && (d.diet !== "veg" || d.allergens.some((a) => a === "dairy" || a === "egg"))) return false;
      return true;
    };
  }

  /**
   * Round 27: allowedFor over every dish, one byte each, kept for the last few rule sets (an agent turn asks
   * the menu many times with the same diet and allergies). Uses only fields tests never change.
   */
  const fits = new Map<string, Uint8Array>();
  function fitFor(p: TasteProfile, extraAllergens: Allergen[] = [], diet?: Diet): Uint8Array {
    const key = JSON.stringify([p.diet, [...p.allergens].sort(), !!p.jain, !!p.vegan, [...extraAllergens].sort(), diet ?? ""]);
    let f = fits.get(key);
    if (!f) {
      const allowed = allowedFor(p, extraAllergens, diet);
      f = new Uint8Array(dishList.length);
      for (let i = 0; i < f.length; i++) if (allowed(dishList[i]!)) f[i] = 1;
      if (fits.size >= 16) fits.delete(fits.keys().next().value!);
      fits.set(key, f);
    }
    return f;
  }

  /** Round 9: never asked "Anything you can't eat?" -> no cart, no quote, no order (409 in the real service). */
  function mustBeConfirmed(c: Customer) {
    if (c.allergyCheck === undefined) throw new FakeOrdersError("allergies_unconfirmed", `customer ${c.id} has not answered the allergy question`);
  }

  function distance(r: Restaurant, a: Address) {
    return haversineKm(r.location, a.location);
  }

  function pickDisplay(r: Restaurant) {
    return { id: r.id, name: r.name, area: r.area };
  }

  // Round 22 (latency at 12k dishes): distances per address are computed once, not per dish per query.
  const kmByAddr = new Map<string, Map<string, number>>();
  function kmTo(r: Restaurant, a: Address): number {
    const key = `${a.location.lat},${a.location.lng}`;
    let m = kmByAddr.get(key);
    if (!m) kmByAddr.set(key, (m = new Map()));
    let km = m.get(r.id);
    if (km === undefined) m.set(r.id, (km = distance(r, a)));
    return km;
  }

  /**
   * Calls `fn` for every dish that matches `q`, with its score (query words found). Round 27: candidates
   * come from the FakeIndex posting lists instead of a scan; the filters and the score are the fake's
   * own, unchanged, so the answers are the same as the round 22 scan.
   */
  function eachMatch(q: MenuSearchQuery, fn: (d: Dish, r: Restaurant, km: number, score: number) => void): void {
    const c = mustCustomer(q.customerId);
    const words = (q.text ?? "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2);
    const kinds = new Set<string>([...(q.kinds ?? []), ...(q.kind ? [q.kind] : [])]);
    const both = q.kind && q.kinds?.length ? q.kind : undefined;
    const exD = q.excludeDishIds?.length ? new Set(q.excludeDishIds) : undefined;
    const tags = q.tags?.map((t) => t.toLowerCase());
    const minutes = full && opts.now && (q.openNow ?? true) ? ist(now()).minutes : undefined;
    // Per kitchen, once per query: the record, and its distance when open and in range (else NaN).
    const nk = seedR.restaurants.length;
    const rs = new Array<Restaurant>(nk);
    const kmR = new Float64Array(nk);
    for (let k = 0; k < nk; k++) {
      const r = (rs[k] = restaurants.get(seedR.restaurants[k]!.id)!);
      // Round 12: the full seed catalogue keeps its opening hours (like the real service), so
      // "closed now, opens at" can be evaluated. Only with an explicit clock; the fixture set stays clock-free.
      const km = minutes !== undefined && r.openHours && !openAt(r.openHours, minutes) ? NaN : kmTo(r, c.address);
      kmR[k] = km > RADIUS_KM || (q.cuisines?.length && !q.cuisines.some((x) => r.cuisines.includes(x.toLowerCase()))) ? NaN : km;
    }
    const restOrd = fix.restOrd;
    const fit = fitFor(c.tasteProfile, q.excludeAllergens, q.diet);
    // Candidates: dishes holding any query word, of any asked kind, of any asked course.
    const lists: Postings[] = [];
    let score: Uint16Array | undefined;
    if (words.length) {
      score = new Uint16Array(dishList.length);
      const per: Postings[] = [];
      for (const w of words) {
        const p = wordPostings(fix, w);
        for (let j = 0; j < p.length; j++) score[p[j]!]!++;
        per.push(p);
      }
      lists.push(unionSorted(per));
    }
    if (kinds.size) lists.push(unionSorted([...kinds].map((k) => fix.byKind.get(k) ?? [])));
    if (q.courses?.length) lists.push(unionSorted(q.courses.map((k) => fix.byCourse.get(k) ?? [])));
    let cand: Postings | undefined;
    if (lists.length) {
      lists.sort((x, y) => x.length - y.length);
      cand = lists[0]!;
      for (let k = 1; k < lists.length && cand.length; k++) cand = intersectSorted(cand, lists[k]!);
    }
    const n = cand ? cand.length : dishList.length;
    const phrase = words.length >= 2 ? ` ${words.join(" ")} ` : undefined;
    for (let j = 0; j < n; j++) {
      const i = cand ? cand[j]! : j;
      if (!fit[i]) continue;
      const d = dishList[i]!;
      if (!d.available) continue;
      if (kinds.size && (!d.kind || !kinds.has(d.kind) || (both && d.kind !== both))) continue;
      if (q.style && d.style !== q.style) continue;
      if (q.crust && d.crust !== q.crust) continue;
      if (q.size && d.size !== q.size) continue;
      if (exD?.has(d.id)) continue;
      if (q.jain && !d.jain) continue;
      if (tags?.length && !tags.some((t) => d.tags.includes(t))) continue;
      if (q.courses?.length && !q.courses.includes(d.course)) continue;
      if (q.minSpice !== undefined && d.spiceLevel < q.minSpice) continue;
      if (q.maxSpice !== undefined && d.spiceLevel > q.maxSpice) continue;
      if (q.maxPricePaise !== undefined && d.pricePaise > q.maxPricePaise) continue;
      if (q.minRatingCount !== undefined && !((d.ratingCount ?? 0) >= q.minRatingCount)) continue;
      const k = restOrd[i]!;
      const km = kmR[k]!;
      if (Number.isNaN(km)) continue;
      let sc = score ? score[i]! : 0;
      if (score && sc === 0) continue;
      // Round 27: mirror of the real service's phrase bonus: the words side by side in the name rank above the same words apart.
      if (phrase && sc >= words.length) {
        const nm = ` ${d.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
        if (nm.includes(phrase)) sc += nm === phrase ? 2 : 1;
      }
      fn(d, rs[k]!, Math.round(km * 10) / 10, sc);
    }
  }

  const svc = {
    _quotes: quotes,

    searchMenu(q: MenuSearchQuery): DishHit[] & { readonly total: number } {
      // Best first: score, then distance, then id. Round 27: the best `limit` are kept as they come (TopK)
      // instead of sorting every hit; the order is total (ids are unique), so the page is the same.
      const limit = Math.trunc(Math.min(Math.max(q.limit ?? 20, 1), 50));
      // Round 22: mirror of the real maxPerRestaurant (best first within each kitchen, then the page).
      const perR = q.maxPerRestaurant === undefined ? 0 : Math.max(1, Math.floor(q.maxPerRestaurant));
      type Hit = { d: Dish; r: Restaurant; km: number; score: number };
      const cmp = (a: Hit, b: Hit) => b.score - a.score || a.km - b.km || collate(a.d.id, b.d.id);
      const top = new TopK<Hit>(limit > 0 ? limit : 0, cmp);
      const byR = perR ? new Map<string, TopK<Hit>>() : undefined;
      let total = 0;
      const probe: Hit = { d: undefined as unknown as Dish, r: undefined as unknown as Restaurant, km: 0, score: 0 };
      eachMatch(q, (d, r, km, score) => {
        total++;
        if (!(limit > 0)) return;
        let t = top;
        if (byR) {
          const got = byR.get(r.id);
          if (!got) byR.set(r.id, (t = new TopK<Hit>(perR, cmp)));
          else t = got;
        }
        // Most hits lose to the page's current last: compare before allocating one.
        const last = t.items.length >= (byR ? perR : limit) ? t.items[t.items.length - 1] : undefined;
        if (last) {
          probe.d = d, probe.r = r, probe.km = km, probe.score = score;
          if (cmp(probe, last) >= 0) return;
        }
        t.offer({ d, r, km, score });
      });
      if (byR) for (const t of byR.values()) for (const h of t.items) top.offer(h);
      const out: DishHit[] = top.items.map(({ d, r, km }) => ({ dish: d, restaurant: { ...pickDisplay(r), cuisines: r.cuisines }, distanceKm: km }));
      Object.defineProperty(out, "total", { value: total, enumerable: false });
      return out as DishHit[] & { readonly total: number };
    },

    /** Round 27: mirror of the real kitchenMenu (searchMenu's filters, no text, one kitchen, menu order, no page). */
    kitchenMenu(q: { customerId: string; restaurantId: string; diet?: Diet; excludeAllergens?: Allergen[]; openNow?: boolean; excludeDishIds?: string[] }): DishHit[] {
      const out: DishHit[] = [];
      const { restaurantId, ...rest } = q;
      eachMatch(rest, (d, r, km) => {
        if (r.id === restaurantId) out.push({ dish: d, restaurant: { ...pickDisplay(r), cuisines: r.cuisines }, distanceKm: km });
      });
      return out;
    },

    /** Round 22: mirror of the real countMenu (same filters as searchMenu, no page). */
    countMenu(cid: string, q: Omit<MenuSearchQuery, "customerId" | "limit" | "maxPerRestaurant"> = {}) {
      let n = 0;
      const kitchens = new Set<string>();
      eachMatch({ ...q, customerId: cid }, (_d, r) => {
        n++;
        kitchens.add(r.id);
      });
      return { dishes: n, kitchens: kitchens.size };
    },

    // Round 11 (Werner): mirror of the real lookupDish. Read-only, includes dishes the customer
    // can't eat (with `conflict`), exact names only when any exist. The fake has no clock, so
    // every kitchen counts as open.
    lookupDish(q: DishLookupQuery): DishLookupHit[] {
      const c = mustCustomer(q.customerId);
      const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
      const qw = words(q.name ?? "");
      if (!qw.length) return [];
      const key = qw.join(" ");
      const limit = Math.min(Math.max(q.limit ?? 10, 1), 50);
      const exact: DishLookupHit[] = [];
      const close: DishLookupHit[] = [];
      // Round 27: only dishes whose name has every query word (an exact name has them all too).
      let cand: Postings | undefined;
      for (const w of new Set(qw)) {
        const l = fix.byNameWord.get(w);
        if (!l) return [];
        cand = cand ? intersectSorted(cand, l) : l;
      }
      for (const i of cand!) {
        const d = dishList[i]!;
        if (!d.available) continue;
        const r = restaurants.get(d.restaurantId)!;
        const km = distance(r, c.address);
        if (km > RADIUS_KM) continue;
        const nw = words(d.name);
        const isExact = nw.join(" ") === key;
        if (!isExact && !qw.every((w) => nw.includes(w))) continue;
        const hit: DishLookupHit = {
          dish: d,
          restaurant: { ...pickDisplay(r), cuisines: r.cuisines },
          distanceKm: Math.round(km * 10) / 10,
          match: isExact ? "exact" : "close",
          openNow: true,
          ...(dishAllowed(d, c.tasteProfile) ? {} : { conflict: `${d.name} does not fit this customer's diet or allergies.` }),
        };
        (isExact ? exact : close).push(hit);
      }
      const pool = exact.length ? exact : close;
      pool.sort((a, b) => words(a.dish.name).length - words(b.dish.name).length || a.distanceKm - b.distanceKm || a.dish.id.localeCompare(b.dish.id));
      return pool.slice(0, limit);
    },

    getRestaurant(rid: string) {
      const r = restaurants.get(rid);
      if (!r) return undefined;
      return { restaurant: r, dishes: [...(byRestaurant.get(rid) ?? [])] };
    },

    getDish(did: string) {
      return dishes.get(did);
    },

    getCustomer(cid: string) {
      return customers.get(cid);
    },

    getUsuals(cid: string): Usual[] {
      const c = mustCustomer(cid);
      const groups = new Map<string, Usual>();
      for (const o of c.orderHistory) {
        const lines = [...o.lines].sort((a, b) => a.dishId.localeCompare(b.dishId));
        const key = o.restaurantId + "|" + lines.map((l) => `${l.dishId}x${l.qty}`).join(",");
        const g = groups.get(key);
        if (g) {
          g.timesOrdered++;
          if (o.placedAt > g.lastOrderedAt) g.lastOrderedAt = o.placedAt;
        } else {
          groups.set(key, {
            id: "usl_" + Buffer.from(key).toString("base64url").slice(0, 16),
            restaurantId: o.restaurantId,
            restaurantName: restaurants.get(o.restaurantId)?.name ?? o.restaurantId,
            lines: lines.map((l) => ({ ...l, name: dishes.get(l.dishId)?.name ?? l.dishId })),
            timesOrdered: 1,
            lastOrderedAt: o.placedAt,
          });
        }
      }
      return [...groups.values()]
        .filter((u) => u.timesOrdered >= 2)
        .sort((a, b) => b.timesOrdered - a.timesOrdered || b.lastOrderedAt.localeCompare(a.lastOrderedAt));
    },

    updateTasteProfile(cid: string, patch: Partial<TasteProfile>) {
      const c = mustCustomer(cid);
      c.tasteProfile = { ...c.tasteProfile, ...patch };
      // Jain and vegan are vegetarian diets (as in the service).
      if (c.tasteProfile.jain || c.tasteProfile.vegan) c.tasteProfile.diet = "veg";
      // Round 9: answering about allergies (even with none) confirms them.
      if (patch.allergens) c.allergyCheck = { confirmedAt: now().toISOString(), via: "profile" };
      return c;
    },

    /** Round 9 accessor (requested for the real service): any paid order, whatever its status. */
    hasPaidOrder(cid: string): boolean {
      return paidCustomers.has(cid);
    },
    /** Test hook (round 9): the customer paid an order that is not delivered yet (not in orderHistory). */
    _markPaid(cid: string): void {
      paidCustomers.add(cid);
    },

    /**
     * Test hook (round 9): a brand-new customer as the one setup screen makes them. No history, spice medium,
     * no usual budget. `allergens` omitted = never asked (unconfirmed); [] = "Nothing, show me food".
     */
    _addCustomer(input: { id: string; diet?: Diet; jain?: boolean; vegan?: boolean; allergens?: Allergen[]; spiceLevel?: TasteProfile["spiceLevel"]; addressFrom?: string }): Customer {
      const from = mustCustomer(input.addressFrom ?? "cus_demo");
      const c: Customer = {
        id: input.id,
        name: "You",
        phone: "+91 90000 09999",
        address: structuredClone(from.address),
        tasteProfile: {
          diet: input.jain || input.vegan ? "veg" : (input.diet ?? "non_veg"),
          allergens: [...(input.allergens ?? [])],
          spiceLevel: input.spiceLevel ?? 2,
          likes: [],
          dislikes: [],
          ...(input.jain ? { jain: true } : {}),
          ...(input.vegan ? { vegan: true } : {}),
        },
        orderHistory: [],
        ...(Array.isArray(input.allergens) ? { allergyCheck: { confirmedAt: now().toISOString(), via: "setup" as const } } : {}),
      };
      customers.set(c.id, c);
      return c;
    },

    /** Test hook: feed the learner as if an order was delivered. */
    _learn(cid: string, signal: LearnSignal): TasteInsight[] {
      const c = mustCustomer(cid);
      const r = learnTaste(c.tasteProfile, taste.get(cid) ?? emptyTasteMemory(), signal, now().toISOString(), (n) => `tin_${cid}_${n}`);
      c.tasteProfile = r.profile;
      taste.set(cid, r.memory);
      return r.insights;
    },

    recordTasteSignal(cid: string, signal: TasteEditSignal): TasteInsight | undefined {
      const resolved: LearnSignal =
        signal.type === "removed_dish" ? { type: "removed_dish", dishId: signal.dishId, dishName: dishes.get(signal.dishId)?.name ?? signal.dishId } : signal;
      const out = svc._learn(cid, resolved);
      return out[out.length - 1];
    },

    getTasteInsights(cid: string): TasteInsights {
      const c = mustCustomer(cid);
      const m = taste.get(cid) ?? emptyTasteMemory();
      return { customerId: cid, profile: c.tasteProfile, learned: m.learned, watching: watchingNotes(m), note: TASTE_NOTE, paused: !!m.paused, ...(m.forgottenAt ? { forgottenAt: m.forgottenAt } : {}) };
    },

    setLearningPaused(cid: string, paused: boolean): TasteInsights {
      taste.set(cid, { ...(taste.get(cid) ?? emptyTasteMemory()), paused });
      return svc.getTasteInsights(cid);
    },

    forgetTaste(cid: string): TasteInsights {
      const c = mustCustomer(cid);
      const r = forgetLearned(c.tasteProfile, taste.get(cid) ?? emptyTasteMemory(), now().toISOString());
      c.tasteProfile = r.profile;
      taste.set(cid, r.memory);
      return svc.getTasteInsights(cid);
    },

    buildCart(cid: string, rid: string, lines: CartLine[]): Cart {
      const c = mustCustomer(cid);
      mustBeConfirmed(c);
      if (!restaurants.has(rid)) throw new FakeOrdersError("not_found", `restaurant ${rid}`);
      if (!lines.length) throw new FakeOrdersError("bad_request", "empty cart");
      for (const l of lines) {
        const d = dishes.get(l.dishId);
        if (!d || d.restaurantId !== rid) throw new FakeOrdersError("not_found", `dish ${l.dishId}`);
        if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 20) throw new FakeOrdersError("bad_request", "qty");
        if (!d.available) throw new FakeOrdersError("dish_unavailable", d.id);
        if (!dishAllowed(d, c.tasteProfile)) throw new FakeOrdersError("allergen_conflict", d.id);
      }
      const cart: Cart = { id: id("crt"), customerId: cid, restaurantId: rid, lines, createdAt: now().toISOString() };
      carts.set(cart.id, cart);
      return cart;
    },

    quote(cartId: string): Quote {
      const cart = carts.get(cartId);
      if (!cart) throw new FakeOrdersError("not_found", `cart ${cartId}`);
      const c = mustCustomer(cart.customerId);
      mustBeConfirmed(c);
      const r = restaurants.get(cart.restaurantId)!;
      const lines: QuoteLine[] = cart.lines.map((l) => {
        const d = dishes.get(l.dishId)!;
        return { dishId: d.id, name: d.name, qty: l.qty, unitPricePaise: d.pricePaise, lineTotalPaise: d.pricePaise * l.qty };
      });
      const km = distance(r, c.address);
      const itemTotalPaise = lines.reduce((n, l) => n + l.lineTotalPaise, 0);
      const deliveryFeePaise = 2500 + Math.max(0, Math.ceil(km - 3)) * 800;
      const packagingFeePaise = r.packagingFeePaise;
      // Contract: each tax line rounded to the nearest whole rupee.
      const food = Math.round(((itemTotalPaise + packagingFeePaise) * 5) / 10_000) * 100;
      const del = Math.round((deliveryFeePaise * 18) / 10_000) * 100;
      const taxLines = [
        { label: "GST on food and packaging (5%)", ratePct: 5, amountPaise: food },
        { label: "GST on delivery (18%)", ratePct: 18, amountPaise: del },
      ];
      const taxesPaise = food + del;
      const t = now();
      const etaMid = r.prepTimeMinutes + Math.round(km * 4) + 5;
      const q: Quote = {
        id: id("qte"),
        cartId,
        customerId: c.id,
        restaurantId: r.id,
        lines,
        bill: {
          itemTotalPaise,
          deliveryFeePaise,
          packagingFeePaise,
          platformFeePaise: 0,
          taxesPaise,
          taxLines,
          grandTotalPaise: itemTotalPaise + deliveryFeePaise + packagingFeePaise + taxesPaise,
        },
        eta: { minMinutes: etaMid - 5, maxMinutes: etaMid + 5 },
        deliverTo: c.address,
        createdAt: t.toISOString(),
        expiresAt: new Date(t.getTime() + QUOTE_TTL_MS).toISOString(),
      };
      quotes.set(q.id, q);
      return q;
    },

    placeOrder(quoteId: string): { order: Order; confirmation: ConfirmationCard } {
      const q = quotes.get(quoteId);
      if (!q) throw new FakeOrdersError("not_found", `quote ${quoteId}`);
      if (new Date(q.expiresAt) <= now()) throw new FakeOrdersError("quote_expired", quoteId);
      mustBeConfirmed(mustCustomer(q.customerId));
      const r = restaurants.get(q.restaurantId)!;
      const t = now();
      const order: Order = {
        id: id("ord"),
        customerId: q.customerId,
        quoteId: q.id,
        restaurantId: r.id,
        restaurantName: r.name,
        lines: q.lines,
        bill: q.bill,
        eta: q.eta,
        deliverTo: q.deliverTo,
        status: "awaiting_confirmation",
        timeline: [{ status: "awaiting_confirmation", at: t.toISOString(), message: "Waiting for your tap to pay." }],
        createdAt: t.toISOString(),
        confirmBy: new Date(t.getTime() + QUOTE_TTL_MS).toISOString(),
      };
      orders.set(order.id, order);
      return {
        order,
        confirmation: {
          orderId: order.id,
          restaurant: pickDisplay(r),
          lines: q.lines,
          bill: q.bill,
          eta: q.eta,
          deliverTo: q.deliverTo,
          confirmBy: order.confirmBy,
          businessName: "New World Foods (placeholder)",
        },
      };
    },

    confirmOrder(_orderId: string, _customerId: string): ConfirmOrderResponse {
      throw new FakeOrdersError("internal", "not implemented in the agent test double");
    },
    simulatePayment(): SimulatePaymentResponse {
      throw new FakeOrdersError("internal", "not implemented in the agent test double");
    },
    getOrder(orderId: string, customerId: string) {
      const o = orders.get(orderId);
      return o && o.customerId === customerId ? o : undefined;
    },
    // --- Round 8: taste notes and the group gate ---
    getTasteNotes(cid: string): TasteNote[] {
      mustCustomer(cid);
      return structuredClone(notes.get(cid) ?? []);
    },
    deleteTasteNote(cid: string, noteId: string): TasteNote[] {
      const list = notes.get(cid) ?? [];
      if (!list.some((n) => n.id === noteId)) throw new FakeOrdersError("not_found", `note ${noteId}`);
      notes.set(cid, list.filter((n) => n.id !== noteId));
      return svc.getTasteNotes(cid);
    },
    _addNote(cid: string, n: Omit<TasteNote, "id" | "source"> & { id?: string; orderId?: string }): TasteNote {
      mustCustomer(cid);
      const note: TasteNote = {
        id: n.id ?? id("tn"),
        kind: n.kind,
        ...(n.reason ? { reason: n.reason } : {}),
        dishId: n.dishId,
        restaurantId: n.restaurantId,
        createdAt: n.createdAt,
        source: { type: "door", orderId: n.orderId ?? id("ord") },
      };
      notes.set(cid, [note, ...(notes.get(cid) ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      return note;
    },
    /** Door answers for orders in the customer's history (the fake has no delivery). */
    answerDoor(cid: string, orderId: string, answer: DoorAnswer): DoorAnswerResponse {
      const c = mustCustomer(cid);
      const h = c.orderHistory.find((x) => x.orderId === orderId);
      if (!h) throw new FakeOrdersError("not_found", `order ${orderId}`);
      if (doorAnswered.has(orderId)) throw new FakeOrdersError("already_reported", orderId);
      doorAnswered.add(orderId);
      if (answer.kind === "something_wrong") return { message: "Sorry about that." };
      const main = [...h.lines].sort((a, b) => (dishes.get(b.dishId)?.pricePaise ?? 0) - (dishes.get(a.dishId)?.pricePaise ?? 0))[0]!;
      const note = svc._addNote(cid, {
        kind: answer.kind === "loved" ? "loved" : "notForMe",
        ...(answer.kind === "not_for_me" && answer.reason ? { reason: answer.reason } : {}),
        dishId: main.dishId,
        restaurantId: h.restaurantId,
        createdAt: now().toISOString(),
        orderId,
      });
      return { note, message: "Noted." };
    },
    checkGroupCart(cid: string, lines: GroupAssignment[], group: GroupRequest, quote?: Quote): MatchCheck[] {
      return checkGroupAssignments(mustCustomer(cid), (d) => dishes.get(d), lines, group, quote).checks;
    },
    reset() {
      load();
    },
    stats() {
      return { restaurants: restaurants.size, dishes: dishes.size };
    },
  };
  return svc;
}
