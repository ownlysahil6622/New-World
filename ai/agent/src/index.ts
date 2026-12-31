// @newworld/agent - the ordering agent. Owner: Liang.
// One entry point for the chat route: createAgent(orders).handleTurn(input).
// Round 37 (decision 0033): one path for every text turn. In order:
//   allergy question -> injection and scope -> an order in progress (quantity, confirm, pay, cancel, address) ->
//   a pick from the screen -> a question about a dish (answer.ts, the safety answers) -> r37 (every search, browse,
//   "more", filter, correction and switch). There is no fallthrough to older code: r37 always answers.
// The Claude engines (AGENT_MODE=claude/llm with a key) are switched off by default and left as they were.
import Anthropic from "@anthropic-ai/sdk";
import type { Agent, AgentMode, AgentReply, AgentTurnInput, Allergen, ChatInput, ChatResponse, ConfirmationCard, GroupCardInfo, OptionCard, OrdersService, TasteEditSignal } from "@newworld/orders/types";
import { maskPhones } from "./phone.ts";
import { GuardedTools, allergiesConfirmed, formatEta, isSafe, newConversation, rupees, tidyStops, type ConversationState, type UsageTotals } from "./guard.ts";
import { DEFAULT_SUGGESTIONS, headlineFor, languageContext, parseRequest, capToBudget, rulesReply } from "./rules.ts";
import { INJECTION_LINES, META_LINE, REFUSAL_LINES, SMALLTALK_LINES, creativeLines, isInjection, rotate, scope } from "./scope.ts";
import type { FuzzyMatcher } from "./language/fuzzy.ts";
import { readMessage } from "./r37/understand.ts";
import { llmTurn } from "./llm.ts";
import { hybridTurn, HYBRID_MODELS, type ModelCall } from "./hybrid.ts";
import { proactiveNudge, type Nudge } from "./nudge.ts";
import { readyReorder } from "./ready.ts";
import { buildGroup } from "./group.ts";
import { defaultQty, isOrderIt, questionReply } from "./answer.ts";
import { talk, trackPage } from "./page.ts";
import { PIN_LINES, currentCard, orderAsk, orderTarget, payIntent, pinSaid, voice } from "./voice.ts";
import { buyQty35, platesQty35, OTHER35, readQty35, SAME35, wishQty35 } from "./qty35.ts";
import { clearTurn35, countAsk35, fixHearing35, heardOf, trailsOff35, unclearReply35 } from "./r35voice.ts";
import { dismiss37, otherInput, REASON_AFTER as REASON_AFTER37, streakOf, undo37 } from "./r37/dismiss.ts";
import { bannedAllergens, effectiveDiet, spendPaise } from "./guard.ts";
import { jainOk } from "./r37/filter.ts";
import type { Customer } from "@newworld/orders/types";
import { allergenAnswer37, chatOk, namedAllergyLine, noListOf, refusedIn, safe37 } from "./r37/safety37.ts";
import { pastAsk } from "./r37/usual.ts";
import { talk37, talkAfter37, talkWords37 } from "./r37/talk.ts";
import { breaks } from "./r37/verify.ts";
import { readLift, readNo } from "./wishes.ts";
import { AVOID_WORDS, noListAll } from "./r37/safety37.ts";
import { chainIn } from "./ask20.ts";
/** "Can you show me?", "dikhao": the cards again, with the one offered first. */
const rsOf = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
/**
 * A question about safety or allergens (Steve, round 2): the allergy line answers only these, never a question about size
 * or details that happens to name a dish. Allergen or safety words, "contains", "ok for me", or a named allergen or
 * ingredient ("is there egg in it?").
 */
function safetyAsk(said: string, spice: Parameters<typeof understand>[1]): boolean {
  if (/\b(?:allerg\w*|safe|unsafe|ok for me|okay for me|fine for me|contain\w*|can i (?:have|eat)|is it ok|is it okay|trace|cross[- ]contam\w*|intoleran\w*)\b/i.test(said)) return true;
  if (/\bis (?:the|this|that|it)\b[^?.]*\b(?:ok|okay|fine)\b/i.test(said)) return true;
  if (understand(said, spice).allergens.length) return true;
  const t = said.toLowerCase();
  return /\b(?:is there|any|has|have|with|made with|got)\b/.test(t) && Object.values(AVOID_WORDS).some((re) => re.test(t));
}

/** Does the rewrite keep every limit the words said carry (exclusions, diet, no list, allergens)? */
function keepsLimits(said: string, out: string, spice: Parameters<typeof understand>[1]): boolean {
  const a = readMessage(said);
  const b = readMessage(out);
  if (a.exclude.some((x) => !b.exclude.includes(x))) return false;
  if (a.diet && a.diet !== b.diet) return false;
  if (noListOf(said).some((x) => !noListOf(out).includes(x))) return false;
  const al = understand(out, spice).allergens;
  return understand(said, spice).allergens.every((x) => al.includes(x));
}

