import type { ApiError } from "./types.ts";

export type OrdersErrorCode = ApiError["error"]["code"];

const HTTP_STATUS: Record<OrdersErrorCode, number> = {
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

/** Every expected failure of the order service. Routes map it with toApiError(). */
export class OrdersError extends Error {
  readonly code: OrdersErrorCode;
  readonly httpStatus: number;
  constructor(code: OrdersErrorCode, message: string) {
    super(message);
    this.name = "OrdersError";
    this.code = code;
    this.httpStatus = HTTP_STATUS[code];
  }
}

export function isOrdersError(e: unknown): e is OrdersError {
  return e instanceof OrdersError;
}

/** Turn any thrown value into { status, body } for an API route. Never leaks stack traces. */
export function toApiError(e: unknown): { status: number; body: ApiError } {
  if (isOrdersError(e)) {
    return { status: e.httpStatus, body: { error: { code: e.code, message: e.message } } };
  }
  return {
    status: 500,
    body: { error: { code: "internal", message: "Something went wrong on our side. Please try again." } },
  };
}

/** Thrown at load when the seed files break the contract. Lists every problem with its id. */
export class SeedValidationError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Seed data is invalid (${problems.length} problem(s)):\n- ${problems.join("\n- ")}`);
    this.name = "SeedValidationError";
    this.problems = problems;
  }
}
