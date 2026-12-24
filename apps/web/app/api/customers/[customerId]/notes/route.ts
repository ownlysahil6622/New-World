// GET /api/customers/:id/notes  ->  TasteNotesResponse { notes } (newest first)
// Taste notes from the door moment (round 8). Notes nudge ranking only; never diet or allergies.
import type { TasteNotesResponse } from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { handle } from "../../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function GET(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const res: TasteNotesResponse = { notes: backend().orders.getTasteNotes(customerId) };
    return Response.json(res, { headers: { "Cache-Control": "no-store" } });
  });
}
