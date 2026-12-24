// GET /api/catalogue?customerId=...  ->  CatalogueResponse (lib/shop.ts)
// Every restaurant with its whole menu, each dish marked when the customer's diet or allergies
// hide it. Small (15 restaurants, ~200 dishes), so Explore searches and filters on the phone.
import { catalogue } from "../../../lib/shop";
import { backend } from "../../../lib/server/backend";
import { handle, requireString } from "../../../lib/server/http";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(() => {
    const customerId = requireString(new URL(req.url).searchParams.get("customerId"), "customerId");
    return Response.json(catalogue(backend().orders, customerId), { headers: { "Cache-Control": "no-store" } });
  });
}
