// GET /api/customers/:id/nudge[?now=ISO]  ->  { nudge: ProactiveNudge | null }
// Called once when the app opens. Deterministic: no model. `now` is honoured outside production (tests, demos).
import { backend } from "../../../../../lib/server/backend";
import { fail, handle } from "../../../../../lib/server/http";
import { proactiveNudge, type NudgeResponse } from "../../../../../lib/server/liang-adapter";

export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const { orders } = backend();
    if (!orders.getCustomer(customerId)) return fail("not_found", "Customer not found.");
    const q = new URL(req.url).searchParams.get("now");
    const t = q && process.env.NODE_ENV !== "production" ? Date.parse(q) : NaN;
    const res: NudgeResponse = { nudge: proactiveNudge(orders, customerId, Number.isFinite(t) ? t : Date.now()) };
    return Response.json(res, { headers: { "Cache-Control": "no-store" } });
  });
}
