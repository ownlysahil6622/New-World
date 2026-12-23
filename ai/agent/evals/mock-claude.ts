// A stand-in for the Anthropic client. Owner: Liang.
// Tests and `npm run eval -- --mode claude --mock` use it so the Claude path can be
// exercised with no key and no paid calls. It is NOT a quality measurement: the mock's
// "intent" comes from the rules parser, so accuracy numbers with --mock match rules mode.
import type Anthropic from "@anthropic-ai/sdk";
import { parseRequest } from "../src/rules.ts";
import type { Intent } from "../src/intent.ts";

export interface MockRequest {
  model: string;
  system?: Array<{ type: string; text: string; cache_control?: unknown }>;
  messages: Array<{ role: string; content: unknown }>;
  output_config?: { effort?: string; format?: { type: string; schema: unknown } };
  max_tokens: number;
}

export type MockAnswer = { text: string; stop_reason?: string; usage?: Partial<Anthropic.Usage> };
export type MockHandler = (req: MockRequest, n: number) => MockAnswer;

/** Rough token count for mock usage numbers (about 3.6 chars per token). */
export const approxTokens = (s: string) => Math.ceil(s.length / 3.6);

export function mockClaude(handler: MockHandler) {
  const requests: MockRequest[] = [];
  const cached = new Set<string>();
  const client = {
    messages: {
      create: async (req: MockRequest) => {
        requests.push(req);
        const a = handler(req, requests.length - 1);
        const sys = (req.system ?? []).map((b) => b.text).join("");
        const user = JSON.stringify(req.messages);
        // Simulate prompt caching: the first call with a system prompt writes it, later calls read it.
        const sysKey = `${req.model}:${sys}`;
        const hit = cached.has(sysKey);
        cached.add(sysKey);
        const sysTokens = approxTokens(sys);
        return {
          id: `msg_mock_${requests.length}`,
          type: "message",
          role: "assistant",
          model: req.model,
          content: [{ type: "text", text: a.text }],
          stop_reason: a.stop_reason ?? "end_turn",
          stop_sequence: null,
          usage: {
            input_tokens: approxTokens(user),
            output_tokens: approxTokens(a.text),
            cache_read_input_tokens: hit ? sysTokens : 0,
            cache_creation_input_tokens: hit ? 0 : sysTokens,
            ...a.usage,
          },
        };
      },
    },
  };
  return { client: client as unknown as Anthropic, requests };
}

/** The customer's message out of an intent request. */
export function messageOf(req: MockRequest): string {
  const c = req.messages[0]?.content;
  const s = typeof c === "string" ? c : JSON.stringify(c);
  return s.match(/<message>([\s\S]*)<\/message>/)?.[1] ?? s;
}

/** An intent built from the rules parser: a deterministic, free stand-in for Haiku. */
export function intentFromRules(text: string, over: Partial<Intent> = {}): Intent {
  const p = parseRequest(text, 2);
  const spice = p.spice
    ? p.spice.source === "usual"
      ? "usual"
      : (["none", "mild", "medium", "hot", "very_hot"] as const)[p.spice.target]!
    : null;
  return {
    kind: p.kind === "unknown" ? "off_topic" : p.kind,
    pick: p.pick ?? null,
    people: p.people ?? null,
    budgetRupees: p.budgetPaise ? p.budgetPaise / 100 : null,
    spice,
    diet: p.jain ? "veg" : p.diet === "veg" || p.diet === "egg" ? p.diet : null,
    jain: !!p.jain,
    light: !!p.light,
    meal: p.meal ?? null,
    keywords: p.keywords,
    allergens: p.allergens,
    followUp: /less spicy|cheaper|something else|actually|instead|no dairy|veg only/i.test(text),
    refinement: /cheaper/i.test(text) ? "cheaper" : /less spicy|milder/i.test(text) ? "less_spicy" : /something else|different/i.test(text) ? "different" : null,
    fastest: /jaldi|quick|fast|asap/i.test(text),
    cheapest: /cheapest/i.test(text),
    likeLastOrder: false,
    confidence: 0.9,
    complex: false,
    ...over,
  };
}

/** Default handler: rules-parser intents, and a short honest reply that repeats no numbers. */
export const rulesLikeHandler: MockHandler = (req) => {
  if (req.output_config?.format) return { text: JSON.stringify(intentFromRules(messageOf(req))) };
  const user = JSON.stringify(req.messages);
  return { text: /<cards>\\nnone/.test(user) ? "Sorry, nothing fits that right now. Want me to loosen something?" : "Here are two good fits, every fee included. Tap one to order." };
};
