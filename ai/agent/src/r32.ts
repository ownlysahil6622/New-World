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
import type { ConversationState } from "./guard.ts";
import { SPICE_WORD, questionReply } from "./answer.ts";
import { ratingOf } from "./ask.ts";
import { words20 } from "./ask20.ts";
import { spokenOf } from "./common23.ts";
import { mainOf, namesDish } from "./convo.ts";
import { isThinking, langOf, pickCard31, s31, type Pre31 } from "./r31talk.ts";
import { parseRequest, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { s24 } from "./state.ts";
import { word } from "./r32words.ts";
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
export function describe32(ctx: PlanContext, d: Dish): string {
  const hi = hiOf(ctx.tools.state);
  const first = (d.description ?? "").split(/(?<=[.!?])\s+/)[0]?.replace(/[.!?]+$/, "").trim() ?? "";
  const desc = first.length >= 8 ? first.charAt(0).toLowerCase() + first.slice(1) : "";
  const heat = ["not spicy", "mild", "medium spicy", "spicy", "very spicy"][d.spiceLevel] ?? "medium spicy";
  const n = d.serves && d.serves > 1 ? d.serves : 1;
  if (hi) {
    const h = d.spiceLevel <= 0 ? "teekha nahi hai" : d.spiceLevel === 1 ? "halka teekha hai" : d.spiceLevel === 2 ? "medium teekha hai" : "kaafi teekha hai";
    return `${desc ? `${cap(desc)}. ` : ""}Yeh ${h}, aur ${n > 1 ? `${n} log kha sakte hain` : "ek ke liye hai"}.`;
  }
  return `${desc ? `It's ${desc}. ` : ""}It's ${heat}, and serves ${n > 1 ? n : "one"}.`;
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

/** A kind has a dish open near the customer that this customer may eat (diet kept). */
function kindOpen(ctx: PlanContext, k: Kind): boolean {
  const veg = ctx.tools.customer.tasteProfile.diet === "veg" || s24(ctx.tools.state).ask?.diet === "veg" || ctx.tools.state.dietOverride === "veg";
  let hits: Array<{ dish: Dish; openNow?: boolean }> = [];
  try {
    hits = ctx.tools.lookupDish(k.search, { openNow: true, limit: 30 }) as never;
  } catch {
    return false;
  }
  return hits.some((h) => h.openNow !== false && h.dish.available !== false && k.re.test(h.dish.name) && (!veg || h.dish.diet === "veg"));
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
  const open: Kind[] = [];
  for (const k of kinds) {
    if (open.length >= 3) break;
    if (kindOpen(ctx, k)) open.push(k);
  }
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
  const lang = langOf(said);
  if (lang) s31(state).lang = lang;
  s33(state).fresh = freshAsk(said);
  const hi = hiOf(state);
  const pick = o.billOpen ? (o.billCard ?? pickCard31(ctx, o.focusId)) : pickCard31(ctx, o.focusId);

  // Thinking (live bug 2): wait, order nothing, no "say pay". The bill (if any) stays as it is.
  if (isThinking(said)) {
    return { reply: say(word(state, "think", hi), { wait: true, ...(pick ? { highlight: pick.optionId } : {}), suggestions: [] }), keep: true };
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
      const text = `${head} ${describe32(ctx, d)} ${close}`;
      r = { ...r, text, spoken: spokenOf(text), options: [card], pick: card.optionId, runnerUps: [], ...(r.offer ? { offer: { ...r.offer, optionId: card.optionId, question: close } } : {}), suggestions: ["Order this", "Something else"] };
      state.lastOptionIds = [card.optionId];
    }
  }

  // Over the budget: said once per dish.
  const ids = r.confirm ? (((r as { confirmation?: ConfirmationCard }).confirmation?.lines ?? []).map((l) => l.dishId)) : [];
  const card = r.confirm ? ((state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === r.confirm!.optionId) : (r.options?.find((c) => c.optionId === (r.closest ?? r.pick)) ?? undefined);
  const key = keyOf(ids.length ? ids : (card?.dishes ?? []).map((x) => x.dishId));
  if (key && (OVER_TEXT.test(r.text) || OVER_HI.test(r.text))) {
    s.overSaid ??= [];
    // Only the confirm leaves out a warning already said: a card over the budget always says so (the fuzz guard).
    if (s.overSaid.includes(key) && r.confirm) {
      const strip = (x: string) => x.replace(OVER_TEXT, "").replace(OVER_HI, "");
      const stripSpoken = (x: string) => x.replace(OVER_SPOKEN, "").replace(OVER_SPOKEN_HI, "");
      r = { ...r, text: strip(r.text), ...(r.spoken ? { spoken: stripSpoken(strip(r.spoken)) } : {}) };
    } else s.overSaid = [...s.overSaid, key].slice(-30);
  }

  // "Didn't catch" lines: say what was caught (if anything) and ask one simple question.
  if (/^(?:I missed the dish\. Which one was it\?|Sorry, I didn't catch that\.?.*|Dish ka naam sunai nahi diya\. Kaunsi thi\?)$/.test(r.text) && !r.options?.length) {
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
