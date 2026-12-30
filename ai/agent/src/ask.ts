// Round 25: one model of what the customer asks for. Owner: Liang.
// The Ask holds every attribute the menu can filter or sort on. `parseAsk` reads a message into it, generically:
// each attribute declares its words and its number pattern once (NUMERIC, WORDS, RELAX below), never a sentence.
// `checkReply` is the invariant run before every reply: no card may break a hard constraint, and a message that
// carried a constraint never gets the generic fallback or the same offer again. In code, ₹0, every mode.
// Allergen and diet guards stay in guard.ts; nothing here can loosen them. Ratings are sample data.
import type { AgentReply, Allergen, Diet, OptionCard, SpiceLevel } from "@newworld/orders/types";
import { SPICE_WORDS } from "./why.ts";

export type SortKey = "nearest" | "fastest" | "cheapest" | "rating" | "popular";

/** Everything the customer asked for that the menu data can check. All optional. */
export interface Ask {
  /** Food words ("burger", "paneer"). A new food replaces these and keeps the rest. */
  dish?: string[];
  /** Food words refused ("no paneer", "not pizza"): no card's dish may be named with them. */
  exclude?: string[];
  diet?: Diet;
  vegan?: boolean;
  jain?: boolean;
  allergens?: Allergen[];
  /** The rating the card shows (the dish's, else the kitchen's; sample data): at least this. */
  minRating?: number;
  /** One dish's menu price, at most this. */
  maxItemPaise?: number;
  /** The whole bill, all in, at most / at least this. */
  maxTotalPaise?: number;
  minTotalPaise?: number;
  /** Delivered within this many minutes (the card's ETA max). */
  maxMinutes?: number;
  people?: number;
  spiceMax?: SpiceLevel;
  spiceMin?: SpiceLevel;
  /** light, healthy, high_protein, high_fibre, keto, sweet, filling. Steer, never filter. */
  tags?: string[];
  size?: "regular" | "medium" | "large";
  /** Ranking only. */
  sort?: SortKey;
  /** How many cards. */
  count?: number;
}

export type AskKey = keyof Ask;
export interface AskOp {
  op: "add" | "replace" | "remove" | "relax";
  key: AskKey;
  value?: unknown;
}
export interface Parsed {
  ask: Ask;
  ops: AskOp[];
  /** The message corrected us ("no, I want 4+", "that's 3.8, I said 4+"). */
  correction: boolean;
  /** "show the closest", "ok, relax it": loosen whatever blocked the last search. */
  relaxBlocking: boolean;
  /** A question about what is on screen ("is it mild?", "kaunsa kam teekha hai"): nothing here is an ask. */
  question: boolean;
  /** Round 26: the spice limit was said as a number on the 0-4 scale ("spice 1 or less"). */
  spiceNum?: boolean;
}

/** Hard filters on a card. */
export const HARD: AskKey[] = ["minRating", "maxItemPaise", "maxTotalPaise", "maxMinutes", "diet", "exclude", "spiceMax"];

/** Steve's rule (round 25): the rating is the one the card shows: the dish's own, else the kitchen's. Filter and card use this. */
export function ratingOf(dish: { rating?: number } | undefined, kitchen: { rating?: number } | undefined): number | undefined {
  return dish?.rating ?? kitchen?.rating;
}

/** The conversation's Ask (kept in state.ts's round-24 state), for search code that holds only the state. */
export function askOf(state: object): Ask | undefined {
  return (state as { s24?: { ask?: Ask } }).s24?.ask;
}

// ---------------------------------------------------------------------------
// Words to tokens: numbers in words and symbols become plain tokens ("four and a half stars" -> "4.5 star")
// ---------------------------------------------------------------------------

const UNITS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90 };
// "one" is a number only before a unit ("one person"); otherwise it points ("that one", "the 3.9 one").
const NUMWORD = Object.keys(UNITS).filter((w) => w !== "one").join("|");
// Hinglish numbers, read only before a unit ("char sau", "do log", "chaar plus"): "do" and "char" are English words too.
const HINDI: Record<string, number> = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, pandrah: 15, bees: 20, pachees: 25, tees: 30, chalis: 40, chaalis: 40, pachas: 50, pachaas: 50 };
const HINDI_UNIT = "sau|hundred|hazaar|hazar|rupay|rupaye|rupees?|rs|log|logo|logon|people|persons?|stars?|plus|min|mins|minute|minutes|mint|minit|rating";

