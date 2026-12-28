// Round 19 (docs/research/0008, decision 0014): the conversation carries the order up to the PIN. Owner: Liang.
// 1. Details: "tell me more about this biryani" describes the pick on screen; "details of chickpea kurma
//    biryani" describes that dish (screen first, then the menus near you). An answer, never a new list.
// 2. Order intent ("place the order", "I'll take it", "order the second one") -> act {kind:"order"} on that card,
//    with the bill. Pay intent ("pay with app A") -> act {kind:"pay"}. A PIN said in chat is never used or echoed.
// 3. Our own words explained ("what do you mean by milder?") from the card's own data.
// 4. "I'd like onions, Jain doesn't have onion": no Jain-only picks for the thread.
// Rules only, ₹0. Every ₹ is read from a quote on a card. Nothing here pays: `act` only opens screens.
import type { AgentReply, Dish, OptionCard } from "@newworld/orders/types";
import { bannedAllergens, effectiveDiet, isSafe, rupees, stop, type GuardedTools } from "./guard.ts";
import { ALLERGEN_WORD, SPICE_WORD, dishKey } from "./answer.ts";
import { composeWhy, mainOf, markersFor, namesDish, namesDishExactly } from "./convo.ts";
import { pageIds, talk } from "./page.ts";
import { DISH_FORMS } from "./language/lexicon.ts";
import { alliumRefused } from "./ask.ts";
import { madeFromHit } from "./made.ts";

// ---------------------------------------------------------------------------
// Conversation memory (plain JSON)
// ---------------------------------------------------------------------------

export interface VoiceState {
  /** The card (or dish) the last details or explain answer was about; order intent defaults to it. */
  about?: { optionId?: string; dishId: string };
  /** The bill opened on this turn (any path), until a new list replaces it. */
  bill?: { optionId?: string; turn: number; conf?: import("@newworld/orders/types").ConfirmationCard };
  /** The customer wants onion or garlic: no Jain picks for the rest of the thread. */
  notJain?: boolean;
  /** The last word explained, so asking again gets it said another way. */
  explained?: string;
  /** Times the PIN line was said (so it never reads the same twice in a row). */
  pinLines?: number;
}

export function voice(state: GuardedTools["state"]): VoiceState {
  const s = state as GuardedTools["state"] & { voice?: VoiceState };
  s.voice ??= {};
  return s.voice;
}

/** Dish names refused by name (round 18's list, read here so the planner can keep them out everywhere). */
export function refusedKeys(state: GuardedTools["state"]): Set<string> {
  const rej = (state as { advisor?: { rejected?: Array<{ key: string }> } }).advisor?.rejected ?? [];
  return new Set(rej.map((r) => r.key));
}

/** The planner's gate: a refused dish (by name, any kitchen) and, when onion is wanted, Jain picks stay out. */
export function plannerSkips(tools: GuardedTools, d: Dish, isJainDish: boolean, namedExactly: boolean): boolean {
  if (!namedExactly) {
    const keys = refusedKeys(tools.state);
    if (keys.size && (keys.has(dishKey(d.name)) || keys.has(`${dishKey(d.name)}@${d.restaurantId}`))) return true;
  }
  return !!voice(tools.state).notJain && isJainDish && !tools.customer.tasteProfile.jain;
}

// ---------------------------------------------------------------------------
// Reading the words
// ---------------------------------------------------------------------------

function words(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\u0900-\u097f ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const LEAD = /^(?:(?:ok|okay|ok so|yes|yeah|yep|yup|haan|sure|now|then|so|and|alright|all right|great|cool|fine|hmm+|right|well|please|pls|kindly|actually|also|hey|hi|hello)\s+)+/;
const POLITE = /^(?:(?:can|could|will|would) you (?:please |kindly |just )?|please |pls |kindly |just )*(?:(?:help|assist) me (?:to |with )?|go ahead and )?/;

function core(raw: string): string {
  let t = words(raw.slice(0, 300));
  for (let i = 0; i < 3; i++) {
    const n = t.replace(LEAD, "").replace(POLITE, "").replace(LEAD, "").trim();
    if (n === t) break;
    t = n;
  }
  return t.replace(/\s+(?:please|pls|now|for me|right now|then|yaar|na|thanks|thank you)$/g, "").trim();
}

const DIGIT: Record<string, string> = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };

/**
 * A PIN said in chat: "my pin is 1234", "UPI pin 1 2 3 4", "enter pin", or bare 4-6 digits right after the
 * bill opened. The words are never echoed, stored or sent anywhere: the reply says to use the keypad.
 */
