// Round 37 (decision 0033): Genie's one path for every request: understand -> update state -> filter -> rank ->
// reply -> verify. Free, offline, code only. Every card is a real quote; every price, rating, order count and time
// comes from the menu data or the quote. Deterministic: the same state and the same message give the same result.
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import type { PlanContext } from "../rules.ts";
import { SET_A_MOODS, categories, hardOk, kitchenIn, kitchens, phraseHit, qualsMet, rank, search, subjectTest, type Cand, type Category, type Miss } from "./filter.ts";
import { CUISINES, FOODS, INGREDIENT_KEYS, excludedBy, food, isFood, labelOf, pluralOf } from "./foods.ts";
import { filterLead, reasonsFor, sayCategories, sayDishes, sayNoMatch, sayUnclear, type Line } from "./reply.ts";
import { emptyRequest, state37, type Meal, type Request37, type State37 } from "./state.ts";
import { lightLine } from "../light.ts";
import { isAffirm, vetoYes } from "../state.ts";
import { contentWords, dishPhrase, norm, PLAIN, readMessage, soundsGarbled, type Read37 } from "./understand.ts";
import { breaks, meatAsked, negatedWords, rawExcluded, type Break } from "./verify.ts";
import { CORRECT_MARK, stripOnly } from "./markers.ts";
import { negationScope } from "./parse.ts";
import { exactCards, exactItems } from "./exact.ts";
import { namedDish37, noListAll, noListOf, safe37 } from "./safety37.ts";
import { chainIn } from "../ask20.ts";
import { pastAsk, pastReply } from "./usual.ts";

export { readMessage, type Read37 } from "./understand.ts";
export { state37, type State37 } from "./state.ts";
export { breaks, oldTemplate, OLD_TEMPLATES } from "./verify.ts";

const SHOW = 6;
export const MOOD_QUESTION = "What are you in the mood for?";
// Set A, "How hungry are you?" (Sahil's pick, r38): the same labels and words as the app's chips.
const MOODS = [
  { label: "Really hungry", text: "I'm really hungry" },
  { label: "Just a bite", text: "Just a bite" },
  { label: "Light & fresh", text: "Something light and fresh" },
  { label: "Comfort", text: "Comfort food" },
  { label: "Something sweet", text: "Something sweet" },
  { label: "Surprise me", text: "Surprise me" },
];

export interface Turn37 {
  reply: AgentReply;
  intent: string;
}

/** The meal for "something to eat" with no meal said: from the agent's own clock (India time). */
export function mealAt(now: Date): Meal {
  const h = (now.getUTCHours() + 5 + Math.floor((now.getUTCMinutes() + 30) / 60)) % 24;
  return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 19 ? "snack" : "dinner";
}

/** The mood question (the opening choices, unchanged this round). */
export function moodReply(lead?: string, o: { vegan?: boolean } = {}): AgentReply {
  const text = lead ? `${lead} ${MOOD_QUESTION}` : MOOD_QUESTION;
  // A vegan profile never sees "Something sweet" (most sweets here are dairy).
  const options = o.vegan ? MOODS.filter((m) => m.label !== "Something sweet") : MOODS;
  return { text, spoken: text, ask: { question: MOOD_QUESTION, options } };
}

/** Up to n cards from the ranked list: different kitchens first, then different names, each quoted and re-checked. */
const RS = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;

export function cardsOf(ctx: PlanContext, r: Request37, cands: Cand[], n: number, o: { shown: Set<string>; allow?: Break[]; floorRelaxed?: boolean }): OptionCard[] {
  const tools = ctx.tools;
  const out: OptionCard[] = [];
  const kitchenCount = new Map<string, number>();
  const names = new Set<string>();
  const tried = new Set<string>();
  const seenKitchen = new Set<string>();
  const kindCount = new Map<string, number>();
  const at = new Map<string, number>();
  const setA = !r.dish && !!r.mood && SET_A_MOODS.has(r.mood) && (r.mood !== "surprise" || !!r.setA);
  let quotes = 0;
  for (const pass of [0, 1, 2]) {
    for (const c of cands) {
      if (out.length >= n || quotes > n + 24) break;
      if (tried.has(c.d.id)) continue;
      const nm = c.d.name.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "");
      const kc = kitchenCount.get(c.rid) ?? 0;
      const kk = c.d.kind ?? c.d.course;
      // First pass: one per kitchen, no repeated name, and (for a cuisine, taste or mood) at most two of one kind.
      // A name that is, or sits inside, one already on screen can't be told apart by voice ("Set Dosa" and "Set Dosa
      // with Sagu"): only on the last pass.
      // The exact dish named ("paneer butter masala"): that dish from several kitchens, told apart by the kitchen.
      const said0 = r.phrase ?? (r.sub?.length && r.dish ? `${r.sub.join(" ")} ${r.dish}` : undefined);
      const nmN = nm.replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().replace(/^jain /, "");
      const named = !!said0 && !!r.plain && nmN === said0;
      const clash = !named && [...names].some((x) => x === nm || x.includes(nm) || nm.includes(x));
      if (pass === 0 && (kc >= 1 || clash || (!r.dish && (kindCount.get(kk) ?? 0) >= 2))) continue;
      if (pass === 1 && (kc >= 2 || (!named && names.has(nm)))) continue;
      // A Set A mood chip keeps its mix one pass longer (José's food-truth watch: "Just a bite" never reads as momos).
      if (pass === 1 && setA && (kindCount.get(kk) ?? 0) >= 2) continue;
      tried.add(c.d.id);
      try {
        if (!seenKitchen.has(c.rid)) {
          tools.safeKitchenMenu(c.rid, {});
          seenKitchen.add(c.rid);
        }
        if (!tools.state.seenDishIds.has(c.d.id)) tools.allowDish(c.d);
        quotes++;
        const q = tools.quote(tools.buildCart(c.rid, [{ dishId: c.d.id, qty: 1 }]).id);
        const card = tools.hydrateOption(q.id, c.d.name.replace(/\s*\([^)]*\)\s*$/, ""), "");
        if (breaks(ctx, r, card, o).length) {
          tools.state.options.delete(card.optionId);
          continue;
        }
        out.push(card);
        at.set(card.optionId, cands.indexOf(c));
        kindCount.set(kk, (kindCount.get(kk) ?? 0) + 1);
        names.add(nm);
        kitchenCount.set(c.rid, kc + 1);
      } catch (e) {
        // closed, sold out or not allowed: the next one
      }
    }
    if (out.length >= n) break;
  }
  // Shown best first, in the ranking's order (the passes only choose which ones).
  return out.sort((a, b) => at.get(a.optionId)! - at.get(b.optionId)!);
}

function ratingOf(ctx: PlanContext, c: OptionCard): number | undefined {
  return ctx.tools.dish(c.dishes[0]?.dishId ?? "")?.rating;
}
function ordersOf(ctx: PlanContext, c: OptionCard): number {
  return ctx.tools.dish(c.dishes[0]?.dishId ?? "")?.ordersThisWeek ?? 0;
}

/** What the request is about, for the words ("thali", "north_indian", or none). */
function subjectOf(r: Request37): string | undefined {
  return r.dish ?? r.category ?? r.words?.join(" ") ?? r.tag;
}
function subjectWords(r: Request37): string {
  if (r.dish && r.sub?.length) return `${r.sub.join(" ")} ${pluralOf(r.dish)}`;
  if (r.dish || r.category) return pluralOf((r.dish ?? r.category)!);
  if (r.words?.length) return `${r.words.join(" ")} dishes`;
  if (r.tag) return `${r.tag.replace(/\b[a-z]/g, (x) => x.toUpperCase())} dishes`;
  if (r.spice === "spicy" && r.diet === "veg") return "spicy veg dishes";
  if (r.spice === "spicy") return "spicy dishes";
  if (r.diet === "veg") return "veg dishes";
  if (r.diet === "vrat") return "vrat dishes";
  return "dishes";
}

/** Apply the filters a message mentions; everything else stays. */
function applyFilters(r: Request37, m: Read37): void {
  if (m.cheapest) r.cheapest = true;
  if (m.maxPaise !== undefined) {
    r.maxPaise = m.maxPaise;
    if (r.minPaise !== undefined && r.minPaise > m.maxPaise) r.minPaise = undefined;
  }
  if (m.minPaise !== undefined) {
    r.minPaise = m.minPaise;
    if (r.maxPaise !== undefined && r.maxPaise < m.minPaise && m.maxPaise === undefined) r.maxPaise = undefined;
  }
  if (m.minRating !== undefined) {
    r.minRating = m.minRating;
    r.anyRating = undefined;
  }
  if (m.anyRating) {
    r.anyRating = true;
    r.minRating = undefined;
  }
  if (m.maxMinutes !== undefined) r.maxMinutes = m.maxMinutes;
  if (m.clear.includes("price")) r.maxPaise = r.minPaise = undefined;
  if (m.clear.includes("time")) r.maxMinutes = undefined;
  if (m.clear.includes("jain")) {
    // The Jain words go with it: no "jain" in the name words, and Jain-named dishes stop leading.
    const strip = (ws?: string[]) => (ws ? ws.filter((w) => w !== "jain") : ws);
    // Said back only when Jain was in force (a diet or the dish words): "with onion" on a plain dosa just searches.
    const hadJain = !!m.jainSaid || r.diet === "jain" || !!r.sub?.includes("jain") || !!r.quals?.includes("jain") || /\bjain\b/.test(r.phrase ?? "");
    r.sub = strip(r.sub);
    if (r.sub && !r.sub.length) r.sub = undefined;
    r.quals = strip(r.quals);
    if (r.phrase) r.phrase = r.phrase.replace(/\bjain\s*/g, "").trim() || undefined;
    jainCleared = hadJain;
    if (r.diet === "jain") r.diet = undefined;
    r.notJain = true;
  }
  if (m.diet) r.diet = m.diet;
  if (m.diet === "jain") r.notJain = undefined;
  if (m.spice) {
    r.spice = m.spice;
    r.maxSpice = m.noSpice ? 0 : undefined;
  }
  if (m.prefer) r.prefer = true;
  for (const x of m.exclude) if (!r.exclude.includes(x)) r.exclude.push(x);
}

function screen(ctx: PlanContext, st: State37, cards: OptionCard[], more: boolean): void {
  const s = ctx.tools.state;
  st.screen = cards.map((c) => c.optionId);
  st.view = "dishes";
  for (const c of cards) for (const d of c.dishes) if (!st.shownDishes.includes(d.dishId)) st.shownDishes.push(d.dishId);
  // Every dish shown in this chat: "more" never brings one back, whatever search showed it (Steve, fresh5).
  st.seenAll ??= [];
  for (const c of cards) for (const d of c.dishes) if (!st.seenAll.includes(d.dishId)) st.seenAll.push(d.dishId);
  if (st.seenAll.length > 400) st.seenAll.splice(0, st.seenAll.length - 400);
  // An offer only when one card is asked about ("Shall I get it?"). "Which one do you like?" has none: a bare yes to it
  // is asked back, never guessed onto a card.
  st.offer = cards.length === 1 ? { optionId: cards[0]!.optionId, turn: st.turn } : undefined;
  s.lastCards = more ? [...((s.lastCards ?? []) as OptionCard[]), ...cards] : cards;
  s.lastOptionIds = cards.map((c) => c.optionId);
}

/** Dishes for the request: fits, else (default floor only) the best below 4 said so, else the true closest. */
let pendingNote: string | undefined;
/** The same dish restated with "any other options?": the next dishes reply shows new ones (sahil1 s2/s3). */
let restatedMore = false;
/** Set by applyFilters when "with onion" / "not Jain" ends the Jain preference; said once on the next dishes reply. */
let jainCleared = false;
const ALL_COURSES = ["main", "combo", "rice", "bread", "side", "starter", "dessert", "drink"] as const;
/** The earliest opening time ("11:00") of a closed kitchen near the customer that has the dish asked for. */
function closedNow(ctx: PlanContext, r: Request37): string | undefined {
  const f = food(r.dish);
  const text = r.words?.join(" ") ?? (f ? f.en : undefined);
  if (!text) return undefined;
  const now = ctx.clock?.() ?? new Date();
  const ist = new Date(now.getTime() + 330 * 60_000);
  const nowMin = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
  const test = subjectTest(r);
  let best: { wait: number; at: string } | undefined;
  for (const h of ctx.tools.searchByCourse({ text, openNow: false } as never, ALL_COURSES as never, false)) {
    const k = ctx.tools.restaurant(h.restaurant.id);
    const hours = k?.openHours;
    if (!k || !hours || hours.open === hours.close) continue;
    if (!test(h.dish, k.cuisines.map((c) => c.toLowerCase()))) continue;
    const o = toMin(hours.open), c = toMin(hours.close);
    const open = o < c ? nowMin >= o && nowMin < c : nowMin >= o || nowMin < c;
    // An open kitchen has the dish: closing hours are not the reason nothing showed (a restriction is). Never "closed".
    if (open) return undefined;
    // Only a copy the customer could have counts (allergy, diet, no list): else opening time is no answer either.
    if (!hardOk(ctx, r, h.dish, k.cuisines.map((x) => x.toLowerCase()))) continue;
    const wait = (o - nowMin + 1440) % 1440;
    if (!best || wait < best.wait) best = { wait, at: hours.open };
  }
  return best?.at;
}

/** A meat asked by a veg, vegan or Jain profile: said plainly by the find path, never a silent swap. */
function vegProfileMeat(ctx: PlanContext, key: string): boolean {
  const prof = ctx.tools.customer.tasteProfile as { diet?: string; vegan?: boolean; jain?: boolean };
  return (prof.diet === "veg" || !!prof.vegan || !!prof.jain) && /^(?:chicken|mutton|lamb|fish|prawns?|egg|keema|beef|pork|meat)$/.test(key);
}

/** Words that are never a dish name (fillers, meals, taste and filter words), for the honest no-match line. */
const STOP37 = new Set("mangwa mangwao mangwana mangao manga dila dilao bhej bhejo want would like please something some have give show find order need with without from near under below rupees rated rating minutes mins spicy mild veg vegetarian chahiye mujhe dikhao kuch bhi wala wali chalega dinner lunch breakfast snack tonight today good best nice quick fast cheap cheaper cheapest just only also more other another instead actually maybe really very hello thanks thank there that this these those what which where who whose makes make serves sells place places restaurant restaurants kitchen kitchens your mine plus less than about around".split(" "));

/** A dish asked alone ("sirf paneer butter masala", "just a plain dosa") with every one shown: said, and one way
 * forward offered, never widened unasked. A yes, or "more" again, widens (the next dishes reply sees widenOk). */
