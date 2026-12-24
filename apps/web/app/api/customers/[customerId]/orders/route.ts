// GET /api/customers/:id/orders  ->  OrdersListResponse ("Your orders", with reorder)
import { ordersList } from "../../../../../lib/shop";
import { backend } from "../../../../../lib/server/backend";
import { handle } from "../../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function GET(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    return Response.json(ordersList(backend().orders, customerId), { headers: { "Cache-Control": "no-store" } });
  });
}
