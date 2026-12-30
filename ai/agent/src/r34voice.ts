// Round 34, Part 4 (Liang): sound natural. The last pass on every reply, after the gate and the money layers.
//
// Sahil's rules: one to three short sentences and one question; never the same wording twice in a row; the
// customer's language (Hinglish in, Hinglish out); a warning once per dish or chat; only menu facts.
//
// It never adds a dish, a price or a fact: it merges, cuts and re-words sentences that are already there, from facts
// the reply's own cards carry. Safety facts (an allergy said this turn, a closest that misses a wish, an over amount)
// are never cut.

import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { word } from "./r32words.ts";
import { spokenOf } from "./common23.ts";
import { spokenPrices } from "./r31money.ts";

interface V34 {
  /** Allergen sets already said this chat ("shellfish", "dairy|egg"). */
  allergySaid?: string[];
  /** "(sample data)" already said this chat. */
  sampleSaid?: boolean;
}
const v34 = (state: object): V34 => {
  const s = state as { v34?: V34 };
  s.v34 ??= {};
  return s.v34;
};

/** Sentences, split at . ? ! before a space and a capital, ₹, a digit or a quote (a decimal like 4.6 is not an end). */
export function split34(text: string): string[] {
  return text.split(/(?<=[.?!])\s+(?=[A-Z₹"(0-9])/).map((x) => x.trim()).filter(Boolean);
}
/** The bench's own way to count (a full stop, ! or ? before a space or the end). */
function count34(text: string): number {
  const s = text.replace(/(\d)\.(\d)/g, "$1,$2").replace(/\b(e\.g|i\.e|vs|Rs|approx|no)\./gi, "$1");
  return s.split(/[.!?]+(?=\s|$)/).map((x) => x.trim()).filter((x) => /[a-z0-9]/i.test(x)).length;
}
const qCount = (t: string) => (t.match(/\?/g) ?? []).length;
const lower1 = (x: string) => (/^(?:I\b|I'|[A-Z]{2})/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));
const noStop = (x: string) => x.replace(/[.]\s*$/, "");

const ALLERGY = /^Left out anything with ([^.]+)\.$/;
// Allergen names stay in English in Hinglish too (as menus and the customer's own words say them).
const ALLERGY_HI = {} as Record<string, string>;
const PRICE_ONLY = /^(?:It's |That's |It is )?(₹[\d,]+(?:\.\d+)?)(?: in total| all in|, everything included| total)(?:, (rated \d(?:\.\d)?(?: by [\d,]+ people)?))?\.$/;
const COUNT_OPENER = /^(?:Yes, )?[\d,]+ [a-z][a-z -]* (?:near you|nearby)(?: right now)?\.$/i;
const CUT = [
  /^These are (?:veg|vegan|jain|under ₹[\d,]+(?:\.\d+)?(?: in total)?|for \w+|all [^.]+)(?:, (?:veg|vegan|jain|for \w+))*\.$/i,
  /^(?:Only one fits|\d+ fit)(?: for \w+)?\.$/,
  /^(?:Here (?:it is|they are)|Here you go)\.$/,
];

/** The customer's line is Hinglish (the talk layer's reading, kept on the chat). */
export interface Voice34Opts {
  hi: boolean;
  /** An allergy was said this turn: its note is news and stays whole. */
  allergyNews?: boolean;
  /** The kind of turn, for the closing question (a confirm already asks its own). */
  kind?: "pick" | "other";
}

/** Sound natural: merge, cut, one question, the customer's language. */
export function voice34(state: object, reply: AgentReply, o: Voice34Opts): AgentReply {
  if (!reply.text) return reply;
  const v = v34(state);
  // Joining bug: "…this week, and Left out anything with shellfish." reads as one clause ("…, nothing with shellfish.").
  let text = reply.text.replace(/!/g, ".").replace(/\.\.+/g, ".").replace(/,? and Left out anything with ([^.]+)\./g, ". Left out anything with $1.");
  let xs = split34(text);

  // "(sample data)" once per chat.
  // Only on picks: an answer or a compare about trust keeps its label every time.
  if (/\(sample data\)/.test(text) && reply.options?.length && !reply.compare && !reply.answer) {
    if (v.sampleSaid) xs = xs.map((x) => x.replace(/\s*\(sample data\)/g, ""));
    v.sampleSaid = true;
  }
  // Openers and fillers that only repeat the cards or the list ("Yes, 103 momos dishes near you.").
  xs = xs.filter((x, i) => !(i === 0 && xs.length > 1 && COUNT_OPENER.test(x)) && !CUT.some((re) => re.test(x) && xs.length > 1));
  // "every fee is included" is said by "in total".
  xs = xs.map((x) => x.replace(/; every fee is included\./, ".").replace(/, every fee is included\./, "."));

  // The price never stands alone: merged into the sentence before it ("Try the X from Y, ₹139 in total.").
  for (let i = 1; i < xs.length; i++) {
    const m = PRICE_ONLY.exec(xs[i]!);
    if (m && /\.$/.test(xs[i - 1]!) && !/₹/.test(xs[i - 1]!)) {
      xs[i - 1] = `${noStop(xs[i - 1]!)}, ${m[1]} in total${m[2] ? `, ${m[2]}` : ""}.`;
      xs.splice(i, 1);
      i--;
    }
  }
  // "X could work." + "It's ₹N in total, rated N." already merged above: "X could work, ₹N in total, rated N."

  // "Still no rice." folds into the pick ("…, no rice"): the no list is still said, in the same sentence.
  for (let i = 0; i < xs.length; i++) {
    const m = /^Still no ([^.]+)\.$/.exec(xs[i]!);
    if (!m || xs.length < 2) continue;
    const host = i + 1 < xs.length && /\.$/.test(xs[i + 1]!) ? i + 1 : i > 0 && /\.$/.test(xs[i - 1]!) ? i - 1 : -1;
    if (host < 0) continue;
    xs[host] = `${noStop(xs[host]!)}, ${o.hi ? `${m[1]} nahi` : `no ${m[1]}`}.`;
    xs.splice(i, 1);
    i--;
  }
  // The saved-allergy note: once per chat for a set (again when a new allergy is said), folded into the pick.
  const ai = xs.findIndex((x) => ALLERGY.test(x));
  if (ai >= 0) {
    const set = ALLERGY.exec(xs[ai]!)![1]!;
    const key = set.split(/, | or /).sort().join("|");
    const said = (v.allergySaid ??= []).includes(key);
    if (said && !o.allergyNews) xs.splice(ai, 1);
    else {
      v.allergySaid = [...v.allergySaid, key];
      // Folded only into a one-dish sentence: after "the X …, or the Y …" it would read as Y's alone.
      const host = ai > 0 && /\.$/.test(xs[ai - 1]!) && !/,? or (?:the )?[A-Z]/.test(xs[ai - 1]!) ? ai - 1 : -1;
      const words = o.hi ? `${set.split(/, | or /).map((a) => ALLERGY_HI[a] ?? a).join(" ya ")} wala kuch nahi` : `nothing with ${set}`;
      if (host >= 0 && !o.allergyNews) {
        xs[host] = `${noStop(xs[host]!)}, ${words}.`;
        xs.splice(ai, 1);
      } else if (o.hi) xs[ai] = `${cap1(words)}.`;
      else if (!o.allergyNews) xs[ai] = `None has ${set}.`;
    }
  }

  // One question: the last one is the one answered; earlier closers of ours go.
  const qs = xs.filter((x) => /\?$/.test(x));
  if (qs.length > 1) {
    const last = qs.at(-1)!;
    xs = xs.filter((x) => !/\?$/.test(x) || x === last || !CLOSER.test(x));
    const again = xs.filter((x) => /\?$/.test(x));
    if (again.length > 1) xs = xs.map((x) => (/\?$/.test(x) && x !== again.at(-1) ? x.replace(/\?$/, ".") : x));
  }

  // The food types near you, said with no question: one simple question to pick (Part 2: open asks).
  if (/^Most are .+\.$/.test(xs[0] ?? "") && xs.length === 1) xs.push("Which sounds good?");
  // Cards on screen, no question: one closing question, in turn, in the customer's language.
  const cards = !!reply.options?.length && !reply.compare && !reply.confirm && !(reply as { confirmation?: unknown }).confirmation && !reply.act;
  // (Pushed only if the reply stays within three sentences: a safety or can't-confirm note is never cut for it.)
  const wantsCloser = cards && !xs.some((x) => /\?$/.test(x)) && !reply.wait;

  // Over three: a reason-only middle sentence goes first (the card shows it); news stays.
  if (count34(xs.join(" ")) > 3) {
    const drop = xs.findIndex((x, i) => i > 0 && i < xs.length - 1 && REASON_ONLY.test(x));
    if (drop > 0) xs.splice(drop, 1);
  }
  // Hinglish in, Hinglish out: the fixed English lines said in Hinglish.
  if (o.hi) xs = xs.map(hinglish34);

  // Still over three: a short acknowledgement joins the next sentence ("Vegan it is: try the …").
  const joinAck = (): boolean => {
    if (xs.length < 2 || /\?$/.test(xs[1]!)) return false;
    const ack = /^(?!Here\b|That\b|It\b)[^.?]{1,40}(?:it is|then|sure|, then|, toh|theek hai|zaroor)\.$/.test(xs[0]!) && !NEWS.test(xs[1]!);
    // A short opener ("Here are three more.", "Teen aur dekhiye.") joins too, unless the next sentence is news.
    const opener = MORE_OPENER.test(xs[0]!) && !NEWS_START.test(xs[1]!);
    if (!ack && !opener) return false;
    const head = noStop(xs[0]!);
    // "…, toh" + "Mera pick: …" reads "…, toh mera pick: …" (never two colons).
    xs.splice(0, 2, /:/.test(xs[1]!) || /, toh$/.test(head) ? `${head} ${lower1(xs[1]!)}` : `${head}: ${lower1(xs[1]!)}`);
    return true;
  };
  if (count34(xs.join(" ")) > 3) joinAck();
  // Still over three: a reason-only middle sentence goes (the card shows it); news stays.
  if (count34(xs.join(" ")) > 3) {
    const drop = xs.findIndex((x, i) => i > 0 && i < xs.length - 1 && REASON_ONLY.test(x));
    if (drop > 0) xs.splice(drop, 1);
  }

  // Exactly one question (Sahil's rule): the closer fits in three sentences, or the acknowledgement folds into the
  // pick to make room, or the last sentence ends as the question ("…pyaaz nahi hai, chalega?"). No note is cut.
  if (wantsCloser) {
    const n = count34(xs.join(" "));
    const last = xs.length - 1;
    if (n < 3) xs.push(word(state, "after", o.hi));
    // Exactly three: a closing note ("The menu can't confirm…", "Menu se pakka nahi…") ends as the question;
    // otherwise the acknowledgement folds into the pick to make room. Longer answers are left as they are.
    else if (n === 3 && NOTE_END.test(xs[last]!)) xs[last] = `${noStop(xs[last]!)}, ${o.hi ? "chalega" : "is that okay"}?`;
    else if (n === 3 && joinAck()) xs.push(word(state, "after", o.hi));
    // Still no question: a sentence the cards already show goes ("Rated 4.5.", "3 fit for one, …", "Every pick
    // here is rated 4 or more"), then the closer; failing that, the last sentence ends as the question.
    if (!xs.some((x) => /\?$/.test(x))) {
      while (count34(xs.join(" ")) >= 3) {
        const i = xs.findIndex((x) => CARD_SHOWS.test(x));
        if (i < 0) break;
        xs.splice(i, 1);
      }
      const i = xs.length - 1;
      // A news sentence ("It has no paneer.") is never turned into a question: the closer goes after it.
      if (count34(xs.join(" ")) < 3 || NEWS.test(xs[i]!) || /^Why light:/.test(xs[i]!) || /\b(?:no|not|nahi|without|bina|contains)\b/i.test(xs[i]!) || !/\.$/.test(xs[i]!)) xs.push(word(state, "after", o.hi));
      else xs[i] = `${noStop(xs[i]!)}, ${o.hi ? "chalega" : "okay"}?`;
    }
  }

  text = xs.join(" ").replace(/\s+/g, " ").trim();
  if (text === reply.text) return reply;
  return { ...reply, text, ...(reply.spoken ? { spoken: spokenPrices(spokenOf(text)) } : {}) };
}

// News keeps its own sentence (a closest, a miss, a closed kitchen, a limit said back).
const NEWS = /^(?:Nothing|No |None|Only|Every|I can't|I couldn't|Sorry)|\b(?:closest|over your|under your|can't|cannot|couldn't|isn't|doesn't|closed|opens|later than)\b/;
// Facts every card already shows: the first to go when a reply needs room for its one question.
const CARD_SHOWS = /^(?:Rated \d(?:\.\d)?\.|(?:\d+|Only one|Ek hi cheez) fits?(?: for \w+)?(?:, [^.]+)?\.|Every pick here is rated [^.]+\.|Yahan har pick ki rating [^.]+\.|Ek hi cheez fit hoti hai[^.]*\.)$/;
// A closing note that can end as the question.
const NOTE_END = /^(?:The menu can't confirm it has no .+|Menu se pakka nahi keh sakte ki isme .+ nahi hai)\.$/;
// The "more" pool's openers (Jony), in both languages: these join the pick that follows.
const MORE_OPENER = /^(?:Here are \w+ more|Here's another \w+|\w+ more(?: for you)?|A few more options|\w+ aur dekhiye|Yeh rahe \w+ aur|Kuch aur options|\w+ naye|Aur \w+ yeh rahe)\.$/i;
const NEWS_START = /^(?:Nothing|No |None|Only|Every|I can't|I couldn't|Sorry)/;
const cap1 = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const CLOSER = /^(?:Want it\?|Want one of these\??|Want that instead\?|Does that sound good\?|Shall I get it\?|How does that sound\?|Shall I send it home\?|Would that be okay\?|Is that your kind of thing\?|Kaisa laga\?|Aur bataun\?|Mangwa doon\?|Chalega\?|Ghar bhej doon\?|Aapke type ka hai\?|Want to hear more\?)$/;
const REASON_ONLY = /^(?:Rated \d(?:\.\d)?[^.]*|It's (?:their|the) (?:top seller|most ordered)[^.]*|[\d,]+ people rate it[^.]*|At the heat you asked for|These are for \w+|Every pick here is [^.]+|New totals are on the cards)\.$/;

/** The fixed English lines a Hinglish customer still gets, said in Hinglish. Names and prices stay as they are. */
export function hinglish34(x: string): string {
  const t = reasonsHi(x)
    .replace(/^Does that sound good\?$|^How does that sound\?$|^Is that your kind of thing\?$/, "Kaisa laga?")
    .replace(/^Shall I get it\?$|^Want it\?$|^Shall I get that one\?$/, "Mangwa doon?")
    .replace(/^Want that instead\?$/, "Yeh chalega?")
    .replace(/^Shall I send it home\?$/, "Ghar bhej doon?")
    .replace(/^Want one of these\??$/, "Inmein se koi chalega?")
    .replace(/^Under (₹[\d,]+(?:\.\d+)?)(?: in total)?, then([.:])/, "$1 ke andar, toh$2")
    .replace(/^For (\d+), then([.:])/, "$1 logon ke liye, toh$2")
    .replace(/^Rated (\d(?:\.\d)?)\+?, then([.:])/, "$1+ rating wale, toh$2")
    .replace(/^Here's something new([.:])/, "Yeh kuch naya hai$1")
    .replace(/^Still on ([^:]+): want 3 more, or something milder\?$/, "Abhi bhi $1: 3 aur dikhaun, ya kuch kam teekha?")
    .replace(/^(?!Here\b|That\b|This\b|It\b)([A-Z][\w -]{0,30}) it is([.:])/, "$1, theek hai$2")
    .replace(/^([A-Z][\w -]{0,30}), then([.:])/, "$1, toh$2")
    .replace(/^(.+?) could work, (₹[\d,]+(?:\.\d+)?) in total(?:, rated (\d(?:\.\d)?))?/, (_m, d: string, p: string, r?: string) => `${d} try kijiye, total ${p}${r ? `, rating ${r}` : ""}`)
    .replace(/^Try the (.+?) from ([^,]+?)((?:, [^,₹]+)*), (₹[\d,]+(?:\.\d+)?) in total/, "$2 ka $1 try kijiye$3, total $4")
    .replace(/^My pick is the (.+?) from ([^,]+?)((?:, [^,₹]+)*), (₹[\d,]+(?:\.\d+)?) in total/, "Mera pick: $2 ka $1$3, total $4")
    .replace(/^Go for the (.+?) from ([^,]+?)((?:, [^,₹]+)*), (₹[\d,]+(?:\.\d+)?) in total/, "$2 ka $1 lijiye$3, total $4")
    .replace(/^([^:.?]+?) from ([^:.?]+): /, "$2 ka $1: ")
    .replace(/^How about the (.+?)\? (₹[\d,]+(?:\.\d+)?), everything included/, "$1 kaisa rahega? Total $2, sab milake")
    .replace(/, nothing with ([^.?]+)([.?])$/, (_m, a: string, end: string) => `, ${a.split(/, | or /).map((w) => ALLERGY_HI[w] ?? w).join(" ya ")} wala kuch nahi${end}`)
    .replace(/, or (.+?) or (.+?)\. Want it\?$/, ", ya $1 ya $2. Mangwa doon?")
    .replace(/\. Want it\?$/, ". Mangwa doon?")
    .replace(/^(.+?) doesn't have (?:a |an )?([^.]+)\.$/, "$1 mein $2 nahi hai.")
    .replace(/^Add (.+?) instead\?$/, "$1 le lein?")
    .replace(/^Here it is: /, "Yeh raha: ")
    .replace(/^([A-Z][\w ]{0,24}), sure([.:])/, "$1, zaroor$2")
    .replace(/^Added (.+?)\.$/, "$1 add kar diya.")
    .replace(/^With (.+?), that comes to (₹[\d,]+(?:\.\d+)?)(?: in total| all in)?, (₹[\d,]+(?:\.\d+)?) over your (₹[\d,]+(?:\.\d+)?)\.$/, "$1 ke saath total $2 hai, aapke $4 se $3 zyada.")
    .replace(/^That comes to (₹[\d,]+(?:\.\d+)?)(?: in total| all in)?, (₹[\d,]+(?:\.\d+)?) over your (₹[\d,]+(?:\.\d+)?)\.$/, "Total $1 hai, aapke $3 se $2 zyada.")
    .replace(/^Want it anyway\?$/, "Phir bhi mangwa doon?")
    .replace(/^Now (₹[\d,]+(?:\.\d+)?) in total\.$/, "Ab total $1.")
    .replace(/^Now for (\d+)\.$/, "Ab $1 logon ke liye.")
    .replace(/^About (.+?) to you\.$/, "Lagbhag $1 mein pahunch jayega.")
    .replace(/^Most are (.+)\.$/, "Zyada tar $1 hain.")
    .replace(/^Which sounds good\?$/, "Kya mann hai?");
  return hinglishMore34(t);
}

const P = String.raw`₹[\d,]+(?:\.\d+)?`;
/** Part 4 polish: the rest of the fixed English lines a Hinglish chat met on the dev set (names and prices kept). */
function hinglishMore34(x: string): string {
  return x
    // Picks without a price ("Go for the X from Y, reasons."), and "I'd go with".
    .replace(/^(?:Try|Go for) the (.+?) from ([^,]+?)((?:, (?:[^,₹.]|\d\.\d)+)*)\.$/, "$2 ka $1 try kijiye$3.")
    .replace(/^(?:My pick is|I'd go with) the (.+?) from ([^,]+?)((?:, (?:[^,₹.]|\d\.\d)+)*)\.$/, "Mera pick: $2 ka $1$3.")
    .replace(new RegExp(`^I'd go with the (.+?) from ([^,]+?)((?:, [^,₹]+)*), (${P}) in total`), "Mera pick: $2 ka $1$3, total $4")
    .replace(/^(?:Try|Go for) the (.+?) from ([^,]+?), /, "$2 ka $1 try kijiye, ")
    .replace(/^Best for you: (.+?), (₹[\d,]+(?:\.\d+)?) in total\.$/, "Aapke liye best: $1, total $2.")
    .replace(/^Every pick here is rated (\d(?:\.\d)?) or more( \(sample data\))?\.$/, "Yahan har pick ki rating $1 ya usse zyada hai$2.")
    .replace(/^New totals are on the cards\.$/, "Naye total cards par hain.")
    .replace(/^(.+?) kitchens near you are closed now\.$/, "Aas-paas ke $1 kitchen abhi band hain.")
    .replace(/^The earliest opens at ([\d:]+)\.$/, "Sabse pehla $1 baje khulega.")
    .replace(new RegExp(`^Open now nearby: (.+?) at ([^,]+), (${P}) in total\\.$`), "Abhi khula hai: $2 ka $1, total $3.")
    .replace(/^Still on ([^:]+): would you like to order the (.+?), or shall I show (\d+) more [^?]+\?$/, "Abhi bhi $1: $2 order karun, ya $3 aur dikhaun?")
    .replace(/^Milder: no spice now\.$/, "Kam teekha: ab bilkul spice nahi.")
    .replace(/^(Milder|Spicier): (mild|medium|hot|spicy|very spicy) spice now\.$/, (_m, d: string, l: string) => `${d === "Milder" ? "Kam" : "Zyada"} teekha: ab ${({ mild: "halka", medium: "medium", hot: "teekha", spicy: "teekha", "very spicy": "bahut teekha" } as Record<string, string>)[l]} spice.`)
    .replace(/^Milder: (.+)\.$/, "Kam teekha: $1.")
    .replace(/^Spicier: (.+)\.$/, "Zyada teekha: $1.")
    .replace(new RegExp(`^Want it, or change the (${P}) limit\\?$`), "Mangwa doon, ya $1 ki limit badlein?")
    .replace(/^It's (Jain|veg|vegan|non-veg|eggetarian)\.$/i, "Yeh $1 hai.")
    .replace(/^None has (.+)\.$/, "Kisi mein $1 nahi hai.")
    .replace(/^No ([\w -]{2,24}), toh([.:])/i, "$1 nahi, toh$2")
    .replace(/^No ([\w -]{2,24})\.$/, "$1 nahi.")
    .replace(/^Let's stay with the (.+)\.$/, "$1 hi rakhte hain.")
    .replace(/^([A-Z][\w -]*(?:, [\w -]+)*), then: /, "$1, toh: ")
    .replace(new RegExp(`^(.+?) from ([^,]+), (${P}) in total, or (.+?) or (.+?)\\.`), "$2 ka $1, total $3, ya $4 ya $5.")
    .replace(/^Happy to open the bill for you; you pay by typing your UPI PIN yourself\.$/, "Bill khol deta hoon; UPI PIN aap khud daalenge.")
    .replace(/^Which dish should I order\?$/, "Kaunsa dish order karun?")
    .replace(/^(.+?) places near you, specialists first: (.+)\.$/, "Aas-paas ki $1 jagah, specialists pehle: $2.")
    .replace(/^Tap a place to see its menu\.$/, "Menu dekhne ke liye jagah par tap kijiye.")
    .replace(/^for (\d+): (\d+) ([\w-]+) (\w+?)s?, each feeds about (\d+)\./, "$1 logon ke liye: $2 $3 $4, har ek mein lagbhag $5 log.")
    .replace(/^The menu can't confirm it has no (.+)\.$/, "Menu se pakka nahi keh sakte ki isme $1 nahi hai.")
    .replace(/^How about the (.+?) from ([^,?]+)((?:, [^?]+)?)\?$/, "$2 ka $1 kaisa rahega$3?")
    .replace(/^Only one thing fits for one(?:, ([^:]+))?: every fee is included in the total\.$/, (_m, w?: string) => `Ek hi cheez fit hoti hai${w ? ` (${w})` : ""}, total mein sab shamil hai.`)
    .replace(/^That's every ([\w -]+?) near you: (\d+)\.$/, "Aas-paas ke $1 sab dikha diye: $2.")
    .replace(/^The last ([\w -]+?) near you\.$/, "Aas-paas ka aakhri $1.")
    .replace(/^The last (\d+) ([\w -]+?) near you\.$/, "Aas-paas ke aakhri $1 $2.")
    .replace(/^Something different, or help picking from these\?$/, "Kuch alag, ya inmein se chunne mein madad karun?")
    .replace(/^Still on ([^:]+): want help picking one, or something different\?$/, "Abhi bhi $1: ek chunne mein madad karun, ya kuch alag?")
    .replace(/^Want help picking one, or something different\?$/, "Ek chunne mein madad karun, ya kuch alag?")
    .replace(/^What are you in the mood for\?$/, "Kya khane ka mann hai?")
    .replace(/^Still no (.+)\.$/, "Abhi bhi $1 nahi.")
    .replace(/^No more ([\w -]+?)s?: that's all (\d+) near you\.$/, "Aur $1 nahi, sab dikha diye: aas-paas ke saare $2.")
    .replace(/^(?:Shall I look at|Want) ([\w -]+?) a bit over your budget(?: instead)?\?$/, "Budget se thoda upar ke $1 dekhun?")
    .replace(/^Shall I look at ([\w -]+?) a bit over your budget or (spicier|milder) ones too instead\?$/, (_m, f: string, h: string) => `Budget se thoda upar ke ${f}, ya ${h === "spicier" ? "zyada" : "kam"} teekhe bhi dekhun?`)
    .replace(/^It's (mild|not spicy|spicy) already, so it stays\.$/, "Yeh pehle se $1 hai, toh waise hi rahega.")
    .replace(/^For (\d+): (\d+|one) ([\w-]+) (\w+?)s?, (?:each|it) feeds about (\d+)\./, (_m, n: string, k: string, sz: string, f: string, e: string) => `${n} logon ke liye: ${k === "one" ? "ek" : k} ${sz} ${f}, har ek mein lagbhag ${e} log.`)
    .replace(/^Which matters more, rating or price\?$/, "Rating zyada zaroori hai ya price?")
    .replace(/^Your bill for the (.+) is open\.$/, "$1 ka bill khula hai.")
    // "Nothing fits" and "that's everything" (the bench reads the Hinglish claims like the English ones).
    .replace(new RegExp(`^Nothing fits under (${P})(?: in total)? near you right now; the closest is (.+?) at ([^,]+), (${P}) in total, (${P}) over your (${P})\\.$`), "$1 ke andar abhi kuch nahi hai; sabse paas $3 ka $2 hai, total $4, aapke $6 se $5 zyada.")
    .replace(new RegExp(`^No (.+?) under (${P})(?: in total)? near you right now; the closest is (.+?) at ([^,]+), (${P}) in total, (${P}) over your (${P})\\.$`), "$2 ke andar abhi koi $1 nahi hai; sabse paas $4 ka $3 hai, total $5, aapke $7 se $6 zyada.")
    .replace(new RegExp(`^Nothing fits (.+?), under (${P}); without the (${P}) limit, there's (.+?) from ([^,]+), (${P}) in total, (${P}) over your (${P})\\.$`), "$2 ke andar $1 abhi kuch nahi hai; limit hata dein toh $5 ka $4 hai, total $6, aapke $8 se $7 zyada.")
    .replace(new RegExp(`^Nothing rated (\\d(?:\\.\\d)?) or more comes in under (${P}) right now\\.$`), "$2 ke andar $1+ rating wala abhi kuch nahi hai.")
    .replace(new RegExp(`^There's the (.+?), rated (\\d(?:\\.\\d)?) at (${P}) in total, or the (.+?), rated (\\d(?:\\.\\d)?) at (${P})\\.`), "$1 hai, rating $2, total $3, ya $4, rating $5, $6.")
    .replace(new RegExp(`^Or, under (${P})(?: in total)?: the (.+?) from ([^,]+), (${P}) in total, without (.+)\\.$`), "Ya, $1 ke andar: $3 ka $2, total $4, bina $5 ke.")
    .replace(/^The (.+?), or the (.+?)\?$/, "$1, ya $2?")
    .replace(/^Only (.+?) has (.+?) open near you right now, so these are all theirs\.$/, "Abhi aas-paas sirf $1 ke $2 khule hain, isliye yeh sab unke hain.")
    .replace(/^(.+?) has no drinks, and I couldn't find a nearby kitchen with both\.$/, "$1 mein drinks nahi hain, aur aas-paas dono wala koi kitchen nahi mila.")
    .replace(new RegExp(`: under (${P}) in total at (${P})`), ": $1 ke andar, total $2")
    .replace(/^Say "pay" to pay with UPI, or tell me what to change\.$/, "UPI se pay karne ke liye \"pay\" boliye, ya bataiye kya badalna hai.")
    // Round 35: the light reason, from what the menu states.
    .replace(/^Why light: (.+)\.$/, (_m, x: string) => `Halka kyun: ${x.replace(/\bone portion \(([^)]+)\)/, "ek portion ($1)").replace(/\bone portion\b/, "ek portion").replace(/\btagged (light|healthy) on the menu\b/, "menu par $1 likha hai").replace(/^a (salad|soup|sandwich|bowl)\b/, "yeh $1 hai").replace(/ and /g, " aur ")}.`)
    .replace(/^That's already no spice\.$/, "Yeh pehle se bina spice ka hai.")
    .replace(/^In its place: the (.+?) from (.+)\.$/, "Uski jagah: $2 ka $1.");
}

/** The reasons a pick gives, in Hinglish (numbers and names as they are). */
function reasonsHi(x: string): string {
  return x
    .replace(/,? (?:their|the) (?:top seller|most ordered dish on their menu|most ordered)(?:,)? with ([\d,]+) orders this week/g, ", is hafte $1 orders, unka sabse zyada bikne wala")
    .replace(/,? what they sell most, with ([\d,]+) orders this week/g, ", is hafte $1 orders, unka sabse zyada bikne wala")
    .replace(/,? rated (\d(?:\.\d)?) by ([\d,]+) people/g, ", $2 logon ne $1 rating di")
    .replace(/,? ([\d,]+) people rate it (\d(?:\.\d)?)/g, ", $1 logon ne $2 rating di")
    .replace(/,? a place you've ordered from before/g, ", jahan se aap pehle mangwa chuke hain")
    .replace(/,? at the heat you asked for/g, ", aapke bataye teekhepan mein")
    .replace(/,? their top-rated dish at (\d(?:\.\d)?)/g, ", unka top-rated dish, rating $1")
    .replace(/,? (?:at )?your usual heat/g, ", aapke hamesha wale teekhepan mein")
    .replace(/, (veg|vegan|Jain), as you set/g, ", $1, jaisa aapne set kiya");
}

/**
 * Part 4 (understanding bugs): common Hinglish asks said the way the readers already know. Only whole-line shapes;
 * the reply's language still follows the customer's own words.
 */
export function understand34(raw: string): string | undefined {
  const t = raw.toLowerCase().replace(/[?.!,]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:umm|um|uh|hmm|achha|accha|ok|okay|bhai|yaar) /, "");
  if (/^(?:aur )?(?:kitna|kitni) (?:time|der|samay) (?:lagega|lagegi|lagta hai|hoga)(?: bhai| yaar| ji)?$|^kab tak (?:aayega|aa jayega|pahunchega|milega)(?: bhai| yaar| ji)?$/.test(t)) return "how long will it take?";
  if (/^(?:aaj )?(?:kya kya|kya) (?:hai|milega|mil sakta hai|available hai)(?: aaj| aaj kal| abhi)?$|^menu (?:mein )?kya (?:hai|hain)$/.test(t)) return "what do you have today?";
  const add = /^(?:koi|kuch|ek) ([a-z ]{2,24}?) (?:bhi )?(?:add|daal|dal) (?:karo|kar do|kardo|kijiye|do)$/.exec(t);
  if (add && !/^(?:aur|or)$/.test(add[1]!)) return `add a ${add[1]}`;
  if (/^ek aur (?:add )?(?:karo|kar do|kardo|de do|dijiye|chahiye)$/.test(t)) return "ek aur";
  return undefined;
}

// ---------------------------------------------------------------------------
// Part 4 audit: in a Hinglish chat every sentence is Hinglish, or only a dish or kitchen name with numbers.
const HI_W = new Set("hai hain chahiye kar karo karein kijiye lijiye dikhao dikhaun dekhiye batao bataun ke andar aur nahi nahin bhi wala wale wali mein kya accha achha acha haan bas shukriya mujhe khana mil jayega jayegi chalega kuch theek thik sirf wahi pehla pehle doosra dusra ek do teen ruko abhi baad log logon liye se ka ki ko pe par tak ji mat bina doon dun bhej aapke aapka aapki aap apna yahi yeh ye woh wo kaisa kaisi kaisa laga lagega zyada kam sasta hoga hogi diya kiya gaya daal lagbhag tarah badhiya mangwa mangwaun bolo toh rahega rahe raha isme inmein koi kaunsa lein pakka sakte keh sabse naye pasand aaya aapko mann chuke hain kab".split(" "));
const EN_W = new Set("the a an is are was it its this that i im i'm you your me my we our want please show get can could would some more with without for of and or not no only under over just like give make it's there here what which how about shall should will okay thanks".split(" "));

/** Sentences of a reply that are still English in a Hinglish chat (names of dishes and kitchens taken out first). */
export function englishSentences34(text: string, names: string[]): string[] {
  const sorted = [...new Set(names)].filter((n) => n.length > 2).sort((a, b) => b.length - a.length);
  return split34(text).filter((s) => {
    let t = s;
    for (const n of sorted) if (t.includes(n)) t = t.split(n).join(" ");
    const w = t.toLowerCase().replace(/[’']/g, "'").match(/[a-z']+/g) ?? [];
    const hi = w.filter((x) => HI_W.has(x)).length, en = w.filter((x) => EN_W.has(x)).length;
    return hi === 0 && en >= 1;
  });
}

const SAY36: Record<string, string> = { peanut: "peanuts", tree_nut: "tree nuts", dairy: "dairy", gluten: "gluten", egg: "egg", soy: "soy", sesame: "sesame", mustard: "mustard", fish: "fish", shellfish: "shellfish" };
/**
 * Round 36: the saved-allergy note for a reply built whole (r36.ts): "nothing with shellfish" once per chat for a
 * set, the same memory voice34 keeps, so no later reply says it again. Undefined when already said or none.
 */
export function allergyNote36(state: object, allergens: string[], hi: boolean): string | undefined {
  const words = [...new Set(allergens)].sort().map((a) => SAY36[a] ?? a.replace(/_/g, " "));
  if (!words.length) return undefined;
  const set = words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;
  const key = set.split(/, | or /).sort().join("|");
  const v = v34(state);
  if ((v.allergySaid ??= []).includes(key)) return undefined;
  v.allergySaid = [...v.allergySaid, key];
  return hi ? `${words.map((a) => ALLERGY_HI[a] ?? a).join(" ya ")} wala kuch nahi` : `nothing with ${set}`;
}
