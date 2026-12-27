// Round 26 (decision 0021, Sam's merge rule): rules first, the reader fills the gaps. Owner: Liang.
//  - Rules win on every key they found this turn.
//  - The reader fills keys the rules missed, only at or above that slot's threshold (97% precision on dev-A).
//  - Diet only tightens (veg, vegan, jain are added, never removed; the reader's "non veg" is ignored).
//    Allergens are not a reader output at all: the guard owns them.
//  - A question (rules or a confident reader) takes no fills.
import { wantsOnion } from "../voice.ts";
import type { Ask, AskKey, Parsed } from "../ask.ts";
import { decodeSpan, type ModelOp, type Span } from "./decode.ts";

export interface Thresholds {
  [name: string]: number;
}

export interface ModelRead {
  intent: string;
  intentP: number;
  flags: { correction: number; relax_blocking: number; question: number };
  spans: Span[];
  words: string[];
  ms: number;
}

/** The default bar when a threshold is missing from the manifest: high, so a missing number never loosens anything. */
export const DEFAULT_BAR = 0.97;
export const bar = (th: Thresholds, name: string) => Math.max(th[name] ?? DEFAULT_BAR, 0.5);

/**
 * The reader reads a question (about the screen or a dish). This only ever holds things back (no fills, no yes),
 * so its bar is the lower of the calibrated one and 0.9: blocking more is the safe side.
 */
export function modelQuestion(r: ModelRead | undefined, th: Thresholds): boolean {
  return !!r && ((r.intent === "question" && r.intentP >= Math.min(0.9, bar(th, "intent:question"))) || r.flags.question >= Math.min(0.9, bar(th, "flag:question")));
}

const PARTY = /\b(?:son|daughter|kid|kids|child|children|baby|wife|husband|mom|mum|mother|dad|father|parents|him|her|grandma|grandpa|years? old|yrs?|saal)\b/;
/**
 * Round 26: the three words before a span, cut at the last clause break, so "nahi machli nahi, chicken thali"
 * never reads the "nahi" of the first clause as refusing the chicken of the second.
 */
function beforeInClause(words: string[], start: number): string {
  const w = words.slice(Math.max(0, start - 3), start).map((x) => x.toLowerCase());
  let cut = 0;
  w.forEach((x, i) => {
    if (/^(?:[,;.!]|instead|then)$/.test(x) || /[,;.!]$/.test(x)) cut = i + 1;
  });
  return w.slice(cut).join(" ");
}

const NEG = /\b(?:no|not|without|except|skip|avoid|but|nahi|nahin|bina|mat|minus|hold the|exclude|dont|don t|nothing with)\s*$|\b(?:no|not|without|except|skip|avoid|nahi|bina)\b/;

export interface Merged {
  parsed: Parsed;
  /** The ops the reader added (empty when it added nothing). */
  added: ModelOp[];
}

