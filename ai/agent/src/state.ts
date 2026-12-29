// Round 24 (decision 0019): the conversation's state in one place. Owner: Liang.
// The pick on screen and the last offer we made live here, and the existing routing reads them. In code, ₹0,
// every mode. Nothing here pays: a "yes" opens the bill (decision 0014), and only a typed PIN pays.
import { saysQty35 } from "./qty35.ts";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import type { ConversationState, GuardedTools } from "./guard.ts";
import { words20 } from "./ask20.ts";
import type { Ask, AskKey } from "./ask.ts";

/** Plain JSON, so the browser build can save it with the rest of the conversation. */
export interface State24 {
  /** Turns seen (mirrors talk().turns at the end of each turn). */
  turn?: number;
  /** The clear pick on screen after the last reply: the hero, the single card, or the card the reply was about. */
  pick?: { optionId: string; name: string; turn: number };
  /** The last offer we made in words ("Would you like to order the X, or shall I suggest something else?"). A yes next turn does it. */
  offer?: { kind: "bill"; optionId: string; turn: number };
  /** The last closing question said, so it is never said twice in a row for the same pick. */
  lastOffer?: { line: string; turn: number };
  /** Round 25: everything the customer asked for (ask.ts), carried across turns. Search and every reply obey it. */
  ask?: Ask;
  /** Round 26: this turn's message, for the checks that read its words (a quantity edit). */
  said?: string;
  /** Round 26: a spice limit was said as a number in this conversation; it then holds across turns. */
  spiceNum?: boolean;
  /** Round 25: the one constraint that blocked the last search, and the closest value there is ("show the 3.9 one"). */
  blocked?: { key: AskKey; value: number; turn: number; closest?: { restaurantId: string; lines: Array<{ dishId: string; qty: number }> } };
}

export function s24(state: ConversationState): State24 {
  const s = state as ConversationState & { s24?: State24 };
  s.s24 ??= {};
  return s.s24;
}

// ---------------------------------------------------------------------------
// The yes (change 1)
// ---------------------------------------------------------------------------

/** Words that say yes, or point at the pick, or ask for it to be ordered. Anything else in the line means it is not a bare yes. */
const YES_WORDS = new Set(
  (
    // yes and agreement
    "yes yess yesss yeah yea yeh yep yup ya yah ha haan haa han hanji ji ok okay okey okk okie k kk sure surely fine alright alrighty allright " +
    "cool great perfect good nice awesome lovely superb brilliant excellent fab fantastic amazing done deal right correct exactly absolutely definitely " +
    "totally course works work working sounds sound looks look seems seem better best tasty yummy " +
    // pointing at the pick
    "that this it one these those them that's thats wala wali wale vala yehi yahi yahin ye yeh woh wo vo isko usko isse wahi " +
    // ordering it
    "order ordering book place get buy take grab confirm proceed go ahead do lets let let's us me for le lo lelo lena karo kar kardo kardo karde karna " +
    "de dedo dena do mangwa mangwao mangao mangva mangvao mangwado mangwa bhej bhejo bhejdo chalo chal theek thik tik hai h bas same " +
    // filler
    "hmm hm hmmm um umm uh ah oh so and then just i ill i'll will with have want na yaar bhai is the a also now please pls plz s that s thing totally " +
    // the step itself: "open the bill", "send it", "ship it", "that'll do", "go for it", "go on"
    "open bill send ship thatll itll ll d be on ahead " +
    // liking it: "love it, order", "I like that one, book it"
    "love loved like liked it s its " +
    // Round 28: Kannada and Hinglish yes ("sari", "seri", "chalega"), and the grudging filler before a yes ("ugh fine")
    "sari seri sariya houdu chalega chalegi chalenge ugh uff whatever meh " +
    // Round 28 (Steve): "haan sahi hai", "sahi hai", "badhiya" (Hinglish "that's right", "great")
    "sahi badhiya badiya " +
    // Overnight (Liang): Hinglish "achha haan" ("alright, yes"): "achha" is filler before a yes, never a yes alone
    "achha accha acha acchha achchha"
  ).split(/\s+/),
);

/** At least one of these must be in the line: a pure filler line ("hmm", "the") is not a yes. */
const YES_CORE = /\b(?:yes+|yeah|yea|yeh|yep|yup|ya|yah|ha|haan|haa|han|hanji|ji|ok|okay|okey|okk|okie|k|kk|sure|surely|fine|alright|alrighty|allright|cool|great|perfect|good|nice|awesome|lovely|done|deal|right|correct|exactly|absolutely|definitely|works?|sounds?|looks?|better|order|book|place|get|buy|take|grab|confirm|proceed|go ahead|le lo|lelo|karo|kar|kardo|dedo|mangwa\w*|mangao|bhej\w*|chalo|chalega|chalegi|sari|seri|houdu|sahi|badhiya|badiya|theek|thik|that|this|wala|wali|yehi|yahi|open (?:it|the bill|bill)|bill|send it|ship it|do it|go for it|go on|go with|thatll|will do)\b/;

