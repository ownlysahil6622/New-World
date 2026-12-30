/**
 * Shared types for the New World prototype. THE CONTRACT.
 * Everyone imports from here: `import type { ... } from "@newworld/orders/types"`.
 * Change only with a PR that also updates docs/decisions/0002-prototype-stack-and-contract.md.
 *
 * Money rule: every amount in the domain and the API is an integer number of PAISE
 * (field names end in `Paise`). The seed file uses whole RUPEES (names end in `Rupees`)
 * because people write it by hand; the loader multiplies by 100. Never use floats for money.
 */

// ---------------------------------------------------------------------------
// Basic enums
// ---------------------------------------------------------------------------

/** Indian food marking. A "veg" customer sees only veg; "egg" sees veg + egg; "non_veg" sees all. */
export type Diet = "veg" | "egg" | "non_veg";

/** 0 none, 1 mild, 2 medium, 3 hot, 4 very hot. */
export type SpiceLevel = 0 | 1 | 2 | 3 | 4;

/** Closed list. Allergen filtering is done in code, never by the model. */
export type Allergen =
  | "gluten"
  | "dairy"
  | "egg"
  | "peanut"
  | "tree_nut"
  | "soy"
  | "sesame"
  | "mustard"
  | "fish"
  | "shellfish";

export type Course =
  | "starter"
  | "main"
  | "bread"
  | "rice"
  | "side"
  | "dessert"
  | "drink"
  | "combo";

/**
 * Round 22 (additive): what a dish IS, so the assistant can filter "pizza", "momos", "cake" exactly instead of
 * guessing from words ("fish cake" is not cake, "Pizza Burger" is a burger). "other" when unsure.
 * Round 36 (decision 0032): "thali" is a real thali or plated meal (thali, meals, sadya, oota, bhojan, bhoj,
 * thakali set); every other meal combo ("Bun Maska Chai Combo", "Rajma Chawal", "Dosa + Vada") is "combo".
 * Both are a whole meal on their own.
 */
export type DishKind =
  | "pizza" | "momos" | "dumpling" | "dosa" | "uttapam" | "idli" | "vada" | "noodles"
  | "fried_rice" | "manchurian" | "chinese_other" | "soup" | "cake" | "pastry" | "cheesecake" | "brownie"
  | "waffle" | "ice_cream" | "kulfi" | "sundae" | "sorbet" | "gelato" | "shake" | "dessert_other"
  | "salad" | "bowl" | "burger" | "biryani" | "rice" | "curry" | "dal" | "bread"
  | "kebab" | "dry_fry" | "roll" | "sandwich" | "pasta" | "thali" | "chaat" | "snack"
  | "egg" | "fried_chicken" | "hot_dog" | "sushi" | "drink" | "combo" | "other";
/** Momo cooking style or dosa style, e.g. "steamed", "tandoori", "masala", "rava", "set", "ghee_roast". */
export type DishStyle = string;
export type PizzaCrust = "regular" | "thin" | "cheese_burst" | "pan" | "wood_fired" | "whole_wheat" | "gluten_free";
export type DishSize = "regular" | "medium" | "large";
/**
 * Round 30 (additive): what a dish is made from, its main base, grain and ingredients (closed list).
 * lentil = all pulses (dal, moong, chana, besan, urad, rajma); millet = ragi, jowar, bajra and the small millets;
 * rice includes poha (flattened rice); wheat includes rava, maida and atta. Derived by
 * services/orders/src/menu-gen/made-from.ts; "breakfast without wheat or rice" filters on it.
 */
export type MadeFrom =
  | "wheat" | "rice" | "millet" | "oats" | "lentil" | "corn" | "potato" | "quinoa" | "sabudana"
  | "fruit" | "vegetable" | "paneer" | "dairy" | "egg" | "chicken" | "mutton" | "fish" | "seafood" | "nuts" | "other";

/** Round 22 (additive): optional fields on a dish. */
export interface DishVariantFields {
  kind?: DishKind;
  /** Momos: steamed | fried | pan_fried | tandoori | jhol | kurkure | chilli | afghani | butter_garlic. Dosa: masala | rava | set | paper | plain | ... */
  style?: DishStyle;
  crust?: PizzaCrust;
  size?: DishSize;
  /** Cakes and cheesecakes: weight in grams (500, 1000 ...). `serves` stays the source of truth for people. */
  weightG?: number;
  /**
   * Round 30: main base, grain and ingredients, in MadeFrom order, never empty. Every dish in the seed and
   * the generated menu has it (optional in the type so older seeds still load). A wheat dish declares gluten.
   */
  madeFrom?: MadeFrom[];
}

export type ISODateTime = string; // e.g. "2026-12-23T19:30:00.000Z"

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Photo {
  /** true until we have real photos. UI shows a styled placeholder with `alt`. */
  placeholder: boolean;
  /** Short description of what the photo shows, also used as alt text. */
  alt: string;
  /** Optional path under apps/web/public, e.g. "/dishes/dsh_x.jpg". */
  url?: string;
}

// ---------------------------------------------------------------------------
// Seed file: services/orders/seed/restaurants.json  (written by José)
// ---------------------------------------------------------------------------

export interface SeedRestaurantsFile {
  version: 1;
  city: "Bengaluru";
  restaurants: SeedRestaurant[];
}

export interface SeedRestaurant {
  /** Stable id, "rst_" + kebab slug, e.g. "rst_meghana-style-biryani". */
  id: string;
  name: string;
  /** Bengaluru neighbourhood. Round 15: always "Koramangala". */
  area: string;
  location: LatLng;
  cuisines: string[]; // lowercase, e.g. ["biryani", "andhra"]
  /** Average minutes from accepted to ready. */
  prepTimeMinutes: number;
  /** Charged once per order. 0 is allowed and must be shown. */
  packagingFeeRupees: number;
  /** Local time, 24h "HH:MM". close < open means it closes after midnight. */
  openHours: { open: string; close: string };
  /** One honest line about the place, max 120 chars. */
  blurb: string;
  /**
   * Demo trust data (decision 0004), written by services/orders/scripts/trust-data.mjs.
   * Sample numbers for the prototype, not real reviews. All optional.
   */
  rating?: number; // 1.0-5.0, one decimal
  ratingCount?: number; // whole number >= 0
  onTimePct?: number; // whole number 0-100
  hygiene?: "A" | "B";
  /** At most 5. Each dishId must be a dish of this restaurant. */
  reviews?: RestaurantReview[];
  dishes: SeedDish[];
}

export interface SeedDish extends DishVariantFields {
  /** Stable id, "dsh_" + kebab slug, unique across the whole file. */
  id: string;
  name: string;
  /** Honest, appetising, max 160 chars. What it is, how it tastes, how much. No hype words. */
  description: string;
  priceRupees: number; // integer, menu price for one portion
  diet: Diet;
  /** Optional (additive). Jain: no onion, garlic or root vegetables. Missing means false. */
  jain?: boolean;
  spiceLevel: SpiceLevel;
  /** REQUIRED. Empty array means "contains none of the listed allergens". */
  allergens: Allergen[];
  /** How many people one portion feeds, e.g. 1, 2. */
  serves: number;
  /** Optional portion note, e.g. "8 pieces", "500 ml". */
  portion?: string;
  course: Course;
  /** Free-form lowercase tags for search, e.g. ["biryani", "dum", "chicken"]. */
  tags: string[];
  photo: Photo;
  available: boolean;
  /** Demo trust data (decision 0004). rating 1.0-5.0 one decimal; counts whole numbers >= 0. */
  rating?: number;
  ratingCount?: number;
  ordersThisWeek?: number;
}

// ---------------------------------------------------------------------------
// Seed file: services/orders/seed/customers.json  (written by Werner)
// ---------------------------------------------------------------------------

