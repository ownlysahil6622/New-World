import type { NextRequest } from "next/server";
import type { GetOrderResponse } from "@newworld/orders/types";
import { backend } from "../../../../lib/server/backend";
import { fail, handle, requireString } from "../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  return handle(async () => {
    const { orderId } = await params;
    const customerId = requireString(req.nextUrl.searchParams.get("customerId"), "customerId");
    const order = backend().orders.getOrder(orderId, customerId);
    if (!order) return fail("not_found", "Order not found.");
    const res: GetOrderResponse = { order };
    return Response.json(res, { headers: { "Cache-Control": "no-store" } });
  });
}
