// Thin route helpers: parse, call, return. Errors always use the contract's ApiError.
import type { ApiError } from "@newworld/orders/types";

type Code = ApiError["error"]["code"];

const STATUS: Record<Code, number> = {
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

export class HttpError extends Error {
  readonly code: Code;
  constructor(code: Code, message: string) {
    super(message);
    this.code = code;
  }
}

export function fail(code: Code, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return Response.json(body, { status: STATUS[code] });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError("bad_request", "Body must be JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError("bad_request", "Body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}

export function requireString(v: unknown, name: string): string {
  if (typeof v !== "string" || v.trim() === "") {
    throw new HttpError("bad_request", `${name} is required.`);
  }
  return v;
}

/** Wraps a handler: HttpError and OrdersError (anything with a known `code`) become ApiError. */
export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    const message = err instanceof Error ? err.message : "Something went wrong.";
    if (typeof code === "string" && code in STATUS) return fail(code as Code, message);
    console.error("[web] unhandled API error", err);
    return fail("internal", "Something went wrong on our side.");
  }
}