export interface SeedCustomersFile {
  version: 1;
  customers: SeedCustomer[];
}

export interface SeedCustomer {
  id: string; // "cus_demo" is the default customer the UI uses
  name: string;
  phone: string; // fake, e.g. "+91 90000 00001"
  address: Address;
  tasteProfile: TasteProfile;
  /** Past orders used for "the usual". Restaurant/dish ids must exist in restaurants.json. */
  pastOrders: Array<{
    restaurantId: string;
    lines: CartLine[];
    placedAt: ISODateTime;
  }>;
}

// ---------------------------------------------------------------------------
// Domain
// ---------------------------------------------------------------------------

export interface Restaurant {
  id: string;
  name: string;
  area: string;
  location: LatLng;
  cuisines: string[];
  prepTimeMinutes: number;
  packagingFeePaise: number;
  openHours: { open: string; close: string };
  blurb: string;
  /** Demo data (decision 0004): sample ratings, reliability and reviews in the prototype. */
  rating?: number;
  ratingCount?: number;
  onTimePct?: number;
  hygiene?: "A" | "B";
  reviews?: RestaurantReview[];
}

export interface RestaurantReview {
  dishId?: string;
  name: string;
  stars: number;
  text: string;
}

export interface Dish extends DishVariantFields {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  pricePaise: number;
  diet: Diet;
  /** Optional (additive). Always set by the service; true for Jain dishes. */
  jain?: boolean;
  spiceLevel: SpiceLevel;
  allergens: Allergen[];
  serves: number;
  portion?: string;
  course: Course;
  tags: string[];
  photo: Photo;
  available: boolean;
  /** Demo data (decision 0004): sample ratings in the prototype. */
  rating?: number;
  ratingCount?: number;
  ordersThisWeek?: number;
}

export interface Address {
  label: string; // "Home", "Office"
  line: string; // "12, 4th Cross, HAL 2nd Stage"
  area: string; // "Koramangala"
  location: LatLng;
}

export interface TasteProfile {
  /** Strictest diet the customer accepts. Enforced in code. */
  diet: Diet;
  /** Enforced in code: dishes containing any of these are never returned. */
  allergens: Allergen[];
  /** Preferred spice, used for ranking and "the usual spice". */
  spiceLevel: SpiceLevel;
  likes: string[]; // cuisines or tags, e.g. ["biryani", "south indian"]
  dislikes: string[]; // tags to rank down, e.g. ["mushroom"]
  /** Typical spend per person, for ranking only. */
  usualBudgetPerPersonPaise?: number;
  /** Optional (additive). Jain: only dishes marked Jain. Enforced in code, like diet. */
  jain?: boolean;
  /** Optional (additive). Vegan: veg dishes with no dairy and no egg. Enforced in code, like diet. */
  vegan?: boolean;
}

// ---------------------------------------------------------------------------
// Taste learning (additive). Rules in services/orders/src/taste.ts.
// The service learns spice, favourite cuisines, budget and dislikes from delivered
// orders and card edits. Diet and allergens are NEVER learned: only the customer
// changes them (updateTasteProfile).
// ---------------------------------------------------------------------------

/** A card edit the agent or UI reports. */
export type TasteEditSignal =
  | { type: "less_spicy" }
  | { type: "more_spicy" }
  | { type: "cheaper" }
  /** The customer removed this dish from a card or cart. */
  | { type: "removed_dish"; dishId: string };

export type LearnedField = "spiceLevel" | "likes" | "dislikes" | "usualBudgetPerPersonPaise";

/** One thing the app learned, in words the customer can read and undo. */
export interface TasteInsight {
  id: string;
  field: LearnedField;
  /** e.g. "Usual spice: medium → mild" */
  change: string;
  /** e.g. "You asked for less spicy twice." */
  because: string;
  at: ISODateTime;
}

/** GET /api/customers/:customerId/taste -> "What I've learned about you". */
export interface TasteInsights {
  customerId: string;
  profile: TasteProfile;
  /** Newest first. */
  learned: TasteInsight[];
  /** Signals counted but not yet strong enough to change anything, in words. */
  watching: string[];
  /** Always shown: what is never learned. */
  note: string;
  /** True while the customer has paused learning: no signal changes anything. */
  paused: boolean;
  /** Set by "Forget what you learned": history before this is not used for guesses. */
  forgottenAt?: ISODateTime;
}

// ---------------------------------------------------------------------------
// Proactive nudge (GET /api/customers/:customerId/nudge). Built by ai/agent/src/nudge.ts,
// deterministic, no model call. A tap (or a spoken yes) sends reorder_usual, which opens
// the confirmation card only; paying is always the customer's own tap.
// ---------------------------------------------------------------------------

export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

export interface Nudge {
  /** e.g. "Friday, 8 pm — your usual Chicken Dum Biryani?" */
  text: string;
  /** The two halves of `text`, for a card: "Friday, 8 pm" / "Your usual Chicken Dum Biryani?" */
  eyebrow: string;
  question: string;
  /** Send { type: "reorder_usual", usualId } when tapped. */
  usualId: string;
  restaurantName: string;
  /** Quick-reply label. */
  chip: string;
  /** Why we are suggesting it, in words (for "why am I seeing this?"). */
  why: string;
  slot: MealSlot;
  restaurant: { id: string; name: string; area: string; cuisines: string[] };
  lines: Array<{ dishId: string; name: string; qty: number; diet: Diet }>;
  /** From a fresh quote, every fee included. */
  grandTotalPaise: number;
  eta: Eta;
  /** What it cost last time, when known. */
  lastTotalPaise?: number;
}

export interface NudgeResponse {
  nudge: Nudge | null;
}

export interface OrderHistoryEntry {
  orderId: string;
  restaurantId: string;
  lines: CartLine[];
  grandTotalPaise: number;
  placedAt: ISODateTime;
  /** Round 8 (additive): wallet credit used on that order, so "what changed" compares pre-credit totals. */
  creditPaise?: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: Address;
  tasteProfile: TasteProfile;
  /** Newest first. Seeded past orders plus orders delivered in this session. */
  orderHistory: OrderHistoryEntry[];
  /**
   * Round 9 (additive, decision 0006): set once the customer has ANSWERED the allergy question,
   * even with "nothing". Undefined means "never asked", whatever `allergens` holds. Silence is
   * never "no allergies": buildCart, quote, placeOrder and confirmOrder refuse an unconfirmed
   * customer with `allergies_unconfirmed` (409). Check with allergiesConfirmed(c).
   */
  allergyCheck?: AllergyCheck;
}

/** Round 9: when and how the allergy answer was given. "legacy" = saved before round 9. */
export interface AllergyCheck {
  confirmedAt: ISODateTime;
  via: "setup" | "profile" | "legacy";
}

/** A repeat pattern derived from orderHistory (same restaurant + same lines). */
export interface Usual {
  id: string; // "usl_" + stable hash of restaurantId + lines
  restaurantId: string;
  restaurantName: string;
  lines: Array<CartLine & { name: string }>;
  timesOrdered: number;
  lastOrderedAt: ISODateTime;
}

export interface CartLine {
  dishId: string;
  qty: number; // integer >= 1
}

/** One cart = one restaurant. */
export interface Cart {
  id: string; // "crt_..."
  customerId: string;
  restaurantId: string;
  lines: CartLine[];
  createdAt: ISODateTime;
}

export interface TaxLine {
  label: string; // "GST on food (5%)"
  ratePct: number; // 5
  amountPaise: number;
}

/**
 * Every rupee the customer pays. Invariant (tested):
 * grandTotalPaise = itemTotalPaise + deliveryFeePaise + packagingFeePaise
 *                   + platformFeePaise + taxesPaise - (creditPaise ?? 0)
 * and taxesPaise = sum(taxLines.amountPaise).
 */
