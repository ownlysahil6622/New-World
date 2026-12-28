// Round 30 (Sahil): up to three option cards per answer. The top pick first and primary, the other two as
// smaller rows (round 12/13/16 anatomy). Pure, no React, unit-tested (test/round30.test.ts).

/** An answer shows at most this many cards at once (hero + two rows); "Show more" adds the rest. */
export const MAX_SHOWN = 3;

/**
 * How many of a new answer's cards are on screen. Every card the agent sent, up to three; a "more" batch and a
 * count ask ("show me 5") show all of theirs. A one-pick with a single card shows that one.
 */
export function shownCount(n: number, r: { more?: boolean; count?: number }): number {
  if (n <= 0) return 0;
  if (r.more || r.count) return n;
  return Math.min(MAX_SHOWN, n);
}

/**
 * The line keeps at most two sentences, plus a third when it is the closing question:
 * "Top pick: X. Also Y and Z. Want one of these, or something else?"
 */
export function keepQuestion(full: string, cut: string): string {
  const rest = full.slice(cut.length).trim();
  const q = rest.match(/^[^.!?]*\?(?=\s|$)/)?.[0];
  return q ? `${cut} ${q}`.trim() : cut;
}

const low = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");

/**
 * What the voice says for an answer. The agent's short `spoken` line, unless the line on screen names the other
 * picks and `spoken` does not: then the whole line, so a listener hears all three names.
 */
export function voicedLine(spoken: string | undefined, line: string, otherNames: readonly string[]): string {
  if (!spoken) return line;
  const names = otherNames.map(low).filter(Boolean);
  const inLine = names.filter((n) => low(line).includes(n));
  if (!inLine.length) return spoken;
  return inLine.every((n) => low(spoken).includes(n)) ? spoken : line;
}

/**
 * "Order this" (chip, typed or said) orders the top pick, unless the customer tapped another card of this
 * answer since it arrived (opened its details or made it the main pick): then that card.
 */
export function orderThisTarget(cardIds: readonly string[], tapped?: string, offered?: string): string | undefined {
  if (tapped && cardIds.includes(tapped)) return tapped;
  if (offered && cardIds.includes(offered)) return offered;
  return cardIds[0];
}
