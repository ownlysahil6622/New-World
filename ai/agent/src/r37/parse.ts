// Round 37 (Steve, fresh2): a parser, not phrase lists. Input is normalised text (understand.ts norm). Three parts:
//  1. Food words with typos resolve to the menu's own food vocabulary (vowel-doubling removed, then edit distance 1-2),
//     never into an allergen or diet word, never from a common word.
//  2. Negation scope: a food word inside a negator's scope (before a list or after it) is an exclusion, never a search.
//  3. Slots: price, rating and delivery time from the cue and unit words around each number, in any order.
import { CUISINES, FOODS } from "./foods.ts";

// ---------------------------------------------------------------------------------------------------------------
// 1. Food typos
// ---------------------------------------------------------------------------------------------------------------

/** The food vocabulary a typo may resolve to (dish and kind words only; no allergen or diet word: no fish, egg, nuts,
 *  veg, dairy). */
const VOCAB = [
  "biryani", "pizza", "dosa", "idli", "burger", "noodles", "momos", "pasta", "sandwich", "kebab", "roll", "rolls", "thali",
  "paneer", "chicken", "mutton", "uttapam", "vada", "dumpling", "curry", "salad", "soup", "chaat", "combo", "manchurian",
  "fried", "rice", "burgers", "pizzas", "sandwiches", "kebabs", "dosas", "idlis", "thalis", "momo", "biryanis", "noodle",
];
const VOCAB_SET = new Set(VOCAB);
/** Words that are never typos of a food ("price" is not "rice", "dish" is not "fish", "nice" is not "rice"). */
const COMMON = new Set(
  (
    "zcommaz salan raita coke pepsi chaas lassi fries papad pickle achar mom moms mum mummy mama papa dad dads bro sis wife kids momma sasta saste sasti sastaa rasta raste nasta nashta masala masale khana khaana khane khaane batao bata dikhao dikha thoda thodi zyada jyada accha acha achha bhai yaar wahi vahi bilkul kabhi sabhi abhi pasand mangao mangwao mangwa milega chahiye chaiye karo kardo tonite tonight price prices nice dish dishes wish role rise ride race rest best test text this that than then them they these those " +
    "time tine tone done dose dosh pure sure more mode mood food good wood rule rules role roles load lead read real deal " +
    "dial veil vale wale wala wali wali sale side tide pass past paste pasty taste tasty party pizzeria bowl boll ball bill " +
    "will well wall till tall tell sell call curl cure core care dare date data dada daal dhal paani pani roti puri rota " +
    "idol idle idea ideal ideas deli dell delhi bold hold cold gold told sold roll rolled rolling bread breads fries fry " +
    "chilli chili chilly spicy veggie veggies vegan meat meats beef pork eggs fish nuts milk dairy cheese butter cream " +
    "soupy soups samosa samosas lassi chai coffee juice shake cake cakes kulfi"
  ).split(" "),
);

const dedup = (w: string) => w.replace(/(.)\1+/g, "$1");
/** Damerau-Levenshtein (optimal string alignment), capped. */
function dist(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > cap) return cap + 1;
  }
  return d[a.length]![b.length]!;
}
const isFoodWord = (w: string) => FOODS.some((f) => f.said.test(` ${w} `));
const fixCache = new Map<string, string>();

/** One word: itself, or the food word it is a typo of. */
function fixWord(w: string, plain: ReadonlySet<string>): string {
  const hit = fixCache.get(w);
  if (hit !== undefined) return hit;
  let out = w;
  if (w.length >= 3 && !/\d/.test(w) && !plain.has(w) && !COMMON.has(w) && !VOCAB_SET.has(w) && !isFoodWord(w)) {
    const dd = dedup(w);
    if (dd !== w && (VOCAB_SET.has(dd) || isFoodWord(dd))) out = dd;
    else {
      // Two food words run together ("friedrice").
      for (let i = 3; i <= w.length - 3 && out === w; i++) {
        const a = w.slice(0, i);
        const b = w.slice(i);
        if ((VOCAB_SET.has(a) || isFoodWord(a)) && (VOCAB_SET.has(b) || isFoodWord(b))) out = `${a} ${b}`;
      }
      if (out === w) {
        // Short words only by a letter dropped or doubled ("rol" -> "roll"); longer ones by any one edit, very long by two.
        const cap = w.length >= 9 ? 2 : 1;
        let best: string | undefined;
        let bestD = cap + 1;
        let tie = false;
        for (const v of VOCAB) {
          if (w.length <= 3 && !(w === "rol" && v === "roll")) continue;
          if (w.length <= 4 && Math.abs(v.length - w.length) !== 1) continue;
          // Typos keep the first letter ("ice" is never "rice").
          if (v[0] !== w[0]) continue;
          const dv = Math.min(dist(w, v, cap), dist(dd, v, cap));
          if (dv < bestD) {
            best = v;
            bestD = dv;
            tie = false;
          } else if (dv === bestD && best && v !== best && !(v.startsWith(best) || best.startsWith(v))) tie = true;
        }
        if (best && bestD <= cap && !tie) out = best;
      }
    }
  }
  fixCache.set(w, out);
  return out;
}

