// Round 37 talk (Carmack): the understanding layer around the one path. Three entry points, called from src/index.ts:
//   talkWords37: rewrites what was said into words the r37 path already reads (misheard dishes, "bored of X").
//   talk37: answers screen talk before the r37 search ("you pick", "which is cheapest", "the 165 burger is fine").
//   talkAfter37: adjusts the r37 reply (a count asked for, "why this?" with nothing on screen).
// Each returns undefined (or the reply unchanged) when nothing matches, so the one path is untouched.
// Rules kept here: never ahead of a new diet, allergy or exclusion; an order only for a card that passes verify; one or
// two sentences, the kitchen named, "N rupees" when spoken, at most one question; same words + same state = same reply.
import type { AgentReply, Dish, OptionCard } from "@newworld/orders/types";
import type { PlanContext } from "../rules.ts";
import { isSafe, effectiveDiet, bannedAllergens } from "../guard.ts";
import { whyAsk } from "../convo.ts";
import { countOf, onePickKind, stripGreeting } from "../advisor.ts";
import { kitchens } from "./filter.ts";
import { readMessage } from "./understand.ts";
import { breaks } from "./verify.ts";
import { state37, type State37 } from "./state.ts";
import { dishName, placeName } from "./reply.ts";

export interface TalkCtx { now: Date; turn: number; screen: OptionCard[]; focus?: string; hi: boolean; busy: boolean }
export interface Talk { reply?: AgentReply; order?: OptionCard; intent: string }

