import type { GetRestaurantResponse } from "@newworld/orders/types";
import { backend } from "../../../../lib/server/backend";
import { fail, handle } from "../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function GET(_req: Request, { params }: { params: Promise<{ restaurantId: string }> }) {
  return handle(async () => {
    const { restaurantId } = await params;
    const found = backend().orders.getRestaurant(restaurantId);
    if (!found) return fail("not_found", "Restaurant not found.");
    const res: GetRestaurantResponse = found;
    return Response.json(res);
  });
}
