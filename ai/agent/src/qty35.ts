// Round 35 (Liang): one quantity reader, used at every step (the buy, the confirm, the open bill, after a swap, with an
// add-on). Pure words in, a quantity ask out; index.ts applies it to the order in progress.
//
//   absolute   "make it 3", "3 kar do", "3 of those", "teen chahiye", "do plate kar do", "change it to 3",
//              "quantity 3", "just one" / "only one" / "sirf ek" (= 1)
//   relative   "one more", "ek aur", "add one more of those" (+1); "double it", "do guna kar do" (x2)
//   another    "another one": after the bill opens it is asked ("One more of the same, or a different dish?")
//   people     "for 3", "3 logon ke liye", "hum 3 log hain", "3 of us": sizing, never a quantity (returned so the
//              caller can leave it to the people path)
//
// A count inside a dish name ("Momos (6 pcs)", "Spicy Tuna Roll (8)", "Butter Naan x2", "Chicken 65") is never a
// quantity: bracketed parts and "xN" are taken out first, and a number is read only where a quantity is said.

export type QtyAsk =
  | { kind: "abs"; n: number }
  | { kind: "add"; n: number }
  | { kind: "times"; n: number }
  | { kind: "another" }
  | { kind: "people"; n: number };

const WORDS: Record<string, number> = {
  one: 1, ek: 1, a: 1, an: 1, single: 1,
  two: 2, do: 2, couple: 2, "a couple": 2, "a couple of": 2, pair: 2, "a pair of": 2, dono: 2,
  three: 3, teen: 3, tin: 3,
  four: 4, char: 4, chaar: 4, chār: 4,
  five: 5, paanch: 5, panch: 5,
  six: 6, chhe: 6, che: 6, chheh: 6, chhah: 6, chah: 6,
  seven: 7, saat: 7, sat: 7,
  eight: 8, aath: 8, ath: 8,
  nine: 9, nau: 9,
  ten: 10, das: 10, dus: 10,
};
const N = String.raw`(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|tin|char|chaar|paanch|panch|chhe|chheh|chhah|che|saat|aath|nau|das|dus|a couple(?: of)?|couple|a pair of)`;
const num = (w: string): number | undefined => {
  const t = w.trim().toLowerCase();
  if (/^\d{1,2}$/.test(t)) return +t;
  return WORDS[t];
};
const ok = (n: number | undefined): n is number => n !== undefined && n >= 1 && n <= 20;