export function tokens(raw: string): string[] {
  let t = ` ${raw.slice(0, 400).toLowerCase()} `
    .replace(/[’']/g, "")
    .replace(/&/g, " and ")
    .replace(/₹\s*/g, " rs ")
    .replace(/[★⭐]/g, " star ")
    .replace(/(\d)\s*\+/g, "$1 plus ")
    .replace(/(\d),(\d{3})\b/g, "$1$2")
    .replace(/\b(\d+(?:\.\d+)?)k\b/g, (_, n) => String(Math.round(Number(n) * 1000)))
    .replace(/(\d)\s*-\s*(?=\d)/g, "$1 to ")
    .replace(/(\d)(?=[a-z])/g, "$1 ")
    .replace(/([a-z])(?=\d)/g, "$1 ")
    .replace(/[^a-z0-9. ]+/g, " ")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ");
  t = t
    .replace(new RegExp(`\\b(${NUMWORD}) and a half\\b`, "g"), (_, w) => String(UNITS[w]! + 0.5))
    .replace(new RegExp(`\\b(${NUMWORD}|\\d) point (${NUMWORD}|\\d)\\b`, "g"), (_, a, b) => `${UNITS[a] ?? a}.${UNITS[b] ?? b}`)
    .replace(new RegExp(`\\b(${Object.keys(HINDI).join("|")})(?= (?:${HINDI_UNIT})\\b)`, "g"), (w) => String(HINDI[w]))
    .replace(new RegExp(`\\b(${NUMWORD}|\\d+) (?:hundred|sau)\\b`, "g"), (_, w) => String((UNITS[w] ?? Number(w)) * 100))
    .replace(/\b(\d+) (?:hazaar|hazar|thousand)\b/g, (_, w) => String(Number(w) * 1000))
    .replace(/\b(?:half an hour|half hour|aadha ghanta|adha ghanta|aadhe ghante|adhe ghante|aadha ghante|aadhe ghanta)\b/g, "30 min")
    // Round 36: "dedh ghante", "ek ghante mein": Hindi hours are minutes too.
    .replace(/\b(?:dedh|deedh) (?:hour|ghanta|ghante)\b/g, "90 min")
    .replace(/\b(?:an|one|1|ek) (?:hour|hr|ghanta|ghante)\b/g, "60 min")
    .replace(/\b(\d) (?:hours?|hrs?|ghante|ghanta)\b/g, (_, n) => `${Number(n) * 60} min`)
    .replace(/\bone (?=(?:person|people|guest|star|plate)\b)/g, "1 ")
    .replace(new RegExp(`\\b(${NUMWORD})\\b`, "g"), (w) => String(UNITS[w]));
  return t.split(/\s+/).filter(Boolean);
}

const isNum = (w: string | undefined) => !!w && /^\d+(?:\.\d+)?$/.test(w);

// ---------------------------------------------------------------------------
// Numeric attributes: a number, a unit or cue nearby, and a direction word. Declared once each.
// ---------------------------------------------------------------------------

type NumKey = "minRating" | "maxMinutes" | "people" | "maxTotalPaise" | "count";
interface NumAttr {
  key: NumKey;
  lo: number;
  hi: number;
  /** A unit next to the number (either side). */
  unit: RegExp;
  /** A word anywhere in the message that makes a bare number this attribute. */
  cue?: RegExp;
}

const NUMERIC: NumAttr[] = [
  { key: "minRating", lo: 1, hi: 5, unit: /^(?:stars?|rating|ratings|rated|rate)$/, cue: /^(?:rating|ratings|rated|stars?)$/ },
  { key: "maxMinutes", lo: 5, hi: 120, unit: /^(?:min|mins|minute|minutes|minit|mint)$/ },
  { key: "people", lo: 1, hi: 30, unit: /^(?:people|persons?|pax|guests?|log|adults|heads)$/ },
  { key: "maxTotalPaise", lo: 30, hi: 100000, unit: /^(?:rs|inr|rupees?|rupaye|rupay|bucks)$/ },
  { key: "count", lo: 1, hi: 10, unit: /^(?:options|choices|picks|suggestions|ideas|cards)$/ },
];

const MIN_BEFORE = /^(?:above|over|more than|at least|atleast|kam se kam|kamse kam|minimum|not less than|no less than|greater than|upwards of|better than|higher than)$/;
const MAX_BEFORE = /^(?:total|in total|total of|final price|final|sab mila ke|sab milake|sab mila kar|all in|all inclusive|ok with|okay with|fine with|happy with|good with|cool with|under|below|less than|within|max|maximum|upto|up to|at most|not more than|no more than|inside|in|budget|budget of|budget is|lower than|cheaper than)$/;
const MIN_AFTER = /^(?:plus|and above|or above|and up|or more|or higher|or better|and higher|upwards|se upar|se zyada|ke upar|minimum)$/;
const MAX_AFTER = /^(?:total|in total|all in|all inclusive|inclusive|sab kuch|sab mila ke|sab milake|final|bhi chalega|bhi chalegi|bhi theek|bhi thik|bhi ok|or less|or below|and below|or under|max|maximum|tak|se kam|ke andar|mein|me|or lower|at most)$/;

/** The comparator around tk[i]: "min", "max" or undefined. The nearest phrase wins. */
function direction(tk: string[], i: number): "min" | "max" | undefined {
  // Longest phrase first, so "not less than" is a floor before "less than" reads as a cap.
  const from = Math.max(0, i - 4, ...tk.slice(Math.max(0, i - 4), i).map((w, k) => (isNum(w) ? Math.max(0, i - 4) + k + 1 : 0)));
  for (const n of [3, 2, 1]) {
    for (let j = i - n; j >= from; j--) {
      const p = tk.slice(j, j + n).join(" ");
      if (MIN_BEFORE.test(p)) return "min";
      if (MAX_BEFORE.test(p)) return "max";
    }
  }
  for (let j = i + 1; j <= i + 3 && j < tk.length; j++) {
    if (isNum(tk[j])) break;
    for (const n of [3, 2, 1]) {
      const p = tk.slice(j, j + n).join(" ");
      if (MIN_AFTER.test(p)) return "min";
      if (MAX_AFTER.test(p)) return "max";
    }
  }
  return undefined;
}

interface NumRead {
  key: NumKey;
  value: number;
  dir?: "min" | "max";
  each?: boolean;
  /** The customer quoting our card back ("this is 3.8 rated"), not asking. */
  quoted?: boolean;
  /** The top of a range ("4 to 4.5", "between 200 and 400"): a rating keeps the floor, money takes the cap. */
  upper?: boolean;
}

/** tk[i] closes a range: "4 to 5", "4-5", "between 200 and 400", "200 se 400". Returns the opening index. */
function rangeFrom(tk: string[], i: number): number | undefined {
  const j = i - 2;
  if (j < 0 || !isNum(tk[j]) || Number(tk[j]) >= Number(tk[i])) return undefined;
  const join = tk[i - 1];
  return join === "to" || join === "se" || (join === "and" && tk[j - 1] === "between") ? j : undefined;
}

/** The numbers in the message, each read as one attribute. */
function readNumbers(tk: string[], all: string, prev: Ask = {}): NumRead[] {
  const out: NumRead[] = [];
  const glue = /^(?:plus|and|or|above|more|up|over|higher|better|the|a|of|star)$/;
  for (let i = 0; i < tk.length; i++) {
    if (!isNum(tk[i])) continue;
    const v = Number(tk[i]);
    const upper = rangeFrom(tk, i) !== undefined;
    const lower = !upper && isNum(tk[i + 2]) && rangeFrom(tk, i + 2) === i;
    const dir = upper ? "max" : lower ? "min" : direction(tk, i);
    const after: string[] = [];
    for (let j = i + 1; j < Math.min(tk.length, i + 5); j++) {
      after.push(tk[j]!);
      if (!glue.test(tk[j]!) || tk[j] === "star") break;
    }
    const before = tk.slice(Math.max(0, i - 3), i);
    const near = [...after, ...before];
    let hit = NUMERIC.find((a) => near.some((w) => a.unit.test(w)) && v >= a.lo && v <= a.hi);
    // "4 plus" with "rating" elsewhere in the message (or a decimal like 4.2).
    if (!hit && v >= 1 && v <= 5 && /\b(?:rating|ratings|rated|stars?)\b/.test(all) && (dir === "min" || /\./.test(tk[i]!))) hit = NUMERIC[0];
    // The attribute already in play is the cue: "that's 3.8, I said 4+" after a rating ask.
    // "4+ only", "4.5 plus": a small number with "plus" and nothing else is a rating floor (never a head count: "for 4+").
    if (!hit && v >= 1 && v <= 5 && tk[i + 1] === "plus" && tk[i - 1] !== "for" && !NUMERIC.some((a) => a.key !== "minRating" && tk.slice(i + 1, i + 4).some((w) => a.unit.test(w)))) hit = NUMERIC[0];
    if (!hit && prev.minRating !== undefined && v >= 1 && v <= 5 && (dir === "min" || /\./.test(tk[i]!))) hit = NUMERIC[0];
    // "under 300", "budget 400": money; "in 20" with a delivery word: minutes.
    if (!hit && dir === "max" && v >= 5 && v <= 90 && /\b(?:deliver\w*|arrive|reach|door|here|come|quick|fast|time|eta)\b/.test(all)) hit = NUMERIC[1];
    if (!hit && dir === "max" && v >= 50) hit = NUMERIC[3];
    // "for 4", "4 of us": people.
    if (!hit && v >= 1 && v <= 30 && !/\./.test(tk[i]!) && (tk[i - 1] === "for" || tk.slice(i + 1, i + 3).join(" ") === "of us")) hit = NUMERIC[2];
    if (!hit) continue;
    // A minutes figure is a limit only with a comparator or a delivery word ("30 min ago" is not).
    if (hit.key === "maxMinutes" && !dir && !/\b(?:deliver\w*|arrive|reach|door|here|come|quick|fast)\b/.test(all)) continue;
    // A money figure needs a comparator or a budget word ("the 300 rupee one" is a pointer, not a cap).
    if (hit.key === "maxTotalPaise" && !dir && !/\b(?:budget|for|around|about|within|spend)\b/.test(before.join(" "))) continue;
    // A rating cap is not a thing we filter on; the top of a rating range is dropped (the floor below it stands).
    if (hit.key === "minRating" && dir === "max") continue;
    const each = hit.key === "maxTotalPaise" && /\b(?:each|per item|per dish|per plate|a piece|apiece|per piece|per burger|per pizza)\b/.test(all);
    const quoted = hit.key === "minRating" && !dir && /\b(?:is|its|it s|this is|that is|thats|that s|showing|shows|only|was)\s+(?:\w+\s+)?$/.test(`${tk.slice(Math.max(0, i - 3), i).join(" ")} `);
    out.push({ key: hit.key, value: v, dir, each, quoted, upper });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Word attributes, declared once each
// ---------------------------------------------------------------------------

const WORDS: Array<{ key: AskKey; value: unknown; re: RegExp }> = [
  { key: "minRating", value: 4, re: /\b(?:well rated|highly rated|high rated|good rating|good ratings|rated well|rated highly|good reviews|well reviewed)\b/ },
  { key: "diet", value: "non_veg", re: /(?<!\b(?:no|not|without|nahi|bina|avoid|skip|skipping) )\bnon ?veg(?:etarian)?\b(?! (?:nahi|nahin|nai|mat|not|no|band|cancel|avoid|skip)\b)/ },
  { key: "diet", value: "veg", re: /(?<!\bnon ?)(?<!\b(?:no|not|without) )\b(?:veg|vegetarian|veggie|shakahari)\b(?! ?(?:and|or|plus) non)(?! (?:nahi|nahin|nai|mat|not)\b)/ },
  { key: "vegan", value: true, re: /\bvegan\b/ },
  { key: "jain", value: true, re: /\bjain\b/ },
  // Spice: ceilings first (they contain "spicy").
  { key: "spiceMax", value: 1, re: /\b(?:(?:i |we )?(?:dont|don t|do not) (?:want|like|need) (?:it |anything |something )?(?:spicy|spice|hot|teekha)|less spic\w*|less spice|less hot|less teekha|(?<!(?:zyada|jyada|bahut|itna|too) )(?:spicy|teekha|tikha|hot|mirchi) (?:wala|wali|vala|one )?\s?(?:nahi|nahin|nai|mat)\b|not the (?:spicy|hot|teekha) one|kam spic\w*|nothing spicy|not spicy|no spice|non spicy|zero spice|not at all spicy|mild|bland|no chilli|kam teekha|bina mirch)\b/ },
  { key: "spiceMax", value: 2, re: /\b(?:(?:dont|don t|do not) (?:want|like|need) (?:it |anything |something )?too (?:spicy|hot)|(?:zyada|jyada|bahut|itna|too) (?:teekha|tikha|spicy|mirchi|hot) (?:nahi|nahin|na|mat|nai)\w*|not too spicy|not very spicy|not so spicy|medium spic\w*|little spicy|bit spicy|thoda spicy)\b/ },
  { key: "spiceMin", value: 3, re: /\b(?:very spicy|extra spicy|really spicy|super spicy|fiery|spicy|teekha|tikha)\b/ },
  { key: "tags", value: "light", re: /\b(?:light|lighter|not heavy|halka)\b/ },
  { key: "tags", value: "healthy", re: /\b(?:healthy|healthier|nutritious)\b/ },
  { key: "tags", value: "high_protein", re: /\b(?:high protein|protein rich|protein)\b/ },
  // Round 30 (piece 3): "lots of fibre", "high fiber", "fibre rich": the seed's high_fibre tag.
  { key: "tags", value: "high_fibre", re: /\b(?:high fib(?:re|er)|fib(?:re|er) rich|(?:lots? of|lot of|more|good|some|with) fib(?:re|er)|fib(?:re|er)|fibrous)\b/ },
  { key: "tags", value: "keto", re: /\b(?:keto|low carb)\b/ },
  { key: "tags", value: "sweet", re: /\b(?:sweet|meetha|dessert)\b/ },
  { key: "tags", value: "filling", re: /\b(?:filling|pet bhar|hearty)\b/ },
  { key: "size", value: "large", re: /\b(?:large|family size)\b/ },
  { key: "size", value: "medium", re: /\bmedium (?:pizza|size)\b/ },
  { key: "sort", value: "nearest", re: /\b(?:nearest|closest|least distance|shortest distance|sabse paas|sabse pass|paas wala|pass wala|by distance)\b/ },
  { key: "sort", value: "fastest", re: /\b(?:fastest|quickest|soonest|earliest|by (?:delivery )?time|by eta|delivery time|sabse jaldi|jaldi wala)\b/ },
  { key: "sort", value: "cheapest", re: /\b(?:cheapest|lowest price|least expensive|by price|price low to high|sabse sasta)\b/ },
  { key: "sort", value: "rating", re: /\b(?:best rated|highest rated|top rated|best rating|highest rating|by rating|by ratings|with (?:their |the )?ratings?|rating wise|best reviewed|top reviewed)\b/ },
  { key: "sort", value: "popular", re: /\b(?:most popular|most ordered|best ?sellers?|best ?selling|top sellers?|by popularity)\b/ },
];

/** The sort these words ask for. */
export function sortOf(raw: string): SortKey | undefined {
  const t = tokens(raw).join(" ");
  return WORDS.find((w) => w.key === "sort" && w.re.test(t))?.value as SortKey | undefined;
}

/** Food words the Ask tracks as the dish, and as refusals: the menu's kinds plus the common proteins. */
const FOOD = /^(?:burgers?|pizzas?|biryanis?|momos?|dumplings?|dosas?|idlis?|vadas?|noodles|manchurian|soups?|cakes?|pastry|pastries|cheesecakes?|brownies?|waffles?|kulfis?|sundaes?|shakes?|salads?|bowls?|curry|curries|dal|naan|kebabs?|rolls?|wraps?|sandwich(?:es)?|pastas?|thalis?|chaat|fries|sushi|tacos?|shawarmas?|paneer|chicken|mutton|fish|prawns?|egg|eggs|mushrooms?|tofu|keema)$/;
const FOOD2 = /\b(?:fried rice|ice cream|hot dog)\b/;
const one = (w: string) => w.replace(/(?:es)$/, (m) => (/(?:ch|sh)es$/.test(w) ? "" : m)).replace(/(?<![su])s$/, "").replace(/^pastrie$/, "pastry").replace(/^currie$/, "curry").replace(/^frie$/, "fries");

/** "any rating", "forget the budget", "rating doesn't matter": each attribute's own names, declared once. */
const RELAX: Array<{ key: AskKey; names: string }> = [
  { key: "minRating", names: "rating|ratings|stars|star rating|reviews" },
  { key: "maxTotalPaise", names: "budget|price|cost|money" },
  { key: "maxItemPaise", names: "budget|price|cost" },
  { key: "maxMinutes", names: "time|time limit|delivery time|rush|wait|eta" },
  { key: "spiceMax", names: "spice|heat|spice level" },
  { key: "spiceMin", names: "spice|heat|spice level" },
];

function relaxed(t: string, names: string): boolean {
  const n = `(?:the )?(?:${names})`;
  // Round 36: Hinglish too ("rating chhodo", "koi bhi rating chalega", "time ki tension nahi").
  if (new RegExp(`\\b(?:${n} (?:chhodo|chodo|chhod do|hatao|hata do|ki zarurat nahi|matter nahi karta|se farak nahi padta|ki tension nahi)|koi bhi ${n}(?: chalega| chalegi| theek)?|${n} kuch bhi(?: chalega)?)\\b`).test(t)) return true;
  if (/\btime\b/.test(names) && /\b(?:jitna (?:bhi )?time lage|kitna bhi time|koi jaldi nahi|jaldi nahi hai)\b/.test(t)) return true;
  return new RegExp(`\\b(?:any ${n}|whatever ${n}|${n} (?:doesnt|does not|dont|don t) matter|${n} is not important|forget (?:about )?${n}|ignore ${n}|drop ${n}|skip ${n}|remove ${n}|no ${n} (?:limit|filter|bar)|(?:dont|do not) care (?:about )?${n}|without (?:the )?${n} (?:limit|filter)|${n} (?:is )?not a problem|(?:a bit |a little |slightly )?(?:over|above) (?:the |your |my )?${n}|no rush)\\b`).test(t);
}

/** Questions about the screen or a dish. "Any veg burger rated 4+?" and "do you have..." are asks, not these. */
const QUESTION = /^(?:is|are|was|does|did|how|what|whats|why|which|who|where|when|kya|kaunsa|konsa|kaun sa|kon sa|kaunsi|konsi|which one|tell me)\b|\b(?:kaunsa|konsa|kaunsi|konsi|which one|which is|is it|is this|is that|are they|are these)\b/;

const CORRECTION = /^(?:no+|nah|nope|not(?! (?:more|less|too|very|so|at all|above|below|over|under|spicy|that spicy)\b)|wrong|actually|but|i said|i asked|i told you|thats|this is|these are|youre showing|you are showing|what youre showing|what you are showing|arre|nahi)\b/;
const RELAX_BLOCK = /\b(?:(?:yes|ok|okay|sure|haan)? ?show (?:it|that|me that)(?: anyway)?$|show (?:me )?(?:the )?(?:closest|next best|best you have)(?: one)?|(?:the )?closest (?:one|is fine|works|is ok|then)|relax (?:it|that)|loosen (?:it|that)|show (?:it|that) anyway|go with the closest|show (?:me )?the (?:rs )?\d+(?:\.\d)? one|\d+(?:\.\d)? (?:min |mins |rs |stars? |rated )?(?:is |are )?(?:fine|ok|okay))\b/;

// ---------------------------------------------------------------------------
// The parser
// ---------------------------------------------------------------------------

/**
 * Every constraint in one message, merged onto the conversation's Ask. A value on an empty attribute is an add, a
 * new value a replace (a correction that repeats a value is still a replace: the customer is insisting), "any
 * rating" a relax. A new food replaces only the food fields; every other attribute carries.
 */
export function parseAsk(raw: string, prev: Ask = {}): Parsed {
  const tk = tokens(raw);
  let t = tk.join(" ");
  const ask: Ask = { ...prev };
  const ops: AskOp[] = [];
  let spiceNum = false;
  const correction = CORRECTION.test(t) || /\bi (?:said|asked for|wanted|told you)\b/.test(t);
  const set = (key: AskKey, value: unknown) => {
    const before = (prev as Record<string, unknown>)[key];
    if (JSON.stringify(before) === JSON.stringify(value)) {
      if (correction) ops.push({ op: "replace", key, value });
      return;
    }
    (ask as Record<string, unknown>)[key] = value;
    ops.push({ op: before === undefined ? "add" : "replace", key, value });
  };

  for (const r of RELAX) {
    if (relaxed(t, r.names)) {
      // Recorded even when nothing was set: "any budget is fine" still keeps the food and asks for a fresh look.
      if (!ops.some((o) => o.op === "relax" && RELAX.find((x) => x.key === o.key)?.names === r.names)) ops.push({ op: "relax", key: r.key });
      delete (ask as Record<string, unknown>)[r.key];
      t = t.replace(new RegExp(`\\b(?:${r.names})\\b`, "g"), " ");
    }
  }
  const relaxBlocking = RELAX_BLOCK.test(t);
  const question = QUESTION.test(t) && !correction;
  if (question) return { ask: { ...prev }, ops: [], correction, relaxBlocking: false, question };

  const nums = readNumbers(t.split(" ").filter(Boolean), t, prev);
  const ratings = nums.filter((n) => n.key === "minRating");
  const want = ratings.find((n) => n.dir === "min") ?? ratings.filter((n) => !n.quoted).pop();
  const taken = new Set<AskKey>();
  for (const n of nums) {
    if (n.key === "minRating") {
      if (n === want) set("minRating", n.value);
      taken.add("minRating");
    } else if (n.key === "maxTotalPaise") {
      const key: AskKey = n.dir === "min" ? "minTotalPaise" : n.each ? "maxItemPaise" : "maxTotalPaise";
      set(key, n.value * 100);
    } else if (n.key === "people") {
      if (!taken.has("people")) set("people", Math.max(...nums.filter((x) => x.key === "people").map((x) => x.value)));
      taken.add("people");
    } else set(n.key, n.value);
  }
  // "for 6, two of us are veg, rest eat anything": a part of the table, not the whole table's diet.
  if (/\b(?:\d+ of (?:us|them)|rest|others|one of|some of|baaki|for my \w+|my (?:son|daughter|wife|husband|kid|mom|dad|friend))\b/.test(t) && nums.some((x) => x.key === "people")) taken.add("diet");

  const tags = new Set(prev.tags ?? []);
  let rest = t;
  for (const w of WORDS) {
    if (!w.re.test(rest)) continue;
    if (w.key === "tags") {
      if (!tags.has(w.value as string)) {
        tags.add(w.value as string);
        ops.push({ op: "add", key: "tags", value: w.value });
      }
      continue;
    }
    if (taken.has(w.key)) continue;
    taken.add(w.key);
    if (w.key === "spiceMax") {
      taken.add("spiceMin");
      delete ask.spiceMin;
    }
    if (w.key === "spiceMin") delete ask.spiceMax;
    rest = rest.replace(w.re, " ");
    set(w.key, w.value);
  }
  if (tags.size) ask.tags = [...tags];
  // Round 26: spice as a number on the menu's 0-4 scale ("spice 1 or less", "spice level 3 or more", "max spice 2").
  const sp = /\bspice(?: level)?(?: of| is| should be)? ?(?:(max|maximum|at most|under|below|upto|up to|min|minimum|at least|atleast|above|over) )?([0-4])(?: (or less|or below|or lower|max|or more|or above|or higher|plus|and above|and up))?\b/.exec(t);
  if (sp && !taken.has("spiceMax") && !taken.has("spiceMin")) {
    const n = Number(sp[2]);
    const up = /^(?:min|minimum|at least|atleast|above|over)$/.test(sp[1] ?? "") || /^(?:or more|or above|or higher|plus|and above|and up)$/.test(sp[3] ?? "");
    const down = /^(?:max|maximum|at most|under|below|upto|up to)$/.test(sp[1] ?? "") || /^(?:or less|or below|or lower|max)$/.test(sp[3] ?? "");
    if (up !== down) {
      if (up) {
        delete ask.spiceMax;
        set("spiceMin", n);
      } else {
        delete ask.spiceMin;
        set("spiceMax", n);
      }
      taken.add("spiceMax");
      taken.add("spiceMin");
      spiceNum = true;
    }
  }

  // Refusals: "no paneer", "not pizza", "without chicken", "except burgers", "anything but biryani".
  const ex = new Set(prev.exclude ?? []);
  // Round 29: "I don't like salads", "I hate salads", "not a fan of momos" refuse the food too (never ask for it).
  const REFUSE = /\b(?:no|not|without|except|skip|avoid|anything but|but not|nahi)\s+(?:the\s+|a\s+|any\s+)?([a-z]+(?: [a-z]+)?)/g;
  const DISLIKE = /\b(?:(?:dont|don t|do not|never) (?:like|want|eat|fancy|need)|hate|not a fan of)\s+(?:the\s+|a\s+|any\s+)?([a-z]+(?: [a-z]+)?)/g;
  // "salad nahi chahiye", "momos nahi", "biryani mat bhejo": the food before the no.
  const POST = [...t.matchAll(/\b([a-z]+)\s+(?:wala\s+|wali\s+)?(?:nahi|nahin|nai|mat|hata\w*|hatao|nikal\w*|remove)\b(?!\s*,)/g), ...t.matchAll(/\b(?:remove|take out|drop|minus)\s+(?:the\s+|a\s+)?([a-z]+)/g)].map((m) => m[1]!).filter((w) => FOOD.test(w));
  for (const w0 of POST) {
    const w = one(w0);
    if (!ex.has(w)) {
      ex.add(w);
      ops.push({ op: "add", key: "exclude", value: w });
    }
  }
  for (const m of [...t.matchAll(REFUSE), ...t.matchAll(DISLIKE)]) {
    const two = m[1]!;
    // Round 28: "veg nahi, chicken", "no, chicken please": a comma after the "no" ends it; the food after is wanted.
    const lead = /^\S+/.exec(m[0])![0];
    if (new RegExp(`\\b${lead}\\s*[,.;!]+\\s*(?:the\\s+|a\\s+|any\\s+)?${two.split(" ")[0]}`).test(raw.toLowerCase())) continue;
    const w = FOOD2.test(two) ? FOOD2.exec(two)![0] : FOOD.test(two.split(" ")[0]!) ? one(two.split(" ")[0]!) : undefined;
    // Round 26: "that's not mutton, I said mutton": the food is insisted on, not refused.
    // Review (Carmack): never "i dont want chicken" or "only egg free": those refuse it again.
    if (w && new RegExp(`(?<!\\b(?:dont|don t|do not|not|never|nahi|no) )\\b(?:i said|i asked for|i wanted|i want|said|want|need|only|sirf|bola tha|chahiye) (?:a |an |the |some )?${w}(?:e?s)?\\b(?! free)`).test(t.replace(/\b(?:i |we )(?=(?:dont|don t|do not|never) )/g, ""))) continue;
    if (w && !ex.has(w)) {
      ex.add(w);
      ops.push({ op: "add", key: "exclude", value: w });
    }
  }
  if (ex.size) ask.exclude = [...ex];

  // Food: a new food replaces the food fields only; a food now asked for again leaves the refusals.
  const said = [...(FOOD2.exec(t) ? [FOOD2.exec(t)![0]] : []), ...t.split(" ").filter((w) => FOOD.test(w)).map(one)].filter((w) => !ex.has(w) || !ops.some((o) => o.key === "exclude" && o.value === w));
  const fresh = [...new Set(said)];
  if (fresh.length) {
    if (ask.exclude) {
      ask.exclude = ask.exclude.filter((x) => !fresh.includes(x));
      if (!ask.exclude.length) delete ask.exclude;
    }
    // "chicken biryani" after "veg burger": a non-veg food said now outranks a veg ask carried from before.
    if (ask.diet === "veg" && !ops.some((o) => o.key === "diet") && fresh.some((f) => /^(?:chicken|mutton|fish|prawn|egg|keema)$/.test(f))) {
      delete ask.diet;
      ops.push({ op: "remove", key: "diet" });
    }
    // Round 29 (Sahil): "the 272 burger is fine" after "paneer burger" keeps the paneer: saying part of the dish again
    // never widens it. "Any burger", "some other burger" do.
    const partOf = !!prev.dish?.length && fresh.length < prev.dish.length && fresh.every((f) => prev.dish!.includes(f)) && !fresh.some((f) => new RegExp(`\\b(?:any|other|another|different|whatever|koi bhi|kuch bhi|plain|simple|normal)\\s+(?:[a-z]+\\s+)?${f}`).test(t)) && !/\b(?:list|top \d+|\d+ (?:(?!and\b|or\b|to\b)[a-z]+ )?(?!less\b|plus\b|stars?\b|rs\b|rupees\b|mins?\b|minutes\b|hours?\b|kms?\b)[a-z]{2,}s|all|every)\b/.test(t);
    if (!partOf && JSON.stringify(fresh) !== JSON.stringify(prev.dish)) {
      ask.dish = fresh;
      ops.push({ op: prev.dish ? "replace" : "add", key: "dish", value: fresh });
    }
  }
  if (ask.dish && ask.exclude) ask.dish = ask.dish.filter((d) => !ask.exclude!.includes(d));
  // Round 26: wanting onion or garlic ("add some onions, Jain burger doesn't have onion") is the opposite of a Jain ask.
  // Review (Carmack): any refused onion ("i dont want onion", "free of garlic", "onion nahi") keeps Jain: only tighten.
  if (ask.jain && /\b(?:add|with|want|wants|need|like|extra|some)\b(?: [a-z]+){0,3} (?:onions?|garlic|pyaz|pyaaz|lehsun)\b/.test(t) && !alliumRefused(t)) {
    delete ask.jain;
    const i = ops.findIndex((o) => o.key === "jain");
    if (i >= 0) ops.splice(i, 1);
  }
  // Round 26: "veg only, skipping egg", "keep the whole order veg": a meat or egg word is not the food asked any more.
  if (ask.dish && (ask.diet === "veg" || ask.vegan || ask.jain)) ask.dish = ask.dish.filter((d) => !/^(?:chicken|mutton|fish|prawn|egg|keema)$/.test(d));
  if (ask.dish && !ask.dish.length) delete ask.dish;
  if (ops.some((o) => o.key === "spiceMax" || o.key === "spiceMin") && /\bspice\b(?: \w+){0,3} [0-4]\b|\b[0-4] (?:\w+ ){0,2}spice\b/.test(t)) spiceNum = true;
  return { ask, ops, correction, relaxBlocking, question, ...(spiceNum ? { spiceNum } : {}) };
}

/** The ops changed something the cards must obey (not just the food or a tag). */
export function saidConstraint(p: Parsed): boolean {
  return p.ops.some((o) => HARD.includes(o.key) || o.op === "relax") || p.relaxBlocking;
}

// ---------------------------------------------------------------------------
// The invariant
// ---------------------------------------------------------------------------

/** What a card is, read from its quote and the menu, never from words. */
export interface CardFacts {
  rating?: number;
  itemPaise: number[];
  totalPaise: number;
  /** Round 29: the food price (item total). A budget is held to this, as menus show prices; the bill shows every fee. */
  itemsTotalPaise?: number;
  minutes: number;
  spice?: SpiceLevel;
  diets: Diet[];
  names: string[];
  /** The main dish's kind from the menu data ("burger", "ice_cream"), when it has one. */
  kind?: string;
  /** Round 26: how many the card's mains feed (dish serves × qty), when known. */
  feeds?: number;
  /** Round 26: per main line, whether the kitchen marks it Jain. */
  jain?: boolean[];
}

const PROTEIN = /^(?:paneer|chicken|mutton|fish|prawn|egg|mushroom|tofu|keema)$/;

/** Round 26: the words a menu uses for each protein ("meen" is fish), so "fish curry" never comes back as an egg curry. */
const PROTEIN_WORDS: Record<string, string> = {
  fish: "fish|meen|machli|machh|macher|pomfret|surmai|bangda|rawas|basa|seer|tilapia|salmon|tuna|mackerel|sardine|karimeen|anchovy|bhetki|rohu|hilsa|ilish",
  prawn: "prawns?|shrimps?|jhinga|chemmeen|royyala|eral",
  mutton: "mutton|lamb|gosht|goat|nalli|paya|keema|kheema|raan",
  chicken: "chicken|kozhi|murgh?|chooza|chiken|natu kodi|kodi",
  egg: "eggs?|anda|omelet|omelette|bhurji|mutta|motte",
  paneer: "paneer|cottage cheese",
  mushroom: "mushrooms?",
  tofu: "tofu",
  keema: "keema|kheema|mince",
};

/** The food forms in the Ask ("burger", not "paneer"): a card's main must be one of them. */
export function formsOf(ask: Ask): string[] {
  return (ask.dish ?? []).filter((d) => !PROTEIN.test(d));
}

/** The hard constraints this card breaks (empty when it fits). */
export function breaks(ask: Ask, f: CardFacts, keys: AskKey[] = HARD): AskKey[] {
  const out: AskKey[] = [];
  const on = (k: AskKey) => keys.includes(k);
  if (on("minRating") && ask.minRating !== undefined && !(f.rating !== undefined && f.rating >= ask.minRating)) out.push("minRating");
  if (on("maxItemPaise") && ask.maxItemPaise !== undefined && f.itemPaise.some((p) => p > ask.maxItemPaise!)) out.push("maxItemPaise");
  if (on("maxTotalPaise") && ask.maxTotalPaise !== undefined && (f.itemsTotalPaise ?? f.totalPaise) > ask.maxTotalPaise) out.push("maxTotalPaise");
  if (on("maxMinutes") && ask.maxMinutes !== undefined && f.minutes > ask.maxMinutes) out.push("maxMinutes");
  if (on("spiceMax") && ask.spiceMax !== undefined && f.spice !== undefined && f.spice > ask.spiceMax) out.push("spiceMax");
  if (on("spiceMin") && ask.spiceMin !== undefined && f.spice !== undefined && f.spice < ask.spiceMin) out.push("spiceMin");
  if (on("diet") && ask.diet === "veg" && f.diets.some((d) => d !== "veg")) out.push("diet");
  // Round 26: "non veg please" said now: an all-veg card is not what was asked. Only cards are dropped; the
  // customer's own diet and allergens are held by the guard, so this never loosens anything.
  if (on("diet") && ask.diet === "non_veg" && f.diets.length && f.diets.every((d) => d === "veg")) out.push("diet");
  if (on("people") && (ask.people ?? 1) > 1 && f.feeds !== undefined && f.feeds < ask.people!) out.push("people");
  const forms = formsOf(ask);
  if (on("dish") && forms.length) {
    const kind = (f.kind ?? "").replace(/_/g, " ");
    // Round 28: any line's name (an added sweet can be listed first: "Gulab Jamun + Paneer Butter Masala").
    const main = f.names.join(" | ").toLowerCase();
    if (!forms.some((x) => (kind && (kind === x || kind.startsWith(x))) || new RegExp(`\\b${x}(?:e?s)?\\b`).test(main))) out.push("dish");
  }
  // Round 26: a protein asked ("fish curry", "chicken anything"): the main is made of it.
  const proteins = (ask.dish ?? []).filter((d) => PROTEIN_WORDS[d]);
  if (on("dish") && proteins.length && !out.includes("dish")) {
    const main = (f.names[0] ?? "").toLowerCase();
    if (!proteins.some((x) => new RegExp(`\\b(?:${PROTEIN_WORDS[x]})\\b`).test(main))) out.push("dish");
  }
  // Round 26: a Jain ask holds on every turn: each main is one the kitchen marks Jain (only ever tightens).
  if (on("jain") && ask.jain && f.jain?.length && f.jain.some((j) => !j)) out.push("jain");
  if (on("exclude") && ask.exclude?.length) {
    const names = f.names.join(" | ").toLowerCase();
    if (ask.exclude.some((x) => new RegExp(`\\b${x}(?:e?s)?\\b`).test(names))) out.push("exclude");
  }
  return out;
}

export interface Check {
  ok: boolean;
  /** Cards that break the Ask, with what they break. */
  dropped: Array<{ optionId: string; keys: AskKey[] }>;
  /** The message carried a constraint and the reply ignored it (generic fallback, the same words, or the same offer). */
  ignored: boolean;
}

/**
 * Run before every reply. A card that breaks a hard constraint goes; a message with a constraint gets a reply that
 * acts on it, never "Still on…", the same words again, or the same offer on the same dish with nothing new.
 */
export function checkReply(
  ask: Ask,
  reply: AgentReply,
  facts: (c: OptionCard) => CardFacts | undefined,
  ctx: { said?: boolean; lastText?: string; lastOfferId?: string; keys?: AskKey[]; emptyIgnores?: boolean } = {},
): Check {
  const dropped: Check["dropped"] = [];
  for (const c of reply.options ?? []) {
    const f = facts(c);
    const keys = f ? breaks(ask, f, ctx.keys) : [];
    if (keys.length) dropped.push({ optionId: c.optionId, keys });
  }
  const generic = /^(?:Still on|We're still on|Let's stay with|Same as I said|I can help you order food|Sorry, I didn't catch)\b/.test(reply.text) || (!!ctx.lastText && reply.text === ctx.lastText);
  const sameOffer = !reply.options?.length && !!ctx.lastOfferId && (reply.offer?.optionId === ctx.lastOfferId || reply.highlight === ctx.lastOfferId);
  // No cards, no question back, no answer: the constraint was not acted on ("I couldn't find…" after "4.9+ rated").
  const empty = !reply.options?.length && !reply.ask && !reply.answer && !reply.compare && !reply.restaurants?.length;
  // Budget, time and head counts have the rules engine's own honest "nothing fits, closest is…" line, which stands.
  const ignored = !!ctx.said && !reply.confirmation && !reply.act && (generic || sameOffer || (empty && !!ctx.emptyIgnores));
  return { ok: !dropped.length && !ignored, dropped, ignored };
}

// ---------------------------------------------------------------------------
// Saying it back
// ---------------------------------------------------------------------------

const rs = (p: number) => (Number.isFinite(p) ? `₹${Math.round(p / 100).toLocaleString("en-IN")}` : "");

/** "rated 4 or more", "under ₹300 all in", "within 30 min": one constraint in words. */
export function sayConstraint(ask: Ask, key: AskKey): string {
  // Every field may be missing: an op or a blocked key can name an attribute the Ask no longer holds.
  switch (key) {
    case "minRating": return ask.minRating !== undefined ? `rated ${ask.minRating} or more` : "";
    case "maxItemPaise": return ask.maxItemPaise !== undefined ? `under ${rs(ask.maxItemPaise)} a dish` : "";
    case "maxTotalPaise": return ask.maxTotalPaise !== undefined ? `under ${rs(ask.maxTotalPaise)}` : "";
    case "maxMinutes": return ask.maxMinutes !== undefined ? `within ${ask.maxMinutes} min` : "";
    case "spiceMax": return ask.spiceMax === undefined ? "" : ask.spiceMax <= 1 ? "mild" : "not too spicy";
    case "exclude": return ask.exclude?.length ? `without ${ask.exclude.join(" or ")}` : "";
    default: return "";
  }
}

/** "veg burger": what is being looked for, in two words. */
export function sayWhat(ask: Ask): string {
  const dishes = ask.dish ?? [];
  const form = dishes.find((d) => !/^(?:paneer|chicken|mutton|fish|prawn|egg|mushroom|tofu|keema)$/.test(d));
  const food = form ? (dishes.length > 1 && dishes[0] !== form ? `${dishes[0]} ${form}` : form) : (dishes[0] ?? "dish");
  const diet = ask.diet === "veg" && !/paneer|mushroom|tofu/.test(food) ? "veg " : ask.diet === "non_veg" ? "non-veg " : "";
  return `${diet}${food}`;
}

/** A card's value for a constraint, said ("3.9", "₹340 all in", "35 min"). */
export function sayValue(key: AskKey, f: CardFacts): string {
  if (key === "minRating") return f.rating !== undefined ? `${f.rating}` : "no rating yet";
  if (key === "maxItemPaise") return f.itemPaise.length ? rs(Math.max(...f.itemPaise)) : "";
  if (key === "maxTotalPaise") return f.itemsTotalPaise !== undefined && f.itemsTotalPaise !== f.totalPaise ? `${rs(f.itemsTotalPaise)} (${rs(f.totalPaise)} all in)` : `${rs(f.totalPaise)} all in`;
  if (key === "maxMinutes") return `${f.minutes} min`;
  if (key === "spiceMax") return f.spice !== undefined ? `${SPICE_WORDS[f.spice] ?? "spicier"} spice` : "";
  return "";
}

/** The line that names the constraint the pick met: "Rated 4.4 (sample data)." */
export function metLine(ask: Ask, f: CardFacts): string | undefined {
  if (ask.minRating !== undefined && f.rating !== undefined) return `Rated ${f.rating} (sample data).`;
  return undefined;
}

/**
 * Review (Carmack, round 26): onion or garlic is turned down somewhere in these words ("no onion", "i dont want
 * onion", "free of garlic", "zero onion", "onion nahi", "onion free"). Words as tokens() or voice.ts words() give them.
 */
export function alliumRefused(t: string): boolean {
  const a = "(?:onions?|garlic|pyaz|pyaaz|lehsun|lahsun)";
  // "Jain burger does not have onion" gives the reason Jain is not wanted: it refuses nothing.
  t = t.replace(new RegExp(`\\bjain\\b(?: [a-z]+){0,2} (?:(?:doesnt|doesn t|does not|dont|don t|do not|wont|won t|will not) (?:have|has|contain|contains|come with|use|include)|has no|have no|is without|comes without)(?: [a-z]+){0,2} ${a}\\b`, "g"), " ");
  return new RegExp(`\\b(?:no|not|without|bina|nahi|nahin|dont|don t|do not|zero|skip|avoid|minus|hold|free of|free from)\\b(?: [a-z]+){0,3} ${a}\\b`).test(t) || new RegExp(`\\b${a} (?:free|nahi|nahin|mat|na|bina|not)\\b`).test(t);
}

// ---------------------------------------------------------------------------
// Round 26 (decision 0021): the parsers the on-phone reader's decode uses. The model only says which words are a
// number, a dish and so on; these turn those words into values, so the model never writes a value.
// ---------------------------------------------------------------------------

/** The first number in these words, read the way parseAsk reads it ("four and a half" 4.5, "teen sau" 300, "2k" 2000, "char" 4). */
export function numberIn(raw: string): number | undefined {
  const tk = tokens(raw);
  const n = tk.find((w) => isNum(w));
  if (n !== undefined) return Number(n);
  for (const w of tk) {
    if (HINDI[w] !== undefined) return HINDI[w];
    if (w === "one") return 1;
  }
  return undefined;
}

/** A word (or two) the Ask tracks as food, in its own singular form ("burgers" burger, "fried rice"), else undefined. */
export function foodWord(raw: string): string | undefined {
  const t = tokens(raw).join(" ");
  if (FOOD2.test(t)) return FOOD2.exec(t)![0];
  return FOOD.test(t) ? one(t) : undefined;
}

/** The value a word attribute's own words give ("mild" 1, "not too spicy" 2, "cheapest"), or undefined. */
export function wordValue(key: AskKey, raw: string): unknown {
  const t = tokens(raw).join(" ");
  return WORDS.find((w) => w.key === key && w.re.test(t))?.value;
}