/** Never a yes: a no, a change, a question, or "more". */
const NOT_YES = /\b(?:no|nah|nahi|nahin|nope|not|don t|dont|wait|cancel|stop|else|other|others|another|different|instead|change|more|less|but|cheaper|spicier|milder|why|what|which|how|kya|kaun|kitna|show|first|second|third|last)\b/;

/**
 * "yeah sure", "ok do it", "go ahead", "that one", "haan", "haan order kar do", "yes that's better, order",
 * "chalo yehi le lo": a yes to the pick on screen. False for anything that adds a want or a change.
 */
export function isAffirm(raw: string): boolean {
  if (/\?/.test(raw)) return false;
  // "sure, why not": the question words are part of the yes.
  // Round 28: "koi bhi chalega", "anything is fine", "whatever you pick": go with the pick.
  const t = words20(raw).replace(/\bwhy not\b/g, "ok").replace(/\b(?:koi bhi|kuch bhi|jo bhi|anything|any one|anyone|whatever you (?:pick|choose|say|think)) (?:chalega|chalegi|chal jayega|is fine|works|is ok|is okay|will do)\b/g, "ok");
  // A question without its "?": "is it good", "is this one fine", "should I order it", "does that work" ("do it" stays a yes).
  if (/^(?:is|are|was|were|does|did|should|shall|would|could|will|am|has) (?:it|this|that|these|those|they|i|we|there|the)\b/.test(t)) return false;
  // "open" is only the step when it opens the bill or the pick ("is it open" is a question).
  if (/\bopen\b(?! (?:it|the bill|bill|that|this))/.test(t)) return false;
  if (!t || t.length > 80) return false;
  // Laughter is not a yes: "ha ha", "hahaha", "haha ok" ("ha" alone, "ha bhai", "ha thik" are).
  if (/\bha(?:[\s,.!-]+ha)+\b|\b(?:ha){2,}h?\b/i.test(raw) || /\b(?:ha){2,}h?\b/.test(t)) return false;
  if (NOT_YES.test(t) || !YES_CORE.test(t)) return false;
  // Round 35: a number word with "kar do" / "chahiye" / "de do" is a quantity ("do kar do" is 2), never a yes.
  if (saysQty35(raw)) return false;
  return t.split(" ").every((w) => YES_WORDS.has(w));
}

/**
 * Round 28 (fix 5): "why is this so slow. just order the biryani": the last sentence orders a dish by its words.
 * Returns those words ("biryani"); the caller opens the bill only when they name the pick on screen.
 */
export function orderNamed(raw: string): string | undefined {
  if (/\?/.test(raw)) return undefined;
  const last = raw.split(/[.!;]+/).map((x) => x.trim()).filter(Boolean).at(-1);
  if (!last) return undefined;
  const t = words20(last);
  const m = /^(?:(?:ok|okay|just|please|pls|then|so|fine|ugh|bas|yaar|bhai)\s+)*(?:order|book|get me|get|mangwa\w*|mangao|bhejo|send)\s+(?:me\s+)?(?:the|that|this|my|a|an|one)?\s*([a-z][a-z ]*?)(?:\s+(?:please|pls|now|already|then|only|yaar|bhai|na))*$/.exec(t);
  if (!m) return undefined;
  const name = m[1]!.trim();
  if (!name || name.split(" ").length > 4 || NOT_YES.test(name) || /^(?:it|this|that|one|food|something|anything)$/.test(name)) return undefined;
  return name;
}

const VARIANT_KIND: Array<[RegExp, "plain" | "small" | "large"]> = [
  [/^(?:plain|simple|regular|classic|normal|original|basic|sada|saada|sadha|standard)$/, "plain"],
  [/^(?:small|smaller|half|chhota|chota|chhoti|choti|mini|quarter)$/, "small"],
  [/^(?:bada|badi|bigger|big|large|full|jumbo|family)$/, "large"],
];
const VARIANT_FILLER = new Set(
  ("the a an one wala wali wale vala version size portion plate is it s that thats this fine ok okay chalega chalegi theek thik hai h " +
    "will do enough kaafi bas please pls yes yeah haan han ji just i ll im take have get give me order that one go with for works good karo kar do dedo de le lo").split(" "),
);
const VARIANT_YES = /\b(?:fine|ok|okay|chalega|chalegi|theek|thik|yes|yeah|haan|han|ji|will do|enough|kaafi|take|order|get|give|go with|works|good|le lo|dedo|de do|kar do)\b/;

