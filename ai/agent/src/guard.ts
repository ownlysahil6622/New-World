// Hard rules, enforced in code. Owner: Liang.
// Every path (Claude or rules) goes through this layer, so a model mistake cannot
// put an off-menu dish, an allergen, or a made-up price in front of a customer.
import { normalise } from "./language/normalise.ts";
import type {
  Allergen,
  CardDish,
  Cart,
  CartLine,
  ConfirmationCard,
  Course,
  Customer,
  Diet,
  Dish,
  DishHit,
  DishLookupHit,
  GroupAssignment,
  GroupCardInfo,
  GroupRequest,
  GroupCheckResult,
  MadeFrom,
  MatchCheck,
  MenuSearchQuery,
  OptionCard,
  OrdersService,
  Quote,
  Restaurant,
  RestaurantCard,
  RestaurantCardQuery,
  TasteNote,
  Usual,
} from "@newworld/orders/types";
import { notForMeIds, readNotes } from "./notes.ts";
import { madeFromHit } from "./made.ts";

export const ALLERGENS: readonly Allergen[] = [
  "gluten",
  "dairy",
  "egg",
  "peanut",
  "tree_nut",
  "soy",
  "sesame",
  "mustard",
  "fish",
  "shellfish",
];

const DIET_RANK: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };

export type GuardCode = "off_menu" | "allergen" | "diet" | "unknown_cart" | "unknown_quote" | "quote_expired" | "bad_input";

