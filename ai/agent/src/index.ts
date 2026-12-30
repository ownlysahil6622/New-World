// @newworld/agent - the ordering agent. Owner: Liang.
// One entry point for the chat route: createAgent(orders).handleTurn(input).
// See docs/decisions/0002-prototype-stack-and-contract.md ("The agent").
import { variantTurn } from "./r28.ts";
import { spokenOf as spoken29 } from "./common23.ts";
import { nameMisses29, post29, say29, showAgain, turn29, foodIn, type Pre29 } from "./r29.ts";
import { maskPhones } from "./phone.ts";
import Anthropic from "@anthropic-ai/sdk";
import type { Agent, AgentMode, AgentReply, AgentTurnInput, ChatInput, ChatResponse, FirstPlate, GroupCardInfo, OptionCard, OrdersService, ReadyReorder } from "@newworld/orders/types";
import { followUp30, kindsReply, noteNamed, post30, vagueMeal, which30, type Pre30 } from "./r30.ts";
import { post31, pre31, s31, type Pre31 } from "./r31talk.ts";
import { post32, pre32, s32, whatElse } from "./r32.ts";
import { base30, basePicks, billBreaks, changeOffer, noteBase, noWords as noWordsOf, sayNo, type BaseNote } from "./r30base.ts";
import { ALL_IN_WORDS, FOOD_PRICE_WORDS, GuardedTools, allergiesConfirmed, isSafe, newConversation, rupees, formatEta, tidyStops, type ConversationState, type UsageTotals } from "./guard.ts";
import type { TasteEditSignal } from "@newworld/orders/types";
import { blockedNameLine, exactOverLine, namedSpiceLine, capToBudget, replyForRequest, rulesReply, DEFAULT_SUGGESTIONS, parseRequest, mergeFollowUp, headlineFor, languageContext, type ParsedRequest } from "./rules.ts";
import { INJECTION_LINES, META_LINE, REFUSAL_LINES, SMALLTALK_LINES, creativeLines, isInjection, rotate, scope } from "./scope.ts";
import { foodChips, foodIntent, serviceIntent, isSafetyAsk, safetyReply, smallIntent, toneList, type Small } from "./converse.ts";
import type { FuzzyMatcher } from "./language/fuzzy.ts";
import { llmTurn } from "./llm.ts";
import { hybridTurn, HYBRID_MODELS, type ModelCall } from "./hybrid.ts";
import { proactiveNudge, type Nudge } from "./nudge.ts";
import { editReply } from "./edit.ts";
import { annotateWhy } from "./why.ts";
import { annotateTrust, refreshReasons } from "./trust.ts";
import { readyReorder } from "./ready.ts";
import { GROUP_MAX, GROUP_MIN, assignCard, buildGroup, groupDiners, groupWarningLine, hasDietNeed } from "./group.ts";
import { isOrderIt, questionReply, similarReply, defaultQty } from "./answer.ts";
import { dismissReply, recordShown, undoReply } from "./dismiss.ts";
import { anchorOf, focusAnswered, focusOption, isStartFresh, namedQuestionFocus, threadFirst, reviveThread, startFresh, syncThread, threadChips, threadFallback, threadFocusFor, threadReply, type Thread } from "./thread.ts";
import { pageIds, trackPage, talk } from "./page.ts";
import { DISH_FORMS } from "./language/lexicon.ts";
import { adv, advisorChips, countOf, greetingReply, heroSwap, heroUndo, isColdStart, isShowTwo, moodAsk, onePickKind, onePickReply, reasonsOnBatch, reasonsOnly, rejectLine, rejectNamed, shapeList, showTwoReply, stripGreeting, whyNamedReply, whyThisReply, type CountAsk } from "./advisor.ts";
import { cuisineCase, mainOf, namesDish, rejectAsk, rejectRest, searchAsk, whyAsk } from "./convo.ts";
import { getThread, targetCard } from "./thread.ts";
import { PIN_LINES, currentCard, detailsText, explainAsk, explainText, namedCard, onionRest, orderAsk, orderTarget, payIntent, pinSaid, refusesCurrent, screenCards, unsafeLine, voice, wantsOnion, detailsAsk } from "./voice.ts";
import { cardKey } from "./dismiss.ts";
import { COMPLAINT_RE, INSIST_RE, dishKey } from "./answer.ts";
import { noteOffer, r20, turn20, type Turn20 } from "./r20.ts";
import { askedForAvoided, r22, rejectedIdsFor, sizeLine, turn22, type Turn22 } from "./r22.ts";
import { after23a, billName, isAddEdit, turn23a, type Turn23a } from "./r23a.ts";
import { finish23b, plainError, turn23b, type Turn23 } from "./r23b.ts";
import { goAhead, isBareYes, isUnfinished, likesPick, words20 } from "./ask20.ts";
import { parseAsk, saidConstraint } from "./ask.ts";
import { finishAsk, obeyAsk } from "./obey.ts";
import { emptyWishes, mergeTurn, wishesOf, type WishOp, type Wishes } from "./wishes.ts";
import { browseClear36, declines36, dishOf36, plainFind36, readIntent36, requestOf36, syncDish36, turn36, type Intent36, type Pre36 } from "./r36.ts";
import { langOf } from "./r31talk.ts";
import { allergyNote36, split34 } from "./r34voice.ts";

/** Round 36: the intents r36.ts answers itself (everything else goes to the older layers, as before). */
const FILTER_KEYS36 = ["budget", "minRating", "maxMinutes", "diet", "vegan", "jain"] as const;
const OWN36 = new Set<Intent36>(["find", "filter", "correct", "more", "switch", "keep", "drop", "browse", "unclear"]);
import { gate as wishGate, moreAsk, type GateOptions } from "./wishgate.ts";
import { final31, money31 } from "./r31money.ts";
import { buyWords, clean20 as clean34, moreLike, s33 } from "./r33.ts";
import { addAsk, otherAddress } from "./r32.ts";
import { spokenOf as spokenOf34 } from "./common23.ts";
import type { ConfirmationCard as Conf35 } from "@newworld/orders/types";
import { screenCards as screen33 } from "./r33.ts";
import { buyQty35, platesQty35, OTHER35, readQty35, SAME35, wishQty35 } from "./qty35.ts";
import { clearTurn35, countAsk35, fixHearing35, heardOf, trailsOff35, unclearReply35 } from "./r35voice.ts";
import { understand34, voice34 } from "./r34voice.ts";
import { readAllergies } from "./wishes.ts";
import { isNotNow as isNotNow34, isThinking as isThinking34 } from "./r31talk.ts";
import { mergeRead, modelQuestion, bar as readerBar, type AskModel, type ModelRead } from "./model/index.ts";
// Round 26: for the app (Guillermo): load the on-phone reader from the site when chat opens, then pass it as askModel.
export { loadAskModelFromUrl, type AskModel } from "./model/index.ts";
import { closeReply, offerLine, endTurn, headCountEdit, isAffirm, orderNamed, variantAsk, orderRef, vetoPick, vetoYes, placeRef, moreChip, pastLine, pastMention, payNextLine, recoverReply, s24, sameButN, saysPayToo, variantSwap, yesCard } from "./state.ts";
import { ALLERGY_QUESTION, TWEAKS, hasOrdered, availableTweaks, firstPicksReply, firstPlate, tookFromRequest, tookReply, tweakReply } from "./first.ts";

/** Round 13: a question about a named card ("is the mutton one spicy?"), not a pick ("the mutton one"). */
function isQuestionish(text: string): boolean {
  return /\?/.test(text) || /^(?:is|does|has|how|what|which|kitna|kitni|kya|isme|iska)\b/i.test(text.trim()) || /\b(?:hai|kya)\s*$/i.test(text.trim());
}

export const MODELS = {
  /** Legacy tool loop (AGENT_MODE=llm): Sonnet searches, builds carts and shows options itself. */
  main: process.env.AGENT_MODEL_MAIN ?? "claude-sonnet-5-5",
  /** Hybrid (AGENT_MODE=claude, the default with a key): see hybrid.ts. */
  ...HYBRID_MODELS,
} as const;

/**
 * Which engine answers text messages.
 * - "claude": Haiku intent -> rules engine carts and quotes -> Haiku reply; Sonnet on escalation. Default with a key.
 * - "llm": the older Sonnet tool loop (kept for comparison; about 20x the cost).
 * - "rules": deterministic, free, offline. Default without a key.
 */
export type AgentSetting = "claude" | "llm" | "rules";

export function agentSetting(): AgentSetting {
  const forced = (process.env.AGENT_MODE ?? "").trim().toLowerCase();
  if (forced === "rules") return "rules";
  if (!process.env.ANTHROPIC_API_KEY) return "rules";
  return forced === "llm" ? "llm" : "claude";
}

/** The contract's coarse mode: "llm" whenever a Claude engine is on. */
export function agentMode(): AgentMode {
  return agentSetting() === "rules" ? "rules" : "llm";
}

export const USD_TO_INR = Number(process.env.AGENT_USD_INR ?? 88);

export interface TurnLog {
  conversationId: string;
  customerId: string;
  input: AgentTurnInput["input"]["type"];
  mode: AgentMode;
  /** Which engine answered: "claude" (hybrid), "llm" (tool loop) or "rules". */
  engine: AgentSetting;
  /** Hybrid only: why Sonnet re-read the message (low confidence, complex). */
  escalated?: string;
  /** Hybrid only: one entry per model call, with tokens, ₹ cost and latency. */
  calls?: Array<ModelCall & { costInr: number }>;
  /** Hybrid only: whether Haiku's words were kept for the reply. */
  writer?: "model" | "rules" | "skipped";
  /** Taste signal sent to the order service this turn, if any. */
  tasteSignal?: TasteEditSignal["type"];
  /** Round 15: the food-world gate's verdict for a text turn, and its cost in ms. */
  scope?: "food" | "mixed" | "off" | "injection";
  gateMs?: number;
  /** True when Claude was asked but rules answered (error, refusal fallback, loop cap). */
  fellBack: boolean;
  fallbackReason?: string;
  /** Round 26: what the on-phone reader did this turn (absent when it was not asked). */
  reader?: { ms?: number; status: "ok" | "slow" | "error" | "off"; intent?: string; added?: string[]; yes?: boolean; pick?: number; held?: string };
  latencyMs: number;
  usage: UsageTotals;
  costInr: number;
  /** Round 36 (decision 0032 #10): the words as read and as heard, and the intent read from them. On device only. */
  text?: string;
  rawText?: string;
  intent?: string;
  options: number;
  confirmation: boolean;
}

export interface CreateAgentOptions {
  /** Force an engine. Default: agentSetting() from env. */
  mode?: AgentSetting;
  /** Inject a client (tests). Default: new Anthropic() reading ANTHROPIC_API_KEY. */
  client?: Anthropic;
  model?: string;
  /** Called once per turn with latency and cost. Default: one JSON line to console.info in llm mode. */
  onTurn?: (log: TurnLog) => void;
  /** Max conversations kept in memory. */
  maxConversations?: number;
  /** Round 9: the clock for the meal slot of "Something else" (first_picks). Default: the real time. */
  now?: () => Date;
  /**
   * Round 26 (decision 0021): the on-phone reader, once loaded (undefined until then, or when it failed to load).
   * It only feeds understanding; rules answer every turn without it.
   */
  askModel?: () => AskModel | undefined;
  /** Review (Carmack): the reader's time budget per turn (default 150 ms). Evals set it high so scores do not depend on machine load. */
  readerBudgetMs?: number;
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
  /** Engine in use for text messages. */
  setting: AgentSetting;
  /** At most one suggestion when the chat opens, or null. Deterministic, no model call. */
  nudge(customerId: string, now?: Date): Nudge | null;
  /**
   * Round 8: the order home opens on, or null (no clear pattern: home stays as it is). Fresh quote,
   * diet/allergens re-checked. When it is not null it replaces the nudge. Deterministic, no model call.
   */
  ready(customerId: string, now?: Date): ReadyReorder | null;
  /**
   * Round 9: the first plate for a brand-new customer, or null (unknown or unconfirmed customer, any
   * history, late night, nothing open). The route calls it only when ready() is null: ready wins.
   */
  firstPlate(customerId: string, now?: Date): FirstPlate | null;
  /** Round 9: ready, and the first plate only when ready is null. One call, one precedence rule. */
  home(customerId: string, now?: Date): { ready: ReadyReorder | null; first: FirstPlate | null };
  /** Live conversation map, for the browser-only build to persist. Do not mutate. */
  exportConversations(): ConversationState[];
  /** Replaces all conversations (browser-only build, after a reload). */
  importConversations(list: ConversationState[]): void;
}

