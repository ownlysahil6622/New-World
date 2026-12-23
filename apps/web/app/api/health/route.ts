import { seedStats } from "@newworld/orders";
import type { HealthResponse } from "@newworld/orders/types";
import { agentMode } from "@newworld/agent";

export const dynamic = "force-dynamic";

export function GET() {
  const body: HealthResponse = { ok: true, agentMode: agentMode(), ...seedStats() };
  return Response.json(body);
}
