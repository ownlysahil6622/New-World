import type { ChatRequest, ChatResponse } from "@newworld/orders/types";
import { AgentError } from "@newworld/agent";
import { backend } from "../../../lib/server/backend";
import { parseChatInput } from "../../../lib/server/chat-input";
import { fail, handle, readJson, requireString } from "../../../lib/server/http";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(async () => {
    const body = await readJson(req);
    const request: ChatRequest = {
      customerId: requireString(body.customerId, "customerId"),
      conversationId: typeof body.conversationId === "string" ? body.conversationId : undefined,
      input: parseChatInput(body.input),
    };
    try {
      const res: ChatResponse = await backend().agent.handleTurn(request);
      return Response.json(res);
    } catch (e) {
      // Unknown customer -> 404; anything else the agent rejects -> 400.
      if (e instanceof AgentError) return fail(e.code, e.code === "not_found" ? "Customer not found." : e.message);
      throw e;
    }
  });
}
