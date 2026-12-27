// Builds src/language/english.ts: the real English words the fuzzy matcher must never "correct"
// into a food word (decision 0011 §2, Steve's call 5). Owner: Liang.
//
//   node --experimental-strip-types --no-warnings ai/agent/scripts/build-english.ts [/usr/share/dict/words]
//
// Source: the public-domain Webster's 2nd word list (macOS/BSD /usr/share/dict/words) plus simple
// inflections (s, es, ed, ing). We keep only the words that sit within two edits (or a sound-alike)
// of a food word on our menus, the lexicon or the glossary: those are the only words the matcher
// could ever mistake for food ("cricket" -> chicken, "write" -> white, "know" -> khow). Every other
// English word is never near a food word, so it needs no entry. That keeps the list small enough for
// the static web bundle (budget: 60 KB gzipped) while the root rule holds for every word that matters:
// a real English word is never corrected. Re-run when the menu or the glossary grows.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { readFullMenu } from "@newworld/orders/menu";
import { COMMON_WORDS, FOOD_ALIASES, PHRASES, SPELLINGS, VOCAB, DISH_FORMS } from "../src/language/lexicon.ts";
import { INGREDIENT_WORDS } from "../src/language/ingredients.ts";
import { editDistance, soundKey } from "../src/language/fuzzy.ts";

const dictPath = process.argv[2] ?? "/usr/share/dict/words";
const root = new URL("../../../", import.meta.url);

/** Common Indian food spellings that also happen to be rare English words: these stay correctable. */
const KEEP_CORRECTABLE = new Set(
  `panner paner idly nan dosai roti rotis puri poori puris kima keema tikki daal dall chole cholle bhaji pao pav sambar sambhar
  rasam masal masala tandoor kofta pakoda pakora pulav pulaw birani biriani paratha parata kurma korma halwa kheer khir papad
  chana channa gobi gobhi aloo alu jeera zeera methi palak mattar matar kulcha vada wada upma poha uttapam`.split(/\s+/).filter(Boolean),
);

// ---------------------------------------------------------------------------
// Food vocabulary: menu words, lexicon, glossary
// ---------------------------------------------------------------------------
// Round 27: the whole menu (restaurants.json plus the generated dishes), so generated names are known words.
const seed = readFullMenu() as unknown as {
  restaurants: Array<{ name: string; cuisines: string[]; menu?: Array<{ name: string; tags?: string[]; description?: string }>; dishes?: Array<{ name: string; tags?: string[] }> }>;
};
const menuTokens = new Set<string>();
const nameTokens = new Set<string>();
const toks = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);
for (const r of seed.restaurants) {
  for (const w of toks(r.name)) (menuTokens.add(w), nameTokens.add(w));
  for (const c of r.cuisines) for (const w of toks(c)) menuTokens.add(w);
  for (const d of r.dishes ?? r.menu ?? []) {
    for (const w of toks(d.name)) (menuTokens.add(w), nameTokens.add(w));
    for (const t of d.tags ?? []) for (const w of toks(t)) menuTokens.add(w);
  }
}
const glossaryTokens = new Set<string>();
const glossaryFile = new URL("ai/agent/src/knowledge/glossary.json", root);
if (existsSync(glossaryFile)) {
  const g = JSON.parse(readFileSync(glossaryFile, "utf8")) as { entries: Array<{ key: string; aliases?: string[] }> };
  for (const e of g.entries) for (const s of [e.key, ...(e.aliases ?? [])]) for (const w of toks(s)) glossaryTokens.add(w);
}
const lexiconFood = new Set<string>([
  ...VOCAB,
  ...Object.keys(FOOD_ALIASES).flatMap(toks),
  ...[...DISH_FORMS].flatMap(toks),
  ...INGREDIENT_WORDS.flatMap(toks),
]);
const food = new Set<string>([...menuTokens, ...glossaryTokens, ...lexiconFood].filter((w) => w.length >= 3));
const lexiconWords = new Set<string>([
  ...PHRASES.flatMap(([p, r]) => `${p} ${r}`.split(/[^a-z]+/)),
  ...Object.keys(SPELLINGS),
  ...Object.values(SPELLINGS).flatMap((v) => v.split(" ")),
]);

