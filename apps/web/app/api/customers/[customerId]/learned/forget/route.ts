// POST /api/customers/:id/learned/forget -> { learned }. Allergies and diet are kept (set on purpose, never learned).
import { backend } from "../../../../../../lib/server/backend";
import { handle } from "../../../../../../lib/server/http";
import { forgetEverything, type LearnedResponse } from "../../../../../../lib/server/liang-adapter";

export const dynamic = "force-dynamic";

export function POST(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const res: LearnedResponse = { learned: forgetEverything(backend().orders, customerId), said: "Done. I've forgotten what I learned." };
    return Response.json(res);
  });
}
