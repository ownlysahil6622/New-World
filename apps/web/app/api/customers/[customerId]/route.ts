import type { GetCustomerResponse } from "@newworld/orders/types";
import { backend } from "../../../../lib/server/backend";
import { fail, handle } from "../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function GET(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const { orders } = backend();
    const customer = orders.getCustomer(customerId);
    if (!customer) return fail("not_found", "Customer not found.");
    const res: GetCustomerResponse = { customer, usuals: orders.getUsuals(customerId) };
    return Response.json(res, { headers: { "Cache-Control": "no-store" } });
  });
}
