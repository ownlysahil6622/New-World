// Browser-only backend for the static build (GitHub Pages): NEXT_PUBLIC_BACKEND=browser.
// The same order service and agent (rules mode) as the API routes, running in the page, with
// state saved to localStorage after every call. lib/api.ts routes each /api/... path here, so the
// UI is identical in both modes. No API key, no network: Claude mode is server-only.
// Round 22: "@newworld/orders/core", not the package root, so the 12k-dish seed is not in this bundle:
// the menu is fetched as JSON (./menu.ts) and the service built from it.
import { composeMenu, createOrdersServiceFrom, expandSeed, prepareCatalogue, seedCustomers, type OrdersServiceImpl, type OrdersStateSnapshot } from "@newworld/orders/core";
import type { SeedDish, SeedRestaurantsFile } from "@newworld/orders/types";
import { fetchGeneratedMenuText, fetchMenu, generatedMenuUrl } from "./menu";
import { createAgent, AgentError, loadAskModelFromUrl, type AskModel, type OrderingAgent, type TurnLog } from "@newworld/agent";
import type { ApiError, DoorAnswer, IssueKind } from "@newworld/orders/types";
import { catalogue, checkout, ordersList, quoteCart } from "../shop";
import { createProfile, setupInfo, updateProfile } from "../profile";
import { readyResponse } from "../server/ready";
import { parseChatInput } from "../server/chat-input";
import { exportLearnedMeta, forgetEverything, importLearnedMeta, learnedProfile, updateLearned, type LearnedPatch } from "../server/learned";

import { KEY, readSaved, writeSaved } from "./stored";

interface Backend {
  orders: OrdersServiceImpl;
  agent: OrderingAgent;
}
let b: Backend | undefined;
let menu: SeedRestaurantsFile | undefined;
let loading: Promise<Backend> | undefined;

// Round 26 (decision 0021): the on-phone reader. Loaded once per page load, when chat opens (composer focus or
// the first /api/chat call), never awaited: until it is here, and if it never comes, every turn uses rules.
// This whole file is already a lazy chunk (lib/api.ts imports it on the first call), and onnxruntime is never
// bundled: the loader imports it at run time from the site's own model/<hash>/ folder (webpackIgnore).
let reader: AskModel | undefined;
let readerStarted = false;
/**
 * Round 37 (decision 0033 #3): the reader is decided once per page, at the first Genie turn: loaded by then, it is
 * used for every turn of this page; not loaded, it stays off for every turn of this page (even when it arrives
 * later; it is cached for the next open). It never switches on in the middle of a chat.
 */
let readerForPage: "on" | "off" | undefined;
function lockReader(): void {
  if (readerForPage) return;
  readerForPage = reader ? "on" : "off";
  const g = globalThis as { __nwReader?: Record<string, unknown> };
  g.__nwReader = { ...g.__nwReader, forThisPage: readerForPage };
}
export function readerState(): string {
  const g = (globalThis as { __nwReader?: { state?: string } }).__nwReader;
  if (!process.env.NEXT_PUBLIC_ASK_MODEL) return "not in this build";
  return `${g?.state ?? "not started"}${readerForPage ? `, ${readerForPage} for this chat` : ""}`;
}
export function warmReader(): void {
  const url = process.env.NEXT_PUBLIC_ASK_MODEL;
  if (readerStarted || !url) return;
  readerStarted = true;
  // Round 28: load and first-read times for the test-mode transcript, read as globalThis.__nwReader (this phone only).
  const t0 = performance.now();
  const note = (x: Record<string, unknown>) => {
    const g = globalThis as { __nwReader?: Record<string, unknown> };
    g.__nwReader = { ...g.__nwReader, ...x };
  };
  note({ state: "loading" });
  loadAskModelFromUrl(url)
    .then((m) => {
      note({ state: "loaded", loadMs: Math.round(performance.now() - t0) });
      let firstDone = false;
      reader = {
        ...m,
        read(text, prev, screen) {
          if (firstDone) return m.read(text, prev, screen);
          firstDone = true;
          const r0 = performance.now();
          const p = m.read(text, prev, screen);
          p.then(() => note({ firstReadMs: Math.round(performance.now() - r0) }), () => note({ firstReadMs: "failed" }));
          return p;
        },
      };
    })
    .catch(() => note({ state: "failed" }));
}

