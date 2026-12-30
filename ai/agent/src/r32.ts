// Round 32 (Sahil's brief, decision 0029). Owner: Steve. In code, ₹0, every mode. Two hooks, called from index.ts:
//   pre32   before pre31: the stages Sahil asked for.
//           Exploring: no dish or cuisine named, so two or three kinds of food and no dishes ("Lunch, nice. A wrap,
//             a thali or a rice bowl?"); "what else?" there gives other kinds.
//           Describing: "tell me about it / the X" says what the menu says (description, heat, serves) and never
//             starts an order.
//           Shown-dishes memory: "what else can I try?" brings dishes not shown yet in this chat, or says none are left.
//           Thinking: "let me think" waits and orders nothing, even with a bill open (live bug 2).
//           "Teekha hai kya?" / "is it spicy?" answers about the dish on screen (live bug 1).
//   post32  last: the dishes shown are remembered; "₹7 over your ₹200" is said once per dish; the lead line of a
//           single suggestion and the "didn't catch" lines take the rotating wordings (r32words.ts).
import type { AgentReply, ConfirmationCard, Dish, OptionCard } from "@newworld/orders/types";
import { bannedAllergens, type ConversationState } from "./guard.ts";
import { SPICE_WORD, questionReply } from "./answer.ts";
import { ratingOf } from "./ask.ts";
import { words20 } from "./ask20.ts";
import { spokenOf } from "./common23.ts";
import { mainOf, namesDish } from "./convo.ts";
import { isNotNow, isThinking, langOf, pickCard31, s31, type Pre31 } from "./r31talk.ts";
import { parseRequest, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { s24 } from "./state.ts";
import { word } from "./r32words.ts";
import { reconfirm } from "./r31money.ts";
import { checkCard } from "./wishgate.ts";
import type { Wishes } from "./wishes.ts";
import { clean20, exploreShut, freshAsk, noteShown33, pre33, s33, screenCards } from "./r33.ts";
export { clean20 };

// ---------------------------------------------------------------------------
// State (plain JSON, saved with the conversation)
// ---------------------------------------------------------------------------

interface S32 {
  /** Kinds of food offered while exploring: the meal, the kinds said so far (labels), and the turn. */
  explore?: { meal: string; offered: string[]; turn: number };
  /** Dish ids shown on cards in this chat (oldest first, capped). */
  shown?: string[];
  /** Dish names shown (the same dish from another kitchen is not a new option when a new one exists). */
  shownNames?: string[];
  /** Dishes whose "₹N over your ₹M" was already said (dish ids joined). */
  overSaid?: string[];
  /** This turn describes the dish found for a name (the normal search finds it; post32 says the description). */
  describeTurn?: number;
}

export function s32(state: ConversationState): S32 {
  const s = state as ConversationState & { s32?: S32 };
  s.s32 ??= {};
  return s.s32;
}

const turnOf = (state: ConversationState) => s24(state).turn ?? 0;
const hiOf = (state: ConversationState) => s31(state).lang === "hi";
const shortName = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, "");
const cap = (x: string) => (x ? `${x[0]!.toUpperCase()}${x.slice(1)}` : x);
const rs = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;

function say(text: string, extra: Partial<AgentReply> = {}): AgentReply {
  return { text, spoken: spokenOf(text), ...extra };
}

// ---------------------------------------------------------------------------
// Reading the words (pure)
// ---------------------------------------------------------------------------

/** "is it spicy?", "teekha hai kya?", "how spicy is the X": a question about heat, not a change. */
export function spiceQuestion(raw: string): boolean {
  const t = words20(raw);
  if (!/\b(?:spicy|spice|spiciness|teekha|tikha|teekhi|tikhi|mirchi|hot)\b/.test(t)) return false;
  // A change or a new search: "make it spicy", "something spicy", "less spicy", "kam teekha", "spicier".
  if (/\b(?:make|want|need|give|get|show|something|anything|kuch|more|less|extra|kam|zyada|jyada|thoda|without|no|not too|spicier|milder|order|chahiye|dikhao|banao|food|dish|options?)\b/.test(t)) {
    // "is it too spicy?", "zyada teekha hai kya?" stay questions.
    if (!/^(?:is|are|how|kitna|kitni|kya)\b|\b(?:hai kya|hain kya|kya hai|kitna|is it|isn t it|too)\b/.test(t)) return false;
    if (/\b(?:make|want|need|give|get|show|order|chahiye|dikhao|banao)\b/.test(t)) return false;
  }
  return /\?/.test(raw) || /^(?:is|are|how|does|kitna|kitni|kya|very)\b/.test(t) || /\b(?:hai kya|hain kya|kya hai|hai na|is it|isn t it|na)$/.test(t) || /^(?:teekha|tikha|spicy|hot)\s+(?:hai|h)\b/.test(t);
}

/** Nothing but the heat question: no dish, kitchen or position named ("is the first one spicy?" is the answer path's). */
export function bareSpice(raw: string): boolean {
  const rest = words20(raw).replace(/\b(?:is|it|its|it s|this|that|this one|that one|the|dish|food|how|very|too|bahut|zyada|jyada|kitna|kitni|kya|hai|h|hain|toh|to|na|nahi|nahin|ye|yeh|wo|woh|isme|ismein|spicy|spice|spiciness|teekha|tikha|teekhi|tikhi|mirchi|hot|really|actually|ok|okay|so|and|accha|achha|hmm|bhai|yaar|ji|isn t|isnt|does|taste|tastes|zyada|thoda|sa|si)\b/g, " ").replace(/\s+/g, " ").trim();
  return !rest;
}

