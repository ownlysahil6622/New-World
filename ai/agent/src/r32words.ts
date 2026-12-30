// Round 32 (Sahil's brief, decision 0029): several wordings for each kind of reply, never the same one twice in a row,
// in the customer's language (Hinglish in, Hinglish out). Plain data and one picker; no other imports, so the money
// file (r31money.ts) and the talk files can both use it.
//
// Brackets are filled only with real facts from the menu or the bill ({dish}, {total}, {rating}, {to}, ...).

export type WordKind = "explore" | "lightOrFull" | "suggest" | "after" | "fresh" | "none" | "think" | "confused" | "confusedHeard" | "confirm" | "spice" | "bye" | "cancelled" | "changeWhat" | "more" | "heard35" | "heardConfirm35" | "heardOne35" | "heardWhich35" | "missed35" | "missedCards35" | "loud35";

const POOLS: Record<WordKind, { en: string[]; hi: string[] }> = {
  // Exploring with a meal named: two or three kinds of food, no dishes.
  explore: {
    en: ["{Meal}, nice. {Kinds}?", "For {meal}, maybe {kinds}?", "{Meal} it is. {Kinds}?"],
    hi: ["{Meal} ke liye {kindsHi}?", "{Meal}, badhiya. {KindsHi}, kya chalega?", "{KindsHi}, kya mann hai?"],
  },
  // Exploring with nothing named at all.
  lightOrFull: {
    en: ["Something light, or a proper meal?", "Light, or something filling?", "A light bite, or a full meal?"],
    hi: ["Kuch halka, ya pet bhar ke?", "Halka kuch, ya bharpet khana?", "Thoda halka, ya poora khana?"],
  },
  // One dish suggested (the lead line before the cards).
  suggest: {
    en: ["{Dish} could work. It's {total} in total, rated {rating}.", "How about {theDish}? {Total}, everything included.", "{Dish} from {place} is a good one. {Total} in total."],
    hi: ["{Dish} try kijiye, total {total}.", "{Dish} kaisa rahega? Total {total}, sab milake.", "{Place} ka {dish} accha hai, total {total}."],
  },
  // "More" / "aur dikhao": the next batch, with its top dish (Jony's pool; {n} is the batch size, 2 or 3).
  more: {
    en: ["Here are {n} more. The {dish} from {place} is closest, {total}. Any of these?", "{N} more for you. I'd look at the {dish}, {total} in total. Like one?", "A few more options. Top of these is the {dish} at {total}. Which one?", "{N} more. The {dish} from {place} fits best, {total}. Want it?", "Here's another {n}. The {dish} leads, at {total}. Anything catch your eye?"],
    hi: ["{NHi} aur dekhiye. Sabse accha {dish}, total {total}. Koi pasand aaya?", "Yeh rahe {nHi} aur. {place} ka {dish} best hai, {total}. Chalega?", "Kuch aur options. {dish} {total} ka hai. Kaunsa lein?", "{NHi} naye. Mera pick {dish}, total {total}. Aapko kaunsa?", "Aur {nHi} yeh rahe. {dish} sabse fit hai, {total}. Le lein?"],
  },
  // Part 5: a line that can't be read. What was understood, said back, and one either/or question. Never an order.
  heard35: {
    en: ["I heard {heard}. Want to see dishes, or order one?", "Sounds like {heard}. Shall I show dishes, or did you want to order?", "I caught {heard}. See some options, or order one now?", "{Heard}, I think. Show you dishes, or order one?", "I got {heard}. Dishes to look at, or straight to ordering?"],
    hi: ["Suna maine {heard}. Dikhaun ya order karun?", "{Heard} suna. Dishes dikhaun, ya order karna hai?", "Lagta hai {heard} kaha. Options dikhaun ya order karun?", "Maine {heard} suna. Dikhaun, ya seedha order?", "{Heard}, sahi suna? Dishes dikhaun ya order karun?"],
  },
  heardConfirm35: {
    en: ["I heard {heard}. Shall I place it, or change something?", "Sorry, I caught {heard}. Place the order, or change something?", "I got {heard}. Go ahead and place it, or change something?", "Did you say yes? Shall I place it, or change something?", "I heard {heard}, not a clear yes. Place it, or change something?"],
    hi: ["Suna maine {heard}. Order kar doon, ya kuch badlein?", "{Heard} suna. Order place karun, ya kuch badalna hai?", "Haan bola? Order kar doon, ya kuch badlein?", "Maine {heard} suna. Place kar doon, ya kuch change?", "Saaf sunai nahi diya. Order kar doon, ya kuch badlein?"],
  },
  heardOne35: {
    en: ["I heard that one, the {dish}. Want to hear about it, or order it?", "The {dish}, I think. Tell you about it, or order it?", "That's the {dish}. More about it, or shall I order it?", "You mean the {dish}? Hear about it, or order it?", "The {dish} it is, I think. Details first, or order it?"],
    hi: ["Woh wala, yaani {dish}. Iske baare mein bataun, ya order karun?", "{dish}, sahi? Bataun ya order karun?", "Yeh {dish} hai. Aur bataun, ya order kar doon?", "{dish} ki baat kar rahe hain? Bataun ya order karun?", "Lagta hai {dish}. Pehle details, ya order?"],
  },
  heardWhich35: {
    en: ["Which one did you mean: the {first}, or another?", "Sorry, which one: the {first}, or a different one?", "The {first}, or another one?", "I missed which one. The {first}, or another?", "Which one: the first, the {first}, or another?"],
    hi: ["Kaunsa wala: {first}, ya koi aur?", "Maaf kijiye, kaunsa: {first}, ya doosra?", "{first}, ya koi aur?", "Kaunsa wala sunai nahi diya. {first}, ya koi aur?", "Pehla wala, {first}, ya koi aur?"],
  },
  missedCards35: {
    en: ["Sorry, I didn't catch that. One of these, or something else?", "I missed that. One of these, or something different?", "Sorry, say that again? One of these, or something else?", "I didn't get that. Pick one of these, or see others?", "Missed that, sorry. One of these, or something new?"],
    hi: ["Maaf kijiye, samjha nahi. Inmein se koi, ya kuch aur?", "Sunai nahi diya. Inmein se koi, ya kuch alag?", "Phir se boliye? Inmein se koi, ya kuch aur?", "Samjha nahi. Inmein se chuniye, ya aur dikhaun?", "Maaf kijiye. Inmein se koi, ya kuch naya?"],
  },
  missed35: {
    en: ["Sorry, I didn't catch that. A dish, or a type of food?", "I missed that. Was it a dish, or a kind of food?", "Sorry, say that again? A dish, or a type of food?", "I didn't get that. A dish name, or a kind of food?", "Missed that, sorry. A dish, or a cuisine?"],
    hi: ["Maaf kijiye, samjha nahi. Koi dish, ya khane ka type?", "Sunai nahi diya. Dish thi, ya khane ka type?", "Phir se boliye? Dish, ya khane ka type?", "Samjha nahi. Dish ka naam, ya khane ka type?", "Maaf kijiye. Koi dish, ya cuisine?"],
  },
  loud35: {
    en: ["It's loud there. Tap or type it.", "I can't hear you well. Tap or type it, please.", "Hard to hear right now. Tap or type it."],
    hi: ["Wahan shor hai. Tap kijiye ya type kar dijiye.", "Theek se sunai nahi de raha. Tap ya type kar dijiye.", "Abhi sunna mushkil hai. Tap kijiye ya type kijiye."],
  },
  // After describing a dish.
  after: {
    en: ["How does that sound?", "Is that your kind of thing?", "Does that sound good?"],
    hi: ["Kaisa laga?", "Aapke type ka hai?", "Chalega?"],
  },
  // New options after "what else?".
  fresh: {
    en: ["Okay, something different, then.", "Let's try another direction.", "Here's something new."],
    hi: ["Chaliye, kuch aur dekhte hain.", "Theek hai, kuch naya.", "Accha, yeh dekhiye."],
  },
  // Nothing new left to show.
  none: {
    en: ["That's everything I have for {what} nearby right now.", "I've shown you all the {what} near you right now."],
    hi: ["Abhi paas mein {what} mein bas itna hi hai.", "Paas mein saare {what} dikha diye hain."],
  },
  // The customer needs a moment: wait, order nothing.
  think: {
    en: ["Take your time.", "No rush.", "Sure, take a moment.", "Of course, I'll wait.", "Sure, whenever you're ready."],
    hi: ["Aaram se sochiye.", "Koi jaldi nahi.", "Haan, aaram se.", "Bilkul, main ruka hoon.", "Theek hai, jab ready ho tab bata dijiye."],
  },
  // Not ordering now: a warm goodbye, no question, no pitch.
  // Part 3: a cancel during the confirm or with the bill open. Plainly cancelled, nothing ordered, no pitch, no question.
  cancelled: {
    en: ["Done, I've cancelled it. Nothing was ordered.", "Cancelled. No order was placed and nothing was charged.", "Okay, that's cancelled. Nothing has been ordered.", "Sure, I've cancelled it. You haven't been charged.", "No problem, it's cancelled. Nothing was placed."],
    hi: ["Theek hai, cancel kar diya. Koi order nahi hua.", "Cancel ho gaya. Na order hua, na paisa kata.", "Ho gaya, cancel kar diya. Kuch order nahi hua.", "Bilkul, cancel kar diya. Koi charge nahi laga.", "Koi baat nahi, cancel ho gaya. Order place nahi hua."],
  },
  // Part 4: "no, change it" with nothing being confirmed: one simple question, no pitch.
  changeWhat: {
    en: ["Sure. Another dish, or a different budget?", "Of course. What should change, the dish or the price?", "Okay. Something else, or the same food cheaper?", "Got it. A different dish, or a change to this one?", "Sure thing. What would you like instead?"],
    hi: ["Zaroor. Koi aur dish, ya budget badlein?", "Bilkul. Kya badlein, dish ya price?", "Theek hai. Kuch aur, ya yahi sasta?", "Samajh gaya. Doosri dish, ya isi mein badlav?", "Haan. Iski jagah kya chahiye?"],
  },
  bye: {
    en: ["No problem at all. I'm here whenever you're hungry.", "Sure, no worries. Come back any time.", "That's fine. Enjoy your day.", "No problem. I'll be here when you want something.", "All good. See you next time."],
    hi: ["Koi baat nahi. Jab mann ho, bata dijiye.", "Theek hai, koi dikkat nahi. Kabhi bhi aa jaiye.", "Bilkul theek hai. Aapka din accha ho.", "Koi baat nahi. Jab bhook lage, main yahin hoon.", "Theek hai. Phir milte hain."],
  },
  // Not understood, nothing caught.
  confused: {
    en: ["Sorry, I missed that. Was it a dish or a type of food?", "I didn't quite get that. Which dish did you want?", "Sorry, could you say the dish again?"],
    hi: ["Maaf kijiye, samajh nahi aaya. Dish thi ya khane ka type?", "Samjha nahi. Kaunsi dish chahiye?", "Ek baar phir dish ka naam bataiye?"],
  },
  // Not understood, but part of it caught: say what was caught, ask one simple question.
  confusedHeard: {
    en: ["I got {heard}. Which dish did you want?", "{Heard}, got it. Which dish was that?", "I caught {heard}. What dish should I look for?"],
    hi: ["{Heard}, samajh gaya. Kaunsi dish chahiye?", "{Heard}, theek hai. Dish kaunsi thi?", "{Heard} sun liya. Dish ka naam?"],
  },
  // The confirm sentence: the full total and the address, always.
  confirm: {
    // Part 4 (Jony's pools, Steve's call): always a clear yes to order; never "Good to go?" or "Theek hai?".
    // (The spec31 journey check reads the English confirm as "…, ₹N in total|for ₹N, to <address>. Shall I place it?|
    // Shall I go ahead?"; Jony's wider pool waits for that check to widen.)
    en: ["{What}, {total} in total{over}, {to}. Shall I place it?", "So that's {what} for {total}{over}, {to}. Shall I go ahead?", "{What}, {total} in total{over}, {to}. Shall I go ahead?", "So that's {what} for {total}{over}, {to}. Shall I place it?", "{What} for {total}{over}, {to}. Shall I place it?"],
    hi: ["{WhatHi}, total {total}{overHi}, {toHi}. Order kar doon?", "{WhatHi}, {total} mein{overHi}, {toHi}. Place kar doon?", "{WhatHi}, total {total}{overHi}, {toHi}. Haan bolein toh order kar doon?", "{WhatHi}, {total} total{overHi}, {toHi}. Order place kar doon?", "{WhatHi}, sab milake {total}{overHi}, {toHi}. Order karein?"],
  },
  // "Is it spicy?" about the dish on screen.
  spice: {
    en: ["The {dish} is {heat}.", "It's {heat}, the {dish}.", "The {dish}? {Heat}."],
    hi: ["{HeatHi}.", "{Dish} {heatHi2}.", "Yeh {heatHi2}."],
  },
};

