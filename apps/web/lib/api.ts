// Browser-side calls to our own API routes. Types are the contract.
import type {
  ApiError,
  ChatInput,
  ChatResponse,
  ConfirmOrderResponse,
  GetCustomerResponse,
  GetOrderResponse,
  SimulatePaymentResponse,
  UpdateTasteProfileRequest,
  UpdateTasteProfileResponse,
} from "@newworld/orders/types";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiError["error"]["code"] | "network" | "timeout",
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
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
  simulate: (paymentId: string, customerId: string, outcome: "success" | "failure") =>
    call<SimulatePaymentResponse>(`/api/payments/${encodeURIComponent(paymentId)}/simulate`, post({ customerId, outcome })),
  order: (orderId: string, customerId: string) =>
    call<GetOrderResponse>(`/api/orders/${encodeURIComponent(orderId)}?customerId=${encodeURIComponent(customerId)}`),
  customer: (customerId: string) => call<GetCustomerResponse>(`/api/customers/${encodeURIComponent(customerId)}`),
  updateTaste: (customerId: string, patch: UpdateTasteProfileRequest) =>
    call<UpdateTasteProfileResponse>(`/api/customers/${encodeURIComponent(customerId)}/taste-profile`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
};