/**
 * Round 28: "the plain one is fine", "half portion is enough", "bada wala": a variant of the dish on screen, never a
 * new dish whose name has the word. Only the variant word and fillers ("but smaller" is never one).
 */
export function variantAsk(raw: string): { kind: "plain" | "small" | "large"; word: string; yes: boolean } | undefined {
  if (/\?/.test(raw) || raw.length > 60) return undefined;
  const t = words20(raw);
  const toks = t.split(" ").filter(Boolean);
  let hit: { kind: "plain" | "small" | "large"; word: string } | undefined;
  for (const w of toks) {
    const k = VARIANT_KIND.find(([re]) => re.test(w))?.[1];
    if (k) {
      if (hit && hit.kind !== k) return undefined;
      hit = { kind: k, word: w };
    } else if (!VARIANT_FILLER.has(w)) return undefined;
  }
  return hit ? { ...hit, yes: VARIANT_YES.test(t) } : undefined;
}

/** Round 26: the rules' NOT_YES veto, for the on-phone reader's yes ("haan but cheaper" is never a yes). */
export function vetoYes(raw: string): boolean {
  const t = words20(raw);
  // Review (Carmack): a place word ("yes the 2nd one", "haan dusra wala") is a pick, never the reader's yes to the hero.
  // Round 28: contact talk ("call me on ...", "my number is") is never a yes to the pick.
  return /\?/.test(raw) || NOT_YES.test(t) || NOT_LIKE.test(t) || ASKING.test(t) || PLACE.test(t) || CONTACT.test(t);
}

const CONTACT = /\b(?:call|calling|phone|number|mobile|contact|whatsapp|message|msg|text me|sms|ring|address|email|mail)\b/;
const PLACE = /\b(?:1st|2nd|3rd|top|middle|bottom|pehla|pehli|pehle|dusra|dusri|doosra|doosri|teesra|teesri|tisra|aakhri|akhri|two|three|1|2|3)\b/;

/** A question without its "?" ("do you think it's good", "is that fine"): never a yes from the reader. */
const ASKING = /^(?:(?:ok|okay|so|and|hmm|but)\s+)*(?:is|are|was|were|do|does|did|should|shall|would|could|can|will|am|has|have) (?:it|this|that|these|those|they|i|we|you|u|there|the)\b|\b(?:you think|u think|think so|any good|worth it)\b|\b(?:just (?:one|1)|(?:give|show|get) me (?:one|1|a|an|any|some|more))\b|\b(?:hi|hello|hey|hii+|namaste|again|love|loved|like|liked|continue|lets continue)\b/;

/** Round 26: dislike and refusal words the whitelist above never needed (the reader's yes is not a whitelist). */
const NOT_LIKE = /\b(?:hate\w*|yuck|eww+|gross|bad|worse|worst|awful|terrible|disgusting|dislike\w*|nhi|nai|naa|nah+|mat|bekaar|bakwas|ugh|pass|scrap|drop|remove|later|tomorrow|maybe|thanks?|thank you|thx|ty|shukriya|hmm+|wait|hold|idk|dunno|unsure|not sure|confused|decide|deciding|thinking|think|sec|moment|minute|lot|too|much|expensive|costly|pricey|mehnga|mehenga|zyada|heavy|oily)\b/;

/** Round 26: the same veto for a reader pick, without the place words themselves ("second", "last"). */
const NOT_PICK = /\b(?:hate\w*|yuck|bad|worst|later|maybe|no|nah|nahi|nahin|nope|not|don t|dont|wait|cancel|stop|else|other|others|another|different|instead|change|more|less|but|cheaper|spicier|milder|why|what|which|how|kya|kaun|kitna|show|tell|details|about|compare|vs|versus|better|than|similar|or)\b/;
export function vetoPick(raw: string): boolean {
  return /\?/.test(raw) || NOT_PICK.test(words20(raw));
}

const ORDINAL: Record<string, number> = { first: 1, "1st": 1, top: 1, second: 2, "2nd": 2, middle: 2, third: 3, "3rd": 3, last: -1, bottom: -1 };

/**
 * "the first one is fine, order", "second one please, book it", "go with the last one": a card by its place, said
 * with a yes or an order word. Returns the place (1, 2, 3, or -1 for the last), or undefined.
 */
