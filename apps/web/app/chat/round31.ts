// Round 31 (decision 0028, spec docs/design/0031-voice-agent-spec.md): the screen follows Sahil's voice spec.
// One price ("₹165 in total"), budgets read as totals, speech without symbols or lists, the confirm step after a
// yes, ordering for someone else, and "take your time". Pure, no React, unit-tested (test/round31.test.ts).
import type { AgentReply } from "@newworld/orders/types";

// ---------- Contract with the agent (Liang): additive fields, all optional ----------

/**
 * The reply as round 31 reads it. Old agents send none of these; the screen then falls back on the wording.
 * - `confirm`: this reply is the one-sentence confirm question after a yes ("One Mini Veg Biryani, two thirteen in
 *   total, to your home in Koramangala?"). No bill yet: the bill opens on the reply that carries `confirmation`
 *   (or `act: order`) after the customer says yes to this.
 * - `needs: "recipient"` is no longer read: delivery to someone else is cut this round (Steve, round 31 review).
 * - `wait: true`: the agent said "take your time". The mic does not open again until the customer taps.
 */
export type Reply31 = AgentReply & {
  confirm?: { optionId: string; qty?: number; totalPaise?: number; to?: string };
  wait?: boolean;
};

const endsWithQuestion = (s: string | undefined) => !!s && /\?\s*$/.test(s.trim());

/**
 * The reply is the confirm question, not the bill: follow it, never open the bill ahead of it.
 * True when the agent says so (`confirm`), or when an order act comes with a question ("…to your home?"):
 * a question waits for its answer.
 */
export function isConfirmAsk(r: Reply31): boolean {
  if (r.confirmation) return false;
  if (r.confirm) return true;
  return r.act?.kind === "order" && (endsWithQuestion(r.spoken) || endsWithQuestion(r.text));
}

/** The agent said "take your time": wait for the customer, never open the mic on its own. */
export function waitsForCustomer(r: Reply31): boolean {
  return r.wait === true || /\btake your time\b/i.test(`${r.text} ${r.spoken ?? ""}`);
}

// ---------- One price (0028 #3) ----------

/**
 * "₹119 (₹165 all in)" -> "₹165 in total"; "₹165 all-in" -> "₹165 in total"; "₹165 total, all in" -> "₹165 in total".
 * Text with one price already is left as it is. Never invents a number: only the all-in one is kept.
 */
export function oneTotal(text: string): string {
  return text
    .replace(/₹\s?[\d,]+(?:\.\d+)?\s*\(\s*(₹\s?[\d,]+(?:\.\d+)?)\s*(?:all[ -]in|in total|total)\s*\)/gi, "$1 in total")
    .replace(/\b[\d,]+ rupees,?\s+([\d,]+) rupees,? all[ -]in\b/gi, "$1 rupees in total")
    .replace(/(₹\s?[\d,]+(?:\.\d+)?)\s+total,?\s+all[ -]in\b/gi, "$1 in total")
    .replace(/(₹\s?[\d,]+(?:\.\d+)?|\b[\d,]+ rupees),?\s+all[ -]in\b/gi, "$1 in total")
    .replace(/\ball[ -]in total\b/gi, "total");
}

/**
 * The "Looking for" chip: a budget is the full amount payable (0028 #1). "under ₹200" -> "under ₹200 total".
 * A food-only budget ("food under ₹200", "item price under ₹200") is left as said.
 */
export function budgetTotal(facet: string): string {
  const f = facet.trim();
  if (/\b(total|food|item)\b/i.test(f)) return oneTotal(f).replace(/\bin total\b/i, "total");
  const all = f.match(/^((?:under|below|up ?to|within|max|less than)\s+₹\s?[\d,]+)(?:\s*all[ -]in)?$/i);
  return all ? `${all[1]} total` : f;
}

// ---------- Speech (spec §6: never symbols or lists; prices as words) ----------

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function under100(n: number): string {
  if (n < 20) return ONES[n]!;
  const t = TENS[Math.floor(n / 10)]!;
  return n % 10 ? `${t}-${ONES[n % 10]}` : t;
}