// ---------------------------------------------------------------------------
// English candidates
// ---------------------------------------------------------------------------
const raw = readFileSync(dictPath, "utf8").split("\n").map((w) => w.trim()).filter((w) => /^[a-z]{3,12}$/.test(w));
const english = new Set<string>(raw);
for (const w of raw) {
  if (w.length < 3) continue;
  english.add(`${w}s`);
  if (/(?:s|x|z|ch|sh)$/.test(w)) english.add(`${w}es`);
  if (/[^aeiou]y$/.test(w)) (english.add(`${w.slice(0, -1)}ies`), english.add(`${w.slice(0, -1)}ied`));
  if (/e$/.test(w)) (english.add(`${w}d`), english.add(`${w.slice(0, -1)}ing`));
  else (english.add(`${w}ed`), english.add(`${w}ing`));
}
// Everyday words the 1934 list lacks.
for (const w of `okay email emails online website app apps phone smartphone laptop internet video videos movie movies selfie
  weekend whatsapp instagram youtube google cricketer cricketers football footballer politics election elections minister
  president premier league match matches tournament wicket wickets batsman bowler score scores scored essay essays poem poems
  joke jokes story stories lyrics rap haiku limerick homework assignment code coding coder program programming python javascript
  bitcoin crypto stock stocks share shares market weather forecast rain raining temperature news headline headlines capital
  country countries france paris london india delhi mumbai bengaluru bangalore translate translation spanish french hindi
  german meaning definition calculate calculation solve equation maths math physics chemistry history geography travel
  flight flights hotel hotels booking ticket tickets holiday vacation girlfriend boyfriend relationship marriage divorce job
  jobs career salary resume interview boss office exam exams study`.split(/\s+/).filter(Boolean)) english.add(w);

// SymSpell-style deletion neighbourhoods of every food word (up to 2 deletions): a superset of
// "within two edits", so the list also covers words a future menu word might pull in.
function deletions(w: string, depth: number, out: Set<string>): void {
  if (depth === 0 || w.length <= 3) return;
  for (let i = 0; i < w.length; i++) {
    const d = w.slice(0, i) + w.slice(i + 1);
    if (!out.has(d)) {
      out.add(d);
      deletions(d, depth - 1, out);
    }
  }
}
// deletion string -> food words that produce it
const neighbourhood = new Map<string, string[]>();
const foodKeys = new Map<string, string>();
const addN = (k: string, f: string) => {
  const l = neighbourhood.get(k);
  if (l) l.push(f);
  else neighbourhood.set(k, [f]);
};
for (const f of food) {
  if (f.length < 3 || !/^[a-z]+$/.test(f)) continue;
  const ds = new Set<string>([f]);
  deletions(f, 2, ds);
  for (const d of ds) addN(d, f);
  foodKeys.set(soundKey(f), f);
}
/** The matcher's own reach (fuzzy.ts allowed()): 1 edit up to 6 letters, 2 from 7 with the same first letter. */
function allowedEdits(len: number): number {
  return len <= 3 ? 0 : len <= 6 ? 1 : 2;
}
function nearFood(w: string): boolean {
  const sk = foodKeys.get(soundKey(w));
  if (sk && Math.abs(sk.length - w.length) <= 3) return true;
  const max = allowedEdits(w.length);
  if (!max) return false;
  const mine = new Set<string>([w]);
  deletions(w, max, mine);
  const cands = new Set<string>();
  for (const d of mine) for (const f of neighbourhood.get(d) ?? []) cands.add(f);
  for (const f of cands) {
    if (Math.abs(f.length - w.length) > max) continue;
    const d = editDistance(w, f, max);
    if (d > max) continue;
    if (d === 2 && f[0] !== w[0]) continue;
    if (w.length === 4 && f[0] !== w[0]) continue;
    return true;
  }
  return false;
}

const keep: string[] = [];
for (const w of english) {
  if (w.length < 4 || food.has(w) || lexiconWords.has(w) || COMMON_WORDS.has(w) || KEEP_CORRECTABLE.has(w)) continue;
  if (nearFood(w)) keep.push(w);
}
keep.sort();

const body = `// GENERATED by ai/agent/scripts/build-english.ts. Do not edit by hand; re-run the script.
// Real English words near a food word: the fuzzy matcher never corrects these (decision 0011 §2 rule a).
// Source: public-domain Webster's 2nd word list + inflections, filtered to words within two edits of food.
const W = ${JSON.stringify(keep.join(" "))};
/** English words the matcher must never "correct" into food. */
export const ENGLISH_WORDS: ReadonlySet<string> = new Set(W.split(" "));
`;
const out = new URL("ai/agent/src/language/english.ts", root);
writeFileSync(out, body);
const gz = gzipSync(body).length;
console.log(`english: ${keep.length} words, file ${(body.length / 1024).toFixed(1)} KB, gzipped ${(gz / 1024).toFixed(1)} KB`);
if (gz > 60 * 1024) {
  console.error("Over the 60 KB gzipped budget.");
  process.exit(1);
}