export interface Bill {
  itemTotalPaise: number;
  deliveryFeePaise: number;
  packagingFeePaise: number;
  /** Always present, 0 in the prototype, shown as "Platform fee ₹0". */
  platformFeePaise: number;
  taxesPaise: number;
  taxLines: TaxLine[];
  /**
   * Wallet credit used on this bill (round 4, "Fix it in one tap"). Absent when 0. Credit is a
   * payment-side discount: taxes stay computed on the pre-credit amounts, and
   * grandTotalPaise = items + delivery + packaging + platform + taxes - creditPaise.
   */
  creditPaise?: number;
  grandTotalPaise: number;
}

export interface Eta {
  minMinutes: number;
  maxMinutes: number;
}

export interface QuoteLine {
  dishId: string;
  name: string;
  qty: number;
  unitPricePaise: number;
  lineTotalPaise: number;
}

/** A priced cart. Valid for 10 minutes. Prices on every card come from a Quote. */
export interface Quote {
  id: string; // "qte_..."
  cartId: string;
  customerId: string;
  restaurantId: string;
  lines: QuoteLine[];
  bill: Bill;
  eta: Eta;
  deliverTo: Address;
  createdAt: ISODateTime;
  expiresAt: ISODateTime;
}

export type OrderStatus =
  | "awaiting_confirmation" // created by the agent's place_order; customer has not tapped yet
  | "awaiting_payment" // customer tapped "Pay with UPI"; simulated UPI screen open
  | "payment_failed" // simulated failure; customer can retry
  | "paid"
  | "accepted" // restaurant accepted
  | "preparing"
  | "picked_up"
  | "arriving"
  | "delivered"
  | "cancelled";

export interface OrderEvent {
  status: OrderStatus;
  at: ISODateTime;
  /** Customer-facing line shown in the chat, e.g. "Ravi picked up your order". */
  message: string;
}

export interface Rider {
  name: string; // fake
  vehicle: string; // "Scooter KA 01 AB 1234" (fake)
  /** Masked, fake. "+91 9•••• ••321". Never a real number. */
  phoneMasked: string;
}

export interface Order {
  id: string; // "ord_..."
  customerId: string;
  quoteId: string;
  restaurantId: string;
  restaurantName: string;
  lines: QuoteLine[];
  bill: Bill;
  eta: Eta;
  deliverTo: Address;
  status: OrderStatus;
  /** Oldest first. Tracking events after "paid" are derived from time (see contract). */
  timeline: OrderEvent[];
  paymentId?: string;
  rider?: Rider;
  /** Set when the order becomes "delivered" (same time as the timeline's delivered event). */
  deliveredAt?: ISODateTime;
  /** Set once the customer reported a problem (supportApi.report). Hide "Something wrong?" then. */
  issue?: { kind: IssueKind; creditPaise: number; at: ISODateTime; note?: string };
  /** Round 8 (additive): the customer's one door-moment answer for this order. */
  doorAnswer?: { kind: DoorAnswer["kind"]; at: ISODateTime };
  /** Round 8 (additive): set on delivery. Minutes before the ETA's latest minute; negative = late. */
  minutesEarly?: number;
  /**
   * Round 9: true on the customer's first order (no history and no other paid order when placed).
   * Optional (additive) so test doubles keep compiling; the service always sets it.
   */
  firstOrder?: boolean;
  createdAt: ISODateTime;
  /** Order must be confirmed before this, else it becomes "cancelled". */
  confirmBy: ISODateTime;
}

export type PaymentStatus = "pending" | "succeeded" | "failed";

/** SIMULATED. No gateway, no keys, no real money. */
export interface Payment {
  id: string; // "pay_..."
  orderId: string;
  method: "upi_simulated";
  amountPaise: number;
  /** Shown on the fake UPI screen. Not a real VPA. */
  payeeVpa: "newworldfoods.placeholder@upi";
  payeeName: "New World Foods (placeholder)";
  status: PaymentStatus;
  createdAt: ISODateTime;
  completedAt?: ISODateTime;
}

// ---------------------------------------------------------------------------
// Agent reply shape (what the chat renders)
// ---------------------------------------------------------------------------

export interface CardDish {
  dishId: string;
  name: string;
  qty: number;
  description: string;
  diet: Diet;
  spiceLevel: SpiceLevel;
  allergens: Allergen[];
  photo: Photo;
  /** Round 12 (additive): how many one portion feeds, from Dish.serves. Undefined when unknown; never guessed. */
  serves?: number;
}

/** One of the (usually two) suggestions. Every number is hydrated from a Quote, never from model text. */
/** Round 16 (decision 0013 §4): one reason to trust a card. Built from data only; no evidence, no reason. */
export interface Reason {
  kind: "top_nearby" | "known_for" | "taste" | "loved" | "fast" | "value" | "contrast" | "near";
  /** Short bold claim, e.g. "Known for it". */
  claim: string;
  /** The number or source behind it, e.g. "1 in 3 orders here (sample)". */
  evidence: string;
  /** A near miss ("a bit milder than you like"): always shown, never hidden. */
  near?: boolean;
}

export interface OptionCard {
  optionId: string; // "opt_..."
  /** Round 16: up to 3 (5 after "Why this?"), strongest first. A runner-up's first is its contrast with the hero. */
  reasons?: Reason[];
  quoteId: string;
  restaurant: { id: string; name: string; area: string };
  /** Short title, e.g. "Chicken dum biryani for two". */
  headline: string;
  /** One honest line on why it fits, e.g. "Medium spice, ₹712 all in, your usual place". */
  whyThis: string;
  dishes: CardDish[];
  bill: Bill;
  eta: Eta;
  isUsual: boolean;
  /** Real checks against the customer's profile (decision 0004). Never demo data. */
  match?: {
    score: number;
    checks: MatchCheck[];
    /** How the score is worked out: parts that sum exactly to score (decision 0004, Steve). */
    parts?: { label: string; points: number; max: number }[];
    /** One short, checkable reason for the list row, e.g. "₹76 under budget". Never vague ("Quick and mild"). */
    reason?: string;
  };
  /** Demo data, labelled once in the UI as sample data. */
  social?: {
    rating?: number;
    ratingCount?: number;
    ordersThisWeek?: number;
    restaurantRating?: number;
    onTimePct?: number;
    hygiene?: "A" | "B";
  };
  history?: { timesOrdered?: number };
  /** Round 8 (additive): small group order. Who each dish is for, and each check per diner. */
  group?: GroupCardInfo;
}

export interface MatchCheck {
  label: string;
  ok: boolean;
  kind: "diet" | "allergy" | "spice" | "budget" | "history";
}

/** Shown after the customer picks an option. Only a customer tap moves it forward. */
export interface ConfirmationCard {
  orderId: string;
  restaurant: { id: string; name: string; area: string };
  lines: QuoteLine[];
  bill: Bill;
  eta: Eta;
  deliverTo: Address;
  confirmBy: ISODateTime;
  businessName: "New World Foods (placeholder)";
  /** Round 8 (additive): carried from the chosen group card. */
  group?: GroupCardInfo;
  /**
   * Round 9 (additive): only on the customer's first order (no history, no paid order). Three
   * lines the service has checked; the UI shows them verbatim.
   */
  firstBill?: FirstBillLines;
}

/** Round 9: the three first-bill lines. Each one a fact the code checked. */
export interface FirstBillLines {
  /** "Every rupee shown, nothing added later." Asserted: grand total = sum of its parts. */
  allIn: string;
  /** "Allergies checked: peanuts ✓" after re-checking every line, or "You told us: nothing to avoid". */
  allergies: string;
  /** "Late or wrong? Credit in one tap." The existing report-issue promise (decisions 0003, 0004). */
  promise: string;
}

