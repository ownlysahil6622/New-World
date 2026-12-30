// Round 34 (Part 5, item 1): Genie must not hear its own voice as the customer.
// Pure helpers, unit-tested in test/voice5.test.ts. Used by voice.ts (recognition) and speech.ts.

/** Words heard within this long after Genie stopped speaking can still be its own voice (room echo, a late onend). */
export const ECHO_WINDOW_MS = 3000;
/** This share of the heard words found in what Genie said makes the heard text an echo. */
export const ECHO_SHARE = 0.7;

/** Lower case words, punctuation and ₹ dropped, Devanagari kept. */
export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Small words every line and every answer share; they never make a turn an echo on their own. */
const SMALL = new Set("i me my we a an the to for of in on at and or but is it its this that that's what with you your can could would will do did does no not yes ok okay please one some any".split(" "));

/**
 * True when what was heard is Genie's own line coming back through the mic: 70% or more of the heard words are in
 * the line it is saying (msSinceEnd 0) or said less than 3 s ago, AND every word that carries meaning is in it.
 * Round 37 (Sahil: "I asked for a thali" went unanswered): a quick answer re-uses Genie's small words ("I", "for",
 * "a") and the dish it just named, which made 4 of 5 words an "echo" and the turn was dropped in silence. A word of
 * the customer's own ("asked") now always keeps the turn. Nothing heard is never an echo.
 */
export function isEcho(heard: string, lastSpoken: string, msSinceEnd: number): boolean {
  if (msSinceEnd > ECHO_WINDOW_MS || msSinceEnd < 0) return false;
  const h = wordsOf(heard);
  const said = new Set(wordsOf(lastSpoken));
  if (!h.length || !said.size) return false;
  const meaning = h.filter((w) => !SMALL.has(w));
  if (!meaning.length || meaning.some((w) => !said.has(w))) return false;
  const hits = h.filter((w) => said.has(w)).length;
  return hits / h.length >= ECHO_SHARE;
}

/**
 * The customer talked over Genie: the transcript can start with Genie's own words ("two good options near you
 * stop show me more"). Drops the longest leading run of heard words that are all in the spoken line, but only
 * when what is left still holds words of the customer's own.
 */
export function stripEcho(heard: string, spoken: string): string {
  const said = new Set(wordsOf(spoken));
  if (!said.size) return heard.trim();
  const parts = heard.trim().split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < parts.length && wordsOf(parts[i]!).every((w) => said.has(w))) i++;
  return i > 0 && i < parts.length ? parts.slice(i).join(" ") : heard.trim();
}

/** Words that carry no request on their own: hesitations, "okay", stutters of them. */
const FILLER = new Set(["um", "umm", "ummm", "uh", "uhh", "uhm", "er", "erm", "hmm", "hmmm", "hm", "mm", "mmm", "ah", "ahh", "aa", "aaa", "eh", "matlab", "woh", "wo", "like", "so", "well", "accha", "achha", "arey", "arre"]);

/** True when a turn is only hesitation ("umm", "uh... hmm", "matlab"): it is ignored and the mic keeps listening. */
export function fillerOnly(text: string): boolean {
  const w = wordsOf(text);
  return w.length > 0 && w.every((x) => FILLER.has(x) || /^(u+m+|u+h+|h+m+|e+r+m*|a+h*|m+)$/.test(x));
}
