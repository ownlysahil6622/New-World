// Round 32 (Sahil's brief, decision 0029): several wordings for each kind of reply, never the same one twice in a row,
// in the customer's language (Hinglish in, Hinglish out). Plain data and one picker; no other imports, so the money
// file (r31money.ts) and the talk files can both use it.
//
// Brackets are filled only with real facts from the menu or the bill ({dish}, {total}, {rating}, {to}, ...).

export type WordKind = "explore" | "lightOrFull" | "suggest" | "after" | "fresh" | "none" | "think" | "confused" | "confusedHeard" | "confirm" | "spice" | "bye" | "cancelled" | "changeWhat";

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
    hi: ["{Dish} try kijiye. Total {total}.", "{Dish} kaisa rahega? Total {total}, sab milake.", "{Place} ka {dish} accha hai. Total {total}."],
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