export interface AgentReply {
  /**
   * Round 31 (decision 0028, web contract): the one-sentence confirm question ("One Mini Veg Biryani, ₹213 in total, to
   * your home in Koramangala?"). Sent with no `confirmation` and no order act; the bill comes on the yes after it.
   * `to` is the address in words ("your home in Koramangala"), absent when the data has none (the line asks).
   */
  confirm?: { optionId: string; qty: number; totalPaise: number; to?: string };
  /** Round 31 (Liang B): the order is for someone else; the web shows the recipient form (details stay on the phone). */
  needs?: "recipient";
  /** Round 31 (Liang B): "Take your time." The web pauses the mic and waits. */
  wait?: boolean;
  /** Round 22: dish ids the customer just turned down in words ("I don't want X"). The app saves them to avoidDishIds. */
  rejected?: string[];
  /** Always present. Plain, short, WhatsApp-style. */
  text: string;
  /** 0 or 2 cards (1 only when just one thing fits, e.g. "the usual"). */
  options?: OptionCard[];
  confirmation?: ConfirmationCard;
  /** Optional quick-reply chips, e.g. ["Less spicy", "Veg only", "The usual"]. */
  suggestions?: string[];
  /**
   * One short line, set whenever allergies or diet left something out, e.g.
   * "Left out anything with peanuts." Also part of `text`; the UI shows it as the allergy line.
   */
  filtered?: string;
  /** Round 9: one-tap tweaks still able to change something. Set while the customer has no history. */
  tweaks?: Tweak[];
  /** Round 9: "I took: veg · under ₹500 · mild". Never holds allergens. */
  took?: TookLine;
  /** Round 11 (decision 0007 §1.5): set when this reply answers a question about one dish. `text` holds the full answer. */
  answer?: DishAnswer;
  /** Round 11: at most 3 structured chips, shown in the same row as `suggestions`. */
  actions?: ReplyAction[];
  /** Round 11 (§2.2): the optionId whose slot this reply's single card (or nothing) replaces. */
  replaces?: string;
  /** Round 11 (§2.4): undo for the latest dismissal. Valid until the next input of any other type. */
  undo?: { optionId: string; label: string };
  /**
   * Round 13 (decision 0010 §2.3): the optionId of a card already on screen that this reply points at
   * ("which is less spicy?"). Ring that card and scroll it into view. Never a new card.
   */
  highlight?: string;
  /**
   * Round 13 (decision 0010 §4): the confidence close. One summary line built from dish fields and a fresh
   * quote, e.g. "Paneer Biryani, Behrouz · veg, no nuts listed · medium (2 of 4) · serves 1 · ₹289 all in · 30 min".
   * Shown as one compact row above the "Order this" action (in `actions`). `quoteId` is the quote the ₹ came from.
   */
  close?: ConfidenceClose;
  /**
   * Round 13: what we're still looking for (the top-bar anchor). Set on every reply while a thread is
   * open; `null` when the thread was cleared this turn; absent when there was never one.
   */
  thread?: ThreadAnchor | null;
  /** Round 13: set on a "more" reply (a batch appended under the list, or the honest "that's all"). */
  more?: { requested: number; added: number; totalNearby: number };
  /** Round 16 (decision 0013 §7): the hero optionId; always options[0] when set. */
  pick?: string;
  /** Round 16: ordered optionIds after the hero (options[1..]). */
  runnerUps?: string[];
  /** Round 16: the N the customer asked for ("5 burgers"), honoured; absent when none was said. */
  count?: number;
  /** Round 16: true for "which one should I try?" replies: exactly one card. */
  onePick?: boolean;
  /** Round 16: cold start ("What are you in the mood for?"): no cards; each option's `text` is sent when tapped. */
  ask?: { question: string; options: { label: string; text: string }[] };
  /** Round 16: at most 2 sentences for voice: the pick, one reason, then a question. */
  spoken?: string;
  /**
   * Round 19 (decision 0014): what the screen should do next, said by the customer in words.
   * "order": open the bill for that card (never pays). "pay": open the UPI sheet, with `app` pre-chosen
   * so it sits at the PIN step. The PIN is only ever typed by the customer; nothing here can pay.
   */
  act?: { kind: "order"; optionId: string; pay?: { app?: "A" | "B" | "C" } } | { kind: "pay"; app?: "A" | "B" | "C" };
  /**
   * Round 24 (decision 0019): the one closing question, set when the reply ends with "Shall I open the bill for X?".
   * In rules mode `question` is already the last sentence of `text` (with Claude writing, it is not: show it). The first chip
   * ("Yes, open the bill") sends the yes. A yes opens the bill for `optionId` (act "order"); it never pays.
   * An empty `question` means the offer still stands from the turn before and was already said: not shown or spoken again.
   */
  offer?: { kind: "bill"; optionId: string; question: string };
  /**
   * Round 29 (rule D, Carmack's review): the one card this reply offers as the closest there is, with its miss said
   * in the text ("₹60 over your ₹500. Want it?"). A code flag, so checks never key on the wording.
   */
  closest?: string;
  /**
   * Round 20: restaurants, when the customer asks for places ("nearest burger place", "a proper burger
   * place", "show me Smash & Bun"). Shown as restaurant cards, visibly different from dish cards.
   */
  restaurants?: RestaurantCard[];
  /**
   * Round 23 (decision 0017 §6): a side-by-side comparison of cards in `options`, in column order.
   * `text` holds the verdict line, shown above the comparison.
   */
  compare?: { optionIds: string[] };
}

/** Round 13: see AgentReply.close. Every number comes from the quote `quoteId`; the bill uses the same quote. */
export interface ConfidenceClose {
  dishId: string;
  restaurantId: string;
  qty: number;
  /** "Paneer Tikka Biryani, Saffron Handi Biryani · veg, no peanuts listed · medium (2 of 4) · serves 1 · ₹368 all in · 35 min" */
  line: string;
  quoteId: string;
  /** The quote's grandTotalPaise. Equals the bill's hero total for this order. */
  totalPaise: number;
  /** The quote's ETA, minutes (min and max as on the quote). */
  eta: { minMinutes: number; maxMinutes: number };
}

/** Round 13: the thread anchor. Facets in display order; allergies never appear. */
export interface ThreadAnchor {
  /** "biryani", "light food": the thread's dish word, singular, lower case. */
  dishWord: string;
  facets: Array<{ key: "dish" | "diet" | "budget" | "spice" | "people"; label: string }>;
}

// ---------- Round 11: dish answers and "Not this" (decision 0007) ----------

export type QuestionKind =
  | "spice" | "diet" | "jain" | "vegan" | "allergen" | "ingredient"
  | "serves" | "price" | "eta" | "rating" | "unknown";

export interface DishAnswer {
  kind: QuestionKind;
  dishId: string;
  restaurantId: string;
  verdict: "yes" | "no" | "info" | "unknown";
  /** True when the dish breaks the customer's diet or allergies. The UI shows no Order button. */
  blocked?: boolean;
}

/** A chip that sends structured input, so a tap is never re-parsed as text. */
export interface ReplyAction {
  /** "Order this", "Something milder", "See dish details". */
  label: string;
  /** Sent as-is on tap. */
  input?: ChatInput;
  /** UI-only: open the trust sheet for this dish. */
  open?: { dishId: string; restaurantId: string };
}

/** What a text input is about while the trust sheet is open (§1.6). Unknown ids are ignored, never an error. */
export interface ChatFocus {
  optionId?: string;
  dishId?: string;
}

/**
 * Round 20 (additive): the bill the customer is looking at when they speak or type, so "is it spicy?" or
 * "make it 2" is read against that bill, and "let's pay" never gets "still on burger". The web opens the
 * UPI sheet itself for pay words; this tells the agent the same thing. Old clients omit it.
 */
