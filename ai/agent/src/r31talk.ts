// Round 31 (Sahil's voice spec, docs/design/0031-voice-agent-spec.md; decision 0028). Owner: Liang (B: how it talks).
// In code, ₹0, every mode. Two hooks, both called from index.ts:
//   pre31   before routing: the situations of spec §5 (thinking, part heard, sold out, menu lacks a detail, allergy
//           about a named dish, ordering for someone else, upset, not ordering, in a hurry), the vague ask (0028 #4:
//           "Something light, or properly filling?" then "Rice, or something with bread?" then one pick), a new
//           question after two rejections (§4), the yes to "Want to hear more?", and the mid-chat food rule (a
//           "something which is not made of flour or rice" with a dish on screen is a new search under the hard
//           filter, never an answer about the dish on screen).
//   post31  last, after the closing question: one to three short sentences and one question at most (§6), a
//           closing question never the same twice in a row (§6, §9), the customer's name twice a chat at most,
//           and Hinglish closers in a Hinglish chat (§6).
// Money words, the confirm sentence and the pay step are Liang A's (r31 price); nothing here changes them.
import { exploreShut } from "./r33.ts";
import type { AgentReply, Allergen, Dish, OptionCard } from "@newworld/orders/types";
import type { ConversationState } from "./guard.ts";
import { ALLERGEN_WORD, SPICE_WORD } from "./answer.ts";
import { parseAsk } from "./ask.ts";
import { clean20, words20 } from "./ask20.ts";
import { spokenOf } from "./common23.ts";
import { mainOf, namesDish } from "./convo.ts";
import { base30, basePicks, readBase, type BaseNote } from "./r30base.ts";
import { parseRequest, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { isAffirm, s24 } from "./state.ts";
import { currentCard, refusesCurrent } from "./voice.ts";
import { word } from "./r32words.ts";

// ---------------------------------------------------------------------------
// State (plain JSON, saved with the conversation)
// ---------------------------------------------------------------------------

export interface S31 {
  /** The closing question said last, and on which turn. */
  close?: { line: string; turn: number };
  /** Rotation position for closing questions. */
  closeIx?: number;
  /** Times the customer's first name was said in this chat. */
  names?: number;
  /** Rejections of the pick in a row, and the turn of the last one. */
  rejections?: { n: number; turn: number };
  /** "What do you feel like: hot, cold, crunchy or cheesy?" was asked on this turn. */
  feelTurn?: number;
  /** The vague-ask questions: which step was asked, on which turn, and the answers so far. */
  vague?: { step: 1 | 2; turn: number; light?: boolean; veg?: boolean; meal?: string; cheap?: boolean };
  /** Reply language: Hinglish once the customer writes it; back to English when they do. */
  lang?: "en" | "hi";
  /** In a hurry: the turn it was said (fewer turns from then on). */
  hurry?: number;
  /** Ordering for someone else: who, and whether their address and phone were given. */
  recipient?: { who: string; asked: number; got?: boolean; meal?: string; name?: string };
  /** "I can only deliver to your saved address for now. Shall I still order?" asked: the turn, and the food said. */
  onlyHome?: { turn: number; food?: string };
  /** The recipient form goes with this turn's reply (needs: "recipient"). */
  formTurn?: number;
  /** Upset: the turn we apologised (once). */
  sorry?: number;
  /** The pick of the last reply, and its turn (the order moment: the same pick again). */
  lastPick?: { optionId: string; turn: number };
  /** The pick the last "Want to hear more?" was about. */
  more?: { optionId: string; turn: number };
}

export function s31(state: ConversationState): S31 {
  const s = state as ConversationState & { s31?: S31 };
  s.s31 ??= {};
  return s.s31;
}

/** Liang A's confirm sentence reads this: the order goes to someone else, so never the customer's saved address. */
export function deliverTo(state: ConversationState): "someone_else" | undefined {
  return (state as ConversationState & { deliverTo?: "someone_else" }).deliverTo;
}

const turnOf = (state: ConversationState) => s24(state).turn ?? 0;

// ---------------------------------------------------------------------------
// Language
// ---------------------------------------------------------------------------

/** Hindi words in Latin script that English never uses ("do", "to", "me" are left out: they are English too). */
const HI = /\b(?:hai|hain|kuch|kuchh|khana|khaana|khane|chahiye|chaiye|accha|achha|acha|bhai|bhaiya|yaar|kya|kyaa|nahi|nahin|haan|karo|kardo|kar|dena|dedo|dikhao|mangwa\w*|mangao|lunga|lungi|lenge|bhook|bhukh|lagi|wala|wali|wale|theek|thik|bilkul|aur|mujhe|mera|mere|meri|abhi|jaldi|halka|halki|bhar|chawal|roti|sabzi|batao|bataiye|chalega|chalo|kaisa|kaise|kitna|kitne|zyada|thoda|thodi|bahut|lekin|par|sa|si|se|ke|ka|ki|mein|hum|aap|tum|ji|ghar|bhej\w*|soch\w*|ruko|rukiye|minute|baad|rehne|chhodo)\b/g;
const HI_STRONG = /\b(?:hai|kuch|kuchh|khana|chahiye|accha|achha|nahi|nahin|haan|karo|kardo|dikhao|mangwa\w*|bhook|bhukh|bilkul|mujhe|abhi|jaldi|halka|batao|chalega|kaisa|theek|thik|bhaiya|yaar|chawal|rehne|chhodo|ruko|soch\w*)\b/;

/** "hi" when the message is Hinglish (two Hindi words, one of them a clear one), "en" for a plain English line, undefined when unsure. */
export function langOf(raw: string): "en" | "hi" | undefined {
  const t = words20(raw);
  const n = (t.match(HI) ?? []).length;
  if (n >= 2 && HI_STRONG.test(t)) return "hi";
  if (n === 1 && HI_STRONG.test(t) && t.split(" ").length <= 3) return "hi";
  // Part 4 (rule 3): Hinglish in, Hinglish out. A line built on Hindi grammar words ("aaj burger ka mann hai",
  // "400 se kam mein", "doosre wale se badal do", "2 logon ke liye") is Hinglish even without a "strong" word,
  // when it carries no plain English words.
  const ws = t.split(" ").filter(Boolean);
  const hiN = ws.filter((w) => HI_GRAMMAR.has(w)).length + n;
  const enN = ws.filter((w) => EN_PLAIN.has(w)).length;
  if (ws.length >= 2 && hiN >= 2 && enN === 0) return "hi";
  if (ws.length >= 3 && hiN >= 1 && enN === 0) return "hi";
  if (hiN >= 3 && hiN > enN) return "hi";
  if (n === 0 && hiN === 0 && ws.length >= 3) return "en";
  return undefined;
}
const HI_GRAMMAR = new Set("shukriya dhanyavaad bas karo kijiye main hoon hun hu hai ka ki ke se mein tak wala wale wali mann aaj logon log liye de do lo dijiye dikhaiye bhejo badal badlo dono kaunsa konsa kaun kam zyada upar neeche andar ek teen chaar paanch jaisa jaisi aur bhi wahi yahi woh wo yeh ye mera meri mujhe humko hum aap aapka iske uske baare sath saath bina pehla pehle pehli doosra doosre dusra dusre rupaye rupay rupees mil jayega sakta sakte lagega hoga milega batao bataiye dikhao".split(" "));
const EN_PLAIN = new Set("the a an is are was it its this that i im you your me my we our want please show get can could would some more with without for of and or not no only under over just like give make there here what which how about shall should will okay thanks".split(" "));

function hinglish(state: ConversationState): boolean {
  return s31(state).lang === "hi";
}

// ---------------------------------------------------------------------------
// Reading the situations (pure)
// ---------------------------------------------------------------------------

/** "let me think", "hmm", "ek minute", "one sec", "sochke batata hoon": the customer needs a moment. */
export function isThinking(raw: string): boolean {
  const t0 = clean20(raw).replace(/\b(?:please|pls|yaar|ji|na|zara|thoda|bhai)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!t0) return /\b(?:hmm+|um+|uh+)\b/i.test(raw) && !/[a-z]{3,}/i.test(raw.replace(/\b(?:hmm+|um+|uh+|so|ok|okay)\b/gi, ""));
  // Parts said together ("ruko, sochne do", "ek minute sochta hoon"): every part is a pause.
  const PAUSE = /^(?:ok|okay|so|accha|achha|haan|wait|hmm+)?\s*(?:let me think(?: about it| for a (?:sec|second|minute|bit))?|let me see|let me decide|thinking|i m thinking|still thinking|i need (?:a )?(?:minute|moment|sec|second)|(?:ek|1|one) (?:minute|min|second|sec|moment|pal)(?: ruko| ruk jao| dena| do)?|give me (?:a |one )?(?:sec|second|minute|min|moment|bit)|just a (?:sec|second|minute|moment)|hold on|wait|wait a (?:sec|second|minute|moment|bit)|ruko|rukiye|ruk jao|ruko zara|thoda ruko|soch\w*(?: (?:do|lu|lun|loon|leta hoon|leti hoon|raha hoon|rahi hoon|ke|kar|na padega|batata hoon|batati hoon|batata hu|batati hu|bataunga|bataungi|ke batata hoon|ke batati hoon|ke bataunga|hoon|hu|ne do))*|let me get back to you|i ll (?:tell|let) you|batata hoon|bataunga)$/;
  const parts = t0.split(/\s*(?:,|\band\b|\bthen\b)\s*/).map((x) => x.trim()).filter(Boolean);
  if (parts.length && parts.every((p) => PAUSE.test(p))) return true;
  // "ek minute sochta hoon", "ruko sochne do": a pause word, then a thinking word, nothing about food.
  return /^(?:(?:ek|one|1) (?:minute|min|sec|second)|ruko|wait|hold on)\s+soch\w*(?:\s+(?:do|hoon|hu|lu|lun|ne do|ke batata hoon|ke bataunga|raha hoon))*$/.test(t0) || /^soch\w*\s+(?:ke|kar)\s+(?:batata|batati|bataunga|bataungi|bolta|bolti)(?:\s+(?:hoon|hu))?$/.test(t0);
}

/** "maybe later", "I'll skip for now", "not ordering now, thanks", "abhi order nahi karna", "rehne do, baad mein": no order now. */
export function isNotNow(raw: string): boolean {
  const t0 = clean20(raw).replace(/\b(?:actually|ok|okay|thanks|thank you|thanku|thx|ty|yaar|ji|bhai|so|achha|accha)\b/g, " ").replace(/\s+/g, " ").trim();
  const ITEM = "(?:no|nah|nope|nahi|nahin)?\\s*(?:cancel(?: it| karo| kar do| kardo| the order)?|bye|bye bye|ok bye|goodbye|that s all|thats all|that s it|bas itna(?: hi)?|bas karo|maybe later|later|maybe another time|another time|not now|not today|i shouldn ?t|i should not|i shouldnt|i better not|i d better not|better not|(?:i ll|ill|i will) (?:order|eat|come back|check) later|(?:i ll|ill|i will) pass|(?:i ll|ill|i will|i ll just|i will just) skip(?: it| this| ordering)?|skip(?: it)?|i m (?:good|fine|ok|okay)|i m not hungry(?: anymore)?|not hungry(?: anymore)?|nothing|never ?mind|forget it|baad mein|baad me|abhi nahi|abhi nahin|rehne do|rehne dijiye|chhodo|chodo|phir kabhi|maybe some other time|(?:i ll|ill|i will) think about it later|(?:i m |i am )?not (?:ordering|going to order|gonna order|buying)(?: anything)?|(?:i m |i am )?just (?:browsing|looking|checking)|(?:abhi )?(?:order )?nahi (?:karna|karunga|karungi|chahiye|lena)(?: hai)?|kuch nahi chahiye|nahi chahiye|mujhe nahi chahiye|(?:i )?(?:don t|do not|dont) want to order(?: anything)?|i (?:don t|do not|dont) want anything|no order|bas)(?:\\s+(?:for now|right now|now|today|abhi|abhi ke liye|aaj))?";
  const LEAVE = new RegExp(`^${ITEM}(?:\\s+${ITEM})*$`);
  const parts = raw.split(/[,;.!]+/).map((x) => clean20(x).replace(/\b(?:actually|ok|okay|thanks|thank you|thanku|thx|ty|yaar|ji|bhai|so|achha|accha)\b/g, " ").replace(/\s+/g, " ").trim()).filter((x) => x && x !== "do");
  // "shukriya, bas", "thanks, bye", "thank you, that's all": thanks with nothing after it but a stop.
  if (/\b(?:thanks|thank you|thanku|thx|shukriya|dhanyavaad|dhanyawad)\b/.test(clean20(raw)) && /^(?:(?:ok|okay|so|achha|accha|ji|bhai|yaar)\s+)*(?:thanks|thank you|thanku|thx|shukriya|dhanyavaad|dhanyawad)(?:\s+(?:ji|bhai|yaar|so much|a lot))?(?:\s+(?:bas|bye|bye bye|that s all|thats all|that s it|bas itna|bas itna hi|for now|abhi ke liye))+$/.test(clean20(raw).replace(/[?.!,]/g, " ").replace(/\s+/g, " ").trim())) return true;
  if (!t0) return false;
  // A bare "no" or "now" beside a real leave line ("no thanks, maybe later", "not ordering now, now") goes with it.
  const BARE = /^(?:no|nah|nope|nahi|nothing|bas|skip(?: it)?|now|for now|abhi|today|aaj)$/;
  const real = parts.filter((p) => !BARE.test(p));
  return real.length > 0 && real.every((p) => LEAVE.test(p.replace(/\b(\w+)(?: \1\b)+/g, "$1")));
}

const PEOPLE = "dad|father|papa|pappa|mom|mother|mum|mummy|mama|maa|amma|wife|husband|friend|brother|sister|bro|sis|bhai|didi|grandma|grandpa|granny|dadi|nani|dada|nana|boss|colleague|son|daughter|parents|in laws|uncle|aunty|aunt|neighbour|neighbor|girlfriend|boyfriend|roommate|flatmate";
const WHO_RE = new RegExp(`\\b(?:to|for)\\s+(?:my\\s+|our\\s+)?(${PEOPLE})\\b|\\b(?:mere|meri|hamare)\\s+(${PEOPLE})\\s+(?:ke|ko)\\b`);

/** "send lunch to my dad", "order biryani for my mom at her place", "mere papa ke liye": who it is for, or undefined. */
export function someoneElse(raw: string): string | undefined {
  const t = words20(raw);
  if (/\b(?:for me|myself|for us|with my|and my|like my|my (?:dad|mom|wife|husband|friend)s? (?:likes|loves|said|wants me))\b/.test(t) && !/\b(?:send|deliver)\b/.test(t)) return undefined;
  const m = WHO_RE.exec(t);
  if (!m) return /\b(?:for someone else|to someone else|gift (?:it|a meal) to)\b/.test(t) ? "them" : undefined;
  // "dinner for my dad and me", "pizza for me and my friends": a group, not a delivery elsewhere.
  if (/\b(?:and me|me and|with me|for us|we)\b/.test(t)) return undefined;
  // Ordering words, or a place that is theirs: a delivery to another person.
  if (!/\b(?:send|sending|deliver|delivered|delivery|order|get|gift|surprise|bhej\w*|mangwa\w*|ke liye|ko)\b/.test(t)) return undefined;
  return (m[1] ?? m[2])!.replace(/^(?:papa|pappa)$/, "dad").replace(/^(?:mummy|maa|amma|mama|mum)$/, "mom");
}

/** "last time my food came cold", "my order was late", "the food was terrible": a complaint about a past order. */
export function upset(raw: string): "cold" | "late" | "bad" | undefined {
  const t = words20(raw);
  // Round 35: "kuch thanda mangwao", "thanda peena hai" ask for a cold drink; only a past order that came cold complains.
  if (/\b(?:kuch|koi) thand[aie]\b|\bthand[aie] (?:peena|pina|drink|chahiye|mangwa\w*|dikhao|de do)\b|\bsomething cold to drink\b/.test(t) && !/\b(?:tha|thi|the|aaya|aayi|aya|ayi|came|was|were|last time|pichli baar|kal)\b/.test(t)) return undefined;
  if (!/\b(?:last time|last order|yesterday|my order|my food|the food|it came|came|arrived|was|were|got|thanda|kharab|always)\b/.test(t)) return undefined;
  if (/\b(?:came|arrived|was|were|got|is|always)\s+(?:stone\s+)?(?:cold|freezing|lukewarm|soggy)\b|\bcold food\b|\bthanda\b/.test(t)) return "cold";
  if (/\b(?:came|arrived|was|were)\s+(?:very |so |really )?late\b|\btook (?:forever|ages|too long|so long)\b|\bnever (?:came|arrived)\b|\bdidn ?t (?:come|arrive)\b/.test(t)) return "late";
  if (/\b(?:was|were|tasted|came)\s+(?:terrible|awful|bad|stale|wrong|spoiled|spoilt|disgusting|horrible|missing)\b|\bwrong order\b|\bmissing items?\b|\bkharab\b|\bfood poisoning\b/.test(t)) return "bad";
  return undefined;
}

/** "in 20 minutes", "I have a meeting", "quick", "jaldi": in a hurry. */
export function inHurry(raw: string): boolean {
  const t = words20(raw);
  return /\b(?:in a hurry|hurry|asap|quickly|quick one|meeting|rushing|running late|no time|short on time|jaldi|jaldi se|fast please|within \d+ ?(?:min|mins|minutes)|in \d+ ?(?:min|mins|minutes)|next \d+ ?(?:min|mins|minutes))\b/.test(t);
}

/** "I want the... under two hundred four plus": the food was lost, the limits were heard. */
export function partOfSpeech(raw: string): boolean {
  const t = raw.toLowerCase();
  return /\b(?:the|a|an|some|that|uh|um|umm|er)\s*(?:\.\.\.|…|--|—)/.test(t) || /^(?:i want|i d like|get me|give me|order)\s+(?:the|a|an|that)\s*(?:\.\.\.|…|,|-)/.test(t) || /\b(?:i want|i d like|get me|order) the(?:\s+um+|\s+uh+)\b/.test(t);
}

/** Calories and the rest of nutrition: never on a menu here. */
const NUTRITION = /\b(?:calories?|calorie count|kcal|cals|nutrition(?:al)?(?: info| value| facts)?|macros?|carbs?|carbohydrates?|sugar content|sodium|how much (?:protein|fat|sugar)|grams? of (?:protein|fat|sugar)|fat content)\b/;

/** "what else is in it", "anything else in it", "what all goes in it": more than the menu lists. */
const WHAT_ELSE = /\b(?:what else (?:is|goes|comes) (?:in|with) (?:it|this|that)|what else does (?:it|this|that) (?:have|contain|come with)|anything else in (?:it|this|that)|what all (?:is|goes) in (?:it|this|that)|what (?:other )?ingredients|full ingredients|ingredient list|aur kya (?:hai|dala) (?:isme|is me|usme))\b/;

/** "something which is not made of flour or rice", "I want something not having wheat", "suggest me something without rice". */
const SOMETHING_ASK = /\b(?:something|anything|some dish|some food|kuch|options?)\b|\bsuggest\b|\brecommend\b|\bi want\b|\bi need\b|\bgive me\b|\bshow me\b/;

/** A rejection of the pick on screen: "no", "not that either", "something else", "I don't like it". */
export function rejects(raw: string): boolean {
  const t = words20(raw).replace(/\bdon t\b/g, "dont");
  if (refusesCurrent(raw, true)) return true;
  return /^(?:no+|nah|nope|nahi|nahin)?\s*(?:not (?:that|this|it)(?: one)?(?: either)?|not (?:that|this) either|neither|none of (?:these|them|those)|something else|anything else|another one|kuch aur|aur dikhao|dont like (?:it|that|this|them|these)|i dont like (?:it|that|this|them|these)|not feeling it|not really|meh|nah)(?: please| pls| either| yaar| bhai)?$/.test(t);
}

/** The answer to "hot, cold, crunchy or cheesy?", as a search the engine knows. */
export function feelSearch(raw: string): string | undefined {
  const t = words20(raw);
  if (/\bcheesy|cheese\b/.test(t)) return "cheese burst pizza";
  if (/\bcrunchy|crispy|crisp|kurkura\b/.test(t)) return "crunchy";
  if (/\bcold|chilled|thanda|cool\b/.test(t)) return "ice cream";
  if (/\b(?:hot|warm|garam)\b/.test(t)) return "comfort food";
  return undefined;
}

/** The vague start: nothing known yet ("I'm hungry but I don't know what to eat", "kuch accha sa khana hai"). */
export function vagueStart(raw: string): boolean {
  let t = words20(raw);
  if (t.split(" ").length > 16) return false;
  // Round 32 (live bug 3): "zyada mehenga nahi", "not too expensive", "sasta sa" are a soft limit, still vague.
  const t0 = t;
  t = t.replace(/\b(?:(?:zyada|jyada|bahut|too|very|that) )?(?:mehenga|mehnga|mahanga|expensive|costly|pricey)(?: (?:nahi|nahin|na ho|mat|not))?\b|\b(?:not|nothing) (?:too |very |that )?(?:expensive|costly|pricey)\b|\bsasta(?: sa)?\b|\b(?:bhai|yaar|bro|boss|ji)\b/g, " ").replace(/\s+/g, " ").trim();
  if (t !== t0 && !t) return false;
  const vague = /\b(?:hungry|bhook|bhukh|starving|don ?t know what to (?:eat|order|have|get)|dont know what to (?:eat|order|have|get)|no idea what to (?:eat|order)|can ?t decide|cant decide|what should i (?:eat|order|have|get)|kuch (?:accha|achha|acha|badhiya|tasty|mast)(?: sa| si)? (?:khana|khilao|batao|chahiye|order)|kuch khana (?:hai|chahiye)|kya (?:khau|khaun|khaye|khayen|order karu|order karun)|suggest (?:me )?something|surprise me with something|feed me)\b/.test(t);
  if (!vague) return false;
  // A meal named keeps round 30's kinds of food; a mood, a limit or a food word is specific enough for picks.
  if (/\b(?:breakfast|lunch|dinner|brunch|snack|snacks|nashta|nasta|supper|dessert|else|other|another|same|usual|again|light\w*|halka|quick|fast|comfort|sweet|spic\w*|mild|healthy|filling|cheap\w*|under|below|budget|rated|veg|vegan|jain|non veg|nonveg|protein|without|except|no|not|nahi)\b|\d/.test(t.replace(/\b(?:don ?t|dont|do not|no idea|can ?t|cant)\b/g, " "))) return false;
  const r = parseRequest(t, "medium" as never);
  return !(r.keywords.length || r.dishForms?.length || r.kindAsk || r.named?.length || r.exact?.length || r.people || r.budgetPaise);
}

/** Answers to the either-or questions. */
export function lightOrFilling(raw: string): boolean | undefined {
  const t = words20(raw);
  if (/\b(?:light|lighter|halka|halki|small|not (?:too )?heavy|something small)\b/.test(t)) return true;
  if (/\b(?:filling|heavy|properly|proper|full|pet bhar|bhar ke|big|hearty|very hungry|starving|bhook lagi)\b/.test(t)) return false;
  return undefined;
}
export function riceOrBread(raw: string): "rice" | "bread" | "any" | undefined {
  const t = words20(raw);
  const rice = /\b(?:rice|chawal|chaawal|biryani|pulao|khichdi)\b/.test(t);
  const bread = /\b(?:bread|roti|rotis|naan|paratha|parotta|chapati|kulcha|bun|burger|sandwich|wrap|roll)\b/.test(t);
  if (rice && !bread) return "rice";
  if (bread && !rice) return "bread";
  if (/\b(?:either|any|anything|both|whatever|you (?:choose|pick|decide)|kuch bhi|koi bhi|dono|doesn ?t matter|no preference)\b/.test(t)) return "any";
  return undefined;
}
export function vegOrNot(raw: string): boolean | undefined {
  const t = words20(raw);
  if (/\b(?:non veg|nonveg|non vegetarian|chicken|mutton|meat|egg|fish)\b/.test(t)) return false;
  if (/\b(?:veg|vegetarian|shakahari)\b/.test(t)) return true;
  return undefined;
}

// ---------------------------------------------------------------------------
// Before routing
// ---------------------------------------------------------------------------

export interface Pre31 {
  /** The reply, made here. */
  reply?: AgentReply;
  /** Or the words the normal path should read instead ("something filling with rice"). */
  rewrite?: string;
  /** Dish ids turned down in words this turn (index.ts keeps them out for the chat). */
  turnedDown?: string[];
  /** The screen stays as it was (no new cards). */
  keep?: boolean;
  /** Round 33: this card, straight to the confirm sentence (a dish shown in this chat, named or pointed at). */
  order?: OptionCard;
}

export interface Pre31Opts {
  /** The ask before this message was read (a dish name like "Vegan Thai Curry" must not become an ask). */
  askBefore?: ReturnType<typeof s24>["ask"];
  /** Round 30's note on bases said no to this turn. */
  baseNote?: BaseNote;
  /** A bill is open. */
  billOpen: boolean;
  /** Only a phone number was sent (masked). */
  phoneOnly: boolean;
  focusId?: string;
  now: Date;
}

const cap = (x: string) => (x ? `${x[0]!.toUpperCase()}${x.slice(1)}` : x);
const shortName = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, "");
const the = (n: string) => (/^(?:the|a|an)\s/i.test(n) ? n : `the ${n}`);

