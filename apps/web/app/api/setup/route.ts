// GET /api/setup -> SetupResponse { areas, demos }: what first-run setup offers (lib/profile.ts).
import { setupInfo } from "../../../lib/profile";
import { backend } from "../../../lib/server/backend";
import { handle } from "../../../lib/server/http";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(async () => Response.json(setupInfo(backend().orders), { headers: { "Cache-Control": "no-store" } }));
}
