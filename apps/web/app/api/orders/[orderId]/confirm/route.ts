import type { ConfirmOrderResponse } from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { handle, readJson, requireString } from "../../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ orderId: string }> }) {
  return handle(async () => {
    const { orderId } = await params;
    const body = await readJson(req);
    const customerId = requireString(body.customerId, "customerId");
    const res: ConfirmOrderResponse = backend().orders.confirmOrder(orderId, customerId);
    return Response.json(res);
  });
}
