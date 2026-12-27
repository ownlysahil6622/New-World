// Browser-side calls to our own API routes. Types are the contract.
import type {
  ApiError,
  ChatInput,
  ChatResponse,
  ConfirmOrderResponse,
  GetCustomerResponse,
  GetOrderResponse,
  GetRestaurantResponse,
  ResetResponse,
  SimulatePaymentResponse,
  UpdateTasteProfileRequest,
  UpdateTasteProfileResponse,
} from "@newworld/orders/types";

import { prefetchMenu } from "./browser/menu";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiError["error"]["code"] | "network" | "timeout",
    message: string,
  ) {
    super(message);
  }
}

/** "browser": the static GitHub Pages build. Same paths, served in the page (lib/browser/backend.ts). */
export const BROWSER_BACKEND = process.env.NEXT_PUBLIC_BACKEND === "browser";
// Round 22: start the menu download (a JSON file) while the page hydrates; the first /api call awaits it.
if (BROWSER_BACKEND) prefetchMenu();

/** Round 26: chat is opening (the composer got focus): start loading the on-phone reader. Never awaited. */
export function warmReader(): void {
  if (BROWSER_BACKEND) void import("./browser/backend").then((m) => m.warmReader()).catch(() => {});
}

async function callBrowser<T>(path: string, init?: RequestInit): Promise<T> {
  const { browserCall, BrowserApiError } = await import("./browser/backend");
  try {
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    return (await browserCall(init?.method ?? "GET", path, body)) as T;
  } catch (e) {
    if (e instanceof BrowserApiError) throw new ApiFailure(e.status, e.code, e.message);
    throw new ApiFailure(500, "internal", "Something went wrong.");
  }
}

async function call<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  if (BROWSER_BACKEND) return callBrowser<T>(path, init);
  const ctrl = new AbortController();
  const timer = init?.timeoutMs ? setTimeout(() => ctrl.abort(), init.timeoutMs) : undefined;
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
    });
  } catch {
    throw ctrl.signal.aborted ? new ApiFailure(0, "timeout", "Timed out") : new ApiFailure(0, "network", "Offline");
  } finally {
    clearTimeout(timer);
  }
  const body = (await res.json().catch(() => null)) as T | ApiError | null;
  if (!res.ok || !body) {
    const e = (body as ApiError | null)?.error;
    throw new ApiFailure(res.status, e?.code ?? "internal", e?.message ?? `HTTP ${res.status}`);
  }
  return body as T;
}

const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  chat: (customerId: string, conversationId: string | undefined, input: ChatInput, timeoutMs = 20000) =>
    call<ChatResponse>("/api/chat", { ...post({ customerId, conversationId, input }), timeoutMs }),
  confirm: (orderId: string, customerId: string) =>
    call<ConfirmOrderResponse>(`/api/orders/${encodeURIComponent(orderId)}/confirm`, post({ customerId })),
  simulate: (paymentId: string, customerId: string, outcome: "success" | "failure", demoSpeed?: "fast" | "real") =>
    call<SimulatePaymentResponse>(`/api/payments/${encodeURIComponent(paymentId)}/simulate`, post({ customerId, outcome, demoSpeed })),
  order: (orderId: string, customerId: string) =>
    call<GetOrderResponse>(`/api/orders/${encodeURIComponent(orderId)}?customerId=${encodeURIComponent(customerId)}`),
  customer: (customerId: string) => call<GetCustomerResponse>(`/api/customers/${encodeURIComponent(customerId)}`),
  restaurant: (restaurantId: string) => call<GetRestaurantResponse>(`/api/restaurants/${encodeURIComponent(restaurantId)}`),
  /** Demo reset: the dev route on a server (404 in production), local storage in the browser build. */
  reset: () => call<ResetResponse>("/api/dev/reset", { method: "POST", body: "{}" }),
  updateTaste: (customerId: string, patch: UpdateTasteProfileRequest) =>
    call<UpdateTasteProfileResponse>(`/api/customers/${encodeURIComponent(customerId)}/taste-profile`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
};

// ---------- 2030: nudge (agent.nudge) and learned panel (lib/server/learned.ts over orders.getTasteInsights) ----------
import type { Nudge, NudgeResponse } from "@newworld/orders/types";
import type { LearnedPatch, LearnedResponse } from "./server/learned";
export type { Nudge };
export type { LearnedItem, LearnedNote, LearnedPatch, LearnedProfile } from "./server/learned";

