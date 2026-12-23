// The one seam between the API routes and the two packages.
// Contract: docs/decisions/0002-prototype-stack-and-contract.md
//   @newworld/orders  createOrdersService(): OrdersService   (Werner)
//   @newworld/agent   createAgent(orders): Agent             (Liang)
// Both are resolved by name at runtime so the web app builds before they land.
// Until they do, a clearly-labelled dev mock stands in (lib/server/dev-mock.ts).
// Delete the mock at integration.
import * as ordersPkg from "@newworld/orders";
import * as agentPkg from "@newworld/agent";
import type { Agent, OrdersService } from "@newworld/orders/types";
import { createMockAgent, createMockOrdersService } from "./dev-mock";

type CreateOrders = () => OrdersService;
type CreateAgent = (orders: OrdersService) => Agent;

interface Backend {
  orders: OrdersService;
  agent: Agent;
  mocked: boolean;
}

const g = globalThis as typeof globalThis & { __nwBackend?: Backend };

export function backend(): Backend {
  if (g.__nwBackend) return g.__nwBackend;
  const ordersExports: Record<string, unknown> = ordersPkg;
  const agentExports: Record<string, unknown> = agentPkg;
  // Prefer Werner's shared singleton (same store /api/health reads), else the contract factory.
  const createOrders = (ordersExports["getOrdersService"] ?? ordersExports["createOrdersService"]) as
    | CreateOrders
    | undefined;
  const createAgent = agentExports["createAgent"] as CreateAgent | undefined;

  const orders = typeof createOrders === "function" ? createOrders() : createMockOrdersService();
  const realOrders = typeof createOrders === "function";
  const agent =
    typeof createAgent === "function" && realOrders ? createAgent(orders) : createMockAgent(orders);
  const mocked = !realOrders || typeof createAgent !== "function";
  if (mocked) {
    console.warn(
      `[web] DEV MOCK in use: orders=${realOrders ? "real" : "mock"}, agent=${
        typeof createAgent === "function" && realOrders ? "real" : "mock"
      }. Replace at integration.`,
    );
  }
  g.__nwBackend = { orders, agent, mocked };
  return g.__nwBackend;
}
