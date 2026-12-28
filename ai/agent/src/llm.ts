// Claude path: a manual tool loop on the Messages API. Owner: Liang.
// Code controls every step: tool calls go through GuardedTools, cards are hydrated
// from quotes, the loop is capped, and any failure falls back to rules for that turn.
import { PROMPT_SCOPE_RULES, PROMPT_VOICE_RULES } from "./prompt-rules.ts";
import Anthropic from "@anthropic-ai/sdk";
import type { AgentReply } from "@newworld/orders/types";
import type { GuardedTools, UsageTotals } from "./guard.ts";
import { allowedAmounts, moneyIsBacked } from "./guard.ts";
import { TOOL_DEFS, TERMINAL_TOOLS, executeTool } from "./tools.ts";

export const SYSTEM_PROMPT = `You are the ordering assistant for New World Foods (placeholder), a food delivery service in Bengaluru. You chat like a friend on WhatsApp: short, warm, honest.

Your job: turn what the customer feels like into two real options they can tap.

How to work:
- Search with search_menu (or get_usuals for "the usual" / "same as last time"). Use only dish ids that a tool returned.
- Build one cart per option with build_cart (it returns the quote with every fee and the grand total), then call show_options. Default to two options from two different restaurants. Show one only when only one thing fits.
- A meal must feed everyone: use the "serves" field and quantities (for two people, enough food for two). Add bread with curries.
- Budgets are for the grand total with every fee and tax. Check the quote's grandTotal against the budget; if it is over, try a cheaper cart. Never add up prices yourself.
- "The usual spice" means the profile's spice level. "Something light" means light, low-spice dishes.
- Respect allergies the customer mentions by passing excludeAllergens. Diet and profile allergies are enforced for you.
- If the customer picks an option in words ("the first one"), call place_order with that option's quoteId. That only shows a confirmation card; the customer taps to pay. You can never pay or confirm for them.
- If nothing fits, say so plainly and suggest one change (a higher budget, another cuisine). Do not invent dishes, prices, fees, discounts or delivery times.
- Keep text to one to three short sentences, one question at most. No markdown, no lists. Rupee amounts only as the quote shows them.
- Finish every turn with show_options, place_order, or a short text reply when you need to ask one question.

${PROMPT_VOICE_RULES}

${PROMPT_SCOPE_RULES}`;

export const PRICES_USD_PER_MTOK: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export function costUsd(model: string, u: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }): number {
  const p = PRICES_USD_PER_MTOK[model] ?? PRICES_USD_PER_MTOK["claude-sonnet-5-5"]!;
  return (
    (u.input_tokens * p.in + u.output_tokens * p.out + (u.cache_read_input_tokens ?? 0) * p.cacheRead + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite) /
    1_000_000
  );
}

export const MAX_MODEL_CALLS = 6;

export interface LlmTurnResult {
  reply: AgentReply;
  usage: UsageTotals;
}

export class LlmFallback extends Error {}

function profileBlock(tools: GuardedTools): string {
  const c = tools.customer;
  const p = c.tasteProfile;
  return `<customer>name: ${c.name.split(" ")[0]}; area: ${c.address.area}; diet: ${p.diet}; allergens: ${p.allergens.join(", ") || "none"}; usual spice: ${p.spiceLevel} of 4; likes: ${p.likes.join(", ") || "-"}; dislikes: ${p.dislikes.join(", ") || "-"}${p.usualBudgetPerPersonPaise ? `; usual spend per person: ₹${p.usualBudgetPerPersonPaise / 100}` : ""}</customer>`;
}

/** Puts a cache breakpoint on the last block without mutating stored history. */
function withRollingCache(messages: Anthropic.Beta.BetaMessageParam[]): Anthropic.Beta.BetaMessageParam[] {
  if (!messages.length) return messages;
  const out = messages.slice();
  const last = out[out.length - 1]!;
  if (last.role !== "user" || last.content === undefined) return out;
  const content: Anthropic.Beta.BetaContentBlockParam[] =
    typeof last.content === "string" ? [{ type: "text", text: last.content }] : [...(last.content as Anthropic.Beta.BetaContentBlockParam[])];
  const lb = content[content.length - 1];
  if (lb && (lb.type === "text" || lb.type === "tool_result")) {
    content[content.length - 1] = { ...lb, cache_control: { type: "ephemeral" } };
  }
  out[out.length - 1] = { role: "user", content };
  return out;
}

export async function llmTurn(client: Anthropic, model: string, tools: GuardedTools, userText: string): Promise<LlmTurnResult> {
  const state = tools.state;
  const history = state.llmMessages as Anthropic.Beta.BetaMessageParam[];
  const usage: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };
  const userContent: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (!history.length) userContent.push({ type: "text", text: profileBlock(tools) });
  userContent.push({ type: "text", text: userText });
  const working: Anthropic.Beta.BetaMessageParam[] = [...history, { role: "user", content: userContent }];

  for (let i = 0; i < MAX_MODEL_CALLS; i++) {
    const res = await client.beta.messages.create({
      model,
      max_tokens: 4096,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      tools: TOOL_DEFS,
      tool_choice: { type: "auto" },
      messages: withRollingCache(working),
    });
    usage.calls++;
    usage.inputTokens += res.usage.input_tokens;
    usage.outputTokens += res.usage.output_tokens;
    usage.cacheReadTokens += res.usage.cache_read_input_tokens ?? 0;
    usage.cacheWriteTokens += res.usage.cache_creation_input_tokens ?? 0;
    usage.costUsd += costUsd(model, res.usage);

    if (res.stop_reason === "refusal") {
      state.llmMessages = [...history, { role: "user", content: userContent }, { role: "assistant", content: [{ type: "text", text: "(declined)" }] }];
      return { reply: { text: "Sorry, I can't help with that one. I can help you order food though.", suggestions: ["The usual", "Something light"] }, usage };
    }
    if (res.stop_reason === "max_tokens" || res.stop_reason === "pause_turn") throw new LlmFallback(`stop_reason ${res.stop_reason}`);

    working.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");

    if (res.stop_reason !== "tool_use" || !calls.length) {
      const text = res.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join(" ")
        .trim();
      const allowed = allowedAmounts([...state.quotes.values()], userText);
      if (!text || !moneyIsBacked(text, allowed)) throw new LlmFallback("empty or unbacked text");
      state.llmMessages = working;
      return { reply: { text }, usage };
    }

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    let final: AgentReply | undefined;
    for (const call of calls) {
      if (final && TERMINAL_TOOLS.has(call.name)) {
        results.push({ type: "tool_result", tool_use_id: call.id, content: "Ignored: turn already ended.", is_error: true });
        continue;
      }
      const out = executeTool(tools, call.name, call.input as Record<string, unknown>, userText);
      results.push({ type: "tool_result", tool_use_id: call.id, content: out.content, ...(out.kind === "result" && out.isError ? { is_error: true } : {}) });
      if (out.kind === "options") final = { text: out.text, options: out.options, suggestions: out.suggestions };
      if (out.kind === "confirmation") final = { text: "Here's your order. Check it and tap Pay with UPI when you're ready.", confirmation: out.confirmation };
    }
    working.push({ role: "user", content: results });
    if (final) {
      state.llmMessages = working;
      return { reply: final, usage };
    }
  }
  throw new LlmFallback(`no answer in ${MAX_MODEL_CALLS} calls`);
}