export interface ChatBillContext {
  /** The bill sheet is open on screen (not folded into the conversation). */
  open: boolean;
  /** The bill's order (ConfirmationCard.orderId). */
  orderId: string;
  /** The option card it came from, when it came from one. */
  optionId?: string;
  /** The bill's grand total on screen, in paise. */
  totalPaise?: number;
}

/** `similar` tweak: an ordinary tweak, or "without the allergen that blocked it", or "a veg one like it". */
export type SimilarTweak = Tweak | "without_allergen" | "veg";

export type AgentMode = "llm" | "rules";

// ---------------------------------------------------------------------------
// Round 8 (decision 0005, build plan 0005). All additive.
// ---------------------------------------------------------------------------

// ---------- Round 8: ready when you open ----------
export interface ReadyReorder {
  kind: "usual" | "closed_fallback";
  usualId?: string; // set when kind = "usual"
  restaurant: { id: string; name: string; area: string };
  lines: Array<{ dishId: string; name: string; qty: number; diet: Diet }>;
  quoteId: string; // fresh quote made for this response
  bill: Bill; // every number shown comes from here
  eta: Eta;
  reason: string; // "You've ordered this 3 times · most often on Fridays"
  /** Loved note behind it, when there is one: "You loved this on 12 Dec". */
  lovedLine?: string;
  changed?: string; // "₹20 more than last time" | "Paneer tikka is off the menu, swapped for…"
  lastTotalPaise?: number; // pre-credit total last time
  /** kind = "closed_fallback": why the usual is not offered. */
  closed?: { usualName: string; restaurantName: string; line: string }; // "Meghana's is closed now. Closest safe match:"
}
/** GET /api/customers/:customerId/ready[?now=] */
export interface ReadyResponse {
  ready: ReadyReorder | null;
  /**
   * Round 9: the first plate for a brand-new customer. Computed only when `ready` is null (ready
   * wins). null for unknown/unconfirmed customers, anyone with history, or when nothing is open.
   * Absent on builds whose agent has no firstPlate() yet.
   */
  first?: FirstPlate | null;
}

// ---------- Round 8: door moment + taste notes ----------
export type NotForMeReason = "too_spicy" | "too_bland" | "too_oily" | "too_small";
export type DoorAnswer =
  | { kind: "loved" }
  | { kind: "not_for_me"; reason?: NotForMeReason }
  | { kind: "something_wrong" }; // UI opens the existing report flow; no note is made
/** POST /api/orders/:orderId/door */
export interface DoorAnswerRequest {
  customerId: string;
  answer: DoorAnswer;
}
/** Errors: not_delivered, already_reported (answered once per order), not_found, bad_request. */
export interface DoorAnswerResponse {
  note?: TasteNote;
  message: string;
}

export interface TasteNote {
  id: string; // "tn_..."
  kind: "loved" | "notForMe";
  reason?: NotForMeReason; // notForMe only
  dishId: string; // the order's main dish
  restaurantId: string;
  createdAt: ISODateTime;
  source: { type: "door"; orderId: string };
}
/** GET /api/customers/:customerId/notes, newest first. DELETE /api/customers/:customerId/notes/:noteId returns the same. */
export interface TasteNotesResponse {
  notes: TasteNote[];
}

// ---------- Round 8: small groups ----------
export interface GroupDiner {
  label: string;
  count: number;
  /** Round 23 (additive): "egg" = veg or egg dishes, never meat or fish. */
  diet?: "veg" | "egg" | "non_veg";
  jain?: boolean;
  vegan?: boolean;
  /** Round 23 (additive): this diner's allergies. Like the group's, they apply to the WHOLE order. */
  allergens?: Allergen[];
}
/**
 * Round 23 (decision 0018): "dinner for 10, 3 are veg" -> { veg: 3, non_veg: 7 }. Each count is a whole
 * number >= 0; they add up to GroupRequest.size. Diners built from it are labelled "3 veg", "7 non-veg",
 * "1 egg", "2 Jain", "1 vegan" (see dinersFromSplit).
 */
export interface GroupDietSplit {
  veg?: number;
  non_veg?: number;
  egg?: number;
  jain?: number;
  vegan?: number;
}
export interface GroupRequest {
  size: number; // 2..20, enforced (round 23; was 2..6)
  /**
   * "one is veg" -> [{label:"1 veg",count:1,diet:"veg"},{label:"3 others",count:3}].
   * Round 23: may be left empty when dietSplit is given; then the diners are built from the split.
   * When both are given they must agree (diners with no diet count as non_veg).
   */
  diners: GroupDiner[];
  budgetPaise?: number; // whole group, checked against bill.grandTotalPaise
  /** Round 23 (additive): the table's diet counts. */
  dietSplit?: GroupDietSplit;
  /** Round 23 (additive): a group allergy ("one of us is allergic to peanuts"). Applies to EVERY line. */
  allergens?: Allergen[];
}
export interface GroupAssignment {
  dishId: string;
  qty: number;
  forLabel: string;
  checks: MatchCheck[];
}
/** Round 23: how well one diner group is fed. Servings = qty x Dish.serves of mains (main, rice, combo). */
export interface GroupCoverage {
  label: string;
  count: number;
  /** The diet the group's dishes must keep; undefined for "eats anything". */
  need?: "veg" | "egg" | "Jain" | "vegan";
  /** Servings from lines for this label. */
  ownServings: number;
  /** Servings this group takes from shared ("Everyone") lines. */
  sharedServings: number;
  covered: boolean;
}
/** Round 23: breads against curry, about 2 pieces per person who has a curry. */
export interface GroupBreadCheck {
  curryEaters: number;
  /** GROUP_BREADS_PER_PERSON x curryEaters. */
  target: number;
  /** Pieces in the cart, from Dish.portion ("2 pieces") or 1 per portion when unknown. */
  pieces: number;
}
/** Round 23: worth saying, never blocking. */
export interface GroupWarning {
  code: "many_of_one" | "bread_short" | "bread_over";
  message: string;
  dishId?: string;
}
/** Round 23: the full result of the group gate (OrdersService.checkGroupOrder). */
export interface GroupCheckResult {
  size: number;
  /** The diners actually checked: the request's, or the ones built from dietSplit. Use these labels in forLabel. */
  diners: GroupDiner[];
  assignments: GroupAssignment[];
  /** Same as checkGroupCart returns. */
  checks: MatchCheck[];
  coverage: GroupCoverage[];
  /** Present when some line is a curry or dal. */
  breads?: GroupBreadCheck;
  warnings: GroupWarning[];
}

/** OptionCard.group and ConfirmationCard.group. */
export interface GroupCardInfo {
  size: number;
  diners: GroupDiner[];
  assignments: GroupAssignment[];
  /** Round 23 (additive): checkGroupOrder's warnings in plain words (too few breads, many of one dish). Never blocking. */
  warnings?: string[];
}

// ---------- Round 8: local metrics (device only) ----------
// Round 9 adds the first-order funnel. Counts only: no allergen names, no text, nothing leaves the phone.
export type MetricEvent =
  | { type: "first_message" }
  | { type: "first_pick_accepted"; source: "chat" | "ready" | "nudge" | "hero" | "first_picks" }
  | { type: "paid"; source: string; msFromFirstMessage?: number; totalPaise: number; firstOrder?: boolean; msFromFirstOpen?: number }
  | { type: "reorder"; via: "ready" | "fallback" | "orders_list" | "delivered" }
  | { type: "door_answer"; kind: DoorAnswer["kind"]; reason?: NotForMeReason }
  // Round 9: first-order funnel
  | { type: "setup_shown" }
  | { type: "setup_done"; answer: "nothing" | "chose"; allergenCount: number }
  | { type: "first_food_shown"; via: "hero" | "chat" }
  | { type: "tweak_used"; tweak: Tweak | "took_edit" }
  | { type: "bill_opened"; first: boolean }
  // Round 11 (decision 0007 G10): counts only. No dish text, no allergen names.
  | { type: "dish_question"; kind: QuestionKind; resolved: boolean }
  | { type: "dismissed"; replaced: boolean }
  | { type: "undo_dismiss" };

