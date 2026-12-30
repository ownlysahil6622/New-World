// Round 37 (decision 0033 #11): the one place a line becomes words for the voice. Chat.tsx's say() is the only caller
// of speak(), and it always goes through spokenLine(). Pure, no React, unit-tested (test/round37.test.ts).
//
// - Prices are said as "144 rupees" (Sahil), whatever the symbol: ₹144, Rs 144, Rs. 144, INR 144 or $144.
//   ("$144" came from the recogniser: Chrome and iOS write a spoken amount with "$". Read back to the customer
//   ("Did you say under $144?"), the voice said dollars.)
// - The bill line ("<Kitchen>. one sixty-five in total. Say pay, or tap Pay.") keeps its round 31 wording byte for
//   byte: { bill: true } runs the old speechOf unchanged.
// - Nothing to say is never said: an empty or symbol-only line comes back as "".
import { countsSaid, oneTotal, speechOf } from "./round31.ts";

const AMOUNT = String.raw`(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?`;
/** "$144", "Rs 144", "Rs. 144", "INR 144", "₹ 144" -> "₹144" (the one form the rest of the app reads). */
export function rupeeSign(text: string): string {
  return text.replace(new RegExp(String.raw`(?:\$|\bRs\.?|\bINR|₹)\s?${AMOUNT}`, "gi"), (_m, d: string) => `₹${d.replace(/,/g, "")}`);
}

/** Words the recogniser wrote with a "$" are rupees here: "under $200" -> "under ₹200". Nothing else changes. */
export function heardMoney(text: string): string {
  return text.replace(new RegExp(String.raw`\$\s?${AMOUNT}`, "g"), (_m, d: string) => `₹${d.replace(/,/g, "")}`);
}

/**
 * What the voice says for a line. Same clean-up as speechOf (one total, counts, no lists, no symbols), but every price
 * is "N rupees". With { bill: true }: exactly speechOf, the round 31 bill line.
 */
export function spokenLine(text: string, opts: { bill?: boolean } = {}): string {
  if (opts.bill) return speechOf(text);
  let s = countsSaid(oneTotal(rupeeSign(text)));
  s = s.replace(/₹\s?(\d+)(?:\s*rupees?\b)?/gi, (_m, d: string) => `${d} rupees`);
  s = s.replace(/\b(\d[\d,]*) rupees\b/gi, (_m, d: string) => `${d.replace(/,/g, "")} rupees`);
  s = s.replace(/\$/g, "");
  s = s.replace(/★\s?(\d(?:\.\d)?)/g, "rated $1");
  s = s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "").replace(/([.:?!,;])?\s*\n+\s*/g, (_m, p?: string) => (p ? `${p} ` : ". "));
  s = s.replace(/\s*[·|•]\s*/g, ", ");
  s = s.replace(/[✓✔✕✗→←↑↓…]/g, (c) => (c === "…" ? "." : ""));
  s = s.replace(/\s*[()]\s*/g, " ");
  s = s.replace(/\.{2,}/g, ".").replace(/([.?!]),/g, "$1").replace(/,\s*([.?!])/g, "$1").replace(/\s{2,}/g, " ");
  s = s.trim();
  return /[\p{L}\p{N}]/u.test(s) ? s : "";
}

/** The agent's `spoken` line when it has words, else the screen line. Raw: say() turns it into words. */
export function spokenOr(spoken: string | undefined, line: string): string {
  return spoken?.trim() ? spoken : line;
}

/**
 * Round 37: a voice turn always ends with something heard. When a reply's own branches said nothing (an empty
 * `spoken`, a line that cleaned up to nothing), this is said instead: the reply's first sentence, else a plain
 * pointer to the screen. Never empty.
 */
export function fallbackLine(words: string): string {
  const first = (words.trim().match(/^.*?[.!?](\s|$)/)?.[0] ?? words).trim();
  return spokenLine(first) ? first : "It's on your screen.";
}