export function orderRef(raw: string): number | undefined {
  if (/\?/.test(raw)) return undefined;
  // Round 30: Hinglish places ("pehla wala order karo", "doosri wali mangwa do").
  const t = words20(raw)
    .replace(/\b(?:pehla|pehli|pehle|pahla|pahli|pehela)(?: (?:wala|wali|wale|vala|vali))?\b/g, "first")
    .replace(/\b(?:doosra|doosri|dusra|dusri|doosre|dusre)(?: (?:wala|wali|wale|vala|vali))?\b/g, "second")
    .replace(/\b(?:teesra|teesri|tisra|tisri)(?: (?:wala|wali|wale|vala|vali))?\b/g, "third")
    .replace(/\b(?:aakhri|akhri|aakhiri)(?: (?:wala|wali|wale|vala|vali))?\b/g, "last")
    .replace(/\border (?:karo|kar do|kardo|krdo|kar dijiye)\b/g, "order");
  const m = /\b(first|1st|top|second|2nd|middle|third|3rd|last|bottom)(?: one| option| card| dish)?\b/.exec(t);
  if (!m) return undefined;
  // Round 28: "whatever, just the top one" settles on it too.
  if (!/\b(?:order|book|place|get|take|go with|go for|open|send|confirm|fine|ok|okay|yes|sure|good|perfect|that|works|do it|mangwa\w*|le lo|kar do|whatever|chalega|sari)\b/.test(t)) return undefined;
  const rest = t.replace(m[0], " ").replace(/\b(?:the|one|option|card|dish|is|looks|seems|sounds|then|please|with|for)\b/g, " ").split(/\s+/).filter(Boolean);
  if (rest.some((w) => !YES_WORDS.has(w)) || NOT_YES.test(rest.join(" "))) return undefined;
  return ORDINAL[m[1]!];
}

/**
 * "the veg one from there", "order from that place", "something light from the same restaurant": the kitchen just
 * named or shown. Returns the rest of the line (the qualifier: "veg one"), or undefined when no kitchen is meant.
 */
export function placeRef(raw: string): { rest: string; order: boolean } | undefined {
  const t = words20(raw);
  const re = /\b(?:(?:from|at) there|over there|(?:from |at |of )?(?:that place|this place|that restaurant|this restaurant|that kitchen|the same place|same place|same restaurant|the same restaurant|them|that one place|wahan se|usi jagah se|wahi se))\b/;
  if (!re.test(t) || /\b(?:is there|are there|there is|there are|anything there|nothing there|get there|reach there)\b/.test(t)) return undefined;
  if (/\bthem\b/.test(t) && !/\bfrom them\b/.test(t)) return undefined;
  const order = /\b(?:order|book|place the order|get it|open the bill|mangwa\w*|kar do|le lo)\b/.test(t);
  const rest = t.replace(re, " ").replace(/\b(?:order|book|get|me|please|pls|i ll have|i want|can i get|lets|let s|just|ok|okay|yes|so|then|and|love it|great|the|one|wala|wali|something)\b/g, " ").replace(/\s+/g, " ").trim();
  return { rest, order };
}

