// Round 19 (research 0008 item 13): listen to the end. How long a pause ends a spoken turn.
// Pure, unit-tested (test/round19.test.ts). Used by voice.ts.

/** A pause this long after the last word ends the turn (--nw-silence-end). Was 1.4 s; it cut people off. */
export const SILENCE_MS = 1800;
/** When the sentence is clearly unfinished ("biryani under", "something with"), wait this long instead. */
export const UNFINISHED_MS = 3000;

/** Words a finished sentence does not end on. English, plus "aur" (and) and fillers. */
const UNFINISHED = /(?:^|\s)(and|with|under|below|but|or|the|for|a|an|some|like|about|to|of|also|plus|aur|um+|uh+|er+|hmm+)$/i;

/** True when what was heard so far ends on a word that needs more after it. */
export function soundsUnfinished(heard: string): boolean {
  const t = heard.trim().replace(/[\s,.…-]+$/u, "");
  // "pay with app A", "plan A", "vitamin A": a letter name, not the article.
  if (/\b(app|option|plan|upi)\s+a$/i.test(t)) return false;
  return !!t && UNFINISHED.test(t);
}

/** How long to wait in silence before the turn ends, given everything heard so far. */
export function endOfTurnMs(heard: string): number {
  return soundsUnfinished(heard) ? UNFINISHED_MS : SILENCE_MS;
}