/** Round 9: the seven funnel steps, in order. */
/** Six steps, each a subset of the one before. Tweaks are optional, so they are a side count, not a step. */
export type FunnelStep = "setup_shown" | "setup_done" | "first_food_shown" | "first_pick_accepted" | "bill_opened" | "paid";

export interface FirstOrderFunnel {
  /** Count at each step (paid counts only paid events tagged firstOrder). */
  steps: Array<{ step: FunnelStep; count: number; /** % lost from the previous step; undefined for the first or when the previous is 0. */ dropPct?: number }>;
  /** paid(firstOrder) / setup_shown, whole %. Undefined until setup_shown > 0. */
  newToFirstPaidPct?: number;
  /** Median of paid(firstOrder).msFromFirstOpen, in whole seconds. */
  medianSecondsToFirstPaid?: number;
  /** Side count: tweak_used events (incl. "I took" edits). Not a step, so it never distorts the drop. */
  tweaksUsed: number;
}

export interface MetricsSummary {
  medianSecondsToOrder?: number; // target < 60
  firstPickAcceptedPct?: number; // target >= 50
  reorderWithin30dPct?: number; // target >= 40 (this phone)
  counts: Record<MetricEvent["type"], number>;
  /** Round 9: first-order funnel. */
  funnel: FirstOrderFunnel;
}

// ---------- Round 9: first plate, tweaks, "I took" (decision 0006, build plan 0006) ----------

/** What the customer picks on the one setup screen. "jain" and "vegan" are diets on screen, flags in the profile. */
export type DietChoice = "veg" | "non_veg" | "egg" | "jain" | "vegan";

/** One-tap re-rank under the picks. Never relaxes diet or allergies. */
export type Tweak = "cheaper" | "milder" | "lighter" | "different_cuisine";

/** One checkable fact behind the first plate. Every one re-derives from dish, profile, quote or kitchen. */
export type FirstReasonFact =
  | { kind: "diet"; text: string } // "Fits veg"
  | { kind: "allergens"; text: string; avoided: Allergen[] } // "no peanuts"
  | { kind: "price"; text: string; totalPaise: number } // "₹233 all-in" (= bill.grandTotalPaise)
  | { kind: "eta"; text: string; minutes: number } // "28 min" (= eta.maxMinutes)
  | { kind: "slot"; text: string; tag: "breakfast" | "dinner" } // "Good for breakfast"
  | { kind: "popular"; text: string; sample: true }; // "Popular this week (sample data)"; always labelled

/** The one dish a new customer sees first. Priced from a fresh quote. */
export interface FirstPlate {
  restaurant: { id: string; name: string; area: string };
  lines: Array<{ dishId: string; name: string; qty: number; diet: Diet }>;
  quoteId: string;
  bill: Bill;
  eta: Eta;
  facts: FirstReasonFact[];
  /** facts (minus popular) joined with " · ": "Fits veg · no peanuts · ₹233 all-in · 28 min". */
  reason: string;
}

/** "I took: veg · under ₹500 · mild · for 2". Never contains allergens or a diet looser than the profile. */
export interface TookLine {
  text: string;
  fields: { diet?: DietChoice; budgetPaise?: number; spice?: SpiceLevel; people?: number };
  /** What accepting a card from this reply saves. Budget per person; party size never saved. */
  save: { diet?: DietChoice; spiceLevel?: SpiceLevel; usualBudgetPerPersonPaise?: number };
}

// ---------------------------------------------------------------------------
// HTTP API (apps/web/app/api/**). All JSON. Errors use ApiError with a 4xx/5xx status.
// ---------------------------------------------------------------------------

export interface ApiError {
  error: {
    code:
      | "bad_request"
      | "not_found"
      | "quote_expired"
      | "order_not_confirmable"
      | "payment_not_pending"
      | "dish_unavailable"
      | "allergen_conflict"
      // Round 4 support ("Fix it in one tap")
      | "not_delivered"
      | "already_reported"
      // Round 9: the customer has not answered "Anything you can't eat?" (409)
      | "allergies_unconfirmed"
      | "internal";
    message: string;
  };
}

// ---------------------------------------------------------------------------
// Support and wallet (round 4, item 6: "Fix it in one tap"). docs/decisions/0003.
// ---------------------------------------------------------------------------

export type IssueKind = "missing_item" | "wrong_item" | "spilled" | "quality" | "late";

// POST /api/orders/:orderId/report   { customerId, kind, note? }
export interface ReportIssueRequest {
  customerId: string;
  kind: IssueKind;
  /** Optional, up to 280 characters. */
  note?: string;
}
export interface ReportIssueResponse {
  /** Credit added to the wallet for this report. Whole rupees, in paise. */
  creditPaise: number;
  /** One plain line for the screen, e.g. "Sorry about that. ₹120 is in your wallet and comes off your next order." */
  message: string;
  /** Wallet balance after the credit. */
  walletPaise: number;
}

export interface WalletEntry {
  at: ISODateTime;
  /** Positive: credit added. Negative: credit used on an order. */
  amountPaise: number;
  reason: string;
  orderId?: string;
}

// GET /api/customers/:customerId/wallet
export interface WalletResponse {
  balancePaise: number;
  /** Newest first. */
  entries: WalletEntry[];
}

// POST /api/chat
export type ChatInput =
  /** Round 11: `focus` is set while a trust sheet is open (decision 0007 §1.6). Old clients omit it. */
  | {
      type: "text"; text: string; focus?: ChatFocus; bill?: ChatBillContext; /** Round 22: dish ids this customer turned down (kept on the device). Never shown again. */ avoidDishIds?: string[];
      /** Round 35 (Part 5, voice): true when the line came from speech recognition, not typing. Old clients omit it. */
      viaVoice?: boolean;
      /** Round 35: the recogniser's confidence for this line, 0 to 1. Only meaningful with viaVoice. Never trusted for an order on its own. */
      voiceConfidence?: number;
      /** Round 36: the recogniser's words before any fixing, for the on-device turn log (speech error or intent error?). */
      rawText?: string;
    }
  /** Customer tapped an option card. Handled without the LLM. */
  | { type: "choose_option"; optionId: string }
  /** Customer tapped "Order the usual" on a usual. Handled without the LLM. */
  | { type: "reorder_usual"; usualId: string }
  /** Customer removed one dish from an option card. Re-quotes the rest; also a taste signal. */
  | { type: "remove_dish"; optionId: string; dishId: string }
  /** Round 9: one-tap tweak chip. Never goes through text parsing. */
  | { type: "tweak"; tweak: Tweak }
  /** Round 9: "I took" Edit -> Done. Re-runs the last request with these fields overriding. */
  | { type: "took"; fields: TookLine["fields"] }
  /** Round 9: "Something else" on the first plate. Ranked picks for the current slot. */
  | { type: "first_picks"; excludeDishId?: string }
  /** Round 11: "Order this" after an answer. assertSafe, cart, quote, ConfirmationCard. Never pays. */
  | { type: "order_dish"; dishId: string; qty?: number }
  /** Round 11: "Something milder" / "A veg one like it": 2 option cards, all the usual checks. */
  | { type: "similar"; dishId: string; tweak?: SimilarTweak }
  /** Round 11: "Not this" button or swipe left. Handled in code, no model. */
  | { type: "dismiss"; optionId: string }
  /** Round 11: Undo on "Removed · Undo". Only the latest dismissal, until the next other input. */
  | { type: "undo_dismiss"; optionId: string }
  /**
   * Round 13: ✕ "Start fresh" on the thread anchor. The agent drops the thread (what we're looking for,
   * pages, focus, offers, the last request and the cards on screen) and replies with `thread: null`.
   * Diet, allergies said in chat and dismissals stay for the whole conversation. Handled in code, no model.
   */
  | { type: "start_fresh" };

