// Browser-only backend for the static build (GitHub Pages): NEXT_PUBLIC_BACKEND=browser.
// The same order service and agent (rules mode) as the API routes, running in the page, with
// state saved to localStorage after every call. lib/api.ts routes each /api/... path here, so the
// UI is identical in both modes. No API key, no network: Claude mode is server-only.
// Round 22: "@newworld/orders/core", not the package root, so the 12k-dish seed is not in this bundle:
// the menu is fetched as JSON (./menu.ts) and the service built from it.
import { createOrdersServiceFrom, expandSeed, seedCustomers, type OrdersServiceImpl, type OrdersStateSnapshot } from "@newworld/orders/core";
import type { SeedRestaurantsFile } from "@newworld/orders/types";
import { fetchMenu } from "./menu";
import { createAgent, AgentError, loadAskModelFromUrl, type AskModel, type OrderingAgent } from "@newworld/agent";
import type { ApiError, DoorAnswer, IssueKind } from "@newworld/orders/types";
import { catalogue, checkout, ordersList, quoteCart } from "../shop";
import { createProfile, setupInfo, updateProfile } from "../profile";
import { readyResponse } from "../server/ready";
import { parseChatInput } from "../server/chat-input";
import { exportLearnedMeta, forgetEverything, importLearnedMeta, learnedProfile, updateLearned, type LearnedPatch } from "../server/learned";

const KEY = "nw.backend.v1";
/**
 * Bumped when the stored shape changes; an old blob is dropped, not migrated. Round 4 added the
 * wallet, rider.phoneMasked and order.deliveredAt without a bump: orders.importState() fills them
 * in for a v1 blob saved before round 4 (empty wallet, masked phone and deliveredAt from the timeline).
 * Round 8 added taste notes the same way: an older blob comes back with no notes.
 */
const VERSION = 1;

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
export function warmReader(): void {
  const url = process.env.NEXT_PUBLIC_ASK_MODEL;
  if (readerStarted || !url) return;
  readerStarted = true;
  loadAskModelFromUrl(url)
    .then((m) => (reader = m))
    .catch(() => {});
}

// ---------- Storage: JSON with Map and Set tagged ----------

function replacer(_k: string, v: unknown): unknown {
  if (v instanceof Map) return { __map: [...v.entries()] };
  if (v instanceof Set) return { __set: [...v.values()] };
  return v;
}
function reviver(_k: string, v: unknown): unknown {
  if (v && typeof v === "object") {
    const o = v as { __map?: [unknown, unknown][]; __set?: unknown[] };
    if (Array.isArray(o.__map)) return new Map(o.__map);
    if (Array.isArray(o.__set)) return new Set(o.__set);
  }
  return v;
}

function fresh(): Backend {
  // Round 27: trustedSeed: scripts/build-pages.mjs validated this exact file (content-hash name) before
  // writing it, so the page skips the full validation (most of a cold start at 112k dishes).
  const orders = createOrdersServiceFrom({ restaurants: menu!, customers: seedCustomers, trustedSeed: true });
  return { orders, agent: createAgent(orders, { mode: "rules", maxConversations: 20, onTurn: () => {}, askModel: () => reader }) };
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

/** The backend, once the menu is here. Every /api call awaits it; nothing else does (first paint never waits). */
async function load(): Promise<Backend> {
  if (b) return b;
  return (loading ??= (async () => {
    try {
      menu ??= expandSeed(await fetchMenu());
      return loadNow();
    } finally {
      loading = undefined;
    }
  })());
}

function loadNow(): Backend {
  if (b) return b;
  b = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw, reviver) as { v: number; orders: OrdersStateSnapshot; conversations: never[]; learned: Map<string, never> };
      if (saved.v === VERSION) {
        moveToKoramangala(b.orders, saved.orders);
        b.orders.importState(saved.orders);
        b.agent.importConversations(saved.conversations);
        importLearnedMeta(saved.learned);
      }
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
    const blob = { v: VERSION, orders: b.orders.exportState(), conversations: b.agent.exportConversations(), learned: exportLearnedMeta() };
    localStorage.setItem(KEY, JSON.stringify(blob, replacer));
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
    warmReader();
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
