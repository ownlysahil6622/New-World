// @newworld/agent - the ordering agent. Owner: Liang.
// SCAFFOLD ONLY. Liang implements Agent (see services/orders/src/types.ts and
// docs/decisions/0002-prototype-stack-and-contract.md).
import type { AgentMode } from "@newworld/orders/types";

export const MODELS = {
  /** Tool loop: understands the request, searches, builds 2 options. */
  main: process.env.AGENT_MODEL_MAIN ?? "claude-sonnet-5-5",
  /** Cheap steps: intent routing, short rewrites. */
  cheap: process.env.AGENT_MODEL_CHEAP ?? "claude-haiku-5-5",
} as const;

/** "llm" only when a key is present and AGENT_MODE is not "rules". */
export function agentMode(): AgentMode {
  const forced = process.env.AGENT_MODE;
  if (forced === "rules") return "rules";
  return process.env.ANTHROPIC_API_KEY ? "llm" : "rules";
}
