import type { SimulatePaymentResponse } from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { handle, HttpError, readJson, requireString } from "../../../../../lib/server/http";

export const dynamic = "force-dynamic";

// SIMULATED payment only. No gateway, no keys, no real money. The 4 digits typed on the
// fake UPI screen are never sent here.
export function POST(req: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  return handle(async () => {
    const { paymentId } = await params;
    const body = await readJson(req);
    const customerId = requireString(body.customerId, "customerId");
    const outcome = body.outcome;
    if (outcome !== "success" && outcome !== "failure") {
      throw new HttpError("bad_request", "outcome must be success or failure.");
    }
    // Demo speed (You panel): "fast" delivers in about a minute, "real" in real minutes.
    const speed = body.demoSpeed === "fast" || body.demoSpeed === "real" ? body.demoSpeed : undefined;
    const res: SimulatePaymentResponse = backend().orders.simulatePaymentAt(paymentId, customerId, outcome, speed);
    return Response.json(res);
  });
}
