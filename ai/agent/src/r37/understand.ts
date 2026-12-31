// Round 37 (decision 0033): what one message asks, read in code (no model, no key). Deterministic.
// Intents: start_over, more, correct, switch, refine, exclude, select, find, browse, filter, broad, greet, unclear.
import { fixFoodTypos, negationScope, slotsOf } from "./parse.ts";
import { broadAsk, CAP_AFTER, CAP_BEFORE, CORRECT_MARK, CORRECT_WORDS, EXCL_AFTER, navMarker, stripOnly, tasteOf } from "./markers.ts";
import { DEVANAGARI_WORDS } from "../language/lexicon.ts";
import type { Allergen } from "@newworld/orders/types";
import { CUISINES, FOODS, INGREDIENT_KEYS, food, type Food } from "./foods.ts";
import type { Meal, Request37 } from "./state.ts";

export type Intent37 =
  | "start_over" | "more" | "else" | "cheaper" | "faster" | "correct" | "switch" | "refine" | "exclude" | "select" | "find" | "browse" | "filter" | "broad" | "greet" | "unclear";

export interface Read37 {
  intent: Intent37;
  /** Food keys named (not inside an exclusion), in the order said. */
  foods: string[];
  /** Words that narrow the dish ("masala" in "masala dosa"). */
  sub?: string[];
  cuisine?: string;
  meal?: Meal;
  mood?: Request37["mood"];
  /** The mood is a Set A chip said on its own ("Surprise me", "Just a bite"): José's exact rule applies (r38). */
  setA?: boolean;
  maxPaise?: number;
  minRating?: number;
  anyRating?: boolean;
  maxMinutes?: number;
  /** Filters said to go ("any price", "forget the time limit"). */
  clear: Array<"price" | "rating" | "time" | "jain">;
  /** Jain named in a message that ends it ("Jain burger doesn't have onion"): said back. */
  jainSaid?: boolean;
  diet?: Request37["diet"];
  spice?: Request37["spice"];
  exclude: string[];
  allergens: Allergen[];
  /** "more than 250", "250 se upar": a price floor. */
  minPaise?: number;
  /** "the cheapest burger", "sabse sasta": the lowest total first. */
  /** "Spicy wala nahi", "not the hot one", "the less spicy one": milder than the card said aloud. */
  milder?: boolean;
  /** "Zero spice", "mirchi bilkul nahi": no heat at all (spice level 0). */
  noSpice?: boolean;
  /** "Show me other kinds", "inke alawa", "ye nahi, aur kya hai": different ones, never the same again. */
  otherKinds?: boolean;
  /** A correction of a filter ("I said rated 4 or more", "maine 100 ke andar bola"): acknowledged. */
  ack?: boolean;
  /** "Just X, no combo", "X akela", "only X, no extras": the dish alone. */
  only?: boolean;
  /** "Classic wala", "the plain one", "normal wala": the plain version of the dish. */
  prefer?: boolean;
  cheapest?: boolean;
  /** "food price under 150": the budget is the food only. */
  foodPrice?: boolean;
  /** "show me 5 more": how many (capped by the caller). */
  moreN?: number;
  /** 1-based position on screen, -1 for the last. */
  pick?: number;
  /** "something spicy", "anything veg": a new open request, not a change to the dish on the table. */
  open?: boolean;
  hi: boolean;
}

/** Lower case, money and plus signs as words, punctuation out. */
export function norm(raw: string): string {
  // Devanagari words the lexicon knows ("व्रत" -> "vrat", "खाना" -> "khana"); the rest is dropped below.
  if (/[\u0900-\u097f]/.test(raw)) raw = raw.replace(/[\u0900-\u097f]+/g, (w) => ` ${DEVANAGARI_WORDS[w] ?? w} `);
  return ` ${raw
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/₹\s*/g, " rs ")
    .replace(/(\d)\s*\+/g, "$1 plus")
    .replace(/(\d),(\d{3})\b/g, "$1$2")
    .replace(/[^a-z0-9. ]+/g, " ")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    // "mo mos" heard split.
    .replace(/\bmo mos?\b/g, "momos")
    .replace(/\b(?:tonite|tonyt|2nite)\b/g, "tonight")
    // "Hot and soupy": a soup (R4-2).
    .replace(/\bsoupy\b/g, "soup")
    // Misheard grain before bread words ("weed bun burger" is a wheat bun burger).
    .replace(/\b(?:weed|wheet|wheel)(?= (?:bun|bread|roti|pasta|base)\b)/g, "wheat")
    .trim()} `.replace(/^.*$/s, (x) => fixFoodTypos(x, PLAIN));
}

const HI = /\b(?:bola|abe|loon|akela|wale|hata|lao|neeche|niche|dikhana|khayein|mangwaun|alawa|doosre|aage|chahiye|chaiye|dikhao|dikha|kuch|kuchh|hai|hain|karo|kar do|wala|wali|mujhe|aur|nahi|nahin|kya|khana|khaana|bhook|batao|mangwa|mangwao|chalega|theek|accha|achha|haan|bhai|yaar|sasta|teekha|tikha|ke alawa|se kam|tak)\b/;

const START_OVER = /\b(?:start (?:over|again|fresh|afresh)|from scratch|new order|reset(?: everything)?|clear (?:everything|all)|begin again|shuru se|naye sire se)\b/;
const MORE =
  /^\s*(?:(?:ok|okay|haan|achha|acha|and|so|hmm|yes|yeah)\s+)*(?:what else (?:can|could|should|do) (?:i|we) (?:try|have|get|order|eat)|what else (?:do you have|is there|have you got)|(?:do|can) you (?:have|show(?: me)?) (?:any |some )?more(?: options?| dishes| ones| choices| categories)?|(?:do you have|have you got|is there|are there) (?:any(?:thing)? )?(?:more|other) (?:options?|dishes|choices|categories|ones)|(?:show|give|tell)(?: me| us)? (?:\d+ |a few |some |any )?more(?: options?| dishes| ones| choices| categories)?|(?:\d{1,2} |two |three |four |five |six )more(?: options?| dishes| ones| please)?|(?:some |any |few |a few )?more(?: options?| please| dishes| ones| choices| categories| of (?:these|those|them))*|other options|any(?:thing)? else|what else(?: do you have| is there|)|next(?: ones?)?|kuch aur(?: dikhao| batao| options?| type| types| kism| hai| hain)?|aur (?:dikhao|batao|options?|kya hai|kya kya hai|kya milega|kuch hai)(?: hain| hai)?(?: na)?|aur kuch(?: dikhao| hai)?|aur bhi(?: hai| kuch)?|(?:koi|kuch) aur (?:option|options|dish|cheez)(?: hai| hain)?|what else (?:is there|you got|have you got)|anything more|(?:any )?other (?:kinds?|types?|cuisines?|categories)(?: of food)?|(?:any|some) more (?:kinds?|types?)|different (?:kinds?|types?|options?))\s*(?:please|pls|na|yaar|bhai)?\s*$/;
