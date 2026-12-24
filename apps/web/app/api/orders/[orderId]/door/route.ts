// POST /api/orders/:orderId/door  { customerId, answer }  ->  DoorAnswerResponse { note?, message }
// The door moment (round 8): one answer per delivered order. "something_wrong" records the
// answer only (the UI opens the report flow). Errors: not_delivered, already_reported, not_found, bad_request.
import type { DoorAnswer, DoorAnswerResponse } from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { handle, readJson, requireString } from "../../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ orderId: string }> }) {
  return handle(async () => {
    const { orderId } = await params;
    const body = await readJson(req);
    const customerId = requireString(body.customerId, "customerId");
    const res: DoorAnswerResponse = backend().orders.answerDoor(customerId, orderId, body.answer as DoorAnswer);
    return Response.json(res);
  });
}
