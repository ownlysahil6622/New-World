// POST /api/cart/quote { customerId, restaurantId, lines }  ->  CartQuoteResponse. Orders nothing.
import { quoteCart } from "../../../../lib/shop";
import { backend } from "../../../../lib/server/backend";
import { handle, readJson, requireString } from "../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(async () => {
    const b = await readJson(req);
    const res = quoteCart(backend().orders, requireString(b.customerId, "customerId"), requireString(b.restaurantId, "restaurantId"), b.lines);
    return Response.json(res);
  });
}
