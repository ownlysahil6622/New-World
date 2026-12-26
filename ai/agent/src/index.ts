// @newworld/agent - the ordering agent. Owner: Liang.
// One entry point for the chat route: createAgent(orders).handleTurn(input).
// See docs/decisions/0002-prototype-stack-and-contract.md ("The agent").
import Anthropic from "@anthropic-ai/sdk";
import type { Agent, AgentMode, AgentReply, AgentTurnInput, ChatInput, ChatResponse, FirstPlate, GroupCardInfo, OptionCard, OrdersService, ReadyReorder } from "@newworld/orders/types";
import { GuardedTools, allergiesConfirmed, isSafe, newConversation, rupees, formatEta, tidyStops, type ConversationState, type UsageTotals } from "./guard.ts";
import type { TasteEditSignal } from "@newworld/orders/types";
import { capToBudget, replyForRequest, rulesReply, DEFAULT_SUGGESTIONS, parseRequest, mergeFollowUp, headlineFor, languageContext, type ParsedRequest } from "./rules.ts";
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
import { adv, advisorChips, countOf, greetingReply, heroSwap, heroUndo, isColdStart, isShowTwo, moodAsk, onePickKind, onePickReply, reasonsOnBatch, reasonsOnly, rejectLine, rejectNamed, shapeList, showTwoReply, stripGreeting, whyNamedReply, whyThisReply, type CountAsk } from "./advisor.ts";
import { mainOf, namesDish, rejectAsk, rejectRest, searchAsk, whyAsk } from "./convo.ts";
import { getThread, targetCard } from "./thread.ts";
import { PIN_LINES, currentCard, detailsText, explainAsk, explainText, namedCard, onionRest, orderAsk, orderTarget, payIntent, pinSaid, refusesCurrent, screenCards, unsafeLine, voice, wantsOnion, detailsAsk } from "./voice.ts";
import { cardKey } from "./dismiss.ts";
import { dishKey } from "./answer.ts";
import { noteOffer, r20, turn20, type Turn20 } from "./r20.ts";
import { askedForAvoided, rejectedIdsFor, sizeLine, turn22, type Turn22 } from "./r22.ts";
import { after23a, billName, isAddEdit, turn23a, type Turn23a } from "./r23a.ts";
import { finish23b, plainError, turn23b, type Turn23 } from "./r23b.ts";
import { goAhead, isBareYes, isUnfinished, likesPick } from "./ask20.ts";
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
  latencyMs: number;
  usage: UsageTotals;
  costInr: number;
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
    const customer = orders.getCustomer(input.customerId);
    if (!customer) throw new AgentError("not_found", `customer ${input.customerId}`);
    const state = getState(customer.id, input.conversationId);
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
      // Round 20: "Shall I open the bill for the X?" -> "yes" opens it.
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
          return { text: `Great choice. Shall I open the bill for the ${name}?`, highlight: card.optionId, suggestions: ["Yes, order it", "Show 2 others"] };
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
      const said = (input.input.type === "text" ? input.input.text : raw).slice(0, 1000);
      const focusId = input.input.type === "text" ? input.input.focus?.optionId : undefined;
      // Round 19 (0008 #7): wanting onion or garlic rules out Jain picks for the thread; the rest still applies.
      if (wantsOnion(said) && !isAddEdit(said, screenBefore.length)) {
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
      const askedAvoid = askedForAvoided(tools, said);
      if (askedAvoid.length) {
        state.avoidAllowed = new Set(askedAvoid.map((a) => a.id));
        avoidNote = `You'd turned down the ${askedAvoid[0]!.name} earlier; here it is since you asked.`;
        // A fresh search for that dish, never "still my pick" on the old thread.
        state.thread = undefined;
      }
      // Round 23 B (0017 #4-7, #10): reorder, kitchen trust, compare, money and the pay moment, honest answers.
      if (!onionTurn && !bareGreeting && !isInjection(raw)) {
        tb = turn23b({ ...ctx, now: now(), focusId, choose: rctx.choose }, said, raw, { conf: vs.bill?.conf, hasCards });
        if (tb?.rewrite) {
          raw = tb.rewrite;
          inp = { ...inp, text: raw };
        }
      }
      // Round 22: counts, the one question for a word that spans kinds or a party, and the answers to them.
      if (!onionTurn && !bareGreeting && !isInjection(raw) && !inp.focus && !tb?.reply) {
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
      if (onionTurn) {
        scopeSeen = "food";
      } else if (isInjection(raw)) {
        pre = refusal(INJECTION_LINES);
        scopeSeen = "injection";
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
        rejectedSaid = name;
        turnedDown = rejectedIdsFor(tools, name, screenBefore, refusedCur);
        swapped = { type: "dismiss", optionId: refusedCur.optionId };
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
      } else if (!countAsked && (rejected = (() => { const ra = rejectAsk(raw); return ra ? rejectNamed(ctx, { ...ra, rest: rejectRest(raw, ra.name) }) : undefined; })())) {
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
      const listLike = !t20?.own && !own23 && !slotReply && !keepScreen && !reply.confirmation && !reply.more && !reply.close && !reply.answer && !reply.onePick && !reply.replaces && inp.type !== "remove_dish";
      if (listLike && reply.options.some((o) => o.group)) {
        reasonsOnly(ctx, reply.options);
        adv(state).list = false;
      } else if (listLike) {
        reply = shapeList(ctx, reply, { count: countAsked && !countAsked.order ? countAsked.count : undefined, before: requestBefore as ParsedRequest | undefined, dietBefore, search: searched });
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
    if (reply.options?.length && !slotReply && !keepScreen && !own23 && !reply.confirmation && !reply.pick) reply = toneList(tools, reply, now());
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
      reply = after23a(ctx, reply, { raw: (inp as { text: string }).text, screen: screenBefore, textTurn: true, routed: !!(routed || advisorRouted || voiceRouted || t20 || t22?.reply || t23?.reply || t23?.rewriteReq || answered || keepScreen) });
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
      if (th && !routed && !advisorRouted && !own23 && !slotReply && reply.options?.length) {
        const chips = threadChips(ctx, reply.options);
        if (chips.length) reply = { ...reply, suggestions: chips };
      }
      // Round 16: an answer's chips are Why this? · Show more · one refine; one pick: Why this? · Show 2 others.
      if (reply.pick && !slotReply && !keepScreen && !t20?.own && reply.options?.length) {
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

    // Round 19 (0008 #8): a dish refused by name while off screen: say so before the new pick.
    if (onionTurn && reply.options?.length) reply = { ...reply, text: `With onion, then: no Jain picks. ${reply.text.replace(/^(?:[A-Z][A-Za-z ]*, sure|[A-Z][a-z]+ it is)\.\s*/, "")}` };
    if (rejectCont && !refused) {
      const ack = `No ${rejectCont.said}, then.`;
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
    else if (reply.text === talkState.lastText && reply.text) reply = { ...reply, text: `Same as I said: ${/^(?:The|It|Try|Go|My|How|Here|Yes|No|That|This|There|Nothing|Opening)\b/.test(reply.text) ? reply.text.charAt(0).toLowerCase() + reply.text.slice(1) : reply.text}` };
    if (allergiesConfirmed(customer)) noteOffer(state, reply);
    talkState.lastText = reply.text;
    talkState.turns = (talkState.turns ?? 0) + 1;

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
      latencyMs: Math.round(performance.now() - started),
      usage,
      costInr: usage.costUsd * USD_TO_INR,
      options: reply.options?.length ?? 0,
      confirmation: !!reply.confirmation,
    });
    return { conversationId: state.id, reply, mode: turnMode };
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

/** Adds OptionCard.group to cards that lack it (talk edits), or drops cards the group gate rejects. */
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
