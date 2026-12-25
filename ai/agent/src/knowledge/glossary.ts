// Food knowledge (decision 0011 §4). Owner: Liang. Data: glossary.json (José, reviewed; never edited here).
// Loads and matches only. General knowledge, worded "usually/typically" in the data; a claim about a
// specific kitchen's dish always comes from that dish's own fields (decision 0007), never from here.
// The JSON import works for Node (--experimental-strip-types) and the Next.js static build alike.
import data from "./glossary.json" with { type: "json" };
import type { Allergen } from "@newworld/orders/types";

export type GlossaryKind = "dish" | "ingredient" | "cuisine" | "technique" | "drink" | "dessert";

export interface GlossaryEntry {
  key: string;
  aliases: string[];
  kind: GlossaryKind;
  /** 1–2 plain lines: what it is (the spec's `lines`). */
  what: string;
  /** How it is usually made, at most 3 short steps (the spec's `outline`). Dishes, desserts and drinks only. */
  make?: string;
  /** Facts only (protein, fat, fibre, fried or not). Never a verdict or a medical claim. */
  health?: string;
  /** A typical version only. Never used to call a menu dish safe. */
  allergensUsually?: Allergen[];
}

export interface GlossaryPair {
  a: string;
  b: string;
  diff: string;
}

interface GlossaryFile {
  version: number;
  entries: GlossaryEntry[];
  pairs: GlossaryPair[];
}

const file = data as unknown as GlossaryFile;

/** José's file is the reviewed source (Steve's brief): every entry ships. */
export const GLOSSARY: readonly GlossaryEntry[] = file.entries;
export const GLOSSARY_PAIRS: readonly GlossaryPair[] = file.pairs;

const byKey = new Map<string, GlossaryEntry>();
const byAlias = new Map<string, GlossaryEntry>();
let longest = 1;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
for (const e of file.entries) {
  byKey.set(e.key, e);
  for (const a of [e.key, ...e.aliases]) {
    const n = norm(a);
    if (!n) continue;
    if (!byAlias.has(n)) byAlias.set(n, e);
    // "khowsuey" and "khow suey" both: a spaced alias also matches written as one word.
    const joined = n.replace(/ /g, "");
    if (joined !== n && !byAlias.has(joined)) byAlias.set(joined, e);
    longest = Math.max(longest, n.split(" ").length);
  }
}

/** Every single word of every key and alias (food signal for the scope gate). */
export const GLOSSARY_WORDS: ReadonlySet<string> = new Set(
  [...byAlias.keys()].flatMap((a) => a.split(" ")).filter((w) => w.length >= 3 && !/^(?:and|with|the|for|style|food|dish|curry|rice|fry|fried)$/.test(w)),
);

/** Whole aliases (one or more words), for the gate: "khow suey", "thai food". */
export function glossaryHas(phrase: string): boolean {
  return byAlias.has(norm(phrase));
}

export function glossaryEntry(key: string): GlossaryEntry | undefined {
  return byKey.get(key) ?? byAlias.get(norm(key));
}

export interface GlossaryHit {
  entry: GlossaryEntry;
  /** The words as the customer wrote them. */
  said: string;
  start: number;
  end: number;
}

/** Every glossary topic named in the text, longest alias first, left to right, no overlaps. */
export function glossaryTopics(text: string): GlossaryHit[] {
  const toks = norm(text).split(" ").filter(Boolean);
  const used = new Array<boolean>(toks.length).fill(false);
  const out: GlossaryHit[] = [];
  for (let len = Math.min(longest, toks.length); len >= 1; len--) {
    for (let s = 0; s + len <= toks.length; s++) {
      if (used.slice(s, s + len).some(Boolean)) continue;
      const said = toks.slice(s, s + len).join(" ");
      let e = byAlias.get(said);
      // Plurals: "momos", "dosas", "samosas".
      if (!e && len === 1 && said.length > 4 && said.endsWith("s")) e = byAlias.get(said.slice(0, -1));
      if (!e) continue;
      for (let i = s; i < s + len; i++) used[i] = true;
      out.push({ entry: e, said, start: s, end: s + len });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The first topic named, or undefined. */
export function glossaryTopic(text: string): GlossaryHit | undefined {
  return glossaryTopics(text)[0];
}

/** José's line on how two things differ, either order. */
export function glossaryPair(a: string, b: string): GlossaryPair | undefined {
  return file.pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
}
