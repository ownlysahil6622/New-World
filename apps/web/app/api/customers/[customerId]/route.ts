import type { GetCustomerResponse } from "@newworld/orders/types";
import { backend } from "../../../../lib/server/backend";
import { fail, handle, readJson } from "../../../../lib/server/http";
import { updateProfile } from "../../../../lib/profile";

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

/** PATCH /api/customers/:id { name?, area?, diet?, allergens?, spiceLevel?, budgetRupees? } -> { customer } */
export function PATCH(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    return Response.json(updateProfile(backend().orders, customerId, await readJson(req)));
  });
}
