// Round 18 (docs/research/0007, Sahil's candid test): words that follow the conversation. Owner: Liang.
// 1. "Why are you recommending me X?" answers why, about this dish and this place, from trust data only
//    (orders this week, rank in its kitchen, dish rating and count, the kitchen's rating and on-time rate, a
//    review of this very dish), 2-3 markers, never the same reply twice.
// 2. "I don't want the Kanda Bhaji burger" drops that dish by name for the thread.
// 3. "Any paneer burger that you have?" is a search, not a question about the card on screen.
// 4. Lines acknowledge what changed ("Veg it is.", "Under ₹200, then.", "Back to biryani.") and vary.
// Every number here is read from the catalogue or the card's quote; nothing is invented. In code, ₹0.
import type { Dish, OptionCard, SpiceLevel } from "@newworld/orders/types";
import { isSafe, rupees, type GuardedTools } from "./guard.ts";
import { mainDishId } from "./trust.ts";
import { dishForm, topNearby } from "./reasons.ts";
import { normalise } from "./language/normalise.ts";
import { DISH_FORMS, FOOD_ALIASES } from "./language/lexicon.ts";
import { parseRequest, type ParsedRequest } from "./rules.ts";

const SPICE_WORD = ["not spicy", "mild", "medium", "hot", "very hot"];
const ORDINAL = ["", "", "second", "third"];