/** The card a yes means: the offer we made last turn, else the pick on screen (sheet, answer, ring, hero). */
export function yesCard(tools: GuardedTools, current: () => OptionCard | undefined): OptionCard | undefined {
  const st = s24(tools.state);
  const turn = st.turn ?? 0;
  const live = (id?: string) => (id && tools.state.options.has(id) && tools.state.lastOptionIds.includes(id) ? ((tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === id) : undefined);
  if (st.offer && st.offer.turn === turn - 1) {
    const c = live(st.offer.optionId);
    if (c) return c;
  }
  if (st.pick && st.pick.turn === turn - 1) {
    const c = live(st.pick.optionId);
    if (c) return current() ?? c;
  }
  return current();
}

// ---------------------------------------------------------------------------
// After every reply: the pick, the closing offer, the forward chip (changes 1 and 7)
// ---------------------------------------------------------------------------

/**
 * The offer, said once at the end of a reply with a clear pick. Round 29 (Sahil): never pushy. It asks, and leaves
 * the other way open ("Would you like to order the X, or shall I suggest something else?"). A yes still opens the bill.
 */
export function offerLine(name: string): string {
  return `Would you like to order ${/^(?:the|a|an) /i.test(name) ? name : `the ${name}`}, or shall I suggest something else?`;
}

/** Round 29: the offer's two chips. "Order this" is the yes; "Something else" asks for another pick. */
export const FORWARD_CHIP = "Order this";
export const OTHER_CHIP = "Something else";
/** Round 29: the old forward chip, still read as a yes (saved conversations, older apps). */
const OLD_CHIP = /^(?:Yes, (?:open the bill|order it)|Order (?:this|it|that one)|Something else)$/i;

export interface Close24 {
  /** The card that is the clear pick of this reply (hero, single card, or the card it was about). */
  card?: OptionCard;
  /** Its short name for the offer ("Paneer Tikka Millet Burger", "Fish Tikka Biryani x2 + Kathal Dum Biryani x2 for 4"). */
  name?: string;
  /** A plain list with no clear pick: the card a yes would mean (the first), with no closing question. */
  list?: OptionCard;
  /** An answer about the cards on screen: the pick stands, no closing question. */
  quiet?: boolean;
  /** Claude wrote the words (hybrid or tool loop): keep them; the offer goes in `offer` and the chips only. */
  modelWords?: boolean;
}

/**
 * Round 24: end a reply that has a clear pick with one closing question ("Would you like to order the X, or shall I suggest something else?"),
 * record the offer so the yes does it, and lead the chips with the step toward the bill.
 * Not on a bill, a pay step, a question with options, a comparison, a "more" batch, or a reply already asking.
 */
export function closeReply(state: ConversationState, reply: AgentReply, close: Close24): AgentReply {
  const st = s24(state);
  const turn = st.turn ?? 0;
  st.offer = undefined;
  if (reply.confirmation || reply.act) {
    st.pick = undefined;
    return reply;
  }
  const card = close.card;
  if (!card) {
    if (close.list) st.pick = { optionId: close.list.optionId, name: close.list.headline, turn };
    else if (!reply.options?.length && !reply.highlight) st.pick = undefined;
    else if (st.pick) st.pick = { ...st.pick, turn };
    return reply;
  }
  const name = close.name ?? card.headline;
  st.pick = { optionId: card.optionId, name, turn };
  if (reply.ask || reply.compare || reply.restaurants?.length) return reply;
  // A "more" batch: its lead card is the pick, and the offer stands on it (chip and field; the words stay the batch's).
  if (reply.more) {
    st.offer = { kind: "bill", optionId: card.optionId, turn };
    const chips = [FORWARD_CHIP, OTHER_CHIP, ...(reply.suggestions ?? []).filter((x) => !OLD_CHIP.test(x))].slice(0, 4);
    return { ...reply, suggestions: chips, offer: { kind: "bill", optionId: card.optionId, question: offerLine(name) } };
  }
  // "… Want it? Left out anything with peanuts." ends on the question: the allergy line goes first.
  const moved = /^(.*\bWant it\?)\s+((?:Left out anything with [^.]+\.\s*)+)$/s.exec(reply.text);
  if (moved) reply = { ...reply, text: `${moved[1]!.replace(/\s*Want it\?$/, "")} ${moved[2]!.trim()} Want it?` };
  const asking = /\?\s*$/.test(reply.text);
  // Round 29 (Sahil, rule D): "The closest is X … Want it?" is the offer itself: its chips lead, and a yes orders it.
  if (asking && /\bWant it\?\s*$/.test(reply.text) && reply.pick === card.optionId) {
    st.offer = { kind: "bill", optionId: card.optionId, turn };
    const chips = [FORWARD_CHIP, OTHER_CHIP, ...(reply.suggestions ?? []).filter((s) => !OLD_CHIP.test(s))].slice(0, 4);
    return { ...reply, suggestions: chips, offer: { kind: "bill", optionId: card.optionId, question: "Want it?" } };
  }
  // Round 30: a reply that asks its own offer ("Top pick: X … Want one of these, or something else?"): the offer is its pick.
  if (asking && reply.offer?.kind === "bill" && reply.offer.optionId === card.optionId) {
    st.offer = { kind: "bill", optionId: card.optionId, turn };
    return reply;
  }
  // A dish answer stays the answer (short, word for word); the pick still stands for the yes.
  if (asking || reply.answer || close.quiet) return reply;
  const line = offerLine(name);
  // "Tap to order, or say "order it"." says the same thing as the offer: the offer replaces it.
  reply = { ...reply, text: reply.text.replace(/\s*Tap (?:one |it )?to order(?:, or say "order it")?\.\s*$/, "").replace(/\s*Tap (?:one |it )?to order(?:, or say "order it")?\.(?=\s)/, "") };
  // Said once per pick: the same offer twice in a row is a repeated sentence (R5). The yes still works.
  const chips = [FORWARD_CHIP, OTHER_CHIP, ...(reply.suggestions ?? []).filter((s) => !OLD_CHIP.test(s))].slice(0, 4);
  st.offer = { kind: "bill", optionId: card.optionId, turn };
  if (st.lastOffer?.line === line && st.lastOffer.turn === turn - 1) {
    // Still on the table from last turn: not said again (R5), but the chip and the offer stand. The empty question
    // tells the app not to show or speak it again either.
    st.lastOffer = { line, turn };
    return { ...reply, suggestions: chips, offer: { kind: "bill", optionId: card.optionId, question: "" } };
  }
  st.lastOffer = { line, turn };
  const spoken = reply.spoken ? spokenClose(reply.spoken, name, line) : undefined;
  if (close.modelWords) return { ...reply, suggestions: chips, offer: { kind: "bill", optionId: card.optionId, question: line } };
  return { ...reply, text: `${reply.text} ${line}`, ...(spoken ? { spoken } : {}), suggestions: chips, offer: { kind: "bill", optionId: card.optionId, question: line } };
}

/** Closers the advisor ends a spoken line with; the offer replaces them (one question, never "Want the other two?"). */
const CLOSERS = /\s*(?:Want (?:to hear about )?the other \w+\?|Or one of the two below[.?]|Others are below\.|Two more below if you'd like a choice\.|There's one more below\.|\d+ more below\.|Want the details\?|Say something else for another\.)\s*$/;

function spokenClose(spoken: string, name: string, line: string): string {
  const base = spoken.replace(CLOSERS, "");
  // Already asking something ("Same again?"): that question is the offer; never two questions.
  if (/\?\s*$/.test(base)) return base;
  // Spoken stays short (220 characters): the full question, then a shorter one, then the shortest.
  for (const q of [name.length > 40 ? "" : line, "Would you like to order it, or shall I suggest something else?", "Would you like to order it?"]) {
    if (q && `${base} ${q}`.length <= 220) return `${base} ${q}`;
  }
  return `${base} Want it?`;
}

/**
 * Round 24 (0019 #9): the whole order in one sentence. "Same as last time for 2, pay by UPI", "biryani for 2 and pay
 * with UPI": the sentence carries a pay step. The bill opens, then the UPI sheet, and it stops at the PIN.
 */
export function saysPayToo(raw: string): boolean {
  const t = words20(raw);
  if (!/\b(?:pay|paying)\b/.test(t)) return false;
  // Something to order besides the pay words.
  const rest = t.replace(/\b(?:and |then |, )?(?:pay|paying)(?: (?:by|with|via|using|through|on|from))?(?: (?:upi|gpay|google pay|phonepe|paytm|bhim))?(?: (?:app|now|it|please))?\b/g, " ").replace(/\b(?:and|then|please|ok|okay)\b/g, " ").trim();
  // "yes, pay by UPI", "ok then pay with gpay": only a yes besides the pay words is the pay path, not a new order.
  const restWords = rest.split(/\s+/).filter(Boolean);
  if (restWords.every((w) => YES_WORDS.has(w) || /^(?:now|bill|the|it|this|my|order)$/.test(w))) return false;
  return restWords.length >= 1 && /\b(?:pay|paying) (?:by|with|via|using|through) (?:upi|gpay|google pay|phonepe|paytm|bhim)\b|\band pay\b|\bthen pay\b|\bpay (?:by|with|via) upi\b/.test(t);
}

/** The bill line when the same sentence also asked to pay: the UPI sheet opens next, at the PIN. */
export function payNextLine(name: string): string {
  return `Opening the bill for ${/^(?:the|a|an) /i.test(name) ? name : `the ${name}`}, then UPI: pick your app and type your PIN. Nothing is charged until you do.`;
}

// ---------------------------------------------------------------------------
// Short replies act on the pick on screen (change 2)
// ---------------------------------------------------------------------------

const QTY: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, do: 2, teen: 3, char: 4, ek: 1 };