const HEAT = ["not spicy", "mild", "medium spicy", "spicy", "very spicy"];
const RS = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
const spoken = (t: string) => t.replace(/₹(\d[\d,]*)/g, (_, n: string) => `${n.replace(/,/g, "")} rupees`);
const clean = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'₹ ]+/g, " ").replace(/\s+/g, " ").trim();
const theDish = (c: OptionCard) => `the ${dishName(c)} from ${placeName(c)}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------------------------------------------------------
// Words: what was said, in words the one path already reads.
// ---------------------------------------------------------------------------------------------------------------

/** Dish-name words on the menu near the customer (for misheard words). Built once per service. */
const vocabMemo = new WeakMap<object, Set<string>>();
function vocab(ctx: PlanContext): Set<string> {
  const hit = vocabMemo.get(ctx.tools as object);
  if (hit) return hit;
  const out = new Set<string>();
  for (const k of kitchens(ctx)) for (const d of ctx.tools.kitchenMenu(k.id)) for (const w of clean(d.name.replace(/\([^)]*\)/g, " ")).split(" ")) if (w.length >= 3 && !/\d/.test(w)) out.add(w);
  vocabMemo.set(ctx.tools as object, out);
  return out;
}
// Words never produced by a hearing fix: a diet or an allergen must be said, never guessed.
const NEVER_FIX_TO = /^(?:veg|vegan|egg|eggs|eggless|chicken|mutton|fish|prawn|prawns|beef|pork|lamb|meat|jain|dairy|milk|paneer|cheese|nut|nuts|peanut|peanuts|cashew|almond|gluten|wheat|soy|soya|sesame|shellfish|crab|mustard|ghee|butter)$/;
// Common words that look like dish words one letter off ("make" / "mace"): never fixed.
const COMMON = /^(?:the|and|for|with|not|nahi|what|which|this|that|some|one|ones|wala|wali|want|show|more|less|give|like|make|have|today|tonight|please|order|chahiye|dikhao|kuch|khana|aur|bhi|hai|kya|milega|from|there|place|good|best|nice|also|just|only|food|dish|dishes|other|else|something|anything|cheap|cheaper|spicy|mild|light|veg|under|above|over|rated|rating|minutes|min|rupees|plate|plates|half|full|small|large|big|bigger|first|second|third|last|yes|no|okay|ok|fine|sure|hungry|dinner|lunch|breakfast|snack|tea|chai|sasta|saste|sasti|sabse|mehenga|mehnga|accha|achha|acchi|teekha|teekhi|thoda|zyada|jyada|kaunsa|konsa|kaisa|wahi|wahan|yahan|abhi|bilkul|lekin|aapka|mujhe|hamko|humko|kitna|kitne|paise|rupay|rupaye|batao|bataiye|dikha|dijiye|chahta|chahti|mangao|mangwa|khaana|pasand|naya|purana|garam|thanda|meetha|meethi|namkeen|halka|halki|bhari|bhaari|asdf)$/;
function editDistance1(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else if (a[i + 1] === b[j] && a[i] === b[j + 1]) {
      i += 2;
      j += 2;
    } else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
// Spellings the menu writes one way and people another (a one-letter fix would not reach them).
const SPELL: Array<[RegExp, string]> = [
  [/\bbature\b/g, "bhature"],
  [/\bbatura\b/g, "bhatura"],
  [/\bchiken\b/g, "chicken"],
  [/\bchikken\b/g, "chicken"],
  [/\bbiryni\b/g, "biryani"],
  [/\bbiriyani\b/g, "biryani"],
  [/\bmasla\b/g, "masala"],
  [/\bpaw bhaji\b/g, "pav bhaji"],
];
function fixHeard(ctx: PlanContext, said: string): string | undefined {
  const words = clean(said).split(" ");
  if (!words.length || words.length > 8) return undefined;
  let text = ` ${clean(said)} `;
  for (const [re, w] of SPELL) text = text.replace(re, w);
  // A known misspelling is fixed as is; a one-letter guess only when it finds a food the words alone did not.
  if (text.trim() !== clean(said)) return text.trim();
  const v = vocab(ctx);
  const out = text.trim().split(" ").map((w) => {
    if (w.length < 5 || v.has(w) || COMMON.test(w) || /\d/.test(w)) return w;
    const near = [...v].filter((x) => x.length >= 5 && editDistance1(w, x) && !NEVER_FIX_TO.test(x));
    return near.length === 1 ? near[0]! : w;
  });
  const fixed = out.join(" ");
  if (fixed === clean(said)) return undefined;
  // Only when the fix finds a food the words alone did not (never turns a word into a different food).
  const before = readMessage(said).foods;
  const after = readMessage(fixed).foods;
  return after.length > before.length ? fixed : undefined;
}

const FLAVOUR_SKIP = /^(?:first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|pehla|pehli|doosra|dusra|teesra|other|same|this|that|cheap|cheaper|cheapest|costly|expensive|spicy|spicier|less|mild|milder|hot|hotter|plain|classic|simple|regular|normal|small|smaller|big|bigger|half|full|large|quick|quicker|fast|faster|best|top|new|next|previous|right|good|nice|popular|veg|non|nonveg|another|only|just|one|ek|aur|any|some|it|more|which|what|this|that|these|those|my|your|his|her|same|healthy|healthier|light|lighter|protein)$/;

const BARE_ORDER = /^(?:(?:ok|okay|love it|great|nice|perfect|fine|sure|haan|yes|yeah|alright|cool|so|no|nah)\s+)*(?:(?:please |pls |just )?(?:get one|get me one|just get one|order one|order|order it|order this|order that|book it|book that|place it|place the order|place order|get it|get that|go ahead and order|order now|order kar do|order karo|mangwa do|mangao)(?: please| pls| now| then)?)$/;
const UNSURE = /^(?:hmm+ |umm+ |well )?(?:i'?m |i am )?(?:not sure|no idea|confused|can'?t decide|cannot decide)(?: what (?:to eat|i want|to have|to order))?$|^(?:i )?(?:don'?t|do not|dont) know what (?:to eat|i want|to have|to order)$|^i'?m hungry but i (?:don'?t|do not) know what to eat$/;


const UNITS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const UNIT_RE = "one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
/** "two hundred" -> "200", "two hundred fifty" -> "250", "four plus" -> "4+", "four star" -> "4 star". */
function numbersInWords(said: string): string {
  // The rating first, so "two hundred four plus" is 200 and 4+, never 204.
  let out = said.replace(/\b(one|two|three|four|five)(?: |-)?(?:plus|\+)(?= |$|[,.!?])/gi, (_m, a: string) => `${UNITS[a.toLowerCase()]}+`);
  out = out.replace(/\b(three|four|five)(?: |-)(stars?|star rated|rated)\b/gi, (_m, a: string, b: string) => `${UNITS[a.toLowerCase()]} ${b}`);
  out = out.replace(new RegExp(`\\b(${UNIT_RE}) hundred(?: and)?(?: (${UNIT_RE}))?\\b`, "gi"), (_m, a: string, b?: string) => {
    const tail = b && UNITS[b.toLowerCase()]! >= 10 ? UNITS[b.toLowerCase()]! : b ? UNITS[b.toLowerCase()]! : 0;
    return String(UNITS[a.toLowerCase()]! * 100 + tail);
  });
  // "under 200 4+" reads as two limits only with a word between them.
  out = out.replace(/\b(\d{2,5}) (\d(?:\.\d)?\+)/g, "$1, rated $2");
  return out;
}

export function talkWords37(ctx: PlanContext, said: string): string | undefined {
  const st = state37(ctx.tools.state);
  const t = clean(said);
  if (!t) return undefined;
  // "…, can you recommend me more?", "recommend me other": more of the same request (after a refusal too).
  const RECO = /\b(?:(?:so |ok |okay )?(?:can|could) you |please )?(?:recommend|suggest|show)(?: me)? (?:more|other|others|another|another one|some more|something else|other options|more options)\b(?!\s*(?:\d|two|three|four|five))(?: please)?\s*\??/i;
  if (RECO.test(said) && st.view === "dishes") {
    const out = said.replace(RECO, "show me more");
    if (out !== said) return out;
  }
  // A bare "order it" / "book it" with two or more cards and none offered (Steve's ruling): the same as a bare yes,
  // so "which one?" is asked back; never the first card guessed. Not while a bill or a confirm is open.
  const s0 = ctx.tools.state as typeof ctx.tools.state & { voice?: { bill?: unknown }; m31?: { stage?: string } };
  const offered = st.offer && st.screen.includes(st.offer.optionId);
  if (!s0.voice?.bill && !s0.m31?.stage && st.view === "dishes" && st.screen.length >= 2 && !offered && BARE_ORDER.test(t)) return "yes";
  // A bare "no" to the dishes on screen (no bill, no confirm): the Not this chip said aloud.
  if (!s0.voice?.bill && !s0.m31?.stage && st.view === "dishes" && st.screen.length && /^(?:no+|nope|nah|nahi|na)(?: thanks| thank you)?$/.test(t)) return "not this one";
  // "Crunchy" is the menu's "crispy".
  if (/\bcrunchy\b/.test(t) && !/\bcrispy\b/.test(t)) return said.replace(/\bcrunchy\b/gi, "crispy");
  // "Why this?" with nothing on screen: a food question, so the kinds of food (never the food-only line).
  if (!st.screen.length && whyAsk(said) && !whyAsk(said)!.name) return "I'm hungry";
  // "I'm not sure", "I don't know what to eat": a broad ask (kinds of food first), never "say that again".
  if (!st.screen.length && UNSURE.test(t)) return "I'm hungry";
  // An occasion with no food: something nice for dinner, as a broad ask.
  if (/^(?:it'?s |its |today is |today'?s )?(?:our |my )?(?:anniversary|birthday|date night|celebration|special day)(?: today| tonight)?$/.test(t)) return "I'm hungry";
  // Numbers said in words ("under two hundred four plus"): digits, so a budget and a rating are read, never a dish.
  const num = numbersInWords(said);
  if (num !== said) return num;
  // "I'll update my budget from 200 to 300, show me the burger now": the new cap; the rest of the request stays.
  const bud = /\b(?:update|change|raise|increase|move|set|make|bump)\w*\b[^.?!]*?\bbudget\b[^.?!]*?\bto (?:₹|rs\.? ?|inr )?(\d{2,5})\b/i.exec(said) ?? /\bbudget (?:is|to|of|now) (?:₹|rs\.? ?)?(\d{2,5})\b/i.exec(said);
  if (bud && st.view === "dishes") return `under ${bud[1]}`;
  // "bored of chinese", "south indian is not what I want": not that cuisine today.
  const bored = /^(?:i'?m |i am )?(?:bored of|tired of|sick of|done with|fed up of|fed up with) (.+?)(?: food)?(?: today| now)?$/.exec(t) ?? /^(.+?) (?:is not|isn'?t) what i (?:want|feel like)(?: today| now)?$/.exec(t);
  if (bored) return `not ${bored[1]} today`;
  // "show 2 others", "2 others", "yes, please show me other 4": that many more cards, never a dead end.
  const others = /^(?:(?:yes|yeah|ok|okay|haan)(?: please)? )?(?:please )?(?:show (?:me )?)?(?:the )?(?:(\d|two|three|four|five) others?|others? (\d|two|three|four|five))(?: please)?$/.exec(t);
  if (others && st.view === "dishes") return `show me ${others[1] ?? others[2]} more`;
  // "5 burgers with ratings": the ratings are on every card already; "with" is not a dish word here.
  const withR = /\s+with (?:their |the )?(?:ratings?|prices?|stars|reviews)\b/i;
  if (withR.test(said)) return said.replace(withR, "");
  // "aur biryani dikhao", "more biryani", "biryani aur dikhao" with biryani on screen: a more page.
  if (st.view === "dishes" && st.req.dish) {
    const d = st.req.dish.replace(/_/g, " ");
    const m = new RegExp(`^(?:aur ${d}s? dikhao|${d}s? aur dikhao|more ${d}s?|show (?:me )?more ${d}s?|aur ${d}s?)(?: please| pls)?$`).exec(t);
    if (m) return "show me more";
  }
  // "rajma chawal milega?", "dosa milega": a dish asked for, not a question about an ingredient.
  const milega = /^(?:kya )?(.+?) (?:milega|milegi|milenge|mil jayega|mil jaayega|hai kya|available hai)$/.exec(t);
  if (milega && !milega[1]!.split(" ").every((w) => COMMON.test(w)) && !/\b(?:jain|veg|wala|wali|isme|ismein|it|this|that|yeh|ye|wo|woh|usme|is|mein|me)\b/.test(milega[1]!) && milega[1]!.split(" ").length <= 4) return milega[1]!;
  // "make it bigger" with a card on screen: the larger size of that dish.
  if (st.view === "dishes" && /^(?:can you )?(?:make it|make that|i want it|get it) (?:bigger|larger|large|a bigger one)$|^(?:a )?bigger (?:one|portion|size)$/.test(t)) return "bada wala";
  // "same but 2", "same, 2 of them": the card in play at that count.
  const same = /^(?:the )?same(?: one| thing)?(?: but| with|,)? (\d|two|three|four|five|do|teen) ?(?:of them|plates?|please)?$/.exec(t);
  if (same) return `make it ${same[1]}`;
  // "<kind>" then "the cheesy one" / "fried ones" / "bbq wala": that flavour of the same kind.
  if (st.view === "dishes" && st.req.dish) {
    const fl = /^(?:ok |okay |hmm |actually )?(?:i want |give me |show me )?(?:the |a )?([a-z]+(?: [a-z]+)?) (?:one|ones|wala|wali|vala|vali|waala)(?: please| pls)?$/.exec(t);
    const w = fl?.[1];
    if (w && !w.split(" ").some((x) => FLAVOUR_SKIP.test(x) || COMMON.test(x)) && !readMessage(w).foods.includes(st.req.dish)) {
      const kind = st.req.dish.replace(/_/g, " ");
      return `${w} ${kind}`;
    }
  }
  return fixHeard(ctx, said);
}

// ---------------------------------------------------------------------------------------------------------------
// Screen talk: questions and choices about the cards on screen, answered before any new search.
// ---------------------------------------------------------------------------------------------------------------

/** A new diet, allergy or exclusion in the words: the one path goes first, always. */
function hasNewFilter(said: string, st: State37): boolean {
  const m = readMessage(said);
  if (m.diet && m.diet !== st.req.diet) return true;
  if (m.exclude.some((x) => !st.req.exclude.includes(x))) return true;
  return /\b(?:allerg\w*|intoleran\w*|vegan|jain|vrat|upvas|fasting|gluten|no (?:wheat|rice|onion|garlic|dairy|milk|egg|nuts?)|without|nahi|not)\b/i.test(said) || /एलर्जी|बिना|नहीं/.test(said);
}

function dishOf(ctx: PlanContext, c: OptionCard): Dish | undefined {
  return ctx.tools.dish(c.dishes[0]?.dishId ?? "");
}

/** The real numbers for one card: rating, orders this week, price. */
function factsOf(ctx: PlanContext, c: OptionCard, n = 0): string {
  const d = dishOf(ctx, c);
  const bits: string[] = [];
  if (d?.rating !== undefined) bits.push(`rated ${d.rating.toFixed(1)}`);
  if (d?.ordersThisWeek) bits.push(`${d.ordersThisWeek} orders this week`);
  bits.push(RS(c.bill.grandTotalPaise));
  // Same facts, a different order on a repeat (never the same sentence twice in a row).
  return (n % 2 ? [...bits].reverse() : bits).join(", ");
}

/** Every card shown in this thread that can still be ordered, newest page last. */
function threadCards(ctx: PlanContext, st: State37): OptionCard[] {
  const s = ctx.tools.state;
  const seen = new Set<string>();
  const out: OptionCard[] = [];
  for (const c of (s.lastCards ?? []) as OptionCard[]) {
    if (!s.options.has(c.optionId) || seen.has(c.optionId)) continue;
    if (c.dishes.length !== 1 && !st.screen.includes(c.optionId)) continue;
    seen.add(c.optionId);
    out.push(c);
  }
  return out;
}

function leadOf(st: State37, screen: OptionCard[], focus?: string): OptionCard | undefined {
  const by = (id?: string) => (id ? screen.find((c) => c.optionId === id) : undefined);
  return by(focus) ?? by(st.offer?.optionId) ?? by(st.aloud?.[0]) ?? screen[0];
}

function highlight(st: State37, o: TalkCtx, card: OptionCard, text: string, intent: string, chips = ["Order this", "Something else"]): Talk {
  st.offer = { optionId: card.optionId, turn: o.turn };
  st.aloud = [card.optionId];
  st.lastReply = text;
  return { reply: { text, spoken: spoken(text), highlight: card.optionId, suggestions: chips }, intent };
}

const ONE_PICK_MORE = /^(?:ok |okay |so |hmm )?(?:you (?:pick|choose|decide)(?: one)?(?: for me)?|pick (?:one|something|any one|anyone) for me|pick one|choose (?:one|for me)|which (?:one )?(?:do|would) you (?:suggest|recommend|pick|choose)|what do you (?:suggest|recommend)|aap batao|tum batao|aap hi chuno|aap decide karo|which one is (?:the )?best|which is (?:the )?best)(?: please| pls)?$/;

const SUPERLATIVE: Array<{ re: RegExp; by: (ctx: PlanContext, c: OptionCard) => number; say: string; sayHi: string }> = [
  { re: /\b(?:cheapest|least expensive|lowest price|sabse sasta|sasta kaunsa|sabse kam)\b/, by: (_c, c) => c.bill.grandTotalPaise, say: "the cheapest", sayHi: "sabse sasta" },
  { re: /\b(?:mildest|least spicy|sabse kam teekha)\b/, by: (ctx, c) => dishOf(ctx, c)?.spiceLevel ?? 9, say: "the mildest", sayHi: "sabse kam teekha" },
  { re: /\b(?:fastest|quickest|nearest|closest|soonest|sabse jaldi|sabse paas)\b/, by: (_c, c) => c.eta.maxMinutes, say: "the quickest to reach you", sayHi: "sabse jaldi" },
  { re: /\b(?:best rated|highest rated|top rated|most rated)\b/, by: (ctx, c) => -(dishOf(ctx, c)?.rating ?? 0), say: "the best rated", sayHi: "sabse acchi rating wala" },
  { re: /\b(?:most popular|most ordered|sabse popular)\b/, by: (ctx, c) => -(dishOf(ctx, c)?.ordersThisWeek ?? 0), say: "the most ordered", sayHi: "sabse zyada order hone wala" },
];

const SORT: Array<{ re: RegExp; key: (ctx: PlanContext, c: OptionCard) => number; say: string }> = [
  { re: /\b(?:by|on) (?:rating|ratings|stars)\b|\b(?:best|highest|top) rated first\b/, key: (ctx, c) => -(dishOf(ctx, c)?.rating ?? 0), say: "by rating, highest rated first" },
  { re: /\b(?:by|on) (?:price|cost)\b|\bcheapest first\b|\blow to high\b/, key: (_c, c) => c.bill.grandTotalPaise, say: "by price" },
  { re: /\b(?:by|on) (?:distance|time|delivery time|eta|speed)\b|\b(?:nearest|fastest|quickest) first\b/, key: (_c, c) => c.eta.maxMinutes, say: "by delivery time" },
  { re: /\b(?:by|on) (?:popularity|orders)\b|\bmost (?:popular|ordered) first\b/, key: (ctx, c) => -(dishOf(ctx, c)?.ordersThisWeek ?? 0), say: "by popularity" },
];

/** A price said as the pick ("the 165 burger is fine", "the 272 one"). */
function byPrice(t: string, screen: OptionCard[]): OptionCard | undefined {
  const m = /^(?:ok(?:ay)?,? |yes,? |haan,? |so,? )?(?:the |that |wo |woh )?(?:₹|rs |rs\.)?(\d{2,4})(?: rupees?| rs| ka| wala| wali| rupee wala)? ?([a-z]+ )?(?:one |wala |wali )?(?:is fine|is ok|is okay|is good|works|will do|please|chalega|de do|dedo|order kar do|it is|then)?$/.exec(t);
  if (!m) return undefined;
  const n = Number(m[1]);
  const hits = screen.filter((c) => Math.round(c.bill.grandTotalPaise / 100) === n || Math.round(c.bill.itemTotalPaise / 100) === n);
  return hits.length === 1 ? hits[0] : undefined;
}

/** A dish by name anywhere near the customer (exact name words first). */
function findDish(ctx: PlanContext, name: string): Dish | undefined {
  const want = clean(name).replace(/^(?:the|a|an|this|that) /, "").replace(/s$/, "");
  if (!want) return undefined;
  let best: Dish | undefined;
  for (const k of kitchens(ctx))
    for (const d of ctx.tools.kitchenMenu(k.id)) {
      const n = clean(d.name.replace(/\([^)]*\)/g, " "));
      if (n === want || n === `${want}s`) return d;
      if (!best && want.split(" ").length >= 2 && n.includes(want)) best = d;
    }
  return best;
}

function servingLine(d: Dish, c: OptionCard | undefined, hi: boolean): string {
  const nm = d.name.replace(/\s*\([^)]*\)\s*$/, "");
  const from = c ? ` from ${placeName(c)}` : "";
  const portion = d.portion ? ` (${d.portion})` : "";
  if (hi) return `${nm}${from} ${d.serves} ${d.serves === 1 ? "insaan" : "logon"} ke liye hai${portion}.`;
  return `The ${nm} serves ${Math.max(1, d.serves)}${portion}${from ? `, ${from.trim()}` : ""}.`;
}


const SERVE_Q = /\b(?:serve|serves|serving|feeds|feed|for one or two|for 1 or 2|one person or two|kitne log|kitne logon|how many people|how many persons|portion size)\b/;
const DETAILS_Q = /\b(?:details?|tell me (?:more )?about|describe|what is the|what's the|whats the)\b/;
const NAME_SKIP = new Set(["box", "the", "and", "with", "of", "a", "pcs", "inch", "regular"]);

/** A card on screen the words name (most of its name words said, at least two). */
function namedOnScreen(t: string, screen: OptionCard[]): OptionCard | undefined {
  const said = new Set(t.split(" ").map((w) => w.replace(/s$/, "")));
  let best: { c: OptionCard; score: number } | undefined;
  for (const c of screen) {
    const ws = clean(dishName(c)).split(" ").filter((w) => !NAME_SKIP.has(w)).map((w) => w.replace(/s$/, ""));
    const hit = ws.filter((w) => said.has(w)).length;
    if (hit >= 2 && hit === ws.length && (!best || hit > best.score)) best = { c, score: hit };
  }
  return best?.c;
}

function detailsOf(ctx: PlanContext, st: State37, said: string, screen: OptionCard[], o: TalkCtx): Talk | undefined {
  const t = clean(said);
  const serving = SERVE_Q.test(t);
  if (!serving && !DETAILS_Q.test(t)) return undefined;
  const m = /(?:details? (?:of|about|on)|tell me (?:more )?about|describe) (?:the )?([a-z ]+?)(?: with ([a-z ]+?))?(?: is it\b.*| can you\b.*| please\b.*|$)/.exec(t);
  const phrase = m?.[1]?.replace(/\b(?:it|this|that|this one|that one|dish)\b/g, "").trim();
  const withWord = m?.[2]?.trim();
  let card = namedOnScreen(phrase && phrase.split(" ").length >= 2 ? phrase : t, screen);
  const tools = ctx.tools;
  if (!card && phrase && phrase.split(" ").length >= 2 && readMessage(phrase).foods.length) {
    // The dish named, found on the menu: every word of the name said, safe for this customer, in the diet asked.
    const want = phrase.split(" ").map((w) => w.replace(/s$/, ""));
    const hits: Array<{ d: Dish; rid: string }> = [];
    // Through search (so the dish can be carted), open kitchens only; safety filters are the tools' own.
    for (const h of tools.searchMenu({ text: phrase, limit: 50 })) {
      const d = h.dish;
      const ws = clean(d.name.replace(/\([^)]*\)/g, " ")).split(" ").map((w) => w.replace(/s$/, ""));
      if (want.every((w) => ws.includes(w)) && d.available && isSafe(d, tools.customer, tools.state)) hits.push({ d, rid: h.restaurant.id });
    }
    const r = st.req;
    const fits = (d: Dish) => !(r.diet === "veg" && d.diet !== "veg") && !(r.diet === "non_veg" && d.diet !== "non_veg");
    // The dish as named first (fewest extra words in its name), then in budget, then rating.
    const extra = (d: Dish) => clean(d.name.replace(/\([^)]*\)/g, " ")).split(" ").filter((w) => !want.includes(w.replace(/s$/, ""))).length;
    const ranked = hits.filter((h) => fits(h.d)).sort((a, b) => {
      const inA = r.maxPaise === undefined || a.d.pricePaise <= r.maxPaise ? 0 : 1;
      const inB = r.maxPaise === undefined || b.d.pricePaise <= r.maxPaise ? 0 : 1;
      return extra(a.d) - extra(b.d) || inA - inB || (b.d.rating ?? 0) - (a.d.rating ?? 0) || a.d.id.localeCompare(b.d.id);
    });
    for (const h of ranked) {
      try {
        const q = tools.quote(tools.buildCart(h.rid, [{ dishId: h.d.id, qty: 1 }]).id);
        const c = tools.hydrateOption(q.id, h.d.name, "");
        const why = breaks(ctx, { exclude: r.exclude, diet: r.diet }, c).filter((b) => b !== "subject" && b !== "rating");
        if (why.length) continue;
        card = c;
        const s = tools.state;
        s.lastCards = [...((s.lastCards ?? []) as OptionCard[]), c];
        s.lastOptionIds = [c.optionId];
        st.screen = [c.optionId];
        st.view = "dishes";
        if (!st.shownDishes.includes(h.d.id)) st.shownDishes.push(h.d.id);
        break;
      } catch {
        // that kitchen can't take it now: the next one
      }
    }
    if (!card) return undefined;
  }
  // "What is this, tell me more about it" with a card's sheet open: that card.
  if (!card && o.focus && !phrase) card = screen.find((c) => c.optionId === o.focus);
  if (!card) {
    if (!serving) return undefined;
    card = leadOf(st, screen, o.focus);
    if (!card) return undefined;
  }
  const d = dishOf(ctx, card);
  if (!d) return undefined;
  const bits: string[] = [];
  if (serving) bits.push(servingLine(d, card, o.hi).replace(/\.$/, ""));
  const desc = d.description?.trim().replace(/\.$/, "");
  if (desc) bits.push(serving ? desc.charAt(0).toLowerCase() + desc.slice(1) : `${cap(theDish(card))}: ${desc.charAt(0).toLowerCase()}${desc.slice(1)}`);
  else if (!serving) bits.push(`${cap(theDish(card))}, ${factsOf(ctx, card)}`);
  let text = `${bits.join("; ")}.`;
  const notes: string[] = [];
  if (st.req.maxPaise !== undefined && card.bill.grandTotalPaise > st.req.maxPaise) notes.push(`it's ${RS(card.bill.grandTotalPaise)}, over your ${RS(st.req.maxPaise)} budget`);
  if (withWord && !new RegExp(`\\b${withWord.replace(/s$/, "")}`, "i").test(`${d.name} ${d.description ?? ""}`)) notes.push(`it has no ${withWord}`);
  if (notes.length) text += ` ${cap(notes.join(", and "))}.`;
  text += o.hi ? " Mangwa doon?" : " Shall I get it?";
  // A card described from its open sheet stays where it is (highlighted); a dish found by name is shown as the one
  // card, offered, so "order it" is that dish.
  if (o.focus === card.optionId) {
    st.offer = { optionId: card.optionId, turn: o.turn };
    st.aloud = [card.optionId];
    st.lastReply = text;
    return { reply: { text, spoken: spoken(text), highlight: card.optionId, suggestions: ["Order this", "Something else"] }, intent: "question" };
  }
  const s0 = ctx.tools.state;
  if (!((s0.lastCards ?? []) as OptionCard[]).some((c) => c.optionId === card!.optionId)) s0.lastCards = [...((s0.lastCards ?? []) as OptionCard[]), card];
  s0.lastOptionIds = [card.optionId];
  st.screen = [card.optionId];
  st.view = "dishes";
  st.offer = { optionId: card.optionId, turn: o.turn };
  st.aloud = [card.optionId];
  st.lastReply = text;
  return { reply: { text, spoken: spoken(text), options: [card], pick: card.optionId, suggestions: ["Order this", "Something else"] }, intent: "question" };
}

