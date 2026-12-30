// Round 16 (decision 0013): an advisor, not search results. Owner: Liang.
// One recommendation first (hero + 2 runner-ups) with reasons from data, one card when asked for one,
// counts honoured exactly, a greeting never resets the thread, and the cold start asks before it shows.
// In code, ₹0, every mode (rules and the Claude hybrid both pass through here). Every card still comes
// from the planner and a quote, so every guard (diet, allergens, budget, quotes, Pay-only confirm) holds.
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { isSafe, rupees, stop, type GuardedTools } from "./guard.ts";
import { askExtras, languageContext, lastAsks, lastPlans, parseRequest, planCandidates, quoteCandidate, replyForRequest, headlineFor, type ParsedRequest, type PlanContext } from "./rules.ts";
import { cardSummary } from "./why.ts";
import { foodKey, getThread, hasMore, moreCount, liveCard, mainDish, moreReply, onScreen, poolCount, threadChips, type Thread } from "./thread.ts";
import { cardKey } from "./dismiss.ts";
import { dishKey } from "./answer.ts";
import { ackFor, composeWhy, cuisineCase, whyAsk, foodPhrase, isRuleWord, mainOf, markersFor, namesDish, type RejectAsk } from "./convo.ts";
import { annotateTrust } from "./trust.ts";
import { normalise } from "./language/normalise.ts";
import { DISH_FORMS, NONVEG_WORDS } from "./language/lexicon.ts";
import { ALLERGEN_WORDS } from "./language/understand.ts";
import { ist, slotOf } from "./nudge.ts";
import { talk } from "./page.ts";
import { dishForm, missedChecks, profileFit, reasonsFor, sayReason, trustStrength, type TopEntry } from "./reasons.ts";
import type { Reason } from "@newworld/orders/types";
import { greetLine, leadFor } from "./r20.ts";
import { lightLine } from "./light.ts";
import { kindOf } from "./kinds.ts";

/** Most cards one answer shows (0013 §3, Steve's call 1): a count above it shows 7 and says so. */
export const COUNT_CAP = 7;
/** Hero + runner-ups on a plain answer. */
export const ADVISE_CARDS = 3;
export const ONE_PICK_CHIPS = ["Why this?", "Show 2 others"] as const;
export const MOOD_QUESTION = "What are you in the mood for?";

// ---------------------------------------------------------------------------
// Conversation memory (plain JSON, so the browser build can save it)
// ---------------------------------------------------------------------------

export interface AdvisorState {
  /** The quoted, ranked list behind the answer on screen (value and fast read it; the eval re-checks it). */
  top?: TopEntry[];
  /** The cards on screen are an advisor answer (hero first). */
  list?: boolean;
  /** "Not this" on the hero, in a row. */
  heroStreak?: number;
  /** "Why this?" answered for this card: the trust markers said so far, and end lines said (round 18). */
  why?: { optionId: string; used?: string[]; ends?: number };
  /** The last hero swap, for undo. */
  swap?: { dismissed: string; fresh?: string };
  /** The count the answer on screen honoured. */
  count?: number;
  /** The cards on screen when a one pick was taken from them, for "Show 2 others" once nothing new is left. */
  others?: OptionCard[];
  /** The chips sent with the advisor answer on screen, so an off-topic refusal can continue them. */
  chips?: string[];
  /** The card the last one-pick answer named ("Still the ..." when asked again). */
  onePickId?: string;
  /** Round 18: dishes refused by name ("I don't want the Kanda Bhaji burger"), kept out for the thread. */
  rejected?: Array<{ key: string; name: string }>;
  /** Round 18: dish forms answered so far, for "Back to biryani." */
  foods?: string[];
  /** Round 18: the last spoken line, so the closer never repeats. */
  lastSpoken?: string;
}

