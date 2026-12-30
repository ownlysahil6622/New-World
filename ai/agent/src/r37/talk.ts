// Round 37 talk (Carmack): the understanding layer around the one path. Three entry points, called from src/index.ts:
//   talkWords37: rewrites what was said into words the r37 path already reads (misheard dishes, "bored of X").
//   talk37: answers screen talk before the r37 search ("you pick", "which is cheapest", "the 165 burger is fine").
//   talkAfter37: adjusts the r37 reply (a count asked for, "why this?" with nothing on screen).
// Each returns undefined (or the reply unchanged) when nothing matches, so the one path is untouched.
// Rules kept here: never ahead of a new diet, allergy or exclusion; an order only for a card that passes verify; one or
// two sentences, the kitchen named, "N rupees" when spoken, at most one question; same words + same state = same reply.
import type { AgentReply, Dish, OptionCard } from "@newworld/orders/types";
import type { PlanContext } from "../rules.ts";
import { isSafe, effectiveDiet, bannedAllergens, spendPaise } from "../guard.ts";
import { addOnOf } from "../edit.ts";
import { addOnCard37 } from "./cardask.ts";
import { whyAsk } from "../convo.ts";
import { countOf, onePickKind, stripGreeting } from "../advisor.ts";
import { kitchens } from "./filter.ts";
import { readMessage } from "./understand.ts";
import { breaks } from "./verify.ts";
import { chatOk, namedDish37, safe37 } from "./safety37.ts";
import { state37, type State37 } from "./state.ts";
import { dishName, placeName } from "./reply.ts";

export interface TalkCtx { now: Date; turn: number; screen: OptionCard[]; focus?: string; hi: boolean; busy: boolean }
export interface Talk { reply?: AgentReply; order?: OptionCard; intent: string }