export class GuardError extends Error {
  code: GuardCode;
  constructor(code: GuardCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** Everything the agent knows about one conversation. Lives in memory. */
export interface ConversationState {
  id: string;
  customerId: string;
  /** Dish ids the menu tools returned in this conversation. Only these may be carted. */
  seenDishIds: Set<string>;
  /** Extra allergens the customer mentioned in chat ("no peanuts"). Only ever grows. */
  extraAllergens: Set<Allergen>;
  /** Stricter diet the customer asked for in chat ("veg only"). */
  dietOverride?: Diet;
  /**
   * Round 30 (piece 3): bases the customer said no to in chat ("without wheat or rice"), checked on the dish's
   * madeFrom. A hard filter like the diet for the rest of the chat (r30base.ts); lifted only in words.
   */
  notMadeFrom?: MadeFrom[];
  carts: Map<string, Cart>;
  quotes: Map<string, Quote>;
  /** optionId -> quote, for the choose_option tap. */
  options: Map<string, { quoteId: string; isUsual: boolean; group?: GroupCardInfo }>;
  lastOptionIds: string[];
  /** Rules-mode memory for follow-ups like "less spicy". */
  lastRequest?: unknown;
  /**
   * Round 31 (decision 0028): a budget is the whole bill by default (undefined or true). false: the customer said
   * "food price" / "item price", so it is checked against the food (item) total.
   */
  budgetAllIn?: boolean;
  /**
   * An offer waiting for a yes (round 4): a cart over the stated budget that we named but did not
   * show as a card. "Yes" shows it (the customer has chosen to go over); anything else clears it.
   */
  /** kind "alt": "Add X instead?" (Carmack, round 28): a yes adds it and keeps the budget; otherwise an over-budget offer. */
  pending?: { restaurantId: string; lines: Array<{ dishId: string; qty: number }>; people: number; text?: string; kind?: "alt" };
  /** Round 9: "I took:" was already shown in this conversation (it shows once, on the first order turn). */
  tookShown?: boolean;
  /** Round 9: tweaks that just failed to change anything ("That's the cheapest that fits"); cleared by a new request. */
  tweaksSpent?: string[];
  /** Round 9: the cards of the last option reply, so a tweak that changes nothing can keep them on screen. */
  lastCards?: unknown[];
  /**
   * Round 11 ("Not this", decision 0007 §2). Conversation only: never written to the profile or notes.
   * Optional so conversations saved before round 11 still load.
   */
  /** Normalised main-dish names of every card shown in this conversation. */
  shownDishIds?: Set<string>;
  /** Normalised main-dish names the customer dismissed in this conversation. */
  dismissed?: Set<string>;
  /** Dismissals per kitchen; two or more move that kitchen down the ranking (never out). */
  dismissedKitchens?: Map<string, number>;
  /** Dismissals in a row with no other input (the reason row shows from 2). */
  dismissStreak?: number;
  /** The latest dismissal, undoable until the next input of any other type. */
  lastDismissal?: { optionId: string; slot: number; card: unknown; option: { quoteId: string; isUsual: boolean; group?: GroupCardInfo }; replacementId?: string; name: string; restaurantId: string };
  /** Round 11: the last reply offered the dismiss reason row; a tweak on the next turn is a reason tap (no taste signal). */
  reasonRowOffered?: boolean;
  /** Round 11: where the cards on screen came from, so a replacement re-runs the same search. */
  cardSource?: { kind: "request" } | { kind: "first" } | { kind: "similar"; dishId: string; tweak?: string };
  /** Round 11 (§1.3 rule 4): the dish the last answer was about, until the next non-question turn. */
  lastAsked?: { dishId: string; restaurantId: string };
  /**
   * Round 13 (decision 0010 §1): the thread (thread.ts `Thread`): the current ask, pages shown, seen,
   * focus, offers. Optional so conversations saved before round 13 still load.
   */
  thread?: unknown;
  /** Round 13: the last confidence close, so "Order this" opens the bill on that same quote. */
  lastClose?: { dishId: string; qty: number; quoteId: string; optionId?: string };
  /**
   * Round 22 (Sahil's rule): dishes this customer turned down. The device's saved list (ChatInput.avoidDishIds,
   * sent every turn) plus any turned down in words in this conversation. Never shown again, anywhere, unless the
   * customer asks for one by name this turn (`avoidAllowed`).
   */
  avoidDishIds?: Set<string>;
  /** Round 22: turned-down dishes the customer asked for by name this turn (shown, with a note). Reset every turn. */
  avoidAllowed?: Set<string>;
  /** Claude message history (opaque here). */
  llmMessages: unknown[];
  usage: UsageTotals;
  createdAt: number;
}

export interface UsageTotals {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
}

export function emptyUsage(): UsageTotals {
  return { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };
}

let seq = 0;
export function newId(prefix: string): string {
  seq = (seq + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function newConversation(customerId: string, id = newId("cnv")): ConversationState {
  return {
    id,
    customerId,
    seenDishIds: new Set(),
    extraAllergens: new Set(),
    carts: new Map(),
    quotes: new Map(),
    options: new Map(),
    lastOptionIds: [],
    llmMessages: [],
    usage: emptyUsage(),
    createdAt: Date.now(),
  };
}

export function effectiveDiet(c: Customer, s: ConversationState): Diet {
  const o = s.dietOverride;
  return o && DIET_RANK[o] < DIET_RANK[c.tasteProfile.diet] ? o : c.tasteProfile.diet;
}

export function bannedAllergens(c: Customer, s: ConversationState): Set<Allergen> {
  return new Set([...c.tasteProfile.allergens, ...s.extraAllergens]);
}

/** Why the dish is not safe for this customer in this conversation, or undefined when it is. */
function unsafeWhy(d: Dish, c: Customer, s: ConversationState): [GuardError["code"], string] | undefined {
  if (DIET_RANK[d.diet] > DIET_RANK[effectiveDiet(c, s)]) return ["diet", `${d.name} is ${d.diet}, customer eats ${effectiveDiet(c, s)}`];
  const banned = bannedAllergens(c, s);
  const hit = d.allergens.find((a) => banned.has(a));
  if (hit) return ["allergen", `${d.name} contains ${hit}`];
  // Round 9: the profile's Jain and vegan flags are hard rules here too (the service checks them; this is belt and braces).
  const p = c.tasteProfile;
  if (p.jain && !(d.jain === true || d.tags.includes("jain"))) return ["diet", `${d.name} is not marked Jain`];
  if (p.vegan && (d.diet !== "veg" || d.allergens.some((a) => a === "dairy" || a === "egg"))) return ["diet", `${d.name} is not vegan`];
  // Round 30: a base said no to in chat ("no wheat or rice").
  const base = madeFromHit(d, s.notMadeFrom);
  if (base) return ["diet", `${d.name} is made with ${base}`];
  return undefined;
}

/** Throws unless the dish is safe for this customer in this conversation. */
export function assertSafe(d: Dish, c: Customer, s: ConversationState): void {
  const why = unsafeWhy(d, c, s);
  if (why) throw new GuardError(why[0], why[1]);
}

/** The same test as assertSafe, without building an error (filters run it on thousands of dishes a turn). */
export function isSafe(d: Dish, c: Customer, s: ConversationState): boolean {
  return !unsafeWhy(d, c, s);
}

/** Round 9: the customer has answered "Anything you can't eat?" (even with "nothing"). Silence is never "no allergies". */
export function allergiesConfirmed(c: Customer): boolean {
  return c.allergyCheck !== undefined;
}

/**
 * The guarded tool surface. Rules mode and Claude mode both use only these.
 * customerId is injected here, never taken from a model.
 */
export class GuardedTools {
  private orders: OrdersService;
  readonly customer: Customer;
  readonly state: ConversationState;
  private notesCache?: TasteNote[];
  /** Round 15 review: a GuardedTools lives for one turn; the service clones a whole menu per getRestaurant. */
  private kitchenCache = new Map<string, ReturnType<OrdersService["getRestaurant"]>>();
  private kitchen(rid: string): ReturnType<OrdersService["getRestaurant"]> {
    if (!this.kitchenCache.has(rid)) this.kitchenCache.set(rid, this.orders.getRestaurant(rid));
    return this.kitchenCache.get(rid);
  }
  constructor(orders: OrdersService, customer: Customer, state: ConversationState) {
    this.orders = orders;
    this.customer = customer;
    this.state = state;
  }

  /**
   * Round 8: the customer's taste notes, newest first. Read from the service once per turn (a
   * GuardedTools lives for one turn), so a deleted note stops counting on the next message.
   * Notes only rank and explain; they never widen what the diet and allergy filters allow.
   */
  notes(): TasteNote[] {
    return (this.notesCache ??= readNotes(this.orders, this.customer.id));
  }

  /** Round 8: the one hard group gate (services/orders/src/group.ts). Throws when a diner's dish breaks their need. */
  checkGroupCart(lines: GroupAssignment[], group: GroupRequest, quote?: Quote): MatchCheck[] {
    return this.orders.checkGroupCart(this.customer.id, lines, group, quote);
  }

  /**
   * Round 23 (decision 0018): the full group gate, when the service has it (feature-detected; older or fake
   * services return undefined and the caller falls back to checkGroupCart). Throws exactly as checkGroupCart.
   */
  checkGroupOrder(lines: GroupAssignment[], group: GroupRequest, quote?: Quote): GroupCheckResult | undefined {
    const f = this.orders.checkGroupOrder;
    return typeof f === "function" ? f.call(this.orders, this.customer.id, lines, group, quote) : undefined;
  }

  /** Round 15 review: identity of the menu behind these tools, for per-service caches (never the service itself). */
  cacheScope(): object {
    // Round 27: the page adds the generated dishes to the same service (extendMenu), so the menu's own identity.
    const f = (this.orders as { menuScope?: () => object }).menuScope;
    return typeof f === "function" ? f.call(this.orders) : this.orders;
  }

  /**
   * Round 15 review: the same guarded search for finding kitchens and words only. It does not mark the
   * dishes as seen, so nothing found here can be carted without a real searchMenu that clears it.
   */
  peekMenu(q: Omit<MenuSearchQuery, "customerId">): DishHit[] {
    return this.search(q, false);
  }

  searchMenu(q: Omit<MenuSearchQuery, "customerId">): DishHit[] {
    return this.search(q, true);
  }

  /**
   * Round 16 review (latency): every query is a full scan of the catalogue, and one turn repeats the same
   * query (collectHits, the reasons' form pool, the language context). The answer for one exact query is
   * fixed within a turn, so it is kept for the turn. The key is the final query sent, so a diet or allergy
   * said mid-turn is a new key; the safety filter below still runs on every call.
   */
  private searchMemo = new Map<string, DishHit[]>();

  /**
   * The same hits as one query per course ("main", "combo", ...), merged in that order, but with one scan
   * when the whole answer fits in a page (under 50 hits): then it is grouped by course in the same order
   * the per-course queries would return it. Only falls back to a query per course when the page is full.
   */
  searchByCourse(q: Omit<MenuSearchQuery, "customerId" | "courses">, courses: readonly Course[], markSeen = true): DishHit[] {
    const page = this.search({ ...q, limit: 50 }, markSeen);
    const raw = this.searchMemo.get(this.keyOf({ ...q, limit: 50 }));
    if (raw && raw.length < 50) {
      const at = new Map(courses.map((c, i) => [c, i] as const));
      return page.filter((h) => at.has(h.dish.course)).map((h, i) => [h, i] as const).sort((a, b) => at.get(a[0].dish.course)! - at.get(b[0].dish.course)! || a[1] - b[1]).map(([h]) => h);
    }
    return courses.flatMap((course) => this.search({ ...q, courses: [course], limit: 50 }, markSeen));
  }

  /**
   * Round 27 (latency at 112k dishes): every dish of one kitchen this customer may eat, in menu order, from one
   * kitchenMenu call (the same filters as searchMenu with no text; the safety filter below still runs). Undefined
   * when the service has no kitchenMenu: the caller keeps the search-by-name way.
   */
  safeKitchenMenu(restaurantId: string, q: { diet?: Diet; excludeAllergens?: Allergen[] } = {}): DishHit[] | undefined {
    const fn = (this.orders as { kitchenMenu?: (q: Record<string, unknown>) => DishHit[] }).kitchenMenu;
    if (typeof fn !== "function") return undefined;
    const f = this.finalQuery(q);
    const hits = fn.call(this.orders, { customerId: f.customerId, restaurantId, diet: f.diet, excludeAllergens: f.excludeAllergens, ...(f.excludeDishIds ? { excludeDishIds: f.excludeDishIds } : {}) });
    const km = kmMemo(this.orders, this.customer.id);
    const safe: DishHit[] = [];
    for (const h of hits) {
      km.set(h.restaurant.id, h.distanceKm);
      if (!isSafe(h.dish, this.customer, this.state) || this.avoided(h.dish.id)) continue;
      this.state.seenDishIds.add(h.dish.id);
      safe.push(h);
    }
    return safe;
  }

  /** Round 22: a turned-down dish stays hidden unless asked for by name this turn. */
  avoided(dishId: string): boolean {
    return !!this.state.avoidDishIds?.has(dishId) && !this.state.avoidAllowed?.has(dishId);
  }

  private avoidList(extra: readonly string[] = []): string[] | undefined {
    const ids = new Set(extra);
    for (const id of this.state.avoidDishIds ?? []) if (!this.state.avoidAllowed?.has(id)) ids.add(id);
    return ids.size ? [...ids].sort() : undefined;
  }

  /** Round 22: the service counts matches itself (countMenu). Feature-detected: older services do not. */
  hasCountMenu(): boolean {
    return typeof (this.orders as { countMenu?: unknown }).countMenu === "function";
  }

  /**
   * Round 22: exact counts for a query (dishes and kitchens), with the same diet, allergy and turned-down filters
   * as searchMenu. Undefined when the service cannot count.
   */
  countMenu(q: Omit<MenuSearchQuery, "customerId" | "limit" | "maxPerRestaurant">): { dishes: number; kitchens: number } | undefined {
    if (!this.hasCountMenu()) return undefined;
    // Round 30: the service cannot count without a base said no to; no count beats a wrong one.
    if (this.state.notMadeFrom?.length) return undefined;
    const f = this.finalQuery(q);
    const key = `count|${this.keyOf(q)}`;
    const memo = this.countMemo.get(key);
    if (memo) return memo;
    try {
      const { customerId, limit: _l, ...rest } = f;
      const r = (this.orders as unknown as { countMenu: (cid: string, q: object) => { dishes: number; kitchens: number } }).countMenu(customerId, rest);
      this.countMemo.set(key, r);
      return r;
    } catch {
      return undefined;
    }
  }
  private countMemo = new Map<string, { dishes: number; kitchens: number }>();

  /** Round 22: the page and the service's `total` (every match beyond the page), when the service gives one. */
  searchWithTotal(q: Omit<MenuSearchQuery, "customerId">): { hits: DishHit[]; total?: number } {
    const hits = this.search(q, true);
    const raw = this.searchMemo.get(this.keyOf(q)) as (DishHit[] & { total?: number }) | undefined;
    return { hits, total: typeof raw?.total === "number" && !this.state.notMadeFrom?.length ? raw.total : undefined };
  }

  private finalQuery(q: Omit<MenuSearchQuery, "customerId">): MenuSearchQuery {
    const extra = new Set<Allergen>([...(q.excludeAllergens ?? []), ...this.state.extraAllergens]);
    // The model (or parser) may tighten diet, never loosen it.
    const diet = q.diet && DIET_RANK[q.diet] < DIET_RANK[effectiveDiet(this.customer, this.state)] ? q.diet : effectiveDiet(this.customer, this.state);
    const avoid = this.avoidList(q.excludeDishIds);
    return {
      ...q,
      ...(avoid ? { excludeDishIds: avoid } : {}),
      customerId: this.customer.id,
      diet,
      excludeAllergens: [...extra].filter((a) => ALLERGENS.includes(a)).sort(),
      limit: Math.min(Math.max(q.limit ?? 20, 1), 50),
    };
  }

  private keyOf(q: Omit<MenuSearchQuery, "customerId">): string {
    const f = this.finalQuery(q);
    const key = JSON.stringify(Object.keys(f).sort().map((k) => [k, (f as unknown as Record<string, unknown>)[k]]));
    return this.state.notMadeFrom?.length ? `${key}|no:${this.state.notMadeFrom.join(",")}` : key;
  }

  /**
   * Round 30 (piece 3): with a base said no to ("no wheat or rice"), most of a nearest-first page can be made of it.
   * The page is read on (the dishes already read left out) until it holds a page of dishes that keep the "no", or
   * the menu runs out: six more pages at most. Only with a "no" list; otherwise one query, as before.
   */
  private deepPage(q: Omit<MenuSearchQuery, "customerId">, first: DishHit[]): DishHit[] {
    const no = this.state.notMadeFrom;
    const f = this.finalQuery(q);
    if (!no?.length || first.length < f.limit!) return first;
    const keeps = (h: DishHit) => !madeFromHit(h.dish, no);
    let out = [...first];
    let ok = out.filter(keeps).length;
    const read = new Set(out.map((h) => h.dish.id));
    for (let page = 0; page < 6 && ok < f.limit!; page++) {
      const more = this.orders.searchMenu(this.finalQuery({ ...q, excludeDishIds: [...(q.excludeDishIds ?? []), ...read] }));
      const fresh = more.filter((h) => !read.has(h.dish.id));
      for (const h of fresh) read.add(h.dish.id);
      out = out.concat(fresh);
      ok += fresh.filter(keeps).length;
      if (more.length < f.limit!) break;
    }
    return out;
  }

  private search(q: Omit<MenuSearchQuery, "customerId">, markSeen: boolean): DishHit[] {
    const key = this.keyOf(q);
    let hits = this.searchMemo.get(key);
    if (!hits) {
      hits = this.deepPage(q, this.orders.searchMenu(this.finalQuery(q)));
      this.searchMemo.set(key, hits);
    }
    const cap = this.state.notMadeFrom?.length ? this.finalQuery(q).limit! : Infinity;
    const safe: DishHit[] = [];
    const km = kmMemo(this.orders, this.customer.id);
    for (const h of hits) {
      km.set(h.restaurant.id, h.distanceKm);
      // Belt and braces: the service filters already; drop anything that slips through.
      if (!isSafe(h.dish, this.customer, this.state)) continue;
      // Round 22: a turned-down dish never comes back (older services ignore excludeDishIds).
      if (this.avoided(h.dish.id)) continue;
      if (safe.length >= cap) break;
      if (markSeen) this.state.seenDishIds.add(h.dish.id);
      safe.push(h);
    }
    return safe;
  }

  /**
   * Dishes on these restaurants' menus that the customer's diet or allergies (profile or said
   * in chat) rule out. Used only to tell the customer what was left out; never to cart.
   */
  ruledOut(restaurantIds: Iterable<string>): Array<{ dish: Dish; allergens: Allergen[]; diet: boolean; base?: MadeFrom }> {
    const banned = bannedAllergens(this.customer, this.state);
    const diet = effectiveDiet(this.customer, this.state);
    const out: Array<{ dish: Dish; allergens: Allergen[]; diet: boolean; base?: MadeFrom }> = [];
    for (const rid of new Set(restaurantIds)) {
      for (const d of this.kitchen(rid)?.dishes ?? []) {
        if (!d.available) continue;
        const allergens = d.allergens.filter((a) => banned.has(a));
        const dietHit = DIET_RANK[d.diet] > DIET_RANK[diet];
        // Round 30: a base said no to in chat ("no wheat or rice"): said as the reason, never as an allergy.
        const base = madeFromHit(d, this.state.notMadeFrom);
        if (allergens.length || dietHit || base) out.push({ dish: d, allergens, diet: dietHit, ...(base ? { base } : {}) });
      }
    }
    return out;
  }

  /**
   * Round 16 review (latency): every kitchen in range and open now that has at least one available dish
   * this customer may eat, from one listRestaurants call plus the menus menuNames reads anyway. It replaced
   * ~650 cuisine-by-cuisine menu searches on a customer's first message. Undefined when the service has
   * no listRestaurants (the eval's fake): the caller keeps the search-based way. Words only, never carted.
   */
  kitchensNearby(): Array<Pick<Restaurant, "id" | "name" | "cuisines">> | undefined {
    const list = (this.orders as OrdersService & { listRestaurants?: (cid: string) => Array<{ restaurant: Restaurant; openNow: boolean; inRange: boolean }> }).listRestaurants;
    if (typeof list !== "function") return undefined;
    const out: Array<Pick<Restaurant, "id" | "name" | "cuisines">> = [];
    for (const k of list.call(this.orders, this.customer.id)) {
      if (!k.inRange || !k.openNow) continue;
      const menu = this.kitchen(k.restaurant.id);
      if (!menu?.dishes.some((d) => d.available && isSafe(d, this.customer, this.state))) continue;
      out.push({ id: k.restaurant.id, name: k.restaurant.name, cuisines: k.restaurant.cuisines });
    }
    return out;
  }

  /**
   * Names of every available dish at these kitchens that the customer may eat (diet and allergies,
   * profile and chat). For understanding words only ("2 butter naan and dal makhani" names two real
   * dishes): never adds to seenDishIds, so nothing here can be carted without a search that clears it.
   */
  menuNames(restaurantIds: Iterable<string>): string[] {
    const out = new Set<string>();
    for (const rid of new Set(restaurantIds)) {
      for (const d of this.kitchen(rid)?.dishes ?? []) {
        if (!d.available) continue;
        if (!isSafe(d, this.customer, this.state)) continue;
        out.add(d.name);
      }
    }
    return [...out];
  }

  /**
   * Round 11 (§1.3 rule 5): dishes by name, INCLUDING ones this customer can't eat, so a question
   * like "does butter chicken have nuts?" gets an honest answer. Never adds to seenDishIds: nothing
   * returned here can be carted unless it passes assertSafe later (orderDish).
   */
  lookupDish(name: string, opts: { openNow?: boolean; limit?: number } = {}): DishLookupHit[] {
    try {
      return this.orders.lookupDish({ customerId: this.customer.id, name, openNow: opts.openNow ?? true, limit: opts.limit ?? 20 });
    } catch {
      return [];
    }
  }

  /** Round 11: a dish the customer asked to order after an answer. Checked here, then it may be carted. */
  allowDish(d: Dish): void {
    assertSafe(d, this.customer, this.state);
    this.state.seenDishIds.add(d.id);
  }

  /** Read-only catalogue lookup (for words about a card, never for carting). */
  dish(dishId: string): Dish | undefined {
    return this.orders.getDish(dishId);
  }

  /** Read-only restaurant lookup (for trust facts on a card, never for carting). */
  restaurant(restaurantId: string): Restaurant | undefined {
    return this.kitchen(restaurantId)?.restaurant;
  }

  /**
   * Round 16: a kitchen's whole menu, read-only, for reasons about the kitchen ("Known for it": its most
   * ordered dish). Never for carting: nothing here is added to seenDishIds.
   */
  kitchenMenu(restaurantId: string): Dish[] {
    return this.kitchen(restaurantId)?.dishes ?? [];
  }

  /**
   * Round 20: restaurant cards from the service (Werner's listRestaurantCards: open, in range, at least one
   * fitting dish, diet and allergens filtered like searchMenu). Undefined when the service has none (the eval
   * fake): the caller builds them from searchMenu. Belt and braces: every top dish is re-checked here, and a
   * diet or allergy said in chat is passed on.
   */
  restaurantCards(q: RestaurantCardQuery): RestaurantCard[] | undefined {
    const fn = this.orders.listRestaurantCards;
    if (typeof fn !== "function") return undefined;
    const diet = effectiveDiet(this.customer, this.state);
    const qq: RestaurantCardQuery = { ...q, diet: q.diet && DIET_RANK[q.diet] < DIET_RANK[diet] ? q.diet : diet, excludeAllergens: [...new Set([...(q.excludeAllergens ?? []), ...this.state.extraAllergens])] };
    let cards: RestaurantCard[];
    try {
      cards = fn.call(this.orders, this.customer.id, qq);
    } catch {
      return undefined;
    }
    const km = kmMemo(this.orders, this.customer.id);
    const out: RestaurantCard[] = [];
    for (const c of cards) {
      km.set(c.restaurantId, c.distanceKm);
      const topDishes = c.topDishes.filter((t) => {
        const d = this.orders.getDish(t.dishId);
        return !!d && d.available && d.restaurantId === c.restaurantId && isSafe(d, this.customer, this.state) && !this.avoided(d.id);
      });
      if (!topDishes.length) continue;
      for (const t of topDishes) this.state.seenDishIds.add(t.dishId);
      out.push({ ...c, topDishes });
    }
    return out;
  }

  /**
   * Round 20: how far a kitchen is from the customer, in km: the service's own figure from any search this
   * customer ran, else the same formula from the kitchen's and the address's coordinates (rounded to 0.1 km).
   */
  distanceKm(restaurantId: string): number {
    const memo = kmMemo(this.orders, this.customer.id);
    const hit = memo.get(restaurantId);
    if (hit !== undefined) return hit;
    const r = this.restaurant(restaurantId);
    const a = this.customer.address?.location;
    if (!r?.location || !a) return 99;
    const rad = (d: number) => (d * Math.PI) / 180;
    const h = Math.sin(rad(r.location.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(r.location.lat)) * Math.sin(rad(r.location.lng - a.lng) / 2) ** 2;
    const km = Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
    memo.set(restaurantId, km);
    return km;
  }

  restaurantName(restaurantId: string): string {
    return this.kitchen(restaurantId)?.restaurant.name ?? "That place";
  }

  dishCourse(dishId: string) {
    return this.orders.getDish(dishId)?.course;
  }

  getUsuals(): Usual[] {
    const out: Usual[] = [];
    // Round 8: a dish the customer said was "not for me" is no longer offered as their usual.
    const notForMe = notForMeIds(this.notes());
    for (const u of this.orders.getUsuals(this.customer.id)) {
      if (u.lines.some((l) => notForMe.has(l.dishId))) continue;
      const ok = u.lines.every((l) => {
        const d = this.orders.getDish(l.dishId);
        if (!d || !d.available || d.restaurantId !== u.restaurantId) return false;
        try {
          assertSafe(d, this.customer, this.state);
          return true;
        } catch {
          return false;
        }
      });
      if (!ok) continue;
      for (const l of u.lines) this.state.seenDishIds.add(l.dishId);
      out.push(u);
    }
    return out;
  }

  buildCart(restaurantId: string, lines: CartLine[]): Cart {
    if (!lines.length) throw new GuardError("bad_input", "cart has no lines");
    const merged = new Map<string, number>();
    for (const l of lines) {
      if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 20) throw new GuardError("bad_input", `bad qty for ${l.dishId}`);
      merged.set(l.dishId, (merged.get(l.dishId) ?? 0) + l.qty);
    }
    // Round 23 (Werner, groups up to 20): one dish may reach 40 (40 rotis for 20 people), sent as lines of 20.
    for (const [dishId, qty] of merged) if (qty > 40) throw new GuardError("bad_input", `bad qty for ${dishId}`);
    for (const dishId of merged.keys()) {
      if (!this.state.seenDishIds.has(dishId)) {
        throw new GuardError("off_menu", `${dishId} was not returned by search_menu or get_usuals`);
      }
      const d = this.orders.getDish(dishId);
      if (!d) throw new GuardError("off_menu", `${dishId} is not in the catalogue`);
      if (d.restaurantId !== restaurantId) throw new GuardError("bad_input", `${dishId} is not from ${restaurantId}`);
      assertSafe(d, this.customer, this.state);
    }
    const cart = this.orders.buildCart(
      this.customer.id,
      restaurantId,
      [...merged].flatMap(([dishId, qty]) => (qty > 20 ? [{ dishId, qty: 20 }, { dishId, qty: qty - 20 }] : [{ dishId, qty }])),
    );
    this.state.carts.set(cart.id, cart);
    this.lineOrder.set(cart.id, [...merged.keys()]);
    return cart;
  }

  /** The order the planner put a cart's lines in (the dish asked for first); the service may sort them by id. */
  private readonly lineOrder = new Map<string, string[]>();

  quote(cartId: string): Quote {
    if (!this.state.carts.has(cartId)) throw new GuardError("unknown_cart", `cart ${cartId} was not built here`);
    const q = this.orders.quote(cartId);
    this.state.quotes.set(q.id, q);
    return q;
  }

  /** Returns a live quote from this conversation, re-quoting the cart once if it expired. */
  liveQuote(quoteId: string): Quote {
    const q = this.state.quotes.get(quoteId);
    if (!q) throw new GuardError("unknown_quote", `quote ${quoteId} was not made here`);
    if (new Date(q.expiresAt).getTime() > Date.now()) return q;
    return this.quote(q.cartId);
  }

  /** Builds a card from a stored quote. The caller supplies only words. */
  hydrateOption(quoteId: string, headline: string, whyThis: string, isUsual = false): OptionCard {
    const q = this.liveQuote(quoteId);
    const r = this.kitchen(q.restaurantId)?.restaurant;
    if (!r) throw new GuardError("off_menu", `restaurant ${q.restaurantId} missing`);
    const order = this.lineOrder.get(q.cartId);
    const rank = (id: string) => (order ? (order.indexOf(id) + 1 || 999) : 0);
    const dishes: CardDish[] = [...q.lines].sort((a, b) => rank(a.dishId) - rank(b.dishId)).map((l) => {
      const d = this.orders.getDish(l.dishId);
      if (!d || !this.state.seenDishIds.has(d.id)) throw new GuardError("off_menu", `${l.dishId} not from menu tools`);
      assertSafe(d, this.customer, this.state);
      return {
        dishId: d.id,
        name: d.name,
        qty: l.qty,
        description: d.description,
        diet: d.diet,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        photo: d.photo,
        ...(Number.isInteger(d.serves) && d.serves > 0 ? { serves: d.serves } : {}),
      };
    });
    const optionId = newId("opt");
    this.state.options.set(optionId, { quoteId: q.id, isUsual });
    return {
      optionId,
      quoteId: q.id,
      restaurant: { id: r.id, name: r.name, area: r.area },
      headline: clip(headline, 60),
      whyThis: clip(whyThis, 120),
      dishes,
      bill: q.bill,
      eta: q.eta,
      isUsual,
    };
  }

  placeOrder(quoteId: string): ConfirmationCard {
    let q = this.liveQuote(quoteId);
    for (const l of q.lines) {
      const d = this.orders.getDish(l.dishId);
      if (!d || !this.state.seenDishIds.has(d.id)) throw new GuardError("off_menu", `${l.dishId}`);
      assertSafe(d, this.customer, this.state);
    }
    try {
      return this.orders.placeOrder(q.id).confirmation;
    } catch (e) {
      if ((e as { code?: string }).code !== "quote_expired") throw e;
      q = this.quote(q.cartId);
      return this.orders.placeOrder(q.id).confirmation;
    }
  }
}

const KM = new WeakMap<object, Map<string, Map<string, number>>>();
function kmMemo(orders: object, customerId: string): Map<string, number> {
  let byCus = KM.get(orders);
  if (!byCus) KM.set(orders, (byCus = new Map()));
  let m = byCus.get(customerId);
  if (!m) byCus.set(customerId, (m = new Map()));
  return m;
}

function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + "…";
}

// ---------------------------------------------------------------------------
// Money in words. Totals come from quotes; any rupee figure in model text that is
// not on a card (or said by the customer) is treated as made up.
// ---------------------------------------------------------------------------

/** Ends a sentence that may finish on a name: "Mumbai Vada Pav Co." takes no second full stop (round 17). */
export function stop(s: string): string {
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

/** The last net on every reply line: a name ending in "." never leaves "Co.." (an ellipsis "..." stays). */
export function tidyStops(s: string): string {
  return s.replace(/(?<!\.)\.\.(?!\.)/g, ".");
}

export function rupees(paise: number): string {
  const whole = Math.floor(paise / 100);
  const p = paise % 100;
  const grouped = whole.toLocaleString("en-IN");
  return p === 0 ? `₹${grouped}` : `₹${grouped}.${p.toString().padStart(2, "0")}`;
}

const MONEY_RE = /(?:₹|\brs\.?\s?|\binr\s?)\s?(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s?(?:rupees|\/-)/gi;

/** Rupee amounts mentioned in a string, in paise. */
export function moneyMentions(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(MONEY_RE)) {
    const raw = (m[1] ?? m[2] ?? "").replace(/,/g, "");
    const v = Number(raw);
    if (Number.isFinite(v)) out.push(Math.round(v * 100));
  }
  return out;
}

export function allowedAmounts(quotes: Quote[], userText = ""): Set<number> {
  const ok = new Set<number>();
  const add = (p: number) => {
    ok.add(p);
    ok.add(Math.floor(p / 100) * 100);
    ok.add(Math.round(p / 100) * 100);
    ok.add(Math.ceil(p / 100) * 100);
  };
  for (const q of quotes) {
    const b = q.bill;
    [b.grandTotalPaise, b.itemTotalPaise, b.deliveryFeePaise, b.packagingFeePaise, b.platformFeePaise, b.taxesPaise].forEach(add);
    b.taxLines.forEach((t) => add(t.amountPaise));
    q.lines.forEach((l) => {
      add(l.unitPricePaise);
      add(l.lineTotalPaise);
    });
  }
  // The customer's own numbers ("under ₹800") may be echoed back, and so may a figure read from
  // their words ("1k", "8 sau", "1.5k", Devanagari digits -> ₹1,000 / ₹800 / ₹1,500). Nothing else.
  const said: number[] = [];
  for (const text of [userText, normalise(userText)]) {
    for (const m of text.matchAll(/\d[\d,]*/g)) said.push(Number(m[0].replace(/,/g, "")) * 100);
  }
  said.forEach((p) => ok.add(p));
  // Differences of real figures, in whole rupees: "₹58 under your budget", "₹42 over",
  // "₹40 cheaper" (between two quoted totals). Derived from quotes and the customer's numbers only.
  // Round 29: a budget is the food price, so "₹45 over" can be an item total against the customer's number.
  const totals = quotes.flatMap((q) => [q.bill.grandTotalPaise, q.bill.itemTotalPaise]);
  const gap = (a: number, b: number) => {
    const d = Math.abs(a - b);
    ok.add(Math.floor(d / 100) * 100);
    ok.add(Math.ceil(d / 100) * 100);
  };
  for (const t of totals) {
    for (const p of said) gap(p, t);
    for (const u of totals) if (u !== t) gap(u, t);
  }
  return ok;
}

/**
 * Round 23 (Steve, decision a): the one stated exception to "every ₹ from a quote". A per-person figure,
 * "about ₹N each", where N is a quote's grand total ÷ the people (2 to 20), rounded to the rupee and labelled
 * "about". Returns the text with those phrases taken out, so the usual checks run on the rest.
 */
export const PER_PERSON_RE = /\babout ₹([\d,]+) each\b/g;
export function perPersonPaise(totalPaise: number, people: number): number {
  return Math.round(totalPaise / people / 100) * 100;
}
export function stripPerPerson(text: string, quotes: Array<{ bill: { grandTotalPaise: number } }>): string {
  return text.replace(PER_PERSON_RE, (m, n: string) => {
    const p = Number(n.replace(/,/g, "")) * 100;
    for (const q of quotes) for (let k = 2; k <= 20; k++) if (perPersonPaise(q.bill.grandTotalPaise, k) === p) return "";
    return m;
  });
}

/** True when every rupee figure in `text` is backed by a quote or the customer. */
export function moneyIsBacked(text: string, allowed: Set<number>): boolean {
  return moneyMentions(text).every((p) => allowed.has(p));
}

export function formatEta(q: { eta: { minMinutes: number; maxMinutes: number } }): string {
  return `${q.eta.minMinutes}–${q.eta.maxMinutes} min`;
}

/** "all in", "total", "including delivery", "everything included": the budget is the whole bill (round 29, Carmack). */
export const ALL_IN_WORDS = /\ball[- ]?in\b|\ball[- ]?inclusive\b|\binclusive\b|\bsab kuch\b|\bfinal (?:price|amount|bill|total)\b|\b(?:in )?total\b|\bincl(?:uding|uded|\.)? (?:of )?(?:delivery|fees?|everything|all|taxes?|charges?|gst)\b|\beverything included\b|\bwith (?:delivery|all (?:the )?fees|fees|taxes)\b|\bsab (?:mila ?ke|milake|mila kar|milaa ke)\b|\bdelivery (?:ke )?(?:saath|sath|included)\b/i;

/** "food price", "item price", "just the food": the budget is the food price again (round 29, Carmack). */
export const FOOD_PRICE_WORDS = /\b(?:food|item|items|menu|dish) (?:price|prices|cost|total|only)\b|\bjust (?:the )?food\b|\bonly (?:the )?food\b|\bwithout (?:delivery|fees|the fees|taxes)\b|\bexcluding (?:delivery|fees|taxes)\b|\bbefore (?:delivery|fees|taxes)\b/i;

/** Round 31 (decision 0028): the budget is the whole bill unless the customer said "food price". */
export function isAllIn(state: Pick<ConversationState, "budgetAllIn"> | undefined): boolean {
  return state?.budgetAllIn !== false;
}

/** The bill amount a budget is checked against: the grand total (decision 0028), or the food total after "food price". */
export function spendPaise(state: Pick<ConversationState, "budgetAllIn"> | undefined, b: { itemTotalPaise: number; grandTotalPaise: number }): number {
  return isAllIn(state) ? b.grandTotalPaise : b.itemTotalPaise;
}