const orJoin = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}` : xs[0] ?? "");

export function adv(state: GuardedTools["state"]): AdvisorState {
  const s = state as GuardedTools["state"] & { advisor?: AdvisorState };
  s.advisor ??= {};
  return s.advisor;
}

function clean(raw: string): string {
  return normalise(raw.slice(0, 300)).replace(/[?,.!;:]/g, " ").replace(/\s+/g, " ").trim();
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------------------------------------------------------------------------
// §5 A greeting never resets a thread
// ---------------------------------------------------------------------------

const GREET_WORD = /^(?:hey+|hi+|hello+|helo|hiya|yo|arre|listen|namaste)$/i;
const LEAD = /^\s*(?:(?:hey+|hi+|hello+|helo|hiya|ok(?:ay)?|so|hmm+|yo|arre|listen|namaste)(?:\s+there)?\s*[,!.:\-–]*\s+)+/i;

/** Strips a leading hey/hi/hello/ok/okay/so/hmm/yo/arre/listen (+ comma). `bare`: the whole message was a greeting. */
export function stripGreeting(raw: string): { text: string; bare: boolean } {
  const t = raw.trim();
  const words = t.replace(/[,!.?:\-–]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length && words.length <= 3 && words.every((w) => GREET_WORD.test(w) || /^(?:there|again|ji|bhai|yaar)$/i.test(w)) && GREET_WORD.test(words[0]!)) return { text: t, bare: true };
  const rest = `${t} `.replace(LEAD, "").trim();
  return { text: rest.length ? rest : t, bare: false };
}

// ---------------------------------------------------------------------------
// §3 Counts
// ---------------------------------------------------------------------------

const NUMW: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const LIST_VERB = /\b(?:show|recommend|suggest|list|give me|top|find|tell me|share)\b/;
const ORDER_VERB = /\b(?:get me|i want|i ll have|i ll take|i will have|order me|order|i need|send me|bring me|book me)\s+$/;
const PEOPLE_AFTER = /^(?:people|persons?|of us|log|logon|adults?|kids?|guests?|pax|friends|members)\b/;
const PEOPLE_BEFORE = /(?:\bfor|\bfamily of|\bparty of|\btable for|\bteam of|\bgroup of|\bunder|₹|\brs|\bthe)\s*$/;
const OPTION_WORDS = /^(?:options?|picks?|ones|choices|dishes|things|items|suggestions)\b/;

export interface CountAsk {
  /** The message with the count taken out ("recommend me 5 burgers" -> "recommend me burgers"). */
  text: string;
  count: number;
  /** "get me 2 burgers": an order verb, so one pick with that quantity (0013 §3). */
  order: boolean;
}

/** "5 burgers", "top 5 burgers", "recommend me 5 burgers", "show me 3 pizzas for 2", "get me 2 burgers". */
export function countOf(raw: string): CountAsk | undefined {
  const t = clean(raw).toLowerCase();
  const re = /\b(top\s+)?(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\s+([a-z][a-z ]*)/g;
  for (const m of t.matchAll(re)) {
    const before = t.slice(0, m.index);
    const after = m[3]!;
    const n = /^\d+$/.test(m[2]!) ? Number(m[2]) : NUMW[m[2]!]!;
    if (!n || n > 20) continue;
    if (PEOPLE_AFTER.test(after) || PEOPLE_BEFORE.test(before)) continue;
    if (/^(?:more|aur|min|mins|minutes|km|rupees|rs|bucks|k|sau|hundred|thousand|of (?:these|those|them|it|that|this))\b/.test(after)) continue;
    const words = after.split(" ").slice(0, 3).join(" ");
    const food = parseRequest(words, 2);
    const isFood = !!(food.dishForms?.length || food.keywords.some((k) => DISH_FORMS.has(k)) || food.named?.length) && !food.exact?.length;
    const isOptions = OPTION_WORDS.test(after) && parseRequest(t, 2).keywords.length > 0;
    if (!isFood && !isOptions) continue;
    // "1 burger" with a list verb is one pick; with no verb it stays the old reading.
    // "just one burger" / "only one" / "sirf ek": one pick, said that way.
    const justOne = n === 1 && /(?:^|\b)(?:just|only|sirf|bas)\s+$/.test(before);
    // Round 20 (0009 #12): "4 non-veg burgers for us", "15 pieces for the team": a quantity on one bill, not 4 choices.
    const GROUP_FOR = /\bfor (?:us|all of us|everyone|all|my friends|friends|the team|the group|the office|my team|the gang|the party|guests)\b/;
    const forGroup = n > 1 && GROUP_FOR.test(after) && !LIST_VERB.test(before);
    const order = (ORDER_VERB.test(before) || justOne || forGroup) && !m[1];
    const list = !!m[1] || LIST_VERB.test(before);
    // "5 burgers", "3 pizzas for 2 people": a bare plural food, alone or followed by who it is for.
    const aw = after.split(" ");
    // Plural as typed (normalise singularises "pizzas"): "3 pizzas" is a count, "3 pizza" may be an order.
    const plural = /s\b/.test(aw[0]!) || new RegExp(`\\b${m[2]}\\s+${aw[0]}(?:s|es)\\b`).test(raw.toLowerCase());
    const bare = !before.trim() && plural && (aw.length <= 2 || /^(?:for|please|today|tonight|now)\b/.test(aw.slice(1).join(" ")) || /^[a-z]+ (?:for|please|today|tonight)\b/.test(aw.slice(1).join(" ")));
    if (!order && !list && !bare && !forGroup) continue;
    if (forGroup) return { text: `${before}${after.replace(GROUP_FOR, "")}${t.slice(m.index! + m[0].length)}`.replace(/\s+/g, " ").trim(), count: n, order: true };
    const text = `${before}${after}${t.slice(m.index! + m[0].length)}`.replace(/\s+/g, " ").trim();
    return { text, count: n, order };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// §2 "Which one should I try?"
// ---------------------------------------------------------------------------

const ONE_PICK = [
  /^(?:can you |could you )?(?:tell me |say )?(?:which|what) (?:one |dish )?(?:that |do |would |will )?(?:you )?(?:should |would |do |think |thought |feel |recommend |suggest |say )+(?:that )?(?:i |me )?(?:should |would |must |could )?(?:try|get|order|have|pick|choose|eat|go for)\b/,
  /^(?:can you |could you )?(?:tell me |say )?which (?:one |dish )?(?:should|would|do|shall|can) i (?:try|get|order|have|pick|choose|eat|go for)\b/,
  /^(?:can you |could you )?(?:tell me |say )?which ([a-z ]{2,30}?) (?:that )?(?:should|would|do|shall|can) i (?:try|get|order|have|pick|choose|eat|go for)\b/,
  /^(?:can you |could you |please )?(?:just )?give me (?:just )?one\b/,
  // "one dessert please" (the trailing please is stripped before matching), "ek biryani", "one for me".
  /^(?:just )?(?:one|ek)(?=\s)(?: (?!more\b|aur\b|extra\b|person\b|people\b|of\b|by\b|sec\b|second\b|minute\b|min\b|log\b|banda\b)[a-z]+)?(?: (?:please|pls|for me))?$/,
  /^(?:just|only|sirf|bas) (?:one|ek|1)(?: (?:please|pls|for me|today))?$/,
  /^(?:what s|whats|what is|which is|which s) (?:the )?(?:best|right|good) (?:one |dish |thing )?for me\b/,
  /^(?:which one is (?:the )?best(?: one)?(?: for me)?|which is best(?: for me)?|best one(?: for me)?)$/,
  /^(?:your pick|you pick|you choose|choose for me|you decide|pick (?:one )?for me|pick one|pick me one|choose one for me|recommend one|recommend me one\b.*|suggest one|suggest me one\b.*|what do you recommend|what would you (?:get|pick|recommend|order)|which do you recommend|what should i (?:get|order|try|have|eat)\b.*)$/,
  /^(?:konsa lu|kaunsa lu|konsa lun|kaunsa best hai|konsa best hai|kaunsa accha hai|konsa accha hai|aap batao(?: konsa| kaunsa)?|tum bolo|tum batao|koi ek batao|ek batao|ek suggest karo|konsa order karu|kya order karu|kya try karu)$/,
  // "ek accha burger batao", "koi ek achha pizza suggest karo", "ek biryani bolo": one good <food>, tell me.
  /^(?:koi )?(?:ek|1) (?:(?:accha|acha|achha|achchha|badhiya|badiya|mast|best|good|nice) )?[a-z]+(?: [a-z]+)? (?:batao|bata do|bataiye|bolo|suggest karo|suggest kar do|recommend karo|dikhao|dikha do)$/,
  // "which burger is best for me", "which one is good"
  /^which (?:[a-z]+ )?(?:one )?is (?:the )?(?:best|right|good)(?: one)?(?: for me)?(?: today| tonight| now)?$/,
];
/** Need cards on screen: with nothing on screen these start the unsure flow or a list, as before. */
const ONE_PICK_SCREEN = /^(?:help me (?:pick|choose|decide)|anything|anything is fine|kuch bhi|kuch bhi chalega)$/;
const SURPRISE = /^(?:surprise me|surprise me please|i dont know surprise me|i don t know surprise me|dont know surprise me)$/;

export type OnePickKind = "pick" | "surprise" | "screen";

/** True when the words ask for exactly one recommendation (after the greeting strip). */
/** Typed or misheard spellings of the few words the one-pick phrases hang on ("whcih burgr shud i try"). */
const ONE_PICK_TYPOS: Array<[RegExp, string]> = [
  [/\b(?:whcih|wich|whihc|whch|wihch|which1)\b/g, "which"],
  [/\b(?:shud|shld|shoud|shoul|sould|shuld)\b/g, "should"],
  [/\b(?:wat|wht|whta)\b/g, "what"],
  [/\b(?:recomend|reccomend|recommed|recommand|reccommend)\b/g, "recommend"],
  [/\b(?:u|yu)\b/g, "you"],
  [/\b(?:pls|plz|plss)\b/g, "please"],
  [/\b(?:tri|trie)\b/g, "try"],
];

export function onePickKind(raw: string): OnePickKind | undefined {
  let t0 = clean(raw).toLowerCase();
  for (const [re, w] of ONE_PICK_TYPOS) t0 = t0.replace(re, w);
  const t = t0.replace(/^(?:ok(?:ay)? |so |and |please |pls |hmm+ )+/, "").replace(/ (?:please|pls|yaar|bhai|na)$/, "");
  if (SURPRISE.test(t)) return "surprise";
  if (ONE_PICK_SCREEN.test(t)) return "screen";
  if (ONE_PICK.some((re) => re.test(t))) return "pick";
  return undefined;
}

/** Round 18: every why ("why this?", "Why are you recommending me this dish?", "kyun?"); see convo.ts whyAsk. */
export function isWhyThis(raw: string): boolean {
  return !!whyAsk(raw);
}

const SHOW_TWO = /^(?:show (?:me )?(?:the )?(?:1|one) other|show (?:me )?the other one|show (?:me )?(?:the )?(?:2|two) others?|show (?:me )?(?:the )?other (?:2|two)|(?:the )?other (?:2|two)|show (?:me )?(?:2|two) more|yes show (?:me )?the other (?:2|two)|want the other (?:2|two))$/;
export function isShowTwo(raw: string): boolean {
  return SHOW_TWO.test(clean(raw));
}

// ---------------------------------------------------------------------------
// Reasons on cards
// ---------------------------------------------------------------------------

function topOf(cards: OptionCard[]): TopEntry[] {
  return cards.map((c) => ({ optionId: c.optionId, quoteId: c.quoteId, totalPaise: c.bill.grandTotalPaise, etaMax: c.eta.maxMinutes }));
}

/** Reasons on every card: the hero its own, each runner-up its contrast with the hero first. */
export function annotateReasons(tools: GuardedTools, cards: OptionCard[], hero: OptionCard | undefined, top: TopEntry[]): void {
  for (const c of cards) c.reasons = reasonsFor(tools, c, { top, hero: hero && hero.optionId !== c.optionId ? hero : undefined });
}

function dishOf(tools: GuardedTools, card: OptionCard): string {
  return card.isUsual ? "usual" : mainDish(tools, card)?.name ?? card.headline;
}

function nameFrom(tools: GuardedTools, card: OptionCard): string {
  return card.isUsual ? `your usual from ${card.restaurant.name}` : `the ${dishOf(tools, card)} from ${card.restaurant.name}`;
}

/** Two reasons as one sentence ("It's the top-rated burger near you, and it's the heat you like"), not said last turn. */
function becauseOf(tools: GuardedTools, card: OptionCard, prev: string): string | undefined {
  const said = (card.reasons ?? []).filter((r) => r.kind !== "contrast").map((r) => sayReason(tools, card, r)).filter((x): x is string => !!x);
  const join = (x: string, y: string) => `${x}, and ${y.charAt(0).toLowerCase()}${y.slice(1)}`;
  const tries: string[] = [];
  for (let i = 0; i < said.length; i++) for (let j = i + 1; j < said.length; j++) tries.push(join(said[i]!, said[j]!));
  tries.push(...said);
  return tries.find((x) => !prev.includes(`${x}.`)) ?? undefined;
}

// ---------------------------------------------------------------------------
// Round 18: the pick in one sentence, its reason as a short clause ("Try the Kanda Bhaji Burger from Mumbai
// Vada Pav Co., their top seller with 400 orders this week."), varied turn to turn, never the last line again.
// ---------------------------------------------------------------------------

function vary<T>(xs: readonly T[], v: number): T {
  return xs[((v % xs.length) + xs.length) % xs.length]!;
}

/** A reason as an appositive clause after the kitchen's name, or undefined (contrast never leads). */
export function clauseFor(tools: GuardedTools, card: OptionCard, r: Reason, v = 0): string | undefined {
  const d = mainOf(tools, card);
  switch (r.kind) {
    case "top_nearby": {
      const form = d ? dishForm(d.name) ?? "dish" : "dish";
      return vary([`the top-rated ${form} near you at ${d?.rating}`, `rated ${d?.rating}, the highest for a ${form} near you`], v);
    }
    case "known_for": {
      const m = /^([\d,k]+) orders this week$/.exec(r.evidence);
      if (m) return vary([`their top seller with ${m[1]} orders this week`, `the most ordered dish on their menu, with ${m[1]} orders this week`, `what they sell most, with ${m[1]} orders this week`], v);
      return `their top-rated dish at ${d?.rating}`;
    }
    case "taste": {
      if (r.claim === "You've had it") return /once/.test(r.evidence) ? "which you've had before" : `which you've ${r.evidence}`;
      if (r.claim === "Your usual place") {
        const n = Number(/^(\d+)/.exec(r.evidence)?.[1] ?? 0);
        return n > 1 ? `a place you've ordered from ${n} times` : "a place you've ordered from before";
      }
      if (r.claim === "Spice as asked") return "at the heat you asked for";
      if (r.claim === "Your kind of heat") return vary(["at your usual heat", "your usual heat"], v);
      return `${r.claim.split(",")[0]!.toLowerCase()}, as you set`;
    }
    case "loved": {
      const c = r.evidence.split(" from ")[1];
      return c ? vary([`rated ${d?.rating} by ${c} people`, `${c} people rate it ${d?.rating}`], v) : undefined;
    }
    case "fast":
      return /fastest/.test(r.evidence) ? `the quickest here by ${r.evidence.replace(/\D+/g, "")} min` : r.evidence;
    case "value":
      // Part 4 (cuts): "₹74 under the others" is not a reason a customer weighs; the card shows the price.
      return undefined;
    case "near":
      return r.claim.startsWith("A bit") ? `${r.claim.toLowerCase()} than you like` : `${r.claim.toLowerCase().replace(/ than usual$/, "")} than you usually have`;
    case "contrast":
      return undefined;
  }
}

/** The hero's clauses, strongest first; `spoken` leaves out ₹ (voice never says a price). */
function clausesOf(tools: GuardedTools, card: OptionCard, v: number, spoken = false): string[] {
  // Round 28 (fix 9): "the heat you like" is the profile talking, not news: any other reason leads before it.
  const habit = (r: Reason) => (r.kind === "taste" && r.claim === "Your kind of heat" ? 1 : 0);
  return [...(card.reasons ?? [])]
    .sort((a, b) => habit(a) - habit(b))
    .filter((r) => r.kind !== "contrast" && !(spoken && r.kind === "value"))
    .map((r) => clauseFor(tools, card, r, v))
    .filter((x): x is string => !!x);
}

