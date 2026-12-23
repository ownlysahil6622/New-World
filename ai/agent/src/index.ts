// @newworld/agent - the ordering agent. Owner: Liang.
// One entry point for the chat route: createAgent(orders).handleTurn(input).
// See docs/decisions/0002-prototype-stack-and-contract.md ("The agent").
import Anthropic from "@anthropic-ai/sdk";
import type { Agent, AgentMode, AgentReply, AgentTurnInput, ChatResponse, OrdersService } from "@newworld/orders/types";
import { GuardedTools, newConversation, rupees, formatEta, type ConversationState, type UsageTotals } from "./guard.ts";
import { rulesReply, DEFAULT_SUGGESTIONS, parseRequest } from "./rules.ts";
import { llmTurn } from "./llm.ts";

export const MODELS = {
  /** Tool loop: understands the request, searches, builds 2 options. */
  main: process.env.AGENT_MODEL_MAIN ?? "claude-sonnet-5-5",
  /** Cheap steps. Not used yet: rules handle routing and taps for free (see README). */
  cheap: process.env.AGENT_MODEL_CHEAP ?? "claude-haiku-5-5",
} as const;

/** "llm" only when a key is present and AGENT_MODE is not "rules". */
export function agentMode(): AgentMode {
  const forced = process.env.AGENT_MODE;
  if (forced === "rules") return "rules";
  return process.env.ANTHROPIC_API_KEY ? "llm" : "rules";
}

export const USD_TO_INR = Number(process.env.AGENT_USD_INR ?? 88);

export interface TurnLog {
  conversationId: string;
  customerId: string;
  input: AgentTurnInput["input"]["type"];
  mode: AgentMode;
  /** True when Claude was asked but rules answered (error, refusal fallback, loop cap). */
  fellBack: boolean;
  fallbackReason?: string;
  latencyMs: number;
  usage: UsageTotals;
  costInr: number;
  options: number;
  confirmation: boolean;
}

export interface CreateAgentOptions {
  /** Force a mode. Default: agentMode() from env. */
  mode?: AgentMode;
  /** Inject a client (tests). Default: new Anthropic() reading ANTHROPIC_API_KEY. */
  client?: Anthropic;
  model?: string;
  /** Called once per turn with latency and cost. Default: one JSON line to console.info in llm mode. */
  onTurn?: (log: TurnLog) => void;
  /** Max conversations kept in memory. */
  maxConversations?: number;
}

export class AgentError extends Error {
  code: "not_found" | "bad_request";
  constructor(code: "not_found" | "bad_request", message: string) {
    super(message);
    this.code = code;
  }
}

export interface OrderingAgent extends Agent {
  /** For tests and evals. */
  conversation(id: string): ConversationState | undefined;
}

