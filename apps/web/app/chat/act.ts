// Round 19 (decision 0014): order by conversation, up to the PIN. What the screen does with a reply's `act`
// or with words said while a bill is open. Pure, no React, unit-tested (test/round19.test.ts).
// Nothing here can pay: the most it does is open the UPI sheet. The PIN is only ever typed by the customer.
import type { AgentReply } from "@newworld/orders/types";

export type Act = NonNullable<AgentReply["act"]>;
export type UpiApp = "A" | "B" | "C";

/** A card on screen that an order act can name. */
export interface ActCard {
  msgId: string;
  optionId: string;
  /** Sold out, or another card of its answer was already chosen. */
  closed?: boolean;
}

/** The newest unpaid bill in the conversation, open or folded. */
export interface ActBill {
  id: string;
  state: "default" | "paying" | "paid" | "expired";
  /** Shown as the bill sheet right now (not folded, not closed). */
  open: boolean;
  requoting?: boolean;
  /** confirmBy as epoch ms: after this the quote is stale. */
  confirmByMs: number;
}

export type ActPlan =
  /** Exactly what tapping that card's Order does. */
  | { do: "order"; msgId: string; optionId: string }
  /** Exactly what the Pay tap does, with the app chosen when one was said (the sheet opens at the PIN step). */
  | { do: "pay"; billId: string; app?: UpiApp }
  /** The bill is folded or stale: price it again and show it. Pay waits for the customer to see the new total. */
  | { do: "reopen"; billId: string }
  | { do: "nothing"; why: "no_card" | "card_closed" | "no_bill" | "busy" };

export function planAct(act: Act, ctx: { cards: ActCard[]; bill?: ActBill | null; now: number }): ActPlan {
  if (act.kind === "order") {
    // Newest first: the same optionId can only be on one card, but a re-sent answer keeps the latest.
    const hit = [...ctx.cards].reverse().find((c) => c.optionId === act.optionId);
    if (!hit) return { do: "nothing", why: "no_card" };
    if (hit.closed) return { do: "nothing", why: "card_closed" };
    return { do: "order", msgId: hit.msgId, optionId: hit.optionId };
  }
  const b = ctx.bill;
  if (!b || b.state === "paid") return { do: "nothing", why: "no_bill" };
  if (b.state === "paying" || b.requoting) return { do: "nothing", why: "busy" };
  // Never pay a stale or folded bill: re-quote rules hold (decision 0014, "Unchanged guards").
  if (!b.open || b.state === "expired" || b.confirmByMs < ctx.now) return { do: "reopen", billId: b.id };
  return { do: "pay", billId: b.id, app: act.app };
}

/**
 * Words that mean "pay" while a bill is open, read locally so the sheet opens at once.
 * "pay", "pay now", "okay let's pay", "no, let's pay", "proceed", "checkout", "pay with UPI", "pay with app A",
 * "use B", "app C". Leading fillers ("okay", "no", "yes", "so", "haan") and a trailing "please" / "now" are
 * ignored. Returns null for anything else (a question about the bill goes to the agent).
 */
