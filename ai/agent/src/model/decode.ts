// Round 26 (decision 0021): the reader's tags -> Ask ops. Owner: Liang.
// Every value comes from the customer's own words through ask.ts's parsers (numberIn, foodWord, wordValue, sortOf)
// or a fixed word table here. A span the parsers cannot read is dropped: the model never invents a value.
import { foodWord, numberIn, sortOf, wordValue, type AskKey, type AskOp, type SortKey } from "../ask.ts";

export interface Span {
  slot: string;
  words: string[];
  /** Index of the span's first word in the message's words. */
  start?: number;
  /** The lowest tag probability over the span's words. */
  p: number;
}

export interface ModelOp extends AskOp {
  slot: string;
  p: number;
}

const FOODS = "burger pizza biryani momos dumpling dosa idli vada noodles manchurian soup cake pastry cheesecake brownie waffle kulfi sundae shake salad bowl curry dal naan kebab roll wrap sandwich pasta thali chaat fries sushi taco shawarma paneer chicken mutton fish prawn egg mushroom tofu keema".split(" ");

/** One edit apart (a typo: "burgr", "panner", "biriyani" is two and stays out). */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const ra = a.slice(i + 1);
  const rb = b.slice(i + 1);
  return ra === rb || a.slice(i) === rb || ra === b.slice(i);
}

/** Food words in a span, each normalised to the Ask's own food word; a typo one edit from a known food (5+ letters) counts. */
export function foodsIn(words: string[]): string[] {
  const out: string[] = [];
  const joined = words.join(" ");
  const two = foodWord(joined.match(/\b(?:fried rice|ice cream|hot dog)\b/)?.[0] ?? "");
  if (two) out.push(two);
  for (const w of words) {
    if (two && two.split(" ").includes(w)) continue;
    const f = foodWord(w) ?? (w.length >= 5 ? FOODS.find((x) => x.length >= 5 && near(w, x)) : undefined);
    if (f && !out.includes(f)) out.push(f);
  }
  return out;
}

const TAGS: Array<[RegExp, string]> = [
  [/\b(?:light|lighter|halka|not heavy)\b/, "light"],
  [/\b(?:healthy|healthier|nutritious|clean)\b/, "healthy"],
  [/\bprotein\b/, "high_protein"],
  [/\b(?:keto|low carb)\b/, "keto"],
  [/\b(?:sweet|meetha|dessert)\b/, "sweet"],
  [/\b(?:filling|hearty|pet bhar)\b/, "filling"],
];
const SORTS: Array<[RegExp, SortKey]> = [
  [/\b(?:cheap\w*|sasta|saste|affordable|budget|lowest)\b/, "cheapest"],
  [/\b(?:near\w*|closest|paas|pass|nearby)\b/, "nearest"],
  [/\b(?:fast\w*|quick\w*|jaldi|earliest|soonest)\b/, "fastest"],
  [/\b(?:rated|rating|reviewed|reviews)\b/, "rating"],
  [/\b(?:popular|seller|selling|ordered|trending)\b/, "popular"],
];
const RELAX: Array<[RegExp, AskKey[]]> = [
  [/\b(?:rating|ratings|stars?|reviews)\b/, ["minRating"]],
  [/\b(?:budget|price|cost|money)\b/, ["maxTotalPaise", "maxItemPaise"]],
  [/\b(?:time|wait|eta|delivery)\b/, ["maxMinutes"]],
  [/\b(?:spice|heat)\b/, ["spiceMax", "spiceMin"]],
];

const inRange = (n: number | undefined, lo: number, hi: number) => n !== undefined && Number.isFinite(n) && n >= lo && n <= hi;

