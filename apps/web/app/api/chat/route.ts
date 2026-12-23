import type { ChatInput, ChatRequest, ChatResponse } from "@newworld/orders/types";
import { AgentError } from "@newworld/agent";
import { backend } from "../../../lib/server/backend";
import { fail, handle, HttpError, readJson, requireString } from "../../../lib/server/http";

export const dynamic = "force-dynamic";

function parseInput(v: unknown): ChatInput {
  const i = (v ?? {}) as Record<string, unknown>;
  switch (i.type) {
    case "text": {
      const text = requireString(i.text, "input.text").slice(0, 1000);
      return { type: "text", text };
    }
    case "choose_option":
      return { type: "choose_option", optionId: requireString(i.optionId, "input.optionId") };
    case "reorder_usual":
      return { type: "reorder_usual", usualId: requireString(i.usualId, "input.usualId") };
    case "remove_dish":
      return { type: "remove_dish", optionId: requireString(i.optionId, "input.optionId"), dishId: requireString(i.dishId, "input.dishId") };
    default:
      throw new HttpError("bad_request", "input.type must be text, choose_option, reorder_usual or remove_dish.");
  }
}

export function POST(req: Request) {
  return handle(async () => {
    const body = await readJson(req);
    const request: ChatRequest = {
      customerId: requireString(body.customerId, "customerId"),
      conversationId: typeof body.conversationId === "string" ? body.conversationId : undefined,
      input: parseInput(body.input),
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