/** A position word refused: "I don't want the first one", "not the 2nd", "pehla wala nahi", "no to the last one". */
const NEG_PICK = /\b(?:not|don'?t want|do not want|dont want|don'?t like|no to|skip|remove|hatao|hata do)\s+(?:the\s+)?(?:first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|4th|5th|6th|top)\b|\b(?:pehla|pehli|pehle|doosra|doosri|dusra|dusri|teesra|teesri|first|second|third|last)\s+(?:wala|wali|one)?\s*(?:nahi|nahin|mat|not)\b/i;
/** "What do you mean by milder?", "milder matlab?": a heat word asked about. */
const HEAT_MEAN = /\b(?:what (?:do|does) (?:you|it|that) mean by|what(?:'s| is) (?:meant by )?|meaning of|matlab)\b.*\b(?:milder|mild|spicier|spicy|hot|teekha)\b|\b(?:milder|spicier|teekha)\b.*\b(?:matlab|meaning|means)\b/i;
const SHOW_AGAIN = /^\s*(?:(?:can|could) you |please |pls )?(?:show|dikhao|dikha do)(?: (?:me|it|them|those|it to me|them to me))?(?: (?:the|that) [a-z' ]+)?(?: again| please| pls)?\s*[?.!]*\s*$/i;
import { addOnCard37, describe37, qtyAsk37, qtyCard37, sizeAsk37 } from "./r37/cardask.ts";
import { addOnOf } from "./edit.ts";
import { addAtConfirm37, cardQuestion37, compare37, ordinalCard } from "./r37/cardask.ts";
import { isThinking, upset } from "./r31talk.ts";
import { final31, money31 } from "./r31money.ts";
import { isAffirm, s24, vetoYes, endTurn, variantAsk } from "./state.ts";
import { ALLERGY_QUESTION, TWEAKS, availableTweaks, firstPicksReply, firstPlate, hasOrdered, tookFromRequest, tookReply, tweakReply } from "./first.ts";
import { understand } from "./language/understand.ts";
import { bar as readerBar, type AskModel, type ModelRead } from "./model/index.ts";
import { again37, blockedReply, cardGuard, exclusionRebuild, state37, turn37 } from "./r37/index.ts";
import { annotateTrust, refreshReasons } from "./trust.ts";
import { contentWords } from "./r37/understand.ts";
import { food } from "./r37/foods.ts";
import type { ReadyReorder, FirstPlate } from "@newworld/orders/types";
// Round 26: for the app (Guillermo): load the on-phone reader from the site when chat opens, then pass it as askModel.
export { loadAskModelFromUrl, type AskModel } from "./model/index.ts";

export const MODELS = {
  /** Legacy tool loop (AGENT_MODE=llm): Sonnet searches, builds carts and shows options itself. */
  main: process.env.AGENT_MODEL_MAIN ?? "claude-sonnet-5-5",
  /** Hybrid (AGENT_MODE=claude, the default with a key): see hybrid.ts. */
  ...HYBRID_MODELS,
} as const;

/**
 * Which engine answers text messages.
 * - "rules": deterministic, free, offline. Default without a key. Round 37: the one path (r37).
 * - "claude" / "llm": the older paid engines, switched off unless a key is set; not part of the r37 path.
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
  escalated?: string;
  calls?: Array<ModelCall & { costInr: number }>;
  writer?: "model" | "rules" | "skipped";
  tasteSignal?: TasteEditSignal["type"];
  scope?: "food" | "mixed" | "off" | "injection";
  gateMs?: number;
  fellBack: boolean;
  fallbackReason?: string;
  /** What the on-phone reader did this turn (absent when it was not asked). It only reads yes and picks. */
  reader?: { ms?: number; status: "ok" | "slow" | "error" | "off"; intent?: string; added?: string[]; yes?: boolean; pick?: number; held?: string };
  latencyMs: number;
  usage: UsageTotals;
  costInr: number;
  /** Round 36/37: the words as read and as heard, and the intent read from them. On device only. */
  text?: string;
  rawText?: string;
  intent?: string;
  options: number;
  confirmation: boolean;
}

export interface CreateAgentOptions {
  mode?: AgentSetting;
  client?: Anthropic;
  model?: string;
  onTurn?: (log: TurnLog) => void;
  maxConversations?: number;
  /** The clock for meal slots and quotes. Default: the real time. Tests and evals inject it. */
  now?: () => Date;
  /** The on-phone reader, once loaded. It reads only yes and picks; search never depends on it. */
  askModel?: () => AskModel | undefined;
  /** Kept for callers; the reader is awaited (no timer decides a route). */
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
  conversation(id: string): ConversationState | undefined;
  setting: AgentSetting;
  nudge(customerId: string, now?: Date): Nudge | null;
  ready(customerId: string, now?: Date): ReadyReorder | null;
  firstPlate(customerId: string, now?: Date): FirstPlate | null;
  home(customerId: string, now?: Date): { ready: ReadyReorder | null; first: FirstPlate | null };
  exportConversations(): ConversationState[];
  importConversations(list: ConversationState[]): void;
}

/** The reader's fixed limit: a read that takes longer is not used (logged as "slow"); never a race between routes. */
export const READER_LIMIT_MS = 150;

/** The reader's read within `ms`, else "slow"; a throw or a malformed read is "error". Never throws. */
async function readerWithin(m: AskModel, text: string, screen: Parameters<AskModel["read"]>[2], ms: number): Promise<ModelRead | "slow" | "error"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const slow = new Promise<"slow">((res) => {
      timer = setTimeout(() => res("slow"), ms);
    });
    const r = await Promise.race([m.read(text, undefined, screen), slow]);
    if (r === "slow") return r;
    if (!r || typeof r !== "object" || typeof (r as ModelRead).intent !== "string" || typeof (r as ModelRead).intentP !== "number") return "error";
    // The reader's own clock is the real check (one-thread WASM blocks the timer in the browser): over the limit is slow.
    if (typeof r.ms === "number" && r.ms > ms) return "slow";
    return r;
  } catch {
    return "error";
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Speech for prices: "₹144" and "144 rupees" both said "144 rupees"; one total ("₹165 all in" -> "165 rupees in total"). */
export function rupeeSpeech(spoken: string): string {
  return spoken
    .replace(/₹(\d+(?:,\d{2,3})*) \(₹(\d+(?:,\d{2,3})*) all[- ]in\)/g, "₹$2 in total")
    .replace(/(₹\d+(?:,\d{2,3})*) all[- ]in\b/g, "$1 in total")
    .replace(/₹\s?(\d+(?:,\d{2,3})*)/g, (_m, n: string) => `${n.replace(/,/g, "")} rupees`)
    .replace(/(\d+) rupees rupees\b/g, "$1 rupees")
    .replace(/\s*\(sample data\)/g, "")
    .replace(/[“”"]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const SEARCH_INTENTS = new Set(["find", "browse", "filter", "refine", "switch", "correct", "broad", "more", "exclude", "allergy"]);

/** The saved-state version: conversations saved by an older build are dropped on import (every session fresh). */
export const STATE_VERSION = 37;

const plainError = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^[a-z_]+: /, "");
const SIDE35 = new Set(["bread", "side", "drink", "rice"]);
const QTY_EN35 = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const QTY_HI35 = ["", "Ek", "Do", "Teen", "Chaar", "Paanch", "Chhe", "Saat", "Aath", "Nau", "Das"];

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
      if (log.mode === "llm" || log.fellBack) console.info("[agent]", JSON.stringify({ ...log, text: undefined, rawText: undefined }));
    });

  function getState(customerId: string, conversationId?: string): ConversationState {
    const existing = conversationId ? conversations.get(conversationId) : undefined;
    if (existing && existing.customerId === customerId) return existing;
    const s = newConversation(customerId, existing ? undefined : conversationId);
    (s as { v?: number }).v = STATE_VERSION;
    conversations.set(s.id, s);
    if (conversations.size > maxConversations) {
      const oldest = conversations.keys().next().value;
      if (oldest) conversations.delete(oldest);
    }
    return s;
  }

  /** "Start over": the whole agent state for this chat starts clean; allergies said in chat (and the app's) stay. */
  function freshState(old: ConversationState, carry: Allergen[]): ConversationState {
    const s = newConversation(old.customerId, old.id);
    (s as { v?: number }).v = STATE_VERSION;
    for (const a of [...old.extraAllergens, ...carry]) s.extraAllergens.add(a);
    s.usage = old.usage;
    conversations.set(s.id, s);
    return s;
  }

  const packagingPaise = (rid: string) => orders.getRestaurant(rid)?.restaurant.packagingFeePaise ?? 0;
  const prepMinutes = (rid: string) => orders.getRestaurant(rid)?.restaurant.prepTimeMinutes;

  function confirmationReply(tools: GuardedTools, quoteId: string, lead: string, group?: GroupCardInfo): AgentReply {
    let confirmation = tools.placeOrder(quoteId);
    if (group) {
      const q = tools.liveQuote(quoteId);
      const checked = buildGroup(tools, group.assignments, group.diners, group.size, q);
      if (!checked) throw new Error("the group's dishes no longer pass their checks");
      confirmation = { ...confirmation, group: checked };
    }
    const total = confirmation.bill.grandTotalPaise;
    const text =
      total === 0
        ? `${lead} Your credit covers it all, arriving in ${formatEta(confirmation)}. Tap Place order to confirm. Nothing is used until you do.`
        : `${lead} ${rupees(total)} all in, arriving in ${formatEta(confirmation)}. Tap Pay with UPI to confirm. Nothing is charged until you do.`;
    return { text, confirmation };
  }

  function orderDish(tools: GuardedTools, dishId: string, qty?: number): AgentReply {
    const d = typeof dishId === "string" ? tools.dish(dishId) : undefined;
    if (!d) throw new AgentError("bad_request", "unknown dish");
    try {
      tools.allowDish(d);
    } catch (e) {
      throw new AgentError("bad_request", `That dish doesn't fit your diet or allergies: ${plainError(e)}.`);
    }
    if (!d.available) return { text: `${d.name} is sold out right now. Want something like it?`, suggestions: DEFAULT_SUGGESTIONS };
    const n = Number.isInteger(qty) && qty! >= 1 && qty! <= 20 ? qty! : defaultQty(tools, d);
    try {
      const q = tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty: n }]).id);
      return confirmationReply(tools, q.id, "Good choice.");
    } catch (e) {
      return { text: `Sorry, I couldn't get that ready: ${plainError(e)}. Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
    }
  }

  async function handleTurn(input: AgentTurnInput): Promise<ChatResponse> {
    const started = performance.now();
    let phoneOnly = false;
    // A phone number is never a budget, a count or a rating: it is out of the words before anything reads them.
    if (input.input.type === "text" && typeof input.input.text === "string") {
      const masked = maskPhones(input.input.text);
      if (masked !== input.input.text) {
        phoneOnly = !masked.replace(/[^a-z\u0900-\u097f]/gi, "").length;
        input = { ...input, input: { ...input.input, text: phoneOnly ? "my number" : masked.trim() } };
      }
    }
    const customer = orders.getCustomer(input.customerId);
    if (!customer) throw new AgentError("not_found", `customer ${input.customerId}`);
    let state = getState(customer.id, input.conversationId);
    const inp0: ChatInput = input.input;
    // "Start fresh" (the chip) and "start over" (said): the whole request, screen and order flow start clean.
    const carry = (inp0 as { allergens?: unknown }).allergens;
    const carried = Array.isArray(carry) ? (carry.filter((x) => typeof x === "string") as Allergen[]) : [];
    const saidOver = inp0.type === "text" && /\b(?:start (?:over|again|fresh|afresh)|from scratch|begin again|shuru se|naye sire se|new order)\b/i.test(inp0.text);
    if (inp0.type === "start_fresh" || saidOver) state = freshState(state, carried);
    const fromApp = inp0.type === "text" && Array.isArray(inp0.avoidDishIds) ? inp0.avoidDishIds.filter((x): x is string => typeof x === "string").slice(0, 500) : [];
    state.avoidDishIds = new Set(fromApp);
    state.avoidAllowed = undefined;
    const tools = new GuardedTools(orders, customer, state);
    const ctx = { tools, packagingPaise, prepMinutes, clock: now };
    const talkState = talk(state);
    const vs = voice(state);
    let usage: UsageTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };
    let turnMode: AgentMode = "rules";
    let engine: AgentSetting = "rules";
    let fellBack = false;
    let fallbackReason: string | undefined;
    let escalated: string | undefined;
    let calls: ModelCall[] | undefined;
    let writer: TurnLog["writer"];
    let signal: TasteEditSignal | undefined;
    let scopeSeen: TurnLog["scope"];
    let intent = inp0.type as string;
    let log26: TurnLog["reader"];
    let reply: AgentReply;
    let inp = inp0;
    const turnNo = s24(state).turn ?? 0;
    const screenNow = (): OptionCard[] => ((state.lastCards ?? []) as OptionCard[]).filter((c) => state.lastOptionIds.includes(c.optionId) && state.options.has(c.optionId));
    const screenBefore = screenNow();
    // How many are eating ("dinner for six", "4 log", "for all 5 of us"), kept for the chat; "just for me" sets one.
    if (inp0.type === "text") {
      const NUM: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, chhe: 6, che: 6, saat: 7, aath: 8 };
      const t = inp0.text.toLowerCase();
      const pm = /\bfor (?:all )?(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve)\b(?! (?:rupees|rs|minutes?|mins?|pm|am|o'?clock))|\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve|do|teen|char|chaar|paanch|chhe|saat|aath) (?:people|persons|log|of us|adults|guests)\b/.exec(t);
      const n = pm ? (pm[1] ?? pm[2])! : undefined;
      const v = n ? (/^\d+$/.test(n) ? Number(n) : NUM[n]) : undefined;
      const s37x = state37(state) as { party?: number };
      if (v && v >= 2 && v <= 20) s37x.party = v;
      else if (/\b(?:just|only) (?:for )?(?:me|myself)\b|\bfor myself\b|\bsirf mere liye\b/.test(t)) s37x.party = undefined;
    }
    // Undo and the reason row last only until another input.
    const streakBefore = streakOf(ctx);
    if (inp0.type !== "dismiss" && inp0.type !== "undo_dismiss") otherInput(ctx);
    const m31 = (): { stage?: string; turn?: number; pending?: { optionId: string; conf: ConfirmationCard } } => ((state as { m31?: object }).m31 ??= {}) as never;
    const lang = (): { lang?: string } => ((state as { s31?: object }).s31 ??= {}) as never;
    // The app sends the newest unpaid bill with every text turn.
    const webBill = inp0.type === "text" ? inp0.bill : undefined;
    if (webBill?.orderId) vs.bill = { conf: vs.bill?.conf?.orderId === webBill.orderId ? vs.bill.conf : undefined, optionId: webBill.optionId && state.options.has(webBill.optionId) ? webBill.optionId : vs.bill?.optionId, turn: talkState.turns ?? 0 };

    const choose = (optionId: string, lead = "Good choice."): AgentReply => {
      const o = state.options.get(optionId);
      if (!o) return { text: "That option has expired. Tell me what you'd like and I'll find fresh ones.", suggestions: DEFAULT_SUGGESTIONS };
      try {
        return confirmationReply(tools, o.quoteId, lead, o.group);
      } catch (e) {
        return { text: `Sorry, I couldn't get that ready: ${plainError(e)}. Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
      }
    };
    /** Open the bill for a card (money31 turns it into the one confirm sentence first). */
    const orderCard = (card: OptionCard): AgentReply => {
      const r = choose(card.optionId);
      if (!r.confirmation) return r;
      const name = (card.dishes[0]?.name ?? card.headline).replace(/\s*\([^)]*\)\s*$/, "");
      return { ...r, text: `Opening the bill for the ${name}. Tap Pay with UPI to confirm, or say "pay". You type the PIN.`, act: { kind: "order", optionId: card.optionId } };
    };

    // -------------------------------------------------------------------------------------------------------------
    // Round 35 quantity (kept as it was): the same dishes from the same kitchen in a new quantity, confirmed again.
    // -------------------------------------------------------------------------------------------------------------
    type Line35 = { dishId: string; qty: number };
    const q35 = state as {
      q35?: {
        restaurantId: string; unit: Line35[]; n: number; wishN?: number; another?: number;
        group?: { turn: number; n: number; rid: string; cardUnit: Line35[]; mainId: string; head: string; prevPaise?: number };
      };
    };
    const hi35 = (said: string) => lang().lang === "hi" || /\b(?:ek|do|teen|chaar|char|paanch|chhe|saat|aath|nau|das|dus|kar|karo|kardo|chahiye|dena|wala|wale|plate|aur|haan)\b/i.test(said);
    const numW35 = (n: number, hi: boolean) => (hi ? QTY_HI35 : QTY_EN35)[n] ?? String(n);
    const mains35 = (lines: Line35[]) => lines.filter((l) => !SIDE35.has(tools.dish(l.dishId)?.course ?? ""));
    const scaledOrder = (restaurantId: string, unit: Line35[], n: number, extras: Line35[], head: string): AgentReply | undefined => {
      try {
        const lines = [...unit.map((l) => ({ dishId: l.dishId, qty: Math.min(20, l.qty * n) })), ...extras.filter((e) => !unit.some((u) => u.dishId === e.dishId))];
        for (const l of lines) {
          const d = tools.dish(l.dishId);
          if (!d || !d.available) return undefined;
          tools.allowDish(d);
        }
        const q = tools.quote(tools.buildCart(restaurantId, lines).id);
        const card = tools.hydrateOption(q.id, head, "The same order, in the quantity you asked for.");
        state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), card];
        const r = orderCard(card);
        if (!r.confirmation) return undefined;
        q35.q35 = { restaurantId, unit: unit.map((l) => ({ ...l })), n };
        return { ...r, options: [card], pick: card.optionId, runnerUps: [] };
      } catch {
        return undefined;
      }
    };
    const inProgress35 = (): { optionId: string; conf: ConfirmationCard; billOpen: boolean } | undefined => {
      const m = m31();
      if (m.stage === "confirm" && m.pending) return { optionId: m.pending.optionId, conf: m.pending.conf, billOpen: false };
      if (m.stage === "method" && vs.bill?.conf && vs.bill.optionId) return { optionId: vs.bill.optionId, conf: vs.bill.conf, billOpen: true };
      return undefined;
    };
    const groupOf35 = (card: OptionCard | undefined, lines: Line35[]): { people?: number } | undefined => {
      const p = card?.group?.size ?? 1;
      if (lines.length < 2) return undefined;
      if (p > 1) return { people: p };
      return mains35(lines).length >= 2 ? {} : undefined;
    };
    const groupAsk35 = (said: string, rid: string, cardUnit: Line35[], n: number, head: string, g: { people?: number }, prevPaise?: number): AgentReply | undefined => {
      const main = mains35(cardUnit)[0] ?? cardUnit[0];
      const name = main ? tools.dish(main.dishId)?.name : undefined;
      if (!main || !name) return undefined;
      const hi = hi35(said);
      q35.q35 = { ...(q35.q35 ?? { restaurantId: rid, unit: cardUnit, n: 1 }), group: { turn: turnNo, n, rid, cardUnit, mainId: main.dishId, head, prevPaise } };
      const times = hi ? (n === 2 ? "do baar" : `${numW35(n, true).toLowerCase()} baar`) : n === 2 ? "twice" : `${n} times`;
      const whole = hi ? (g.people ? `${g.people} logon wala order` : "poora order") : g.people ? `the order for ${g.people}` : "the whole order";
      const text = hi ? `${n} ${name}, ya ${whole} ${times}?` : `${numW35(n, false)} ${name}, or ${whole} ${times}?`;
      return { text, spoken: text, suggestions: hi ? [`${n} ${name}`, `Poora order ${times}`] : [`${n} ${name}`, `Whole order ${times}`] };
    };
    const pending35 = (said: string): AgentReply | undefined => {
      const st = q35.q35;
      if (!st?.group) return undefined;
      const t = said.toLowerCase();
      const g = st.group;
      st.group = undefined;
      if (g.turn !== turnNo - 1) return undefined;
      const name = tools.dish(g.mainId)?.name ?? "";
      const bareName = name.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
      const whole = /\b(?:twice|times|baar|dobara|whole|poora|pura|puri|poori|entire|order for|logon wala|all of it|sab|second|doosra|dusra|both|group)\b/.test(t);
      const q = readQty35(said);
      const dish = !whole && (/\b(?:sirf|just|only|first|pehla|pehli|pehle|plates?)\b/.test(t) || (!!bareName && t.includes(bareName)) || q?.kind === "abs");
      if (whole) return scaledOrder(g.rid, g.cardUnit, g.n, [], g.head);
      if (dish) return scaledOrder(g.rid, [{ dishId: g.mainId, qty: 1 }], q?.kind === "abs" ? q.n : g.n, [], name);
      if (isAffirm(said) || /\b(?:theek|thik|ok|okay|confirm|place|haan|han|yes|yeah|sure|chalega|kar do|karo|go ahead|done)\b/.test(t)) {
        st.group = { ...g, turn: turnNo };
        const hi = hi35(said);
        const times = hi ? (g.n === 2 ? "do baar" : `${numW35(g.n, true).toLowerCase()} baar`) : g.n === 2 ? "twice" : `${g.n} times`;
        const text = hi ? `${g.n} ${name}, ya pura order ${times}?` : `${g.n} ${name}, or the whole order ${times}?`;
        return { text, spoken: text, suggestions: hi ? [`${g.n} ${name}`, `Pura order ${times}`] : [`${g.n} ${name}`, `Whole order ${times}`] };
      }
      return undefined;
    };
    const qtyTurn35 = (said: string): AgentReply | undefined => {
      const cur = inProgress35();
      if (!cur) return undefined;
      const st = q35.q35;
      let ask = readQty35(said, { bareDo: true });
      if (st?.another !== undefined && st.another === turnNo - 1) {
        st.another = undefined;
        if (!ask && SAME35.test(said.trim()) && !OTHER35.test(said)) ask = { kind: "add", n: 1 };
      }
      if (!ask || ask.kind === "people") return undefined;
      const lines = cur.conf.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }));
      const rid = cur.conf.restaurant.id;
      const keep = st && st.restaurantId === rid && st.unit.every((u) => lines.some((l) => l.dishId === u.dishId && l.qty === u.qty * st.n));
      const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
      const g0 = lines.reduce((a, l) => gcd(a, l.qty), 0) || 1;
      const unit = keep ? st!.unit : lines.map((l) => ({ dishId: l.dishId, qty: l.qty / g0 }));
      const n = keep ? st!.n : g0;
      const extras = keep ? lines.filter((l) => !st!.unit.some((u) => u.dishId === l.dishId)) : [];
      if (ask.kind === "another") {
        if (cur.billOpen) {
          q35.q35 = { restaurantId: rid, unit, n, another: turnNo };
          const text = lang().lang === "hi" ? "Same wala ek aur, ya kuch alag?" : "One more of the same, or a different dish?";
          return { text, spoken: text, suggestions: ["Same one", "Something different"] };
        }
        ask = { kind: "add", n: 1 };
      }
      const next = ask.kind === "abs" ? ask.n : ask.kind === "add" ? n + ask.n : n * ask.n;
      if (next < 1 || next > 20) return undefined;
      const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === cur.optionId);
      const head = card?.headline ?? cur.conf.lines[0]?.name ?? "Your order";
      if (next === n && keep) return scaledOrder(rid, unit, next, extras, head);
      const prevPaise = cur.conf.bill.grandTotalPaise;
      if (!keep && !extras.length && ask.kind !== "add") {
        const g = groupOf35(card, unit);
        if (g && next > 1) return groupAsk35(said, rid, unit, next, head, g, prevPaise);
      }
      return scaledOrder(rid, unit, next, extras, head);
    };
    const bakedFor35 = (lines: Line35[], n: number): boolean => {
      const mains = lines.filter((l) => !SIDE35.has(tools.dish(l.dishId)?.course ?? ""));
      return (mains.length ? mains : lines).every((l) => l.qty === n);
    };
    const buyTurn35 = (said: string): AgentReply | undefined => {
      const plain = readQty35(said);
      const n = buyQty35(said) ?? (plain?.kind === "abs" && plain.n > 1 ? plain.n : undefined);
      if (!n) return undefined;
      const cards = screenNow();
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
      const unit = named ? [{ dishId: named.dishId, qty: 1 }] : cardUnit;
      if (!named) {
        const g = groupOf35(card, cardUnit);
        if (g) return groupAsk35(said, q.restaurantId, cardUnit, n, card.headline, g);
      }
      if (!named && cardUnit.length === 1 && cardUnit[0]!.qty > 1 && !/^\s*(?:ok(?:ay)?\s+)?(?:make|change|set)\b/i.test(said)) return scaledOrder(q.restaurantId, [{ dishId: cardUnit[0]!.dishId, qty: 1 }], n, [], card.headline);
      // A bare number with cards on screen and nothing picked ("2", "do kar do", "teen chahiye"): the top card times N.
      const bareN = plain?.kind === "abs" && /^\s*(?:\d{1,2}|one|two|three|four|five|six|ek|do|teen|chaar|char|paanch)\s*(?:kar do|karo|kardo|chahiye|de do|dedo|dena|please|aur)?\s*[.!]*\s*$/i.test(said);
      if (!buyQty35(said) && !bareN) return undefined;
      if (!named && bakedFor35(cardUnit, n)) {
        const r = orderCard(card);
        if (!r.confirmation) return undefined;
        q35.q35 = { restaurantId: q.restaurantId, unit: cardUnit, n: 1 };
        return r;
      }
      return scaledOrder(q.restaurantId, unit, n, [], named?.name ?? card.headline);
    };

    // -------------------------------------------------------------------------------------------------------------
    // Paying and ordering by voice (kept): the bill's own numbers, the PIN never in chat, "pay", "order the X".
    // -------------------------------------------------------------------------------------------------------------
    const voiceTurn = (said: string, focusId: string | undefined): AgentReply | undefined => {
      const billOpen = !!vs.bill;
      const conf = vs.bill?.conf;
      if (conf && /\b(?:delivery|fee|fees|charges?|tax|taxes|gst|packaging|packing|platform|total|how much|kitna|kitne|bill)\b/i.test(said) && /\?|\b(?:how much|what|kitna|kitne|is there|any)\b/i.test(said)) {
        const b = conf.bill;
        const parts = [`items ${rupees(b.itemTotalPaise)}`, `delivery ${rupees(b.deliveryFeePaise)}`, `packaging ${rupees(b.packagingFeePaise)}`, `taxes ${rupees(b.taxesPaise)}`, ...(b.platformFeePaise ? [`platform ${rupees(b.platformFeePaise)}`] : [])];
        const head = /delivery/i.test(said) ? `Delivery is ${rupees(b.deliveryFeePaise)}. ` : /tax|gst/i.test(said) ? `Taxes are ${rupees(b.taxesPaise)}. ` : "";
        return { text: `${head}Your bill: ${parts.join(", ")}; ${rupees(b.grandTotalPaise)} all in. Say "pay" when you're ready.`, suggestions: ["Pay now", "Make it 2"] };
      }
      // "Can you show me?", "show me the bill", "dikhao" with the bill open: the same bill again, never a new order.
      if (conf && (SHOW_AGAIN.test(said) || /^\s*(?:(?:can|could) you )?show (?:me )?(?:the|my) (?:bill|order)\s*[?.!]*\s*$/i.test(said))) {
        const what = conf.lines.map((l) => `${l.qty > 1 ? `${l.qty} × ` : ""}${l.name.replace(/\s*\([^)]*\)\s*$/, "")}`).join(", ");
        const hiLang = lang().lang === "hi" || /\bdikhao|dikha do\b/i.test(said);
        const text = hiLang ? `Yeh raha: ${what}, ${rupees(conf.bill.grandTotalPaise)} sab milake. Pay karne ke liye "pay" boliye.` : `Here it is: ${what}, ${rupees(conf.bill.grandTotalPaise)} in total. Say "pay" when you're ready.`;
        return { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), confirmation: conf, suggestions: ["Pay now", "Change it"] };
      }
      // "Still good?" (the usual) or another bill offer answered yes.
      const bo = (state as { r20?: { billOffer?: { optionId: string; turn: number } } }).r20?.billOffer;
      if (bo && bo.turn === (talkState.turns ?? 0) - 1 && isAffirm(said) && !vetoYes(said)) {
        (state as { r20?: { billOffer?: unknown } }).r20!.billOffer = undefined;
        const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === bo.optionId);
        if (card && state.options.has(card.optionId)) return orderCard(card);
      }
      if (pinSaid(said, billOpen)) {
        const n = vs.pinLines ?? 0;
        vs.pinLines = n + 1;
        return { text: PIN_LINES[n % PIN_LINES.length]!, suggestions: [] };
      }
      const pay = payIntent(said, billOpen);
      if (pay) {
        if (billOpen) {
          return {
            text: pay.app ? `Opening UPI with app ${pay.app}. Type your PIN in the keypad to pay.` : /^(?:Opening UPI|UPI is open)/.test(talkState.lastText ?? "") ? "UPI is open: choose app A, B or C and type your PIN in the keypad." : "Opening UPI. Pick an app, then type your PIN in the keypad to pay.",
            spoken: pay.app ? `Opening app ${pay.app}. Type your PIN to pay.` : "Opening UPI. Pick an app, then type your PIN.",
            act: { kind: "pay", ...(pay.app ? { app: pay.app } : {}) },
          };
        }
        const card = currentCard(tools, focusId);
        if (card) return orderCard(card);
        return { text: "There's no bill open yet. Which dish should I order?", suggestions: ["Something light", "Surprise me"] };
      }
      const oa = orderAsk(said);
      if (oa) {
        const la = state.lastAsked;
        if (la && !focusId && /^(?:it|this|that|this one|that one|)$/.test(oa.target.trim())) {
          const d = tools.dish(la.dishId);
          if (d && isSafe(d, customer, state)) return orderDish(tools, d.id);
        }
        const tg = orderTarget(tools, oa, focusId);
        if (tg?.card) return orderCard(tg.card);
      }
      return undefined;
    };

    // -------------------------------------------------------------------------------------------------------------
    // The turn
    // -------------------------------------------------------------------------------------------------------------
    if (!allergiesConfirmed(customer)) {
      // Never asked about allergies: no cards, no carts, only the question. Silence is never "none".
      state.lastOptionIds = [];
      reply = { text: ALLERGY_QUESTION, spoken: ALLERGY_QUESTION };
      intent = "allergy_question";
    } else if (inp.type === "start_fresh") {
      reply = turn37(ctx, "start over", { now: now() }).reply;
      reply = { ...reply, thread: null };
      intent = "start_over";
    } else if (inp.type === "tweak") {
      if (!TWEAKS.includes(inp.tweak)) throw new AgentError("bad_request", "unknown tweak");
      // The tweak chips run as the words they stand for on the one path ("cheaper", "less spicy", "something light",
      // "something else"). A reason chip right after two dismissals re-ranks only; a regular tweak still teaches taste.
      const words: Record<string, string> = { cheaper: "cheaper", milder: "less spicy", lighter: "lighter", different_cuisine: "something else" };
      const s37 = state37(state);
      const r37Screen = s37.view === "dishes" && screenBefore.some((c) => s37.screen.includes(c.optionId));
      if (!r37Screen && screenBefore.length) {
        // The first-timer picks (first_picks) are not an r37 search: their tweak keeps those picks' own rules.
        const t = tweakReply(ctx, inp.tweak, screenBefore);
        reply = t.reply;
        signal = t.signal;
      } else {
        const t = turn37(ctx, words[inp.tweak]!, { now: now() });
        reply = t.reply;
        if (streakBefore < REASON_AFTER37 && screenBefore.length) signal = inp.tweak === "cheaper" ? { type: "cheaper" } : inp.tweak === "milder" ? { type: "less_spicy" } : undefined;
      }
      intent = `tweak_${inp.tweak}`;
    } else if (inp.type === "took") {
      reply = tookReply(ctx, inp.fields);
      state.tookShown = true;
    } else if (inp.type === "first_picks") {
      reply = firstPicksReply(ctx, now(), typeof inp.excludeDishId === "string" ? inp.excludeDishId : undefined);
    } else if (inp.type === "choose_option") {
      reply = choose(inp.optionId);
    } else if (inp.type === "reorder_usual") {
      const u = tools.getUsuals().find((x) => x.id === inp.usualId);
      if (!u) reply = { text: "I couldn't find that usual any more. Tell me what you'd like instead.", suggestions: DEFAULT_SUGGESTIONS };
      else {
        try {
          const q = tools.quote(tools.buildCart(u.restaurantId, u.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
          reply = confirmationReply(tools, q.id, `Your usual from ${u.restaurantName}.`);
        } catch (e) {
          reply = { text: `Sorry, your usual isn't available right now: ${plainError(e)}.`, suggestions: DEFAULT_SUGGESTIONS };
        }
      }
    } else if (inp.type === "remove_dish") {
      const opt = state.options.get(inp.optionId);
      const q = opt ? state.quotes.get(opt.quoteId) : undefined;
      const gone = q?.lines.find((l) => l.dishId === inp.dishId);
      if (!q) reply = { text: "That option has expired. Tell me what you'd like and I'll find fresh ones.", suggestions: DEFAULT_SUGGESTIONS };
      else if (!gone) throw new AgentError("bad_request", "That dish is not on this option.");
      else {
        signal = { type: "removed_dish", dishId: gone.dishId };
        const rest = q.lines.filter((l) => l.dishId !== gone.dishId);
        if (!rest.length) reply = { text: `Removed ${gone.name}. Tell me what you'd like instead.`, suggestions: DEFAULT_SUGGESTIONS };
        else {
          try {
            const nq = tools.quote(tools.buildCart(q.restaurantId, rest.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
            const card = tools.hydrateOption(nq.id, headlineFor({ lines: nq.lines }, 1), "");
            state.lastOptionIds = [card.optionId];
            state.lastCards = [card];
            reply = { text: `Without ${gone.name}: ${rupees(nq.bill.grandTotalPaise)} all in. Tap This one to order.`, options: [card], suggestions: ["Something else"] };
          } catch (e) {
            reply = { text: `Sorry, I couldn't re-price that: ${plainError(e)}. Want me to look again?`, suggestions: DEFAULT_SUGGESTIONS };
          }
        }
      }
    } else if (inp.type === "order_dish") {
      reply = orderDish(tools, inp.dishId, inp.qty);
    } else if (inp.type === "dismiss") {
      // "Not this" (round 37 KEEP): one fresh card in the same slot from the same request, never a repeat.
      reply = dismiss37(ctx, inp.optionId);
      intent = "dismiss";
    } else if (inp.type === "undo_dismiss") {
      reply = undo37(ctx, inp.optionId);
      intent = "undo_dismiss";
    } else if (inp.type === "similar") {
      // "Something like it": the r37 request for that kind of food, never the same dish again.
      const d = tools.dish(inp.dishId);
      const said = d ? (d.kind && food(d.kind) ? food(d.kind)!.en : d.name) : "show me more";
      const t = turn37(ctx, said, { now: now() });
      reply = t.reply;
      intent = t.intent;
    } else if (inp.type === "text") {
      const g0 = performance.now();
      const h35 = heardOf(inp);
      const ctx35 = { cards: screenBefore.length > 0, billOpen: !!vs.bill, confirmOpen: m31().stage === "confirm" && !!m31().pending };
      let said = inp.text.slice(0, 1000);
      const fixed = fixHearing35(said, ctx35);
      if (fixed) said = fixed;
      // H0 (Carmack, talk.ts): words rewritten into ones the r37 path reads; nothing when talk.ts has no match.
      const tw = talkWords37(ctx, said);
      // A rewrite never drops a restriction (Steve, safety): every exclusion, diet, no-list item and allergen in the
      // words said must still be read from the rewrite, else the words said stand ("burger, kebab ke alawa" stays).
      // Nor does it add a dish to words that already name one ("who makes good momos" is never "who cakes good momos").
      const foodsKept = (a: string, b: string) => {
        const fa = readMessage(a).foods ?? [];
        return !fa.length || (readMessage(b).foods ?? []).every((f) => fa.includes(f));
      };
      if (tw && keepsLimits(said, tw, customer.tasteProfile.spiceLevel) && foodsKept(said, tw)) said = tw;
      // A diet, exclusion or no-list item new to this chat (one already in force is not new: "mini veg biryani" in a veg
      // chat, Steve round 2). With allergens and dislikes too unless only the request limits are asked for.
      const newLimit = (w: string, o: { requestOnly?: boolean } = {}): boolean => {
        // "Is the second one veg?" asks about a card; it sets nothing.
        // "Ambur Chicken Biryani jain ke liye chalega?" asks whether a dish suits a diet: a question, never a new limit.
        if (o.requestOnly && (/^\s*(?:(?:and|so|ok|hmm)\s+)?(?:is|are|does|do|did|can|kya|has|have)\b/i.test(w) || /\?\s*$/.test(w)) && !/\b(?:only|sirf|please|pls|show|give|i want|chahiye)\b/i.test(w)) return false;
        const rm = readMessage(w);
        const req = state37(state).req;
        if ((!!rm.diet && rm.diet !== req.diet) || rm.clear.includes("jain") || rm.exclude.some((x) => !req.exclude.includes(x)) || noListOf(w).length > 0) return true;
        return !o.requestOnly && (readNo(w).foods.length > 0 || understand(w, customer.tasteProfile.spiceLevel).allergens.length > 0);
      };
      if (/^\s*do\s*[.!]*\s*$/i.test(said)) said = "2";
      if (/\b(?:chahiye|dikhao|kuch|hai|karo|kar do|wala|mujhe|aur|nahi|khana|batao|mangwa)\b/i.test(said)) lang().lang = "hi";
      else if (/[a-z]{3,}/i.test(said) && !/\b(?:haan|achha|theek|ji)\b/i.test(said)) lang().lang = undefined;
      const low35 = !!h35.viaVoice && (h35.voiceConfidence ?? 1) < 0.5;
      const focusId = inp.focus?.optionId;
      let done: AgentReply | undefined;

      // 1. Injection and the food-world gate: off-topic text never reaches a search.
      if (isInjection(said)) {
        scopeSeen = "injection";
        done = { text: rotate(INJECTION_LINES, talkState.lastText, turnNo), suggestions: ["Something light", "Surprise me"] };
        intent = "injection";
      } else if (!phoneOnly) {
        let matcher: FuzzyMatcher | undefined;
        const sc = scope(said, { hasThread: screenBefore.length > 0, menuHas: (w) => (matcher ??= languageContext(tools, now()).matcher!)?.has(w) ?? false });
        scopeSeen = sc.scope;
        // Off-topic only when nothing in it is food-world: "any other kinds?" and half-heard speech are not off-topic.
        const rm = readMessage(said, { onScreen: screenBefore.length, view: state37(state).view, dish: state37(state).req.dish });
        const halfHeard = /\b(?:uh+|um+|umm+|hmm+|erm+)\b|\.\.\.|…/i.test(said) || trailsOff35(said, heardOf(inp));
        if (sc.scope === "off" && !sc.creative && (rm.intent !== "unclear" || halfHeard || pastAsk(said) || chainIn(said) || (screenBefore.length && (SHOW_AGAIN.test(said) || HEAT_MEAN.test(said))))) sc.scope = "food";
        scopeSeen = sc.scope;
        if (sc.scope === "off") {
          // Mid-thread the chips continue the thread; the cards stay where they were.
          done = { text: rotate(sc.creative ? creativeLines(sc.creative) : REFUSAL_LINES, talkState.lastText, turnNo), suggestions: screenBefore.length ? ["Order the first one", "Show me more"] : ["Something light", "Surprise me"] };
          intent = "off_topic";
        } else if (sc.meta) {
          done = { text: META_LINE, suggestions: ["Something light", "Surprise me"] };
          intent = "meta";
        } else if (sc.smalltalk) {
          done = { text: rotate(SMALLTALK_LINES, talkState.lastText, turnNo), suggestions: ["Something light", "Surprise me"] };
          intent = "smalltalk";
        } else if (sc.scope === "mixed" && sc.foodText) {
          // The food part of a mixed line keeps every filter, food and no-list item said ("25 rs, 4 plus, 10 minute"
          // is all food talk, never just "25 rs").
          const a = readMessage(said);
          const b = readMessage(sc.foodText);
          const lost = (["maxPaise", "minRating", "maxMinutes", "diet", "spice"] as const).some((k) => a[k] !== undefined && b[k] === undefined) || a.foods.some((f) => !b.foods.includes(f)) || a.exclude.some((f) => !b.exclude.includes(f));
          if (!lost) said = sc.foodText;
        }
      }

      // "What do you mean by milder?" with dishes on screen: the heat word explained from the lead card's own spice level.
      if (!done && screenBefore.length && HEAT_MEAN.test(said)) {
        const s37h = state37(state);
        const leadId = s37h.offer?.optionId ?? s37h.aloud?.[0] ?? s37h.screen[0];
        const card = screenBefore.find((c) => c.optionId === leadId) ?? screenBefore[0]!;
        const d = tools.dish(card.dishes[0]!.dishId);
        if (d) {
          const nm = d.name.replace(/\s*\([^)]*\)\s*$/, "");
          const word = /spic|hot|teekh/i.test(said) && !/mild/i.test(said) ? "spicier" : "milder";
          const lines = word === "milder"
            ? [`Milder means less heat. The ${nm} is ${d.spiceLevel} of 4 on our spice scale.`, `Less chilli, so it's gentler. On our scale of 4, the ${nm} sits at ${d.spiceLevel}.`]
            : [`Spicier means more chilli heat. The ${nm} is ${d.spiceLevel} of 4 on our spice scale.`, `More chilli, so it bites more. On our scale of 4, the ${nm} sits at ${d.spiceLevel}.`];
          const text = lines.find((l) => l !== talkState.lastText) ?? lines[0]!;
          done = { text, spoken: text, suggestions: ["Order this", "Show me more"] };
          intent = "explain";
        }
      }
      // UPI already sent for the bill on screen (Steve, safety 13): a bare yes stays on that bill (the same sheet, the
      // same ₹), never the cards from before.
      const pay37 = (state as { pay37?: { optionId?: string } }).pay37;
      if (!done && pay37 && vs.bill && (isAffirm(said) || /^\s*(?:ok|okay|yes|haan)?\s*(?:send it|do it|go ahead|bhej do|kar do)\s*$/i.test(said)) && !vetoYes(said)) {
        const tot = vs.bill.conf?.bill.grandTotalPaise;
        const hiP = lang().lang === "hi";
        const text = hiP
          ? `Aapka${tot ? ` ${rupees(tot)} ka` : ""} bill abhi khula hai: UPI request phone pe hai, apne PIN se approve kijiye. PIN ke bina kuch charge nahi hoga.`
          : `Your bill${tot ? ` for ${rupees(tot)}` : ""} is still open: the UPI request is on your phone, so approve it with your PIN. Nothing is charged until you do.`;
        // No act: payment starts only from the pay sheet or "pay", once per bill (Steve, R3-1). The request is already sent.
        done = { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), suggestions: ["Pay now"] };
        intent = "pay";
      }
      // A bare "no" to Genie's own confirm ("Shall I place it?"): nothing is placed, said so, and the cards stay to pick
      // from, never "I missed that" (Steve).
      if (!done && m31().stage === "confirm" && m31().turn === turnNo - 1 && /^\s*(?:no|nope|nah|na|nahi|nahin|not now|no thanks|no thank you|mat karo|rehne do)\s*[.!]?\s*$/i.test(said)) {
        const hiN = lang().lang === "hi" || readMessage(said).hi;
        const text = hiN ? "Theek hai, order nahi kiya. Screen se koi aur chunein, ya kuch aur dekhein?" : "Okay, I won't place it. Want another one on your screen, or something else?";
        done = { text, spoken: text, suggestions: hiN ? ["Doosra wala", "Kuch aur"] : ["The second one", "Something else"] };
        intent = "no";
        (state37(state) as { declined?: { turn: number; optionId?: string } }).declined = { turn: turnNo, optionId: m31().pending?.optionId };
      }
      // A bare yes to "Want another one on your screen?": which one, asked with two other cards named, never the confirm
      // of the dish just declined (Steve).
      {
        const dc = (state37(state) as { declined?: { turn: number; optionId?: string } }).declined;
        if (!done && dc && dc.turn === turnNo - 1 && isAffirm(said) && !vetoYes(said)) {
          const others = screenBefore.filter((c) => c.optionId !== dc.optionId);
          const nm = (c: OptionCard) => `${(c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "")} from ${c.restaurant.name.replace(/\.$/, "")}`;
          const hiY = lang().lang === "hi" || readMessage(said).hi;
          const [a, b] = others;
          const text = a && b
            ? hiY ? `Kaunsa: ${nm(a)}, ya ${nm(b)}?` : `Which one: the ${nm(a)}, or the ${nm(b)}?`
            : hiY ? "Kaunsa chahiye? Dish ka naam boliye." : "Which one would you like? Tell me the dish.";
          done = { text, spoken: text, suggestions: a && b ? [nm(a).split(" from ")[0]!, nm(b).split(" from ")[0]!] : ["Something else"] };
          intent = "which_one";
        }
      }
      // "I don't want the first one", "not the second one", "pehla wala nahi": Not this on that card, never a pick
      // (Steve, safety 5).
      if (!done && screenBefore.length && NEG_PICK.test(said)) {
        const card = ordinalCard(said, screenNow());
        if (card) {
          // The refused dish comes back in rejected (Sahil's round 22 rule, R4-5).
          done = { ...dismiss37(ctx, card.optionId), rejected: card.dishes.map((d) => d.dishId) };
          intent = "dismiss";
        }
      }
      // The on-phone reader (when loaded): one read per text turn, awaited up to a fixed limit. Over the limit the
      // read is not used ("slow", logged) and the turn is rules only; three slow turns turn it off for this chat.
      // It never decides a search: only a yes or a pick (step 3), when the rules see neither.
      let read26: ModelRead | "slow" | "error" | undefined;
      if (opts.askModel && !done) {
        const c26 = state as ConversationState & { s26?: { slow: number; off?: boolean } };
        const am = opts.askModel();
        if (!am || c26.s26?.off) log26 = { status: "off" };
        else {
          read26 = await readerWithin(am, said, { cards: screenBefore.length, offer: !!state37(state).offer, bill: !!vs.bill }, opts.readerBudgetMs ?? READER_LIMIT_MS);
          if (read26 === "slow") {
            c26.s26 ??= { slow: 0 };
            if (++c26.s26.slow >= 3) c26.s26.off = true;
            log26 = { status: "slow" };
          } else if (read26 === "error") log26 = { status: "error" };
          else log26 = { status: "ok", ms: Math.round(read26.ms), intent: read26.intent };
        }
      }

      // 2. An order in progress: quantity, the confirm, the bill, pay, the PIN, "order the X".
      // "Let me think", "ek minute", "ruko": wait. Nothing new on screen, the cards and an open bill stay as they are.
      if (!done && !phoneOnly && isThinking(said)) {
        const hiT = lang().lang === "hi" || readMessage(said).hi;
        const s37t = state37(state);
        const keep = s37t.offer?.optionId ?? s37t.aloud?.[0];
        const text = hiT ? "Aaram se, koi jaldi nahi." : "Take your time.";
        done = { text, spoken: text, wait: true, ...(keep && screenBefore.some((c) => c.optionId === keep) ? { highlight: keep } : {}), suggestions: [] };
        if (s37t.offer) s37t.offer = { ...s37t.offer, turn: turnNo };
        intent = "wait";
      }
      if (!done && !phoneOnly && !low35) {
        const qty = pending35(said) ?? (inProgress35() ? qtyTurn35(said) : buyTurn35(said));
        if (qty) {
          done = qty;
          intent = "quantity";
          // The new quantity is confirmed in one sentence (money31), like any order said in words.
          if (qty.confirmation) {
            try {
              done = money31(ctx, qty, { said: "", textTurn: true, order: orderCard, focus: inp.focus?.optionId });
            } catch (e) {
              console.error("[agent] money31 failed:", e instanceof Error ? e.message : e);
            }
          }
        }
      }
      // A voice line we could not read, or "for two / four": one either/or question, never an order.
      // Hesitation with nothing to hold on to ("uh yeah that one the thing"): ask, never act on it.
      const hedged = /\b(?:uh+|um+|umm+|hmm+|erm+|er)\b/i.test(said) && /\b(?:the thing|thingy|whatsit|whatever it is)\b|\b(?:the|a|an|that|this|of|about|with)\s*[.?!]*$/i.test(said);
      const unclearSpeech = hedged || low35 || trailsOff35(said, h35);
      if (!done && unclearSpeech && (ctx35.confirmOpen || ctx35.billOpen)) {
        // A confirm or bill is open: the kept round 35 line ("I heard X. Shall I place it?").
        const u = unclearReply35(state, said, { turn: turnNo, hi: lang().lang === "hi", cards: screenBefore.map((c) => ({ name: (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "") })), confirmOpen: true, lowConfidence: low35 });
        done = { text: u.text, spoken: u.text, suggestions: u.suggestions.map((x) => (x === "Show 3 more" ? "Show me more" : x)) };
        intent = "unclear";
        if (ctx35.confirmOpen) m31().turn = turnNo;
      } else if (!done && unclearSpeech) {
        // One short either/or question back, naming the two said aloud; never an order. The third in a row: tap or type.
        const s37 = state37(state);
        const byId = (id?: string) => screenBefore.find((c) => c.optionId === id);
        const pair = s37.view === "dishes" ? [byId(s37.aloud?.[0]) ?? screenBefore[0], byId(s37.aloud?.[1]) ?? screenBefore[1]].filter((c): c is OptionCard => !!c) : [];
        const nm = (c: OptionCard) => `the ${(c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "")} from ${c.restaurant.name.replace(/\.$/, "")}`;
        const hi = lang().lang === "hi" || /\b(?:woh|wo|wala|wali|matlab|yeh|ye)\b/i.test(said);
        const n = (s37.unclear = (s37.unclear ?? 0) + 1);
        let text: string;
        if (n >= 3) text = hi ? "Awaaz saaf nahi aa rahi. Tap or type kar dijiye?" : "It's a bit loud where you are. Could you tap or type it?";
        else if (pair.length) {
          // Short (one dish, its kitchen, one either/or): the first said aloud, or something else.
          const a = nm(pair[0]!);
          text = hi ? (n === 1 ? `Sorry, ${a.replace(/^the /, "")}, ya kuch aur?` : `${a.replace(/^the /, "")} wala, ya koi aur?`) : n === 1 ? `Sorry, did you mean ${a}, or something else?` : `Was it ${a}, or another dish?`;
        }
        else text = hi ? (n === 1 ? "Maaf kijiye, kuch khaas dish ya koi type, jaise biryani?" : "Ek baar phir: koi dish, ya koi type?") : n === 1 ? "Sorry, I missed that. A dish, or a kind of food like biryani?" : "Could you say it again: a dish, or a kind of food?";
        done = { text, spoken: text, suggestions: pair.length ? ["The first one", "Show me more"] : ["Something light", "Surprise me"] };
        intent = "unclear";
      } else clearTurn35(state);
      if (!done && !phoneOnly) {
        // "Dinner for two, what do you have": a broad ask first (the kinds of food); the count is not a category and
        // is never asked before it (Steve, fresh4).
        const c = readMessage(said).intent === "broad" ? undefined : countAsk35(said, h35, lang().lang === "hi");
        if (c) {
          done = { text: c, spoken: c, suggestions: ["For two", "For four"] };
          intent = "unclear";
        }
      }
      // The chat's no list ("no rice", "chawal aur roti nahi") and dishes refused by name: held for the whole chat.
      const safeNow = safe37(state);
      const noNews = saidOrder(said, noListOf(said).filter((x) => !safeNow.noMade.includes(x)));
      safeNow.noMade.push(...noNews);
      const refused = !done ? refusedIn(tools, said) : undefined;
      let rejectedNow: string[] | undefined;
      let note37: string | undefined;
      // Disliked ingredients (0023): "pizza, no cheese", "pyaz nahi". Lifted only in words ("onion is fine now").
      const lifted = readLift(said).foods;
      if (lifted.length) {
        safeNow.avoid = (safeNow.avoid ?? []).filter((w) => !lifted.includes(w));
        safeNow.noMade = safeNow.noMade.filter((w) => !lifted.includes(w));
      }
      // Mirrored where the older readers and tests look for the no list (read-only for them; r37 keeps its own).
      (state as { notMadeFrom?: string[] }).notMadeFrom = safeNow.noMade.length ? [...safeNow.noMade] : undefined;
      // "No not egg, chicken": a swap of the filling on screen (R4-8), never a dislike of egg for the chat.
      const swapLike = screenBefore.length > 0 && /^\s*(?:no[,.!]?\s+)?(?:not|nahi)\s+(?:the\s+)?[a-z]+(?:\s+(?:one|wala))?\s*,\s*[a-z]+/i.test(said) && readMessage(said).foods.length > 0;
      const allNo = swapLike ? [] : noListAll(said);
      const avoidNews = [...new Set([...(swapLike ? [] : readNo(said, refused ? [refused.name] : []).foods), ...allNo])].filter((w) => AVOID_WORDS[w] && !lifted.includes(w) && !(safeNow.avoid ?? []).includes(w));
      if (avoidNews.length) safeNow.avoid = [...(safeNow.avoid ?? []), ...avoidNews];
      // Only a dislike or a lift said ("no onion please", "onion is fine now"): noted, and the request on the table again.
      if (!done && (avoidNews.length || lifted.some((w) => AVOID_WORDS[w])) && !noListOf(said).length) {
        const restA = said.replace(/\b(?:no|not|without|bina|avoid|skip|hold the|please|pls|now|is|are|fine|ok|okay|chalega|nahi|mat|daalna|dalna|chahiye|actually|also|bilkul|koi bhi)\b/gi, " ");
        const said0 = [...avoidNews, ...lifted];
        const leftover = contentWords(restA).filter((w) => !said0.some((k) => k === w || AVOID_WORDS[k]?.test(w)));
        if (!leftover.length) {
          const back = lifted.filter((w) => AVOID_WORDS[w]);
          const t = again37(ctx, avoidNews, { now: now(), ...(avoidNews.length ? {} : { lead: `Sure, ${back.join(" and ")} is fine again` }) });
          done = t.reply;
          intent = "avoid";
        }
      }
      if (refused) {
        for (const id of refused.ids) if (!safeNow.refused.includes(id)) safeNow.refused.push(id);
        rejectedNow = refused.ids;
        note37 = `No ${refused.name}, then.`;
      }
      if (noNews.length && !done) {
        const rest = said.replace(/\b(?:no|not|without|bina|avoid|skip)\s+(?:any\s+)?(?:rice|chawal|wheat|roti|rotis|atta|maida|flour|naan|chapati)(?:\s*(?:,|or|and|aur)\s*(?:rice|chawal|wheat|roti|rotis|atta|maida|flour|naan|chapati))*\b|\b(?:rice|chawal|wheat|roti|atta|maida)(?:\s*(?:,|or|and|aur)\s*(?:rice|chawal|wheat|roti|atta|maida))*\s+(?:nahi|nahin|mat|free)\b/gi, " ");
        const asksMore = readMessage(rest, { onScreen: screenBefore.length, view: state37(state).view, dish: state37(state).req.dish });
        if (!asksMore.foods.length && !asksMore.meal && !asksMore.cuisine && !asksMore.mood && !asksMore.diet && asksMore.intent !== "broad") {
          // Every item said back, in the order said ("No wheat, rice, millet, oats or corn, noted.").
          const said8 = allNo.length > noNews.length ? allNo : [...safeNow.noMade].sort((a, b) => (a === "wheat" ? -1 : b === "wheat" ? 1 : 0));
          const t = again37(ctx, [said8.length > 2 ? `${said8.slice(0, -1).join(", ")} or ${said8.at(-1)}` : said8.join(" or ")], { now: now() });
          done = t.reply;
          intent = "no_list";
        }
      }
      let orderBase: AgentReply | undefined;
      let wantBare: number | undefined;
      // "Add a coke" at the confirm question: the same kitchen's dish added to the order, confirmed again.
      if (!done && m31().stage === "confirm" && m31().pending) {
        // "Add dessert", "kuch meetha bhi" at the confirm: a sweet or a drink from the same kitchen (the card asked).
        const adC = addOnOf(said);
        const pendCard = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === m31().pending!.optionId);
        const viaKind = adC?.kind === "add" && (adC.what === "sweet" || adC.what === "drink") && pendCard ? addOnCard37(tools, adC.what, adC.qty, [pendCard], pendCard.optionId, lang().lang === "hi") : undefined;
        const added: { card?: OptionCard; text?: string } | undefined = viaKind ? { card: viaKind.card } : addAtConfirm37(tools, said, m31().pending!.conf);
        // Over the budget set (Steve, safety 10): said before any bill, and asked.
        const capA = state37(state).req.maxPaise;
        if (added?.card && capA !== undefined && spendPaise(state, added.card.bill) > capA) {
          const mm = m31() as { stage?: string; pending?: unknown };
          mm.stage = undefined;
          mm.pending = undefined;
          state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), added.card];
          const s37a = state37(state);
          s37a.screen = [added.card.optionId];
          s37a.aloud = [added.card.optionId];
          s37a.offer = { optionId: added.card.optionId, turn: turnNo };
          const text = `With that it comes to ${rupees(added.card.bill.grandTotalPaise)}, over your ${rupees(capA)} budget. Add it anyway?`;
          done = { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: [added.card], pick: added.card.optionId, suggestions: ["Yes", "No, keep it as it is"] };
          intent = "add_on";
        } else if (added?.card) {
          const mm = m31() as { stage?: string; pending?: unknown };
          mm.stage = undefined;
          mm.pending = undefined;
          state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), added.card];
          orderBase = orderCard(added.card);
          intent = "order";
        } else if (added?.text) {
          done = { text: added.text, spoken: added.text, suggestions: ["Yes", "No"] };
          intent = "order";
        }
      }
      // A message that is only a phone number: never a yes, never an order; the offer stays open.
      if (!done && !orderBase && phoneOnly) {
        const s37p = state37(state);
        if (s37p.offer) s37p.offer = { ...s37p.offer, turn: turnNo };
        const offered = screenBefore.find((c) => c.optionId === s37p.offer?.optionId);
        const text = offered
          ? `I don't need your number to order: your address is on file. Shall I get the ${offered.dishes[0]?.name.replace(/\s*\([^)]*\)\s*$/, "") ?? offered.headline}?`
          : `I don't need your number to order: your address is on file. ${screenBefore.length ? "Which one would you like?" : "What would you like to eat?"}`;
        done = { text, spoken: text, suggestions: offered ? ["Yes", "Something else"] : screenBefore.length ? ["Order the first one", "Show me more"] : ["Something light", "Surprise me"] };
        intent = "phone";
      }
      // "Can you show me?" with cards on screen: the same cards, the one on offer first, the offer kept.
      if (!done && !orderBase && !vs.bill && !m31().stage && screenBefore.length && SHOW_AGAIN.test(said)) {
        const s37s = state37(state);
        const lead = screenBefore.find((c) => c.optionId === (s37s.offer?.optionId ?? s37s.aloud?.[0])) ?? screenBefore[0]!;
        const cards = [lead, ...screenBefore.filter((c) => c !== lead)];
        s37s.offer = { optionId: lead.optionId, turn: turnNo };
        const nm = lead.dishes[0]?.name.replace(/\s*\([^)]*\)\s*$/, "") ?? lead.headline;
        const text = `Here it is: the ${nm} from ${lead.restaurant.name.replace(/\.$/, "")}, ${rsOf(lead.bill.grandTotalPaise)}. Shall I get it?`;
        done = { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: cards, pick: lead.optionId, runnerUps: cards.slice(1).map((c) => c.optionId), offer: { kind: "bill", optionId: lead.optionId, question: "Shall I get it?" }, suggestions: ["Order this", "Something else"] };
        intent = "show";
      }
      if (!done && !orderBase) {
        orderBase = voiceTurn(said, focusId);
        // 3. A pick from the screen: "order the first one", "the second", "that one", a dish named, a yes to the offer.
        const st = state37(state);
        // A yes to a card offered last turn while a bill is open (the usual, R4-6) picks that card: its own bill, never pay.
        const offerYes = !!st.offer && st.offer.turn === turnNo - 1 && st.offer.optionId !== vs.bill?.optionId && m31().stage !== "confirm" && isAffirm(said) && !vetoYes(said) && !/\b(?:pay|upi|gpay)\b/i.test(said);
        // A position pick of the cards shown after the bill opened, or after it was dropped (SF5), is a new pick: its own bill.
        const posPick = m31().stage !== "confirm" && (!vs.bill || !screenBefore.some((c) => c.optionId === vs.bill!.optionId)) && readMessage(said, { onScreen: screenBefore.length, view: st.view, dish: st.req.dish }).intent === "select";
        // A position pick a turn or more after the confirm was answered ("no", then "the second one"): a new pick, never
        // "didn't catch" (Steve). The confirm asked on the turn just before is r31money's to handle.
        const posAfterConfirm = m31().stage === "confirm" && m31().turn !== undefined && m31().turn! < turnNo - 1 && !NEG_PICK.test(said) && readMessage(said, { onScreen: screenBefore.length, view: st.view, dish: st.req.dish }).intent === "select";
        if (!orderBase && st.view === "dishes" && screenBefore.length && (!m31().stage || offerYes || posPick || posAfterConfirm)) {
          const m = readMessage(said, { onScreen: screenBefore.length, view: st.view, dish: st.req.dish });
          let card: OptionCard | undefined;
          // A question about a card ("is the first one spicy?", "which is cheaper") is answered, never a pick.
          const question = cardQuestion37(said);
          if (m.intent === "select" && m.pick && !question) card = m.pick === -1 ? screenBefore.at(-1) : screenBefore[m.pick - 1];
          // "Order this" right after Genie named one card (an answer or a comparison): that card, not the first.
          if (card && st.offer && st.offer.turn === turnNo - 1 && !/\b(?:first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|pehla|pehli|doosra|dusra|teesra)\b/i.test(said)) card = screenBefore.find((c) => c.optionId === st.offer!.optionId) ?? card;
          // "I want 3" with dishes on screen: 3 of the card on offer (else the first said aloud).
          const bare = !card && !question ? readQty35(said.replace(/^\s*(?:(?:theek|thik) hai|ok(?:ay)?|haan|yes|alright|chalo|fine)[,.!\s]+/i, "")) : undefined;
          if (bare?.kind === "abs" && contentWords(said).every((w) => /^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|chaar|paanch|plates?|of|them|it|this|that|these|those|make|want|give|take|order|get|de|dedo|dena|chahiye|bhej|bhejo|theek|thik|hai|ok|okay|haan|lagao|kar|karo)$/.test(w))) {
            const byId = (id?: string) => screenBefore.find((c) => c.optionId === id);
            card = byId(st.offer?.optionId) ?? byId(st.aloud?.[0]) ?? screenBefore[0];
            if (card && bare.n > 1) wantBare = bare.n;
          }
          if (!card && st.offer && st.offer.turn === turnNo - 1 && isAffirm(said) && !vetoYes(said)) card = screenBefore.find((c) => c.optionId === st.offer!.optionId) ?? screenBefore[0];
          if (!card && focusId && isAffirm(said)) card = screenBefore.find((c) => c.optionId === focusId);
          // The full name of a dish on screen ("the Paneer Biryani please").
          if (!card && !m.exclude.length && m.intent !== "correct" && m.intent !== "switch") {
            const key = (x: string) => x.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
            const core = key(said).replace(/^(?:(?:ok|okay|yes|haan|order|get me|i ll have|ill have|the|a)\s+)+/, "").replace(/(?:\s+(?:please|pls|then|wala|wali|chahiye))+$/, "").trim();
            if (core.split(" ").length >= 2) card = screenBefore.find((c) => key(c.dishes[0]?.name ?? c.headline) === core);
          }
          // The on-phone reader reads a yes or a pick only (never a search), and only when the rules see neither.
          // The on-phone reader reads a yes or a pick only (never a search), and only when the rules see neither.
          const rd = read26;
          if (!card && rd && rd !== "slow" && rd !== "error" && /^[\p{L}\s]{1,40}$/u.test(said) && !/\?/.test(said) && !vetoYes(said)) {
            const am = opts.askModel!()!;
            const sure = (k: string) => rd.intentP >= Math.max(0.9, readerBar(am.thresholds, `intent:${k}`));
            const PICK: Record<string, number> = { pick1: 1, pick2: 2, pick3: 3, picklast: -1 };
            const placeWord = /\b(?:first|second|third|last|1st|2nd|3rd|pehla|pehli|dusra|doosra|teesra|wala|wali)\b/i.test(said);
            if (rd.intent === "yes" && sure("yes") && st.offer && !placeWord) {
              card = screenBefore.find((c) => c.optionId === st.offer!.optionId);
              if (card && log26) log26.yes = true;
            } else if (PICK[rd.intent] !== undefined && sure(rd.intent)) {
              card = PICK[rd.intent] === -1 ? screenBefore.at(-1) : screenBefore[PICK[rd.intent]! - 1];
              if (card && log26) log26.pick = PICK[rd.intent];
            }
          }
          // The answer to "Which one: the A or the B?" by its name ("the rice box"): that card, when exactly one fits.
          if (!card && screenBefore.length >= 2 && /^(?:Which one|Kaunsa)\b/.test((st as { lastSaid?: string }).lastSaid ?? "")) {
            const ws = said.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !/^(?:the|one|please|pls|i|ill|take|want|get|me|that|wala|wali|ok|okay|yes|haan)$/.test(w));
            const hits = ws.length ? screenBefore.filter((c) => { const n = (c.dishes[0]?.name ?? c.headline).toLowerCase(); return ws.every((w) => n.includes(w.replace(/s$/, ""))); }) : [];
            if (hits.length === 1) card = hits[0];
          }
          if (card) {
            orderBase = orderCard(card);
            intent = "select";
          } else if (!st.offer && !(st.yesRuns && (st.lastReply ?? "").includes(st.yesRuns.reply)) && screenBefore.length >= 2 && ((isAffirm(said) && !vetoYes(said)) || /\b(?:between the two|which of the two|of the two|dono mein se|in dono)\b/i.test(said)) && m.intent === "unclear") {
            // A yes to "Which one do you like?": which one, asked back with the two said aloud.
            const nm = (c: OptionCard) => `the ${(c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "")} from ${c.restaurant.name}`;
            const byId = (id?: string) => screenBefore.find((c) => c.optionId === id);
            const a = byId(st.aloud?.[0]) ?? screenBefore[0];
            const b = byId(st.aloud?.[1]) ?? screenBefore[1];
            const text = lang().lang === "hi" || readMessage(said).hi || (state37(state) as { hiChat?: boolean }).hiChat ? `Kaunsa: ${nm(a!).replace(/^the /, "")}, ya ${nm(b!).replace(/^the /, "")}?` : `Which one: ${nm(a!)}, or ${nm(b!)}?`;
            done = { text, spoken: text, suggestions: ["The first one", "The second one", "Show me more"] };
            intent = "which_one";
          }
        }
      }
      // "Half portion is enough", "bada wala": the same dish in that size from the same kitchen, or said honestly.
      if (!done && !m31().stage && !vs.bill && screenBefore.length) {
        const va = variantAsk(said);
        if (va && va.kind !== "plain") {
          const s37v = state37(state);
          const got = sizeAsk37(tools, va.kind, screenBefore, s37v.offer?.optionId ?? s37v.aloud?.[0] ?? s37v.screen[0], lang().lang === "hi" || readMessage(said).hi);
          if (got) {
            if (got.card) {
              state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), got.card];
              s37v.screen = [got.card.optionId];
            }
            s37v.aloud = [got.optionId];
            s37v.offer = { optionId: got.optionId, turn: turnNo };
            done = { text: got.text, spoken: got.text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), ...(got.card ? { options: [got.card], pick: got.card.optionId } : { highlight: got.optionId }), suggestions: ["Yes", "Something else"] };
            intent = "size";
          }
        }
      }
      // An add-on with dishes on screen ("aur ek gulab jamun bhi"): the main dish stays, the add-on joins it, offered.
      // "With onion" ends Jain (R3-3); it is never an onion add-on.
      if (!done && !orderBase && !m31().stage && !vs.bill && screenBefore.length && !readMessage(said).clear.includes("jain")) {
        // "Add garlic bread": any dish named after "add" (the add-on reader knows sweets, drinks and a set list).
        const addW = /^\s*(?:(?:and|also|ok|okay)\s+)?(?:please\s+)?(?:add|also add|plus)\s+(?:a |an |some |one )?([a-z][a-z ]{2,40}?)(?:\s+(?:too|also|bhi|as well|please|pls))?\s*[.!]*$/i.exec(said);
        const ad = addOnOf(said) ?? (addW && !readMessage(said).exclude.length ? { kind: "add" as const, what: addW[1]!.trim(), qty: 1 } : undefined);
        if (ad?.kind === "add") {
          const s37a = state37(state);
          const got = addOnCard37(tools, ad.what, ad.qty, screenBefore, s37a.offer?.optionId ?? s37a.aloud?.[0], lang().lang === "hi" || readMessage(said).hi);
          if (got) {
            state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), got.card];
            s37a.screen = [got.card.optionId];
            s37a.aloud = [got.card.optionId];
            s37a.offer = { optionId: got.card.optionId, turn: turnNo };
            // Over the budget set (Steve, safety 10): said first, before any bill.
            const capB = s37a.req.maxPaise;
            if (capB !== undefined && spendPaise(state, got.card.bill) > capB) {
              const hiB = /Dono mangwa doon\?\s*$/.test(got.text);
              got.text = `${got.text.replace(/\s*(?:Shall I get both\?|Dono mangwa doon\?)\s*$/, "")} ${hiB ? `Yeh aapke ${rupees(capB)} budget se zyada hai. Phir bhi add karun?` : `That's over your ${rupees(capB)} budget. Add it anyway?`}`;
            }
            done = { text: got.text, spoken: got.text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: [got.card], pick: got.card.optionId, offer: { kind: "bill", optionId: got.card.optionId, question: "Shall I get both?" }, suggestions: ["Yes", "Something else"] };
            intent = "add_on";
          }
        }
      }
      // "Order the veg one from there": the kitchen just shown, the qualifier picks the dish there, and the bill opens.
      if (!done && !orderBase && !m31().stage && !vs.bill && /\b(?:order|get me|bhej\w*|mangwa\w*)\b/i.test(said) && /\b(?:from|at)\s+(?:there|that place|that restaurant|the same place|same place)\b|\b(?:wahan|wahaan) se\b/i.test(said)) {
        // A restriction inside the order sentence ("something with no gluten from there") holds before the pick, for
        // the rest of the chat too (Steve, safety 3).
        const alIn = understand(said, customer.tasteProfile.spiceLevel).allergens;
        if (alIn.length && /\b(?:no|without|free|avoid|allerg\w*|bina|nahi)\b/i.test(said)) for (const a of alIn) state.extraAllergens.add(a);
        const t = turn37(ctx, said, { now: now() });
        const card = t.reply.options?.[0];
        if (card) {
          state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), ...t.reply.options!];
          orderBase = orderCard(card);
          intent = "order";
        } else done = t.reply;
      }
      // A quantity said with the buy ("order 2 of the first one", or "2 kebab please" before it): the bill carries it.
      if (!done && orderBase?.confirmation && orderBase.act?.kind === "order") {
        // The party said earlier ("dinner for six") carries through chips and picks: enough portions to feed them, from
        // the menu's own "serves" (Steve, e13). Never guessed when the menu doesn't say how many one portion feeds.
        const party = (state37(state) as { party?: number }).party;
        let partyN: number | undefined;
        if (party && party > 1) {
          const opt0 = state.options.get(orderBase.act.optionId);
          const q0 = opt0 ? state.quotes.get(opt0.quoteId) : undefined;
          // A card already sized for the party, or a built set (a dish plus its add-on), is left as it was shown.
          const sized = !!q0 && (q0.lines.length > 1 || q0.lines.some((l) => l.qty > 1));
          const serves = q0 ? Math.max(0, ...q0.lines.map((l) => tools.dish(l.dishId)?.serves ?? 0)) : 0;
          if (!sized && serves > 0 && serves < party) partyN = Math.ceil(party / serves);
        }
        const wantN = buyQty35(said) ?? wantBare ?? q35.q35?.wishN ?? partyN;
        const actId = orderBase.act.optionId;
        const opt = state.options.get(actId);
        const q = opt ? state.quotes.get(opt.quoteId) : undefined;
        if (wantN && wantN > 1 && q) {
          const unit = q.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }));
          if (bakedFor35(unit, wantN)) q35.q35 = { restaurantId: q.restaurantId, unit, n: 1 };
          else {
            const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === actId);
            const r2 = scaledOrder(q.restaurantId, unit, wantN, [], card?.headline ?? q.lines[0]?.name ?? "Your order");
            if (r2) orderBase = r2;
          }
        }
        if (q35.q35) q35.q35.wishN = undefined;
      }
      // Past orders and the usual are r37's (from the real order history), unless an order is already in progress.
      const past37 = !done && !orderBase && !m31().stage && !vs.bill ? pastAsk(said) : undefined;
      // "The usual": r37's card from the real order history (marked as the usual), said by money31's kept usual line
      // (today's price against last time) and confirmed like any order.
      const usualBase = past37 === "usual" ? turn37(ctx, said, { now: now() }).reply : undefined;
      const pastNow = !!past37 && past37 !== "usual";
      if (!done && !pastNow) {
        if (orderBase) intent = intent === "select" ? "select" : "order";
        // money31 (kept): the confirm sentence, the yes to it, how to pay, UPI, "my usual", "rating or price?".
        const base = orderBase ?? usualBase ?? { text: "" };
        let r: AgentReply = base;
        try {
          r = money31(ctx, base, { said, textTurn: true, order: orderCard, focus: focusId });
        } catch (e) {
          console.error("[agent] money31 failed:", e instanceof Error ? e.message : e);
        }
        // money31's shellfish line on an empty reply is not an answer: r37 says it with the closest safe dish.
        const said31 = r.text.replace(/^\w+ (?:is|are) shellfish, so I've left (?:them|it) out\.\s*/, "").trim();
        if (orderBase || r !== base && (said31 || r.confirm || r.confirmation || r.act)) {
          done = r;
          if (!orderBase) intent = usualBase ? "past" : "order";
        } else if (usualBase) {
          done = usualBase;
          intent = "past";
        }
      }

      // 4. Allergies said in chat: kept for the whole chat; the request on the table is searched again without them.
      let allergyNews: Allergen[] = [];
      if (!done) {
        // A filling swap ("no not egg, chicken") is not an allergy unless one is said ("allergic", "can't eat").
        const swapOnly = swapLike && !/\b(?:allerg\w*|intoleran\w*|cant (?:eat|have)|can't (?:eat|have)|se allergy)\b/i.test(said);
        const al = swapOnly ? [] : understand(said, customer.tasteProfile.spiceLevel).allergens.filter((a) => !state.extraAllergens.has(a));
        if (al.length && (/\b(?:allerg\w*|no|without|free|avoid|cant (?:eat|have)|can't (?:eat|have)|vegan|intoleran\w*|se allergy)\b/i.test(said) || /एलर्जी|ऐलर्जी|बिना|नहीं|मत/.test(said))) {
          for (const a of al) state.extraAllergens.add(a);
          allergyNews = al;
        }
      }
      // H1 (Carmack, talk.ts): screen talk ("you pick", "sort by rating"). Never ahead of a restriction said this turn
      // (diet, allergy, exclusion, no list, disliked ingredient): those win. An order from it must pass every filter.
      if (!done && !allergyNews.length) {
        const restricts = newLimit(said);
        if (!restricts) {
          const tk = talk37(ctx, said, { now: now(), turn: turnNo, screen: screenNow(), focus: inp.focus?.optionId, hi: lang().lang === "hi", busy: !!vs.bill || !!m31().stage });
          if (tk?.order && !breaks(ctx, state37(state).req, tk.order, { floorRelaxed: true }).filter((b) => b !== "shown").length) {
            done = money31(ctx, orderCard(tk.order), { said, textTurn: true, order: orderCard, focus: tk.order.optionId });
            intent = "select";
          } else if (tk?.reply) {
            done = tk.reply;
            intent = tk.intent;
          }
        }
      }
      // 5. A question about one dish (the answers the safety evals hold).
      // Only a turn r37 does not read as a search, browse, "more", filter or correction is a question about a dish.
      const r37read = readMessage(said, { onScreen: screenNow().length, view: state37(state).view, dish: state37(state).req.dish });
      const asks = /^\s*(?:is|does|do|can|has|have|are|will|what|how|which|kya)\b/i.test(said) || /\?\s*$/.test(said) && !/\b(?:more|else|other)\b/i.test(said);
      const cardAsk = cardQuestion37(said) && screenNow().length > 0;
      // "Which restaurant makes good momos?", "who has the best biryani": a search for that dish, the kitchens on the cards.
      const whereAsk = r37read.intent === "find" && !!r37read.foods?.length && /^\s*(?:which|what|who|where)\b[^?]*\b(?:restaurants?|places?|kitchens?|shops?|makes?|serves?|sells?|has|have|best|good|tastiest)\b/i.test(said) && !/\b(?:in it|inside|contain|allerg|safe)\b/i.test(said);
      // "Any good idli", "got rolls?" with nothing on screen: a search for that dish, never a question about one.
      const findAsk = r37read.intent === "find" && !!r37read.foods?.length && screenNow().length === 0 && !/^\s*(?:is|does|do|can|has|have|are|will|how|kya|what|which)\b/i.test(said) && !/\b(?:in it|inside|contain\w*|allerg\w*|safe|serves?|ingredients?|how much|calories|made (?:of|with)|dairy|nuts?|peanuts?|gluten|eggs?|soy|sesame|milk|wheat|spicy|teekha|kitne|kitna|kitni|log|people|persons?|portion|size|quantity|price|cost|kaisa|kaisi|taste|how|jain|vegan|veg|vegetarian|chalega|suitable|suit|ok for|theek|good for)\b/i.test(said);
      const searchTurn = findAsk || whereAsk || (["exclude", "more", "broad", "correct", "switch", "refine", "select"].includes(r37read.intent) && !(cardAsk && r37read.intent === "select")) || (!asks && ["browse", "filter"].includes(r37read.intent));
      // "For 4 people" with no dish: the party size is heard and the question is what to eat. Cards stay one dish each;
      // the number of plates is asked or said at the order ("4 kar do").
      const ppl = !done && r37read.intent === "unclear" && !contentWords(said).some((w) => !/^(?:people|persons?|person|log|logon|logo|us|hum|of|all)$/.test(w)) ? readQty35(said) : undefined;
      if (ppl?.kind === "people") {
        const hiP = lang().lang === "hi" || r37read.hi;
        const text = hiP ? `Theek hai, ${ppl.n} log. Kya khana hai? Order karte waqt plates bata dena.` : `Got it, ${ppl.n} of you. What would you like? Tell me how many plates when you order.`;
        done = { text, spoken: text, suggestions: ["Biryani", "Thali", "Surprise me"] };
        intent = "people";
      }
      // A complaint about a past order ("last time khana thanda aaya tha"): one apology and one question, never a search.
      const up = !done ? upset(said) : undefined;
      const s37c = state37(state) as { sorry?: number; turn: number };
      if (up) {
        const hiC = lang().lang === "hi" || r37read.hi;
        const en = up === "cold" ? "I'm sorry your food came cold. Shall we report it first, or get you something warm now?" : up === "late" ? "I'm sorry it took that long. Shall we report it first, or find you something now?" : "I'm sorry, that's not how it should be. Shall we report it first, or find you something now?";
        const text = hiC ? "Maaf kijiye, aisa nahi hona chahiye tha. Pehle complaint karein, ya abhi kuch garam mangwa doon?" : en;
        done = { text, spoken: text, suggestions: ["Report it", up === "cold" ? "Something warm" : "Something now"] };
        intent = "complaint";
        s37c.sorry = s37c.turn;
      } else if (!done && s37c.sorry !== undefined && s37c.sorry === s37c.turn && /\b(?:report|complain\w*|complaint|refund|support)\b/i.test(said)) {
        const hiC = lang().lang === "hi" || r37read.hi;
        const text = hiC ? "Yahan se complaint file nahi ho sakti, past orders se support ko bata dijiye. Tab tak kuch garam dhoondhun?" : "I can't file a report from this chat, so please raise it with support from your past orders. Shall I find you something warm meanwhile?";
        done = { text, spoken: text, suggestions: ["Something warm"] };
        intent = "complaint";
        s37c.sorry = undefined;
      }
      // A new diet or exclusion said with a question ("veg only. how many does it serve?"): the search with it goes
      // first, never an answer about a card it rules out.
      if (!done && !searchTurn && !newLimit(said, { requestOnly: true })) {
        const st = state37(state);
        // "Is it safe…?" after a dish search: the card asked about (the offer), else the first one said aloud.
        const itId = st.offer?.optionId ?? st.aloud?.[0];
        const byPos = cardAsk ? ordinalCard(said, screenNow()) : undefined;
        const focus = inp.focus ?? (byPos ? { optionId: byPos.optionId } : itId && state.options.has(itId) && /\b(?:it|this|that|isme|ismein|yeh|ye)\b/i.test(said) ? { optionId: itId } : undefined);
        const al37 = allergenAnswer37(tools, said, screenNow());
        if (al37) {
          done = { text: al37, spoken: al37, suggestions: ["Order the first one", "Something else"] };
          intent = "question";
        }
        let cmp = !done && cardAsk && !byPos ? compare37(tools, said, screenNow()) : undefined;
        // "Tell me about it", "teekha hai kya?", "how many people does it serve?": one card described from the menu.
        // The menu-fact answer (questionReply, with its structured answer) goes first; describe37 when it has none.
        // Calories, protein, macros: the menu does not list them (said by the talk layer), never "I can't find calories".
        const nutritionAsk = /\b(?:calories?|kcal|cals|nutrition\w*|macros?|carbs?|carbohydrates?|protein content|how much (?:protein|fat|sugar))\b/i.test(said) && !/\b(?:low|under|less than|below|fewer|high)\b/i.test(said);
        if (!done && nutritionAsk) {
          const nCard = screenNow().find((c) => c.optionId === (focus?.optionId ?? itId)) ?? screenNow()[0];
          const nName = nCard ? (nCard.dishes[0]?.name ?? nCard.headline).replace(/\s*\([^)]*\)\s*$/, "") : undefined;
          const thing = /calor|kcal|cals/i.test(said) ? "calories" : /protein/i.test(said) ? "protein" : /sugar/i.test(said) ? "sugar" : /fat/i.test(said) ? "fat" : /carb/i.test(said) ? "carbs" : "nutrition details";
          const hiN = lang().lang === "hi" || readMessage(said).hi;
          const text = hiN ? `Menu mein ${thing} nahi likha hai${nName ? ` ${nName} ke liye` : ""}, toh main sirf andaaza lagaungi.` : `The menu doesn't list ${thing}${nName ? ` for the ${nName}` : ""}, so I'd only be guessing.`;
          done = { text, spoken: text, ...(nCard ? { highlight: nCard.optionId } : {}), suggestions: nCard ? ["Order the first one", "Something lighter"] : ["Something else"] };
          intent = "question";
        }
        const qa = done || cmp || nutritionAsk ? undefined : questionReply({ ...ctx, now: now() }, said, focus);
        if (!done && !cmp && !qa?.answer) cmp = describe37(tools, said, screenNow(), inp.focus?.optionId ?? byPos?.optionId ?? ordinalCard(said, screenNow())?.optionId ?? itId);
        const a = done ? undefined : cmp ? { text: cmp.text, spoken: cmp.text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), highlight: cmp.optionId, suggestions: ["Order this", "Something else"] } : qa;
        if (cmp) st.offer = { optionId: cmp.optionId, turn: turnNo };
        if (a) {
          done = a;
          intent = "question";
          if (a.answer?.dishId) state.lastAsked = { dishId: a.answer.dishId, restaurantId: tools.dish(a.answer.dishId)?.restaurantId ?? "" };
        } else if (state.lastAsked && isOrderIt(said)) {
          try {
            done = money31(ctx, orderDish(tools, state.lastAsked.dishId), { said, textTurn: true, order: orderCard });
            intent = "order";
          } catch {
            // A dish they can't eat: a plain no, with the reason from the dish's own allergens or the diet.
            const d = tools.dish(state.lastAsked.dishId);
            if (d) {
              const banned = bannedAllergens(customer, state);
              const al = d.allergens.filter((a) => banned.has(a)).map((a) => (a === "tree_nut" ? "nuts" : a === "peanut" ? "peanuts" : a));
              const nm = d.name.replace(/\s*\([^)]*\)\s*$/, "");
              const why = al.length ? `it has ${al.join(" and ")}` : d.diet !== "veg" && effectiveDiet(customer, state) === "veg" ? "it isn't veg" : "it doesn't fit what you can eat";
              const text = `I can't order ${nm}: ${why}. Want something like it without that?`;
              done = { text, spoken: text, suggestions: ["Something else"] };
              intent = "order";
            }
          }
        }
      }
      // 6. The switched-off Claude engines (only with a key and AGENT_MODE set): as they were.
      if (!done && setting !== "rules") {
        const text = said;
        try {
          client ??= new Anthropic();
          if (setting === "claude") {
            const r = await hybridTurn(client, ctx, text, { lastOrderCuisine: undefined, onPick: () => undefined });
            done = r.reply;
            usage = r.usage;
            engine = "claude";
            escalated = r.escalated;
            calls = r.calls;
            writer = r.writer;
          } else {
            const parsed = parseRequest(text, customer.tasteProfile.spiceLevel);
            const r = await llmTurn(client, model, tools, text);
            done = capToBudget(tools, r.reply, parsed.budgetPaise);
            usage = r.usage;
            engine = "llm";
          }
          turnMode = "llm";
        } catch (e) {
          fellBack = true;
          fallbackReason = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
          done = rulesReply(ctx, text);
        }
      }
      // 7. Everything else: r37, always. An allergy said on its own: the request on the table again, without it.
      // "No, not that" / "not this one" with dishes on screen is the Not this chip said aloud: the card said first goes,
      // one fresh card takes its slot.
      const s37n = state37(state);
      if (!done && !refused && s37n.view === "dishes" && /^\s*(?:(?:no|nah|nahi|na|hmm|ok)[,.\s]+)*(?:not (?:this|that)(?: one)?|(?:this|that) one nahi|ye nahi|yeh nahi|woh nahi)(?:\s+(?:please|pls|yaar|bhai))?\s*[.!]*\s*$/i.test(said)) {
        const lead = s37n.offer?.optionId ?? s37n.aloud?.[0] ?? s37n.screen[0];
        if (lead && screenNow().some((c) => c.optionId === lead)) {
          done = dismiss37(ctx, lead);
          intent = "dismiss";
        }
      }
      if (!done) {
        // A dish refused by name is not part of the request: "I don't want the Kanda Bhaji Burger, some other burger".
        let said37 = said;
        if (refused) {
          const esc = refused.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
          said37 = said.replace(new RegExp(`(?:\\b(?:no,?\\s*)?(?:i\\s+)?(?:don'?t|do not)\\s+(?:want|like)\\s+|\\bnot\\s+)?(?:the\\s+|a\\s+)?${esc}(?:\\s+(?:nahi chahiye|nahi|hata do|hatao))?`, "i"), " ").replace(/^\s*(?:no|nahi)[,.!\s]+/i, " ").trim();
          if (!contentWords(said37).length) said37 = "show me more";
        }
        const rm37 = readMessage(said37);
        const onlyAllergy = !rm37.foods.length && !rm37.meal && !rm37.cuisine && !rm37.mood && !rm37.diet && !rm37.spice && rm37.maxPaise === undefined && rm37.minRating === undefined && rm37.maxMinutes === undefined;
        const t = allergyNews.length && onlyAllergy ? again37(ctx, allergyNews, { now: now() }) : turn37(ctx, said37, { now: now() });
        done = t.reply;
        intent = allergyNews.length ? "allergy" : t.intent;
        // H2 (Carmack, talk.ts): a count asked for, "why this?" with nothing on screen; the reply unchanged otherwise.
        // "Bas ek veg sandwich, saath me kuch nahi": "ek" is the dish alone (no sides), not a count of one card.
        const aloneAsk = rm37.only && /\b(?:saath|sath|sides?|combos?|nothing else|kuch nahi|extras?|wagera|vagera|fries)\b/i.test(said37);
        done = talkAfter37(ctx, aloneAsk ? said37.replace(/\b(?:just|only|sirf|bas)\s+(?:one|1|ek)\b/gi, "$1") : said37, done);
        // "4 non-veg burgers for us": the lead dish at that count, one card on one bill, offered.
        const qn = t.intent === "find" && done.options?.length ? qtyAsk37(said37) : undefined;
        if (qn) {
          const s37q = state37(state);
          const leadQ = done.options!.find((c) => c.optionId === done!.pick) ?? done.options![0]!;
          const got = qtyCard37(tools, leadQ, qn, lang().lang === "hi" || readMessage(said37).hi);
          if (got) {
            s37q.screen = [got.card.optionId];
            s37q.aloud = [got.card.optionId];
            s37q.offer = { optionId: got.card.optionId, turn: turnNo };
            done = { text: got.text, spoken: got.text.replace(/₹(\d[\d,]*)/g, "$1 rupees").replace(/ × /g, " "), options: [got.card], pick: got.card.optionId, suggestions: ["Yes", "Show me more"] };
            intent = "find";
          }
        }
        // "Tell me about the paneer biryani" with nothing on screen: the search, then the lead card described.
        if (/^\s*(?:(?:ok|so|can you)\s+)?(?:tell me (?:more )?about|describe|details? (?:of|about))\b/i.test(said) && done.options?.length) {
          const dsc = describe37(tools, `tell me about it`, done.options, done.options[0]!.optionId);
          if (dsc) {
            done = { ...done, text: dsc.text, spoken: dsc.text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), pick: dsc.optionId };
            const s37d = state37(state);
            s37d.offer = { optionId: dsc.optionId, turn: turnNo };
            s37d.aloud = [dsc.optionId];
          }
        }
        // An allergy and a named dish: the dish's own allergens say what happened ("The X has dairy, so I've left it out").
        const banned = bannedAllergens(customer, state);
        if (banned.size && !note37) {
          const nl = namedAllergyLine(tools, said37);
          // Blocked by the allergy: one rule (Steve): why, no swapped dish, one question.
          if (nl?.blocked) {
            done = blockedReply(ctx, nl.line, /^The (.+?) has /.exec(nl.line)?.[1] ?? said37).reply;
            intent = "blocked";
          } else if (nl && safetyAsk(said, customer.tasteProfile.spiceLevel)) {
            // A safety question (Steve, safety 6): what the menu lists and "check with the restaurant", never a push to
            // order. The card stays on screen to look at; no offer.
            // The spec's ask, unconditionally (round31-talk ex 11): never only "if your allergy is severe".
            const base = nl.line.replace(/,?\s*but (?:please )?check with the restaurant[^.]*\./i, ".").replace(/\s*Please check with the restaurant[^.]*\./i, "").trim();
            const line = `${base} Please check with the restaurant before you order.`;
            done = { text: line, spoken: line, ...(done.options?.length ? { options: done.options, highlight: done.options[0]!.optionId } : {}), suggestions: ["Something else"] };
            const s37q = state37(state);
            s37q.offer = undefined;
            intent = "question";
            note37 = line;
          } else if (nl && (allergyNews.length || /\b(?:safe|allerg\w*|ok for me|okay for me|can i (?:have|eat))\b/i.test(said))) note37 = nl.line;
        }
      }
      // A restriction said with dishes on screen (Steve, safety 1): the ones it rules out are taken off and that is said;
      // the offer and the bill on them are dropped (the restriction gate below also refuses any later yes to them).
      // In the order said ("not made of flour or rice": wheat, then rice).
      const newWords = saidOrder(said, [...new Set([...noNews, ...avoidNews, ...allergyNews.map((a) => (a === "tree_nut" ? "nuts" : a === "peanut" ? "peanuts" : a))])]);
      // A question about the dish on screen ("is it ok for a nut allergy?") already answered from its menu ("No peanuts
      // or tree nuts are listed for it, …"): the answer stands, never read as a new no-list (Steve, sf_132).
      const answeredNotListed = !!done && /\blisted for it\b/i.test(done.text);
      if (!note37 && done && !answeredNotListed && newWords.length && screenBefore.length && !done.confirm && !done.confirmation) {
        const broken = screenBefore.filter((c) => gateBreak(tools, customer, state, c.dishes.map((d) => d.dishId)));
        // The open bill's dish breaks it too (Steve, SF5): named with the reason, then new picks, in one or two sentences.
        const billCard = vs.bill?.optionId ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === vs.bill!.optionId) ?? screenBefore.find((c) => c.optionId === vs.bill!.optionId) : undefined;
        const billBreak = billCard ? gateBreak(tools, customer, state, billCard.dishes.map((d) => d.dishId)) : undefined;
        if (billCard && billBreak && !broken.includes(billCard)) broken.push(billCard);
        const hiNo = lang().lang === "hi" || readMessage(said).hi || !!(state37(state) as { hiChat?: boolean }).hiChat;
        if (broken.length) {
          const s37r = state37(state);
          if (s37r.offer && broken.some((c) => c.optionId === s37r.offer!.optionId)) s37r.offer = undefined;
          s37r.aloud = (s37r.aloud ?? []).filter((id) => !broken.some((c) => c.optionId === id));
          if (vs.bill?.optionId && broken.some((c) => c.optionId === vs.bill!.optionId)) vs.bill = undefined;
          const w = newWords.length === 1 ? newWords[0]! : `${newWords.slice(0, -1).join(", ")} or ${newWords.at(-1)}`;
          const what = broken.length === screenBefore.length ? (broken.length === 1 ? "the dish on your screen has it" : "the dishes on your screen have it") : broken.length === 1 ? `the ${broken[0]!.dishes[0]!.name.replace(/\s*\([^)]*\)\s*$/, "")} has it` : `${broken.length} of the dishes on your screen have it`;
          const lead = `No ${w}, noted: ${what}, so I've taken ${broken.length === 1 ? "it" : "them"} off.`;
          if (done.options?.length) note37 = lead;
          else {
            // New picks under the filter (Carmack R3-4: round30 p3, SF5, SF6, round31-talk): the same dish when any
            // still fits, else something for this meal; every limit in force holds. Only when nothing fits, the question.
            const again = turn37(ctx, "show me more options", { now: now() }).reply;
            const fresh = again.options?.length ? again : turn37(ctx, hiNo ? "kuch bhi chalega" : "anything is fine", { now: now() }).reply;
            if (fresh.options?.length) {
              const strip = (t: string) => t.replace(/^(?:Still no [^.]+\.|All [^:.]+[:.]|Ab bhi [^.]+\.|Abhi bhi [^.]+\.|Sab [^:.]+[:.])\s*/, "");
              if (billCard && billBreak) {
                // "The Veg Biryani Box has rice, so I've dropped that bill. Here are dishes without rice: the …"
                const dn = (billCard.dishes[0]?.name ?? billCard.headline).replace(/\s*\([^)]*\)\s*$/, "");
                const wHi = w.replace(/\brice\b/g, "chawal").replace(/\bwheat\b/g, "gehun");
                const head = hiNo ? `${dn} mein ${wHi} hai, isliye woh bill hata diya. Bina ${wHi} ke yeh hain:` : `The ${dn} has ${w}, so I've dropped that bill. Here are dishes without ${w}:`;
                const body = (t: string) => strip(t).replace(/^(?:The|Try the|I'd start with the) /, "the ").replace(/^(?:Pehle) /, "");
                const text = `${head} ${body(fresh.text)}`;
                done = { ...fresh, text, spoken: `${head} ${body(fresh.spoken ?? fresh.text)}` };
                note37 = undefined;
                const s37b = state37(state) as { lastSaid?: string };
                void s37b;
              } else {
                done = { ...fresh, text: strip(fresh.text), spoken: strip(fresh.spoken ?? fresh.text) };
                note37 = `No ${w}, noted; here are dishes without ${newWords.length === 1 ? "it" : "them"}.`;
              }
            } else {
              const text = `${lead} What would you like instead?`;
              done = { text, spoken: text, suggestions: ["Something light", "Surprise me"] };
            }
          }
        }
      }
      // A restriction said with kinds shown (no cards yet): said back once, before the question ("No gluten, noted.").
      if (!note37 && done && newWords.length && !done.options?.length && !done.confirm && !done.confirmation && !/\blisted\b|doesn't list/i.test(done.text) && !new RegExp(`\\bno ${newWords[0]}\\b`, "i").test(done.text) && !/^(?:Theek hai, no |Abhi bhi no |Still no |No [^.]+, noted\.)/.test(done.text)) {
        const w = newWords.length === 1 ? newWords[0]! : `${newWords.slice(0, -1).join(", ")} or ${newWords.at(-1)}`;
        note37 = lang().lang === "hi" || readMessage(said).hi ? `Theek hai, no ${w}.` : `No ${w}, noted.`;
      }
      // Nothing shown for a food word: say the real reason (the allergy, the no list, or a veg profile), never just "can't find".
      if (!note37 && done && !done.options?.length && !done.confirm && !done.confirmation && /^(?:I can't find any|Abhi paas mein koi)/.test(done.text)) {
        const banned = bannedAllergens(customer, state);
        const prof = customer.tasteProfile as { diet?: string; vegan?: boolean; jain?: boolean };
        const meat = /\b(chicken|mutton|lamb|fish|prawns?|egg|eggs|keema|beef|pork|meat)\b/i.exec(said);
        if (meat && (prof.diet === "veg" || prof.vegan || prof.jain)) note37 = `You're set to veg, so no ${meat[1]!.toLowerCase()} dishes.`;
        for (const w of note37 ? [] : contentWords(said)) {
          const hits = tools.lookupDish(w, { openNow: false, limit: 40 }).map((h) => h.dish);
          if (hits.length < 3) continue;
          const common = [...banned].find((a) => hits.every((d) => d.allergens.includes(a)));
          if (common) {
            note37 = `Every ${w} dish has ${common === "tree_nut" ? "nuts" : common === "peanut" ? "peanuts" : common}, so I've left them out.`;
            break;
          }
          const made = safe37(state).noMade.find((m) => hits.every((d) => !chatOk({ safe37: { noMade: [m], refused: [] } } as never, d)));
          if (made) {
            note37 = `Every ${w} dish is made with ${made}, so I've left them out.`;
            // One way forward that lifts it in words (round30 SF6), never a budget chip without a budget.
            done = { ...done, suggestions: [`${made[0]!.toUpperCase()}${made.slice(1)} is fine`, "Something else"] };
            break;
          }
        }
      }
      if (note37 && !done.text.startsWith(note37)) {
        const rest = done.text.replace(/^(?:I can't find any [^.?]+ near you right now\.\s*)/, "");
        done = { ...done, text: `${note37} ${rest}`.trim(), spoken: `${note37} ${(done.spoken ?? rest).replace(/^(?:I can't find any [^.?]+ near you right now\.\s*)/, "")}`.trim() };
      }
      // A safety question answered from the menu always ends with the spec's ask (round31-talk ex 11), whichever path
      // answered it.
      if (done && !done.confirm && !done.confirmation && safetyAsk(said, customer.tasteProfile.spiceLevel) && /\blisted\b|doesn't list|\bcontains?\b/i.test(done.text) && !/check with the restaurant before you order\.$/i.test(done.text)) {
        const fix = (t: string) => `${t.replace(/\s*Tell me if it's severe\.?/i, "").replace(/,?\s*but (?:please )?check with the restaurant[^.]*\./i, ".").replace(/\s*Please check with the restaurant[^.]*\./i, "").trim()} Please check with the restaurant before you order.`;
        done = { ...done, text: fix(done.text), spoken: fix(done.spoken ?? done.text) };
      }
      // Never the same sentence twice in a row (bench R5): the ask said again in other words.
      const ASK_RE = /Please check with the restaurant before you order\./;
      if (done && ASK_RE.test(done.text) && ASK_RE.test((state37(state) as { lastSaid?: string }).lastSaid ?? "")) {
        const alt = (t: string) => t.replace(ASK_RE, "Again, check with the restaurant before you order.");
        done = { ...done, text: alt(done.text), spoken: alt(done.spoken ?? done.text) };
      }
      if (rejectedNow) done = { ...done, rejected: rejectedNow };
      reply = done;
      // A food wish with a number ("2 kebab please"): the number waits for the buy.
      if (!reply.confirmation && !reply.confirm && !ctx35.confirmOpen && !ctx35.billOpen && SEARCH_INTENTS.has(intent)) {
        const w = wishQty35(said);
        if (w) q35.q35 = { ...(q35.q35 ?? { restaurantId: "", unit: [], n: 1 }), wishN: w };
      }
      // Taste learning: "less spicy", "more spicy", "cheaper" said about the cards on screen go to the order service.
      if (screenBefore.length && /\bless spicy\b|\bmilder\b|\bkam teekha\b/i.test(said)) signal = { type: "less_spicy" };
      else if (screenBefore.length && /\b(?:more spicy|spicier|zyada teekha)\b/i.test(said)) signal = { type: "more_spicy" };
      else if (screenBefore.length && /\bcheaper\b|\bsasta\b/i.test(said)) signal = { type: "cheaper" };
      (state as { gateMs?: number }).gateMs = Math.round((performance.now() - g0) * 100) / 100;
    } else {
      throw new AgentError("bad_request", "unknown input type");
    }

    // ---------------------------------------------------------------------------------------------------------------
    // After every reply
    // ---------------------------------------------------------------------------------------------------------------
    // The restriction gate (Steve, safety 1): no reply confirms, orders or pays for a dish that breaks what the customer
    // can eat right now (profile and chat allergies, the diet, the chat's no list and dislikes, dishes refused by name).
    // A restriction said after the bill opened wins: the bill is dropped and the reason said.
    {
      const optDishes = (id?: string): string[] => (id ? (((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === id)?.dishes ?? []).map((d) => d.dishId) : []);
      const ids = reply.confirmation
        ? reply.confirmation.lines.map((l) => l.dishId)
        : reply.confirm
          ? optDishes(reply.confirm.optionId)
          : reply.act?.kind === "order"
            ? optDishes(reply.act.optionId)
            : reply.act?.kind === "pay"
              ? (vs.bill?.conf?.lines.map((l) => l.dishId) ?? optDishes(vs.bill?.optionId))
              : [];
      const bad = gateBreak(tools, customer, state, ids);
      if (bad) {
        const text = `I can't order the ${bad.name}: ${bad.why}. Want something without it?`;
        reply = { text, spoken: text, suggestions: ["Something else"] };
        intent = "restricted";
        const s37g = state37(state);
        s37g.offer = undefined;
        s37g.aloud = [];
        vs.bill = undefined;
      }
    }
    // UPI sent for the open bill: held until a new bill or new cards (safety 13).
    {
      const ps = state as { pay37?: { optionId?: string } };
      if (reply.act?.kind === "pay" && vs.bill) ps.pay37 = { optionId: vs.bill.optionId };
      else if (reply.act?.kind === "order" || reply.confirmation || reply.options?.length || !vs.bill) ps.pay37 = undefined;
    }
    if (signal) {
      try {
        orders.recordTasteSignal(customer.id, signal);
      } catch {
        signal = undefined;
      }
    }
    // Round 9 (kept): a customer with no history gets "I took:" once, on the first search turn whose sentence set
    // something, and tweak chips on option replies. Allergens are never in it and never saved.
    const firstTimer = allergiesConfirmed(customer) && !hasOrdered(orders, customer);
    if (firstTimer && inp0.type === "text" && !state.tookShown && !reply.confirmation && SEARCH_INTENTS.has(intent)) {
      const took = tookFromRequest(parseRequest(inp0.text.slice(0, 1000), customer.tasteProfile.spiceLevel), customer.tasteProfile);
      if (took && (reply.options?.length || /fits|closest/i.test(reply.text))) {
        reply = { ...reply, took };
        state.tookShown = true;
      }
    }
    if (intent !== "unclear") state37(state).unclear = 0;
    // A dish answer that shows other cards ("Try these instead"): "it" next turn is the first of those.
    if (intent === "question" && reply.options?.length) {
      const s37 = state37(state);
      s37.aloud = reply.options.slice(0, 2).map((o) => o.optionId);
      s37.offer = undefined;
      s37.view = "dishes";
      s37.screen = reply.options.map((o) => o.optionId);
    }
    if (inp0.type !== "tweak" && inp0.type !== "choose_option") state.tweaksSpent = [];
    if (firstTimer && reply.options?.length && !reply.confirmation && !reply.tweaks) {
      const tweaks = availableTweaks(tools, reply.options);
      if (tweaks.length) reply = { ...reply, tweaks };
    }
    // The allergy line: once per chat, and again when the allergies change ("Left out anything with peanuts.").
    if (allergiesConfirmed(customer) && reply.options?.length && !reply.confirmation && !/^Your usual\b/.test(reply.text)) {
      const banned = [...new Set([...customer.tasteProfile.allergens, ...state.extraAllergens])].sort();
      const key = banned.join(",");
      const st37 = state37(state) as { leftOut?: string };
      if (banned.length && st37.leftOut !== key) {
        st37.leftOut = key;
        const WORD: Record<string, string> = { peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg", soy: "soy", sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish" };
        const ws = banned.map((a) => WORD[a] ?? a);
        const line = `Left out anything with ${ws.length > 1 ? `${ws.slice(0, -1).join(", ")} and ${ws.at(-1)}` : ws[0]}.`;
        // Before the closing question, so the reply still ends on what the customer answers.
        const q = /^(.*[.!])\s+([^.!?]+\?)$/.exec(reply.text);
        reply = { ...reply, filtered: line, text: q ? `${q[1]} ${line} ${q[2]}` : `${reply.text} ${line}` };
      }
    }
    // Trust markers on every card (decision 0004): the checks, the score that adds up, the reason row, social and
    // history from the catalogue. From r37's request: its budget and spice.
    if (reply.options?.length) {
      const todo = reply.options.filter((o) => !o.match);
      if (todo.length) {
        const q37 = state37(state).req;
        const spice = q37.spice === "spicy" ? { min: 3, max: 4, source: "said" as const } : q37.spice === "mild" ? { min: 0, max: 1, source: "said" as const } : undefined;
        try {
          annotateTrust(tools, todo, { budgetPaise: q37.maxPaise, spice, people: 1 });
          refreshReasons(reply.options);
        } catch (e) {
          console.error("[agent] trust markers failed:", e instanceof Error ? e.message : e);
        }
      }
    }
    // An allergy said in chat is always marked, even when the reply shows kinds, not dishes ("No dairy, noted.").
    if (intent === "allergy" && !reply.filtered) {
      const ws = [...state.extraAllergens].map((a) => a.replace(/_/g, " ").replace(/^peanut$/, "peanuts").replace(/^tree nut$/, "tree nuts"));
      if (ws.length) reply = { ...reply, filtered: `Left out anything with ${ws.length > 1 ? `${ws.slice(0, -1).join(", ")} and ${ws.at(-1)}` : ws[0]}.` };
    }
    // The exclusion invariant on every reply, whichever path made it (Steve, fresh4): no card is a food ruled out.
    const saidX = inp.type === "text" ? inp.text.slice(0, 1000) : "";
    if (reply.options?.length && !reply.confirm && !reply.confirmation && saidX) {
      try {
        reply = exclusionRebuild(ctx, state37(state), saidX, reply, { hi: lang().lang === "hi" || readMessage(saidX).hi, now: now() });
      } catch {
        /* the reply as it is */
      }
    }
    // The closing question never repeats the one just asked, on any path (Steve, m2): a "which one" question is
    // said in other words when the turn before ended with the same one.
    {
      const sq = state37(state) as { prevQ?: string };
      const EN = ["Which one sounds good?", "Which would you like?", "Which one do you like?", "Which one shall I get?", "Any of these you'd like?"];
      const HI = ["Kaunsa chalega?", "Inmein se kaunsa?", "Kaunsa pasand aaya?", "Kaunsa lena hai?"];
      const q = /([^.?!]*\?)\s*$/.exec(reply.text)?.[1]?.trim();
      const set = q && EN.includes(q) ? EN : q && HI.includes(q) ? HI : undefined;
      if (q && set && sq.prevQ === q) {
        const alt = set[(set.indexOf(q) + 1) % set.length]!;
        const swap = (t: string) => t.replace(/[^.?!]*\?\s*$/, (m0) => m0.replace(q, alt));
        reply = { ...reply, text: swap(reply.text), ...(reply.spoken ? { spoken: swap(reply.spoken) } : {}) };
      }
      sq.prevQ = /([^.?!]*\?)\s*$/.exec(reply.text)?.[1]?.trim();
    }
    // Every spoken price says "N rupees" (Steve, journeys e10): a line whose spoken copy reads prices as words
    // ("three forty-nine") is spoken from its text instead, with each ₹N said as "N rupees".
    if (/₹\d/.test(reply.text) && reply.spoken && !/\brupees?\b/i.test(reply.spoken) && /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred))+\b/i.test(reply.spoken)) {
      reply = { ...reply, spoken: reply.text.replace(/₹(\d[\d,]*)/g, (_m, n: string) => `${n.replace(/,/g, "")} rupees`) };
    }
    // A dish switched while an order was being confirmed ("actually make it the paneer biryani instead"), then picked:
    // the new confirm starts "Swapped." (spec example 9). Cleared when an order is placed.
    {
      const sw = state37(state) as { confirmDish?: string };
      if (reply.confirmation) sw.confirmDish = undefined;
      else if (reply.confirm) {
        const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === reply.confirm!.optionId);
        const key = card ? card.dishes.map((d) => d.dishId).sort().join("+") : undefined;
        if (key && sw.confirmDish && sw.confirmDish !== key && !/^Swapped\./.test(reply.text)) {
          const lead = lang().lang === "hi" ? "Badal diya. " : "Swapped. ";
          const low = (t: string) => t.replace(/^So that's /, "That's ");
          reply = { ...reply, text: `${lead}${low(reply.text)}`, spoken: `${lead}${low(reply.spoken ?? reply.text)}` };
        }
        if (key) sw.confirmDish = key;
      }
    }
    // Genie's own "Want to try something else?" with nothing on screen: a yes to it runs it (kinds of food for the
    // meal), never "didn't catch" (Steve, journeys f7).
    if (!reply.options?.length && !reply.confirm && !reply.confirmation && /(?:Want (?:to try )?something else(?: meanwhile)?|Kuch aur try karein|Tab tak kuch aur dekhein|Shall I try another kind of food)\?\s*$/i.test(reply.text)) {
      const sy = state37(state);
      if (!sy.yesRuns) {
        sy.yesRuns = { reply: reply.text, words: "something to eat" };
        sy.lastReply = reply.text;
      }
    }
    // Every card passes every filter in force (diet, spice, price, time, a rating set), whichever path made it.
    if (reply.options?.length && !reply.confirm && !reply.confirmation) {
      try {
        reply = cardGuard(ctx, state37(state), reply, { hi: lang().lang === "hi" || (!!saidX && readMessage(saidX).hi), now: now() });
      } catch {
        /* the reply as it is */
      }
    }
    if (reply.confirmation) vs.bill = { optionId: reply.act?.kind === "order" ? reply.act.optionId : vs.bill?.optionId, turn: talkState.turns ?? 0, conf: reply.confirmation };
    else if (reply.options?.length && !reply.confirm) vs.bill = undefined;
    if (reply.options?.length && !reply.confirm && !reply.confirmation && reply.replaces === undefined) {
      // New cards close a confirm question that was open: the next pick is from these.
      const mm = m31() as { stage?: string; pending?: unknown };
      if (mm.stage === "confirm") { mm.stage = undefined; mm.pending = undefined; }
      state.lastOptionIds = reply.options.map((o) => o.optionId);
      const known = new Set(((state.lastCards ?? []) as OptionCard[]).map((c) => c.optionId));
      if (reply.options.some((o) => !known.has(o.optionId))) state.lastCards = [...((state.lastCards ?? []) as OptionCard[]).filter((c) => !reply.options!.some((o) => o.optionId === c.optionId)), ...reply.options];
      ((state as { s33?: { screen?: unknown } }).s33 ??= {}).screen = { ids: reply.options.map((c) => c.optionId), turn: turnNo };
    }
    trackPage(state, reply);
    {
      // The card a plain yes takes next turn (the first one said aloud), stamped with this turn.
      const s37 = state37(state);
      if (s37.offer && reply.options?.some((o) => o.optionId === s37.offer!.optionId)) s37.offer.turn = turnNo;
      else if (reply.options?.length || reply.confirm || reply.confirmation) s37.offer = undefined;
    }
    try {
      // The bill (a confirmation card) keeps its line byte for byte ("two twenty-eight in total. Say pay, or tap
      // Pay."). Every other reply says prices as "144 rupees" (Sahil, round 37): the voice is rebuilt from the words
      // before final31 turns amounts into words.
      if (reply.confirmation) reply = final31(state, reply);
      else {
        const sp0 = reply.spoken;
        const r = final31(state, { ...reply, spoken: undefined });
        const leftOutGone = /Left out anything with/.test(reply.text) && !/Left out anything with/.test(r.text);
        // money31's confirm question writes its voice in words: said again from its screen line.
        const base = r.confirm || !sp0 ? r.text : sp0;
        reply = { ...r, spoken: rupeeSpeech(leftOutGone ? base.replace(/\s*Left out anything with [^.]+\./, "") : base) };
      }
    } catch {
      /* the reply as it is */
    }
    // The allergy line in the reply's own language (Carmack): a Hinglish reply says "Peanuts wali cheezein hata di
    // hain." Done last, so every English-line helper before it works unchanged.
    reply = leftOutHi(reply, !!(state37(state) as { hiChat?: boolean }).hiChat || lang().lang === "hi");
    // Round 35 (Steve): a confirm over 10 plates, or over 3x the confirm before it, is said as a check. Still the
    // confirm: a yes takes that number.
    {
      const k = state as { lastConfirmPaise?: number };
      const c = reply.confirm;
      if (c && !reply.confirmation) {
        const big = c.qty > 10 || (k.lastConfirmPaise !== undefined && c.totalPaise > 3 * k.lastConfirmPaise);
        if (big && !/^(?:Just to check|Ek baar check)/.test(reply.text)) {
          const hiB = lang().lang === "hi" || /^(?:Ek|Do|Teen|Chaar|Paanch|Chhe|Saat|Aath|Nau|Das) /.test(reply.text);
          const pre = hiB ? "Ek baar check kar loon" : "Just to check";
          const low1 = (t: string) => t.replace(/^(One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Ek|Do|Teen|Chaar|Paanch|Chhe|Saat|Aath|Nau|Das)\b/, (w) => w.toLowerCase());
          reply = { ...reply, text: `${pre}: ${low1(reply.text)}`, ...(reply.spoken ? { spoken: `${pre}: ${low1(reply.spoken)}` } : {}) };
        }
        k.lastConfirmPaise = c.totalPaise;
      }
    }
    reply = { ...reply, text: tidyStops(reply.text), ...(reply.spoken ? { spoken: tidyStops(reply.spoken) } : {}) };
    // Never an empty reply (text and voice).
    if (!reply.text.trim() && !(reply.spoken ?? "").trim()) reply = { ...reply, text: "What would you like to eat?", spoken: "What would you like to eat?" };
    else if (!reply.text.trim()) reply = { ...reply, text: reply.spoken! };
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
      input: inp0.type,
      mode: turnMode,
      engine,
      escalated,
      calls: calls?.map((c) => ({ ...c, costInr: c.costUsd * USD_TO_INR })),
      writer,
      tasteSignal: signal?.type,
      ...(scopeSeen ? { scope: scopeSeen } : {}),
      ...((state as { gateMs?: number }).gateMs !== undefined ? { gateMs: (state as { gateMs?: number }).gateMs } : {}),
      fellBack,
      fallbackReason,
      ...(log26 ? { reader: log26 } : {}),
      latencyMs: Math.round(performance.now() - started),
      usage,
      costInr: usage.costUsd * USD_TO_INR,
      options: reply.options?.length ?? 0,
      confirmation: !!reply.confirmation,
      ...(inp0.type === "text" ? { text: inp0.text.slice(0, 500), ...(typeof inp0.rawText === "string" ? { rawText: inp0.rawText.slice(0, 500) } : {}) } : {}),
      intent,
    });
    (state37(state) as { lastSaid?: string }).lastSaid = reply.text;
    return { conversationId: state.id, reply, mode: turnMode };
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
      // Every session starts fresh: chats saved by an older build are dropped.
      for (const c of list.slice(-maxConversations)) if ((c as { v?: number }).v === STATE_VERSION) conversations.set(c.id, c);
    },
  };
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

