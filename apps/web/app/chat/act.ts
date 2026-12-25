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
 * "pay", "pay now", "pay with UPI", "pay with app A", "use B", "app C". Returns null for anything else.
 */
export function payIntent(text: string): { app?: UpiApp } | null {
  const s = text.toLowerCase().replace(/[.!?।,]/g, "").replace(/\s+/g, " ").trim();
  const app = s.match(/^(?:(?:ok(?:ay)? )?(?:pay|go)(?: it)?(?: now)? )?(?:with |using |via |through |on |by )?(?:upi )?(?:app|application) ([abc])(?: please)?$/)
    ?? s.match(/^(?:use|choose|pick|select) (?:upi )?(?:app )?([abc])(?: please)?$/);
  if (app) return { app: app[1]!.toUpperCase() as UpiApp };
  if (/^(?:ok(?:ay)? )?(?:pay|pay now|pay it|pay for it|let'?s pay|go to pay|pay(?: with| using| via| by)? upi|proceed to pay(?:ment)?|make (?:the )?payment|place (?:the |my )?order)(?: please)?$/.test(s)) return {};
  return null;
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