function under1000Formal(n: number): string {
  if (n < 100) return under100(n);
  const h = `${ONES[Math.floor(n / 100)]} hundred`;
  return n % 100 ? `${h} ${under100(n % 100)}` : h;
}

/**
 * A price the way a person says it: 165 -> "one sixty-five", 213 -> "two thirteen", 205 -> "two oh five",
 * 100 -> "one hundred", 99 -> "ninety-nine", 1200 -> "twelve hundred", 1250 -> "one thousand two hundred fifty".
 */
export function priceWords(n: number): string {
  n = Math.round(n);
  if (n < 0) return `minus ${priceWords(-n)}`;
  if (n < 100) return under100(n);
  if (n < 1000) {
    const h = ONES[Math.floor(n / 100)]!;
    const r = n % 100;
    if (!r) return `${h} hundred`;
    return r < 10 ? `${h} oh ${ONES[r]}` : `${h} ${under100(r)}`;
  }
  if (n < 10000 && n % 100 === 0 && n % 1000 !== 0) return `${under100(n / 100)} hundred`;
  if (n < 100000) {
    const th = `${under100(Math.floor(n / 1000))} thousand`;
    return n % 1000 ? `${th} ${under1000Formal(n % 1000)}` : th;
  }
  const lakh = `${under100(Math.floor(n / 100000))} lakh`;
  const rest = n % 100000;
  return rest ? `${lakh} ${priceWords(rest)}` : lakh;
}

const num = (s: string) => Number(s.replace(/,/g, ""));

const COUNT_WORD = /^(?:one|two|three|four|five|six|seven|eight|nine|ten|a|an|the)$/i;

/**
 * Counts the way a person says them (round 31 review: the voice read "x2" as "x two"): "Egg Biryani x2" ->
 * "two Egg Biryani", "2 × Veg Dum Biryani" -> "two Veg Dum Biryani", "Biryani ×2 + Naan x4" -> "two Biryani and four
 * Naan". A count with no name before it still never says "x": "make it x2" -> "make it two".
 */
export function countsSaid(text: string): string {
  const n = (d: string) => (Number(d) < 100 ? under100(Number(d)) : d);
  let s = text.replace(/\b(\d{1,2})\s*[×xX]\s+(?=[A-Za-z])/g, (_m, d: string) => `${n(d)} `);
  // A capitalised dish name right before the count: the count moves in front of it.
  s = s.replace(/((?:[A-Z][\w'’-]*)(?:\s+[A-Z][\w'’-]*)*)\s*(?:\s[xX]|×)\s?(\d{1,2})\b/g, (_m, name: string, d: string) => {
    const w = name.split(/\s+/);
    const lead = w[0] && COUNT_WORD.test(w[0]) && w.length > 1 ? `${w.shift()} ` : "";
    const said = `${lead}${n(d)} ${w.join(" ")}`.replace(/^(?:one|a|an) (?=[a-z]+(?:-[a-z]+)? [A-Z])/i, "");
    return /^[A-Z]/.test(lead) ? said.charAt(0).toUpperCase() + said.slice(1) : said;
  });
  s = s.replace(/(?:\s[xX]|×)\s?(\d{1,2})\b/g, (_m, d: string) => ` ${n(d)}`);
  return s.replace(/\s+\+\s+/g, " and ");
}

/**
 * What the voice actually says for a line: one total, prices in words, no "₹", no "·" or bullets, no "★".
 * "₹119 (₹165 all in) · 30 min" -> "one sixty-five in total, 30 min".
 */
export function speechOf(text: string): string {
  let s = countsSaid(oneTotal(text));
  s = s.replace(/₹\s?([\d,]+)(?:\.\d+)?/g, (_m, d: string) => priceWords(num(d)));
  s = s.replace(/\b([\d,]+) rupees\b/gi, (_m, d: string) => priceWords(num(d)));
  s = s.replace(/★\s?(\d(?:\.\d)?)/g, "rated $1");
  // A list becomes sentences: "- Poha\n- Upma" -> "Poha. Upma."
  s = s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "").replace(/([.:?!,;])?\s*\n+\s*/g, (_m, p?: string) => (p ? `${p} ` : ". "));
  s = s.replace(/\s*[·|•]\s*/g, ", ");
  s = s.replace(/[✓✔✕✗→←↑↓…]/g, (c) => (c === "…" ? "." : ""));
  s = s.replace(/\s*[()]\s*/g, " ");
  s = s.replace(/\.{2,}/g, ".").replace(/([.?!]),/g, "$1").replace(/,\s*([.?!])/g, "$1").replace(/\s{2,}/g, " ");
  return s.trim();
}