/**
 * "same but 2", "2 of those", "same x2", "do wala": the pick on screen, that many. Returns the words the existing
 * quantity path reads ("make it 2"), or undefined.
 */
export function sameButN(raw: string): string | undefined {
  const t = words20(raw);
  const m = /^(?:(?:ok|okay|yes|haan|and)\s+)?(?:(?:the )?same(?: one| thing| again)?|this|that|this one|that one|it)\s*(?:but |, |x ?|times |for |\* ?)?(\d{1,2}|two|three|four|five|six)(?: (?:of them|times|plates?|please|pls))?$/.exec(t) ?? /^(\d{1,2}|two|three|four|five|six) (?:of (?:those|these|them|that|it)|(?:more )?(?:like that|same))$/.exec(t);
  if (!m) return undefined;
  const n = /^\d+$/.test(m[1]!) ? Number(m[1]) : QTY[m[1]!];
  return n && n >= 1 && n <= 20 ? `make it ${n}` : undefined;
}

/**
 * "no wait, make it 4" after a card planned for 2 people: 4 people, not 4 of the card. "make it 3" on a card for
 * one stays a quantity (the existing path). Leading "no", "wait", "actually" are dropped. A question is never an edit.
 */
export function headCountEdit(raw: string, people: number | undefined): string | undefined {
  if (/\?/.test(raw) || (people ?? 1) < 2) return undefined;
  const t = words20(raw);
  const lead = t.replace(/^(?:(?:no+|nah|wait|actually|hmm+|arre|sorry|oh|ok|okay)\s+)+/, "");
  const m = /^(?:make it|change (?:it )?to|now) (\d{1,2})(?: (?:people|persons|of us|log))?$/.exec(lead);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n >= 1 && n <= 20 ? `make it ${n} people` : undefined;
}

