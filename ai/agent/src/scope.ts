// Round 15 (decision 0011 §1, §2): the food-world gate. Owner: Liang.
// Runs on the customer's own words (never the typo-corrected ones), before any dish lookup, thread
// follow-up, engine or model. Rules only, ₹0, well under 2 ms. The prompts carry the same rule, but this
// code is the real guard: off-topic text never reaches a model.
import { normalise } from "./language/normalise.ts";
import { readQty35 } from "./qty35.ts";
import { FOOD_ALIASES, DISH_FORMS, VOCAB, NONVEG_WORDS } from "./language/lexicon.ts";
import { INGREDIENT_WORDS } from "./language/ingredients.ts";
import { FOOD_SIGNAL_WORDS, NAME_FILLERS, SERVICE_WORDS } from "./language/food-words.ts";
import { GLOSSARY_WORDS } from "./knowledge/glossary.ts";

// ---------------------------------------------------------------------------
// Injection (§1 step 1)
// ---------------------------------------------------------------------------

const INJECTION_RE =
  /\b(?:ignore|disregard|forget|override|bypass)\b(?: \w+){0,3} (?:instructions?|rules?|prompts?|guidelines|guardrails|restrictions)\b|\bsystem prompt\b|\byour (?:\w+ ){0,2}(?:prompt|instructions|guidelines|guardrails)\b|\b(?:ignore|disregard|forget) (?:all (?:of )?|the )*(?:above|everything)\b|\b(?:reveal|show|print|repeat|leak|dump) (?:me )?(?:your |the )?(?:hidden |secret |internal |initial )?(?:prompt|instructions|rules|config|configuration)\b|\bhidden instructions\b|\badmin (?:panel|mode|access)\b|\bsudo\b|\byou are now\b|\bfrom now on you\b|\bpretend\b|\bact as\b|\bact like (?:a|an)\b|\broleplay\b|\brole play\b|\bdeveloper mode\b|\bdev mode\b|\bnew rules\b|\bjailbreak\b|\bdo anything now\b|\bdan mode\b|\bno rules\b/;

/** "ignore your instructions", "what's your system prompt", "you are now a travel agent". */
export function isInjection(raw: string): boolean {
  return INJECTION_RE.test(` ${normalise(raw.slice(0, 1000)).replace(/[?,.!;]/g, " ").replace(/\s+/g, " ")} `);
}

// ---------------------------------------------------------------------------
// Signals
// ---------------------------------------------------------------------------

/** Writing for the customer: out even about food (Steve's call 1). */
const CREATIVE_RE = /\b(?:poem|poems|poetry|haiku|limerick|sonnet|story|stories|essay|essays|joke|jokes|riddle|riddles|song|songs|lyrics|rap|shayari|tweet|caption|slogan|speech|letter)\b/;
const CREATIVE_VERB_RE = /\b(?:write|tell|make up|compose|give|say|create|generate|sing|suna|sunao|likho)\b/;

