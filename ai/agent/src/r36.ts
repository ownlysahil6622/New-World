// Round 36 (decision 0032): Sahil's Genie fixes. Owner: Liang. Free, offline, in code (no model, no key).
//   1. One order state (wishes.ts, extended): dish, meal, price, rating, time, diet, exclusions, shown, selected.
//      Each message updates it; a new filter never removes the dish; "I asked for a thali" restores it.
//   2. Dish and filters are strict. No match: said so, with the closest real dish of the same food, one way forward.
//      Never the same reply twice in a row.
//   3. Intents read in code: find, browse, more, filter, correct, switch, keep, select, start over, unclear.
//   4. Up to six cards on screen, best two said aloud; "more" only new ones; categories counted from the menu.
//   5. A friendly waiter: one or two short sentences, one question at most, one reason, wording rotated (José's bank).
// Every card is a real quote; every ₹, rating and minute comes from a card or from the customer's own words.
import type { AgentReply, Course, Dish, DishKind, MadeFrom, OptionCard } from "@newworld/orders/types";
import { ratingOf } from "./ask.ts";
import { spokenOf } from "./common23.ts";
import { isSafe, rupees, spendPaise } from "./guard.ts";
import { isLight } from "./light.ts";
import { madeFromHit } from "./made.ts";
import { estimateTotal, type ParsedRequest, type PlanContext } from "./rules.ts";
import { offerLine, s24 } from "./state.ts";
import { checkCard } from "./wishgate.ts";
import { cuisinesOf, kindOfWord, type Wishes } from "./wishes.ts";

// ---------------------------------------------------------------------------
// Foods: what a customer calls a dish or a category, and how the menu data shows it
// ---------------------------------------------------------------------------

export interface Food36 {
  key: string;
  /** The customer's words (English, Hinglish, common misspellings). */
  said: RegExp;
  /** The dish kinds in the data that are this food. */
  kinds?: DishKind[];
  /** Words in a dish's name that make it this food (a combo "Masala Dosa + Vada" is a dosa). */
  name?: RegExp;
  /** An ingredient food ("paneer"): the dish is made from it, or its name says it. */
  ing?: MadeFrom;
  /** A cuisine category ("South Indian"): the kitchen's cuisine tags. */
  cuisines?: string[];
  /** A course category ("desserts"). */
  courses?: Course[];
  /** Said in a sentence: "thali", plural "thalis", Hinglish "thali". */
  en: string;
  plural: string;
  /** Chip label for a category list. */
  label: string;
}

const F = (key: string, said: string, o: Partial<Food36> & { en?: string; plural?: string; label?: string }): Food36 => ({
  key,
  said: new RegExp(`\\b(?:${said})\\b`),
  en: o.en ?? key,
  plural: o.plural ?? `${o.en ?? key}s`,
  label: o.label ?? `${(o.plural ?? `${o.en ?? key}s`).charAt(0).toUpperCase()}${(o.plural ?? `${o.en ?? key}s`).slice(1)}`,
  ...o,
});
const N = (w: string) => new RegExp(`\\b(?:${w})\\b`, "i");

/** Longest words first, so "fried rice" is read before "rice" and "ice cream" before "cream". */
export const FOODS36: Food36[] = [
  F("fried_rice", "fried rice|fryd rice", { kinds: ["fried_rice"], name: N("fried rice"), en: "fried rice", plural: "fried rice", label: "Fried rice" }),
  F("fried_chicken", "fried chicken", { kinds: ["fried_chicken"], name: N("fried chicken"), en: "fried chicken", plural: "fried chicken", label: "Fried chicken" }),
  F("ice_cream", "ice ?creams?", { kinds: ["ice_cream"], name: N("ice ?creams?"), en: "ice cream", plural: "ice creams", label: "Ice cream" }),
  F("hot_dog", "hot ?dogs?", { kinds: ["hot_dog"], name: N("hot ?dogs?"), en: "hot dog", label: "Hot dogs" }),
  F("south_indian", "south indian(?! meals)", { cuisines: cuisinesOf("south indian"), courses: ["main", "rice", "combo", "starter"], en: "South Indian food", plural: "South Indian dishes", label: "South Indian" }),
  F("north_indian", "north indian", { cuisines: cuisinesOf("north indian"), courses: ["main", "rice", "combo", "starter"], en: "North Indian food", plural: "North Indian dishes", label: "North Indian" }),
  F("street_food", "street food", { cuisines: ["street food", "street-food", "chaat"], courses: ["main", "starter", "combo"], en: "street food", plural: "street food", label: "Street food" }),
  F("thali", "thalis?|thaali|sadya|bhojan|full meals|mini meals|south indian meals", { kinds: ["thali"], name: N("thalis?|meals|sadya|oota|bhojan|bhoj"), en: "thali", label: "Thali" }),
  F("biryani", "biri?yanis?|biriyani", { kinds: ["biryani"], name: N("biri?yanis?"), en: "biryani", plural: "biryanis", label: "Biryani" }),
  F("dosa", "doss?as?|dosai|dose", { kinds: ["dosa"], name: N("dosas?|dose|dosai"), en: "dosa", label: "Dosa" }),
  F("idli", "idl[iy]s?", { kinds: ["idli"], name: N("idl[iy]s?"), en: "idli", plural: "idlis", label: "Idli" }),
  F("uttapam", "uttapams?|uthappams?|uttappams?", { kinds: ["uttapam"], name: N("utt?h?app?ams?"), en: "uttapam", label: "Uttapam" }),
  F("vada", "vadas?|wadas?", { kinds: ["vada"], name: N("vadas?|wadas?"), en: "vada", label: "Vada" }),
  F("pizza", "pizz?as?|piza", { kinds: ["pizza"], name: N("pizzas?"), en: "pizza", plural: "pizzas", label: "Pizza" }),
  F("burger", "burgr?e?r?s?", { kinds: ["burger"], name: N("burgers?"), en: "burger", label: "Burgers" }),
  F("noodles", "noodl?e?l?s?|noodels|chow ?mein|hakka", { kinds: ["noodles"], name: N("noodles?|chow ?mein|hakka"), en: "noodles", plural: "noodles", label: "Noodles" }),
  F("momos", "momos?", { kinds: ["momos"], name: N("momos?"), en: "momos", plural: "momos", label: "Momos" }),
  F("dumpling", "dumplings?", { kinds: ["dumpling"], name: N("dumplings?"), en: "dumpling", label: "Dumplings" }),
  F("pasta", "pastaa?|penne|spaghetti|fusilli|macaroni", { kinds: ["pasta"], name: N("pasta|penne|spaghetti|fusilli|macaroni"), en: "pasta", plural: "pasta", label: "Pasta" }),
  F("sandwich", "sandwi?t?ch(?:es)?", { kinds: ["sandwich"], name: N("sandwich(?:es)?"), en: "sandwich", plural: "sandwiches", label: "Sandwiches" }),
  F("kebab", "kebabs?|kababs?|kabab|seekh", { kinds: ["kebab"], name: N("kebabs?|kababs?|seekh"), en: "kebab", label: "Kebabs" }),
  F("roll", "rolls?|wraps?|kathi rolls?|frankies?", { kinds: ["roll"], name: N("rolls?|wraps?|kathi|frankies?"), en: "roll", label: "Rolls" }),
  F("curry", "curry|curries", { kinds: ["curry"], name: N("curry|curries"), en: "curry", plural: "curries", label: "Curries" }),
  F("bowl", "rice bowls?|bowls?", { kinds: ["bowl"], name: N("bowls?"), en: "bowl", label: "Bowls" }),
  F("salad", "sala+ds?", { kinds: ["salad"], name: N("salads?"), en: "salad", label: "Salads" }),
  F("soup", "soups?", { kinds: ["soup"], name: N("soups?"), en: "soup", label: "Soups" }),
  F("chaat", "chaat|chaats", { kinds: ["chaat"], name: N("chaat|puri|bhel"), en: "chaat", plural: "chaat", label: "Chaat" }),
  F("combo", "combos?|meal combos?", { kinds: ["combo"], name: N("combos?"), en: "combo", label: "Combos" }),
  F("dal", "dal|daal|dhal", { kinds: ["dal"], name: N("dal|daal|dhal"), en: "dal", plural: "dals", label: "Dal" }),
  F("manchurian", "manchurian", { kinds: ["manchurian"], name: N("manchurian"), en: "manchurian", plural: "manchurian", label: "Manchurian" }),
  F("cake", "cakes?", { kinds: ["cake"], name: N("cakes?"), en: "cake", label: "Cakes" }),
  F("pastry", "pastr(?:y|ies)", { kinds: ["pastry"], name: N("pastr(?:y|ies)"), en: "pastry", plural: "pastries", label: "Pastries" }),
  F("brownie", "brown(?:ie|y)s?", { kinds: ["brownie"], name: N("brownies?"), en: "brownie", label: "Brownie" }),
  F("waffle", "waff?el?s?", { kinds: ["waffle"], name: N("waffles?"), en: "waffle", label: "Waffles" }),
  F("shake", "milk ?shakes?|shakes?", { kinds: ["shake"], name: N("shakes?"), en: "shake", label: "Shakes" }),
  F("kulfi", "kulfis?", { kinds: ["kulfi"], name: N("kulfis?"), en: "kulfi", label: "Kulfi" }),
  F("dessert", "desserts?", { courses: ["dessert"], en: "dessert", label: "Desserts" }),
  F("paneer", "paneer|panner|paner|panir", { ing: "paneer", name: N("paneer"), en: "paneer", plural: "paneer dishes", label: "Paneer" }),
  F("chicken", "chicken|murgh|murga", { ing: "chicken", name: N("chicken|murgh"), en: "chicken", plural: "chicken dishes", label: "Chicken" }),
  F("mutton", "mutton|gosht", { ing: "mutton", name: N("mutton|gosht|lamb"), en: "mutton", plural: "mutton dishes", label: "Mutton" }),
  F("fish", "fish|machli|machhi", { ing: "fish", name: N("fish"), en: "fish", plural: "fish dishes", label: "Fish" }),
];
const BY_KEY = new Map(FOODS36.map((f) => [f.key, f] as const));
export const food36 = (key: string | undefined): Food36 | undefined => (key ? BY_KEY.get(key) : undefined);