/** One span -> its ops (empty when the words cannot be read). */
export function decodeSpan(s: Span): ModelOp[] {
  const text = s.words.join(" ").replace(/ ([.,]) /g, "$1").replace(/ \. /g, ".");
  // BERT splits "4.5" and "1,600" into pieces; put the number back together before reading it.
  const t = s.words.join(" ").replace(/(\d) \. (\d)/g, "$1.$2").replace(/(\d) , (\d{3})\b/g, "$1$2");
  const op = (key: AskKey, value?: unknown, kind: AskOp["op"] = "add"): ModelOp => ({ op: kind, key, ...(value !== undefined ? { value } : {}), slot: s.slot, p: s.p });
  const n = numberIn(t);
  switch (s.slot) {
    case "rating": return inRange(n, 1, 5) ? [op("minRating", n)] : [];
    case "price_total": return inRange(n, 30, 100000) ? [op("maxTotalPaise", Math.round(n! * 100))] : [];
    case "price_item": return inRange(n, 30, 100000) ? [op("maxItemPaise", Math.round(n! * 100))] : [];
    case "min_total": return inRange(n, 30, 100000) ? [op("minTotalPaise", Math.round(n! * 100))] : [];
    case "minutes": return inRange(n, 5, 120) ? [op("maxMinutes", n)] : [];
    case "people": return inRange(n, 1, 30) && Number.isInteger(n) ? [op("people", n)] : [];
    case "count": return inRange(n, 1, 10) && Number.isInteger(n) ? [op("count", n)] : [];
    case "spice_max": {
      const v = wordValue("spiceMax", t) ?? (/\b(?:not too|not very|not so|medium|thoda|little|bit|halka|less|kam|low)\b/.test(t) ? 2 : /\b(?:spic\w*|mirch\w*|chill\w*|teekha|tikha|spice|bland|mild)\b/.test(t) ? 1 : undefined);
      return v !== undefined ? [op("spiceMax", v)] : [];
    }
    case "spice_min": return /\b(?:spic\w*|hot|teekha|tikha|fiery|jhaal|mirch\w*)\b/.test(t) ? [op("spiceMin", 3)] : [];
    case "diet": {
      if (/\bvegan\b/.test(t)) return [op("vegan", true)];
      if (/\bjain\b/.test(t)) return [op("jain", true)];
      if (/\bnon ?-? ?veg\w*\b|\bnonveg\b/.test(t)) return [op("diet", "non_veg")];
      if (/\b(?:veg|vegetarian|veggie|shakahari)\b/.test(t)) return [op("diet", "veg")];
      return [];
    }
    case "tag": {
      const hit = TAGS.find(([re]) => re.test(t));
      return hit ? [op("tags", hit[1])] : [];
    }
    case "sort": {
      const v = sortOf(text) ?? SORTS.find(([re]) => re.test(t))?.[1];
      return v ? [op("sort", v)] : [];
    }
    case "size": {
      const v = /\b(?:large|family|big)\b/.test(t) ? "large" : /\bmedium\b/.test(t) ? "medium" : /\bregular\b/.test(t) ? "regular" : undefined;
      return v ? [op("size", v)] : [];
    }
    case "relax": {
      const hit = RELAX.find(([re]) => re.test(t));
      return hit ? hit[1].map((k) => op(k, undefined, "relax")) : [];
    }
    case "dish": {
      const f = foodsIn(s.words);
      return f.length ? [op("dish", f)] : [];
    }
    case "exclude": return foodsIn(s.words).map((f) => op("exclude", f));
    default: return [];
  }
}

/** Word tags (one per word, with its probability) -> spans. */
export function spansOf(words: string[], tags: Array<{ tag: string; p: number }>): Span[] {
  const out: Span[] = [];
  let cur: Span | undefined;
  tags.forEach(({ tag, p }, i) => {
    const m = /^([BI])-(\w+)$/.exec(tag);
    if (!m) {
      cur = undefined;
      return;
    }
    if (m[1] === "I" && cur && cur.slot === m[2]) {
      cur.words.push(words[i]!);
      cur.p = Math.min(cur.p, p);
      return;
    }
    // "₹1,600" is three words ("₹1", ",", "600"): a number split by its own comma or point is one span.
    const last = out.at(-1);
    if (last && last.slot === m[2] && /^[.,]$/.test(words[i - 1] ?? "") && (last.start ?? -9) + last.words.length === i - 1 && /\d$/.test(last.words.at(-1)!) && /^\d/.test(words[i]!)) {
      last.words.push(words[i - 1]!, words[i]!);
      last.p = Math.min(last.p, p);
      cur = last;
      return;
    }
    cur = { slot: m[2]!, words: [words[i]!], p, start: i };
    out.push(cur);
  });
  return out;
}
