// DELETE /api/customers/:id/notes/:noteId  ->  TasteNotesResponse { notes } (what is left, newest first)
// A deleted note stops counting on the customer's next message. Errors: not_found.
import type { TasteNotesResponse } from "@newworld/orders/types";
import { backend } from "../../../../../../lib/server/backend";
import { handle } from "../../../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function DELETE(_req: Request, { params }: { params: Promise<{ customerId: string; noteId: string }> }) {
  return handle(async () => {
    const { customerId, noteId } = await params;
    const res: TasteNotesResponse = { notes: backend().orders.deleteTasteNote(customerId, noteId) };
    return Response.json(res);
  });
}