function askWiden(st: State37, was: string, wider: string, hi: boolean): AgentReply {
  st.widenOk = true;
  // Nothing on screen is asked about now, so a yes answers this question, never "which one" of the old cards.
  st.aloud = [];
  st.offer = undefined;
  const text = hi ? `Bas, itne hi ${was} the, sab dikha diye. Baaki ${wider} bhi dikhaun?` : `That's every ${was.replace(/s$/, "")} near you on screen now. Shall I show other ${wider} too?`;
  st.yesRuns = { reply: text, words: hi ? "aur dikhao" : "more" };
  st.lastReply = text;
  return { text, spoken: text, suggestions: [hi ? "Haan, dikhao" : `Other ${wider}`, hi ? "Kuch aur" : "Something else"], more: { requested: SHOW, added: 0, totalNearby: st.shownDishes.length } };
}

function dishesReply(ctx: PlanContext, st: State37, o: { hi: boolean; lead?: Line; more?: boolean; correcting?: boolean; lead2?: string; n?: number }): AgentReply {
  const r = st.req;
  if (jainCleared) {
    jainCleared = false;
    const j = o.hi ? "Theek hai, ab Jain nahi" : "Okay, not Jain any more";
    pendingNote = pendingNote ? `${j}. ${pendingNote}` : j;
  }
  if (pendingNote) {
    const n = pendingNote;
    pendingNote = undefined;
    o = { ...o, lead: o.lead ? { text: `${n}. ${o.lead.text}`, spoken: `${n}. ${o.lead.spoken}` } : { text: n, spoken: n }, lead2: o.lead2 ? `${n}. ${o.lead2}` : n };
  }
  const shown = new Set(o.more ? [...st.shownDishes, ...(st.seenAll ?? [])] : []);
  if (!o.more) {
    st.shownDishes = [];
    st.widenOk = undefined;
  }
  let pool = search(ctx, r, { skip: shown });
  // "More" when the kind asked is used up ("plain dosa" after every plain dosa): said, then the same dish, any kind.
  // A dish named by its phrase on top of a broader food, asked alone ("sirf paneer butter masala"): only that dish while
  // any is left; when every one has been shown, said, then the broader food (Steve, fresh5 final).
  if (r.phrase && r.dish && r.plain) {
    const ph = pool.fits.filter((c) => phraseHit(r.phrase!, c.d.name));
    if (ph.length) pool = { ...pool, fits: ph };
    // A phrase no dish on the menu carries ("pizza koi combo", "roll daalna side") is not a dish: dropped quietly.
    else if (o.more && pool.fits.length && !search(ctx, r).fits.some((c) => phraseHit(r.phrase!, c.d.name))) r.phrase = undefined;
    else if (o.more && pool.fits.length && !st.widenOk) return askWiden(st, r.phrase, pluralOf(r.dish), o.hi);
    else if (o.more && pool.fits.length) {
      st.widenOk = undefined;
      const nm = r.phrase;
      const n = o.hi ? `Itne hi ${nm} the; ab baaki ${pluralOf(r.dish)}` : `That's all the ${nm}; here are other ${pluralOf(r.dish)}`;
      r.phrase = undefined;
      o = { ...o, lead: o.lead ? { text: `${n}. ${o.lead.text}`, spoken: `${n}. ${o.lead.spoken}` } : { text: n, spoken: n } };
    }
  }
  // Only when none of the kind is left unshown (Steve, fresh5 final): the last few of it are shown first, never
  // mixed with other kinds.
  if (o.more && r.dish && (r.sub?.length || r.phrase) && pool.fits.length === 0) {
    const wide = { ...r, sub: undefined, phrase: undefined, quals: undefined };
    const p2 = search(ctx, wide, { skip: shown });
    if (p2.fits.length > pool.fits.length && r.plain && !st.widenOk) return askWiden(st, r.sub?.length ? `${r.sub.join(" ")} ${pluralOf(r.dish)}` : r.phrase ?? pluralOf(r.dish), pluralOf(r.dish), o.hi);
    if (p2.fits.length > pool.fits.length) {
      st.widenOk = undefined;
      const was = r.sub?.length ? `${r.sub.join(" ")} ${pluralOf(r.dish)}` : pluralOf(r.dish);
      r.sub = r.phrase = r.quals = undefined;
      pool = p2;
      const n = o.hi ? `Itne hi ${was} the; ab baaki ${pluralOf(r.dish)}` : `That's all the ${was}; here are other ${pluralOf(r.dish)}`;
      o = { ...o, lead: o.lead ? { text: `${n}. ${o.lead.text}`, spoken: `${n}. ${o.lead.spoken}` } : { text: n, spoken: n } };
    }
  }
  // A kind named ("hakka noodles", "grilled sandwich", "seekh kebab") is the dish asked (Steve, fresh4): with none
  // inside the filters, the closest of that kind is said, never another kind of the dish.
  const subject = subjectOf(r);
  const words = subjectWords(r);
  // "Show me 5 more": up to that many new dishes, never more than a screen (6).
  const want = o.more && o.n ? Math.max(1, Math.min(o.n, SHOW)) : SHOW;
  let cards = cardsOf(ctx, r, pool.fits, want, { shown });
  let lead = o.lead;
  // In a hurry: how soon the fastest one comes is said first (spec example 4).
  if (r.mood === "quick" && !o.more && cards.length && !lead) {
    const mins = Math.min(...cards.map((c) => c.eta.maxMinutes));
    const n = o.hi ? `Sabse jaldi wale, lagbhag ${mins} minute mein` : `Fastest first, about ${mins} minutes away`;
    lead = { text: n, spoken: n };
  }
  // "More" that shows the last of the kind asked: said, so the next "more" is no surprise.
  if (o.more && cards.length && cards.length < want && pool.fits.length <= cards.length && r.dish && (r.sub?.length || r.phrase)) {
    const was = r.sub?.length ? `${r.sub.join(" ")} ${pluralOf(r.dish)}` : r.phrase ?? pluralOf(r.dish);
    // Never the dish name again in the lead: the cards said aloud are the only dishes named (at most two).
    void was;
    const n = o.hi ? "Bas yahi aakhri bache hain" : "These are the last ones";
    lead = lead ? { text: `${lead.text}. ${n}`, spoken: `${lead.spoken}. ${n}` } : { text: n, spoken: n };
  }
  // The dish named exactly, rated under the usual 4 (Steve, bug C): shown first, since it fits every other filter, and
  // its rating said. Only for the default floor; a floor the customer set is a filter like any other.
  const normName0 = (n: string) => n.toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  // The name said exactly: the phrase, or the words read (style words and the dish word) making up the whole name.
  // Only a specific name of three words or more ("gochujang paneer burger"); "veg burger" is a kind, not one dish.
  const saidSet = !r.phrase && (r.sub?.length ?? 0) >= 2 && r.dish ? new Set([...(r.sub ?? []), r.dish].map((w) => w.replace(/s$/, ""))) : undefined;
  const sayName = saidSet ? `\u0000${[...saidSet].sort().join(" ")}` : r.phrase;
  const normName = (n: string) => {
    const nn = normName0(n);
    if (!saidSet) return nn;
    const ws = nn.split(" ").map((w) => w.replace(/s$/, ""));
    return ws.length === saidSet.size && ws.every((w) => saidSet.has(w)) ? sayName! : nn;
  };
  const exactLow = !o.more && sayName && r.minRating === undefined && !r.anyRating ? pool.belowFloor.find((c) => normName(c.d.name) === sayName) : undefined;
  let exactNote: Line | undefined;
  // Only when no copy of the named dish fits at 4 plus (another kitchen's copy rated 4.1 leads on its own).
  if (exactLow && cards.length && !cards.some((c) => normName(c.dishes[0]?.name ?? "") === sayName) && !pool.fits.some((c) => normName(c.d.name) === sayName)) {
    const ex = cardsOf(ctx, r, [exactLow], 1, { shown, floorRelaxed: true })[0];
    if (ex) {
      cards = [ex, ...cards].slice(0, want);
      const nm = exactLow.d.name.replace(/\s*\([^)]*\)\s*$/, "");
      const t = o.hi ? `${nm} ki rating ${exactLow.d.rating} hai, 4 se kam, par aapne yahi naam liya` : `The ${nm} is rated ${exactLow.d.rating}, under our usual 4, but it's the one you named`;
      exactNote = { text: t, spoken: t };
    }
  }
  if (!cards.length && o.more) {
    st.offer = undefined;
    const drop = r.maxPaise !== undefined ? "raise the budget" : r.maxMinutes !== undefined ? "allow a little more time" : r.minRating !== undefined ? "lower the rating a little" : "try another kind of food";
    let text = o.hi ? `Bas, itne hi ${words} hain jo fit hote hain. Koi filter badlein?` : `That's every one of the ${words} that fits right now. Shall I ${drop}?`;
    // Asked again: never the same answer twice.
    if (text === st.lastReply) text = o.hi ? "Abhi bhi aur koi nahi hai. Koi aur khana dekhein, ya ek filter hatayein?" : "Still no more for that, sorry. Shall I drop a filter, or try another kind of food?";
    return { text, spoken: text, suggestions: ["Something else"], more: { requested: want, added: 0, totalNearby: st.shownDishes.length } };
  }
  let relaxed = false;
  if (!cards.length && pool.belowFloor.length && r.minRating === undefined && !r.anyRating) {
    cards = cardsOf(ctx, r, pool.belowFloor, SHOW, { shown, floorRelaxed: true });
    const first = cards[0] ? ctx.tools.dish(cards[0].dishes[0]!.dishId) : undefined;
    if (first && sayName && normName(first.name) === sayName) {
      // The dish named exactly, and nothing of it at 4 plus: its rating said, the one named first.
      const nm = first.name.replace(/\s*\([^)]*\)\s*$/, "");
      const t = o.hi ? `${nm} ki rating ${first.rating} hai, 4 se kam, par aapne yahi naam liya` : `The ${nm} is rated ${first.rating}, under our usual 4, but it's the one you named`;
      exactNote = { text: t, spoken: t };
      relaxed = true;
    } else if (cards.length) {
      const say = o.hi ? `4+ rating wale ${words} nahi mile, toh yeh sabse acche hain` : `None of the ${words} here are rated 4 plus, so these are the best rated below that`;
      lead = { text: say, spoken: say };
      relaxed = true;
    }
  }
  // Spicy asked and none of the dish is hot (round13 anchor): the hottest there is, with its heat said honestly.
  if (!cards.length && r.spice === "spicy" && !o.more) {
    const loose = search(ctx, { ...r, spice: undefined }, { skip: shown });
    const byHeat = [...loose.fits].sort((a, b) => b.d.spiceLevel - a.d.spiceLevel);
    cards = cardsOf(ctx, { ...r, spice: undefined }, byHeat, SHOW, { shown });
    const top = cards[0] ? ctx.tools.dish(cards[0].dishes[0]!.dishId)?.spiceLevel : undefined;
    if (top !== undefined) {
      const HEAT = ["no heat", "mild", "medium", "hot", "very hot"];
      const say = o.hi ? `Koi teekha ${words} nahi hai; sabse teekhe yeh hain, ${HEAT[top] ?? top}` : `None of the ${words} here are hot; the spiciest are ${HEAT[top] ?? top}`;
      lead = { text: say, spoken: say };
      relaxed = true;
    }
  }
  if (cards.length) {
    screen(ctx, st, cards, !!o.more);
    const aloud = aloudOrder(cards);
    st.aloud = aloud.slice(0, 2).map((c) => c.optionId);
    // In a hurry: the delivery time is the reason said first.
    const reasons = reasonsFor(aloud, (c) => ratingOf(ctx, c), (c) => ordersOf(ctx, c), r.mood === "quick" && r.maxMinutes === undefined ? { ...r, maxMinutes: 999 } : r, o.hi);
    let line = sayDishes(st, aloud, reasons, { lead, hi: o.hi, subject: r.dish, more: o.more });
    // "These are the last plain dosas: the …", not "…: a few more: the …".
    const lastFix = (t: string) => t.replace(/^((?:These are the last ones|Bas yahi aakhri bache hain|.*here are other [a-z ]+|.*ab baaki [a-z ]+)): (?:a few more: |here are new ones: |next up, )/, "$1: ");
    line = { ...line, text: lastFix(line.text), spoken: lastFix(line.spoken) };
    if (exactNote) {
      // The named dish leads aloud too, with its rating said first.
      const ex = cards[0]!;
      st.aloud = [ex.optionId, ...st.aloud.filter((x) => x !== ex.optionId)].slice(0, 2);
      const kn = ex.restaurant.name.replace(/\.$/, "");
      const solo = cards.length === 1;
      const price = `₹${Math.round(ex.bill.grandTotalPaise / 100)}`;
      const tail = o.hi ? `${kn} se, ${price}. ${solo ? "Mangwa doon?" : "Yeh chalega, ya baaki screen pe dekhein?"}` : `It's from ${kn}, ${price}. ${solo ? "Shall I get it?" : "Want it, or one of the others on your screen?"}`;
      // The filters set are confirmed back first ("All under ₹200:"): a named dish passes every one of them.
      const fl = filterLead(r, o.hi);
      line = { text: `${fl ? `${fl.text}. ` : ""}${exactNote.text}. ${tail}`, spoken: `${fl ? `${fl.spoken}. ` : ""}${exactNote.spoken}. ${tail.replace(/₹(\d[\d,]*)/g, "$1 rupees")}` };
      return { text: line.text, spoken: line.spoken, options: cards, pick: ex.optionId, runnerUps: cards.slice(1).map((c) => c.optionId), ...(solo ? { offer: { kind: "bill" as const, optionId: ex.optionId, question: o.hi ? "Mangwa doon?" : "Shall I get it?" } } : {}), suggestions: o.hi ? ["Order the first one", "Aur dikhao"] : ["Order the first one", "Show me more"] };
    }
    // Fewer than six real matches: said, never padded.
    // Counted from the real matches, never from the cards that could be quoted.
    if (cards.length > 1 && cards.length < SHOW && pool.fits.length < SHOW && !o.more && !relaxed) {
      const n = o.hi ? `bas ${cards.length} ${words} fit hote hain` : `only ${cards.length} ${words} fit`;
      const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
      const and = o.hi ? "aur" : "and";
      const l: Line = lead ? { text: `${lead.text}, ${and} ${n}`, spoken: `${lead.spoken}, ${and} ${n}` } : { text: cap(n), spoken: cap(n) };
      line = sayDishes(st, aloud, reasons, { lead: l, hi: o.hi, subject: r.dish });
    }
    const one = cards.length === 1;
    return {
      text: line.text,
      spoken: line.spoken,
      options: cards,
      pick: cards[0]!.optionId,
      runnerUps: cards.slice(1).map((c) => c.optionId),
      ...(one ? { offer: { kind: "bill" as const, optionId: cards[0]!.optionId, question: o.hi ? "Mangwa doon?" : "Shall I get it?" } } : {}),
      ...(o.more ? { more: { requested: want, added: cards.length, totalNearby: pool.fits.length + shown.size } } : {}),
      suggestions: o.hi ? ["Order the first one", "Aur dikhao"] : ["Order the first one", "Show me more"],
    };
  }
  // Nothing fits: the true closest of the same request (never another dish), with what it misses.
  // The true closest is one stable rule (fewest filters missed, then the smallest miss, then rank), so a correction
  // offers the same one again in new words, never a worse "next closest".
  const near = pool.near;
  const next = false;
  const list = (near.length ? near : pool.near);
  for (const c of list.slice(0, 8)) {
    const allow = c.misses as Break[];
    const got = cardsOf(ctx, r, [c], 1, { shown: new Set(), allow });
    const card = got[0];
    if (!card) continue;
    const real = breaks(ctx, r, card).filter((b): b is Miss => b === "price" || b === "rating" || b === "time");
    if (!real.length) continue;
    screen(ctx, st, [card], false);
    st.closestShown.push(c.d.id);
    const floorOnly = real.length === 1 && real[0] === "rating" && r.minRating === undefined;
    const line = sayNoMatch(st, r, subject ?? "dish", card, real, ratingOf(ctx, card), { hi: o.hi, lead: o.lead2, next, floorOnly });
    // The one way forward as a chip too: "Under ₹218" when the price is what it misses.
    const fwdChip = real.includes("price") ? [`Under ${RS(card.bill.grandTotalPaise)}`] : [];
    // A narrowed dish ("paneer biryani") over budget: the best of the dish itself inside every limit is shown beside
    // it, so the customer can stay in budget (journeys t2/t4: the ₹197 Veg Biryani Mini next to the ₹260 paneer one).
    if (r.sub?.length && real.includes("price") && !o.more) {
      const wide: Request37 = { ...r, sub: undefined, quals: undefined, phrase: undefined };
      const alt = cardsOf(ctx, wide, search(ctx, wide).fits.filter((x) => x.d.id !== c.d.id).slice(0, 8), 1, { shown: new Set() })[0];
      if (alt && breaks(ctx, r, alt).every((b) => b !== "price" && b !== "rating" && b !== "time")) {
        screen(ctx, st, [card, alt], false);
        st.aloud = [card.optionId, alt.optionId];
        const an = (alt.dishes[0]?.name ?? alt.headline).replace(/\s*\([^)]*\)\s*$/, "");
        const ak = alt.restaurant.name.replace(/\.$/, "");
        const cut = (t: string) => t.replace(/[;,.]?\s*[^;.?]*\?\s*$/, ".");
        const subW = r.sub.join(" ");
        const add = o.hi ? ` Budget mein ${an} from ${ak} hai, ${subW} ke bina, ${RS(alt.bill.grandTotalPaise)}. Kaunsa chahiye?` : ` Within budget, there's the ${an} from ${ak}, without ${subW}, at ${RS(alt.bill.grandTotalPaise)}. Which would you like?`;
        const text = `${cut(line.text)}${add}`;
        const spoken = `${cut(line.spoken)}${add.replace(/₹(\d[\d,]*)/g, "$1 rupees")}`;
        return { text, spoken, options: [card, alt], closest: card.optionId, suggestions: [`The ${an}`, "Raise the budget", ...fwdChip.slice(0, 0)] };
      }
    }
    return { text: line.text, spoken: line.spoken, options: [card], closest: card.optionId, pick: card.optionId, offer: { kind: "bill", optionId: card.optionId, question: "" }, suggestions: ["Order this", "Something else", ...fwdChip] };
  }
  // "Mild" with nothing mild of that dish: said in the same word, and the mildest one there is (never called mild).
  if (r.spice === "mild") {
    const loose: Request37 = { ...r, spice: undefined };
    const p2 = search(ctx, loose);
    const pool2 = [...p2.fits, ...p2.belowFloor, ...p2.near].sort((a, b) => a.d.spiceLevel - b.d.spiceLevel || rank(loose)(a, b));
    const card = cardsOf(ctx, loose, pool2.slice(0, 8), 1, { shown: new Set(), floorRelaxed: true, allow: ["price", "time", "rating"] as Break[] })[0];
    if (card) {
      screen(ctx, st, [card], false);
      const lvl = ctx.tools.dish(card.dishes[0]!.dishId)?.spiceLevel ?? 2;
      const rt = ctx.tools.dish(card.dishes[0]!.dishId)?.rating;
      const heat = `${lvl >= 3 ? "spicy" : "medium spicy"}${rt !== undefined && rt < 4 ? `, rated ${rt}` : ""}`;
      const nm = `the ${(card.dishes[0]?.name ?? card.headline).replace(/\s*\([^)]*\)\s*$/, "")} from ${card.restaurant.name.replace(/\.$/, "")}`;
      const lead = o.lead2 ? `${o.lead2}, but` : "";
      const text = o.hi ? `${lead ? `${lead} ` : ""}koi kam teekha ${words} nahi hai (nothing mild fits). Sabse kam teekha ${nm.replace(/^the /, "")} hai, ${heat}. Chalega?` : `${lead ? `${lead} ` : ""}${lead ? "nothing" : "Nothing"} mild fits in ${words} right now. The mildest is ${nm}, ${heat}, ${RS(card.bill.grandTotalPaise)}. Want it?`;
      return { text, spoken: text.replace(/₹(\d+)/g, "$1 rupees"), options: [card], closest: card.optionId, pick: card.optionId, offer: { kind: "bill", optionId: card.optionId, question: o.hi ? "Chalega?" : "Want it?" }, suggestions: ["Order this", "Something else"] };
    }
  }
  st.offer = undefined;
  st.screen = [];
  st.view = "dishes";
  // The dish is on the menu, its kitchens are only closed: say so, with the earliest opening time.
  const opens = closedNow(ctx, st.req);
  if (opens) {
    const cap = `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
    const text = o.hi ? `${cap} wale kitchens abhi band hain. Sabse pehle ${opens} pe khulega. Tab tak kuch aur dekhein?` : `${cap} kitchens near you are closed now. The earliest opens at ${opens}. Want something else meanwhile?`;
    return { text, spoken: text, suggestions: ["Something else"] };
  }
  const text = o.hi ? `Abhi paas mein koi ${words} nahi mil rahe. Kuch aur try karein?` : `I can't find any ${words} near you right now. Want to try something else?`;
  return { text, spoken: text, suggestions: ["Something else"] };
}