/** "tell me about it", "tell me more about the paneer biryani", "describe it", "iske baare mein batao": the target. */
export function describeAsk(raw: string): { it: true } | { name: string } | { pos: number } | undefined {
  const t = clean20(raw).replace(/\b(?:please|pls|plz|zara|thoda)\b/g, " ").replace(/\s+/g, " ").trim();
  // "tell me about the first one", "pehle wale ke baare mein batao", "what is the second one like": a dish on screen by place.
  const POS = "(?:the )?(first|second|third|last|1st|2nd|3rd|pehla|pehle|pehli|doosra|doosre|dusra|dusre|doosri|dusri|teesra|teesre|tisra) ?(?:one|dish|wala|wale|wali|vala)?";
  const pm = new RegExp(`^(?:ok |okay |and )?(?:tell me (?:more )?about ${POS}|describe ${POS}|what (?:is|s) ${POS}(?: like)?|${POS} (?:ke|ki) (?:baare|bare) (?:mein|me) (?:batao|bataiye|bata do)|${POS} kaisa hai|(?:batao|bataiye) ${POS} (?:ke|ki) (?:baare|bare) (?:mein|me))$`).exec(t);
  if (pm) {
    const w = pm.slice(1).find(Boolean)!;
    const pos = /^(?:first|1st|pehla|pehle|pehli)$/.test(w) ? 1 : /^(?:second|2nd|doosra|doosre|dusra|dusre|doosri|dusri)$/.test(w) ? 2 : /^(?:third|3rd|teesra|teesre|tisra)$/.test(w) ? 3 : -1;
    return { pos };
  }
  if (/^(?:(?:ok|okay|so|and|hmm|accha|achha)\s+)?(?:tell me (?:a bit )?more|tell me more about (?:it|this|that|this one|that one)|tell me about (?:it|this|that|this one|that one)|describe (?:it|this|that|this one|that one)|what s it like|what is it like|what is (?:it|this|that)|what s (?:this|that)|(?:iske|uske|is ke|us ke) (?:baare|bare) (?:mein|me) (?:batao|bataiye|bata do)|(?:yeh|ye|woh|wo) kya hai|batao (?:iske|uske) (?:baare|bare) (?:mein|me))$/.test(t)) return { it: true };
  const m = /^(?:(?:ok|okay|so|and|hmm|accha|achha)\s+)?(?:tell me (?:more )?about|describe|what s the|what is the)\s+(?:the\s+)?(.{3,60}?)(?:\s+like)?$/.exec(t);
  if (m && !/^(?:price|cost|total|bill|time|eta|rating|delivery|menu|restaurant|offer|deal)s?\b/.test(m[1]!) && (m[0].startsWith("tell") || m[0].startsWith("describe") || / like$/.test(t))) return { name: m[1]!.trim() };
  const h = /^(.{3,60}?)\s+(?:ke|ki) (?:baare|bare) (?:mein|me) (?:batao|bataiye|bata do)$/.exec(t);
  if (h && !/^(?:is|us|iske|uske)$/.test(h[1]!)) return { name: h[1]!.trim() };
  return undefined;
}

/** "what else can I try?", "show me other options", "aur kya hai": new options, not a no to the dish on screen. */
export function whatElse(raw: string): boolean {
  const t = clean20(raw).replace(/\b(?:please|pls|then|yaar|bhai|ji)\b/g, " ").replace(/\s+/g, " ").trim();
  if (/^(?:ok |okay |and )?(?:any|some|koi|kuch)? ?(?:other|another|aur|different|alag|dusra|doosra) (?:options?|ideas?|choices?|types?|kind)(?: (?:hai|hain|do|dikhao|batao|please))?$/.test(t)) return true;
  if (/^(?:ok |okay |and )?(?:aur|or) kya (?:options?|option hai|options hain|choice hai)(?: hai| hain)?$/.test(t)) return true;
  if (/^(?:ok |okay |and )?(?:any other option|koi aur option|aur koi option|kuch aur option|what other options? (?:is|are) there|what else (?:is|do you have|have you got) (?:there|available))$/.test(t)) return true;
  return /^(?:(?:ok|okay|so|and|hmm|accha|achha)\s+)?(?:what else(?: (?:can|could|should) i (?:try|have|get|eat|order)| is there| do you have| have you got| you got| is good| can you suggest| would you suggest)?|what other options(?: do i have| are there)?|what are (?:the |my |your )?other options|what are (?:the |my )?options|something more|anything more|any more|any other (?:options|ideas|dishes)|other options|show (?:me )?(?:other|different) (?:options|ones|dishes)|show (?:me )?others|what are my other options|(?:aur|or) kya (?:hai|milega|try karu|try karun|le sakte hain|options hain)|aur kya kya hai|aur options)$/.test(t);
}

