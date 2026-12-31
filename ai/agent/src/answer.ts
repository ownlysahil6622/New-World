// Dish answers (decision 0007 §1, decision 0008 §5). Owner: Liang.
// "Is dal makhani spicy?" gets one direct sentence built only from dish fields. Runs FIRST in the
// text branch, before picks, edits and every engine, in every mode. No model, ₹0, a few ms.
//
// Rules this file keeps:
//  - Templates lead with the verdict (Yes / No / Medium / ₹...). Every number comes from a field or a quote.
//  - Description text only word for word ("From the menu: ...", or its first short sentence).
//  - Unknown is said plainly: "The menu doesn't say". Never "no garlic" for a non-allergen.
//  - Every answer checks diet, profile allergens and chat allergens (G1). Never the word "safe" (G2).
//  - A dish the customer can't eat gets blocked: true and no "Order this" (G6).
//  - Questions never order (G5). "Order this" opens the bill; only the Pay tap pays.
import type { AgentReply, Allergen, ChatFocus, Dish, DishAnswer, OptionCard, QuestionKind, ReplyAction, SimilarTweak } from "@newworld/orders/types";
import { bannedAllergens, effectiveDiet, formatEta, rupees, spendPaise, type GuardedTools } from "./guard.ts";
import { normalise } from "./language/normalise.ts";
import { INGREDIENT_WORDS, mentions } from "./language/ingredients.ts";
import { ist, openAt } from "./nudge.ts";
import { mainDishId } from "./trust.ts";
import { annotateWhy } from "./why.ts";
import { pageIds } from "./page.ts";
import { headlineFor, type ParsedRequest, type PlanContext } from "./rules.ts";
import { isLight } from "./light.ts";

export const SPICE_WORD = ["not spicy", "mild", "medium", "hot", "very hot"] as const;

export const ALLERGEN_WORD: Record<Allergen, string> = {
  peanut: "peanuts",
  tree_nut: "tree nuts",
  dairy: "dairy",
  gluten: "gluten",
  egg: "egg",
  soy: "soy",
  sesame: "sesame",
  mustard: "mustard",
  fish: "fish",
  shellfish: "shellfish",
};

/** Words an answer must never use (G2). */
export const BANNED_ANSWER_WORDS = /\b(safe|allergen-free|free from|guaranteed|definitely|no traces)\b|100%/i;

const DIET_RANK = { veg: 0, egg: 1, non_veg: 2 } as const;
const MAX_CHARS = 140;

export interface AnswerContext extends PlanContext {
  now: Date;
}

// ---------------------------------------------------------------------------
// Question or request? (§1.2)
// ---------------------------------------------------------------------------

/** Imperatives and want-words anywhere: "get me", "show", "chahiye". A mixed question+request is a request. */
const REQUEST_RE =
  /\b(?:help me|help with|get|give|show|find|order|send|bring|deliver|suggest|recommend|want|wanna|need|i d like|id like|looking for|in the mood for|craving|i would like|chahiye|chaiye|de do|dedo|dikhao|dikha do|mangao|mangwa do|mangwao|bhejo|bhej do|lao|book|something|anything|kuch|options?)\b/;
/** Comparisons ("milder", "which is cheaper") are round 12, and they are edits today. */
const COMPARE_RE = /\b(?:kaunsa|konsa|kaun sa|kon sa|kaunsi|konsi|sabse|milder|spicier|cheaper|costlier|less spicy|more spicy|less|more|better|faster|bigger|smaller|instead|other one|another|compare)\b/;
const OPENERS = new Set(["is", "are", "does", "do", "can", "will", "would", "how", "what", "whats", "which", "has", "any", "did"]);
const HINGLISH_ANY = /\b(?:kya|kitna|kitne|kitni|kaisa|kaisi|kab tak|kitni der)\b/;
const HINGLISH_END = /\b(?:hai|hain|hota hai|hogi|hoga|hai na|toh nahi hai|to nahi|toh nahi|na)\s*\??$/;
const DEICTIC_RE = /\b(?:this|it|that one|that|ye|yeh|isme|ismein|iska|iske|wo|woh|isko)\b/;
const ORDINALS: Array<[RegExp, number]> = [
  [/\b(?:first|pehla|pehli|pehle|1 one|option 1|number 1|top one)\b/, 1],
  [/\b(?:second|doosra|doosri|dusra|dusri|2 one|option 2|number 2)\b/, 2],
  [/\b(?:third|teesra|teesri|3 one|option 3|number 3)\b/, 3],
  [/\b(?:fourth|4 one|option 4|number 4)\b/, 4],
];

/** Words that never start or end a dish name, and are dropped from the "core" phrase. */
const STOP = new Set(
  (
    "is are does do did can will would how what s whats which has have had it its this that one the a an of in on for to and but so any there " +
    "kya hai hain na toh to nahi ye yeh isme ismein iska iske wo woh me mein ka ki ke ko log logon kitna kitne kitni kaisa kaisi tak der please " +
    "you your i my we our us they he she much many enough serve serves people get got contain contains with made from all inside also really very " +
    "kha sakte sakta sakti hota hoga hogi lagegi lagega aayega aaega aega kab be by at or if about " +
    "liye lie bande banda logo jan jane mujhe humko hume hum kaafi kafi chalega theek thik"
  ).split(" "),
);

type Kind = Exclude<QuestionKind, "unknown"> | "unknown";
interface Asked {
  kind: Kind;
  /** Token index of the first fact word (for the word-order rule). */
  at: number;
  allergens?: Allergen[];
  /** "nuts", "dairy", "cashew": the word asked about. */
  word?: string;
  diet?: "veg" | "non_veg" | "eggless";
  whatsIn?: boolean;
  enoughFor?: number;
  /** Round 22 safety: "is it safe for / ok for / can I eat": the customer asks whether they may eat it. */
  safety?: boolean;
}

/**
 * Round 22 safety hotfix: a safety framing asks "may I eat it?", not "does it contain X?", so the polarity
 * flips: contains -> "No.", not listed -> "No X is listed..., but the kitchen can't promise". Never "Yes, safe".
 */
export const SAFETY_RE =
  /\b(?:safe|safely|ok for|okay for|ok with|okay with|fine for|alright for|all right for|can i eat|can i have|can i order|could i eat|could i have|should i eat|good for (?:someone|somebody|a person|people|me|my|us|him|her|kids?|a kid|a child|an?)|suitable|chalega|chal jayega|chal jaega|kha sakte|kha sakta|kha sakti|kha sakun|kha sakoon|kha lu|kha loon)\b|\bcan (?:a|an|my|someone|somebody|people|kids?)\b[a-z ]{0,40}\b(?:have|eat)\b/;
/** The customer says they (or someone they order for) have the allergy: it is saved for the chat, as a request would. */
const ALLERGY_SAID_RE = /\b(?:allerg[a-z]*|intoleran[a-z]*)\b/;
/** Plural allergen words take "are". */
const PLURAL_ALLERGEN = new Set<Allergen>(["peanut", "tree_nut"]);