// ---------- Round 37: the debug view (?debug=1) ----------

/** The last Genie turn as the agent logged it (on this phone only): the words, as heard, and the intent read. */
export interface LastTurn {
  text?: string;
  rawText?: string;
  intent?: string;
  reader?: string;
  ms: number;
  options: number;
}
let lastTurn: LastTurn | undefined;
function noteTurn(log: TurnLog): void {
  lastTurn = { text: log.text, rawText: log.rawText, intent: log.intent, reader: log.reader?.status, ms: log.latencyMs, options: log.options };
}

export interface DebugInfo {
  dishes: number;
  menu: "full" | "base only";
  menuVersion: string;
  menuLoadMs?: number;
  reader: string;
  lastTurn?: LastTurn;
}

/** What the debug view shows. Waits for the backend (the menu) like any call. */
export async function debugInfo(): Promise<DebugInfo> {
  const { orders } = await load();
  const withVersion = orders as unknown as { menuVersion?: () => string };
  const dishes = orders.stats().dishes;
  return {
    dishes,
    menu: menuIsFull ? "full" : "base only",
    menuVersion: typeof withVersion.menuVersion === "function" ? withVersion.menuVersion() : `${dishes} dishes`,
    menuLoadMs: times.serviceReady,
    reader: readerState(),
    lastTurn,
  };
}

function fresh(): Backend {
  // Round 27: trustedSeed: scripts/build-pages.mjs validated this exact file (content-hash name) before
  // writing it, so the page skips the full validation (most of a cold start at 112k dishes).
  const orders = createOrdersServiceFrom({ restaurants: menu!, customers: seedCustomers, trustedSeed: true });
  return { orders, agent: createAgent(orders, { mode: "rules", maxConversations: 20, onTurn: noteTurn, askModel: () => (readerForPage === "on" ? reader : undefined) }) };
}

/**
 * Decision 0012: we deliver only in Koramangala. A phone that saved its state before that still holds
 * customers in other areas (far kitchens, long ETAs, high fees). Move each of them before import:
 * a seeded demo customer gets its seed address back; anyone else gets the area's own address,
 * the same one updateCustomer() gives. Orders already placed keep their own snapshot.
 */
function moveToKoramangala(seed: OrdersServiceImpl, snapshot: OrdersStateSnapshot): void {
  const customers = (snapshot as unknown as { customers?: Map<string, { address?: { area?: string } }> }).customers;
  if (!(customers instanceof Map)) return;
  const area = seed.listAreas()[0];
  if (!area) return;
  for (const [id, c] of customers) {
    if (!c.address || c.address.area === area.area) continue;
    const fromSeed = seed.getCustomer(id)?.address;
    c.address = fromSeed ? structuredClone(fromSeed) : { label: "Home", line: `${area.area}, Bengaluru`, area: area.area, location: { ...area.location } };
  }
}

/**
 * The backend, once the whole menu is here. Every /api call awaits it; nothing else does (first paint never waits).
 * Round 37 (decision 0033 #4): one menu per page. The base menu (12k dishes) and the generated dishes (100k) are both
 * loaded before the service is built, so the first Genie turn already searches the whole menu, and the menu never
 * changes under a chat. If the generated file cannot be had (offline on a first visit), this page stays on the base
 * menu for its whole life; the next open tries again.
 */
async function load(): Promise<Backend> {
  if (b) return b;
  return (loading ??= (async () => {
    try {
      warmReader();
      if (!menu) {
        menu = expandSeed(await fetchMenu());
        mark("baseParsed");
      }
      if (!fullMenu) await loadGenerated().catch(() => {});
      if (fullMenu) menu = fullMenu;
      menuIsFull = !!fullMenu;
      const ready = loadNow();
      mark("serviceReady");
      return ready;
    } finally {
      loading = undefined;
    }
  })());
}

