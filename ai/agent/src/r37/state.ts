// Round 37 (decision 0033): the one order state. A message changes only what it mentions.
import type { ConversationState } from "../guard.ts";

export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
export type View = "categories" | "dishes" | "none";

export interface Request37 {
  meal?: Meal;
  /** A cuisine key ("north_indian") chosen as the category. */
  category?: string;
  /** A food key ("thali", "dosa", "paneer"). */
  dish?: string;
  /** Words that narrow the dish ("masala" in "masala dosa"); the dish name must say them. */
  sub?: string[];
  /** The customer's own dish words, for ranking a dish of that name first ("butter chicken"). */
  phrase?: string;
  /** A combo was asked for ("paneer curry with naan"): menu combos of the dish may show. */
  combo?: boolean;
  /** "Just dosa, no combo", "dosa akela", "only fried rice, no extras": the dish alone, never a combo or a side, through "more". */
  plain?: boolean;
  /** Dish-name words for a dish the food list doesn't know ("soya chaap"): every card's name says them. */
  words?: string[];
  /** A kitchen cuisine tag the food list doesn't know ("korean"). */
  tag?: string;
  /** A mood with no dish: light, comfort, quick, any meal dish. Set A chips (r38, José's rules in filter.ts moodFits):
   * hungry (a proper meal), bite (something small), fresh (light and fresh), sweet (a dessert), comfort, surprise. */
  mood?: "light" | "comfort" | "quick" | "surprise" | "filling" | "fibre" | "fibre_fv" | "rice" | "hungry" | "bite" | "fresh" | "sweet";
  /** The mood came from a Set A chip said on its own: José's exact rule (for "Surprise me": rated 4.5 plus, a main,
   * rice, combo or starter, most ordered first). */
  setA?: boolean;
  /** The most the customer pays, in paise (the total payable unless they said "food price"). */
  maxPaise?: number;
  /** "more than 250": the least the customer wants to pay, in paise (a floor, never a cap). */
  minPaise?: number;
  /** A rating floor the customer said. Undefined: the default floor of 4. */
  minRating?: number;
  /** "any rating": no floor. */
  anyRating?: boolean;
  maxMinutes?: number;
  /** "vrat": fasting food (Navratri, upvas), applied like veg: proper vrat dishes, or Jain and grain-free. */
  diet?: "veg" | "non_veg" | "egg" | "vrat" | "jain";
  spice?: "spicy" | "mild";
  /** "Spicy wala nahi", "the less spicy one": no hotter than this (0-4), set from the card said aloud. */
  maxSpice?: number;
  /** Every qualifier word said with the dish ("wheat" in "wheat bun burger"), kept for ranking even when the filter drops it. */
  quals?: string[];
  /** A dish named exactly ("chicken 65"): a milder pick must be that dish, never one that only contains the name. */
  nameIs?: string;
  /** "Not Jain", "with onion": Jain-named dishes no longer lead. */
  notJain?: boolean;
  /** "Classic wala", "the plain one": the plain version of the same dish ranks first. */
  prefer?: boolean;
  /** A kitchen named ("burger from Smash & Bun", "from there"): only its dishes. */
  kitchen?: { id: string; name: string };
  /** "the cheapest burger": the lowest total first among the dishes that fit. */
  cheapest?: boolean;
  /** "Something new I haven't tried": dishes from the order history are left out. */
  notTried?: boolean;
  /** Food and cuisine keys ruled out. Kept until start over or asked for again. */
  exclude: string[];
}

export interface State37 {
  req: Request37;
  /** A diet the profile does not allow was asked ("non-veg" from a veg profile): the turn asked, and what is allowed. */
  dietAsk?: { turn: number; diet: "veg" | "egg" };
  /** A meat dish asked from a veg profile: no veg card of it until the customer says yes (Steve, fresh3). */
  vegBlock?: { dish: string; meat: string };
  /** The two cards said aloud on the last dish turn (a bare yes asks "which one" with these). */
  aloud?: string[];
  view: View;
  /** Category labels shown since the last broad request. */
  shownCats: string[];
  /** The kinds on screen now, in order ("pehla wala" is the first). */
  catScreen?: string[];
  /** Set once "that's every plain dosa; other dosas too?" was asked: the next "more" or yes widens. */
  widenOk?: boolean;
  /** Dish ids shown for the current request ("more" never repeats them). */
  shownDishes: string[];
  /** Every dish shown in the chat (capped): never repeated by "more". */
  seenAll?: string[];
  /** The cards on screen, in order. */
  screen: string[];
  /** The card a plain yes takes (the first one said aloud). */
  offer?: { optionId: string; turn: number };
  /** Closest cards offered for this request, so a correction offers the next one. */
  closestShown: string[];
  /** The request as it was before the last filter change ("I asked for a thali" restores the dish from here). */
  lastDish?: string;
  lastReply?: string;
  /** Genie's last question offered a search ("Want a different chicken dish?"): a plain yes runs these words. */
  yesRuns?: { reply: string; words: string };
  /** How many unclear lines in a row. */
  unclear: number;
  /** Turn counter for wording (deterministic). */
  turn: number;
  /** The last intent read (debug view). */
  lastIntent?: string;
}

export function emptyRequest(): Request37 {
  return { exclude: [] };
}

export function state37(s: ConversationState): State37 {
  const c = s as ConversationState & { r37?: State37 };
  c.r37 ??= { req: emptyRequest(), view: "none", shownCats: [], shownDishes: [], screen: [], closestShown: [], unclear: 0, turn: 0 };
  return c.r37;
}

/** The rating floor in force: what the customer said, else 4; none after "any rating". */
export function floorOf(r: Request37): number | undefined {
  if (r.anyRating) return undefined;
  return r.minRating ?? 4;
}

export function hasFilters(r: Request37): boolean {
  return r.maxPaise !== undefined || r.minRating !== undefined || r.maxMinutes !== undefined || !!r.anyRating;
}
