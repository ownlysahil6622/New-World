// POST /api/customers { allergens (required, [] = nothing), diet?, area?, name?, spiceLevel?, budgetRupees? } -> { customer }
// First-run setup: a new customer with an empty history (lib/profile.ts).
import { createProfile } from "../../../lib/profile";
import { backend } from "../../../lib/server/backend";
import { handle, readJson } from "../../../lib/server/http";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(async () => Response.json(createProfile(backend().orders, await readJson(req)), { status: 201 }));
}
