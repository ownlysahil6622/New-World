// "Ready when you open" (round 8, decision 0005) and "your first plate" (round 9, decision 0006).
// Thin seam over Liang's agent: agent.ready() (readyReorder) and agent.firstPlate() (first.ts).
// Pattern, safety re-check and fresh quote live there, not here. One call, one precedence rule:
// the ready reorder wins; the first plate is computed only when ready is null.
// Used by GET /api/customers/:id/ready and by the browser backend.
import { allergiesConfirmed } from "@newworld/orders/core";
import type { Customer, FirstPlate, ReadyReorder, ReadyResponse } from "@newworld/orders/types";

/** The agent methods this calls. Matches build plans 0005 (readyReorder) and 0006 (firstPlate). */
export interface ReadyCapable {
  ready?: (customerId: string, now?: Date) => ReadyReorder | null;
  firstPlate?: (customerId: string, now?: Date) => FirstPlate | null;
}

/** null when there is no clear pattern, or the agent build has no ready() yet. */
export function readyFor(agent: object, customerId: string, now: Date): ReadyReorder | null {
  const ready = (agent as ReadyCapable).ready;
  return typeof ready === "function" ? (ready.call(agent, customerId, now) ?? null) : null;
}

/**
 * The first plate, or null. Never for a customer who has not answered the allergy question (the
 * agent checks too; this is the second lock). Undefined when the agent build has no firstPlate().
 */
export function firstFor(agent: object, customer: Customer | undefined, now: Date): FirstPlate | null | undefined {
  const first = (agent as ReadyCapable).firstPlate;
  if (typeof first !== "function") return undefined;
  if (!customer || !allergiesConfirmed(customer) || customer.orderHistory.length > 0) return null;
  return first.call(agent, customer.id, now) ?? null;
}

/** GET /ready: { ready, first }. `first` only when ready is null. */
export function readyResponse(agent: object, customer: Customer, now: Date): ReadyResponse {
  const ready = readyFor(agent, customer.id, now);
  if (ready) return { ready, first: null };
  const first = firstFor(agent, customer, now);
  return first === undefined ? { ready: null } : { ready: null, first };
}