function pickCard(ctx: PlanContext, focusId?: string): OptionCard | undefined {
  const st = s24(ctx.tools.state);
  const turn = turnOf(ctx.tools.state);
  const cards = (ctx.tools.state.lastCards ?? []) as OptionCard[];
  const live = (id?: string) => (id && ctx.tools.state.options.has(id) && ctx.tools.state.lastOptionIds.includes(id) ? cards.find((c) => c.optionId === id) : undefined);
  return live(focusId) ?? (st.pick && st.pick.turn >= turn - 1 ? live(st.pick.optionId) : undefined) ?? currentCard(ctx.tools, focusId);
}

function say(ctx: PlanContext, en: string, hi?: string, extra: Partial<AgentReply> = {}): AgentReply {
  const text = hinglish(ctx.tools.state) && hi ? hi : en;
  return { text, spoken: spokenOf(text), ...extra };
}

/** The meal for this hour (IST), in words. */
function mealNow(now: Date): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(now)) % 24;
  return h >= 5 && h < 11 ? "breakfast" : h >= 11 && h < 16 ? "lunch" : h >= 16 && h < 19 ? "a snack" : "dinner";
}

export function pre31(ctx: PlanContext, said: string, o: Pre31Opts): Pre31 | undefined {
  const { tools } = ctx;
  const state = tools.state;
  const s = s31(state);
  const turn = turnOf(state);
  const t = words20(said);
  // Part 4: the language is the customer's own words this turn (index.ts keeps them before any rewrite).
  const lang = langOf((s31(state) as { said34?: string }).said34 ?? said);
  if (lang) s.lang = lang;
  if (inHurry(said)) s.hurry = turn;
  // Rejections in a row: any other turn resets the count.
  const pick = pickCard(ctx, o.focusId);
  const rejected = !!pick && rejects(said) && !o.billOpen;
  const before = s.rejections && s.rejections.turn === turn - 1 ? s.rejections.n : 0;
  s.rejections = rejected ? { n: before + 1, turn } : undefined;
  // The web's recipient form was filled: "I've added Asha's address and phone." (the details stay on the phone).
  const added = recipientAdded(said);
  if (added) {
    // Delivery elsewhere is cut this round: the saved address only.
    return { reply: say(ctx, "I can only deliver to your saved address for now.", "Abhi main sirf aapke saved address pe hi deliver kar sakta hoon.", { suggestions: ["Something light", "Biryani", "Thali"] }) };
  }
  if (o.billOpen || o.phoneOnly) return undefined;

  // The yes to "Want to hear more?": the dish, in a person's words, not the bill.
  if (s.more && s.more.turn === turn - 1 && isAffirm(said) && !/\b(?:order|book|buy|get|place|confirm|mangwa\w*|bhej\w*|send|pay)\b/.test(t)) {
    const card = ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === s.more!.optionId);
    const d = card ? mainOf(tools, card) : undefined;
    if (card && d && state.options.has(card.optionId)) {
      s.more = undefined;
      const r = describe(ctx, d);
      const q = hinglish(state) ? "Mangwa doon?" : "Shall I get it?";
      return { reply: { ...r, text: `${r.text} ${q}`, spoken: spokenOf(`${r.text} ${q}`), highlight: card.optionId, suggestions: ["Order this", "Something else"] }, keep: true };
    }
  }

  // Thinking: "Take your time." and wait. Nothing new on screen; the pick stays.
  if (isThinking(said)) {
    return { reply: say(ctx, "Take your time.", "Aaram se, koi jaldi nahi.", { wait: true, ...(pick ? { highlight: pick.optionId } : {}), suggestions: [] }), keep: true };
  }

  // Not ordering: let them go warmly, no last offer.
  if (isNotNow(said)) {
    s.vague = undefined;
    const open = pick ? closesAt(ctx, pick) : undefined;
    const en = `No problem at all.${open ? ` ${open}` : " I'm here whenever you're hungry."}`;
    return { reply: say(ctx, en, "Koi baat nahi. Jab mann ho, bata dena.", { suggestions: [] }), keep: true };
  }

  // Upset: one apology, then what to sort first. Never a refund promise.
  const up = upset(said);
  if (up && !parseRequest(said, tools.customer.tasteProfile.spiceLevel).keywords.length) {
    s.sorry = turn;
    const meal = mealNow(o.now).replace(/^a /, "");
    const first = up === "cold" ? `I'm sorry, that's a rotten way to have ${meal}.` : up === "late" ? "I'm sorry, waiting that long is no fun." : "I'm sorry, that's not how it should be.";
    const ask = up === "cold" ? "Shall we report that first, or get you something hot now?" : "Shall we report that first, or get you something to eat now?";
    const r = say(ctx, `${first} ${ask}`, `Maaf kijiye, aisa nahi hona chahiye tha. Pehle complaint karein, ya abhi kuch garam mangwa doon?`, { suggestions: ["Report it", up === "cold" ? "Something hot" : "Something now"] });
    // Spoken stays under the 18-word cap: the same two parts, shorter.
    if (!hinglish(state)) r.spoken = `I'm sorry, that's rotten. Report it first, or ${up === "cold" ? "something hot" : "something to eat"} now?`;
    return { reply: r };
  }
  if (s.sorry !== undefined && s.sorry === turn - 1) {
    if (/\b(?:report|complain\w*|complaint|refund|support)\b/.test(t)) {
      // Never a refund promise: we can't file it from here, so say where it goes, and offer the next step.
      return { reply: say(ctx, "I can't file a report from this chat, so please raise it with support from your past orders. Shall I find you something hot meanwhile?", "Yahan se complaint file nahi ho sakti, past orders se support ko bata dijiye. Tab tak kuch garam dhoondhun?", { suggestions: ["Something hot"] }) };
    }
    if (/\b(?:hot|something|food|now|eat|garam|haan|yes)\b/.test(t) && !parseRequest(said, tools.customer.tasteProfile.spiceLevel).keywords.length) return { rewrite: "comfort food" };
  }

  // Ordering for someone else: cut this round (Steve, integration). Said honestly; the order goes on to the saved
  // address only after a yes. Nothing confirms "to their address" and the recipient form never opens.
  if (s.onlyHome && s.onlyHome.turn === turn - 1) {
    const prev = s.onlyHome;
    s.onlyHome = undefined;
    if (isAffirm(said)) {
      if (prev.food) return { rewrite: prev.food };
      return { reply: say(ctx, "Great. What would you like?", "Badhiya. Kya mangwayein?", { suggestions: ["Something light", "Biryani", "Thali"] }) };
    }
  }
  const who = someoneElse(said);
  if (who) {
    const st0 = state as ConversationState & { deliverTo?: unknown; recipientName?: string };
    st0.deliverTo = undefined;
    st0.recipientName = undefined;
    s.recipient = undefined;
    s.formTurn = undefined;
    const req = parseRequest(said, tools.customer.tasteProfile.spiceLevel);
    const a = parseAsk(said, {}).ask;
    const hasFood = !!(req.keywords.length || req.dishForms?.length || a.dish?.length || req.diet || req.budgetPaise || req.light || req.spice);
    const food = hasFood ? said.replace(/\b(?:send|deliver|order|get|bhej\w*|mangwa\w*)?\s*(?:it\s+)?(?:for|to)\s+(?:my|our)\s+[a-z]+(?:'s)?(?:\s+(?:place|house|home|address|ghar))?/gi, " ").replace(/\b(?:mere|meri|mera)\s+[a-z]+\s+(?:ke liye|ko)\b/gi, " ").replace(/\s{2,}/g, " ").trim() : undefined;
    s.onlyHome = { turn, ...(food ? { food } : {}) };
    const addr = tools.customer.address;
    const where = addr?.label ? `${/^(?:home|office|work)$/i.test(addr.label) ? `your ${addr.label.toLowerCase()}` : addr.label}${addr.area ? ` in ${addr.area}` : ""}` : "your saved address";
    return { reply: say(ctx, `I can only deliver to your saved address for now. Shall I still order, to ${where}?`, `Abhi main sirf aapke saved address pe hi deliver kar sakta hoon. Phir bhi wahin mangwa doon?`, { suggestions: ["Yes", "No"] }) };
  }

  // In a hurry with nothing else said: fewer turns ("Quick one, then. Veg or non-veg?").
  if (s.hurry === turn && !/\b(?:kuch bhi|anything|whatever|koi bhi)\b/.test(t) && !/\d|\b(?:minutes?|mins?|ghante|ghanta|hour|hours)\b/.test(t) && !parseRequest(said, tools.customer.tasteProfile.spiceLevel).keywords.length && !s24(state).ask?.dish?.length) {
    const vegKnown = s24(state).ask?.diet || tools.customer.tasteProfile.diet === "veg" || state.dietOverride;
    if (!vegKnown) {
      s.vague = { step: 2, turn, light: undefined };
      return { reply: say(ctx, "Quick one, then. Veg or non-veg?", "Jaldi wala, theek hai. Veg ya non-veg?", { ask: { question: "Veg or non-veg?", options: [{ label: "Veg", text: "veg" }, { label: "Non-veg", text: "non-veg" }] }, suggestions: ["Veg", "Non-veg"] }) };
    }
  }

  // Part of the line lost: keep what was heard, ask only for the food.
  if (partOfSpeech(said)) {
    const a = s24(state).ask ?? {};
    const r = parseRequest(said, tools.customer.tasteProfile.spiceLevel);
    if (!r.keywords.length && !r.dishForms?.length && !a.dish?.length) {
      const heard = [a.maxTotalPaise ? `under ${Math.round(a.maxTotalPaise / 100)}` : "", a.minRating ? `rated ${a.minRating} or more` : "", a.diet === "veg" ? "veg" : "", a.maxMinutes ? `within ${a.maxMinutes} minutes` : ""].filter(Boolean);
      const en = heard.length ? `${cap(heard.join(", "))}, got it. Which dish was that?` : "I missed the dish. Which one was it?";
      return { reply: say(ctx, en, heard.length ? `${cap(heard.join(", "))}, theek hai. Kaunsi dish thi?` : "Dish ka naam sunai nahi diya. Kaunsi thi?", { suggestions: [] }) };
    }
  }

  // The mid-chat food rule: "something which is not made of flour or rice" is a new search under the hard filter.
  const base = readBase(said);
  if (base.not.length && SOMETHING_ASK.test(t) && state.notMadeFrom?.length) {
    const named = parseAsk(said, {}).ask.dish?.length || parseRequest(said, tools.customer.tasteProfile.spiceLevel).dishForms?.length;
    if (!named) {
      const r = baseSearch(ctx, said, o.baseNote);
      if (r) return { reply: r };
    }
  }

  // Menu lacks the detail: say so, never guess, never "I can't find" a dish in this chat.
  if (NUTRITION.test(t) && (/\?|^(?:how|what|does|is|are|kitni|kitna|any)\b/.test(said.trim().toLowerCase()) || /\b(?:how many|how much)\b/.test(t)) && !/\b(?:low|under|less than|below|fewer)\b/.test(t)) {
    const d = pick ? mainOf(tools, pick) : undefined;
    const thing = /calor|kcal|cals/.test(t) ? "calories" : /protein/.test(t) ? "protein" : /sugar/.test(t) ? "sugar" : /fat/.test(t) ? "fat" : /carb/.test(t) ? "carbs" : "nutrition details";
    const en = `The menu doesn't list ${thing}${d ? ` for the ${shortName(d.name)}` : ""}, so I'd only be guessing.`;
    return { reply: say(ctx, en, `Menu mein ${thing} nahi likha hai, toh main sirf andaaza lagaunga.`, { ...(pick ? { highlight: pick.optionId } : {}), suggestions: pick ? ["Order this", "Something lighter"] : ["Something light"] }), keep: true };
  }
  if (WHAT_ELSE.test(t) && pick) {
    const d = mainOf(tools, pick);
    if (d) {
      const desc = menuWords(d);
      const en = desc ? `The menu says it's ${desc}. It doesn't list anything else, so I can't be sure of the rest.` : `The menu only says ${shortName(d.name).toLowerCase()}, so I can't be sure of the rest. Shall I find one with more detail?`;
      return { reply: say(ctx, en, undefined, { highlight: pick.optionId, suggestions: ["Order this", "Something else"] }), keep: true };
    }
  }

  // Allergy with a dish named: what the menu does and doesn't confirm; check with the restaurant. Never "safe".
  const al = allergyAbout(ctx, said, pick);
  if (al) {
    // A dish name ("Vegan Thai Curry") is never an ask; the allergy itself always holds.
    if (o.askBefore !== undefined || s24(state).ask) s24(state).ask = { ...(o.askBefore ?? {}), allergens: [...new Set([...(o.askBefore?.allergens ?? []), ...al.allergens])] };
    // One allergen: the safety answer path's own words (it leads with "No", never "safe", and says the kitchen can't
    // promise); post31 ends it with "check with the restaurant". More than one: the line here.
    if (al.rewrite) return { rewrite: al.rewrite };
    for (const a of al.allergens) state.extraAllergens.add(a);
    return { reply: al.reply, keep: true };
  }

  // Sold out (or its kitchen closed): say so, with the closest one in the same turn.
  const so = soldOut(ctx, said);
  if (so) return { reply: so };

  // The vague ask: "Something light, or properly filling?", then "Rice, or something with bread?", then one pick.
  const v = vagueTurn(ctx, said);
  if (v) return v;

  // Two rejections in a row: a new question, never a third guess.
  if (rejected && s.rejections!.n >= 2 && pick) {
    s.rejections = undefined;
    s.feelTurn = turn;
    const d = mainOf(tools, pick);
    return {
      reply: say(ctx, "Fair enough. What do you feel like: hot, cold, crunchy or cheesy?", "Koi baat nahi. Kya mann hai: garam, thanda, crunchy ya cheesy?", { ask: { question: "What do you feel like?", options: [{ label: "Hot", text: "hot" }, { label: "Cold", text: "cold" }, { label: "Crunchy", text: "crunchy" }, { label: "Cheesy", text: "cheesy" }] }, suggestions: ["Hot", "Cold", "Crunchy", "Cheesy"] }),
      turnedDown: d ? [d.id] : [],
    };
  }
  if (s.feelTurn !== undefined && s.feelTurn === turn - 1) {
    s.feelTurn = undefined;
    const f = feelSearch(said);
    if (f && t.split(" ").length <= 6) {
      // A new direction after two noes: the old dish ask goes; diet, allergies and every other limit stay.
      const st = s24(state);
      if (st.ask?.dish) st.ask = { ...st.ask, dish: undefined };
      const lr = state.lastRequest as ParsedRequest | undefined;
      if (lr) state.lastRequest = { ...lr, keywords: [], dishForms: undefined, kindAsk: undefined, named: undefined, exact: undefined } as ParsedRequest;
      state.thread = undefined;
      return { rewrite: f };
    }
  }
  return undefined;
}

function recipientGot(ctx: PlanContext, s: S31): Pre31 {
  const r = s.recipient!;
  r.got = true;
  const him = r.who === "dad" || r.who === "father" || r.who === "brother" || r.who === "husband" || r.who === "grandpa" || r.who === "son" || r.who === "boyfriend" || r.who === "uncle" ? "he" : r.who === "them" || r.who === "parents" || r.who === "in laws" ? "they" : /mom|mother|wife|sister|grandma|granny|daughter|girlfriend|aunt|dadi|nani|didi/.test(r.who) ? "she" : "they";
  const meal = r.meal ? ` for ${r.meal}` : "";
  const to = r.name ?? (r.who === "them" ? "them" : `your ${r.who}`);
  const en = `Got it, it goes to ${to}, not your address. What would ${r.name ? "they" : him} like${meal}?`;
  return { reply: say(ctx, en, `Theek hai, unke address pe jayega, aapke nahi. Unke liye kya mangwayein?`, { suggestions: ["Something light", "Biryani", "Thali"] }) };
}

/** The web's line after its recipient form: "I've added Asha's address and phone." / "I've added their address and phone." */
export function recipientAdded(raw: string): { name?: string } | undefined {
  const m = /^i(?:'|’)?(?:ve| have) added (.+?)(?:'s|’s|s)? address and phone(?: number)?\.?$/i.exec(raw.trim());
  if (!m) return undefined;
  const who = m[1]!.trim();
  return /^(?:their|his|her)$/i.test(who) ? {} : { name: who.replace(/(?:'s|’s)$/, "") };
}

/** The dish in a person's words: what the menu says it is, its heat, who it serves. Nothing else. */
function describe(ctx: PlanContext, d: Dish): AgentReply {
  const desc = menuWords(d);
  const heat = SPICE_WORD[d.spiceLevel] ?? "mild";
  const serves = d.serves && d.serves > 1 ? `serves ${d.serves}` : "serves one";
  const en = `${desc ? `It's ${desc}. ` : `It's the ${shortName(d.name)}. `}It's ${heat} and ${serves}.`;
  const hi = `${desc ? `Yeh ${desc} hai. ` : ""}${heat === "not spicy" ? "Teekha nahi hai" : heat === "mild" ? "Halka teekha hai" : "Teekha hai"}, ${d.serves && d.serves > 1 ? `${d.serves} log kha sakte hain` : "ek ke liye"}.`;
  return say(ctx, en, hi);
}

/** The menu's own description, first sentence, lower-cased, without the dish's name repeated ("a smaller veg dum biryani with mint"). */
function menuWords(d: Dish): string | undefined {
  const first = (d.description ?? "").split(/(?<=[.!?])\s+/)[0]?.replace(/[.!?]+$/, "").trim();
  if (!first || first.length < 8) return undefined;
  const w = first.charAt(0).toLowerCase() + first.slice(1);
  return /^(?:a|an|the)\s/.test(w) ? w : `${/^[aeiou]/.test(w) ? "an" : "a"} ${w}`.replace(/^a (\w+s)\b/, "$1");
}

/** "They're open till eleven if you change your mind.": only from the kitchen's own hours. */
function closesAt(ctx: PlanContext, card: OptionCard): string | undefined {
  const r = ctx.tools.restaurant(card.restaurant.id);
  const close = r?.openHours?.close;
  const m = close ? /^(\d{1,2}):(\d{2})$/.exec(close) : undefined;
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 12 && h > 4) return undefined;
  const WORDS = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
  const hr = WORDS[h % 12]!;
  const at = min === 0 ? (h === 0 ? "midnight" : hr) : min === 30 ? `half past ${hr}` : `${hr} ${String(min).padStart(2, "0")}`;
  return `${card.restaurant.name} is open till ${at} if you change your mind.`;
}

/** The mid-chat food rule: the dish ask goes, the "no" list holds, and new picks come. */
function baseSearch(ctx: PlanContext, said: string, note?: BaseNote): AgentReply | undefined {
  const { tools } = ctx;
  const state = tools.state;
  const st = s24(state);
  // The dish on screen was the old ask; the words that are bases are held by the "no" list, not as refused names.
  const BASE_WORD = /^(?:wheat|flour|atta|maida|rice|chawal|bread|roti|potato|aloo|corn|oats|millet|rava|sooji|semolina|gluten)$/;
  if (st.ask) st.ask = { ...st.ask, dish: undefined, exclude: st.ask.exclude?.filter((x) => !BASE_WORD.test(x)) };
  if (st.ask && !st.ask.exclude?.length) delete st.ask.exclude;
  if (st.ask && !st.ask.dish) delete st.ask.dish;
  state.thread = undefined;
  const lr = state.lastRequest as ParsedRequest | undefined;
  if (lr) state.lastRequest = { ...lr, keywords: [], dishForms: undefined, kindAsk: undefined, named: undefined, exact: undefined } as ParsedRequest;
  const n: BaseNote = note ?? { read: readBase(said), changed: true, wants: false };
  const r = base30(ctx, said, { ...n, changed: true });
  if (r?.reply.options?.length) return r.reply;
  if (r?.reply && !r.reply.options?.length) return r.reply;
  // Other limits held (budget, rating, time): the engine's search with them, the guard keeping the "no" list.
  const lr2 = state.lastRequest as ParsedRequest | undefined;
  const meal = lr2?.meal;
  const out = lr2 && (lr2.budgetPaise || lr2.maxEtaMin || lr2.spice) ? replyForRequest(ctx, { ...lr2, kind: "order", keywords: [], dishForms: undefined, kindAsk: undefined, named: undefined, exact: undefined } as ParsedRequest) : basePicks(ctx, meal);
  return out?.options?.length ? out : undefined;
}

/** An allergy said with a dish named (or "it"): what the menu does and does not confirm. */
function allergyAbout(ctx: PlanContext, said: string, pick: OptionCard | undefined): { reply: AgentReply; allergens: Allergen[]; rewrite?: string } | undefined {
  const t = words20(said);
  if (!/\b(?:allergic|allergy|allergies|intolerant|intolerance|can ?t (?:have|eat)|cannot (?:have|eat))\b/.test(t)) return undefined;
  const allergens = parseRequest(said.replace(/\b(?:vegan|vegetarian|veg|jain)\b/gi, " "), ctx.tools.customer.tasteProfile.spiceLevel).allergens.filter((a) => new RegExp(`\\b${a.replace("_", " ")}|${(ALLERGEN_WORD[a] ?? a).split(" ")[0]!.replace(/s$/, "")}`).test(t)) as Allergen[];
  if (!allergens.length) return undefined;
  // The dish: named after "is the / are the / can I have the", before "safe / ok / fine".
  // The question part: the clause after the allergy ("I am allergic to peanuts. Is the Vegan Thai Curry ok?").
  const parts = said.split(/[.?!,;]+|\b(?:and|but|so)\b/i).map((x) => words20(x)).filter((x) => x && !/\b(?:allergic|allergy|allergies|intolerant)\b/.test(x));
  const m = parts.map((x) => /^(?:is|are|can i (?:have|eat|order)|what about|how about|will|would)\s+(?:the\s+|their\s+)?(.+?)\s*(?:be\s+)?(?:safe|ok|okay|fine|alright|good for me|for me)?\s*(?:for me)?$/.exec(x)).find(Boolean);
  const phrase = m?.[1]?.replace(/\b(?:safe|ok|okay|fine|alright|for me|good)\b/g, "").trim();
  let d: Dish | undefined;
  if (phrase && !/^(?:it|this|that|this one|that one)$/.test(phrase)) {
    const hits = ctx.tools.lookupDish(phrase, { openNow: false, limit: 10 });
    d = (hits.find((h) => h.match === "exact") ?? hits.find((h) => namesDish(phrase, h.dish.name)) ?? hits[0])?.dish;
    if (!d) return undefined;
  } else if (phrase || /\b(?:it|this|that)\b/.test(t)) {
    // "Is it safe?" about the card on screen: the safety path already answers it (its line is finished in post31).
    return undefined;
  }
  if (!d) return undefined;
  const name = shortName(d.name);
  const words = allergens.map((a) => ALLERGEN_WORD[a] ?? a);
  const listed = allergens.filter((a) => d!.allergens.includes(a));
  const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`);
  const text = listed.length
    ? `The ${name} lists ${list(listed.map((a) => ALLERGEN_WORD[a] ?? a))}, so it's not one for you. Shall I find something without?`
    : `The ${name} doesn't list ${list(words)}, but the menu doesn't say whether the kitchen uses ${words.length > 1 || /s$/.test(words[0]!) ? "them" : "it"}. Please check with the restaurant before we order.`;
  // Spoken under the 18-word cap, the check-with-the-restaurant line always kept.
  const spoken = listed.length ? `It lists ${list(listed.map((a) => ALLERGEN_WORD[a] ?? a))}, so it's not one for you. Shall I find something without?` : `It doesn't list ${list(words)}, but the kitchen may use ${words.length > 1 || /s$/.test(words[0]!) ? "them" : "it"}. Please check with the restaurant first.`;
  const rewrite = allergens.length === 1 ? `I have a ${allergens[0]!.replace("_", " ")} allergy, is the ${name} ok for me?` : undefined;
  return { rewrite, reply: { text, spoken, suggestions: listed.length ? ["Something without"] : ["Something else"] }, allergens };
}

/** A dish named that is sold out (or its kitchen is closed): the bad news and the closest one, in one turn. */
function soldOut(ctx: PlanContext, said: string): AgentReply | undefined {
  const { tools } = ctx;
  const t = words20(said);
  const m = /^(?:(?:hi|hey|ok|okay|so|um|uh)\s+)*(?:i (?:want|would like|d like|ll have|ll take)|can i (?:get|have|order)|get me|give me|order|send me|i m craving)\s+(?:the|a|an|one|1)?\s*(.{3,60})$/.exec(t);
  if (!m) return undefined;
  const phrase = m[1]!.replace(/\b(?:please|pls|now|tonight|today|from (?:there|them))\b/g, "").trim();
  if (phrase.split(" ").length < 2 || phrase.split(" ").length > 7) return undefined;
  const clean = (n: string) => n.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  const open = tools.lookupDish(phrase, { openNow: false, limit: 20 });
  // Availability read fresh (a dish can sell out after the menu index was built).
  const exactOpen = open.filter((h) => clean(h.dish.name) === phrase).map((h) => ({ ...h, dish: tools.dish(h.dish.id) ?? h.dish }));
  if (exactOpen.some((h) => h.openNow && h.dish.available !== false)) return undefined;
  let gone: { d: Dish; why: "sold" | "closed" } | undefined;
  const soldHit = exactOpen.find((h) => h.dish.available === false);
  if (soldHit) gone = { d: soldHit.dish, why: "sold" };
  else if (exactOpen.length) gone = { d: exactOpen[0]!.dish, why: "closed" };
  else {
    // Sold out: the service's lookup skips unavailable dishes, so read the nearby kitchens' menus by name.
    const kitchens = tools.kitchensNearby() ?? [];
    for (const k of kitchens) {
      const d = tools.kitchenMenu(k.id).find((x) => !x.available && clean(x.name) === phrase);
      if (d) {
        gone = { d, why: "sold" };
        break;
      }
    }
  }
  if (!gone) return undefined;
  const name = shortName(gone.d.name);
  // The closest: the same kind of dish, open now, under every limit and the guard (diet, allergens, the "no" list).
  const req = parseRequest(name, tools.customer.tasteProfile.spiceLevel);
  const lr = (tools.state.lastRequest as ParsedRequest | undefined) ?? undefined;
  const ask: ParsedRequest = { ...req, kind: "order", named: undefined, exact: undefined, excludeDishIds: [gone.d.id], ...(lr?.budgetPaise ? { budgetPaise: lr.budgetPaise } : {}), ...(lr?.diet ? { diet: lr.diet } : {}) } as ParsedRequest;
  let r = replyForRequest(ctx, ask);
  if (!r.options?.length && req.dishForms?.length) r = replyForRequest(ctx, { ...ask, keywords: req.dishForms, named: undefined } as ParsedRequest);
  const head = gone.why === "sold" ? `Sorry, the ${name} is sold out right now.` : `Sorry, ${tools.restaurantName(gone.d.restaurantId)} is closed right now, so no ${name}.`;
  if (!r.options?.length) return { text: `${head} Nothing close to it is open either. Want something different?`, suggestions: ["Something else"] };
  const lead = r.options.find((c) => c.optionId === r.pick) ?? r.options[0]!;
  const alt = shortName(mainOf(tools, lead)?.name ?? lead.headline);
  const text = `${head} The closest is the ${alt} from ${lead.restaurant.name}. Shall I get that instead?`;
  return { ...r, text, spoken: spokenOf(text), pick: lead.optionId, offer: { kind: "bill", optionId: lead.optionId, question: "Shall I get that instead?" } };
}

/** The vague ask, at most two narrowing questions, then one clear suggestion. */
function vagueTurn(ctx: PlanContext, said: string): Pre31 | undefined {
  const { tools } = ctx;
  const state = tools.state;
  const s = s31(state);
  const turn = turnOf(state);
  const hi = hinglish(state);
  const vegKnown = () => !!(s24(state).ask?.diet || state.dietOverride || tools.customer.tasteProfile.diet === "veg" || s.vague?.veg !== undefined);
  // Answers to the last question.
  if (s.vague && s.vague.turn === turn - 1) {
    const v = s.vague;
    if (v.step === 1) {
      const lf = lightOrFilling(said);
      const vg = vegOrNot(said);
      if (lf === undefined && vg === undefined) {
        s.vague = undefined;
        return undefined;
      }
      if (lf !== undefined) v.light = lf;
      if (vg !== undefined) v.veg = vg;
      // Question two (never a third): rice or bread. "Light" skips it when it was the second question already.
      s.vague = { ...v, step: 2, turn };
      const lead = lf === undefined ? "" : lf ? (hi ? "Halka, theek hai. " : "Light it is. ") : hi ? "Pet bhar ke, bilkul. " : "Filling it is. ";
      const q = hi ? "Chawal, ya roti ke saath kuch?" : "Rice, or something with bread?";
      return { reply: say(ctx, `${lead}${q}`, `${lead}${q}`, { ask: { question: q, options: [{ label: hi ? "Chawal" : "Rice", text: "rice" }, { label: hi ? "Roti" : "Bread", text: "bread" }, { label: hi ? "Kuch bhi" : "Either", text: "either" }] }, suggestions: hi ? ["Chawal", "Roti", "Kuch bhi"] : ["Rice", "Bread", "Either"] }) };
    }
    const rb = riceOrBread(said);
    const vg = vegOrNot(said);
    if (rb === undefined && vg === undefined) {
      s.vague = undefined;
      return undefined;
    }
    s.vague = undefined;
    const veg = vg ?? v.veg;
    const weight = v.light === true ? "something light" : v.light === false ? "something filling" : "something";
    const base = rb === "rice" ? " with rice" : rb === "bread" ? (v.light ? " with roti" : " with naan") : "";
    const diet = veg === true ? "veg " : veg === false ? "non veg " : "";
    return { rewrite: `${v.cheap ? "cheap " : ""}${diet}${weight}${base}`.trim() };
  }
  if (!vagueStart(said)) return undefined;
  // Round 33: once dishes were shown in this chat, a vague line is not a new start (never back to exploring).
  if (exploreShut(state)) return undefined;
  // First question: light or filling; in Hinglish with no diet known, veg or non-veg (spec example 19).
  // Round 32: "zyada mehenga nahi" is kept as a soft limit for the pick (the cheaper ones first).
  const cheap = /\b(?:mehenga|mehnga|mahanga|expensive|costly|pricey|sasta)\b/.test(words20(said));
  if (hi && !vegKnown()) {
    s.vague = { step: 1, turn, ...(cheap ? { cheap } : {}) };
    return { reply: say(ctx, "Bilkul. Veg or non-veg?", "Bilkul. Veg ya non-veg?", { ask: { question: "Veg ya non-veg?", options: [{ label: "Veg", text: "veg" }, { label: "Non-veg", text: "non veg" }] }, suggestions: ["Veg", "Non-veg"] }) };
  }
  s.vague = { step: 1, turn, ...(cheap ? { cheap } : {}) };
  const q1 = word(state, "lightOrFull", hi);
  return { reply: { text: q1, spoken: spokenOf(q1), ask: { question: q1, options: [{ label: hi ? "Halka" : "Light", text: "light" }, { label: hi ? "Pet bhar ke" : "Filling", text: "filling" }] }, suggestions: hi ? ["Halka", "Pet bhar ke"] : ["Light", "Filling"] } };
}

// ---------------------------------------------------------------------------
// After the reply: length, one question, the closing question, the name, the language
// ---------------------------------------------------------------------------

/** The closing questions, in turn. "Shall I send it home?" only at the order moment. */
const CLOSE_EN = ["Does that sound good?", "Shall I get it?", "How does that sound?", "Want to hear more?"];
const CLOSE_HI = ["Kaisa laga?", "Mangwa doon?", "Chalega?", "Aur bataun?"];
const HOME_EN = "Shall I send it home?";
const HOME_HI = "Ghar bhej doon?";
const MORE = new Set(["Want to hear more?", "Aur bataun?"]);
/** Round 29's fixed offer and its short forms, anywhere they end a reply. */
const OLD_OFFER = /\s*(?:Would you like to order (?:it|the [^?]+?|[^?]+?)(?: now)?(?:, or shall I suggest something else)?\?)\s*$/;
/** Round 30's closer for a choice of cards (integration: rotated with the others). */
const R30_CLOSE = /\s*Want one of these, or something else\?\s*$/;
/** Closing questions that may be rotated when said twice in a row. */
const ROTATABLE = /^(?:Want it\?|Want one of these\??|Want one of these, or something else\?|Does that sound good\?|Want to hear more\?|Shall I get it\?|How does that sound\?|Shall I send it home\?|Would that be okay\?|Kaisa laga\?|Aur bataun\?|Mangwa doon\?|Chalega\?|Ghar bhej doon\?)$/;

/** Sentences, split at . ? ! before a space (a decimal like 4.6 is not an end). */
export function sentencesOf(text: string): string[] {
  return text.split(/(?<=[.?!])\s+(?=[A-Z₹"(0-9])/).map((x) => x.trim()).filter(Boolean);
}

/** The allergy line is safety (spec §1, priority 1): never cut, and it is not counted against the three. */
export const SAFETY_LINE = /^Left out anything with [^.]+\.$/;

/** Lines that only repeat what the cards show: the first to go when a reply runs long. */
const FILLER = [
  /^Rated \d(?:\.\d)?(?: by [\d,]+ people)?(?: \(sample data\))?\.$/,
  /^These are (?:veg|vegan|jain|under ₹[\d,]+|for \w+|all (?:veg|under ₹[\d,]+))\.$/i,
  /^(?:Here (?:it is|they are)|Here you go)\.$/,
  /^(?:Tap (?:one |it )?to order(?:, or say "order it")?)\.$/,
  /^(?:Others are below|Two more below if you'd like a choice|There's one more below|\d+ more below)\.$/,
  /^All in: [^.]+\.$/,
];

function countable(xs: string[]): string[] {
  return xs.filter((x) => !SAFETY_LINE.test(x));
}

/** One to three short sentences, one question at most. Fillers go first, then middle lines; the first line, the price line and the last question stay. */
export function trim31(text: string): string {
  let xs = sentencesOf(text);
  // One question: an earlier closing question goes (the last one is the one that is answered).
  const qs = xs.filter((x) => /\?$/.test(x));
  if (qs.length > 1) {
    const last = qs.at(-1)!;
    xs = xs.filter((x) => !/\?$/.test(x) || x === last || !ROTATABLE.test(x) ? true : false);
    // Still two: keep the last question; an earlier one becomes a statement only if it is ours ("Want it?").
    const again = xs.filter((x) => /\?$/.test(x));
    if (again.length > 1) xs = xs.filter((x) => !/\?$/.test(x) || x === again.at(-1) || !/^(?:Want|Shall|Would|Does|How does)\b/.test(x));
  }
  if (countable(xs).length <= 3) return xs.join(" ");
  for (const re of FILLER) {
    if (countable(xs).length <= 3) break;
    xs = xs.filter((x, i) => i === 0 || !re.test(x));
  }
  // Still long: a bare "Biryani, sure." before the pick goes (the pick names the food).
  if (countable(xs).length > 3 && /^[A-Z][A-Za-z ]{0,24}, sure\.$/.test(xs[0]!)) xs = xs.slice(1);
  // Still long: "Top pick: X, ₹169. Also A and B." is one sentence ("Top pick: X, ₹169; also A and B.").
  if (countable(xs).length > 3) {
    const at = xs.findIndex((x, i) => i > 0 && /^Also [^.?!]+\.$/.test(x) && /^Top pick: /.test(xs[i - 1]!));
    if (at > 0) xs.splice(at - 1, 2, `${xs[at - 1]!.replace(/\.$/, "")}; also ${xs[at]!.slice(5)}`);
  }
  // Still long: our closing question goes (the offer and its chips still stand, so a yes still orders).
  if (countable(xs).length > 3 && ROTATABLE.test(xs.at(-1)!) && !/^Want it\?$/.test(xs.at(-1)!)) xs = xs.slice(0, -1);
  // Anything else carries news (a size said back, a limit missed, a dessert for later): it stays.
  return xs.join(" ");
}

export interface Post31Opts {
  /** The customer's own words this turn. */
  said: string;
  /** Claude wrote the words: only the offer's question field changes. */
  modelWords?: boolean;
}

/** The closing question for this pick: next in turn, never the last one; the order moment gets "send it home". */
function nextClose(state: ConversationState, orderMoment: boolean): string {
  const s = s31(state);
  const hi = hinglish(state);
  const last = s.close?.line;
  if (orderMoment) {
    const home = hi ? HOME_HI : HOME_EN;
    if (home !== last) return home;
  }
  const list = hi ? CLOSE_HI : CLOSE_EN;
  let i = s.closeIx ?? 0;
  for (let k = 0; k < list.length; k++) {
    const q = list[(i + k) % list.length]!;
    if (q !== last) {
      s.closeIx = (i + k + 1) % list.length;
      return q;
    }
  }
  i = (i + 1) % list.length;
  s.closeIx = i;
  return list[i]!;
}

export function post31(ctx: PlanContext, reply: AgentReply, o: Post31Opts): AgentReply {
  const state = ctx.tools.state;
  const s = s31(state);
  const turn = turnOf(state);
  if (s.formTurn === turn && !reply.needs) reply = { ...reply, needs: "recipient" };
  // Integration (Liang A): the confirm sentence ("One X, ₹N in total, to your home in Y?") and the bill stand as said.
  if (reply.confirmation || reply.act || reply.confirm) {
    s.close = undefined;
    return reply;
  }
  let text = reply.text;
  let spoken = reply.spoken;
  let offer = reply.offer;
  const pickId = reply.pick ?? offer?.optionId;
  // The order moment: the same pick was offered last turn too (they are weighing it), so the closer moves to the order.
  // The same dish from the same kitchen (a fresh card has a fresh id).
  const pc = pickId ? (reply.options?.find((c) => c.optionId === pickId) ?? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === pickId)) : undefined;
  const key = pc ? `${pc.restaurant.id}|${pc.dishes.map((d) => `${d.dishId}x${d.qty}`).join("+")}` : pickId;
  const orderMoment = !!key && !!s.lastPick && s.lastPick.optionId === key && s.lastPick.turn === turn - 1;
  s.lastPick = key ? { optionId: key, turn } : undefined;
  // Round 29's fixed offer becomes a natural closing question, in turn.
  const old = OLD_OFFER.exec(text);
  let close: string | undefined;
  if (old && !o.modelWords) {
    close = nextClose(state, orderMoment);
    // The dish was only named in the old offer ("Great choice. Would you like to order the X?"): keep its name.
    // A name with a size in brackets keeps its comma ("Pizza (Regular, 7 inch)"): never cut mid-name.
    const named = /order (?:the )?(.+?)(?:,(?![^(]*\))| now\?|\?)/.exec(old[0])?.[1];
    const rest = text.slice(0, old.index).trimEnd();
    // Part 4: a table's order ("2 × Dal Makhani + 4 × Naan for 2") keeps its counts in Hinglish too.
    const group = !!named && /×| for \d+$/.test(named);
    if (named && group && hinglish(state)) close = `${named.replace(/^the /i, "").replace(/ for (\d+)$/, ", $1 logon ke liye")}, mangwa doon?`;
    else if (named && named !== "it" && !rest.toLowerCase().includes(named.toLowerCase().replace(/^the /, "")) && !hinglish(state)) close = `Shall I get the ${named.replace(/^the /i, "")}?`;
    // The old offer asked to order: its closer still asks to order, never "Want to hear more?".
    else if (named && MORE.has(close)) close = hinglish(state) ? "Mangwa doon?" : "Shall I get it?";
    text = `${rest} ${close}`;
    if (spoken) spoken = OLD_OFFER.test(spoken) ? `${spoken.replace(OLD_OFFER, "").trimEnd()} ${close}` : spoken;
    if (offer?.question && OLD_OFFER.test(` ${offer.question}`)) offer = { ...offer, question: close };
  } else if (!o.modelWords && R30_CLOSE.test(text) && (reply.options?.length ?? 0) > 1) {
    // Integration: round 30's "Want one of these, or something else?" takes its turn with the other closers.
    close = nextClose(state, orderMoment);
    text = `${text.replace(R30_CLOSE, "").trimEnd()} ${close}`;
    if (spoken && R30_CLOSE.test(spoken)) spoken = `${spoken.replace(R30_CLOSE, "").trimEnd()} ${close}`;
    if (offer?.question && R30_CLOSE.test(` ${offer.question}`)) offer = { ...offer, question: close };
  } else if (o.modelWords && offer?.question && OLD_OFFER.test(` ${offer.question}`)) {
    offer = { ...offer, question: nextClose(state, orderMoment) };
  }
  // The same pick, already offered last turn (the offer is not said twice): this is the order moment.
  if (!close && !o.modelWords && offer?.kind === "bill" && offer.question === "" && orderMoment && !!reply.pick && !!reply.options?.length && !/\?\s*$/.test(text)) {
    const home = hinglish(state) ? HOME_HI : HOME_EN;
    if (s.close?.line !== home) {
      close = home;
      text = `${text.trimEnd()} ${home}`;
      if (spoken) spoken = `${spoken.trimEnd()} ${home}`;
      offer = { ...offer, question: home };
    }
  }
  // Never the same closing question twice in a row.
  const lastQ = sentencesOf(text).at(-1);
  if (!close && lastQ && ROTATABLE.test(lastQ) && s.close && s.close.turn === turn - 1 && s.close.line === lastQ && !o.modelWords) {
    close = nextClose(state, orderMoment);
    text = `${text.slice(0, text.lastIndexOf(lastQ)).trimEnd()} ${close}`;
    if (spoken && spoken.trimEnd().endsWith(lastQ)) spoken = `${spoken.slice(0, spoken.lastIndexOf(lastQ)).trimEnd()} ${close}`;
    if (offer?.question === lastQ) offer = { ...offer, question: close };
  }
  // An allergy answer about the dish on screen ends by asking them to check with the restaurant (never "safe").
  text = text.replace(/ Tell me if it's (?:severe|an allergy)\.$/, " Please check with the restaurant before you order.");
  if (spoken) spoken = spoken.replace(/ Tell me if it's (?:severe|an allergy)\.$/, " Please check with the restaurant before you order.");
  // The name: twice a chat at most.
  const first = ctx.tools.customer.name.split(" ")[0];
  if (first && first.length > 1) {
    const re = new RegExp(`(?:,\\s*${first}\\b|\\b${first},\\s*|\\b${first}\\b)`, "g");
    const n = (text.match(re) ?? []).length;
    if (n) {
      const used = s.names ?? 0;
      if (used >= 2) {
        text = text.replace(re, "").replace(/^\s*([a-z])/, (_, c: string) => c.toUpperCase()).replace(/\s{2,}/g, " ");
        if (spoken) spoken = spoken.replace(re, "").replace(/\s{2,}/g, " ");
      } else s.names = used + n;
    }
  }
  // One to three short sentences, one question (text and spoken).
  if (!o.modelWords) {
    text = trim31(text);
    if (spoken) spoken = trim31(spoken);
  }
  // Remember the closing question said, and the pick "Want to hear more?" is about.
  const endQ = sentencesOf(text).at(-1);
  if (endQ && /\?$/.test(endQ)) s.close = { line: endQ, turn };
  else if (offer?.question && o.modelWords) s.close = { line: offer.question, turn };
  else s.close = undefined;
  s.more = s.close && MORE.has(s.close.line) && pickId ? { optionId: pickId, turn } : undefined;
  if (text === reply.text && spoken === reply.spoken && offer === reply.offer) return reply;
  return { ...reply, text, ...(spoken !== undefined ? { spoken } : {}), ...(offer ? { offer } : {}) };
}

/** Round 32 (r32.ts) reads the dish on screen and describes it the same way. */
export const describe31 = describe;
export const pickCard31 = pickCard;