export interface ChatRequest {
  customerId: string;
  /** Omit on the first message; reuse the returned id afterwards. */
  conversationId?: string;
  input: ChatInput;
}

export interface ChatResponse {
  conversationId: string;
  reply: AgentReply;
  mode: AgentMode;
}

// POST /api/orders/:orderId/confirm   (the customer's tap on "Pay with UPI")
export interface ConfirmOrderRequest {
  customerId: string;
}
export interface ConfirmOrderResponse {
  order: Order; // status "awaiting_payment"
  payment: Payment; // status "pending"
  /** Round 9: true when this is the customer's first order (no history, no other paid order). */
  firstOrder: boolean;
}

// POST /api/payments/:paymentId/simulate   (buttons on the fake UPI screen)
export interface SimulatePaymentRequest {
  customerId: string;
  outcome: "success" | "failure";
}
export interface SimulatePaymentResponse {
  order: Order; // "paid" or "payment_failed"
  payment: Payment;
}

// GET /api/orders/:orderId?customerId=...   (UI polls every 3 s while not delivered)
export interface GetOrderResponse {
  order: Order;
}

// GET /api/customers/:customerId
export interface GetCustomerResponse {
  customer: Customer;
  usuals: Usual[];
}

// PATCH /api/customers/:customerId/taste-profile
export type UpdateTasteProfileRequest = Partial<TasteProfile>;
export interface UpdateTasteProfileResponse {
  customer: Customer;
}

// GET /api/restaurants/:restaurantId
export interface GetRestaurantResponse {
  restaurant: Restaurant;
  dishes: Dish[];
}

// GET /api/health
export interface HealthResponse {
  ok: true;
  agentMode: AgentMode;
  restaurants: number;
  dishes: number;
}

// POST /api/dev/reset   (dev only; reloads seed, clears orders and conversations)
export interface ResetResponse {
  ok: true;
}

// ---------------------------------------------------------------------------
// Order service (services/orders) - called by API routes AND by the agent's tools.
// Werner implements; Liang and Guillermo consume. Pure TS, in-process, no network.
// ---------------------------------------------------------------------------

export interface MenuSearchQuery {
  customerId: string; // diet + allergens from this customer are ALWAYS applied
  text?: string; // free text matched against name, tags, cuisines, description
  cuisines?: string[];
  courses?: Course[];
  diet?: Diet; // can only be stricter than the profile
  jain?: boolean; // additive: true returns only Jain dishes
  tags?: string[]; // additive: dish must have at least one of these tags (lowercase)
  minSpice?: SpiceLevel;
  maxSpice?: SpiceLevel;
  maxPricePaise?: number; // per dish
  excludeAllergens?: Allergen[]; // added to the profile's allergens
  openNow?: boolean; // default true
  limit?: number; // default 20, max 50
  // ---- Round 22 (additive). All AND with the rest. ----
  /** Only dishes of this kind ("pizza", "momos", "cake" ...). A dish with no kind never matches. */
  kind?: DishKind;
  /** Only dishes of any of these kinds. With `kind` too, both apply (the dish must be in both). */
  kinds?: DishKind[];
  /** Exact style, lowercase ("steamed", "tandoori", "masala", "rava"). */
  style?: DishStyle;
  crust?: PizzaCrust;
  size?: DishSize;
  /** At most this many hits from one kitchen in the page (best first). `total` still counts every match. */
  maxPerRestaurant?: number;
  /** Never return these dishes (e.g. ones the customer turned down). Also left out of `total`. */
  excludeDishIds?: string[];
  /**
   * Round 27 (additive): only dishes with at least this many ratings (a dish with no ratingCount never matches).
   * The agent's "proven first" pages: today's favourites are not crowded out by the 1 lakh new dishes.
   */
  minRatingCount?: number;
}

/**
 * Round 22: what searchMenu returns. Still a plain DishHit[] (old callers unchanged), plus a
 * non-enumerable `total`: every dish that matched the query, beyond the page and before
 * maxPerRestaurant. Non-enumerable so deepEqual and JSON see just the array; copying the array
 * (spread, map, filter) drops it, so read it off the result itself.
 * Hits are shared, frozen catalogue objects: read them, never change them.
 */
export type MenuSearchResult = DishHit[] & { readonly total: number };

/**
 * Round 27: one kitchen's whole menu for this customer, in menu order, with the same filters as searchMenu
 * with no text (profile diet / Jain / vegan / allergens, tightened by q.diet and q.excludeAllergens; available
 * dishes only; open now and in range unless openNow: false). No paging: a kitchen has at most ~1,500 dishes.
 * Replaces one searchMenu per dish name when the agent needs "everything this kitchen has that I may eat".
 */
export interface KitchenMenuQuery {
  customerId: string;
  restaurantId: string;
  diet?: Diet;
  excludeAllergens?: Allergen[];
  openNow?: boolean;
  excludeDishIds?: string[];
}

/** Round 22: countMenu's query: the searchMenu filters without paging. */
export type MenuCountQuery = Omit<MenuSearchQuery, "customerId" | "limit" | "maxPerRestaurant">;

/** Round 22: exact counts for a query, after the same diet / allergen / Jain / vegan filtering as searchMenu. */
export interface MenuCount {
  /** Dishes that match. */
  dishes: number;
  /** Kitchens with at least one matching dish. */
  kitchens: number;
}

export interface DishHit {
  dish: Dish;
  /** Demo trust fields (rating, ratingCount, onTimePct, hygiene) are included when the seed has them. */
  restaurant: Pick<Restaurant, "id" | "name" | "area" | "cuisines" | "rating" | "ratingCount" | "onTimePct" | "hygiene">;
  distanceKm: number;
}

/** Round 20: see OrdersService.listRestaurantCards. Every field optional; all filters are AND. */
export interface RestaurantCardQuery {
  /** A dish form, e.g. "burger", "pizza", "biryani": a fitting dish must have it as a word (plural ok) in its name or tags. */
  dishForm?: string;
  /** Free words, matched like searchMenu text (dish name, tags, cuisines, restaurant name, description): any word matches. */
  keywords?: string[];
  /** A restaurant name ("Smash & Bun"): every word must match a word of the name, small typos allowed ("and", "the", "&" ignored). */
  name?: string;
  /** Can only be stricter than the profile (as in searchMenu). */
  diet?: Diet;
  /** Added to the profile's allergens (as in searchMenu). */
  excludeAllergens?: Allergen[];
  /** Per dish menu price, as in searchMenu ("under ₹250"). */
  maxPricePaise?: number;
  /** Per dish menu price, at least ("more than ₹250"). */
  minPricePaise?: number;
  /**
   * "nearest" (default): distance, then name. "rating": restaurant rating (unrated last), then
   * ratingCount, then distance. "fastest": ETA, then distance.
   */
  sort?: "nearest" | "rating" | "fastest";
  /** Default true: only kitchens open now. */
  openNow?: boolean;
  /** Default 5, max 20. */
  limit?: number;
  /**
   * Round 22 (additive): a specialist filter. Only kitchens with at least `minKindDishes` (default 2)
   * available dishes of this kind on the menu, and at least one of them fitting this customer; topDishes
   * are then dishes of this kind only. "Pizza place" = a kitchen with 2+ pizzas, not a cafe with one.
   */
  kind?: DishKind;
  /** Default 2 when `kind` is set. 1 turns the specialist rule off. */
  minKindDishes?: number;
}