/** Round 26: the reader's read within `ms`, else "slow"; a throw or a malformed read is "error". Never throws. */
async function readerWithin(m: AskModel, text: string, ask: Parameters<AskModel["read"]>[1], screen: Parameters<AskModel["read"]>[2], ms = 150): Promise<ModelRead | "slow" | "error"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const slow = new Promise<"slow">((res) => {
      timer = setTimeout(() => res("slow"), ms);
    });
    const r = await Promise.race([m.read(text, ask, screen), slow]);
    if (r === "slow") return r;
    // Review (Carmack): one-thread WASM runs on the caller's thread, so the timer above cannot fire while it
    // computes (the browser's main thread). The reader's own clock is the real check: over budget is slow.
    if (typeof r?.ms === "number" && r.ms > ms) return "slow";
    if (!r || typeof r.intent !== "string" || !Number.isFinite(r.intentP) || !Array.isArray(r.spans) || !r.flags) return "error";
    return r;
  } catch {
    return "error";
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createAgent(orders: OrdersService, opts: CreateAgentOptions = {}): OrderingAgent {
  const setting: AgentSetting = opts.mode ?? agentSetting();
  const mode: AgentMode = setting === "rules" ? "rules" : "llm";
  const model = opts.model ?? MODELS.main;
  let client: Anthropic | undefined = opts.client;
  const conversations = new Map<string, ConversationState>();
  const maxConversations = opts.maxConversations ?? 2000;
  const now = opts.now ?? (() => new Date());
  const onTurn =
    opts.onTurn ??
    ((log: TurnLog) => {
      if (log.escalated) console.info("[agent] escalated to", MODELS.escalation, log.escalated);
      // Round 36: the customer's words (text, rawText) stay on the device; a server print carries the intent only.
      if (log.mode === "llm" || log.fellBack) console.info("[agent]", JSON.stringify({ ...log, text: undefined, rawText: undefined }));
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

  // Round 15 review: estimates only (every ₹ shown comes from a quote). Kept for a minute, because the
  // service clones a kitchen's whole menu on every getRestaurant and the planner asks per candidate.
  const kitchenFacts = new Map<string, { at: number; pack: number; prep: number | undefined }>();
  function facts(rid: string) {
    const t = Date.now();
    let f = kitchenFacts.get(rid);
    if (!f || t - f.at > 60_000) {
      const r = orders.getRestaurant(rid)?.restaurant;
      f = { at: t, pack: r?.packagingFeePaise ?? 0, prep: r?.prepTimeMinutes };
      kitchenFacts.set(rid, f);
    }
    return f;
  }

  function packagingPaise(rid: string): number {
    return facts(rid).pack;
  }

  function prepMinutes(rid: string): number | undefined {
    return facts(rid).prep;
  }

  function confirmationReply(tools: GuardedTools, quoteId: string, lead: string, group?: GroupCardInfo): AgentReply {
    let confirmation = tools.placeOrder(quoteId);
    // Round 8: a group card's "who each dish is for" goes with it to the bill, re-checked by the gate on the live quote.
    if (group) {
      const q = tools.liveQuote(quoteId);
      const checked = buildGroup(tools, group.assignments, group.diners, group.size, q);
      if (!checked) throw new Error("the group's dishes no longer pass their checks");
      confirmation = { ...confirmation, group: checked };
    }
    const total = confirmation.bill.grandTotalPaise;
    // Fully covered by wallet credit: the button says "Place order", there is no UPI step (review r4).
    const text =
      total === 0
        ? `${lead} Your credit covers it all, arriving in ${formatEta(confirmation)}. Tap Place order to confirm. Nothing is used until you do.`
        : `${lead} ${rupees(total)} all in, arriving in ${formatEta(confirmation)}. Tap Pay with UPI to confirm. Nothing is charged until you do.`;
    return { text, confirmation };
  }

  function noteTap(state: ConversationState, what: string) {
    if (!state.llmMessages.length) return;
    (state.llmMessages as Array<{ role: string; content: string }>).push(
      { role: "user", content: `[Customer tapped: ${what}]` },
      { role: "assistant", content: "[Confirmation card shown. Waiting for the customer's tap to pay.]" },
    );
  }

  /** Round 11: order one dish after an answer. assertSafe first (G6: a blocked dish is bad_request), then the bill. */
  function orderDish(tools: GuardedTools, dishId: string, qty?: number): AgentReply {
    const d = typeof dishId === "string" ? tools.dish(dishId) : undefined;
    if (!d) throw new AgentError("bad_request", "unknown dish");
    try {
      tools.allowDish(d);
    } catch (e) {
      throw new AgentError("bad_request", `That dish doesn't fit your diet or allergies: ${plainError(e)}.`);
    }
    if (!d.available) return { text: `${d.name} is sold out right now. Want something like it?`, suggestions: DEFAULT_SUGGESTIONS };
    const n = Number.isInteger(qty) && qty! >= 1 && qty! <= 20 ? qty! : (tools.state.lastClose?.dishId === d.id ? tools.state.lastClose.qty : defaultQty(tools, d));
    try {
      // Round 13: after a confidence close, the bill opens on the very quote the close showed (same ₹, same time).
      const lc = tools.state.lastClose;
      let q: ReturnType<GuardedTools["quote"]> | undefined;
      if (lc && lc.dishId === d.id && lc.qty === n) {
        try {
          q = tools.liveQuote(lc.quoteId);
        } catch {
          q = undefined;
        }
      }
      q ??= tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty: n }]).id);
      const r = confirmationReply(tools, q.id, "Good choice.");
      noteTap(tools.state, `order dish ${d.id}`);
      return r;
    } catch (e) {
      return { text: `Sorry, I couldn't get that ready: ${plainError(e)}. Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
    }
  }

  /**
   * Round 15 review: "I want 2" on a card. N of the whole card: every line of its quote times N, built and
   * quoted fresh, and the bill opened on that quote (so the bill and the confirmation are the same ₹). A
   * group card is set for its diners, so it is never scaled. Never pays.
   */
  function orderCardTimes(tools: GuardedTools, optionId: string, n: number): AgentReply {
    const opt = tools.state.options.get(optionId);
    const q = opt ? tools.state.quotes.get(opt.quoteId) : undefined;
    if (!opt || !q) return { text: "That option has expired. Tell me what you'd like and I'll find fresh ones.", suggestions: DEFAULT_SUGGESTIONS };
    if (opt.group) return { text: "That card is already set for your group, so I can't multiply it. Tap it to order, or tell me how many people.", suggestions: ["Show others"] };
    try {
      const lines = q.lines.map((l) => ({ dishId: l.dishId, qty: Math.min(20, l.qty * n) }));
      for (const l of lines) {
        const d = tools.dish(l.dishId);
        if (!d) throw new Error("a dish on that card is gone");
        tools.allowDish(d);
      }
      const nq = tools.quote(tools.buildCart(q.restaurantId, lines).id);
      const what = nq.lines.map((l) => `${l.qty} × ${l.name}`).join(" + ");
      const r = confirmationReply(tools, nq.id, `${n} of those: ${what}.`);
      noteTap(tools.state, `option ${optionId} x${n}`);
      focusOption(tools, optionId, "pick");
      return r;
    } catch (e) {
      return { text: `Sorry, I couldn't get that ready: ${plainError(e)}. Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
    }
  }

  async function handleTurn(input: AgentTurnInput): Promise<ChatResponse> {
    const started = performance.now();
    let phoneOnly = false;
    // Round 28 (fix 11): a phone number is never a budget, a count or a rating: it is out of the words before any reader.
    if (input.input.type === "text" && typeof input.input.text === "string") {
      const masked = maskPhones(input.input.text);
      // Carmack (round 28 blocker): a message that is only a number is never a yes (it used to become "ok").
      if (masked !== input.input.text) {
        phoneOnly = !masked.replace(/[^a-z\u0900-\u097f]/gi, "").length;
        input = { ...input, input: { ...input.input, text: phoneOnly ? "my number" : masked.trim() } };
      }
    }
    const customer = orders.getCustomer(input.customerId);
    const customer0 = customer;
    if (!customer) throw new AgentError("not_found", `customer ${input.customerId}`);
    const state = getState(customer.id, input.conversationId);
    // Round 28: the "order as said, over budget for the table" mark lives one turn only.
    (state as { exactNote28?: unknown }).exactNote28 = undefined;
    // Round 22 (Sahil's rule): the device's turned-down dishes, plus any turned down in words in this conversation.
    const conv22 = state as ConversationState & { rejected22?: string[] };
    const fromApp = input.input.type === "text" && Array.isArray(input.input.avoidDishIds) ? input.input.avoidDishIds.filter((x): x is string => typeof x === "string").slice(0, 500) : [];
    state.avoidDishIds = new Set([...fromApp, ...(conv22.rejected22 ?? [])]);
    state.avoidAllowed = undefined;
    const tools = new GuardedTools(orders, customer, state);
    let usage: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };
    let turnMode: AgentMode = "rules";
    let fellBack = false;
    let fallbackReason: string | undefined;
    let reply: AgentReply;
    let engine: AgentSetting = "rules";
    let escalated: string | undefined;
    let calls: ModelCall[] | undefined;
    let writer: TurnLog["writer"];
    let signal: TasteEditSignal | undefined;
    let planned = false;
    let answered: AgentReply | undefined;
    let routed: AgentReply | undefined;
    let named: ReturnType<typeof namedQuestionFocus>;
    const requestBefore = state.lastRequest;
    const dietBefore = state.dietOverride;
    const hadThread = !!state.thread;
    const screenBefore = ((state.lastCards ?? []) as OptionCard[]).filter((c) => state.lastOptionIds.includes(c.optionId));
    if (state.thread) state.thread = reviveThread(state.thread);

    let inp: ChatInput = input.input;
    // Part 4 (rule 3): the customer's own words this turn, for the language (rewrites below may say them in English).
    (s31(state) as { said34?: string }).said34 = inp.type === "text" ? inp.text : undefined;
    // Part 4 (understanding): common Hinglish asks said the way the readers already know.
    if (inp.type === "text") {
      const u = understand34(inp.text);
      if (u) inp = { ...inp, text: u };
    }
    // Part 5 (voice): the app's voice fields (viaVoice, voiceConfidence) and likely mishearings corrected from the
    // chat state ("council" with a confirm open = cancel; "pe" with a bill open = pay). Never a number or an address.
    const h35 = heardOf(input.input);
    const m35 = (state as { m31?: { stage?: string; pending?: unknown } }).m31;
    const ctx35 = { cards: screenBefore.length > 0, billOpen: !!voice(state).bill, confirmOpen: m35?.stage === "confirm" && !!m35.pending };
    let fixed35: string | undefined;
    /** Round 35: this turn's quantity change was applied (a fresh confirm for the same dishes). */
    let qtyHandled35 = false;
    /** Part 5: this turn was unclear (or a count was asked): no yes is read from it anywhere. */
    let held35 = false;
    if (inp.type === "text") {
      fixed35 = fixHearing35(inp.text, ctx35);
      if (fixed35) inp = { ...inp, text: fixed35 };
      // Round 35: a whole message of just "do" is the number 2, read everywhere as a bare "2" is (a clause "do" inside
      // "rehne do, do, baad mein" is not).
      if (/^\s*do\s*[.!]*\s*$/i.test(inp.text)) inp = { ...inp, text: "2" };
    }
    /** Part 2: "move", "something similar", "aise aur dikhao" read as "show me 3 more" this turn. */
    let moreSaid34 = false;
    /** Round 36: a dish on screen picked by its full name (the order flow answers, never a new search). */
    let namePick36 = false;
    // Part 2 (brief 2.2, 5.3): "move", "something similar", "aise aur dikhao" right after cards = "show me 3 more";
    // "quantity 3 kar do" = "3 kar do". Read before anything else (the model reader included) sees the words.
    if (inp.type === "text" && !inp.focus && allergiesConfirmed(customer)) {
      const m = (state as { m31?: { stage?: string; turn?: number } }).m31;
      const busy = !!voice(state).bill || (m?.stage === "confirm" && m.turn === (s24(state).turn ?? 0) - 1) || m?.stage === "method";
      const qm = /^(?:(?:ok|okay|achha|haan)\s+)?(?:(?:change|make|set|update)\s+(?:the\s+)?)?(?:quantity|qty)\s*(?:to\s*|ko\s*)?(\d{1,2})\b\s*(kar do|karo|kardo|please|pls)?\s*[.!]?$/i.exec(inp.text.trim());
      if (qm && screenBefore.length) inp = { ...inp, text: `${qm[1]} kar do` };
      // Round 36: after Genie's own list, the full name of a dish on screen ("Paneer Biryani", "the Jain Paneer Roll
      // please") picks that card, as "order the X" would. A name that is not on screen stays a search.
      if (wishesOf(state).own36 === (s24(state).turn ?? 0) - 1 && screenBefore.length) {
        const key = (x: string) => x.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
        const core = key(inp.text).replace(/^(?:(?:ok|okay|yes|haan|han|fine|then|the|a)\s+)+/, "").replace(/(?:\s+(?:please|pls|then|wala|wali|chahiye|de do|dedo|it is))+$/, "").trim();
        const hit = core.split(" ").length >= 2 ? screenBefore.find((c) => state.lastOptionIds.includes(c.optionId) && key(mainOf(tools, c)?.name ?? c.headline) === core) : undefined;
        if (hit) {
          inp = { ...inp, text: `order the ${mainOf(tools, hit)?.name ?? hit.headline}` };
          namePick36 = true;
        }
      }
      // Part 2 step 6: the same line said again (Genie missed it) right after cards: act again, the dishes shown left
      // out. Never a yes, an order, a pause, a goodbye, a question or a change of address.
      const s34 = state as { said34?: string };
      const again = !!s34.said34 && clean34(inp.text) === s34.said34 && clean34(inp.text).length > 2;
      s34.said34 = clean34(inp.text);
      // Only when the last reply missed it (a generic line), never a re-search the customer meant.
      const missed = /^(?:Still on|We're still on|Let's stay with|I can help you order food|What are you in the mood for|More of what|Sorry, I (?:didn't|missed)|Sure\. |Okay\. |Right\. |Got it\. )/.test(talk(state).lastText ?? "");
      const plainAgain = again && missed && !busy && screenBefore.length > 0 && !/\?/.test(inp.text) && !isAffirm(inp.text) && buyWords(inp.text) === undefined && !isThinking34(inp.text) && !isNotNow34(inp.text) && !otherAddress(inp.text) && !addAsk(inp.text) && !/\b(?:pay|upi|cancel|order|place|confirm|yes|haan|no|nahi)\b/i.test(inp.text);
      if (moreLike(inp.text, { cards: screenBefore.length > 0, busy }) || plainAgain) {
        inp = { ...inp, text: "show me 3 more" };
        moreSaid34 = true;
      }
    }
    // Round 25: what the customer asks for, read once from the whole message and carried across turns (ask.ts).
    // Search obeys it (collectHits), and obeyAsk (checkReply) holds every reply to it before it goes out.
    const st25 = s24(state);
    const lastOffer25 = st25.offer && st25.offer.turn === (st25.turn ?? 0) - 1 ? st25.offer.optionId : undefined;
    // Round 26 (decision 0021): the on-phone reader reads the message once, within 150 ms, before the rules parse it.
    // Not loaded, slow, a throw or bad output: this turn is rules only. Three slow turns: off for this conversation.
    const am26 = inp.type === "text" ? opts.askModel?.() : undefined;
    const c26 = state as ConversationState & { s26?: { slow: number; off?: boolean } };
    let read26: ModelRead | undefined;
    let log26: TurnLog["reader"];
    if (am26 && inp.type === "text") {
      c26.s26 ??= { slow: 0 };
      if (c26.s26.off) log26 = { status: "off" };
      else {
        const r = await readerWithin(am26, inp.text, isStartFresh(inp.text) ? undefined : st25.ask, { cards: screenBefore.length, offer: !!lastOffer25, bill: !!voice(state).bill }, opts.readerBudgetMs ?? 150);
        if (r === "slow") {
          c26.s26.slow++;
          if (c26.s26.slow >= 3) c26.s26.off = true;
          log26 = { status: "slow" };
        } else if (r === "error") log26 = { status: "error" };
        else {
          read26 = r;
          log26 = { status: "ok", ms: Math.round(r.ms), intent: r.intent };
        }
      }
    }
    // Never a crash in front of a customer: a fault in the Ask logs and the turn goes on as before round 25.
    let parsed25: ReturnType<typeof parseAsk> | undefined;
    const text25 = inp.type === "text" ? inp.text : "";
    try {
      parsed25 = inp.type === "text" ? parseAsk(inp.text, isStartFresh(inp.text) ? {} : st25.ask) : undefined;
    } catch (e) {
      askFault("parseAsk", e);
    }
    // Round 26: Sam's merge rule (merge.ts): rules win on what they found; the reader fills the rest above its threshold.
    let added26 = 0;
    if (parsed25 && read26 && am26) {
      try {
        const lang28 = languageContext(tools, now());
        const read28 = parseRequest(text25, customer.tasteProfile.spiceLevel, lang28);
        const m = mergeRead(parsed25, isStartFresh(text25) ? {} : (st25.ask ?? {}), read26, am26.thresholds, { dishNamed: !!(read28.named?.length || read28.exact?.length) });
        parsed25 = m.parsed;
        added26 = m.added.length;
        if (log26) log26.added = m.added.map((o) => `${o.op}:${o.key}`);
      } catch (e) {
        askFault("reader", e);
      }
    }
    const askBefore29 = st25.ask;
    // Round 29 (Carmack): a budget said with "all in" / "total" / "including delivery" is the whole bill; a plain one is food.
    // A new number alone ("under 130 now") keeps how the last budget was meant; "food price" switches back; a budget
    // cleared (or a fresh start) clears it.
    if (parsed25?.ops.some((x) => x.key === "maxTotalPaise" && x.op !== "remove")) {
      // Round 31 (decision 0028): the whole bill by default; "food price" / "item price" sets a food-only budget.
      if (FOOD_PRICE_WORDS.test(text25) && !isStartFresh(text25)) state.budgetAllIn = false;
      else if (ALL_IN_WORDS.test(text25) || isStartFresh(text25)) state.budgetAllIn = undefined;
    } else if (parsed25 && !parsed25.ask.maxTotalPaise) state.budgetAllIn = undefined;
    if (parsed25) st25.ask = parsed25.ask;
    st25.said = text25;
    // Round 30 (piece 3): a base said no to ("without wheat or rice") holds from this turn on, before any search.
    let base30Note: BaseNote | undefined;
    if (inp.type === "text") {
      try {
        base30Note = noteBase(state, text25);
      } catch (e) {
        askFault("noteBase", e);
      }
    }
    // Round 34 (decision 0031): one wish list. This message adds, changes or removes wishes; the rest stay. Written
    // back to the Ask, the "no" bases, the diet and the allergens, and laid over every search (rules.ts).
    let wishOps34: WishOp[] = [];
    const shown34 = [...(s32(state).shown ?? [])];
    // Round 36: the order state as it was before this message (a new filter never removes the dish: r36.ts decides).
    const wishesBefore36: Wishes = JSON.parse(JSON.stringify(wishesOf(state)));
    let req36: ParsedRequest | undefined;
    if (inp.type === "text") {
      try {
        const req34 = parseRequest(text25, customer.tasteProfile.spiceLevel, languageContext(tools, now()));
        req36 = req34;
        wishOps34 = mergeTurn(state, { text: text25, req: req34, parsed: parsed25, bases: state.notMadeFrom, basesChanged: !!base30Note?.changed, names: [...((state.lastCards ?? []) as OptionCard[]).flatMap((c) => c.dishes.map((d) => d.name)), ...(s32(state).shownNames ?? [])], fresh: isStartFresh(text25), askBefore: askBefore29, blocked: st25.blocked && st25.blocked.turn >= (st25.turn ?? 0) - 1 ? st25.blocked : undefined });
      } catch (e) {
        askFault("wishes", e);
      }
    }
    // Round 36 (decision 0032 #10): what this message asks, read in code, logged with the raw words every turn.
    const turnNow36 = s24(state).turn ?? 0;
    const rawSaid36 = input.input.type === "text" ? input.input.text : "";
    const read36 = inp.type === "text" ? readIntent36(rawSaid36, { dish: dishOf36(wishesBefore36)?.f.key, keepAsk: wishesBefore36.keepAsk === turnNow36 - 1, moreSaid: moreSaid34, fresh: isStartFresh(rawSaid36), filterChanged: FILTER_KEYS36.some((k) => JSON.stringify(wishesBefore36[k] ?? null) !== JSON.stringify(wishesOf(state)[k] ?? null)) }) : undefined;
    if (read36?.intent === "start_over") {
      const w36 = wishesOf(state);
      for (const k of ["dish", "noKinds", "cats", "keepAsk", "lastReplyKey", "selected"] as const) delete w36[k];
    }
    let own36 = false;
    const filterChanged36 = FILTER_KEYS36.some((k) => JSON.stringify(wishesBefore36[k] ?? null) !== JSON.stringify(wishesOf(state)[k] ?? null));
    /**
     * Round 36 takes a turn only where it is the right answer and the older flows are not: the built-in engine only
     * (the Claude and model paths keep theirs), a plain food request, browsing in category words, and the follow-ups
     * to its own replies ("under 200", "I asked for a thali", "more", "forget that, dosa", "keep them").
     */
    const gate36 = (intent: Intent36, said: string): boolean => {
      if (setting !== "rules" || namePick36 || declines36(said, intent)) return false;
      const prevOwn = wishesBefore36.own36 === turnNow36 - 1;
      // The answer to an older flow's own question ("Chocolate what?" -> "cake", the party's "veg or not?") is theirs.
      const r22s = r22(state) as { amb?: { turn: number }; party?: { turn: number } };
      const talkTurn = talk(state).turns ?? 0;
      if (r22s.amb?.turn === talkTurn - 1 || r22s.party?.turn === talkTurn - 1) return false;
      const onScreen = ((state.lastCards ?? []) as OptionCard[]).filter((c) => state.lastOptionIds.includes(c.optionId));
      const nothingShown = !onScreen.length;
      switch (intent) {
        case "find": return plainFind36(said, filterChanged36) && (prevOwn || nothingShown || !!wishesBefore36.own36);
        case "browse": return browseClear36(said) || prevOwn || nothingShown;
        case "unclear": return prevOwn || nothingShown;
        default: return prevOwn;
      }
    };
    if (parsed25?.spiceNum) st25.spiceNum = true;
    // A reader fill is a constraint the reply must act on, like one the rules read.
    const said25 = !!parsed25 && (saidConstraint(parsed25) || added26 > 0);
    // Round 26: the reader's intent, as a second opinion where the rules see no yes or pick. A yes needs all four
    // (0021): a live offer, no "?", no veto from the rules' NOT_YES, and confidence of at least 0.9. Never with a
    // constraint in the same message, and never when the reader itself reads a question.
    const plain26 = !!read26 && !!am26 && !/\?/.test(text25) && !parsed25?.ops.length && !parsed25?.question && !modelQuestion(read26, am26.thresholds);
    const yes26 = plain26 && read26!.intent === "yes" && read26!.intentP >= Math.max(0.9, readerBar(am26!.thresholds, "intent:yes")) && !!lastOffer25 && !vetoYes(text25);
    if (log26 && read26?.intent === "yes" && read26.intentP >= 0.9 && !yes26) log26.held = !lastOffer25 ? "no_offer" : /\?/.test(text25) ? "question_mark" : vetoYes(text25) ? "veto" : parsed25?.ops.length ? "constraint" : read26.intentP < readerBar(am26!.thresholds, "intent:yes") ? "below_bar" : "other";
    const PICKS26: Record<string, number> = { pick1: 1, pick2: 2, pick3: 3, picklast: -1 };
    const pick26 = plain26 && PICKS26[read26!.intent] !== undefined && read26!.intentP >= Math.max(0.9, readerBar(am26!.thresholds, `intent:${read26!.intent}`)) && screenBefore.length > 0 && !vetoPick(text25) ? PICKS26[read26!.intent] : undefined;
    const ctx = { tools, packagingPaise, prepMinutes, clock: now };
    const rctx = {
      ...ctx,
      choose: (optionId: string): AgentReply => {
        const o = state.options.get(optionId);
        if (!o) return { text: "That option has expired. Tell me what you'd like and I'll find fresh ones.", suggestions: DEFAULT_SUGGESTIONS };
        try {
          const r = confirmationReply(tools, o.quoteId, "Good choice.", o.group);
          noteTap(state, `option ${optionId} (in words)`);
          return r;
        } catch (e) {
          return { text: `Sorry, I couldn't get that ready: ${plainError(e)}. Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
        }
      },
    };
    const firstTimer = !hasOrdered(orders, customer);

    // Round 15 (decision 0011 §1): in every mode, the text branch runs (1) the injection check, (2) the small
    // intents that need a thread, (3) the food-world gate on the uncorrected words, then (4) everything else.
    // Off-topic text never reaches a dish lookup, an engine or a model.
    let pre: AgentReply | undefined;
    let refused = false;
    let saidReject = false;
    let scopeSeen: TurnLog["scope"];
    let gateMs: number | undefined;
    const talkState = talk(state);
    const tctx = { ...ctx, now: now() };
    // Round 15 review: a question typed while a dish sheet is open (`focus`) skips the small intents (it is
    // about that dish), but never the injection check or the gate: it used to reach the model unchecked.
    // Round 18 review: with a dish sheet open, "why are you recommending this?" is the advisor's why about that
    // card, "any paneer burger?" is a search, and "I don't want the X" refuses a card: normal turns (gate
    // included), never a question about the open dish. "Any peanuts in it?" names no dish form and stays focused.
    let whyFocusId: string | undefined;
    if (inp.type === "text" && inp.focus && allergiesConfirmed(customer)) {
      const t = inp.text;
      const ra = rejectAsk(t);
      if (searchAsk(t, customer.tasteProfile.spiceLevel)) inp = { type: "text", text: t };
      else if (whyAsk(t)) {
        whyFocusId = inp.focus?.optionId;
        inp = { type: "text", text: t };
      } else if (ra && screenBefore.some((c) => namesDish(ra.name, mainOf(tools, c)?.name ?? c.headline))) inp = { type: "text", text: t };
    }
    const focused = inp.type === "text" && !!inp.focus;
    let swapped: ChatInput | undefined;
    let rejected: ReturnType<typeof rejectNamed>;
    // Round 16 (decision 0013 §3, §5): a leading greeting never resets the thread, and a count before a food
    // ("recommend me 5 burgers") is that many cards for one person, never 5 people.
    let countAsked: CountAsk | undefined;
    let bareGreeting = false;
    let advisorRouted = false;
    let keepScreen = false;
    let searched: string | undefined;
    let rejectedSaid: string | undefined;
    let rejectCont: { said: string } | undefined;
    let onionTurn = false;
    let t20: Turn20 | undefined;
    let t22: Turn22 | undefined;
    /** Round 23 B (0017 #4-7, #10). */
    let tb: Turn23 | undefined;
    /** Round 23 A (0017 #1-3, #8, #9): positions, card questions, pairs, one of each, quantities, the safety net. */
    let t23: (Turn23a & { rewriteReq?: ParsedRequest }) | undefined;
    let own23 = false;
    /** Round 29: the lead layer (r29.ts) made this reply: show it, the price as a yes, "just for me", a card question, the held ask. */
    let own29 = false;
    let p29: Pre29 | undefined;
    /** Round 30: a follow-up about a dish named in this chat, or the kinds of food for a vague ask (r30.ts). */
    let p30: Pre30 | undefined;
    /** Round 31 (B): a situation from Sahil's spec, the vague ask, two rejections, or the mid-chat food rule (r31talk.ts). */
    let p31: Pre31 | undefined;
    /** Review (Carmack, round 30): "Which one: the X, or the Y?" went out this turn (its words stand). */
    let whichAsked = false;
    /** Round 22: dish ids turned down in words this turn (AgentReply.rejected). */
    let turnedDown: string[] = [];
    let avoidNote: string | undefined;
    if (inp.type === "text" && allergiesConfirmed(customer) && !inp.focus) {
      const g = stripGreeting(inp.text);
      // Round 20 (0009 #2): "Hey, hi. So I want." is a start with nothing after it yet: a warm invite, like a greeting.
      if (g.bare || isUnfinished(inp.text)) bareGreeting = true;
      else {
        if (g.text !== inp.text) inp = { ...inp, text: g.text };
        const cnt = countOf(inp.text);
        if (cnt) {
          countAsked = cnt;
          inp = { ...inp, text: cnt.text };
        }
        // Round 18 (0007 #9): "Any paneer burger that you have?" is a search for paneer burgers, never a
        // question about the card on screen. "Is it spicy?" names no dish form and stays a question.
        const core = cnt ? undefined : searchAsk(inp.text, customer.tasteProfile.spiceLevel);
        if (core) {
          searched = core;
          inp = { ...inp, text: core };
        }
      }
    }
    const advisorTurn = (raw: string, hasCards: boolean): AgentReply | undefined => {
      if (countAsked && (countAsked.order || countAsked.count === 1)) {
        return onePickReply(ctx, raw, { kind: "pick", qty: countAsked.order ? countAsked.count : undefined, now: now() });
      }
      if (countAsked) return undefined;
      const why = whyAsk(raw);
      if (hasCards && why) {
        // Round 18: a why that names a dish is about that dish (on screen, else the menu's, else "can't find
        // it"). Otherwise the card in focus or ringed, else the hero of the advisor answer (still on screen after
        // a More batch), else the first card of the page.
        const named = why.name ? screenBefore.find((c) => namesDish(why.name!, mainOf(tools, c)?.name ?? c.headline)) : undefined;
        if (why.name && !named) return whyNamedReply(ctx, why.name);
        const heroId = adv(state).top?.[0]?.optionId;
        const pinned = getThread(tools)?.focus?.optionId || talk(state).highlight;
        const sheet = whyFocusId ? screenBefore.find((c) => c.optionId === whyFocusId) : undefined;
        const hero = !pinned && heroId && state.lastOptionIds.includes(heroId) ? screenBefore.find((c) => c.optionId === heroId) : undefined;
        const card = named ?? sheet ?? hero ?? targetCard(tools);
        if (card?.reasons?.length) {
          advisorRouted = keepScreen = true;
          return whyThisReply(ctx, card);
        }
      }
      if (hasCards && state.thread && isShowTwo(raw)) {
        const r = showTwoReply(ctx);
        if (r) advisorRouted = true;
        return r;
      }
      const kind = onePickKind(raw);
      if (kind) {
        const r = onePickReply(ctx, raw, { kind, now: now() });
        if (r) return r;
      }
      if (!hasCards && isColdStart(raw)) return moodAsk(ctx, now());
      // "Why this?" with nothing on screen: say so, and ask what they feel like (never the off-topic line).
      if (!hasCards && why?.name) return whyNamedReply(ctx, why.name);
      if (!hasCards && why) {
        const r = moodAsk(ctx, now());
        return { ...r, text: `Nothing on screen yet. ${r.text}` };
      }
      return undefined;
    };
    /** Round 24 (0019 #9): the sentence also said to pay ("…, pay by UPI"): open the bill, then the UPI step. */
    let payToo = false;
    /** Round 24 (0019 #6): a past order named by its food that we could not find or quote: said before the search. */
    let pastNote: string | undefined;
    // Round 19 (0008, decision 0014): order and pay by voice up to the PIN, details, our own words explained.
    // These read the customer's own words and run before the gate (they are about the food on screen).
    let voiceRouted = false;
    /** A dish described that is not on screen stays "the dish we just talked about" for the next turn ("place the order"). */
    let keepAsked = false;
    const vs = voice(state);
    // Round 20 (Guillermo): the web sends the newest unpaid bill with every text turn (open or folded).
    const webBill = input.input.type === "text" ? input.input.bill : undefined;
    if (webBill?.orderId) vs.bill = { conf: vs.bill?.conf?.orderId === webBill.orderId ? vs.bill.conf : undefined, optionId: webBill.optionId && state.options.has(webBill.optionId) ? webBill.optionId : vs.bill?.optionId, turn: talkState.turns ?? 0 };
    const orderCard = (card: OptionCard): AgentReply => {
      const r = rctx.choose(card.optionId);
      if (!r.confirmation) return r;
      focusOption(tools, card.optionId, "pick");
      const name = mainOf(tools, card)?.name ?? card.headline;
      // Guillermo (round 19): no total in the line; the web adds it from the bill and speaks its own prompt.
      return { ...r, text: `Opening the bill for the ${name}. Tap Pay with UPI to confirm, or say "pay". You type the PIN.`.replace(/\.\. /, ". "), act: { kind: "order", optionId: card.optionId } };
    };
    /**
     * Round 35 (quantity): the same dishes from the same kitchen in a new quantity, as a fresh card and its confirm.
     * `unit` is one of what the customer ordered (the card as picked); `extras` (an add-on) stay as they are. Never
     * another dish, kitchen or size.
     */
    type Line35 = { dishId: string; qty: number };
    const q35 = state as {
      q35?: {
        restaurantId: string; unit: Line35[]; n: number; wishN?: number; another?: number;
        /** "Two Dal Fry, or the order for 4 twice?" asked on this turn. */
        group?: { turn: number; n: number; rid: string; cardUnit: Line35[]; mainId: string; head: string; prevPaise?: number };
      };
    };
    const QTY_EN35 = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
    const QTY_HI35 = ["", "Ek", "Do", "Teen", "Chaar", "Paanch", "Chhe", "Saat", "Aath", "Nau", "Das"];
    const hi35 = (said: string) => s31(state).lang === "hi" || /\b(?:ek|do|teen|chaar|char|paanch|chhe|saat|aath|nau|das|dus|kar|karo|kardo|chahiye|dena|wala|wale|plate|aur|haan)\b/i.test(said);
    const numW35 = (n: number, hi: boolean) => (hi ? QTY_HI35 : QTY_EN35)[n] ?? String(n);
    const SIDE35 = new Set(["bread", "side", "drink", "rice"]);
    const mains35 = (lines: Line35[]) => lines.filter((l) => !SIDE35.has(tools.dish(l.dishId)?.course ?? ""));
    const scaledOrder = (restaurantId: string, unit: Line35[], n: number, extras: Line35[], head: string, _o: { prevPaise?: number; said?: string } = {}): AgentReply | undefined => {
      try {
        const lines = [...unit.map((l) => ({ dishId: l.dishId, qty: Math.min(20, l.qty * n) })), ...extras.filter((e) => !unit.some((u) => u.dishId === e.dishId))];
        for (const l of lines) {
          const d = tools.dish(l.dishId);
          if (!d || !d.available) return undefined;
          tools.allowDish(d);
        }
        const q = tools.quote(tools.buildCart(restaurantId, lines).id);
        const card = tools.hydrateOption(q.id, head, "The same order, in the quantity you asked for.");
        const r = orderCard(card);
        if (!r.confirmation) return undefined;
        q35.q35 = { restaurantId, unit: unit.map((l) => ({ ...l })), n };
        // The new card goes with its confirm, so the screen (and anything reading the reply) knows what is confirmed.
        return { ...r, options: [card], pick: card.optionId, runnerUps: [] };
      } catch {
        return undefined;
      }
    };
    /** The order in progress (confirm asked, or the bill open and unpaid): its card, lines and kitchen. */
    const inProgress35 = (): { optionId: string; conf: Conf35; billOpen: boolean } | undefined => {
      const m = (state as { m31?: { stage?: string; pending?: { optionId: string; conf: Conf35 } } }).m31;
      if (m?.stage === "confirm" && m.pending) return { optionId: m.pending.optionId, conf: m.pending.conf, billOpen: false };
      if (m?.stage === "method" && vs.bill?.conf && vs.bill.optionId) return { optionId: vs.bill.optionId, conf: vs.bill.conf, billOpen: true };
      return undefined;
    };
    /** A quantity said while an order is in progress: a fresh confirm with the new total (the old bill closes). */
    /** A card sized for a group (people > 1, or two or more main dishes): never multiplied without asking. */
    const groupOf35 = (card: OptionCard | undefined, lines: Line35[]): { people?: number } | undefined => {
      const p = card?.group?.size ?? ((state.lastRequest as ParsedRequest | undefined)?.people ?? 1);
      // A one-line card ("3 × Veg Steamed Momos" for 3) is set to the number, never multiplied: no question needed.
      if (lines.length < 2) return undefined;
      if (p > 1) return { people: p };
      return mains35(lines).length >= 2 ? {} : undefined;
    };
    const groupAsk35 = (said: string, rid: string, cardUnit: Line35[], n: number, head: string, g: { people?: number }, prevPaise?: number): AgentReply | undefined => {
      const main = mains35(cardUnit)[0] ?? cardUnit[0];
      const name = main ? tools.dish(main.dishId)?.name : undefined;
      if (!main || !name) return undefined;
      const hi = hi35(said);
      q35.q35 = { ...(q35.q35 ?? { restaurantId: rid, unit: cardUnit, n: 1 }), group: { turn: s24(state).turn ?? 0, n, rid, cardUnit, mainId: main.dishId, head, prevPaise } };
      const times = hi ? (n === 2 ? "do baar" : `${numW35(n, true).toLowerCase()} baar`) : n === 2 ? "twice" : `${n} times`;
      const whole = hi ? (g.people ? `${g.people} logon wala order` : "poora order") : g.people ? `the order for ${g.people}` : "the whole order";
      const text = hi ? `${n} ${name}, ya ${whole} ${times}?` : `${numW35(n, false)} ${name}, or ${whole} ${times}?`;
      return { text, spoken: text, suggestions: hi ? [`${n} ${name}`, `Poora order ${times}`] : [`${n} ${name}`, `Whole order ${times}`] };
    };
    /** The answer to the group question or the "just to check" question asked last turn. */
    const pending35 = (said: string): AgentReply | undefined => {
      const st = q35.q35;
      const turnNow = s24(state).turn ?? 0;
      if (!st) return undefined;
      const t = said.toLowerCase();
      if (st.group) {
        const g = st.group;
        st.group = undefined;
        if (g.turn !== turnNow - 1) return undefined;
        const name = tools.dish(g.mainId)?.name ?? "";
        const bareName = name.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
        const whole = /\b(?:twice|times|baar|dobara|whole|poora|pura|puri|poori|entire|order for|logon wala|all of it|sab|second|doosra|dusra|both|group)\b/.test(t);
        const q = readQty35(said);
        const dish = !whole && (/\b(?:sirf|just|only|first|pehla|pehli|pehle|plates?)\b/.test(t) || (!!bareName && t.includes(bareName)) || q?.kind === "abs");
        if (whole) return scaledOrder(g.rid, g.cardUnit, g.n, [], g.head, { prevPaise: g.prevPaise, said });
        if (dish) return scaledOrder(g.rid, [{ dishId: g.mainId, qty: 1 }], q?.kind === "abs" ? q.n : g.n, [], name, { said });
        // A plain yes ("theek hai, place karo", "ok confirm") picks neither: asked again, shorter; never the old order.
        if (isAffirm(said) || /\b(?:theek|thik|ok|okay|confirm|place|haan|han|yes|yeah|sure|chalega|kar do|karo|go ahead|done)\b/.test(t)) {
          st.group = { ...g, turn: turnNow };
          const hi = hi35(said);
          const times = hi ? (g.n === 2 ? "do baar" : `${numW35(g.n, true).toLowerCase()} baar`) : g.n === 2 ? "twice" : `${g.n} times`;
          const text = hi ? `${g.n} ${name}, ya pura order ${times}?` : `${g.n} ${name}, or the whole order ${times}?`;
          return { text, spoken: text, suggestions: hi ? [`${g.n} ${name}`, `Pura order ${times}`] : [`${g.n} ${name}`, `Whole order ${times}`] };
        }
      }
      return undefined;
    };
    const qtyTurn35 = (said: string): AgentReply | undefined => {
      const cur = inProgress35();
      if (!cur) return undefined;
      const st = q35.q35;
      const turnNow = s24(state).turn ?? 0;
      let ask = readQty35(said, { bareDo: true });
      // "One more of the same, or a different dish?" answered.
      if (st?.another !== undefined && st.another === turnNow - 1) {
        st.another = undefined;
        if (!ask && SAME35.test(said.trim()) && !OTHER35.test(said)) ask = { kind: "add", n: 1 };
      }
      if (!ask || ask.kind === "people") return undefined;
      const lines = cur.conf.lines.map((l: { dishId: string; qty: number }) => ({ dishId: l.dishId, qty: l.qty }));
      const rid = cur.conf.restaurant.id;
      // One of what was ordered: kept from the last quantity change, else the order as it is now (n = 1).
      const keep = st && st.restaurantId === rid && st.unit.every((u) => lines.some((l) => l.dishId === u.dishId && l.qty === u.qty * st.n));
      // Not from a quantity change here: one of the order is its lines over their common count ("15 × Momos" is 15 of
      // one momos; "2 Dal Fry + 8 Roti" is 2 of "1 Dal Fry + 4 Roti"), so "make it 2" is 2 of them, never 2 × 15.
      const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
      const g0 = lines.reduce((a: number, l: { qty: number }) => gcd(a, l.qty), 0) || 1;
      const unit = keep ? st!.unit : lines.map((l: { dishId: string; qty: number }) => ({ dishId: l.dishId, qty: l.qty / g0 }));
      const n = keep ? st!.n : g0;
      const extras = keep ? lines.filter((l) => !st!.unit.some((u) => u.dishId === l.dishId)) : [];
      if (ask.kind === "another") {
        if (cur.billOpen) {
          q35.q35 = { restaurantId: rid, unit, n, another: turnNow };
          const hi = s31(state).lang === "hi";
          const text = hi ? "Same wala ek aur, ya kuch alag?" : "One more of the same, or a different dish?";
          return { text, spoken: text, suggestions: ["Same one", "Something different"] };
        }
        ask = { kind: "add", n: 1 };
      }
      const next = ask.kind === "abs" ? ask.n : ask.kind === "add" ? n + ask.n : n * ask.n;
      if (next < 1 || next > 20) return undefined;
      const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === cur.optionId);
      const head = card?.headline ?? (cur.conf.lines[0]?.name ?? "Your order");
      // Already that quantity: the same confirm again (nothing changes).
      if (next === n && keep) return scaledOrder(rid, unit, next, extras, head, { said });
      const prevPaise = cur.conf.bill.grandTotalPaise;
      // A group order (for 4, or a party card) is never multiplied quietly: one question first.
      if (!keep && !extras.length && ask.kind !== "add") {
        const g = groupOf35(card, unit);
        if (g && next > 1) return groupAsk35(said, rid, unit, next, head, g, prevPaise);
      }
      return scaledOrder(rid, unit, next, extras, head, { prevPaise, said });
    };
    /**
     * A quantity said with the buy ("order 2 of the first one", "pehla wala teen de do", "3 Dabeli order karo"): the
     * card on screen it points at (the screen record's order), in that number. A dish named with the count stays that
     * dish alone ("2 kebab" is never a kebab plus biryani card). A card already made for that number is kept.
     */
    /**
     * A card already made for N ("Neer Dosa x3", a curry sized for 3): every main line is N. Sides and breads don't
     * count (a curry with "2 × Butter Naan" is one curry, so "do chahiye" doubles the whole card).
     */
    const bakedFor35 = (lines: Array<{ dishId: string; qty: number }>, n: number): boolean => {
      const mains = lines.filter((l) => {
        const c = tools.dish(l.dishId)?.course;
        return c !== "bread" && c !== "side" && c !== "drink" && c !== "rice";
      });
      const use = mains.length ? mains : lines;
      return use.every((l) => l.qty === n);
    };
    const buyTurn35 = (said: string): AgentReply | undefined => {
      const plain = readQty35(said);
      const n = buyQty35(said) ?? (plain?.kind === "abs" && plain.n > 1 ? plain.n : undefined);
      if (!n) return undefined;
      const cards = screen33(state);
      // "chaar plate" with nothing on screen: nothing to apply it to, so nothing is stored; ask what it is of.
      if (!cards.length) {
        if (!platesQty35(said)) return undefined;
        const hi = hi35(said);
        const text = hi ? `${numW35(n, true)} plate kis cheez ki?` : `${numW35(n, false)} plates of what?`;
        return { text, spoken: text, suggestions: hi ? ["Biryani", "Dal", "Kuch bhi"] : ["Biryani", "Curry", "Surprise me"] };
      }
      const t = said.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ");
      const bare = (x: string) => x.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
      let named: { card: OptionCard; dishId: string; name: string } | undefined;
      for (const c of cards) for (const d of c.dishes) {
        const b = bare(d.name);
        if (b.length >= 3 && t.includes(b) && (!named || b.length > bare(named.name).length)) named = { card: c, dishId: d.dishId, name: d.name };
      }
      const pos = /\b(?:first|1st|pehla|pehle|pehli)\b/.test(t) || platesQty35(said) || (plain?.kind === "abs" && !buyQty35(said)) ? 0 : /\b(?:second|2nd|doosra|doosre|dusra|dusre|doosri)\b/.test(t) ? 1 : /\b(?:third|3rd|teesra|teesre|teesri)\b/.test(t) ? 2 : /\blast\b/.test(t) ? cards.length - 1 : cards.length === 1 ? 0 : -1;
      const card = named?.card ?? (pos >= 0 ? cards[pos] : undefined);
      if (!card) return undefined;
      const opt = state.options.get(card.optionId);
      const q = opt ? state.quotes.get(opt.quoteId) : undefined;
      if (!q) return undefined;
      const cardUnit = q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }));
      const unit = named && cardUnit.length > 1 ? [{ dishId: named.dishId, qty: 1 }] : named ? [{ dishId: named.dishId, qty: 1 }] : cardUnit;
      // A group card (for 4, or a party card) is never multiplied or taken as is on a bare number: one question.
      if (!named) {
        const g = groupOf35(card, cardUnit);
        if (g) return groupAsk35(said, q.restaurantId, cardUnit, n, card.headline, g);
      }
      // A one-dish card sized for a group ("4 × Egg Dosa" for 4): a bare number sets that dish to it, never multiplies.
      // ("make it 2 plates" is the edit path's: it sets the card and says what changed.)
      if (!named && cardUnit.length === 1 && cardUnit[0]!.qty > 1 && !/^\s*(?:ok(?:ay)?\s+)?(?:make|change|set)\b/i.test(said)) return scaledOrder(q.restaurantId, [{ dishId: cardUnit[0]!.dishId, qty: 1 }], n, [], card.headline, { said });
      // A plain number with nothing picked ("2 kar do", "make it 2") on a one-person card: the older edit path has it.
      if (!buyQty35(said)) return undefined;
      if (!named && bakedFor35(cardUnit, n)) {
        const r = orderCard(card);
        if (!r.confirmation) return undefined;
        q35.q35 = { restaurantId: q.restaurantId, unit: cardUnit, n: 1 };
        return r;
      }
      return scaledOrder(q.restaurantId, unit, n, [], named?.name ?? card.headline, { said });
    };
    /** A dish answered about but not on screen: a card for it (checked and quoted now), then its bill. */
    const cardForDish = (dishId: string): OptionCard | undefined => {
      const d = tools.dish(dishId);
      if (!d || !d.available) return undefined;
      try {
        tools.allowDish(d);
        const q = tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty: defaultQty(tools, d) }]).id);
        const card = tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, 1), "");
        state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), card];
        return card;
      } catch {
        return undefined;
      }
    };
    /** Round 19 review: a "dish" that is no food at all ("details about bitcoin", "order an iPhone") goes to the gate. */
    const notFood = (words: string): boolean => {
      if (parseRequest(words, customer.tasteProfile.spiceLevel).keywords.length) return false;
      const m = languageContext(tools, now()).matcher;
      return scope(words, { hasThread: false, menuHas: m ? (w) => m.has(w) : undefined }).scope === "off";
    };
    const voiceTurn = (said: string, focusId: string | undefined): AgentReply | undefined => {
      const billOpen = !!vs.bill;
      // Round 20 (Guillermo): a money question with a bill present is about that bill (its own numbers, never new ones).
      const conf = vs.bill?.conf;
      if (conf && /\b(?:delivery|fee|fees|charges?|tax|taxes|gst|packaging|packing|platform|total|how much|kitna|kitne|bill)\b/i.test(said) && /\?|\b(?:how much|what|kitna|kitne|is there|any)\b/i.test(said)) {
        const b = conf.bill;
        const parts = [`items ${rupees(b.itemTotalPaise)}`, `delivery ${rupees(b.deliveryFeePaise)}`, `packaging ${rupees(b.packagingFeePaise)}`, `taxes ${rupees(b.taxesPaise)}`, ...(b.platformFeePaise ? [`platform ${rupees(b.platformFeePaise)}`] : [])];
        voiceRouted = true;
        const head = /delivery/i.test(said) ? `Delivery is ${rupees(b.deliveryFeePaise)}. ` : /tax|gst/i.test(said) ? `Taxes are ${rupees(b.taxesPaise)}. ` : "";
        return { text: `${head}Your bill: ${parts.join(", ")}; ${rupees(b.grandTotalPaise)} all in. Say "pay" when you're ready.`, suggestions: ["Pay now", "Make it 2"] };
      }
      // Round 20: the offer ("Would you like to order the X…?", round 29 wording) -> "yes" opens it.
      const bo = r20(state).billOffer;
      if (bo && bo.turn === (talkState.turns ?? 0) - 1 && isBareYes(said)) {
        const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === bo.optionId);
        r20(state).billOffer = undefined;
        if (card && state.options.has(card.optionId)) {
          voiceRouted = true;
          return orderCard(card);
        }
      }
      // "No, I like the Bun Tikki Burger. We can go to order.": go ahead with that one (the "No," is not a refusal).
      const ga = goAhead(said);
      if (ga) {
        const screen0 = screenCards(tools);
        const cur = currentCard(tools, focusId);
        const card = ga.target ? namedCard(tools, ga.target, cur) ?? screen0.find((c) => (mainOf(tools, c)?.name ?? "").toLowerCase().includes(ga.target.toLowerCase())) : cur;
        if (card) {
          voiceRouted = true;
          return orderCard(card);
        }
        if (ga.target) {
          const h = tools.lookupDish(ga.target, { openNow: true, limit: 5 }).find((x) => isSafe(x.dish, customer, state));
          const c = h ? cardForDish(h.dish.id) : undefined;
          if (c) {
            voiceRouted = true;
            return orderCard(c);
          }
        }
      }
      // "Oh, I love it. Let's continue.": they like the pick. Confirm before opening the bill.
      if (!billOpen && likesPick(said)) {
        const card = currentCard(tools, focusId);
        if (card) {
          const name = mainOf(tools, card)?.name ?? card.headline;
          r20(state).billOffer = { optionId: card.optionId, turn: talkState.turns ?? 0 };
          voiceRouted = true;
          // Round 24: the offer already on the table is never said twice in a row (R5).
          const again = (talkState.lastText ?? "").endsWith(offerLine(name));
          return { text: again ? `Great choice. Would you like to order the ${name} now?` : `Great choice. ${offerLine(name)}`, highlight: card.optionId, suggestions: ["Order this", "Something else"] };
        }
      }
      // A PIN in chat is never read back, kept or sent on: the keypad is the only way in.
      if (pinSaid(said, billOpen)) {
        const n = vs.pinLines ?? 0;
        vs.pinLines = n + 1;
        return { text: PIN_LINES[n % PIN_LINES.length]!, suggestions: [] };
      }
      const screen = screenCards(tools);
      const pay = payIntent(said, billOpen);
      if (pay) {
        if (billOpen) {
          return {
            // Round 20: said again ("Okay, let's pay" then "No, let's pay"), the same act in new words (R5).
            text: pay.app ? `Opening UPI with app ${pay.app}. Type your PIN in the keypad to pay.` : /^(?:Opening UPI|UPI is open)/.test(talkState.lastText ?? "") ? "UPI is open: choose app A, B or C and type your PIN in the keypad." : "Opening UPI. Pick an app, then type your PIN in the keypad to pay.",
            spoken: pay.app ? `Opening app ${pay.app}. Type your PIN to pay.` : "Opening UPI. Pick an app, then type your PIN.",
            act: { kind: "pay", ...(pay.app ? { app: pay.app } : {}) },
          };
        }
        const card = currentCard(tools, focusId);
        if (card) {
          const r = orderCard(card);
          return r;
        }
        return { text: "There's no bill open yet. Which dish should I order?", suggestions: ["Something light", "Biryani", "Surprise me"] };
      }
      const oa = orderAsk(said);
      if (oa) {
        // "order it" right after an answer about a dish: that dish (a dish they can't eat: the old plain no).
        const la = state.lastAsked;
        if (la && !focusId && /^(?:it|this|that|this one|that one|)$/.test(oa.target.trim())) {
          const d = tools.dish(la.dishId);
          if (!d || !isSafe(d, customer, state)) return undefined;
          const lc = state.lastClose;
          const c = lc?.optionId && lc.dishId === d.id && state.options.has(lc.optionId) ? ((state.lastCards ?? []) as OptionCard[]).find((x) => x.optionId === lc.optionId) : screen.find((x) => mainOf(tools, x)?.id === d.id) ?? cardForDish(d.id);
          if (c) return orderCard(c);
        }
        const tg = orderTarget(tools, oa, focusId);
        if (tg?.card) return orderCard(tg.card);
        if (tg?.dishId) {
          const c = cardForDish(tg.dishId);
          if (c) return orderCard(c);
          const d = tools.dish(tg.dishId);
          return { text: d ? `${d.name} isn't available to order right now. Want something like it?` : "That dish isn't available right now.", suggestions: ["Something else"] };
        }
        // Round 20: a whole dish name not on screen ("order bun tikki burger") is that dish: its bill, checked and quoted now.
        const unk = tg?.unknown ?? (!tg && /\border|\bbook|\bbuy/i.test(said) ? oa.target : undefined);
        if (unk) {
          const want = unk.replace(/^(?:the|a|an|one|1)\s+/, "").toLowerCase();
          const h = tools.lookupDish(want, { openNow: true, limit: 5 }).find((x) => x.dish.name.toLowerCase().replace(/[^a-z ]/g, "").trim() === want.replace(/[^a-z ]/g, "").trim() && isSafe(x.dish, customer, state));
          const c = h ? (screen.find((x) => mainOf(tools, x)?.id === h.dish.id) ?? cardForDish(h.dish.id)) : undefined;
          if (c) return orderCard(c);
        }
        // A food named that is not on screen ("place order for biryani") is a request: the normal path finds it.
        if (tg?.unknown && parseRequest(tg.unknown, customer.tasteProfile.spiceLevel).keywords.length) return undefined;
        if (tg?.unknown && notFood(tg.unknown)) return undefined;
        if (tg?.unknown) return { text: `I don't see ${/^(?:the|a|an) /.test(tg.unknown) ? tg.unknown : `the ${tg.unknown}`} on screen. Which one should I order?`, suggestions: screen.length ? ["The first one", "Show more"] : ["Something light", "Surprise me"] };
        if (tg && oa.strong) return { text: "Which dish should I order? Tell me one, or tap Order on a card.", suggestions: ["Biryani", "Burger", "Surprise me"] };
      }
      const ex = explainAsk(said);
      if (ex) {
        const cur = currentCard(tools, focusId);
        const card = cur ?? screen[0];
        voiceRouted = true;
        if (card) vs.about = { optionId: card.optionId, dishId: mainOf(tools, card)?.id ?? card.dishes[0]!.dishId };
        const again = vs.explained === ex.term && /^(?:Milder|Spicier|Put simply|Known|All in|Near|Your usual|It means|Good value|It's the dish|Sooner|My pick is the one)/.test(talkState.lastText ?? "");
        vs.explained = ex.term;
        return { text: explainText(tools, ex.term, card, again), ...(card ? { highlight: card.optionId } : {}), suggestions: screen.length ? ["Why this?", "Show more"] : ["Something light", "Surprise me"] };
      }
      const da = detailsAsk(said);
      if (da) {
        voiceRouted = true;
        const chips = screen.length ? ["Why this?", "Show more"] : ["Something light", "Surprise me"];
        const cur = currentCard(tools, focusId);
        const card = da.name ? namedCard(tools, da.name, cur) : cur;
        if (card) {
          const d = mainOf(tools, card);
          if (!d) return undefined;
          const again = vs.about?.dishId === d.id && (talkState.lastText ?? "").startsWith(`The ${d.name} from`);
          const t = detailsText(tools, d, card, again);
          vs.about = { optionId: card.optionId, dishId: d.id };
          return { text: t.text, spoken: t.spoken, highlight: card.optionId, suggestions: chips };
        }
        if (!da.name) return { text: "Nothing on screen yet. Tell me a dish and I'll describe it.", suggestions: ["Biryani", "Burger", "Surprise me"] };
        // Not on screen: the menus near you (exact names first, open kitchens first), diet and allergies checked.
        const hits = tools.lookupDish(da.name, { openNow: false, limit: 20 }).filter((h) => h.match === "exact" || namesDish(da.name!, h.dish.name) || h.match === "close");
        hits.sort((a, b) => (a.match === "exact" ? 0 : 1) - (b.match === "exact" ? 0 : 1) || (a.openNow ? 0 : 1) - (b.openNow ? 0 : 1) || (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
        const h = hits[0];
        if (!h && notFood(da.name)) return undefined;
        if (!h) return { text: `I can't find ${/^(?:a|an|the) /.test(da.name) ? da.name : `a ${da.name}`} on the menus near you.`, suggestions: chips };
        if (h.conflict || !isSafe(h.dish, customer, state)) return { text: unsafeLine(tools, h.dish, h.conflict), suggestions: chips };
        const c = h.openNow ? cardForDish(h.dish.id) : undefined;
        const t = detailsText(tools, h.dish, c);
        vs.about = { optionId: c?.optionId, dishId: h.dish.id };
        state.lastAsked = { dishId: h.dish.id, restaurantId: h.dish.restaurantId };
        keepAsked = true;
        return {
          text: `${t.text}${h.openNow ? "" : ` ${tools.restaurantName(h.dish.restaurantId)} is closed right now.`}`.replace(/\.\./g, "."),
          spoken: t.spoken,
          actions: [{ label: "See it", open: { dishId: h.dish.id, restaurantId: h.dish.restaurantId } }],
          suggestions: chips,
        };
      }
      return undefined;
    };
    if (inp.type === "text" && allergiesConfirmed(customer) && !isStartFresh(inp.text)) {
      const g0 = performance.now();
      let raw = inp.text.slice(0, 1000);
      let said = (namePick36 ? raw : fixed35 ?? (input.input.type === "text" ? input.input.text : raw)).slice(0, 1000);
      const focusId = input.input.type === "text" ? input.input.focus?.optionId : undefined;
      // Round 31 (B): the spec's situations and the vague ask, before anything reads the words as a yes or a search.
      if (!isInjection(said)) {
        try {
          // Round 32 (decision 0029): stages, shown-dishes memory, thinking and "is it spicy?" (r32.ts), first.
          const billCard = vs.bill?.optionId ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === vs.bill!.optionId) : undefined;
          // Part 5: a line that can't be read (it trails off, only fillers, or the recogniser was unsure): what was
          // understood and one either/or question. Never a confirm or an order; the cards stay on screen.
          const low35 = !!h35.viaVoice && (h35.voiceConfidence ?? 1) < 0.5;
          // Round 35: a quantity said while an order is in progress (confirm or open bill): a fresh confirm, same dishes.
          const qty35 = phoneOnly || low35 ? undefined : (pending35(said) ?? (inProgress35() ? qtyTurn35(said) : buyTurn35(said)));
          if (qty35) { p31 = { reply: qty35 }; qtyHandled35 = true; }
          // Round 36 (decision 0032): the search family, browsing and unclear speech, answered from the order state.
          // Never with an order in progress (confirm or bill), a dish sheet open, or a line the recogniser was unsure of.
          let t36: Pre36 | undefined;
          if (!qty35 && !phoneOnly && !low35 && read36 && OWN36.has(read36.intent) && gate36(read36.intent, said) && !ctx35.confirmOpen && !ctx35.billOpen && !vs.bill && !focusId && !isThinking34(said) && !isNotNow34(said)) {
            const w36 = wishesOf(state);
            const snap36 = JSON.stringify(w36);
            const lang36 = langOf(said);
            if (lang36) s31(state).lang = lang36;
            try {
              t36 = turn36(ctx, { said, before: wishesBefore36, w: w36, intent: read36.intent, foods: read36.foods, hi: s31(state).lang === "hi", turn: turnNow36, screen: screenBefore, prevText: talkState.lastText });
            } catch (e) {
              askFault("turn36", e);
              Object.assign(w36, JSON.parse(snap36));
              t36 = undefined;
            }
            if (t36) {
              p31 = { reply: t36.reply };
              own36 = true;
              w36.own36 = turnNow36;
              clearTurn35(state);
            }
          }
          const unclear35 = !t36 && !qty35 && !phoneOnly && !isThinking34(said) && !isNotNow34(said) && (trailsOff35(said, h35) || low35);
          const count35 = !t36 && !unclear35 && !phoneOnly ? countAsk35(said, h35, s31(state).lang === "hi") : undefined;
          if (count35 || unclear35) held35 = true;
          if (count35) p31 = { reply: { text: count35, spoken: spokenOf34(count35), suggestions: ["For two", "For four"] }, keep: true };
          else if (unclear35) {
            // Fillers carry no language ("woh", "umm"): the chat's language stays as it was.
            const u = unclearReply35(state, said, {
              turn: s24(state).turn ?? 0,
              hi: s31(state).lang === "hi",
              cards: screenBefore.map((c) => ({ name: (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "") })),
              confirmOpen: ctx35.confirmOpen || ctx35.billOpen,
              lowConfidence: low35,
            });
            p31 = { reply: { text: u.text, spoken: spokenOf34(u.text), suggestions: u.suggestions }, keep: true };
            // At a confirm, the question said back asks the same yes ("Shall I place it, or change something?"):
            // the confirm stays open for the next clear answer (nothing was placed on this turn).
            if (ctx35.confirmOpen && m35) (m35 as { turn?: number }).turn = s24(state).turn ?? 0;
          } else if (!t36) clearTurn35(state);
          if (!p31 && !qty35) p31 = (phoneOnly ? undefined : pre32(ctx, said, { billOpen: !!vs.bill, billCard, focusId, now: now() })) ?? pre31(ctx, said, { askBefore: askBefore29, baseNote: base30Note, billOpen: !!vs.bill, phoneOnly, focusId, now: now() });
          if (p31?.rewrite) {
            raw = said = p31.rewrite;
            inp = { ...inp, text: raw };
          }
        } catch (e) {
          askFault("pre31", e);
          p31 = undefined;
        }
      }
      // Round 36: its replies are already short, true and from the order state; the older rewriting layers would
      // change the cards (three, not six) or the words. Only the bookkeeping every turn needs runs for them.
      if (own36 && p31?.reply) {
        let r36 = p31.reply;
        scopeSeen = "food";
        // The saved-allergy note, once a chat, folded into the sentence that names the pick (Part 4.2).
        if (r36.options?.length && !r36.closest) {
          const top = r36.options[0]!;
          const name = (top.dishes[0]?.name ?? top.headline).replace(/\s*\([^)]*\)\s*$/, "");
          const xs = split34(r36.text);
          const at = xs.findIndex((x) => x.includes(name) && /\.$/.test(x));
          const note = at >= 0 ? allergyNote36(state, [...customer.tasteProfile.allergens, ...wishesOf(state).allergens], s31(state).lang === "hi") : undefined;
          if (note) {
            xs[at] = `${xs[at]!.replace(/\.$/, "")}, ${note}.`;
            const text = xs.join(" ");
            r36 = { ...r36, text, spoken: spokenOf34(text) };
          }
        }
        if (r36.options?.length) {
          const todo = r36.options.filter((o) => !o.match);
          if (todo.length) {
            const w = wishesOf(state);
            annotateTrust(tools, todo, { budgetPaise: w.budget?.maxPaise, people: 1, jain: w.jain, vegan: w.vegan });
            refreshReasons(r36.options);
          }
          state.lastCards = r36.more ? [...screenBefore, ...r36.options] : r36.options;
          recordShown(tools, r36.options);
          // An advisor answer on screen (decision 0013): hero first, so "Not this", "why this?" and "the second one" read it.
          if (!r36.closest) {
            const a = adv(state);
            a.list = true;
            // Reasons from data on every card (the "Why this?" answer and the reason row read them).
            if (r36.more) reasonsOnBatch(ctx, r36);
            else reasonsOnly(ctx, r36.options);
            a.heroStreak = 0;
            a.why = undefined;
            a.onePickId = undefined;
            a.count = undefined;
            a.chips = r36.suggestions;
          }
          const s = s32(state);
          s.shown = [...new Set([...(s.shown ?? []), ...r36.options.flatMap((c) => c.dishes.map((d) => d.dishId))])].slice(-200);
          s.shownNames = [...new Set([...(s.shownNames ?? []), ...r36.options.map((c) => (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "").toLowerCase())])].slice(-100);
          // The request the older layers refine next ("the less spicy one", "cheaper"): this message's own parse
          // for a new food, else the one before with the limits of the order state.
          const w = wishesOf(state);
          const base = (read36?.intent === "find" || read36?.intent === "switch") && req36?.kind === "order" ? req36 : ((state.lastRequest as ParsedRequest | undefined) ?? requestOf36(w));
          if (base) state.lastRequest = { ...base, ...(w.budget?.maxPaise ? { budgetPaise: w.budget.maxPaise } : { budgetPaise: undefined }) };
        }
        trackPage(state, r36);
        // The total said ("₹265 in total"): the fee promise is kept (decision 0011 R6), never said again as a line.
        if (/₹[\d,]+ (?:in total|total)|total ₹/.test(r36.text)) (talk(state) as { feeSaid?: boolean }).feeSaid = true;
        // The closing question said (round 31): the next reply, of any layer, does not ask it again.
        {
          const q = /[^.?!]*\?\s*$/.exec(r36.text)?.[0]?.trim();
          s31(state).close = q ? { line: q, turn: s24(state).turn ?? 0 } : undefined;
        }
        // The thread (decision 0010) follows these cards too: "the second one", "Not this", "why this?" work on them.
        try {
          syncThread(ctx, inp.type, r36, requestBefore);
          const th = state.thread as Thread | undefined;
          if (th) r36 = { ...r36, thread: anchorOf(th) };
        } catch (e) {
          askFault("syncThread36", e);
        }
        noteOffer(state, r36);
        try {
          noteNamed(ctx, r36, []);
        } catch (e) {
          askFault("noteNamed", e);
        }
        return endTurn36(r36);
      }
      // Round 24 (0019 #1): every offer waits for its answer. A yes ("yeah sure", "go ahead", "that one", "haan
      // order kar do") right after a reply with a clear pick opens the bill for it (never pays: only a typed PIN does).
      let yes24: AgentReply | undefined;
      let place24: AgentReply | undefined;
      payToo = saysPayToo(said);
      // Guillermo (round 24): "Same as last time for 2, pay by UPI" with an unpaid bill open is a new order in one
      // sentence: it opens its own bill (replacing the open one) and then UPI. The open bill is never paid for it.
      if (payToo && vs.bill) vs.bill = undefined;
      if (!p31?.reply) {
        const st = s24(state);
        // Round 33 (decision 0030): a dish shown in this chat, ordered by name or pointed at: its confirm sentence.
        if (p31?.order) yes24 = orderCard(p31.order);
        const o20 = r20(state).offer;
        const pending20 = !!o20 && o20.turn === (talkState.turns ?? 0) - 1;
        // Review (Carmack, round 30): right after "The X, or the Y?" (an over-budget closest and an in-budget one), a
        // dish named or a position orders that one; a bare yes asks which one. Never the over-budget one by default.
        if (!yes24 && !vs.bill && inp.type === "text") {
          try {
            const w = which30(ctx, said, orderRef(said));
            if (w?.order) yes24 = orderCard(w.order);
            else if (w?.reply) {
              yes24 = w.reply;
              whichAsked = true;
            }
          } catch (e) {
            askFault("which30", e);
          }
        }
        // Review (Carmack, round 30): a new "no rice" while the bill is open for a rice dish: say so and offer to change
        // it (never "pay" for it). "Yes" next turn looks again without it; anything else goes on as before.
        if (!yes24 && vs.bill && inp.type === "text") {
          try {
            const bc = vs.bill.optionId ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === vs.bill!.optionId) : undefined;
            const ids = [...(vs.bill.conf?.lines ?? []).map((l) => l.dishId), ...(bc?.dishes ?? []).map((d) => d.dishId)];
            const dishes = ids.map((id) => tools.dish(id)).filter((d): d is NonNullable<typeof d> => !!d);
            const hit = base30Note?.changed && base30Note.read.not.length ? billBreaks(state, dishes) : undefined;
            const t0 = changeOffer(state);
            if (hit) {
              const base = hit.base === "vegetable" ? "vegetables" : hit.base;
              const text = `Your ${hit.name} has ${base}. Want something without ${base} instead?`;
              yes24 = { text, spoken: text, suggestions: [`Yes, without ${base}`, "Keep it"] };
              changeOffer(state, st.turn ?? 0);
            } else if (t0 !== undefined && t0 === (st.turn ?? 0) - 1 && (isAffirm(said) || /\b(?:yes|change|without|instead|something else)\b/i.test(said)) && !/\bkeep\b/i.test(said)) {
              changeOffer(state, -10);
              const billed = new Set(dishes.map((d) => d.id));
              vs.bill = undefined;
              const lr = (state.lastRequest as ParsedRequest | undefined) ?? { kind: "order", keywords: [], allergens: [] };
              const ex = [...new Set([...(lr.excludeDishIds ?? []), ...billed])];
              let r = replyForRequest(ctx, { ...lr, kind: "order", excludeDishIds: ex } as ParsedRequest);
              // The dish itself cannot be had without it ("veg biryani" without rice): the same ask with the dish let go, said.
              const food = lr.dishForms?.[0] ?? lr.kindAsk?.label ?? lr.keywords?.[0];
              if (!r.options?.length && food) {
                // With no budget, time or head count to keep: three named picks without it (a clear pick, so "order it" works).
                const free = !lr.budgetPaise && !lr.maxEtaMin && !(lr.people && lr.people > 1) && !lr.spice;
                const r2 = (free ? basePicks(ctx, lr.meal) : undefined) ?? replyForRequest(ctx, { ...lr, kind: "order", keywords: [], dishForms: undefined, kindAsk: undefined, named: undefined, exact: undefined, excludeDishIds: ex } as ParsedRequest);
                if (r2.options?.length) r = { ...r2, text: `No ${food} without ${(state.notMadeFrom ?? []).join(" or ")} right now. ${r2.text}` };
              }
              yes24 = r.options?.length ? sayNo(state, r, false) : { text: `Nothing fits that with ${noWordsOf(state)} right now. Want me to look for something else?`, suggestions: ["Something else"] };
            }
          } catch (e) {
            askFault("billBase", e);
          }
        }
        if (!yes24 && !vs.bill && !pending20 && st.pick && st.pick.turn === (st.turn ?? 0) - 1 && (isAffirm(said) || (yes26 && said === text25))) {
          // The pick on screen first; a card the customer has open (focus) wins over it.
          const card = yesCard(tools, () => (focusId ? currentCard(tools, focusId) : undefined));
          if (card) {
            yes24 = orderCard(card);
            if (log26 && !isAffirm(said)) log26.yes = true;
          }
        }
        // Round 28 (fix 5): "just order the biryani" with a chicken biryani as the pick: that pick's bill, never a new search.
        if (!yes24 && !vs.bill && !pending20 && st.pick && st.pick.turn === (st.turn ?? 0) - 1) {
          const named = orderNamed(said);
          const card = named ? yesCard(tools, () => (focusId ? currentCard(tools, focusId) : undefined)) : undefined;
          const dn = card ? (mainOf(tools, card)?.name ?? card.headline).toLowerCase() : "";
          if (card && named && named.split(" ").every((w) => new RegExp(`\\b${w.replace(/s$/, "")}`).test(dn))) yes24 = orderCard(card);
        }
        // Carmack (round 28): only a phone number: not needed, and the offer stays open (never a yes).
        if (phoneOnly && !yes24) {
          const cards = (state as { lastCards?: OptionCard[] }).lastCards ?? [];
          const card = st.pick && st.pick.turn === (st.turn ?? 0) - 1 && !vs.bill ? cards.find((c) => c.optionId === st.pick!.optionId) : undefined;
          const name = card ? (mainOf(tools, card)?.name ?? card.headline) : undefined;
          place24 = card
            ? { text: `Got it. I don't need your number here. ${offerLine(name!.replace(/^the /i, ""))}`, options: [card], pick: card.optionId, suggestions: ["Order this", "Something else"] }
            : { text: "Got it. I don't need your number here. What would you like to eat?", suggestions: DEFAULT_SUGGESTIONS };
        }
        // Round 28 (C): "the plain one is fine", "half portion is enough", "bada wala": a variant of the dish on screen.
        const va = !yes24 && !place24 && !vs.bill && !pending20 && st.pick && st.pick.turn === (st.turn ?? 0) - 1 ? variantAsk(said) : undefined;
        if (va) {
          const v = variantTurn(ctx, st.pick!.optionId, va);
          if (v) {
            // Carmack (round 28): a yes goes straight to the bill only for the card the customer saw. A different
            // size or kitchen is shown with its kitchen and price, and asked.
            if (va.yes && v.card.optionId === st.pick!.optionId) {
              const r = orderCard(v.card);
              yes24 = v.note && r.confirmation ? { ...r, text: `${v.note} ${r.text}` } : r;
            } else {
              const name = (mainOf(tools, v.card)?.name ?? v.card.headline).replace(/^the /i, "");
              const price = v.card.bill?.grandTotalPaise ? `, ${rupees(v.card.bill.grandTotalPaise)} all in` : "";
              place24 = { text: `${v.note ? `${v.note} ` : ""}The ${name} from ${v.card.restaurant.name}${price}.`, options: [v.card], pick: v.card.optionId, suggestions: ["Order this", "Something else"] };
            }
          }
        }
        // Round 24 (Steve): "the first one is fine, order": that card's bill (the page as shown), with or without a pick.
        // Round 26: a confident reader pick ("dusra wala mangwa do") when the rules see none.
        const refRules = !yes24 && !vs.bill ? orderRef(said) : undefined;
        // "2 kar do", "actually 3 of those": a quantity of the dish chosen, never the reader's "card 2".
        const qtyOnly = /^(?:(?:actually|umm+|um|uh|ok|okay|haan|achha|accha|acha|so|wait|then|no)\s+)*\d{1,2}(?:\s+(?:plates?|portions?|pieces?|pcs))?\s+(?:kar do|kardo|karo|kar dijiye|chahiye|de do|dedo|mangwa do|bhej do|please|of (?:those|these|them|it|that|this))$/.test(said.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\b(\w+)(?: \1\b)+/g, "$1").replace(/\s+/g, " ").trim());
        const ref = refRules ?? (!yes24 && !vs.bill && said === text25 && !qtyOnly ? pick26 : undefined);
        if (ref && !refRules && log26) log26.pick = ref;
        if (ref) {
          const ids = pageIds(state);
          const id = ref === -1 ? ids.at(-1) : ids[ref - 1];
          const card = id ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === id) : undefined;
          if (card) yes24 = orderCard(card);
        }
        // Round 24 (Steve): "the veg one from there", "order from that place": the kitchen just named (the places
        // listed) or shown (the pick's kitchen), with the qualifier picking the dish there; "order" opens its bill.
        const pr = !yes24 ? placeRef(said) : undefined;
        if (pr) {
          const places = r20(state).places ?? [];
          const pk = st.pick ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === st.pick!.optionId) : undefined;
          const rid = places[0]?.restaurantId ?? pk?.restaurant.id ?? ((state.lastCards ?? []) as OptionCard[])[0]?.restaurant.id;
          if (rid) {
            const q = pr.rest ? parseRequest(pr.rest, customer.tasteProfile.spiceLevel) : undefined;
            const lr = state.lastRequest as ParsedRequest | undefined;
            const form = r20(state).placeForm || lr?.dishForms?.[0] || lr?.kindAsk?.label;
            const food = q?.keywords.length ? { keywords: q.keywords, dishForms: q.dishForms } : form ? { keywords: [form], ...(DISH_FORMS.has(form) ? { dishForms: [form] } : {}) } : { keywords: [] as string[] };
            // An allergen said in the qualifier ("the one with no gluten from there") holds on every try below.
            const req: ParsedRequest = { kind: "order", allergens: q?.allergens ?? [], ...food, ...(q?.diet ? { diet: q.diet } : {}), ...(q?.spice ? { spice: q.spice } : {}), ...(q?.light ? { light: true } : {}), ...(q?.budgetPaise ? { budgetPaise: q.budgetPaise } : {}), ...(q?.attrs ? { attrs: q.attrs } : {}), onlyRestaurantIds: [rid] };
            let r = replyForRequest(ctx, req);
            if (!r.options?.length && req.keywords.length) r = replyForRequest(ctx, { ...req, keywords: [], dishForms: undefined });
            // Nothing there fits the qualifier: that kitchen's best for the customer (diet kept), said plainly by the lead line.
            if (!r.options?.length) r = replyForRequest(ctx, { kind: "order", keywords: [], allergens: req.allergens, ...(req.diet ? { diet: req.diet } : {}), onlyRestaurantIds: [rid] });
            if (r.options?.length) {
              r20(state).places = undefined;
              const lead = r.options.find((o) => o.optionId === r.pick) ?? r.options[0]!;
              place24 = pr.order ? orderCard(lead) : { ...r, text: `At ${tools.restaurantName(rid)}: ${r.text.charAt(0).toLowerCase()}${r.text.slice(1)}` };
              if (pr.order) yes24 = place24;
            }
          }
        }
        // Round 26: "No X rated 4.4+ is open. Closest: Y at 4.2. Want it?" answered yes: Y's bill, the limit relaxed to Y's value.
        const bl = st25.blocked;
        if (!yes24 && !vs.bill && bl?.closest && bl.turn === (st.turn ?? 0) - 1 && (isAffirm(said) || (yes26 && said === text25))) {
          try {
            const q = tools.quote(tools.buildCart(bl.closest.restaurantId, bl.closest.lines).id);
            const card = tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, 1), "");
            state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), card];
            state.lastOptionIds = [card.optionId];
            const r = orderCard(card);
            if (r.confirmation) {
              yes24 = r;
              if (st25.ask) st25.ask = { ...st25.ask, [bl.key]: bl.value };
              st25.blocked = undefined;
            }
          } catch {
            // The card is gone or no longer allowed: the turn goes on as before.
          }
        }
        // Guillermo (round 24): a yes while a bill is open keeps that bill (shown again, same order). Never a new pick.
        if (!yes24 && vs.bill && isAffirm(said)) {
          const bc = vs.bill.optionId ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === vs.bill!.optionId) : undefined;
          const bn = bc ? (billName(tools, bc) ?? mainOf(tools, bc)?.name ?? bc.headline) : undefined;
          const the = bn ? (/^(?:the|a|an|\d)/i.test(bn) ? ` for ${bn}` : ` for the ${bn}`) : "";
          const line = `Your bill${the} is open: tap Pay with UPI, then type your PIN. Nothing is charged until you do.`;
          yes24 = { text: talkState.lastText === line ? `Still open, ready when you are: tap Pay with UPI and type your PIN.` : line, ...(vs.bill.conf ? { confirmation: vs.bill.conf } : {}), suggestions: ["Pay now", "Change it"] };
        }
        // Round 29 (Sahil's chat): the bill is open and "can you show me?": the order being placed, again (the bill, and
        // the card when it is still live). Never "outside my kitchen".
        if (!yes24 && vs.bill && (vs.bill.conf || vs.bill.optionId)) {
          const bc = vs.bill.optionId ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === vs.bill!.optionId) : undefined;
          const names = [...(bc?.dishes ?? []).map((d) => d.name), ...(vs.bill.conf?.lines ?? []).map((l) => tools.dish(l.dishId)?.name ?? "")].join("|");
          if (showAgain(said, names)) {
            const bn = bc ? (billName(tools, bc) ?? mainOf(tools, bc)?.name ?? bc.headline) : undefined;
            const what = bn ? (/^(?:the|a|an|\d)/i.test(bn) ? bn : `the ${bn}`) : "your order";
            const total = vs.bill.conf?.bill.grandTotalPaise ?? bc?.bill.grandTotalPaise;
            yes24 = {
              text: (() => {
                const again = !!talkState.lastText?.startsWith("Here it is: ");
                return `${again ? "Still open: " : "Here it is: "}${what}${bc ? ` from ${bc.restaurant.name}` : ""}${total ? `, ${rupees(total)} all in` : ""}. ${again ? "Tap" : "Your bill is open: tap"} Pay with UPI, then type your PIN.`;
              })(),
              ...(vs.bill.conf ? { confirmation: vs.bill.conf } : bc ? { options: [bc], pick: bc.optionId } : {}),
              suggestions: ["Pay now", "Change it"],
            };
          }
        }
        // Round 30: details or "is it for one or two?" about a dish this chat named; a vague ask gets the kinds of food.
        if (!yes24 && !place24 && !vs.bill && !phoneOnly) {
          try {
            p30 = followUp30(ctx, said, focusId);
            if (!p30 && base30Note && !isInjection(said)) p30 = base30(ctx, said, base30Note);
            if (!p30 && !isInjection(said)) {
              const meal = vagueMeal(ctx, said, now());
              if (meal) p30 = kindsReply(ctx, said, meal);
            }
          } catch (e) {
            askFault("pre30", e);
            p30 = undefined;
          }
        }
        // Round 29 (Sahil): "show me", "the 272 burger is fine", "just for myself", "does it have paneer? is it 4+?".
        if (!yes24 && !place24 && !vs.bill && !phoneOnly && !p30) {
          try {
            p29 = turn29(ctx, said, { question: !!parsed25?.question, askBefore: askBefore29 });
            if (p29?.order) {
              yes24 = orderCard(p29.order);
              p29 = undefined;
            }
          } catch (e) {
            askFault("turn29", e);
            p29 = undefined;
          }
        }
        // Round 24 (0019 #6): "the burger I had last time": that past order's dish, quoted now; none: say so, then search.
        const pm = yes24 ? undefined : pastMention(said);
        if (pm) {
          const hist = [...customer.orderHistory].sort((a, b) => b.placedAt.localeCompare(a.placedAt));
          let hit: { dishId: string; when: string } | undefined;
          for (const o of hist) {
            const l = o.lines.find((x) => {
              const d = tools.dish(x.dishId);
              return !!d && (namesDish(pm, d.name) || d.name.toLowerCase().includes(pm.toLowerCase()));
            });
            if (l) {
              hit = { dishId: l.dishId, when: new Date(o.placedAt).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) };
              break;
            }
          }
          const d = hit ? tools.dish(hit.dishId) : undefined;
          const card = d && isSafe(d, customer, state) ? cardForDish(d.id) : undefined;
          if (card && d) {
            state.lastOptionIds = [card.optionId];
            yes24 = { text: `${pastLine(d.name, tools.restaurantName(d.restaurantId), hit!.when)} Here it is again at today's price, ${rupees(card.bill.grandTotalPaise)} all in.`, options: [card], pick: card.optionId, runnerUps: [], suggestions: ["Something like it"] };
          } else {
            pastNote = d ? `The ${d.name} you had isn't available right now (sample data).` : `I don't see ${/^(?:a|an|the) /.test(pm) ? pm : `a ${pm}`} in your past orders (sample data).`;
            raw = pm;
            inp = { ...inp, text: raw };
          }
        }
        // Round 24 (Steve, after the holdout): "no, breakfast-type stuff" is "No. Breakfast": the comma ends the no,
        // and the rest is a new ask for a meal or a food (never read as "no breakfast").
        const noThen = yes24 ? undefined : /^\s*(?:no+|nah|nope|nahi|naah)\s*[,.!;:-]+\s*(.+)$/i.exec(said);
        if (noThen && noThen[1]!.trim().split(/\s+/).length <= 6 && !/\b(?:not|no|without|don'?t|nahi|never|else|other|order|pay|like|love|want|go|book|same)\b/i.test(noThen[1]!)) {
          const rest = parseRequest(noThen[1]!, customer.tasteProfile.spiceLevel);
          if (rest.meal || rest.dishForms?.length || rest.kindAsk) {
            raw = `actually ${noThen[1]!.trim()}`;
            said = raw;
            inp = { ...inp, text: raw };
          }
        }
        // Round 24 (0019 #2): short replies act on the pick on screen. "same but 2" is that many of it; "no not
        // masala, plain" is the same dish the other way ("plain dosa"), a fresh search.
        if (!yes24 && screenBefore.length && !inp.focus) {
          const sb = sameButN(said) ?? headCountEdit(said, (state.lastRequest as ParsedRequest | undefined)?.people);
          const cur = sb ? undefined : currentCard(tools, focusId);
          const lr24 = state.lastRequest as ParsedRequest | undefined;
          const sw = cur ? variantSwap(said, mainOf(tools, cur)?.name ?? cur.headline, lr24?.dishForms?.[0]) : undefined;
          if (sb || sw) {
            raw = (sb ?? sw)!;
            inp = { ...inp, text: raw };
            if (sw) {
              state.thread = undefined;
              // "no not veg, chicken": the veg choice made in this chat is lifted; the profile's diet still holds in code.
              if (state.dietOverride && /\b(?:not|no|nahi)\s+(?:the\s+)?veg\b/.test(words20(said)) && !/^veg\b/.test(sw)) state.dietOverride = undefined;
            }
          }
        }
      }
      // Round 19 (0008 #7): wanting onion or garlic rules out Jain picks for the thread; the rest still applies.
      if (!yes24 && !p31?.reply && wantsOnion(said) && !isAddEdit(said, screenBefore.length)) {
        vs.notJain = true;
        const lr = state.lastRequest as ParsedRequest | undefined;
        if (lr?.jain) state.lastRequest = { ...lr, jain: undefined };
        const th = getThread(tools);
        if (th?.request.jain) th.request = { ...th.request, jain: undefined };
        const keep = onionRest(raw);
        const before = state.lastRequest as ParsedRequest | undefined;
        const kept = keep ? parseRequest(keep, customer.tasteProfile.spiceLevel) : undefined;
        // Food words that only repeat the ask on screen ("…burger…") keep that ask (its heat, budget, refusals).
        const sameFood = !!kept && !!before && kept.keywords.every((k) => before.keywords.includes(k) || !!before.dishForms?.includes(k));
        if (kept?.keywords.length && !sameFood) {
          raw = keep;
          inp = { ...inp, text: raw };
        } else if (before && (before.keywords.length || before.dishForms?.length)) {
          // The same ask (food, heat, budget, refusals) with the Jain picks out, and "something else": never
          // the pick that was on screen as the hero again (Steve, round 19 review).
          onionTurn = true;
          const heroBefore = currentCard(tools, focusId);
          const heroDish = heroBefore ? mainOf(tools, heroBefore)?.id : undefined;
          const excludeDishIds = heroDish ? [...new Set([...(before.excludeDishIds ?? []), heroDish])] : before.excludeDishIds;
          pre = replyForRequest(ctx, { ...before, jain: undefined, cheaper: undefined, different: undefined, anything: undefined, ...(excludeDishIds ? { excludeDishIds } : {}) });
        } else {
          raw = "something with onion";
          inp = { ...inp, text: raw };
        }
      }
      // Round 19 (0008 #8): "I don't want this", "not this one", "no" after a pick: the current card is refused
      // for the thread (by name, any kitchen), and the hero's Not this runs.
      const afterPick = !!adv(state).list && screenBefore.length > 0;
      const refusedCur = !inp.focus && refusesCurrent(said, afterPick) ? currentCard(tools, focusId) : undefined;
      const refusal = (lines: readonly string[]): AgentReply => {
        const text = rotate(lines, talkState.lastRefusal, talkState.turns ?? 0);
        talkState.lastRefusal = text;
        refused = true;
        // Mid-thread on an advisor answer, the chips continue it (the same chips the answer carried).
        const kept = adv(state).list && screenBefore.length ? adv(state).chips : undefined;
        return { text, suggestions: kept?.length ? kept.slice(0, 3) : foodChips(tctx) };
      };
      const hasCards = screenBefore.length > 0;
      // Round 22: a turned-down dish asked for by name is the customer's call: shown this turn, with a note.
      const askedAvoid = yes24 || p31?.reply ? [] : askedForAvoided(tools, said);
      if (askedAvoid.length) {
        state.avoidAllowed = new Set(askedAvoid.map((a) => a.id));
        avoidNote = `You'd turned down the ${askedAvoid[0]!.name} earlier; here it is since you asked.`;
        // A fresh search for that dish, never "still my pick" on the old thread.
        state.thread = undefined;
      }
      // Round 23 B (0017 #4-7, #10): reorder, kitchen trust, compare, money and the pay moment, honest answers.
      if (!yes24 && !p31?.reply && !onionTurn && !bareGreeting && !isInjection(raw)) {
        tb = turn23b({ ...ctx, now: now(), focusId, choose: rctx.choose }, said, raw, { conf: vs.bill?.conf, hasCards });
        if (tb?.rewrite) {
          raw = tb.rewrite;
          inp = { ...inp, text: raw };
        }
      }
      // Round 22: counts, the one question for a word that spans kinds or a party, and the answers to them.
      if (!yes24 && !p31?.reply && !onionTurn && !bareGreeting && !isInjection(raw) && !inp.focus && !tb?.reply) {
        t22 = turn22(ctx, raw);
        if (t22?.rewrite) {
          raw = t22.rewrite;
          inp = { ...inp, text: raw };
        }
        if (!t22?.reply) {
          t23 = turn23a(ctx, raw, { screen: screenBefore, focusId });
          if (t23?.rewrite) {
            raw = t23.rewrite;
            inp = { ...inp, text: raw };
          }
        }
      }
      const generalPath = (): void => {
        const apply = (small: Small): boolean => {
          if (!small) return false;
          if ("reply" in small) pre = small.reply;
          else if ("times" in small) pre = orderCardTimes(tools, small.times.optionId, small.times.qty);
          else swapped = small.input;
          return true;
        };
        const small = smallIntent(tctx, raw) ?? ((pre = serviceIntent(tctx, raw)) ? { reply: pre } : undefined);
        if (!apply(small)) {
          let matcher: FuzzyMatcher | undefined;
          const sc = scope(raw, { hasThread: !!state.thread && hasCards, menuHas: (w) => (matcher ??= languageContext(tools, now()).matcher!).has(w) });
          scopeSeen = sc.scope;
          if (sc.scope === "off") pre = refusal(sc.creative ? creativeLines(sc.creative) : REFUSAL_LINES);
          else if (sc.meta) pre = { text: META_LINE, suggestions: foodChips(tctx) };
          else if (sc.smalltalk) pre = { text: rotate(SMALLTALK_LINES, talkState.lastText, talkState.turns ?? 0), suggestions: foodChips(tctx) };
          else {
            // Mixed: only the food part goes on; the rest is never touched. The food part gets the small
            // intents too ("who won? also add the first one" is a pick).
            const food = sc.scope === "mixed" && sc.foodText ? sc.foodText : raw;
            if (food !== raw) inp = { ...(inp as Extract<ChatInput, { type: "text" }>), text: food };
            if (food === raw || !apply(smallIntent(tctx, food))) pre = foodIntent(tctx, food);
          }
        }
      };
      if (p31?.reply) {
        pre = p31.reply;
        scopeSeen = "food";
        own29 = advisorRouted = true;
        if (p31.keep) keepScreen = true;
        if (p31.turnedDown?.length) turnedDown = p31.turnedDown;
      } else if (yes24) {
        pre = yes24;
        scopeSeen = "food";
        voiceRouted = keepScreen = advisorRouted = true;
        if (whichAsked) own29 = true;
      } else if (place24) {
        pre = place24;
        scopeSeen = "food";
      } else if (onionTurn) {
        scopeSeen = "food";
      } else if (isInjection(raw)) {
        pre = refusal(INJECTION_LINES);
        scopeSeen = "injection";
      } else if (p30) {
        pre = p30.reply;
        scopeSeen = "food";
        own29 = advisorRouted = true;
        if (p30.about) {
          vs.about = p30.about;
          state.lastAsked = { dishId: p30.about.dishId, restaurantId: tools.dish(p30.about.dishId)?.restaurantId ?? "" };
          keepAsked = true;
        }
      } else if (p29) {
        pre = p29.reply;
        scopeSeen = "food";
        own29 = advisorRouted = true;
      } else if (tb?.reply) {
        pre = tb.reply;
        scopeSeen = "food";
        t20 = { reply: tb.reply, own: tb.own, keep: tb.keep, lead: tb.lead };
        if (tb.keep) keepScreen = true;
        advisorRouted = true;
        if (tb.reply.act) voiceRouted = true;
      } else if (t22?.reply) {
        pre = t22.reply;
        scopeSeen = "food";
      } else if (t23?.dismiss) {
        const a = adv(state);
        const c = screenBefore.find((x) => x.optionId === t23!.dismiss!.optionId)!;
        a.rejected = [...(a.rejected ?? []).filter((r) => r.key !== cardKey(tools, c)), { key: cardKey(tools, c), name: t23.dismiss.name }];
        rejectedSaid = t23.dismiss.name;
        turnedDown = t23.dismiss.turnedDown;
        swapped = { type: "dismiss", optionId: t23.dismiss.optionId };
        scopeSeen = "food";
      } else if (t23?.reply || t23?.rewriteReq) {
        pre = t23.reply ?? replyForRequest(ctx, t23.rewriteReq!);
        own23 = !!t23.own;
        scopeSeen = "food";
      } else if (!bareGreeting && (t20 = turn20({ ...ctx, now: now(), focusId }, raw, { hasCards, countAsked: !!countAsked }))) {
        // Round 20 (0009): places, sorts, more of the same, the yes to "the others", categories, reviews, past
        // orders, why this order, and the honest "no offers". In code, ₹0; every card from the planner and a quote.
        pre = t20.reply;
        scopeSeen = "food";
        if (t20.keep) keepScreen = advisorRouted = true;
        if (t20.more) advisorRouted = true;
      } else if ((pre = voiceTurn(said, focusId))) {
        scopeSeen = "food";
        keepScreen = advisorRouted = true;
      } else if (refusedCur) {
        const d = mainOf(tools, refusedCur);
        const name = d?.name ?? refusedCur.headline;
        const a = adv(state);
        a.rejected = [...(a.rejected ?? []).filter((r) => r.key !== cardKey(tools, refusedCur)), { key: cardKey(tools, refusedCur), name }];
        // Round 29b: "no not that, something not chinese" refuses the card and asks again in one breath: the card
        // stays out and the rest of the sentence is the request, never the next card on screen (it may be Chinese).
        const rest = /\b(?:something|anything)\b.*$/i.exec(said)?.[0] ?? "";
        const pr = rest ? parseRequest(rest, tools.customer.tasteProfile.spiceLevel) : undefined;
        if (pr?.kind === "order" && (pr.excludeKeywords?.length || pr.excludeCuisines?.length)) {
          state.dismissed ??= new Set();
          state.dismissed.add(cardKey(tools, refusedCur));
          for (const id of rejectedIdsFor(tools, name, screenBefore, refusedCur)) state.avoidDishIds!.add(id);
          rejectCont = { said: name };
          raw = rest;
          inp = { ...inp, text: raw } as typeof inp;
          if (!(pre = advisorTurn(raw, hasCards))) generalPath();
        } else {
          rejectedSaid = name;
          turnedDown = rejectedIdsFor(tools, name, screenBefore, refusedCur);
          swapped = { type: "dismiss", optionId: refusedCur.optionId };
        }
      } else if (focused) {
        const sc = scope(raw, { hasThread: true });
        scopeSeen = sc.scope;
        if (sc.scope === "off") pre = refusal(sc.creative ? creativeLines(sc.creative) : REFUSAL_LINES);
        else if (sc.scope === "mixed" && sc.foodText) inp = { ...inp, text: sc.foodText };
      } else if (isSafetyAsk(raw, hasCards)) {
        // A safety question about the screen runs before every other follow-up.
        pre = safetyReply(tctx, raw);
      } else if (bareGreeting) {
        // Round 16 §5: "hi" with a thread goes back to it; with none, the cold-start question.
        pre = greetingReply(ctx, now());
        // Round 20 (0009 #2): a warm invite, never a list nobody asked for.
        if (pre.ask && !pre.options?.length) pre = { ...pre, text: `${isUnfinished(input.input.type === "text" ? input.input.text : "") ? "I'm listening." : "Hi!"} ${pre.text}`, ...(pre.spoken ? { spoken: `${isUnfinished(input.input.type === "text" ? input.input.text : "") ? "I'm listening." : "Hi!"} ${pre.spoken}` } : {}) };
      } else if (!countAsked && (rejected = (() => {
        const ra = rejectAsk(raw);
        // Round 29: "remove the bread" with a bread on the card is an edit of the card (edit.ts), not a dish refused by name.
        const course = ra ? ({ bread: "bread", breads: "bread", dessert: "dessert", sweet: "dessert", drink: "drink", side: "side" } as Record<string, string>)[ra.name.replace(/^the /, "")] : undefined;
        if (course && screenBefore.some((c) => c.dishes.some((d) => tools.dishCourse(d.dishId) === course))) return undefined;
        return ra ? rejectNamed(ctx, { ...ra, rest: rejectRest(raw, ra.name) }) : undefined;
      })())) {
        // Round 18 (0007 #8): a dish refused by name comes off (the hero's Not this when it is the hero) and
        // stays out for the thread; already gone: say so, and "recommend me other" shows the next ones.
        rejectedSaid = rejected.said;
        {
          const onScreen = rejected.optionId ? screenBefore.find((c) => c.optionId === rejected!.optionId) : undefined;
          turnedDown = rejectedIdsFor(tools, rejected.said, screenBefore, onScreen);
        }
        if (rejected.optionId) swapped = { type: "dismiss", optionId: rejected.optionId };
        else if (rejected.continueWith !== undefined) {
          // Round 19 (0008 #8): refused by name though not on screen: it stays out, and the rest of the
          // sentence ("some other burger") is the request.
          rejectCont = { said: rejected.said };
          rejectedSaid = undefined;
          raw = rejected.continueWith;
          inp = { ...inp, text: raw };
          if (!(pre = advisorTurn(raw, hasCards))) generalPath();
        } else {
          pre = rejected.reply;
          if (pre?.more) advisorRouted = true;
        }
      } else if ((pre = advisorTurn(raw, hasCards))) {
        // Round 16: one pick, counts of one, "Why this?", "Show 2 others", the cold start. ₹0, no model.
      } else generalPath();
      if (swapped) {
        saidReject = swapped.type === "dismiss";
        inp = swapped;
      }
      gateMs = Math.round((performance.now() - g0) * 100) / 100;
      for (const id of turnedDown) state.avoidDishIds!.add(id);
    }

    if (!allergiesConfirmed(customer)) {
      // Round 9: never asked about allergies -> no cards, no carts, only the question. Silence is never "none".
      state.lastOptionIds = [];
      reply = { text: ALLERGY_QUESTION };
    } else if (pre) {
      reply = pre;
    } else if (inp.type === "start_fresh" || (inp.type === "text" && isStartFresh(inp.text))) {
      // Round 13: ✕ "Start fresh" (or typed). The thread and the last request end here; the next turn starts clean.
      reply = startFresh(tools);
      // Round 34: the wish list starts clean too; diet, vegan, Jain and allergies stay (never relaxed silently).
      if (inp.type === "start_fresh") {
        const w0 = wishesOf(state);
        (state as { s24?: { wishes?: unknown } }).s24!.wishes = { ...emptyWishes(), allergens: w0.allergens, ...(w0.diet ? { diet: w0.diet } : {}), ...(w0.vegan ? { vegan: true } : {}), ...(w0.jain ? { jain: true } : {}) };
      }
    } else if (inp.type === "tweak") {
      if (!TWEAKS.includes(inp.tweak)) throw new AgentError("bad_request", "unknown tweak");
      const r = tweakReply(ctx, inp.tweak, state.lastCards as OptionCard[] | undefined);
      reply = r.reply;
      // Round 11 (decision 0008 §4): a reason chip after "Not this" re-ranks this request only. It never
      // teaches the profile, so its taste signal is dropped. Regular tweak chips keep learning as before.
      signal = state.reasonRowOffered ? undefined : r.signal;
    } else if (inp.type === "took") {
      reply = tookReply(ctx, inp.fields);
      state.tookShown = true;
    } else if (inp.type === "first_picks") {
      reply = firstPicksReply(ctx, now(), typeof inp.excludeDishId === "string" ? inp.excludeDishId : undefined);
    } else if (inp.type === "choose_option") {
      // Taps never touch the model.
      const opt = state.options.get(inp.optionId);
      if (!opt) {
        reply = { text: "That option has expired. Tell me what you'd like and I'll find fresh ones.", suggestions: DEFAULT_SUGGESTIONS };
      } else {
        try {
          reply = confirmationReply(tools, opt.quoteId, "Good choice.", opt.group);
          noteTap(state, `option ${inp.optionId}`);
          focusOption(tools, inp.optionId, "pick");
        } catch (e) {
          reply = { text: `Sorry, I couldn't get that ready: ${plainError(e)}. Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
        }
      }
    } else if (inp.type === "reorder_usual") {
      const usualId = inp.usualId;
      const u = tools.getUsuals().find((x) => x.id === usualId);
      if (!u) {
        reply = { text: "I couldn't find that usual any more. Tell me what you'd like instead.", suggestions: DEFAULT_SUGGESTIONS };
      } else {
        try {
          const cart = tools.buildCart(u.restaurantId, u.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })));
          const q = tools.quote(cart.id);
          reply = confirmationReply(tools, q.id, `Your usual from ${u.restaurantName}.`);
          noteTap(state, `reorder usual ${u.id}`);
        } catch (e) {
          reply = { text: `Sorry, your usual isn't available right now: ${plainError(e)}.`, suggestions: DEFAULT_SUGGESTIONS };
        }
      }
    } else if (inp.type === "remove_dish") {
      // A tap, so no model. Re-quote what is left; the removal is also a taste signal.
      const opt = state.options.get(inp.optionId);
      const q = opt ? state.quotes.get(opt.quoteId) : undefined;
      const goneId = inp.dishId;
      const gone = q?.lines.find((l) => l.dishId === goneId);
      if (!q) {
        reply = { text: "That option has expired. Tell me what you'd like and I'll find fresh ones.", suggestions: DEFAULT_SUGGESTIONS };
      } else if (!gone) {
        throw new AgentError("bad_request", "That dish is not on this option.");
      } else {
        signal = { type: "removed_dish", dishId: gone.dishId };
        const rest = q.lines.filter((l) => l.dishId !== gone.dishId);
        if (!rest.length) {
          reply = { text: `Removed ${gone.name}. Tell me what you'd like instead.`, suggestions: DEFAULT_SUGGESTIONS };
        } else {
          try {
            const nq = tools.quote(tools.buildCart(q.restaurantId, rest.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
            const card = tools.hydrateOption(nq.id, headlineFor({ lines: nq.lines }, 1), "");
            const last = state.lastRequest as ParsedRequest | undefined;
            annotateWhy(tools, [card], { budgetPaise: last?.budgetPaise, spice: last?.spice, people: last?.people ?? 1 });
            state.lastOptionIds = [card.optionId];
            reply = {
              text: `Without ${gone.name}: ${rupees(nq.bill.grandTotalPaise)} all in. Tap This one to order.`,
              options: [card],
              suggestions: ["Less spicy", "Cheaper", "Something else"],
            };
          } catch (e) {
            reply = { text: `Sorry, I couldn't re-price that: ${plainError(e)}. Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
          }
        }
      }
    } else if (inp.type === "order_dish") {
      // Round 11: "Order this" after an answer. Like tapping a card: opens the bill, never pays (G5).
      reply = orderDish(tools, inp.dishId, inp.qty);
    } else if (inp.type === "similar") {
      reply = similarReply(ctx, inp.dishId, inp.tweak);
    } else if (inp.type === "dismiss") {
      reply = dismissReply(ctx, inp.optionId, now());
      // Round 16 (0013, edge cases): Not this on the hero promotes runner-up 1; on a runner-up, 0007's slot swap.
      if (adv(state).list && screenBefore[0]?.optionId === inp.optionId && reply.replaces === inp.optionId) {
        reply = heroSwap(ctx, reply, inp.optionId);
        if (reply.pick && !reply.ask) {
          reply = { ...reply, suggestions: advisorChips(ctx, reply) };
          adv(state).chips = reply.suggestions;
        }
      }
      else adv(state).heroStreak = 0;
      if (rejectedSaid) reply = rejectLine(ctx, reply, rejectedSaid);
    } else if (inp.type === "undo_dismiss") {
      reply = undoReply(ctx, inp.optionId);
      reply = heroUndo(ctx, reply, inp.optionId);
    } else if (inp.type === "text" && state.lastAsked && isOrderIt(inp.text)) {
      // "order it" / "ye mangao" right after an answer: the dish answered about, same checks as the chip.
      // A dish the customer can't eat is never carted; typed words get a plain answer, not an error (G6).
      const d = tools.dish(state.lastAsked.dishId);
      const lc = state.lastClose;
      try {
        // Round 13: after a close on a card, "order it" opens that card's bill (sides included), the same ₹.
        if (lc?.optionId && lc.dishId === state.lastAsked.dishId && state.options.has(lc.optionId)) reply = rctx.choose(lc.optionId);
        else reply = orderDish(tools, state.lastAsked.dishId);
      } catch (e) {
        if (!(e instanceof AgentError) || !d) throw e;
        reply = {
          text: `I can't order ${d.name} for you: it doesn't fit your diet or allergies. Want something like it that does?`,
          actions: [{ label: "Something similar", input: { type: "similar", dishId: d.id, tweak: customer.tasteProfile.diet === "veg" && d.diet !== "veg" ? "veg" : "without_allergen" } }],
        };
      }
    } else if (inp.type === "text" && !inp.focus && threadFirst(tools, inp.text) && (routed = threadReply(rctx, inp.text, inp.focus))) {
      // Round 13: "the chicken one", "go back to the first one" point at a card in the thread: read them
      // before dish questions, so a word like "chicken" never resolves to a dish off the screen.
      reply = routed;
    } else if (inp.type === "text" && !inp.focus && (named = namedQuestionFocus(tools, inp.text))?.reply && isQuestionish(inp.text)) {
      // Round 13: "is the mutton one spicy?" names a card; several match or none does: ask, never guess.
      reply = named.reply!;
    } else if (inp.type === "text" && (answered = questionReply({ ...ctx, now: now() }, inp.text, inp.focus ?? (named?.focus && isQuestionish(inp.text) ? named.focus : undefined) ?? threadFocusFor(tools, inp.text)))) {
      // Round 11: dish answers run first, before picks, edits and every engine. ₹0, no model.
      // Round 13: "is it spicy?" with nothing open reads the thread's focus.
      reply = answered;
      focusAnswered(tools, reply);
    } else if (inp.type === "text" && (routed = threadReply(rctx, inp.text, inp.focus))) {
      // Round 13 (decision 0010 §2): follow-ups in the thread (more, compare, recommend, for N, unsure,
      // pronouns), before picks, edits and every engine, in every mode. ₹0, no model.
      reply = routed;
    } else if (inp.type === "text") {
      const text = inp.text.slice(0, 1000);
      // "1" / "the first one" picks a shown option in code in both modes.
      const parsed = parseRequest(text, customer.tasteProfile.spiceLevel);
      // Round 15: "the second one" is the 2nd card of the page on screen now, never the first list's.
      const pickId = parsed.kind === "pick" ? pageIds(state)[(parsed.pick ?? 1) - 1] : undefined;
      const pick = pickId ? state.options.get(pickId) : undefined;
      // Round 4: "spicier", "add a coke", "no naan", "one more", "cheaper" edit the cards on screen,
      // in code, in every mode (free, no model call). Picks only open the bill; nothing here pays.
      const edit = pick ? undefined : editReply({ tools, packagingPaise, prepMinutes, clock: now }, text);
      planned = !pick && !edit;
      if (pick) {
        state.pending = undefined;
        reply = confirmationReply(tools, pick.quoteId, "Done.", pick.group);
        noteTap(state, `option ${pickId} (in words)`);
        focusOption(tools, pickId!, "pick");
      } else if (edit) {
        reply = edit.reply;
        signal = edit.signal;
      } else if (setting === "claude") {
        const before = state.lastRequest as ParsedRequest | undefined;
        try {
          client ??= new Anthropic();
          const r = await hybridTurn(client, { tools, packagingPaise, prepMinutes, clock: now }, text, {
            lastOrderCuisine: lastOrderCuisine(customer.orderHistory[0]?.restaurantId),
            onPick: (n) => {
              const o = state.options.get(pageIds(state)[n - 1] ?? "");
              return o ? confirmationReply(tools, o.quoteId, "Done.", o.group) : undefined;
            },
          });
          reply = r.reply;
          usage = r.usage;
          turnMode = "llm";
          engine = "claude";
          escalated = r.escalated;
          calls = r.calls;
          writer = r.writer;
          signal = signalFor(r.intent.refinement === "cheaper", r.parsed);
        } catch (e) {
          fellBack = true;
          fallbackReason = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
          state.lastRequest = before;
          reply = rulesReply({ tools, packagingPaise, prepMinutes, clock: now }, text);
          signal = signalFor(true, mergeFollowUp(before, parseRequest(text, customer.tasteProfile.spiceLevel), text));
        }
      } else if (setting === "llm") {
        try {
          client ??= new Anthropic();
          const r = await llmTurn(client, model, tools, text);
          // The model is told budgets are hard caps; code makes sure (see capToBudget).
          reply = capToBudget(tools, r.reply, parsed.budgetPaise);
          if (reply.options?.length) annotateWhy(tools, reply.options, { budgetPaise: parsed.budgetPaise, spice: parsed.spice, people: parsed.people ?? 1 });
          usage = r.usage;
          turnMode = "llm";
          engine = "llm";
          if (reply.options) state.lastOptionIds = reply.options.map((o) => o.optionId);
        } catch (e) {
          fellBack = true;
          fallbackReason = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
          reply = rulesReply({ tools, packagingPaise, prepMinutes, clock: now }, text);
        }
      } else {
        const before = state.lastRequest as ParsedRequest | undefined;
        reply = rulesReply({ tools, packagingPaise, prepMinutes, clock: now }, text);
        signal = signalFor(true, mergeFollowUp(before, parseRequest(text, customer.tasteProfile.spiceLevel), text));
      }
    } else {
      throw new AgentError("bad_request", "unknown input type");
    }

    // Round 16 §6: "nothing to go on" with nothing on screen is the cold-start question (mood options, no cards).
    if (/^What are you in the mood for\? Tell me a dish/.test(reply.text) && !screenBefore.length) reply = moodAsk(ctx, now());

    // Round 9, "I took:": once per conversation, on the first order turn of a customer with no history, when the
    // sentence itself set something. Read by the language layer; allergens are never in it and never saved.
    if (planned && firstTimer && !state.tookShown && !reply.confirmation && allergiesConfirmed(customer)) {
      const parsed = parseRequest((inp as { text: string }).text.slice(0, 1000), customer.tasteProfile.spiceLevel);
      const took = planned ? tookFromRequest(parsed, customer.tasteProfile) : undefined;
      if (took && (reply.options?.length || /fits|closest/i.test(reply.text))) {
        reply = { ...reply, took };
        state.tookShown = true;
      }
    }
    if (inp.type !== "tweak" && inp.type !== "choose_option") state.tweaksSpent = [];
    // Round 11: undo lives until the next input of any other type; the reason row counts dismissals in a row;
    // "the dish we just talked about" lasts until the next non-question turn.
    if (inp.type !== "dismiss" && inp.type !== "undo_dismiss") {
      state.lastDismissal = undefined;
      state.dismissStreak = 0;
      adv(state).heroStreak = 0;
      adv(state).swap = undefined;
    }
    // A refusal keeps the conversation exactly where it was (Steve's call 3).
    if (!reply.answer && !reply.close && !refused && !keepAsked) state.lastAsked = undefined;
    if (saidReject && reply.text === "Here's another.") reply = { ...reply, text: "OK, not that one. Here's another." };
    state.reasonRowOffered = inp.type === "dismiss" && !!reply.actions?.some((a) => a.label === "Too spicy");
    const slotReply = inp.type === "dismiss" || inp.type === "undo_dismiss";
    // "Something else" picks re-run the slot's picks on a dismiss, never an older typed request.
    if (reply.options?.length && !slotReply && inp.type !== "similar") state.cardSource = inp.type === "first_picks" ? { kind: "first" } : { kind: "request" };

    // Round 25: the invariant. Every card meets every hard constraint in the Ask, and a message that carried one
    // gets a reply that acts on it. Otherwise search again under the Ask, or say honestly what blocks and offer to relax it.
    if (parsed25 && allergiesConfirmed(customer) && !reply.confirmation && !reply.act && !reply.confirm && !own29) {
      const before = reply;
      const snap = { lastOptionIds: [...state.lastOptionIds], options: new Map(state.options), lastRequest: state.lastRequest, ask: st25.ask, blocked: st25.blocked };
      let obeyed = reply;
      try {
        obeyed = obeyAsk(ctx, reply, parsed25, { said: said25, lastText: talkState.lastText, lastOfferId: lastOffer25, text: text25 });
      } catch (e) {
        askFault("obeyAsk", e);
        Object.assign(state, { lastOptionIds: snap.lastOptionIds, options: snap.options, lastRequest: snap.lastRequest });
        Object.assign(st25, { ask: snap.ask, blocked: snap.blocked });
        obeyed = before;
      }
      if (obeyed !== reply) {
        reply = obeyed;
        keepScreen = false;
      }
    }
    // Round 29 (Sahil): lead to the order. The dish ask and every limit hold (C), what was met is said back (B), and
    // "nothing fits" always comes with the closest card (D). Never on a routed answer, a refusal or an open bill.
    if (parsed25 && allergiesConfirmed(customer) && inp.type === "text" && !own29 && !refused && !keepScreen && !vs.bill && !t20 && !tb?.reply && !t22?.reply && !t23?.reply && !voiceRouted && !answered && !routed) {
      try {
        const r = post29(ctx, reply, { said: text25, saidConstraint: said25, question: !!parsed25.question, foodSaid: foodIn(text25), keys: parsed25.ops.map((x) => x.key) });
        if (r !== reply) {
          reply = r;
          own29 = true;
        }
      } catch (e) {
        askFault("post29", e);
      }
    }
    // Trust markers (decision 0004) on every card any path returns (edits, usuals, taps, the
    // Claude paths). Cards the rules engine already checked keep their checks and order.
    if (reply.options?.length) {
      const last = state.lastRequest as ParsedRequest | undefined;
      const people = Math.max(last?.people ?? 1, (last?.parts ?? []).reduce((n, p) => n + p.count, 0), 1);
      // Round 8: a group conversation keeps "who each dish is for" on every card, including cards made by
      // a talk edit or a "yes". A card where a diner with a need would have nothing for them is not shown.
      if (hasDietNeed(last?.parts) && reply.options.some((o) => !o.group)) {
        reply = { ...reply, options: groupCards(tools, reply.options, last!, people) };
        state.lastOptionIds = reply.options!.map((o) => o.optionId);
        if (!reply.options!.length) reply = { text: "That change would leave someone at the table without a dish that suits them, so I've kept it as it was. Want to try something else?", suggestions: ["Something else", "Cheaper"] };
      }
    }
    if (reply.options?.length) {
      const last = state.lastRequest as ParsedRequest | undefined;
      const people = Math.max(last?.people ?? 1, (last?.parts ?? []).reduce((n, p) => n + p.count, 0), 1);
      const todo = reply.options.filter((o) => !o.match);
      if (todo.length) {
        annotateTrust(tools, todo, { budgetPaise: last?.budgetPaise, spice: last?.spice, people, jain: last?.jain, vegan: last?.vegan });
        refreshReasons(reply.options);
      }
    }

    // Round 16 (decision 0013 §1, §3): a list becomes an answer: hero + 2 runner-ups (or exactly the N asked),
    // reasons from data on every card, the line names the pick and its top reason. Group cards keep their own
    // flow and get reasons only. "More" batches get reasons against the hero on screen.
    if (reply.options?.length && allergiesConfirmed(customer)) {
      const listLike = !t20?.own && !own23 && !own29 && !slotReply && !keepScreen && !reply.confirmation && !reply.more && !reply.close && !reply.answer && !reply.onePick && !reply.replaces && !reply.closest && inp.type !== "remove_dish";
      if (listLike && reply.options.some((o) => o.group)) {
        reasonsOnly(ctx, reply.options);
        adv(state).list = false;
      } else if (listLike) {
        reply = shapeList(ctx, reply, { count: countAsked && !countAsked.order ? countAsked.count : undefined, before: requestBefore as ParsedRequest | undefined, dietBefore, search: searched });
      } else if (reply.closest && !reply.spoken) {
        // Round 29 (rule D): the closest offer keeps its own words (never reshaped as a list), and is spoken as written.
        const c = reply.options.find((o) => o.optionId === reply.closest) ?? reply.options[0]!;
        const name = (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)/g, "");
        const why = /^[^.;]*?(?=[;.])/.exec(reply.text)?.[0] ?? "Nothing fits all of that";
        reply = { ...reply, spoken: spoken29(`${why}. The closest is the ${name} from ${c.restaurant.name}. Want it?`) };
      } else if (reply.more) {
        reasonsOnBatch(ctx, reply);
      } else if (!slotReply && !keepScreen && !reply.onePick) {
        adv(state).list = false;
      }
    }

    // Round 20: a place's dishes say where they are from; the "no offers" line leads its best-value list.
    if (t20?.prefix && reply.options?.length) reply = { ...reply, text: `${t20.prefix}${/^(?:Try|Go|My|How|Here|Top|Only|Same|Still|The)\b/.test(reply.text) ? reply.text.charAt(0).toLowerCase() + reply.text.slice(1) : reply.text}`, ...(reply.spoken ? { spoken: `${t20.prefix}${/^(?:Try|Go|My|How|Here|Top|Only|Same|Still|The|I'd)\b/.test(reply.spoken) && !/^I'd/.test(reply.spoken) ? reply.spoken.charAt(0).toLowerCase() + reply.spoken.slice(1) : reply.spoken}` } : {}) };
    // Review r20: "At Smash & Bun: my pick is the Vada Pav Burger" (the place said once, not "from Smash & Bun" again).
    const atPlace = t20?.prefix?.match(/^At (.+): $/)?.[1];
    if (atPlace && reply.options?.length) {
      const once = (t: string) => t.replace(` from ${atPlace}`, "");
      reply = { ...reply, text: once(reply.text), ...(reply.spoken ? { spoken: once(reply.spoken) } : {}) };
    }
    if (t20?.lead) reply = t20.lead(reply);
    else if (tb?.rewrite && tb.lead && reply.options?.length) reply = tb.lead(reply);

    // Round 9: tweak chips on option replies while the customer has no history; the cards are kept for the next tweak.
    if (reply.options?.length) {
      // A dismiss or undo changes one slot; the list on screen (kept in dismiss.ts) stays the source of truth.
      // Round 13: a "more" batch is appended under the list, so the cards on screen are the old ones plus these.
      if (!slotReply && !keepScreen) state.lastCards = reply.more && (routed || advisorRouted) ? [...screenBefore, ...reply.options] : reply.options;
      recordShown(tools, reply.options);
      // The reason row replaces the tweak chips on that reply, so a tap there is always a reason tap.
      if (firstTimer && !reply.actions?.some((a) => a.input?.type === "tweak")) {
        const tweaks = availableTweaks(tools, reply.options);
        if (tweaks.length) reply = { ...reply, tweaks };
      }
    }

    // Round 15 (decision 0011 §5): boilerplate once, rotating openers, one friend reason for the hero.
    if (reply.options?.length && !slotReply && !keepScreen && !own23 && !own29 && !reply.confirmation && !reply.pick) reply = toneList(tools, reply, now());
    // Round 22: the size a cake or pizza was planned at, said back (the quote shows the count; this says why).
    if (reply.options?.length && !slotReply && !keepScreen && !reply.confirmation && !reply.more) {
      const sz = sizeLine(tools, state.lastRequest as ParsedRequest | undefined, reply.options[0]);
      if (sz && /^For \d+:/.test(sz)) reply = { ...reply, text: reply.text.replace(/ These are for (?:\d+|two|three|four|five|six|seven|eight|nine|ten)\./, "") };
      if (sz && !reply.text.includes(sz)) {
        const at = reply.text.search(/(?<=[.!?])\s/);
        reply = { ...reply, text: at > 0 ? `${reply.text.slice(0, at)} ${sz}${reply.text.slice(at)}` : `${reply.text} ${sz}` };
      }
    }
    // Round 22: "dessert after biryani": biryani now; the dessert when they ask.
    if ((state.lastRequest as ParsedRequest | undefined)?.dessertLater && reply.options?.length && !reply.more && inp.type === "text") reply = { ...reply, text: `${reply.text} Say "dessert" when you're ready for one.` };
    // Round 23 A: the safety net (no unrelated pick, no dead end, no "Still on…" on a real turn), then what was said first.
    if (allergiesConfirmed(customer) && inp.type === "text" && input.input.type === "text") {
      reply = after23a(ctx, reply, { raw: (inp as { text: string }).text, screen: screenBefore, textTurn: true, routed: !!(own29 || routed || advisorRouted || voiceRouted || t20 || t22?.reply || t23?.reply || t23?.rewriteReq || answered || keepScreen) });
    }
    if (t23?.prefix && (reply.options?.length || reply.text)) reply = { ...reply, text: `${t23.prefix} ${reply.text}`, ...(reply.spoken ? { spoken: `${t23.prefix} ${reply.spoken}` } : {}) };
    if (reply.act?.kind === "order") {
      const bn = billName(tools, ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === (reply.act as { optionId?: string }).optionId));
      if (bn) reply = { ...reply, text: reply.text.replace(/^Opening the bill for the [^.]+?\./, `Opening the bill for ${bn}.`) };
    }
    // Round 23 (decision 0018): the group gate's warnings (breads, many of one dish), said once, in one line.
    {
      const g = reply.confirmation?.group ?? (reply.options?.find((o) => o.optionId === reply.pick) ?? reply.options?.[0])?.group;
      const wl = groupWarningLine(g);
      const saidW = ((state as unknown as { groupWarned?: string[] }).groupWarned ??= []);
      if (wl && !saidW.includes(wl) && !reply.text.includes(wl)) {
        reply = { ...reply, text: `${reply.text} ${wl}` };
        saidW.push(wl);
      }
    }
    trackPage(state, reply);

    // Round 13 (decision 0010 §1, §3): the thread follows every path; no dead ends while it is open.
    if (allergiesConfirmed(customer)) {
      if (!routed && !advisorRouted) syncThread(ctx, inp.type, reply, requestBefore);
      const th = state.thread as Thread | undefined;
      if (th && /^I can help you order food/.test(reply.text)) reply = threadFallback(ctx) ?? reply;
      if (th && !routed && !advisorRouted && !own23 && !own29 && !slotReply && reply.options?.length && !/\bWant it\?\s*$/.test(reply.text)) {
        const chips = threadChips(ctx, reply.options);
        if (chips.length) reply = { ...reply, suggestions: chips };
      }
      // Round 16: an answer's chips are Why this? · Show more · one refine; one pick: Why this? · Show 2 others.
      // Round 29: a closest card ("… Want it?") keeps its own chips (the change that works, "Under ₹300").
      if (reply.pick && !slotReply && !keepScreen && !t20?.own && reply.options?.length && !/\bWant it\?\s*$/.test(reply.text)) {
        reply = { ...reply, suggestions: advisorChips(ctx, reply) };
        adv(state).chips = reply.suggestions;
      }
      if (!reply.options?.length && !reply.confirmation && !reply.actions?.length && !reply.suggestions?.length && !reply.ask) {
        reply = { ...reply, suggestions: th ? (threadFallback(ctx)?.suggestions ?? DEFAULT_SUGGESTIONS) : DEFAULT_SUGGESTIONS };
      }
      if (th) reply = { ...reply, thread: anchorOf(th) };
      else if (hadThread) reply = { ...reply, thread: null };
    }

    // Taste learning: card edits ("less spicy", "cheaper") go to the order service, which
    // decides with its own small rules whether the profile changes.
    if (signal) {
      try {
        orders.recordTasteSignal(customer.id, signal);
      } catch {
        signal = undefined; // learning must never break a turn
      }
    }

    /** Round 34: what the final gate needs this turn (wishgate.ts). */
    const gate34 = (): GateOptions => ({
      turn: s24(state).turn ?? 0,
      changed: wishOps34.length > 0,
      changedKeys: [...new Set(wishOps34.map((o) => o.key))],
      more: inp.type === "text" && (moreSaid34 || moreAsk(text25) || whatElse(text25)),
      said: text25,
      shown: shown34,
      close: (r) => closeReply(state, r, { ...closeFor(tools, r, false), modelWords: writer === "model" || engine === "llm" }),
      resize: /\b(?:make it \d+|\d+ (?:plates?|portions?|servings?|of (?:those|these|them|it|that))|(?:one|two|three|four|five|ek|do|teen|char) of (?:those|these|them|it|that)|quantity|qty)\b/i.test(text25),
    });
    // Round 19 (0008 #8): a dish refused by name while off screen: say so before the new pick.
    if (onionTurn && reply.options?.length) reply = { ...reply, text: `With onion, then: no Jain picks. ${reply.text.replace(/^(?:[A-Z][A-Za-z ]*, sure|[A-Z][a-z]+ it is)\.\s*/, "")}` };
    // Round 28 (fix 10): a rude complaint with a correction gets one calm sorry, then the fix (never an argument).
    if (input.input.type === "text" && COMPLAINT_RE.test(input.input.text.toLowerCase()) && INSIST_RE.test(input.input.text.toLowerCase()) && reply.options?.length && !/^Sorry/.test(reply.text)) {
      reply = { ...reply, text: `Sorry about that. ${reply.text.replace(/^(?:[A-Z][A-Za-z ]*, sure)\.\s*/, "")}`, ...(reply.spoken ? { spoken: `Sorry about that. ${reply.spoken}` } : {}) };
    }
    // Round 28 (fix 5): a dish asked for by name that the allergy or diet rules out: say so before the new pick.
    if (input.input.type === "text" && reply.options?.length && reply.pick && !reply.confirmation && !/so I left (?:it|them) out/.test(reply.text)) {
      const line = exactOverLine(tools, reply) ?? blockedNameLine(tools, input.input.text.slice(0, 300), reply) ?? namedSpiceLine(tools, state.lastRequest as ParsedRequest | undefined, reply);
      if (line) reply = { ...reply, text: `${line} ${reply.text.replace(/^(?:[A-Z][A-Za-z ]*, sure|No [^.]+, then|[A-Z][a-z]+, then)\.\s*/, "")}`, ...(reply.spoken ? { spoken: `${line} ${reply.spoken}` } : {}) };
    }
    if (rejectCont && !refused) {
      const ack = `No ${cuisineCase(rejectCont.said)}, then.`;
      const trim = (s: string) => s.replace(/^(?:[A-Z][A-Za-z ]*, sure|Under ₹?[\d,]+(?: rupees)?, then)\.\s*/, "");
      reply = { ...reply, text: `${ack} ${trim(reply.text)}`, ...(reply.spoken ? { spoken: `${ack} ${trim(reply.spoken)}` } : {}) };
    }
    // Round 20 (Sahil's live test): with a bill open, never "Still on…": say the bill is open and how to pay.
    if (vs.bill && (/^Still on\b/.test(reply.text) || /Tap Order this when you're ready/.test(reply.text)) && !reply.options?.length && !reply.confirmation && !reply.act) {
      const bc = vs.bill.optionId ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === vs.bill!.optionId) : undefined;
      const bn = bc ? (mainOf(tools, bc)?.name ?? bc.headline) : undefined;
      reply = { text: `Your bill${bn ? ` for the ${bn}` : ""} is open. Say "pay" to pay with UPI, or tell me what to change.`, suggestions: ["Pay now", "Change it"] };
    }
    // Round 19 (decision 0014): the bill stays "open" for pay words until a new list replaces it.
    if (reply.confirmation) vs.bill = { optionId: reply.act?.kind === "order" ? reply.act.optionId : vs.bill?.optionId, turn: talkState.turns ?? 0, conf: reply.confirmation };
    else if (reply.options?.length && !keepScreen && !voiceRouted) vs.bill = undefined;
    if (reply.pick && !keepScreen && !voiceRouted) vs.about = undefined;

    // Round 22 (Sahil's rule): dishes turned down in words go back to the app, and stay out for this conversation.
    if (turnedDown.length) {
      conv22.rejected22 = [...new Set([...(conv22.rejected22 ?? []), ...turnedDown])].slice(-500);
      reply = { ...reply, rejected: turnedDown };
    }
    if (avoidNote && (reply.options?.length || reply.answer)) reply = { ...reply, text: `${avoidNote} ${reply.text}`, ...(reply.spoken ? { spoken: `${avoidNote} ${reply.spoken}` } : {}) };
    // Round 17: a kitchen name that ends in "." never leaves a double full stop, on screen or spoken.
    if (allergiesConfirmed(customer)) reply = finish23b(tools, reply);
    reply = { ...reply, text: tidyStops(reply.text), ...(reply.spoken ? { spoken: tidyStops(reply.spoken) } : {}) };
    if (reply.ask) reply = { ...reply, ask: { ...reply.ask, question: tidyStops(reply.ask.question) } };
    // R5: never the same sentence twice in a row.
    if (reply.text === talkState.lastText && /^Still on /.test(reply.text)) reply = { ...reply, text: reply.text.replace(/^Still on ([^:]+): want/, "We're still on $1. Want") };
    // Round 19: no reply is ever the reply before it, word for word.
    // Part 2 step 6: no "Same as I said:". A short, natural lead in turn keeps it from being word for word.
    else if (reply.text === talkState.lastText && reply.text) reply = { ...reply, text: `${["Sure.", "Okay.", "Right.", "Got it."][(talkState.turns ?? 0) % 4]} ${reply.text}` };
    if (pastNote && (reply.options?.length || reply.text)) reply = { ...reply, text: `${pastNote} ${reply.text}` };
    // Round 24 (0019 #8): recover instead of a no-op. "Still on burger: want 3 more…?" after a line we could not read,
    // with a clear pick on screen: act on the best guess (that pick), the bill first, and two chips.
    {
      const st = s24(state);
      const still = /^(?:Still on|We're still on) ([^:]+):/.exec(reply.text);
      const pk = st.pick && st.pick.turn === (st.turn ?? 0) - 1 ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === st.pick!.optionId && state.options.has(c.optionId) && state.lastOptionIds.includes(c.optionId)) : undefined;
      // Round 25 (0020 #6): never after a "no" or a constraint: repeating the offer would ignore what was said.
      if (still && pk && inp.type === "text" && !said25 && !parsed25?.correction && !reply.options?.length && !reply.confirmation && !reply.act && !vs.bill) {
        reply = recoverReply(billName(tools, pk) ?? mainOf(tools, pk)?.name ?? pk.headline, still[1], pk.optionId);
        keepScreen = true;
      }
    }
    // Round 24 (0019 #9): the whole order in one sentence. The bill opens for the clear pick, then the UPI sheet
    // (act.pay); it stops at the PIN, which only the customer types.
    // Round 34: the pick is held to every wish first (the gate), so "…and pay by UPI" never opens a bill that breaks one.
    if (payToo && allergiesConfirmed(customer) && !reply.ask && !reply.confirmation && inp.type === "text") {
      try {
        reply = wishGate(ctx, reply, wishesOf(state), gate34()).reply;
      } catch (e) {
        askFault("wishGate", e);
      }
    }
    if (payToo && allergiesConfirmed(customer) && !reply.ask) {
      const pickCard = reply.confirmation ? undefined : closeFor(tools, reply, false).card;
      const opened = reply.confirmation ? reply : pickCard ? orderCard(pickCard) : undefined;
      const oid = opened?.act?.kind === "order" ? opened.act.optionId : opened?.confirmation ? (reply.act?.kind === "order" ? reply.act.optionId : undefined) : undefined;
      if (opened?.confirmation && oid) {
        const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === oid);
        const name = billName(tools, card) ?? (card ? (mainOf(tools, card)?.name ?? card.headline) : "your order");
        reply = { ...opened, text: payNextLine(name), spoken: "Opening the bill, then UPI. Type your PIN to pay.", act: { kind: "order", optionId: oid, pay: {} }, suggestions: ["Change it"] };
        vs.bill = { optionId: oid, turn: talkState.turns ?? 0, conf: opened.confirmation };
      }
    }
    // Round 29 (Sahil, rule B): the pick meets the whole ask, so every part of it is said back in one line.
    if (parsed25 && allergiesConfirmed(customer) && inp.type === "text" && !own29 && !refused && !keepScreen && !vs.bill && !t20 && !tb?.reply && !t22?.reply && !t23?.reply && !voiceRouted && !answered && !routed && !payToo) {
      try {
        reply = say29(ctx, reply, { saidConstraint: said25, foodSaid: foodIn(text25), keys: parsed25.ops.map((x) => x.key) });
      } catch (e) {
        askFault("say29", e);
      }
    }
    // Round 29 (rule D): a closest card names every limit it misses.
    if (parsed25 && allergiesConfirmed(customer)) {
      try {
        reply = nameMisses29(ctx, reply);
      } catch (e) {
        askFault("nameMisses29", e);
      }
    }
    if (parsed25 && allergiesConfirmed(customer) && !own29) {
      try {
        reply = finishAsk(ctx, reply, parsed25);
      } catch (e) {
        askFault("finishAsk", e);
      }
    }
    // Round 30: an honest closest with the in-budget option, no silent drop, "closest" only when missing, three named.
    if (parsed25 && allergiesConfirmed(customer) && inp.type === "text" && !vs.bill && !p30 && !p31?.reply && !refused && !payToo) {
      try {
        reply = post30(ctx, reply, { said: text25, askBefore: askBefore29, foodSaid: foodIn(text25), textTurn: true, modelWords: writer === "model" || engine === "llm" });
        if (reply.text === talkState.lastText) reply = { ...reply, text: `${["Sure.", "Okay.", "Right.", "Got it."][(talkState.turns ?? 0) % 4]} ${reply.text}` };
      } catch (e) {
        askFault("post30", e);
      }
    }
    // Round 30 (piece 3): the "no wheat or rice" list is said back on every other reply with cards.
    if (inp.type === "text" && !p30 && !vs.bill && state.notMadeFrom?.length) {
      try {
        reply = sayNo(state, reply, !!base30Note?.changed);
      } catch (e) {
        askFault("sayNo", e);
      }
    }
    // Round 24 (0019 #1, #7): a clear pick ends with one closing question, and the first chip moves toward the bill.
    if (allergiesConfirmed(customer)) reply = closeReply(state, reply, { ...closeFor(tools, reply, keepScreen || !!reply.answer), quiet: keepScreen && !reply.pick, modelWords: writer === "model" || engine === "llm" });
    // Round 31 (Liang A, decision 0028): totals only, two options by voice, confirm then pay, usual, add-on (r31money.ts).
    if (allergiesConfirmed(customer)) {
      try {
        // A typed line read as a tap ("ek de do", "the second one") is still a typed line: the bill it opens is
        // confirmed in one sentence first (brief 3.1), like any other order said in words.
        // Round 35: a quantity said with the buy ("order 2 of the first one", or "2 kebab please" before it): the new
        // bill carries it. The same card's dishes times the number; a card already made for that number is kept.
        if (!qtyHandled35 && !held35 && inp.type === "text" && reply.confirmation && reply.act?.kind === "order" && !reply.act.pay && !ctx35.confirmOpen && !ctx35.billOpen) {
          const wantN = buyQty35(text25) ?? q35.q35?.wishN;
          const actId = reply.act.optionId;
          const opt = state.options.get(actId);
          const q = opt ? state.quotes.get(opt.quoteId) : undefined;
          if (wantN && wantN > 1 && q) {
            const unit = q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }));
            // A card already made for that number ("Neer Dosa x3", sized for 3): kept as it is.
            const baked = bakedFor35(unit, wantN);
            const now = reply.confirmation.lines;
            const already = unit.every((u) => now.some((l) => l.dishId === u.dishId && l.qty === u.qty * wantN));
            if (baked) q35.q35 = { restaurantId: q.restaurantId, unit, n: 1 };
            else if (already) q35.q35 = { restaurantId: q.restaurantId, unit, n: wantN };
            else {
              const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === actId);
              const r2 = scaledOrder(q.restaurantId, unit, wantN, [], card?.headline ?? now[0]?.name ?? "Your order");
              if (r2) reply = r2;
            }
          }
          if (q35.q35) q35.q35.wishN = undefined;
        }
        // A food wish with a number ("2 kebab please"): the number waits for the buy.
        if (inp.type === "text" && !reply.confirmation && !ctx35.confirmOpen && !ctx35.billOpen) {
          const w = wishQty35(text25);
          if (w) q35.q35 = { ...(q35.q35 ?? { restaurantId: "", unit: [], n: 1 }), wishN: w };
        }
        // Round 35 (Steve): a new confirm with a line over 10, or a total over 3x the confirm before it, is said as a
        // check ("Just to check: 15 Momos, ₹1,448 in total, … Shall I place it?"). It is still the confirm: a yes takes
        // the number given, and an added item keeps that number.
        let big35 = false;
        if (inp.type === "text" && reply.confirmation && reply.act?.kind !== "pay" && !(reply.act?.kind === "order" && reply.act.pay)) {
          const conf = reply.confirmation;
          const m = (state as { m31?: { stage?: string; pending?: { conf: Conf35 } } }).m31;
          const before = m?.stage === "confirm" ? m.pending?.conf : vs.bill?.conf;
          const prevPaise = before && before.orderId !== conf.orderId ? before.bill.grandTotalPaise : undefined;
          big35 = conf.lines.some((l) => l.qty > 10) || (!!prevPaise && conf.bill.grandTotalPaise > 3 * prevPaise);
        }
        reply = money31(ctx, reply, { said: held35 || qtyHandled35 ? "" : text25, textTurn: inp.type === "text" || input.input.type === "text", order: orderCard, focus: inp.type === "text" ? inp.focus?.optionId : undefined });
        if (big35 && reply.confirm && !/^(?:Just to check|Ek baar check)/.test(reply.text)) {
          const hi = s31(state).lang === "hi" || hi35(text25);
          reply = { ...reply, text: `${hi ? "Ek baar check kar loon" : "Just to check"}: ${reply.text.charAt(0).toLowerCase() === reply.text.charAt(0) ? reply.text : reply.text.replace(/^(One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Ek|Do|Teen|Chaar|Paanch|Chhe|Saat|Aath|Nau|Das)\b/, (w) => w.toLowerCase())}` };
          if (reply.spoken) reply.spoken = `${hi ? "Ek baar check kar loon" : "Just to check"}: ${reply.spoken}`;
        }
      } catch (e) {
        askFault("money31", e);
      }
    }
    // Round 34 (decision 0031): the one final gate, after every layer that builds a card. Each card fits every wish or
    // goes; the gap is refilled from the list; "nothing fits" is checked, then the one blocking wish is named.
    if (allergiesConfirmed(customer) && inp.type === "text") {
      try {
        reply = wishGate(ctx, reply, wishesOf(state), gate34()).reply;
      } catch (e) {
        askFault("wishGate", e);
      }
    }
    if (allergiesConfirmed(customer)) noteOffer(state, reply);
    // Round 31 (B): one to three short sentences, one question, a closing question never twice in a row, the name twice.
    if (allergiesConfirmed(customer) && input.input.type === "text") {
      try {
        reply = post31(ctx, reply, { said: text25, modelWords: writer === "model" || engine === "llm" });
      } catch (e) {
        askFault("post31", e);
      }
      try {
        reply = post32(ctx, reply, { said: text25 });
      } catch (e) {
        askFault("post32", e);
      }
    }
    // Round 24 (0019 #10): the "Show 3 more" chip names the food the thread is on.
    if (reply.suggestions?.includes("Show 3 more")) {
      const th = state.thread as Thread | undefined;
      const label = moreChip(th?.food ? th.topic : undefined);
      if (label !== "Show 3 more") reply = { ...reply, suggestions: reply.suggestions.map((s) => (s === "Show 3 more" ? label : s)) };
    }
    try {
      noteNamed(ctx, reply, [vs.about?.dishId]);
    } catch (e) {
      askFault("noteNamed", e);
    }
    // Round 31 integration (Liang A): one total on every reply, the allergy line once per search (r31money.ts).
    try {
      reply = final31(state, reply);
    } catch (e) {
      askFault("final31", e);
    }
    // Part 3 follow-up (8): the "Best for you: X, ₹N" / "First: X, ₹N" line names the card actually shown after the
    // gate (the hero: the pick, else the first card), with its own total, every time.
    if (reply.options?.length) {
      const hero = reply.options.find((c) => c.optionId === reply.pick) ?? reply.options[0]!;
      const fix = (t: string) => t.replace(/\b(Best for you|First): ([^.;?]+?), (₹[\d,]+)( all in| in total)/, (m, lead: string, name: string, price: string, tail: string) => {
        const real = rupees(hero.bill.grandTotalPaise);
        return name.trim() === hero.headline.trim() && price === real ? m : `${lead}: ${hero.headline}, ${real}${tail}`;
      });
      // Part 3 follow-up: a count said ("7 fit for one") is the cards left after the gate, never the pre-gate list.
      const n = reply.options.length;
      const recount = (t: string) => t.replace(/(^|\.\s+)(\d+) fit\b/, (m, pre: string, k: string) => (Number(k) === n ? m : `${pre}${n === 1 ? "Only one fits" : `${n} fit`}`)).replace(/\bOnly one fits for one\b/, "Only one fits");
      const t2 = recount(fix(reply.text));
      if (t2 !== reply.text) reply = { ...reply, text: t2, ...(reply.spoken ? { spoken: spokenOf34(t2) } : {}) };
    }
    // Part 4: sound natural (r34voice.ts): one to three sentences, one question, the customer's language, no "!".
    try {
      const said34 = input.input.type === "text" ? input.input.text : "";
      reply = voice34(state, reply, { hi: (state as { s31?: { lang?: string } }).s31?.lang === "hi", allergyNews: readAllergies(said34).length > 0 });
    } catch (e) {
      askFault("voice34", e);
    }
    return endTurn36(reply);

    /** The end of every turn: the order state's memory, the screen record, the turn log. */
    function endTurn36(reply: AgentReply): ChatResponse {
      const customer = customer0!;
    // Round 36: the order state remembers every card shown (more never repeats), the pick, and the food in plain terms.
    if (allergiesConfirmed(customer)) {
      const w36 = wishesOf(state);
      if (reply.options?.length && !reply.confirmation) w36.shown = [...new Set([...(w36.shown ?? []), ...reply.options.slice(0, reply.more || reply.count ? reply.options.length : 6).flatMap((c) => c.dishes.map((d) => d.dishId))])].slice(-300);
      if (reply.confirmation && reply.act?.kind === "order") w36.selected = reply.act.optionId;
      if (!own36) {
        syncDish36(w36, wishesBefore36);
        if (inp.type === "text") w36.lastIntent = read36?.intent ?? "other";
        w36.lastReplyKey = undefined;
      }
    }
      // Part 2: one screen record, the cards the app shows this turn (a "more" block whole, otherwise up to 3).
      if (reply.options?.length && (s33(state).screen?.ids.length ?? 0) >= 2) s33(state).prevScreen = s33(state).screen;
      if (reply.options?.length) s33(state).screen = { ids: (reply.more || reply.count ? reply.options : reply.options.slice(0, 6)).map((c) => c.optionId), turn: s24(state).turn ?? 0 };
      talkState.lastText = reply.text;
      talkState.turns = (talkState.turns ?? 0) + 1;
      endTurn(state, talkState.turns);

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
        engine,
        escalated,
        calls: calls?.map((c) => ({ ...c, costInr: c.costUsd * USD_TO_INR })),
        writer,
        tasteSignal: signal?.type,
        ...(scopeSeen ? { scope: scopeSeen } : {}),
        ...(gateMs !== undefined ? { gateMs } : {}),
        fellBack,
        fallbackReason,
        ...(log26 ? { reader: log26 } : {}),
        latencyMs: Math.round(performance.now() - started),
        usage,
        costInr: usage.costUsd * USD_TO_INR,
        options: reply.options?.length ?? 0,
        confirmation: !!reply.confirmation,
        // Round 36 (decision 0032 #10): the words as typed or heard, and what they were read as. On the device only:
        // the default logger below never prints them.
        ...(input.input.type === "text" ? { text: input.input.text.slice(0, 500), ...(typeof input.input.rawText === "string" ? { rawText: input.input.rawText.slice(0, 500) } : {}) } : {}),
        intent: namePick36 ? "select" : read36?.intent ?? inp.type,
      });
      return { conversationId: state.id, reply, mode: turnMode };
    }
  }

  function lastOrderCuisine(restaurantId: string | undefined): string | undefined {
    return restaurantId ? orders.getRestaurant(restaurantId)?.restaurant.cuisines[0] : undefined;
  }

  return {
    mode,
    setting,
    handleTurn,
    conversation: (id) => conversations.get(id),
    nudge: (customerId, at) => proactiveNudge(orders, customerId, at),
    ready: (customerId, at) => readyReorder(orders, customerId, at),
    firstPlate: (customerId, at) => firstPlate(orders, customerId, at),
    home(customerId, at) {
      const ready = readyReorder(orders, customerId, at);
      return { ready, first: ready ? null : firstPlate(orders, customerId, at) };
    },
    exportConversations: () => [...conversations.values()],
    importConversations(list) {
      conversations.clear();
      for (const c of list.slice(-maxConversations)) {
        if (c.thread) c.thread = reviveThread(c.thread);
        conversations.set(c.id, c);
      }
    },
  };
}