export function createAgent(orders: OrdersService, opts: CreateAgentOptions = {}): OrderingAgent {
  const mode: AgentMode = opts.mode ?? agentMode();
  const model = opts.model ?? MODELS.main;
  let client: Anthropic | undefined = opts.client;
  const conversations = new Map<string, ConversationState>();
  const maxConversations = opts.maxConversations ?? 2000;
  const onTurn =
    opts.onTurn ??
    ((log: TurnLog) => {
      if (log.mode === "llm" || log.fellBack) console.info("[agent]", JSON.stringify(log));
    });

  function getState(customerId: string, conversationId?: string): ConversationState {
    const existing = conversationId ? conversations.get(conversationId) : undefined;
    if (existing && existing.customerId === customerId) return existing;
    const s = newConversation(customerId, existing ? undefined : conversationId);
    conversations.set(s.id, s);
    if (conversations.size > maxConversations) {
      const oldest = conversations.keys().next().value;
      if (oldest) conversations.delete(oldest);
    }
    return s;
  }

  function packagingPaise(rid: string): number {
    return orders.getRestaurant(rid)?.restaurant.packagingFeePaise ?? 0;
  }

  function confirmationReply(tools: GuardedTools, quoteId: string, lead: string): AgentReply {
    const confirmation = tools.placeOrder(quoteId);
    return {
      text: `${lead} ${rupees(confirmation.bill.grandTotalPaise)} all in, arriving in ${formatEta(confirmation)}. Tap Pay with UPI to confirm. Nothing is charged until you do.`,
      confirmation,
    };
  }

  function noteTap(state: ConversationState, what: string) {
    if (!state.llmMessages.length) return;
    (state.llmMessages as Array<{ role: string; content: string }>).push(
      { role: "user", content: `[Customer tapped: ${what}]` },
      { role: "assistant", content: "[Confirmation card shown. Waiting for the customer's tap to pay.]" },
    );
  }

  async function handleTurn(input: AgentTurnInput): Promise<ChatResponse> {
    const started = performance.now();
    const customer = orders.getCustomer(input.customerId);
    if (!customer) throw new AgentError("not_found", `customer ${input.customerId}`);
    const state = getState(customer.id, input.conversationId);
    const tools = new GuardedTools(orders, customer, state);
    let usage: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };
    let turnMode: AgentMode = "rules";
    let fellBack = false;
    let fallbackReason: string | undefined;
    let reply: AgentReply;

    const inp = input.input;
    if (inp.type === "choose_option") {
      // Taps never touch the model.
      const opt = state.options.get(inp.optionId);
      if (!opt) {
        reply = { text: "That option has expired. Tell me what you'd like and I'll find fresh ones.", suggestions: DEFAULT_SUGGESTIONS };
      } else {
        try {
          reply = confirmationReply(tools, opt.quoteId, "Good choice.");
          noteTap(state, `option ${inp.optionId}`);
        } catch (e) {
          reply = { text: `Sorry, I couldn't get that ready (${(e as Error).message}). Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
        }
      }
    } else if (inp.type === "reorder_usual") {
      const u = tools.getUsuals().find((x) => x.id === inp.usualId);
      if (!u) {
        reply = { text: "I couldn't find that usual any more. Tell me what you'd like instead.", suggestions: DEFAULT_SUGGESTIONS };
      } else {
        try {
          const cart = tools.buildCart(u.restaurantId, u.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })));
          const q = tools.quote(cart.id);
          reply = confirmationReply(tools, q.id, `Your usual from ${u.restaurantName}.`);
          noteTap(state, `reorder usual ${u.id}`);
        } catch (e) {
          reply = { text: `Sorry, your usual isn't available right now (${(e as Error).message}).`, suggestions: DEFAULT_SUGGESTIONS };
        }
      }
    } else if (inp.type === "text") {
      const text = inp.text.slice(0, 1000);
      // "1" / "the first one" picks a shown option in code in both modes.
      const parsed = parseRequest(text, customer.tasteProfile.spiceLevel);
      const pickId = parsed.kind === "pick" ? state.lastOptionIds[(parsed.pick ?? 1) - 1] : undefined;
      const pick = pickId ? state.options.get(pickId) : undefined;
      if (pick) {
        reply = confirmationReply(tools, pick.quoteId, "Done.");
        noteTap(state, `option ${pickId} (in words)`);
      } else if (mode === "llm") {
        try {
          client ??= new Anthropic();
          const r = await llmTurn(client, model, tools, text);
          reply = r.reply;
          usage = r.usage;
          turnMode = "llm";
          if (reply.options) state.lastOptionIds = reply.options.map((o) => o.optionId);
        } catch (e) {
          fellBack = true;
          fallbackReason = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
          reply = rulesReply({ tools, packagingPaise }, text);
        }
      } else {
        reply = rulesReply({ tools, packagingPaise }, text);
      }
    } else {
      throw new AgentError("bad_request", "unknown input type");
    }

    state.usage.calls += usage.calls;
    state.usage.inputTokens += usage.inputTokens;
    state.usage.outputTokens += usage.outputTokens;
    state.usage.cacheReadTokens += usage.cacheReadTokens;
    state.usage.cacheWriteTokens += usage.cacheWriteTokens;
    state.usage.costUsd += usage.costUsd;

    onTurn({
      conversationId: state.id,
      customerId: customer.id,
      input: inp.type,
      mode: turnMode,
      fellBack,
      fallbackReason,
      latencyMs: Math.round(performance.now() - started),
      usage,
      costInr: usage.costUsd * USD_TO_INR,
      options: reply.options?.length ?? 0,
      confirmation: !!reply.confirmation,
    });
    return { conversationId: state.id, reply, mode: turnMode };
  }

  return {
    mode,
    handleTurn,
    conversation: (id) => conversations.get(id),
  };
}

export { parseRequest } from "./rules.ts";
export type { ParsedRequest } from "./rules.ts";
export { SYSTEM_PROMPT } from "./llm.ts";
export { TOOL_DEFS } from "./tools.ts";
