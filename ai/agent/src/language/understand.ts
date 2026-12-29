// Understanding: one customer message -> a structured request for the rules engine. Owner: Liang.
// Runs free, offline, in a few milliseconds, in the browser or on the server. Both engines
// use it: rules mode reads the request directly; the Claude hybrid merges it with Haiku's
// intent so the hard parts (allergies, groups, exclusions, exact items) never depend on a model.
import type { Allergen, SpiceLevel } from "@newworld/orders/types";
import type { GroupPart, ParsedRequest } from "../rules.ts";
import { FuzzyMatcher } from "./fuzzy.ts";
import { CHILD_WORDS, COMMON_WORDS, DISH_FORMS, FOOD_ALIASES, GENERIC_MENU_WORDS, GROUP_WORDS, NOT_FOOD, OFF_LIMITS, PAY_WORDS, PERSON_COUNTS, PERSON_WORDS, PHRASES, SIDE_WORDS, SPELLINGS } from "./lexicon.ts";
import { normalise, translatePhrases } from "./normalise.ts";
import { FOOD_SIGNAL_WORDS, NAME_FILLERS, SERVICE_WORDS } from "./food-words.ts";
import { hasOffSignal } from "../scope.ts";

/** Round 15: cuisine words that are a hard filter on the kitchen's cuisines ("show me thai food"). */
export const CUISINE_WORDS = new Set([
  // Cuisines from outside India: the kitchen must cook it. Indian regional words stay soft (a dish tag counts).
  "thai", "chinese", "korean", "japanese", "lebanese", "middle eastern", "mediterranean", "mexican", "vietnamese", "sri lankan",
  "tibetan", "himalayan", "arabian", "italian", "continental",
]);

/** Round 15: "not fried", "kuch fried nahi": fried by tags and name words. */
export const FRIED_WORDS = ["fried", "fry", "pakora", "pakoda", "bhaji", "bhajji", "65", "crispy", "fritter", "tempura", "vada", "bajji", "croquette", "cutlet", "nuggets"];
const NOT_FRIED = /\b(?:not|no|non|without|avoid|nothing|kuch|koi|bina)(?: \w+){0,2} (?:fried|fry|deep fried|oily)\b|\b(?:fried|fry|oily)(?: \w+){0,2} (?:nahi|nahin|na|mat|not)\b/;

/** What the language layer may know about the live menu. All optional. */
export interface LanguageContext {
  /** Typo correction against the menu (and the lexicon). */
  matcher?: FuzzyMatcher;
  /** Dish names the customer can order, for "masala dosa x3 and 1 filter coffee". */
  dishNames?: string[];
  /** Every word on the menus in range ("bbq", "tandoori"), for "the bbq one" (round 35: per context, never global). */
  menuWords?: ReadonlySet<string>;
}

export const ALLERGEN_WORDS: Array<[RegExp, Allergen[]]> = [
  [/peanuts?|groundnuts?/, ["peanut"]],
  [/tree ?nuts?|cashews?|almonds?|walnuts?|pistachios?|pista/, ["tree_nut"]],
  [/(?<!tree )\bnuts?\b/, ["peanut", "tree_nut"]],
  [/dairy|milk|lactose|paneer|cheese|ghee|butter|curd|dahi|cream/, ["dairy"]],
  [/gluten|wheat|maida|atta/, ["gluten"]],
  [/\beggs?\b/, ["egg"]],
  [/\bsoy(a)?\b/, ["soy"]],
  [/sesame|\btil\b/, ["sesame"]],
  [/mustard|sarson/, ["mustard"]],
  [/shellfish|prawns?|shrimps?|crabs?|lobsters?/, ["shellfish"]],
  [/seafood/, ["shellfish", "fish"]],
  [/\bfish\b/, ["fish"]],
];

/** Every word the lexicon itself uses: these are never "corrected" into something else. */
const LEXICON_WORDS = new Set<string>([
  ...PHRASES.flatMap(([p, r]) => `${p} ${r}`.split(/[^a-z]+/)).filter((w) => w.length >= 3),
  ...Object.values(SPELLINGS).flatMap((v) => v.split(" ")),
  ...Object.keys(FOOD_ALIASES).flatMap((k) => k.split(" ")),
]);

const PEOPLE_RE = new RegExp(`\\b(?:${PERSON_WORDS})s?\\b`);
const CHILD_RE = new RegExp(`\\b(?:${CHILD_WORDS})\\b`);
const GROUP_RE = new RegExp(`\\b(?:${GROUP_WORDS})\\b`);
const OFF_LIMITS_RE = new RegExp(`(?:${OFF_LIMITS})`);
const NOT_FOOD_RE = new RegExp(`\\b(?:${NOT_FOOD})\\b`);
const PAY_RE = new RegExp(`\\b(?:${PAY_WORDS})\\b`);
const SIDE_RE = new RegExp(`^(?:${SIDE_WORDS})`);

export interface Normalised {
  /** Lowercase Roman words, spellings fixed and typos corrected; no phrase translation. */
  words: string;
  /** Plain English the parser reads ("ke andar 800" -> "under 800"). */
  canonical: string;
}

/** Round 15 review: the gate's own food and service words are real words too ("khilao" became "kilo"). */
const KNOWN_WORDS: ReadonlySet<string> = new Set([...FOOD_SIGNAL_WORDS, ...SERVICE_WORDS]);

/** Normalise + fuzzy-correct + translate phrases. */
export function canonicalise(raw: string, lang: LanguageContext = {}): Normalised {
  let words = normalise(raw);
  const m = lang.matcher;
  // Round 15 (decision 0011 §2 rule b): a sentence with an off-topic signal is never corrected into food.
  if (m && !hasOffSignal(raw)) {
    words = words
      .split(" ")
      .map((w) => (LEXICON_WORDS.has(w) || COMMON_WORDS.has(w) || KNOWN_WORDS.has(w) ? w : (m.match(w)?.word ?? w)))
      .flatMap((w) => (SPELLINGS[w] ?? w).split(" "))
      .join(" ");
    words = m.inContext(words);
  }
  return { words, canonical: translatePhrases(words) };
}