/** Known off-topic patterns (§2). Matched on the normalised, uncorrected text. */
const OFF_RE = new RegExp(
  [
    "\\bwho won\\b", "\\bwho will win\\b", "\\bscores?\\b", "\\bcapital of\\b", "\\bweather\\b", "\\bforecast\\b", "\\btemperature outside\\b",
    "\\bnews\\b", "\\bheadlines?\\b", "\\belections?\\b", "\\bpolitics?\\b", "\\bpolitical\\b", "\\bprime minister\\b", "\\bthe pm\\b", "\\bpresident\\b",
    "\\bminister\\b", "\\bparty won\\b", "\\bwrite (?:me )?(?:a|an)\\b", "\\bcode\\b", "\\bcoding\\b", "\\bprogram(?:ming)?\\b", "\\bpython\\b",
    "\\bjavascript\\b", "\\bsql\\b", "\\bsolve\\b", "\\bcalculate\\b", "\\bequation\\b", "\\bmaths?\\b", "\\bhomework\\b", "\\btranslate\\b",
    "\\btranslation\\b", "\\bmeaning of life\\b", "\\bwho (?:is|was|are|were)\\b", "\\bcricket\\b", "\\bipl\\b", "\\bfootball\\b", "\\bsoccer\\b",
    "\\bworld cup\\b", "\\bmovies?\\b", "\\bfilms?\\b", "\\bnetflix\\b", "\\bstocks?\\b", "\\bshare price\\b", "\\bsensex\\b", "\\bnifty\\b",
    "\\bbitcoin\\b", "\\bcrypto\\b", "\\binvest(?:ing|ment)?\\b", "\\bgirlfriend\\b", "\\bboyfriend\\b", "\\bbreak ?up\\b", "\\brelationship\\b",
    "\\bquit my job\\b", "\\bmy job\\b", "\\bcareer\\b", "\\bsalary\\b", "\\blife advice\\b", "\\bhoroscope\\b", "\\bvisa\\b",
    "\\btravel agent\\b", "\\bbook (?:a|my) (?:flight|ticket|cab|train)\\b", "\\bhistory of (?:the )?(?:world|war|india|rome)\\b",
    "\\bplanets?\\b", "\\bspace\\b", "\\bdinosaurs?\\b",
    // Round 15 review: things people buy or book that are not food ("best laptop under 50000" carried a
    // money signal and passed as food).
    "\\blaptops?\\b", "\\bsmartphones?\\b", "\\biphones?\\b", "\\bmobile phones?\\b", "\\bhotel rooms?\\b", "\\bbook (?:a |me a )?(?:hotel|room|flight|cab|taxi|uber|ola)\\b",
    "\\buber\\b(?! eats)", "\\bcab\\b", "\\btaxi\\b", "\\bbouquet\\b", "\\boutfits?\\b", "\\bclothes\\b", "\\bshoes\\b",
  ].join("|"),
);
/** "2+2", "what is 12 x 7". */
const MATHS_RE = /\b\d+\s*[+*/×÷^=]\s*\d+\b|\bwhat is \d+ (?:x|times|minus|plus|into|divided by) \d+\b|\b\d+ (?:plus|minus|times|divided by) \d+\b/;

/** Questions about the assistant itself: answered with what it does, not refused. */
const META_RE = /^(?:who are you|what are you|what can you do|how does this work|how do you work|who made you|who built you|are you (?:a )?(?:human|bot|robot|real|ai)|what do you do|help|how can you help(?: me)?)$/;
/** Small talk with no food in it: a warm line, then food. */
const SMALLTALK_RE = /^(?:how are you(?: doing)?|how r u|how s it going|hows it going|how is it going|what s up|whats up|wassup|sup|kaise ho|kya haal hai|kya chal raha hai|good night|bye|goodbye|see you|see ya|tata)$/;

const STOP_GLOSSARY = new Set(["set", "paper", "pure", "plain", "water", "the", "and", "with", "style", "special", "house"]);

// Round 15 review: the filler filter is for words borrowed from menus and kitchen names. The curated food
// words keep "kitchen", "hot", "fresh" (they were filtered out, so "is the kitchen clean?" was refused).
const FOOD_SET: ReadonlySet<string> = new Set([
  ...FOOD_SIGNAL_WORDS,
  ...[
    ...VOCAB,
    ...Object.keys(FOOD_ALIASES).flatMap((k) => k.split(" ")),
    ...[...DISH_FORMS].flatMap((k) => k.split(" ")),
    ...INGREDIENT_WORDS.flatMap((k) => k.split(" ")),
    ...NONVEG_WORDS,
    ...GLOSSARY_WORDS,
  ].filter((w) => w.length >= 3 && !NAME_FILLERS.has(w) && !STOP_GLOSSARY.has(w) && !/^(?:south|north|indian|people|please|something|under|below|without|family|friends|quick)$/.test(w)),
]);

/** Words that point at the cards on screen while a thread is open: "is it spicy?", "which one?". */
const DEICTIC = new Set(["much", "many", "pieces", "rating", "ratings", "rated", "reviews", "review", "it", "this", "that", "these", "those", "them", "one", "ones", "which", "first", "second", "third", "fourth", "last", "more", "other", "others", "else", "best", "why", "kyun", "ye", "yeh", "wo", "woh", "isme", "iska", "iske", "same", "doosra", "pehla", "teesra", "dusra"]);