export function payIntent(text: string): { app?: UpiApp } | null {
  // Round 30 (review): a question ("pay?", "no, pay?") is asked about paying, never an ask to pay.
  if (/\?\s*$/.test(text)) return null;
  // Round 30 (Sahil): said three times, a phone hands over "Pay. Pay. Pay." as one turn: one ask, said again.
  let s = saidOnce(norm(text));
  // Fillers before the ask and after it: "no, let's pay", "okay so let's pay now please".
  const lead = /^(?:ok(?:ay)?|okey|alright|all right|right|yes|yeah|yep|yup|no|nope|nah|so|then|now|well|haan|ha|ji|theek hai|thik hai|accha|achha|cool|great|fine|perfect|sure) /;
  let refused = false;
  for (let i = 0; i < 4 && lead.test(s); i++) {
    if (/^(?:no|nope|nah) /.test(s)) refused = true;
    s = s.replace(lead, "");
  }
  s = s.replace(/ (?:please|pls|now|then|ji|na|yaar)$/, "").replace(/ (?:please|pls)$/, "").trim();
  // Round 30 (review): "no pay" alone may be "don't pay"; "no, let's pay" is still a pay.
  if (refused && /^(?:pay|pay it|pay now)$/.test(s)) return null;
  const app = s.match(/^(?:(?:let'?s |i'?ll |i will |i want to |i'?d like to )?(?:pay|go)(?: it)?(?: now)? )?(?:with |using |via |through |on |by )?(?:upi )?(?:app|application) ([abc])$/)
    ?? s.match(/^(?:use|choose|pick|select|open) (?:upi )?(?:app )?([abc])$/);
  if (app) return { app: app[1]!.toUpperCase() as UpiApp };
  const pay =
    /^(?:let'?s |lets |i'?ll |i will |i want to |i wanna |i'?d like to |let me |can i |go ahead and |please )?(?:pay|pay now|pay it|pay for it|pay the bill|do the payment|make (?:the )?payment|pay(?: with| using| via| by| through)? upi|proceed|proceed to (?:pay|payment|checkout)|check ?out|go to (?:pay|payment|checkout)|place (?:the |my )?order|confirm and pay|complete (?:the )?(?:order|payment))$/;
  if (pay.test(s) || /^(?:take me to|go to|open) (?:the )?(?:payment|payments|upi|checkout)(?: page| screen)?$/.test(s) || /^(?:pay karo|pay kar do|payment karo|paise de do)$/.test(s)) return {};
  return null;
}

const norm = (text: string) => text.toLowerCase().replace(/[’‘`]/g, "'").replace(/[.!?।,]/g, " ").replace(/\s+/g, " ").trim();

/**
 * Round 30 (review): the bare pay words a phone may hear with low confidence and still be trusted (a bill open):
 * "pay", "pay now", "ok pay", "haan pay", "pay karo", "pay kar do", said once or again. Never after a "no", never a
 * question, never an app letter, "proceed", "checkout" or "place the order": those keep "Did you say…?".
 */
export function barePay(text: string): boolean {
  if (/\?\s*$/.test(text)) return false;
  const s = saidOnce(norm(text)).replace(/^(?:ok|okay|haan|ha|ji|yes|yeah) /, "");
  return /^(?:pay|pay now|pay karo|pay kar do)$/.test(s);
}

/**
 * "pay pay pay" -> "pay", "pay now pay now" -> "pay now": the same words said again in one turn (phones join
 * utterances). Anything that is not an exact repeat is returned as it is.
 */
export function saidOnce(s: string): string {
  const w = s.split(" ").filter(Boolean);
  for (let k = 1; k <= w.length / 2; k++) {
    if (w.length % k) continue;
    if (w.every((x, i) => x === w[i % k])) return w.slice(0, k).join(" ");
  }
  return s;
}

/**
 * A spoken or typed PIN ("1 2 3 4", "my pin is 4321"). Never used, never echoed on screen: the customer is
 * told to type it on the keypad (decision 0014).
 */
export function looksLikePin(text: string): boolean {
  const s = text.toLowerCase().trim();
  const digitsOnly = s.replace(/[\s,.-]/g, "");
  if (/^\d{4,6}$/.test(digitsOnly)) return true;
  return /\b(pin|upi pin)\b/.test(s) && /\d/.test(s);
}

/** What the voice bar shows while listening: a PIN-like line has its digits hidden ("my pin is ••••"). */
export function maskPin(text: string): string {
  return text && looksLikePin(text) ? text.replace(/\d/g, "•") : text;
}

/** Where the UPI sheet opens: at the PIN step when the customer already named the app, else at the app list. */
export function upiStartStep(app?: UpiApp): "app" | "pin" {
  return app ? "pin" : "app";
}

/** Round 24: what the voice says as the UPI sheet opens after a bill (decision 0014: the PIN is only typed). */
export function upiLine(app?: UpiApp): string {
  return app ? `Opening UPI with app ${app}. Type your PIN on the keypad.` : "Opening UPI. Pick your app, then type your PIN.";
}

const squash = (t: string) => t.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'₹ ]+/g, " ").replace(/\s+/g, " ").trim();

/** Round 24: the line on screen already says this sentence (ignoring case and punctuation). */
export function hasSentence(text: string, sentence: string): boolean {
  const q = squash(sentence);
  return !!q && squash(text).includes(q);
}

/**
 * Round 24 (0019): the spoken reply ends with the offer question, said exactly once.
 * Round 37 (Sahil: "Shall I get X? Shall I get X?", "Any of these? Would you like to order…?"): a line that already
 * asks something is never given a second, closing question. At most one question per reply.
 */
export function offerOnce(say: string, question: string): string {
  const q = question.trim();
  if (!q) return say;
  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const base = say.replace(new RegExp(`\\s*${esc}`, "gi"), "").trim();
  if (asksAlready(base)) return base;
  return base ? `${base} ${q}` : q;
}

/** Round 37: the line already holds a question (a "?" anywhere: Genie asks at most one). */
export function asksAlready(text: string): boolean {
  return /\?/.test(text);
}

/**
 * Round 37 (Sahil: "I asked for a thali" opened the Full Maharashtrian Thali's details and Genie said nothing): words
 * open a card's details on their own only when they clearly select it: the card's whole dish name ("the masala dosa
 * from Vidyarthi", "Full Maharashtrian Thali"), or "the <word> one" / "open the <word>" with a word only that card has.
 * A dish word that is also the request ("thali"), a correction ("I asked for…", "I said…", "not…", "actually…") or a
 * longer sentence is Genie's to answer: it goes as a turn.
 */
export function selectsCardByName(said: string, dishNames: readonly string[], uniqueWords: readonly string[]): boolean {
  const t = squash(said);
  if (!t || t.split(" ").length > 8) return false;
  if (/\b(asked|ask|said|say|told|meant|mean|wanted|want|not|no|actually|instead|forget|wrong|but|why|how|what|other|another|more|else)\b/.test(t)) return false;
  const whole = dishNames.map((n) => squash(n.replace(/\([^)]*\)/g, " "))).filter((n) => n.split(" ").length >= 2);
  if (whole.some((n) => ` ${t} `.includes(` ${n} `))) return true;
  const sel = /^(?:(?:open|show(?: me)?|see|details(?: of| for)?|tell me about)\s+)?(?:the|that)\s+([a-z' ]+?)\s+one$|^(?:open|show(?: me)?|see|details(?: of| for)?|tell me about)\s+(?:the|that)\s+([a-z' ]+)$/.exec(t);
  const picked = (sel?.[1] ?? sel?.[2])?.split(" ") ?? [];
  return picked.length > 0 && picked.some((w) => uniqueWords.includes(w));
}