export function mergeRead(rules: Parsed, prev: Ask, r: ModelRead | undefined, th: Thresholds, opts: { dishNamed?: boolean } = {}): Merged {
  if (!r) return { parsed: rules, added: [] };
  const correction = rules.correction || r.flags.correction >= bar(th, "flag:correction");
  const relaxBlocking = rules.relaxBlocking || (!rules.question && r.flags.relax_blocking >= bar(th, "flag:relax_blocking"));
  if (rules.question || modelQuestion(r, th)) return { parsed: { ...rules, correction, relaxBlocking: rules.relaxBlocking }, added: [] };
  const touched = new Set<AskKey>(rules.ops.map((o) => o.key));
  // Round 28: a dish the rules read by its exact menu name ("dal makhani aur naan") is a value the rules found:
  // the reader never swaps it for a word of its own ("dal" -> a moong dal kachori).
  if (opts.dishNamed) touched.add("dish");
  // A diet the rules read in any form ("veg", "vegan", "jain") is the rules' diet.
  if (touched.has("diet") || touched.has("vegan") || touched.has("jain")) ["diet", "vegan", "jain"].forEach((k) => touched.add(k as AskKey));
  if (touched.has("maxTotalPaise") || touched.has("maxItemPaise") || touched.has("minTotalPaise")) ["maxTotalPaise", "maxItemPaise", "minTotalPaise"].forEach((k) => touched.add(k as AskKey));
  if (touched.has("spiceMax") || touched.has("spiceMin")) ["spiceMax", "spiceMin"].forEach((k) => touched.add(k as AskKey));
  // A part of the table ("for my son", "something mild for him and paneer for me"): who wants what is the rules'
  // job (round 23 groups); the reader adds no head count, diet, spice or refusal to the whole table.
  const party = PARTY.test(r.words.join(" ").toLowerCase());
  const ask: Ask = { ...rules.ask };
  const added: ModelOp[] = [];
  const seen = new Set<AskKey>();
  for (const s of r.spans) {
    if (s.p < bar(th, `slot:${s.slot}`)) continue;
    if (party && ["people", "diet", "spice_max", "spice_min", "exclude"].includes(s.slot)) continue;
    // A refusal is one food word right after a "no" ("no paneer", "bina chicken", "anything but momos"). A named
    // dish ("not the Kanda Bhaji burger") is a turned-down card, which the rules own: it never refuses all burgers.
    if (s.slot === "exclude" && (s.words.length > 2 || !NEG.test(beforeInClause(r.words, s.start ?? 0)))) continue;
    for (const o of decodeSpan(s)) {
      if (touched.has(o.key)) continue;
      const a = ask as Record<string, unknown>;
      if (o.op === "relax") {
        // Only a limit the customer set can be relaxed, and never a diet or an allergen (not reader keys at all).
        if (a[o.key] === undefined || !["minRating", "maxTotalPaise", "maxItemPaise", "maxMinutes", "spiceMax", "spiceMin"].includes(o.key)) continue;
        delete a[o.key];
        added.push(o);
        continue;
      }
      if (o.key === "diet") {
        if (o.value !== "veg" || ask.diet === "veg") continue;
        ask.diet = "veg";
      } else if (o.key === "vegan" || o.key === "jain") {
        if (a[o.key] === true) continue;
        // Round 26: "add onions, the Jain burger has none" names Jain to turn it down (voice.ts reads it the same way).
        if (o.key === "jain" && wantsOnion(r.words.join(" "))) continue;
        a[o.key] = true;
      } else if (o.key === "tags") {
        const tags = new Set(ask.tags ?? []);
        if (tags.has(o.value as string)) continue;
        tags.add(o.value as string);
        ask.tags = [...tags];
      } else if (o.key === "exclude") {
        // Round 26: the food the conversation is about ("the green one" after "thai curry") is the rules' to drop.
        if ((ask.dish ?? []).includes(o.value as string) || (prev.dish ?? []).includes(o.value as string)) continue;
        const ex = new Set(ask.exclude ?? []);
        if (ex.has(o.value as string)) continue;
        ex.add(o.value as string);
        ask.exclude = [...ex];
        if (ask.dish) ask.dish = ask.dish.filter((d) => !ex.has(d));
        if (ask.dish && !ask.dish.length) delete ask.dish;
      } else if (o.key === "dish") {
        if (seen.has("dish")) continue;
        const fresh = (o.value as string[]).filter((d) => !(ask.exclude ?? []).includes(d));
        if (!fresh.length || JSON.stringify(fresh) === JSON.stringify(ask.dish)) continue;
        ask.dish = fresh;
        o.value = fresh;
      } else {
        // One value per numeric/word key per message: the first confident span wins.
        if (seen.has(o.key)) continue;
        if (JSON.stringify(a[o.key]) === JSON.stringify(o.value) && !correction) continue;
        if (o.key === "spiceMax") delete ask.spiceMin;
        if (o.key === "spiceMin") delete ask.spiceMax;
        a[o.key] = o.value;
      }
      seen.add(o.key);
      added.push({ ...o, op: o.op === "add" && (prev as Record<string, unknown>)[o.key] !== undefined ? "replace" : o.op });
    }
  }
  const ops = [...rules.ops, ...added.map(({ op, key, value }) => ({ op, key, ...(value !== undefined ? { value } : {}) }))];
  return { parsed: { ask, ops, correction, relaxBlocking, question: false }, added };
}