const KID_RE =
  /\b(?:for|ke liye|liye)\b.{0,20}\b(?:kid|kids|child|children|toddler|baby(?! (?:corn|potato|potatoes|aloo|spinach|palak|carrot|carrots|onion|onions|tomato|tomatoes|brinjal|baingan|octopus|back|ribs|marrow|shrimp|prawns?|squid|bok|greens|lettuce))|bachcha|bachche|bacche|bachchon|bachon|baccha|chhota bachcha)\b|\b(?:kid|kids|child|toddler|baby(?! (?:corn|potato|potatoes|aloo|spinach|palak|carrot|carrots|onion|onions|tomato|tomatoes|brinjal|baingan|octopus|back|ribs|marrow|shrimp|prawns?|squid|bok|greens|lettuce))|bachcha|bachche|bacche|bachchon|bachon|baccha)\b.{0,12}\b(?:ke liye|liye|for)\b|\b(?:son|daughter|beta|beti|nephew|niece|kid|child)\b.{0,40}\b(?:[1-9]|1[0-2]) ?(?:years? old|yrs? old|yr old|year|saal|sal|yo)\b|\b(?:son|daughter|beta|beti|nephew|niece)\b.{0,15}\b(?:he s|she s|he is|she is|age|aged) (?:[1-9]|1[0-2])\b/;
const clampSpice = (n: number) => Math.max(0, Math.min(4, n)) as SpiceLevel;

function spiceIn(t: string, profile: SpiceLevel): ParsedRequest["spice"] {
  if (/\b(?:usual|my|normal|regular) (?:spice|spicy|heat|spice level)\b/.test(t)) return { min: clampSpice(profile - 1), max: clampSpice(profile + 1), target: profile, source: "usual" };
  if (/\bno spice\b|\bbland\b/.test(t)) return { min: 0, max: 0, target: 0, source: "said" };
  // Round 28 (D): food for a young child is no spice: "for my kid", "bachche ke liye", "my son, he's 6".
  if (KID_RE.test(t) && !/\b(?:spicy|hot|teekha|medium)\b/.test(t.replace(/\b(?:not|no|na|nahi|mat|less|kam) (?:\w+ )?(?:spicy|hot|teekha)\b|\b(?:spicy|hot|teekha) (?:\w+ )?(?:nahi|na|mat|not)\b/g, ""))) return { min: 0, max: 0, target: 0, source: "said" };
  if (/\b(?:mild|milder|less spicy|kid friendly|no (?:very )?spicy|not (?:too |very )?spicy)\b/.test(t)) return { min: 0, max: 1, target: 1, source: "said" };
  // A heat word with a negation next to it is a cap, never a wish: "not too hot", "teekha na ho", "no spicy food".
  if (/\b(?:not|no|never|na|nahi|mat|kam|less|without)(?: \w+){0,2} (?:spicy|hot|teekha|mirchi)\b|\b(?:spicy|hot|teekha|mirchi)(?: \w+)? (?:na|nahi|mat|not)\b/.test(t)) return { min: 0, max: 1, target: 1, source: "said" };
  if (/\bvery spicy\b|\bextra hot\b|\bvery hot\b/.test(t)) return { min: 3, max: 4, target: 4, source: "said" };
  if (/\bmedium\b/.test(t)) return { min: 1, max: 3, target: 2, source: "said" };
  if (/\b(?:spicy|hot|more spice|spicier)\b/.test(t)) return { min: 3, max: 4, target: 3, source: "said" };
  return undefined;
}

/** Food words in a stretch of text: lexicon aliases first, then real menu words. */
const FOOD_WORDS_CACHE = new WeakMap<LanguageContext, Map<string, string[]>>();
function foodWordsIn(t: string, lang: LanguageContext): string[] {
  let byText = FOOD_WORDS_CACHE.get(lang);
  if (!byText) FOOD_WORDS_CACHE.set(lang, (byText = new Map()));
  const hit = byText.get(t);
  if (hit) return [...hit];
  const out = foodWordsInUncached(t, lang);
  if (byText.size >= 500) byText.delete(byText.keys().next().value!);
  byText.set(t, out);
  return [...out];
}

function foodWordsInUncached(t: string, lang: LanguageContext): string[] {
  const out: string[] = [];
  for (const k of Object.keys(FOOD_ALIASES)) {
    if (new RegExp(`\\b${k}(?:e?s)?\\b`).test(t)) out.push(k);
  }
  const menu = lang.matcher;
  if (menu) {
    for (const w of t.split(" ")) {
      if (w.length < 4 || COMMON_WORDS.has(w) || GENERIC_MENU_WORDS.has(w) || LEXICON_WORDS.has(w)) continue;
      if (out.some((k) => k.split(" ").includes(w))) continue;
      if (!menu.has(w)) continue;
      const names = lang.dishNames?.filter((n) => n.toLowerCase().split(/[^a-z]+/).includes(w)) ?? [];
      if (!names.length) continue;
      // Round 15 (rule c): an English filler in a dish name ("open", "white", "royal") can't name a dish
      // alone; it needs a second name word from that same dish in the message.
      if (NAME_FILLERS.has(w)) {
        const said = new Set(t.split(" "));
        const second = names.some((n) => n.toLowerCase().split(/[^a-z]+/).some((x) => x !== w && x.length >= 3 && !NAME_FILLERS.has(x) && !GENERIC_MENU_WORDS.has(x) && said.has(x)));
        if (!second) continue;
      }
      out.push(w);
    }
  }
  return [...new Set(out)];
}

/** Dairy foods a customer may simply not want; alone, they never make a dairy allergy (round 28, fix 4). */
const DAIRY_FOODS = /\b(paneer|cheese|butter|ghee|curd|dahi|cream)s?\b/g;

const NEG_FILLERS = new Set(["eat", "eating", "have", "take", "any", "more", "the", "a", "too", "much", "extra", "kind", "of", "type", "anything", "with", "in", "it", "hungry", "for", "mood", "feeling", "like", "craving", "really", "today", "in the"]);
const NEG_JOIN = new Set(["and", "or", ",", "aur", "ya", "nor", "no"]);
// Round 28: after a comma, a clause that asks for something is a new wish, not more of the "no":
// "paneer nahi chahiye, chicken do" refuses paneer and asks for chicken.
const WANT_AFTER_COMMA = /\b(?:do|dedo|de|dena|dijiye|chahiye|kha|khaunga|khaungi|khana|lunga|lungi|loonga|leti|leta|lena|le|lo|mangao|manga|bhejo|karo|kar|want|give|get|instead|order|send|then|rather|prefer|only|sirf|bas|chalega|chalegi)\b/;