function count(n: number): string {
  return n.toLocaleString("en-IN");
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function low(s: string): string {
  // "It's ..." -> "it's ...", but a kitchen or dish name keeps its capital ("Mumbai Vada Pav Co. is ...").
  return /^(?:It|People|One|A|The \d)/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

export function mainOf(tools: GuardedTools, card: OptionCard): Dish | undefined {
  const id = mainDishId(tools, card);
  return id ? tools.dish(id) : undefined;
}

// ---------------------------------------------------------------------------
// Trust markers: one true sentence each, about the dish, its kitchen or the customer
// ---------------------------------------------------------------------------

export interface Marker {
  key: string;
  /** Higher says more. */
  weight: number;
  /** "dish" and "place" are trust; "you" is fit (the customer's own taste); "card" is price and time. */
  about: "dish" | "place" | "you" | "card";
  text: string;
  /** The kitchen's name, on markers about the kitchen (so a second mention can say "the kitchen"). */
  kitchen?: string;
}

const MEAT = /\b(chicken|mutton|lamb|goat|fish|prawns?|shrimp|crab|squid|seafood|keema|meat|pork|beef|bacon|ham|sausages?|salami)\b/i;
const EGG = /\b(eggs?|omelettes?|anda)\b/i;

/** A review of this very dish, 4 stars or more, whose words name nothing the customer avoids. */
function reviewOf(tools: GuardedTools, d: Dish): string | undefined {
  const r = tools.restaurant(d.restaurantId);
  if (!isSafe(d, tools.customer, tools.state)) return undefined;
  const p = tools.customer.tasteProfile;
  const diet = tools.state.dietOverride ?? p.diet;
  for (const v of r?.reviews ?? []) {
    if (v.dishId !== d.id || v.stars < 4) continue;
    if ((diet !== "non_veg" || p.jain || p.vegan) && MEAT.test(v.text)) continue;
    if ((diet === "veg" || p.jain || p.vegan) && EGG.test(v.text)) continue;
    const first = /^[^.!?]+[.!?]/.exec(v.text.trim())?.[0]?.trim();
    if (first && first.length <= 110) return first.replace(/[!]$/, ".");
  }
  return undefined;
}

/**
 * Every trust marker the data supports for this dish (and its card, when there is one), strongest first.
 * `v` picks a sentence shape, so asking twice never reads the same.
 */
export function markersFor(tools: GuardedTools, d: Dish, card: OptionCard | undefined, v = 0): Marker[] {
  const out: Marker[] = [];
  const kitchen = tools.restaurant(d.restaurantId);
  const R = kitchen?.name ?? tools.restaurantName(d.restaurantId);
  const pick = <T,>(xs: T[]): T => xs[((v % xs.length) + xs.length) % xs.length]!;

  // Orders this week, and the dish's rank in its kitchen (a tie means no rank is claimed).
  const n = d.ordersThisWeek;
  if (n !== undefined && n > 0) {
    const menu = tools.kitchenMenu(d.restaurantId).filter((x) => x.available && x.ordersThisWeek !== undefined);
    const ahead = menu.filter((x) => x.id !== d.id && x.ordersThisWeek! > n).length;
    const tied = menu.some((x) => x.id !== d.id && x.ordersThisWeek === n);
    const rank = ahead + 1;
    if (menu.length >= 2 && !tied && rank === 1) {
      out.push({ key: "orders", weight: 10, about: "dish", text: pick([`It's the most ordered dish at ${R}, with ${count(n)} orders this week`, `It's ${R}'s top seller, with ${count(n)} orders this week`, `${R} sells more of it than anything else, ${count(n)} orders this week`]) });
    } else if (menu.length >= 4 && !tied && rank <= 3) {
      out.push({ key: "orders", weight: 7, about: "dish", text: `It's the ${ORDINAL[rank]} most ordered dish at ${R}, ${count(n)} orders this week` });
    } else if (n >= 30) {
      out.push({ key: "orders", weight: 4, about: "dish", text: `It had ${count(n)} orders this week` });
    }
  }

  // Top rated of its kind near you (the same test the card's reason uses), else its own rating.
  const tn = topNearby(tools, d);
  const form = dishForm(d.name);
  if (tn && form) {
    const of = /top of (\d+)/.exec(tn.evidence)?.[1];
    out.push({ key: "rating", weight: 9, about: "dish", text: of ? `It's the top-rated ${form} near you: ${d.rating}, ahead of ${Number(of) - 1} others` : `It's the top-rated ${form} near you, ${d.rating} from ${count(d.ratingCount!)} people` });
  } else if (d.rating !== undefined && d.rating >= 4 && (d.ratingCount ?? 0) >= 50) {
    const w = d.rating >= 4.5 ? 8 : d.rating >= 4.3 ? 7 : 4;
    out.push({ key: "rating", weight: w, about: "dish", text: pick([`People rate it ${d.rating} from ${count(d.ratingCount!)}`, `${count(d.ratingCount!)} people rate it ${d.rating}`, `It's rated ${d.rating} by ${count(d.ratingCount!)} people`]) });
  }

  const rv = reviewOf(tools, d);
  void rv;

  // The kitchen: its rating, how often it is on time, its hygiene grade.
  if (kitchen?.rating !== undefined && kitchen.rating >= 4 && (kitchen.ratingCount ?? 0) >= 100) {
    out.push({ key: "place", weight: kitchen.rating >= 4.3 ? 5 : 3, about: "place", kitchen: R, text: pick([`${R} itself is rated ${kitchen.rating} by ${count(kitchen.ratingCount!)} people`, `${R} is rated ${kitchen.rating} from ${count(kitchen.ratingCount!)} ratings`]) });
  }
  if (kitchen?.onTimePct !== undefined && kitchen.onTimePct >= 80) {
    out.push({ key: "ontime", weight: kitchen.onTimePct >= 90 ? 4.5 : 3.5, about: "place", kitchen: R, text: `${kitchen.onTimePct}% of ${R}'s orders arrive on time` });
  }
  if (kitchen?.hygiene === "A") out.push({ key: "hygiene", weight: 1, about: "place", kitchen: R, text: `${R} holds a hygiene grade A` });

  // The customer's own taste.
  const hist = tools.customer.orderHistory;
  const times = hist.filter((o) => o.lines.some((l) => l.dishId === d.id)).length;
  if (times) out.push({ key: "had", weight: 5.5, about: "you", text: times === 1 ? "you've had it once before" : `you've ordered it ${times} times` });
  const spice = card?.match?.checks.find((c) => c.kind === "spice");
  const saidHeat = !!(tools.state as { s24?: { wishes?: { spice?: unknown } } }).s24?.wishes?.spice;
  if (spice?.ok) out.push({ key: "spice", weight: 4.6, about: "you", text: /as you asked/.test(spice.label) && saidHeat ? `it's the ${SPICE_WORD[d.spiceLevel]} heat you asked for` : `it's ${SPICE_WORD[d.spiceLevel]}, your usual heat` });
  // Part 4 (honesty): no review quotes; they are not menu facts.
  const there = hist.filter((o) => o.restaurantId === d.restaurantId).length;
  if (!times && there) out.push({ key: "usual", weight: 3, about: "you", text: there === 1 ? `you've ordered from ${R} once` : `you've ordered from ${R} ${there} times` });

  // The card: time and price from its quote.
  if (card && card.eta.maxMinutes <= 25) out.push({ key: "fast", weight: 2.5, about: "card", text: `it's here in ${card.eta.maxMinutes} min` });
  const val = card?.reasons?.find((r) => r.kind === "value");
  if (val) out.push({ key: "value", weight: 2.5, about: "card", text: `the ${form ?? "dish"} is ${val.evidence.replace(/ under the rest$/, "")} less than the others` });
  return out.sort((a, b) => b.weight - a.weight);
}

/**
 * Two or three markers as at most two sentences: the strongest trust markers first, one taste marker last
 * when there is one. `skip` holds markers already said; `shape` alternates the sentence order. The kitchen's
 * rating and its on-time rate read as one fact; a kitchen already named is "the kitchen" the second time.
 */
export function composeWhy(ms: Marker[], skip: ReadonlySet<string>, shape = 0): { text: string; used: string[] } | undefined {
  const left = ms.filter((m) => !skip.has(m.key));
  let trust = left.filter((m) => m.about === "dish" || m.about === "place");
  const fit = left.filter((m) => m.about === "you" || m.about === "card");
  const place = trust.find((m) => m.key === "place");
  const ontime = trust.find((m) => m.key === "ontime");
  if (place && ontime) {
    const merged: Marker = { ...place, key: "place+ontime", text: `${place.text}, and ${ontime.text.replace(/ of .+'s orders/, " of its orders")}` };
    trust = trust.filter((m) => m !== ontime).map((m) => (m === place ? merged : m));
  }
  const [A, B] = trust;
  const F = fit[0];
  const chosen = [A, B, F].filter((m): m is Marker => !!m);
  if (!chosen.length) return undefined;
  const used = chosen.flatMap((m) => m.key.split("+"));
  const join = (x: string, y: string) => `${x}, and ${low(y)}`;
  let s1: string;
  let s2 = "";
  if (!A) s1 = fit[1] ? join(cap(fit[0]!.text), fit[1].text) : cap(fit[0]!.text);
  else if (B && F) {
    const aC = A.text.includes(", and ");
    const bC = B.text.includes(", and ");
    if (aC && bC) {
      s1 = cap(A.text);
      s2 = cap(B.text);
      used.splice(used.indexOf(F.key), 1);
    } else if (aC) {
      s1 = cap(A.text);
      s2 = join(cap(B.text), F.text);
    } else if (bC || shape % 2 === 1) {
      s1 = join(cap(A.text), F.text);
      s2 = cap(B.text);
    } else {
      s1 = cap(A.text);
      s2 = join(cap(B.text), F.text);
    }
  } else if (B) {
    s1 = cap(A.text);
    s2 = cap(B.text);
  } else if (F && A.text.includes(", and ")) {
    s1 = cap(A.text);
    s2 = cap(F.text);
  } else s1 = F ? join(cap(A.text), F.text) : cap(A.text);
  if (fit[1] && !A) used.push(fit[1].key);
  // A kitchen named in the first sentence is "the kitchen" in the second; a kitchen leading needs no "itself".
  const k = [A, B].find((m) => m?.kitchen)?.kitchen;
  if (k && s2.startsWith(k) && s1.includes(k)) s2 = `The kitchen${s2.slice(k.length)}`;
  if (k && s1.startsWith(`${k} itself`)) s1 = `${k}${s1.slice(k.length + " itself".length)}`;
  s2 = s2.replace(/^The kitchen itself/, "The kitchen");
  if (k && s1.includes(k)) s2 = s2.replace(`ordered from ${k}`, "ordered from there");
  if (k && s1.indexOf(k) !== s1.lastIndexOf(k)) s1 = `${s1.slice(0, s1.lastIndexOf(k))}${s1.slice(s1.lastIndexOf(k)).replace(`ordered from ${k}`, "ordered from there")}`;
  const end = (x: string) => (/[.?"]$/.test(x) ? x : `${x}.`);
  return { text: s2 ? `${end(s1)} ${end(s2)}` : end(s1), used };
}

// ---------------------------------------------------------------------------
// Reading the customer's words
// ---------------------------------------------------------------------------

function words(raw: string): string {
  return raw.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9\u0900-\u097f ]+/g, " ").replace(/\s+/g, " ").trim();
}

const FILLER = new Set(["the", "a", "an", "this", "that", "one", "wala", "wali", "dish", "item", "please", "pls", "today", "now", "then", "anymore", "again"]);

function tokens(s: string): string[] {
  return words(s).split(" ").filter((w) => w && !FILLER.has(w)).map((w) => w.replace(/(?<=[a-z]{3})(?:es|s)$/, ""));
}

/** Integration (round 31): every word said is in the dish's name as typed ("mini" is not "half"). */
export function namesDishExactly(said: string, dishName: string): boolean {
  const a = tokens(said);
  const b = new Set(tokens(dishName));
  return a.length > 0 && a.every((w) => b.has(w));
}

/** True when every word said is in the dish's name (as typed, or both normalised: "kanda" reads "pyaaz"). */
export function namesDish(said: string, dishName: string): boolean {
  const a = tokens(said);
  if (!a.length) return false;
  const b = new Set(tokens(dishName));
  if (a.every((w) => b.has(w))) return true;
  const na = tokens(normalise(said));
  const nb = new Set(tokens(normalise(dishName)));
  return na.length > 0 && na.every((w) => nb.has(w));
}

const DEICTIC_TAIL = /^(?:(?:this|that|the|it|these|those)(?: (?:one|dish|item|food|pick|option))?|it|them|this|that|one|ye|yeh|isko|ise|me|for me|to me)?$/;

export interface WhyAsk {
  /** The dish named ("kanda bhaji burger"), when the words name one rather than "this"/"it". */
  name?: string;
}

const WHY_BARE = /^(?:why|why this|why this one|why that|why that one|why it|but why|how come|why you picked it|why did you pick (?:it|this|that)|why this dish|why that dish|kyun|kyu|kyon|kyun ye|ye kyun|yeh kyun|isko kyun|kyun recommend kiya|kyun bola|why else|what else about it|any other reason|why should i (?:get|order|try|have|eat) (?:it|this|that|this one|that one)|what makes it (?:good|special|worth it)|why is (?:it|this|that)(?: one)? (?:your pick|the pick|on top|first|recommended))$/;
const WHY_VERB = /^(?:so |and |but |ok |okay |please )*(?:(?:can|could|will|would) you )?(?:please )?(?:(?:tell|explain to|explain) (?:me |us )?)?(?:why|kyun|kyu) (?:are you |were you |did you |do you |would you |have you |you |is it you re |you are |you re )?(?:recommend|suggest|pick|choos|chose|show|push|offer|giv|propos)[a-z]* (?:me |us |to me )?(?:with )?(.*)$/;
const WHY_SHOULD = /^(?:so |and |but |ok |okay )*why should i (?:get|order|try|have|eat|pick|go for) (.+)$/;
const WHY_THE = /^why (?:the|this|that) (.+?)(?: one| wala)?$/;

/** "Why are you recommending me Kanda Bhaji burger?", "why this dish?", "kyun?" -> a why ask. */
export function whyAsk(raw: string): WhyAsk | undefined {
  const t = words(raw.slice(0, 300)).replace(/\bdon t\b/g, "dont");
  if (!t) return undefined;
  if (WHY_BARE.test(t)) return {};
  const m = WHY_VERB.exec(t) ?? WHY_SHOULD.exec(t) ?? WHY_THE.exec(t);
  if (!m) return undefined;
  const tail = (m[1] ?? "").replace(/\b(?:for me|to me|today|tonight|now|then|please|pls|first|on top|here)\b/g, "").replace(/\s+/g, " ").trim();
  if (DEICTIC_TAIL.test(tail)) return {};
  // "why the cheaper one", "why the second one": not a dish name; let the thread router read it.
  if (/^(?:cheap|cheaper|cheapest|first|second|third|last|other|spic|mild|quick|fast)/.test(tail)) return undefined;
  return { name: tail.replace(/^(?:the|this|that|a|an) /, "") };
}

export interface RejectAsk {
  /** The words that name the dish ("kanda bhaji burger"). */
  name: string;
  /** They also asked for more ("recommend me other", "show me more"). */
  more: boolean;
  /** "not the X one", "X wala nahi": the words point at a card, so one word is enough. */
  pointed: boolean;
  /** Round 19: the words after the refusal ("some other burger"), "" when none. */
  rest?: string;
}

const REJ_WANT = /^(?:no+ |nah+ |nope |ok |okay |hmm+ |actually |but )*(?:i )?(?:do not|dont|don t|didnt|did not|do nt) (?:want|like|need|feel like|fancy)(?: to (?:have|eat|order|get))? (?:the |a |an |any |this |that )?(.+)$/;
// Round 20 (Sahil's live test): "Not Tikki Chole burger" (no article) names a dish too, when it is 2+ words.
const REJ_NOT = /^(?:no+ |nah+ )?not (?:(?:the |this |that )(.+?)|((?!(?:too|so|very|that|this|really|now|today|spicy|veg|for|in|with|from|more|less|under|over|above)\b)[a-z]+(?: [a-z]+)+?))(?: one| wala| wali)?$/;
const REJ_NOT_ONE = /^(?:no+ |nah+ )?not (?:the |this |that )?(.+?) (?:one|wala|wali)$/;
const REJ_NO = /^(?:no+|nah+) (?:more )?(?:the )?(.+?)(?: please| pls| for me)?$/;
const REJ_DROP = /^(?:please )?(?:remove|skip|drop|hatao|hata do|cancel) (?:the |that |this )?(.+?)(?: please| pls)?$/;
const REJ_HI = /^(?:ye |yeh |wo |woh )?(.+?) (?:nahi|nahin|mat)(?: chahiye| chaiye| do| bhejo| khana| khaana)?$/;
const MORE_WORDS = /\b(?:more|other|others|another|else|different|recommend|suggest|show|something|kuch aur|dusra|aur)\b/;

/** "I don't want Kanda Bhaji burger. Recommend me other.", "not the kanda bhaji one", "no kanda bhaji". */
export function rejectAsk(raw: string): RejectAsk | undefined {
  // Round 19: "No, I don't want Kanda Bhaji burger." The leading "No," is not the whole refusal.
  const lead = raw.slice(0, 300).replace(/^\s*(?:(?:no+|nah+|nope|ok(?:ay)?|hmm+|actually|but|so|sorry)\s*[,.!]+\s*)+(?=\S)/i, "");
  const parts = lead.split(/[.!?;,]+|\s+(?:can you|could you|please|instead|so|and|but)\s+/i).map((p) => p.trim()).filter(Boolean);
  const head = words((parts[0] ?? "").replace(/\bdon[’']?t\b/gi, "dont"));
  const rest = words(parts.slice(1).join(" "));
  if (!head) return undefined;
  let m: RegExpExecArray | null;
  let pointed = false;
  let name: string | undefined;
  if ((m = REJ_NOT_ONE.exec(head))) {
    name = m[1];
    pointed = true;
  } else if ((m = REJ_NOT.exec(head))) {
    name = m[1] ?? m[2];
    pointed = true;
  } else if ((m = REJ_WANT.exec(head) ?? REJ_NO.exec(head) ?? REJ_DROP.exec(head))) name = m[1];
  else if ((m = REJ_HI.exec(head))) name = m[1];
  if (!name) return undefined;
  name = name.replace(/\b(?:any ?more|anymore|today|tonight|now|again|either|please|pls|one|wala|wali)\b/g, "").replace(/\s+/g, " ").trim();
  if (!name || /^(?:it|this|that|these|those|them|ye|yeh|wo|woh|that one|this one|any of these)$/.test(name)) return undefined;
  const tail = head.slice(head.indexOf(name) + name.length);
  return { name, more: MORE_WORDS.test(`${tail} ${rest}`), pointed };
}

/** Round 19: the words after a refusal by name ("No, I don't want X. Some other burger." -> "some other burger"). */
export function rejectRest(raw: string, name: string): string {
  const t = words(raw.slice(0, 300).replace(/\bdon[’']?t\b/gi, "dont"));
  const i = t.indexOf(name);
  return i < 0 ? "" : t.slice(i + name.length).replace(/^\s*(?:one|wala|wali|please|pls)\b/, "").trim();
}

/** True when the words name an ingredient, diet or allergen rule rather than a dish ("no onion", "no kanda"). */
export function isRuleWord(said: string, spice: number): boolean {
  // Round 28: "veg nahi" refuses a diet, not a dish called "Veg".
  if (/^(?:pure )?(?:veg|non veg|nonveg|non vegetarian|vegetarian|vegan|jain)(?: (?:food|khana|dishes|options|wala|wali))?$/.test(said.trim())) return true;
  // Round 28: "spicy wala nahi", "not the hot one": a spice cap on the dish shown, never a dish called "Spicy".
  if (/^(?:too |very |extra |the )?(?:spicy|spicier|teekha|tikha|hot|mirchi|masaledar|fiery)(?: (?:one|wala|wali|version|food|khana|dishes))?$/.test(said.trim())) return true;
  const p = parseRequest(`no ${said}`, spice as SpiceLevel);
  return !!(p.allergens.length || p.diet || p.jain || p.vegan || p.excludeKeywords?.length);
}

const ASK_LEAD = /^(?:so |and |ok |okay |hey |hi |hmm+ |also |btw )*(?:(?:do|does) (?:you|u|they|anyone|any place|any restaurant)(?: guys)? (?:have|has|got|sell|serve|make|do)|have you got|you got|got|is there|are there|is there any|are there any|any|anything|kya (?:koi |aapke paas |tumhare paas |yahan )?|koi|can i get|can i have|could i get|could i have)\b\s*(?:any |a |an |some |koi |kuch )?/;
const ASK_TAIL = /\s*(?:that|which)?\s*(?:you|u|they)\s*(?:guys )?(?:have|has|got|sell|serve|make)$|\s+(?:available|around|there|near me|nearby|on the menu|on your menu|in your menu|hai|milega|milta hai|hai kya|mil jayega|do you have|you have|is there)$/;
const ABOUT_CARD = /\b(?:it|this|that|these|those|them|its|ye|yeh|isme|ismein|iska|iske|wo|woh)\b|\b(?:in|inside|on) the\b/;

/**
 * "Any paneer burger that you have?", "do you have paneer burger", "is there any chicken biryani?": a search.
 * Returns the food words to search for, or undefined (a question about the card stays a question).
 */
export function searchAsk(raw: string, spice: number): string | undefined {
  const t = words(raw.slice(0, 300));
  const lead = ASK_LEAD.exec(t);
  const core0 = lead ? t.slice(lead[0].length) : t;
  const tail = ASK_TAIL.exec(core0);
  if (!lead && !tail) return undefined;
  const core = (tail ? core0.slice(0, tail.index) : core0).replace(/\b(?:please|pls|today|tonight|right now|now)\b/g, "").replace(/\s+/g, " ").trim();
  if (!core || ABOUT_CARD.test(core)) return undefined;
  const p = parseRequest(core, spice as SpiceLevel);
  if (p.kind !== "order" || !(p.dishForms?.length || p.keywords.some((k) => DISH_FORMS.has(k)))) return undefined;
  return core;
}

// ---------------------------------------------------------------------------
// Acknowledgements: a few words for what the last message changed
// ---------------------------------------------------------------------------

// Round 28 (fix 8): "Pongals, sure." and "Pastas" read wrong: these are said as they are.
const UNCOUNTED = /(?:rice|dal|khichdi|chaat|food|pulao|halwa|kheer|maggi|noodles|fries|momos|pav bhaji|pongal|upma|poha|pasta|penne|sushi|ramen|pho|soup|salad|shawarma|bhaji|chole|rajma|manchurian|dhokla)$/;
/** Words that ride alongside the dish ("idli and coffee"), never in front of it ("coffee idli"). */
const SIDE_ITEMS = /^(?:coffee|tea|chai|lassi|juice|naan|roti|paratha|parotta|raita|coke|cola|soda|buttermilk|chaas|water|shake|dessert|ice cream|kulfi|salad|soup|fries)$/;
/** Every search term that a dish form stands for ("penne" is pasta): never an extra word in front of another form. */
const FORM_TERMS: ReadonlySet<string> = new Set([...DISH_FORMS].flatMap((f) => [f, ...(FOOD_ALIASES[f] ?? [])]));

/** "burgers", "biryanis" for a count; an acknowledgement keeps "biryani" ("Biryani, sure."). */
function pluralOf(w: string, ack = false): string {
  if (UNCOUNTED.test(w)) return ack ? w : `${w} dishes`;
  if (/s$/.test(w) || (ack && /i$/.test(w))) return w;
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  if (/(?:ch|sh|x)$/.test(w)) return `${w}es`;
  return `${w}s`;
}

/** "paneer burgers", "biryani", "pizzas": the food words of a request, plural where they count. */
export function foodPhrase(r: ParsedRequest, opts: { plural?: boolean; ack?: boolean } = {}): string | undefined {
  const form = r.dishForms?.[0];
  const head = form ?? r.named?.[0] ?? r.exact?.[0]?.name?.toLowerCase();
  if (!head) return undefined;
  const extra = r.keywords.filter((k) => k !== form && k.length > 2 && !DISH_FORMS.has(k) && !head.includes(k)).slice(0, 2);
  const noun = form && opts.plural !== false ? pluralOf(form, opts.ack) : head;
  if (opts.ack) {
    // Round 28 (fix 8): "pizza ya pasta" is "Pizza or pasta, sure.", never "Penne pizzas"; a side rides after the
    // dish ("Idli and coffee"), and a word that is another dish's own term never sits in front of this one.
    const forms = [...new Set((r.dishForms ?? []).filter((f) => DISH_FORMS.has(f)))];
    if (forms.length >= 2) return `${forms[0]} or ${forms[1]}`;
    const keep = extra.filter((k) => !FORM_TERMS.has(k));
    const sides = keep.filter((k) => SIDE_ITEMS.test(k));
    const mods = keep.filter((k) => !SIDE_ITEMS.test(k));
    return [...mods, noun].join(" ") + (sides.length ? ` and ${sides.join(" and ")}` : "");
  }
  return [...extra, noun].join(" ");
}

export interface AckOpts {
  /** Food topics answered earlier in this conversation (for "Back to biryani."). */
  earlier?: readonly string[];
  /** Round 18 review: the diet already in force before this message (said earlier or in the profile), so a
   *  "veg burger" in an already-veg thread is not news ("Veg it is." only when something changed). */
  already?: { veg?: boolean; jain?: boolean; vegan?: boolean };
}

/** Cuisine and region words take a capital ("Indo-Chinese", "South Indian"); any other word is left as it is. */
const CUISINE_WORD = /^(?:indo|chinese|indian|italian|thai|mexican|korean|japanese|continental|mughlai|punjabi|bengali|gujarati|kerala|hyderabadi|lebanese|mediterranean|american|asian|tibetan|nepali|south|north|east|west|rajasthani|chettinad|goan|malvani|andhra|kashmiri|awadhi|bihari|maharashtrian|udupi|arabian|arabic|turkish|greek|french|vietnamese|burmese|persian|middle|eastern|european|pan|mangalorean|parsi|sindhi|konkani|tamil|malayali)$/;
export function cuisineCase(w: string): string {
  return w.split(/(?<=[- ])|(?=[- ])/).map((p) => (CUISINE_WORD.test(p) ? p.charAt(0).toUpperCase() + p.slice(1) : p)).join("");
}

/** One short acknowledgement of what changed between the last ask and this one, or "". */
export function ackFor(prev: ParsedRequest | undefined, next: ParsedRequest | undefined, opts: AckOpts = {}): string {
  if (!next || !prev) return "";
  const pf = foodPhrase(prev, { plural: false });
  const nf = foodPhrase(next, { plural: false });
  const was = opts.already ?? {};
  const dietNew = next.jain && !prev.jain && !was.jain ? "Jain" : next.vegan && !prev.vegan && !was.vegan ? "Vegan" : next.diet === "veg" && prev.diet !== "veg" && !was.veg && !was.jain && !was.vegan ? "Veg" : undefined;
  if (nf && nf !== pf) {
    const form = next.dishForms?.[0];
    if (form && opts.earlier?.includes(form) && !(prev.dishForms ?? []).includes(form) && nf === form) return `Back to ${form}.`;
    const phrase = foodPhrase(next, { ack: true }) ?? nf;
    return `${dietNew ? `${dietNew} ${phrase}` : cap(phrase)}, sure.`;
  }
  if (dietNew) return `${dietNew} it is.`;
  // Round 35: "indo" from a re-said "indo-chinese" is part of a word already out, not news; cuisines are capitalised.
  const was0 = prev.excludeKeywords ?? [];
  const out = (next.excludeKeywords ?? []).filter((w) => !was0.includes(w) && ![...was0, ...(next.excludeKeywords ?? [])].some((x) => x !== w && x.split(/[- ]/)[0] === w && /[- ]/.test(x)));
  if (out.length) return /fried|fry/.test(out.join(" ")) && (out.length > 2 || out.join(" ") === "fried") ? "Nothing fried, then." : `No ${out.slice(0, 2).map(cuisineCase).join(" or ")}, then.`;
  if (next.budgetPaise && next.budgetPaise !== prev.budgetPaise) return `Under ${rupees(next.budgetPaise)}, then.`;
  if (next.lessSpicy) return "Milder, then.";
  if (next.moreSpicy) return "Spicier, then.";
  if (next.spice?.source === "said" && next.spice.target !== prev.spice?.target) return `${cap(SPICE_WORD[next.spice.target] ?? "medium")}, then.`;
  if (next.cheaper && !prev.cheaper) return "Cheaper, then.";
  if ((next.people ?? 1) > 1 && next.people !== prev.people) return `For ${next.people}, then.`;
  return "";
}