/** The words with dish-name counts taken out ("(6 pcs)", "(8)", "x2", "2 ×"), lower case, no punctuation. */
export function plainQty(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b\d+\s*[×x]\s*|\s*[×x]\s*\d+\b/g, " ")
    .replace(/[’']/g, "")
    .replace(/[.,!?;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:ok|okay|haan|han|achha|accha|acha|hmm|umm|so|and|actually|bhai|yaar|please|pls|no|nahi)\s+/, "")
    .replace(/\s+(?:please|pls|bhai|yaar|ji|na)$/, "");
}

const PEOPLE = new RegExp(String.raw`(?:^|\b)(?:for ${N}(?: (?:people|persons?|of us|log|logon))?$|for ${N} (?:people|persons?|of us)\b|${N} (?:log|logon|logo|people|persons?)\b|hum ${N}\b|${N} of us\b)`);

/** A quantity said on its own (at the confirm, the bill or a pick). Undefined when the line is something else. */
/** "us dish ki sirf do plate", "that one, just 2 plates": the pointer and "only" add nothing to the count. */
const POINT35 = /^(?:(?:us|is|wahi|that|this|the same|same) (?:dish|item|wale|wala|wali|one)(?: (?:ki|ka|ke|of))? )?(?:sirf|bas|just|only) (?=\S+ (?:plates?|portions?)\b)/;
export function readQty35(raw: string, o: { bareDo?: boolean } = {}): QtyAsk | undefined {
  const t = plainQty(raw).replace(POINT35, "");
  if (!t) return undefined;
  const pm = PEOPLE.exec(t);
  if (pm) {
    const n = num(pm.slice(1).find((x) => x !== undefined) ?? "");
    if (ok(n)) return { kind: "people", n };
  }
  // x2: "double it", "make it double", "do guna kar do"
  if (/^(?:make it |make that |make them )?double(?: it| that| them| the order| order| kar do| karo)?$|^(?:isko |ise )?do ?guna(?: kar do| karo| kardo)?$|^twice as much$/.test(t)) return { kind: "times", n: 2 };
  // +1: "one more", "ek aur", "add one more of those", "one more of the same"
  if (/^(?:add )?(?:one|1|ek) more(?: of (?:those|these|them|it|that|the same|same))?(?: one)?(?: plate)?$|^(?:ek|1) aur(?: (?:de do|dedo|dena|chahiye|kar do|karo|add karo|add kar do|plate|wala|same wala))*$|^same (?:wala )?ek aur$|^(?:add )?one more of the same$/.test(t)) return { kind: "add", n: 1 };
  // +N: "do aur", "teen aur de do", "two more", "2 more of those" (Steve: "do aur" is +2).
  const more = new RegExp(String.raw`^(?:add )?${N} (?:more|aur)(?: (?:of (?:those|these|them|it|that|the same|same)|one|ones|plates?|de do|dedo|dena|chahiye|kar do|karo|kardo|add karo|add kar do|wala|wale|same wala))*$`).exec(t);
  if (more) {
    const n = num(more[1]!);
    if (ok(n)) return { kind: "add", n };
  }
  // "another one": asked after the bill opens (the caller decides).
  if (/^(?:add )?another(?: one)?$|^ek aur wala$/.test(t)) return { kind: "another" };
  // =1: "just one", "only one", "sirf ek", "bas ek", "make it just one", "ek hi kar do"
  const hiOnly = new RegExp(String.raw`^${N} hi(?: (?:kar do|karo|kardo|chahiye|de do|dedo|rakho|plate))*$`).exec(t);
  if (hiOnly) {
    const n = num(hiOnly[1]!);
    if (ok(n)) return { kind: "abs", n };
  }
  const only = new RegExp(String.raw`^(?:make it |make that |change it to )?(?:just|only|sirf|bas)(?: ${N})(?: (?:hi|plate|chahiye|of (?:those|it|them)|one|kar do|karo))*$`).exec(t);
  if (only) {
    const n = num(only[1]!);
    if (ok(n)) return { kind: "abs", n };
  }
  const pats = [
    new RegExp(String.raw`^(?:make it|make that|make them|change it to|change to|change the quantity to|set it to|quantity|qty|quantity to|qty to|the quantity to)(?: to)? ${N}(?: (?:plates?|of (?:those|these|them|it|that)|kar do|karo|kardo|kar dijiye|please))*$`),
    new RegExp(String.raw`^(?:quantity |qty )?${N} (?:plates?|portions?|servings?|packs?)(?: (?:kar do|karo|kardo|kar dijiye|de do|dedo|chahiye|dena|of (?:those|these|them|it|that)))*$`),
    new RegExp(String.raw`^${N} of (?:those|these|them|it|that|the same)$`),
    new RegExp(String.raw`^(?:quantity |qty )?${N} (?:kar do|karo|kardo|krdo|kar dijiye|chahiye|chahiye the|de do|dedo|dena|order karo|order kar do)$`),
    // "do wale", "teen wala kar do": the count of what is on screen.
    new RegExp(String.raw`^${N} (?:wala|wale|wali)(?: (?:kar do|karo|kardo|de do|dedo|dena|chahiye|please))*$`),
    new RegExp(String.raw`^(?:i want |i need |i ll take |ill take |get me |give me )?${N}(?: of them| of those)?$`),
  ];
  for (const p of pats) {
    const m = p.exec(t);
    if (!m) continue;
    const n = num(m[1]!);
    // "do kar do" is 2. A bare "do" is read only where the caller says a quantity can be meant (at a confirm or an
    // open bill, where it only re-confirms with 2 and never places anything).
    if (ok(n) && (t !== "do" || o.bareDo)) return { kind: "abs", n };
  }
  return undefined;
}

/**
 * A quantity said with the buy: "order 2 of the first one", "I'll take 2 of the first one", "pehla wala teen de do",
 * "order a couple of X", "3 X order karo", "2 paneer biryani". Only where a quantity is said: at the start (after a
 * buy word), before "of", or after "wala". A number inside a dish name is never read.
 */
export function buyQty35(raw: string): number | undefined {
  const t = plainQty(raw);
  if (!t || PEOPLE.test(t)) return undefined;
  const pl = platesQty35(raw);
  if (pl) return pl > 1 ? pl : undefined;
  const pats = [
    new RegExp(String.raw`^(?:(?:can i |could i |please |i ll |ill |i will |i d like to |id like to |lets )?(?:order|get|take|have|buy|book)(?: me)? |i want |i need |give me |send |mujhe )?${N} (?:of )?(?:the |those |these |them |that |this )?(?:first|second|third|last|pehla|pehle|doosra|dusra|teesra|one|wala)\b`),
    new RegExp(String.raw`\b(?:pehla|pehle|doosra|dusra|teesra|pichhla|first|second|third|last|ye|yeh|woh|wo)(?: one| wala| wali| wale)? ${N}(?: plates?)? (?:de do|dedo|dena|order karo|order kar do|mangwa do|kar do|karo|chahiye|bhej do|please)\b`),
    new RegExp(String.raw`^(?:(?:please |i ll |ill |i will |i d like to |id like to )?(?:order|get|take|have|buy|book)(?: me)? )${N} (?!(?:minutes?|mins?|hours?|rupees?|rs|people|log|logon)\b)[a-z]`),
    new RegExp(String.raw`^${N} (?!(?:minutes?|mins?|hours?|rupees?|rs|people|log|logon|of us|more|aur)\b)[a-z][a-z ]* (?:order karo|order kar do|de do|dedo|mangwa do|mangwao|bhej do|lunga|lungi|le lo)$`),
  ];
  if (NOT_FOOD.test(t)) return undefined;
  for (const p of pats) {
    const m = p.exec(t);
    if (!m) continue;
    const n = num(m[1]!);
    if (ok(n) && n > 1) return n;
  }
  return undefined;
}

/**
 * A food wish said with a quantity ("2 kebab please", "teen dosa chahiye", "a couple of momos please"): the number
 * waits for the buy. Undefined for people, prices and times.
 */
export function wishQty35(raw: string): number | undefined {
  const t = plainQty(raw);
  if (!t || PEOPLE.test(t)) return undefined;
  if (NOT_FOOD.test(t)) return undefined;
  const m = new RegExp(String.raw`^(?:i want |i need |get me |mujhe |order )?${N} (?!(?:minutes?|mins?|hours?|rupees?|rs|people|log|logon|of us|more|aur|kar|plates?)\b)([a-z][a-z ]*?)(?: (?:please|pls|chahiye|chahiye the|de do|dedo|mangwa do|order karo|khana hai|khane hain))?$`).exec(t);
  if (!m) return undefined;
  const n = num(m[1]!);
  return ok(n) && n > 1 ? n : undefined;
}

/** Words that make a number a rating, a price, a time or a head count, never a quantity of food. */
const NOT_FOOD = /\b(?:se|star|stars|rating|rated|upar|above|below|under|over|tak|andar|budget|rupees?|rs|minutes?|mins?|hours?|baje|log|logon|people|plus|percent|km|kilometre)\b|[+₹]/;

/** Yes to "One more of the same, or a different dish?": the same one. */
export const SAME35 = /^(?:yes|yeah|yep|haan|han|ha|ji|ok|okay|sure|same|the same|same one|same wala|same hi|wahi|wahi wala|of the same|more of the same|one more of the same|same dish)(?:\b.*)?$/i;
/** "A different dish": back to choosing. */
export const OTHER35 = /\b(?:different|another dish|something else|kuch alag|kuch aur|doosra|dusra|alag)\b/i;

/** Round 35: a quantity sentence ("do kar do", "teen chahiye", "do aur", "2 plates"), never a yes. People are not one. */
export function saysQty35(raw: string): boolean {
  const q = readQty35(raw);
  return !!q && q.kind !== "people" && q.kind !== "another";
}

/**
 * Round 35 (Steve): "chaar plate", "paanch plate kar do", "four plates", "2 portions": always a quantity, never people
 * and never a new search. With cards shown and nothing picked it is the top card in that number.
 */
export function platesQty35(raw: string): number | undefined {
  const t = plainQty(raw).replace(POINT35, "");
  const m = new RegExp(String.raw`^(?:(?:i want|i need|give me|get me|order|mujhe) )?${N} (?:plates?|portions?|servings?)(?: (?:kar do|karo|kardo|krdo|kar dijiye|de do|dedo|dena|chahiye|order karo|order kar do|mangwa do|bhej do|of (?:it|that|this|the first(?: one)?|the top one|those|these)))*$`).exec(t);
  const n = m ? num(m[1]!) : undefined;
  return ok(n) ? n : undefined;
}
