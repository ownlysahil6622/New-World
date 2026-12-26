// Round 23 (decision 0017 §7): the pay moment is calm. While the bill or the UPI sheet is open, or the reply is a
// pay act, no browse chips ("Show more", "Milder", "Which is best?") and no "Show 3 more": only the bill, its one
// recap line on the sheet's strip, and Pay. Pure, unit-tested (test/round23.test.ts).
import type { AgentReply } from "@newworld/orders/types";

export function isPayMoment(s: { billOpen: boolean; upiOpen: boolean; replyAct?: AgentReply["act"] }): boolean {
  return s.billOpen || s.upiOpen || s.replyAct?.kind === "pay";
}

/** A reply that opens or pays a bill speaks its recap in full (never cut to its first sentence). */
export function isRecapReply(reply: Pick<AgentReply, "confirmation" | "act" | "text">): boolean {
  const opensBill = !!reply.confirmation || reply.act?.kind === "pay" || reply.act?.kind === "order";
  // A recap names the money; "Good choice." on a tapped Order is not one (the strip keeps its own invitation).
  return opensBill && /₹\s?\d/.test(reply.text ?? "");
}
