// POST /api/orders/:orderId/report  { customerId, kind, note? }  ->  ReportIssueResponse
// "Fix it in one tap" (docs/decisions/0003): instant wallet credit on a delivered order.
import type { IssueKind, ReportIssueResponse } from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { handle, readJson, requireString } from "../../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ orderId: string }> }) {
  return handle(async () => {
    const { orderId } = await params;
    const body = await readJson(req);
    const customerId = requireString(body.customerId, "customerId");
    const note = typeof body.note === "string" ? body.note : undefined;
    const res: ReportIssueResponse = backend().orders.reportIssue(customerId, orderId, body.kind as IssueKind, note);
    return Response.json(res);
  });
}