/** Round 25: a fault in the Ask path is logged and never reaches the customer (the turn keeps its earlier reply). */
function askFault(where: string, e: unknown): void {
  console.error(`[agent] ${where} failed; reply kept without it:`, e instanceof Error ? e.message : e);
}

/** Adds OptionCard.group to cards that lack it (talk edits), or drops cards the group gate rejects. */
/** Round 24: the clear pick of a reply (hero, single card, or the card an answer was about), and its bill name. */
function closeFor(tools: GuardedTools, reply: AgentReply, aboutScreen: boolean): { card?: OptionCard; name?: string; list?: OptionCard } {
  const opts = reply.options ?? [];
  const live = (id?: string) => (id ? ((tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === id && tools.state.options.has(id)) : undefined);
  const card = reply.pick ? opts.find((o) => o.optionId === reply.pick) : opts.length === 1 ? opts[0] : opts.length ? undefined : (live(reply.highlight) ?? (aboutScreen ? currentCard(tools) : undefined));
  // Round 24 (Steve, after the holdout): the lead card IS the pick. A list with no named pick carries the offer on
  // its first card, so a yes ("ok send it", "sure") always has something to open.
  const lead = card ?? (opts.length > 1 ? opts[0] : undefined);
  if (!lead) return {};
  if (!card) return { card: lead, name: billName(tools, lead) ?? mainOf(tools, lead)?.name ?? lead.headline };
  return { card, name: billName(tools, card) ?? mainOf(tools, card)?.name ?? card.headline };
}

function groupCards(tools: GuardedTools, cards: OptionCard[], req: ParsedRequest, people: number): OptionCard[] {
  const parts = req.parts ?? [];
  const out: OptionCard[] = [];
  for (const card of cards) {
    if (card.group) {
      out.push(card);
      continue;
    }
    const drop = () => tools.state.options.delete(card.optionId);
    if (people < GROUP_MIN || people > GROUP_MAX) {
      drop();
      continue;
    }
    const { diners } = groupDiners(parts, people);
    const lines = assignCard(tools, card, diners);
    const q = tools.state.quotes.get(card.quoteId);
    const group = lines && q ? buildGroup(tools, lines, diners, people, q, req.budgetPaise) : undefined;
    if (!group) {
      drop();
      continue;
    }
    card.group = group;
    tools.state.options.get(card.optionId)!.group = group;
    out.push(card);
  }
  return out;
}

/** Which taste signal a refined request carries, if any. */
function signalFor(isRefinement: boolean, p: ParsedRequest): TasteEditSignal | undefined {
  if (p.lessSpicy) return { type: "less_spicy" };
  if (p.moreSpicy) return { type: "more_spicy" };
  if (isRefinement && p.cheaper) return { type: "cheaper" };
  return undefined;
}

export { parseRequest } from "./rules.ts";
export { annotateTrust, rankOptions, matchFor, socialFor, reasonFor, PART_MAX, type TrustContext, type RankBy } from "./trust.ts";
export { proactiveNudge, type Nudge, type MealSlot } from "./nudge.ts";
export { readyReorder, READY_MIN_TIMES } from "./ready.ts";
export { firstPlate, hasOrdered, FIRST_ETA_MAX, firstSlotOf, firstFacts, reasonOf, tookLine, tookFromRequest, dietAllowed, availableTweaks, maxMainSpice, ALLERGY_QUESTION, TWEAKS, FIRST_ONTIME_MIN, POPULAR_MIN } from "./first.ts";
export { allergiesConfirmed } from "./guard.ts";
export { GROUP_MIN, GROUP_MAX, GROUP_SHARED } from "./group.ts";
export { hybridTurn, HYBRID_MODELS, WRITER_SYSTEM_PROMPT, type ModelCall } from "./hybrid.ts";
export { INTENT_SYSTEM_PROMPT, INTENT_SCHEMA } from "./intent.ts";
export type { ParsedRequest } from "./rules.ts";
export { SYSTEM_PROMPT } from "./llm.ts";
export { TOOL_DEFS } from "./tools.ts";