const HEAT = ["not spicy", "mild", "medium spicy", "spicy", "very spicy"];
const RS = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
const spoken = (t: string) => t.replace(/₹(\d[\d,]*)/g, (_, n: string) => `${n.replace(/,/g, "")} rupees`);
const clean = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'₹ ]+/g, " ").replace(/\s+/g, " ").trim();
const theDish = (c: OptionCard) => `the ${dishName(c)} from ${placeName(c)}`;
const ORD_AT: Record<string, number> = { first: 0, "1st": 0, second: 1, "2nd": 1, third: 2, "3rd": 2, fourth: 3, "4th": 3, fifth: 4, "5th": 4, sixth: 5, "6th": 5, last: -1 };
const o_hi = (text: string) => /^Isse /.test(text);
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
  // A known misspelling is fixed as is, at any length, keeping the commas (they split the foods); a one-letter guess
  // only in a short line, and only when it finds a food the words alone did not.
  let raw = said;
  for (const [re, w] of SPELL) raw = raw.replace(new RegExp(re.source, "gi"), w);
  if (raw !== said) return raw;
  const words = clean(said).split(" ");
  if (!words.length || words.length > 8) return undefined;
  const text = ` ${clean(said)} `;
  const v = vocab(ctx);
  const out = text.trim().split(" ").map((w) => {
    if (w.length < 5 || v.has(w) || COMMON.test(w) || ENGLISH.test(w) || HINGLISH.test(w) || /\d/.test(w)) return w;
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

// Everyday English words a one-letter guess must never turn into a dish ("makes" is not "cakes").
// Hinglish words a one-letter guess must never touch either ("alawa" is not "talawa").
const HINGLISH = /^(?:alawa|alaawa|alava|ilawa|siwa|siwaay|sivay|chhodke|chodke|chhod|bina|wale|waale|waali|mein|liye|saath|baad|pehle|kabhi|sirf|jaisa|jaise|waisa|zara|thoda|bilkul|zyada|jyada|matlab|accha|achha|bahut|bohot|lekin|isme|ismein|usme|wahan|yahan|abhi|kuch|kuchh|mangwa|mangwao|dikhao|batao|chahiye|chaiye|lagega|chalega|milega|milegi|hoga|hogi|karo|karna|khana|khaana|peena|wala|wali)$/;
const ENGLISH = /^(?:makes|make|made|bakes|takes|does|serve|serves|served|sells|sell|selling|gets|wants|needs|likes|loves|place|places|restaurant|restaurants|kitchen|kitchens|great|nearby|where|there|which|these|those|their|about|after|before|still|again|maybe|really|would|could|should|right|light|night|today|order|orders|tasty|taste|tastes|fresh|cheap|price|prices|deliver|delivery|quick|quickly|lunch|dinner|snack|snacks|craving|hungry|spicy|sweet|sweets|plain|bread|other|thing|things|something|anything|everything|please|thanks|thank|great|nice|good|better|best|worst|famous|popular)$/;
const FLAVOUR_SKIP = /^(?:first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|pehla|pehli|doosra|dusra|teesra|other|same|this|that|cheap|cheaper|cheapest|costly|expensive|spicy|spicier|less|mild|milder|hot|hotter|plain|classic|simple|regular|normal|small|smaller|big|bigger|half|full|large|quick|quicker|fast|faster|best|top|new|next|previous|right|good|nice|popular|veg|non|nonveg|another|only|just|one|ek|aur|any|some|it|more|which|what|this|that|these|those|my|your|his|her|same|healthy|healthier|light|lighter|protein)$/;

// The add-on over the budget asks "Add it anyway?" (index.ts, safety 10); a no keeps the main dish alone.
const ADD_ASK = /(?:Add it anyway|Phir bhi add karun)\?\s*$/;
const KEEP_MAIN = /^(?:no+|nope|nah|nahi|na)(?: thanks| thank you)?$|^(?:no+ |nope |nah |nahi )?(?:keep it|keep (?:it|the) (?:same|main|old one)|just (?:the )?(?:main|that|it|one|biryani)|leave it|skip (?:it|the dessert|that|the sweet)|without (?:it|that|the dessert)|rehne do|mat karo|nahi chahiye|don'?t add(?: it)?)(?: please| pls)?$/;
const SHOW_IT = /^(?:(?:yes|yeah|haan|ok|okay|sure) )?(?:show (?:it|me|me it|it to me)|dikhao|dikha do)(?: again| please| pls)?$/;
const lastText = (ctx: PlanContext): string => ((ctx.tools.state as { talk?: { lastText?: string } }).talk?.lastText ?? "");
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
  // "undr 1k", "under 1.5k": a budget in thousands, said as the figure.
  out = out.replace(/\b(?:undr|unde|udner)\b/gi, "under");
  out = out.replace(/\b(under|below|within|upto|up to|max|budget|tak|se kam)\s*(?:rs\.?\s*|₹\s*)?(\d{1,2}(?:\.\d)?)\s*k\b/gi, (_m, w: string, n: string) => `${w} ${Math.round(Number(n) * 1000)}`);
  // "under 200 4+" reads as two limits only with a word between them.
  out = out.replace(/\b(\d{2,5}) (\d(?:\.\d)?\+)/g, "$1, rated $2");
  return out;
}

export function talkWords37(ctx: PlanContext, said: string): string | undefined {
  const st = state37(ctx.tools.state);
  const t = clean(said);
  if (!t) return undefined;
  // The kitchen in play before this turn ("from that place" refers to it; talkAfter37 reads it).
  {
    const cards = ((ctx.tools.state.lastCards ?? []) as OptionCard[]);
    const id = st.offer?.optionId ?? st.aloud?.[0] ?? st.screen[0];
    (st as State37 & { talkKitchen?: string }).talkKitchen = st.view === "dishes" ? cards.find((c) => c.optionId === id)?.restaurant.id : undefined;
    (st as State37 & { talkKind?: string }).talkKind = st.view === "dishes" ? st.req.dish : undefined;
  }
  // "Which restaurant makes good momos?", "best place for biryani": the dish, best first (place lists stay as dishes,
  // Steve's ruling); the kitchen of the lead is "that place" next.
  const placeQ = /^(?:which|what) (?:restaurant|place|kitchen|shop|joint)s? (?:makes|make|does|do|has|have|serves|serve|sells|is best for|is good for)(?: the| a| really)? (?:best|good|great|nice|tasty|decent)? ?([a-z ]{3,25}?)(?: near me| around here| nearby| here)?$|^(?:the )?best (?:place|restaurant|kitchen) (?:for|to get) ([a-z ]{3,25}?)(?: near me| around here| nearby)?$/.exec(t);
  if (placeQ) {
    const dish = (placeQ[1] ?? placeQ[2] ?? "").trim();
    if (readMessage(dish).foods.length) return `best ${dish}`;
  }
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
  if (!s0.voice?.bill && !s0.m31?.stage && st.view === "dishes" && st.screen.length && /^(?:no+|nope|nah|nahi|na)(?: thanks| thank you)?$/.test(t) && !ADD_ASK.test(lastText(ctx))) return "not this one";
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
  if (st.view === "dishes" && /^(?:can you )?(?:make it|make that|i want it|get it) (?:bigger|larger|large|a bigger one)$|^(?:a )?bigger (?:one|portion|size)$/.test(t)) return readMessage(said).hi ? "bada wala" : "a bigger one";
  // "chocolate", then "cake": the flavour carries into the kind, when that flavour of that kind is on screen
  // ("Chocolate Overload Jar Cake"). A different kind with none on screen starts fresh ("chocolate", then "biryani").
  const fw = st.view === "dishes" && !st.req.dish ? (st.req.words ?? []).join(" ") : "";
  if (fw && t.split(" ").length <= 2) {
    const rm = readMessage(t);
    const k = rm.foods.length === 1 && !rm.sub?.length && !rm.exclude.length ? rm.foods[0]! : undefined;
    const has = k && st.screen.some((id) => {
      const c = ((ctx.tools.state.lastCards ?? []) as OptionCard[]).find((x) => x.optionId === id);
      const d = c && dishOf(ctx, c);
      return !!d && d.kind === k && clean(d.name).includes(fw);
    });
    if (has && !t.includes(fw)) return `${fw} ${t}`;
  }
  // "Why is this so slow. Just order the biryani": the last sentence, and the kind named is the one on screen, so it is
  // an order of the card in play (several cards and none offered: "which one?"), never a fresh search.
  const lastS = said.split(/[.!?]+/).map((x) => clean(x)).filter(Boolean).at(-1) ?? "";
  const jo = /^(?:ok |okay |so |just |please |pls )*(?:order|get|book|send)(?: me)? (?:the |that |this |a )?([a-z ]{3,30}?)(?: please| pls| now| already| then)?$/.exec(lastS);
  const s1 = ctx.tools.state as typeof ctx.tools.state & { voice?: { bill?: unknown }; m31?: { stage?: string } };
  if (jo && st.view === "dishes" && st.req.dish && st.screen.length && !s1.voice?.bill && !s1.m31?.stage) {
    const rm = readMessage(jo[1]!);
    if (rm.foods.length === 1 && rm.foods[0] === st.req.dish && !rm.sub?.length && !rm.diet && !rm.exclude.length) {
      const offered = st.offer && st.screen.includes(st.offer.optionId);
      return st.screen.length >= 2 && !offered ? "yes" : "order it";
    }
  }
  // "Kuch accha sa khana hai", "kuch accha khilao", "kuch tasty batao": hungry, said in Hinglish (and answered so).
  if (/^(?:mujhe |humko |hume )?kuch (?:accha|achha|acha|badhiya|tasty|mast|bhi)(?: sa| si)? (?:khana|khaana|khilao|khila do|batao|bataiye|suggest karo|order karna)(?: hai| chahiye| tha)?(?: yaar| bhai| please)?$/.test(t)) return "kuch khana chahiye";
  // "Sweet craving", "craving something sweet": a sweet, said plainly ("craving" is never a dish word).
  if (/^(?:i'?m |i am |i have a |having a )?(?:sweet|dessert|meetha) craving$|^(?:i'?m |i am )?craving (?:something |some |a )?(?:sweet|sweets|dessert|desserts|meetha)$/.test(t)) return "something sweet";
  // "Jo main hamesha mangata hoon", "mera usual": the usual, as the English ask the usual reader knows.
  if (/\b(?:jo|joh) (?:main|mai|mein|hum) (?:hamesha|humesha|aksar|roz|usually) (?:mangata|mangati|mangate|mangwata|mangwati|order karta|order karti|order karte|khata|khati|khate|leta|leti|lete) (?:hoon|hu|hun|hai|hain|hoo)\b|^(?:mera|meri|apna) (?:usual|regular|hamesha wala|roz wala)(?: wala)?(?: dikhao| chahiye| mangwa do| please)?$/.test(t)) return "whatever I normally get";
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


const ASK_FILL = /\b(?:i want|i'd like|give me|get me|show me|show|the|a|an|please|pls|ok|okay|actually|chahiye|dikhao|wala|one)\b/g;
function refusedAgain(ctx: PlanContext, st: State37, said: string, o: TalkCtx): Talk | undefined {
  const sf = safe37(ctx.tools.state);
  if (!sf.refused.length || o.busy) return undefined;
  const t = clean(said);
  if (/\b(?:no|not|don'?t|dont|never|nahi|mat|hata\w*|without|except|other than|but)\b/.test(t)) return undefined;
  const nd = namedDish37(ctx.tools, said);
  if (!nd) return undefined;
  const ids = nd.hits.map((d) => d.id).filter((id) => sf.refused.includes(id));
  if (!ids.length) return undefined;
  // Only the name asked for (fillers aside): a question about it is not an ask.
  const rest = t.replace(ASK_FILL, " ").replace(clean(nd.name), " ").replace(/\s+/g, " ").trim();
  if (rest || /\?/.test(said)) return undefined;
  const tools = ctx.tools;
  const r = st.req;
  // The lift: the turned-down list lets these through again (the guard's own avoidAllowed), and the chat's refusal goes.
  const s0 = tools.state as typeof tools.state & { avoidAllowed?: Set<string> };
  const before = { refused: [...sf.refused], allowed: new Set(s0.avoidAllowed ?? []) };
  s0.avoidAllowed ??= new Set();
  for (const id of ids) s0.avoidAllowed.add(id);
  sf.refused = sf.refused.filter((id) => !ids.includes(id));
  const undo = () => {
    sf.refused = before.refused;
    s0.avoidAllowed = before.allowed;
  };
  for (const h of tools.searchMenu({ text: nd.name, limit: 50 })) {
    if (!ids.includes(h.dish.id) || !h.dish.available || !isSafe(h.dish, tools.customer, tools.state)) continue;
    try {
      const c = tools.hydrateOption(tools.quote(tools.buildCart(h.restaurant.id, [{ dishId: h.dish.id, qty: 1 }]).id).id, h.dish.name, "");
      if (breaks(ctx, { exclude: r.exclude, diet: r.diet }, c).filter((b) => b !== "subject" && b !== "rating" && b !== "shown").length) continue;
      const s = tools.state;
      s.lastCards = [...((s.lastCards ?? []) as OptionCard[]), c];
      s.lastOptionIds = [c.optionId];
      st.screen = [c.optionId];
      st.view = "dishes";
      st.offer = { optionId: c.optionId, turn: o.turn };
      st.aloud = [c.optionId];
      const text = o.hi
        ? `Aapne pehle ${theDish(c).replace(/^the /, "")} ko mana kiya tha, par yeh raha: ${RS(c.bill.grandTotalPaise)}. Mangwa doon?`
        : `You turned down the ${dishName(c)} earlier, but here it is, from ${placeName(c)}, ${RS(c.bill.grandTotalPaise)}. Want it now?`;
      st.lastReply = text;
      return { reply: { text, spoken: spoken(text), options: [c], pick: c.optionId, suggestions: ["Order this", "Something else"] }, intent: "refused_again" };
    } catch {
      // that kitchen can't take it now: the next one
    }
  }
  undo();
  return undefined;
}

/** The best card for a dish phrase ("pizza", "chilli chicken"): every word of it in the name, safe, open, every chat
 * filter held (diet, exclusions, the no list, refused dishes); optionally from one kitchen. Rated first. */
function bestCard(ctx: PlanContext, st: State37, phrase: string, rid?: string, skip: string[] = [], not?: string): OptionCard | undefined {
  const tools = ctx.tools;
  const want = clean(phrase).split(" ").map((w) => w.replace(/s$/, "")).filter(Boolean);
  const r = st.req;
  const hits = tools.searchMenu({ text: phrase, limit: 50 }).filter((h) => {
    const ws = clean(h.dish.name.replace(/\([^)]*\)/g, " ")).split(" ").map((w) => w.replace(/s$/, ""));
    // A pair's other dish is its own card ("chilli chicken" is not the "Chilli Chicken with Hakka Noodles Box").
    const other = not ? clean(not).split(" ").map((w) => w.replace(/s$/, "")) : [];
    if (other.length && other.every((w) => ws.includes(w))) return false;
    return (!rid || h.restaurant.id === rid) && !skip.includes(h.dish.id) && want.every((w) => ws.includes(w)) && h.dish.available && isSafe(h.dish, tools.customer, tools.state) && chatOk(tools.state, h.dish) && (r.maxPaise === undefined || h.dish.pricePaise <= r.maxPaise);
  });
  // For a pair, the plainest name first ("Chilli Chicken" before "Chilli Chicken with Fried Rice Box").
  const extra = (d: Dish) => (not ? clean(d.name.replace(/\([^)]*\)/g, " ")).split(" ").filter((w) => !want.includes(w.replace(/s$/, ""))).length : 0);
  hits.sort((a, b) => extra(a.dish) - extra(b.dish) || (b.dish.rating ?? 0) - (a.dish.rating ?? 0) || (b.dish.ordersThisWeek ?? 0) - (a.dish.ordersThisWeek ?? 0) || a.dish.pricePaise - b.dish.pricePaise || a.dish.id.localeCompare(b.dish.id));
  for (const h of hits.slice(0, 8)) {
    try {
      const c = tools.hydrateOption(tools.quote(tools.buildCart(h.restaurant.id, [{ dishId: h.dish.id, qty: 1 }]).id).id, h.dish.name, "");
      if (breaks(ctx, { exclude: r.exclude, diet: r.diet, ...(r.maxPaise !== undefined ? { maxPaise: r.maxPaise } : {}) }, c).filter((b) => b !== "subject" && b !== "rating" && b !== "shown").length) continue;
      return c;
    } catch {
      // that kitchen can't take it now: the next one
    }
  }
  return undefined;
}

/** Kitchens that cook every one of the phrases (for "X and Y together"), best rated pair first. */
function pairKitchen(ctx: PlanContext, st: State37, a: string, b: string): [OptionCard, OptionCard] | undefined {
  const tools = ctx.tools;
  const ridsOf = (p: string) => new Set(tools.searchMenu({ text: p, limit: 50 }).map((h) => h.restaurant.id));
  const ra = ridsOf(a);
  for (const rid of [...ridsOf(b)].filter((x) => ra.has(x)).sort()) {
    const ca = bestCard(ctx, st, a, rid, [], b);
    const cb = ca && bestCard(ctx, st, b, rid, ca.dishes.map((d) => d.dishId), a);
    if (ca && cb) return [ca, cb];
  }
  return undefined;
}

function showTwo(ctx: PlanContext, st: State37, o: TalkCtx, a: OptionCard, b: OptionCard, text: string, intent: string): Talk {
  const s = ctx.tools.state;
  s.lastCards = [...((s.lastCards ?? []) as OptionCard[]), a, b];
  s.lastOptionIds = [a.optionId, b.optionId];
  st.screen = [a.optionId, b.optionId];
  st.view = "dishes";
  for (const c of [a, b]) for (const d of c.dishes) if (!st.shownDishes.includes(d.dishId)) st.shownDishes.push(d.dishId);
  st.aloud = [a.optionId, b.optionId];
  st.offer = undefined;
  st.lastReply = text;
  return { reply: { text, spoken: spoken(text), options: [a, b], pick: a.optionId, suggestions: ["The first one", "The second one", "Something else"] }, intent };
}

/** One kitchen with a main and a sweet this customer can have (best rated sweet first), as one card. */
function sweetDinner(ctx: PlanContext, st: State37): OptionCard | undefined {
  const tools = ctx.tools;
  const ok = (d: Dish) => d.available && isSafe(d, tools.customer, tools.state) && chatOk(tools.state, d);
  // A single sweet (not a party tub), best rated, then cheaper.
  const sweets = tools.searchMenu({ courses: ["dessert"], limit: 50 }).filter((h) => ok(h.dish) && h.dish.pricePaise <= 25000 && !/\b(?:tub|box of|party|500 ?ml|1 ?kg|family)\b/i.test(h.dish.name));
  sweets.sort((a, b) => (b.dish.rating ?? 0) - (a.dish.rating ?? 0) || a.dish.pricePaise - b.dish.pricePaise || a.dish.id.localeCompare(b.dish.id));

  const tried = new Set<string>();
  for (const sw of sweets) {
    const rid = sw.restaurant.id;
    if (tried.has(rid)) continue;
    tried.add(rid);
    if (tried.size > 12) break;
    // A dinner: a main or a combo, never a drink pack or a side.
    const mains = tools.kitchenMenu(rid).filter((d) => ok(d) && (d.course === "main" || d.course === "combo") && !/\b(?:juice|cleanse|smoothie|shake|pack for)\b/i.test(d.name)).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.id.localeCompare(b.id));
    for (const m of mains.slice(0, 4)) {
      try {
        // Found through search, as every carted dish must be (the guard's rule).
        if (!tools.searchMenu({ text: m.name.replace(/\s*\([^)]*\)\s*$/, ""), limit: 50 }).some((h) => h.dish.id === m.id)) continue;
        const c = tools.hydrateOption(tools.quote(tools.buildCart(rid, [{ dishId: m.id, qty: 1 }, { dishId: sw.dish.id, qty: 1 }]).id).id, `${m.name} + ${sw.dish.name}`, "");
        if (breaks(ctx, { exclude: st.req.exclude, diet: st.req.diet }, c).filter((b) => b !== "subject" && b !== "rating" && b !== "shown" && b !== "price").length) continue;
        return c;
      } catch {
        // not cartable now: the next
      }
    }
  }
  return undefined;
}

/** The best dish from one kitchen under every filter in force, of the kind asked (or the thread's kind), as a card. */
function fromKitchen(ctx: PlanContext, st: State37, rid: string, said: string): OptionCard | undefined {
  const tools = ctx.tools;
  const rm = readMessage(said);
  const kind = rm.foods[0] ?? (st as State37 & { talkKind?: string }).talkKind ?? st.req.dish;
  const r = st.req;
  const menu = tools.kitchenMenu(rid).filter((d) => d.available && isSafe(d, tools.customer, tools.state) && chatOk(tools.state, d) && !["drink", "side"].includes(d.course));
  const ofKind = kind ? menu.filter((d) => (d.kind ?? "") === kind || clean(d.name).includes(kind.replace(/_/g, " ").replace(/s$/, ""))) : menu;
  const pool = (ofKind.length ? ofKind : menu).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.ordersThisWeek ?? 0) - (a.ordersThisWeek ?? 0) || a.id.localeCompare(b.id));
  for (const d of pool.slice(0, 10)) {
    try {
      if (!tools.searchMenu({ text: d.name.replace(/\s*\([^)]*\)\s*$/, ""), limit: 50 }).some((h) => h.dish.id === d.id)) continue;
      const c = tools.hydrateOption(tools.quote(tools.buildCart(rid, [{ dishId: d.id, qty: 1 }]).id).id, d.name, "");
      const why = breaks(ctx, { exclude: r.exclude, diet: r.diet, ...(r.maxPaise !== undefined ? { maxPaise: r.maxPaise } : {}), ...(r.spice ? { spice: r.spice } : {}) }, c).filter((b) => b !== "subject" && b !== "rating" && b !== "shown");
      if (why.length) continue;
      return c;
    } catch {
      // not cartable now: the next
    }
  }
  return undefined;
}

