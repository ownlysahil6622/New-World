// Fuzzy matching of typed words against the real menu vocabulary. Owner: Liang.
// "biryni" -> biryani, "panner" -> paneer, "chiken" -> chicken, "dosaa" -> dosa.
// Damerau-Levenshtein distance plus a sound-alike key; conservative on short words.
import { COMMON_WORDS, VOCAB } from "./lexicon.ts";
import { ENGLISH_WORDS } from "./english.ts";
import { NAME_FILLERS } from "./food-words.ts";

/** Optimal string alignment distance (adjacent swaps count as one edit). */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length]![b.length]!;
}

/** Sound-alike key: "paneer", "panir", "panner" -> "panir"/"panr"... close enough to compare. */
export function soundKey(w: string): string {
  return w
    .replace(/ee|ea|ie/g, "i")
    .replace(/oo|ou/g, "u")
    .replace(/aa/g, "a")
    .replace(/ph/g, "f")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/q|ck/g, "k")
    .replace(/([bcdgjklpst])h/g, "$1")
    .replace(/(.)\1+/g, "$1")
    .replace(/y(?=[aeiou])/g, "i")
    .replace(/(?<=.)[aeiou]+$/g, "a");
}

/** How far a typo may be from the word it means. Short words get one edit or none. */
function allowed(len: number): number {
  if (len <= 3) return 0;
  if (len <= 6) return 1;
  return 2;
}

export interface FuzzyHit {
  word: string;
  distance: number;
}

export class FuzzyMatcher {
  private words: string[];
  private set: Set<string>;
  private byKey = new Map<string, string>();

  constructor(vocabulary: Iterable<string>) {
    this.set = new Set<string>();
    for (const w of [...VOCAB, ...vocabulary]) {
      const x = w.toLowerCase().trim();
      if (x.length < 3 || !/^[a-z]+$/.test(x)) continue;
      this.set.add(x);
    }
    this.words = [...this.set];
    // Static vocabulary wins ties on the sound key (it holds the canonical spelling).
    for (const w of [...this.words].reverse()) this.byKey.set(soundKey(w), w);
    for (const w of VOCAB) this.byKey.set(soundKey(w), w);
  }

  has(word: string): boolean {
    return this.set.has(word);
  }

  /** The vocabulary word a typo most likely means, or undefined when unsure. */
  match(word: string): FuzzyHit | undefined {
    if (this.set.has(word)) return { word, distance: 0 };
    if (word.length < 4 || !/^[a-z]+$/.test(word) || COMMON_WORDS.has(word)) return undefined;
    // Round 15 (decision 0011 §2 rule a): a real English word is never corrected ("cricket" stays cricket,
    // "write" stays write, "know" stays know). Only typos outside the word list are.
    if (ENGLISH_WORDS.has(word)) return undefined;
    const sk = this.byKey.get(soundKey(word));
    // Rule b: a correction lands on a food word, never on a filler from a kitchen name ("open", "royal").
    if (sk && Math.abs(sk.length - word.length) <= 3 && !NAME_FILLERS.has(sk)) return { word: sk, distance: 1 };
    const max = allowed(word.length);
    let best: FuzzyHit | undefined;
    let tie = false;
    for (const w of this.words) {
      if (Math.abs(w.length - word.length) > max || NAME_FILLERS.has(w)) continue;
      const d = editDistance(word, w, max);
      if (d > max) continue;
      // Two edits only when the first letter agrees ("chiken" yes, "kitchen" no).
      if (d === 2 && w[0] !== word[0]) continue;
      // One edit on a 4-letter word only when the first letter agrees ("undr" -> under).
      if (word.length === 4 && w[0] !== word[0]) continue;
      if (!best || d < best.distance) {
        best = { word: w, distance: d };
        tie = false;
      } else if (d === best.distance && w !== best.word) {
        tie = true;
      }
    }
    return tie ? undefined : best;
  }

  /** Corrects every unknown word in a space-separated string. */
  correct(text: string): string {
    return text
      .split(" ")
      .map((w) => this.match(w)?.word ?? w)
      .join(" ");
  }
}

/** Words from dish names, tags, cuisines and restaurant names, for the matcher. */
export function menuVocabulary(items: Array<{ name: string; tags?: string[]; cuisines?: string[]; restaurantName?: string }>): Set<string> {
  const out = new Set<string>();
  for (const it of items) {
    for (const s of [it.name, ...(it.tags ?? []), ...(it.cuisines ?? []), it.restaurantName ?? ""]) {
      for (const w of s.toLowerCase().split(/[^a-z]+/)) if (w.length >= 3) out.add(w);
    }
  }
  return out;
}