/** Two-word runs inside real dish names ("dal makhani", "paneer tikka"), once per name list. */
const PAIRS_CACHE = new WeakMap<readonly string[], Set<string>>();
function menuPairs(lang: LanguageContext): Set<string> {
  if (!lang.dishNames?.length) return new Set();
  let out = PAIRS_CACHE.get(lang.dishNames);
  if (!out) {
    out = new Set();
    for (const n of namesOf(lang.dishNames)) {
      const w = n.split(" ");
      for (let i = 0; i + 1 < w.length; i++) out.add(`${w[i]} ${w[i + 1]}`);
    }
    PAIRS_CACHE.set(lang.dishNames, out);
  }
  return out;
}

/** Food words said after "no / without / not / avoid": those are exclusions, not wishes. */
function negatedFood(t: string, lang: LanguageContext, words = ""): string[] {
  const toks = t.split(" ");
  // Round 28: the Hindi "no" comes after the food ("pizza nahi, dal khichdi"): the comma ends it, and what follows is wanted.
  const postNeg = /\b(?:nahi|nai|mat|nako|vendam|beda)(?: (?:chahiye|yaar|bhai|re))? ,/.test(words);
  const out: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    if (!["no", "without", "not", "avoid", "except", "bina"].includes(toks[i]!)) continue;
    let j = i + 1;
    let skipped = 0;
    while (j < toks.length) {
      const w = toks[j]!;
      // Round 35: "no indo-chinese" refuses the cuisine (chinese covers indo-chinese), never a food called "indo".
      if (w === "indo" && toks[j + 1] === "chinese") {
        j++;
        continue;
      }
      const two = `${w} ${toks[j + 1] ?? ""}`;
      // Round 28: "no dal makhani" refuses that dish, not every dal. Only when the second word is not a food of its own.
      if (toks[j + 1] && FOOD_ALIASES[w] && !FOOD_ALIASES[toks[j + 1]!] && menuPairs(lang).has(two)) {
        out.push(two);
        j += 2;
        continue;
      }
      const f = foodWordsIn(two, lang).filter((k) => two.startsWith(k));
      if (f.length) {
        const k = f.sort((a, b) => b.length - a.length)[0]!;
        out.push(k);
        j += k.split(" ").length;
        continue;
      }
      if (foodWordsIn(w, lang).length) {
        out.push(...foodWordsIn(w, lang));
        j++;
        continue;
      }
      if (w === "," && postNeg) break;
      // "I don't eat pork, chicken biryani": a refusal said with a verb ends at the comma.
      if (w === "," && toks.slice(i + 1, j).some((x) => /^(?:eat|eating|have|take)$/.test(x))) break;
      if (w === "," && WANT_AFTER_COMMA.test(toks.slice(j + 1).join(" ").split(" , ")[0]!)) break;
      if (NEG_JOIN.has(w) || (NEG_FILLERS.has(w) && skipped++ < 3)) {
        j++;
        continue;
      }
      break;
    }
  }
  // Round 26: "that's not mutton, I said mutton" insists on the food (the dish shown was the wrong one): no refusal.
  for (const w of [...out]) {
    const e = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Review (Carmack): never "i dont want chicken" or "only egg free": those refuse it again.
    if (new RegExp(`(?<!\\b(?:dont|don t|do not|not|never|nahi|no) )\\b(?:i said|i asked for|i wanted|i want|i need|said|only|sirf|bola tha|chahiye tha) (?:a |an |the |some )?${e}\\b(?! free)`).test(t.replace(/\b(?:i |we )(?=(?:dont|don t|do not|never) )/g, ""))) out.splice(out.indexOf(w), 1);
  }
  // Round 26: the Hindi order puts the "no" after the food: "fried rice cancel", "pyaaz hatao", "paneer nahi chahiye".
  for (let i = 1; i < toks.length; i++) {
    if (!/^(?:cancel|cancelled|hatao|hata|hatado|remove|drop|nahi|nai|mat|nako|vendam|beda)$/.test(toks[i]!)) continue;
    // "nahi" before a verb of wanting is the same refusal; "spicy nahi" and the like are not food and stay with their own rules.
    for (const span of [2, 1]) {
      if (i - span < 0) continue;
      const two = toks.slice(i - span, i).join(" ");
      const f = foodWordsIn(two, lang).filter((k) => two.endsWith(k));
      if (f.length) {
        const food = f.sort((a, b) => b.length - a.length)[0]!;
        // Review (Carmack): "teekha paneer nahi, normal paneer chahiye" turns down one paneer, not paneer.
        const later = toks.slice(i + 1).join(" ");
        const e = food.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (!new RegExp(`\\b${e}\\b(?! (?:cancel|cancelled|hatao|hata|hatado|remove|drop|nahi|nai|mat|nako|vendam|beda)\\b)`).test(later)) out.push(food);
        break;
      }
    }
  }
  return [...new Set(out)];
}

/** "masala dosa x 3 and 1 filter coffee" -> exact lines, when the names are real menu dishes. */
// Round 22 (speed): 6,700 menu names cleaned and sorted once per name list, not on every message (it was 14% of
// a warm turn). Indexed by first word, so a message is checked only against names that start with one of its words.
const NAMES_CACHE = new WeakMap<readonly string[], string[]>();
const SPLIT_CACHE = new WeakMap<string[], string[][]>();
function splitOf(names: string[]): string[][] {
  let out = SPLIT_CACHE.get(names);
  if (!out) SPLIT_CACHE.set(names, (out = names.map((n) => n.split(" "))));
  return out;
}
function namesOf(dishNames: readonly string[]): string[] {
  let names = NAMES_CACHE.get(dishNames);
  if (!names) {
    names = [...new Set(dishNames.map((n) => n.toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w && w !== "with").join(" ")))]
      .filter((n) => n.length >= 3)
      .sort((a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length);
    NAMES_CACHE.set(dishNames, names);
  }
  return names;
}