const ALLERGEN_ASK: Array<[RegExp, Allergen[], string]> = [
  // "Tree nut" first: it is the specific group, never read as "nut" (peanuts and tree nuts).
  [/\btree nuts?\b/, ["tree_nut"], "tree nuts"],
  [/\b(?:nuts?|meva)\b/, ["peanut", "tree_nut"], "nuts"],
  [/\b(?:peanuts?|groundnuts?|moongphali|mungfali)\b/, ["peanut"], "peanuts"],
  [/\b(?:cashews?|kaju)\b/, ["tree_nut"], "cashew"],
  [/\b(?:almonds?|badam)\b/, ["tree_nut"], "almond"],
  [/\b(?:pistachios?|pista)\b/, ["tree_nut"], "pistachio"],
  [/\b(?:walnuts?|akhrot)\b/, ["tree_nut"], "walnut"],
  [/\b(?:dairy|milk|doodh|malai|lactose)\b/, ["dairy"], "dairy"],
  [/\b(?:gluten|maida|atta|wheat)\b/, ["gluten"], "gluten"],
  [/\b(?:eggs?|anda|ande)\b/, ["egg"], "egg"],
  [/\b(?:soy|soya)\b/, ["soy"], "soy"],
  [/\b(?:sesame|til)\b/, ["sesame"], "sesame"],
  [/\b(?:mustard|sarson|rai)\b/, ["mustard"], "mustard"],
  [/\b(?:fish|machli|machhli|meen)\b/, ["fish"], "fish"],
  [/\b(?:shellfish|prawns?|shrimps?|jhinga|crabs?|lobster)\b/, ["shellfish"], "shellfish"],
];
/** Specific nut words name a word in the menu text as well as an allergen group. */
const SPECIFIC = new Set(["cashew", "almond", "pistachio", "walnut"]);

function indexOfRe(tokens: string[], re: RegExp): number {
  const text = tokens.join(" ");
  const m = re.exec(text);
  if (!m) return -1;
  return text.slice(0, m.index).split(" ").filter(Boolean).length;
}

/** The fact the customer asks about, read from the words that are not the dish name. */
function askedOf(tokens: string[]): Asked | undefined {
  const t = tokens.join(" ");
  const at = (re: RegExp) => indexOfRe(tokens, re);
  const tryRe = (re: RegExp) => (re.test(t) ? at(re) : -1);
  let i: number;
  if ((i = tryRe(/\b(?:what s in it|whats in it|what is in it|what s in this|what is in this|what does it have|what is it made of|what s it made of|ingredients?|isme kya hai|ismein kya hai|is mein kya hai|kya kya hai|what goes in|what comes with it|what comes with this|what comes with that|comes with|what do i get|what s included|whats included|what is included|saath mein kya)\b/)) >= 0)
    return { kind: "ingredient", at: i, whatsIn: true };
  // Round 13: "good for two people?", "for 3 of us?", "teen logon ke liye chalega?" are serves questions too.
  if ((i = tryRe(/\b(?:how much food|how much quantity|how big|portion|enough for|serves?|how many people|kitne log|kitne logon|kitne logo|kaafi hai|kafi hai|quantity|(?:good|ok|okay|fine|right) for \d{1,2}|for \d{1,2} of us|\d{1,2} (?:log|logon|logo|people|jan|bande) ke liye)\b/)) >= 0) {
    const m =
      /\b(?:enough for|for|kaafi hai|kafi hai)\s+(\d{1,2})\b/.exec(t) ??
      /\b(\d{1,2})\s+(?:log|logon|people|ke liye)\b.*\b(?:kaafi|kafi|enough)\b/.exec(t) ??
      /\b(\d{1,2}) (?:log|logon|logo|people|jan|bande) ke liye\b/.exec(t);
    return { kind: "serves", at: i, ...(m ? { enoughFor: Number(m[1]) } : {}) };
  }
  if ((i = tryRe(/\b(?:how long|how fast|how soon|when will|kitni der|kab tak|kab aayega|kab aaega|kab aega|delivery time|lagegi)\b/)) >= 0) return { kind: "eta", at: i };
  if ((i = tryRe(/\b(?:price|cost|costs|kitne ka|kitne ki|kitne mein|daam|how much|kitna|all in)\b/)) >= 0) return { kind: "price", at: i };
  if ((i = tryRe(/\bjain\b/)) >= 0) return { kind: "jain", at: i };
  if ((i = tryRe(/\bvegan\b/)) >= 0) return { kind: "vegan", at: i };
  if ((i = tryRe(/\beggless\b/)) >= 0) return { kind: "diet", at: i, diet: "eggless" };
  if ((i = tryRe(/\b(?:non veg|nonveg|meat|maans)\b/)) >= 0) return { kind: "diet", at: i, diet: "non_veg" };
  if ((i = tryRe(/\b(?:veg|vegetarian|veggie|shakahari)\b/)) >= 0) return { kind: "diet", at: i, diet: "veg" };
  if ((i = tryRe(/\b(?:spicy|spice|spiced|hot|chilli|chili|chillies|teekha|tikha|teekhi|mirchi|masaledar)\b/)) >= 0) return { kind: "spice", at: i };
  for (const [re, allergens, word] of ALLERGEN_ASK) {
    if ((i = tryRe(re)) >= 0) return { kind: "allergen", at: i, allergens, word };
  }
  // An ingredient we keep a word for (garlic, onion, mushroom...), asked with "have" / "contain" / "hai".
  for (const w of INGREDIENT_WORDS) {
    const re = new RegExp(`\\b${w}(?:s|es)?\\b`);
    if ((i = tryRe(re)) >= 0) return { kind: "ingredient", at: i, word: w };
  }
  if ((i = tryRe(/\b(?:good|popular|worth it|tasty|nice|rated|rating|reviews?|accha|achha|acha|badhiya|famous)\b/)) >= 0) return { kind: "rating", at: i };
  if ((i = tryRe(/\b(?:oily|greasy|healthy|fresh|heavy|calories|calorie|sugar|sweet|salty|sour|crispy|crunchy|oil)\b/)) >= 0) return { kind: "unknown", at: i };
  return undefined;
}

// ---------------------------------------------------------------------------
// Which dish (§1.3)
// ---------------------------------------------------------------------------

function cleanName(n: string): string {
  return normalise(n.replace(/\([^)]*\)/g, " ")).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

/** The main dish's normalised name: the key for "shown" and "dismissed" (§2.2). */
export function dishKey(name: string): string {
  return cleanName(name);
}

function liveCards(tools: GuardedTools): OptionCard[] {
  return ((tools.state.lastCards ?? []) as OptionCard[]).filter((c) => tools.state.options.has(c.optionId));
}

interface Span {
  start: number;
  end: number; // exclusive
}

/** Finds `name` (normalised) as whole tokens in `tokens`. */
function findSpan(tokens: string[], name: string): Span | undefined {
  const nw = name.split(" ").filter(Boolean);
  if (!nw.length) return undefined;
  for (let s = 0; s + nw.length <= tokens.length; s++) {
    if (nw.every((w, k) => tokens[s + k] === w)) return { start: s, end: s + nw.length };
  }
  return undefined;
}

type Target =
  | { kind: "dish"; dish: Dish; card?: OptionCard }
  | { kind: "many"; dishes: Dish[]; name: string; openById: Map<string, boolean>; km: Map<string, number> }
  | { kind: "none"; name: string }
  | { kind: "which" };