const OPENERS = ["Try", "My pick is", "Go for", "I'd go with", "How about"];
const COUNT_OPENERS = ["My pick is", "I'd start with", "Top of the list:"];

/** "Try the X from Y, their top seller with 400 orders this week." / "How about the X from Y, ...?" */
function pickSentence(opener: string, name: string, clause: string | undefined): string {
  const body = `${opener} ${name}${clause ? `, ${clause}` : ""}`;
  return opener === "How about" ? `${body.replace(/\.$/, "")}?` : stop(body);
}

/** An opener not used last time (decision 0011 R5: openers rotate). */
function openerWord(tools: GuardedTools, list: readonly string[]): string {
  const v = talk(tools.state);
  const n = v.turns ?? 0;
  for (let i = 0; i < list.length; i++) {
    const o = list[(n + i) % list.length]!;
    if (!(v.lastOpener ?? "").startsWith(`${o} `)) return o;
  }
  return list[0]!;
}

/** The pick line: an opener, the name, the first clause whose sentence was not just said. */
function pickLine(tools: GuardedTools, card: OptionCard, opener: string, prev: string, v: number): string {
  const name = nameFrom(tools, card);
  const cl = clausesOf(tools, card, v);
  for (const c of cl) {
    const line = pickSentence(opener, name, c);
    if (!prev.includes(line) && !prev.includes(c)) return line;
  }
  return pickSentence(opener, name, cl.find((c) => !prev.includes(c)));
}

/** Closers for voice, rotated, never the one said last. */
function closerFor(tools: GuardedTools, rest: number): string {
  const a = adv(tools.state);
  const v = talk(tools.state).turns ?? 0;
  const list =
    // Round 24 (0019): never "Want the other two?": a yes must only mean the offer on the table (the bill).
    rest === 2 ? ["Two more below if you'd like a choice.", "Or one of the two below."]
    : rest === 1 ? ["There's one more below."]
    : rest > 2 ? [`${rest} more below.`]
    : ["Want the details?", "Say something else for another."];
  for (let i = 0; i < list.length; i++) {
    const c = list[(v + i) % list.length]!;
    if (!(a.lastSpoken ?? "").endsWith(c)) return c;
  }
  return list[0]!;
}

