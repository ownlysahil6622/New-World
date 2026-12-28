// The default Claude path (AGENT_MODE=claude): a cheap hybrid. Owner: Liang.
//
//   message --Haiku--> structured intent --code--> carts + quotes + cards --Haiku--> short reply
//                         | low confidence or complex
//                         +--Sonnet re-reads the message (logged)
//
// Models only read and write words. Carts, quotes, diet, allergens and every rupee come from
// the rules engine and the order service, so a model mistake cannot reach the customer.
import { PROMPT_SCOPE_RULES, PROMPT_VOICE_RULES } from "./prompt-rules.ts";
import type Anthropic from "@anthropic-ai/sdk";
import type { AgentReply } from "@newworld/orders/types";
import { allowedAmounts, moneyIsBacked, moneyMentions, rupees, formatEta, emptyUsage, type UsageTotals } from "./guard.ts";
import { INTENT_SCHEMA, INTENT_SYSTEM_PROMPT, describePrevious, escalationReason, intentToRequest, validateIntent, type Intent } from "./intent.ts";
import { costUsd, LlmFallback } from "./llm.ts";
import { groupCap, languageContext, mergeFollowUp, parseRequest, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { cardFacts, claimedSpice, SPICE_WORDS } from "./why.ts";
import { INGREDIENT_WORDS } from "./language/ingredients.ts";

const INGREDIENT_SET: ReadonlySet<string> = new Set(INGREDIENT_WORDS);
const SPICE_LEVEL_OF: Record<string, number> = { "no spice": 0, "spice-free": 0, mild: 1, medium: 2, "medium spice": 2, hot: 3, "very hot": 4 };

/**
 * Haiku's reading, checked against the free language layer's. The local reading wins on what must
 * never depend on a model: allergies (union), Jain and diet (tighter wins), exclusions ("no paneer"),
 * group parts, exact dishes, usual scaling, off-limits requests, and answers to our own question.
 */
export function mergeWithLocal(model: ParsedRequest, local: ParsedRequest, prev: ParsedRequest | undefined): ParsedRequest {
  if (local.offTopic) return local;
  if (prev?.clarify && !local.clarify) return local;
  // A head count alone is not content when we asked "what do they like?" (vague order for someone else).
  const modelHasContent = model.keywords.length || model.meal || (model.people && local.clarify !== "food") || model.budgetPaise || model.spice || model.diet || model.light;
  if (local.clarify && !modelHasContent && model.kind !== "usual" && model.kind !== "pick") return local;
  if (local.clarify === "people" && !model.people) return local;
  if (model.kind === "pick" || model.kind === "greeting") return model;
  const allergens = [...new Set([...model.allergens, ...local.allergens])];
  const out: ParsedRequest = { ...model, allergens };
  // Fill what the model left empty from the local reading (menu words, typos, follow-ups it missed).
  if (out.kind === "order" || (out.kind === "unknown" && local.kind === "order")) {
    out.kind = "order";
    if (!out.keywords.length && local.keywords.length) out.keywords = local.keywords;
    // Round 19 (0008 #9): an ingredient the customer said ("veg with paneer") always constrains the search,
    // whatever the model read. Only ingredient words from the customer's own words are added.
    const said = local.keywords.filter((k) => INGREDIENT_SET.has(k) && !out.keywords.includes(k) && !(out.excludeKeywords ?? []).includes(k));
    if (said.length) out.keywords = [...out.keywords, ...said];
    if (!out.people && local.people) out.people = local.people;
    if (!out.budgetPaise && local.budgetPaise) out.budgetPaise = local.budgetPaise;
    out.spice ??= local.spice;
    out.meal ??= local.meal;
    out.light ??= local.light;
  }
  if (local.jain) (out.jain = true), (out.diet = "veg");
  if (local.diet === "veg" || (local.diet === "egg" && !out.diet)) out.diet = out.diet === "veg" ? "veg" : local.diet;
  if (local.vegan) out.vegan = true;
  if (local.excludeKeywords?.length) {
    out.excludeKeywords = [...new Set([...(model.excludeKeywords ?? []), ...local.excludeKeywords])];
    out.keywords = out.keywords.filter((k) => !out.excludeKeywords!.some((x) => k.includes(x) || x.includes(k)));
  }
  if (local.parts?.length) {
    out.parts = local.parts;
    out.people = Math.max(out.people ?? 0, local.people ?? 0) || undefined;
    if (!local.jain) out.jain = undefined;
  }
  if (local.exact?.length) out.exact = local.exact;
  // Spice caps and named dish forms are hard: the tighter reading wins ("not too hot" never becomes "hot").
  if (local.spice?.source === "said" && (!out.spice || local.spice.max < out.spice.max)) out.spice = local.spice;
  if (local.dishForms?.length) out.dishForms = local.dishForms;
  if (out.kind === "usual" && (local.usualScale || (local.kind === "usual" && local.people))) {
    out.usualScale = local.usualScale;
    out.people = local.people ?? out.people;
  }
  // Round 20 review: the local reading's time limit, price floor and sort are hard (the model's intent has no
  // field for them). A floor the model misread as a ceiling ("more than 250" -> under 250) is dropped.
  if (local.minBudgetPaise) {
    out.minBudgetPaise ??= local.minBudgetPaise;
    if (!local.budgetPaise && out.budgetPaise && out.budgetPaise <= out.minBudgetPaise) out.budgetPaise = undefined;
  }
  if (local.maxEtaMin && (!out.maxEtaMin || local.maxEtaMin < out.maxEtaMin)) out.maxEtaMin = local.maxEtaMin;
  out.sortBy ??= local.sortBy;
  // Round 22: the kind, its variant and size, eggless and seed tags come from the customer's own words (the model's
  // intent has no field for them); they are hard filters, as named dish forms are.
  if (local.kindAsk && out.kind === "order") {
    out.kindAsk = local.kindAsk;
    if (local.meal === "dessert") (out.meal = "dessert"), (out.light = undefined);
  }
  if (local.eggless) out.eggless = true;
  if (local.needTags?.length) out.needTags = local.needTags;
  if (local.dessertLater) out.dessertLater = true;
  if (local.budgetPaise && local.budgetPaise === out.budgetPaise) out.budgetInWords = local.budgetInWords;
  else if (out.budgetPaise) out.budgetInWords = true; // the model's figure: never echo a number the customer did not type
  out.cheapest = out.cheapest || local.cheapest || undefined;
  out.fastest = out.fastest || local.fastest || undefined;
  if (local.meal === "breakfast" && !out.meal) out.meal = "breakfast";
  return out;
}

export const HYBRID_MODELS = {
  intent: process.env.AGENT_MODEL_INTENT ?? "claude-haiku-5-5",
  escalation: process.env.AGENT_MODEL_ESCALATION ?? "claude-sonnet-5-5",
  writer: process.env.AGENT_MODEL_WRITER ?? "claude-haiku-5-5",
} as const;

export const WRITER_SYSTEM_PROMPT = `You write the one short chat message that sits above food option cards in a WhatsApp-style ordering app in Bengaluru. Code has already chosen the cards and priced them; you only write the words.

Rules:
- One or two sentences, at most 220 characters. Warm, plain, honest. No markdown, no lists, no emojis.
- Match the customer's language: English stays English; Hindi or Hinglish gets simple Hinglish in Latin script.
- Mention each note you are given (for example, nothing found) in plain words. Code adds the allergy and diet line itself; you need not repeat it.
- If there are no cards, keep the draft's reason and its closest alternative, with the same rupee amount.
- Use only rupee amounts that appear in the cards or in the customer's message. Never invent prices, fees, discounts, offers or delivery times.
- Never say an order is placed or paid. The customer taps a card, then taps Pay with UPI.
- If there are no cards, say plainly that nothing fits and suggest one change.

${PROMPT_VOICE_RULES}

${PROMPT_SCOPE_RULES}

Return only the message text.`;

export interface ModelCall {
  purpose: "intent" | "intent_escalated" | "reply";
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  latencyMs: number;
}

export interface HybridResult {
  reply: AgentReply;
  parsed: ParsedRequest;
  intent: Intent;
  usage: UsageTotals;
  calls: ModelCall[];
  /** Set when Sonnet was asked to re-read the message, with the reason. */
  escalated?: string;
  /** "model" when Haiku's words were used, "rules" when the deterministic text was kept. */
  writer: "model" | "rules" | "skipped";
}

export interface HybridOptions {
  models?: Partial<typeof HYBRID_MODELS>;
  lastOrderCuisine?: string;
  /** A shown option the customer picked in words that the regex missed ("pehla wala"). */
  onPick?: (n: number) => AgentReply | undefined;
}

function track(calls: ModelCall[], usage: UsageTotals, purpose: ModelCall["purpose"], model: string, res: Anthropic.Message, ms: number) {
  const u = res.usage;
  const c: ModelCall = {
    purpose,
    model,
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    costUsd: costUsd(model, u),
    latencyMs: Math.round(ms),
  };
  calls.push(c);
  usage.calls++;
  usage.inputTokens += c.inputTokens;
  usage.outputTokens += c.outputTokens;
  usage.cacheReadTokens += c.cacheReadTokens;
  usage.cacheWriteTokens += c.cacheWriteTokens;
  usage.costUsd += c.costUsd;
}

function textOf(res: Anthropic.Message): string {
  return res.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

function intentUserMessage(ctx: PlanContext, text: string): string {
  const p = ctx.tools.customer.tasteProfile;
  const prev = ctx.tools.state.lastRequest as ParsedRequest | undefined;
  // Volatile content lives here, after the cached system prompt.
  return `<profile>usual spice ${p.spiceLevel} of 4; likes ${p.likes.join(", ") || "-"}</profile>\n<previous_request>${describePrevious(prev)}</previous_request>\n<message>${text}</message>`;
}

async function readIntent(client: Anthropic, model: string, ctx: PlanContext, text: string, calls: ModelCall[], usage: UsageTotals, purpose: ModelCall["purpose"]): Promise<Intent> {
  const t0 = performance.now();
  const res = await client.messages.create({
    model,
    max_tokens: 1024,
    system: [{ type: "text", text: INTENT_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: intentUserMessage(ctx, text) }],
    output_config: { effort: "low", format: { type: "json_schema", schema: INTENT_SCHEMA as unknown as Record<string, unknown> } },
  });
  track(calls, usage, purpose, model, res, performance.now() - t0);
  if (res.stop_reason === "refusal") throw new LlmFallback(`${model} refused the intent step`);
  if (res.stop_reason === "max_tokens") throw new LlmFallback(`${model} intent hit max_tokens`);
  let raw: unknown;
  try {
    raw = JSON.parse(textOf(res));
  } catch {
    throw new LlmFallback(`${model} intent was not JSON`);
  }
  const intent = validateIntent(raw);
  if (!intent) throw new LlmFallback(`${model} intent failed validation`);
  return intent;
}

function cardsBrief(reply: AgentReply): string {
  return (reply.options ?? [])
    .map((o, i) => `${i + 1}. ${o.restaurant.name}: ${o.dishes.map((d) => `${d.name} x${d.qty}`).join(" + ")}. ${rupees(o.bill.grandTotalPaise)} all in, ${formatEta(o)}.${o.isUsual ? " (their usual)" : ""}`)
    .join("\n");
}

function notesFor(ctx: PlanContext, parsed: ParsedRequest, reply: AgentReply): string[] {
  const notes: string[] = [];
  const s = ctx.tools.state;
  if (parsed.jain) notes.push("Jain dishes only.");
  else if (s.dietOverride === "veg" || ctx.tools.customer.tasteProfile.diet === "veg") notes.push("Veg only.");
  if (!reply.options?.length) notes.push("Nothing fits what they asked.");
  else if (reply.options.length > 2) notes.push(`${reply.options.length} options, ranked best first. Say how many fit and name option 1 as the best for them, with its total.`);
  const dietNote = reply.text.match(/^You're set to [^.;]+/)?.[0];
  if (dietNote) notes.push(`Say first: ${dietNote}.`);
  if (NO_USUAL.test(reply.text)) notes.push("Say first: they have no usual with us yet.");
  const widened = reply.text.match(/(no spice|mild|medium|hot|very hot)(?: to \w+)? spice, nothing (milder|hotter)/);
  if (widened) notes.push(`Say plainly: the cards are ${widened[1]} spice; nothing ${widened[2]} fit. Never call them anything else.`);
  return notes;
}

const NO_USUAL = /^You don't have a usual with us yet\./;
const BANNED_WORDS = /\b(?:paid|payment (?:done|successful)|order (?:is )?placed|discount|free (?:food|delivery)|% off|offer)\b/i;

/** Haiku's words, kept only if they pass the same money and honesty checks as the cards. */
async function writeReply(client: Anthropic, model: string, ctx: PlanContext, text: string, parsed: ParsedRequest, reply: AgentReply, calls: ModelCall[], usage: UsageTotals): Promise<string | undefined> {
  const user = `<customer_message>${text}</customer_message>\n<cards>\n${cardsBrief(reply) || "none"}\n</cards>\n<notes>${notesFor(ctx, parsed, reply).join(" ") || "none"}</notes>\n<draft>${reply.text}</draft>`;
  const t0 = performance.now();
  const res = await client.messages.create({
    model,
    max_tokens: 300,
    system: [{ type: "text", text: WRITER_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
    output_config: { effort: "low" },
  });
  track(calls, usage, "reply", model, res, performance.now() - t0);
  if (res.stop_reason !== "end_turn") return undefined;
  const words = textOf(res).replace(/\s+/g, " ");
  if (!words || words.length > 300 || /[*#`|]/.test(words) || BANNED_WORDS.test(words)) return undefined;
  if (!moneyIsBacked(words, allowedAmounts([...ctx.tools.state.quotes.values()], text))) return undefined;
  // Round 4: the words never contradict the cards' spice; the rules text is kept if they do.
  if (reply.options?.length) {
    const facts = reply.options.map((o) => cardFacts(ctx.tools, o));
    const hi = Math.max(...facts.map((f) => f.hottest));
    let bare = words;
    for (const o of reply.options) for (const d of o.dishes) bare = bare.split(d.name).join(" ");
    const lo = Math.min(...facts.map((f) => f.mildest));
    // "(nothing mild fits)" names what is NOT on the cards: it is not a claim about them, so it is checked apart.
    const absent = [...bare.matchAll(/nothing (no spice|spice-free|mild|medium(?: spice)?|hot|very hot) fits/gi)].map((m) => SPICE_LEVEL_OF[m[1]!.toLowerCase()]!);
    if (absent.some((l) => facts.some((f) => f.hottest === l))) return undefined;
    bare = bare.replace(/\(?nothing (?:no spice|spice-free|mild|medium(?: spice)?|hot|very hot) fits\)?/gi, " ");
    const claims = claimedSpice(bare);
    // A spice word below the mildest main on any card (e.g. "mild" over all-medium cards) is a wrong claim.
    if (claims.length && (Math.max(...claims) < hi || Math.min(...claims) > hi || Math.min(...claims) < lo)) return undefined;
    if (/nothing (?:milder|hotter)/.test(reply.text) && !bare.toLowerCase().includes(SPICE_WORDS[hi]!)) return undefined;
  }
  // Rule (b): with no cards, the closest alternative's price must survive the rewrite.
  if (!reply.options?.length) {
    const said = moneyMentions(words);
    if (!moneyMentions(reply.text).every((p) => said.includes(p))) return undefined;
  }
  // Round 12: "closed now, opens at 11:30" is code's fact. A rewrite that drops it, or says "couldn't find", is not kept.
  const opens = reply.text.match(/closed now\. The earliest opens at (\d{2}:\d{2})/);
  if (opens && (!/\bclosed\b/i.test(words) || !words.includes(opens[1]!) || /couldn'?t find|can'?t find|no .* near you/i.test(words))) return undefined;
  // A veg customer asked for chicken: that sentence is code's and must survive the rewrite.
  const dietNote = reply.text.match(/^You're set to [^.;]+/)?.[0];
  let said = dietNote && !/\bveg|eggetarian/i.test(words) ? `${dietNote}. ${words}` : words;
  // "the usual" with no past orders: code's sentence survives the rewrite, so the customer is never left guessing.
  const noUsual = reply.text.match(NO_USUAL)?.[0];
  if (noUsual && !/\busual\b|no (?:past|previous)|first order/i.test(said)) said = `${noUsual} ${said}`;
  // Rule (a): the allergy/diet line is code's, appended verbatim unless the words already carry it.
  if (reply.filtered && !said.includes(reply.filtered)) return `${said} ${reply.filtered}`;
  return said;
}

export async function hybridTurn(client: Anthropic, ctx: PlanContext, text: string, opts: HybridOptions = {}): Promise<HybridResult> {
  const models = { ...HYBRID_MODELS, ...opts.models };
  const calls: ModelCall[] = [];
  const usage = emptyUsage();

  let intent = await readIntent(client, models.intent, ctx, text, calls, usage, "intent");
  const escalated = escalationReason(intent);
  if (escalated) {
    try {
      intent = await readIntent(client, models.escalation, ctx, text, calls, usage, "intent_escalated");
    } catch {
      // Sonnet failed: Haiku's reading is still valid JSON, so use it.
    }
  }

  const previous = ctx.tools.state.lastRequest as ParsedRequest | undefined;
  const lang = ctx.lang ?? languageContext(ctx.tools, ctx.clock?.());
  const spice = ctx.tools.customer.tasteProfile.spiceLevel;
  const local = mergeFollowUp(previous, parseRequest(text, spice, lang), text);
  const parsed = groupCap(
    mergeWithLocal(
      intentToRequest(intent, { profileSpice: spice, previous, lastOrderCuisine: opts.lastOrderCuisine }),
      local,
      previous,
    ),
  );
  ctx = { ...ctx, lang };

  if (parsed.kind === "pick") {
    const picked = opts.onPick?.(parsed.pick ?? 1);
    if (picked) return { reply: picked, parsed, intent, usage, calls, escalated, writer: "skipped" };
  }

  const reply = replyForRequest(ctx, parsed);
  let writer: HybridResult["writer"] = "skipped";
  // Round 29 (Sahil, rule D): "…; the closest is X, ₹Y over. Want it?" is code's honest line about one card; a
  // rewrite could call it a fit, so it is never sent to the writer (and costs no model call).
  const closest = reply.options?.length === 1 && reply.closest === reply.options[0]!.optionId;
  if ((parsed.kind === "order" || parsed.kind === "usual") && !parsed.clarify && !parsed.offTopic && !closest) {
    writer = "rules";
    try {
      const words = await writeReply(client, models.writer, ctx, text, parsed, reply, calls, usage);
      if (words) {
        reply.text = words;
        writer = "model";
      }
    } catch {
      // The cards are already right; keep the deterministic words.
    }
  }
  return { reply, parsed, intent, usage, calls, escalated, writer };
}