/** The dish in a person's words, from the menu only: what it is, its heat, who it serves. */
export function describe32(ctx: PlanContext, d: Dish, room = 2): string {
  // Part 4 (José's recipe, decision 20): the menu's own description (up to two sentences, never "It's" in front, no
  // new facts), then one deciding fact, and an allergen heads-up once per dish per chat. At most `room` sentences.
  const state = ctx.tools.state;
  const hi = hiOf(state);
  const v = state as { d34?: Record<string, number>; a34?: string[] };
  v.d34 ??= {};
  const seen = (v.d34[d.id] = (v.d34[d.id] ?? 0) + 1);
  const desc = (d.description ?? "").split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x.length >= 8).slice(0, 2).map((x) => (/[.!?]$/.test(x) ? x : `${x}.`));
  // The deciding fact: a portion (a count, a weight, serves more than one), else the heat of a main, else a rating.
  const portion = /\((\d+\s*(?:pcs|pc|pieces?|g|gm|kg|ml|inch)[^)]*)\)/i.exec(d.name)?.[1]?.replace(/\bpcs?\b/i, "pieces");
  const serves = d.serves && d.serves > 1 ? d.serves : 0;
  const sweetOrDrink = d.course === "dessert" || d.course === "drink";
  const rated = d.rating !== undefined && (d.ratingCount ?? 0) >= 50;
  const facts: Array<{ en: string; hi: string }> = [];
  if (portion || serves) facts.push({ en: portion ? `Comes as ${portion}${serves ? `, serves ${serves}` : ""}` : `Serves ${serves}`, hi: portion ? `${portion} aate hain${serves ? `, ${serves} log kha sakte hain` : ""}` : `${serves} log kha sakte hain` });
  if (!sweetOrDrink) facts.push({ en: `It's ${["not spicy", "mild", "medium spicy", "spicy", "very spicy"][d.spiceLevel] ?? "medium spicy"}`, hi: `Yeh ${["bilkul teekha nahi", "halka sa teekha", "medium teekha", "kaafi teekha", "bahut teekha"][d.spiceLevel] ?? "medium teekha"} hai` });
  if (rated) facts.push({ en: `Rated ${d.rating} by ${(d.ratingCount ?? 0).toLocaleString("en-IN")} people`, hi: `${(d.ratingCount ?? 0).toLocaleString("en-IN")} logon ne ${d.rating} rating di` });
  // A repeat ask uses a different template (the next fact).
  const fact = facts.length ? facts[(seen - 1) % facts.length]! : undefined;
  // Allergens: once per dish per chat, when the customer has one of them or it is nuts, peanut, shellfish or egg.
  const mine = bannedAllergens(ctx.tools.customer, state);
  const WORD: Record<string, string> = { tree_nut: "nuts", peanut: "peanuts", shellfish: "shellfish", egg: "egg", dairy: "dairy", gluten: "gluten", soy: "soy", sesame: "sesame", fish: "fish", mustard: "mustard" };
  const told = (v.a34 ??= []).includes(d.id);
  const warn = told ? [] : (d.allergens ?? []).filter((a) => mine.has(a) || ["tree_nut", "peanut", "shellfish", "egg"].includes(a)).map((a) => WORD[a] ?? a);
  if (warn.length) v.a34 = [...v.a34, d.id];
  const andList = (xs: string[], and: string) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} ${and} ${xs.at(-1)}` : xs[0] ?? "");
  const factSent = fact ? (hi ? fact.hi : fact.en) : "";
  const warnSent = warn.length ? (hi ? `dhyan dein, isme ${andList(warn, "aur")} hai` : `heads up, it has ${andList(warn, "and")}`) : "";
  const tail = factSent && warnSent ? `${factSent}; ${warnSent}.` : factSent ? `${factSent}.` : warnSent ? `${warnSent.charAt(0).toUpperCase()}${warnSent.slice(1)}.` : "";
  // The second ask leads differently ("From the menu: …").
  let lead = desc.slice();
  if (seen > 1 && lead.length && !hi) lead[0] = `From the menu: ${lead[0]!.charAt(0).toLowerCase()}${lead[0]!.slice(1)}`;
  // Hinglish: the menu's own words are quoted as the menu's, one sentence (never translated into new facts).
  if (hi && lead.length) lead = [`${seen > 1 ? "Menu ke hisaab se" : "Menu mein likha hai"}: ${lead[0]!.charAt(0).toLowerCase()}${lead[0]!.slice(1)}`];
  const out = [...lead, ...(tail ? [tail] : [])];
  while (out.length > room && lead.length > 1) { lead = lead.slice(0, 1); out.splice(1, 1); }
  if (out.length > room && out.length >= 2) out.splice(0, 2, `${out[0]!.replace(/[.]$/, "")}. ${out[1]}`.replace(/\. (?=[A-Za-z])/, "; ").replace(/; ([A-Z])/, (_m, c: string) => `; ${c.toLowerCase()}`));
  return out.join(" ") || (hi ? "Menu mein iske baare mein zyada nahi likha." : "The menu doesn't say much more about it.");
}

// ---------------------------------------------------------------------------
// Kinds of food, by meal (only kinds with dishes open near the customer are said)
// ---------------------------------------------------------------------------

interface Kind {
  /** Said in a list: "a wrap". */
  en: string;
  /** Said in Hinglish: "wrap". */
  hi: string;
  chip: string;
  /** The search when chosen. */
  search: string;
  /** A dish of this kind, by name. */
  re: RegExp;
}

const K = (en: string, hi: string, chip: string, search: string, re: RegExp): Kind => ({ en, hi, chip, search, re });
const WRAP = K("a wrap", "wrap", "Wrap", "wrap", /\bwrap\b|\bkathi roll|\bfrankie/i);
const THALI = K("a thali", "thali", "Thali", "thali", /\bthali\b/i);
const RICE_BOWL = K("a rice bowl", "rice bowl", "Rice bowl", "rice bowl", /\brice bowl\b/i);
const BIRYANI = K("a biryani", "biryani", "Biryani", "biryani", /\bbiryani\b/i);
const CURRY = K("a curry with roti", "curry roti", "Curry", "curry", /\bcurry\b|\bmasala\b|\bkorma\b|\bdal\b/i);
const KHICHDI = K("khichdi", "khichdi", "Khichdi", "khichdi", /\bkhichdi\b/i);
const SALAD = K("a salad", "salad", "Salad", "salad", /\bsalad\b/i);
const NOODLES = K("noodles", "noodles", "Noodles", "noodles", /\bnoodles?\b|\bhakka\b|\bchowmein\b/i);
const BURGER = K("a burger", "burger", "Burger", "burger", /\bburger\b/i);
const PIZZA = K("a pizza", "pizza", "Pizza", "pizza", /\bpizza\b/i);
const SANDWICH = K("a sandwich", "sandwich", "Sandwich", "sandwich", /\bsandwich\b/i);
const CHAAT = K("some chaat", "chaat", "Chaat", "chaat", /\bchaat\b|\bpani puri\b|\bbhel\b|\bpapdi\b/i);
const DOSA = K("a dosa", "dosa", "Dosa", "dosa", /\bdosa\b/i);
const PARATHA = K("a paratha", "paratha", "Paratha", "paratha", /\bparatha\b/i);
const IDLI = K("idli", "idli", "Idli", "idli", /\bidli\b/i);
const POHA = K("poha", "poha", "Poha", "poha", /\bpoha\b|\bupma\b/i);

const BY_MEAL: Record<string, Kind[]> = {
  breakfast: [DOSA, PARATHA, POHA, IDLI, SANDWICH],
  lunch: [WRAP, THALI, RICE_BOWL, BIRYANI, CURRY, KHICHDI, SALAD, NOODLES],
  snack: [SANDWICH, CHAAT, WRAP, BURGER, PIZZA, NOODLES],
  dinner: [BIRYANI, CURRY, THALI, NOODLES, PIZZA, KHICHDI, WRAP],
  late: [BIRYANI, BURGER, PIZZA, NOODLES, WRAP],
};

function mealNow(now: Date): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(now)) % 24;
  return h >= 5 && h < 11 ? "breakfast" : h >= 11 && h < 16 ? "lunch" : h >= 16 && h < 19 ? "snack" : h >= 19 && h < 23 ? "dinner" : "late";
}

/**
 * Round 36 (Sahil, fix 4): how much this kind is ordered near the customer right now, from the menu data: the orders
 * this week of its open dishes this customer may eat. 0 when none is open. The meal's kinds are asked in this order.
 */
function kindWeight(ctx: PlanContext, k: Kind): number {
  const veg = ctx.tools.customer.tasteProfile.diet === "veg" || s24(ctx.tools.state).ask?.diet === "veg" || ctx.tools.state.dietOverride === "veg";
  let hits: Array<{ dish: Dish & { ordersThisWeek?: number }; openNow?: boolean }> = [];
  try {
    hits = ctx.tools.lookupDish(k.search, { openNow: true, limit: 30 }) as never;
  } catch {
    return 0;
  }
  let n = 0;
  for (const h of hits) if (h.openNow !== false && h.dish.available !== false && k.re.test(h.dish.name) && (!veg || h.dish.diet === "veg")) n += 1 + (h.dish.ordersThisWeek ?? 0);
  return n;
}

const list3 = (xs: string[], or: string) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} ${or} ${xs.at(-1)}`);