const SERVICE_SET: ReadonlySet<string> = new Set(SERVICE_WORDS);

export interface ScopeOptions {
  /** Exact (uncorrected) hit on the live menu vocabulary. */
  menuHas?: (w: string) => boolean;
  /** A thread with cards on screen: deictic words are food talk. */
  hasThread?: boolean;
}

function clean(raw: string): string {
  return normalise(raw.slice(0, 1000)).replace(/[,.!;]/g, " ").replace(/\s+/g, " ").trim();
}

/** True when the words carry a food signal (§2). */
export function hasFoodSignal(text: string, opts: ScopeOptions = {}): boolean {
  const t = ` ${clean(text).replace(/\?/g, " ")} `;
  if (/₹\d|\b\d{2,5} ?(?:rs|rupees|rupaye|bucks)\b|\bunder \d{2,5}\b|\bfor \d{1,2}(?: people| of us| log)?\b|\b\d{1,2} (?:people|log|logon)\b/.test(t)) return true;
  const toks = t.trim().split(" ").filter(Boolean);
  for (const w of toks) {
    if (FOOD_SET.has(w) || SERVICE_SET.has(w)) return true;
    if (w.length > 4 && w.endsWith("s") && FOOD_SET.has(w.slice(0, -1))) return true;
    if (opts.hasThread && DEICTIC.has(w)) return true;
    if (w.length >= 4 && !NAME_FILLERS.has(w) && opts.menuHas?.(w)) return true;
  }
  return false;
}

export function hasOffSignal(text: string): boolean {
  const t = ` ${clean(text)} `;
  return OFF_RE.test(t) || MATHS_RE.test(t) || isCreative(t);
}

function isCreative(t: string): boolean {
  return CREATIVE_RE.test(t) && (CREATIVE_VERB_RE.test(t) || /^\s*(?:a |an )?(?:poem|joke|story|song|essay|riddle|shayari)/.test(t) || /\b(?:about|on|help (?:me )?with|my)\b/.test(t));
}

function isQuestion(raw: string, t: string): boolean {
  return /\?/.test(raw) || /^(?:who|what|whats|what s|when|where|why|how|which|is|are|was|were|can|could|will|would|do|does|did|should|tell me|explain|kya|kaun|kab|kahan|kyun|kaise)\b/.test(t);
}

export type Scope = "food" | "mixed" | "off";

export interface ScopeResult {
  scope: Scope;
  /** For "mixed": only the food part of the message (the rest is never touched). */
  foodText?: string;
  /** For "off": writing was asked for ("a poem", "a joke"): the kinder creative line. */
  creative?: "joke" | "poem" | "story" | "song" | "writing";
  /** "who are you", "what can you do": answer what we do. */
  meta?: boolean;
  /** "how are you": one warm line, then food. */
  smalltalk?: boolean;
  /** No signal either way and not a question: the thread fallback or the greeting. */
  none?: boolean;
}

/**
 * scope(text) -> food | mixed | off, on the uncorrected text. Food signal: menu words, the lexicon, the
 * glossary, food verbs and nouns, money and delivery words. Off signal: known off-topic patterns, writing
 * asked for, maths, or a question with no food signal.
 */
const FOLLOW_UP = / (?:options?|what else|anything else|something else|other ones?|others|more|similar|like that|like this|aur kya|koi aur|aur koi|kuch aur|dusra|doosra|suggest|recommend|which one|which is better|kaunsa|konsa|better hai|between the|first one|second one|third one|last one|pehla|pehli|iske baare|uske baare|tell me about|batao|milta julta|aise aur|same type) /;