// Only a dish with no clear kind ("other") counts by name; a combo or a thali of another kind is not this food (wishes grader, kind first).
const LOOSE_KINDS = new Set<string>(["other"]);
const SIDE_COURSES = new Set<string>(["drink", "side", "bread", "dessert"]);

/** The dish is this food, by its data: its kind, or its name in a combo, or what it is made from. */
export function isFood36(d: Dish, f: Food36, kitchenCuisines?: string[]): boolean {
  if (f.kinds?.length) {
    if (d.kind && f.kinds.includes(d.kind)) return true;
    if (!f.name) return false;
    if (!d.kind || LOOSE_KINDS.has(d.kind)) return f.name.test(d.name);
    // A set led by this food ("Masala Dosa + Vada"): the head names it. Never a side after "with" ("... with Noodles").
    return d.kind === "combo" && / \+ /.test(d.name) && f.name.test(d.name.split(/ \+ /)[0]!);
  }
  if (f.ing) return (d.madeFrom ?? []).includes(f.ing) || (!!f.name && f.name.test(d.name));
  if (f.cuisines) return !!kitchenCuisines?.some((c) => f.cuisines!.includes(c.toLowerCase())) && (!f.courses || f.courses.includes(d.course));
  if (f.courses) return f.courses.includes(d.course);
  return false;
}

/** The dish carries the food's own word: ranked first ("use the customer's word for the dish"). */
const nameHit = (d: Dish, f: Food36) => !f.name || f.name.test(d.name);

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

export const norm36 = (raw: string) => ` ${raw.toLowerCase().replace(/[’']/g, "").replace(/₹/g, " rs ").replace(/(\d)\s*\+/g, "$1 plus").replace(/[^a-z0-9. ]+/g, " ").replace(/(?<!\d)\.|\.(?!\d)/g, " ").replace(/\s+/g, " ").trim()} `;

/** Foods named in a message, longest first, each span read once. */
export function foodsIn(raw: string): Food36[] {
  let t = norm36(raw);
  const out: Food36[] = [];
  for (const f of FOODS36) {
    const re = new RegExp(f.said.source, "g");
    if (re.test(t)) {
      out.push(f);
      t = t.replace(re, " ");
    }
  }
  return out;
}

/** Words that carry no request of their own (fillers, asking words, meals), English and Hinglish. */
const PLAIN = new Set(
  ("i im me my we us want wanna would like love need needs some a an the any please pls plz show get give find have got do you can could there is are " +
    "something in mood for craving feel feeling lets let go maybe how about what ok okay sure hmm umm yeah oh just only good nice best great today tonight now " +
    "lunch dinner breakfast snack kuch kuchh mujhe hume humko hamein khana khaana khane hai hain chahiye chaiye chahie dikhao dikha dikhaiye do de dedo dena milega mil jayega " +
    "sakta sakte bhai yaar ji na toh to ka ki ke aaj abhi wala wali wale achha accha acha theek thik hi kya mein me se tak dekh dekho lo lao bata batao " +
    "some more one ones also eat have try order? that this it its of with and or bring send let see look at food dish dishes options option something " +
    "and then so well right alright fine cool sounds")
    .split(" ").filter((w) => !w.endsWith("?")),
);
/** Words a filter is said with ("under 200, 4 plus, within 30 minutes", "kam se kam 4 rating", "ek ghante mein"). */
const FILTER_WORDS = new Set(
  ("under below within upto up to max maximum budget is of rs rupees rupaye rupay inr bucks rating ratings rated stars star plus at least minimum or more and above better " +
    "minutes minute mins min hour hours hr half an delivered delivery deliver arrive arrives in less than ke andar tak se kam upar zyada jyada ya mein me ghante ghanta aadhe adhe dedh " +
    "pahunch pahuch jaye jaaye can go fine chalega chalegi theek thik dekh lo make it kar karo do is ok okay doesnt dont does not matter any forget the time limit chhodo chodo hata hatao " +
    "ek do teen char chaar paanch panch sau hazaar aadha adha half hours ghanta ghante koi bhi kuch jitna lage price cost total all inclusive i for no most around about upwards higher lower cheaper than seconds rupee ka ki ke wala wali hai").split(" "),
);
const isNumTok = (w: string) => /^\d+(?:\.\d+)?$/.test(w);

/** Words left once the foods, fillers and filter words are taken out. */
function leftover(raw: string, extra: Set<string> = new Set()): string[] {
  let t = norm36(raw);
  for (const f of FOODS36) t = t.replace(new RegExp(f.said.source, "g"), " ");
  return t.split(" ").filter((w) => w && !PLAIN.has(w) && !FILTER_WORDS.has(w) && !isNumTok(w) && !extra.has(w));
}

const FILLER_SOUND = /\b(?:um+|uh+|uhh+|ehh*|hmm+|erm|er|ah+|matlab|you know)\b/;
const VAGUE = new Set("the a an with that thing things this um umm uh uhh eh ehh hmm er erm ah matlab you know i want can get me of woh wo voh vo jo wala wali kya tha thi nahi haan pichli baar sauce wali yeh ye like so".split(" "));
const MEANING = new Set("spicy teekha mild less more classic plain regular normal simple small big large bada chhota half full cheap cheaper sasta costly sweet meetha hot garam cold thanda veg nonveg jain healthy light halka crispy fried grilled baked creamy dry gravy extra double single same different usual order cancel stop".split(" "));
/** Garbled or trailing speech: nothing to act on ("umm the uh thing with the", "wo jo... matlab"). */
export function unclear36(raw: string): boolean {
  const t0 = raw.toLowerCase().trim();
  if (!t0 || /\d/.test(t0) || foodsIn(t0).length) return false;
  const ws = norm36(raw).trim().split(" ").filter(Boolean);
  if (ws.length < 2) return false;
  // A word that carries a want ("spicy wala nahi, classic wala", "the mild one") is not garbled speech.
  if (ws.some((x) => MEANING.has(x))) return false;
  const vague = ws.filter((w) => VAGUE.has(w)).length;
  const trails = /(?:\.{2,}|…)/.test(t0) || /\b(?:the|a|an|with|of|for|matlab|jo|you know)\s*[.,…]*\s*$/.test(t0);
  if (trails && vague / ws.length >= 0.5) return true;
  return FILLER_SOUND.test(t0) && vague / ws.length >= 0.7;
}

export type Intent36 = "clarify" | "find" | "browse" | "more" | "filter" | "correct" | "switch" | "keep" | "drop" | "unclear" | "select" | "start_over" | "open" | "other";

const CORRECT = /\b(?:i (?:asked|said|wanted|told you|ordered)(?: for)?|no,? i said|i said|thats not|that is not|this is not|its not|those are not|these are not|not what i (?:asked|wanted|said)|(?:bola|kaha|maanga|manga|mangaya) tha|chahiye tha|chaiye tha|i wanted)\b/;
const SWITCH = /^\s*(?:(?:no|ok|okay|hmm|arre|achha|acha)[ ,]+)?(?:forget (?:that|it|this|about it)|scrap (?:that|it|this)|leave (?:that|it)|never ?mind|cancel that|rehne do|rehne de|chhodo|chodo|chhod do|jaane do|actually)\b|\binstead\b/;
/** Words that always mean food types; the vague ones ("something else") only when no other list is on screen. */
const BROWSE_CLEAR = /\b(?:categor(?:y|ies)|(?:kinds?|types?|sorts?) of (?:food|dishes|cuisine)|type ka khana|kis type|kaun kaun se|kaun se type|what other|other (?:kinds?|types?|food|cuisines?)|broader|apart from|besides|aside from|other than|except|ke alawa|ke alava|ke siva|ke ilawa|ke ilava)\b/;
const BROWSE = /\b(?:categor(?:y|ies)|(?:kinds?|types?|sorts?) of (?:food|dishes|cuisine)|type ka khana|kis type|kaun kaun se|kaun se type|what else (?:do you have|is there|have you got)|what other|other (?:kinds?|types?|options?|food|cuisines?|dishes)|broader|something (?:else|different)|anything else|kuch (?:aur|alag|dusra|doosra)(?! (?:\w+ )?(?:chahiye tha|bola tha))|apart from|besides|aside from|other than|except|ke alawa|ke alava|ke siva|ke ilawa|ke ilava)\b/;
const MORE = /^\s*(?:(?:ok|okay|haan|achha|acha|and)[ ,]+)?(?:show (?:me |us )?(?:\d+ )?more|(?:some |any |few |a few )?more(?: please| options?| dishes| ones| of (?:these|those|them))?|more options please|aur(?: kuch| bhi)?(?: options?)?(?: dikhao| dikha do| batao)?|aur dikhao(?: na)?|next(?: ones?)?|show me 3 more|any more)\s*[?.!]*\s*(?:please|pls|na)?\s*$/;
const KEEP_YES = /\b(?:keep|same|wahi|wohi|vahi|rakho|rakh do|rakhna|rakh lo|rehne do|yes|yeah|yep|haan|han|ji|sure|ok|okay|theek|thik)\b/;
const KEEP_NO = /\b(?:drop|remove|clear|hata|hatao|hata do|reset|fresh|without|no filters?|all of them|sab dikhao|saare|sare|nahi|nahin|no|nope|naye sire)\b/;
const SELECT = /^\s*(?:(?:yes|yeah|yep|haan|han|ji|ok|okay|sure)\b|(?:the )?(?:first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|pehla|pehli|doosra|dusra|teesra)\b|(?:order|get|book|place)\b.*\b(?:it|this|that|one|first|second)\b|that one|this one|le lo|le lunga|mangwa do)/;
const OPEN = /^\s*(?:lunch|dinner|breakfast|snack|i ?m hungry|im starving|bhook lagi hai|bhukh lagi hai|what should i (?:eat|have|order)|kuch khana hai|(?:lunch|dinner|breakfast) ke liye kuch|something for (?:lunch|dinner|breakfast))\b/;