/** Several yes/no questions about the card in play, answered part by part (never a pick). */
function factQuestions(ctx: PlanContext, st: State37, said: string, screen: OptionCard[], o: TalkCtx): Talk | undefined {
  if (o.busy || !screen.length) return undefined;
  const t = clean(said);
  if (!/^(?:does|do|is|has|will|can)\b/.test(t)) return undefined;
  const has = /\b(?:have|has|contain|contains|come with) (?:a |any |some )?([a-z]+)\b/.exec(t)?.[1];
  const rate = /\b(\d(?:\.\d)?) ?(?:\+|plus|star|stars|rated|rating)|\brated (?:above |over )?(\d(?:\.\d)?)/.exec(said.toLowerCase());
  const under = /\b(?:under|below|less than|within) (?:₹|rs\.? ?)?(\d{2,5})\b/.exec(t);
  const parts = [has, rate, under].filter(Boolean).length;
  if (parts < 2) return undefined;
  const card = leadOf(st, screen, o.focus)!;
  const d = dishOf(ctx, card);
  if (!d) return undefined;
  const nm = d.name.replace(/\s*\([^)]*\)\s*$/, "");
  const bits: string[] = [];
  let allYes = true;
  if (has) {
    const yes = new RegExp(`\\b${has.replace(/s$/, "")}`, "i").test(`${d.name} ${d.description ?? ""}`);
    allYes &&= yes;
    bits.push(yes ? `yes, it has ${has}` : `the menu doesn't list ${has} in it`);
  }
  if (rate) {
    const floor = Number(rate[1] ?? rate[2]);
    const yes = (d.rating ?? 0) >= floor;
    allYes &&= yes;
    bits.push(d.rating === undefined ? "it has no rating yet" : yes ? `it's rated ${d.rating.toFixed(1)}, so ${floor} plus` : `it's rated ${d.rating.toFixed(1)}, under ${floor}`);
  }
  if (under) {
    const cap0 = Number(under[1]) * 100;
    const yes = card.bill.grandTotalPaise <= cap0;
    allYes &&= yes;
    bits.push(yes ? `and ${RS(card.bill.grandTotalPaise)} is under ₹${under[1]}` : `and ${RS(card.bill.grandTotalPaise)} is over ₹${under[1]}`);
  }
  const text = `The ${nm} from ${placeName(card)}: ${bits.join(", ")}. ${allYes ? "Shall I get it?" : "Want one that fits all of that?"}`;
  st.offer = allYes ? { optionId: card.optionId, turn: o.turn } : undefined;
  st.aloud = [card.optionId];
  st.lastReply = text;
  return { reply: { text, spoken: spoken(text), highlight: card.optionId, answer: { kind: "ingredient", dishId: d.id, restaurantId: card.restaurant.id, verdict: allYes ? "yes" : "no" }, suggestions: allYes ? ["Order this", "Something else"] : ["Show me more", "Something else"] }, intent: "question" };
}

