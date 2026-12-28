// Round 30, piece 3: what a dish is made from (Werner's `madeFrom`), in the chat. Owner: Liang.
// A first-time customer asked for "breakfast not made of flour or rice", then "not having wheat or rice", then
// "fruits and vegetables with lot of fiber", and got a kulcha, a question back, and a veg biryani. Now, in code, ₹0:
//   1  A base said "no" to ("not made of flour", "without wheat or rice", "no maida", "rice nahi", "bina chawal",
//      "chawal aur roti nahi", "no bread") is a hard filter for the rest of the chat, like the diet. It lives on the
//      conversation (state.notMadeFrom) and the guard applies it to every search, card and bill (guard.ts), so no
//      path can show a dish that breaks it. Lifted only in words ("rice is fine now") or by starting fresh.
//      Reading: "flour" in plain speech is wheat flour (atta, maida), so it means wheat; rava, sooji, semolina, bread,
//      roti and chapati are wheat too. Besan is a pulse (lentil) and ragi or jowar flour is a millet: never excluded
//      by "flour". "Gluten free" stays in the allergy path (gluten); wheat dishes all declare gluten, so either one
//      keeps wheat off the screen.
//   2  Positive asks ("fruits and vegetables", "lots of fibre", "healthy", "protein") rank: madeFrom fruit or
//      vegetable, the high_fibre / high_protein / light tags. Combined with the meal said in chat and the diet.
//   3  When nothing fits, said honestly ("Nothing veg without wheat or rice is open for breakfast right now") with the
//      nearest that still keeps every "no" and the diet, never a dish that breaks one.
//   4  Three picks, all named in the line (as round 30 f).
import type { AgentReply, DishHit, MadeFrom, OptionCard } from "@newworld/orders/types";
import { spokenOf } from "./common23.ts";
import { dishKey } from "./answer.ts";
import { parseAsk } from "./ask.ts";
import { headlineFor, parseRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { s24 } from "./state.ts";
import { isStartFresh } from "./thread.ts";
import type { ConversationState } from "./guard.ts";
import { madeFromHit } from "./made.ts";
export { madeFromHit };

type Meal = "breakfast" | "lunch" | "dinner" | "snack";

/** Piece 3 state, plain JSON (the hard "no" list itself is state.notMadeFrom, read by the guard). */
interface SB {
  /** Bases asked for: fruit, vegetable (rank only). */
  want?: MadeFrom[];
  fibre?: boolean;
  healthy?: boolean;
  protein?: boolean;
  /** The meal said in this chat, for the base replies. */
  meal?: Meal;
  /** Dish ids this layer showed, newest last ("something else" skips them). */
  shown?: string[];
  /** The turn this layer last replied. */
  turn?: number;
}
function sb(state: ConversationState): SB {
  const s = state as unknown as { s30b?: SB };
  s.s30b ??= {};
  return s.s30b;
}

// ---------------------------------------------------------------------------
// Reading the words
// ---------------------------------------------------------------------------

/** The bases a "no" can name, with their words (plain speech, Hinglish). Order: how they are said back. */
const BASES: Array<[MadeFrom, RegExp]> = [
  ["wheat", /^(?:wheat|gehun|gehu|gehoon|gehoo|gehum|atta|aata|maida|flour|flours|rava|rawa|sooji|suji|semolina|bread|breads|roti|rotis|chapati|chapatis|chapathi|chapathis|phulka|phulkas)$/],
  ["rice", /^(?:rice|chawal|chaawal|chaval|chawel)$/],
  ["potato", /^(?:potato|potatoes|aloo|alu)$/],
  ["corn", /^(?:corn|makka|makki|bhutta)$/],
  ["oats", /^(?:oats|oat)$/],
  ["millet", /^(?:millet|millets|ragi|jowar|bajra)$/],
  ["sabudana", /^(?:sabudana|sago)$/],
  ["fruit", /^(?:fruit|fruits|fruity|phal|phalon)$/],
  ["vegetable", /^(?:vegetable|vegetables|veggies|sabzi|sabji|sabziyan|sabjiyan|greens)$/],
];
/** Bases a positive ask steers toward (the others are food words the engine already reads). */
const WANTABLE: MadeFrom[] = ["fruit", "vegetable"];
const baseOf = (w: string): MadeFrom | undefined => BASES.find(([, re]) => re.test(w))?.[0];

const NEG_BEFORE = /^(?:no|not|without|except|avoid|avoiding|skip|bina|binaa|nor|neither|zero|minus|non|dont|cant|never|free)$/;
const NEG_AFTER = /^(?:nahi|nahin|nai|mat|na|nako|free|nahi chahiye)$/;
/** Words that may sit between a "no" and the bases it covers ("not made of flour or rice", "not having wheat"). */
const FILLER = /^(?:or|and|aur|ya|nor|made|make|of|from|with|having|have|has|had|contain|contains|containing|any|a|an|the|is|it|its|which|that|based|using|use|uses|wala|wali|wale|items?|stuff|things?|food|foods|dishes|dish|something|anything|kind|type|plain|white|brown|want|like|eat|need|in|at|all|also|even|either|please|pls|i|me|my|us|want|wanted|give|gives|giving|serve|send|bring|show|get|ka|ki|ke|se|mein|me|walla|cooked|base|flour|atta)$/;
/** Quantity words: "much", "too much", "less", "little", "extra", "more", "lots", "kam", "zyada". */
const QTY = /^(?:much|too|less|lesser|little|extra|more|lot|lots|fewer|kam|zyada|jyada|thoda|thodi|bahut|heavy|light)$/;
/** A no word: within 3 before a base, nothing lifts it ("please dont give me roti"). */
const NEG_NEAR = /^(?:no|not|dont|cant|never|without|bina|nahi|nahin|mat|na|avoid|skip|except)$/;
const FINE_AFTER = /^(?:fine|ok|okay|chalega|chalegi|works|allowed)$/;
const WANT_BEFORE = /^(?:want|need|with|some|chahiye|give|having|have|prefer|love|like)$/;

const clean = (raw: string) =>
  ` ${raw.toLowerCase().replace(/[’']/g, "").replace(/\bnot? ?-?(?=free\b)/g, "")} `
    .replace(/-/g, " ")
    .replace(/[,.;!?:()]+/g, " | ")
    .replace(/[^a-z0-9| ]+/g, " ")
    .replace(/\b(?:do not|don t|dont|does not|doesnt)\b/g, "dont")
    .replace(/\b(?:can not|cannot|can t|cant)\b/g, "cant")
    .replace(/\s+/g, " ")
    .trim();

export interface BaseRead {
  /** Bases said "no" to. */
  not: MadeFrom[];
  /** Bases said back to "fine" ("rice is fine now", "I want rice"). */
  lift: MadeFrom[];
  /** Bases asked for (fruit, vegetable). */
  want: MadeFrom[];
  fibre: boolean;
  healthy: boolean;
  protein: boolean;
}

/** Every base this message says no to, lets back in, or asks for. Pure. */
export function readBase(raw: string): BaseRead {
  const tk = clean(raw).split(" ").filter(Boolean);
  const not = new Set<MadeFrom>();
  const lift = new Set<MadeFrom>();
  const want = new Set<MadeFrom>();
  const negAt = (i: number): boolean => {
    // A "no" before, with only fillers and other bases between ("not made of flour or rice").
    for (let j = i - 1; j >= Math.max(0, i - 30); j--) {
      const w = tk[j]!;
      // A comma inside a list of bases ("without wheat, rice, millet or corn") keeps the list going.
      if (w === "|" && !(j > 0 && baseOf(tk[j - 1]!) && (baseOf(tk[j + 1] ?? "") || /^(?:or|and|aur|ya|nor)$/.test(tk[j + 1] ?? "")))) break;
      if (w === "|") continue;
      // A quantity is not a no ("not too much rice", "without much rice", "less rice"): no hard filter.
      if (QTY.test(w)) return false;
      // "free" is a no only as "free of / free from" ("free rice?" is a gift).
      if (w === "free" && !/^(?:of|from)$/.test(tk[j + 1] ?? "")) break;
      if (NEG_BEFORE.test(w)) {
        // "no, I want rice" ended at the comma above; "not only rice" / "not just" is not a no.
        return !/^(?:only|just|sirf)$/.test(tk[j + 1] ?? "");
      }
      if (!FILLER.test(w) && !baseOf(w)) break;
    }
    // A "no" after ("chawal aur roti nahi", "rice nahi chahiye", "wheat free").
    for (let j = i + 1; j <= Math.min(tk.length - 1, i + 4); j++) {
      const w = tk[j]!;
      if (w === "|") break;
      if (NEG_AFTER.test(w)) return true;
      if (!/^(?:or|and|aur|ya|wala|wali|wale|bhi|bilkul|ekdum|se|ka|ki|ke|bana|bani|bane|hua|hui|hue|is|are)$/.test(w) && !baseOf(w)) break;
    }
    return false;
  };
  tk.forEach((w, i) => {
    const b = baseOf(w);
    if (!b) return;
    // "rice flour" is rice, "ragi flour" a millet, "besan" never wheat: "flour" after another base is that base's.
    if (b === "wheat" && /^(?:flour|flours|atta|aata)$/.test(w) && i > 0 && (baseOf(tk[i - 1]!) || /^(?:besan|gram|chickpea|chana|almond|coconut|buckwheat|kuttu|singhara|rajgira)$/.test(tk[i - 1]!))) return;
    if (negAt(i)) {
      not.add(b);
      return;
    }
    // A quantity right before ("less rice", "not much rice", "extra rice"): neither a no nor a lift.
    if (tk.slice(Math.max(0, i - 2), i).some((x) => QTY.test(x))) return;
    // A no near it that did not make a hard filter (a quantity between, a question): never a lift either.
    if (tk.slice(Math.max(0, i - 3), i).some((x) => NEG_NEAR.test(x))) return;
    const after = tk.slice(i + 1, i + 4);
    const before = tk.slice(Math.max(0, i - 3), i);
    if (after.some((x) => FINE_AFTER.test(x)) || before.join(" ").match(/\b(?:can have|can eat|ok with|okay with|fine with)\b/)) lift.add(b);
    else if (WANTABLE.includes(b)) want.add(b);
    else if (before.some((x) => WANT_BEFORE.test(x)) || /^(?:chahiye|please|pls)$/.test(after[0] ?? "")) lift.add(b);
  });
  const t = tk.join(" ");
  const notNeg = (re: RegExp) => re.test(t) && !new RegExp(`\\b(?:no|not|without|nahi|dont)\\b(?: \\w+){0,2} ${re.source}`).test(t);
  return {
    not: [...not],
    lift: [...lift].filter((b) => !not.has(b)),
    want: [...want],
    fibre: notNeg(/(?:fib(?:re|er|res|ers|rous)|roughage)\b/),
    healthy: notNeg(/(?:healthy|healthier|nutritious|wholesome)\b/),
    protein: notNeg(/(?:protein|proteins)\b/),
  };
}

/** "wheat or rice", "wheat, rice or potato". */
const orList = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`);
const andList = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const WORD: Partial<Record<MadeFrom, string>> = { vegetable: "vegetables", fruit: "fruit", potato: "potato", sabudana: "sabudana" };
const say = (b: MadeFrom) => WORD[b] ?? b;

/** "no wheat or rice": the "no" list in words, empty when none. */
export function noWords(state: ConversationState): string {
  const n = state.notMadeFrom ?? [];
  return n.length ? `no ${orList(n.map(say))}` : "";
}

// ---------------------------------------------------------------------------
// Each turn: note what was said (before any reply is made, so every search this turn obeys it)
// ---------------------------------------------------------------------------

export interface BaseNote {
  read: BaseRead;
  /** The "no" list changed this turn (added or lifted). */
  changed: boolean;
  /** A positive ask this layer ranks for (fruit / vegetable / fibre / healthy with a "no" list or a meal). */
  wants: boolean;
}

export function noteBase(state: ConversationState, raw: string): BaseNote {
  const s = sb(state);
  if (isStartFresh(raw)) {
    state.notMadeFrom = undefined;
    (state as unknown as { s30b?: SB }).s30b = {};
  }
  const read = readBase(raw);
  const before = state.notMadeFrom ?? [];
  const next = [...before.filter((b) => !read.lift.includes(b)), ...read.not.filter((b) => !before.includes(b))];
  const order = BASES.map(([b]) => b);
  next.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const changed = JSON.stringify(next) !== JSON.stringify(before);
  state.notMadeFrom = next.length ? next : undefined;
  // A fresh positive ask replaces the last one; a "no" alone keeps it.
  const wants = read.want.length > 0 || read.fibre || (read.healthy && !!state.notMadeFrom?.length);
  if (wants) {
    s.want = read.want.length ? read.want : s.want;
    s.fibre = read.fibre || (s.fibre && !read.want.length ? true : read.fibre);
    s.healthy = read.healthy;
    s.protein = read.protein;
  }
  // A "no" said about the cards' food is not a new ask for fruit ("no wheat" keeps the fibre ask, if any).
  return { read, changed, wants };
}

// ---------------------------------------------------------------------------
// The reply
// ---------------------------------------------------------------------------

const SOMETHING_ELSE = /\b(?:something|anything|kuch) (?:else|aur)|\b(?:other|more|different) (?:options?|ones?|dishes|picks|things?)\b|\bshow (?:me )?(?:\d+ |two |three |some )?(?:more|others?)\b|^(?:\d+|two|three) (?:more|others?)\b|\bmore options\b|\bkuch aur\b|\baur dikhao\b|^(?:no+|nah|nope)[ ,.!]*(?:something|anything) else\b|^(?:no+|nah|nope|not these|none of these)[ .!]*$/i;

export interface PreBase {
  reply: AgentReply;
}

/**
 * Before routing: a turn that says a base "no" (or lifts one), or asks for fruit, vegetables or fibre with no dish
 * named, gets picks made here. "Something else" right after one of these replies gets the next three.
 * Undefined: the turn goes on as before (the guard still holds the "no" list on every path).
 */
export function base30(ctx: PlanContext, raw: string, note: BaseNote): PreBase | undefined {
  const { tools } = ctx;
  const state = tools.state;
  const s = sb(state);
  const turn = s24(state).turn ?? 0;
  // "Something else" right after these picks, or the same "no" said again ("No, I want something not having wheat or
  // rice"): the next three, never the same ones.
  const again = (s.turn !== undefined && s.turn >= turn - 1 && SOMETHING_ELSE.test(raw.trim())) || (!note.changed && note.read.not.length > 0 && !!state.notMadeFrom?.length);
  if (!note.changed && !note.wants && !again) return undefined;
  // Fruit or vegetables alone, with no "no" list: food words the engine reads ("jain vegetable", "fruit salad").
  if (!note.changed && !again && !state.notMadeFrom?.length && !note.read.fibre) return undefined;
  // Every other hard ask (rating, budget, time, spice, a head count, Jain, vegan, a refused food) is the engine's, which
  // holds them all; the guard still keeps the "no" list there.
  const a = s24(state).ask;
  if (a && (a.minRating !== undefined || a.maxItemPaise !== undefined || a.maxTotalPaise !== undefined || a.minTotalPaise !== undefined || a.maxMinutes !== undefined || a.spiceMax !== undefined || a.spiceMin !== undefined || (a.people ?? 1) > 1 || a.jain || a.vegan || a.exclude?.length || a.dish?.length)) return undefined;
  // A dish or a kind named ("dosa without rice", "veg biryani, no potato"): the engine's search, under the guard.
  const req = parseRequest(raw, tools.customer.tasteProfile.spiceLevel);
  const dishWords = (req.dishForms ?? []).length || !!req.kindAsk || (req.named ?? []).length || (req.exact ?? []).length;
  const askDish = parseAsk(raw, {}).ask.dish ?? [];
  // Other food words ("vegetable stew", "upma"): a food asked for, the engine's.
  const otherFood = req.keywords.filter((k) => !k.split(" ").every((w) => baseOf(w) || /^(?:fib\w*|fruits?|veg\w*|healthy|protein|breakfast|lunch|dinner|snacks?|something|anything|options?|food|made|flour)$/.test(w)));
  if ((dishWords || askDish.length || otherFood.length) && !(s.turn !== undefined && s.turn >= turn - 1 && SOMETHING_ELSE.test(raw.trim()))) return undefined;
  if (req.kind !== "order" && !again && !note.changed && !note.wants) return undefined;
  const lr = state.lastRequest as ParsedRequest | undefined;
  const meal = (req.meal && req.meal !== "dessert" ? req.meal : undefined) ?? s.meal ?? (lr?.meal && lr.meal !== "dessert" ? lr.meal : undefined);
  if (meal) s.meal = meal;
  const out = picks(ctx, meal, again ? (s.shown ?? []) : []);
  s.turn = turn;
  state.lastRequest = { kind: "order", keywords: [], allergens: [], ...(meal ? { meal } : {}), ...(veg(ctx) ? { diet: "veg" } : {}) } as ParsedRequest;
  return out ? { reply: out } : undefined;
}

function veg(ctx: PlanContext): boolean {
  const a = s24(ctx.tools.state).ask;
  return a?.diet === "veg" || !!a?.vegan || !!a?.jain || ctx.tools.state.dietOverride === "veg" || ctx.tools.customer.tasteProfile.diet === "veg";
}

/** The pool: the guarded search (diet, allergens and the "no" list always applied), the meal and the asks' tags. */
function pool(ctx: PlanContext, meal: Meal | undefined): DishHit[] {
  const { tools } = ctx;
  const s = sb(tools.state);
  // Review (Carmack): a few per kitchen, so the three picks come from different kitchens.
  const base: Record<string, unknown> = { openNow: true, limit: 50, maxPerRestaurant: 3, ...(veg(ctx) ? { diet: "veg" } : {}) };
  const qs: Array<Record<string, unknown>> = [{}];
  if (meal === "breakfast") qs.push({ tags: ["breakfast"] }, { tags: ["breakfast"], minRatingCount: 1 });
  if (s.fibre || s.healthy || s.want?.length) qs.push({ tags: ["high_fibre"] });
  if (s.protein) qs.push({ tags: ["high_protein"] });
  if (s.healthy) qs.push({ tags: ["light"] });
  for (const w of s.want ?? []) qs.push({ text: w === "fruit" ? "fruit" : "vegetable" });
  const seen = new Map<string, DishHit>();
  for (const q of qs) {
    let hits: DishHit[] = [];
    try {
      hits = tools.searchMenu({ ...base, ...q } as never);
    } catch {
      continue;
    }
    for (const h of hits) if (h.dish.available !== false && !seen.has(h.dish.id)) seen.set(h.dish.id, h);
  }
  return [...seen.values()];
}

const MEAL_COURSES = new Set(["main", "combo", "starter"]);
/** Never a pick on its own (Steve, round 30): extras, add-ons and condiments. */
const NOT_A_MEAL = /^(?:extra|add[- ]?on|addon|side of)\b|\b(?:chutneys?|raita|papad|pickle|achaar|achar|dips?|sauces?|salan only|gravy only|add[- ]?ons?|extras?)\b/i;
/** A breakfast drink or side that is a breakfast itself (ragi malt, a smoothie, a fruit bowl) when fruit, fibre or healthy was asked. */
const BREAKFAST_DRINK = /\b(?:malt|ambli|ambali|kanji|smoothie|shake|lassi|bowl|porridge|oats|granola|muesli|fruit)\b/i;

function score(ctx: PlanContext, h: DishHit, meal: Meal | undefined): number {
  const s = sb(ctx.tools.state);
  const d = h.dish;
  const made = d.madeFrom ?? [];
  let n = 0;
  if (s.fibre && d.tags.includes("high_fibre")) n += 4;
  for (const w of s.want ?? []) if (made.includes(w)) n += 2.5;
  if (s.want?.length && s.want.every((w) => made.includes(w))) n += 1;
  if (s.healthy && (d.tags.includes("high_fibre") || d.tags.includes("light"))) n += 1.5;
  if (s.protein && d.tags.includes("high_protein")) n += 3;
  if (meal === "breakfast" && d.tags.includes("breakfast")) n += 3;
  // Lunch and dinner lead with a main or a combo; a starter only fills in.
  if (meal !== "breakfast" && (d.course === "main" || d.course === "combo")) n += 3;
  n += ((d.rating ?? h.restaurant.rating ?? 4) - 4) * 1.5;
  if ((d.ratingCount ?? 0) >= 20) n += 0.5;
  n -= Math.min(h.distanceKm, 8) * 0.08;
  return n;
}

/** Does the dish meet the positive asks (for saying so honestly)? */
function meets(ctx: PlanContext, h: DishHit): { fibre: boolean; want: boolean } {
  const s = sb(ctx.tools.state);
  const made = h.dish.madeFrom ?? [];
  return { fibre: !s.fibre || h.dish.tags.includes("high_fibre"), want: !s.want?.length || s.want.some((w) => made.includes(w)) };
}

function picks(ctx: PlanContext, meal: Meal | undefined, skip: string[]): AgentReply | undefined {
  const { tools } = ctx;
  const state = tools.state;
  const s = sb(state);
  const no = state.notMadeFrom ?? [];
  const v = veg(ctx);
  // Real meals for the meal asked: no sides, add-ons, condiments, drinks or desserts, except a breakfast drink or bowl
  // (ragi malt, a smoothie) when fruit, fibre or healthy was asked for breakfast.
  const healthyAsk = !!s.fibre || !!s.healthy || !!s.want?.includes("fruit");
  const all = pool(ctx, meal).filter((h) => {
    const d = h.dish;
    if (skip.includes(d.id) || NOT_A_MEAL.test(d.name)) return false;
    if (MEAL_COURSES.has(d.course)) return true;
    return meal === "breakfast" && healthyAsk && (d.course === "drink" || d.course === "side") && d.tags.includes("breakfast") && BREAKFAST_DRINK.test(d.name);
  });
  const forMeal = meal === "breakfast" ? all.filter((h) => h.dish.tags.includes("breakfast")) : all;
  const mealMissing = meal === "breakfast" && !forMeal.length;
  const ranked = (mealMissing ? all : forMeal).map((h) => ({ h, n: score(ctx, h, meal) })).sort((a, b) => b.n - a.n);
  // Three, from three kitchens and three different dishes when the menu allows.
  // Three, from three kitchens, three different dishes and (first) three different makes (a fruit bowl, sprouts, a
  // chilla), when the menu allows. A dish name this chat already showed goes last.
  const chosen: DishHit[] = [];
  const names = new Set<string>();
  const kitchens = new Set<string>();
  const makes = new Set<string>();
  const nameKey = (n: string) => dishKey(n);
  const shownNames = new Set<string>([...(state.shownDishIds ?? []), ...(state.dismissed ?? []), ...(s.shown ?? []).map((id) => nameKey(tools.dish(id)?.name ?? ""))]);
  for (const pass of [0, 1, 2, 3]) {
    for (const { h } of ranked) {
      if (chosen.length >= 3) break;
      const nm = nameKey(h.dish.name);
      const mk = (h.dish.madeFrom ?? []).find((m) => !["dairy", "nuts", "other"].includes(m)) ?? "";
      if (chosen.includes(h) || names.has(nm)) continue;
      if (pass < 3 && shownNames.has(nm)) continue;
      if (pass < 2 && kitchens.has(h.restaurant.id)) continue;
      if (pass < 1 && makes.has(mk)) continue;
      chosen.push(h);
      names.add(nm);
      kitchens.add(h.restaurant.id);
      makes.add(mk);
    }
  }
  const cards: OptionCard[] = [];
  for (const h of chosen) {
    try {
      tools.allowDish(h.dish);
      const q = tools.quote(tools.buildCart(h.restaurant.id, [{ dishId: h.dish.id, qty: 1 }]).id);
      cards.push(tools.hydrateOption(q.id, headlineFor({ lines: q.lines }, 1), ""));
    } catch {
      // A dish that cannot be carted now is left out.
    }
  }
  // What was asked, in words: "veg breakfast", "no wheat or rice", "high in fibre", "with fruit or vegetables".
  const what = `${v ? "veg " : ""}${meal ?? ""}`.trim();
  const noW = no.length ? `without ${orList(no.map(say))}` : "";
  const wantW = [s.fibre ? "high in fibre" : "", s.want?.length ? `with ${orList(s.want.map(say))}` : "", s.protein ? "high in protein" : ""].filter(Boolean);
  if (!cards.length) {
    const scope = [what || "", noW].filter(Boolean).join(" ") || "that";
    const text = `Nothing ${scope} is open${mealMissing || !meal ? "" : ""} right now. Want me to drop one of those, or look for something else?`;
    const chips = [...no.map((b) => `${say(b)[0]!.toUpperCase()}${say(b).slice(1)} is fine`), "Something else"].slice(0, 3);
    return { text, spoken: spokenOf(text), suggestions: chips };
  }
  const ms = chosen.slice(0, cards.length).map((h) => meets(ctx, h));
  const head = [
    mealMissing ? `Nothing ${[what, noW].filter(Boolean).join(" ")} is open for breakfast right now; the nearest, any time of day.` : "",
    `${cap([what, no.length ? noWords(state) : "", ...wantW].filter(Boolean).join(", ") || "Here you go")}.`,
    s.fibre && !ms[0]!.fibre ? "Nothing high in fibre fits that, so these are the closest." : "",
    !s.fibre && s.want?.length && !ms[0]!.want ? `Nothing with ${orList(s.want.map(say))} fits that, so these are the closest.` : "",
  ].filter(Boolean);
  const lead = cards[0]!;
  const nameOf = (c: OptionCard) => (tools.dish(c.dishes[0]!.dishId)?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "");
  const line = cards.length === 1 ? `Try the ${nameOf(lead)}, ${rs(lead.bill.grandTotalPaise)} in total.` : `Top pick: ${nameOf(lead)}, ${rs(lead.bill.grandTotalPaise)} in total. Also ${andList(cards.slice(1).map(nameOf))}.`;
  const q = cards.length === 1 ? "Want it?" : "Want one of these, or something else?";
  const text = [...head, line, q].join(" ");
  // Spoken: all three names in one sentence (the spoken cap keeps the sentence with the top pick whole), no prices.
  const spokenLine = cards.length === 1 ? `Try the ${nameOf(lead)}. Want it?` : `Top pick: ${nameOf(lead)}, also ${andList(cards.slice(1).map(nameOf))}. Want one of these?`;
  state.lastCards = [...((state.lastCards ?? []) as OptionCard[]), ...cards];
  state.lastOptionIds = cards.map((c) => c.optionId);
  s.shown = [...(s.shown ?? []), ...chosen.map((h) => h.dish.id)].slice(-60);
  return { text, spoken: spokenOf(spokenLine), options: cards, pick: lead.optionId, runnerUps: cards.slice(1).map((c) => c.optionId), offer: { kind: "bill", optionId: lead.optionId, question: q }, suggestions: ["Order this", "Something else"] };
}

const cap = (x: string) => (x ? `${x[0]!.toUpperCase()}${x.slice(1)}` : x);
const rs = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;

/**
 * After any other reply with cards (the engine's, Claude's): the "no" list is said back, so it is never dropped in
 * silence ("Biryani, sure. Still no rice. My pick is …"). The cards already keep it (the guard).
 */
export function sayNo(state: ConversationState, reply: AgentReply, changed: boolean): AgentReply {
  const no = noWords(state);
  if (!no || !reply.options?.length || reply.confirmation) return reply;
  const n = state.notMadeFrom!;
  if (n.every((b) => new RegExp(`\\b(?:no|without|not|skip)\\b[^.]{0,30}\\b${say(b)}\\b|\\bmade with ${say(b)}\\b`, "i").test(reply.text))) return reply;
  const line = changed ? `${cap(no)}.` : `Still ${no}.`;
  const m = /^([^.?!]{1,40}[.!])\s+/.exec(reply.text);
  const text = m ? `${m[1]} ${line} ${reply.text.slice(m[0].length)}` : `${line} ${reply.text}`;
  const spoken = reply.spoken ? (m && reply.spoken.startsWith(m[1]!) ? `${m[1]} ${line} ${reply.spoken.slice(m[1]!.length).trimStart()}` : `${line} ${reply.spoken}`) : undefined;
  return { ...reply, text, ...(spoken ? { spoken } : {}) };
}

/**
 * Review (Carmack): a new "no rice" while a bill is open for a dish made with rice: say so and offer to change it,
 * never invite "pay" for it. Returns the dish and base, or undefined when the bill keeps the no.
 */
export function billBreaks(state: ConversationState, dishes: Array<{ name: string; description?: string; madeFrom?: MadeFrom[]; allergens: string[] }>): { name: string; base: MadeFrom } | undefined {
  for (const d of dishes) {
    const b = madeFromHit(d, state.notMadeFrom);
    if (b) return { name: d.name.replace(/\s*\([^)]*\)\s*$/, ""), base: b };
  }
  return undefined;
}

/** The change offer is waiting for its answer (set by index.ts). */
export function changeOffer(state: ConversationState, turn?: number): number | undefined {
  const s = sb(state) as SB & { change?: number };
  if (turn !== undefined) s.change = turn;
  return s.change;
}

/** Three picks under the no list for this meal (diet and allergens by the guard), or undefined when none. */
export function basePicks(ctx: PlanContext, meal?: "breakfast" | "lunch" | "dinner" | "snack" | "dessert"): AgentReply | undefined {
  const r = picks(ctx, meal && meal !== "dessert" ? meal : undefined, []);
  return r?.options?.length ? r : undefined;
}
