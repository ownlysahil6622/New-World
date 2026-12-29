// Round 19 (research 0008 item 13): listen to the end. How long a pause ends a spoken turn.
// Pure, unit-tested (test/round19.test.ts, test/voice5.test.ts). Used by voice.ts.
import { fillerOnly, wordsOf } from "./echo.ts";

/** A pause this long after the last word ends the turn (--nw-silence-end). Was 1.4 s; it cut people off. */
export const SILENCE_MS = 1800;
/** When the sentence is clearly unfinished ("biryani under", "something with"), wait this long instead. */
export const UNFINISHED_MS = 3000;

/** Round 34: a lone unfinished word ("and", "mujhe", "with") gets this much more: the sentence has barely started. */
export const BARELY_STARTED_EXTRA_MS = 1500;

/** Words a finished sentence does not end on. English, plus "aur" (and) and fillers. */
const UNFINISHED = /(?:^|\s)(and|with|under|below|but|or|the|for|a|an|some|like|about|to|of|also|plus|aur|um+|uh+|er+|hmm+)$/i;
/**
 * Round 34 (Part 5, item 2): Hinglish connectors ("paneer ke", "dal ya", "matlab", "phir") and lead-ins
 * ("I want", "can you", "give me", "mujhe"). A connector counts only after another word: a bare "ya" is a yes.
 * "wala" after an ordinal or a pointer ("pehla wala", "ye wala") is a finished pick, not a half sentence.
 */
const CONNECTOR = /\s(ke|ka|ki|ya|wala|wali|matlab|phir|fir)$/i;
const PICKED_WALA = /\b(pehla|pahla|pehli|doosra|dusra|doosri|teesra|tisra|ek|do|teen|ye|yeh|woh|wo|vo|is|us|first|second|third|last|that|this)\s+(wala|wali)$/i;
const LEAD_IN = /(?:^|\s)(i want|i wanna|i would like|i'd like|can you|could you|can i|give me|get me|show me|mujhe|muje|mereko|i need)$/i;

/** True when what was heard so far ends on a word that needs more after it. */
export function soundsUnfinished(heard: string): boolean {
  const t = heard.trim().replace(/[\s,.…-]+$/u, "");
  // "pay with app A", "plan A", "vitamin A": a letter name, not the article.
  if (/\b(app|option|plan|upi)\s+a$/i.test(t)) return false;
  if (!t) return false;
  if (UNFINISHED.test(t) || LEAD_IN.test(t)) return true;
  return CONNECTOR.test(t) && !PICKED_WALA.test(t);
}

/** How long to wait in silence before the turn ends, given everything heard so far. */
export function endOfTurnMs(heard: string): number {
  if (!soundsUnfinished(heard)) return SILENCE_MS;
  // One unfinished word that is not a hesitation ("and", "mujhe"): one more 1.5 s.
  return wordsOf(heard).length < 2 && !fillerOnly(heard) ? UNFINISHED_MS + BARELY_STARTED_EXTRA_MS : UNFINISHED_MS;
}