function dishOnCard(tools: GuardedTools, card: OptionCard, tokens: string[]): Dish | undefined {
  // The dish named on a several-dish card, else the card's main dish.
  let best: { d: Dish; len: number } | undefined;
  for (const cd of card.dishes) {
    const sp = findSpan(tokens, cleanName(cd.name));
    if (sp && (!best || sp.end - sp.start > best.len)) {
      const d = tools.dish(cd.dishId);
      if (d) best = { d, len: sp.end - sp.start };
    }
  }
  if (best) return best.d;
  const id = mainDishId(tools, card);
  return id ? tools.dish(id) : undefined;
}

// ---------------------------------------------------------------------------
// The answer for one dish
// ---------------------------------------------------------------------------

interface One {
  lead: string;
  verdict: DishAnswer["verdict"];
  blocked: boolean;
  /** The G1 sentence, when the dish breaks the customer's diet or allergies. */
  conflict?: string;
  /** Rule D: may add the description's first short sentence. */
  allowD: boolean;
  /** What must match for kitchens to share one answer. */
  key: string;
  /** For actions: the allergens that block it and whether the diet does. */
  hitAllergens: Allergen[];
  dietHit: boolean;
  /** The text is the description itself (A9 exemption). */
  long?: boolean;
  /** Price/ETA: from a quote, never merged across kitchens. */
  quoted?: boolean;
  noOrder?: boolean;
  /** Round 22 safety: the dish lists what the customer asked about; similar dishes without it follow. */
  safetyLabel?: string;
  /** Kitchen-specific detail for the lead ("(the menu mentions cashew)"); left out when kitchens share one answer. */
  note?: string;
}

