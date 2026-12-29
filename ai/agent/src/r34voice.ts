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
  /^These are (?:veg|vegan|jain|under ₹[\d,]+(?:\.\d+)?(?: in total)?|for \w+|all [^.]+)\.$/i,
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
  if (cards && !xs.some((x) => /\?$/.test(x)) && !reply.wait) xs.push(word(state, "after", o.hi));

  // Still over three: a short acknowledgement joins the next sentence ("Vegan it is: try the …").
  if (count34(xs.join(" ")) > 3 && xs.length >= 2 && /^(?!Here\b|That\b|It\b)[^.?]{1,40}(?:it is|then|sure|, then)\.$/.test(xs[0]!) && !/\?$/.test(xs[1]!) && !NEWS.test(xs[1]!)) {
    xs.splice(0, 2, `${noStop(xs[0]!)}: ${lower1(xs[1]!)}`);
  }
  // Still over three: a reason-only middle sentence goes (the card shows it); news stays.
  if (count34(xs.join(" ")) > 3) {
    const drop = xs.findIndex((x, i) => i > 0 && i < xs.length - 1 && REASON_ONLY.test(x));
    if (drop > 0) xs.splice(drop, 1);
  }

  // Hinglish in, Hinglish out: the fixed English lines said in Hinglish.
  if (o.hi) xs = xs.map(hinglish34);

  text = xs.join(" ").replace(/\s+/g, " ").trim();
  if (text === reply.text) return reply;
  return { ...reply, text, ...(reply.spoken ? { spoken: spokenPrices(spokenOf(text)) } : {}) };
}

// News keeps its own sentence (a closest, a miss, a closed kitchen, a limit said back).
const NEWS = /^(?:Nothing|No |None|Only|Every|I can't|I couldn't|Sorry)|\b(?:closest|over your|under your|can't|cannot|couldn't|isn't|doesn't|closed|opens|later than)\b/;
const cap1 = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const CLOSER = /^(?:Want it\?|Want one of these\??|Want that instead\?|Does that sound good\?|Shall I get it\?|How does that sound\?|Shall I send it home\?|Would that be okay\?|Is that your kind of thing\?|Kaisa laga\?|Aur bataun\?|Mangwa doon\?|Chalega\?|Ghar bhej doon\?|Aapke type ka hai\?|Want to hear more\?)$/;
const REASON_ONLY = /^(?:Rated \d(?:\.\d)?[^.]*|It's (?:their|the) (?:top seller|most ordered)[^.]*|[\d,]+ people rate it[^.]*|At the heat you asked for|These are for \w+|Every pick here is [^.]+)\.$/;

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
  return t;
}

/** The reasons a pick gives, in Hinglish (numbers and names as they are). */
function reasonsHi(x: string): string {
  return x
    .replace(/,? (?:their|the) (?:top seller|most ordered dish on their menu|most ordered)(?:,)? with ([\d,]+) orders this week/g, ", is hafte $1 orders, unka sabse zyada bikne wala")
    .replace(/,? what they sell most, with ([\d,]+) orders this week/g, ", is hafte $1 orders, unka sabse zyada bikne wala")
    .replace(/,? rated (\d(?:\.\d)?) by ([\d,]+) people/g, ", $2 logon ne $1 rating di")
    .replace(/,? ([\d,]+) people rate it (\d(?:\.\d)?)/g, ", $1 logon ne $2 rating di")
    .replace(/,? a place you've ordered from before/g, ", jahan se aap pehle mangwa chuke hain")
    .replace(/,? at the heat you asked for/g, ", aapke bataye teekhepan mein");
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