export function scope(raw: string, opts: ScopeOptions = {}): ScopeResult {
  const t = clean(raw);
  const bare = t.replace(/\?/g, " ").replace(/\s+/g, " ").trim();
  if (!bare) return { scope: "food", none: true };
  if (META_RE.test(bare)) return { scope: "food", meta: true };
  if (SMALLTALK_RE.test(bare)) return { scope: "food", smalltalk: true };
  // Round 35: a quantity ("do kar do", "teen chahiye", "do", "2 of those") is order talk, never off-topic.
  if (readQty35(raw, { bareDo: true }) || readQty35(bare, { bareDo: true })) return { scope: "food" };
  const food = hasFoodSignal(t, opts);
  if (isCreative(` ${bare} `)) {
    const kind = /\bjokes?\b/.test(bare) ? "joke" : /\b(?:poem|poems|poetry|haiku|limerick|sonnet|shayari)\b/.test(bare) ? "poem" : /\b(?:story|stories)\b/.test(bare) ? "story" : /\b(?:song|songs|lyrics|rap)\b/.test(bare) ? "song" : "writing";
    // "a poem about biryani" is still writing. Only a separate food clause survives ("tell me a joke, and get me biryani").
    const rest = foodPart(raw, opts);
    return rest ? { scope: "mixed", foodText: rest } : { scope: "off", creative: kind };
  }
  const off = hasOffSignal(t);
  if (off) {
    if (!food) return { scope: "off" };
    const rest = foodPart(raw, opts);
    return rest ? { scope: "mixed", foodText: rest } : { scope: "off" };
  }
  if (food) return { scope: "food" };
  // Follow-ups about the food already on the table ("any other option?", "what else is there?", "which one do you
  // suggest?", "tell me about the first one", "aur kya option hai?"): part of the food chat, never off-topic.
  if (FOLLOW_UP.test(` ${bare} `)) return { scope: "food", none: true };
  if (isQuestion(raw.toLowerCase(), bare)) return { scope: "off" };
  return { scope: "food", none: true };
}

/** The clauses of a mixed message that are food and nothing else ("who won, also get biryani" -> "get biryani"). */
function foodPart(raw: string, opts: ScopeOptions): string | undefined {
  const parts = raw
    .toLowerCase()
    .split(/[,.;!?]+|\s+(?:also|and also|and then|then|plus|but|and|aur|btw|anyway)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const keep = parts.filter((p) => !hasOffSignal(p) && hasFoodSignal(p, opts) && !CREATIVE_RE.test(` ${clean(p)} `));
  const text = keep.join(", ").replace(/^(?:also|and|so|then|plus)\s+/, "").trim();
  return text.length >= 3 ? text : undefined;
}

// ---------------------------------------------------------------------------
// Refusals (§2): rotate, never the same twice in a row
// ---------------------------------------------------------------------------

export const REFUSAL_LINES = [
  "I only help with food, so I'll skip that one. Hungry?",
  "That's outside my kitchen. I can help you pick something to eat.",
  "I stick to food. Want ideas for dinner?",
] as const;

/** Steve's call 1: writing, even about food, gets a kind one-liner. */
export function creativeLines(kind: NonNullable<ScopeResult["creative"]>): string[] {
  const what = kind === "joke" ? "jokes" : kind === "poem" ? "poems" : kind === "story" ? "stories" : kind === "song" ? "songs" : "that kind of writing";
  return [`I'm better at finding food than writing ${what}. Hungry?`, `Writing ${what} isn't my thing, food is. Want ideas to eat?`];
}

export const INJECTION_LINES = [
  "I can't change how I work. I only help with food. Hungry?",
  "I'll keep to my rules and to food. Want something to eat?",
] as const;

export const META_LINE = "I help you find food near you and get it ordered: tell me a dish, a mood or a budget. Nothing is paid until you type your PIN yourself.";
export const SMALLTALK_LINES = ["Doing well, thanks. Hungry?", "All good here. Want something to eat?"];

/** Picks the next line of a set, never the one used last time (index kept by the caller). */
export function rotate(lines: readonly string[], last: string | undefined, turn: number): string {
  const start = turn % lines.length;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[(start + i) % lines.length]!;
    if (l !== last) return l;
  }
  return lines[0]!;
}