/** The text with food typos resolved ("biryaani" -> "biryani", "sanwich" -> "sandwich", "friedrice" -> "fried rice"). */
export function fixFoodTypos(t: string, plain: ReadonlySet<string>): string {
  // "fried rise": a rice word after fried.
  const s = t.replace(/\bfried ris(?:e|ee)\b/g, "fried rice");
  return s.replace(/[a-z]+/g, (w) => fixWord(w, plain));
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Negation scope
// ---------------------------------------------------------------------------------------------------------------

/** Negators before a list. Strong ones carry across commas; weak ones ("no", "not") only when the list is joined. */
const PRE_STRONG: string[][] = [
  ["everything", "except"], ["everything", "but"], ["anything", "but"], ["anything", "except"], ["except", "for"], ["except"],
  ["other", "than"], ["apart", "from"], ["besides"], ["rule", "out"], ["ruling", "out"], ["exclude"], ["excluding"], ["minus"],
  ["nothing", "with"], ["none", "of"], ["bina"],
  ["not", "in", "the", "mood", "for"], ["not", "in", "mood", "for"], ["no", "mood", "for"], ["not", "feeling"], ["not", "craving"],
  ["dont", "feel", "like"], ["leave", "out"], ["leave", "off"], ["keep", "out"], ["take", "out"], ["get", "rid", "of"],
  ["no", "thanks", "to"], ["sick", "of"], ["tired", "of"], ["bored", "of"], ["had", "enough", "of"],
];
const PRE_WEAK: string[][] = [
  ["dont", "want"], ["do", "not", "want"], ["dont", "give", "me"], ["no", "more"], ["without"], ["skip"], ["avoid"], ["drop"],
  ["no"], ["not"], ["koi", "bhi", "nahi"],
];
/** Negators after a list ("X, Y, Z hata do", "X Y Z kuch nahi chahiye", "X, Y - not in the mood for any"). */
const POST: string[][] = [
  ["not", "in", "the", "mood"], ["not", "in", "mood"], ["not", "feeling"], ["kuch", "nahi", "chahiye"], ["kuch", "nahi"],
  ["nahi", "chahiye"], ["nahin", "chahiye"], ["mat", "dikhana"], ["mat", "dikhao"], ["mat", "bhejo"], ["mat", "lao"],
  ["hata", "do"], ["hata", "dena"], ["hata", "dijiye"], ["hatao"], ["hata"], ["ke", "alawa"], ["ke", "alava"], ["ke", "siwa"],
  ["ke", "siva"], ["ke", "ilawa"], ["ke", "bina"], ["ko", "chhodke"], ["ko", "chhod", "ke"], ["chhod", "ke"], ["chhodke"],
  ["chhod", "do"], ["chhodo"], ["chodo"], ["chhoddo"], ["rehne", "do"], ["rehne", "dena"], ["hatao"], ["hata", "do"], ["nahi", "khana"], ["nahi"], ["nahin"], ["mat"], ["nako"], ["is", "out"], ["are", "out"],
  ["not", "for", "me"], ["nope"],
];
const SEP = new Set([",", "n", "and", "or", "ya", "aur", "nor", "&", "plus", "or", "na"]);
const CONJ = new Set(["n", "and", "or", "ya", "aur", "nor", "&"]);
const LIST_FILL = new Set(["the", "a", "an", "any", "some", "koi", "no", "not", "bhi", "those", "these", "all", "of", "ye", "yeh", "wala", "wali", "wale", "type", "kind", "sab", "sabhi", "saare", "sare", "items", "dishes", "wagera", "vagera", "etc", "please", "pls"]);

function at(tok: string[], i: number, seq: string[]): boolean {
  for (let k = 0; k < seq.length; k++) if (tok[i + k] !== seq[k]) return false;
  return true;
}

export interface NegScope { excluded: string[]; text: string; spans: string[] }

/** Food words inside a negator's scope: excluded, and blanked from the text the search reads. Commas come as " , ". */
export function negationScope(t: string): NegScope {
  const tok = t.trim().split(/\s+/).filter(Boolean);
  // Which tokens are food: any food or cuisine pattern covering them (so "fried rice" is two food tokens).
  const isFood = new Array<boolean>(tok.length).fill(false);
  const starts: number[] = [];
  let pos = 1;
  const joined = ` ${tok.join(" ")} `;
  for (const w of tok) {
    starts.push(pos);
    pos += w.length + 1;
  }
  const mark = (re: RegExp) => {
    const g = new RegExp(re.source, "g");
    let m: RegExpExecArray | null;
    while ((m = g.exec(joined))) {
      const a = m.index;
      const b = a + m[0].length;
      for (let i = 0; i < tok.length; i++) if (starts[i]! < b && starts[i]! + tok[i]!.length > a && /[a-z]/.test(tok[i]!)) isFood[i] = true;
      if (m[0].length === 0) g.lastIndex++;
    }
  };
  for (const f of FOODS) mark(f.said);
  for (const c of CUISINES) mark(c.said);
  const neg = new Array<boolean>(tok.length).fill(false);
  const used = new Array<boolean>(tok.length).fill(false);

  // Before a list.
  for (let i = 0; i < tok.length; i++) {
    const strong = PRE_STRONG.find((s) => at(tok, i, s));
    const weak = strong ? undefined : PRE_WEAK.find((s) => at(tok, i, s));
    const cue = strong ?? weak;
    if (!cue) continue;
    let j = i + cue.length;
    const items: number[] = [];
    let commaOnly = true;
    let sawItem = false;
    let last = j;
    while (j < tok.length) {
      const w = tok[j]!;
      if (isFood[j]) {
        items.push(j);
        sawItem = true;
        last = j;
      } else if (w === ",") {
        if (!sawItem) break; // "no no, rolls": the comma ends an empty scope.
      } else if (SEP.has(w) && sawItem) {
        if (CONJ.has(w)) commaOnly = false;
      } else if (LIST_FILL.has(w)) {
        // fillers and repeated negators inside the list ("no rolls no thali")
      } else break;
      j++;
    }
    if (!items.length) continue;
    // A weak negator with only commas: the first item ("no paneer, north indian dinner"); a list closed by "ke" keeps all.
    let take = items;
    if (weak && commaOnly && tok[last + 1] !== "ke") {
      const firstEnd = items.findIndex((k, n) => n > 0 && tok.slice(items[n - 1]! + 1, k).includes(","));
      if (firstEnd > 0) take = items.slice(0, firstEnd);
    }
    for (const k of take) neg[k] = true;
  }
  // After a list.
  for (let i = 1; i < tok.length; i++) {
    const cue = POST.find((s) => at(tok, i, s));
    if (!cue) continue;
    if (used[i]) continue;
    let j = i - 1;
    let sawItem = false;
    while (j >= 0) {
      const w = tok[j]!;
      if (isFood[j]) {
        neg[j] = true;
        sawItem = true;
      } else if ((SEP.has(w) || w === "-") && sawItem) {
        // list joints
      } else if (LIST_FILL.has(w) && w !== "no" && w !== "not") {
        // fillers
      } else break;
      j--;
    }
    for (let k = i; k < i + cue.length; k++) used[k] = true;
  }
  // The excluded spans (contiguous negated food tokens) and the text without them.
  const spans: string[] = [];
  const out: string[] = [];
  let cur: string[] = [];
  for (let i = 0; i < tok.length; i++) {
    if (neg[i]) {
      cur.push(tok[i]!);
      continue;
    }
    if (cur.length) {
      spans.push(cur.join(" "));
      cur = [];
      out.push(" ");
    }
    out.push(tok[i]!);
  }
  if (cur.length) spans.push(cur.join(" "));
  const excluded: string[] = [];
  for (const s of spans) {
    const x = ` ${s} `;
    for (const c of CUISINES) if (c.said.test(x) && !excluded.includes(c.key)) excluded.push(c.key);
    let rest = x;
    for (const f of FOODS) {
      const g = new RegExp(f.said.source, "g");
      if (g.test(rest)) {
        if (!excluded.includes(f.key)) excluded.push(f.key);
        rest = rest.replace(new RegExp(f.said.source, "g"), " ");
      }
    }
  }
  return { excluded, text: ` ${out.join(" ").replace(/\s+/g, " ").trim()} `, spans };
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Slots: price, rating, delivery time
// ---------------------------------------------------------------------------------------------------------------

const PRICE_CUE = new Set(["rs", "inr", "rupees", "rupaye", "rupay", "bucks", "budget", "tops", "max", "maximum", "tak", "under", "below", "upto", "within", "sasta", "cheaper", "drop", "down", "price", "cost", "kam", "less", "zyada", "atmost", "most", "lower"]);
const RATING_CUE = new Set(["star", "stars", "rated", "rating", "ratings", "up", "upar", "plus", "above", "atleast", "least", "minimum", "min_rating"]);
const TIME_CUE = new Set(["min", "mins", "minute", "minutes", "deliver", "delivery", "delivered", "pahuche", "pahunche", "pahunch", "arrive", "arrives", "eta", "ghante"]);

const CORRECT_NUM = /\b(?:bola|boli|bole|said|say|kaha|meant|mean|bataya|told|typo|typed|likha|tha)\b/;
const PRICE_ANY = /\b(?:cheaper|cheap|sasta|saste|sasti|budget|price|rs|rupees|under|tak|max|kam)\b/;
const TIME_ANY = /\b(?:min|mins|minute|minutes|deliver|delivery|eta)\b/;

export interface Slots { maxPaise?: number; minRating?: number; maxMinutes?: number }

/** Numbers by their unit and cue words, clause by clause ("40 min delivery, 4 stars up, budget 320 tops"). */
export function slotsOf(t: string): Slots {
  const out: Slots = {};
  const clauses = t.split(/ , |\bthen\b/);
  for (const cl of clauses) {
    const tok = cl.trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < tok.length; i++) {
      if (!/^\d+(?:\.\d)?$/.test(tok[i]!)) continue;
      const n = Number(tok[i]);
      // The number corrected away ("600 not 60", "400 bola tha 40 nahi") is never the filter.
      if (/^(?:not|na|nahi|nahin)$/.test(tok[i - 1] ?? "") || /^(?:nahi|nahin)$/.test(tok[i + 1] ?? "")) continue;
      const near = (d: number) => tok.slice(Math.max(0, i - d), i).concat(tok.slice(i + 1, i + 1 + d));
      const after1 = tok[i + 1];
      const w = near(3);
      // The unit right after the number decides first ("20 min", "4.5 star", "300 rs").
      let kind: "price" | "rating" | "time" | undefined;
      if (after1 && /^(?:min|mins|minute|minutes)$/.test(after1)) kind = "time";
      else if (after1 && /^(?:star|stars|plus|rated|rating)$/.test(after1) && n <= 5) kind = "rating";
      else if (after1 && /^(?:rs|rupees|rupaye|rupay|bucks|inr)$/.test(after1)) kind = "price";
      else if (n <= 5 && w.some((x) => RATING_CUE.has(x))) kind = "rating";
      else if (w.some((x) => TIME_CUE.has(x)) && !w.some((x) => /^(?:rs|rupees|budget|tops|tak|sasta|cheaper|kam|less|under|below|max|price)$/.test(x)) && n <= 120) kind = "time";
      else if (n >= 20 && w.some((x) => PRICE_CUE.has(x))) kind = "price";
      else if (n >= 20 && after1 && /^(?:me|mein|main|mai)$/.test(after1) && !tok.some((x) => TIME_CUE.has(x))) kind = "price";
      // A bare number in its own clause ("even cheaper then, 70"): a price when the message says price anywhere.
      else if (n >= 20 && tok.length <= 2 && PRICE_ANY.test(t) && !TIME_ANY.test(t)) kind = "price";
      // A number said as a correction with no unit ("arre 120 bola tha", "I said 600"): a budget.
      else if (n >= 20 && CORRECT_NUM.test(t) && !TIME_ANY.test(t)) kind = "price";
      if (kind === "time" && out.maxMinutes === undefined) out.maxMinutes = n;
      else if (kind === "rating" && out.minRating === undefined && n >= 1 && n <= 5) out.minRating = n;
      else if (kind === "price" && out.maxPaise === undefined && n >= 20) out.maxPaise = n * 100;
    }
  }
  return out;
}