/** ≤ 2 sentences for voice: the pick with one reason (no ₹, no full stops inside names), then a closer. */
function spokenFor(tools: GuardedTools, card: OptionCard, ask: string, lead = "Try", ack = ""): string {
  const v = talk(tools.state).turns ?? 0;
  const clause = clausesOf(tools, card, v, true)[0];
  const body = `${lead} ${nameFrom(tools, card)}${clause ? `, ${clause}` : ""}`.replace(/\.(?!\d)/g, "").replace(/[“”"]/g, "");
  const mark = lead === "How about" ? "?" : ".";
  // Voice never says "₹": "Under ₹200, then." is spoken "Under 200 rupees, then."
  const said = ack.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees");
  const out = said ? `${said} ${body}${mark}` : `${body}${mark} ${ask}`;
  adv(tools.state).lastSpoken = out;
  return out;
}

/** The dish refused by name, in the menu's own capitals for the words said ("Kanda Bhaji Burger"). */
function saidName(said: string, dishName: string): string {
  const ws = said.toLowerCase().split(/\s+/);
  const kept = dishName.split(/\s+/).filter((w) => ws.some((x) => w.toLowerCase().replace(/[^a-z]/g, "").startsWith(x.replace(/s$/, ""))));
  return kept.length ? kept.join(" ") : dishName;
}

/** Cards refused by name stay out of every later list in the thread (unless the customer names them again). */
function withoutRejected(tools: GuardedTools, cards: OptionCard[], req: ParsedRequest | undefined): OptionCard[] {
  const rej = adv(tools.state).rejected;
  if (!rej?.length || req?.exact?.length) return cards;
  const keys = new Set(rej.map((r) => r.key));
  // Round 22: asked for again by name: the customer's call (shown, with a note).
  const allowed = tools.state.avoidAllowed;
  const kept = cards.filter((c) => !keys.has(cardKey(tools, c)) || (!!allowed?.size && c.dishes.some((d) => allowed.has(d.dishId))) || req?.named?.includes(cardKey(tools, c)));
  for (const c of cards) if (!kept.includes(c)) tools.state.options.delete(c.optionId);
  return kept.length ? kept : cards;
}

export interface RejectHit {
  /** On screen: the card to take off (the dismiss flow runs, and the hero moves up when it was the hero). */
  optionId?: string;
  /** Already out, or nothing on screen to take off: the reply to send. */
  reply?: AgentReply;
  /** The words for "No Kanda Bhaji Burger, then." */
  said: string;
  /** Round 19: refused by name though not on screen; the turn goes on with these words (the rest of the sentence). */
  continueWith?: string;
}

/**
 * "I don't want the Kanda Bhaji burger": the card it names comes off, and stays out for the thread. Only a
 * dish on screen (or one already refused); "no onion", "I don't want chicken" stay rules for the planner.
 */
export function rejectNamed(ctx: PlanContext, ask: RejectAsk): RejectHit | undefined {
  const { tools } = ctx;
  const a = adv(tools.state);
  const screen = onScreen(tools);
  const hits = screen.filter((c) => {
    const d = mainOf(tools, c);
    return namesDish(ask.name, d?.name ?? c.headline);
  });
  const many = ask.name.trim().split(/\s+/).length >= 2;
  if (hits.length === 1 && (ask.pointed || many || !isRuleWord(ask.name, tools.customer.tasteProfile.spiceLevel))) {
    const card = hits[0]!;
    const d = mainOf(tools, card);
    const said = saidName(ask.name, d?.name ?? card.headline);
    a.rejected = [...(a.rejected ?? []).filter((r) => r.key !== cardKey(tools, card)), { key: cardKey(tools, card), name: said }];
    return { optionId: card.optionId, said };
  }
  if (hits.length) return undefined;
  const gone = (a.rejected ?? []).find((r) => namesDish(ask.name, r.name));
  if (!gone && (many || !isRuleWord(ask.name, tools.customer.tasteProfile.spiceLevel))) {
    // Round 19 (0008 #8): a dish refused by name that is not on screen (or never was): every dish of that name
    // near you stays out for the thread, whichever kitchen makes it, unless a kitchen was named.
    const menuAll = tools.lookupDish(ask.name, { openNow: false, limit: 30 });
    // Round 24 (Steve): "no South Indian today" names a cuisine (a kitchen's own cuisine), not a dish: the planner
    // turns down the whole cuisine and shows alternatives.
    const cuisineSaid = ask.name.trim().toLowerCase().replace(/\s+(?:today|tonight|food|please|pls|now)$/, "");
    if (menuAll.some((h) => h.restaurant.cuisines.some((c) => c.toLowerCase() === cuisineSaid))) return undefined;
    const menu = menuAll.filter((h) => namesDish(ask.name, h.dish.name));
    if (menu.length) {
      const kitchen = menu.find((h) => namesDish(h.restaurant.name, ask.name.replace(/^.*?\b(?:from|at)\b/, "")) && /\b(?:from|at)\b/.test(ask.name));
      const keys = kitchen ? [`${dishKey(kitchen.dish.name)}@${kitchen.restaurant.id}`] : [...new Set(menu.map((h) => dishKey(h.dish.name)))];
      const said = saidName(ask.name, menu[0]!.dish.name);
      a.rejected = [...(a.rejected ?? []).filter((r) => !keys.includes(r.key)), ...keys.map((key) => ({ key, name: said }))];
      tools.state.dismissed ??= new Set();
      if (!kitchen) for (const k of keys) tools.state.dismissed.add(k);
      const rest = (ask.rest ?? "").trim();
      const p = rest ? parseRequest(rest, tools.customer.tasteProfile.spiceLevel) : undefined;
      const th = getThread(tools);
      if (p && p.kind === "order" && (p.keywords.length || p.dishForms?.length || p.budgetPaise || p.diet)) return { said, continueWith: rest };
      if (th && th.food) return { said, continueWith: foodPhrase(th.request) ?? th.topic };
      return { said, reply: { text: `OK, no ${said}. What would you like instead?`, suggestions: ["Something light", "Biryani", "Surprise me"] } };
    }
  }
  if (!gone) {
    // "Not the paneer one" with no such card on screen: ask, never guess (and never read it as a diet rule).
    if (ask.pointed && screen.length && !isRuleWord(ask.name, tools.customer.tasteProfile.spiceLevel)) {
      return { said: ask.name, reply: { text: `I don't see a ${ask.name} on screen. Which one do you mean?`, suggestions: ["Something else", "Show more"] } };
    }
    return undefined;
  }
  const th = getThread(tools);
  if (ask.more && th) {
    // Round 18 review: "It's already gone. Here are 3 more: try the Bun Tikki Burger from Mumbai Vada Pav Co."
    const r = moreReply(ctx, th, 3, false);
    const top = r.options?.[0];
    const n = r.options?.length ?? 0;
    const text = top && !/^The last /.test(r.text) ? `It's already gone. Here ${n === 1 ? "is one more" : `are ${n} more`}: try ${nameFrom(tools, top)}.` : `It's already gone. ${r.text}`;
    return { said: gone.name, reply: { ...r, text } };
  }
  const hero = screen[0];
  const now = hero ? ` My pick now is ${nameFrom(tools, hero)}.` : "";
  return { said: gone.name, reply: { text: stop(`The ${gone.name} is already gone.${now}`), suggestions: hero ? ["Why this?", "Show more"] : ["Something else"] } };
}

/** After the refused card came off: "No Kanda Bhaji Burger, then. Try the ..." (never "Then try"). */
export function rejectLine(ctx: PlanContext, reply: AgentReply, said: string): AgentReply {
  const { tools } = ctx;
  const ack = `No ${cuisineCase(said)}, then.`;
  if (!reply.options?.length) return { ...reply, text: `${ack} ${reply.text}` };
  const heroId = reply.pick ?? tools.state.lastOptionIds[0];
  const hero = reply.options.find((c) => c.optionId === heroId) ?? liveCard(tools, heroId ?? "");
  if (!hero) return { ...reply, text: `${ack} ${reply.text}` };
  if (reply.pick) {
    const v = talk(tools.state).turns ?? 0;
    const line = pickLine(tools, hero, vary(["Try", "Go for", "I'd go with"], v), talk(tools.state).lastText ?? "", v);
    const tail = /That's everything else that fits\./.test(reply.text) ? " That's everything else that fits." : "";
    return { ...reply, text: `${ack} ${line}${tail}`, spoken: spokenFor(tools, hero, "", "Try", ack) };
  }
  const fresh = reply.options[0]!;
  return { ...reply, text: `${ack} In its place: ${nameFrom(tools, fresh)}.` };
}

const LEFT_OUT = /\s*Left out anything with [^.]*\./;

/** The left-out line once per conversation (decision 0011 R6), unless it changed. */
function leftOutOnce(tools: GuardedTools, text: string): string {
  const v = talk(tools.state);
  const m = LEFT_OUT.exec(text)?.[0]?.trim();
  if (!m) return "";
  if (m === v.leftOut) return "";
  v.leftOut = m;
  return ` ${m}`;
}

/** What to keep from the engine's words: a diet note ("You're set to veg, ..."), a "no usual yet" line. */
function keptLead(text: string): string {
  const diet = /^You're set to [^;.]+[;.]/.exec(text)?.[0]?.replace(/;$/, ".");
  if (diet) return `${diet} `;
  if (/^You don't have a usual with us yet\./.test(text)) return "You don't have a usual with us yet. ";
  if (/^Keeping it light on the wallet: [^.]*\./.test(text)) return `${/^Keeping it light on the wallet: [^.]*\./.exec(text)![0]} `;
  if (/^Sorry it's been rough\./.test(text)) return "Sorry it's been rough. ";
  const blocked = /^(?:Every|The) [^.]+?, so (?:I left it out|here's a milder pick)\./.exec(text)?.[0];
  if (blocked) return `${blocked} `;
  return "";
}

/** A list line we rewrite (it counts cards or names a "best"); other texts (answers, offers) are kept. */
const LIST_TEXT = /^(?:You're set to [^.]*\.\s*)?(?:(?:Every|The) [^.]+?, so (?:I left it out|here's a milder pick)\.\s*)?(?:\d+ fit\b|Only one thing fits|Here's exactly what you asked for|Here are \d+|Found \d+|\d+ for |You don't have a usual with us yet\. Based on your taste|\d+ [a-z ]+ near you\. Best for you|Keeping it light on the wallet|Sorry it's been rough\. (?:\d+ fit|Something warm))/;

function plural(word: string): string {
  if (/s$/.test(word)) return word;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(?:ch|sh|x)$/.test(word)) return `${word}es`;
  return `${word}s`;
}

function nounOf(tools: GuardedTools, cards: OptionCard[], n: number): string {
  const th = getThread(tools);
  const req = tools.state.lastRequest as ParsedRequest | undefined;
  const w = req?.dishForms?.[0] ?? (th?.food ? th.topic : undefined) ?? (cards[0] ? dishForm(dishOf(tools, cards[0])) : undefined);
  if (!w || w.includes(" ")) return n === 1 ? "dish" : "dishes";
  return n === 1 ? w : plural(w);
}

// ---------------------------------------------------------------------------
// The hero must earn trust (Steve, round 16 review)
// ---------------------------------------------------------------------------

/**
 * How much more a challenger may cost than the planner's first card, all in: 25% more, or up to ₹100 more
 * on a small bill (25% of ₹213 is ₹53, too tight to matter), and never more than 50% more.
 */
export const TRUST_PRICE_SHARE = 0.25;
export const TRUST_PRICE_FLOOR_PAISE = 10000;
export const TRUST_PRICE_CEIL_SHARE = 0.5;
export function trustPriceRoom(heroPaise: number): number {
  return Math.min(Math.max(heroPaise * TRUST_PRICE_SHARE, TRUST_PRICE_FLOOR_PAISE), heroPaise * TRUST_PRICE_CEIL_SHARE);
}
/** Challengers come from the first cards of the ranked list only (the same window `value` reads). */
export const TRUST_WINDOW = 5;

/**
 * The planner ranks by fit; the hero is the one card we put our name to, so it must also be the one a
 * customer would trust. When a card in the first five has a clearly stronger trust signal than the
 * planner's first (top rated nearby beats known for it beats neither), costs not much more all in (see
 * trustPriceRoom), and
 * fits the profile at least as well (no more missed checks, and no lower Spice + Budget + History parts of
 * the match score), it leads and the old first card becomes
 * runner-up 1 (its contrast then reads "₹85 less"). Never when the customer ranked the list themselves:
 * the cheapest, cheaper, faster, light on the wallet, a named dish or kitchen, or their usual first.
 * A budget they set still holds: every card here already fits it.
 */
export function trustFirst(tools: GuardedTools, cards: OptionCard[], req: ParsedRequest | undefined, text = ""): OptionCard[] {
  const first = cards[0];
  if (!first || cards.length < 2 || first.group || first.isUsual) return cards;
  if (req && (req.cheapest || req.cheaper || req.fastest || req.sortBy || req.named?.length || req.exact?.length || req.onlyRestaurantIds?.length || req.kind === "usual")) return cards;
  if (/^Keeping it light on the wallet/.test(text)) return cards;
  const lovedId = lastPlans.get(tools.state)?.lovedOptionId;
  const strength = new Map(cards.slice(0, TRUST_WINDOW).map((c) => [c.optionId, trustStrength(tools, c)] as const));
  const base = strength.get(first.optionId)!;
  let best: OptionCard | undefined;
  for (const c of cards.slice(1, TRUST_WINDOW)) {
    const s = strength.get(c.optionId)!;
    if (s <= base || c.group || c.optionId === lovedId) continue;
    if (c.bill.grandTotalPaise > first.bill.grandTotalPaise + trustPriceRoom(first.bill.grandTotalPaise)) continue;
    if (missedChecks(c) > missedChecks(first) || profileFit(c) < profileFit(first)) continue;
    if (!best || s > strength.get(best.optionId)!) best = c;
  }
  return best ? [best, ...cards.filter((c) => c !== best)] : cards;
}

// ---------------------------------------------------------------------------
// §1 / §3 Shaping a list into an answer
// ---------------------------------------------------------------------------

export interface ShapeOpts {
  /** The N the customer asked for ("5 burgers"). */
  count?: number;
  /** Round 18: the ask before this turn, for the few words that say what changed ("Veg it is."). */
  before?: ParsedRequest;
  /** Round 18 review: the diet in force before this turn (state.dietOverride), so an unchanged "veg" is not news. */
  dietBefore?: string;
  /** Round 18: "Any paneer burger that you have?" was a search: the line says yes and how many. */
  search?: string;
}

/**
 * Hero + 2 runner-ups (or exactly N for a count), reasons on every card, the assistant line and `spoken`
 * naming the pick and its top reason, no card counts. Cards cut from the list are dropped from the
 * conversation (they stay in the thread's pool, so "Show more" brings them back with fresh quotes).
 */
/**
 * Round 22: with hundreds of matches, the cards on screen are a real choice: the hero stays first, then each next
 * card comes from a kitchen not shown yet and has a different dish name (and, for "chinese", a different kind:
 * noodles, rice, manchurian) when the list has one. A kitchen asked for by name keeps its own rows.
 */
function spreadTop(tools: GuardedTools, cards: OptionCard[], req: ParsedRequest | undefined, n: number): OptionCard[] {
  if (cards.length <= 1 || req?.onlyRestaurantIds?.length || req?.sortBy || req?.cheapest || cards.some((c) => c.group)) return cards;
  const name = (c: OptionCard) => (mainDish(tools, c)?.name ?? c.headline).toLowerCase().replace(/\([^)]*\)/g, "").replace(/\b(?:small|large|regular|medium|half|full|mini)\b/g, "").replace(/\s+/g, " ").trim();
  const kind = (c: OptionCard) => (req?.kindAsk?.mixed ? (kindOf(mainDish(tools, c) ?? { name: c.headline }) ?? "") : "");
  // A dish asked for by name ("paneer butter masala"): the other cards are that dish from other kitchens while there
  // are any; a different dish ("Jain Paneer Chaman") never stands in just to vary the names.
  const named = ((req as { named?: string[] } | undefined)?.named ?? []).map((x) => x.toLowerCase());
  const isNamed = (c: OptionCard) => named.some((x) => name(c).includes(x));
  const heroNamed = named.length > 0 && isNamed(cards[0]!);
  const out: OptionCard[] = [cards[0]!];
  const rest = cards.slice(1);
  while (out.length < Math.min(n, cards.length) && rest.length) {
    const score = (c: OptionCard) => (heroNamed && !isNamed(c) ? 8 : 0) + (out.some((o) => o.restaurant.id === c.restaurant.id) ? 4 : 0) + (out.some((o) => name(o) === name(c)) ? 2 : 0) + (kind(c) && out.some((o) => kind(o) === kind(c)) ? 1 : 0);
    let bi = 0;
    for (let i = 1; i < rest.length; i++) if (score(rest[i]!) < score(rest[bi]!)) bi = i;
    out.push(rest.splice(bi, 1)[0]!);
  }
  // A real choice on price too: three cards within 30% of each other swap the last for the one (another
  // kitchen, another dish) that widens the range most, when there is one and no budget was said.
  if (out.length >= 3 && !req?.budgetPaise && !req?.cheaper) {
    const price = (c: OptionCard) => c.bill.grandTotalPaise;
    const spread = (cs: OptionCard[]) => Math.max(...cs.map(price)) / Math.max(1, Math.min(...cs.map(price)));
    const head = out.slice(0, out.length - 1);
    if (spread(out) < 1.3) {
      const alt = rest
        .filter((c) => !head.some((o) => o.restaurant.id === c.restaurant.id || name(o) === name(c)) && (!heroNamed || isNamed(c)))
        .map((c) => ({ c, s: spread([...head, c]) }))
        .filter((x) => x.s >= 1.3)
        .sort((a, b) => cards.indexOf(a.c) - cards.indexOf(b.c))[0];
      if (alt) {
        const last = out[out.length - 1]!;
        rest.splice(rest.indexOf(alt.c), 1, last);
        out[out.length - 1] = alt.c;
      }
    }
  }
  return [...out, ...rest];
}

export function shapeList(ctx: PlanContext, reply: AgentReply, opts: ShapeOpts = {}): AgentReply {
  const { tools } = ctx;
  const st = tools.state;
  const all0 = withoutRejected(tools, trustFirst(tools, reply.options ?? [], st.lastRequest as ParsedRequest | undefined, reply.text), st.lastRequest as ParsedRequest | undefined);
  if (!all0.length) return reply;
  const all = spreadTop(tools, all0, st.lastRequest as ParsedRequest | undefined, opts.count ? Math.min(opts.count, COUNT_CAP) : ADVISE_CARDS);
  const a = adv(st);
  const asked = opts.count;
  const keepN = asked ? Math.min(asked, COUNT_CAP) : ADVISE_CARDS;
  const cards = all.slice(0, keepN);
  // A runner-up should give a real choice: when neither is clearly cheaper than the hero, the cheapest fit
  // below the cut takes the last row (its contrast reads "₹N less").
  const sortedBy = (st.lastRequest as ParsedRequest | undefined)?.sortBy;
  if (!asked && cards.length === ADVISE_CARDS && !sortedBy) {
    const h = cards[0]!.bill.grandTotalPaise;
    const cheaper = (c: OptionCard) => c.bill.grandTotalPaise <= h * 0.85;
    // Round 17: the cheaper choice keeps the dish asked for: the same dish form as the hero (a burger for a
    // burger), or, when the hero has no form (a curry), a dish with no other form. Never a burger for a curry.
    const formOf = (c: OptionCard) => {
      const d = mainDish(tools, c);
      return d ? dishForm(d.name) ?? "" : undefined;
    };
    const heroForm = formOf(cards[0]!);
    const relative = (c: OptionCard) => heroForm === undefined || formOf(c) === heroForm;
    const low = all.slice(ADVISE_CARDS).filter((c) => cheaper(c) && relative(c)).sort((a, b) => a.bill.grandTotalPaise - b.bill.grandTotalPaise)[0];
    if (low && !cards.slice(1).some(cheaper)) cards[cards.length - 1] = low;
  }
  // Decision 0008: a dish the customer loved keeps one row when it fits the ask (never the hero).
  const lovedId = lastPlans.get(st)?.lovedOptionId;
  const loved = lovedId ? all.find((c) => c.optionId === lovedId) : undefined;
  if (loved && !cards.includes(loved) && cards.length >= 2 && !asked && !sortedBy) cards[cards.length - 1] = loved;
  const cut = all.filter((c) => !cards.includes(c));
  for (const c of cut) st.options.delete(c.optionId);
  // The screen's order is the answer's order (hero first): "the second one", More's contrast and "which one
  // should I try?" all read it, and the hero may have moved up (trustFirst) or a row been swapped in.
  const kept = st.lastOptionIds.filter((id) => !cut.some((c) => c.optionId === id));
  st.lastOptionIds = [...cards.map((c) => c.optionId), ...kept.filter((id) => !cards.some((c) => c.optionId === id))];
  untrack(tools, cut, cards);
  a.top = topOf(all);
  a.list = true;
  a.heroStreak = 0;
  a.why = undefined;
  a.onePickId = undefined;
  a.count = asked;
  const hero = cards[0]!;
  annotateReasons(tools, cards, hero, a.top);

  let text = reply.text;
  const rest = cards.slice(1);
  const ask = closerFor(tools, rest.length);
  let spokenLead = asked ? "My pick is" : "Try";
  let ackSaid = "";
  let lead20: string | undefined;
  const req20 = st.lastRequest as ParsedRequest | undefined;
  if (asked || LIST_TEXT.test(text) || req20?.sortBy || req20?.maxEtaMin || req20?.etaMissed || req20?.untried || req20?.minBudgetPaise) {
    const lead = keptLead(text);
    const prevText = talk(st).lastText ?? "";
    const turn = talk(st).turns ?? 0;
    const req = st.lastRequest as ParsedRequest | undefined;
    const n = cards.length;
    let head = "";
    let countNoun = "";
    // The same pick as the answer just given: say it is the same, never the same sentences again (0011 R5).
    const again = prevText.includes(nameFrom(tools, hero));
    if (asked && again) head = `Same ${n} as before.`;
    else if (asked) {
      const noun = nounOf(tools, cards, n);
      countNoun = n === 1 ? noun.replace(/s$/, "") : noun;
      if (asked > COUNT_CAP && all.length >= COUNT_CAP) head = `${COUNT_CAP} at a time, say more for the rest.`;
      else if (n < asked) {
        // Round 17: a kitchen asked for by name says how many it has, and nothing comes from elsewhere.
        const only = req?.onlyRestaurantIds;
        const at = only?.length === 1 ? cards[0]!.restaurant.name : undefined;
        head = at ? `${at} has only ${n} ${n === 1 ? noun.replace(/s$/, "") : noun} that ${n === 1 ? "fits" : "fit"} you.` : n === 1 ? `Only 1 ${noun} fits near you.` : `Only ${n} ${noun} fit near you.`;
      }
      else head = `Here ${n === 1 ? "is" : "are"} ${n} ${noun}.`;
    } else if (opts.search && req) {
      // Round 18: a food question is a search; say yes and how many fit (the planner's own pool), then the pick.
      const total = poolCount(ctx, req);
      const phrase = total === 1 ? foodPhrase(req, { plural: false }) : foodPhrase(req);
      if (phrase && total > 0) head = total === 1 ? `Yes, one ${phrase} near you.` : `Yes, ${total} ${phrase} near you.`;
    } else {
      // Round 18: a few words for what the last message changed ("Veg it is.", "Under ₹200, then.").
      const p = tools.customer.tasteProfile;
      const before = opts.dietBefore ?? (p.diet === "veg" ? "veg" : undefined);
      ackSaid = ackFor(opts.before, req, { earlier: a.foods, already: { veg: before === "veg" || p.diet === "veg", jain: !!p.jain, vegan: !!p.vegan } });
      head = ackSaid;
    }
    let pick: string;
    if (again) pick = `${cap(nameFrom(tools, hero))} is still my pick${(() => { const c = clausesOf(tools, hero, turn).find((x) => !prevText.includes(x)); return c ? `, ${c}` : ""; })()}.`;
    else {
      const o = openerWord(tools, asked ? COUNT_OPENERS : OPENERS);
      spokenLead = o === "Top of the list:" ? "My pick is" : o;
      pick = pickLine(tools, hero, o, prevText, turn);
    }
    // Round 19 polish: "what's the cheapest burger?" leads with the cheapest (the list is ranked by total,
    // so the hero is the floor), its ₹ from the card's own quote. Never "Yes, 118 burgers near you."
    if (req?.cheapest && !asked && !again) {
      const what = foodPhrase(req, { plural: false }) ?? "dish";
      head = "";
      pick = `The cheapest ${what} near you is ${nameFrom(tools, hero)}, ${rupees(hero.bill.grandTotalPaise)} all in.`;
      spokenLead = `The cheapest ${what} is`;
    }
    // What every card is ("These are veg, under ₹200") only when the acknowledgement did not just say it.
    let sum = ackSaid ? "" : summaryOf(ctx, cards, reply.text);
    // Round 27: "Same 5 as before." never repeats what every card is when the last answer just said it (0011 R5).
    if (again && sum && prevText.includes(sum)) sum = "";
    // Round 18 review: "Here are 5 veg burgers." rather than "Here are 5 burgers. ... These are veg."
    if (asked && countNoun && head.includes(` ${countNoun}`) && sum) {
      const m = /^(These are|It's) (.+)\.$/.exec(sum);
      const bits = m ? m[2]!.split(", ") : [];
      const diet = bits.find((b) => b === "veg" || b === "vegan" || b === "Jain");
      if (m && diet) {
        head = head.replace(` ${countNoun}`, ` ${diet} ${countNoun}`);
        const left = bits.filter((b) => b !== diet);
        sum = left.length ? `${m[1]} ${left.join(", ")}.` : "";
      }
    }
    // The fee promise once per conversation (decision 0011 R6), as the first list always said it.
    const v = talk(st);
    // Round 28 (fix 9): the standing notes are short and said once per chat.
    // Round 29 (Sahil's chat): the promise is folded into the price, "₹160 (₹219 all in)", never a bare "All in: every
    // fee is included." A line that already says the all-in price ("₹92 all in") needs no second one.
    const priced = /\ball in\b/.test(pick) || /\ball in\b/.test(head);
    const fee = v.feeSaid || priced ? "" : hero.bill.itemTotalPaise && hero.bill.itemTotalPaise < hero.bill.grandTotalPaise ? ` It's ${rupees(hero.bill.itemTotalPaise)} (${rupees(hero.bill.grandTotalPaise)} all in).` : ` It's ${rupees(hero.bill.grandTotalPaise)} all in.`;
    if (fee || priced) v.feeSaid = true;
    // Round 20: a time limit, a floor, a sort or "something new" leads the line with what was asked.
    const l20 = leadFor(ctx, req, cards, { before: opts.before, head, asked, clause: clausesOf(tools, hero, turn).find((c) => !prevText.includes(c)) });
    if (l20) {
      lead20 = l20.spoken;
      text = `${lead}${l20.text}${fee}${leftOutOnce(tools, reply.text)}`.replace(/\s+/g, " ").trim();
    } else text = `${lead}${head ? `${head} ` : ""}${cap(pick)}${sum ? ` ${sum}` : ""}${fee}${leftOutOnce(tools, reply.text)}`.replace(/\s+/g, " ").trim();
    // Asked the same again: say so, never the same sentence twice in a row (decision 0011 R5).
    if (text === talk(st).lastText) text = text.replace(/^(?:Here (?:is|are) \d+ [A-Za-z ]+\.|Only \d+ [a-z ]+ fits? near you\.) /, "Same as before. ").replace(/^(Try|Go for|My pick is|I'd go with) /, "Still: $1 ");
    talk(st).lastOpener = pick;
  }
  const form = req0Form(st.lastRequest as ParsedRequest | undefined);
  if (form) a.foods = [...(a.foods ?? []).filter((f) => f !== form), form];
  let spoken = spokenFor(tools, hero, ask, spokenLead, ackSaid);
  if (lead20) {
    // A sort's spoken line already offers the others; a time or floor line gets the usual closer.
    spoken = /\?$/.test(lead20) ? lead20 : `${lead20} ${ask}`;
    a.lastSpoken = spoken;
  }
  const out: AgentReply = { ...reply, text, options: cards, pick: hero.optionId, runnerUps: rest.map((c) => c.optionId), spoken };
  if (asked) out.count = asked;
  else delete out.count;
  delete out.onePick;
  // Reply actions are chips only now (0013): no "Order this" chip next to an answer; Order is on each card.
  if (out.actions) out.actions = out.actions.filter((x) => x.label !== "Order this" && x.input?.type !== "choose_option");
  if (out.actions && !out.actions.length) delete out.actions;
  return out;
}

function req0Form(r: ParsedRequest | undefined): string | undefined {
  return r?.dishForms?.[0];
}

/**
 * What every card on screen is, said once ("These are for two, under ₹800, medium spice."), recomputed over
 * the cards kept, so it stays true. Nothing when it would only say "for one".
 */
function summaryOf(ctx: PlanContext, cards: OptionCard[], said: string): string {
  const shown = ctx.tools.state.lastRequest as ParsedRequest | undefined;
  const asked = lastAsks.get(ctx.tools.state);
  const req = asked && shown && asked.kind === "order" && foodKey(asked) === foodKey(shown) ? asked : shown;
  if (!req || req.kind !== "order") return "";
  const people = Math.max(lastPlans.get(ctx.tools.state)?.people ?? req.people ?? 1, 1);
  const s = cardSummary(ctx.tools, cards, {
    people,
    // A budget only when the engine's own line said it (a cap we chose, like "broke", is never said as theirs).
    budgetPaise: req.budgetPaise && said.includes(`under ${rupees(req.budgetPaise)}`) ? req.budgetPaise : undefined,
    spice: req.spice,
    veg: req.diet === "veg",
    jain: req.jain,
    vegan: req.vegan,
    light: req.light,
    breakfast: req.meal === "breakfast",
    extra: askExtras(req),
  });
  // The spice span only when it carries news (nothing milder / hotter / nothing X fits): otherwise the hero's
  // reason already says "the heat you asked for", and the span would read as a claim about every card.
  const bits = s.split(", ");
  const i = bits.findIndex((b) => /\bspice\b/.test(b));
  if (i >= 0) {
    const note = /\(nothing/.test(bits[i]!) || /^nothing (?:milder|hotter)$/.test(bits[i + 1] ?? "");
    if (!note) bits.splice(i, 1);
  }
  // Round 21: "light" is never said as a bare word. Round 35 (decision 21): its reason is no longer on the list
  // reply; "Why this?" says what the menu states (light.ts lightLine).
  const li = bits.indexOf("light");
  const why = "";
  if (li >= 0) bits.splice(li, 1);
  // Round 24: "no fried" reads "not fried" ("These are not fried."), never "These are no fried."
  // Round 28: "no cheese" reads "None has cheese." (or "It has no cheese."), never "These are no cheese."
  const noBits = bits.filter((b) => /^no (?!spice\b)[a-z ]+$/.test(b) && b !== "no fried");
  const has = noBits.length ? `${cards.length === 1 ? "It has" : "None has"} ${cards.length === 1 ? orJoin(noBits) : orJoin(noBits.map((b) => b.replace(/^no /, "")))}.` : "";
  const out = bits.filter((b) => !noBits.includes(b)).join(", ").replace(/\bno fried\b/g, "not fried");
  if (!out || out === "for one") return [has, why].filter(Boolean).join(" ");
  if (has) return `${cards.length === 1 ? "It's" : "These are"} ${out.replace(/^for one, /, "")}. ${has}${why ? ` ${why}` : ""}`;
  return `${cards.length === 1 ? "It's" : "These are"} ${out.replace(/^for one, /, "")}.${why ? ` ${why}` : ""}`;
}

/** Cards cut from a list never count as shown in the thread (they come back on "Show more"). */
function untrack(tools: GuardedTools, cut: OptionCard[], kept: OptionCard[]): void {
  if (!cut.length) return;
  const th = getThread(tools);
  if (!th) return;
  const ids = new Set(cut.map((c) => c.optionId));
  th.pages = th.pages.map((p) => p.filter((id) => !ids.has(id)));
  for (const id of ids) th.shown?.delete(id);
}

/** Round 19: the one-pick chip names the real count left ("Show 1 other"); none when nothing is left. */
export function othersChip(ctx: PlanContext): string | undefined {
  const st = ctx.tools.state;
  const pick = onScreen(ctx.tools)[0];
  const n = moreCount(ctx, 2) || Math.min(2, (adv(st).others ?? []).filter((c) => st.options.has(c.optionId) && c.optionId !== pick?.optionId).length);
  return n >= 2 ? "Show 2 others" : n === 1 ? "Show 1 other" : undefined;
}

function onePickChips(ctx: PlanContext): string[] {
  const o = othersChip(ctx);
  return o ? ["Why this?", o] : ["Why this?", "Something else"];
}

/** Chips for an advisor answer: Why this? · Show more (only when there is more) · one refine. */
export function advisorChips(ctx: PlanContext, reply: AgentReply): string[] {
  if (reply.onePick) return onePickChips(ctx);
  const chips = ["Why this?"];
  if (!reply.count && hasMore(ctx)) chips.push("Show more");
  const refine = threadChips(ctx, reply.options ?? []).find((c) => /^(?:Milder|Cheaper)$/.test(c));
  if (refine) chips.push(refine);
  return chips;
}

// ---------------------------------------------------------------------------
// §2 One pick
// ---------------------------------------------------------------------------

function foodWords(r: ParsedRequest): string[] {
  return [...new Set([...(r.dishForms ?? []), ...r.keywords, ...(r.named ?? []), ...(r.exact ?? []).map((e) => e.name)])].filter((k) => k.length > 2);
}

function sameFood(th: Thread, r: ParsedRequest): boolean {
  if (foodKey(th.request) === foodKey(r)) return true;
  const have = new Set(foodWords(th.request));
  const want = foodWords(r);
  return want.length > 0 && want.every((w) => have.has(w));
}

export interface OnePickOpts {
  kind: OnePickKind;
  /** "get me 2 burgers": the pick's bill carries this quantity. */
  qty?: number;
  now: Date;
}

/**
 * Exactly one card with its reasons. A food word different from the thread's starts a new thread; else
 * the thread's hero on screen (its best not-dismissed fit); no thread and no food: the best fit now.
 * Returns undefined when the words should take the old path (e.g. "anything" with nothing on screen).
 */
export function onePickReply(ctx: PlanContext, raw: string, opts: OnePickOpts): AgentReply | undefined {
  const { tools } = ctx;
  const st = tools.state;
  const th = getThread(tools);
  const screen = onScreen(tools);
  // Menu-aware reading (typo fixing, exact dish names), as the rules turn reads it: "burgr" is a burger.
  const parsed = parseRequest(raw, tools.customer.tasteProfile.spiceLevel, ctx.lang ?? languageContext(tools, ctx.clock?.() ?? opts.now));
  // A need said in the same breath ("just give me one, no dairy", "veg only"): the full request path reads it,
  // keeps it for the conversation and re-plans under it. A one pick never answers past a new allergy or diet.
  if (parsed.allergens.length || (parsed.diet && parsed.diet !== "non_veg") || parsed.jain || parsed.vegan || parsed.excludeKeywords?.length) return undefined;
  const food = opts.kind === "pick" ? foodWords(parsed) : [];
  // Anything asked besides "one": a food, a meal ("ek accha dessert batao"), a cuisine, light or a heat.
  const asks = food.length > 0 || !!parsed.meal || !!parsed.cuisines?.length || !!parsed.light || parsed.spice?.source === "said";
  if (opts.kind === "screen" && !screen.length) return undefined;
  if (th?.asking && opts.kind !== "pick") return undefined;
  let card: OptionCard | undefined;
  let lead = "";
  let filtered: string | undefined;
  let top: TopEntry[] | undefined;
  if (opts.kind === "pick" && asks && (!th || !sameFood(th, parsed))) {
    const req: ParsedRequest = { ...parsed, kind: "order", people: undefined, anything: undefined, clarify: undefined };
    const r = replyForRequest(ctx, req);
    if (!r.options?.length) return r;
    const ranked = trustFirst(tools, r.options, req, r.text);
    card = ranked[0]!;
    top = topOf(ranked);
    for (const o of ranked.slice(1)) st.options.delete(o.optionId);
    lead = keptLead(r.text);
    filtered = r.filtered;
    if (filtered) lead = `${lead}`;
  } else if (screen.length && th && opts.kind !== "surprise") {
    card = screen[0]!;
    top = adv(st).top;
    adv(st).others = screen.slice(1);
  } else if (th && !asks && opts.kind !== "surprise") {
    const req: ParsedRequest = { ...th.request, cheaper: false, different: false };
    const r = replyForRequest(ctx, req);
    if (!r.options?.length) return r;
    const ranked = trustFirst(tools, r.options, req, r.text);
    card = ranked[0]!;
    top = topOf(ranked);
    for (const o of ranked.slice(1)) st.options.delete(o.optionId);
  } else {
    const slot = slotOf(ist(opts.now).hour);
    const req: ParsedRequest = { kind: "order", keywords: [], allergens: [], ...(slot ? { meal: slot } : {}) };
    const r = replyForRequest(ctx, req);
    if (!r.options?.length) return r;
    let ranked = trustFirst(tools, r.options, req, r.text);
    // "Surprise me" is never the usual or a card already on screen, when anything else fits.
    if (opts.kind === "surprise") {
      const fresh = ranked.filter((c) => !c.isUsual && !screen.some((x) => x.optionId === c.optionId || (x.restaurant.id === c.restaurant.id && x.headline === c.headline)));
      if (fresh.length) ranked = [...fresh, ...ranked.filter((c) => !fresh.includes(c))];
    }
    card = ranked[0]!;
    top = topOf(ranked);
    for (const o of ranked.slice(1)) st.options.delete(o.optionId);
    filtered = r.filtered;
  }
  if (opts.qty && opts.qty > 1 && !card.group) card = scaled(ctx, card, opts.qty) ?? card;
  const a = adv(st);
  if (card !== screen[0]) a.others = undefined;
  a.top = top ?? topOf([card]);
  a.list = true;
  a.why = undefined;
  a.count = undefined;
  a.heroStreak = 0;
  st.lastOptionIds = [card.optionId];
  annotateReasons(tools, [card], undefined, a.top);
  // One pick is a recommendation with its because (0006 #8): two reasons in one sentence, never the same
  // sentence as the turn before (0011 R5), so a pick taken from the list on screen adds something new.
  const why = becauseOf(tools, card, talk(st).lastText ?? "");
  const qty = opts.qty && opts.qty > 1 ? `${opts.qty} of ` : "";
  const again = a.onePickId === card.optionId || (talk(st).lastText ?? "").startsWith(stop(`The ${dishOf(tools, card)} from ${card.restaurant.name}`));
  const name = card.isUsual ? `${again ? "Still your" : "Your"} usual from ${card.restaurant.name}` : `${qty ? cap(qty) : again ? "Still the " : "The "}${qty ? "the " : ""}${dishOf(tools, card)} from ${card.restaurant.name}`;
  const text = `${lead}${stop(name)}${why ? ` ${stop(why)}` : ""}${filtered ? leftOutOnce(tools, ` ${filtered}`) : ""}`.replace(/\s+/g, " ").trim();
  a.onePickId = card.optionId;
  return {
    text,
    options: [card],
    pick: card.optionId,
    runnerUps: [],
    onePick: true,
    spoken: spokenFor(tools, card, "Want to know why, or see 2 others?", "I'd get"),
    suggestions: onePickChips(ctx),
    ...(filtered ? { filtered } : {}),
  };
}

/** The pick with every line times N, freshly quoted (the bill opens on this quote). */
function scaled(ctx: PlanContext, card: OptionCard, n: number): OptionCard | undefined {
  const { tools } = ctx;
  const q = tools.state.quotes.get(card.quoteId);
  if (!q) return undefined;
  try {
    const lines = q.lines.map((l) => ({ dishId: l.dishId, qty: Math.min(20, l.qty * n) }));
    for (const l of lines) {
      const d = tools.dish(l.dishId);
      if (!d) return undefined;
      tools.allowDish(d);
    }
    const nq = tools.quote(tools.buildCart(q.restaurantId, lines).id);
    const c = tools.hydrateOption(nq.id, headlineFor({ lines: nq.lines }, 1), card.whyThis);
    annotateTrust(tools, [c], { people: n });
    tools.state.options.delete(card.optionId);
    return c;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// "Why this?" and "Show 2 others"
// ---------------------------------------------------------------------------

const WHY_ENDS = ["That's all I've got on it.", "That's everything I know about it.", "Nothing more to add on that one."];

/**
 * Round 18 (0007 #7): why, about this dish and this place, from trust data only: 2-3 of its strongest true
 * markers (orders this week and rank in the kitchen, dish rating and count, the kitchen's rating and on-time
 * rate, a review of this dish, the customer's own taste). Asked again: the markers not said yet; when none are
 * left, a short end line that never repeats. The card keeps up to 5 reasons with full evidence.
 */
export function whyThisReply(ctx: PlanContext, card: OptionCard): AgentReply {
  const { tools } = ctx;
  const a = adv(tools.state);
  const screen = onScreen(tools);
  const chips = screen.length <= 1 ? [othersChip(ctx) ?? "Something else"] : hasMore(ctx) ? ["Show more"] : ["Something else"];
  const prior = a.why?.optionId === card.optionId ? a.why : undefined;
  const isHero = screen[0]?.optionId === card.optionId;
  const five = reasonsFor(tools, card, { top: a.top ?? [], hero: isHero ? undefined : screen[0], max: 5 });
  card.reasons = five;
  const d = mainOf(tools, card);
  const turn = talk(tools.state).turns ?? 0;
  const said = d ? composeWhy(markersFor(tools, d, card, turn + (prior ? 1 : 0)), new Set(prior?.used ?? []), turn) : undefined;
  const dish = dishOf(tools, card);
  if (!said || (prior && !said.used.some((k) => !["fast", "value"].includes(k)))) {
    const last = talk(tools.state).lastText ?? "";
    const ends = prior?.ends ?? 0;
    const end = [...WHY_ENDS.slice(ends % WHY_ENDS.length), ...WHY_ENDS].find((x) => !last.startsWith(x)) ?? WHY_ENDS[0]!;
    a.why = { optionId: card.optionId, used: prior?.used ?? [], ends: ends + 1 };
    return { text: end, highlight: card.optionId, suggestions: chips };
  }
  a.why = { optionId: card.optionId, used: [...(prior?.used ?? []), ...said.used] };
  const lowStart = (x: string) => (/^(?:It|People|One)\b/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x);
  // Only the kitchen's numbers (the dish has none strong enough): say so, never pass them off as the dish's.
  const dishSaid = said.used.some((k) => ["orders", "rating", "review"].includes(k));
  const lead = prior ? vary(["Also, ", "One more thing: ", "Beyond that, "], (prior.used?.length ?? 0) + turn) : dishSaid ? "" : "For this one it's mostly the kitchen: ";
  const body = lead ? `${lead}${lead.endsWith(": ") ? said.text : lowStart(said.text)}` : said.text;
  // Round 35: a light wish gets its reason here, from what the menu states, once per card.
  const lightWhy = !prior && lastAsks.get(tools.state)?.light && d ? lightLine(d) : "";
  const text0 = isHero || prior ? body : `The ${dish}? ${body}`;
  // Three sentences at most with the closer: the light reason takes the place of the second marker sentence.
  const firstOf = (x: string) => x.split(/(?<=[.?])\s+(?=[A-Z0-9"])/)[0] ?? x;
  const text = lightWhy ? `${firstOf(text0)} ${lightWhy}` : text0;
  const first = said.text.split(/(?<=[.?])\s+(?=[A-Z0-9"])/)[0] ?? said.text;
  const spokenBody = lowStart(first).replace(/\.(?!\d)/g, "").replace(/[“”"]/g, "").replace(/\?$/, "").replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees");
  return {
    text,
    options: [card],
    replaces: card.optionId,
    highlight: card.optionId,
    pick: isHero ? card.optionId : undefined,
    spoken: `The ${dish}: ${spokenBody}.`,
    suggestions: chips,
  };
}

/**
 * "Why are you recommending me the X?" naming a dish that is not on screen: about that dish if the menu has
 * it (no card: it was not recommended), an honest "can't find it" otherwise. A dish the customer can't eat is
 * never praised: the reply says why it isn't for them.
 */
export function whyNamedReply(ctx: PlanContext, name: string): AgentReply {
  const { tools } = ctx;
  const seen = ((tools.state.lastCards ?? []) as OptionCard[]).find((c) => namesDish(name, mainOf(tools, c)?.name ?? c.headline));
  const hit = seen ? undefined : tools.lookupDish(name, { openNow: false, limit: 10 }).find((h) => namesDish(name, h.dish.name));
  const d = seen ? mainOf(tools, seen) : hit?.dish;
  const chips = onScreen(tools).length ? ["Why this?", "Show more"] : ["Something else"];
  if (!d) return { text: `I can't find ${/^(?:a|an|the)\b/.test(name) ? name : `a ${name}`} on the menus near you, so I can't say why.`, suggestions: chips };
  if (hit?.conflict || !isSafe(d, tools.customer, tools.state)) {
    return { text: `I wouldn't pick the ${d.name} for you: ${hit?.conflict ?? "it doesn't fit what you can eat"}`.replace(/([^.])$/, "$1."), suggestions: chips };
  }
  const turn = talk(tools.state).turns ?? 0;
  const said = composeWhy(markersFor(tools, d, seen, turn), new Set(), turn);
  const R = tools.restaurantName(d.restaurantId);
  return { text: said ? `The ${d.name} from ${R}? ${said.text}` : `The ${d.name} from ${R} has no ratings or order numbers yet, so I can't vouch for it.`, suggestions: chips };
}

/** "Show 2 others": the next 2 unseen fits under the card on screen (a page, added to seen). */
export function showTwoReply(ctx: PlanContext): AgentReply | undefined {
  const th = getThread(ctx.tools);
  if (!th) return undefined;
  const r = moreReply(ctx, th, 2, false);
  if (r.options?.length) return r;
  // Nothing new left near you: put back the pick with the 2 it was chosen from (all still quoted), and say so.
  const st = ctx.tools.state;
  const a = adv(st);
  const pick = onScreen(ctx.tools)[0];
  const others = (a.others ?? []).filter((c) => st.options.has(c.optionId) && c.optionId !== pick?.optionId).slice(0, 2);
  if (!pick || !others.length) return r;
  const cards = [pick, ...others];
  a.others = undefined;
  st.lastOptionIds = cards.map((c) => c.optionId);
  annotateReasons(ctx.tools, cards, pick, a.top ?? topOf(cards));
  const text = `Nothing new near you, so here ${others.length === 1 ? "is the other one" : "are the other two"} from before.`;
  return { text, options: cards, pick: pick.optionId, runnerUps: others.map((c) => c.optionId), suggestions: ["Why this?", "Cheaper", "Start fresh"] };
}

// ---------------------------------------------------------------------------
// §5 / §6 Greeting and cold start
// ---------------------------------------------------------------------------

/** A bare greeting: with a thread, back to it; without one, the cold-start question. */
export function greetingReply(ctx: PlanContext, now: Date): AgentReply {
  // Round 20 (0009 #2): with a thread, a short "I'm here" and the thread's chips; with none, the warm mood question.
  const g = greetLine(ctx);
  if (g) return g;
  return moodAsk(ctx, now);
}

interface Mood {
  label: string;
  text: string;
}

const MOODS: Record<string, Mood> = {
  light: { label: "Something light", text: "something light" },
  comfort: { label: "Comfort food", text: "comfort food" },
  spicy: { label: "Spicy", text: "something spicy" },
  quick: { label: "Quick, under 25 min", text: "something quick" },
  treat: { label: "A treat", text: "something sweet" },
};

const SLOT_MOODS: Record<string, string[]> = {
  breakfast: ["light", "quick", "comfort", "treat"],
  lunch: ["comfort", "light", "spicy", "quick", "treat"],
  snack: ["light", "treat", "spicy", "quick"],
  dinner: ["comfort", "light", "spicy", "quick", "treat"],
  late: ["comfort", "light", "quick", "treat"],
};

/** True when the words can't fit this customer (an allergen or a meat word for a veg diet). */
function ruledOut(tools: GuardedTools, text: string): boolean {
  const t = ` ${text.toLowerCase()} `;
  const banned = new Set([...tools.customer.tasteProfile.allergens, ...tools.state.extraAllergens]);
  for (const [re, as] of ALLERGEN_WORDS) if (re.test(t) && as.some((x) => banned.has(x))) return true;
  const diet = tools.state.dietOverride ?? tools.customer.tasteProfile.diet;
  if (diet !== "non_veg" && NONVEG_WORDS.some((w) => w !== "egg" && new RegExp(`\\b${w}`).test(t))) return true;
  return false;
}

/** §6: "What are you in the mood for?" with 4–6 options the customer can actually have now. No cards. */
export function moodAsk(ctx: PlanContext, now: Date): AgentReply {
  const { tools } = ctx;
  const st = tools.state;
  const opts: Mood[] = [];
  const usual = tools.getUsuals()[0];
  if (usual) {
    try {
      const q = tools.quote(tools.buildCart(usual.restaurantId, usual.lines.map((l) => ({ dishId: l.dishId, qty: l.qty }))).id);
      opts.push({ label: `The usual · ${rupees(q.bill.grandTotalPaise)}`, text: "the usual" });
    } catch {
      // closed or sold out: no usual chip
    }
  }
  const slot = slotOf(ist(now).hour) ?? "late";
  const keys = (SLOT_MOODS[slot] ?? SLOT_MOODS.dinner!).filter((k) => k !== "spicy" || tools.customer.tasteProfile.spiceLevel >= 2);
  const fits = (m: Mood): boolean => {
    if (ruledOut(tools, m.text)) return false;
    const req = parseRequest(m.text, tools.customer.tasteProfile.spiceLevel);
    if (req.kind !== "order") return false;
    return planCandidates(ctx, req).candidates.length > 0;
  };
  // 4–6 options in all: up to 5 before "Surprise me" (the usual counts as one).
  const room = 5;
  for (const k of keys) {
    if (opts.length >= room) break;
    const m = MOODS[k]!;
    if (k === "quick") {
      const plan = planCandidates(ctx, { kind: "order", keywords: [], allergens: [], fastest: true });
      const c0 = plan.candidates[0];
      if (!c0) continue;
      const card = quoteCandidate(tools, plan, c0);
      if (card) st.options.delete(card.optionId);
      opts.push(card && card.eta.maxMinutes <= 25 ? m : { label: "Something quick", text: m.text });
      continue;
    }
    if (fits(m)) opts.push(m);
  }
  // Their most ordered dish form ("Biryani"), when it is not already there and still fits.
  if (opts.length < room) {
    const forms = new Map<string, number>();
    for (const o of tools.customer.orderHistory) for (const l of o.lines) {
      const d = tools.dish(l.dishId);
      const f = d ? dishForm(d.name) : undefined;
      if (f) forms.set(f, (forms.get(f) ?? 0) + 1);
    }
    const fav = [...forms.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
    if (fav && fits({ label: cap(fav), text: fav })) opts.push({ label: cap(fav), text: fav });
  }
  const list = [...opts.slice(0, 5), { label: "Surprise me", text: "surprise me" }];
  st.lastOptionIds = [];
  return { text: MOOD_QUESTION, ask: { question: MOOD_QUESTION, options: list }, spoken: `${MOOD_QUESTION} Say a dish, or something like light or spicy.` };
}

/** Cold-start words with nothing asked yet: "show me the food", "I'm hungry", "what should I eat". */
const COLD = /^(?:show me (?:the |some )?food|show (?:me )?(?:something|what you have)|food|food please|i m hungry|im hungry|i am hungry|hungry|so hungry|feed me|what should i eat|what to eat|kuch khana hai|let s eat|lets eat|i want food|i want to eat|i want to order|i want to order food|order food|i d like to order|i d like some food|get me food)$/;
export function isColdStart(raw: string): boolean {
  return COLD.test(clean(raw));
}

// ---------------------------------------------------------------------------
// "Not this" on the hero
// ---------------------------------------------------------------------------

export const WHAT_WAS_OFF = {
  question: "What was off?",
  options: [
    { label: "Too pricey", text: "cheaper" },
    { label: "Too heavy", text: "something lighter" },
    { label: "Wrong cuisine", text: "different cuisine" },
    { label: "Too slow", text: "faster" },
  ],
};

/**
 * After the hero's Not this (dismiss.ts already swapped a fresh card into its slot): runner-up 1 becomes
 * the pick with its own fresh reasons, the fresh card fills the last row (still 3), `replaces` set.
 * Two in a row: one question that re-ranks.
 */
export function heroSwap(ctx: PlanContext, reply: AgentReply, dismissedId: string): AgentReply {
  const { tools } = ctx;
  const st = tools.state;
  const a = adv(st);
  const fresh = reply.options?.[0];
  const ids = st.lastOptionIds.filter((id) => id !== fresh?.optionId);
  const order = fresh ? [...ids, fresh.optionId] : ids;
  const byId = new Map(((st.lastCards ?? []) as OptionCard[]).map((c) => [c.optionId, c] as const));
  if (fresh) byId.set(fresh.optionId, fresh);
  const cards = order.map((id) => byId.get(id)).filter((c): c is OptionCard => !!c && st.options.has(c.optionId));
  if (!cards.length) return reply;
  st.lastOptionIds = cards.map((c) => c.optionId);
  st.lastCards = cards;
  talk(st).page = cards.map((c) => c.optionId);
  const hero = cards[0]!;
  if (fresh) a.top = [...(a.top ?? []).filter((t) => t.optionId !== dismissedId), ...topOf([fresh])];
  annotateReasons(tools, cards, hero, a.top ?? topOf(cards));
  a.heroStreak = (a.heroStreak ?? 0) + 1;
  a.swap = { dismissed: dismissedId, fresh: fresh?.optionId };
  a.why = undefined;
  const name = hero.isUsual ? "your usual" : `the ${dishOf(tools, hero)}`;
  const tail = fresh ? "" : " That's everything else that fits.";
  // Round 18: the new pick with one reason, varied ("Then try the X, rated 4.6 by 900 people.").
  const turn = talk(st).turns ?? 0;
  const clause = clausesOf(tools, hero, turn).find((c) => !(talk(st).lastText ?? "").includes(c));
  const out: AgentReply = {
    ...reply,
    text: `${vary(["Then try", "Then go for", "In that case, try"], turn)} ${name}${clause ? `, ${clause}` : ""}.${tail}`,
    // Wire shape (0007 + 0013): options[0] is the fresh card (never one already on screen), then the promoted
    // cards with their new reasons; the display order is pick, then runnerUps.
    options: fresh ? [cards.find((c) => c.optionId === fresh.optionId)!, ...cards.filter((c) => c.optionId !== fresh.optionId)] : cards,
    pick: hero.optionId,
    runnerUps: cards.slice(1).map((c) => c.optionId),
    spoken: spokenFor(tools, hero, cards.length > 1 ? "Others are below." : "Want the details?", "Then try"),
  };
  // Two in a row: one question (0013). 0007's reason actions stay on the wire (they re-rank without teaching
  // the profile, and round 11 holds them); the advisor UI shows the ask's chips in their place.
  if (a.heroStreak >= 2) out.ask = WHAT_WAS_OFF;
  return out;
}

/** Undo of a hero swap: the old hero back on top, the fresh card gone. */
export function heroUndo(ctx: PlanContext, reply: AgentReply, optionId: string): AgentReply {
  const { tools } = ctx;
  const st = tools.state;
  const a = adv(st);
  if (a.swap?.dismissed !== optionId) return reply;
  a.swap = undefined;
  const byId = new Map(((st.lastCards ?? []) as OptionCard[]).map((c) => [c.optionId, c] as const));
  for (const o of reply.options ?? []) byId.set(o.optionId, o);
  const order = [optionId, ...st.lastOptionIds.filter((id) => id !== optionId)];
  const cards = order.map((id) => byId.get(id)).filter((c): c is OptionCard => !!c && st.options.has(c.optionId));
  if (!cards.length) return reply;
  st.lastOptionIds = cards.map((c) => c.optionId);
  st.lastCards = cards;
  talk(st).page = cards.map((c) => c.optionId);
  a.heroStreak = Math.max(0, (a.heroStreak ?? 1) - 1);
  annotateReasons(tools, cards, cards[0], a.top ?? topOf(cards));
  return { ...reply, options: cards, pick: cards[0]!.optionId, runnerUps: cards.slice(1).map((c) => c.optionId) };
}

/** Reasons only (group cards keep their own flow: 0013 leaves every other new field unset). */
export function reasonsOnly(ctx: PlanContext, cards: OptionCard[]): void {
  if (!cards.length) return;
  const top = topOf(cards);
  adv(ctx.tools.state).top = top;
  annotateReasons(ctx.tools, cards, cards[0], top);
}

/** Reasons on a "more" batch (each against the hero on screen) and on group cards. */
export function reasonsOnBatch(ctx: PlanContext, reply: AgentReply): void {
  const { tools } = ctx;
  const cards = reply.options ?? [];
  if (!cards.length) return;
  const st = tools.state;
  const a = adv(st);
  const heroId = st.lastOptionIds[0];
  const hero = heroId ? liveCard(tools, heroId) ?? cards.find((c) => c.optionId === heroId) : undefined;
  a.top = [...(a.top ?? []), ...topOf(cards.filter((c) => !(a.top ?? []).some((t) => t.optionId === c.optionId)))];
  for (const c of cards) if (!c.reasons?.length) c.reasons = reasonsFor(tools, c, { top: a.top, hero: hero && hero.optionId !== c.optionId ? hero : undefined });
}
