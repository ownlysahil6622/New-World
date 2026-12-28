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
 * - `needs: "recipient"`: the agent asked for another person's address and phone. The screen shows a small form.
 * - `wait: true`: the agent said "take your time". The mic does not open again until the customer taps.
 */
export type Reply31 = AgentReply & {
  confirm?: { optionId: string; qty?: number; totalPaise?: number; to?: string };
  needs?: "recipient";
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

/** The agent asked for someone else's delivery details. */
export function asksRecipient(r: Reply31): boolean {
  if (r.needs === "recipient") return true;
  if (r.options?.length || r.confirmation) return false;
  const t = `${r.text} ${r.spoken ?? ""}`;
  return /\baddress\b/i.test(t) && /\bphone\b/i.test(t) && /\b(their|his|her|that person'?s|the person'?s|whose)\b/i.test(t);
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

/**
 * What the voice actually says for a line: one total, prices in words, no "₹", no "·" or bullets, no "★".
 * "₹119 (₹165 all in) · 30 min" -> "one sixty-five in total, 30 min".
 */
export function speechOf(text: string): string {
  let s = oneTotal(text);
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

// ---------- Ordering for someone else (spec §5) ----------

export interface Recipient {
  name?: string;
  address: string;
  phone: string;
}

/** Device-only storage key. Never sent anywhere: the agent hears only that the details were added. */
export const RECIPIENT_KEY = "nw.recipient.v1";

/** Indian mobile, with or without +91 / 0, spaces or dashes. Returns the 10 digits, or null. */
export function phoneDigits(raw: string): string | null {
  const d = raw.replace(/[\s()-]/g, "").replace(/^(?:\+?91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** The form's check: an address of a few words and a valid phone. Name is optional. */
export function checkRecipient(r: { name?: string; address: string; phone: string }): { ok: true; value: Recipient } | { ok: false; field: "address" | "phone"; message: string } {
  const address = r.address.trim().replace(/\s+/g, " ");
  if (address.length < 8) return { ok: false, field: "address", message: "Add the full address: house, street and area." };
  const phone = phoneDigits(r.phone);
  if (!phone) return { ok: false, field: "phone", message: "Add a 10-digit mobile number." };
  const name = r.name?.trim().replace(/\s+/g, " ").slice(0, 60) || undefined;
  return { ok: true, value: { ...(name ? { name } : {}), address: address.slice(0, 200), phone } };
}

/** What the customer's turn says to the agent once the form is saved: no address, no phone, only the fact. */
export function recipientTurn(r: Recipient): string {
  return r.name ? `I've added ${r.name}'s address and phone.` : "I've added their address and phone.";
}

/**
 * Where the bill says it goes (Steve, round 31): a recipient saved for this order wins over the customer's own area.
 * The address itself is never shown or sent: only that it is saved on this phone.
 */
export function billDeliverTo(recipient: Pick<Recipient, "name"> | null | undefined, area: string): string {
  if (!recipient) return `to ${area}`;
  return `Delivering to ${recipient.name ? `${recipient.name}'s` : "their"} address · saved on this phone`;
}

/** The line the bubble shows after saving: the area and the last digits, never the whole number. */
export function recipientSummary(r: Recipient): string {
  const area = r.address.split(",").map((x) => x.trim()).filter(Boolean).slice(-2).join(", ");
  return `${r.name ? `${r.name} · ` : ""}${area} · phone ending ${r.phone.slice(-4)}`;
}
