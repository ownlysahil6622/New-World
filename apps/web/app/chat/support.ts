// "Fix it in one tap" (decision 0003, item 6): Werner's supportApi plus small helpers.
import { supportApi, type IssueKind, type ReportIssueResponse, type WalletResponse } from "../../lib/api";
import type { Bill } from "@newworld/orders/types";

export type { IssueKind };
export type ReportResult = ReportIssueResponse;
export type Wallet = WalletResponse;
export const support = supportApi;

/** Credit used on a bill (omitted when 0; the grand total is already after it). */
export const creditOf = (b: Bill): number => b.creditPaise ?? 0;

/** orderId -> credit given for it, from the wallet's entries. */
export function creditsByOrder(w: Wallet): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of w.entries) if (e.orderId && e.amountPaise > 0) out[e.orderId] = (out[e.orderId] ?? 0) + e.amountPaise;
  return out;
}
