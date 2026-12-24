// POST /api/dev/kitchen { restaurantId, closed }  ->  { ok: true }
// Dev only (404 in production): closes or reopens a kitchen until the next /api/dev/reset, so
// tests and demos can reach the ready reorder's "your usual kitchen is closed" fallback.
import { backend } from "../../../../lib/server/backend";
import { fail, handle } from "../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(async () => {
    if (process.env.NODE_ENV === "production") return fail("not_found", "Not found.");
    const body = (await req.json().catch(() => null)) as { restaurantId?: unknown; closed?: unknown } | null;
    if (typeof body?.restaurantId !== "string" || typeof body.closed !== "boolean") return fail("bad_request", "Send restaurantId and closed (true or false).");
    backend().orders.setKitchenClosed(body.restaurantId, body.closed);
    return Response.json({ ok: true });
  });
}