/** Proteins and diets: "not chicken, mutton" is the same kind with the other one ("mutton biryani"). */
const PROTEIN = /^(?:veg|vegetarian|nonveg|non veg|egg|chicken|mutton|lamb|goat|fish|prawn|prawns|paneer|tofu|soya|mushroom|keema|beef|pork)$/;

/**
 * "no not masala, plain" with a Masala Dosa on screen: the same dish, the other way ("plain dosa"). "no not chicken,
 * mutton" on a chicken biryani: "mutton biryani". "not the egg one, chicken" on an Egg Roll: "chicken roll". The kind
 * is the thread's food (`kind`) or the head word of the pick's name. A spice word is never swapped here (the spice
 * path has it); the diet and allergens are still enforced in code on the new search.
 */
export function variantSwap(raw: string, pickName: string | undefined, kind?: string): string | undefined {
  if (!pickName) return undefined;
  const t = words20(raw).replace(/\bnon[ -]?veg(?:etarian)?\b/g, "nonveg");
  const W = "((?!but\\b|i\\b)[a-z]+(?: (?!but\\b|i\\b|the\\b|a\\b)[a-z]+)?)";
  const m1 = new RegExp(`^(?:(?:no|nah|nope|nahi|actually|arre|sorry|wait)\\s+)*(?:not|no|nahi|without)\\s+(?:the\\s+|a\\s+)?${W}\\s+(?:but\\s+|i want\\s+|make it\\s+|give me\\s+|get\\s+)?(?:a\\s+|the\\s+)?((?:non )?[a-z]+)(?:\\s+(?:one|wala|wali|please|instead))?$`).exec(t);
  const m2 = /^(?:(?:no|nah|actually)\s+)?(?:the |a )?((?:non )?[a-z]+)(?: one| wala)?,? (?:and )?not (?:the |a )?([a-z]+)(?: one| wala)?$/.exec(t);
  const m = m1 ? [m1[1], m1[2]] : m2 ? [m2[2], m2[1]] : undefined;
  if (!m) return undefined;
  // "no kanda bhaji" is a refusal of a dish; "no not masala, plain" has a break (or a "but") before the new word.
  if (m1 && !/[,;.!—–-]/.test(raw) && !/\b(?:but|i want|make it|give me|get|instead)\b/.test(t)) return undefined;
  const a = m[0]!.replace(/\s+(?:one|wala|wali|ones)$/, "").trim();
  const b = m[1]!.replace(/^non /, "");
  if (!a || !b || a === b) return undefined;
  // A question ("why not the first one?") or a card by its place is never a swap.
  if (/\b(?:why|what|how|which|who|when|where|kya|kyun|kaun|first|second|third|last|other|top|bottom|previous|next)\b/.test(`${a} ${b}`)) return undefined;
  // An allergen or "no onion" is a refusal the guard and the exclusion path own, never a swap ("no dairy pls").
  if (/\b(?:dairy|milk|lactose|nuts?|peanuts?|cashews?|almonds?|tree nuts?|gluten|wheat|soy|sesame|shellfish|prawns?|crab|lobster|seafood|mustard|celery|onions?|garlic|jain|allerg\w*|ghee|butter|cheese|cream)\b/.test(a) && !/^butter$/.test(a) || /^(?:pls|plz|please|thanks|thank|thx|na|yaar|bro|ok|okay)$/.test(b)) return undefined;
  if (/^(?:spicy|hot|mild|medium|sweet|cheap|costly|expensive|cold|this|that|it|one|more|less|too|so|very|now|later|today|tonight|tomorrow|yet|sure|really|hungry|bad|good|that s|thats|light|lighter|healthy|healthier|cheaper|spicier|milder|hotter|bigger|smaller|else|other|different|quick|quicker|faster|fast)$/.test(b) || /^(?:this|that|it|one|the one|now|really|sure|spicy|hot|mild)$/.test(a) || /\b(?:something|anything|kuch|nothing|else)\b/.test(a)) return undefined;
  const name = pickName.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const low = name.toLowerCase();
  const head = (kind && /^[a-z ]{3,20}$/.test(kind) ? kind : low.split(" ").filter((w) => !/^(?:combo|box|meal|pcs|plate|half|full|regular|large|small|mini)$/.test(w)).pop()) ?? "";
  const inName = new RegExp(`\\b${a}\\b`).test(low);
  // A protein or diet, or a word that is not in the name: the kind with the new word ("mutton biryani", "plain dosa").
  if (PROTEIN.test(b) || PROTEIN.test(a) || !inName) {
    if (!head || head === b || !inName && !kind && !PROTEIN.test(b) && b.length < 3) return undefined;
    return `${b === "nonveg" ? "non veg" : b} ${head}`.replace(/\s+/g, " ").trim();
  }
  const out = low.replace(new RegExp(`\\b${a}\\b`), b).replace(/\s+/g, " ").trim();
  // "Butter Chicken", "not butter, tikka": "chicken tikka" (the protein leads, as menus name it).
  const two = out.split(" ");
  return two.length === 2 && two[0] === b && PROTEIN.test(two[1]!) ? `${two[1]} ${b}` : out;
}