/** Starts loading the backend (menu, service, reader) at once, e.g. when the page opens. Never throws. */
export function preloadBackend(): void {
  void load().catch(() => {});
}

// ---------- Round 27: the 100k generated dishes, added after first paint ----------
// The page fetches the generated file (one kitchen per line), parses it a kitchen at a time and indexes the whole
// menu in slices (never more than SLICE_MS of work in one go, so the UI never freezes). Round 37: this now happens
// before the service is built (load() above), never as a swap between turns. Node, the API routes and the evals
// load the whole menu up front, as before.

/** Longest piece of background work between two chances for the page to paint or take input. */
const SLICE_MS = 30;
let fullMenu: SeedRestaurantsFile | undefined;
/** True when this page's service holds the whole menu (base + generated). Fixed once the service is built. */
let menuIsFull = false;
let generatedLoading: Promise<void> | undefined;

/** Load timings for the round 27 measurements (performance.now() ms), read from the console as __nwMenu. */
const times: Record<string, number> = {};
function mark(k: string): void {
  if (times[k] !== undefined) return;
  times[k] = Math.round(performance.now());
  const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  if (heap) times[`${k}HeapMB`] = Math.round(heap / 1e6);
  (globalThis as { __nwMenu?: unknown }).__nwMenu = { ...times, dishes: b?.orders.stats().dishes };
}

/**
 * Next task, not throttled the way timers are (a background tab's setTimeout waits up to a second); input and
 * paint still get their turn between two tasks.
 */
let channel: MessageChannel | undefined;
const queue: Array<() => void> = [];
function nextTask(f: () => void): void {
  if (typeof MessageChannel === "undefined") return void setTimeout(f, 0);
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => queue.shift()?.();
  }
  queue.push(f);
  channel.port2.postMessage(0);
}

/** Runs a step generator in slices of at most SLICE_MS, yielding to the page between slices. */
let longestSlice = 0;
function inSlices<T>(g: Generator<void, T, void>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const step = () => {
      const t0 = performance.now();
      try {
        for (;;) {
          const r = g.next();
          if (r.done) return resolve(r.value);
          if (performance.now() - t0 >= SLICE_MS) break;
        }
      } catch (e) {
        return reject(e);
      } finally {
        longestSlice = Math.max(longestSlice, Math.round(performance.now() - t0));
        times.longestSliceMs = longestSlice;
      }
      nextTask(step);
    };
    nextTask(step);
  });
}

function* parseGenerated(text: string, out: Record<string, SeedDish[]>): Generator<void, void, void> {
  let at = text.indexOf("\n");
  const head = JSON.parse(text.slice(0, at)) as { version?: number; kind?: string; dishes?: number };
  if (head.version !== 1 || head.kind !== "generated") throw new Error("generated menu: unknown header");
  let n = 0;
  while (at < text.length - 1) {
    yield;
    const end = text.indexOf("\n", at + 1);
    const line = text.slice(at + 1, end < 0 ? text.length : end);
    at = end < 0 ? text.length : end;
    if (!line) continue;
    const k = expandSeed({ version: 1, restaurants: [JSON.parse(line)] } as unknown).restaurants[0]!;
    out[k.id] = k.dishes;
    n += k.dishes.length;
  }
  if (n !== head.dishes) throw new Error(`generated menu: ${n} dishes, header says ${head.dishes}`);
}

/** Fetches, parses and indexes the generated dishes; sets fullMenu. Once per page (again after a failure). */
function loadGenerated(): Promise<void> {
  if (fullMenu || !generatedMenuUrl()) return Promise.resolve();
  return (generatedLoading ??= (async () => {
    const text = await fetchGeneratedMenuText();
    mark("genFetched");
    const generated: Record<string, SeedDish[]> = {};
    await inSlices(parseGenerated(text, generated));
    mark("genParsed");
    const whole = composeMenu(menu!, generated);
    // Builds and keeps the catalogue core for `whole`, so building the service (and any reset) is then quick.
    await inSlices(prepareCatalogue(whole, seedCustomers, { trustedSeed: true }));
    mark("genIndexed");
    fullMenu = whole;
  })().catch((e: unknown) => {
    generatedLoading = undefined; // offline or a bad file: this page stays on the base menu
    console.warn("[browser backend] generated menu not added:", e);
    throw e;
  }));
}