/** A plain food request: one food, with only fillers and filter words around it ("show me some dosa", "thali under 200"). */
const NEGATE = /\b(?:not|no|dont|do not|doesnt|never|without|nahi|nahin|na chahiye|mat|avoid|except|skip|hate|bored)\b/;
const ADD_ON = /\b(?:also|too|bhi|add|plus|along|extra|side|with it|with that|saath|sath|and a|and some|ke saath)\b/;
const QUESTION36 = /^\s*(?:is|are|was|does|did|how|what|whats|why|which|who|where|when|kya|kaunsa|konsa|kaun sa|kaunsi|konsi|tell me)\b|\b(?:kya hai|hai kya|hain kya|kaisa hai|kitna hai)\s*\??\s*$/;
const RUDE = /\b(?:idiot|stupid|useless|dumb|bakwas|pagal|wtf|damn|bloody|nonsense|rubbish)\b/;
/** Lines the older flows answer: a question, a "not X", an add-on ("a sweet too"). */
export function declines36(said: string, intent: Intent36): boolean {
  const t = norm36(said);
  if (intent === "browse" || intent === "unclear" || intent === "start_over") return false;
  if (QUESTION36.test(said.toLowerCase().trim()) || QUESTION36.test(t.trim())) return true;
  // A complaint in strong words: the older flow's one calm sorry (round 33 fix 10).
  if (RUDE.test(t)) return true;
  if ((intent === "find" || intent === "switch" || intent === "more") && ADD_ON.test(t)) return true;
  // "I don't want the Kanda Bhaji burger, recommend me more": a refusal first (the older flow drops it and says so).
  if (intent === "more" && NEGATE.test(t)) return true;
  // "the paneer one", "classic wala": a pick among the cards on screen, not a new food.
  if ((intent === "find" || intent === "switch") && /\b(?:one|ones|wala|wali|wale|waala|waali)\b/.test(t)) return true;
  // "No, I said X" starts with a no that is not a refusal; any other not / don't / nahi is one.
  if ((intent === "find" || intent === "switch") && NEGATE.test(/^\s*no\s*,/.test(said.toLowerCase()) ? t.replace(/^\s*no\s/, " ") : t)) return true;
  // "let's go with this burger", "order that": a pick of a card on screen.
  if (intent === "find" && /\b(?:this|that|these|those|go with|order|book|take it|le lo|le lunga|mangwa do|mangwao)\b/.test(t)) return true;
  return false;
}

export function plainFind36(said: string, filterChanged: boolean): boolean {
  const t = norm36(said);
  if (/\b(?:cheapest|best|top|which|kaunsa|is it|does|from|se wala|for \d|\d+ (?:people|log|plates?))\b/.test(t)) return false;
  if (/\d/.test(t) && !filterChanged) return false;
  // A count ("do thali chahiye", "two burgers", "a couple of rolls"): the quantity flow keeps it through the bill.
  if (/^ *(?:mujhe |hume |humein |ek |hum )?(?:do|teen|char|chaar|paanch|chhe|che|saat|aath)\b/.test(t) || /\b(?:two|three|four|five|six|seven|eight|nine|ten|dozen|couple of|pair of|plates)\b/.test(t)) return false;
  return !leftover(said).length;
}

export const browseClear36 = (said: string) => BROWSE_CLEAR.test(norm36(said));

/** What a message asks, read in code. Cheap enough for every turn (logged, decision 0032 #10). */
export function readIntent36(said: string, o: { dish?: string; keepAsk?: boolean; moreSaid?: boolean; fresh?: boolean; cats?: boolean; filterChanged?: boolean }): { intent: Intent36; foods: Food36[] } {
  const t = norm36(said);
  const foods = foodsIn(said);
  if (o.fresh) return { intent: "start_over", foods };
  if (unclear36(said)) return { intent: "unclear", foods };
  if (o.keepAsk && !foods.length) {
    if (/\b(?:no|nope|nahi|nahin|drop|hata|hatao|remove|clear|all of them|sab dikhao|fresh|reset|naye sire)\b/.test(t)) return { intent: "drop", foods };
    if (KEEP_YES.test(t)) return { intent: "keep", foods };
  }
  if (CORRECT.test(t) && (foods.length === 1 || (!!o.dish && /\b(?:not what i|thats not|that is not)\b/.test(t)))) return { intent: "correct", foods };
  if (SWITCH.test(t) && foods.length === 1 && !BROWSE.test(t)) return { intent: foods[0]!.key === o.dish ? "find" : "switch", foods };
  if (BROWSE.test(t)) return { intent: "browse", foods };
  if (o.moreSaid || MORE.test(t)) return { intent: "more", foods };
  // "aur biryani dikhao", "more dosas": more of the dish on screen.
  if (foods.length === 1 && foods[0]!.key === o.dish && /\b(?:more|aur|another|other|few more)\b/.test(t) && !/\b(?:also|too|bhi|add|with)\b/.test(t)) return { intent: "more", foods };
  if (foods.length) return { intent: "find", foods };
  if (o.dish && o.filterChanged) return { intent: "filter", foods };
  if (SELECT.test(t)) return { intent: "select", foods };
  if (OPEN.test(t)) return { intent: "open", foods };
  return { intent: "other", foods };
}

// ---------------------------------------------------------------------------
// Searching from the state
// ---------------------------------------------------------------------------

export interface Cand36 {
  d: Dish;
  rid: string;
  kitchen: string;
  /** What the customer pays (food only when the budget is food-only), and the all-in total, estimated (the quote is the truth). */
  spend: number;
  total: number;
  eta: number;
  rating?: number;
  hit: boolean;
  /** How far from the filters (0 = fits). */
  miss: number;
  misses: string[];
}

interface Search36 {
  fits: Cand36[];
  near: Cand36[];
  all: number;
}

/** "Under ₹200", "4-plus", "within 30 minutes": the limits that make a dish fit. */
function limits(w: Wishes) {
  return { max: w.budget?.maxPaise, min: w.budget?.minPaise, rating: w.minRating, mins: w.maxMinutes };
}

const kitchenMemo = new WeakMap<object, Map<string, { cuisines: string[]; km: number; prep: number; pack: number; name: string }>>();

/** Every dish of the food near the customer, open now, safe for them, with every hard wish kept; fits first. */
export function search36(ctx: PlanContext, w: Wishes, f: Food36, o: { exclude?: Set<string>; quals?: Food36[] } = {}): Search36 {
  const tools = ctx.tools;
  const nearby = tools.kitchensNearby() ?? [];
  const lim = limits(w);
  const diet = w.vegan || w.diet === "veg" ? "veg" : w.diet === "egg" ? "egg" : w.diet === "non_veg" ? "non_veg" : undefined;
  const noFam = new Set((w.noCuisines ?? []).flatMap(cuisinesOf));
  const fam = w.cuisines?.length ? new Set(w.cuisines.flatMap(cuisinesOf)) : undefined;
  const fits: Cand36[] = [];
  const near: Cand36[] = [];
  let all = 0;
  let memo = kitchenMemo.get(tools as object);
  if (!memo) kitchenMemo.set(tools as object, (memo = new Map()));
  for (const k of nearby) {
    let kf = memo.get(k.id);
    if (!kf) {
      const r = tools.restaurant(k.id);
      kf = { cuisines: (r?.cuisines ?? k.cuisines).map((c) => c.toLowerCase()), km: tools.distanceKm(k.id), prep: r?.prepTimeMinutes ?? ctx.prepMinutes?.(k.id) ?? 20, pack: r?.packagingFeePaise ?? ctx.packagingPaise(k.id), name: r?.name ?? k.name };
      memo.set(k.id, kf);
    }
    if (noFam.size && kf.cuisines.some((c) => noFam.has(c))) continue;
    if (fam && !kf.cuisines.some((c) => fam.has(c))) continue;
    const etaMax = kf.prep + Math.ceil(Math.round(kf.km * 4 * 1000) / 1000) + 5 + 10;
    for (const d of tools.kitchenMenu(k.id)) {
      if (!d.available || o.exclude?.has(d.id)) continue;
      if (!isFood36(d, f, kf.cuisines)) continue;
      // Drinks, sides and sweets only when they are the food asked for, or carry its name ("Paneer Jalebi" is paneer).
      if (SIDE_COURSES.has(d.course) && !(f.courses ?? []).includes(d.course) && !(f.kinds ?? []).some((x) => d.kind === x) && !(f.name && f.name.test(d.name))) continue;
      if (!isSafe(d, tools.customer, tools.state) || tools.avoided(d.id)) continue;
      if (diet === "veg" && d.diet !== "veg") continue;
      if (diet === "egg" && d.diet === "non_veg") continue;
      if (diet === "non_veg" && d.diet !== "non_veg") continue;
      if (w.vegan && (d.allergens.includes("dairy") || d.allergens.includes("egg"))) continue;
      if (w.jain && !(d.jain === true || d.tags.includes("jain") || /\bjain\b/i.test(d.name))) continue;
      if (w.allergens.some((a) => d.allergens.includes(a))) continue;
      if (w.avoid.some((a) => (a.via === "madeFrom" ? madeFromHit(d, [a.word]) : new RegExp(`\\b${a.word}`, "i").test(d.name)))) continue;
      if ((o.quals ?? []).some((q) => !isFood36(d, q, kf!.cuisines))) continue;
      all++;
      const qty = 1;
      const total = estimateTotal(d.pricePaise * qty, kf.pack, kf.km);
      const spend = spendPaise(tools.state, { itemTotalPaise: d.pricePaise * qty, grandTotalPaise: total });
      const rating = ratingOf(d, undefined);
      const misses: string[] = [];
      let miss = 0;
      if (lim.max !== undefined && spend > lim.max) { misses.push("budget"); miss += (spend - lim.max) / Math.max(1, lim.max); }
      if (lim.min !== undefined && spend < lim.min) { misses.push("budget"); miss += (lim.min - spend) / Math.max(1, lim.min); }
      if (lim.rating !== undefined && !(rating !== undefined && rating >= lim.rating)) { misses.push("minRating"); miss += rating === undefined ? 1 : lim.rating - rating; }
      if (lim.mins !== undefined && etaMax > lim.mins) { misses.push("maxMinutes"); miss += (etaMax - lim.mins) / lim.mins; }
      if (w.spice && !SIDE_COURSES.has(d.course) && ((w.spice.max !== undefined && d.spiceLevel > w.spice.max) || (w.spice.min !== undefined && d.spiceLevel < w.spice.min))) { misses.push("spice"); miss += 0.5; }
      if (w.light && !isLight(d)) { misses.push("light"); miss += 0.5; }
      const c: Cand36 = { d, rid: k.id, kitchen: kf.name, spend, total, eta: etaMax, rating, hit: nameHit(d, f), miss, misses };
      (misses.length ? near : fits).push(c);
    }
  }
  // Flavours wanted ("chocolate"): only dishes that have them, when there are any.
  const flav = (w.want ?? []).filter((x) => !food36(x.word) && x.word !== f.key);
  if (flav.length) {
    const has = (c: Cand36) => flav.every((x) => (x.via === "madeFrom" ? madeFromHit(c.d, [x.word]) : new RegExp(`\\b${x.word}`, "i").test(`${c.d.name} ${c.d.description ?? ""}`)));
    if (fits.some(has)) fits.splice(0, fits.length, ...fits.filter(has));
  }
  fits.sort(rank);
  near.sort((a, b) => Number(b.hit) - Number(a.hit) || a.miss - b.miss || rank(a, b));
  return { fits, near, all };
}