interface WordState {
  w32?: { last?: Partial<Record<WordKind, string>>; ix?: Partial<Record<WordKind, number>> };
}

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** Fills {x} from vars; {X} (first letter upper case) is the same value with its first letter upper-cased. */
export function fill(t: string, vars: Record<string, string>): string {
  return t.replace(/\{(\w+)\}/g, (m, key: string) => {
    if (vars[key] !== undefined) return vars[key]!;
    const lower = key.charAt(0).toLowerCase() + key.slice(1);
    return vars[lower] !== undefined ? cap(vars[lower]!) : m;
  });
}

/**
 * The next wording of a kind, in the customer's language: in turn, never the one said last for that kind.
 * `only` narrows the list (a wording needing a fact the menu lacks is left out). Unfilled brackets never go out.
 */
export function word(state: object, kind: WordKind, hi: boolean, vars: Record<string, string> = {}, only?: (t: string) => boolean): string {
  const s = state as WordState;
  s.w32 ??= {};
  s.w32.last ??= {};
  s.w32.ix ??= {};
  const pool = POOLS[kind][hi ? "hi" : "en"];
  const usable = pool.filter((t) => (!only || only(t)) && !/\{[^}]+\}/.test(fill(t, vars)));
  const list = usable.length ? usable : pool;
  const start = s.w32.ix[kind] ?? 0;
  let out = fill(list[start % list.length]!, vars);
  for (let k = 0; k < list.length; k++) {
    const t = fill(list[(start + k) % list.length]!, vars);
    if (t !== s.w32.last[kind]) {
      out = t;
      s.w32.ix[kind] = (start + k + 1) % list.length;
      break;
    }
  }
  s.w32.last[kind] = out;
  return out;
}

/** Every wording of a kind (both languages), for tests and for spotting a wording already in a reply. */
export function wordings(kind: WordKind): string[] {
  return [...POOLS[kind].en, ...POOLS[kind].hi];
}