function loadNow(): Backend {
  if (b) return b;
  b = fresh();
  try {
    // Round 37: a blob from an earlier build (v1) is dropped; conversations are never restored (stored.ts).
    const saved = readSaved<OrdersStateSnapshot, Map<string, never>>(localStorage.getItem(KEY));
    if (saved) {
      moveToKoramangala(b.orders, saved.orders);
      b.orders.importState(saved.orders);
      importLearnedMeta(saved.learned);
    }
  } catch {
    // Corrupt or old blob: start from the seed.
    b = fresh();
    importLearnedMeta(new Map());
  }
  return b;
}

function save(): void {
  if (!b) return;
  try {
    localStorage.setItem(KEY, writeSaved(b.orders.exportState(), exportLearnedMeta()));
  } catch {
    // Storage full or blocked (private mode): keep working in memory.
  }
}

/** "Start over (demo)": drop everything this browser learned and ordered. */
export function resetBrowserBackend(): void {
  localStorage.removeItem(KEY);
  b = undefined;
  importLearnedMeta(new Map());
}

// ---------- The /api surface, path for path ----------

export class BrowserApiError extends Error {
  readonly status: number;
  readonly code: ApiError["error"]["code"];
  constructor(status: number, code: ApiError["error"]["code"], message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const STATUS: Record<ApiError["error"]["code"], number> = {
  bad_request: 400,
  not_found: 404,
  quote_expired: 409,
  order_not_confirmable: 409,
  payment_not_pending: 409,
  dish_unavailable: 409,
  allergen_conflict: 409,
  not_delivered: 409,
  already_reported: 409,
  allergies_unconfirmed: 409,
  internal: 500,
};
const notFound = (what: string) => new BrowserApiError(404, "not_found", `${what} not found.`);

type Body = Record<string, unknown>;

async function route(method: string, url: URL, body: Body): Promise<unknown> {
  const { orders, agent } = await load();
  const p = url.pathname.replace(/^.*?\/api\//, "").split("/").map(decodeURIComponent);
  const cid = (v: unknown) => {
    if (typeof v !== "string" || !v) throw new BrowserApiError(400, "bad_request", "customerId is required.");
    return v;
  };

  if (p[0] === "chat" && method === "POST") {
    lockReader();
    const conversationId = typeof body.conversationId === "string" ? body.conversationId : undefined;
    return agent.handleTurn({ customerId: cid(body.customerId), conversationId, input: parseChatInput(body.input) });
  }
  if (p[0] === "orders" && p[1]) {
    if (p[2] === "confirm" && method === "POST") return orders.confirmOrder(p[1], cid(body.customerId));
    if (p[2] === "report" && method === "POST")
      return orders.reportIssue(cid(body.customerId), p[1], body.kind as IssueKind, typeof body.note === "string" ? body.note : undefined);
    if (p[2] === "door" && method === "POST") return orders.answerDoor(cid(body.customerId), p[1], body.answer as DoorAnswer);
    if (!p[2] && method === "GET") {
      const order = orders.getOrder(p[1], cid(url.searchParams.get("customerId")));
      if (!order) throw notFound("Order");
      return { order };
    }
  }
  if (p[0] === "payments" && p[1] && p[2] === "simulate" && method === "POST") {
    const outcome = body.outcome;
    if (outcome !== "success" && outcome !== "failure") throw new BrowserApiError(400, "bad_request", "outcome must be success or failure.");
    const speed = body.demoSpeed === "fast" || body.demoSpeed === "real" ? body.demoSpeed : undefined;
    return orders.simulatePaymentAt(p[1], cid(body.customerId), outcome, speed);
  }
  if (p[0] === "catalogue" && method === "GET") return catalogue(orders, cid(url.searchParams.get("customerId")));
  if (p[0] === "cart" && method === "POST") {
    const rid = typeof body.restaurantId === "string" && body.restaurantId ? body.restaurantId : undefined;
    if (!rid) throw new BrowserApiError(400, "bad_request", "restaurantId is required.");
    if (p[1] === "quote") return quoteCart(orders, cid(body.customerId), rid, body.lines);
    if (p[1] === "checkout") return checkout(orders, cid(body.customerId), rid, body.lines);
  }
  if (p[0] === "restaurants" && p[1] && method === "GET") {
    const found = orders.getRestaurant(p[1]);
    if (!found) throw notFound("Restaurant");
    return found;
  }
  if (p[0] === "setup" && method === "GET") return setupInfo(orders);
  if (p[0] === "customers" && !p[1] && method === "POST") return createProfile(orders, body);
  if (p[0] === "customers" && p[1]) {
    const id = p[1];
    if (!p[2] && method === "PATCH") return updateProfile(orders, id, body);
    if (!p[2] && method === "GET") {
      const customer = orders.getCustomer(id);
      if (!customer) throw notFound("Customer");
      return { customer, usuals: orders.getUsuals(id) };
    }
    if (p[2] === "orders" && method === "GET") return ordersList(orders, id);
    if (p[2] === "wallet" && method === "GET") return orders.getWallet(id);
    if (p[2] === "taste-profile" && method === "PATCH") return { customer: orders.updateTasteProfile(id, body as Parameters<typeof orders.updateTasteProfile>[1]) };
    if (p[2] === "nudge" && method === "GET") {
      if (!orders.getCustomer(id)) throw notFound("Customer");
      const t = Date.parse(url.searchParams.get("now") ?? "");
      return { nudge: agent.nudge(id, new Date(Number.isFinite(t) ? t : Date.now())) };
    }
    if (p[2] === "ready" && method === "GET") {
      const customer = orders.getCustomer(id);
      if (!customer) throw notFound("Customer");
      const t = Date.parse(url.searchParams.get("now") ?? "");
      return readyResponse(agent, customer, new Date(Number.isFinite(t) ? t : Date.now()));
    }
    if (p[2] === "notes") {
      if (!p[3] && method === "GET") return { notes: orders.getTasteNotes(id) };
      if (p[3] && !p[4] && method === "DELETE") return { notes: orders.deleteTasteNote(id, p[3]) };
    }
    if (p[2] === "learned") {
      if (p[3] === "forget" && method === "POST") return { learned: forgetEverything(orders, id), said: "Done. I've forgotten what I learned." };
      if (!p[3] && method === "GET") return { learned: learnedProfile(orders, id) };
      if (!p[3] && method === "PATCH") return updateLearned(orders, id, body as LearnedPatch);
    }
  }
  if (p[0] === "dev" && p[1] === "reset" && method === "POST") {
    resetBrowserBackend();
    return { ok: true };
  }
  if (p[0] === "health") return { ok: true, agentMode: "rules", ...orders.stats() };
  throw notFound("Route");
}

/** Same contract as fetch('/api/...'): resolves with the JSON body, or throws BrowserApiError. */
export async function browserCall(method: string, path: string, body: Body): Promise<unknown> {
  try {
    const res = await route(method, new URL(path, "http://local"), body);
    if (/\/(chat|ready)\b/.test(path)) mark("firstReply");
    // A round trip through JSON, like the network: the UI never holds live service objects.
    return JSON.parse(JSON.stringify(res));
  } catch (e) {
    if (e instanceof BrowserApiError) throw e;
    const code = (e as { code?: unknown })?.code;
    const message = e instanceof Error ? e.message : "Something went wrong.";
    if (e instanceof AgentError) throw new BrowserApiError(STATUS[e.code], e.code, e.code === "not_found" ? "Customer not found." : message);
    if (typeof code === "string" && code in STATUS) throw new BrowserApiError(STATUS[code as keyof typeof STATUS], code as keyof typeof STATUS, message);
    console.error("[browser backend]", e);
    throw new BrowserApiError(500, "internal", "Something went wrong on our side.");
  } finally {
    save();
  }
}