function joinWords(ws: string[]): string {
  if (ws.length <= 1) return ws[0] ?? "";
  return `${ws.slice(0, -1).join(", ")} and ${ws[ws.length - 1]}`;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Why this dish doesn't fit, or undefined. Uses diet, Jain/vegan flags, profile AND chat allergens (G1). */
function conflictOf(tools: GuardedTools, d: Dish): { allergens: Allergen[]; diet: boolean; jain: boolean; vegan: boolean } | undefined {
  const banned = bannedAllergens(tools.customer, tools.state);
  const allergens = d.allergens.filter((a) => banned.has(a));
  const diet = DIET_RANK[d.diet] > DIET_RANK[effectiveDiet(tools.customer, tools.state)];
  const p = tools.customer.tasteProfile;
  const jain = !!p.jain && !(d.jain === true || d.tags.includes("jain"));
  const vegan = !!p.vegan && !diet && (d.diet !== "veg" || d.allergens.some((a) => a === "dairy" || a === "egg"));
  return allergens.length || diet || jain || vegan ? { allergens, diet, jain, vegan } : undefined;
}

function conflictSentence(d: Dish, c: NonNullable<ReturnType<typeof conflictOf>>, opts: { dietSaid?: boolean; allergensSaid?: Allergen[] } = {}): string {
  const parts: string[] = [];
  const dietWord = d.diet === "non_veg" ? "non-veg" : "an egg dish";
  const left = c.allergens.filter((a) => !opts.allergensSaid?.includes(a));
  if (c.diet && !opts.dietSaid) parts.push(`it's ${dietWord}`);
  if (left.length) parts.push(`it lists ${joinWords(left.map((a) => ALLERGEN_WORD[a]))}`);
  if (c.jain) parts.push("it isn't marked Jain");
  if (c.vegan) parts.push("it isn't vegan by our data");
  const said = opts.allergensSaid?.filter((a) => c.allergens.includes(a)) ?? [];
  if (!parts.length) {
    if (said.length) return `You avoid ${joinWords(said.map((a) => ALLERGEN_WORD[a]))}, so I won't suggest it.`;
    return "Not one I'd suggest for you.";
  }
  if (c.allergens.length && !c.diet && !c.jain && !c.vegan) return `${cap(parts.join(" and "))}, which you avoid.`;
  return `${cap(parts.join(" and "))}, so not one I'd suggest for you.`;
}

/** Rule D: the description's first sentence, word for word, when it is 14 words or fewer. */
function firstSentence(desc: string): string | undefined {
  const m = /^(.+?[.!?])(?:\s|$)/.exec(desc.trim());
  const s = (m ? m[1]! : desc.trim()).trim();
  if (!s || s.split(/\s+/).length > 14) return undefined;
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

interface OneOpts {
  card?: OptionCard;
  people?: number;
  /** Several kitchens share a "serves" answer: the portion text (which differs) is left out. */
  noPortion?: boolean;
  /** Round 22 safety: "it" now points at a different dish than the last answer: name it, so an allergy answer is never misread. */
  nameIt?: boolean;
}

function answerOne(ctx: AnswerContext, d: Dish, asked: Asked, opts: OneOpts = {}): One {
  const { tools } = ctx;
  const c = conflictOf(tools, d);
  const blocked = !!c;
  const base = { blocked, hitAllergens: c?.allergens ?? [], dietHit: !!c?.diet };
  const withConflict = (o: Omit<One, "conflict" | "blocked" | "hitAllergens" | "dietHit">, cOpts?: Parameters<typeof conflictSentence>[2]): One => ({
    ...o,
    ...base,
    ...(c ? { conflict: conflictSentence(d, c, cOpts) } : {}),
  });
  switch (asked.kind) {
    case "spice": {
      const n = d.spiceLevel;
      const w = SPICE_WORD[n]!;
      const lead = n <= 1 ? `No, ${w}: ${n} of 4 on our spice scale.` : n === 2 ? `Medium: 2 of 4 on our spice scale.` : `Yes, ${w}: ${n} of 4 on our spice scale.`;
      return withConflict({ lead, verdict: n <= 1 ? "no" : n === 2 ? "info" : "yes", allowD: true, key: lead });
    }
    case "diet": {
      let lead: string;
      let verdict: DishAnswer["verdict"];
      if (asked.diet === "eggless") {
        const egg = d.allergens.includes("egg") || d.diet === "egg";
        lead = egg ? "No, it lists egg." : "Yes, no egg on the kitchen's allergen list, but the kitchen can't promise there's no trace. Tell me if it's an allergy.";
        verdict = egg ? "no" : "yes";
      } else if (asked.diet === "non_veg") {
        verdict = d.diet === "non_veg" ? "yes" : "no";
        lead = d.diet === "non_veg" ? "Yes, it's non-veg." : d.diet === "egg" ? "No, it's an egg dish." : "No, it's veg.";
      } else {
        verdict = d.diet === "veg" ? "yes" : "no";
        lead = d.diet === "veg" ? "Yes, veg." : d.diet === "egg" ? "No, it's an egg dish." : "No, it's non-veg.";
      }
      return withConflict({ lead, verdict, allowD: true, key: lead }, { dietSaid: d.diet !== "veg" && asked.diet !== "eggless" });
    }
    case "jain": {
      const yes = d.jain === true || d.tags.includes("jain");
      const lead = yes ? "Yes, marked Jain by the kitchen." : "No, it isn't marked Jain.";
      return withConflict({ lead, verdict: yes ? "yes" : "no", allowD: false, key: lead });
    }
    case "vegan": {
      const has = d.allergens.filter((a) => a === "dairy" || a === "egg");
      let lead: string;
      if (d.diet === "non_veg") lead = "No, it's non-veg.";
      else if (d.diet === "egg") lead = "No, it's an egg dish.";
      else if (has.length) lead = `No, it lists ${joinWords(has.map((a) => ALLERGEN_WORD[a]))}.`;
      else lead = "Yes, vegan by our data: veg, with no dairy or egg listed.";
      const yes = lead.startsWith("Yes");
      return withConflict({ lead, verdict: yes ? "yes" : "no", allowD: false, key: lead }, { dietSaid: d.diet !== "veg", allergensSaid: has });
    }
    case "allergen": {
      const asks = asked.allergens ?? [];
      const listed = asks.filter((a) => d.allergens.includes(a));
      const text = `${d.name} ${d.description}`;
      const specific = asked.word && SPECIFIC.has(asked.word) ? asked.word : undefined;
      const named = specific ? mentions(text, specific) : false;
      const banned = bannedAllergens(tools.customer, tools.state);
      // "Nut" means peanuts and tree nuts: say both (conservative).
      const label = asked.word === "nuts" ? "peanuts or tree nuts" : joinWords(asks.map((a) => ALLERGEN_WORD[a])).replace(/ and ([^,]+)$/, " or $1");
      if (asked.safety) {
        if (!asks.length) {
          // "Is it safe for me?" with no allergy known: ask, never guess.
          const lead = "Tell me what you can't eat and I'll check it against the menu.";
          return withConflict({ lead, verdict: "unknown", allowD: false, key: lead, noOrder: true });
        }
        if (listed.length || named) {
          // Which nut the menu text names, when it names one: "It lists tree nuts (the menu mentions cashew)."
          const nutWord = listed.some((a) => a === "tree_nut" || a === "peanut") ? [...SPECIFIC, "peanut"].find((w) => mentions(text, w)) : undefined;
          const lead = listed.length ? `No. It lists ${joinWords(listed.map((a) => ALLERGEN_WORD[a]))}.` : `No. The menu mentions ${specific}.`;
          const o = withConflict({ lead, verdict: "no", allowD: false, key: lead, ...(nutWord ? { note: `(the menu mentions ${nutWord})` } : {}) }, { allergensSaid: asks });
          // The asked allergen is the lead; repeat only what else conflicts (diet, another allergy).
          if (o.conflict?.startsWith("You avoid")) delete o.conflict;
          return { ...o, blocked: true, safetyLabel: label };
        }
        const verb = asks.length === 1 && !PLURAL_ALLERGEN.has(asks[0]!) ? "is" : "are";
        const lead = `No ${label} ${verb} listed for it, but the kitchen can't promise there's no trace. Please check with the restaurant before you order.`;
        return withConflict({ lead, verdict: "unknown", allowD: false, key: lead });
      }
      if (listed.length || named) {
        const lead = named ? `Yes, the menu mentions ${specific}.` : `Yes, it lists ${joinWords(listed.map((a) => ALLERGEN_WORD[a]))}.`;
        return withConflict({ lead, verdict: "yes", allowD: false, key: lead }, { allergensSaid: listed.length ? listed : asks.filter((a) => banned.has(a)) });
      }
      let lead = `No ${label} on the kitchen's allergen list.`;
      // Cross-contact only for allergens in the customer's own profile or said in chat (decision 0008 §5).
      if (asks.some((a) => banned.has(a))) lead += " Kitchens can cross-contact; tell them if severe.";
      return withConflict({ lead, verdict: "no", allowD: false, key: lead });
    }
    case "ingredient": {
      if (asked.whatsIn) {
        const lead = `From the menu: ${d.description.trim()}`;
        return withConflict({ lead, verdict: "info", allowD: false, key: lead, long: true });
      }
      const w = asked.word ?? "that";
      const yes = mentions(`${d.name} ${d.description}`, w);
      const lead = yes ? `Yes, the menu mentions ${w}.` : `The menu doesn't say, so I can't confirm ${w} either way.`;
      return withConflict({ lead, verdict: yes ? "yes" : "unknown", allowD: false, key: lead });
    }
    case "serves": {
      const s = d.serves;
      const portion = d.portion && !opts.noPortion ? `: ${d.portion}` : "";
      let lead: string;
      let verdict: DishAnswer["verdict"] = "info";
      if (asked.enoughFor) {
        if (asked.enoughFor <= s) {
          lead = `Yes, serves ${s}.`;
          verdict = "yes";
        } else {
          // Round 13 (decision 0010 §2.4): "Serves 1, so for 2 take 2." The quantity and any larger dish are actions.
          lead = `No, serves ${s}, so for ${asked.enoughFor} you'd need ${Math.ceil(asked.enoughFor / s)}.`;
          verdict = "no";
        }
      } else lead = `Serves ${s}${portion}.`;
      // Kitchens share a "serves" answer when the number is the same; the portion text then drops.
      const key = asked.enoughFor ? lead : `Serves ${s}.`;
      return withConflict({ lead, verdict, allowD: false, key });
    }
    case "price": {
      // G7: an all-in figure only from a quote; a dish they can't eat gets the menu price only.
      const fromCard = opts.card && opts.card.dishes.some((x) => x.dishId === d.id) ? opts.card : undefined;
      if (!blocked) {
        try {
          let q;
          if (fromCard) q = tools.liveQuote(fromCard.quoteId);
          else {
            tools.allowDish(d);
            q = tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty: 1 }]).id);
          }
          const lead = `${rupees(q.bill.grandTotalPaise)} all in, delivered: ${rupees(q.bill.itemTotalPaise)} plus fees and taxes.`;
          return withConflict({ lead, verdict: "info", allowD: false, key: `${d.id}:${lead}`, quoted: true });
        } catch {
          /* fall through to the menu price */
        }
      }
      const lead = `${rupees(d.pricePaise)} on the menu.`;
      return withConflict({ lead, verdict: "info", allowD: false, key: `${d.id}:${lead}`, quoted: true });
    }
    case "eta": {
      const r = tools.restaurant(d.restaurantId);
      if (r && !openAt(r.openHours, ist(ctx.now).minutes)) {
        const lead = `${r.name} is closed now. Opens at ${r.openHours.open}.`;
        return withConflict({ lead, verdict: "info", allowD: false, key: `${d.id}:${lead}`, quoted: true, noOrder: true });
      }
      if (!blocked) {
        try {
          const fromCard = opts.card && opts.card.dishes.some((x) => x.dishId === d.id) ? opts.card : undefined;
          let q;
          if (fromCard) q = tools.liveQuote(fromCard.quoteId);
          else {
            tools.allowDish(d);
            q = tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty: 1 }]).id);
          }
          const lead = `About ${formatEta(q)} to you.`;
          return withConflict({ lead, verdict: "info", allowD: false, key: `${d.id}:${lead}`, quoted: true });
        } catch {
          /* no quote: say what we can */
        }
      }
      const lead = blocked ? "I won't suggest it." : "I can't get a time for it right now.";
      return withConflict({ lead, verdict: "unknown", allowD: false, key: `${d.id}:${lead}`, quoted: true });
    }
    case "rating": {
      const lead = d.rating !== undefined && d.ratingCount ? `Rated ${d.rating} by ${d.ratingCount.toLocaleString("en-IN")} people.` : "No ratings yet.";
      return withConflict({ lead, verdict: "info", allowD: false, key: `${d.id}:${lead}`, quoted: true });
    }
    default: {
      const lead = `I don't have that for ${d.name}.`;
      return withConflict({ lead, verdict: "unknown", allowD: false, key: lead });
    }
  }
}