// ---------------------------------------------------------------------------
// Recover instead of "didn't catch" (change 8)
// ---------------------------------------------------------------------------

/**
 * A line we could not read, with a clear pick on screen: act on the best guess (the pick) and offer two ways on,
 * the bill first. `food` is what the thread is about ("burger"); "picks" or nothing means no food word.
 */
export function recoverReply(name: string, food: string | undefined, optionId: string): AgentReply {
  const f = food && !/^(?:picks?|options?|food|it)$/i.test(food) ? food.replace(/ picks?$/, "") : "";
  const more = f ? `Show 3 more ${/s$/.test(f) ? f : `${f}s`}` : "Show 3 more";
  const the = /^(?:the|a|an) /i.test(name) ? name : `the ${name}`;
  const line = `${f ? `Still on ${food}: would you like to order ${the}` : `Let's stay with ${the}. Would you like to order it`}, or shall I ${more.charAt(0).toLowerCase()}${more.slice(1)}?`;
  return { text: line, highlight: optionId, suggestions: [FORWARD_CHIP, more] };
}

/** Round 24 (0019 #10): "Show 3 more" names the food on screen ("Show 3 more burgers"); no food word: unchanged. */
export function moreChip(food: string | undefined): string {
  const f = (food ?? "").trim().toLowerCase();
  if (!f || f.length > 24 || /^(?:your pick|anything|picks?|food|dishes|options?)$/.test(f)) return "Show 3 more";
  return `Show 3 more ${/(?:s|ies)$/.test(f) || / /.test(f) && /s$/.test(f) ? f : /(?:sh|ch|x)$/.test(f) ? `${f}es` : `${f}s`}`;
}

// ---------------------------------------------------------------------------
// Past orders (change 6)
// ---------------------------------------------------------------------------

/**
 * "the burger I had last time", "same biryani as before", "that paneer thing I ordered": the customer points at a
 * past order by its food. Returns the food words, or undefined. A day ("on Friday") is the reorder path's.
 */
export function pastMention(raw: string): string | undefined {
  const t = words20(raw);
  if (/\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|yesterday)\b/.test(t)) return undefined;
  const m = /^(?:(?:i want|give me|get me|order|can i get|i ll have|bring)\s+)?(?:the |that |same |my )?([a-z][a-z0-9 ]{2,40}?) (?:that )?(?:i|we) (?:had|ordered|got|ate|liked|loved)(?: (?:last time|before|earlier|last week|the other day|recently|from you|here))?$/.exec(t)
    ?? /^(?:(?:i want|give me|get me|order)\s+)?(?:the )?same ([a-z][a-z0-9 ]{2,40}?) (?:as|like) (?:last time|before|last week)$/.exec(t);
  if (!m) return undefined;
  const food = m[1]!.replace(/^(?:the|that|a|an|same|my)\s+/, "").replace(/\s+(?:thing|one|dish)$/, "").trim();
  if (!food || /^(?:it|this|that|what|thing|one|order|food|stuff)$/.test(food)) return undefined;
  return food;
}

/** The one line about a past order ("You had the X from Y on 19 Dec"), always labelled sample data. */
export function pastLine(dishName: string, kitchen: string, when: string): string {
  return `You had the ${dishName} from ${kitchen} on ${when} (sample data).`;
}

/** End of turn: the turn counter this module reads. */
export function endTurn(state: ConversationState, turns: number): void {
  s24(state).turn = turns;
}
