// Round 30 (Sahil): up to three option cards per answer. The top pick first and primary, the other two as
// smaller rows (round 12/13/16 anatomy). Pure, no React, unit-tested (test/round30.test.ts).
// Round 36 (decision 0032 #6): up to six: the top pick as the hero plus up to five compact rows. Fewer exist, fewer show.

/** An answer shows at most this many cards at once (hero + five rows); "Show more" asks Genie for new ones. */
export const MAX_SHOWN = 6;

/** Round 36: what the "Show more" chip and button send. The agent reads it as "more options, none repeated". */
export const MORE_TEXT = "more options";

/**
 * How many of a new answer's cards are on screen. Every card the agent sent, up to six; a "more" batch and a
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
 * Round 30 (review): "Order this", "yes" or "haan" means the card the customer tapped since this answer arrived
 * (opened its details or made it the main pick), ordered on the screen exactly as its Order tap. Nothing tapped:
 * undefined, and the agent decides from its own offer (or asks, when it made none).
 */
export function tappedTarget(cardIds: readonly string[], tapped?: string | null): string | undefined {
  return tapped && cardIds.includes(tapped) ? tapped : undefined;
}
