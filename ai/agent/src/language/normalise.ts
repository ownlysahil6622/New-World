// Normaliser: any message -> lowercase Roman words the parser can read. Owner: Liang.
// Pure functions, no network, safe in the browser. See lexicon.ts for the data.
import { DEVANAGARI_WORDS, DO_IS_TWO_BEFORE, NUMBER_WORDS, PHRASES, SOUND_ALIKES, SPELLINGS } from "./lexicon.ts";

/** After the number "do": a quantity frame ("kar do", "chahiye", "plate", "wale", "aur"). */
const DO_QTY_NEXT = /^(?:kar|karo|kardo|krdo|kariye|kijiye|chahiye|chahiyen|chaiye|de|dedo|dena|dijiye|wala|wale|wali|vale|aur|more|portion|portions|plate|plates|order|mangwa\w*|bhej\w*|piece|pieces|pcs|packet|box|boxes|glass|bottle|bottles)$/;
/** Before the verb "do": a verb stem ("kar do", "de do", "bata do", "dikha do"). */
const DO_VERB_BEFORE = /^(?:kar|de|bata|dikha|bhej|mangwa|la|rakh|hata|chhod|laga|bana|daal|dal|jod|badal|kardo|le|samjha|sun|bol|likh|chala|pakka|confirm|book|place|order|cancel|band|khatam|pay)$/;

// ---------------------------------------------------------------------------
// Devanagari -> Roman
// ---------------------------------------------------------------------------

const CONS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
  "ष": "sh", "स": "s", "ह": "h", "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f",
};
const NUKTA_BASE: Record<string, string> = { "क": "क़", "ख": "ख़", "ग": "ग़", "ज": "ज़", "ड": "ड़", "ढ": "ढ़", "फ": "फ़" };
const VOWELS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o",
};
const MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o",
};
const VIRAMA = "्";
const NUKTA = "़";
const NASAL: Record<string, string> = { "ं": "n", "ँ": "n", "ः": "h" };
const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** Letter-by-letter Devanagari -> Roman with simple schwa deletion. Unknown letters pass through. */
export function transliterateWord(word: string): string {
  const known = DEVANAGARI_WORDS[word];
  if (known) return known;
  // Fold nukta forms into their precomposed letter.
  const chars: string[] = [];
  for (const ch of word) {
    if (ch === NUKTA && chars.length && NUKTA_BASE[chars[chars.length - 1]!]) chars[chars.length - 1] = NUKTA_BASE[chars[chars.length - 1]!]!;
    else chars.push(ch);
  }
  // Syllables: [consonant, vowel] where vowel is "a" (inherent), a matra, or "" (virama).
  type Syl = { c: string; v: string; inherent: boolean; tail: string };
  const syl: Syl[] = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    if (CONS[ch]) {
      const next = chars[i + 1];
      if (next === VIRAMA) {
        syl.push({ c: CONS[ch]!, v: "", inherent: false, tail: "" });
        i++;
      } else if (next && MATRAS[next]) {
        syl.push({ c: CONS[ch]!, v: MATRAS[next]!, inherent: false, tail: "" });
        i++;
      } else {
        syl.push({ c: CONS[ch]!, v: "a", inherent: true, tail: "" });
      }
    } else if (VOWELS[ch]) {
      syl.push({ c: "", v: VOWELS[ch]!, inherent: false, tail: "" });
    } else if (NASAL[ch] && syl.length) {
      syl[syl.length - 1]!.tail += NASAL[ch];
    } else if (DEVANAGARI_DIGITS.includes(ch)) {
      syl.push({ c: String(DEVANAGARI_DIGITS.indexOf(ch)), v: "", inherent: false, tail: "" });
    } else {
      syl.push({ c: ch, v: "", inherent: false, tail: "" });
    }
  }
  // Schwa deletion: drop the word-final inherent "a", and an inherent "a" between a vowel and a full syllable (V C a C V).
  for (let i = 0; i < syl.length; i++) {
    const s = syl[i]!;
    if (!s.inherent || s.tail) continue;
    if (i === syl.length - 1 && i > 0) s.v = "";
    else if (i > 0 && i < syl.length - 1 && syl[i - 1]!.v && syl[i + 1]!.c && syl[i + 1]!.v && !syl[i + 1]!.inherent) s.v = "";
  }
  let out = syl.map((s) => s.c + s.v + s.tail).join("");
  // Common Roman endings: "aa" / "ee" at the end read as "a" / "i".
  out = out.replace(/aa$/, "a").replace(/ee$/, "i");
  return out;
}

export function transliterate(text: string): string {
  if (!/[\u0900-\u097F]/.test(text)) return text;
  return text.replace(/[\u0900-\u097F]+/g, (w) => {
    if (w === "।" || w === "॥") return " . ";
    return ` ${transliterateWord(w.replace(/[।॥]/g, ""))} `;
  });
}

// ---------------------------------------------------------------------------
// Normalise
// ---------------------------------------------------------------------------

const ENGLISH_NUMBERS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
const HINDI_NUMBERS = Object.fromEntries(Object.entries(NUMBER_WORDS).filter(([w]) => !(w in ENGLISH_NUMBERS) && w !== "one"));

/**
 * Lowercase Roman words separated by single spaces. Keeps digits, ₹, % and the
 * sentence marks , . ! ? as their own tokens. Collapses "sooo" -> "so" and
 * "same old same old" -> "same old". Applies SPELLINGS. Does not translate phrases.
 */