const PRICE_BEFORE = new RegExp(`\\b(?:${CAP_BEFORE.join("|")})\\s*(?:rs|inr)?\\s*(\\d{2,5})\\b(?!\\s*(?:people|persons|log|km|plates?))`);
const PRICE_AFTER = new RegExp(`\\b(\\d{2,5})\\s*(?:rs|rupees|rupaye|rupay|bucks|inr)?\\s*(?:${CAP_AFTER.join("|")})\\b`);
const CORRECT = CORRECT_MARK;
const SWITCH = /\b(?:forget (?:that|it|this|about (?:it|that)|the [a-z]+)|scrap (?:that|it|this)|never ?mind|cancel that|rehne do|chhodo|chodo|chhod do|jaane do|leave (?:that|it))\b/;
const ELSE = /^\s*(?:(?:no|nah|hmm|ok|okay|umm|na|actually|acha|achha|so)[,.\s]+)*(?:something else|try something else|kuch alag|something different|anything different|show me options|show options|not (?:this|these|that)|none of (?:these|them|those)|dont like (?:these|them|any)|i dont like these|nothing here|doosra kuch)(?:\s+(?:please|pls|then|instead|yaar|bhai|dikhao))*\s*[.?!]*\s*$/;
const FASTER = /^\s*(?:(?:ok|okay|hmm|and|but|no|something|anything|a|any|kuch|koi|show me|show|give me|got|even|still|a bit|thoda|aur)\s+)*(?:faster|quicker|sooner|too slow|takes too long|jaldi wala|jaldi aane wala|kam time)(?:\s+(?:one|ones|options?|pick|dish|dishes|please|pls|wala|wali|hai|chahiye|dikhao|delivery))*\s*[.!]*\s*$/;
const CHEAPER = /^\s*(?:(?:ok|okay|hmm|and|but|no|something|anything|a|any|kuch|koi|show me|show|give me|got|even|still|a bit|bit|thoda|aur)\s+)*(?:cheaper|less expensive|lower price|sasta|saste|sasti|thoda sasta|kam daam(?: ka| wala)?)(?:\s+(?:one|ones|options?|pick|dish|dishes|please|pls|wala|wali|hai|chahiye|dikhao))*\s*$/;
const REFINE = /^\s*only\b|\b(?:make it|make that|change (?:it|that) to|switch (?:it )?to|actually|instead|rather)\b/;
const BROAD = /\b(?:lunch|dinner|breakfast|dopahar|dopeher|dupahar|raat ka khana|nashta|snacks?|hungry|starving|bhook|bhukh|what should i (?:eat|have|order)|what can i (?:eat|have|order)|suggest something|recommend something|something to eat|kuch khana|kuch khila|khilao|khila do|feed me|what do you (?:have|suggest|recommend)|i want food|i need food|need food|need some food|want some food|some food|food please|food pls|order food|surprise me|khayein|khayen|khaun|khaaun|khaye|mangwaun|mangaun|mangwayein|mangwayen)\b/;
const GREET = /^\s*(?:hi+|hello+|hey+|hii+|namaste|good (?:morning|afternoon|evening)|yo|hola)(?:\s+(?:there|genie|ji))?\s*[!.]*\s*$/;
const SELECT_WORD = /\b(?:first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|4th|5th|6th|pehla|pehli|pehle|doosra|doosri|dusra|dusri|teesra|teesri)\b/;
const ORDINAL: Array<[RegExp, number]> = [
  [/\b(?:first|1st|pehla|pehli|pehle|number one|no 1)\b/, 1],
  [/\b(?:second|2nd|doosra|doosri|dusra|dusri|number two|no 2)\b/, 2],
  [/\b(?:third|3rd|teesra|teesri|number three|no 3)\b/, 3],
  [/\b(?:fourth|4th)\b/, 4],
  [/\b(?:fifth|5th)\b/, 5],
  [/\b(?:sixth|6th)\b/, 6],
  [/\blast\b/, -1],
];
const ORDER_VERB = /\b(?:order|get|book|place|take|i ?ll have|ill take|ill have|i will have|go with|le lo|le lunga|mangwa do|mangwao|chahiye)\b/;

/** Words that carry no request of their own (fillers, asking words), English and Hinglish. */
export const PLAIN = new Set(["arre", "arey", "arrey", "yaar", "yar", "bhai", "bhaiya", "accha", "acha", "achha", 
  ...CORRECT_WORDS,
  ...("ya yaa yah wait hold on uh uhh um erm well actually hey hi hello i im me my we us want wanna would like love need needs some a an the any please pls plz show get give find have got do you can could there is are " +
    "something anything in mood for craving feel feeling lets let go maybe how about what ok okay sure hmm umm yeah oh just only good nice best great today tonight now " +
    "lunch dinner breakfast snack dopahar dopeher dupahar raat nashta kuch kuchh mujhe hume humko hamein khana khaana khane hai hain chahiye chaiye chahie dikhao dikha dikhaiye do de dedo dena milega " +
    "sakta sakte bhai yaar ji na toh to ka ki ke aaj abhi wala wali wale achha accha acha theek thik hi kya mein me se tak dekh dekho lo lao bata batao " +
    "more one ones also eat try order that this it its of with and or bring send see look at food dish dishes options option " +
    "recommend recommended recommendation suggest suggestion tell details detail about help describe absolutely zero spice heat mirchi mirch bilkul he she they him her his son daughter kid kids child bachche bachcha bachon beta beti wants wanted ordering keep liye lie log logon because cause since coz doesnt dont didnt isnt all who which where whose place places restaurant restaurants kitchen kitchens shop makes serves sells has does tastiest famous popular top " +
    "then so well right alright fine cool but actually make change instead rather forget scrap never mind asked said wanted told tha bola kaha " +
    "veg vegetarian nonveg non spicy mild hot teekha tikha rated rating plus under below within minutes mins min rs rupees star stars").split(" "),
]);
/** The words left once fillers and filter words are out ("soya chaap" from "kuch soya chaap chahiye"). */
export function contentWords(raw: string): string[] {
  return norm(raw).replace(/\b(?:under|below|within|less than|max|upto|up to)\s+\S+/g, " ").trim().split(/\s+/).filter((w) => w && !PLAIN.has(w) && !/\d/.test(w));
}

