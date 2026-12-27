// Round 23 (decision 0017 §7): money and the pay moment. Owner: Liang.
// Fees and the total before a bill (from the quote of the card in question), "is the bill final?", payment
// methods answered honestly (UPI only in this prototype), the UPI app said by voice preselected (A, B or C; a
// real app name is never printed), one pre-pay recap line, and no browse chips while paying.
// Every ₹ is a quote's or the open bill's. Nothing here can pay: the PIN is typed by the customer.
import type { AgentReply, Bill, ConfirmationCard, OptionCard } from "@newworld/orders/types";
import { rupees, type GuardedTools } from "./guard.ts";
import { payIntent } from "./voice.ts";
import { current, etaWords, nameOf, norm, quoteOf, screen, type Ctx23, type Turn23 } from "./common23.ts";

export type MoneyKind = "fee" | "total" | "final" | "cash" | "methods";

const REAL_APPS = /\b(?:g ?pay|google ?pay|phone ?pe|paytm|bhim|amazon ?pay|cred|whatsapp ?pay|mobikwik|freecharge|super ?money|navi|airtel ?money|jio ?pay)\b/;

export function moneyAsk(raw: string): MoneyKind | undefined {
  const t = norm(raw);
  // Round 23 review: a per-person ask is the card question (r23a, "about ₹N each"), never the bill breakdown.
  if (/\bper (?:person|head|plate|pax)\b|\beach (?:person|of us)\b|\ba head\b|\bhar (?:ek|aadmi|banda)\b/.test(t)) return undefined;
  if (/\b(?:cash|cod|cash on delivery|pay on delivery|card|credit card|debit card|net ?banking|wallet)\b/.test(t) && /\b(?:pay|accept|take|can i|do you|is there|option|allowed|available|by|with|using)\b/.test(t)) return /\bcash|cod\b|on delivery/.test(t) ? "cash" : "methods";
  if (/\b(?:how can i pay|payment (?:options|methods|modes)|ways to pay|how do i pay|what payment)\b/.test(t)) return "methods";
  if (/\b(?:is|will) (?:the |this |that |my )?(?:bill|total|price|amount) (?:final|fixed|the final|change|go up|all in)\b|\bany (?:hidden|extra) (?:charges?|fees?|costs?)\b|(?<!\d\s?)\bfinal (?:bill|amount|price|total)\b(?! (?:of |is |under |below |upto |up to )?(?:rs\.? ?|₹)?\d)|\bwill (?:you|it) charge (?:more|extra)\b|\banything (?:else|extra) (?:to pay|added)\b/.test(t)) return "final";
  const q = /\?/.test(raw) || /^ (?:how much|what|whats|what s|is there|are there|any|tell me|kitna|kitne)\b/.test(t);
  if (q && /\b(?:delivery (?:fee|charge|charges|cost)|fees?|charges?|packaging|packing|platform fee|tax|taxes|gst)\b/.test(t)) return "fee";
  if (q && /\b(?:total|grand total|bill|how much (?:is it|is this|will it be|in total|altogether|all in)|kitna hua|total kitna)\b/.test(t)) return "total";
  return undefined;
}

function partsOf(b: Bill): string {
  return [`items ${rupees(b.itemTotalPaise)}`, `delivery ${rupees(b.deliveryFeePaise)}`, `packaging ${rupees(b.packagingFeePaise)}`, `taxes ${rupees(b.taxesPaise)}`, ...(b.platformFeePaise ? [`platform ${rupees(b.platformFeePaise)}`] : []), ...(b.creditPaise ? [`credit −${rupees(b.creditPaise)}`] : [])].join(", ");
}

function linesOf(lines: Array<{ name: string; qty: number }>): string {
  return lines.map((l) => `${l.qty} × ${l.name}`).join(", ");
}

