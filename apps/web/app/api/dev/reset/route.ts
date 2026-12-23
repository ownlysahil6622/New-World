import type { ResetResponse } from "@newworld/orders/types";
import { backend } from "../../../../lib/server/backend";
import { fail, handle } from "../../../../lib/server/http";

export const dynamic = "force-dynamic";

/** Dev only: reloads the seed, clears orders and conversations. 404 in production. */
export function POST() {
  return handle(async () => {
    if (process.env.NODE_ENV === "production") return fail("not_found", "Not found.");
    backend().orders.reset();
    const res: ResetResponse = { ok: true };
    return Response.json(res);
  });
}