function assemble(one: One, d: Dish, merged?: string): string {
  let lead = one.lead;
  if (one.note && !merged) lead = lead.replace(/([.!?])$/, ` ${one.note}$1`);
  const safeNo = merged ? /^(No\. It lists [^.]+|No .+? listed for it)([.,].*)$/.exec(lead) : null;
  if (safeNo) {
    // Safety answers keep "No." first; the shared-kitchens note goes after what is listed.
    lead = `${safeNo[1]} (${merged})${safeNo[2]}`;
  } else if (merged) {
    // "(same at both kitchens near you)" goes inside the first sentence.
    const m = /^(.+?)([.!?])(\s.*)?$/.exec(lead);
    lead = m ? `${m[1]} (${merged})${m[2]}${m[3] ?? ""}` : `${lead} (${merged})`;
  }
  const parts = [lead];
  if (one.conflict) parts.push(one.conflict);
  else if (one.allowD && !merged) {
    const s = firstSentence(d.description);
    if (s && `${lead} ${s}`.length <= MAX_CHARS) parts.push(s);
  }
  return parts.join(" ");
}

function actionsFor(d: Dish, one: One, asked: Asked): ReplyAction[] {
  const details: ReplyAction = { label: "See dish details", open: { dishId: d.id, restaurantId: d.restaurantId } };
  const order: ReplyAction = { label: "Order this", input: { type: "order_dish", dishId: d.id } };
  if (one.blocked) {
    const out: ReplyAction[] = [];
    if (one.dietHit) out.push({ label: "A veg one like it", input: { type: "similar", dishId: d.id, tweak: "veg" } });
    else if (one.hitAllergens.length) out.push({ label: `Something similar without ${ALLERGEN_WORD[one.hitAllergens[0]!]}`, input: { type: "similar", dishId: d.id, tweak: "without_allergen" } });
    else out.push({ label: "Something similar", input: { type: "similar", dishId: d.id } });
    out.push(details);
    return out;
  }
  if (one.noOrder) return [details];
  if (one.verdict === "unknown") return [details, order];
  const second: ReplyAction =
    asked.kind === "spice" && d.spiceLevel >= 2
      ? { label: "Something milder", input: { type: "similar", dishId: d.id, tweak: "milder" as SimilarTweak } }
      : asked.kind === "spice"
        ? { label: "Something spicier", input: { type: "text", text: "something spicier" } }
        : asked.kind === "price"
          ? { label: "Something cheaper", input: { type: "similar", dishId: d.id, tweak: "cheaper" } }
          : details;
  return [order, second];
}

function replyFor(ctx: AnswerContext, d: Dish, asked: Asked, opts: OneOpts = {}, merged?: { n: number }): AgentReply {
  const one = answerOne(ctx, d, asked, opts);
  const mergedWords = merged ? (merged.n === 2 ? "same at both kitchens near you" : `same at all ${merged.n} kitchens near you`) : undefined;
  const text = opts.nameIt ? `${d.name}: ${assemble(one, d, mergedWords)}` : assemble(one, d, mergedWords);
  ctx.tools.state.lastAsked = { dishId: d.id, restaurantId: d.restaurantId };
  const answer: DishAnswer = { kind: asked.kind, dishId: d.id, restaurantId: d.restaurantId, verdict: one.verdict, ...(one.blocked ? { blocked: true } : {}) };
  const enough = asked.kind === "serves" && !one.blocked && asked.enoughFor && asked.enoughFor > d.serves ? forPeopleActions(ctx, d, asked.enoughFor) : undefined;
  if (one.safetyLabel) {
    // Round 22 safety: "No. It lists tree nuts." then dishes like it that list none of it, every card through
    // the guard (the allergy is saved for the chat before this runs, so search and quotes both exclude it).
    const cards = safeAlternatives(ctx, d, 2);
    const details: ReplyAction = { label: "See dish details", open: { dishId: d.id, restaurantId: d.restaurantId } };
    if (!cards.length) return { text: `${text} I can't find a close match without ${one.safetyLabel} near you right now.`, answer, actions: actionsFor(d, one, asked).slice(0, 3) };
    const more = cards.length === 1 ? `Here's 1 similar dish with no ${one.safetyLabel} listed.` : `Here are ${cards.length} similar dishes with no ${one.safetyLabel} listed.`;
    return { text: `${text} ${more}`, answer, options: cards, actions: [details] };
  }
  return { text, answer, actions: (enough ?? actionsFor(d, one, asked)).slice(0, 3) };
}

/** Up to `n` cards like `d` from different kitchens, skipping turned-down dishes; every card passes the guard. */
function safeAlternatives(ctx: PlanContext, d: Dish, n: number): OptionCard[] {
  const { tools } = ctx;
  const st = tools.state;
  const skip = new Set([...(st.dismissed ?? []), dishKey(d.name)]);
  const cards: OptionCard[] = [];
  const kitchens = new Set<string>();
  for (const { h } of similarHits(ctx, d, "without_allergen")) {
    if (cards.length >= n) break;
    if (kitchens.has(h.restaurant.id) || skip.has(dishKey(h.dish.name))) continue;
    const card = cardForHit(ctx, h);
    if (!card) continue;
    kitchens.add(h.restaurant.id);
    skip.add(dishKey(h.dish.name));
    cards.push(card);
  }
  if (cards.length) {
    st.lastOptionIds = cards.map((c) => c.optionId);
    st.cardSource = { kind: "similar", dishId: d.id, tweak: "without_allergen" };
  }
  return cards;
}

/**
 * Round 13 (§2.4): "N of these" with its quoted total, and the same kitchen's bigger version when it
 * has one (serves >= N, shares a name word). Never a ₹ we have not quoted.
 */