export function moneyReply(ctx: Ctx23, kind: MoneyKind, conf: ConfirmationCard | undefined): Turn23 | undefined {
  const { tools } = ctx;
  const billChips = ["Pay now", "Change it"];
  if (kind === "cash" || kind === "methods") {
    const lead = kind === "cash" ? "Not in this prototype: we take UPI only, no cash on delivery." : "UPI only in this prototype: pick your UPI app and type your PIN.";
    return { reply: { text: `${lead} You only pay when you type your UPI PIN yourself.`, spoken: kind === "cash" ? "No cash on delivery here, UPI only. Nothing is charged until your PIN." : "UPI only. Nothing is charged until you type your PIN.", suggestions: conf ? billChips : screen(tools).length ? ["Order the first one", "Show more"] : ["Something light", "Biryani"] }, keep: true };
  }
  // With a bill open: its own numbers.
  if (conf) {
    const b = conf.bill;
    if (kind === "final") return { reply: { text: `Yes. ${rupees(b.grandTotalPaise)} is the whole bill (${partsOf(b)}); nothing is added later. Nothing is charged until you type your UPI PIN.`, spoken: `Yes, ${rupees(b.grandTotalPaise)} is final. Nothing is charged until your PIN.`.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees"), suggestions: billChips }, keep: true };
    return undefined; // fee and total with a bill: the existing bill answer (index.ts voiceTurn).
  }
  const card = current(ctx) ?? screen(tools)[0];
  const q = card ? quoteOf(tools, card) : undefined;
  if (!card || !q) {
    const t = kind === "fee" ? "Fees depend on the kitchen and how far it is. Pick a dish and I'll show its delivery fee and total; every card's price already includes them." : kind === "final" ? "There's no bill yet. When there is, its total is final: nothing is added later, and nothing is charged until you type your UPI PIN." : "There's no bill yet. Pick a dish and I'll give you its total, all in.";
    return { reply: { text: t, suggestions: ["Something light", "Biryani", "Surprise me"] } };
  }
  const b = q.bill;
  const name = nameOf(tools, card);
  const hl = { highlight: card.optionId };
  if (kind === "fee") {
    return { reply: { text: `For the ${name}: delivery ${rupees(b.deliveryFeePaise)}, packaging ${rupees(b.packagingFeePaise)}, taxes ${rupees(b.taxesPaise)}${b.platformFeePaise ? `, platform ${rupees(b.platformFeePaise)}` : ""}; ${rupees(b.grandTotalPaise)} all in. The card's price already includes them.`, spoken: `Delivery is ${rupees(b.deliveryFeePaise)}; ${rupees(b.grandTotalPaise)} all in.`.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees"), ...hl, suggestions: ["Order it", "Show more"] }, keep: true };
  }
  if (kind === "final") {
    return { reply: { text: `Yes. The ${name} is ${rupees(b.grandTotalPaise)} all in (${partsOf(b)}), and the bill will say the same. Nothing is charged until you type your UPI PIN.`, spoken: `Yes, ${rupees(b.grandTotalPaise)} is final. Nothing is charged until your PIN.`.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees"), ...hl, suggestions: ["Order it", "Show more"] }, keep: true };
  }
  return { reply: { text: `No bill yet. The ${name} comes to ${rupees(b.grandTotalPaise)} all in (${partsOf(b)}). Say "order it" to open the bill.`, spoken: `The ${name} is ${rupees(b.grandTotalPaise)} all in.`.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees"), ...hl, suggestions: ["Order it", "Show more"] }, keep: true };
}

/**
 * "Pay", "pay with app B", "pay with GPay" while a bill is open: one recap line from the open bill, the app
 * preselected when it is A, B or C (a real app name is never printed: "Pick your UPI app"), the PIN typed only.
 */
export function payReply(ctx: Ctx23, raw: string, conf: ConfirmationCard | undefined, lastText: string): Turn23 | undefined {
  if (!conf) return undefined;
  const pay = payIntent(raw, true);
  const t = norm(raw);
  const real = REAL_APPS.test(t) && /\b(?:pay|use|with|via|through|open)\b/.test(t);
  if (!pay && !real) return undefined;
  const app = pay?.app;
  const recap = `${linesOf(conf.lines)} from ${conf.restaurant.name}: ${rupees(conf.bill.grandTotalPaise)} all in, ${etaWords(conf)}.`;
  const again = /\b(?:Opening UPI|UPI is open)\b/.test(lastText) && !app;
  const text = again
    ? `UPI is open: pick your UPI app and type your PIN in the keypad. ${recap} Nothing is charged until you type your PIN.`
    : app
      ? `${recap} Opening UPI with app ${app}. Nothing is charged until you type your PIN in the keypad.`
      : `${recap} Opening UPI. Pick your UPI app, then type your PIN in the keypad. Nothing is charged until you do.`;
  const spoken = app ? `${rupees(conf.bill.grandTotalPaise)}. Opening app ${app}. Type your PIN to pay.` : `${rupees(conf.bill.grandTotalPaise)}. Pick your UPI app, then type your PIN.`;
  const reply: AgentReply = { text, spoken: spoken.replace(/₹(\d+(?:,\d+)*)/g, "$1 rupees"), act: { kind: "pay", ...(app ? { app } : {}) }, suggestions: ["Change it"] };
  return { reply, keep: true };
}

/** Pay-moment replies never carry browse chips (Show more, Milder, ...). */
export function payChips(reply: AgentReply): AgentReply {
  const pay = reply.act?.kind === "pay";
  const order = reply.act?.kind === "order" || !!reply.confirmation;
  if (!pay && !order) return reply;
  const browse = /^(?:show (?:\d+ )?(?:more|others?)|milder|spicier|cheaper|less spicy|why this\??|which is best for me\??|something (?:else|light|new)|surprise me|show 3 more|more like this)$/i;
  const kept = (reply.suggestions ?? []).filter((s) => !browse.test(s));
  return { ...reply, suggestions: pay ? ["Change it"] : kept.length ? kept : ["Pay now", "Change it"] };
}

export type { OptionCard };