/** The customer's own dish words ("butter chicken", "dal makhani"), fillers and filter words out: ranks a dish of that name first. */
export function dishPhrase(raw: string): string | undefined {
  const words = norm(raw).replace(/\b(?:under|below|within|less than|max|upto|up to)\s+\S+/g, " ").trim().split(/\s+/).filter((w) => w && !PLAIN.has(w) && !/\d/.test(w));
  return words.length >= 2 && words.length <= 4 ? words.join(" ") : undefined;
}

const UNCLEAR_SOUND = /\b(?:um+|uh+|uhh+|ehh*|hmm+|erm|er|ah+|matlab|you know)\b/;

const MEALS: Array<[RegExp, Meal]> = [
  [/\b(?:breakfast|breakfasty|breakfast[- ]?(?:type|style|wala|items?)|nashta|nasta|subah ka|(?:for|in) the morning|morning (?:food|meal|snack)|tiffin)\b/, "breakfast"],
  [/\b(?:lunch|dopahar|dopahar ka khana|dopeher|dupahar)\b/, "lunch"],
  [/\b(?:dinner|supper|raat ka khana|raat ke khane|raat ko|raat ke liye|raat mein|aaj raat|tonight)\b/, "dinner"],
  [/\b(?:snacks?|nibble|evening bite)\b/, "snack"],
];