function forPeopleActions(ctx: AnswerContext, d: Dish, people: number): ReplyAction[] {
  const { tools } = ctx;
  const out: ReplyAction[] = [];
  const qty = Math.min(20, Math.ceil(people / Math.max(1, d.serves)));
  try {
    tools.allowDish(d);
    const q = tools.quote(tools.buildCart(d.restaurantId, [{ dishId: d.id, qty }]).id);
    out.push({ label: `${qty} of these, ${rupees(q.bill.grandTotalPaise)} all in`, input: { type: "order_dish", dishId: d.id, qty } });
  } catch {
    out.push({ label: `${qty} of these`, input: { type: "order_dish", dishId: d.id, qty } });
  }
  const words = cleanName(d.name).split(" ").filter((w) => w.length > 3);
  const bigger = tools
    .searchMenu({ courses: [d.course, "combo"], limit: 50, text: words[words.length - 1] })
    .filter((h) => h.restaurant.id === d.restaurantId && h.dish.id !== d.id && h.dish.available && h.dish.serves >= people)
    .filter((h) => cleanName(h.dish.name).split(" ").some((w) => words.includes(w)))
    .sort((a, b) => a.dish.serves - b.dish.serves || a.dish.pricePaise - b.dish.pricePaise)[0];
  if (bigger) out.push({ label: `${bigger.dish.name} (serves ${bigger.dish.serves})`, input: { type: "order_dish", dishId: bigger.dish.id, qty: 1 } });
  out.push({ label: "See dish details", open: { dishId: d.id, restaurantId: d.restaurantId } });
  return out;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * The answer to a question about one dish, or undefined when the text is a request (the turn
 * then carries on exactly as before). Reads normalise()d text, BEFORE translatePhrases, so
 * "teekha toh nahi hai?" stays a question and is never turned into the request "mild".
 */
export const COMPLAINT_RE = /\b(?:bakwas|bekaar|bekar|rubbish|nonsense|useless|wtf|what the|kya hai ye|ye kya|yeh kya|what is this|what s this|whats this|are you (?:deaf|stupid|kidding)|seriously|not what i (?:asked|said|wanted)|galat|wrong)\b/;
export const INSIST_RE = /\b(?:i said|i asked for|i wanted|i want|bola tha|bola|kaha tha|maine|mangaya tha|chahiye tha|not what i)\b/;

export function questionReply(ctx: AnswerContext, raw: string, focus?: ChatFocus): AgentReply | undefined {
  const { tools } = ctx;
  const norm = normalise(raw.slice(0, 300));
  if (!norm) return undefined;
  const hasQ = /\?\s*$/.test(norm) || / \? /.test(` ${norm} `);
  const body = norm.replace(/[?,.!;]/g, " ").replace(/\s+/g, " ").trim();
  if (!body || body.split(" ").length > 16) return undefined;
  if (REQUEST_RE.test(body) || COMPARE_RE.test(body)) return undefined;
  // Round 28: "ye kya bakwas hai, chicken bola tha" is a complaint and a correction, not a question about the dish.
  if (COMPLAINT_RE.test(body) && INSIST_RE.test(body)) return undefined;
  const tokens = body.split(" ");

  // 1. A question marker.
  const opener = tokens.some((w, i) => OPENERS.has(w) && (i === 0 || ["and", "but", "so", "aur"].includes(tokens[i - 1]!)));
  // Round 28: "paneer tikka, sesame allergy hai" states an allergy (the "hai" is "I have"), it does not ask.
  const statesAllergy = !hasQ && !HINGLISH_ANY.test(body) && /\b(?:allerg[a-z]*|intoleran[a-z]*)(?: (?:hai|h|he|hain|hoti hai|hota hai))?$/.test(body);
  const hinglish = !statesAllergy && (HINGLISH_ANY.test(body) || HINGLISH_END.test(body));
  // Round 22 safety: "I have a nut allergy, is the butter chicken safe?" is a question about that dish.
  const safety = SAFETY_RE.test(body);
  if (!hasQ && !opener && !hinglish && !safety) return undefined;

  // 2. The dish name, if one is said: on screen first, then the menu (longest exact name wins).
  const cards = liveCards(tools);
  let span: Span | undefined;
  let spanCards: OptionCard[] = [];
  let spanDishName: string | undefined;
  for (const card of cards) {
    for (const cd of card.dishes) {
      const sp = findSpan(tokens, cleanName(cd.name));
      if (!sp) continue;
      const len = sp.end - sp.start;
      const cur = span ? span.end - span.start : 0;
      if (len > cur) {
        span = sp;
        spanCards = [card];
        spanDishName = cleanName(cd.name);
      } else if (len === cur && span && sp.start === span.start) {
        if (!spanCards.includes(card)) spanCards.push(card);
      }
    }
  }
  let menuHits: ReturnType<GuardedTools["lookupDish"]> = [];
  let menuSpan: Span | undefined;
  for (let len = Math.min(6, tokens.length); len >= 1 && !menuHits.length; len--) {
    if (span && len < span.end - span.start) break;
    for (let s = 0; s + len <= tokens.length; s++) {
      const first = tokens[s]!;
      const last = tokens[s + len - 1]!;
      if (STOP.has(first) || STOP.has(last) || /^\d+$/.test(first)) continue;
      const phrase = tokens.slice(s, s + len).join(" ");
      if (len === 1 && phrase.length < 3) continue;
      const hits = tools.lookupDish(phrase, { openNow: false, limit: 50 }).filter((h) => h.match === "exact" && cleanName(h.dish.name) === phrase);
      if (hits.length) {
        menuHits = hits;
        menuSpan = { start: s, end: s + len };
        break;
      }
    }
  }
  if (menuSpan && (!span || menuSpan.end - menuSpan.start > span.end - span.start)) {
    span = menuSpan;
    spanCards = [];
    spanDishName = undefined;
  }

  // 3. The fact asked, from the words that are not the dish name.
  const rest = span ? [...tokens.slice(0, span.start), "_", ...tokens.slice(span.end)] : tokens;
  const deictic = DEICTIC_RE.test(body);
  const prevAsked = tools.state.lastAsked?.dishId;
  // A safety framing alone marks a question only when it points at a dish (named or "it").
  if (!hasQ && !opener && !hinglish && !span && !deictic) return undefined;
  let asked = askedOf(rest);
  // "Is the butter chicken safe for me?": no allergen said, so check the ones we know (profile and chat).
  if (!asked && safety && (span || deictic)) asked = { kind: "allergen", at: 0, allergens: [...bannedAllergens(tools.customer, tools.state)].sort(), word: "yours" };
  if (!asked) return undefined;
  // Word order when "?" is the only marker: "dal makhani spicy?" asks, "spicy dal makhani?" requests.
  if (!opener && !hinglish && !safety && span && asked.at < span.start) return undefined;
  if (asked.kind === "allergen" && safety) asked.safety = true;
  // An allergy said or asked about with a safety framing is saved for the chat, exactly as a request saves
  // it ("no peanuts"): every card and answer after this leaves it out. Only ever grows (never removed here).
  if (asked.kind === "allergen" && asked.word !== "yours" && (safety || ALLERGY_SAID_RE.test(body))) for (const a of asked.allergens ?? []) tools.state.extraAllergens.add(a);
  // Round 28 (fix 6): "pav bhaji mil jayega jain wala?" asks whether a Jain one exists, not whether the plain one is
  // Jain. When a Jain version of that dish is on a menu near you, it is a search for it (the request path shows it).
  if (asked.kind === "jain" && span && !/\bjain\b/.test(tokens.slice(span.start, span.end).join(" "))) {
    const name = tokens.slice(span.start, span.end).join(" ");
    const plain = tools.lookupDish(name, { openNow: false, limit: 30 }).filter((h) => cleanName(h.dish.name) === name);
    const jainOnes = tools.lookupDish(`jain ${name}`, { openNow: false, limit: 30 }).filter((h) => h.dish.jain && cleanName(h.dish.name).includes(name));
    if (jainOnes.length && !plain.some((h) => h.dish.jain) && !cards.some((c) => c.dishes.some((cd) => cleanName(cd.name).includes(name) && /\bjain\b/i.test(cd.name)))) return undefined;
  }
  const people = Math.max(1, (tools.state.lastRequest as ParsedRequest | undefined)?.people ?? 1);
  const target = resolve();
  if (!target) return undefined;
  if (target.kind === "which") {
    const acts: ReplyAction[] = cards.slice(0, 3).map((c) => {
      const d = dishOnCard(tools, c, []);
      return { label: d?.name ?? c.headline, input: { type: "text" as const, text: raw, focus: { optionId: c.optionId } } };
    });
    return { text: "Which dish do you mean?", ...(acts.length ? { actions: acts } : {}) };
  }
  if (target.kind === "none") {
    return {
      text: `I can't find ${target.name} on menus near you right now.`,
      actions: [{ label: "Show me something like it", input: { type: "text", text: target.name } }],
    };
  }
  if (target.kind === "dish") {
    // Round 22 safety: after "No. It lists tree nuts. Here are 2 similar dishes", "does it contain nuts?" points at a
    // new card. An allergen or diet answer about a different dish than the last one names that dish first.
    const SAFETY_KINDS = new Set<Kind>(["allergen", "diet", "jain", "vegan", "ingredient"]);
    const nameIt = !span && !!prevAsked && prevAsked !== target.dish.id && SAFETY_KINDS.has(asked.kind);
    return replyFor(ctx, target.dish, asked, { card: target.card, people, nameIt });
  }

  // Several kitchens: one answer when they agree, else "which kitchen?" (§1.3 rule 5).
  const kmOf = target.km;
  const order = [...target.dishes].sort((a, b) => {
    const oa = target.openById.get(a.id) ? 0 : 1;
    const ob = target.openById.get(b.id) ? 0 : 1;
    return oa - ob || eta(a) - eta(b);
  });
  function eta(d: Dish): number {
    return (tools.restaurant(d.restaurantId)?.prepTimeMinutes ?? 20) + 4 * (kmOf.get(d.id) ?? 5);
  }
  if (order.length === 1) return replyFor(ctx, order[0]!, asked, { people });
  const ones = order.map((d) => answerOne(ctx, d, asked, { people }));
  const same = ones.every((o) => !o.quoted && o.key === ones[0]!.key && (o.conflict ?? "") === (ones[0]!.conflict ?? "") && o.verdict === ones[0]!.verdict);
  if (same) {
    const d = order[0]!;
    // Shared "serves" answers keep only the number when portions differ by kitchen.
    const noPortion = asked.kind === "serves" && ones.some((o) => o.lead !== ones[0]!.lead);
    return replyFor(ctx, d, asked, { people, noPortion }, { n: order.length });
  }
  if (asked.safety) {
    // Round 22 safety: kitchens disagree on an allergen. Say which list it; never a "yes" for any of them.
    const listing = order.filter((_, k) => ones[k]!.safetyLabel);
    if (listing.length) {
      const names = [...new Set(listing.map((d) => tools.restaurantName(d.restaurantId)))];
      const lab = ones.find((o) => o.safetyLabel)!.safetyLabel!;
      const clear = order.filter((_, k) => !ones[k]!.safetyLabel && !ones[k]!.blocked);
      const acts: ReplyAction[] = clear.slice(0, 2).map((d) => ({ label: tools.restaurantName(d.restaurantId), input: { type: "text", text: raw, focus: { dishId: d.id } } }));
      acts.push({ label: `Something similar without ${lab}`, input: { type: "similar", dishId: listing[0]!.id, tweak: "without_allergen" } });
      ctx.tools.state.lastAsked = { dishId: listing[0]!.id, restaurantId: listing[0]!.restaurantId };
      return {
        text: `It depends on the kitchen: ${joinWords(names.slice(0, 3))}${names.length > 3 ? " and others" : ""} list${names.length === 1 ? "s" : ""} ${lab} in ${order[0]!.name}. Which kitchen do you mean?`,
        answer: { kind: asked.kind, dishId: listing[0]!.id, restaurantId: listing[0]!.restaurantId, verdict: "no", blocked: true },
        actions: acts.slice(0, 3),
      };
    }
  }
  const shown = order.length > 3 ? order.slice(0, 2) : order;
  const acts: ReplyAction[] = shown.map((d) => ({ label: tools.restaurantName(d.restaurantId), input: { type: "text", text: raw, focus: { dishId: d.id } } }));
  if (order.length > 3) acts.push({ label: "Any of them", input: { type: "text", text: raw, focus: { dishId: order[0]!.id } } });
  return { text: `Which kitchen? ${order[0]!.name} differs.`, actions: acts };

  function resolve(): Target | undefined {
    // 1. Focus (the trust sheet). Unknown ids are ignored, never an error.
    if (focus?.optionId && tools.state.options.has(focus.optionId)) {
      const card = cards.find((c) => c.optionId === focus.optionId);
      if (card && (deictic || !span || spanCards.includes(card))) {
        const d = dishOnCard(tools, card, tokens);
        if (d) return { kind: "dish", dish: d, card };
      }
    }
    if (focus?.dishId) {
      const d = tools.dish(focus.dishId);
      if (d && (deictic || !span || (spanDishName ?? "") === cleanName(d.name) || (menuSpan && cleanName(d.name) === tokens.slice(menuSpan.start, menuSpan.end).join(" ")))) {
        const card = cards.find((c) => c.dishes.some((x) => x.dishId === d.id));
        return { kind: "dish", dish: d, card };
      }
    }
    // 2. Ordinal: "the first one", "doosra".
    if (!span) {
      for (const [re, n] of ORDINALS) {
        if (!re.test(body)) continue;
        const id = pageIds(tools.state)[n - 1];
        const card = cards.find((c) => c.optionId === id);
        if (card) {
          const d = dishOnCard(tools, card, tokens);
          if (d) return { kind: "dish", dish: d, card };
        }
      }
    }
    // 3. On screen by name: one clear card.
    if (span && spanCards.length === 1 && span !== menuSpan) {
      const card = spanCards[0]!;
      const d = dishOnCard(tools, card, tokens);
      if (d) return { kind: "dish", dish: d, card };
    }
    // 4. Follow-up: "and is it Jain?" about the last answer's dish.
    if (!span && tools.state.lastAsked) {
      const d = tools.dish(tools.state.lastAsked.dishId);
      if (d) return { kind: "dish", dish: d, card: cards.find((c) => c.dishes.some((x) => x.dishId === d.id)) };
    }
    // 5. The menu: every kitchen with this exact name.
    if (span && span === menuSpan && menuHits.length) {
      const openById = new Map(menuHits.map((h) => [h.dish.id, h.openNow] as const));
      const km = new Map(menuHits.map((h) => [h.dish.id, h.distanceKm] as const));
      return { kind: "many", dishes: menuHits.map((h) => h.dish), name: tokens.slice(span.start, span.end).join(" "), openById, km };
    }
    if (span && spanCards.length > 1) {
      // Several cards with the same name and nothing on the menu: answer across the cards shown.
      const dishes = spanCards.map((c) => dishOnCard(tools, c, tokens)).filter((d): d is Dish => !!d);
      return { kind: "many", dishes, name: spanDishName ?? "", openById: new Map(dishes.map((d) => [d.id, true] as const)), km: new Map() };
    }
    // 6. A deictic with nothing to point at, or one card on screen.
    if (deictic) {
      if (cards.length === 1) {
        const d = dishOnCard(tools, cards[0]!, tokens);
        if (d) return { kind: "dish", dish: d, card: cards[0] };
      }
      return { kind: "which" };
    }
    // A dish-like phrase we can't find (only with a real opener, so requests never land here).
    if (opener || hinglish) {
      const core = rest.filter((w) => w !== "_" && !STOP.has(w) && !/^\d+$/.test(w) && !FACT_WORDS.has(w) && !GENERIC.has(w));
      if (core.length >= 1 && core.length <= 4 && core.every((w) => /^[a-z]{3,}$/.test(w))) {
        const close = tools.lookupDish(core.join(" "), { openNow: false, limit: 50 });
        if (close.length) {
          const top = cleanName(close[0]!.dish.name);
          const same = close.filter((h) => cleanName(h.dish.name) === top);
          return { kind: "many", dishes: same.map((h) => h.dish), name: top, openById: new Map(same.map((h) => [h.dish.id, h.openNow] as const)), km: new Map(same.map((h) => [h.dish.id, h.distanceKm] as const)) };
        }
        return { kind: "none", name: core.join(" ") };
      }
    }
    return undefined;
  }
}

const FACT_WORDS = new Set(
  "spicy spice spiced hot chilli chili teekha tikha mirchi masaledar veg vegetarian non nonveg meat vegan jain eggless egg eggs anda nuts nut peanut peanuts cashew kaju almond badam dairy milk doodh malai gluten maida atta wheat soy soya sesame til mustard sarson fish machli shellfish prawn prawns jhinga price cost costs daam portion quantity good popular tasty nice rated rating oily greasy healthy fresh heavy sweet salty long fast soon delivery time"
    .split(" "),
);
const GENERIC = new Set(
  "food dish dishes meal dinner lunch breakfast snack snacks khana place restaurant restaurants kitchen near nearby here today tonight now menu order delivery open closed available".split(" "),
);

// ---------------------------------------------------------------------------
// "Order this" and "A veg one like it" (§1.5)
// ---------------------------------------------------------------------------

/** "order it" / "ye mangao" right after an answer. */
export const ORDER_IT_RE = /^(?:ok(?:ay)? )?(?:order (?:it|this|that|this one|that one)|(?:ye|yeh|isko|ise|wo|woh) (?:mangao|mangwa do|order karo|order kar do|le lo)|mangao|i ll take it|ill take it|take it|i ll have it|lets order it|let s order it)(?: please| pls)?$/;

export function isOrderIt(raw: string): boolean {
  return ORDER_IT_RE.test(normalise(raw).replace(/[?,.!;]/g, " ").replace(/\s+/g, " ").trim());
}

/** Default quantity for order_dish: enough for the people in the last request, else 1. */
export function defaultQty(tools: GuardedTools, d: Dish): number {
  const people = (tools.state.lastRequest as ParsedRequest | undefined)?.people ?? 1;
  return Math.min(20, Math.max(1, Math.ceil(people / Math.max(1, d.serves))));
}

/** Ranked look-alikes for a dish: same course, same cuisine first, every usual check (searchMenu). */
export function similarHits(ctx: PlanContext, d: Dish, tweak?: SimilarTweak | string) {
  const { tools } = ctx;
  const ref = tools.restaurant(d.restaurantId);
  const cuisines = new Set((ref?.cuisines ?? []).map((x) => x.toLowerCase()));
  const q = {
    courses: [d.course],
    limit: 50,
    ...(tweak === "veg" ? { diet: "veg" as const } : {}),
    ...(tweak === "milder" ? { maxSpice: Math.max(0, d.spiceLevel - 1) as Dish["spiceLevel"] } : {}),
    ...(tweak === "cheaper" ? { maxPricePaise: d.pricePaise - 100 } : {}),
  };
  const seen = new Map<string, ReturnType<GuardedTools["searchMenu"]>[number]>();
  for (const h of tools.searchMenu(q)) seen.set(h.dish.id, h);
  for (const c of cuisines) for (const h of tools.searchMenu({ ...q, cuisines: [c] })) seen.set(h.dish.id, h);
  const nameWords = new Set(cleanName(d.name).split(" ").filter((w) => w.length > 2));
  const own = cleanName(d.name);
  const scored = [...seen.values()]
    .filter((h) => h.dish.available && cleanName(h.dish.name) !== own)
    .filter((h) => (tweak === "lighter" ? isLight(h.dish) : true))
    .map((h) => {
      const sameCuisine = h.restaurant.cuisines.some((x) => cuisines.has(x.toLowerCase())) ? 10 : 0;
      const tags = h.dish.tags.filter((t) => d.tags.includes(t)).length * 2;
      const words = cleanName(h.dish.name).split(" ").filter((w) => nameWords.has(w)).length * 3;
      return { h, score: sameCuisine + tags + words - 0.3 * h.distanceKm };
    });
  scored.sort((a, b) => b.score - a.score || a.h.dish.id.localeCompare(b.h.dish.id));
  return scored;
}

/** One card for one dish hit (qty for the people asked), or undefined when a check fails. */
export function cardForHit(ctx: PlanContext, h: ReturnType<GuardedTools["searchMenu"]>[number]): OptionCard | undefined {
  const { tools } = ctx;
  try {
    const qty = defaultQty(tools, h.dish);
    const q = tools.quote(tools.buildCart(h.restaurant.id, [{ dishId: h.dish.id, qty }]).id);
    const last = tools.state.lastRequest as ParsedRequest | undefined;
    if (last?.budgetPaise && spendPaise(tools.state, q.bill) > last.budgetPaise) return undefined;
    const card = tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, last?.people ?? 1), "");
    annotateWhy(tools, [card], { budgetPaise: last?.budgetPaise, spice: last?.spice, people: last?.people ?? 1 });
    return card;
  } catch {
    return undefined;
  }
}

