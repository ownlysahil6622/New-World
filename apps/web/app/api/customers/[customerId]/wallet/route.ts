// GET /api/customers/:customerId/wallet  ->  WalletResponse (balance and entries, newest first)
import type { WalletResponse } from "@newworld/orders/types";
import { backend } from "../../../../../lib/server/backend";
import { handle } from "../../../../../lib/server/http";

export const dynamic = "force-dynamic";

export function GET(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  return handle(async () => {
    const { customerId } = await params;
    const res: WalletResponse = backend().orders.getWallet(customerId);
    return Response.json(res, { headers: { "Cache-Control": "no-store" } });
  });
}
