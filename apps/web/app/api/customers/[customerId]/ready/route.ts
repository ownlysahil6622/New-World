// GET /api/customers/:id/ready[?now=ISO]  ->  ReadyResponse { ready: ReadyReorder | null }
// Called when the app opens. Liang's agent.ready(): usual (2+ times), safety re-checked, fresh quote.
// `now` is honoured outside production (tests, demos).
import type { ReadyResponse } from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { fail, handle } from "../../../../../lib/server/http";
import { readyFor } from "../../../../../lib/server/ready";

export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const { orders, agent } = backend();
    if (!orders.getCustomer(customerId)) return fail("not_found", "Customer not found.");
    const q = new URL(req.url).searchParams.get("now");
    const t = q && process.env.NODE_ENV !== "production" ? Date.parse(q) : NaN;
    const res: ReadyResponse = { ready: readyFor(agent, customerId, new Date(Number.isFinite(t) ? t : Date.now())) };
    return Response.json(res, { headers: { "Cache-Control": "no-store" } });
  });
}