export const api2030 = {
  nudge: (customerId: string, nowIso?: string) =>
    call<NudgeResponse>(
      `/api/customers/${encodeURIComponent(customerId)}/nudge${nowIso ? `?now=${encodeURIComponent(nowIso)}` : ""}`,
      { timeoutMs: 4000 },
    ),
  learned: (customerId: string) => call<LearnedResponse>(`/api/customers/${encodeURIComponent(customerId)}/learned`),
  updateLearned: (customerId: string, patch: LearnedPatch) =>
    call<LearnedResponse>(`/api/customers/${encodeURIComponent(customerId)}/learned`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  forget: (customerId: string) =>
    call<LearnedResponse>(`/api/customers/${encodeURIComponent(customerId)}/learned/forget`, { method: "POST", body: "{}" }),
  // Round 8 (decision 0005)
  /**
   * The usual, freshly quoted and safety re-checked, or { ready: null }. Same `now` rule as nudge.
   * Round 9: when ready is null, `first` is the first plate for a new customer (or null).
   */
  ready: (customerId: string, nowIso?: string) =>
    call<ReadyResponse>(
      `/api/customers/${encodeURIComponent(customerId)}/ready${nowIso ? `?now=${encodeURIComponent(nowIso)}` : ""}`,
      { timeoutMs: 4000 },
    ),
  /** Taste notes, newest first. */
  notes: (customerId: string) => call<TasteNotesResponse>(`/api/customers/${encodeURIComponent(customerId)}/notes`),
  /** Returns the notes left. Errors: not_found. */
  deleteNote: (customerId: string, noteId: string) =>
    call<TasteNotesResponse>(`/api/customers/${encodeURIComponent(customerId)}/notes/${encodeURIComponent(noteId)}`, {
      method: "DELETE",
    }),
  /** One answer per delivered order. Errors: not_delivered, already_reported, not_found, bad_request. */
  door: (customerId: string, orderId: string, answer: DoorAnswer) =>
    call<DoorAnswerResponse>(`/api/orders/${encodeURIComponent(orderId)}/door`, post({ customerId, answer })),
};

// ---------- Round 8: ready when you open, the door moment, taste notes (decision 0005) ----------
import type {
  DoorAnswer,
  DoorAnswerResponse,
  NotForMeReason,
  ReadyReorder,
  ReadyResponse,
  TasteNote,
  TasteNotesResponse,
} from "@newworld/orders/types";
export type { DoorAnswer, DoorAnswerResponse, NotForMeReason, ReadyReorder, TasteNote };

// ---------- Explore, cart and "Your orders" (lib/shop.ts) ----------
import type { CartLine } from "@newworld/orders/types";
import type { CartQuoteResponse, CatalogueResponse, CheckoutResponse, OrdersListResponse } from "./shop";
export type { CatalogueRestaurant, MenuDish, PastOrder } from "./shop";

export const shopApi = {
  catalogue: (customerId: string) => call<CatalogueResponse>(`/api/catalogue?customerId=${encodeURIComponent(customerId)}`),
  quote: (customerId: string, restaurantId: string, lines: CartLine[]) =>
    call<CartQuoteResponse>("/api/cart/quote", post({ customerId, restaurantId, lines })),
  checkout: (customerId: string, restaurantId: string, lines: CartLine[]) =>
    call<CheckoutResponse>("/api/cart/checkout", post({ customerId, restaurantId, lines })),
  orders: (customerId: string) => call<OrdersListResponse>(`/api/customers/${encodeURIComponent(customerId)}/orders`),
};

// ---------- First-run setup and "Your profile" (lib/profile.ts) ----------
import type { ProfileInput, ProfileResponse, SetupResponse } from "./profile";
export type { DemoCustomer, DietChoice, ProfileInput } from "./profile";

export const profileApi = {
  setup: () => call<SetupResponse>("/api/setup"),
  create: (input: ProfileInput) => call<ProfileResponse>("/api/customers", post(input)),
  update: (customerId: string, input: ProfileInput) =>
    call<ProfileResponse>(`/api/customers/${encodeURIComponent(customerId)}`, { method: "PATCH", body: JSON.stringify(input) }),
};

// ---------- Round 4: "Fix it in one tap" and the wallet (docs/decisions/0003) ----------
import type { IssueKind, ReportIssueResponse, WalletEntry, WalletResponse } from "@newworld/orders/types";
export type { IssueKind, ReportIssueResponse, WalletEntry, WalletResponse };

export const supportApi = {
  /**
   * Instant credit for a problem with a delivered order. Errors (ApiFailure.code): not_delivered,
   * already_reported, not_found (unknown order or not this customer's), bad_request.
   */
  report: (customerId: string, orderId: string, kind: IssueKind, note?: string) =>
    call<ReportIssueResponse>(`/api/orders/${encodeURIComponent(orderId)}/report`, post({ customerId, kind, note })),
  /** Balance and entries, newest first. Credit comes off the next quote automatically. */
  wallet: (customerId: string) => call<WalletResponse>(`/api/customers/${encodeURIComponent(customerId)}/wallet`),
};