export function talk37(ctx: PlanContext, said: string, o: TalkCtx): Talk | undefined {
  const st = state37(ctx.tools.state);
  // The dish on the table before this turn (talkAfter37 says it when a mood moves away from it).
  (st as State37 & { talkPrev?: string }).talkPrev = st.view === "dishes" ? st.req.dish : undefined;
  const t = clean(stripGreeting(said).text);
  if (!t) return undefined;
  const screen = o.screen;
  if (UNSURE.test(t) && screen.length >= 2 && !o.busy) {
    // The chips are positions, so the two named are the first two on screen.
    const a = screen[0]!;
    const b = screen[1]!;
    const cheaper = b.bill.grandTotalPaise < a.bill.grandTotalPaise;
    const text = `${cap(theDish(a))} is the best fit, ${factsOf(ctx, a)}; ${theDish(b)} is ${cheaper ? `cheaper at ${RS(b.bill.grandTotalPaise)}` : `also good, ${factsOf(ctx, b)}`}. Which one sounds better?`;
    st.aloud = [a.optionId, b.optionId];
    st.offer = undefined;
    st.lastReply = text;
    return { reply: { text, spoken: spoken(text), suggestions: ["The first one", "The second one", "Something else"] }, intent: "unsure" };
  }
  // "I am just ordering for myself, not for anyone else": one plate, the same cards.
  if (/\b(?:just |only )?(?:for (?:myself|me alone|just me|only me|one person)|ordering for (?:myself|me))\b/.test(t) && !readMessage(said).foods.length && screen.length && !o.busy) {
    const lead = screen[0]!;
    const text = o.hi ? `Theek hai, sirf aapke liye, ek plate. ${cap(theDish(lead))} sabse upar hai, ${factsOf(ctx, lead)}. Kaunsa chalega?` : `Got it, one plate, just for you. ${cap(theDish(lead))} leads, ${factsOf(ctx, lead)}. Which one do you like?`;
    st.aloud = screen.slice(0, 2).map((c) => c.optionId);
    st.offer = undefined;
    st.lastReply = text;
    return { reply: { text, spoken: spoken(text), options: screen, pick: lead.optionId, suggestions: ["Order the first one", "Show me more"] }, intent: "one_plate" };
  }
  // "A healthy one" with a kind on screen: the menu has no nutrition data, so it is said, and the kind stays.
  if (/^(?:a |the |something |kuch )?(?:healthy|healthier|healthy wala|healthy one|healthier one)(?: one| option| wala)?(?: please)?$/.test(t) && screen.length && !o.busy) {
    const lead = screen[0]!;
    const text = o.hi ? `Menu mein nutrition data nahi hai, toh healthy ki guarantee nahi de sakta. ${cap(theDish(lead))} sabse upar hai, ${factsOf(ctx, lead)}. Kaunsa chalega?` : `I can't vouch for healthy: the menu has no nutrition data. ${cap(theDish(lead))} leads, ${factsOf(ctx, lead)}. Which one do you like?`;
    st.aloud = screen.slice(0, 2).map((c) => c.optionId);
    st.offer = undefined;
    st.lastReply = text;
    return { reply: { text, spoken: spoken(text), options: screen, pick: lead.optionId, suggestions: ["Order the first one", "Show me more"] }, intent: "healthy" };
  }
  // "Which one has more protein?": compared from what the menu lists; never a new search.
  const nutri = /\bwhich (?:one |of these )?(?:has|have|is) (?:the )?(?:more|most|highest|max|maximum|less|least|lower|lowest) (protein|fibre|fiber|calories|kcal)\b/.exec(t);
  if (nutri && screen.length && !o.busy) {
    const key = nutri[1] === "fiber" ? "fibre" : nutri[1] === "kcal" ? "calories" : nutri[1]!;
    const most = !/\b(?:less|least|lower|lowest)\b/.test(t);
    const re = key === "calories" ? /(\d+)\s*(?:kcal|cal|calories)\b/i : new RegExp(`(\\d+(?:\\.\\d+)?)\\s*g\\s*(?:of\\s*)?${key === "fibre" ? "fib(?:re|er)" : key}`, "i");
    const val = (c: OptionCard) => {
      const m = re.exec(dishOf(ctx, c)?.description ?? "");
      return m ? Number(m[1]) : undefined;
    };
    const known = screen.filter((c) => val(c) !== undefined);
    if (known.length) {
      const best = [...known].sort((a, b) => (most ? val(b)! - val(a)! : val(a)! - val(b)!) || a.bill.grandTotalPaise - b.bill.grandTotalPaise)[0]!;
      const unit = key === "calories" ? " kcal" : ` g ${key}`;
      const others = known.length < screen.length ? ` The others don't list ${key} on the menu.` : "";
      const text = `${cap(theDish(best))} lists the ${most ? "most" : "least"}, ${val(best)}${unit}, ${RS(best.bill.grandTotalPaise)}.${others} Shall I get it?`;
      return highlight(st, o, best, text, "compare");
    }
    const lead = leadOf(st, screen, o.focus)!;
    const text = `None of these list ${key} on the menu, so I can't compare them. ${cap(theDish(lead))} is the best fit for what you asked, ${factsOf(ctx, lead)}.`;
    return highlight(st, o, lead, text, "compare");
  }
  // A second turn-down in a row ("no, not that either"): what is on screen goes, and one fresh question, no third guess.
  if (/^(?:no+|nope|nah)?,? ?(?:not (?:that|this|these|those)(?: one)? either|neither(?: of (?:these|them))?|none of (?:these|them) either|not these either)$/.test(t) && st.view === "dishes" && !o.busy) {
    const d37 = (ctx.tools.state as { d37?: { dismissed: string[]; streak: number; last?: { replacementId?: string } } }).d37 ??= { dismissed: [], streak: 0 };
    // "That" is the fresh card the last Not this brought, else the card in play.
    const gone = screen.find((c) => c.optionId === d37.last?.replacementId) ?? leadOf(st, screen, o.focus);
    for (const x of gone?.dishes ?? []) if (!d37.dismissed.includes(x.dishId)) d37.dismissed.push(x.dishId);
    const text = o.hi ? "Theek hai, yeh bhi nahi. Kaisa kuch chahiye: crispy, halka, ya kuch aur?" : "Okay, not that either. What would hit the spot: something crispy, something light, or a different dish?";
    st.offer = undefined;
    st.aloud = [];
    st.lastReply = text;
    ctx.tools.state.lastOptionIds = [];
    st.screen = [];
    return { reply: { text, spoken: text, suggestions: ["Something crispy", "Something light", "Surprise me"] }, intent: "ask" };
  }
  // "Does it have paneer? Is it 4+ rated and under 300?": that card, each part yes or no, from its own data.
  const multi = factQuestions(ctx, st, said, screen, o);
  if (multi) return multi;
  if (hasNewFilter(said, st)) return undefined;
  const tools = ctx.tools;

  // "Why this?" with nothing on screen: a food question, answered with a question (never the food-only line).
  const why = whyAsk(said);
  if (why && o.busy) return undefined;
  if (why) {
    const tk = st as State37 & { talkWhy?: number };
    const n = tk.talkWhy = ((tk.talkWhy ?? -1) + 1) % 2;
    if (why.name) {
      const onScreen = screen.find((c) => clean(dishName(c)) === clean(why.name!) || clean(dishName(c)).includes(clean(why.name!).replace(/s$/, "")));
      if (onScreen) {
        const text = `${cap(theDish(onScreen))}: ${factsOf(ctx, onScreen, n)}.`;
        return highlight(st, o, onScreen, text, "why");
      }
      const d = findDish(ctx, why.name);
      const asked = why.name.replace(/\?+$/, "");
      if (!d) {
        const text = o.hi ? `${asked} paas mein nahi mila. Kya khana chahenge?` : `I can't find ${/^(?:the|a|an) /.test(asked) ? asked : `a ${asked}`} near you. What would you like instead?`;
        st.lastReply = text;
        return { reply: { text, spoken: text, suggestions: screen.length ? ["Order the first one", "Show me more"] : ["Something light", "Surprise me"] }, intent: "why" };
      }
      const s = tools.state;
      if (!isSafe(d, tools.customer, s)) {
        const banned = bannedAllergens(tools.customer, s);
        const al = d.allergens.filter((a) => banned.has(a));
        const reason = al.length ? `it has ${al.join(" and ").replace("tree_nut", "nuts")}` : d.diet !== "veg" && effectiveDiet(tools.customer, s) === "veg" ? "it isn't veg" : "it doesn't fit what you eat";
        const text = `I wouldn't pick ${d.name.replace(/\s*\([^)]*\)\s*$/, "")} for you: ${reason}. Want something like it that fits?`;
        st.lastReply = text;
        return { reply: { text, spoken: text, suggestions: ["Something else"] }, intent: "why" };
      }
      return undefined;
    }
    // A bare why about the card in play is the one path's own answer (it knows the mood's reason); only a why about
    // the open sheet's card, or with nothing on screen, is answered here.
    if (screen.length && !o.focus) return undefined;
    const card = leadOf(st, screen, o.focus);
    if (!card) {
      const text = o.hi ? "Abhi screen par kuch nahi hai. Kya khana chahenge?" : "Nothing's on your screen yet. What would you like to eat?";
      st.lastReply = text;
      return { reply: { text, spoken: text, suggestions: ["Something light", "Surprise me"] }, intent: "why" };
    }
    const facts = factsOf(ctx, card, n);
    const text = n ? `Because of its numbers: ${theDish(card)} is ${facts}.` : `${cap(theDish(card))}: ${facts}.`;
    return highlight(st, o, card, text, "why", ["Order this", "Show me more"]);
  }
  if (o.busy || !screen.length) return undefined;

  // "Why are these in this order?" right after a sort the customer chose: that sort.
  const sorted = (st as State37 & { talkSort?: { say: string; screen: string } }).talkSort;
  if (sorted && sorted.screen === st.screen.join(",") && /\bwhy\b.*\b(?:order|sorted|first|ranked|sequence)\b/.test(t)) {
    const lead = screen[0]!;
    const text = `You asked for them sorted ${sorted.say}, so ${theDish(lead)} comes first, ${factsOf(ctx, lead)}.`;
    st.lastReply = text;
    return { reply: { text, spoken: spoken(text), suggestions: ["Order the first one", "Show me more"] }, intent: "why_order" };
  }
  // "You pick", "which one should I try?", "just give me one": one card on screen, named with its numbers.
  const kind = onePickKind(t);
  if (kind === "pick" || kind === "screen" || ONE_PICK_MORE.test(t)) {
    const card = leadOf(st, screen, o.focus)!;
    const text = o.hi ? `Main ${dishName(card)} (${placeName(card)}) lunga: ${factsOf(ctx, card)}. Mangwa doon?` : `I'd go with ${theDish(card)}: ${factsOf(ctx, card)}. Shall I get it?`;
    return highlight(st, o, card, text, "one_pick");
  }

  // "Which is cheapest / mildest / fastest?": every card in the thread, not only this page.
  if (/\b(?:which|kaunsa|konsa|kaun sa|what'?s|whats)\b/.test(t) || /^sabse \w+ (?:kaunsa|konsa)/.test(t)) {
    for (const s of SUPERLATIVE) {
      if (!s.re.test(t)) continue;
      const all = threadCards(ctx, st);
      if (!all.length) break;
      const best = [...all].sort((a, b) => s.by(ctx, a) - s.by(ctx, b) || a.bill.grandTotalPaise - b.bill.grandTotalPaise)[0]!;
      const extra = s.say === "the quickest to reach you" ? `, about ${best.eta.minMinutes}–${best.eta.maxMinutes} minutes` : "";
      const text = o.hi ? `${dishName(best)} (${placeName(best)}) ${s.sayHi} hai, ${RS(best.bill.grandTotalPaise)}${extra}. Yahi mangwa doon?` : `${cap(theDish(best))} is ${s.say} here, ${RS(best.bill.grandTotalPaise)}${extra}. Shall I get it?`;
      return highlight(st, o, best, text, "compare");
    }
  }

  // "Sort by rating", "cheapest first": the same cards in that order.
  if (/\b(?:sort|order|arrange|rank|list|show)\b/.test(t) && !/\b(?:more|other|another|new)\b/.test(t)) {
    for (const s of SORT) {
      if (!s.re.test(t)) continue;
      const sorted = [...screen].sort((a, b) => s.key(ctx, a) - s.key(ctx, b) || a.bill.grandTotalPaise - b.bill.grandTotalPaise);
      st.screen = sorted.map((c) => c.optionId);
      st.aloud = sorted.slice(0, 2).map((c) => c.optionId);
      st.offer = undefined;
      tools.state.lastOptionIds = st.screen;
      const lead = sorted[0]!;
      (st as State37 & { talkSort?: { say: string; screen: string } }).talkSort = { say: s.say, screen: st.screen.join(",") };
      const text = `Sorted ${s.say}: ${theDish(lead)} leads, ${factsOf(ctx, lead)}. Which one do you like?`;
      st.lastReply = text;
      return { reply: { text, spoken: spoken(text), options: sorted, pick: lead.optionId, suggestions: ["Order the first one", "Show me more"] }, intent: "sort" };
    }
  }

  // "Details of the mini veg biryani, is it for one or two?": the dish the customer named (on screen, else found on the
  // menu and shown as one card), its size first when asked, then what it is from the menu. Never the card in play when
  // a different dish was named.
  const det = detailsOf(ctx, st, said, screen, o);
  if (det) return det;

  // "Is it for one or two?", "how many people does it serve?": the card in play, from its own data.
  if (/\b(?:serve|serves|serving|feeds|feed|for one or two|for 1 or 2|kitne log|kitne logon|how many people|how many persons|portion size)\b/.test(t)) {
    const card = leadOf(st, screen, o.focus);
    const named = screen.find((c) => t.includes(clean(dishName(c))));
    const c = named ?? card;
    const d = c ? dishOf(ctx, c) : undefined;
    if (c && d) {
      const text = `${servingLine(d, c, o.hi)} ${o.hi ? "Mangwa doon?" : "Shall I get it?"}`;
      return highlight(st, o, c, text, "question");
    }
  }

  // "Isme aur kya hai?", "what else is in it?": the menu's own description, or an honest "the menu doesn't say".
  if (/^(?:isme|ismein|is me|is mein|iske andar) (?:aur )?kya (?:kya )?(?:hai|hota hai|daala hai|dala hai)$|^what(?:'s| is)? (?:else )?(?:is )?in (?:it|this|that)$|^what else is in (?:it|this|that)$|^what does it (?:have|come with)$|^what(?:'s| is) inside$/.test(t)) {
    const offered = o.focus ?? (st.offer && screen.some((c) => c.optionId === st.offer!.optionId) ? st.offer.optionId : undefined);
    if (!offered && screen.length >= 2) {
      const [a, b] = [screen.find((c) => c.optionId === st.aloud?.[0]) ?? screen[0]!, screen.find((c) => c.optionId === st.aloud?.[1]) ?? screen[1]!];
      const text = `Which one: ${theDish(a)}, or ${theDish(b)}?`;
      st.aloud = [a.optionId, b.optionId];
      st.lastReply = text;
      return { reply: { text, spoken: text, suggestions: ["The first one", "The second one"] }, intent: "which_one" };
    }
    const card = leadOf(st, screen, o.focus)!;
    const d = dishOf(ctx, card);
    if (d) {
      const desc = d.description?.trim().replace(/\.$/, "");
      const text = desc ? `The menu lists ${theDish(card)} as ${desc.charAt(0).toLowerCase()}${desc.slice(1)}. Shall I get it?` : `The menu doesn't list what's in ${theDish(card)}, so I can't say. Want to ask about something else?`;
      return highlight(st, o, card, text, "question");
    }
  }

  // "What about the chicken one?", "is the mutton one spicy?": a card on screen by a word in its name, never a dish
  // off the screen. Several match: which one, by name.
  const wordOne = /^(?:what about|how about|and|tell me about|whats|what's|is|kya)? ?(?:the )?([a-z]+(?: [a-z]+)?) (?:one|wala|wali)( (?:spicy|teekha|hot)(?: hai)?)?(?: kaisa hai| kaisa)?$/.exec(t);
  if (wordOne && !wordOne[1]!.split(" ").some((x) => FLAVOUR_SKIP.test(x)) && /^(?:what|how|and|tell|is|kya)\b/.test(t)) {
    const w = wordOne[1]!;
    const hits = screen.filter((c) => clean(dishName(c)).split(" ").some((x) => x.startsWith(w.split(" ")[0]!)) && (w.split(" ").length === 1 || clean(dishName(c)).includes(w)));
    if (hits.length === 1) {
      const c = hits[0]!;
      const d = dishOf(ctx, c);
      const heat = d ? HEAT[Math.max(0, Math.min(4, d.spiceLevel))]! : "";
      const text = wordOne[2] ? `${cap(theDish(c))} is ${heat}, ${RS(c.bill.grandTotalPaise)}. Shall I get it?` : `${cap(theDish(c))}: ${factsOf(ctx, c)}, ${heat}. Shall I get it?`;
      return highlight(st, o, c, text, "question");
    }
    if (!hits.length && (readMessage(w).foods.length || /^(?:chicken|mutton|lamb|fish|prawn|egg|paneer|veg|mushroom|tofu|beef|pork|keema)$/.test(w))) {
      const kind = st.req.dish ? st.req.dish.replace(/_/g, " ") : "dish";
      const text = o.hi ? `Screen par koi ${w} wala nahi hai. ${cap(w)} ${kind} dikhaun?` : `None of the cards on your screen is a ${w} ${kind}. Want to see ${w} ones?`;
      st.lastReply = text;
      return { reply: { text, spoken: text, suggestions: [`${cap(w)} ${kind}`, "Something else"] }, intent: "question" };
    }
    if (hits.length >= 2) {
      const [a, b] = hits;
      const text = `Which one: ${theDish(a!)}, or ${theDish(b!)}?`;
      st.aloud = [a!.optionId, b!.optionId];
      st.offer = undefined;
      st.lastReply = text;
      return { reply: { text, spoken: text, suggestions: [cap(dishName(a!)), cap(dishName(b!))] }, intent: "which_one" };
    }
  }

  // "The 165 burger is fine": that card, if it still fits every filter.
  const priced = byPrice(t, screen);
  if (priced && breaks(ctx, st.req, priced).length === 0) return { order: priced, intent: "select" };

  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// After the one path: a count the customer asked for.
// ---------------------------------------------------------------------------------------------------------------

const OPENERS = /^(?:Here's what I have\.|Have a look at these\.|Here are the options\.)\s+/;

export function talkAfter37(ctx: PlanContext, said: string, reply: AgentReply): AgentReply {
  const st = state37(ctx.tools.state);
  // A line about cards never opens a reply that shows none ("why this?" asked again).
  if (!reply.options?.length && OPENERS.test(reply.text)) {
    const text = reply.text.replace(OPENERS, "");
    st.lastReply = text;
    reply = { ...reply, text, spoken: (reply.spoken ?? reply.text).replace(OPENERS, "") };
  }
  // A line we couldn't read with dishes on screen: the chips continue those dishes (never the mood chips).
  if (!reply.options?.length && st.view === "dishes" && st.screen.length && /\b(?:one of these|Pick one on screen|inmein se|in mein se)\b/i.test(reply.text)) {
    reply = { ...reply, suggestions: st.screen.length >= 2 ? ["The first one", "Show me more"] : ["Order this", "Show me more"] };
  }
  const opts = reply.options;
  // "Something lighter" with biryani on the table: if the cards are other food, the reply says the dish isn't light.
  const prev = (st as State37 & { talkPrev?: string }).talkPrev;
  (st as State37 & { talkPrev?: string }).talkPrev = undefined;
  if (prev && opts?.length && /\b(?:light|lighter|halka|halki|healthy|healthier)\b/i.test(said)) {
    const word = prev.replace(/_/g, " ");
    const stem = word.replace(/s$/, "");
    const off = opts.every((c) => !clean(dishName(c)).includes(stem));
    if (off && !new RegExp(stem, "i").test(reply.text)) {
      const head = `${cap(word)} isn't a light dish, so these are lighter.`;
      reply = { ...reply, text: `${head} ${reply.text}`, spoken: `${head} ${reply.spoken ?? reply.text}` };
      st.lastReply = reply.text;
    }
  }
  if (!opts?.length || reply.more) return reply;
  const ask = countOf(said);
  const n = ask?.order && /\b(?:just|only|sirf|bas)\s+(?:one|1|ek)\b/i.test(said) ? 1 : ask && !ask.order ? ask.count : undefined;
  if (!n || n >= opts.length) return reply;
  const keep = opts.slice(0, n);
  const dropped = new Set(opts.slice(n).flatMap((c) => c.dishes.map((d) => d.dishId)));
  st.shownDishes = st.shownDishes.filter((id) => !dropped.has(id));
  st.screen = keep.map((c) => c.optionId);
  st.aloud = st.aloud?.filter((id) => st.screen.includes(id));
  ctx.tools.state.lastOptionIds = st.screen;
  if (n === 1) {
    const c = keep[0]!;
    st.offer = { optionId: c.optionId, turn: st.turn };
    st.aloud = [c.optionId];
    const text = `${cap(theDish(c))}: ${factsOf(ctx, c)}. Shall I get it?`;
    st.lastReply = text;
    return { ...reply, text, spoken: spoken(text), options: keep, pick: c.optionId, runnerUps: undefined, suggestions: ["Order this", "Show me more"] };
  }
  return { ...reply, options: keep, runnerUps: reply.runnerUps?.filter((id) => st.screen.includes(id)) };
}
