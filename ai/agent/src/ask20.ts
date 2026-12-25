// Round 20 (docs/research/0009): what the customer's words ask for beyond a dish. Owner: Liang.
// Pure readers, no menu, no state: time limits, price floors and ranges, sorts ("nearest", "best rated"),
// restaurant searches, offer questions (we have no offers: decision by Sahil, round 20), reviews, past orders,
// "why this order", "more of the same", the open start and unfinished starts. Each is a general rule over the
// words, never a list of the test's sentences.
import { normalise } from "./language/normalise.ts";

export type SortKey = "nearest" | "fastest" | "cheapest" | "rating" | "popular";

/** Lowercase, Roman, punctuation as spaces ("&" read as "and"), one space between words. */
export function words20(raw: string): string {
  return normalise(raw.slice(0, 400).replace(/&/g, " and "))
    .replace(/[?,.!;:"“”()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function rawLow(raw: string): string {
  return raw.slice(0, 400).toLowerCase().replace(/[?,.!;:"“”]/g, " ").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// 1. Time: "delivered in 20 minutes", "within 30 min", "in under half an hour", "20 min mein"
// ---------------------------------------------------------------------------

const MIN = "(?:min|mins|minute|minutes|minit|mint)";

/** The most minutes the customer will wait, or undefined. 10 to 120. */
export function timeLimit(raw: string): number | undefined {
  const t = `${rawLow(raw)} | ${words20(raw)}`;
  if (/\b(?:half an hour|half hour|aadha ghanta|adha ghanta)\b/.test(t) && /\b(?:in|within|under|less than|inside|by|mein|me|tak)\b/.test(t)) return 30;
  if (/\b(?:in|within|under|less than|inside)\s+(?:an|one|1|ek)\s+hour\b/.test(t)) return 60;
  const m =
    new RegExp(`\\b(?:in|within|under|less than|below|inside|by|max|maximum|at most|before)\\s+(?:about\\s+|around\\s+|the next\\s+|next\\s+)?(\\d{1,3})\\s*${MIN}\\b`).exec(t) ??
    new RegExp(`\\b(\\d{1,3})\\s*${MIN}\\s+(?:mein|me|tak|ke andar|or less|max|delivery|deliver|door|mai)\\b`).exec(t) ??
    new RegExp(`\\b(?:delivered|delivery|deliver|arrive|reach|here|there|come)\\b[a-z ]{0,20}?\\b(\\d{1,3})\\s*${MIN}\\b`).exec(t);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n >= 10 && n <= 120 ? n : undefined;
}

// ---------------------------------------------------------------------------
// 2. Price: a floor ("more than 250 rupees", "not less than 250") and ranges ("between 200 and 300")
// ---------------------------------------------------------------------------

const RS = "(?:₹|rs\\.?|inr|rupees?|rupaye|rupay|bucks)?";

export interface PriceAsk {
  minRupees?: number;
  maxRupees?: number;
}

function money(n: string | undefined): number | undefined {
  if (!n) return undefined;
  const v = Number(n.replace(/,/g, ""));
  return v >= 50 && v <= 100000 ? v : undefined;
}

/** A floor or a range said in words. A plain cap ("under 300") is the language layer's: not read here. */
export function priceAsk(raw: string): PriceAsk | undefined {
  const t = rawLow(raw).replace(/(\d),(\d)/g, "$1$2");
  const range =
    new RegExp(`\\bbetween\\s*${RS}\\s*(\\d{2,6})\\s*${RS}\\s*(?:and|to|-|–)\\s*${RS}\\s*(\\d{2,6})`).exec(t) ??
    new RegExp(`(?:^|\\s)(?:from\\s*)?${RS}\\s*(\\d{2,6})\\s*${RS}\\s*(?:to|-|–)\\s*${RS}\\s*(\\d{2,6})\\s*(?:₹|rs\\.?|rupees?)(?=\\s|$)`).exec(t);
  if (range) {
    const a = money(range[1]);
    const b = money(range[2]);
    if (a && b && b > a) return { minRupees: a, maxRupees: b };
  }
  const floor =
    new RegExp(`\\b(?:more than|above|over|at least|atleast|minimum(?: of)?|not less than|no less than|greater than|upwards of|starting at|starting from)\\s*${RS}\\s*(\\d{2,6})\\b(?!\\s*(?:people|persons?|log|min|mins|minutes|km|orders?|ratings?|reviews?))`).exec(t) ??
    new RegExp(`(?:^|\\s)${RS}\\s*(\\d{2,6})\\s*${RS}\\s*(?:or more|and above|and up|plus|\\+|se zyada|se jyada|se upar|ke upar|se oopar)(?=\\s|$)`).exec(t);
  const min = money(floor?.[1]);
  if (!min) return undefined;
  // "not more than 400", "300 se upar nahi", "700 se zyada mat": a ceiling said as a negated floor.
  const before = t.slice(Math.max(0, floor!.index - 8), floor!.index + 4);
  const after = t.slice(floor!.index + floor![0].length, floor!.index + floor![0].length + 12);
  if (/\b(?:not|no|never)\s+(?:more|over|above|greater|upwards)/.test(`${before} ${floor![0]}`.replace(/\bnot less\b|\bno less\b/, "")) || /^\s*(?:nahi|nahin|na|mat|not|no)\b/.test(after)) return undefined;
  // "over 250 but under 400": both.
  const cap = /\b(?:under|below|less than|within|max|upto|up to)\s*(?:₹|rs\.?|rupees?)?\s*(\d{2,6})\b/.exec(t.slice((floor!.index ?? 0) + floor![0].length));
  const max = money(cap?.[1]);
  return { minRupees: min, ...(max && max > min ? { maxRupees: max } : {}) };
}

// ---------------------------------------------------------------------------
// 3. Sorts: superlatives are sorts or filters, never names
// ---------------------------------------------------------------------------

const SORTS: Array<[RegExp, SortKey]> = [
  [/\b(?:nearest|closest|least distance|shortest distance|sabse paas|sabse pass|paas wala|pass wala|by distance)\b/, "nearest"],
  [/\b(?:fastest|quickest|soonest|earliest|by (?:delivery )?time|by eta|delivery time|sabse jaldi|jaldi wala)\b/, "fastest"],
  [/\b(?:cheapest|lowest price|least expensive|by price|price low to high|sabse sasta|sasta wala)\b/, "cheapest"],
  [/\b(?:best rated|highest rated|top rated|best rating|highest rating|by rating|by ratings|with (?:their |the )?ratings?|rating wise|best reviewed|top reviewed)\b/, "rating"],
  [/\b(?:most popular|most ordered|best ?sellers?|best ?selling|top sellers?|by popularity)\b/, "popular"],
];

/** The sort the words ask for, if any. */
export function sortAsk(raw: string): SortKey | undefined {
  const t = words20(raw);
  const r = rawLow(raw);
  for (const [re, k] of SORTS) if (re.test(t) || re.test(r)) return k;
  return undefined;
}

/** "Which is the nearest one?", "which one is closest", "the closest?": a question about what is on screen. */
export function isWhichSort(raw: string): boolean {
  const t = words20(raw);
  return /\b(?:which|kaunsa|konsa|kaun sa|kon sa|kaunsi|konsi)\b/.test(t) || /^(?:what s|what is|whats) the (?:nearest|closest|fastest|quickest|cheapest|best rated|highest rated|most popular)(?: one)?$/.test(t) || /^(?:the )?(?:nearest|closest|fastest|quickest|cheapest|best rated|highest rated|most popular)(?: one)?$/.test(t);
}

/** Words that name the sort back to the customer. */
export const SORT_SAY: Record<SortKey, string> = {
  nearest: "nearest first",
  fastest: "quickest to you first",
  cheapest: "cheapest first",
  rating: "highest rated first",
  popular: "most ordered first",
};

// ---------------------------------------------------------------------------
// 4. Restaurant search: "the nearest burger place", "a proper burger place", "show me Smash & Bun"
// ---------------------------------------------------------------------------

const PLACE = /\b(?:places?|restaurants?|restraunts?|resturants?|restaurent|joints?|outlets?|shops?|kitchens?|spots?|dhabas?|cafes?|eateries|eatery|stalls?|chains?)\b/;
const WHERE = /\b(?:where can i (?:get|find|eat|order)|who (?:makes|does|serves|has)|which places? (?:do|does|make|makes|serve|serves|have|has|sell|sells)|which restaurants? (?:do|does|make|makes|serve|serves|have|has))\b/;

/** True when the words ask for kitchens, not dishes. */
export function isPlaceAsk(raw: string): boolean {
  const t = words20(raw);
  if (/\b(?:place|put|placing|placed) (?:the |an |my |this |that |it )?(?:order|it)\b|\bin place of\b|\bmy place\b|\bplace order\b|\bfirst place\b/.test(t)) return false;
  return PLACE.test(t) || WHERE.test(t);
}

/** "proper", "real", "good", "best", "authentic": the customer wants a specialist, not any kitchen with one burger. */
export function wantsSpecialist(raw: string): boolean {
  return /\b(?:proper|real|actual|authentic|dedicated|specialist|speciality|specialty|serious|pure|asli|good|best|famous|top)\b/.test(words20(raw));
}

/** Real chains we never list. The customer gets "we don't list that chain; here are similar places". */
export const CHAINS: Array<[RegExp, string, string]> = [
  [/\b(?:mc ?donalds?|mcd|mac ?d)\b/, "McDonald's", "burger"],
  [/\bburger king\b/, "Burger King", "burger"],
  [/\b(?:kfc|kentucky)\b/, "KFC", "burger"],
  [/\b(?:dominos?|domino s)\b/, "Domino's", "pizza"],
  [/\bpizza hut\b/, "Pizza Hut", "pizza"],
  [/\bsubway\b/, "Subway", "sandwich"],
  [/\bstarbucks\b/, "Starbucks", "coffee"],
  [/\bbehrouz\b/, "Behrouz", "biryani"],
  [/\bfaasos\b/, "Faasos", "roll"],
  [/\bhaldirams?\b/, "Haldiram's", "chaat"],
  [/\bwow ?momo\b/, "Wow! Momo", "momo"],
  [/\btaco bell\b/, "Taco Bell", "taco"],
  [/\bchaayos\b/, "Chaayos", "chai"],
];

export function chainIn(raw: string): { name: string; form: string } | undefined {
  const t = `${rawLow(raw).replace(/['’]/g, "")} ${words20(raw)}`;
  for (const [re, name, form] of CHAINS) if (re.test(t)) return { name, form };
  return undefined;
}

// ---------------------------------------------------------------------------
// 5. Offers (we have none), reviews, past orders, why this order
// ---------------------------------------------------------------------------

/**
 * "Which one has an offer?", "any discount?", "which has the best discount?". We have no offers, coupons or
 * discounts (Sahil, round 20): the answer says so and shows best value. "Give me a discount" stays a rule change.
 */
export function isOfferAsk(raw: string): boolean {
  const t = words20(raw);
  if (!/\b(?:offers?|discounts?|deals?|coupons?|coupon codes?|promo codes?|promos?|cashback)\b/.test(`${t} ${rawLow(raw)}`)) return false;
  if (/\b(?:give me|apply|make it|add|can i get|i want|i need|extra|more)\b/.test(t) && !/\b(?:which|any|what|show|best|biggest|has|have|with|got|is there|are there)\b/.test(t)) return false;
  return true;
}

/** "How's the taste of this burger?", "what are people saying about it", "reviews of Smash & Bun", "is this place good?" */
export function isReviewAsk(raw: string): boolean {
  const t = words20(raw);
  return (
    /\b(?:reviews?|people (?:say|saying|said|think)|what do people (?:say|think)|feedback|how (?:is|s) (?:the |its |it s )?taste|how does (?:it|this|that) taste|taste kaisa|kaisa hai taste|testimonials?)\b/.test(t) ||
    /^(?:is|are) (?:this|that|the|it|these|they)\b.*\b(?:place|restaurant|kitchen|joint)\b.*\b(?:good|any good|worth it|nice|ok|okay|decent|reliable)\b/.test(t) ||
    /^(?:is|are) (?:this|that) (?:place|restaurant|kitchen|joint) (?:good|any good|worth it|nice|ok|okay|decent|reliable)\b/.test(t) ||
    /^how (?:good )?is (?:this|that) (?:place|restaurant|kitchen)\b/.test(t)
  );
}

/** "What did I order last time?" / "what do I usually get?" / "something new I haven't tried". */
export function historyAsk(raw: string): "last" | "usual" | "new" | undefined {
  const t = words20(raw);
  if (/\b(?:haven t|havent|have not|never|didn t|didnt|did not) (?:tried|try|had|ordered)\b|\bnot (?:ordered|tried|had) before\b|\bkuch naya\b|\bsomething new\b|\btry something new\b|\bsomething i haven t\b/.test(t)) return "new";
  if (/\b(?:repeat|reorder|re order|same as|same again|again|order my|get me my|send my)\b/.test(t)) return undefined;
  if (/\bwhat (?:did|have) i (?:order|ordered|get|got|have|had|eat|ate)\b|\b(?:my )?last order\b|\bprevious order\b|\bpast orders?\b|\border history\b|\bwhat i ordered\b|\bpichli baar\b|\blast time kya\b/.test(t)) return "last";
  if (/\bwhat do i (?:usually|normally|always|generally) (?:get|order|have|eat)\b|\bmy usual order\b|\bwhat s my usual\b|\bwhat is my usual\b|\bwhat do i order (?:most|usually|often)\b/.test(t)) return "usual";
  return undefined;
}

/** "Why are these in this order?", "how did you sort these?", "why is this first?" */
export function isOrderWhy(raw: string): boolean {
  const t = words20(raw);
  return /\b(?:why (?:are|is) (?:these|they|this|the list|it|the dishes|the options|those)(?: [a-z]+)? (?:in|on) (?:this|that|the) (?:order|sequence)|how (?:did|do|are|is) (?:you|these|they|the list|it|this) (?:get )?(?:sort|sorted|rank|ranked|order|ordered|arrange|arranged)|what (?:is|s) the (?:order|sorting|ranking)(?: based on)?|on what basis|kis hisab se|kis basis pe|why (?:is )?(?:this|that) (?:one )?(?:first|on top|at the top)|why in this order|what order (?:is|are) (?:these|this|they) in|why this sequence|what s the logic|what is the logic)\b/.test(t);
}

// ---------------------------------------------------------------------------
// 6. More of the same, the open start, unfinished starts, "yes" to an offer of the others
// ---------------------------------------------------------------------------

/** "Is there any other option?", "any other?", "anything else like this", "more options", "something similar". */
export function isMoreSame(raw: string): boolean {
  const t = words20(raw).replace(/^(?:ok(?:ay)? |so |and |but |hmm+ |please |can you )+/, "").replace(/ (?:please|pls|yaar|bhai|na)$/, "");
  return /^(?:is there|are there|do you have|have you got|got|you have)? ?(?:any|some)? ?(?:other|another|similar)(?: (?:option|options|choice|choices|one|ones|dish|dishes|pick|picks))?(?: (?:like this|like these|like that|here|there|available|nearby|near me|you have|for me))*$/.test(t) && t !== "" ||
    /^(?:is there|are there|do you have) (?:anything|something) (?:else|more)(?: like this| like these| like that)?$/.test(t) ||
    /^(?:anything|something) (?:else )?(?:like|similar to) (?:this|these|that|it)$/.test(t) ||
    /^(?:more|other) (?:like|similar to) (?:this|these|that)$/.test(t) ||
    /^(?:show|give)(?: me)? (?:similar|other)(?: options?| ones?| like this| like these)?$/.test(t) ||
    /^(?:koi aur|aur koi)(?: option)?(?: hai)?$/.test(t);
}

/** "What should I order today?", "what should I eat?", "I don't know what to eat", "aaj kya khaun". */
export function isOpenStart(raw: string): boolean {
  const t = words20(raw).replace(/^(?:hey |hi |hello |ok(?:ay)? |so |um+ |hmm+ |acha |accha )+/, "").replace(/ (?:please|pls|yaar|bhai)$/, "");
  return /^(?:what|wht|wat) (?:should|shall|can|could) (?:i|we) (?:eat|order|have)(?: (?:today|tonight|now|for (?:lunch|dinner|breakfast)|right now))?$/.test(t) ||
    /^what to (?:eat|order)(?: today| tonight| now)?$/.test(t) ||
    /^i (?:don t|dont|do not) know what (?:to (?:eat|order|have|get)|i want(?: to eat)?)(?: today| tonight)?$/.test(t) ||
    /^(?:not sure|no idea) what to (?:eat|order)(?: today| tonight)?$/.test(t) ||
    /^(?:aaj )?(?:kya khaun|kya khau|kya khana chahiye|kya order karu|kya mangaun|kya mangau)(?: aaj)?$/.test(t) ||
    /^kuch bhi$/.test(t);
}

/** "So I want.", "I would like", "can you": a start with nothing after it yet. */
export function isUnfinished(raw: string): boolean {
  const t = words20(raw).replace(/^(?:(?:hey+|hi+|hello+|ok(?:ay)?|so|um+|uh+|hmm+|acha|accha|listen|yaar|bhai)\s+)+/, "").trim();
  return /^(?:so |and |um+ )?(?:i want|i wanna|i would like|i d like|i need|can you|could you|can i|i m looking for|i am looking for|give me|get me|show me|let me|i was thinking|mujhe|mujhe chahiye|i want to|i want to order|i would like to)$/.test(t);
}

/** "Yes please show me other 4", "show the other 4", "tell me about the others": the yes to "want the others?". */
export function othersYes(raw: string): { n?: number } | undefined {
  const t = words20(raw).replace(/^(?:(?:yes|yeah|yep|yup|ok(?:ay)?|sure|haan|ha|ji|please|pls|go on|go ahead)\s+)+/, "").replace(/ (?:please|pls|too|as well)$/, "");
  const m = /^(?:(?:please )?(?:show|tell|give|read|list)(?: me| us)?(?: about)?(?: the)? (?:other|others|rest|remaining)(?: (\d|one|two|three|four|five|six))?(?: ones?| options?| dishes?| burgers?| picks?)?|(?:the )?(?:other|others|rest|remaining)(?: (\d|one|two|three|four|five|six))?(?: ones?| options?| too)?|what are the (?:other|others|rest)(?: ones)?|and the others?)$/.exec(t);
  if (!m) return undefined;
  const w = m[1] ?? m[2];
  const n = w ? (/^\d$/.test(w) ? Number(w) : ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 } as Record<string, number>)[w]) : undefined;
  return n ? { n } : {};
}

export function isBareYes(raw: string): boolean {
  return /^(?:yes|yeah|yep|yup|sure|haan|han|haan ji|go ahead|please do|yes please|sure please|go on|yes tell me|tell me)$/.test(words20(raw));
}

// ---------------------------------------------------------------------------
// Round 20, Sahil's live test of round 19: liking the pick, and "we can go to order"
// ---------------------------------------------------------------------------

const GO_AHEAD = /^(?:(?:ok |okay |yes |so |then |now )*(?:we can |let s |lets |can we |i d like to |i want to |i would like to )?(?:go (?:to |for |ahead (?:and |with )?)?(?:the )?order(?: it| this| that)?|go ahead|order it|place it|order this|order that|order now|proceed|done order it|done|that s the one|this is the one|that one it is|book it|let s do it|lets do it|let s go|lets go|go for it|i ll go with (?:it|this|that)|place the order)(?: then| now| please)?)$/;

/**
 * "No, I like Bun Tikki burger. We can go to order.", "let's order", "go ahead", "done, order it", "that's the one".
 * Returns the dish named in a "I like / I want X" clause, else "" (the current card). Undefined when no go-ahead.
 */
export function goAhead(raw: string): { target: string } | undefined {
  const parts = raw.split(/[.!?;]+|,\s*(?=(?:we|let|go|done|that|ok|okay|so|order|place)\b)/i).map((p) => words20(p)).filter(Boolean);
  if (!parts.some((p) => GO_AHEAD.test(p.replace(/^(?:no|nahi)\s+/, "")))) return undefined;
  let target = "";
  for (const p of parts) {
    const m = /^(?:no |nahi )?(?:i (?:really )?(?:like|love|want|ll take|will take|prefer)|give me|i m going with|going with) (?:the )?(.+)$/.exec(p);
    if (m && !/^(?:it|this|that|this one|that one)$/.test(m[1]!)) target = m[1]!.replace(/\s+(?:one|please)$/, "");
  }
  return { target };
}

/** "Oh, I love it", "I like this one", "perfect", "sounds good", "looks great": they like the pick on screen. */
export function likesPick(raw: string): boolean {
  const t = words20(raw);
  if (/\b(?:don t|dont|do not|not|no|never|hate|nahi)\b/.test(t)) return false;
  return /^(?:oh |wow |ah |ok |okay |yes |great |nice )*(?:i (?:love|like|really like|really love) (?:it|this|that|this one|that one)|love it|love this|perfect|sounds (?:good|great|perfect|nice)|looks (?:good|great|perfect|nice|tasty|yummy)|that looks (?:good|great)|this looks (?:good|great)|nice|great|awesome|yummy|tasty|mast|badhiya|accha hai|achha hai)(?: (?:let s|lets) (?:continue|go|go on|proceed)| continue| go on)?$/.test(t);
}