/** Round 31 (0028 #2): the agent's `spoken` line always wins when present (it names at most two). */
export function spokenFirst(spoken: string | undefined, line: string): string {
  return speechOf(spoken?.trim() ? spoken : line);
}

// ---------- Delivery to someone else: cut this round (Steve, round 31 review) ----------

/**
 * The key the round 31 recipient form used. Delivery to someone else is cut: the form is gone, and anything an earlier
 * build saved under this key is wiped on load (it used to survive reloads).
 */
export const RECIPIENT_KEY = "nw.recipient.v1";

// ---------- Round 31 review (Carmack): the bill on screen is the bill being talked about ----------

/** The shape of a transcript line these checks need (Chat.tsx's Msg narrows to it). */
export interface Line31 {
  id: string;
  kind: string;
  /** Agent lines from a reply carry its reply id; lines the screen adds itself (re-price, PIN refusal) do not. */
  rid?: string;
  text?: string;
}

/** Kinds that are an agent answer on screen: anything after the bill means the agent has moved on from it. */
const ANSWER_KINDS = new Set(["options", "dish", "close", "mention", "restaurants", "confirm"]);

/**
 * True when the bill is still the agent's latest word: nothing the agent said or showed came after it. Only then is a
 * spoken "pay" handled on the phone (it opens UPI for that bill). Otherwise ("Swapped… Good to go?", an answer to a
 * question) "pay" goes to the agent, which knows what is open.
 */
export function billIsLatest(list: readonly Line31[], billId: string): boolean {
  const at = list.findIndex((m) => m.id === billId);
  if (at < 0) return false;
  return !list.slice(at + 1).some((m) => (m.kind === "agent" && !!m.rid) || ANSWER_KINDS.has(m.kind));
}

/** The agent's "how to pay" question that comes with the bill: "Pay by UPI?", "Pay by UPI, like last time?", Hindi too. */
export function asksPayMethod(text: string | undefined): boolean {
  return !!text && /\?\s*$/.test(text.trim()) && /\b(?:pay(?:ing)? (?:by|with|via) upi|upi se pay)\b/i.test(text);
}

/**
 * The line the agent sent with this bill (the reply's own line, right above the card), when it asked how to pay and
 * nothing the agent said came after the bill.
 */
export function billAsksPayMethod(list: readonly Line31[], billId: string): boolean {
  const at = list.findIndex((m) => m.id === billId);
  if (at < 1 || !billIsLatest(list, billId)) return false;
  const line = list[at - 1]!;
  return line.kind === "agent" && !!line.rid && asksPayMethod(line.text);
}

/**
 * A bare answer to "Pay by UPI?": yes, haan, "UPI", "yes UPI", "ok". It goes to the agent, which sends the UPI request
 * (the PIN is still typed). Anything longer, or a question, is left to the usual handling.
 */
export function answersPayMethod(text: string): boolean {
  if (/\?\s*$/.test(text)) return false;
  // Round 33: "Yes. Yes. Yes, UPI." is one yes (repeats, or a second speaker echoing it).
  const s = text.toLowerCase().replace(/[’‘`]/g, "'").replace(/[.!,।]/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^((?:yes|yeah|yep|yup|ya|haan|ha|han|ji|ok|okay|sure)(?: (?:yes|yeah|yep|yup|ya|haan|ha|han|ji|ok|okay|sure))+)(?= |$)/, (m) => m.split(" ")[0]!);
  return /^(?:(?:yes|yeah|yep|yup|ya|haan|ha|han|ji|haan ji|ok|okay|sure|alright|theek hai|thik hai|correct|right)(?: (?:please|ji))?(?: (?:upi|by upi|with upi|upi please|upi is fine|upi only))?|(?:by |with |use )?upi(?: please| is fine| only)?|go ahead|do it|send it)$/.test(s);
}
