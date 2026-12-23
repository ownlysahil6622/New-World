// The one seam between the API routes and the two packages.
// Contract: docs/decisions/0002-prototype-stack-and-contract.md
//   @newworld/orders  getOrdersService(): the shared in-memory store   (Werner)
//   @newworld/agent   createAgent(orders): Agent                       (Liang)
import { getOrdersService, type OrdersServiceImpl } from "@newworld/orders";
import { createAgent } from "@newworld/agent";
import type { Agent } from "@newworld/orders/types";
import { resetLearnedMeta } from "./liang-adapter";

interface Backend {
  orders: OrdersServiceImpl;
  agent: Agent;
}

// Kept on globalThis so Next.js hot reload keeps conversations and orders.
const g = globalThis as typeof globalThis & { __nwBackend?: Backend };

export function backend(): Backend {
  if (!g.__nwBackend) {
    // Same store /api/health reads.
    const orders = getOrdersService();
    g.__nwBackend = { orders, agent: createAgent(orders) };
  }
  return g.__nwBackend;
}

/** Dev reset: reload the seed, drop all orders, and start a fresh agent (clears conversations). */
export function resetBackend(): void {
  const b = backend();
  b.orders.reset();
  b.agent = createAgent(b.orders);
  resetLearnedMeta();
}