/**
 * Round 11: read-only catalogue lookup by dish name (decision 0007 §1.3 rule 5).
 * For honest answers only: it also returns dishes the customer can't eat, so it must never feed
 * carting. Anything carted still goes through the agent's safety checks.
 */
export interface DishLookupQuery {
  customerId: string; // for distance, range and the `conflict` line; never used to hide dishes
  name: string;
  /** Default true: only kitchens open now. false also returns closed kitchens (for "closed now, opens at"). */
  openNow?: boolean;
  limit?: number; // default 10, max 50
}

export interface DishLookupHit extends DishHit {
  /** "exact": normalised name equals the query. "close": every query word matched a name word (typos allowed). */
  match: "exact" | "close";
  openNow: boolean;
  /** Set when the dish breaks the customer's PROFILE diet, Jain/vegan flag or allergens, e.g. "Butter Chicken is non-veg, ...". Chat-only allergens are the agent's job. */
  conflict?: string;
}

export interface OrdersService {
  // Catalogue
  searchMenu(q: MenuSearchQuery): DishHit[];
  getRestaurant(id: string): { restaurant: Restaurant; dishes: Dish[] } | undefined;
  getDish(id: string): Dish | undefined;
  /**
   * Round 11: dishes by name in kitchens in range. Exact name matches only when any exist, else
   * close matches. Includes dishes the customer can't eat (with `conflict`). Order: open first,
   * exact first, nearest first. Never mutates anything. Throws bad_request / not_found.
   */
  lookupDish(q: DishLookupQuery): DishLookupHit[];
  /**
   * Round 20: restaurants as RestaurantCards, for "nearest burger place", "a proper burger
   * place", "best rated pizza place", "show me Smash & Bun". Only kitchens open now (unless openNow: false) and in range, and only
   * those with at least one dish that fits the ask AND the customer: diet and allergens are filtered
   * exactly as searchMenu does (profile diet / Jain / vegan / allergens, tightened by q.diet and
   * q.excludeAllergens; available dishes only). A place with nothing the customer can eat never shows.
   * topDishes: up to 3 fitting dishes, best match first, then most ordered this week. `reasons` is left
   * for the agent. Every number comes from the catalogue (distance, ETA, rating); prices are menu
   * prices, so the all-in total still needs a quote. Throws bad_request / not_found (customer).
   * Optional on the contract so the eval fake compiles; the real service always has it.
   */
  listRestaurantCards?(customerId: string, q?: RestaurantCardQuery): RestaurantCard[];
  /**
   * Round 22: exact dish and kitchen counts for a query ("we have 312 pizzas from 41 kitchens"), with
   * the same filters as searchMenu (profile diet / Jain / vegan / allergens, tightened by the query;
   * open now and in range unless openNow: false). Optional on the contract so the eval fake compiles.
   */
  countMenu?(customerId: string, q?: MenuCountQuery): MenuCount;
  /**
   * Round 27: see KitchenMenuQuery. Unknown kitchen: []. Throws bad_request / not_found (customer).
   * Optional on the contract so older fakes compile; the real service always has it.
   */
  kitchenMenu?(q: KitchenMenuQuery): DishHit[];

  // Customer
  getCustomer(id: string): Customer | undefined;
  getUsuals(customerId: string): Usual[];
  updateTasteProfile(customerId: string, patch: Partial<TasteProfile>): Customer;
  /** Learn from a card edit. Returns the insight when the profile changed. */
  recordTasteSignal(customerId: string, signal: TasteEditSignal): TasteInsight | undefined;
  /** What the app has learned, for the "what I've learned about you" screen. */
  getTasteInsights(customerId: string): TasteInsights;
  /** Pause or resume learning. While paused, orders and edits change nothing. */
  setLearningPaused(customerId: string, paused: boolean): TasteInsights;
  /** Clears what was learned (spice back to medium, likes, dislikes, budget). Diet and allergens stay. */
  forgetTaste(customerId: string): TasteInsights;

  // Ordering. Throws OrdersError (code as in ApiError) on failure.
  // Round 9: buildCart, quote, placeOrder and confirmOrder throw allergies_unconfirmed when the
  // customer has never answered the allergy question.
  buildCart(customerId: string, restaurantId: string, lines: CartLine[]): Cart;
  quote(cartId: string): Quote;
  /** Creates an Order in "awaiting_confirmation". The agent's last possible step. */
  placeOrder(quoteId: string): { order: Order; confirmation: ConfirmationCard };

  // Customer-only steps. NOT exposed to the agent.
  confirmOrder(orderId: string, customerId: string): ConfirmOrderResponse;
  simulatePayment(
    paymentId: string,
    customerId: string,
    outcome: "success" | "failure",
  ): SimulatePaymentResponse;
  getOrder(orderId: string, customerId: string): Order | undefined;
  /** Round 9: true when the customer has ANY paid order, whatever its status now (paid, on the way, delivered, refunded). */
  hasPaidOrder(customerId: string): boolean;

  // Round 8: door moment + taste notes. Notes never change diet or allergens.
  /** Newest first. */
  getTasteNotes(customerId: string): TasteNote[];
  /** Throws not_found if the note does not exist. Returns the notes left, newest first. */
  deleteTasteNote(customerId: string, noteId: string): TasteNote[];
  /** One answer per delivered order. Throws not_found, not_delivered, already_reported, bad_request. */
  answerDoor(customerId: string, orderId: string, answer: DoorAnswer): DoorAnswerResponse;
  /**
   * The one hard group gate (services/orders/src/group.ts). Throws bad_request when the size is
   * outside 2-20 (round 23), a diner's dish breaks their diet/Jain/vegan need, the lines do not match the
   * assignments, or (with a quote) the total is over budget; allergen_conflict for profile
   * allergens. Returns the checks that passed, for the trust sheet.
   */
  checkGroupCart(customerId: string, lines: GroupAssignment[], group: GroupRequest, quote?: Quote): MatchCheck[];
  /**
   * Round 23 (decision 0018): the same gate, sizes 2-20, with the full result: the diners checked
   * (built from group.dietSplit when diners is empty), servings per diner group, the bread check and
   * warnings (many of one dish, too few or too many breads). Throws exactly as checkGroupCart does,
   * plus bad_request when a diner group's servings are not covered or a dish quantity is beyond a
   * normal order, and allergen_conflict for group or diner allergens.
   * Optional on the contract so test fakes still compile; always present on the real service (OrdersServiceImpl).
   */
  checkGroupOrder?(customerId: string, lines: GroupAssignment[], group: GroupRequest, quote?: Quote): GroupCheckResult;

  // Dev
  reset(): void;
  stats(): { restaurants: number; dishes: number };
}

// ---------------------------------------------------------------------------
// Agent (ai/agent) - Liang implements. Called only by POST /api/chat.
// ---------------------------------------------------------------------------

export interface AgentTurnInput {
  customerId: string;
  conversationId?: string;
  input: ChatInput;
}

export interface Agent {
  mode: AgentMode;
  handleTurn(input: AgentTurnInput): Promise<ChatResponse>;
}

/** Round 20: one restaurant in an answer. Every number comes from the service (distance, ETA); topDishes carry MENU prices, not all-in totals. */
export interface RestaurantCard {
  restaurantId: string;
  name: string;
  cuisines: string[];
  distanceKm: number;
  eta: Eta;
  rating?: number;
  ratingCount?: number;
  /** Up to 3 dishes that fit the ask and the customer's diet and allergens, with menu price in rupees. */
  topDishes: Array<{ dishId: string; name: string; priceRupees: number; rating?: number }>;
  /** Why this place, same shape as dish reasons. */
  reasons?: Reason[];
}
