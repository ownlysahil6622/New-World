// POST /api/cart/checkout { customerId, restaurantId, lines }  ->  CheckoutResponse
// A cart built by hand (Explore, reorder, an edited option card) becomes a confirmation card.
// Nothing is paid here: payment is still the customer's tap on the card.
import { checkout } from "../../../../lib/shop";
import { backend } from "../../../../lib/server/backend";
import { handle, readJson, requireString } from "../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(async () => {
    const b = await readJson(req);
    const res = checkout(backend().orders, requireString(b.customerId, "customerId"), requireString(b.restaurantId, "restaurantId"), b.lines);
    return Response.json(res);
  });
}