export function pinSaid(raw: string, billOpen: boolean): boolean {
  const t = words(raw.slice(0, 300));
  if (/\b(?:upi )?pin(?: number| code| no)?\b|\bmpin\b|\bpasscode\b/.test(t)) return true;
  if (!billOpen) return false;
  const spoken = t.replace(/\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => DIGIT[w]!);
  const bare = spoken.replace(/\b(?:it s|its|it is|is|my|code|the)\b/g, "").replace(/\s+/g, "");
  return /^\d{4,6}$/.test(bare);
}

export type UpiApp = "A" | "B" | "C";

function appOf(tail: string): UpiApp | null | undefined {
  // undefined: not an app at all; null: "pay with UPI" (no app named); "A" | "B" | "C": that app.
  const t = tail.replace(/\b(?:the|a payment|payment|upi|app|apps|option|method|as|is|number|no)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (/^[abc]$/.test(t)) return t.toUpperCase() as UpiApp;
  if (/^(?:first|1|one)$/.test(t)) return "A";
  if (/^(?:second|2|two)$/.test(t)) return "B";
  if (/^(?:third|3|three)$/.test(t)) return "C";
  return undefined;
}

/**
 * Round 30: pay said the way voice transcribes it, only ever read while the bill is open: "Pay.", "Pay. Pay.",
 * "pay pay", "ok pay", "haan pay karo", "pay kar do", "payment karo", "pay now please". Only pay words and fillers:
 * "pay later", "don't pay", "can I pay by card?" or anything else is not this.
 */
export function sayPay(raw: string): boolean {
  const t = words(raw.slice(0, 120));
  if (!t || /\?/.test(raw)) return false;
  const rest = t
    .split(" ")
    .filter((w) => !/^(?:ok|okay|okk|yes|yeah|yep|haan|han|ha|ji|sure|alright|now|abhi|please|pls|plz|chalo|theek|thik|hai|acha|achha|accha|go|ahead|just|then|so|kar|karo|kardo|karna|kariye|karein|karen|kijiye|dijiye|do|de|dena|it|bhai|yaar)$/.test(w));
  return rest.length > 0 && rest.length <= 4 && rest.every((w) => /^(?:pay|payment)$/.test(w));
}

/**
 * "pay", "pay now", "pay with UPI", "pay with app B", "select payment option as A", "use C", "option B".
 * Bare app words ("A", "app B", "use C") count only while a bill is open.
 */
export function payIntent(raw: string, billOpen: boolean): { app?: UpiApp } | undefined {
  // Round 30 (Sahil, by voice): with the bill open, "Pay. Pay.", "pay pay", "haan pay karo", "payment kar do" pay.
  if (billOpen && sayPay(raw)) return {};
  // Round 30 review (Carmack): "pay?" asks, it does not pay ("can I pay by card?" still asks to pay).
  if (/\?/.test(raw) && !/^\s*(?:(?:no|nope|nahi|na)\W+)?(?:ok\W+|okay\W+)?(?:can|could|shall|may) (?:i|we)\b/i.test(raw)) return undefined;
  // Round 20: "No, let's pay", "okay let's pay", "yes pay": the leading word is not a refusal. Round 30 review: only
  // when the "no" is set apart ("no, pay") or another ask follows it ("no let's pay"); "no pay" alone never pays.
  const lead = raw.replace(/^\s*(?:no|nope|nahi|na)\s*[,.!;:-]+\s*/i, "").replace(/^\s*(?:no|nope|nahi|na)\s+(?=(?:let'?s|lets|ok|okay|just|i want|i'd like|id like|i would like|go)\b)/i, "");
  if (/^\s*(?:no|nope|nahi|na)\b/i.test(lead)) return undefined;
  const t = core(core(lead)).replace(/^(?:i want to|i d like to|id like to|i would like to|lets|let s|let me|we can|can we|can i|i ll|i will)\s+/, "").replace(/^(?:go (?:to|and) |now )/, "");
  const m = /^(?:pay|make (?:the )?payment|do (?:the )?payment|complete (?:the )?payment|proceed to (?:pay|payment|checkout)|go to (?:payment|checkout)|checkout|check out|pay the bill|pay for (?:it|this|that))(?: (?:it|now|for it|for this|the bill|bill))?(?: (?:with|using|via|through|by|on|in) (.+))?$/.exec(t);
  if (m) {
    const app = m[1] ? appOf(m[1]) : null;
    if (app === undefined) return {};
    return app ? { app } : {};
  }
  const s = /^(?:select|choose|pick|use|go with|tap|open|take)(?: the)?(?: (?:payment|upi))?(?: (?:option|app|method|mode))?(?: (?:as|is))? (.+)$/.exec(t);
  if (s && /\b(?:payment|upi|app|option)\b/.test(t)) {
    const app = appOf(s[1]!);
    if (app !== undefined) return app ? { app } : {};
  }
  if (s && billOpen) {
    const app = appOf(s[1]!);
    if (app) return { app };
  }
  const bare = /^(?:(?:upi )?(?:app|option)\s+([abc])|([abc])\s+(?:app|option)|(?:payment option|upi app)\s+(?:as\s+)?([abc]))$/.exec(t);
  if (bare) return { app: (bare[1] ?? bare[2] ?? bare[3])!.toUpperCase() as UpiApp };
  if (billOpen && /^(?:with |using |via )?(?:upi|[abc])$/.test(t)) {
    const app = appOf(t.replace(/^(?:with|using|via) /, ""));
    return app ? { app } : {};
  }
  return undefined;
}

export interface OrderAsk {
  /** What was named ("" = the current pick): "the second one", "bean and cheese", "this burger". */
  target: string;
  /** "place the order": the words were about ordering whatever is current, never a new request. */
  strong: boolean;
}

const DEICTIC_TARGET = /^(?:it|this|that|this one|that one|the same|same|the one|the order|this order|my order|that order|the dish|this dish|that dish|ye|yeh|isko|wo|woh)$/;

/**
 * "Okay, can you help me place the order?", "help me place this order", "I'll take it", "let's go with this
 * burger", "order this", "order the second one", "I want to order the Bean and Cheese". Never "order me a
 * biryani" unless "biryani" is a card on screen (the caller checks the target against the screen).
 */
export function orderAsk(raw: string): OrderAsk | undefined {
  const t = core(raw).replace(/^(?:i want to|i d like to|id like to|i would like to|i wanna|lets|let s|let me|i ll|ill|i will|i ll just|ill just)\s+/, "");
  let m: RegExpExecArray | null;
  if ((m = /^(?:place|confirm|complete|finali[sz]e|book|proceed with|go ahead with|make|do|put|submit|start) (?:the |this |that |my |an |a |our )?order(?: (?:for|of|with) (.+))?$/.exec(t))) return { target: m[1] ?? "", strong: true };
  if ((m = /^(?:order|book|get|take|have|buy) (it|this|that|this one|that one|the same|same|ye|yeh|isko|wo|woh)(?: one)?$/.exec(t))) return { target: m[1]!, strong: true };
  if ((m = /^(?:go|going|ll go|will go) (?:with|for) (.+)$/.exec(t))) return { target: m[1]!, strong: false };
  if ((m = /^(?:take|have|order|get|book) (?:the |this |that )?(.+)$/.exec(t))) return { target: m[1]!, strong: false };
  if ((m = /^(?:add|put) (it|this|that|this one|that one) (?:to|in) (?:the |my )?(?:cart|bag|basket)$/.exec(t))) return { target: m[1]!, strong: true };
  if (/^(?:order|place order|place an order|order it now|go ahead|yes order it|yes place the order|i ll take it|ill take it|take it|i ll have it|ill have it)$/.test(t)) return { target: "", strong: true };
  return undefined;
}

/** True when the target words point at the current card ("", "it", "this burger" when the card is a burger). */
export function isDeicticTarget(target: string): boolean {
  return !target || DEICTIC_TARGET.test(target.trim());
}

const ORDINAL_WORD: Array<[RegExp, number]> = [
  [/^(?:the )?(?:first|1st|top|number 1|option 1|no 1)(?: one)?$/, 1],
  [/^(?:the )?(?:second|2nd|number 2|option 2|no 2)(?: one)?$/, 2],
  [/^(?:the )?(?:third|3rd|number 3|option 3|no 3)(?: one)?$/, 3],
  [/^(?:the )?(?:fourth|4th|number 4|option 4)(?: one)?$/, 4],
  [/^(?:the )?(?:fifth|5th|number 5|option 5)(?: one)?$/, 5],
];

export function ordinalOf(target: string): number | "last" | undefined {
  const t = target.trim();
  if (/^(?:the )?last(?: one)?$/.test(t)) return "last";
  for (const [re, n] of ORDINAL_WORD) if (re.test(t)) return n;
  return undefined;
}

export interface DetailsAsk {
  /** The dish named, when the words name one rather than "this"/"it". */
  name?: string;
}

const DETAIL_WORDS = /\b(?:details?|info|information|description|describe)\b|\btell me (?:more )?about\b|\bmore about\b|\btell me more\b|\bwhat is (?:it|this|that)(?: dish| one)?$|\bwhat s (?:it|this|that)$|\bwhats (?:it|this|that)$|\bknow more\b/;
const NOT_DISH_DETAILS = /\b(?:order|bill|delivery|payment|pay|upi|tracking|rider|account|address|refund|offer|offers|coupon)\b/;

/**
 * "Can you tell me more details about this biryani?", "tell me more about it", "details please", "describe it",
 * "Can you tell me more details about chickpea kurma biryani?". Not "order details" or "delivery info".
 */
export function detailsAsk(raw: string): DetailsAsk | undefined {
  const t = core(raw);
  if (!t || !DETAIL_WORDS.test(t)) return undefined;
  if (NOT_DISH_DETAILS.test(t.replace(/\btell me\b/, ""))) return undefined;
  // The words after "about / of / on / for", or what is left once the detail words are gone.
  const after = /\b(?:about|of|on|for|regarding)\s+(.+)$/.exec(t)?.[1];
  let rest = (after ?? t)
    .replace(/\b(?:can|could|would|will|you|me|tell|give|show|share|some|more|any|the|details?|info|information|description|describe|please|pls|about|know|i|want|to|what|is|s|whats|on|of|for|a|an|bit|little|little bit|dish|food|item|thing|its)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  rest = rest.replace(/^(?:this|that|these|those|it)\s*/, (x) => (rest.split(" ").length > 1 ? "" : x)).trim();
  if (!rest || /^(?:it|this|that|one|this one|that one|them|these|those)$/.test(rest)) return {};
  // "this biryani": a dish form alone with "this" is the card on screen.
  return { name: rest };
}

export interface ExplainAsk {
  term: string;
}

const EXPLAIN = [
  /^what (?:do|did|does) (?:you|u|it|that|this) mean(?: by| with)? (.+)$/,
  /^what (?:is|s) (?:the )?meaning of (.+)$/,
  /^what (?:does|do) (.+?) mean$/,
  /^meaning of (.+)$/,
  /^(?:explain|define) (?:what )?(.+?)(?: means?)?$/,
  /^what (?:is|s) (all in|all inclusive|known for it|your usual place|good value|spice as asked|your kind of heat|rated higher|well rated|near|a near match)$/,
  /^(.+?) (?:means what|matlab|ka matlab|ka matlab kya hai|matlab kya)$/,
];

/** Words the app itself puts on cards and lines; only these are explained here. */
const TERMS: Array<[RegExp, string]> = [
  [/\b(?:a bit )?milder\b|\bless spicy\b|\bmild\b/, "milder"],
  [/\b(?:a bit )?spicier\b|\bmore spicy\b|\bhotter\b/, "spicier"],
  [/\bknown for(?: it)?\b|\btop seller\b|\bmost ordered\b/, "known for"],
  [/\ball[ -]?in\b|\ball inclusive\b|\bevery fee\b/, "all in"],
  [/\bnear match\b|\bnear\b|\bclose match\b/, "near"],
  [/\byour usual place\b|\busual place\b|\byour usual\b/, "usual"],
  [/\byour kind of heat\b|\bkind of heat\b|\bheat you like\b|\bspice as asked\b|\bheat you asked\b/, "heat"],
  [/\bgood value\b|\bvalue\b|\bless\b/, "value"],
  [/\brated higher\b|\bwell rated\b|\btop rated\b|\brated\b/, "rated"],
  [/\bsooner\b|\bquicker\b|\bfaster\b/, "sooner"],
  [/\bpick\b|\bmy pick\b/, "pick"],
];

/** "What do you mean by milder?", "what does known for it mean", "what is all in". */
export function explainAsk(raw: string): ExplainAsk | undefined {
  const t = core(raw).replace(/\b(?:the burger|the dish|the biryani|that you are recommending me|you are recommending|you said|you wrote|here|there|on the card|in the card)\b/g, " ").replace(/\s+/g, " ").trim();
  for (const re of EXPLAIN) {
    const m = re.exec(t);
    if (!m) continue;
    const said = m[1]!.trim();
    for (const [w, term] of TERMS) if (w.test(said)) return { term };
    return undefined;
  }
  return undefined;
}

/**
 * "I would like to add some onions ... because Jain burger doesn't have onion": wanting onion or garlic rules out
 * Jain picks. Returns true when the words want onion/garlic (and say so about Jain, or ask for it outright).
 */
export function wantsOnion(raw: string): boolean {
  const t = words(raw.slice(0, 400));
  const allium = "(?:onions?|garlic|pyaaz|pyaz|lahsun|lehsun)";
  // Review (Carmack): any refused onion ("jain food, i dont want onion", "free of garlic") is a Jain ask, never a wish for onion.
  if (alliumRefused(t)) return false;
  if (new RegExp(`\\b(?:add|want|with|like|need|love|extra|some|more|having|include|put)\\b(?: \\w+){0,3} ${allium}\\b`).test(t)) return true;
  // Round 26: "jain food please, no onion no garlic" asks for Jain; only "Jain X doesn't have onion" says why it is not wanted.
  return new RegExp(`\\bjain\\b[^.]*\\b(?:doesnt|doesn t|does not|dont|don t|has no|have no|comes without|is without)\\b(?: \\w+){0,2} ${allium}`).test(t);
}

/** The food words to keep after an onion sentence ("burger"), with the Jain words removed. */
export function onionRest(raw: string): string {
  return words(raw)
    .replace(/\bbecause\b.*$/, "")
    // "Jain burger doesn't have onion" says why, not what: it never becomes a new burger request.
    .replace(/\bjain\b(?: \w+){0,2} (?:doesnt|doesn t|does not|dont|don t|do not|has no|have no|is without|comes without)(?: \w+){0,2} (?:onions?|garlic)\b/g, " ")
    .replace(/\bjain\b/g, "")
    .replace(/\b(?:i would like to|i d like to|id like to|i want to|add|some|onions?|garlic|and all|and|please|so|recommend|something else|other|another)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Deictic refusals: "I don't want this", "not this one", "no" (after a pick). */
export function refusesCurrent(raw: string, afterPick: boolean): boolean {
  const t = words(raw.slice(0, 200)).replace(/\bdon t\b/g, "dont");
  const head = t.split(/\b(?:can you|could you|please|show me|recommend|suggest|give me|something|anything|instead)\b/)[0]!.trim();
  if (/^(?:no+ |nah |nope |hmm+ |ok |okay )*(?:i )?(?:dont|do not|didnt) (?:want|like|fancy|need)(?: to (?:have|eat|order|get))? (?:this|that|it|this one|that one|the pick|your pick)(?: one| dish| burger| biryani| pizza)?(?: either)?$/.test(head)) return true;
  if (/^(?:no+ |nah )?not (?:this|that)(?: one)?$/.test(head)) return true;
  if (afterPick && /^(?:no+|nah+|nope|no thanks|no thank you|not this|not that|nahi|nahin|ye nahi|yeh nahi|not interested)$/.test(t)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// The card in question
// ---------------------------------------------------------------------------

function live(tools: GuardedTools, optionId: string | undefined): OptionCard | undefined {
  if (!optionId) return undefined;
  const c = ((tools.state.lastCards ?? []) as OptionCard[]).find((x) => x.optionId === optionId);
  return c && tools.state.options.has(c.optionId) && tools.state.lastOptionIds.includes(c.optionId) ? c : undefined;
}

export function screenCards(tools: GuardedTools): OptionCard[] {
  return tools.state.lastOptionIds.map((id) => live(tools, id)).filter((c): c is OptionCard => !!c);
}

/**
 * The card "this" means: the open sheet, else the card the last answer was about, else the ringed card, else the
 * hero of the answer on screen, else the first card of the page.
 */
export function currentCard(tools: GuardedTools, focusId?: string): OptionCard | undefined {
  const st = tools.state;
  const a = (st as { advisor?: { top?: Array<{ optionId: string }> } }).advisor;
  return live(tools, focusId) ?? live(tools, voice(st).about?.optionId) ?? live(tools, talk(st).highlight) ?? live(tools, a?.top?.[0]?.optionId) ?? live(tools, pageIds(st)[0]);
}

/** A card on screen named by the words ("bean and cheese", "the paneer one", "this burger"), or undefined. */
export function namedCard(tools: GuardedTools, said: string, prefer?: OptionCard): OptionCard | undefined {
  const name = said.replace(/^(?:the|this|that|a|an)\s+/, "").replace(/\s+(?:one|wala|wali)$/, "").trim();
  if (!name) return undefined;
  // Laughter is never a dish ("haha" is not the Hara Bhara Kebab).
  if (/\b(?:(?:ha){2,}h?|he(?:he)+|lol+|lmao)\b/i.test(name)) return undefined;
  const cards = screenCards(tools);
  let hits = cards.filter((c) => namesDish(name, mainOf(tools, c)?.name ?? c.headline) || namesDish(name, `${mainOf(tools, c)?.name ?? c.headline} ${c.restaurant.name}`));
  // Integration (round 31, Steve): the dish named wins over a loose match. "The mini veg biryani" is not the Veg
  // Biryani Half on screen when a Mini Veg Biryani exists: no card here, so the caller finds the dish by name.
  const exact = hits.filter((c) => namesDishExactly(name, mainOf(tools, c)?.name ?? c.headline) || namesDishExactly(name, `${mainOf(tools, c)?.name ?? c.headline} ${c.restaurant.name}`));
  if (exact.length) hits = exact;
  else if (hits.length && tools.lookupDish(name, { openNow: true, limit: 5 }).some((h) => namesDishExactly(name, h.dish.name))) return undefined;
  if (prefer && hits.includes(prefer)) return prefer;
  return hits.length === 1 ? hits[0] : hits.length > 1 && DISH_FORMS.has(name) && prefer ? undefined : hits[0];
}

/** The card an order intent means, or why there is none. */
const CATEGORY_WORDS = new Set([
  ...DISH_FORMS, "burgers", "pizzas", "momo", "cake", "cakes", "ice cream", "icecream", "dessert", "desserts", "sweet", "sweets",
  "veg", "non", "nonveg", "chicken", "paneer", "egg", "spicy", "mild", "light", "something", "food", "meal", "dish", "chinese",
  "pastry", "brownie", "kulfi", "salad", "noodles", "dosa", "today", "tonight", "now", "please", "for", "me", "lunch", "dinner",
]);

/**
 * Round 22: "a burger", "some pizza", "burgers today": a kind of food, not one dish. True when the words start with
 * "a/an/some/any" or are only category words and no card on screen carries exactly that name.
 */
export function isCategoryAsk(tools: GuardedTools, target: string): boolean {
  const t = target.replace(/\s+(?:today|tonight|now|please|for me|for lunch|for dinner)$/g, "").trim();
  if (!t || /^(?:this|that|it|the same|same)\b/.test(t)) return false;
  if (/^(?:a|an|some|any|kuch|koi|ek)\s+/.test(t)) return !screenCards(tools).some((c) => (mainOf(tools, c)?.name ?? "").toLowerCase() === t.replace(/^(?:a|an|some|any|kuch|koi|ek)\s+/, ""));
  const ws = t.split(/\s+/);
  if (!ws.every((w) => CATEGORY_WORDS.has(w) || CATEGORY_WORDS.has(w.replace(/s$/, "")))) return false;
  return !screenCards(tools).some((c) => (mainOf(tools, c)?.name ?? "").toLowerCase().replace(/\([^)]*\)/g, "").trim() === t);
}

export function orderTarget(tools: GuardedTools, ask: OrderAsk, focusId?: string): { card?: OptionCard; dishId?: string; unknown?: string } | undefined {
  const cur = currentCard(tools, focusId);
  const t = ask.target.replace(/\s+(?:please|pls|for me|now)$/, "").trim();
  if (isDeicticTarget(t)) {
    if (cur) return { card: cur };
    const about = voice(tools.state).about;
    if (about?.dishId) return { dishId: about.dishId };
    return {};
  }
  const ord = ordinalOf(t);
  if (ord !== undefined) {
    const ids = pageIds(tools.state);
    const id = ord === "last" ? ids[ids.length - 1] : ids[ord - 1];
    const card = live(tools, id);
    return card ? { card } : { unknown: t };
  }
  // Round 22 (Werner's bug): "I would like to have a burger today", "get some pizza": a category, not a dish on
  // screen. A new search, never an order. Only a named dish, "this one", "order it" or a confirm orders.
  if (isCategoryAsk(tools, t)) return undefined;
  // "this burger", "that biryani": the current card when it is one.
  const bare = t.replace(/^(?:this|that|the)\s+/, "");
  if (cur && /^(?:this|that) /.test(t) && namesDish(bare, mainOf(tools, cur)?.name ?? cur.headline)) return { card: cur };
  const card = namedCard(tools, t, cur);
  if (card) return { card };
  const about = voice(tools.state).about;
  const d = about?.dishId ? tools.dish(about.dishId) : undefined;
  if (d && namesDish(bare, d.name)) return about!.optionId && tools.state.options.has(about!.optionId) ? { card: ((tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === about!.optionId), dishId: d.id } : { dishId: d.id };
  return ask.strong ? { unknown: t } : undefined;
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

const DIET_WORD = { veg: "Veg", egg: "Has egg", non_veg: "Non-veg" } as const;

function firstSentence(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  const m = /^(.{12,180}?[.!?])(?:\s|$)/.exec(t);
  return (m?.[1] ?? (t.length <= 180 ? t : `${t.slice(0, 177).trimEnd()}…`)).replace(/[.!?…]$/, "");
}

function andList(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** The trust line: the strongest true fact about the dish or its kitchen (orders, rating, a review). */
function trustLine(tools: GuardedTools, d: Dish, card: OptionCard | undefined): string | undefined {
  const turn = talk(tools.state).turns ?? 0;
  const ms = markersFor(tools, d, card, turn).filter((m) => m.about === "dish" || m.about === "place");
  const top = ms[0];
  return top ? stop(top.text.charAt(0).toUpperCase() + top.text.slice(1)) : undefined;
}

/**
 * The details of one dish: what it is (the menu's own words), portion and serves, heat in words, diet,
 * allergens, the all-in price and time from the card's quote, one trust line. Nothing else is claimed.
 */
export function detailsText(tools: GuardedTools, d: Dish, card: OptionCard | undefined, again = false): { text: string; spoken: string } {
  const R = tools.restaurantName(d.restaurantId);
  const desc = d.description ? firstSentence(d.description) : "";
  const line = card?.dishes.find((x) => x.dishId === d.id);
  const qty = line && line.qty > 1 ? ` (${line.qty} on this card)` : "";
  const portion = d.portion ? `${d.portion}, serves ${d.serves}` : `serves ${d.serves}`;
  const heat = `${SPICE_WORD[d.spiceLevel]} (${d.spiceLevel} of 4)`;
  const diet = `${DIET_WORD[d.diet]}${d.jain || d.tags.includes("jain") ? ", Jain" : ""}`;
  const allergens = d.allergens.length ? `Contains ${andList(d.allergens.map((a) => ALLERGEN_WORD[a]))}.` : "No allergens listed on the menu.";
  const money = card ? ` ${rupees(card.bill.grandTotalPaise)} all in, ${card.eta.minMinutes}–${card.eta.maxMinutes} min.` : "";
  const trust = trustLine(tools, d, card);
  if (again) {
    // Asked again: the same facts as one short recap, never the same sentences twice in a row.
    const all = card ? `; ${rupees(card.bill.grandTotalPaise)} all in, ${card.eta.minMinutes}–${card.eta.maxMinutes} min` : "";
    const al = d.allergens.length ? `contains ${andList(d.allergens.map((a) => ALLERGEN_WORD[a]))}` : "no allergens listed";
    return { text: `In short, the ${d.name}: ${diet.toLowerCase()}, ${heat}, ${portion}${qty}, ${al}${all}.`, spoken: `In short: ${diet.toLowerCase()}, ${SPICE_WORD[d.spiceLevel]}, serves ${d.serves}.` };
  }
  const text = `The ${d.name} from ${stop(R).replace(/\.$/, "")}${desc ? `: ${desc}.` : "."} ${diet}, ${heat}, ${portion}${qty}. ${allergens}${money}${trust ? ` ${trust}` : ""}`.replace(/\s+/g, " ").replace(/\.\./g, ".").trim();
  const spoken = `The ${d.name}${desc ? `: ${desc.replace(/\.(?!\d)/g, "")}` : ""}. ${diet}, ${SPICE_WORD[d.spiceLevel]}, serves ${d.serves}${card ? `, ${card.bill.grandTotalPaise % 100 === 0 ? card.bill.grandTotalPaise / 100 : (card.bill.grandTotalPaise / 100).toFixed(2)} rupees all in` : ""}.`.replace(/[“”"]/g, "");
  return { text, spoken };
}

/** Why a dish isn't for this customer, in plain words (diet, Jain/vegan, an allergen they avoid). */
export function unsafeLine(tools: GuardedTools, d: Dish, conflict?: string): string {
  const diet = effectiveDiet(tools.customer, tools.state);
  const rank = { veg: 0, egg: 1, non_veg: 2 } as const;
  let why = conflict;
  if (!why && rank[d.diet] > rank[diet]) why = `it's ${d.diet === "non_veg" ? "non-veg" : "made with egg"}, and you eat ${diet === "veg" ? "veg" : "egg but not meat"}`;
  const banned = bannedAllergens(tools.customer, tools.state);
  const hit = d.allergens.filter((a) => banned.has(a));
  if (!why && hit.length) why = `it has ${andList(hit.map((a) => ALLERGEN_WORD[a]))}, which you avoid`;
  if (!why && tools.customer.tasteProfile.jain) why = "it isn't marked Jain";
  if (!why && tools.customer.tasteProfile.vegan) why = "it isn't vegan";
  // Round 30: a base said no to in chat ("no wheat or rice").
  const base = !why ? madeFromHit(d, tools.state.notMadeFrom) : undefined;
  if (base) why = `it's made with ${base}, and you asked for no ${tools.state.notMadeFrom!.join(" or ")}`;
  return `I wouldn't pick the ${d.name} for you: ${(why ?? "it doesn't fit what you can eat").replace(/\.$/, "")}.`;
}

/** Explain a word we used, with the current card's own numbers. */
export function explainText(tools: GuardedTools, term: string, card: OptionCard | undefined, again = false): string {
  const d = card ? mainOf(tools, card) : undefined;
  const name = d?.name ?? card?.headline;
  const mine = tools.customer.tasteProfile.spiceLevel;
  const reason = (kinds: string[], claim?: RegExp) => card?.reasons?.find((r) => kinds.includes(r.kind) || (claim ? claim.test(r.claim) : false));
  switch (term) {
    case "milder":
    case "spicier": {
      const word = term === "milder" ? "Milder means less heat" : "Spicier means more heat";
      if (!d) return `${word}. We rate heat from 0 (not spicy) to 4 (very hot); you usually have ${mine} of 4.`;
      if (again) return `Put simply, it's ${d.spiceLevel < mine ? "less" : d.spiceLevel > mine ? "more" : "just as"} spicy than you usually have. On our scale of 0 (not spicy) to 4 (very hot), the ${name} is ${d.spiceLevel} and you usually pick ${mine}.`.replace("just as spicy than", "as spicy as");
      // The pick is at their usual heat: "milder" can only be the chip, so say what that chip shows.
      if (d.spiceLevel === mine) {
        const edge = term === "milder" ? d.spiceLevel === 0 : d.spiceLevel === 4;
        const chip = term === "milder" ? "Milder" : "Spicier";
        return edge
          ? `${word}. The ${name} is ${d.spiceLevel} of 4 (${SPICE_WORD[d.spiceLevel]}), the heat you usually have, and nothing goes ${term === "milder" ? "lower" : "higher"}.`
          : `${word}. The ${name} is ${d.spiceLevel} of 4 (${SPICE_WORD[d.spiceLevel]}), the heat you usually have. Tap ${chip} for picks ${term === "milder" ? "below" : "above"} that.`;
      }
      return `${word}. The ${name} is ${d.spiceLevel} of 4 (${SPICE_WORD[d.spiceLevel]}); you usually have ${mine} of 4 (${SPICE_WORD[mine]}).`;
    }
    case "known for": {
      const r = reason(["known_for"]);
      if (r && name) return `Known for it means it's what the kitchen is best known for. For the ${name} that's ${r.evidence} at ${card!.restaurant.name}.`.replace(/\.\./g, ".");
      return "Known for it means it's the kitchen's most ordered or top-rated dish, from its own numbers this week.";
    }
    case "all in":
      return card ? `All in means the price includes everything you pay: food, packing, delivery, fees and taxes. The ${name} is ${rupees(card.bill.grandTotalPaise)} all in, nothing added at the bill.` : "All in means the price includes everything you pay: food, packing, delivery, fees and taxes. Nothing is added at the bill.";
    case "near": {
      const r = card?.reasons?.find((x) => x.near);
      return r && name ? `Near means close to what you asked, not exact. For the ${name}: ${r.claim.toLowerCase()}, ${r.evidence}.` : "Near means close to what you asked, not an exact match, and I say what's different.";
    }
    case "usual": {
      const n = card ? tools.customer.orderHistory.filter((o) => o.restaurantId === card.restaurant.id).length : 0;
      return card && n ? `Your usual place means you've ordered from ${card.restaurant.name} before: ${n} ${n === 1 ? "time" : "times"}.` : "Your usual place means a kitchen you've ordered from before.";
    }
    case "heat":
      return d ? `It means the heat matches you. The ${name} is ${d.spiceLevel} of 4 (${SPICE_WORD[d.spiceLevel]}); you usually have ${mine} of 4.` : `It means the heat matches you: you usually have ${mine} of 4.`;
    case "value": {
      const r = reason(["value", "contrast"], /less/);
      return r && name ? `Good value means it costs less than the others that fit: the ${name} is ${r.evidence}.` : "Good value means it costs less than the other picks that fit, all in.";
    }
    case "rated": {
      return d?.rating !== undefined && d.ratingCount ? `It's the dish's own rating: the ${name} is rated ${d.rating} by ${d.ratingCount.toLocaleString("en-IN")} people.` : "It's the dish's own rating from people who ordered it.";
    }
    case "sooner":
      return card ? `Sooner means it arrives faster than the pick above it: the ${name} takes ${card.eta.minMinutes}–${card.eta.maxMinutes} min.` : "Sooner means it arrives faster than the pick above it.";
    case "pick":
      return name ? `My pick is the one I'd order for you first: the ${name}, from its numbers and your taste. The others are close choices.` : "My pick is the one I'd order for you first; the others are close choices.";
  }
  return "That's a word from the card.";
}

export const PIN_LINES = ["Type your PIN in the keypad. I never take PINs.", "Please use the keypad for your PIN. I never hear or keep PINs."] as const;