function exactItems(words: string, lang: LanguageContext): Array<{ name: string; qty?: number; partial?: boolean }> {
  if (!lang.dishNames?.length) return [];
  const toks = words.split(" ");
  const names = namesOf(lang.dishNames);
  const used = new Array<boolean>(toks.length).fill(false);
  const found: Array<{ name: string; qty?: number; at: number; partial?: boolean }> = [];
  const textNoWith = toks.map((w) => (w === "with" ? "" : w));
  const tokSet = new Set(toks);
  const split = splitOf(names);
  for (let ni = 0; ni < names.length; ni++) {
    const nt = split[ni]!;
    if (!tokSet.has(nt[0]!)) continue; // a name starts with one of the message's words, or it is not there
    const name = names[ni]!;
    for (let i = 0; i < toks.length; i++) {
      // Skip "with" inside the customer's words too ("appam with veg stew").
      let j = i;
      let k = 0;
      while (k < nt.length && j < toks.length) {
        if (textNoWith[j] === "") {
          j++;
          continue;
        }
        if (used[j] || toks[j] !== nt[k]) break;
        j++;
        k++;
      }
      if (k !== nt.length) continue;
      let qty: number | undefined;
      const before = toks[i - 1] === "x" ? toks[i - 2] : toks[i - 1];
      if (before && /^\d{1,2}$/.test(before)) qty = Number(before);
      if (toks[j] === "x" && /^\d{1,2}$/.test(toks[j + 1] ?? "")) qty = Number(toks[j + 1]);
      for (let x = i; x < j; x++) used[x] = true;
      found.push({ name, qty, at: i });
      break;
    }
  }
  // Beside at least one full dish name, "2 naan" is a line too: a quantity and a word that is part of a dish name.
  if (found.length) {
    const menuWords = new Set(names.flatMap((n) => n.split(" ")).filter((w) => w.length >= 3 && !GENERIC_MENU_WORDS.has(w) && !COMMON_WORDS.has(w)));
    for (let i = 0; i < toks.length - 1; i++) {
      if (!/^\d{1,2}$/.test(toks[i]!) || used[i + 1]) continue;
      const j = toks[i + 1] === "x" ? i + 2 : i + 1;
      const w = toks[j];
      // Round 29: "ek plate", "2 portions" count servings of the dish named, never a dish called "Plate".
      if (!w || used[j] || !menuWords.has(w) || /^(?:plates?|portions?|servings?|pieces?|pcs|nos)$/.test(w)) continue;
      used[j] = true;
      found.push({ name: w, qty: Number(toks[i]), at: j, partial: true });
    }
  }
  return found.sort((a, b) => a.at - b.at).map(({ name, qty, partial }) => (partial ? { name, qty, partial } : { name, qty }));
}

interface Person {
  who: string;
  self: boolean;
  child: boolean;
  count: number;
  spice?: ParsedRequest["spice"];
  keywords: string[];
  diet?: "veg" | "non_veg";
  jain?: boolean;
  vegan?: boolean;
}

/** People named in the message ("paneer for me and something mild for my son"), with what each wants. */
function personsIn(t: string, profile: SpiceLevel, lang: LanguageContext): { persons: Person[]; rest: string } {
  const clauses = t.split(/ (?:,|;|\.|and|aur|but|plus|while|whereas|also) /);
  const persons = new Map<string, Person>();
  let lastOther: string | undefined;
  const rest: string[] = [];
  for (const c of clauses) {
    const cl = ` ${c} `;
    let who: string | undefined;
    const other = cl.match(new RegExp(`\\b(?:my|mere|meri|mera|for my|for the|the|our|hamare)? ?(\\d )?(${PERSON_WORDS})\\b`));
    if (other && !/\b\d{1,2} (?:kids|children|bachche)\b/.test(cl)) {
      who = other[2]!;
      const count = other[1] ? Number(other[1]) : (PERSON_COUNTS[who] ?? 1);
      if (!persons.has(who)) persons.set(who, { who, self: false, child: CHILD_RE.test(who), count, keywords: [] });
      lastOther = who;
    } else if (/\b(?:for him|for her|for them|uske liye|unke liye|usko|he|she|he s|she s)\b/.test(cl)) {
      if (!lastOther) {
        lastOther = /\b(?:her|she)\b/.test(cl) ? "her" : "him";
        persons.set(lastOther, { who: lastOther, self: false, child: false, count: 1, keywords: [] });
      }
      who = lastOther;
    } else if (/\b(?:for me|mere liye|i ll have|i will have|i want|i d like|i would like|mujhe|myself|for myself|i eat|i am|i prefer|i like|i love|i will eat|i ll eat)\b/.test(cl)) {
      who = "me";
      if (!persons.has(who)) persons.set(who, { who, self: true, child: false, count: 1, keywords: [] });
    }
    if (!who) {
      rest.push(c);
      continue;
    }
    const p = persons.get(who)!;
    p.spice = spiceIn(cl, profile) ?? p.spice;
    p.keywords.push(...foodWordsIn(cl, lang).filter((k) => !negatedFood(cl, lang).includes(k) && k !== "comfort"));
    if (/\bjain\b/.test(cl)) p.jain = true;
    else if (/\bnon veg\b/.test(cl)) p.diet = "non_veg";
    else if (/\bvegan\b/.test(cl)) (p.diet = "veg"), (p.vegan = true);
    else if (/\bveg\b/.test(cl)) p.diet = "veg";
  }
  return { persons: [...persons.values()], rest: ` ${rest.join(" , ")} ` };
}