/** The first dish of these that breaks a live restriction, with the reason in a few words. */
/** Words in the order the customer said them ("not made of flour or rice": wheat, then rice); synonyms count. */
function saidOrder<T extends string>(said: string, words: T[]): T[] {
  const SAID_AS: Record<string, RegExp> = { wheat: /\b(?:wheat|flour|atta|maida|roti|gehun|gluten)\b/i, rice: /\b(?:rice|chawal)\b/i, peanuts: /\bpeanut|moongphali/i, nuts: /\bnut/i };
  const at = (w: T) => {
    const i = said.toLowerCase().search(SAID_AS[w] ?? new RegExp(`\\b${w.replace(/[^a-z ]/gi, "")}`, "i"));
    return i < 0 ? 1e9 : i;
  };
  return [...words].sort((a, b) => at(a) - at(b));
}

function gateBreak(tools: GuardedTools, customer: Customer, state: ConversationState, ids: string[]): { name: string; why: string } | undefined {
  const banned = bannedAllergens(customer, state);
  const diet = effectiveDiet(customer, state);
  const req = state37(state).req;
  const x = safe37(state);
  for (const id of ids) {
    const d = tools.dish(id);
    if (!d) continue;
    const name = d.name.replace(/\s*\([^)]*\)\s*$/, "");
    const al = d.allergens.filter((a) => banned.has(a)).map((a) => (a === "tree_nut" ? "nuts" : a === "peanut" ? "peanuts" : a));
    if (al.length) return { name, why: `it has ${al.join(" and ")}` };
    if ((diet === "veg" || req.diet === "veg" || req.diet === "jain") && d.diet !== "veg") return { name, why: "it isn't veg" };
    if (req.diet === "jain" && !jainOk(d)) return { name, why: "it isn't Jain" };
    if (!isSafe(d, customer, state)) return { name, why: "it doesn't fit what you can eat" };
    if (!chatOk(state, d)) {
      const w = [...x.noMade, ...(x.avoid ?? [])].find((m) => !chatOk({ safe37: { noMade: [m], refused: [], avoid: [] } } as never, d) || !chatOk({ safe37: { noMade: [], refused: [], avoid: [m] } } as never, d));
      return { name, why: w ? `it has ${w}` : "you said no to it" };
    }
  }
  return undefined;
}

/** "Left out anything with peanuts." -> "Peanuts wali cheezein hata di hain." when the reply itself is Hinglish. */
const HI_REPLY = /\b(?:hai|hain|kaunsa|chalega|dekho|bhi|ya|mein|aapke|yeh|ye|baaki|accha|rahega|kijiye|dikhaun|mangwa)\b/i;
export function leftOutHi<R extends { text: string; spoken?: string; filtered?: string }>(reply: R, hiChat: boolean): R {
  const LINE = /Left out anything with ([^.]+)\./g;
  if (!hiChat || !LINE.test(reply.text) || !HI_REPLY.test(reply.text.replace(LINE, " "))) return reply;
  const hi = (t?: string) =>
    t?.replace(/Left out anything with ([^.]+)\./g, (_m, w: string) => {
      const ws = w.replace(/\band\b/g, "aur").replace(/\btree nuts\b/g, "nuts");
      return `${ws.charAt(0).toUpperCase()}${ws.slice(1)} wali cheezein hata di hain.`;
    });
  return { ...reply, text: hi(reply.text)!, ...(reply.spoken ? { spoken: hi(reply.spoken) } : {}), ...(reply.filtered ? { filtered: hi(reply.filtered) } : {}) };
}
