// "Ready when you open" (round 8, decision 0005). Thin seam over Liang's agent.ready()
// (ai/agent readyReorder): pattern + safety re-check + fresh quote live there, not here.
// Used by GET /api/customers/:id/ready and by the browser backend.
import type { ReadyReorder } from "@newworld/orders/types";

/** The agent method this calls. Matches build plan 0005: readyReorder(orders, customerId, now). */
export interface ReadyCapable {
  ready?: (customerId: string, now?: Date) => ReadyReorder | null;
}

/** null when there is no clear pattern, or the agent build has no ready() yet. */
export function readyFor(agent: object, customerId: string, now: Date): ReadyReorder | null {
  const ready = (agent as ReadyCapable).ready;
  return typeof ready === "function" ? (ready.call(agent, customerId, now) ?? null) : null;
}