function categoriesReply(ctx: PlanContext, st: State37, o: { hi: boolean; more?: boolean; lead?: string; keep?: boolean }): AgentReply {
  const all = categories(ctx, st.req);
  // keep: a no-list on the categories view lists the kinds again without the ruled-out ones, and remembers every kind
  // already shown, so a "more" after it gives only new ones.
  if (!o.more && !o.keep) st.shownCats = [];
  const fresh = o.keep ? all : all.filter((c) => !st.shownCats.includes(c.label));
  st.view = "categories";
  st.screen = [];
  st.offer = undefined;
  // Nothing under the budget or time at all: the dish no-match line (the true closest and one way forward), not an
  // empty list of kinds.
  if (!all.length && (st.req.maxPaise !== undefined || st.req.maxMinutes !== undefined || st.req.minRating !== undefined)) return dishesReply(ctx, st, { hi: o.hi, lead2: o.lead?.replace(/[.,]\s*$/, "") });
  if (!fresh.length) {
    const text = o.hi ? "Yahi saare options hain abhi. Kisi ek ke dishes dikhaun?" : "That's every kind of food I have near you right now. Shall I pick a few dishes for you?";
    st.yesRuns = { reply: text, words: "surprise me" };
    return { text, spoken: text, suggestions: ["Surprise me"] };
  }
  const shown: Category[] = fresh.slice(0, SHOW);
  for (const c of shown) if (!st.shownCats.includes(c.label)) st.shownCats.push(c.label);
  st.catScreen = shown.map((c) => c.label);
  const line = sayCategories(st, shown, { meal: st.req.meal, hi: o.hi, lead: o.lead, more: o.more });
  return { text: line.text, spoken: line.spoken, ask: { question: line.text, options: shown.map((c) => ({ label: c.label, text: c.label })) } };
}

/** One turn of the search family. The caller has already answered safety, scope and anything about an order. */
/** Dish words an allergy rules out ("prawns" for shellfish): the word, the allergen as said, and its pattern. */
const BLOCKED: Array<{ allergen: string; said: string; re: RegExp; word: (w: string) => string }> = [
  { allergen: "shellfish", said: "shellfish", re: /\b(prawns?|shrimps?|crabs?|lobsters?|jhinga|jheenga|kekda|squid|calamari)\b/i, word: (w) => (/^(?:jhinga|jheenga)$/i.test(w) ? "prawn" : /^kekda$/i.test(w) ? "crab" : w.toLowerCase().replace(/s$/, "")) },
  { allergen: "fish", said: "fish", re: /\b(fish|machli|machhi|surmai|pomfret|bangda)\b/i, word: (w) => w.toLowerCase() },
  { allergen: "egg", said: "egg", re: /\b(eggs?|anda|omelette?)\b/i, word: (w) => w.toLowerCase().replace(/s$/, "") },
];
function blockedWord(ctx: PlanContext, said: string): { word: string; allergen: string; re: RegExp } | undefined {
  const al = new Set<string>([...ctx.tools.customer.tasteProfile.allergens, ...((ctx.tools.state as { extraAllergens?: Set<string> }).extraAllergens ?? [])]);
  for (const b of BLOCKED) {
    if (!al.has(b.allergen)) continue;
    const m = b.re.exec(said);
    if (m) return { word: b.word(m[1]!), allergen: b.said, re: b.re };
  }
  return undefined;
}

/** "The X has dairy, so I've left it out. Want a different chicken dish?": no cards; a yes searches the rest. */
export function blockedReply(ctx: PlanContext, why: string, rest: string): Turn37 {
  const st = state37(ctx.tools.state);
  const m = readMessage(rest);
  const key = m.foods.find((f) => food(f)) ?? undefined;
  const kind = key ? (m.sub?.find((w) => /^(?:chicken|mutton|lamb|fish|prawns?|egg|paneer|veg|keema)$/.test(w)) ?? food(key)!.en.toLowerCase().replace(/s$/, "")) : undefined;
  const q = kind ? `Want a different ${kind} dish?` : "What else would you like?";
  const text = `${why} ${q}`;
  st.view = "none";
  st.screen = [];
  st.offer = undefined;
  st.aloud = undefined;
  st.lastReply = text;
  if (kind) st.yesRuns = { reply: text, words: kind };
  return { reply: { text, spoken: text, options: [], suggestions: kind ? ["Yes", "Something else"] : ["Something light", "Surprise me"] }, intent: "blocked" };
}