// Round 22 (speed): the same words are normalised many times in one turn (scope, parse, intent, voice): pure, so
// remembered (a small bounded cache; the oldest entry goes first).
const NORM_CACHE = new Map<string, string>();
export function normalise(raw: string): string {
  const hit = NORM_CACHE.get(raw);
  if (hit !== undefined) return hit;
  const out = normaliseUncached(raw);
  if (NORM_CACHE.size >= 2000) NORM_CACHE.delete(NORM_CACHE.keys().next().value!);
  NORM_CACHE.set(raw, out);
  return out;
}

function normaliseUncached(raw: string): string {
  let t = transliterate(raw.normalize("NFC"));
  t = t.toLowerCase().replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"');
  t = t.replace(/(\d),(\d{3})\b/g, "$1$2").replace(/(\d),(\d{2}),(\d{3})\b/g, "$1$2$3");
  t = t.replace(/\/-/g, " rs ").replace(/\brs\./g, "rs ").replace(/\bno\.\s*(?=\d)/g, "number ");
  t = t.replace(/(\d)\.(?!\d)/g, "$1 . ");
  t = t.replace(/'s\b/g, " s").replace(/'/g, "");
  t = t.replace(/[^a-z0-9₹%,.!?;\s]/g, " ");
  t = t.replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").replace(/₹\s*/g, "₹");
  t = t.replace(/(\d+(?:\.\d+)?)\s*k\b/g, (_, n: string) => String(Math.round(Number(n) * 1000)));
  t = t.replace(/\b(\d{1,2}) (?:st|nd|rd|th)\b/g, "$1"); // "2nd" -> "2"
  t = t.replace(/([,.!?;])(?:\s*\1)+/g, "$1");
  t = t.replace(/([,!?;]|\.(?!\d))/g, " $1 ");
  t = t.replace(/([a-z])\1{2,}/g, "$1"); // "sooo" -> "so"
  let words = t.split(/\s+/).filter(Boolean);
  words = words.flatMap((w) => (SPELLINGS[w] ?? w).split(" "));
  // Numbers: Hindi number words always; English ones (except "one") too; "do" only before a count word.
  words = words.map((w, i) => {
    if (HINDI_NUMBERS[w] !== undefined) return String(HINDI_NUMBERS[w]);
    if (ENGLISH_NUMBERS[w] !== undefined) return String(ENGLISH_NUMBERS[w]);
    if (w === "do" && (DO_IS_TWO_BEFORE.includes(words[i + 1] ?? "") || words[i - 1] === "hum")) return "2";
    // Round 35: "do kar do", "do chahiye", "do wale", "do aur" are 2, as "2 kar do" is. Never the verb "do" after a
    // verb stem ("kar do", "de do", "bata do") or the English "do it".
    if (w === "do" && DO_QTY_NEXT.test(words[i + 1] ?? "") && !DO_VERB_BEFORE.test(words[i - 1] ?? "")) return "2";
    return w;
  });
  t = ` ${words.join(" ")} `;
  // "8 sau" = 800, "2 hazaar" = 2000, "dedh sau" = 150.
  t = t.replace(/ dedh sau /g, " 150 ").replace(/ dhai sau /g, " 250 ").replace(/ dedh hazaar /g, " 1500 ").replace(/ dhai hazaar /g, " 2500 ");
  t = t.replace(/ (\d+(?:\.\d+)?) sau /g, (_, n: string) => ` ${Math.round(Number(n) * 100)} `);
  t = t.replace(/ (\d+(?:\.\d+)?) hazaar /g, (_, n: string) => ` ${Math.round(Number(n) * 1000)} `);
  t = t.replace(/ hazaar /g, " 1000 ");
  // Repeated words or short phrases: "jaldi jaldi", "same old same old".
  for (let i = 0; i < 2; i++) t = t.replace(/ ((?:[a-z]+ ){1,3})\1+/g, " $1");
  // Round 24 (0019 #5): sound-alikes in a food context ("weed bun" -> "wheat bun", "mo mos" -> "momos").
  for (const [re, rep] of SOUND_ALIKES) t = t.replace(re, rep);
  return t.trim().replace(/\s+/g, " ");
}

// ---------------------------------------------------------------------------
// Phrase translation
// ---------------------------------------------------------------------------

const COMPILED: Array<[RegExp, string]> = PHRASES.map(([p, r]) => [new RegExp(`(?<![a-z0-9₹])(?:${p})(?![a-z0-9])`, "g"), r]);

/** Hinglish and slang phrases -> plain English (lexicon PHRASES), in order. */
const PHRASE_CACHE = new Map<string, string>();
export function translatePhrases(normalised: string): string {
  const hit = PHRASE_CACHE.get(normalised);
  if (hit !== undefined) return hit;
  const out = translatePhrasesUncached(normalised);
  if (PHRASE_CACHE.size >= 2000) PHRASE_CACHE.delete(PHRASE_CACHE.keys().next().value!);
  PHRASE_CACHE.set(normalised, out);
  return out;
}

function translatePhrasesUncached(normalised: string): string {
  let t = ` ${normalised} `;
  for (const [re, rep] of COMPILED) t = t.replace(re, rep).replace(/\s+/g, " ");
  return t.replace(/\s+/g, " ").trim();
}