export function similarReply(ctx: PlanContext, dishId: string, tweak?: SimilarTweak): AgentReply {
  const { tools } = ctx;
  const d = tools.dish(dishId);
  if (!d) return { text: "That dish isn't on the menu any more. Tell me what you'd like instead." };
  const st = tools.state;
  const skip = new Set([...(st.dismissed ?? [])]);
  const cards: OptionCard[] = [];
  const kitchens = new Set<string>();
  for (const { h } of similarHits(ctx, d, tweak)) {
    if (cards.length >= 2) break;
    if (kitchens.has(h.restaurant.id) || skip.has(dishKey(h.dish.name))) continue;
    const card = cardForHit(ctx, h);
    if (!card) continue;
    kitchens.add(h.restaurant.id);
    skip.add(dishKey(h.dish.name));
    cards.push(card);
  }
  if (!cards.length) return { text: `Nothing like ${d.name} fits you near here right now. Tell me what you'd like instead.`, suggestions: ["Something light", "Something else"] };
  st.lastOptionIds = cards.map((c) => c.optionId);
  st.cardSource = { kind: "similar", dishId: d.id, ...(tweak ? { tweak } : {}) };
  const what = tweak === "veg" ? "Veg ones" : tweak === "without_allergen" ? "Ones without it" : tweak === "milder" ? "Milder ones" : tweak === "cheaper" ? "Cheaper ones" : "Ones";
  return { text: `${cards.length === 1 ? what.replace(/ones/i, "one").replace("Ones", "One") : what} like ${d.name}, checked for you.`, options: cards };
}