export function talk37(ctx: PlanContext, said: string, o: TalkCtx): Talk | undefined {
  const st = state37(ctx.tools.state);
  // The dish on the table before this turn (talkAfter37 says it when a mood moves away from it).
  (st as State37 & { talkPrev?: string }).talkPrev = st.view === "dishes" ? st.req.dish : undefined;
  const t = clean(stripGreeting(said).text);
  if (!t) return undefined;
  const screen = o.screen;
  // A dish turned down by name, asked for again by its name ("Kanda Bhaji burger"): said plainly, shown, and the
  // refusal lifted (the customer changed their mind in words), never swapped silently for another dish.
  const again = refusedAgain(ctx, st, said, o);
  if (again) return again;
  // "I also want something sweet after" when no kitchen on screen has a sweet this customer can have: a dinner and a
  // sweet from one kitchen that has both (every filter held on both), said plainly, never the sweet alone.
  const addS = addOnOf(said);
  const sweetToo = (addS?.kind === "add" && addS.what === "sweet") || (/\b(?:something sweet|a sweet|sweet dish|dessert|meetha|mithai)\b/.test(t) && /\b(?:also|bhi|after|afterwards|too|as well|with it|saath)\b/.test(t) && readMessage(said).foods.every((f) => f === "dessert" || f === "sweet"));
  if (sweetToo && screen.length && !o.busy) {
    const got = sweetDinner(ctx, st);
    if (got) {
      const s = ctx.tools.state;
      s.lastCards = [...((s.lastCards ?? []) as OptionCard[]), got];
      s.lastOptionIds = [got.optionId];
      st.screen = [got.optionId];
      st.aloud = [got.optionId];
      st.offer = { optionId: got.optionId, turn: o.turn };
      const names = got.dishes.map((d) => d.name.replace(/\s*\([^)]*\)\s*$/, ""));
      const capB = st.req.maxPaise;
      const over = capB !== undefined && spendPaise(s, got.bill) > capB;
      let text = o.hi
        ? `Screen wali jagahon pe aapke liye koi meetha nahi hai, toh ek hi jagah se dono: ${names[0]} aur ${names[1]}, ${placeName(got)} se, ${RS(got.bill.grandTotalPaise)}. Dono mangwa doon?`
        : `None of the kitchens on your screen has a sweet you can have, so here's dinner and a sweet from one place: the ${names[0]} and the ${names[1]} from ${placeName(got)}, ${RS(got.bill.grandTotalPaise)} together. Shall I get both?`;
      if (over) text = text.replace(/\s*(?:Shall I get both\?|Dono mangwa doon\?)\s*$/, o.hi ? ` Yeh aapke ${RS(capB!)} budget se zyada hai. Phir bhi add karun?` : ` That's over your ${RS(capB!)} budget. Add it anyway?`);
      st.lastReply = text;
      return { reply: { text, spoken: spoken(text), options: [got], pick: got.optionId, suggestions: ["Yes", "Something else"] }, intent: "add_on" };
    }
  }
  // "Add garlic bread" with cards on screen, a side the older add-on reader doesn't know: the same as any add-on (the
  // main stays, the side joins it from the same kitchen), and over the budget it is said and asked first (safety 10).
  const addM = /^(?:(?:ok|okay|also|and|plus|haan) )?(?:add|also add|add a|add an|add some|add one|with|also get|get (?:a|an|some) side of) (?:a |an |some |one )?([a-z ]{3,30}?)(?: too| also| as well| please| bhi| with (?:it|that|this))?$/.exec(t);
  if (addM && screen.length && !o.busy && !addOnOf(said) && !readMessage(addM[1]!).exclude.length) {
    const got = addOnCard37(ctx.tools, addM[1]!.trim(), 1, screen, st.offer?.optionId ?? st.aloud?.[0], o.hi);
    // Every filter of the chat holds on the side too: the diet, exclusions, the no list, dishes refused by name.
    const ok = got && !breaks(ctx, { exclude: st.req.exclude, diet: st.req.diet }, got.card).filter((b) => b !== "subject" && b !== "rating" && b !== "shown" && b !== "price").length && got.card.dishes.every((x) => {
      const d = ctx.tools.dish(x.dishId);
      return !!d && chatOk(ctx.tools.state, d);
    });
    if (got && ok) {
      const s = ctx.tools.state;
      s.lastCards = [...((s.lastCards ?? []) as OptionCard[]), got.card];
      s.lastOptionIds = [got.card.optionId];
      st.screen = [got.card.optionId];
      st.aloud = [got.card.optionId];
      st.offer = { optionId: got.card.optionId, turn: o.turn };
      let text = got.text;
      const capB = st.req.maxPaise;
      if (capB !== undefined && spendPaise(s, got.card.bill) > capB) {
        text = `${text.replace(/\s*(?:Shall I get both\?|Dono mangwa doon\?)\s*$/, "")} ${o.hi ? `Yeh aapke ${RS(capB)} budget se zyada hai. Phir bhi add karun?` : `That's over your ${RS(capB)} budget. Add it anyway?`}`;
      }
      st.lastReply = text;
      return { reply: { text, spoken: spoken(text), options: [got.card], pick: got.card.optionId, suggestions: ["Yes", "Something else"] }, intent: "add_on" };
    }
  }
  // "Just medium" with nothing on screen: a size with no dish is a question back, never a guess.
  if (!screen.length && /^(?:just |only )?(?:a |the )?(medium|regular|small|large|big|half|full)(?: size| one| portion| plate| wala)?(?: please| pls)?$/.test(t)) {
    const sz = /^(?:just |only )?(?:a |the )?([a-z]+)/.exec(t)![1]!.replace(/^(?:just|only)$/, "");
    const text = o.hi ? `${cap(sz)} kya chahiye? Dish bataiye, main ${sz} wala dhoondh deta hoon.` : `${cap(sz)} what? Tell me the dish, and I'll find a ${sz} one.`;
    st.lastReply = text;
    return { reply: { text, spoken: text, suggestions: ["Pizza", "Biryani", "Something light"] }, intent: "ask" };
  }
  // "Biryani or pizza tonight? I can't decide": one of each, side by side, and the choice is the customer's.
  const either = /^(?:should i (?:get|have|order) |i want |maybe |hmm )?(?:a |an |some )?([a-z ]{3,25}?) or (?:a |an |some )?([a-z ]{3,25}?)(?: tonight| today| now| for dinner| for lunch)?(?: i can'?t decide| i cant decide| can'?t decide| confused| help me (?:pick|choose|decide))?$/.exec(t);
  if (either && !o.busy) {
    const [a0, b0] = [either[1]!.trim(), either[2]!.trim()];
    const fa = readMessage(a0);
    const fb = readMessage(b0);
    if (fa.foods.length === 1 && fb.foods.length === 1 && fa.foods[0] !== fb.foods[0] && !fa.exclude.length && !fb.exclude.length) {
      const ca = bestCard(ctx, st, a0);
      const cb = bestCard(ctx, st, b0);
      if (ca && cb) {
        const text = o.hi
          ? `Dono mein se ek: ${theDish(ca).replace(/^the /, "")}, ${RS(ca.bill.grandTotalPaise)}, ya ${theDish(cb).replace(/^the /, "")}, ${RS(cb.bill.grandTotalPaise)}. Aaj kaunsa?`
          : `One of each: ${theDish(ca)}, ${RS(ca.bill.grandTotalPaise)}, or ${theDish(cb)}, ${RS(cb.bill.grandTotalPaise)}. Which one tonight?`;
        return showTwo(ctx, st, o, ca, cb, text, "either");
      }
    }
  }
  // "Hakka noodles and chilli chicken together": both from one kitchen, two cards.
  const pair = /^(?:i want |get me |give me )?(?:a |an |some )?([a-z ]{3,25}?) (?:and|aur|with|plus) (?:a |an |some )?([a-z ]{3,25}?) (?:together|from (?:one|the same) (?:place|kitchen|restaurant)|from the same place|ek saath|saath mein)(?: please| pls)?$/.exec(t);
  if (pair && !o.busy) {
    const [a0, b0] = [pair[1]!.trim(), pair[2]!.trim()];
    const two = pairKitchen(ctx, st, a0, b0);
    if (two) {
      const [ca, cb] = two;
      const text = o.hi
        ? `Dono ek hi jagah se, ${placeName(ca)}: ${dishName(ca)}, ${RS(ca.bill.grandTotalPaise)}, aur ${dishName(cb)}, ${RS(cb.bill.grandTotalPaise)}. Pehle kaunsa?`
        : `Both from ${placeName(ca)}: the ${dishName(ca)}, ${RS(ca.bill.grandTotalPaise)}, and the ${dishName(cb)}, ${RS(cb.bill.grandTotalPaise)}. Which one first?`;
      return showTwo(ctx, st, o, ca, cb, text, "pair");
    }
  }
  // "Spicy wala nahi" / "not the spicy one" when the card in play is already mild (1 of 4 or less, every main in it):
  // said, and the card stays, offered (round 28, live). A hotter card is left to the one path's milder search.
  if (/\b(?:spicy|teekha|teekhi|tikha|hot) (?:wala|wali|vala|one|version) (?:nahi|nahin|mat|not)\b|^(?:not the (?:spicy|hot|spicier) one|kam teekha wala|zyada teekha nahi|not too spicy|not spicy)$/.test(t) && screen.length && !o.busy) {
    const card = leadOf(st, screen, o.focus)!;
    const mains = card.dishes.map((x) => ctx.tools.dish(x.dishId)).filter((d): d is Dish => !!d && d.course !== "dessert" && d.course !== "drink" && d.course !== "side");
    const heat = Math.max(...mains.map((d) => d.spiceLevel ?? 0));
    if (mains.length && heat <= 1) {
      const nm = dishName(card);
      const text = o.hi
        ? `${nm} already mild hai (4 mein ${heat}), toh wahi rehega: ${placeName(card)} se, ${RS(card.bill.grandTotalPaise)}. Mangwa doon?`
        : `The ${nm} is already mild (${heat} of 4), so it stays: from ${placeName(card)}, ${RS(card.bill.grandTotalPaise)}. Want it?`;
      return highlight(st, o, card, text, "already_mild", ["Yes", "Something else"]);
    }
  }
  // "Pav bhaji mil jayega jain wala?" in a Jain chat: the diet already in force plus a dish name; the dish, in that diet.
  const dietWord = /\b(?:jain|veg|vegetarian|pure veg|eggless|egg|non veg|nonveg)\b/;
  const rmD = readMessage(said);
  if (rmD.diet && rmD.diet === st.req.diet && dietWord.test(t) && !rmD.foods.length && !rmD.exclude.length && !o.busy) {
    const phrase = t.replace(dietWord, " ").replace(/\b(?:mil jayega|mil jaayega|milega|milegi|hai kya|available hai|available|wala|wali|vala|chahiye|please|pls|kya|do you have|is there|any|a|an|the|one|version|option)\b/g, " ").replace(/\s+/g, " ").trim();
    if (phrase && phrase.split(" ").length <= 4 && !phrase.split(" ").every((w) => COMMON.test(w))) {
      // The menu names its Jain (or eggless) dishes so: that name first, then the dish under the diet filter.
      const dw = dietWord.exec(t)![0];
      const card = (/^(?:jain|eggless)$/.test(dw) ? bestCard(ctx, st, `${dw} ${phrase}`) : undefined) ?? bestCard(ctx, st, phrase);
      if (card) {
        const text = o.hi
          ? `Haan, milega: ${theDish(card).replace(/^the /, "")}, ${RS(card.bill.grandTotalPaise)}, ${factsOf(ctx, card).split(", ").filter((x) => !x.startsWith("₹"))[0] ?? ""}. Mangwa doon?`.replace(", .", ".")
          : `Yes: ${theDish(card)}, ${RS(card.bill.grandTotalPaise)}, ${factsOf(ctx, card).split(", ").filter((x) => !x.startsWith("₹"))[0] ?? ""}. Shall I get it?`.replace(", .", ".");
        const s = ctx.tools.state;
        s.lastCards = [...((s.lastCards ?? []) as OptionCard[]), card];
        s.lastOptionIds = [card.optionId];
        st.screen = [card.optionId];
        st.view = "dishes";
        for (const d of card.dishes) if (!st.shownDishes.includes(d.dishId)) st.shownDishes.push(d.dishId);
        st.offer = { optionId: card.optionId, turn: o.turn };
        st.aloud = [card.optionId];
        st.lastReply = text;
        return { reply: { text, spoken: spoken(text), options: [card], pick: card.optionId, suggestions: ["Order this", "Something else"] }, intent: "diet_dish" };
      }
    }
  }
  // After "…over your budget. Add it anyway?": "no, keep it" is the main dish alone, offered; "yes, show it" shows the card.
  if (ADD_ASK.test(lastText(ctx)) && !o.busy) {
    const added = leadOf(st, screen, o.focus);
    if (added && SHOW_IT.test(t)) {
      const both = `${added.dishes.map((d) => d.name.replace(/\s*\([^)]*\)\s*$/, "")).join(" with ")} from ${placeName(added)}`;
      const text = o.hi ? `Yeh raha: ${both}, ${RS(added.bill.grandTotalPaise)}. Mangwa doon?` : `Here it is: the ${both}, ${RS(added.bill.grandTotalPaise)} together. Shall I get it?`;
      st.offer = { optionId: added.optionId, turn: o.turn };
      st.aloud = [added.optionId];
      st.lastReply = text;
      return { reply: { text, spoken: spoken(text), options: [added], pick: added.optionId, suggestions: ["Yes", "Something else"] }, intent: "show" };
    }
    if (added && KEEP_MAIN.test(t)) {
      const s = ctx.tools.state;
      const ids = added.dishes.map((d) => d.dishId);
      const main = [...((s.lastCards ?? []) as OptionCard[])].reverse().find((c) => c.optionId !== added.optionId && s.options.has(c.optionId) && c.restaurant.id === added.restaurant.id && c.dishes.length === added.dishes.length - 1 && c.dishes.every((d) => ids.includes(d.dishId)));
      if (main) {
        const text = o.hi ? `Theek hai, sirf ${theDish(main).replace(/^the /, "")}, ${RS(main.bill.grandTotalPaise)}. Mangwa doon?` : `Okay, no add-on: just ${theDish(main)}, ${RS(main.bill.grandTotalPaise)}. Shall I get it?`;
        st.screen = [main.optionId];
        s.lastOptionIds = [main.optionId];
        st.offer = { optionId: main.optionId, turn: o.turn };
        st.aloud = [main.optionId];
        st.lastReply = text;
        return { reply: { text, spoken: spoken(text), options: [main], pick: main.optionId, suggestions: ["Yes", "Something else"] }, intent: "keep_main" };
      }
    }
  }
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

  // "Why is the third one cheaper?": that card, compared with the first on what the menu shows.
  const ordWhy = /\bwhy (?:is|are) (?:the )?(first|second|third|fourth|fifth|sixth|last|1st|2nd|3rd|4th|5th|6th) one (cheaper|so cheap|costlier|more expensive|pricier|so expensive|rated higher|better rated|faster|quicker|slower|first|on top)\b/.exec(t);
  if (ordWhy && screen.length >= 2 && !o.busy) {
    const at = ORD_AT[ordWhy[1]!]!;
    const card = at < 0 ? screen[screen.length - 1] : screen[at];
    const first = screen[0]!;
    if (card) {
      const d = dishOf(ctx, card);
      const diff = first.bill.grandTotalPaise - card.bill.grandTotalPaise;
      const vs = card === first ? "" : diff > 0 ? `, ${RS(diff)} less than ${theDish(first)}` : diff < 0 ? `, ${RS(-diff)} more than ${theDish(first)}` : `, the same as ${theDish(first)}`;
      const askCheap = /cheap/.test(ordWhy[2]!);
      const askDear = /expensive|costlier|pricier/.test(ordWhy[2]!);
      let text: string;
      if (askCheap || askDear) {
        const wrong = card !== first && (askCheap ? diff <= 0 : diff >= 0);
        const pf = d?.portion ? ` (${d.portion.toLowerCase()}${d.serves ? `, serves ${d.serves}` : ""})` : "";
        text = `${wrong ? `It isn't ${askCheap ? "cheaper" : "dearer"}: ` : ""}${wrong ? theDish(card) : cap(theDish(card))}${pf} is ${RS(card.bill.grandTotalPaise)} in total${vs}.${wrong ? "" : " The menu doesn't say why, so that's the kitchen's own price."}`;
      } else text = `${cap(theDish(card))}: ${factsOf(ctx, card)}, about ${card.eta.maxMinutes} minutes away.`;
      return highlight(st, o, card, text, "why", ["Order this", "Show me more"]);
    }
  }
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
  // "Nothing cheaper fits" (or quicker) said with no card: the cheapest (or quickest) one already on screen is the
  // card, offered, so the line is never words alone (round 29, rule D).
  const none = /^(?:Nothing (cheaper|quicker) fits|Isse (saste|jaldi))/.exec(reply.text);
  if (none && !reply.options?.length && st.view === "dishes" && st.screen.length) {
    const s = ctx.tools.state;
    const cards = st.screen.map((id) => ((s.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === id)).filter((c): c is OptionCard => !!c && s.options.has(c.optionId));
    const cheap = none[1] === "cheaper" || none[2] === "saste";
    const best = [...cards].sort((a, b) => (cheap ? a.bill.grandTotalPaise - b.bill.grandTotalPaise : a.eta.maxMinutes - b.eta.maxMinutes))[0];
    if (best) {
      const text = o_hi(reply.text)
        ? `Isse ${cheap ? "sasta" : "jaldi"} kuch fit nahi hota. Sabse ${cheap ? "sasta" : "jaldi"} ${theDish(best).replace(/^the /, "")} hai, ${RS(best.bill.grandTotalPaise)}. Mangwa doon?`
        : `Nothing ${cheap ? "cheaper" : "quicker"} fits what you asked. The ${cheap ? "cheapest" : "quickest"} is ${theDish(best)}, ${RS(best.bill.grandTotalPaise)}${cheap ? "" : `, about ${best.eta.maxMinutes} minutes`}. Shall I get it?`;
      st.offer = { optionId: best.optionId, turn: st.turn };
      st.aloud = [best.optionId];
      st.lastReply = text;
      reply = { ...reply, text, spoken: spoken(text), options: [best], pick: best.optionId, suggestions: ["Order this", "Something else"] };
    }
  }
  // The rating note replaces the filter lead; the budget the customer set is still said back with it.
  const cap0 = st.req.maxPaise;
  if (cap0 !== undefined && reply.options?.length && /^None of the [a-z ,'-]+ here are rated 4 plus/i.test(reply.text) && !/under ₹|rupees/.test(reply.text.split(/[.;:]/)[0]!)) {
    const fix = (x: string) => x.replace(/^(None of the [a-z ,'-]+?) here are rated 4 plus/i, `$1 under ${RS(cap0)} here are rated 4 plus`);
    reply = { ...reply, text: fix(reply.text), spoken: spoken(fix(reply.text)) };
    st.lastReply = reply.text;
  }
  // "Something veg from that place", "the spicy one from there": the kitchen in play before the turn, under every filter
  // now in force (a diet said this turn was applied by the one path first); never an order, one card offered.
  const kid = (st as State37 & { talkKitchen?: string }).talkKitchen;
  if (kid && !reply.confirmation && !reply.confirm && !reply.act && /\b(?:from|at) (?:there|that place|that restaurant|that kitchen|the same place|same place|the same restaurant)\b|\b(?:wahan|wahaan|usi jagah) se\b/.test(clean(said))) {
    const card = fromKitchen(ctx, st, kid, said);
    if (card) {
      const s = ctx.tools.state;
      s.lastCards = [...((s.lastCards ?? []) as OptionCard[]), card];
      s.lastOptionIds = [card.optionId];
      st.screen = [card.optionId];
      st.view = "dishes";
      st.offer = { optionId: card.optionId, turn: st.turn };
      st.aloud = [card.optionId];
      const hi = readMessage(said).hi;
      const text = hi ? `${placeName(card)} se: ${dishName(card)}, ${RS(card.bill.grandTotalPaise)}. Mangwa doon?` : `From ${placeName(card)}: the ${dishName(card)}, ${RS(card.bill.grandTotalPaise)}. Shall I get it?`;
      st.lastReply = text;
      reply = { text, spoken: spoken(text), options: [card], pick: card.optionId, offer: { kind: "bill", optionId: card.optionId, question: hi ? "Mangwa doon?" : "Shall I get it?" }, suggestions: ["Order this", "Something else"] };
    }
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