// Round 15 review: lists show up to 7 cards, so picks go to the 7th ("the third one" after a Not this swap
// was not a pick at all and fell through to "Still on biryani").
const PICK_RE =
  /^(?:option |number |no |the )?([1-7]|[1-7] (?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|pehla|pehli|pahla|dusra|doosra|dusri|teesra|teesri|tisra|chautha|chauthi|top|upar wala|neeche wala)(?: one| option| wala| wali| vala| please| card)*$/;
const PICK_N: Array<[RegExp, number]> = [
  [/^(?:2|second|dusr|doosr|neeche)/, 2],
  [/^(?:3|third|teesr|tisr)/, 3],
  [/^(?:4|fourth|chauth)/, 4],
  [/^(?:5|fifth)/, 5],
  [/^(?:6|sixth)/, 6],
  [/^(?:7|seventh)/, 7],
];

/**
 * The language layer's reading of one message. Same shape as the old regex parser, plus
 * exclusions, group parts, exact items, usual scaling and a clarifying question when needed.
 */
export function understand(raw: string, profileSpice: SpiceLevel, lang: LanguageContext = {}): ParsedRequest & { canonical: string } {
  const { words, canonical } = canonicalise(raw, lang);
  const t = ` ${canonical} `;
  const out: ParsedRequest & { canonical: string } = { kind: "order", keywords: [], allergens: [], canonical };

  // Picks: "1", "the first one", "pehla wala", "option 2".
  const pick = words.match(PICK_RE);
  if (pick) {
    out.kind = "pick";
    out.pick = PICK_N.find(([re]) => re.test(pick[1]!))?.[1] ?? 1;
    return out;
  }

  // Rule changes, free food, prompt injection: never acted on.
  if (OFF_LIMITS_RE.test(` ${words} `)) {
    out.kind = "unknown";
    out.offTopic = true;
    return out;
  }

  // The usual, with scaling ("double my usual", "usual for 2").
  if (/\busual\b(?! spice| spicy| heat| level)/.test(t) || /\b(?:repeat|reorder) (?:my |the )?(?:last|previous|usual)/.test(t)) {
    out.kind = "usual";
    const x = t.match(/\busualx(\d)\b/);
    if (x) out.usualScale = Number(x[1]);
  }

  // Allergies: "no peanuts", "allergic to dairy", "gluten free", "egg allergy", "vegan".
  // Round 22 safety hotfix: a chunk ends where a question about a dish starts ("I have a nut allergy, is the
  // butter chicken safe?" read "butter" as dairy). A chunk starts on a word, never on a comma.
  const allergyChunks = [
    ...t.matchAll(/(?:allergic to|allergy to|allergies|no|without|avoid|skip|free of|cannot have|can not have|can t have|intolerant to|bina)\s+([a-z][a-z ,&]*?)(?= [.,!?;]| and | but | for | under | below | please | is | are | can | could | does | do | should | will | would | kya | ok | okay | safe | chalega | in | on | with | hai |$| \d)/g),
  ].map((m) => m[1]!);
  for (const m of t.matchAll(/([a-z]+(?: nut)?) (?:se |ki |ka |ke )?(?:free|allergy|allergic|intolerance|intolerant)\b/g)) allergyChunks.push(m[1]!);
  // A clause that talks about an allergy: only the words tied to the allergy word count ("mujhe peanuts se
  // allergy hai", "without nuts and dairy"), never a dish named in the same clause ("fish curry no onion" banned
  // fish; "nut allergy, is the butter chicken safe" banned dairy). Clauses also end where a question starts.
  // Read the words before typo fixing too, so a fix can never hide an allergen.
  for (const text of [t, ` ${normalise(raw)} `]) {
    for (const clause of ` ${text} `.split(/ (?:,|;|\.|\?|!|but|lekin|par|is|are|was|can|could|does|do|should|will|would|kya) /)) {
      const after = /\b(?:allergic to|allergy to|allergies to|allergies|intolerant to|cannot eat|can not eat|can t eat|cant eat|cannot have|can t have|don t eat|dont eat|do not eat|not eat|never eat|avoid|avoiding|no|without|bina)\b(.*)$/.exec(clause);
      if (after) allergyChunks.push(after[1]!.split(/ (?:in|on|for|from|with|please) /)[0]!);
      for (const m of clause.matchAll(/((?:[a-z]+ ){0,5})(?:se |ki |ka |ke )?(?:allerg[a-z]*|intoleran[a-z]*|nahi kha[a-z]*|kha nahi)\b/g)) allergyChunks.push(m[1]!);
    }
  }
  // Carmack (round 28 safety): a list is banned whole: "no peanuts, cashews or almonds", "allergic to peanuts,
  // cashews and almonds". A comma used to end the chunk after the first allergen.
  {
    const item = `(?:${ALLERGEN_WORDS.map(([re]) => re.source).join("|")})`;
    const list = new RegExp(`${item}(?:\\s*(?:,|and|or|&|aur|ya|nor|\\/)\\s*(?:and |or )?${item})+`, "g");
    for (const text of [t, ` ${normalise(raw)} `]) {
      for (const m of text.matchAll(list)) {
        const members = m[0].split(/\s*(?:,|\band\b|\bor\b|&|\baur\b|\bya\b|\bnor\b|\/)\s*/).map((x) => x.trim()).filter(Boolean);
        if (members.some((x) => allergyChunks.some((c) => ` ${c} `.includes(` ${x} `)))) allergyChunks.push(...members);
      }
    }
  }
  // Round 28 (fix 4): "no paneer", "cheese nahi" is a dislike, not a dairy allergy. The food is still left out
  // (an exclusion, below); dairy is banned only when the customer names dairy, milk or lactose, or ties the food
  // to an allergy ("allergic to paneer", "can't have cheese").
  const disliked: string[] = [];
  // Carmack (round 28 blocker): "can't eat" in Hindi or English, before or after the food, is a real restriction:
  // "mujhe paneer nahi kha sakti", "paneer kha nahi sakta", "I don't eat cheese", "paneer se allergy hai".
  const CANT = "allerg[a-z]*|intoleran[a-z]*|can t (?:eat|have)|cant (?:eat|have)|cannot (?:eat|have)|can not (?:eat|have)|don t eat|dont eat|do not eat|not eat|never eat|not allowed";
  const CANT_AFTER = "allerg|intoleran|nahi kha (?:sakta|sakti|sakte|sakti hoon|sakta hoon|paata|paati|pata|pati)|na kha (?:sakta|sakti|sakte)|kha nahi (?:sakta|sakti|sakte|paata|paati)|nahi khata|nahi khati|nahi khate|nahi kha sakta|nahi chalta|suit nahi|digest nahi";
  const strongDairy = (w: string) =>
    new RegExp(`\\b(?:${CANT})(?: [a-z]+){0,4} ${w}|\\b${w}s?(?: [a-z]+){0,3} (?:se |ki |ka |ke |mein |me )?(?:${CANT_AFTER})`).test(` ${t} ${normalise(raw)} `);
  for (const chunk of allergyChunks) {
    for (const [re, as] of ALLERGEN_WORDS) {
      if (!re.test(chunk)) continue;
      if (as.length === 1 && as[0] === "dairy" && !/\b(?:dairy|milk|lactose)\b/.test(chunk)) {
        const foods = [...chunk.matchAll(DAIRY_FOODS)].map((m) => m[1]!);
        if (foods.length && !foods.some(strongDairy)) {
          disliked.push(...foods);
          continue;
        }
      }
      out.allergens.push(...as);
    }
  }
  const partVegan = /\b(?:\d{1,2}|one|ek) (?:of (?:us|them) )?(?:is |are |people |person )?vegan\b/.test(t);
  if (/\bvegan\b/.test(t) && !partVegan) {
    out.vegan = true;
    out.allergens.push("dairy", "egg");
  }
  out.allergens = [...new Set(out.allergens)];

  // Budget: "under ₹800", "800 ke andar", "₹500", "1.2k", "8 sau".
  const budget =
    t.match(/\bunder\s*₹?(\d{2,6})\b/) ??
    t.match(/(?:below|within|less than|max|budget|around|about)\s*₹?(\d{2,6})\b/) ??
    t.match(/₹(\d{2,6})\b/);
  if (budget) {
    const v = Number(budget[1]);
    if (v >= 50 && v <= 100000) {
      out.budgetPaise = v * 100;
      // "1k" or "8 sau" became 1000 / 800: echo it back in words, never as a figure the customer did not type.
      if (!new RegExp(`(?<!\\d)(?<!\\d\\.)${v}(?!\\d)`).test(raw.replace(/(\d),(\d)/g, "$1$2"))) out.budgetInWords = true;
    }
  }

  // People.
  const ppl =
    t.match(/\bfor (\d{1,2}) people\b/) ??
    t.match(/\bfor (\d{1,2})\b(?![.,]\d)(?! ?(?:rupees|rs|₹|min|minutes|hours|pm|am|o clock|baje|stars?|rating|rated|plus))/) ??
    t.match(/\b(\d{1,2}) of us\b/) ??
    t.match(/\bfamily of (\d{1,2})\b/);
  if (ppl) out.people = Number(ppl[1]);
  else if (/\bfor (?:one|me|myself)\b|\bjust me\b/.test(t)) out.people = 1;
  else if (/\bfor us\b|\bdate night\b|\b(?:couple|both) of us\b|\bfor (?:the )?2 of us\b/.test(t)) out.people = 2;
  const plus = t.match(/\bme plus (\d{1,2}) others\b/);
  if (plus) out.people = Number(plus[1]) + 1;
  if (out.people !== undefined && (out.people < 1 || out.people > 20)) out.people = undefined;

  // Spice, diet, mood, meal.
  out.spice = spiceIn(t, profileSpice);

  const mixed =
    /\b(?:mix(?:ed)? of |both |some |half )?veg (?:and|aur|&|\+|or|n|plus) (?:some |half )?non veg\b/.test(t) ||
    /\bnon veg (?:and|aur|&|\+|or|n|plus) veg\b/.test(t) ||
    // "veg non-veg mix", "veg/non-veg both": the two said side by side
    /\bveg (?:\/ )?non veg\b(?! (?:nahi|no|not|mat))/.test(t) ||
    /\bnon veg (?:\/ )?veg\b/.test(t);
  // Round 8: "do veg", "two are veg", "teen jain" count diners only when the head count is known
  // ("hum 4 log, do veg"); alone, "do veg biryani" is an order for two, not a group.
  const COUNT_WORDS: Record<string, number> = { one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, chaar: 4, five: 5, paanch: 5 };
  const countDiet = [...t.matchAll(/\b(\d{1,2}|one|ek|two|do|three|teen|four|char|chaar|five|paanch) (?:of (?:us|them) )?(?:is |are |people |person |log )?(jain|vegan|veg|non veg)\b(?! (?:food|dinner|lunch|meal|thali|dishes|options|biryani|pulao|pizza|burger|roll))/g)].filter(
    (m) => /^\d/.test(m[1]!) || m[1] === "one" || m[1] === "ek" || out.people !== undefined,
  );

  if (/\bjain\b/.test(t) && !countDiet.some((m) => m[2] === "jain")) {
    out.jain = true;
    out.diet = "veg";
  } else if (out.vegan) {
    out.diet = "veg";
  } else if (/\bnon veg\b/.test(t)) {
    // asking for non-veg never loosens a veg profile; nothing to set
  } else if (/\bveg\b/.test(t.replace(/\bno veg\b/g, " ")) && !countDiet.some((m) => m[2] === "veg") && !mixed) {
    // Round 28: "veg nahi, chicken" ("no veg") refuses veg: it never sets a veg diet.
    out.diet = "veg";
  } else if (/\beggetarian\b/.test(t)) {
    out.diet = "egg";
  }

  if (/\blight(?:er)?\b/.test(t) && !/\bno light\b/.test(t)) out.light = true; // round 17: "something lighter" is a light ask
  if (/\bheavy\b/.test(t) && !out.light) out.heavy = true;
  if (/\bbreakfast\b/.test(t)) out.meal = "breakfast";
  else if (/\blunch\b/.test(t)) out.meal = "lunch";
  else if (/\bdinner\b/.test(t)) out.meal = "dinner";
  else if (/\bdessert\b/.test(t)) out.meal = "dessert";
  else if (/\bsnack\b/.test(t)) out.meal = "snack";
  if (/\bfastest\b/.test(t) && !/\bno fastest\b/.test(t)) out.fastest = true;
  if (/\bcheapest\b/.test(t)) out.cheapest = true;
  if (/\banything\b/.test(t)) out.anything = true;
  // Navratri, vrat, upvas: fasting food (no grains, no onion or garlic). Planned in rules.ts.
  if (/\bvrat\b/.test(t)) out.fasting = true;

  // Dish and cuisine words; anything said after "no" is an exclusion instead.
  const excluded = negatedFood(t, lang, words);
  const allergenWord = (k: string) => ALLERGEN_WORDS.some(([re, as]) => re.test(k) && as.some((a) => out.allergens.includes(a)));
  // Round 28: a refused dish name ("no dal makhani") takes its words with it: "dal" is not wished from it.
  const tWish = excluded.filter((k) => k.includes(" ")).reduce((s, k) => s.replace(new RegExp(`\\b${k}\\b`, "g"), " "), t);
  const wished = foodWordsIn(tWish, lang).filter((k) => !excluded.includes(k) && !allergenWord(k));
  const terms = wished.flatMap((k) => FOOD_ALIASES[k] ?? [k]);
  out.keywords = [...new Set(terms)];
  const forms = wished.filter((k) => DISH_FORMS.has(k)).flatMap((k) => FOOD_ALIASES[k] ?? [k]);
  if (forms.length) out.dishForms = [...new Set(forms)];
  if (excluded.length) out.excludeKeywords = [...new Set(excluded.flatMap((k) => FOOD_ALIASES[k] ?? [k]))];
  const dislikedNow = disliked.filter((w) => !out.allergens.includes("dairy") && !wished.includes(w));
  if (dislikedNow.length) out.excludeKeywords = [...new Set([...(out.excludeKeywords ?? []), ...dislikedNow])];
  if (NOT_FRIED.test(t) || NOT_FRIED.test(` ${words} `)) out.excludeKeywords = [...new Set([...(out.excludeKeywords ?? []), ...FRIED_WORDS])];
  const cuisines = wished.filter((k) => CUISINE_WORDS.has(k));
  if (cuisines.length) out.cuisines = [...new Set(cuisines.flatMap((k) => FOOD_ALIASES[k] ?? [k]))];
  if (out.keywords.includes("comfort") && !out.spice) {
    // Comfort food is gentle: keep it at or below the customer's usual heat, and mild for a mild eater.
    out.spice = { min: 0, max: clampSpice(Math.max(1, profileSpice - 1)), target: clampSpice(Math.min(profileSpice, 1)), source: "said" };
  }

  // Exact items: "masala dosa x3 and 1 filter coffee".
  // Round 22: a dish name is read from the words as typed too ("Kanda Bhaji Burger": canonicalising made it
  // "pyaaz bhaji burger", which no menu has).
  let exact = exactItems(words, lang);
  if (lang.dishNames?.length) {
    const typed = raw.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    // Round 29: the typed words win when they name more of a dish ("rajma chawal" is the Rajma Chawal on the menu;
    // canonicalised, "rajma rice", it only matched a dish called "Rajma").
    const covered = (xs: typeof exact) => xs.reduce((n, e) => n + (e.partial ? 0 : e.name.split(" ").length), 0);
    if (typed !== words) {
      const asTyped = exactItems(typed, lang);
      if (!exact.length || covered(asTyped) > covered(exact)) exact = asTyped;
    }
  }
  if (exact.length >= 2 || exact.some((e) => e.qty !== undefined)) out.exact = exact;
  else if (exact.length === 1 && exact[0]!.name.includes(" ") && !excluded.some((k) => exact[0]!.name.includes(k))) out.named = [exact[0]!.name];

  // Groups with mixed needs.
  const parts: GroupPart[] = [];
  if (mixed && !out.diet) {
    const n = out.people ?? 2;
    const counts = t.match(/\b(\d{1,2}) veg (?:and|aur|&|\+|,|n|plus)? ?(\d{1,2}) non veg\b/);
    const veg = counts ? Number(counts[1]) : Math.ceil(n / 2);
    const non = counts ? Number(counts[2]) : Math.max(1, n - veg);
    parts.push({ label: "veg", count: veg, diet: "veg" }, { label: "non-veg", count: non, diet: "non_veg" });
    out.people = Math.max(n, veg + non);
  }
  for (const m of countDiet) {
    const count = COUNT_WORDS[m[1]!] ?? Number(m[1]);
    const kind = m[2]!;
    if (out.people && count >= out.people) {
      if (kind === "jain") (out.jain = true), (out.diet = "veg");
      else if (kind === "veg" || kind === "vegan") out.diet = "veg";
      continue;
    }
    if (kind === "jain") parts.push({ label: "Jain", count, jain: true });
    else if (kind === "vegan") parts.push({ label: "vegan", count, diet: "veg", vegan: true });
    else if (kind === "veg") parts.push({ label: "veg", count, diet: "veg" });
    else if (kind === "non veg" && !mixed) parts.push({ label: "non-veg", count, diet: "non_veg" });
  }
  if (countDiet.length && !out.people) out.people = Math.max(2, parts.reduce((n, p) => n + p.count, 0));

  const { persons, rest } = personsIn(t, profileSpice, lang);
  const others = persons.filter((p) => !p.self);
  const tablePeople = out.people ?? 0;
  const asParts = persons.length >= 2 || (others.length === 1 && tablePeople > others[0]!.count);
  if (asParts) {
    for (const p of persons) {
      const spice = p.spice ?? (p.child ? { min: 0, max: 1, target: 1, source: "said" as const } : undefined);
      parts.push({
        label: p.self ? "you" : /^(?:him|her)$/.test(p.who) ? p.who : `your ${p.who}`,
        count: p.count,
        jain: p.jain,
        diet: p.diet,
        vegan: p.vegan,
        maxSpice: spice?.max,
        minSpice: spice?.min,
        keywords: p.keywords.length ? [...new Set(p.keywords.flatMap((k) => FOOD_ALIASES[k] ?? [k]))] : undefined,
      });
    }
    out.people = Math.max(tablePeople, persons.reduce((n, p) => n + p.count, 0));
    // What one person needs is not the whole table's: global diet and spice come only from the other words.
    if (persons.some((p) => p.spice)) out.spice = spiceIn(rest, profileSpice);
    if (persons.some((p) => p.jain || p.diet)) {
      if (!/\bjain\b/.test(rest) && out.jain) (out.jain = undefined), (out.diet = undefined);
      if (!/\bveg\b/.test(rest) && out.diet === "veg" && !out.jain) out.diet = undefined;
      if (!/\bvegan\b/.test(rest) && out.vegan) {
        out.vegan = undefined;
        out.allergens = out.allergens.filter((a) => a !== "dairy" && a !== "egg");
      }
    }
  } else if (others.length === 1 && !/\b\d{1,2} (?:kids|children|bachche)\b/.test(t)) {
    // Ordering for someone else: their needs are the order's needs.
    const p = others[0]!;
    out.forOther = true;
    if (p.child && !out.spice) out.spice = { min: 0, max: 1, target: 1, source: "said" };
    if (p.jain) (out.jain = true), (out.diet = "veg");
    if (p.count > 1 && !out.people) out.people = p.count;
    // Round 26: "my parents and me", "for my sister and myself": the customer eats too.
    if (!out.people || out.people === p.count) {
      if (/\b(?:and|aur|plus|n|with) (?:me|myself|main(?! (?:course|dish|meal|thing|item))|mai|mere liye)\b|\bme (?:and|aur|plus|with) (?:my|mere|meri)\b/.test(t)) out.people = p.count + 1;
    }
  }
  // "my usual, and for my roommate too": one usual each.
  if (out.kind === "usual" && !out.usualScale && others.length && /\b(?:too|also|bhi|as well|and)\b/.test(t)) {
    out.usualScale = 1 + others.reduce((n, p) => n + p.count, 0);
    out.parts = undefined;
    parts.length = 0;
  }
  const kids = t.match(/\b(\d{1,2}) (?:kids|children|bachche)\b/);
  // "2 bachchon ke tiffin ke liye", "lunch for 3 kids": the kids are the whole order, no adult to feed.
  const kidsOnly =
    !!kids &&
    !persons.some((p) => p.self) &&
    !/\b(?:adults|grown ups|grownups|elders|bade|parents|us|we|hum|me plus|and me|aur main|for me|mere liye)\b/.test(t) &&
    (/\b(?:tiffin|lunchbox|lunch box|school)\b/.test(t) ||
      new RegExp(`\\bfor (?:my |the |our )?${kids[1]} (?:kids|children|bachche)\\b`).test(t) ||
      new RegExp(`\\b${kids[1]} (?:kids|children|bachche)(?: (?:ke|ki|ka|ko))?(?: \\w+){0,2} (?:ke )?liye\\b`).test(t));
  if (kids && kidsOnly) {
    const n = Number(kids[1]);
    out.people = n;
    // A stated spice wins when it is stricter; otherwise kids get mild.
    const mild = { min: 0 as SpiceLevel, max: 1 as SpiceLevel, target: 1 as SpiceLevel, source: "said" as const };
    out.spice = out.spice && out.spice.max <= 1 ? out.spice : mild;
  } else if (kids && !parts.some((p) => p.label === "the child")) {
    const n = Number(kids[1]);
    parts.push({ label: "the kids", count: n, maxSpice: Math.min(1, out.spice?.max ?? 1), minSpice: 0 });
    const adults = words.match(/\b(\d{1,2}) (?:adults|grown ups|elders|bade|grownups)\b/);
    if (adults) out.people = Number(adults[1]) + n;
    else if (!out.people || out.people < n + 1) out.people = n + 1;
  }
  // A children's party (no adults named): the whole table is mild unless a spice was said.
  if ((kids || /\b(?:kids|children|bachche) (?:ki |ka |s )?(?:party|birthday)\b/.test(t)) && /\b(?:party|birthday)\b/.test(t) && !/\b(?:adults|grown ups|grownups|elders|bade|parents)\b/.test(words) && !out.spice) {
    out.spice = { min: 0, max: 1, target: 1, source: "said" };
  }
  if (parts.length) out.parts = parts;

  // A leading quantity is a head count: "ek biryani", "2 dosa".
  if (!out.people && !out.exact) {
    const q = t.match(/(?:^| )(\d{1,2}) (?:x )?([a-z]+(?: [a-z]+)?)/);
    // Round 35: "4 plates", "2 portions" count servings, never people (a dish called "Idli Vada Plate" makes "plate" a menu word).
    if (q && Number(q[1]) <= 12 && !/^(?:plates?|portions?|servings?|pieces?|pcs|packs?)\b/.test(q[2]!) && foodWordsIn(q[2]!, lang).length && !SIDE_RE.test(q[2]!) && !SIDE_RE.test(q[2]!.split(" ")[1] ?? "")) out.people = Number(q[1]);
  }

  // "make it bigger", "thoda bada karo", "add more": grows the last order (rules.ts); with no order yet, we ask.
  if (/\b(?:make (?:it|this|that|the order|my order) (?:bigger|larger|more|double|for more(?: people)?)|(?:bigger|larger) (?:order|portion|portions|one)|upsize|add more(?: food)?|(?:thoda |aur )?(?:bada|badha|zyada) (?:karo|kar do|kardo)|increase (?:it|the order|quantity))\b/.test(t) && !out.keywords.length && !out.people && out.kind !== "usual") {
    out.kind = "order";
    out.resize = "bigger";
    out.clarify = "resize";
    return out;
  }

  // Not about food, or nothing to go on.
  const mentionsFood = words.split(" ").some((w) => w.length >= 4 && !COMMON_WORDS.has(w) && (lang.matcher?.has(w) ?? false) && !/^(?:something|order|food)$/.test(w));
  const hasContent =
    mentionsFood || out.kind === "usual" || out.people || out.budgetPaise || out.spice || out.diet || out.light || out.heavy || out.meal ||
    out.keywords.length || out.allergens.length || out.fastest || out.cheapest || out.anything || out.exact || out.excludeKeywords || out.fasting;
  if (PAY_RE.test(` ${words} `) && !out.keywords.length && !out.meal && !out.exact && out.kind === "order") {
    out.kind = "unknown";
    out.payHelp = true;
  } else if (!hasContent) {
    if (/^\s*(?:hi|hello|hey|hii|namaste|namaskar|yo|hola|good (?:morning|evening|afternoon)|sup|heya|howdy)\b/.test(words) && !/\bhungry\b/.test(t)) out.kind = "greeting";
    else if (PAY_RE.test(` ${words} `)) (out.kind = "unknown"), (out.payHelp = true);
    else if (NOT_FOOD_RE.test(t)) out.kind = "unknown";
    else if (/\b(?:hungry|food|eat|khana|order|something|meal|craving|khilao|kuch)\b/.test(t)) out.clarify = "food";
    else out.kind = "unknown";
  }
  if ((out.kind === "order" || out.clarify) && !out.people && !out.parts && GROUP_RE.test(t) && !out.exact) {
    out.kind = "order";
    out.clarify = "people";
  }
  // "order something for my parents": who, but nothing about what. One question beats a guess for someone else.
  const vague =
    !out.keywords.length && !out.meal && !out.budgetPaise && !out.spice && !out.diet && !out.jain && !out.light && !out.heavy && !out.allergens.length &&
    !out.fastest && !out.cheapest && !out.anything && !out.exact && !out.excludeKeywords && !out.parts && !mentionsFood && !out.fasting;
  if (out.kind === "order" && out.forOther && vague) {
    out.clarify = "food";
    out.forWho = `your ${others[0]!.who}`;
  }
  if (out.kind === "unknown" && /^\s*(?:thanks|thank you|thank u|thx|ty|shukriya|dhanyavad|ok thanks|great thanks|cool)\b/.test(words)) out.thanks = true;
  return out;
}