const m0hi = (said: string) => readMessage(said).hi;
let keepKitchen = false;
const num37 = (w: string) => (/^\d+$/.test(w) ? Number(w) : ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"].indexOf(w));

export function turn37(ctx: PlanContext, said: string, o: { now: Date }): Turn37 {
  // A chain we don't list ("McDonald's"): said plainly, then the same kind of food from our kitchens.
  const chain = chainIn(said);
  if (chain) {
    const t = turn37(ctx, chain.form, o);
    const head = `We don't list ${chain.name}. Here are similar ${pluralOf(chain.form)} near you`;
    const body = t.reply.text.replace(/^[^:]*:\s*/, "");
    const text = t.reply.options?.length ? `${head}: ${body.charAt(0).toLowerCase()}${body.slice(1)}` : `We don't list ${chain.name}, and I can't find ${pluralOf(chain.form)} near you right now.`;
    const reply = { ...t.reply, text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees") };
    state37(ctx.tools.state).lastReply = text;
    return { reply, intent: "find" };
  }
  // "How many pizza places?": a count of kitchens near you with that food open now, no cards.
  const howMany = /\bhow many\s+(.+?)\s+(?:places|restaurants|kitchens|shops|outlets|joints)\b/i.exec(said);
  if (howMany) {
    const m0 = readMessage(howMany[1]!);
    const key = m0.foods[0];
    if (key) {
      const subject = subjectTest({ dish: key, exclude: [] });
      const n = kitchens(ctx).filter((k) => ctx.tools.kitchenMenu(k.id).some((d) => subject(d, k.tags) && hardOk(ctx, emptyRequest(), d, k.tags))).length;
      const text = n ? `${n} places near you have ${pluralOf(key)} you can order right now. Want to see the best ones?` : `No places near you have ${pluralOf(key)} right now. Want something else?`;
      state37(ctx.tools.state).lastReply = text;
      return { reply: { text, spoken: text, suggestions: n ? [`Show me ${pluralOf(key)}`, "Something else"] : ["Something else"] }, intent: "count" };
    }
  }
  // A dish the customer's allergy rules out ("prawns ghee roast", shellfish): said plainly, then the closest safe dish
  // of the rest of the request as one card ("Chicken Ghee Roast"), or a question when nothing is left.
  // A yes to Genie's own question that offered a search ("Want a different chicken dish?") runs that search.
  const st00 = state37(ctx.tools.state);
  if (st00.yesRuns && (st00.lastReply ?? "").includes(st00.yesRuns.reply) && isAffirm(said) && !vetoYes(said)) {
    const words = st00.yesRuns.words;
    st00.yesRuns = undefined;
    return turn37(ctx, words, o);
  }
  st00.yesRuns = undefined;
  // "The 272 burger is fine": a pick by price. One card on screen at that price is talk's to order; none or several
  // is answered here, keeping the request as it is (paneer stays), never a new search for the dish word (sahil1 s1).
  {
    const tp = said.trim().toLowerCase().replace(/[.!]+$/, "");
    const pm = /^(?:ok(?:ay)?,? |yes,? |haan,? |so,? )?(?:the |that |wo |woh )?(?:₹|rs\.? ?)?(\d{2,4})(?: rupees?| rs| ka| wala| wali| rupee wala)?(?: (?!is\b|then\b|please\b|works\b|bhi\b|tak\b|se\b|max\b|limit\b|budget\b|rupees?\b|chalega\b|de\b|dedo\b|order\b|it\b)([a-z]+))?(?: (one|wala|wali))?(?: (?:is fine|is ok|is okay|is good|works|will do|please|chalega|de do|dedo|order kar do|it is|then))?$/.exec(tp);
    const scr = ((ctx.tools.state.lastCards ?? []) as OptionCard[]).filter((c) => (ctx.tools.state.lastOptionIds ?? []).includes(c.optionId));
    if (pm && scr.length && st00.view === "dishes") {
      const n = Number(pm[1]);
      const rs = (c: OptionCard) => Math.round(c.bill.grandTotalPaise / 100);
      const at = scr.filter((c) => rs(c) === n || Math.round(c.bill.itemTotalPaise / 100) === n);
      const hiP = m0hi(said);
      const nm = (c: OptionCard) => (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "");
      const kn = (c: OptionCard) => c.restaurant.name.replace(/\.$/, "");
      if (at.length >= 2) {
        const [a, b] = at;
        const text = hiP
          ? `${RS(n * 100)} ke ${at.length} hain: ${nm(a!)} from ${kn(a!)} ya ${nm(b!)} from ${kn(b!)}. Kaunsa?`
          : `${at.length === 2 ? "Two" : "A few"} on your screen are ${RS(n * 100)}: the ${nm(a!)} from ${kn(a!)} or the ${nm(b!)} from ${kn(b!)}. Which one?`;
        st00.aloud = [a!.optionId, b!.optionId];
        st00.offer = undefined;
        st00.lastReply = text;
        return { reply: { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), highlight: a!.optionId, suggestions: [nm(a!), nm(b!)] }, intent: "which_one" };
      }
      if (!at.length && (pm[2] || pm[3]) && !/\b(?:ok(?:ay)? with|budget|under|upto|up to|tak|bhi)\b/i.test(tp)) {
        const near = [...scr].sort((x, y) => Math.abs(rs(x) - n) - Math.abs(rs(y) - n) || rs(x) - rs(y))[0]!;
        const text = hiP
          ? `Screen pe ${RS(n * 100)} ka koi nahi hai. Sabse paas ${nm(near)} from ${kn(near)}, ${RS(near.bill.grandTotalPaise)}. Yeh mangwa doon?`
          : `Nothing on your screen is ${RS(n * 100)}. The nearest is the ${nm(near)} from ${kn(near)} at ${RS(near.bill.grandTotalPaise)}. Shall I get it?`;
        // The nearest is the one card offered, so a yes opens its bill on every path (Steve, s1 rules mode).
        screen(ctx, st00, [near], false);
        st00.aloud = [near.optionId];
        st00.lastReply = text;
        return { reply: { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: [near], highlight: near.optionId, pick: near.optionId, offer: { kind: "bill", optionId: near.optionId, question: hiP ? "Yeh mangwa doon?" : "Shall I get it?" }, suggestions: ["Order this", "Something else"] }, intent: "which_one" };
      }
    }
  }
  // "Maybe later", "not now", "baad mein": let them go warmly, no last offer (spec example 20).
  if (/^\s*(?:(?:ok|okay|hmm|no|nah|acha|accha|theek hai)[,.\s]+)?(?:maybe |perhaps |probably )?(?:later|not now|not right now|some other time|another time|next time|baad mein|baad me|baadme|phir kabhi|abhi nahi|abhi rehne do)(?: (?:then|maybe|please|pls|thanks|thank you|bhai|yaar))?\s*[.!]?\s*$/i.test(said)) {
    const hiL = m0hi(said);
    const text = hiL ? "Koi baat nahi. Jab mann ho, bata dena." : "No problem at all. I'm here whenever you're ready.";
    st00.offer = undefined;
    st00.lastReply = text;
    return { reply: { text, spoken: text, suggestions: [] }, intent: "later" };
  }
  // "Price matters more" (or "rating matters more") after a no-match closest: the other limits give way, the one that
  // matters stays, and the best dish inside it is offered as one card, so a yes opens its bill (Steve, journeys e2).
  const prio = /\b(?:price|budget|cost|paisa|paise|daam|money)\b[^.?!]{0,20}\b(?:matters?|important|first|zyada|more)\b|\bkeep (?:the |my |to )?(?:the )?budget\b|\b(?:stay|stick) (?:in|within|under|to) (?:the |my )?budget\b/i.test(said)
    ? "price"
    : /\b(?:rating|quality|taste|stars?)\b[^.?!]{0,20}\b(?:matters?|important|first|zyada|more)\b/i.test(said) ? "rating" : undefined;
  if (prio && st00.req.dish && (prio === "price" ? st00.req.maxPaise !== undefined : st00.req.minRating !== undefined)) {
    const r = st00.req;
    const hiP = m0hi(said);
    if (prio === "price") {
      r.minRating = undefined;
      r.maxMinutes = undefined;
    } else {
      r.maxPaise = undefined;
      r.maxMinutes = undefined;
    }
    let all = dishesReply(ctx, st00, { hi: hiP });
    if (!all.options?.length || all.closest) {
      r.anyRating = true;
      all = dishesReply(ctx, st00, { hi: hiP });
    }
    const card = all.options?.[0];
    if (card && !all.closest) {
      screen(ctx, st00, [card], false);
      st00.aloud = [card.optionId];
      const d = ctx.tools.dish(card.dishes[0]!.dishId);
      const nm = (card.dishes[0]?.name ?? card.headline).replace(/\s*\([^)]*\)\s*$/, "");
      const kn = card.restaurant.name.replace(/\.$/, "");
      const keep = prio === "price" ? (hiP ? `Budget ${RS(r.maxPaise!)} hi rakha` : `Keeping it under ${RS(r.maxPaise!)}`) : hiP ? `Rating ${r.minRating}+ hi rakhi` : `Keeping it rated ${r.minRating} plus`;
      const rate = d?.rating !== undefined ? (hiP ? `, ${d.rating} rating` : `, rated ${d.rating}`) : "";
      const text = hiP
        ? `${keep}: ${nm} from ${kn}${rate}, ${RS(card.bill.grandTotalPaise)}. Mangwa doon?`
        : `${keep}: the ${nm} from ${kn}${rate}, at ${RS(card.bill.grandTotalPaise)}. Shall I get it?`;
      st00.lastReply = text;
      return { reply: { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: [card], pick: card.optionId, offer: { kind: "bill", optionId: card.optionId, question: hiP ? "Mangwa doon?" : "Shall I get it?" }, suggestions: ["Order this", "Something else"] }, intent: "filter" };
    }
    if (all.options?.length || all.text) {
      st00.lastReply = all.text;
      return { reply: all, intent: "filter" };
    }
  }
  // "Pehla wala order karo", "ok order it", "the first one" with kinds of food on screen: the kind at that place (the
  // first when none is said) opens, its best dishes on screen to pick from; never "didn't catch" (Steve, journeys).
  if (st00.view === "categories" && st00.catScreen?.length) {
    const mc = readMessage(said, { onScreen: st00.catScreen.length, view: "categories" });
    if (mc.intent === "select" && !mc.foods.length && !mc.cuisine) {
      const label = st00.catScreen[Math.min(Math.max(1, mc.pick ?? 1), st00.catScreen.length) - 1]!;
      const t = turn37(ctx, label, o);
      if (t.reply.options?.length) {
        const hiC = mc.hi;
        const ask = hiC ? "Kaunsa order karun?" : "Which one should I order?";
        const text = t.reply.text.replace(/\s*[^.?!]*\?\s*$/, ` ${ask}`);
        const reply = { ...t.reply, text, spoken: (t.reply.spoken ?? t.reply.text).replace(/\s*[^.?!]*\?\s*$/, ` ${ask}`) };
        state37(ctx.tools.state).lastReply = text;
        return { reply, intent: "find" };
      }
      return t;
    }
  }
  // For someone else ("send lunch to my dad"): that feature is cut. One honest line; a yes goes on to the saved address
  // with the food that was said.
  const other = /\b(?:to|for)\s+(?:my\s+)?(dad|father|papa|mom|mum|mother|mummy|maa|parents|friend|wife|husband|brother|sister|bhai|didi|boss|colleague|grandma|grandpa|nani|dadi|someone else|my office)\b/i.exec(said);
  if (other && /\b(?:send|deliver|order|get|bhej|bhejo|mangwa)\w*\b/i.test(said)) {
    const rest = said.replace(other[0], " ").replace(/\b(?:send|deliver|order|get|bhej\w*|mangwa\w*)\b/gi, " ").replace(/\s+/g, " ").trim();
    const st1 = state37(ctx.tools.state);
    const text = m0hi(said)
      ? "Abhi sirf aapke saved address pe delivery hoti hai. Wahin bhej doon?"
      : "I can only deliver to your saved address for now. Shall I go ahead with that?";
    st1.lastReply = text;
    const rm1 = readMessage(rest);
    st1.yesRuns = { reply: text, words: contentWords(rest).length || rm1.meal || rm1.foods.length || rm1.cuisine ? rest : "something to eat" };
    return { reply: { text, spoken: text, suggestions: ["Yes", "Something else"] }, intent: "someone_else" };
  }
  // A kitchen by name ("burger from Smash & Bun") or "from there" (the kitchen of the card said first): only its dishes.
  const placeRef = /\b(?:from|at)\s+(?:there|that place|that restaurant|that kitchen|the same place|same place|the same restaurant|them)\b|\b(?:wahan|wahaan|usi (?:jagah|restaurant|dukaan)) se\b/i.exec(said);
  // A kitchen whose name is only words ruled out ("noodles fried rice wala kuch nhi" is not Fried Rice Cart).
  const kin0 = placeRef ? undefined : kitchenIn(ctx, said);
  const negW = kin0 ? negatedWords(said) : undefined;
  const kin = kin0 && !kin0.span.toLowerCase().split(/\s+/).filter(Boolean).every((w) => negW!.has(w)) ? kin0 : undefined;
  if ((placeRef || kin) && !keepKitchen) {
    const stk = state37(ctx.tools.state);
    let k: { id: string; name: string } | undefined = kin ? { id: kin.id, name: kin.name } : undefined;
    if (placeRef) {
      const cards = (ctx.tools.state.lastCards ?? []) as OptionCard[];
      const id = stk.offer?.optionId ?? stk.aloud?.[0] ?? stk.screen[0];
      const card = cards.find((c) => c.optionId === id) ?? cards.find((c) => stk.screen.includes(c.optionId));
      if (card) k = { id: card.restaurant.id, name: card.restaurant.name };
      else if (stk.req.kitchen) k = stk.req.kitchen;
    }
    if (k) {
      const low = ` ${said.toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ")} `;
      let rest = placeRef ? said.replace(placeRef[0], " ") : low.replace(` ${kin!.span} `, " ");
      rest = rest.replace(/\b(?:from|at|of)\s*$/i, " ").replace(/\b(?:from|at)\s+(?=\W*$)/i, " ").replace(/\s+/g, " ").trim();
      const rm = readMessage(rest);
      const what = rm.foods.length || rm.cuisine || rm.mood || rm.diet || rm.spice || rm.maxPaise !== undefined;
      const isOrder = /\b(?:order|get|bhej\w*|mangwa\w*|place)\b/i.test(rest);
      stk.req = { exclude: stk.req.exclude, ...(stk.req.meal ? { meal: stk.req.meal } : {}), kitchen: k };
      stk.shownDishes = [];
      keepKitchen = true;
      let inner: Turn37;
      try {
        inner = turn37(ctx, what ? rest : "surprise me", o);
      } finally {
        keepKitchen = false;
      }
      stk.req.kitchen = k;
      const n = inner.reply.options?.length ?? 0;
      const said0 = rm.foods[0] ? pluralOf(rm.foods[0]).replace(/s$/, "") : "dish";
      if (!n && inner.intent !== "diet_ask" && inner.intent !== "blocked") {
        const text = `${k.name} has no ${said0} that fits you. Want to see what it does have?`;
        stk.lastReply = text;
        stk.yesRuns = { reply: text, words: `from ${k.name}` };
        return { reply: { text, spoken: text, suggestions: ["Yes", "Something else"] }, intent: "kitchen" };
      }
      const want = /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+[a-z]+/.exec(rest.toLowerCase());
      const asked = want ? num37(want[1]!) : undefined;
      if (asked && n < asked) {
        const pl = rm.foods[0] ? pluralOf(rm.foods[0]) : "dishes";
        const head = `${k.name} has only ${n} ${n === 1 ? pl.replace(/s$/, "") : pl} that ${n === 1 ? "fits" : "fit"} you.`;
        inner = { ...inner, reply: { ...inner.reply, text: `${head} ${inner.reply.text}`, spoken: `${head} ${inner.reply.spoken ?? inner.reply.text}` } };
        stk.lastReply = inner.reply.text;
      }
      void isOrder;
      return inner;
    }
  }
  // A dish the customer's allergy rules out ("prawns ghee roast", shellfish): one rule for every such ask. Say why it
  // is left out, show no swapped dish, and ask one question.
  const blocked = blockedWord(ctx, said);
  if (blocked) {
    const rest = said.replace(blocked.re, " ").replace(/\s+/g, " ").trim();
    return blockedReply(ctx, `Every ${blocked.word} dish has ${blocked.allergen}, so I've left them out.`, rest);
  }
  // An exact order of several items ("2 butter naan and dal makhani"): one card per kitchen that has them all.
  // Never from a complaint ("I said dosa, why is there idli here") or an item ruled out.
  const items0 = /\b(?:why|kyun|kyon|kyu)\b/i.test(said) ? undefined : exactItems(ctx, said);
  const negX = items0 ? negatedWords(said) : undefined;
  const items = items0 && !items0.some((i) => i.name.toLowerCase().split(/\s+/).some((w) => negX!.has(w))) ? items0 : undefined;
  if (items) {
    const stx = state37(ctx.tools.state);
    const { cards, missing } = exactCards(ctx, items);
    const what = items.map((i) => `${i.qty > 1 ? `${i.qty} ` : ""}${i.name}`).join(" and ");
    if (cards.length) {
      stx.turn++;
      stx.req = { ...emptyRequest(), exclude: stx.req.exclude };
      stx.shownDishes = [];
      screen(ctx, stx, cards, false);
      stx.aloud = cards.slice(0, 2).map((c) => c.optionId);
      const kn = (c: OptionCard) => c.restaurant.name.replace(/\.$/, "");
      const text =
        cards.length === 1
          ? `${kn(cards[0]!)} has ${what}, ${RS(cards[0]!.bill.grandTotalPaise)}. Shall I get it?`
          : `${kn(cards[0]!)} has ${what} for ${RS(cards[0]!.bill.grandTotalPaise)}, and ${kn(cards[1]!)} for ${RS(cards[1]!.bill.grandTotalPaise)}. Which one?`;
      const reply: AgentReply = { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), options: cards, pick: cards[0]!.optionId, runnerUps: cards.slice(1).map((c) => c.optionId), ...(cards.length === 1 ? { offer: { kind: "bill" as const, optionId: cards[0]!.optionId, question: "Shall I get it?" } } : {}), suggestions: ["Order the first one", "Something else"] };
      stx.lastReply = text;
      return { reply, intent: "exact" };
    }
    if (missing === undefined) {
      const text = `No single kitchen near you has all of ${what}. Want them one at a time?`;
      stx.lastReply = text;
      return { reply: { text, spoken: text, suggestions: ["Something else"] }, intent: "exact" };
    }
  }
  // Past orders and the usual, from the real order history.
  const past = pastAsk(said);
  if (past && past !== "new") {
    const rep = pastReply(ctx, past, said);
    if (rep) {
      const stp = state37(ctx.tools.state);
      stp.turn++;
      if (rep.options?.length) {
        stp.req = { ...emptyRequest(), exclude: stp.req.exclude };
        stp.shownDishes = [];
        screen(ctx, stp, rep.options, false);
        stp.aloud = [rep.options[0]!.optionId];
      }
      stp.lastReply = rep.text;
      return { reply: rep, intent: "past" };
    }
  }
  if (past === "new") {
    const stn = state37(ctx.tools.state);
    stn.turn++;
    stn.req = { exclude: stn.req.exclude, meal: stn.req.meal ?? mealAt(o.now), notTried: true };
    const lead = "Here are dishes you haven't ordered before";
    const reply = dishesReply(ctx, stn, { hi: false, lead: { text: lead, spoken: lead }, lead2: lead });
    stn.lastReply = reply.text;
    return { reply, intent: "find" };
  }
  const st = state37(ctx.tools.state);
  st.turn++;
  const m = readMessage(said, { onScreen: st.view === "dishes" ? st.screen.length : 0, view: st.view, dish: st.req.dish });
  pendingNote = undefined;
  jainCleared = false;
  // Non-veg asked by a veg, Jain or vegan profile: said plainly, and the veg ones instead (the profile is the floor).
  const prof = ctx.tools.customer.tasteProfile as { diet?: string; vegan?: boolean; jain?: boolean };
  let vegNote: string | undefined;
  if ((m.diet === "non_veg" || m.diet === "egg") && (prof.diet === "veg" || prof.vegan || prof.jain)) {
    m.diet = undefined;
    vegNote = m.hi ? "Aap veg pe set hain, toh veg wale" : "You're set to veg, so here are veg ones";
    pendingNote = vegNote;
  } else if (m.diet === "non_veg" && prof.diet === "egg") {
    // An egg-and-veg profile asking for non-veg: said plainly, and the egg dishes (the closest it allows).
    m.diet = "egg";
    vegNote = m.hi ? "Aap egg aur veg pe set hain, toh egg wale" : "You're set to egg and veg, so here are egg dishes";
    pendingNote = vegNote;
  }
  // A word that is neither English nor Hinglish ("veg", "chawal" alone) keeps the chat's language (R4-7).
  // English filter words ("masala dosa under 90", "rated 4 plus", "within 30 minutes") are English signals too (Carmack).
  const english = /\b(?:i|im|want|something|please|show|the|me|some|give|can|you|what|for|with|and|is|any|get|order|more|options|like|need|have|no|not|yes|ok|okay|under|below|within|less than|max|maximum|budget|cheaper|cheapest|rated|rating|stars?|plus|minutes?|mins|rupees|only|instead|actually|make it|than|above|over)\b/i.test(said);
  const stH = st as { hiChat?: boolean };
  const hi = m.hi || (!english && !!stH.hiChat);
  stH.hiChat = hi;
  const r = st.req;
  // "Spicy wala nahi", "the less spicy one": no hotter than one step under the card said aloud, the same dish kept. When
  // no version of the dish is that mild, the mildest there is, said plainly.
  let milderNote: Line | undefined;
  if (m.milder && st.view === "dishes" && r.dish) {
    const cards = (ctx.tools.state.lastCards ?? []) as OptionCard[];
    const leadId = st.offer?.optionId ?? st.aloud?.[0] ?? st.screen[0];
    const lead = cards.find((c) => c.optionId === leadId) ?? cards.find((c) => st.screen.includes(c.optionId));
    const base = lead ? ctx.tools.dish(lead.dishes[0]?.dishId ?? "")?.spiceLevel : undefined;
    if (base !== undefined) {
      r.spice = undefined;
      r.maxSpice = Math.max(0, base - 1);
      // The dish named exactly is the dish (R4-4): "chicken 65" milder is a milder Chicken 65, never a Chicken 65 Biryani.
      const leadName = lead ? (ctx.tools.dish(lead.dishes[0]?.dishId ?? "")?.name ?? "").toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim() : "";
      if (r.phrase && leadName === r.phrase) r.nameIs = r.phrase;
      if (!search(ctx, r).fits.length) {
        const all = search(ctx, { ...r, maxSpice: undefined }).fits.map((c) => c.d.spiceLevel);
        const low = all.length ? Math.min(...all) : undefined;
        if (low !== undefined) {
          const kind = pluralOf(r.dish);
          r.maxSpice = low;
          const named = r.nameIs ? r.nameIs.replace(/\b\w/g, (c) => c.toUpperCase()) : undefined;
          const t = hi ? `Isse kam teekha koi ${named ?? kind} nahi hai; sabse kam teekhe yeh hain, ${low} of 4.` : named ? `Every ${named} here is hotter than mild; the mildest is ${low} of 4.` : `No ${kind} here are milder than that; these are the mildest, ${low} of 4.`;
          milderNote = { text: t, spoken: t };
        } else r.maxSpice = undefined;
      }
      if (m.intent === "unclear") m.intent = "filter";
    }
  }
  // A diet the profile doesn't allow: said plainly with one question, never other dishes swapped in unasked. A yes shows
  // the ones the profile allows, with the rest of the request kept.
  if (vegNote && ["browse", "find", "filter", "refine"].includes(m.intent)) {
    const allowed: "veg" | "egg" = prof.diet === "egg" ? "egg" : "veg";
    const keep = st.req;
    st.req = { exclude: keep.exclude, ...(keep.meal ? { meal: keep.meal } : {}) };
    if (m.foods[0] && food(m.foods[0])) st.req.dish = m.foods[0];
    applyFilters(st.req, m);
    st.req.diet = "non_veg";
    st.dietAsk = { turn: st.turn, diet: allowed };
    st.view = "dishes";
    st.screen = [];
    st.offer = undefined;
    pendingNote = undefined;
    const what = `${st.req.spice === "spicy" ? (hi ? "teekhe " : "spicy ") : ""}${allowed === "egg" ? (hi ? "egg wale" : "egg dishes") : hi ? "veg wale" : "veg dishes"}`;
    const text = hi
      ? `Aap ${allowed === "egg" ? "egg aur veg" : "veg"} pe set hain, isliye non-veg nahi dikha sakti. ${what.charAt(0).toUpperCase()}${what.slice(1)} dikhaun?`
      : `You're set to ${allowed === "egg" ? "egg and veg" : "veg"}, so I can't show non-veg. Want ${what} instead?`;
    st.lastReply = text;
    return { reply: { text, spoken: text, suggestions: [hi ? "Haan" : "Yes", "Something else"] }, intent: "diet_ask" };
  }
  // A meat dish from a veg, Jain or vegan profile ("chicken biryani"): said plainly with one question, never veg
  // biryanis swapped in silently. A yes shows the veg ones of that dish.
  const strictVeg = prof.diet === "veg" || (prof as { vegan?: boolean }).vegan || (prof as { jain?: boolean }).jain;
  // The dish asked, if any: "chicken momos" is momos; "something with chicken, nice and spicy" names none.
  const dishKey = m.foods.find((k) => !!food(k) && !INGREDIENT_KEYS.has(k));
  const meatAsk = ["find", "refine", "switch", "correct", "browse", "filter"].includes(m.intent) && (m.intent !== "filter" || !!dishKey);
  const meatWord = strictVeg && meatAsk ? (m.sub?.find((w) => /^(?:chicken|mutton|lamb|fish|prawns?|egg|keema|beef|pork|meat)$/.test(w)) ?? meatAsked(said)) : undefined;
  if (meatWord) {
    const key = dishKey;
    const keep = st.req;
    // A new dish clears the filters; the same dish said again ("maine egg roll bola") keeps them.
    const same = keep.dish === key;
    st.req = { exclude: keep.exclude, ...(keep.meal ? { meal: keep.meal } : {}), ...(same ? { maxPaise: keep.maxPaise, minRating: keep.minRating, maxMinutes: keep.maxMinutes } : {}), ...(key ? { dish: key } : {}) };
    applyFilters(st.req, { ...m, diet: undefined, foods: m.foods.filter((k) => !INGREDIENT_KEYS.has(k)) });
    st.dietAsk = { turn: st.turn, diet: "veg" };
    st.vegBlock = { dish: key ?? "", meat: meatWord };
    st.view = "dishes";
    st.screen = [];
    st.offer = undefined;
    pendingNote = undefined;
    const many = key ? pluralOf(key) : hi ? "dishes" : "dishes";
    const text = hi
      ? `${vegHead(st.req, hi, m.ack || CORRECT_MARK.test(norm(said)))}veg pe set hain, isliye ${meatWord} ${many} jaisa non-veg nahi dikha sakti. Veg ${many} dikhaun?`
      : `${vegHead(st.req, hi, m.ack || CORRECT_MARK.test(norm(said)))}set to veg, so I can't show non-veg like ${meatWord} ${many}. Want veg ${many} instead?`;
    st.lastReply = text;
    return { reply: { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), suggestions: [hi ? "Haan" : "Yes", "Something else"] }, intent: "diet_ask" };
  }
  // A yes to Genie's own offer runs it: "haan", "yes please", "haan, egg wale dikhao", "ok show veg ones".
  const yesToDiet = (raw: string, diet: "veg" | "egg") =>
    !vetoYes(raw) && (isAffirm(raw) || (/^\s*(?:haan|han|ha|yes|yeah|ok|okay|sure|theek hai|chalo|ji)\b/i.test(raw) && !/\b(?:nahi|no|not|mat)\b/i.test(raw)) || new RegExp(`^\\s*(?:${diet === "egg" ? "egg|anda|ande" : "veg|vegetarian"})\\s+(?:wale|wala|wali|ones?|dishes|please|dikhao|chalega|theek hai)\\b`, "i").test(raw));
  // A yes that changes a filter or names a dish ("ok fine make it under 80") is that change, not a yes to the offer.
  const plainYes = m.maxPaise === undefined && m.minRating === undefined && m.maxMinutes === undefined && !m.foods.length;
  if (st.dietAsk && st.dietAsk.turn === st.turn - 1 && plainYes && yesToDiet(said, st.dietAsk.diet)) {
    st.req.diet = st.dietAsk.diet === "egg" ? "egg" : "veg";
    st.dietAsk = undefined;
    st.vegBlock = undefined;
    const reply = dishesReply(ctx, st, { hi, lead: filterLead(st.req, hi), lead2: filterLead(st.req, hi)?.text });
    st.lastReply = reply.text;
    return { reply, intent: "find" };
  }
  if (m.foodPrice) ctx.tools.state.budgetAllIn = false;
  else if (m.maxPaise !== undefined) ctx.tools.state.budgetAllIn = undefined;
  let reply: AgentReply;
  // "Mini meals kar do" with thalis on screen: a narrower kind of the same dish, the filters kept (a refine).
  if (m.intent === "find" && st.view === "dishes" && m.foods[0] === r.dish && m.sub?.length) m.intent = "refine";
  // "No not chicken, mutton", "the paneer one" with a dish on screen: the filling changes, the dish stays (R4-8,
  // holdout #2). A bare ingredient without "not" or "one" is still a new ask ("paneer" alone).
  if (m.intent === "find" && st.view === "dishes" && r.dish && !INGREDIENT_KEYS.has(r.dish) && m.foods.length === 1 && INGREDIENT_KEYS.has(m.foods[0]!) && !m.sub?.length && /\b(?:no|not|nahi|one|ones|wala|wali|vala|version)\b/i.test(said) && !vegProfileMeat(ctx, m.foods[0]!)) {
    const ing = (food(m.foods[0]!)?.en ?? m.foods[0]!).toLowerCase();
    m.foods = [r.dish];
    m.sub = [ing];
    m.exclude = m.exclude.filter((x) => !INGREDIENT_KEYS.has(x));
    m.intent = "refine";
    // "No not veg, chicken": the veg said in this chat is lifted (a veg profile still holds: said below).
    if (/\b(?:not|nahi) (?:the )?veg\b/i.test(said) && r.diet === "veg") r.diet = undefined;
    if (r.sub) r.sub = r.sub.filter((w) => w !== "veg");
  }
  // "Rajma chawal chahiye dinner ke liye": a meal word with a dish the food list doesn't know is that dish, by name.
  // A dish word inside a no list ("chawal aur roti nahi, breakfast me kya hai?") is never that dish.
  if (m.intent === "broad" && m.meal && !noListOf(said).length && !noListAll(said).length) {
    const restB = said.replace(/\b(?:breakfasty|morning|subah|tiffin|the|something|anything|stuff|type|style|kind|of|thing|actually|no|breakfast|lunch|dinner|supper|snack|nashta|for|ke liye|ke lie|chahiye|chaiye|want|i|some|please|pls|me|mein|mai|ko|tonight|today|aaj|raat|ka|khana)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (contentWords(restB).length) {
      const hitB = menuHit(ctx, restB);
      if (hitB) {
        st.req = { exclude: r.exclude, meal: m.meal, ...(r.diet ? { diet: r.diet } : {}), ...(r.maxPaise !== undefined ? { maxPaise: r.maxPaise } : {}), ...hitB };
        const replyB = dishesReply(ctx, st, { hi });
        st.lastReply = replyB.text;
        st.lastIntent = "find";
        return { reply: replyB, intent: "find" };
      }
    }
  }
  let intent: string = m.intent;
  if (m.intent !== "unclear") st.unclear = 0;
  switch (m.intent) {
    case "greet":
    case "start_over":
      reply = moodReply(m.intent === "start_over" ? "Sure, starting fresh." : undefined, { vegan: !!(ctx.tools.customer.tasteProfile as { vegan?: boolean }).vegan });
      break;
    case "more":
      if (st.view === "dishes" && (r.dish || r.category || r.mood || r.spice || r.diet || r.meal || r.words || r.tag)) reply = dishesReply(ctx, st, { hi, more: true, n: m.moreN });
      else {
        if (!r.meal) r.meal = mealAt(o.now);
        reply = categoriesReply(ctx, st, { hi, more: st.view === "categories" });
      }
      break;
    case "else": {
      // "Something else": other kinds of food for the meal (the dish on the table set aside, its filters kept).
      const prev = r.dish ?? r.category;
      const prevLabel = prev ? labelOf(prev) : undefined;
      st.req = { exclude: r.exclude, ...(r.meal ? { meal: r.meal } : { meal: mealAt(o.now) }), ...(r.diet ? { diet: r.diet } : {}), ...(r.spice ? { spice: r.spice } : {}), ...(r.maxPaise !== undefined ? { maxPaise: r.maxPaise } : {}), ...(r.minRating !== undefined ? { minRating: r.minRating } : {}), ...(r.maxMinutes !== undefined ? { maxMinutes: r.maxMinutes } : {}) };
      const wasCats = st.view === "categories";
      // Every kind already shown and "something else" again: Genie picks dishes, as it offered.
      if (/^(?:That's every kind of food|Yahi saare options)/.test(st.lastReply ?? "")) {
        st.req.mood = "surprise";
        reply = dishesReply(ctx, st, { hi });
        break;
      }
      if (!wasCats) st.shownCats = [];
      if (prevLabel && !st.shownCats.includes(prevLabel)) st.shownCats.push(prevLabel);
      reply = categoriesReply(ctx, st, { hi, more: true });
      break;
    }
    case "faster": {
      // "Something faster", "too slow": sooner than the first card, every other filter kept.
      const top = ((ctx.tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === st.screen[0]);
      const fastest = ((ctx.tools.state.lastCards ?? []) as OptionCard[]).filter((c) => st.screen.includes(c.optionId)).reduce((m, c) => Math.min(m, c.eta.maxMinutes), 999);
      if (!top) {
        reply = dishesReply(ctx, st, { hi });
        break;
      }
      const keep = r.maxMinutes;
      void fastest;
      const cap = Math.max(10, top.eta.maxMinutes - 1);
      r.maxMinutes = keep !== undefined ? Math.min(keep, cap) : cap;
      const p = search(ctx, r);
      if (!p.fits.length) {
        r.maxMinutes = keep;
        const text = hi ? `Isse jaldi aane wale ${subjectWords(r)} nahi hain.` : `Nothing quicker fits, so these are the fastest ${subjectWords(r)} for what you asked.`;
        reply = { text, spoken: text, suggestions: ["Order the first one", "Something else"] };
        break;
      }
      const l = filterLead(r, hi);
      reply = dishesReply(ctx, st, { hi, lead: l, lead2: l?.text });
      break;
    }
    case "cheaper": {
      // A bare "cheaper" with dishes on screen: cheaper than the first card, every other filter kept.
      const top = ((ctx.tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === st.screen[0]);
      if (st.view !== "dishes" || !top) {
        reply = dishesReply(ctx, st, { hi });
        break;
      }
      // The cap is the first card's own quoted total (said back, so it must be a real ₹ from a quote); that card and
      // the ones already shown are skipped so the next ones are cheaper picks.
      const cap = top.bill.grandTotalPaise - 1;
      const keep = r.maxPaise;
      r.maxPaise = keep !== undefined ? Math.min(keep, cap) : cap;
      const p = search(ctx, r);
      if (!p.fits.length) {
        r.maxPaise = keep;
        const text = hi ? `Isse saste ${subjectWords(r)} nahi hain jo fit hon. Yeh sabse sasta hai.` : `Nothing cheaper fits, so these are the cheapest ${subjectWords(r)} for what you asked.`;
        reply = { text, spoken: text, suggestions: ["Order the first one", "Something else"] };
        break;
      }
      const l = filterLead(r, hi);
      reply = dishesReply(ctx, st, { hi, lead: l, lead2: l?.text });
      break;
    }
    case "exclude": {
      applyFilters(r, m);
      if (r.dish && r.exclude.includes(r.dish)) r.dish = r.phrase = r.words = r.tag = r.sub = undefined;
      if (r.category && r.exclude.includes(r.category)) r.category = undefined;
      if (st.view === "dishes" && (r.dish || r.category)) reply = dishesReply(ctx, st, { hi, lead: { text: `Sure, no ${m.exclude.map(labelOf).join(", ").toLowerCase()}`, spoken: `Sure, no ${m.exclude.map(labelOf).join(", ").toLowerCase()}` } });
      else {
        if (!r.meal) r.meal = mealAt(o.now);
        const names = m.exclude.map((k) => (food(k) ? food(k)!.en : labelOf(k)));
        const lead = hi ? `Theek hai, ${names.join(", ")} nahi.` : `Sure, no ${names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0]}.`;
        reply = categoriesReply(ctx, st, { hi, lead, keep: st.view === "categories" });
      }
      break;
    }
    case "broad":
      r.meal = m.meal ?? r.meal ?? mealAt(o.now);
      r.dish = r.phrase = r.words = r.tag = r.sub = r.category = r.mood = r.setA = undefined;
      applyFilters(r, m);
      // "Kuch halka": the kinds of light food.
      if (m.mood === "light") r.mood = "light";
      if (m.mood === "surprise") {
        r.mood = "surprise";
        reply = dishesReply(ctx, st, { hi });
      } else reply = categoriesReply(ctx, st, { hi });
      break;
    case "find":
    case "refine":
    case "switch":
    case "correct": {
      if (m.intent === "switch") st.req = { exclude: [], ...(r.meal ? { meal: r.meal } : {}) };
      const q = st.req;
      const key = m.foods[0]!;
      if (q.exclude.includes(key)) q.exclude = q.exclude.filter((x) => x !== key);
      const sameDish = q.dish === key;
      q.dish = key;
      q.words = q.tag = undefined;
      // "Pay with GPay" is never a combo.
      if (m.intent !== "correct" && m.intent !== "refine") q.combo = /\bwith\b|\+|\bcombo\b|\bmeal\b|\bsaath\b/i.test(said.replace(/\b(?:and )?(?:pay|paying)\s+(?:with|by|via|through|using)\s+\w+/gi, " ")) || undefined;
      // "Just dosa, no combo", "dosa akela": the dish alone, kept through "more" while the dish stays.
      if (m.only) {
        q.plain = true;
        q.combo = undefined;
      } else if (!sameDish) q.plain = undefined;
      // The same dish said again while asking for other options or restating limits ("I already said a veg burger…
      // any other options?") keeps what narrowed it earlier (paneer): a restatement, never a reset (sahil1 s2/s3).
      const restated = sameDish && !/\bmore (?:details?|info|information|about)\b|\btell me more\b/i.test(said) && /\b(?:other|others|another|more|already|again|mentioned|told you|said)\b/i.test(said);
      restatedMore = restated && !/\bmore (?:details?|info|information|about)\b|\btell me more\b/i.test(said) && /\bmore\b|\bother (?:options|ones|dishes)\b|\bany others?\b|\banything else\b/i.test(said);
      const newSub = m.sub?.filter((w) => !/^(?:veg|vegetarian|non ?veg|nonveg|eggetarian|vegan|jain)$/.test(w));
      q.sub = restated && q.sub?.length && !newSub?.length ? q.sub : m.sub ?? (m.intent === "correct" && sameDish ? q.sub : undefined);
      // Qualifiers rank one dish ask; a new ask starts without them (set again below when words fall back).
      if (!((m.intent === "correct" || restated) && sameDish)) q.quals = undefined;
      // Every other word said with the dish ranks ("dal makhani with rice": the Dal Makhani Rice Box first).
      if (m.intent === "find" && !q.quals) {
        const dishW = new Set((food(key)?.en ?? key).toLowerCase().split(/\s+/).flatMap((w) => [w, w.replace(/s$/, ""), `${w}s`]));
        // Words ruled out ("no gravy", "soup coke kuch mat jodna", "no raita") and diet words never rank a dish up.
        const negW = negatedWords(norm(said));
        const kept = stripOnly(negationScope(norm(said)).text).text;
        const qs = contentWords(kept).filter((w) => w.length > 2 && !dishW.has(w) && !PLAIN.has(w) && !STOP37.has(w) && !/^\d+$/.test(w) && !/^(?:veg|vegetarian|vegan|jain|nonveg|eggetarian)$/.test(w) && !negW.has(w));
        if (qs.length) q.quals = [...new Set(qs)];
        // A style word said anywhere with the dish binds to it ("ek pizza mangwana hai margherita", "noodles, hakka
        // wale"): when it names dishes of this kind on the menu, it is the kind asked for. A synonym of the dish
        // itself ("kathi" for a roll) is not.
        const fk = food(key);
        if (!q.sub && q.quals && fk) {
          const base = search(ctx, q).fits.length;
          const generic = new RegExp(`^(?:${(fk.en ?? fk.key).replace(/_/g, " ")}|${fk.plural ?? "-"})s?$`);
          // A word that is half of a phrase said ("white sauce") binds only as that phrase: never "sauce" alone.
          const toks = norm(said).replace(/[^a-z ]+/g, " ").split(/\s+/);
          const inPhrase = (w: string) => {
            const i = toks.indexOf(w);
            return [toks[i - 1], toks[i + 1]].some((x) => !!x && q.quals!.includes(x));
          };
          const bind = q.quals.find((w) => !generic.test(w) && /^[a-z]{4,}$/.test(w) && !inPhrase(w) && ((n) => n > 0 && n < base)(search(ctx, { ...q, sub: [w] }).fits.length));
          if (bind) q.sub = [bind];
        }
      }
      // The phrase is what names the dish, never the "only"/"no sides" words or a no-list ("kebab roll, koi side nahi").
      q.phrase = m.intent === "correct" && sameDish ? q.phrase : dishPhrase(m.only ? stripOnly(norm(said)).text : said);
      // A dish named by its exact menu name ("neer dosa with chicken curry, no dairy"): that name ranks first when it fits.
      if (m.intent !== "correct" || !sameDish) {
        const nd = namedDish37(ctx.tools, said);
        if (nd) q.phrase = nd.name.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
      }
      // The phrase ranks a named dish first only when it says more than the dish and its kind ("butter chicken"),
      // never when it is just them ("chicken momos": the best rated of those first).
      if (q.phrase) {
        const f = food(key);
        const covered = (w: string) => (q.sub ?? m.sub ?? []).includes(w) || (!!f && (f.said.test(w) || (!!f.name && f.name.test(w))));
        if (q.phrase.split(" ").every(covered)) q.phrase = undefined;
      }
      // Words before the dish that name no dish on the menu ("arre thali", "rehne do, pizza") are not a kind of it.
      // A diet word is a filter, not a name word ("veg paneer burger": paneer burgers, veg).
      // ("veg biryani" alone keeps "veg": the menu names those dishes that way.)
      const dietWord = (w: string) => /^(?:veg|vegetarian|non ?veg|nonveg|eggetarian|vegan|jain)$/.test(w);
      if (q.sub?.length && m.diet && q.sub.some((w) => !dietWord(w))) q.sub = q.sub.filter((w) => !dietWord(w));
      if (q.sub?.length) {
        const any = (p: ReturnType<typeof search>) => p.fits.length + p.near.length + p.belowFloor.length > 0;
        if (!any(search(ctx, q))) {
          // Keep the words that name a dish of this kind on the menu; drop only the ones that don't.
          const kept = q.sub.filter((w) => any(search(ctx, { ...q, sub: [w] })));
          const before = q.sub;
          q.quals = before;
          // Some words name nothing in a dish name: the dish alone is the filter and every word said ranks (a synonym or
          // the description counts: "wheat bun burger" finds the whole-wheat bun burgers, "cheesy pizza" the cheese ones).
          if (kept.length && kept.length < q.sub.length && any(search(ctx, { ...q, sub: undefined }))) q.sub = undefined;
          else if (kept.length && kept.length < q.sub.length && any(search(ctx, { ...q, sub: kept }))) q.sub = kept;
          // Every word finds something alone but not together: the first (the ingredient or the style said first).
          else if (kept.length) q.sub = [kept[0]!];
          else if (any(search(ctx, { ...q, sub: undefined }))) q.sub = undefined;
          // Never a silent swap (Steve, safety 9): the dish as said isn't on the menu, said first; the closest of the
          // same dish follow.
          const asked = [...before, ...(food(key)?.en ? [food(key)!.en] : [])].join(" ");
          const metSomewhere = search(ctx, q).fits.some((c) => qualsMet(before, c.d));
          if (q.sub !== before && !metSomewhere) pendingNote = hi ? `${asked} paas mein nahi hai; sabse milte-julte ${pluralOf(key)} yeh hain` : `There's no ${asked} near you, so here are the closest ${pluralOf(key)}`;
        }
      }
      // A word said with the dish that no menu near you has at all ("dragon fruit smoothie", "durian"): the same honest
      // line, never a silent swap to the nearest name ("Dry Fruit").
      if (!pendingNote && m.intent === "find") {
        const dishWords = new Set((food(key)?.en ?? key).toLowerCase().split(/\s+/).flatMap((w) => [w, w.replace(/s$/, ""), `${w}s`]));
        const negU = negatedWords(norm(said));
        const unknown = stripOnly(norm(said)).text.replace(/[^a-z ]+/g, " ").split(/\s+/).filter((w) => w.length > 3 && !negU.has(w) && !dishWords.has(w) && !(q.quals ?? []).includes(w) && !STOP37.has(w) && !PLAIN.has(w) && !/^(?:doesn|don|didn|isn|wasn|won|can|couldn|wouldn|shouldn)$/.test(w) && !(q.sub ?? []).includes(w) && !ctx.tools.lookupDish(w, { openNow: false, limit: 1 }).length);
        if (unknown.length) {
          const asked = [...unknown, ...(q.sub ?? []), (food(key)?.en ?? key).toLowerCase()].join(" ");
          pendingNote = hi ? `${asked} paas mein nahi hai; sabse milte-julte ${pluralOf(key)} yeh hain` : `There's no ${asked} near you, so here are the closest ${pluralOf(key)}`;
        }
      }
      // A meat word from a veg, Jain or vegan profile: said plainly, and the veg ones of that dish instead.
      let dietNote: string | undefined;
      const prof = ctx.tools.customer.tasteProfile;
      const strict = prof.diet === "veg" || (prof as { vegan?: boolean }).vegan || (prof as { jain?: boolean }).jain;
      const meat = q.sub?.find((w) => /^(?:chicken|mutton|lamb|fish|prawns?|egg|keema|beef|pork|meat)$/.test(w));
      if (strict && meat) {
        q.sub = q.sub!.filter((w) => w !== meat);
        if (!q.sub.length) q.sub = undefined;
        dietNote = `You're set to veg, so no ${meat}. Here are veg ${pluralOf(key)} instead`;
      }
      q.category = undefined;
      q.mood = undefined;
      if (m.intent === "find" && !sameDish) q.cheapest = q.maxSpice = q.prefer = q.nameIs = undefined;
      if (m.intent === "find" && !sameDish && !keepKitchen) q.kitchen = undefined;
      applyFilters(q, m);
      st.closestShown = m.intent === "correct" ? st.closestShown : [];
      const name = (m.sub?.length ? `${m.sub.join(" ")} ${pluralOf(key)}` : pluralOf(key));
      let lead: Line | undefined;
      let lead2: string | undefined;
      if (m.intent === "correct") {
        const fl = filterLead(q, hi);
        // A dish word that is also a dish's exact name ("pav bhaji") said bare names a card with no kitchen: ack without it.
        const isName = !!name && namedDish37(ctx.tools, String(name))?.name.toLowerCase() === name.toLowerCase();
        lead2 = isName ? (hi ? "Maaf kijiye, galti meri" : "Sorry, my mistake") : hi ? `Sorry, ${name} hi` : `Sorry about that, ${name} it is`;
        lead = { text: `${lead2}${fl ? `, ${fl.text.replace(/^All /, "all ")}` : ""}`, spoken: `${lead2}${fl ? `, ${fl.spoken.replace(/^All /, "all ")}` : ""}` };
      } else if (m.intent === "switch") {
        lead2 = hi ? `Theek hai, ${name}` : `Starting fresh with ${name}`;
        lead = { text: lead2, spoken: lead2 };
      } else if (m.intent === "refine") {
        const fl = filterLead(q, hi);
        lead2 = hi ? `${name.charAt(0).toUpperCase()}${name.slice(1)}${fl ? `, abhi bhi ${fl.text.replace(/^Sab /, "")}` : ""}` : `${name.charAt(0).toUpperCase()}${name.slice(1)}${fl ? `, still ${fl.text.replace(/^All /, "")}` : ""}`;
        lead = { text: lead2, spoken: fl ? `${name.charAt(0).toUpperCase()}${name.slice(1)}, ${hi ? `abhi bhi ${fl.spoken.replace(/^Sab /, "")}` : `still ${fl.spoken.replace(/^All /, "")}`}` : lead2 };
      } else if (m.maxPaise !== undefined || m.minRating !== undefined || m.maxMinutes !== undefined || m.spice || m.diet) lead = filterLead(q, hi);
      if (dietNote && !hi) lead = { text: dietNote, spoken: dietNote };
      // The dish named is sold out: the bad news and the closest one in the same turn, offered.
      const named = namedDish37(ctx.tools, said);
      const soldOut = named && named.hits.every((d) => ctx.tools.dish(d.id)?.available === false) ? named.name : undefined;
      if (soldOut) {
        q.phrase = undefined;
        const all = dishesReply(ctx, st, { hi });
        const c = all.options?.find((x) => !named!.hits.some((d) => d.id === x.dishes[0]?.dishId));
        if (c) {
          screen(ctx, st, [c], false);
          st.aloud = [c.optionId];
          const nm = (c.dishes[0]?.name ?? c.headline).replace(/\s*\([^)]*\)\s*$/, "");
          const text = hi
            ? `Sorry, ${soldOut} abhi sold out hai. Sabse kareeb ${nm} from ${c.restaurant.name.replace(/\.$/, "")} hai. Woh mangwa doon?`
            : `Sorry, the ${soldOut} is sold out right now. The closest is the ${nm} from ${c.restaurant.name.replace(/\.$/, "")}. Shall I get that instead?`;
          reply = { text, spoken: text, options: [c], pick: c.optionId, closest: c.optionId, offer: { kind: "bill", optionId: c.optionId, question: "Shall I get that instead?" }, suggestions: ["Order this", "Something else"] };
          break;
        }
        const text = `Sorry, the ${soldOut} is sold out right now, and nothing close is open. Want something else?`;
        reply = { text, spoken: text, suggestions: ["Something else"] };
        break;
      }
      reply = dishesReply(ctx, st, { hi, lead, lead2: lead2 ?? (lead ? lead.text : undefined), correcting: m.intent === "correct", ...(restatedMore ? { more: true } : {}) });
      restatedMore = false;
      break;
    }
    case "browse": {
      if (m.cuisine) {
        r.category = m.cuisine;
        r.dish = r.phrase = r.words = r.tag = r.sub = r.mood = undefined;
      } else if (m.open) {
        r.dish = r.phrase = r.words = r.tag = r.sub = r.category = undefined;
        r.mood = m.mood;
      } else if (m.mood) r.mood = m.mood;
      if (m.mood === "light" || m.mood === "comfort" || m.mood === "quick" || m.mood === "surprise" || m.mood === "filling" || m.mood === "fibre" || m.mood === "fibre_fv" || m.mood === "rice" || m.mood === "hungry" || m.mood === "bite" || m.mood === "fresh" || m.mood === "sweet") r.mood = m.mood;
      r.setA = m.mood ? m.setA : r.setA;
      if (r.mood === "fibre" || r.mood === "fibre_fv") pendingNote = hi ? "Sab fibre wale" : r.mood === "fibre_fv" ? "All fruit or vegetable, and high in fibre" : "All high in fibre";
      if (/\bsomething sweet\b|\bdesserts?\b/.test(said.toLowerCase()) && m.mood !== "sweet") r.dish = "dessert";
      applyFilters(r, m);
      const fl = m.maxPaise !== undefined || m.minRating !== undefined || m.maxMinutes !== undefined ? filterLead(r, hi) : undefined;
      reply = dishesReply(ctx, st, { hi, lead: fl });
      break;
    }
    case "filter": {
      applyFilters(r, m);
      if (r.dish || r.category || r.mood || r.spice || r.diet || st.view === "dishes") reply = dishesReply(ctx, st, { hi, lead: filterLead(r, hi), lead2: filterLead(r, hi)?.text.replace(/^All /, "Keeping it ") });
      else {
        if (!r.meal) r.meal = mealAt(o.now);
        const fl = filterLead(r, hi);
        reply = categoriesReply(ctx, st, { hi, lead: fl ? `${fl.text}.` : undefined });
      }
      break;
    }
    case "select":
    case "unclear":
    default: {
      // "Why are these in this order?": the real ranking in one line (fit, then rating, orders this week, price, time; or
      // the cheapest first when asked), with the lead's own facts.
      if (/\b(?:why|kyun|kyon)\b.*\b(?:order|ordered|sorted|sort|ranked|ranking|first|sequence|arranged|upar)\b|\bhow (?:did|do) you (?:sort|rank|order)\b|\bwhat order\b/i.test(said) && st.view === "dishes" && st.screen.length) {
        const card = ((ctx.tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === st.screen[0]);
        const d = card ? ctx.tools.dish(card.dishes[0]!.dishId) : undefined;
        if (card && d) {
          intent = "why_order";
          const nm = d.name.replace(/\s*\([^)]*\)\s*$/, "");
          const facts: string[] = [];
          if (d.rating !== undefined) facts.push(hi ? `${d.rating} rating` : `rated ${d.rating}`);
          if ((d.ordersThisWeek ?? 0) > 0) facts.push(hi ? `is hafte ${d.ordersThisWeek} orders` : `${d.ordersThisWeek} orders this week`);
          const how = r.cheapest
            ? hi ? "Sabse sasta pehle, jaisa aapne kaha; phir jo aapke ask se sabse mel khaye, rating aur orders." : "Cheapest first, as you asked; then the closest fit, rating and orders this week."
            : hi ? "Jo aapke ask se sabse mel khaye woh pehle, phir rating, is hafte ke orders, daam aur delivery time." : "Closest fit to what you asked comes first, then rating, orders this week, price and delivery time.";
          const text = `${how} ${hi ? `${nm} sabse upar hai: ${facts.join(", ")}.` : `The ${nm} leads: ${facts.join(", ")}.`}`;
          reply = { text, spoken: text, suggestions: ["Order the first one", "Show me more"] };
          break;
        }
      }
      // "Why this?": what the menu says about the first dish said aloud, never a guess.
      if (/^\s*(?:why|kyun|kyon|why this|why that|why these|ye kyun|yeh kyun)\b[^.]*\??\s*$/i.test(said) && st.view === "dishes" && st.aloud?.length) {
        const card = ((ctx.tools.state.lastCards ?? []) as OptionCard[]).find((c) => c.optionId === st.aloud![0]);
        const d = card ? ctx.tools.dish(card.dishes[0]!.dishId) : undefined;
        if (card && d) {
          intent = "why";
          const facts: string[] = [];
          if (d.rating !== undefined) facts.push(hi ? `${d.rating} rating` : `rated ${d.rating}`);
          if ((d.ordersThisWeek ?? 0) > 0) facts.push(hi ? `is hafte ${d.ordersThisWeek} ${d.ordersThisWeek === 1 ? "order" : "orders"}` : `${d.ordersThisWeek} ${d.ordersThisWeek === 1 ? "order" : "orders"} this week`);
          facts.push(`₹${Math.round(card.bill.grandTotalPaise / 100)}`);
          const light = r.mood === "light" ? lightLine(d) : "";
          const nm = `${d.name.replace(/\s*\([^)]*\)\s*$/, "")} from ${card.restaurant.name}`;
          const text = `${hi ? `${nm}: ` : `The ${nm}: `}${facts.join(", ")}.${light ? ` ${light}` : ""}`;
          reply = { text, spoken: text, pick: card.optionId, suggestions: ["Order this", "Show me more"] };
          break;
        }
      }
      // A dish or cuisine the food list doesn't know, but the menu does ("soya chaap", "korean food"): search it by name.
      const hit = m.intent === "unclear" ? menuHit(ctx, said) : undefined;
      if (hit) {
        intent = "find";
        st.unclear = 0;
        // A cuisine keeps the mood on the table ("something light" > "Indian": light Indian dishes); a dish name doesn't.
        // The limits said earlier stay (a message changes only what it mentions).
        st.req = { exclude: r.exclude, ...(r.meal ? { meal: r.meal } : {}), ...("tag" in hit && r.mood ? { mood: r.mood } : {}), ...(r.diet ? { diet: r.diet } : {}), ...(r.spice ? { spice: r.spice } : {}), ...(r.maxPaise !== undefined ? { maxPaise: r.maxPaise } : {}), ...(r.minPaise !== undefined ? { minPaise: r.minPaise } : {}), ...(r.minRating !== undefined ? { minRating: r.minRating } : {}), ...(r.maxMinutes !== undefined ? { maxMinutes: r.maxMinutes } : {}), ...hit };
        applyFilters(st.req, m);
        // Words said that the name found doesn't carry ("dragon" in "dragon fruit smoothie"): no such dish, said first
        // (Steve, safety 9), and the closest by name follow.
        if ("words" in hit) {
          const got = new Set(hit.words);
          const dropped = contentWords(said).filter((w) => w.length >= 3 && !got.has(w) && !got.has(w.replace(/s$/, "")) && !STOP37.has(w) && !PLAIN.has(w) && !/^(?:doesn|don|didn|isn|wasn|won|can|couldn|wouldn|shouldn)$/.test(w));
          if (dropped.length) {
            const asked = said.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
            pendingNote = hi ? `${asked} paas mein nahi hai; naam se sabse milte-julte yeh hain` : `There's no ${asked} near you, so here are the closest by name`;
          }
        }
        st.closestShown = [];
        const fl = m.maxPaise !== undefined || m.minRating !== undefined || m.maxMinutes !== undefined || m.spice || m.diet ? filterLead(st.req, hi) : undefined;
        reply = dishesReply(ctx, st, { hi, lead: fl, lead2: fl?.text });
        break;
      }
      intent = soundsGarbled(said) || m.intent === "unclear" ? "unclear" : m.intent;
      st.unclear++;
      const line = sayUnclear(st, { hi, subject: st.view === "dishes" ? subjectOf(r) : undefined });
      reply = { text: line.text, spoken: line.spoken, suggestions: hi ? ["Kuch halka", "Biryani"] : ["Something light", "Surprise me"] };
    }
  }
  // The no list ("no wheat or rice") is said back on every search reply while it holds.
  const noMade = safe37(ctx.tools.state).noMade;
  if (noMade.length && (reply.options?.length || reply.ask) && !/\bno (?:wheat|rice)\b/i.test(reply.text)) {
    const w = [...noMade].sort((a, b) => (a === "wheat" ? -1 : b === "wheat" ? 1 : 0)).join(" or ");
    const fresh = noListOf(said).length > 0;
    const pre = fresh ? (hi ? `Theek hai, no ${w}.` : `No ${w}, noted.`) : hi ? `Abhi bhi no ${w}.` : `Still no ${w}.`;
    reply = { ...reply, text: `${pre} ${reply.text}`, spoken: `${pre} ${reply.spoken ?? reply.text}` };
  }
  // The heat cap said first when no version was milder than the one on screen.
  if (milderNote && reply.options?.length) {
    // The note says the heat; a filter lead calling them "milder" would contradict it.
    const drop = (t: string) => t.replace(/^(?:All|Keeping it) milder[^:]*:\s*/i, "").replace(/^(?:I'd start with|try)/, (w) => w[0]!.toUpperCase() + w.slice(1));
    reply = { ...reply, text: `${milderNote.text} ${drop(reply.text)}`, spoken: `${milderNote.spoken} ${drop(reply.spoken ?? reply.text)}` };
  }
  // Invariant (Steve, fresh2): a food the customer negated this turn is never on a card. Any such card is dropped;
  // if none is left, the kinds of food again under the no-list.
  if (m.exclude.length && reply.options?.length) {
    const hit = (c: OptionCard) => c.dishes.some((x) => {
      const d = ctx.tools.dish(x.dishId);
      return !!d && !!excludedBy(d, [], m.exclude);
    });
    const keep = reply.options.filter((c) => !hit(c));
    if (keep.length !== reply.options.length) {
      if (!r.meal) r.meal = mealAt(o.now);
      reply = keep.length ? { ...reply, options: keep, pick: keep.some((c) => c.optionId === reply.pick) ? reply.pick : keep[0]!.optionId } : categoriesReply(ctx, st, { hi });
    }
  }
  reply = outputInvariants(ctx, st, said, m, reply, { hi, now: o.now });
  // Never the same reply twice in a row: the next wording.
  if (reply.text === st.lastReply) {
    st.turn++;
    const again = turn37Words(st, reply);
    reply = again;
  }
  if (!reply.text.trim()) reply = { ...reply, text: "What would you like to eat?", spoken: "What would you like to eat?" };
  st.lastReply = reply.text;
  st.lastIntent = intent;
  if (r.dish) st.lastDish = r.dish;
  return { reply, intent };
}

/**
 * The two dishes said aloud: the first card, then the next one whose name can't be heard as another card's
 * ("Set Dosa" beside "Set Dosa with Sagu" is ambiguous by voice). The screen order never changes.
 */
function aloudOrder(cards: OptionCard[]): OptionCard[] {
  if (cards.length < 3) return cards;
  const nm = (c: OptionCard) => (c.dishes[0]?.name ?? c.headline).toLowerCase().replace(/\s*\([^)]*\)\s*$/, "");
  const clash = (c: OptionCard) => cards.some((x) => x !== c && (nm(x).includes(nm(c)) || nm(c).includes(nm(x))));
  // The second said aloud: from another kitchen, with a name no other card shares; failing that, another kitchen.
  const other = (c: OptionCard) => c.restaurant.id !== cards[0]!.restaurant.id;
  const b = cards.slice(1).find((c) => other(c) && !clash(c)) ?? cards.slice(1).find(other) ?? cards[1]!;
  return [cards[0]!, b, ...cards.slice(1).filter((c) => c !== b)];
}

/** Words of the message that name dishes on this menu, or a kitchen cuisine tag. Longest run of words first. */
function menuHit(ctx: PlanContext, said: string): { words: string[] } | { tag: string } | undefined {
  const ws = contentWords(said).filter((w) => w.length >= 3 && !/^(?:not|no|nahi|nothing|heavy|wala|wali|thing|stuff|item|items|dishes)$/.test(w));
  if (!ws.length || ws.length > 5) return undefined;
  const ks = kitchens(ctx);
  const names: string[] = [];
  for (const k of ks) for (const d of ctx.tools.kitchenMenu(k.id)) if (d.available) names.push(d.name.toLowerCase());
  const has = (run: string[]) => {
    const res = run.map((w) => new RegExp(`\\b${w}(?:s|es)?\\b`));
    return names.some((n) => res.every((re) => re.test(n)));
  };
  // A cuisine a kitchen lists ("korean food"): that kitchen's dishes, before any dish that only has the word in its name.
  const tags = new Set(ks.flatMap((k) => k.tags.flatMap((t) => [t, ...t.split(/[\s-]+/)])));
  const tag = ws.find((w) => tags.has(w));
  if (tag && ws.length <= 2) return { tag };
  for (let n = Math.min(ws.length, 4); n >= 1; n--) {
    for (let i = 0; i + n <= ws.length; i++) {
      const run = ws.slice(i, i + n).map((w) => (w.length > 4 ? w.replace(/s$/, "") : w));
      if (n === 1 && run[0]!.length < 4) continue;
      // One word of several: only the last, the head of the dish name ("ghee roast" is a roast, never a ghee sweet).
      if (n === 1 && ws.length > 1 && i !== ws.length - 1) continue;
      if (has(run)) return { words: run };
    }
  }
  return undefined;
}

/** An allergy said on its own: the request on the table, searched again without it (the allergy line says so). */
export function again37(ctx: PlanContext, allergens: string[], o: { now: Date; lead?: string }): Turn37 {
  const st = state37(ctx.tools.state);
  st.turn++;
  const lab = (a: string) => (a === "tree_nut" ? "nuts" : a === "peanut" ? "peanuts" : a.replace(/_/g, " "));
  const ws = [...new Set(allergens.map(lab))];
  const words = ws.length > 1 ? `${ws.slice(0, -1).join(", ")} or ${ws.at(-1)}` : ws[0] ?? "";
  const lead = o.lead ?? `No ${words}, noted`;
  const reply =
    st.view === "dishes"
      ? dishesReply(ctx, st, { hi: false, lead: { text: lead, spoken: lead }, lead2: lead })
      : st.view === "categories"
        ? categoriesReply(ctx, st, { hi: false, lead: `${lead}.` })
        : { text: `${lead}. What would you like to eat?`, spoken: `${lead}. What would you like to eat?`, suggestions: ["Something light", "Surprise me"] };
  void o;
  st.lastReply = reply.text;
  st.lastIntent = "allergy";
  return { reply, intent: "allergy" };
}

/** A different wording of the same reply (used only when it would repeat word for word). */
function turn37Words(st: State37, reply: AgentReply): AgentReply {
  // Never "same picks" (Steve, bug D): a neutral opener, so a new word never sounds like nothing changed.
  const leads = ["Here's what I have.", "Have a look at these.", "Here are the options."];
  const lead = leads[st.turn % leads.length]!;
  return { ...reply, text: `${lead} ${reply.text}`, spoken: `${lead} ${reply.spoken ?? reply.text}` };
}

export { emptyRequest, rank };

// ---------------------------------------------------------------------------------------------------------------
// Output invariants (Steve, fresh3): checked on every r37 reply, whatever the parser understood. A broken one rebuilds
// the reply.
// ---------------------------------------------------------------------------------------------------------------
const ACK_WORDS = /\b(?:sorry|my mistake|my bad|got it|of course|maaf|galti|haan)\b/i;
const keysIn = (s: string) => FOODS.filter((f) => f.said.test(s)).map((f) => f.key);
/** Foods and cuisines ("too much chinese this week" rules out Chinese). */
const keysInAll = (s: string) => [...keysIn(s), ...CUISINES.filter((c) => c.said.test(s)).map((c) => c.key)];
function outputInvariants(ctx: PlanContext, st: State37, said: string, m: Read37, reply0: AgentReply, o: { hi: boolean; now: Date }): AgentReply {
  let reply = reply0;
  const r = st.req;
  const hi = o.hi;
  const dishOf = (c: OptionCard) => ctx.tools.dish(c.dishes[0]?.dishId ?? "");
  // 1. Excluded words: a food word next to a negator in the raw message is ruled out for this request too.
  reply = exclusionRebuild(ctx, st, said, reply, { hi, now: o.now });
  // 2. Veg profile: a meat dish asked stays asked; no veg card until the customer says yes to the veg ones.
  if (st.vegBlock && ((r.dish ?? "") !== st.vegBlock.dish || st.req.diet === "veg")) st.vegBlock = undefined;
  if (st.vegBlock && (reply.options?.length || m.intent === "more")) {
    const many = st.vegBlock.dish ? pluralOf(st.vegBlock.dish) : "dishes";
    // The filters said are heard back (Steve: confirm active filters), then the one question. A "more" is told
    // plainly there is no more to show, in new words each time.
    const more = m.intent === "more";
    const again = more && /^(?:No more|Aur koi nahi)/.test(st.lastReply ?? "");
    const head = more ? (hi ? (again ? "Abhi bhi aur koi nahi, kyunki aap " : "Aur koi nahi dikha sakti: aap ") : again ? "Still no more, since you're " : "No more to show: you're ") : vegHead(r, hi, !!m.ack || CORRECT_MARK.test(norm(said)));
    const text = hi
      ? `${head}veg pe set hain, toh ${st.vegBlock.meat} ${many} jaisa non-veg nahi dikha sakti. Veg ${many} dikhaun?`
      : `${head}set to veg, so I can't show non-veg like ${st.vegBlock.meat} ${many}. Want veg ${many} instead?`;
    st.dietAsk = { turn: st.turn, diet: "veg" };
    st.screen = [];
    st.offer = undefined;
    reply = { text, spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"), suggestions: [hi ? "Haan" : "Yes", "Something else"] };
  }
  // 3. Never swap silently: with a dish asked, a card of another dish only beside a plain "closest" line.
  const f = food(r.dish);
  if (f && f.kinds && reply.options?.length && !/\b(?:closest|nearest|milte-julte|sabse kareeb|no [a-z ]+ fits?|isn't|aren't|nahi mil)\b/i.test(reply.text)) {
    const keep = reply.options.filter((c) => {
      const d = dishOf(c);
      // A menu set with the dish in its name ("... with Veg Fried Rice Combo") is the dish too, unless "just X" was said.
      return !d || isFood(d, f) || (!r.plain && !!f.name && f.name.test(d.name));
    });
    if (keep.length && keep.length !== reply.options.length) reply = { ...reply, options: keep, pick: keep.some((c) => c.optionId === reply.pick) ? reply.pick : keep[0]!.optionId };
  }
  // 4. The dish alone ("just X", "koi combo nahi") never ends in no cards while that dish is on the menu.
  if (r.plain && r.dish && !reply.options?.length && !st.vegBlock && !st.widenOk && (r.sub?.length || r.words?.length || r.phrase)) {
    const keepSub = { sub: r.sub, words: r.words, phrase: r.phrase };
    r.sub = r.words = r.phrase = undefined;
    const again = dishesReply(ctx, st, { hi });
    if (again.options?.length) reply = again;
    else Object.assign(r, keepSub);
  }
  // 5. A correction of a filter is acknowledged.
  if (m.ack && !ACK_WORDS.test(reply.text)) {
    const lead = hi ? "Maaf kijiye, galti meri." : "Sorry, my mistake.";
    reply = { ...reply, text: `${lead} ${reply.text}`, spoken: `${lead} ${reply.spoken ?? reply.text}` };
  }
  return reply;
}

/** One sentence before the veg question: the sorry, the filters heard back, then "you're" (Steve: short, one question). */
function vegHead(r: Request37, hi: boolean, sorry: boolean): string {
  const lead = filterLead(r, hi)?.text;
  const low1 = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  if (hi) return `${sorry ? "Maaf kijiye, " : ""}${lead ? `${sorry ? low1(lead) : lead}, noted, par aap ` : sorry ? "aap " : "Aap "}`;
  return `${sorry ? "Sorry, " : ""}${lead ? `${sorry ? low1(lead) : lead}, noted, but you're ` : sorry ? "you're " : "You're "}`;
}

/**
 * The exclusion invariant (Steve, fresh4: absolute). No card may be a food the customer ruled out in this request:
 * the request's no-list, plus any food word next to a negator in this message, whatever the parser read. A reply
 * that breaks it is rebuilt from the request (never trimmed, so the words always match the cards): without the
 * ruled-out dish if that was the dish, and the kinds of food if nothing else is left to search.
 */
export function exclusionRebuild(ctx: PlanContext, st: State37, said: string, reply: AgentReply, o: { hi: boolean; now: Date }): AgentReply {
  const r = st.req;
  // A word that would rule out the dish asked itself ("pav bhaji ... ye chaat kyun", pav bhaji being chaat on the menu)
  // is a complaint about the other cards, not the dish.
  const own = food(r.dish);
  const raw = rawExcluded(norm(said.replace(/,/g, " zcommaz ")).replace(/ zcommaz /g, " , "), keysInAll).filter((k) => !own || k === r.dish || !(food(k)?.kinds ?? []).some((x) => (own.kinds ?? []).includes(x)));
  // A kind ruled out stays out for the request; an ingredient ("no not chicken, mutton") is a swap the parser made,
  // checked on this turn's cards only.
  for (const k of raw) if (!r.exclude.includes(k) && !INGREDIENT_KEYS.has(k)) r.exclude.push(k);
  const noNow = [...new Set([...r.exclude, ...raw])];
  if (!noNow.length || !reply.options?.length) return reply;
  const broken = reply.options.some((c) => c.dishes.some((x) => {
    const d = ctx.tools.dish(x.dishId);
    return !!d && !!excludedBy(d, (ctx.tools.restaurant(c.restaurant.id)?.cuisines ?? []).map((t) => t.toLowerCase()), noNow);
  }));
  if (!broken) return reply;
  if (r.dish && noNow.includes(r.dish)) {
    r.dish = r.sub = r.phrase = r.words = r.quals = r.combo = r.plain = undefined;
  }
  if (r.category && noNow.includes(r.category)) r.category = undefined;
  if (!r.meal) r.meal = mealAt(o.now);
  const added = raw.filter((k) => !r.exclude.includes(k));
  r.exclude.push(...added);
  const shownBefore = st.shownDishes.length;
  void shownBefore;
  // Say what was ruled out, so the reply is never the same as the one before.
  const names = raw.map((k) => (food(k) ? food(k)!.en : labelOf(k)));
  const lead = !names.length ? undefined : o.hi ? `Theek hai, ${names.join(", ")} nahi.` : `Sure, no ${names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0]}.`;
  const again = r.dish || r.category || r.diet || r.spice || r.mood
    ? dishesReply(ctx, st, { hi: o.hi, ...(lead ? { lead: { text: lead.replace(/\.$/, ""), spoken: lead.replace(/\.$/, "") } } : {}) })
    : categoriesReply(ctx, st, { hi: o.hi, keep: true, ...(lead ? { lead } : {}) });
  r.exclude = r.exclude.filter((k) => !added.includes(k));
  st.lastReply = again.text;
  return again;
}

/**
 * The last check on every reply with cards (Steve, round 37 fresh5): every card passes the diet, spice, exclusions and
 * safety, and the price, time and a rating the customer set, whatever path built it. The one closest card of a
 * no-match reply may miss price, time or rating (that is what it says aloud). A card that breaks: the reply is built
 * again from the request; never padded with a card that breaks.
 */
export function cardGuard(ctx: PlanContext, st: State37, reply: AgentReply, o: { hi: boolean; now: Date }): AgentReply {
  if (!reply.options?.length || reply.confirm || reply.confirmation) return reply;
  const r = st.req;
  const HARD = new Set<Break>(["diet", "excluded", "unsafe", "gone"]);
  // The heat too, unless the line says the heat it shows ("nothing mild fits, these are medium").
  const spiceSaid = /\b(?:medium|mild|spicy|hot|heat|teekha|tikha|teekhe|spice)\b/i.test(reply.text);
  const soft = new Set<Break>(["price", "time", ...(r.minRating !== undefined ? (["rating"] as Break[]) : []), ...(spiceSaid ? [] : (["spice"] as Break[]))]);
  // Price and time: not on a reply that says what it misses (the closest, an over-budget offer), nor on a group order
  // (its budget is the whole bill, checked where it is built).
  const softOn = !reply.closest && !reply.offer && reply.options.every((c) => c.dishes.every((x) => x.qty === 1)) && !/\b(?:closest|kareeb|over|budget|instead)\b/i.test(reply.text);
  const bad = (c: OptionCard) => {
    const b = breaks(ctx, r, c);
    return b.some((x) => HARD.has(x)) || (softOn && b.some((x) => soft.has(x)));
  };
  if (!reply.options.some(bad)) return reply;
  if (!r.meal) r.meal = mealAt(o.now);
  const again = r.dish || r.category || r.diet || r.spice || r.mood || r.words || r.tag ? dishesReply(ctx, st, { hi: o.hi }) : categoriesReply(ctx, st, { hi: o.hi, keep: true });
  if (again.options?.length && again.options.some(bad)) {
    const keep = again.options.filter((c) => !bad(c));
    if (keep.length) return { ...again, options: keep };
    return categoriesReply(ctx, st, { hi: o.hi, keep: true });
  }
  st.lastReply = again.text;
  return again;
}