/** Best first: the customer's own word, a single serving, rating, then most ordered, then price. */
function rank(a: Cand36, b: Cand36): number {
  return Number(b.hit) - Number(a.hit) || Number(SIDE_COURSES.has(a.d.course)) - Number(SIDE_COURSES.has(b.d.course)) || Number((a.d.serves ?? 1) > 1) - Number((b.d.serves ?? 1) > 1) || (b.d.ordersThisWeek ?? 0) - (a.d.ordersThisWeek ?? 0) || (b.rating ?? 0) - (a.rating ?? 0) || a.spend - b.spend;
}

const baseName = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, "").trim();

/** Up to n real cards from the candidates: one per dish name, at most two per kitchen, each a quote checked again. */
export function cards36(ctx: PlanContext, w: Wishes, cands: Cand36[], n: number, o: { strict: boolean; skipNames?: Set<string> }): OptionCard[] {
  const tools = ctx.tools;
  const out: OptionCard[] = [];
  const names = new Set(o.skipNames ?? []);
  const perKitchen = new Map<string, number>();
  const seenKitchen = new Set<string>();
  let quotes = 0;
  const rejected = new Set<string>();
  const lim = limits(w);
  for (const pass of [0, 1, 2]) {
    for (const c of cands) {
      if (out.length >= n || quotes >= n + 30) break;
      const nm = baseName(c.d.name).toLowerCase();
      if (pass < 2 && names.has(nm)) continue;
      if ((perKitchen.get(c.rid) ?? 0) >= (pass === 0 ? 1 : pass === 1 ? 2 : 6)) continue;
      if (rejected.has(c.d.id) || out.some((x) => x.dishes[0]?.dishId === c.d.id)) continue;
      try {
        if (!seenKitchen.has(c.rid)) {
          tools.safeKitchenMenu(c.rid, {});
          seenKitchen.add(c.rid);
        }
        if (!tools.state.seenDishIds.has(c.d.id)) continue;
        quotes++;
        const q = tools.quote(tools.buildCart(c.rid, [{ dishId: c.d.id, qty: 1 }]).id);
        const card = tools.hydrateOption(q.id, baseName(c.d.name), "");
        const spend = spendPaise(tools.state, card.bill);
        const fails = checkCard(ctx, w, card).fails.filter((k) => k !== "kind" && k !== "kinds" && !k.startsWith("want:"));
        const ok = !o.strict || ((lim.max === undefined || spend <= lim.max) && (lim.mins === undefined || card.eta.maxMinutes <= lim.mins) && !fails.length);
        const hard = fails.some((k) => ["diet", "vegan", "jain", "allergens", "noCuisines"].includes(k) || k.startsWith("avoid:"));
        if (!ok || hard) {
          rejected.add(c.d.id);
          if (process.env.DEBUG36) console.error("reject36", c.d.name, spend, card.eta.maxMinutes, fails);
          tools.state.options.delete(card.optionId);
          continue;
        }
        out.push(card);
        names.add(nm);
        perKitchen.set(c.rid, (perKitchen.get(c.rid) ?? 0) + 1);
      } catch (e) {
        rejected.add(c.d.id);
        if (process.env.DEBUG36) console.error("err36", c.d.name, String(e));
      }
    }
    if (out.length >= n) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Categories, counted from the menu
// ---------------------------------------------------------------------------

const NOT_A_CATEGORY = new Set(["breakfast", "cafe", "healthy", "jain", "vegan", "late night", "homestyle", "fusion", "beverages", "juices", "chai", "coffee", "bakery", "eggless", "meals", "tiffin", "grill", "shakes", "street-food", "indo-chinese", "pan-asian", "middle-eastern", "fast-food", "hot-dogs", "fried-chicken", "rice-bowls", "military hotel", "iyengar bakery"]);
const NOT_A_KIND = new Set(["drink", "bread", "other", "chinese_other", "dessert_other", "rice", "egg", "dry_fry", "snack", "side", "shake", "juice", "lassi", "coffee", "tea", "mocktail", "smoothie"]);
const LABEL_OF_TAG: Record<string, string> = { "south indian": "South Indian", "north indian": "North Indian", "street food": "Chaat", desserts: "Desserts", chinese: "Chinese", italian: "Italian", seafood: "Seafood", mughlai: "Mughlai", punjabi: "Punjabi", tibetan: "Tibetan", karnataka: "Karnataka", gujarati: "Gujarati", kerala: "Kerala", tamil: "Tamil", continental: "Continental", asian: "Asian", korean: "Korean", hyderabadi: "Hyderabadi", japanese: "Japanese", american: "American", lebanese: "Lebanese", bengali: "Bengali", rajasthani: "Rajasthani", maharashtrian: "Maharashtrian", andhra: "Andhra", chettinad: "Chettinad", mangalorean: "Mangalorean", himalayan: "Himalayan", salads: "Salads", snacks: "Snacks", "ice cream": "Ice cream" };

export interface Category36 { label: string; text: string; count: number; food?: string }

/**
 * Food categories open near the customer now, from the menu data: cuisines (kitchens tagged with them) and dish kinds,
 * each counted by the kitchens that have at least one dish this customer may eat. Biggest first. `skip` is food keys
 * set aside; labels in `seen` are not offered again.
 */
export function categories36(ctx: PlanContext, w: Wishes, o: { skip: string[]; seen: string[] }): Category36[] {
  const tools = ctx.tools;
  const byTag = new Map<string, Set<string>>();
  const byKind = new Map<string, Set<string>>();
  const sweets = new Set<string>();
  const diet = w.vegan || w.diet === "veg" ? "veg" : w.diet === "egg" ? "egg" : w.diet === "non_veg" ? "non_veg" : undefined;
  for (const k of tools.kitchensNearby() ?? []) {
    let any = false;
    for (const d of tools.kitchenMenu(k.id)) {
      if (!d.available || !isSafe(d, tools.customer, tools.state)) continue;
      if (diet === "veg" && d.diet !== "veg") continue;
      if (diet === "egg" && d.diet === "non_veg") continue;
      if (diet === "non_veg" && d.diet !== "non_veg") continue;
      any = true;
      // Sweets of every kind (cheesecake, sundae, sorbet) are one broad category: Desserts.
      if (d.course === "dessert") sweets.add(k.id);
      else if (d.kind && !NOT_A_KIND.has(d.kind)) (byKind.get(d.kind) ?? byKind.set(d.kind, new Set()).get(d.kind)!).add(k.id);
    }
    if (!any) continue;
    for (const c of k.cuisines.map((x) => x.toLowerCase())) if (!NOT_A_CATEGORY.has(c)) (byTag.get(c) ?? byTag.set(c, new Set()).get(c)!).add(k.id);
  }
  const skipFoods = o.skip.map(food36).filter((x): x is Food36 => !!x);
  const skipped = (label: string) => skipFoods.some((f) => f.said.test(label.toLowerCase()) || (!!f.name && f.name.test(label)) || f.label.toLowerCase() === label.toLowerCase());
  const seen = new Set(o.seen.map((x) => x.toLowerCase()));
  const out = new Map<string, Category36>();
  const isDish = new Set<string>();
  const put = (label: string, count: number, food?: string, dish = false) => {
    const key = label.toLowerCase();
    if (seen.has(key) || skipped(label) || count < 2) return;
    const prev = out.get(key);
    if (!prev || prev.count < count) out.set(key, { label, text: label, count, ...(food ? { food } : {}) });
    if (dish) isDish.add(key);
  };
  // Broad ones first (cuisines), then dish kinds; each list biggest first.
  const tags = [...byTag].map(([t, s]) => [t, s.size] as const).sort((a, b) => b[1] - a[1]);
  for (const [t, n] of tags) {
    const label = LABEL_OF_TAG[t];
    if (!label) continue;
    // A cuisine tag that is a dish ("biryani", "pizza") is offered as that dish below.
    put(label, n + (t === "chinese" ? (byTag.get("indo-chinese")?.size ?? 0) : 0) + (t === "street food" ? (byTag.get("street-food")?.size ?? 0) : 0), FOODS36.find((f) => f.label === label)?.key);
  }
  const kinds = [...byKind].map(([k, s]) => [k, s.size] as const).sort((a, b) => b[1] - a[1]);
  for (const [k, n] of kinds) {
    const f = FOODS36.find((x) => x.kinds?.length === 1 && x.kinds[0] === k);
    put(f?.label ?? k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), n, f?.key, true);
  }
  if (sweets.size) put("Desserts", sweets.size + (byTag.get("desserts")?.size ?? 0), FOODS36.find((x) => x.courses?.includes("dessert" as Course))?.key);
  const list = [...out.values()];
  // "Broader categories": cuisines first (they never name a dish the customer set aside), then dish kinds.
  const dishLike = (c: Category36) => isDish.has(c.label.toLowerCase()) || (!!c.food && !food36(c.food)?.cuisines && !food36(c.food)?.courses);
  // Desserts are in almost every kitchen: offered after the meals, never as the first idea.
  const cuisines = list.filter((c) => !dishLike(c)).sort((a, b) => Number(a.label === "Desserts") - Number(b.label === "Desserts") || b.count - a.count);
  const dishes = list.filter((c) => dishLike(c)).sort((a, b) => b.count - a.count);
  return [...cuisines, ...dishes];
}

// ---------------------------------------------------------------------------
// Words said (José's bank, docs/design/genie-r36-voice-and-openers.md)
// ---------------------------------------------------------------------------

/** "within half an hour" / "aadhe ghante mein": the customer's own way of saying a time, never a new number. */
function sayMins(m: number, hi: boolean): string {
  if (hi) return m === 30 ? "aadhe ghante mein" : m === 60 ? "ek ghante mein" : m === 90 ? "dedh ghante mein" : `${m} minute mein`;
  return m === 30 ? "within half an hour" : m === 60 ? "within an hour" : m === 90 ? "within an hour and a half" : `within ${m} minutes`;
}

/** "under ₹200, rated 4-plus and within half an hour" (English) or "₹200 tak, 4+ rating, aadhe ghante mein" (Hinglish). */
export function sayFilters(w: Wishes, hi: boolean, only?: "budget"): string {
  const parts: string[] = [];
  if (w.budget?.maxPaise !== undefined) parts.push(hi ? `${rupees(w.budget.maxPaise)} tak` : `under ${rupees(w.budget.maxPaise)} in total`);
  if (only !== "budget") {
    if (w.minRating !== undefined) parts.push(hi ? `${w.minRating}+ rating` : `rated ${w.minRating}-plus`);
    if (w.maxMinutes !== undefined) parts.push(sayMins(w.maxMinutes, hi));
    if (w.vegan) parts.push("vegan");
    else if (w.diet === "veg") parts.push(hi ? "veg" : "veg only");
    else if (w.diet === "non_veg") parts.push(hi ? "non-veg" : "non-veg");
  }
  if (parts.length <= 1) return parts[0] ?? "";
  return hi ? parts.join(", ") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** "the Bihari Thali" in a sentence; a name that starts with a number or "a" keeps its own start. */
const the = (name: string, hi: boolean) => (hi || /^(?:\d|a |an |the )/i.test(name) ? name : `the ${name}`);

/** Next wording variant of a family: rotated, and never the one used last. */
function pick(w: Wishes, family: string, n: number): number {
  w.vary ??= {};
  const i = ((w.vary[family] ?? -1) + 1) % n;
  w.vary[family] = i;
  return i;
}

interface Reason { en: string; hi: string; price?: boolean; rating?: boolean }

/** One true reason for a dish, from its data, in José's order: the filter it fits, popularity, rating, speed. */
function reasonFor(c: OptionCard, d: Dish | undefined, list: OptionCard[], dishes: Map<string, Dish>, w: Wishes, allowRating: boolean): Reason {
  const total = rupees(c.bill.grandTotalPaise);
  if (d && (d.serves ?? 1) >= 2) return { en: "it's for two", hi: "do logon ke liye hai" };
  const others = list.filter((x) => x !== c);
  const ord = (x: OptionCard) => dishes.get(x.dishes[0]?.dishId ?? "")?.ordersThisWeek ?? 0;
  const quickest = others.every((x) => x.eta.maxMinutes > c.eta.maxMinutes);
  if (w.maxMinutes !== undefined && quickest) return { en: `it's the quickest, about ${c.eta.maxMinutes} minutes`, hi: `sabse jaldi aayega, lagbhag ${c.eta.maxMinutes} minute` };
  if (w.budget?.maxPaise !== undefined && c.bill.grandTotalPaise <= w.budget.maxPaise * 0.85) return { en: `it's ${total} in total, well inside your budget`, hi: `total ${total}, budget mein`, price: true };
  if (d && (d.ordersThisWeek ?? 0) > 0 && others.every((x) => ord(x) < (d.ordersThisWeek ?? 0))) return { en: `it had ${d.ordersThisWeek} orders this week`, hi: `is hafte ${d.ordersThisWeek} order hue` };
  if (allowRating && d?.rating !== undefined && d.rating >= 4.5) return { en: `it's rated ${d.rating}`, hi: `${d.rating} rating hai`, rating: true };
  if (d && (d.ratingCount ?? 0) >= 200 && others.every((x) => (dishes.get(x.dishes[0]?.dishId ?? "")?.ratingCount ?? 0) <= (d.ratingCount ?? 0))) return { en: "lots of people swear by it", hi: "bahut logon ka favourite hai" };
  if (d?.diet === "veg" && w.diet === "veg") return { en: "it's fully veg", hi: "pura veg hai" };
  if (others.length && others.every((x) => x.eta.maxMinutes >= c.eta.maxMinutes)) return { en: `it's among the quickest, about ${c.eta.maxMinutes} minutes`, hi: `jaldi aayega, lagbhag ${c.eta.maxMinutes} minute` };
  if (allowRating && d?.rating !== undefined) return { en: `it's rated ${d.rating}`, hi: `${d.rating} rating hai`, rating: true };
  return { en: `it's ${total} in total`, hi: `total ${total}`, price: true };
}

/** Dish name as said: the menu's, without a portion in brackets. */
const said = (c: OptionCard) => baseName(c.dishes[0]?.name ?? c.headline);

/**
 * A list: the best one or two said, one reason, the rest on screen (José bank a). With a lead sentence (a correction,
 * "keeping your filters", the filters said back) only the best one is named: two sentences and one question in all.
 */
export function sayList(ctx: PlanContext, w: Wishes, cards: OptionCard[], o: { hi: boolean; lead?: string; leadRating?: boolean; more?: boolean; dish?: Food36 }): string {
  const dishes = new Map(cards.map((c) => [c.dishes[0]?.dishId ?? "", ctx.tools.dish(c.dishes[0]?.dishId ?? "")!] as const));
  const A = cards[0]!;
  const B = cards[1];
  const r = reasonFor(A, dishes.get(A.dishes[0]?.dishId ?? ""), cards, dishes, w, !o.leadRating);
  const hi = o.hi;
  const total = rupees(A.bill.grandTotalPaise);
  const rA = hi ? r.hi : r.en;
  const pA = r.price ? "" : hi ? `, total ${total}` : `, and it comes to ${total} in total`;
  const a = said(A);
  const rest = cards.length - 1;
  if (o.more) {
    if (!B) return hi ? `Ek aur mila: ${a}, ${rA}${pA}. Mangwa doon?` : `One more turned up: ${the(a, false)}, ${rA}${pA}. Shall I get it?`;
    const v = pick(w, "more", 4);
    const b = said(B);
    if (hi) return [`Kuch aur: ${a}, ${rA}, aur ${b}, baaki screen pe. Inmein se koi chalega?`, `Yeh naye options hain. Inmein ${a} best hai, ${rA}. Mangwa doon?`, `Naye options screen pe hain. ${a} try karo, ${rA}. Chalega?`, `Aur bhi hain, same filters. ${a} aur ${b} acche hain. Kaisa laga?`][v]!;
    return [`A few more: ${the(a, false)}, ${rA}, and ${the(b, false)}, with the rest on screen. How does that sound?`, `Here's another lot. ${cap(the(a, false))} is the pick of these, ${rA}. Shall I get it?`, `Fresh ones on screen. Try ${the(a, false)}, ${rA}${pA}. Does that sound good?`, `More ${o.dish?.plural ?? "options"}, same filters. ${cap(the(a, false))} and ${the(b, false)} look good. Shall I get ${the(a, false)}?`][v]!;
  }
  if (o.lead) {
    const v = pick(w, "lead", 3);
    const onScreen = rest ? (hi ? ", baaki screen pe hain" : "; the rest are on screen") : "";
    const q = hi ? [`Mangwa doon?`, `Chalega?`, `Kaisa laga?`][v]! : [`Shall I get it?`, `How does that sound?`, `Does that sound good?`][v]!;
    if (hi) return `${o.lead}. ${[`${a} badhiya rahega, ${rA}${pA}`, `Main ${a} lunga, ${rA}${pA}`, `${a} sabse accha hai, ${rA}${pA}`][v]}${onScreen}. ${q}`;
    return `${o.lead}. ${[`${cap(the(a, false))} is the pick, ${rA}${pA}`, `I'd go for ${the(a, false)}: ${rA}${pA}`, `${cap(the(a, false))} stands out, ${rA}${pA}`][v]}${onScreen}. ${q}`;
  }
  if (!B) return hi ? `Bas ek hi mila: ${a}, ${rA}${pA}. Le lein?` : `Only one fits: ${the(a, false)}, ${rA}${pA}. Shall I get it?`;
  const b = said(B);
  if (cards.length === 2) return hi ? `Do options hain: ${a}, ${rA}${pA}, aur ${b}. Kaunsa?` : `Two fit: ${the(a, false)}, ${rA}${pA}, and ${the(b, false)}. Shall I get ${the(a, false)}?`;
  const v = pick(w, "list", 5);
  if (hi) {
    return [
      `${a} badhiya rahega, ${rA}${pA}. ${b} bhi accha hai, baaki screen pe. ${a} le lein?`,
      `Main ${a} lunga, ${rA}${pA}. ${b} bhi accha hai, baaki screen pe hai. Chalega?`,
      `Do acche options: ${a}, ${rA}${pA}, aur ${b}. Baaki screen pe dekh lo. Kaunsa?`,
      `${a} sabse accha hai, ${rA}${pA}. ${b} bhi theek hai, aur bhi screen pe. Kaunsa?`,
      `Pehle ${a} dekho, ${rA}${pA}. Nahi toh ${b}, baaki screen pe hai. ${a} chalega?`,
    ][v]!;
  }
  return [
    `${cap(the(a, false))} is a good pick: ${rA}${pA}. ${cap(the(b, false))} is close behind, and the rest are on screen. Shall I get it?`,
    `I'd go for ${the(a, false)}, ${rA}${pA}. ${cap(the(b, false))} is a close second, with more on screen. Shall I get ${the(a, false)}?`,
    `Two good ones: ${the(a, false)}, ${rA}${pA}, and ${the(b, false)}. The others are on screen. How does that sound?`,
    `${cap(the(a, false))} stands out, ${rA}${pA}. ${cap(the(b, false))} is good too, and there's more on screen. Does that sound good?`,
    `Start with ${the(a, false)}, ${rA}${pA}. If not, ${the(b, false)}; I've put the rest on screen. Shall I get ${the(a, false)}?`,
  ][v]!;
}

/** How the closest dish misses, from its own card: "at ₹218", "about 34 minutes away", "rated 3.9". */
function missWords(c: OptionCard, d: Dish | undefined, misses: string[], hi: boolean, ratingSaid: boolean, maxPaise?: number): string {
  const total = rupees(c.bill.grandTotalPaise);
  // Over the budget: by how much, said once here (the confirm does not say it again).
  if (misses.includes("budget") && maxPaise !== undefined && c.bill.grandTotalPaise > maxPaise) {
    const over = rupees(c.bill.grandTotalPaise - maxPaise);
    return hi ? `total ${total}, aapke ${rupees(maxPaise)} se ${over} zyada` : `at ${total} in total, ${over} over your ${rupees(maxPaise)}`;
  }
  if (misses.includes("budget") || !misses.length) return hi ? `total ${total}` : `at ${total} in total`;
  if (misses.includes("maxMinutes")) return hi ? `lagbhag ${c.eta.maxMinutes} minute mein, total ${total}` : `about ${c.eta.maxMinutes} minutes away, at ${total} in total`;
  if (misses.includes("minRating")) {
    if (d?.rating === undefined) return hi ? `total ${total}, rating nahi hai` : `at ${total} in total, though it has no rating yet`;
    if (ratingSaid) return hi ? `total ${total}, rating thodi kam` : `at ${total} in total, rated a little lower`;
    return hi ? `${d.rating} rating, total ${total}` : `rated ${d.rating}, at ${total} in total`;
  }
  return hi ? `total ${total}` : `at ${total} in total`;
}

/**
 * No dish of the food fits the filters: said plainly, the closest real one, one way forward (José bank b). The filters
 * are said once. With a lead (a correction, "keeping those filters"), the lead carries the first sentence.
 */
export function sayNoMatch(w: Wishes, f: Food36, near: OptionCard, nd: Dish | undefined, misses: string[], o: { hi: boolean; lead?: string; again?: boolean; filtersSaid?: boolean }): string {
  const hi = o.hi;
  const fl = o.filtersSaid ? "" : sayFilters(w, hi);
  const fb = sayFilters(w, hi, "budget");
  const a = said(near);
  const mw = missWords(near, nd, misses, hi, /\d\.\d/.test(fl), w.budget?.maxPaise);
  const fwd = forward(w, misses, hi, f);
  const fitsNone = hi ? (fl ? `${fl} koi ${f.en} nahi hai` : `koi ${f.en} fit nahi hota`) : fl ? `no ${f.en} ${fl}` : `no ${f.en} fits`;
  if (o.again) {
    // Corrected after a no-match: own it, keep the filters, and change the approach (the next closest, a filter to drop).
    return hi ? `${o.lead ?? `Sorry, ${f.en} hi`}, par ${fitsNone} abhi bhi. ${a} sabse kareeb hai, ${mw}. ${fwd}`
      : `${o.lead ?? `Sorry, ${f.en} it is`}, but still ${fitsNone} right now. ${cap(the(a, false))} is the next closest, ${mw}. ${fwd}`;
  }
  if (o.lead) {
    return hi ? `${o.lead}, par abhi ${fitsNone}. Sabse kareeb ${a} hai, ${mw}. ${fwd}` : `${o.lead}, but ${fitsNone} right now. The closest is ${the(a, false)}, ${mw}. ${fwd}`;
  }
  const v = pick(w, "none", 4);
  if (hi) {
    return [
      `Abhi ${fitsNone}. Sabse kareeb ${a} hai, ${mw}. Woh chalega, ya ${fb ? `${fb} ` : ""}kuch aur dekhun?`,
      `Sorry, abhi ${fitsNone}. ${a} sabse paas hai, ${mw}. ${fwd}`,
      `${cap(fitsNone)}. Sabse kareeb ${a} hai, ${mw}. Yeh lena hai, ya koi aur dish?`,
      `Abhi ${fitsNone}. Best match ${a} hai, ${mw}. Le lein?`,
    ][v]!;
  }
  return [
    `${cap(fitsNone)} right now. The closest is ${the(a, false)}, ${mw}. Want that, or should I look at something else${fb ? ` ${fb}` : ""}?`,
    `Sorry, ${fitsNone} right now. ${cap(the(a, false))} comes nearest, ${mw}. ${fwd}`,
    `There's ${fitsNone} at the moment. The nearest is ${the(a, false)}, ${mw}. Take that, or try a different dish?`,
    `No luck: ${fitsNone} right now. ${cap(the(a, false))} is the best match, ${mw}. Want it?`,
  ][v]!;
}

/** The one way forward after a no-match: drop the filter that blocks it. */
function forward(w: Wishes, misses: string[], hi: boolean, f: Food36): string {
  const k = misses.includes("maxMinutes") && w.maxMinutes !== undefined ? "time" : misses.includes("minRating") && w.minRating !== undefined ? "rating" : misses.includes("budget") && w.budget?.maxPaise !== undefined ? "budget" : "";
  if (hi) return k === "time" ? "Woh chalega, ya time ki limit hata doon?" : k === "rating" ? "Woh chalega, ya rating thodi kam kar doon?" : k === "budget" ? "Woh chalega, ya budget thoda badha doon?" : `Woh chalega, ya koi aur ${f.en}?`;
  return k === "time" ? "Want that, or shall I drop the time limit?" : k === "rating" ? "Want that, or shall I lower the rating a little?" : k === "budget" ? "Want that, or shall I raise the budget a bit?" : "Want that, or a different dish?";
}

/** Categories (José bank d). Three said, six on screen. */
export function sayCategories(w: Wishes, cats: Category36[], o: { hi: boolean; more: boolean }): string {
  const [c1, c2, c3] = cats.map((c) => c.label);
  const hi = o.hi;
  if (!c2) return hi ? `${c1} hai. Woh chalega?` : `There's ${c1}. Want that?`;
  if (o.more) {
    const v = pick(w, "catsMore", 3);
    if (hi) return [`Aur bhi options hain: ${c1}, ${c2}${c3 ? `, ${c3}` : ""}. Poori list screen pe.`, `${c1} ya ${c2} kaisa rahega? Baaki screen pe hai.`, `Bahut kuch hai: ${c1}, ${c2}${c3 ? `, ${c3}` : ""}. Screen pe tap kar lo.`][v]!;
    return [`Plenty more: ${c1}, ${c2}${c3 ? ` and ${c3}` : ""}. The full list is on screen.`, `How about ${c1} or ${c2}? There are more on screen.`, `Lots to choose from: ${c1}, ${c2}${c3 ? `, ${c3}` : ""}. Tap one on screen.`][v]!;
  }
  const v = pick(w, "cats", 3);
  if (hi) return [`${c1}, ${c2}${c3 ? `, ${c3}` : ""}, aur bhi bahut kuch screen pe hai. Kya mann hai?`, `${c1}, ${c2}${c3 ? `, ${c3}` : ""} sab hai. Ek chuno, ya bolo surprise me.`, `Aur bhi options hain: ${c1}, ${c2}${c3 ? `, ${c3}` : ""}. Kya mann hai?`][v]!;
  return [`Here's what's cooking: ${c1}, ${c2}${c3 ? `, ${c3}` : ""} and more on screen. What sounds good?`, `We've got ${c1}, ${c2}${c3 ? `, ${c3}` : ""} and others on screen. Pick one, or say surprise me.`, `Plenty beyond that: ${c1}, ${c2}${c3 ? ` and ${c3}` : ""}. What sounds good?`][v]!;
}

/** Switching dish: ask whether the old filters stay (José bank f). The filters are said once. */
export function sayKeepAsk(w: Wishes, f: Food36, fits: number, o: { hi: boolean }): string {
  const fl = sayFilters(w, o.hi);
  const v = pick(w, "keep", 3);
  if (o.hi) return fits ? [`${cap(f.en)} hi sahi, yeh ${fl} wale hain. Yahi filters rakhun?`, `${cap(f.en)} pe aa gaye, screen pe ${fl} wale hain. Wahi filters, ya naye sire se?`, `Theek hai, ${f.en}, abhi ${fl} wale dikha raha hoon. Filters rehne doon?`][v]!
    : `${cap(f.en)} hi sahi. ${fl} koi ${f.en} nahi hai, toh filters rakhun ya hata doon?`;
  return fits ? [`${cap(f.en)} it is, and these fit ${fl}. Keep those filters?`, `Switching to ${f.en}. These are ${fl}; same filters, or start fresh?`, `Sure, ${f.en}, showing ones ${fl}. Keep those filters?`][v]!
    : `${cap(f.en)} it is. No ${f.en} fits ${fl} right now, so keep those filters or drop them?`;
}

/** Unclear speech: one short either/or question (José bank g); the third in a row asks to tap or type. */
export function sayUnclear(w: Wishes, f: Food36 | undefined, hi: boolean, run: number): string {
  if (run >= 2) return hi ? "Sorry, yahan thoda loud hai. Screen pe tap karoge, ya type kar doge?" : "Sorry, it's a bit loud here. Could you tap a card, or type it?";
  const v = pick(w, "unclear", 3);
  if (f) return hi ? [`Theek se sunai nahi diya. Aur ${f.plural} dekhna hai, ya kuch aur?`, `Sorry, aur ${f.plural}, ya doosra khana?`, `Ek baar phir se: aur ${f.plural}, ya kuch alag?`][v]!
    : [`Sorry, I didn't catch that. More ${f.plural}, or something else?`, `I missed that, sorry. Did you mean more ${f.plural}, or other types of food?`, `Sorry, one more time: more ${f.plural}, or something different?`][v]!;
  return hi ? [`Theek se sunai nahi diya. Koi dish bataoge, ya main kuch suggest karun?`, `Sorry, phir se bolo: dish ka naam, ya budget?`, `Samajh nahi aaya. Kuch halka, ya kuch filling?`][v]!
    : [`Sorry, I didn't catch that. Is there a dish in mind, or shall I suggest some?`, `I missed that, sorry. Was it a dish, or a price?`, `Sorry, I didn't get that. Something light, or something filling?`][v]!;
}

/** "Sorry, thali it is" (José bank c), varied. With the filters said back only when asked to. */
export function sayCorrected(w: Wishes, f: Food36, hi: boolean, withFilters: boolean): string {
  const v = pick(w, "fix", 4);
  const fl = withFilters ? sayFilters(w, hi) : "";
  if (hi) return [`Sorry, ${f.en} hi${fl ? `, ${fl}` : ""}`, `Galti meri, wapas ${f.en} pe${fl ? `, ${fl}` : ""}`, `Samajh gaya, ${f.en} chahiye${fl ? `, ${fl}` : ""}`, `Maaf karna, ab sirf ${f.en}${fl ? `, ${fl}` : ""}`][v]!;
  return [`Sorry, ${f.en} it is${fl ? `, still ${fl}` : ""}`, `My mistake, back to ${f.en}${fl ? `, ${fl}` : ""}`, `Got it, you wanted ${f.en}${fl ? `, ${fl}` : ""}`, `You're right, ${f.en}${fl ? `, ${fl}` : ""}`][v]!;
}

// ---------------------------------------------------------------------------
// The turn
// ---------------------------------------------------------------------------

export interface Turn36Opts {
  said: string;
  /** The wish list before this message was read (mergeTurn already wrote this turn's ops). */
  before: Wishes;
  w: Wishes;
  intent: Intent36;
  foods: Food36[];
  hi: boolean;
  turn: number;
  /** Cards on screen before this turn. */
  screen: OptionCard[];
  /** The last reply's words (its closing question is not asked again). */
  prevText?: string;
}

export interface Pre36 { reply: AgentReply; intent: Intent36 }

const FOOD_KEYS: Array<keyof Wishes> = ["kinds", "want", "dish", "dishWord"];

/** The food in the wish list, as one of our foods (and what it must be made from), if it is a plain one. */
export function dishOf36(w: Wishes): { f: Food36; quals: Food36[] } | undefined {
  const f = food36(w.dish);
  if (f) return { f, quals: (w.want ?? []).map((x) => food36(x.word)).filter((x): x is Food36 => !!x && x.key !== f.key && !!x.ing) };
  return undefined;
}

/** Writes the food to the list the older layers read too (kinds for a dish kind, want for an ingredient). */
function setFood(w: Wishes, f: Food36, quals: Food36[], turn: number, keepFlavours = false, said = ""): void {
  // The customer's own word for it ("wrap", not our "roll"), said back in the reply.
  const m = f.said.exec(norm36(said));
  const word = m?.[0]?.replace(/ies$/, "ie").replace(/(?<!s)s$/, "");
  w.dishWord = word && word !== f.en && !word.includes(" ") ? word : undefined;
  // "chocolate" then "cake": a flavour said before any food stays with the food that follows.
  const flavours = keepFlavours ? (w.want ?? []).filter((x) => !food36(x.word) && !FOODS36.some((g) => g.en === x.word)) : [];
  w.dish = f.key;
  const k = f.kinds?.length ? kindOfWord(f.en) ?? f.en : undefined;
  if (k) w.kinds = [f.en];
  else delete w.kinds;
  // The same entries the wish reader writes for these words ("chicken biryani": chicken via the dish).
  const entry = (word: string) => w.want.find((x) => x.word === word) ?? { word, via: "dish" as const };
  w.want = [...(f.ing ? [entry(f.key)] : []), ...quals.map((q) => entry(q.key)), ...flavours];
  w.avoid = w.avoid.filter((a) => a.word !== f.key && a.word !== f.en && !quals.some((q) => q.key === a.word));
  w.changed.kinds = turn;
}

function restoreFood(w: Wishes, before: Wishes): void {
  for (const k of FOOD_KEYS) (w as unknown as Record<string, unknown>)[k] = JSON.parse(JSON.stringify((before as unknown as Record<string, unknown>)[k] ?? null)) ?? undefined;
  if (!w.want) w.want = [];
  w.avoid = JSON.parse(JSON.stringify(before.avoid));
}

/** Sets the screen for this reply: options, pick, offer, and the "shown" memory. */
function screenOf(ctx: PlanContext, w: Wishes, cards: OptionCard[], o: { closest?: boolean; turn: number; question: string }): Partial<AgentReply> {
  const st = ctx.tools.state;
  st.lastOptionIds = cards.map((c) => c.optionId);
  st.lastCards = cards;
  w.shown = [...new Set([...(w.shown ?? []), ...cards.flatMap((c) => c.dishes.map((d) => d.dishId))])].slice(-300);
  const top = cards[0];
  if (!top) return {};
  const s = s24(st);
  s.offer = { kind: "bill", optionId: top.optionId, turn: o.turn };
  s.pick = { optionId: top.optionId, name: said(top), turn: o.turn };
  // The offer on the table (round 24 R5): a "why this one?" next turn does not ask it again.
  s.lastOffer = { line: offerLine(said(top)), turn: o.turn };
  return {
    options: cards,
    pick: top.optionId,
    runnerUps: cards.slice(1).map((c) => c.optionId),
    ...(o.closest ? { closest: top.optionId } : {}),
    offer: { kind: "bill", optionId: top.optionId, question: o.question },
  };
}

const lastQuestion = (t: string) => /[^.?!]*\?\s*$/.exec(t)?.[0]?.trim() ?? "";
const keyOf = (r: AgentReply) => `${(r.options ?? []).map((c) => c.dishes[0]?.dishId).join(",")}|${r.text.replace(/[^.?!]*\?\s*$/, "").trim().toLowerCase()}`;

const CLOSERS = { en: ["Shall I get it?", "How does that sound?", "Does that sound good?"], hi: ["Mangwa doon?", "Chalega?", "Kaisa laga?"] };

function finish(w: Wishes, intent: Intent36, reply: AgentReply, prevText?: string): Pre36 {
  // Never the same closing question twice in a row (round 31): a closer that repeats the last reply's is swapped.
  const prevQ = prevText ? lastQuestion(prevText) : "";
  const q = lastQuestion(reply.text);
  if (q && q === prevQ) {
    const set = CLOSERS.en.includes(q) ? CLOSERS.en : CLOSERS.hi.includes(q) ? CLOSERS.hi : undefined;
    const alt = set?.find((x) => x !== q);
    if (alt) reply = { ...reply, text: `${reply.text.slice(0, reply.text.length - q.length)}${alt}`, ...(reply.offer ? { offer: { ...reply.offer, question: alt } } : {}) };
  }
  const text = reply.text.replace(/\s{2,}/g, " ").replace(/\s+([.,?!])/g, "$1").replace(/\.\./g, ".").trim();
  const r: AgentReply = { ...reply, text, spoken: spokenOf(text) };
  w.lastIntent = intent;
  w.lastReplyKey = keyOf(r);
  return { reply: r, intent };
}

/** A search reply from the state: fits (up to six), or the honest no-match with the closest of the same food. */
function searchReply(ctx: PlanContext, o: Turn36Opts, f0: Food36, quals: Food36[], opts: { lead?: string; leadNone?: string; corrected?: boolean; more?: boolean; ack?: boolean }): Pre36 | undefined {
  const w = o.w;
  const hi = o.hi;
  // "paneer biryani": said with its qualifier ("No paneer biryani under ₹200").
  const dw = w.dishWord;
  const fw: Food36 = dw && w.dish === f0.key && f0.said.test(dw) ? { ...f0, en: dw, plural: `${dw}s` } : f0;
  const f: Food36 = quals.length ? { ...fw, en: `${quals.map((q) => q.en).join(" ")} ${fw.en}`, plural: `${quals.map((q) => q.en).join(" ")} ${fw.plural}` } : fw;
  const shown = new Set(w.shown ?? []);
  const s = search36(ctx, w, f0, { quals, ...(opts.more ? { exclude: shown } : {}) });
  const fl = sayFilters(w, hi);
  if (s.fits.length) {
    const cards = cards36(ctx, w, s.fits, 6, { strict: true });
    if (cards.length) {
      const ackV = pick(w, "ack", 3);
      const ack = hi ? [`Yeh sab ${fl} hain`, `${fl} wale yeh rahe`, `Screen pe sab ${fl} hain`][ackV]! : [`Here's what fits ${fl}`, `These are all ${fl}`, `All of these are ${fl}`][ackV]!;
      const lead = opts.lead ?? (opts.ack && fl ? ack : undefined);
      const text = sayList(ctx, w, cards, { hi, lead, leadRating: /\d\.\d/.test(lead ?? ""), more: opts.more, dish: f });
      const reply: AgentReply = { text, ...screenOf(ctx, w, cards, { turn: o.turn, question: lastQuestion(text) }), ...(opts.more ? { more: { requested: 6, added: cards.length, totalNearby: s.fits.length } } : {}), suggestions: hi ? ["Order this", "Kuch aur"] : ["Order this", "Something else"] };
      return finish(w, o.intent, reply, o.prevText);
    }
  }
  if (opts.more) {
    // Nothing new left that fits: said so (never the same cards again).
    const any = search36(ctx, w, f0, { quals }).fits.length;
    const v = pick(w, "done", 2);
    const text = hi
      ? [`${fl ? `${fl} ` : ""}${f.plural} bas itne hi the. Filters thode dheele karun?`, `Aur koi nahi bacha, sab dikha diye. Koi filter hataun, ya doosri dish?`][v]!
      : [`That's all the ${f.plural}${fl ? ` ${fl}` : ""} near you. Want me to widen the search?`, `No more ${f.plural} left; I've shown you all of them. Drop a filter, or try another dish?`][v]!;
    ctx.tools.state.lastOptionIds = [];
    void any;
    return finish(w, o.intent, { text, suggestions: hi ? ["Haan", "Kuch aur"] : ["Widen the search", "Something else"] }, o.prevText);
  }
  // None of this food open near the customer at all: the older flow says why (closed until 11, not near you ...).
  if (!s.all && !opts.corrected && o.intent === "find") return undefined;
  // No fit: the closest real dish of the same food. Corrected (or the same as last time): the next closest.
  const repeat = opts.corrected || (w.lastIntent !== undefined && !!w.lastReplyKey && w.lastReplyKey.startsWith(s.near[0]?.d.id ?? "\u0000"));
  const skip = repeat ? new Set((w.lastReplyKey ?? "").split("|")[0]!.split(",").filter(Boolean)) : new Set<string>();
  const nearList = s.near.filter((c) => !skip.has(c.d.id));
  const nearCards = cards36(ctx, w, nearList.length ? nearList : s.near, 1, { strict: false });
  const nc = nearCards[0];
  if (!nc) {
    const text = hi ? `Abhi aas paas koi ${f.en}${fl ? ` ${fl}` : ""} nahi hai. Kuch aur dekhein?` : `No ${f.en}${fl ? ` ${fl}` : ""} near you right now. Want to try something else?`;
    ctx.tools.state.lastOptionIds = [];
    return finish(w, o.intent, { text, suggestions: hi ? ["Kuch aur"] : ["Something else"] }, o.prevText);
  }
  const cand = s.near.find((c) => c.d.id === nc.dishes[0]?.dishId);
  const text = sayNoMatch(w, f, nc, ctx.tools.dish(nc.dishes[0]!.dishId), cand?.misses ?? [], { hi, lead: opts.leadNone ?? opts.lead, again: opts.corrected, filtersSaid: !!opts.lead && !opts.leadNone && /\d/.test(opts.lead) });
  const reply: AgentReply = { text, ...screenOf(ctx, w, [nc], { closest: true, turn: o.turn, question: lastQuestion(text) }), suggestions: hi ? ["Order this", "Kuch aur"] : ["Order this", "Something else"] };
  return finish(w, o.intent, reply, o.prevText);
}

/**
 * Round 36's turns, before the older layers: the search family (find, filter, correct, more, switch, keep), browsing
 * categories and unclear speech. Undefined for everything else (orders, questions, edits, groups ...), which the
 * older layers answer as before.
 */
export function turn36(ctx: PlanContext, o: Turn36Opts): Pre36 | undefined {
  const w = o.w;
  const hi = o.hi;
  const cur = dishOf36(o.before);
  // A service that can't list the kitchens near the customer (the test fakes): the older flows answer.
  if (o.intent !== "unclear" && !ctx.tools.kitchensNearby()?.length) return undefined;
  switch (o.intent) {
    case "unclear": {
      restoreAll(w, o.before);
      const run = o.before.lastIntent === "unclear" ? (o.before.vary?.unclearRun ?? 0) + 1 : 0;
      const text = sayUnclear(w, cur?.f, hi, run);
      w.vary = { ...(w.vary ?? {}), unclearRun: run };
      return finish(w, "unclear", { text, suggestions: cur ? (hi ? [`Aur ${cur.f.plural}`, "Kuch aur"] : [`More ${cur.f.plural}`, "Something else"]) : hi ? ["Biryani", "Kuch halka"] : ["Biryani", "Something light"] }, o.prevText);
    }
    case "browse": {
      // "Something else", "broader categories", "apart from wrap, thali or rice bowl": food types, not dishes.
      restoreFood(w, o.before);
      const skip = [...new Set([...o.foods.map((f) => f.key), ...(cur ? [cur.f.key] : [])])];
      delete w.dish;
      delete w.dishWord;
      delete w.kinds;
      w.want = [];
      w.noKinds = skip;
      w.cats = [];
      const cats = categories36(ctx, w, { skip, seen: [] }).slice(0, 6);
      if (cats.length < 2) return undefined;
      w.cats = cats.map((c) => c.label);
      const text = sayCategories(w, cats, { hi, more: false });
      ctx.tools.state.lastOptionIds = [];
      return finish(w, "browse", { text, ask: { question: text, options: cats.map((c) => ({ label: c.label, text: c.text })) } }, o.prevText);
    }
    case "more": {
      if (!cur && (o.before.lastIntent === "browse" || o.before.lastIntent === "more") && o.before.cats?.length) {
        restoreFood(w, o.before);
        const cats = categories36(ctx, w, { skip: w.noKinds ?? [], seen: w.cats ?? [] }).slice(0, 6);
        if (!cats.length) {
          const text = hi ? "Abhi itne hi type khule hain. Inmein se koi chalega?" : "That's every kind of food open right now. Want one of those?";
          return finish(w, "more", { text, suggestions: [] }, o.prevText);
        }
        w.cats = [...(w.cats ?? []), ...cats.map((c) => c.label)];
        const text = sayCategories(w, cats, { hi, more: true });
        ctx.tools.state.lastOptionIds = [];
        return finish(w, "more", { text, ask: { question: text, options: cats.map((c) => ({ label: c.label, text: c.text })) } }, o.prevText);
      }
      if (!cur) return undefined;
      restoreFood(w, o.before);
      return searchReply(ctx, o, cur.f, cur.quals, { more: true });
    }
    case "correct": {
      // "I asked for a thali": the dish comes back, the filters stay, and the search runs again.
      const f = o.foods[0] ?? cur?.f;
      if (!f) return undefined;
      const quals = f.key === cur?.f.key ? cur.quals : [];
      setFood(w, f, quals, o.turn, false, o.said);
      w.keepAsk = undefined;
      const r = searchReply(ctx, o, f, quals, { lead: sayCorrected(w, f, hi, true), leadNone: sayCorrected(w, f, hi, false), corrected: true });
      return r;
    }
    case "switch": {
      // "Forget that, I want a dosa": the new dish; the old filters are asked about (shown only if they fit).
      const f = o.foods[0]!;
      setFood(w, f, [], o.turn, false, o.said);
      const hasFilters = w.budget?.maxPaise !== undefined || w.minRating !== undefined || w.maxMinutes !== undefined;
      if (!hasFilters) return searchReply(ctx, { ...o, intent: "find" }, f, [], {});
      const s = search36(ctx, w, f);
      const cards = s.fits.length ? cards36(ctx, w, s.fits, 6, { strict: true }) : [];
      w.keepAsk = o.turn;
      const text = sayKeepAsk(w, f, cards.length, { hi });
      if (!cards.length) ctx.tools.state.lastOptionIds = [];
      const reply: AgentReply = { text, ...(cards.length ? screenOf(ctx, w, cards, { turn: o.turn, question: lastQuestion(text) }) : {}), suggestions: hi ? ["Haan, rakho", "Hata do"] : ["Keep them", "Drop them"] };
      if (cards.length) delete reply.offer;
      return finish(w, "switch", reply, o.prevText);
    }
    case "keep":
    case "drop": {
      if (!cur) return undefined;
      restoreFood(w, o.before);
      w.keepAsk = undefined;
      if (o.intent === "drop") {
        for (const k of ["budget", "minRating", "maxMinutes"] as const) delete (w as unknown as Record<string, unknown>)[k];
      }
      const lead = o.intent === "drop" ? (hi ? `Theek hai, filters hata diye` : `Done, no filters`) : hi ? `Theek hai, ${sayFilters(w, hi)} hi rakha` : `Okay, keeping ${sayFilters(w, hi)}`;
      return searchReply(ctx, o, cur.f, cur.quals, { lead, leadNone: o.intent === "drop" ? lead : hi ? "Theek hai, wahi filters" : "Okay, same filters" });
    }
    case "find": {
      const kinds = o.foods.filter((f) => !f.ing);
      const ings = o.foods.filter((f) => f.ing);
      if (kinds.length > 1 || ings.length > 2) return undefined;
      // A refinement of the dish on screen keeps the dish (Sahil, fix 1): "with paneer" after biryani is paneer
      // biryani; "something North Indian" after a sandwich is a North Indian sandwich (the older flow reads cuisines).
      const prev = o.before.dish ? dishOf36(o.before) : undefined;
      if (prev?.f.kinds?.length && !kinds.length && !ings.length) return undefined;
      if (prev?.f.kinds?.length && kinds.length === 1 && kinds[0]!.cuisines && !kinds[0]!.kinds?.length) return undefined;
      const refine = !!prev?.f.kinds?.length && !kinds.length && ings.length > 0;
      const f = refine ? prev!.f : kinds[0] ?? ings[0]!;
      const quals = refine ? ings : kinds.length ? ings : ings.slice(1);
      setFood(w, f, quals, o.turn, !o.before.dish, o.said);
      w.keepAsk = undefined;
      w.noKinds = (w.noKinds ?? []).filter((k) => k !== f.key);
      const filters = w.budget?.maxPaise !== undefined || w.minRating !== undefined || w.maxMinutes !== undefined;
      return searchReply(ctx, o, f, quals, { ack: filters });
    }
    case "filter": {
      if (!cur) return undefined;
      // A new filter never removes the dish.
      restoreFood(w, o.before);
      w.keepAsk = undefined;
      return searchReply(ctx, o, cur.f, cur.quals, { ack: true });
    }
    default:
      return undefined;
  }
}

function restoreAll(w: Wishes, before: Wishes): void {
  const keep = { vary: w.vary };
  for (const k of Object.keys(w)) delete (w as unknown as Record<string, unknown>)[k];
  Object.assign(w, JSON.parse(JSON.stringify(before)), keep);
}

/** The request left for the older layers ("cheaper", "is it spicy?") after a round 36 search. */
export function requestOf36(w: Wishes): ParsedRequest | undefined {
  const f = food36(w.dish);
  if (!f) return undefined;
  const kind = f.kinds?.[0];
  return { kind: "order", keywords: [f.en], allergens: [], ...(kind ? { dishForms: [f.en] } : {}), ...(w.budget?.maxPaise ? { budgetPaise: w.budget.maxPaise } : {}) } as ParsedRequest;
}

/**
 * After a turn the older layers answered: the dish in the order state follows the food they read (kinds, wants),
 * so a later "under 200" or "I asked for a thali" has the right dish. Nothing read: the dish stays as it was.
 */
export function syncDish36(w: Wishes, before: Wishes): void {
  const kinds = w.kinds ?? [];
  const fromKind = kinds.length === 1 ? FOODS36.find((f) => f.kinds?.length && (f.said.test(` ${kinds[0]!.toLowerCase()} `) || f.en === kinds[0])) : undefined;
  const fromWant = (w.want ?? []).map((x) => FOODS36.find((f) => f.ing && f.key === x.word)).find((f) => !!f);
  const f = fromKind ?? (kinds.length ? undefined : fromWant);
  if (f) w.dish = f.key;
  else if (!kinds.length && !fromWant && JSON.stringify(before.kinds ?? []) !== JSON.stringify(kinds)) { delete w.dish; delete w.dishWord; }
}