function num(s: string): number | undefined {
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** Spans ruled out: "anything other than biryani, pizza or thali", "no pizza", "without biryani", "X ke alawa". */
function exclusionSpans(t: string): { spans: string[]; rest: string } {
  const spans: string[] = [];
  let rest = t;
  const W = "(?!(?:or|and|nor|ya|aur)\\b)[a-z]+";
  const LIST = `((?:${W}(?: ${W})?)(?:(?: ?, ?(?:or |and )?| or| and| nor| ya| aur) ?(?:${W}(?: ${W})?))*)`;
  const I = `${W}(?: ${W})?`;
  const LIST_NO = `((?:${I})(?: ?, ?(?:${I}))*(?:(?: ?, ?(?:or |and )| or| and| nor| ya| aur) ?(?:${I}))+|(?:${I}))`;
  const res = [
    new RegExp(`\\b(?:other than|apart from|except(?: for)?|besides|aside from|but not|anything but|instead of)\\s+${LIST}`, "g"),
    // After "no"/"not" a bare comma ends the list ("no paneer, north indian dinner"); "or"/"and" carry it on.
    new RegExp(`\\b(?:no more|nothing with|nothing that has|none with|no|not|without|skip|avoid|dont want(?: any)?|dont give me|bina)\\s+${LIST_NO}`, "g"),
    new RegExp(`${LIST}\\s+(?:${EXCL_AFTER.join("|")})\\b`, "g"),
  ];
  // "pasta, noodles, pizza ke alawa": everything before the Hindi postposition in that clause.
  rest = rest.replace(/(^|[.?!;] ?)([a-z ,]+?)\s+(?:ke alawa|ke alava|ke siva|ke siwa|ke ilawa|ke ilava|ko chhodke|ko chhod ke|chhodke|chhod ke|ke bina)\b/g, (m, pre: string, list: string) => {
    if (FOODS.some((f) => new RegExp(f.said.source).test(` ${list} `)) || CUISINES.some((c) => c.said.test(` ${list} `))) {
      spans.push(list);
      return `${pre} `;
    }
    return m;
  });
  for (const re of res) {
    rest = rest.replace(re, (m, list: string) => {
      // Only spans that name a food or a cuisine are exclusions ("not spicy", "no, I said" are not).
      if (FOODS.some((f) => new RegExp(f.said.source).test(` ${list} `)) || CUISINES.some((c) => c.said.test(` ${list} `))) {
        spans.push(list);
        return " ";
      }
      return m;
    });
  }
  return { spans, rest };
}

/** Food keys in words, longest first, each span read once; ingredient foods next to a dish become its sub words. */
function foodsOf(t: string): { foods: Food[]; text: string } {
  let s = t;
  const hits: Array<{ f: Food; at: number }> = [];
  for (const f of FOODS) {
    const re = new RegExp(f.said.source, "g");
    let m: RegExpExecArray | null;
    let any = false;
    while ((m = re.exec(s))) {
      hits.push({ f, at: m.index });
      any = true;
    }
    if (any) s = s.replace(re, (x) => " ".repeat(x.length));
  }
  hits.sort((a, b) => a.at - b.at);
  const out: Food[] = [];
  for (const h of hits) if (!out.includes(h.f)) out.push(h.f);
  return { foods: out, text: s };
}

/** "masala dosa", "chicken biryani", "paneer burger": the words just before the dish word that are not fillers. */
/** Dishes the menu names after another food ("Kebab Roll", "Pizza Burger", "Paneer Tikka Biryani", "Momo Bowl"). */
const COMPOUND_HEADS = new Set(["roll", "burger", "sandwich", "pizza", "biryani", "bowl", "salad", "thali", "momos", "combo"]);

function subOf(t: string, dish: Food, ingredient?: Food): string[] | undefined {
  const m = new RegExp(`((?:\\b[a-z]+\\s+){1,2})(?=${dish.said.source})`).exec(t);
  const words = (m?.[1] ?? "").trim().split(/\s+/).filter((w) => w && !PLAIN.has(w) && !/^(?:no|not|nahi|nahin|abe|oye)$/.test(w) && !/^\d/.test(w) && !FOODS.some((f) => new RegExp(f.said.source).test(` ${w} `)));
  if (ingredient) words.unshift(ingredient.en);
  // Keep only the words right before the dish ("i want a masala dosa" -> masala).
  return words.length ? words.slice(-2) : undefined;
}

export function readMessage(raw: string, o: { onScreen: number; view: string; dish?: string } = { onScreen: 0, view: "none" }): Read37 {
  const t = norm(raw);
  const hi = HI.test(t);
  const out: Read37 = { intent: "unclear", foods: [], clear: [], exclude: [], allergens: [], hi };
  if (!t.trim()) return out;
  if (START_OVER.test(t)) {
    out.intent = "start_over";
    return out;
  }

  // Filters.
  const minutesM = /\b(?:under|within|in|less than|below|max|upto|up to|inside)\s+(\d{1,3})\s*(?:min|mins|minutes|minute)\b/.exec(t) ?? /\b(\d{1,3})\s*(?:min|mins|minutes|minute)\s*(?:mein|me|ke andar|or less|max)\b/.exec(t);
  if (minutesM) out.maxMinutes = num(minutesM[1]!);
  else if (/\b(?:half an hour|half hour|aadhe ghante|adhe ghante)\b/.test(t)) out.maxMinutes = 30;
  else if (/\b(?:within an hour|in an hour|under an hour|ek ghante)\b/.test(t)) out.maxMinutes = 60;
  const t2 = t.replace(/\b\d{1,3}\s*(?:min|mins|minutes|minute)\b/g, " ");
  const ratingM =
    /\b(\d(?:\.\d)?)\s*(?:plus|star(?:s)?(?: rated)?(?: and above| or more| plus| se upar| se zyada| se jyada| upar| up| and up)?|and above|or (?:more|above|higher|better)|rated|rating)\b/.exec(t2) ??
    /\b(?:rated|rating(?: of)?|ratings?|at least|minimum|min)\s*(?:of |above |over |at least |more than )?(\d(?:\.\d)?)\b/.exec(t2) ??
    /\b(\d(?:\.\d)?)\s*(?:se upar|se zyada|ya zyada|ya usse upar|se jyada)(?: rating| rated| star)?\b/.exec(t2);
  const rv = ratingM ? num(ratingM[1]!) : undefined;
  if (rv !== undefined && rv >= 1 && rv <= 5) out.minRating = rv;
  if (/\b(?:any rating|rating doesnt matter|dont care about (?:the )?rating|rating (?:is )?fine|koi bhi rating)\b/.test(t)) out.anyRating = true;
  const t3 = ratingM ? t2.replace(ratingM[0], " ") : t2;
  const priceM =
    // Typos heard by voice ("undr", "bellow", "les than") and the all-in words ("final price 150", "sab mila ke 120",
    // "total 300"): a cap on the total.
    PRICE_BEFORE.exec(t3) ??
    PRICE_AFTER.exec(t3) ??
    /\brs\s*(\d{2,5})\b/.exec(t3);
  // A floor: "more than 250", "over 300", "250 se upar" (never "not more than").
  const floorM = /(?<!\bnot )\b(?:more than|over|above|at least|minimum of|min)\s*(?:rs|inr)?\s*(\d{2,5})\b/.exec(t3) ?? /\b(\d{2,5})\s*(?:rs|rupees)?\s*(?:se zyada|se upar|or more|plus)\b(?!\s*(?:nahi|nai|mat|na)\b)/.exec(t3);
  // "500 se upar nahi", "700 se zyada mat": a cap said as a negated floor.
  const notOverM = /\b(\d{2,5})\s*(?:rs|rupees)?\s*(?:se zyada|se upar|se jyada)\s*(?:nahi|nai|mat|na)\b/.exec(t3);
  // A raised cap said as acceptance: "I'm ok with 300", "300 bhi chalega", "300 is fine".
  const okM = /\b(?:ok|okay|fine|good|alright) with\s*(?:rs|inr)?\s*(\d{2,5})\b/.exec(t3) ?? /\b(\d{2,5})\s*(?:rs|rupees)?\s*(?:bhi )?(?:chalega|chal jayega|is fine|is ok|works)\b/.exec(t3);
  const pv = floorM ? undefined : notOverM ? num(notOverM[1]!) : priceM ? num(priceM[1]!) : okM ? num(okM[1]!) : undefined;
  if (pv !== undefined && pv >= 20) out.maxPaise = pv * 100;
  const fv = floorM ? num(floorM[1]!) : undefined;
  if (fv !== undefined && fv >= 20) out.minPaise = fv * 100;
  // Slots by unit and cue words, any order ("40 min delivery, 4 stars up, budget 320 tops"): fill what the patterns missed.
  const sl = slotsOf(norm(raw.replace(/,/g, " zcommaz ")).replace(/ zcommaz /g, " , "));
  if (sl.maxMinutes !== undefined && out.maxMinutes === undefined) out.maxMinutes = sl.maxMinutes;
  if (sl.minRating !== undefined && out.minRating === undefined) out.minRating = sl.minRating;
  if (sl.maxPaise !== undefined && out.maxPaise === undefined && out.minPaise === undefined) out.maxPaise = sl.maxPaise;
  if (/\b(?:food|item|dish) price\b/.test(t)) out.foodPrice = true;
  if (/\b(?:any price|no budget|budget doesnt matter|forget the budget|drop the budget|price doesnt matter)\b/.test(t)) out.clear.push("price");
  if (/\b(?:no time limit|forget the time|drop the time|time doesnt matter|any time)\b/.test(t)) out.clear.push("time");

  // Diet and taste.
  // Vrat, upvas, Navratri fasting: a diet, applied like veg (Steve, round 37).
  // Jain (the menu's own Jain flag): a diet, never a search word.
  // "With onion", "onion wala", "not Jain": the Jain preference ends (Steve, R3-3).
  const notJain = /\bjain (?:nahi|nahin|mat|not|nai)\b|\b(?:not|no|non) jain\b|\b(?:with|add|plus|want|like|need)(?: some| more| extra| the)? (?:onions?|garlic|pyaa?z|lehsun|lahsun)\b(?! (?:bread|breadsticks|naan|chicken|prawns?|rice|noodles|toast|sauce|dip|knots|rings?|pakoda|pakora|bhajji?|kulcha|paratha|mushroom|butter|fried))|\b(?:onions?|garlic|pyaa?z|lehsun|lahsun) (?:wala|wali|wale|chalega|is fine|is ok|ok|bhi)\b/.test(t);
  if (notJain) out.clear.push("jain");
  if (notJain && /\bjain\b/.test(t)) out.jainSaid = true;
  if (/\bjain\b/.test(t) && !notJain) out.diet = "jain";
  else if (/\b(?:vrat|vrath|upvas|upvaas|upavas|fasting|navratri|navaratri|ekadashi|farali|falahari|falahar)\b/.test(t) || /व्रत|उपवास|नवरात्र|फलाहार/.test(raw)) out.diet = "vrat";
  // "My friend doesn't eat meat", "no meat please", "meat nahi": a veg ask, never non-veg.
  else if (/\bnon ?veg(?:etarian)?\b|\bmeat\b/.test(t) && !/\b(?:no|not|without|nahi|dont|doesnt|didnt|don t|doesn t|do not|does not|cant|can t|cannot|never|avoid|avoids|skip|zero)\b(?: [a-z]+){0,2} (?:non ?veg|meat)\b|\b(?:non ?veg|meat)(?: [a-z]+){0,2} (?:nahi|nahin|nhi|mat|nai|nako)\b/.test(t)) out.diet = "non_veg";
  else if (/\b(?:no|not|without|nahi|dont|doesnt|don t|doesn t|do not|does not|cant|can t|cannot|never|avoid|avoids)\b(?: [a-z]+){0,2} (?:non ?veg|meat)\b|\b(?:non ?veg|meat)(?: [a-z]+){0,2} (?:nahi|nahin|nhi|mat|nai|nako)\b/.test(t)) out.diet = "veg";
  else if (/\b(?:veg|vegetarian|veggie|pure veg|shakahari)\b/.test(t) && !/\b(?:no|not) veg\b|\bveg (?:nahi|nahin|mat|na|not)\b|\bnot (?:a )?vegetarian\b/.test(t)) out.diet = "veg";
  // Relative: milder than the one on screen ("spicy wala nahi", "not the hot one", "the less spicy one", "milder").
  if (/\b(?:spicy|teekha|teekhi|tikha|hot) (?:wala|wali|vala|one|version) (?:nahi|nahin|mat|not)\b|\bnot the (?:spicy|hot|spicier) one\b|\b(?:the )?mild (?:one|wala|wali|vala|version)\b|\b(?:the )?less spicy (?:one|version|wala)\b|\bmilder(?: one| version| wala)?\b|\bkam teekha wala\b/.test(t)) out.milder = true;
  // Taste by word class (markers.ts): heat words, negators, mild words, intensifiers.
  const taste = tasteOf(t);
  if (!out.milder && taste.spice === "mild") {
    out.spice = "mild";
    if (taste.noSpice) out.noSpice = true;
  }
  if (/\b(?:classic|plain|regular|original|normal|simple|sada|saada)\s+(?:wala|wali|vala|one|version)\b|\bthe (?:plain|classic|normal|regular|original) one\b/.test(t)) out.prefer = true;
  // No heat at all (R4-3): "zero spice", "no spice at all", "mirchi bilkul nahi", "bilkul teekha nahi".
  if (/\b(?:zero|0) (?:spice|spicy|heat|mirchi|mirch)\b|\bno spice at all\b|\bwithout any spice\b|\bnot spicy at all\b|\b(?:mirchi|mirch|teekha|tikha|spice) bilkul (?:nahi|nahin|mat|na)\b|\bbilkul (?:teekha|tikha|mirchi) (?:nahi|nahin|mat)\b|\bbina mirchi\b/.test(t)) {
    out.noSpice = true;
    out.spice = "mild";
    out.milder = undefined;
  }
  if (out.milder || out.spice === "mild") {
    // nothing more: a negated or relative heat word ("not too spicy", "spicy wala nahi") is never read as spicy
  } else if (taste.spice === "spicy") out.spice = "spicy";

  // Allergies said in chat: the safety reader (language/understand) is asked by the caller; here only the word list.
  // Exclusions first, so the foods inside them are never read as the request.
  // Read with the commas kept ("besides fried rice, thali and pizza" is three foods); the rest goes on without them.
  // A negated heat word ("chicken biryani, zyada teekha nahi") negates only the heat (read above), never the foods
  // before it (R4-1).
  const onlyR = stripOnly(norm(raw.replace(/,/g, " zcommaz ")).replace(/ zcommaz (?=(?:extra|extras|no|nothing|side|sides|without|koi|combo|combos)\b)/g, " "));
  if (onlyR.only) out.only = true;
  const heatFree = onlyR.text
    .replace(/\b(?:(?:zyada|jyada|bahut|itna|thoda|kam|zara|bilkul)\s+)?(?:teekha|teekhi|tikha|tikhi|spicy|mirchi|mirch|spice|hot)\s+(?:(?:bilkul|zyada|bhi|wala|wali|vala|one|version)\s+)?(?:nahi|nahin|nai|mat|na|not)\b/g, " ")
    .replace(/ zcommaz /g, " , ");
  // Negation scope first (parse.ts): a food word a negator covers, before or after the list, is an exclusion.
  const ns = negationScope(heatFree);
  for (const k of ns.excluded) if (!out.exclude.includes(k)) out.exclude.push(k);
  const exc = exclusionSpans(ns.text);
  const ex = { spans: exc.spans.map((x) => x.replace(/\s*,\s*/g, " , ").replace(/\s+/g, " ").trim()), rest: exc.rest.replace(/ , /g, " ").replace(/,/g, " ") };
  for (const span of ex.spans) {
    const s = ` ${span} `;
    for (const c of CUISINES) if (c.said.test(s)) out.exclude.push(c.key);
    for (const f of foodsOf(s).foods) if (!out.exclude.includes(f.key)) out.exclude.push(f.key);
  }
  const { foods, text: noFood } = foodsOf(ex.rest);
  // An ingredient next to a dish ("paneer burger", "chicken biryani") narrows the dish.
  const dishes = foods.filter((f) => !INGREDIENT_KEYS.has(f.key));
  const ings = foods.filter((f) => INGREDIENT_KEYS.has(f.key));
  if (dishes.length >= 1) {
    const d = dishes[0]!;
    // "paneer burger", or "burger with paneer" / "burger veg with paneer" / "paneer wala burger".
    const ing = ings.find((i) => new RegExp(`${i.said.source}\\s+(?:[a-z]+\\s+)?${d.said.source}`).test(ex.rest)) ?? ings.find((i) => new RegExp(`${d.said.source}\\s+(?:[a-z]+\\s+){0,2}(?:with|plus|ke saath|ke sath|wala|wali)\\s+(?:some\\s+|extra\\s+)?${i.said.source}`).test(ex.rest));
    out.foods = dishes.map((f) => f.key);
    out.sub = subOf(ex.rest, d, ing);
    // "veg biryani", "veg momos": the menu's own "Veg ..." dishes (and veg as the diet too).
    if (new RegExp(`\\b(?:veg|vegetable)\\s+(?:[a-z]+\\s+)?${d.said.source}`).test(ex.rest)) out.sub = ["veg", ...(out.sub ?? []).filter((w) => w !== "veg")];
    // A style word inside the dish word itself ("hakka noodles").
    if (d.key === "noodles" && /\bhakka\b/.test(ex.rest)) out.sub = ["hakka"];
    // "non-veg burger": the diet, never a "Veg ..." name.
    if (/\bnon\s*veg\b/.test(ex.rest) && out.sub) out.sub = out.sub.filter((w) => w !== "veg" && w !== "non");
    // "Not Jain" / "with onion": jain is never a name word then.
    if (out.clear.includes("jain") && out.sub) out.sub = out.sub.filter((w) => w !== "jain");
    if (out.sub && !out.sub.length) out.sub = undefined;
  } else out.foods = ings.map((f) => f.key);
  // Tea-time and tangy street-snack words: chaat, never a cup of chai.
  if (!out.foods.length && /\b(?:with (?:my |evening |the )?(?:tea|chai)|tea ?time|chai ke saath|chai ke sath|tangy|chatpata|chatpati|khatta meetha)\b/.test(t) && food("chaat")) {
    out.foods = ["chaat"];
    out.sub = undefined;
  }
  for (const c of CUISINES) if (c.said.test(ex.rest)) out.cuisine = c.key;
  for (const [re, m] of MEALS) if (re.test(t)) out.meal = m;
  if (/\b(?:something light|light food|kuch halka|halka|light|lighter|healthy|healthier|not (?:too )?heavy|nothing heavy|zyada heavy nahi|heavy nahi)\b/.test(t) && !out.foods.length) out.mood = "light";
  // "Lots of fibre", "fibre rich" (the menu's high_fibre tag); with fruit or vegetables said, made from them too.
  else if (/\b(?:fib(?:re|er)s?|roughage)\b/.test(t) && !out.foods.length) out.mood = /\b(?:fruits?|vegetables?|veggies?|sabzi|phal)\b/.test(t) ? "fibre_fv" : "fibre";
  // A base said alone ("rice", "chawal wala", "something with rice"): dishes made from it (never with a no before it).
  else if (!out.foods.length && /\b(?:rice|chawal)\b/.test(t) && !/\b(?:no|not|without|bina|nahi|nahin|free)\b/.test(t) && t.trim().split(/\s+/).every((w) => PLAIN.has(w) || /^(?:rice|chawal|based|dishes|dish|wala|wali|something|kuch|item|items)$/.test(w))) out.mood = "rice";
  else if (/\bcomfort(?: food)?\b/.test(t)) out.mood = "comfort";
  else if (/\b(?:filling|hearty|pet bhar|bhar pet|pet bharne|heavy meal|something heavy|kuch heavy)\b/.test(t) && !out.foods.length) out.mood = "filling";
  else if (/\b(?:something quick|quick|fast|jaldi)\b/.test(t) && !out.maxMinutes) out.mood = "quick";
  else if (/\bsurprise me\b|\b(?:kuch bhi|koi bhi|anything) (?:chalega|chal jayega|is fine|works|is ok|will do)\b|\b(?:you|aap) (?:choose|pick|decide)\b|\baap hi (?:chuno|bata do|batao)\b/.test(t)) out.mood = "surprise";
  out.open = /\b(?:something|anything|kuch|koi)\b/.test(t);
  // A Set A mood said on its own (the chips, or typed: "really hungry", "just a bite", "light and fresh", "something
  // sweet"): that mood, as a new ask. With anything else said ("im really hungry and broke", "I'm hungry, what's good
  // for dinner?") the sentence is read as before.
  const a = setAMood(t);
  if (a === "surprise" && out.mood === "surprise") out.setA = true;
  else if (a && (!out.foods.length || (a === "sweet" && out.foods.every((k) => k === "dessert") && !out.sub))) {
    out.mood = a;
    out.setA = true;
    // "Something sweet" still names the food (dessert); it is read as the mood, every dessert (below).
    if (a !== "sweet") out.foods = [];
    out.sub = undefined;
    out.open = true;
  }
  // "Kuch sweet dikhao", "mujhe peanut allergy hai, kuch sweet chahiye": the sweet word alone is the same mood.
  else if (!a && out.foods.length === 1 && out.foods[0] === "dessert" && !out.sub && !out.exclude.length && /\b(?:sweet|sweets|meetha|mitha|meethi)\b/.test(t) && !/\b(?:dessert|desserts|treat)\b/.test(t) && contentWords(raw).every((w) => /^(?:sweet|sweets|meetha|mitha|meethi|sa|si|kuch|something|dikhao|chahiye|batao|mangwao|khana|hai|show|want|need|please|me|mujhe|peanut|allergy|allergic|nut|dairy|gluten)$/.test(w))) {
    out.mood = "sweet";
    out.setA = true;
    out.open = true;
  }

  if (/\b(?:(?:the )?cheapest|lowest price\w*|least expensive|sabse sasta|sabse saste|sabse sasti|very cheap|super cheap|really cheap|bahut sasta|ekdum sasta)\b/.test(t) && !/^\s*(?:(?:ok|so|and|but|hmm)\s+)?(?:which|what|kaunsa|kaun sa|konsa)\b/.test(t)) out.cheapest = true;
  // "Chicken or mutton, anything", "chicken ya fish kuch bhi": meat of any kind, a diet (non-veg), not one dish.
  if (out.foods.length && out.foods.every((k) => k === "chicken" || k === "mutton" || k === "fish") && (out.foods.length >= 2 || /\b(?:anything|any|kuch bhi|koi bhi|whatever)\b/.test(t)) && !out.sub) {
    out.foods = [];
    out.diet = "non_veg";
    out.open = true;
  }
  // Two dish words side by side ("kebab roll", "pizza burger", "chicken momos" aside) name one dish: the last is the
  // dish, the one before it the kind of it (a "kebab roll" is a roll). A list has a joint between ("pizza, burger").
  if (out.foods.length >= 2) {
    const at = out.foods.map((k) => {
      const m = new RegExp(food(k)!.said.source).exec(` ${t} `);
      return m ? { k, a: m.index, b: m.index + m[0].length, w: m[0].trim() } : undefined;
    });
    if (at.every(Boolean)) {
      const xs = (at as Array<{ k: string; a: number; b: number; w: string }>).sort((p, q) => p.a - q.a);
      for (let i = 0; i + 1 < xs.length; i++) {
        const gap = ` ${t} `.slice(xs[i]!.b, xs[i + 1]!.a);
        const joined = new RegExp(`${xs[i]!.w}\\s*[,/&+]`).test(raw.toLowerCase());
        if (/^\s*$/.test(gap) && !joined && COMPOUND_HEADS.has(xs[i + 1]!.k)) {
          const head = xs[i + 1]!.k;
          out.foods = out.foods.filter((k) => k !== xs[i]!.k);
          if (out.foods[0] !== head) out.foods = [head, ...out.foods.filter((k) => k !== head)];
          out.sub = [...(out.sub ?? []), xs[i]!.w.replace(/s$/, "")];
          break;
        }
      }
    }
  }
  // "Momos only, soup coke kuch mat jodna", "just biryani, no raita": with the dish alone asked, the first food is the
  // dish and any other food said is a side ruled out.
  if (out.only && out.foods.length > 1) {
    for (const k of out.foods.slice(1)) if (!out.exclude.includes(k)) out.exclude.push(k);
    out.foods = out.foods.slice(0, 1);
  }
  const hasFilter = out.maxPaise !== undefined || out.minPaise !== undefined || out.minRating !== undefined || out.maxMinutes !== undefined || !!out.anyRating || out.clear.length > 0;
  const hasTaste = !!out.diet || !!out.spice || !!out.mood || !!out.cheapest || !!out.milder || !!out.prefer;
  const hasFood = out.foods.length > 0;

  // Picks: "order the first one", "the second", "pehla wala".
  for (const [re, n] of ORDINAL) {
    // "Tell me about the first one" is a question about that card, never an order.
    if (re.test(t) && (SELECT_WORD.test(t)) && o.onScreen > 0 && !hasFood && !/\b(?:tell me|describe|details?|what(?:s| is) in|more about|kya hai|is it|how spicy|how many)\b/.test(t) && !/\b(?:not|dont|don t|do not|nahi|nahin|mat|skip|remove)\b/.test(t)) {
      out.pick = n;
      out.intent = "select";
      return out;
    }
  }
  if (o.onScreen > 0 && !hasFood && /^\s*(?:(?:ok|okay|yes|haan|ugh|fine|whatever|alright|chalo|just|then|so)\s+)*(?:(?:i ?ll )?(?:order|take|get) (?:that|this|it|the top)(?: one)?|(?:the )?top one|that one|this one|(?:yes |haan )?(?:this|that) one please)\s*(?:please|then|i guess)?\s*$/.test(t)) {
    out.pick = 1;
    out.intent = "select";
    return out;
  }

  // A correction: a correction cue with a dish, or "X, not Y" / "X chahiye, Y nahi" with a dish already asked.
  if (hasFood && (CORRECT.test(t) || (/!{2,}/.test(raw) && !!o.dish) || (!!o.dish && out.exclude.length > 0 && o.view === "dishes" && out.foods.some((k) => !INGREDIENT_KEYS.has(k))))) out.intent = "correct";
  else if (hasFood && SWITCH.test(t)) out.intent = "switch";
  else if (hasFood && REFINE.test(t) && o.dish) out.intent = "refine";
  else if (out.exclude.length && !hasFood && !out.cuisine && !hasTaste) out.intent = "exclude";
  else if (ELSE.test(t) && !hasFood && !out.cuisine && !hasFilter && !hasTaste) out.intent = "else";
  else if (MORE.test(t) && !hasFood && !out.cuisine && !hasFilter && !hasTaste) {
    out.intent = "more";
    const nm = /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+more\b/.exec(t);
    if (nm) out.moreN = num(nm[1]!);
  } else if (!hasFood && !out.cuisine && !hasFilter && !hasTaste && !out.exclude.length && navMarker(t)) {
    // Word classes (markers.ts): "got any others", "keep going", "aage dikhao", "inke alawa kuch aur", "show me other
    // kinds". On categories: new categories; on dishes: new dishes for the same request.
    out.intent = "more";
    if (navMarker(t) === "other") out.otherKinds = true;
  } else if (CHEAPER.test(t) && !hasFood && !hasFilter && o.view === "dishes") out.intent = "cheaper";
  else if (FASTER.test(t) && !hasFood && !hasFilter && o.view === "dishes") out.intent = "faster";
  else if (hasFood) out.intent = "find";
  else if (out.cuisine) out.intent = "browse";
  // "Something to eat, quick", "kuch bhi chalega bas jaldi": a broad ask, the kinds first (Steve).
  // Hunger or an open "anything" with nothing else said ("bahut bhook lagi hai kuch bhi chalega", "bhookh lagi hai kuch
  // batao", "kuch tasty sa batao"): a broad ask, the kinds of food first (Steve, fresh4).
  else if (!out.foods.length && !out.diet && !out.spice && !hasFilter && !out.cuisine && (!out.mood || out.mood === "surprise") && o.view !== "dishes" && !/\bsurprise\b/.test(t) && (/\b(?:bho+kh?[aei]?|bhukh?[aei]?|hungry|starving|famished)\b/.test(t) || /\bkuch(?:h)? (?:order|mangwana|mangana|mangaana) (?:karna|karte|karein|karen|karo)\b/.test(t) || /\bkuch(?:h)?\b(?: [a-z]+){0,3} (?:batao|bata|suggest|bolo|dikhao|dikha)\b/.test(t))) {
    out.intent = "broad";
    // "Kuch bhi chalega" is open to every kind, not "surprise me": the kinds are shown, nothing picked.
    if (out.mood === "surprise") out.mood = undefined;
  }
  // "Raat ke liye kuch halka", "something light for dinner": a broad ask for light food, its kinds first (Steve, fresh5).
  // The mood alone ("Something light", the chip) is still the dishes.
  else if (out.mood === "light" && !out.foods.length && !out.diet && !out.spice && !hasFilter && !out.cuisine && o.view !== "dishes" && out.open && out.meal !== undefined) out.intent = "broad";
  // An arrival asked for ("jaldi aana chahiye", "deliver fast") is a delivery-time ask: the fastest dishes, not kinds.
  else if (out.mood === "quick" && !out.diet && !out.spice && !hasFilter && o.view !== "dishes" && !/\b(?:aana|aaye|aa jaye|aajaye|pahunch\w*|deliver\w*|arrive\w*|reach\w*)\b/.test(t) && (out.meal || BROAD.test(t) || broadAsk(t) || /\b(?:kuch bhi|kuchh bhi|anything|eat|food|khana|khaana|chalega)\b/.test(t))) out.intent = "broad";
  else if (hasTaste && (out.open || o.view !== "dishes" || !o.dish)) out.intent = "browse";
  else if (hasFilter || hasTaste) out.intent = "filter";
  else if (out.meal || BROAD.test(t) || broadAsk(t)) out.intent = "broad";
  else if (GREET.test(t)) out.intent = "greet";
  // A correction that names only a number ("i said 600 not 60", "arre 120 bola tha") changes that filter; the dish stays.
  else if (CORRECT.test(t) && o.dish && (out.maxPaise !== undefined || out.minRating !== undefined || out.maxMinutes !== undefined)) out.intent = "filter";
  else if (CORRECT.test(t) && o.dish) out.intent = "correct";
  // "Something which is not having wheat or rice, can you suggest?": a no list with an open ask is a search under it
  // (the list itself is held by the caller), never "say that again".
  else if (out.open && /\b(?:not|no|without|bina|nahi|free)\b/.test(t) && /\b(?:wheat|rice|flour|atta|maida|gluten|dairy|milk|sugar|chawal|roti|oats|millet|corn|meat|egg|eggs|onion|garlic)\b/.test(t)) {
    out.intent = "browse";
    out.open = true;
  } else out.intent = "unclear";
  // "Something sweet" (the chip): the sweet mood, every dessert, a new ask, never a search for "sweet" in names.
  if (out.setA && out.mood === "sweet" && (out.intent === "find" || out.intent === "refine" || out.intent === "switch" || out.intent === "correct")) out.intent = "browse";
  if ((out.intent === "filter" || out.intent === "correct") && CORRECT.test(t)) out.ack = true;
  void noFood;
  return out;
}

const LEAD_IN = String.raw`(?:(?:i ?m|i am|am|i|we re|we are|just|only|maybe|feeling|feel like|i (?:just )?(?:want|need)|i ?d like|need|want|give me|show me|get me|craving|in the mood for|mood for|ok|okay|hmm)\s+)*`;
const TAIL = String.raw`(?:\s+(?:please|pls|plz|now|yaar|bro|na|today|tonight))*`;
const SET_A: Array<[RegExp, NonNullable<Read37["mood"]>]> = [
  [new RegExp(`^${LEAD_IN}(?:(?:so|very|really|realy|super|too|extremely|seriously|properly|bahut|bohot|bahot)\\s+)+(?:hungry|starving|famished|bhooka|bhookha|bhukha)(?:\\s+(?:i\\s+)?(?:need|want)\\s+(?:a\\s+)?(?:proper|full|big|real|heavy|hearty|filling)\\s+(?:meal|khana|dinner|lunch|food))?${TAIL}$`), "hungry"],
  [new RegExp(`^${LEAD_IN}(?:i ?m\\s+|i am\\s+)?(?:starving|famished)${TAIL}$`), "hungry"],
  [new RegExp(`^${LEAD_IN}(?:a\\s+)?(?:(?:small|little|light)\\s+)?(?:bite|nibble|munchies)${TAIL}$`), "bite"],
  [new RegExp(`^${LEAD_IN}(?:something|kuch|anything)\\s+(?:small|chhota|chota|chhota sa|chota sa|small and light)(?:\\s+(?:sa|to|ko)?\\s*(?:munch|nibble|eat|snack on|khane ko|khaane ko))?${TAIL}$`), "bite"],
  [new RegExp(`^${LEAD_IN}(?:something\\s+)?(?:to\\s+)?(?:munch|nibble)(?:\\s+on)?${TAIL}$`), "bite"],
  [new RegExp(`^${LEAD_IN}(?:something|kuch|anything)?\\s*(?:light\\s+(?:and\\s+|n\\s+)?fresh|fresh\\s+(?:and\\s+|n\\s+)?light|fresh)(?:\\s+(?:sa|food|khana))?${TAIL}$`), "fresh"],
  [new RegExp(`^${LEAD_IN}(?:something sweet|kuch meetha(?: sa)?|kuch mitha(?: sa)?|meetha|sweet tooth|my sweet tooth|something sweet to eat)${TAIL}$`), "sweet"],
  [new RegExp(`^${LEAD_IN}(?:just\\s+)?surprise me${TAIL}$`), "surprise"],
];

/** The Set A mood a message is, said on its own (nothing else in it), or none. */
export function setAMood(t: string): Read37["mood"] | undefined {
  const s = t.trim();
  for (const [re, m] of SET_A) if (re.test(s)) return m;
  return undefined;
}

/** Garbled or trailing speech ("the uh can you um", "hmm what about the"). */
export function soundsGarbled(raw: string): boolean {
  const t = norm(raw).trim();
  if (!t) return true;
  const ws = t.split(" ");
  const fill = ws.filter((w) => PLAIN.has(w) || UNCLEAR_SOUND.test(w)).length;
  return (UNCLEAR_SOUND.test(t) || /\b(?:the|a|an|with|of|for|about)\s*$/.test(t)) && fill / ws.length >= 0.6;
}

export const foodOf = food;