/** The exploring question: two or three kinds of food for the meal, not offered before in this chat. No dishes. */
export function exploreReply(ctx: PlanContext, meal: string, opts: { fresh?: boolean } = {}): AgentReply | undefined {
  const state = ctx.tools.state;
  const s = s32(state);
  // Round 33: once dishes were shown, never back to exploring, unless the line is a new open ask ("…for lunch?").
  if (exploreShut(state)) return undefined;
  const hi = hiOf(state);
  const before = s.explore && s.explore.meal === meal ? s.explore.offered : [];
  const kinds = (BY_MEAL[meal] ?? BY_MEAL.lunch!).filter((k) => !before.includes(k.chip));
  // The most ordered kinds of this meal near the customer first (menu data), never a fixed three.
  const open = kinds.map((k, i) => ({ k, i, n: kindWeight(ctx, k) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 3).map((x) => x.k);
  const mealWord = meal === "late" ? "a late bite" : meal === "snack" ? "a snack" : meal;
  if (open.length < 2) {
    if (!opts.fresh) return undefined;
    // Every kind for this meal was offered: say so, and ask one question.
    const none = hi ? `${cap(mealWord)} ke liye bas itne hi type abhi khule hain.` : `Those are all the kinds of food open for ${mealWord} right now.`;
    const q = hi ? "Koi dish ka naam bataiye?" : "Is there a dish you have in mind?";
    return say(`${none} ${q}`, { suggestions: [] });
  }
  s.explore = { meal, offered: [...before, ...open.map((k) => k.chip)], turn: turnOf(state) };
  const kindsEn = list3(open.map((k) => k.en), "or");
  const kindsHi = list3(open.map((k) => k.hi), "ya");
  const q = word(state, "explore", hi, { meal: mealWord, kinds: kindsEn, kindsHi });
  const lead = opts.fresh ? `${word(state, "fresh", hi)} ` : "";
  const text = `${lead}${q}`;
  state.lastOptionIds = [];
  const options = open.map((k) => ({ label: k.chip, text: k.search }));
  // The screen shows the ask's question: the whole line, so "Okay, something different, then." is seen too.
  return say(text, { ask: { question: text, options }, suggestions: options.map((o) => o.label) });
}

/** The answer to the exploring question: the kind named, or "the second one". */
function exploreAnswer(raw: string, offered: string[]): Kind | undefined {
  const t = words20(raw);
  const all = Object.values(BY_MEAL).flat();
  const last3 = offered.slice(-3).map((c) => all.find((k) => k.chip === c)!).filter(Boolean);
  const pos = /\b(?:first|1st|pehla|pehli)\b/.test(t) ? 0 : /\b(?:second|2nd|doosra|dusra|doosri|dusri)\b/.test(t) ? 1 : /\b(?:third|3rd|last|teesra|tisra)\b/.test(t) ? 2 : -1;
  if (pos >= 0 && t.split(" ").length <= 4) return last3[pos];
  const hit = last3.filter((k) => new RegExp(`\\b${k.search.replace(/ /g, "\\s+")}s?\\b`).test(t) || new RegExp(`\\b${k.hi.replace(/ /g, "\\s+")}\\b`).test(t));
  return hit.length === 1 && t.split(" ").length <= 6 ? hit[0] : undefined;
}

// ---------------------------------------------------------------------------
// Before routing
// ---------------------------------------------------------------------------

export interface Pre32Opts {
  billOpen: boolean;
  /** The bill's dish card, when a bill is open. */
  billCard?: OptionCard;
  focusId?: string;
  now: Date;
}

export function pre32(ctx: PlanContext, said: string, o: Pre32Opts): Pre31 | undefined {
  const { tools } = ctx;
  const state = tools.state;
  const s = s32(state);
  const turn = turnOf(state);
  const lang = langOf((s31(state) as { said34?: string }).said34 ?? said);
  if (lang) s31(state).lang = lang;
  s33(state).fresh = freshAsk(said);
  const hi = hiOf(state);
  const pick = o.billOpen ? (o.billCard ?? pickCard31(ctx, o.focusId)) : pickCard31(ctx, o.focusId);

  // Thinking (live bug 2): wait, order nothing, no "say pay". The bill (if any) stays as it is.
  if (isThinking(said)) {
    return { reply: say(word(state, "think", hi), { wait: true, ...(pick ? { highlight: pick.optionId } : {}), suggestions: [] }), keep: true };
  }

  // Part 3 (brief 3.3): a cancel while an order is being confirmed or its bill is open: said plainly (cancelled,
  // nothing ordered), no pitch and no question. The confirm and the bill are dropped; nothing was placed.
  {
    const m = (state as { m31?: { stage?: string; pending?: unknown; dishes?: unknown } }).m31;
    const vb = (state as { voice?: { bill?: unknown } }).voice;
    const open = (m && (m.stage === "confirm" || m.stage === "method") && m.pending) || !!vb?.bill;
    if (open && cancelAsk(said)) {
      if (m) { m.stage = undefined; m.pending = undefined; m.dishes = undefined; }
      if (vb) vb.bill = undefined;
      (s as { left?: number }).left = turn;
      return { reply: say(word(state, "cancelled", hi), { suggestions: ["Start again"] }), keep: true };
    }
  }

  // Part 4: "no, change it" / "badal do" with nothing being confirmed: one simple question (what to change).
  {
    const m = (state as { m31?: { stage?: string } }).m31;
    const c = clean20(said).replace(/[?.!,]/g, " ").replace(/\s+/g, " ").trim();
    if (!(m && (m.stage === "confirm" || m.stage === "method")) && /^(?:(?:no|nahi|nah)\s+)?(?:change it|change that|change this|change|badal do|badlo|ise badlo|isko badlo)$/.test(c)) {
      return { reply: say(word(state, "changeWhat", hi), { suggestions: ["Something else", "Cheaper"] }), keep: true };
    }
  }

  // Part 3 (brief 3.5): not ordering ("I'll skip for now", "rehne do, baad mein", "just browsing"): a warm goodbye, no
  // question, no dish named, nothing new on screen. An order being confirmed is dropped (nothing was placed).
  if (isNotNow(said)) {
    const m = (state as { m31?: { stage?: string; pending?: unknown; dishes?: unknown } }).m31;
    if (m && m.stage === "confirm") {
      m.stage = undefined;
      m.pending = undefined;
      m.dishes = undefined;
    }
    (s as { left?: number }).left = turn;
    return { reply: say(word(state, "bye", hi), { suggestions: ["Start again"] }), keep: true };
  }

  // Part 3 (brief 3.3): another item while an order is being confirmed (or its bill is open): from the same kitchen,
  // and the new total confirmed. The kitchen has none: said so, and the order kept as it was.
  const add = addAsk(said);
  if (add) {
    const m = (state as { m31?: { stage?: string; turn?: number; pending?: { optionId: string; conf: ConfirmationCard } } }).m31;
    const bill = (state as { v31?: unknown; voice?: { bill?: { conf: ConfirmationCard } } }).voice?.bill;
    const conf = m?.stage === "confirm" && m.pending ? m.pending.conf : m?.stage === "method" && bill ? bill.conf : undefined;
    if (conf) {
      const r = addToOrder(ctx, conf, add, hi);
      // The kitchen has none: the order stays as it was (said, with one question). Its confirm is asked again before
      // any yes pays (the money step says the order again on the next yes).
      if (r) {
        // The confirm is marked stale (not "just asked"), so the next yes hears the full order again (dish, quantity,
        // total, address) before it can pay: a yes to "keep it as it is?" is never a yes to the final confirmation.
        if (!r.confirmation && m && m.stage === "confirm") m.turn = turn - 2;
        return { reply: r, keep: true };
      }
    }
  }

  // Part 3 (brief 3.3): another address ("send it to my office", "dost ke ghar bhej do", "address office ka kar do").
  // Delivery goes only to the saved address: said plainly, and offered; nothing new is invented, nothing is ordered.
  // An order being confirmed stays open (a yes still confirms it, to the saved address).
  if (otherAddress(said)) {
    // Part 3: said in Hinglish ("office pe bhej do"): answered in Hinglish, and the chat's language set to it.
    const hiA = hi || langOf(said) === "hi" || /\b(?:pe|par|pr) (?:bhej\w*|deliver)|\bbhej(?:o|do|na|dena|iye|ni)\b|\bmangwa\w*|\bdost\b/.test(words20(said));
    if (hiA) s31(state).lang = "hi";
    const a = (tools.customer as { address?: { label?: string; area?: string } }).address;
    const label = a?.label?.trim();
    const own = label ? (/^(?:home|office|work|hostel|flat|pg)$/i.test(label) ? (hiA ? `aapke ${label.toLowerCase() === "home" ? "ghar" : label.toLowerCase()}` : `your ${label.toLowerCase()}`) : label) : "";
    const where = own ? `${own}${a?.area ? (hiA ? ` (${a.area})` : ` in ${a.area}`) : ""}` : "";
    const leadOnly = hiA ? `Abhi main sirf saved address pe deliver kar sakta hoon.` : `For now I can only deliver to your saved address.`;
    const again = reconfirm(ctx, leadOnly);
    if (again) return { reply: again, keep: true };
    const text = hiA
      ? `Abhi main sirf saved address pe deliver kar sakta hoon${where ? `: ${where}` : ""}. Wahin bhej doon?`
      : `For now I can only deliver to your saved address${where ? `, ${where}` : ""}. Shall I send it there?`;
    return { reply: say(text, { suggestions: ["Yes", "Cancel"] }), keep: true };
  }

  // "Teekha hai kya?" (live bug 1): about the dish on screen, never a new spicy search. Only the bare question (no
  // dish or position named: those already go to the answer path). The answer path, pointed at the dish on screen,
  // answers first (it names any clash with the diet or an allergy); else the line here.
  if (pick && spiceQuestion(said) && bareSpice(said)) {
    let ans: AgentReply | undefined;
    try {
      ans = questionReply({ ...ctx, now: o.now } as never, said.replace(/\?*\s*$/, "?"), { optionId: pick.optionId } as never);
    } catch {
      ans = undefined;
    }
    if (ans?.answer && (ans.answer as { blocked?: boolean }).blocked && !ans.options?.length && !ans.confirmation) return { reply: { ...ans, highlight: pick.optionId, ...(o.billOpen ? { suggestions: [] } : {}) }, keep: true };
    const d = mainOf(tools, pick);
    if (d) {
      const heat = SPICE_WORD[d.spiceLevel] ?? "medium";
      const heatEn = heat === "not spicy" ? "not spicy at all" : heat === "mild" ? "mild" : heat === "medium" ? "medium spicy" : heat === "hot" ? "quite spicy" : "very spicy";
      const heatHi = d.spiceLevel <= 0 ? "Nahi, bilkul teekha nahi hai" : d.spiceLevel === 1 ? "Thoda sa teekha hai, halka" : d.spiceLevel === 2 ? "Haan, medium teekha hai" : "Haan, kaafi teekha hai";
      const heatHi2 = d.spiceLevel <= 0 ? "teekha nahi hai" : d.spiceLevel === 1 ? "halka teekha hai" : d.spiceLevel === 2 ? "medium teekha hai" : "kaafi teekha hai";
      const line = word(state, "spice", hi, { dish: shortName(d.name), heat: heatEn, heatHi, heatHi2 });
      const close = o.billOpen ? "" : ` ${word(state, "after", hi)}`;
      const keepAns = ans?.answer && !ans.options?.length && !ans.confirmation ? { answer: ans.answer } : {};
      return { reply: say(`${line}${close}`, { ...keepAns, highlight: pick.optionId, suggestions: o.billOpen ? [] : ["Order this", "Something milder"] }), keep: true };
    }
  }

  // Describing: what the menu says, never an order.
  const da = describeAsk(said);
  if (da) {
    let card: OptionCard | undefined;
    if ("it" in da) card = pick;
    else if ("pos" in da) {
      // The dishes on screen, in the order shown (never an older card).
      const screen = screenCards(state);
      card = da.pos === -1 ? screen.at(-1) : screen[da.pos - 1];
      if (!card) return { reply: say(hi ? "Kaunsi dish ke baare mein? Naam bata dijiye." : "Which dish do you mean? Tell me its name.", { suggestions: [] }), keep: true };
    } else {
      const live = ((state.lastCards ?? []) as OptionCard[]).filter((c) => state.options.has(c.optionId));
      card = live.find((c) => namesDish(da.name, mainOf(tools, c)?.name ?? c.headline));
    }
    if (card) {
      const d = mainOf(tools, card);
      if (d) {
        const text = `${describe32(ctx, d)} ${word(state, "after", hi)}`;
        return { reply: say(text, { highlight: card.optionId, suggestions: ["Order this", "Something else"] }), keep: true };
      }
    }
    if ("name" in da && !o.billOpen) {
      // Not on screen: the normal search finds it; post32 replaces its words with the description.
      s.describeTurn = turn;
      return { rewrite: da.name };
    }
  }
  // Round 33: buying, choosing and asking about the dishes already shown (r33.ts). Never a new search for those.
  const p33 = pre33(ctx, said, { billOpen: o.billOpen, focusId: o.focusId });
  if (p33) return p33;
  if (o.billOpen) return undefined;

  // Exploring: the answer to "A wrap, a thali or a rice bowl?".
  if (s.explore && s.explore.turn === turn - 1) {
    const k = exploreAnswer(said, s.explore.offered);
    if (k) return { rewrite: k.search };
  }

  // Part 2 (brief 2.1): "something else?" with no dishes shown yet (only a question or kinds of food so far) is an
  // open ask: other kinds of food, never dishes. With dishes on screen it keeps its old meaning (round 32).
  const elseOpen = /^(?:ok |okay |and )?(?:something else|anything else|kuch aur|aur kuch|kuch aur batao|aur kuch batao|something different|kuch alag)$/.test(clean20(said).replace(/\b(?:please|pls|then|yaar|bhai|ji|maybe)\b/g, " ").replace(/\s+/g, " ").trim());
  if (elseOpen && !(state.lastOptionIds ?? []).length && !((state.lastCards ?? []) as OptionCard[]).length) {
    const r = exploreReply(ctx, s.explore?.meal ?? mealNow(o.now), { fresh: true });
    if (r) return { reply: r };
  }
  // New options: "what else can I try?".
  if (whatElse(said)) {
    // Still exploring (kinds offered, no dishes yet): other kinds.
    if (s.explore && s.explore.turn >= turn - 2 && !(state.lastOptionIds ?? []).length) {
      const r = exploreReply(ctx, s.explore.meal, { fresh: true });
      if (r) return { reply: r };
    }
    const lr = state.lastRequest as ParsedRequest | undefined;
    const shown = s.shown ?? [];
    if (lr && shown.length) {
      const excl = [...new Set([...(lr.excludeDishIds ?? []), ...shown])];
      const r = replyForRequest(ctx, { ...lr, kind: "order", excludeDishIds: excl } as ParsedRequest);
      const names = new Set((s.shownNames ?? []).map((n) => n.toLowerCase()));
      const unseen = (r.options ?? []).filter((c) => !c.dishes.some((x) => shown.includes(x.dishId)));
      const newName = unseen.filter((c) => !names.has(shortName(mainOf(tools, c)?.name ?? c.headline).toLowerCase()));
      const fresh = newName.length ? newName : unseen;
      if (fresh.length) {
        const lead = word(state, "fresh", hi);
        const top = fresh.find((c) => c.optionId === r.pick) ?? fresh[0]!;
        const text = `${lead} ${suggestLine(ctx, top)} ${word(state, "after", hi)}`;
        const { closest: _c, answer: _a, ...rest } = r as AgentReply & { answer?: unknown };
        // Only the new cards are on screen ("which one is best?" reads these).
        state.lastOptionIds = fresh.map((c) => c.optionId);
        return { reply: { ...rest, options: fresh, pick: top.optionId, runnerUps: fresh.filter((c) => c !== top).map((c) => c.optionId), text, spoken: spokenOf(text), ...(r.offer ? { offer: { ...r.offer, optionId: top.optionId, question: "" } } : {}) } };
      }
      const what = (lr.keywords?.[0] ?? lr.dishForms?.[0] ?? (hi ? "is type ke dishes" : "this kind of food")).replace(/_/g, " ");
      const none = word(state, "none", hi, { what });
      const q = hi ? "Kuch alag try karein?" : "Want to try a different kind of food?";
      return { reply: say(`${none} ${q}`, { suggestions: ["Something different"] }), keep: true };
    }
    // Nothing asked yet: kinds of food for this time of day.
    const r = exploreReply(ctx, mealNow(o.now));
    if (r) return { reply: r };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// After the reply
// ---------------------------------------------------------------------------

const keyOf = (ids: string[]) => [...ids].sort().join("+");
/** ", ₹7 over your ₹200" (and the food-only form), and the Hinglish ", aapke ₹200 se ₹7 zyada". */
const OVER_TEXT = /,?\s*₹\d+(?:,\d\d\d)* over your ₹\d+(?:,\d\d\d)*(?: for the food)?(?: budget)?/;
const OVER_HI = /,?\s*aapke ₹\d+(?:,\d\d\d)* se ₹\d+(?:,\d\d\d)* zyada/;
/** The same, said in words: ", seven over your two hundred". */
const OVER_SPOKEN = /,?\s*[a-z][a-z -]* over your [a-z][a-z -]*?(?: for the food)?(?=[,.?]|$)/;
const OVER_SPOKEN_HI = /,?\s*aapke [a-z][a-z -]* se [a-z][a-z -]* zyada/;

export function post32(ctx: PlanContext, reply: AgentReply, o: { said: string }): AgentReply {
  const state = ctx.tools.state;
  const s = s32(state);
  const turn = turnOf(state);
  const hi = hiOf(state);
  let r = reply;

  // Describing a dish found by name: the description, not the pitch.
  if (s.describeTurn === turn && !r.confirmation && !r.act && !r.confirm) {
    s.describeTurn = undefined;
    const card = r.options?.find((c) => c.optionId === r.pick) ?? r.options?.[0];
    const d = card ? mainOf(ctx.tools, card) : undefined;
    if (card && d) {
      const close = word(state, "after", hi);
      const name = shortName(d.name);
      const head = hi ? `${name}, ${card.restaurant.name} se.` : `The ${name} from ${card.restaurant.name}.`;
      const text = `${head} ${describe32(ctx, d, 1)} ${close}`;
      r = { ...r, text, spoken: spokenOf(text), options: [card], pick: card.optionId, runnerUps: [], ...(r.offer ? { offer: { ...r.offer, optionId: card.optionId, question: close } } : {}), suggestions: ["Order this", "Something else"] };
      state.lastOptionIds = [card.optionId];
    }
  }

  // Over the budget: said once per dish.
  const ids = r.confirm ? (((r as { confirmation?: ConfirmationCard }).confirmation?.lines ?? []).map((l) => l.dishId)) : [];
  const card = r.confirm ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === r.confirm!.optionId) : (r.options?.find((c) => c.optionId === (r.closest ?? r.pick)) ?? undefined);
  let key = keyOf(ids.length ? ids : (card?.dishes ?? []).map((x) => x.dishId));
  if (key && (OVER_TEXT.test(r.text) || OVER_HI.test(r.text))) {
    s.overSaid ??= [];
    // The amount over and the budget are part of what was said: a new quantity, an added item or a changed budget
    // that moves the over amount says the new one once (only the same warning again is left out).
    const amt = (/₹([\d,]+) (?:over|above) (?:your|the) ₹([\d,]+)/.exec(r.text) ?? /aapke ₹([\d,]+) se ₹([\d,]+)/.exec(r.text) ?? []).slice(1).map((x) => x.replace(/,+$/, "").replace(/,/g, "")).sort().join("/");
    key = `${key}@${amt}`;
    // Only the confirm leaves out a warning already said: a card over the budget always says so (the fuzz guard).
    if (s.overSaid.includes(key) && r.confirm) {
      const strip = (x: string) => x.replace(OVER_TEXT, "").replace(OVER_HI, "");
      const stripSpoken = (x: string) => x.replace(OVER_SPOKEN, "").replace(OVER_SPOKEN_HI, "");
      r = { ...r, text: strip(r.text), ...(r.spoken ? { spoken: stripSpoken(strip(r.spoken)) } : {}) };
    } else s.overSaid = [...s.overSaid, key].slice(-30);
  }

  // "Didn't catch" lines: say what was caught (if anything) and ask one simple question.
  if (/^(?:I missed the dish\. Which one was it\?|Sorry, I didn't catch that\.?(?![^?]*, or ).*|Dish ka naam sunai nahi diya\. Kaunsi thi\?)$/.test(r.text) && !r.options?.length) {
    const text = word(state, "confused", hi);
    r = { ...r, text, spoken: spokenOf(text) };
  } else {
    const heard = /^(.+?), (?:got it|theek hai)\. (?:Which dish was that|Kaunsi dish thi)\?$/.exec(r.text);
    if (heard && !r.options?.length) {
      const text = word(state, "confusedHeard", hi, { heard: heard[1]!.charAt(0).toLowerCase() + heard[1]!.slice(1) });
      r = { ...r, text, spoken: spokenOf(text) };
    }
  }

  // One plain suggestion: its lead line takes the rotating wordings ("[Dish] could work. It's ₹207 in total, rated 4.3.").
  r = suggestLead(ctx, r);

  // Round 33: a taste is said only when the customer said it in this chat (their profile's spice may be a default).
  r = noUnsaidTaste(ctx, r);

  // Waiting: nothing to tap that moves the order on.
  if (r.wait) r = { ...r, suggestions: [] };

  // Remember every dish shown on cards (the memory "what else?" reads).
  if (r.options?.length && !r.confirm && !r.confirmation) {
    const shown = new Set(s.shown ?? []);
    const names = new Set(s.shownNames ?? []);
    for (const c of r.options.slice(0, 3)) {
      for (const x of c.dishes) shown.add(x.dishId);
      names.add(shortName(mainOf(ctx.tools, c)?.name ?? c.headline));
    }
    s.shown = [...shown].slice(-200);
    noteShown33(state, r.options.slice(0, 3));
    s.shownNames = [...names].slice(-100);
    s.explore = undefined;
  }
  return r;
}

/** The lead line of one suggestion, in turn ("Paneer Biryani could work. It's ₹207 in total, rated 4.3."). */
export function suggestLine(ctx: PlanContext, card: OptionCard): string {
  const state = ctx.tools.state;
  const d = mainOf(ctx.tools, card);
  const name = shortName(d?.name ?? card.headline);
  const rating = ratingOf(d, ctx.tools.restaurant(card.restaurant.id));
  const vars: Record<string, string> = { dish: name, theDish: `the ${name}`, total: rs(card.bill.grandTotalPaise), place: card.restaurant.name };
  if (rating) vars.rating = String(rating);
  return word(state, "suggest", hiOf(state), vars);
}

export { cap as cap32 };

/** The pick's own lead ("I'd go with the X from Y, ... It's ₹N in total.") becomes a wording from the suggest list. */
const LEAD = /^(?:I'd go with|Try|Go for|My pick is|How about|Have|Get) the ([^.,:]+?) from ([^.,:]+?)(?:[,:](?:[^.]|\.\d)*)?\.(?:\s+It's ₹[\d,]+ in total\.)?\s*/;
function suggestLead(ctx: PlanContext, r: AgentReply): AgentReply {
  if (!r.pick || !r.options?.length || r.confirm || r.confirmation || r.act || r.closest || r.compare || r.ask) return r;
  const card = r.options.find((c) => c.optionId === r.pick);
  // One dish, one portion: a combo or "for 2" keeps its own words (the line names one dish).
  if (!card || card.dishes.length !== 1 || card.dishes[0]!.qty !== 1 || /over your|under the others|No |closest/.test(r.text)) return r;
  // A kitchen name with a full stop in it ("Mumbai Vada Pav Co.") must not end the lead early (that left
  // ", at the heat you asked for." behind as a sentence starting with a comma): matched with the stop masked.
  const place = card.restaurant.name;
  const masked = place.includes(".") ? r.text.split(place).join(place.replace(/\./g, "\u2024")) : r.text;
  const m = LEAD.exec(masked);
  const d = mainOf(ctx.tools, card);
  if (!m || !d || !namesDish(m[1]!, d.name)) return r;
  // A lead with its own reason (", their top seller", ", at the heat you asked for") keeps its words.
  if (/^[^,:]*\bfrom\s+[^,:]+[,:]/.test(m[0].replace(/\s+It's ₹[\d,]+ in total\.\s*$/, "")) && place.includes(".") && !hiOf(ctx.tools.state)) return r;
  const line = suggestLine(ctx, card);
  // The new line says the total: a later "It's ₹N in total." is not said twice.
  let rest = masked.slice(m[0].length).split("\u2024").join(".").replace(/\s*It's ₹[\d,]+ in total\.\s*/g, " ").trim();
  // One question a reply: a wording that asks ("How about the X?") takes the place of the closing question.
  if (/\?/.test(line)) rest = rest.replace(/\s*[^.?!]*\?\s*$/, "");
  const text = `${line} ${rest}`.trim();
  const spoken = r.spoken ? spokenOf(text) : undefined;
  return { ...r, text, ...(spoken ? { spoken } : {}) };
}

/** "the heat you like", "a bit milder than you like", "spicier than you usually have": only after they said a spice. */
const TASTE_CLAUSE = /,?\s*(?:(?:right )?at the heat you like|the heat you like|(?:a bit )?(?:milder|spicier) than you (?:like|usually have)|It's the heat you like\.?|It's (?:a bit )?(?:milder|spicier) than you (?:like|usually have)\.?)/gi;
const TASTE_CLAIMS = /^(?:Your kind of heat|A bit milder|A bit spicier|Milder than usual|Spicier than usual)$/;
function noUnsaidTaste(ctx: PlanContext, r: AgentReply): AgentReply {
  const lr = ctx.tools.state.lastRequest as ParsedRequest | undefined;
  const said = !!lr?.spice || !!(s24(ctx.tools.state).ask as { spice?: unknown } | undefined)?.spice;
  if (said) return r;
  const clean = (x: string) => x.replace(TASTE_CLAUSE, "").replace(/\s+([,.?])/g, "$1").replace(/\s{2,}/g, " ").replace(/^\s*\.\s*/, "").trim();
  const text = clean(r.text);
  // On the cards, the heat is said as a plain fact, not as their taste.
  const options = r.options?.map((c) => (c.reasons?.some((x) => TASTE_CLAIMS.test(x.claim)) ? { ...c, reasons: c.reasons.map((x) => (TASTE_CLAIMS.test(x.claim) ? { ...x, claim: "Spice level" } : x)) } : c));
  const changed = text !== r.text || options?.some((c, i) => c !== r.options![i]);
  if (!changed) return r;
  return { ...r, text, ...(r.spoken ? { spoken: clean(r.spoken) } : {}), ...(options ? { options } : {}) };
}

/** "send it to my office", "dost ke ghar bhej do", "office pe bhej do", "address office ka kar do", "deliver to another address". */
export function otherAddress(raw: string): boolean {
  const t = clean20(raw);
  const place = /\b(?:office|work|workplace|college|hostel|gym|friend s|friends|friend|dost|dost ke|parents|mummy ke|papa ke|sister s|brother s|in laws|other address|another address|different address|new address|alag address|dusre address|doosre address|naye address)\b/;
  const send = /\b(?:send|deliver|ship|bhej|bhejo|bhejna|bhej do|bhijwa|pahuncha|pahucha|address|drop|le jao|pe|par)\b/;
  if (!place.test(t) || !send.test(t)) return false;
  // A question about the food or an office lunch search ("lunch for my office team") is not an address.
  if (/\b(?:team|colleagues|party|people|log)\b/.test(t)) return false;
  return true;
}

type AddAsk = { course?: "dessert" | "drink" | "side"; name?: string; label: string; cold?: boolean };
/** "can you add a dessert too?", "add a side as well", "ek dessert bhi", "add a coke", "kuch meetha bhi add kar do". */
export function addAsk(raw: string): AddAsk | undefined {
  const t = clean20(raw).replace(/[?.!,]/g, " ").replace(/\s+/g, " ").trim();
  if (!/\b(?:add|also|too|as well|bhi|saath mein|sath mein|saath me|sath me|plus|extra|along with|daal do|dal do|one more|ek aur)\b/.test(t) && !/^(?:and|aur|plus) (?:a|an|one|ek|some)\b/.test(t)) return undefined;
  if (/\b(?:instead|remove|hatao|hata do|without|cancel|nahi|not|no|mat)\b/.test(t)) return undefined;
  if (/\b(?:person|people|log|logon|friend|guest)\b/.test(t)) return undefined;
  if (/\b(?:dessert|desserts|sweet|sweets|meetha|mitha|mithai|sweet dish)\b/.test(t)) return { course: "dessert", label: "dessert" };
  if (/\b(?:cold drink|cold drinks|soft drink|drink|drinks|beverage|thanda)\b/.test(t)) return { course: "drink", label: /\b(?:cold|soft|thanda)\b/.test(t) ? "cold drink" : "drink", ...(/\b(?:cold|soft|thanda)\b/.test(t) ? { cold: true } : {}) };
  if (/\b(?:side|sides|side dish)\b/.test(t)) return { course: "side", label: "side" };
  const m = /\b(coke|pepsi|sprite|fanta|thums up|limca|juice|lassi|chaas|buttermilk|chai|tea|coffee|soda|lemonade|nimbu pani|water|raita|papad|fries|salad|naan|roti|paratha|kulcha|gulab jamun|rasmalai|kheer|halwa|brownie|ice cream|kulfi|rasgulla|jalebi|phirni)\b/.exec(t);
  if (m) return { name: m[1]!, label: m[1]! };
  return undefined;
}

const COURSE_OK: Record<string, string[]> = { dessert: ["dessert"], drink: ["drink"], side: ["side", "bread"] };
/** The add-on from the kitchen of the order in progress, quoted with the order (a new bill to confirm), or the honest none. */
function addToOrder(ctx: PlanContext, conf: ConfirmationCard, add: AddAsk, hi: boolean): AgentReply | undefined {
  const { tools } = ctx;
  const rid = conf.restaurant.id;
  const menu = tools.safeKitchenMenu(rid) ?? [];
  const w = (tools.state as { s24?: { wishes?: { avoid?: Array<{ word: string }> } } }).s24?.wishes;
  const avoid = (w?.avoid ?? []).map((a) => a.word.toLowerCase());
  const inOrder = new Set(conf.lines.map((l) => l.dishId));
  const name = add.name ? new RegExp(`\\b${add.name.replace(/\s+/g, "\\s*")}`, "i") : undefined;
  const fits = menu
    .map((h) => h.dish)
    .filter((d) => d.available !== false && !inOrder.has(d.id))
    .filter((d) => (add.course ? COURSE_OK[add.course]!.includes(d.course) : true) && (!name || name.test(d.name)))
    .filter((d) => !add.cold || !/\b(?:chai|tea|coffee|kadha|kahwa|soup|hot)\b/i.test(d.name))
    .filter((d) => {
      // Never an add-on that breaks a hard wish of this chat (diet, vegan, Jain, an allergy, a "no X").
      const wl = (tools.state as { s24?: { wishes?: Wishes } }).s24?.wishes;
      if (!wl) return true;
      const fake = { optionId: "add34", headline: d.name, restaurant: conf.restaurant, dishes: [{ dishId: d.id, qty: 1, name: d.name }], bill: conf.bill } as unknown as OptionCard;
      return !checkCard(ctx, wl, fake).fails.some((k) => ["diet", "vegan", "jain", "allergens"].includes(k) || k.startsWith("avoid:"));
    })
    .filter((d) => !avoid.some((a) => new RegExp(`\\b${a}`, "i").test(`${d.name} ${d.description ?? ""}`)));
  const kitchen = conf.restaurant.name;
  // The kitchen sells the kind, but none keeps the wishes said: said that way (never "doesn't have" when it does).
  const sells = menu.some((h) => (add.course ? COURSE_OK[add.course]!.includes(h.dish.course) : true) && (!name || name.test(h.dish.name)));
  const keepLine = () => {
    const what = conf.lines.map((l) => `${l.qty} × ${l.name}`).join(" + ");
    const total = `₹${Math.round(conf.bill.grandTotalPaise / 100).toLocaleString("en-IN")}`;
    const an = /^[aeiou]/i.test(add.label) ? "an" : "a";
    const text = hi
      ? `${kitchen} mein ${sells ? `aapki pasand ke hisaab se koi ${add.label}` : add.label} nahi hai. Order waise hi rakhoon, ${what}, ${total}?`
      : `${kitchen} doesn't have ${an} ${add.label}${sells ? " that fits what you asked for" : ""}. Shall I keep the order as it is, ${what} for ${total}?`;
    return { text, spoken: spokenOf(text), suggestions: ["Yes", "Cancel"] } as AgentReply;
  };
  if (!fits.length) return keepLine();
  const rating = (d: Dish) => ((d as { rating?: number }).rating ?? 0) + Math.min(((d as { ordersThisWeek?: number }).ordersThisWeek ?? 0) / 1000, 0.5);
  const pickD = [...fits].sort((a, b) => rating(b) - rating(a))[0]!;
  try {
    const lines = [...conf.lines.map((l) => ({ dishId: l.dishId, qty: l.qty })), { dishId: pickD.id, qty: 1 }];
    const q = tools.quote(tools.buildCart(rid, lines).id);
    const next = tools.placeOrder(q.id);
    const short = pickD.name.replace(/\s*\([^)]*\)\s*$/, "");
    // money31 turns this bill into the confirm sentence (new total, address); the note before "Done." leads it.
    return { text: hi ? `${short} add kar diya. Done.` : `Added ${short}. Done.`, confirmation: next } as AgentReply;
  } catch {
    return keepLine();
  }
}

/** "actually cancel", "cancel it", "cancel the order", "cancel kar do", "order mat karo", "don't place it". Never "don't cancel". */
export function cancelAsk(raw: string): boolean {
  const t = clean20(raw).replace(/[?.!,]/g, " ").replace(/\s+/g, " ").trim();
  if (/\b(?:don t|dont|do not|not|mat|na) cancel\b|\bcancel (?:mat|nahi|na)\b/.test(t)) return false;
  return /\b(?:cancel|cancel it|cancel karo|cancel kar do|cancel kardo|scrap it|scratch that order)\b/.test(t) || /\b(?:don t|dont|do not) (?:place|order|send) it\b|\border mat (?:karo|karna|kijiye)\b|\bmat (?:bhejo|mangwao|mangao)\b/.test(t);
}
