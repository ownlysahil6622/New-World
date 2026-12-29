// Round 15 (decision 0011 §3, §4, §5): conversation v2. Owner: Liang.
// The small things a person says (ok, thanks, add it, no not that, why?, any of these safe?) and the
// food-world asks the engine used to miss (what is X, how do I make X, broke, bad day, from Thukpa Bar,
// what do you have). All in code, ₹0, every mode. Every card still comes from the planner and a quote;
// every order still opens the bill only (the Pay tap confirms).
import { isAffirm } from "./state.ts";
import type { AgentReply, Allergen, ChatInput, Dish, OptionCard } from "@newworld/orders/types";
import { bannedAllergens, formatEta, rupees, type GuardedTools } from "./guard.ts";
import { DEFAULT_SUGGESTIONS, collectHits, parseRequest, planCandidates, replyForRequest, type ParsedRequest, type PlanContext } from "./rules.ts";
import { ALLERGEN_WORD, SPICE_WORD, isOrderIt } from "./answer.ts";
import { getThread, hasMore, liveCard, mainDish, nameAt, onScreen, targetCard, threadChips, type Thread } from "./thread.ts";
import { normalise } from "./language/normalise.ts";
import { ALLERGEN_WORDS } from "./language/understand.ts";
import { NAME_FILLERS } from "./language/food-words.ts";
import { glossaryPair, glossaryTopics, type GlossaryEntry } from "./knowledge/glossary.ts";
import { pageIds, talk } from "./page.ts";
import { hasFoodSignal, rotate } from "./scope.ts";
import { ist, slotOf } from "./nudge.ts";

export interface TalkCtx extends PlanContext {
  now: Date;
}

/** `times`: "I want 2" on a card: N of the whole card, every line scaled, freshly quoted (index.ts). */
export type Small = { reply: AgentReply } | { input: ChatInput } | { times: { optionId: string; qty: number } } | undefined;

function clean(raw: string): string {
  return normalise(raw.slice(0, 300)).replace(/[?,.!;]/g, " ").replace(/\s+/g, " ").trim();
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function mainName(tools: GuardedTools, c: OptionCard): string {
  return mainDish(tools, c)?.name ?? c.headline;
}

/** Chips that continue the thread, or the meal slot's when there is none. */
export function foodChips(ctx: TalkCtx): string[] {
  const th = getThread(ctx.tools);
  const cards = onScreen(ctx.tools);
  if (th && cards.length) {
    const chips = threadChips(ctx, cards);
    if (chips.length >= 2) return chips.slice(0, 3);
    return [...new Set([...chips, ...(cards.length >= 2 ? ["Which is best for me?"] : []), ...(hasMore(ctx) ? ["Show 3 more"] : []), "Something lighter"])].slice(0, 3);
  }
  const slot = slotOf(ist(ctx.now).hour);
  const meal = slot === "breakfast" ? "Breakfast ideas" : slot === "lunch" ? "Lunch ideas" : slot === "snack" ? "Snack ideas" : "Dinner ideas";
  return [meal, "Something light", "The usual"];
}

// ---------------------------------------------------------------------------
// Safety about the cards on screen (runs before every other follow-up)
// ---------------------------------------------------------------------------

const SAFETY_ASK = /\b(?:safe|ok for me|okay for me|fine for me|good for my allergy|allerg\w*|nuts?|peanuts?|tree nuts?|cashews?|dairy|milk|gluten|wheat|eggs?|soy|soya|sesame|shellfish|prawns?|fish|mustard)\b/;
const SCREEN_WORDS = /\b(?:any of (?:these|them|those|this)|these|them|those|which(?: ones?| of (?:these|them|those))?|all of (?:these|them)|inme se|in mein se|isme se|koi bhi)\b/;

export function isSafetyAsk(raw: string, hasCards: boolean): boolean {
  if (!hasCards) return false;
  const t = clean(raw);
  if (!SAFETY_ASK.test(t) || !SCREEN_WORDS.test(t)) return false;
  // "the paneer one", "is the second one nut free" are about one card: dish answers read those.
  if (/\b(?:the|that|this) [a-z]+ one\b|\b(?:first|second|third|fourth|last)\b/.test(t)) return false;
  return /\?/.test(raw) || /^(?:any|which|are|is|do|does|can|kya|koi|inme|in mein|all)\b/.test(t) || /\b(?:have|has|contain|safe)\b/.test(t);
}

/** "Any of these safe?", "which have nuts?": one line per card on screen, from each dish's own allergen list (0007 wording). */
export function safetyReply(ctx: TalkCtx, raw: string): AgentReply {
  const { tools } = ctx;
  const t = ` ${clean(raw)} `;
  const cards = onScreen(tools);
  const named = new Set<Allergen>();
  for (const [re, as] of ALLERGEN_WORDS) if (re.test(t)) for (const a of as) named.add(a);
  const asked = named.size ? [...named] : [...bannedAllergens(tools.customer, tools.state)];
  const lines = cards.map((c) => {
    const dishes = c.dishes.map((d) => tools.dish(d.dishId)).filter((d): d is Dish => !!d);
    const listed = [...new Set(dishes.flatMap((d) => d.allergens))];
    let says: string;
    if (asked.length) {
      const has = asked.filter((a) => listed.includes(a));
      const not = asked.filter((a) => !listed.includes(a));
      const bits = [...(has.length ? [`lists ${words(has)}`] : []), ...(not.length ? [`has no ${words(not)} listed`] : [])];
      says = bits.join(", ");
    } else says = listed.length ? `lists ${words(listed)}` : "has no allergens listed";
    return `${mainName(tools, c)} (${c.restaurant.name}) ${says}`;
  });
  const lead = asked.length && !named.size ? `From each kitchen's own list, for your ${words(asked)} allergy: ` : "From each kitchen's own list: ";
  return { text: `${lead}${lines.join("; ")}.`, suggestions: [...(cards.length >= 2 ? ["Which is best for me?"] : []), ...(hasMore(ctx) ? ["Show 3 more"] : []), "Something light"].slice(0, 3) };
}

function words(as: Allergen[]): string {
  const w = as.map((a) => ALLERGEN_WORD[a]);
  return w.length <= 1 ? (w[0] ?? "") : `${w.slice(0, -1).join(", ")} or ${w[w.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Small intents that need a thread (§3)
// ---------------------------------------------------------------------------

const YES = /^(?:yes|yeah|yep|yup|ok|okay|sure|haan|han|ha|ji|haan ji|go ahead|do it|please do|yes please|sounds good|chalo|theek hai|thik hai)$/;
const THANKS = /^(?:(?:ok(?:ay)?|perfect|great|cool|nice|awesome|super|lovely|wonderful|brilliant)\s+)?(?:thanks|thank you|thank u|thanku|thx|ty|tysm|shukriya|dhanyavad|dhanyawad)(?: (?:so much|a lot|bro|yaar|ji|bhai|man|buddy))*$/;
const ACK = /^(?:ok+(?:ay)?|okie|k|kk|cool|nice|great|perfect|awesome|super|got it|alright|all right|fine|sounds good|sounds great|good|hmm+|achha|accha|acha|theek hai|thik hai|theek|thik|badhiya|mast|done|noted|right|wow)(?: (?:then|bro|yaar|ji|bhai|man))?$/;
const ADD_IT = /^(?:(?:ok(?:ay)?|yes|yeah|haan|perfect|great|cool|sure|fine) )*(?:add it|add this|add that|add that one|add this one|get it|get this|get that|get me that|get me this|i ll take it|ill take it|i will take it|i ll have it|book it|i want it|i want this|i want that|i want that one|i want this one|send it|bhej do|mangwa do|le lo|ye le lo|yahi le lo|order it|order this|order that)(?: please| pls| then)?$/;
const QTY = /^(?:(?:ok(?:ay)?|yes|yeah|haan|perfect|great|cool|sure|fine) )*(?:(?:i want|i ll take|ill take|i will take|give me|get me|add|send|order|make it|make that|i ll have|i need)\s+(\d{1,2})(?: (?:pieces?|pcs|plates?|portions?|servings?|nos))?(?: of (?:those|these|them|it|that|this|that one|this one))?|(\d{1,2}) of (?:those|these|them|it|that|this|that one|this one)|(\d{1,2}) (?:de do|dedo|de dijiye|chahiye|mangao|mangwa do|bhej do|kar do|kardo|karo|kar dijiye|please))(?: please| pls)?$/;
const REJECT = /^(?:no+ )?(?:not (?:that|this)(?: one)?|nah+|nope|no+ (?:not )?(?:that|this)(?: one)?|i don t (?:like|want) (?:that|this|it)(?: one)?|i dont (?:like|want) (?:that|this|it)(?: one)?|don t like (?:that|this|it)|dont like (?:that|this|it)|not this one|not that one|nahi ye nahi|ye nahi|yeh nahi|ye wala nahi|nahi yaar|naa|something else for that one)$/;
const NO_ALONE = /^(?:no+|nahi|nahin|na)$/;
const WHY = /^(?:why|why else|what else|any other reason|why that|why this|why this one|why that one|why is it (?:the )?(?:best|first|top)(?: one)?|why it|but why|how come|why so|why you picked it|why did you pick (?:it|this|that)|kyun|kyu|kyon|kyun ye|ye kyun)$/;

/** "ok", "theek hai", "haan ji" before the real ask ("ok the second one", "theek hai, 2 de do"). */
const ACK_PREFIX = /^(?:(?:actually|umm+|um|uh|hmm+|so|wait|arre|oh|ok(?:ay)?|okie|yes|yeah|yep|haan|han|ji|sure|cool|great|perfect|fine|alright|nice|theek hai|thik hai|theek|thik|accha|acha|achha|chalo|then)\s+)+/;
/** "add the first one", "I'll take the third", "go with the second": a pick, not an edit. */
const PICK_VERB = /^(?:(?:i ll|ill|i will|i d|id|let me|lemme) (?:take|have|get|go with)|give me|get me|add|order|book|send|i want|i d like|go with|let s go with|lets go with|i choose|i pick|pick|choose|mujhe|de do)\s+/;

/** Number words the normaliser leaves alone. */
function qtyOf(m: RegExpExecArray): number | undefined {
  const n = Number(m[1] ?? m[2] ?? m[3]);
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : undefined;
}

/**
 * ok / thanks / add it / I want 2 / no not that / why? Returns a reply, or the tap the words stand for
 * (so the tap's own code runs: choose_option, order_dish, dismiss), or undefined.
 */
export function smallIntent(ctx: TalkCtx, raw: string): Small {
  const { tools } = ctx;
  const st = tools.state;
  const t = clean(raw).replace(/^(?:hey|so|and|um+|uh+|acha|accha)\s+/, "");
  if (!t) return undefined;
  // "order it" right after a dish answer: the answer's own path (round 11/13) opens that bill.
  if (st.lastAsked && isOrderIt(raw)) return undefined;
  const th = getThread(tools);
  const cards = onScreen(tools);
  // A pending offer reads its own yes (round 4 budget offer, round 13 thread offers).
  if ((st.pending || th?.offers?.length) && (YES.test(t) || isAffirm(raw))) return undefined;
  if (st.pending && NO_ALONE.test(t)) {
    st.pending = undefined;
    return { reply: { text: "OK, I'll leave it.", suggestions: foodChips(ctx) } };
  }
  if (th?.offers?.length && NO_ALONE.test(t)) {
    th.offers = undefined;
    return { reply: { text: cards.length ? "OK, staying with these." : "OK, no change.", suggestions: foodChips(ctx) } };
  }
  // Thanks and ok (and a "yes" with nothing offered): a short ack and the next step. Never "Still on X".
  if (THANKS.test(t) || ACK.test(t) || YES.test(t)) {
    const v = talk(st);
    const thanks = THANKS.test(t);
    const lines = thanks ? ["Anytime.", "Glad that helps."] : ["Sounds good.", "Great."];
    const lead = rotate(lines, v.lastText, v.turns ?? 0);
    const focus = th?.focus;
    const lc = st.lastClose;
    const fcard = focus?.optionId ? liveCard(tools, focus.optionId) : undefined;
    if (fcard) return { reply: { text: `${lead} Tap Order this when you're ready.`, actions: [{ label: "Order this", input: { type: "choose_option", optionId: fcard.optionId } }], suggestions: ["Show others"] } };
    const dishId = focus?.dishId ?? lc?.dishId ?? st.lastAsked?.dishId;
    if (dishId && tools.dish(dishId)) return { reply: { text: `${lead} Tap Order this when you're ready.`, actions: [{ label: "Order this", input: { type: "order_dish", dishId, ...(lc?.dishId === dishId ? { qty: lc.qty } : {}) } }], suggestions: ["Show others"] } };
    if (cards.length) return { reply: { text: `${lead} Tap one when you're ready.`, suggestions: foodChips(ctx) } };
    return { reply: { text: thanks ? `${lead} Tell me when you're hungry.` : `${lead} What are you in the mood for?`, suggestions: foodChips(ctx) } };
  }
  // Round 15 review: "ok the second one", "add the first one": a pick on the page on screen (never an edit
  // that looks for a dish called "the first one").
  if (cards.length) {
    const body = t.replace(ACK_PREFIX, "").replace(PICK_VERB, "").replace(/\s+(?:please|pls|then|wala|wali)$/, "");
    // A bare number after a verb is a quantity ("I want 2"), never "the 2nd card".
    if (body !== t && !/^\d{1,2}$/.test(body)) {
      const p = parseRequest(body, tools.customer.tasteProfile.spiceLevel);
      const id = p.kind === "pick" ? pageIds(st)[(p.pick ?? 1) - 1] : undefined;
      if (id && liveCard(tools, id)) return { input: { type: "choose_option", optionId: id } };
    }
  }
  // "ok add it", "I want 2", "2 of those": the focus, else the highlighted card, else the hero.
  const qm = QTY.exec(t.replace(ACK_PREFIX, ""));
  if (ADD_IT.test(t.replace(ACK_PREFIX, "")) || qm) {
    const qty = qm ? qtyOf(qm) : undefined;
    const fid = th?.focus?.dishId ?? st.lastClose?.dishId;
    const card = targetCard(tools);
    if (!card && !fid) return undefined;
    if (qty) {
      // "I want 2" on a card is 2 of the whole card (every line, sides included), never 2 of its main dish
      // alone. A dish in focus that is not that card (a dish answer) is N of that dish.
      if (card && (!th?.focus || th.focus.optionId === card.optionId)) return qty === 1 ? { input: { type: "choose_option", optionId: card.optionId } } : { times: { optionId: card.optionId, qty } };
      if (fid && tools.dish(fid)) return { input: { type: "order_dish", dishId: fid, qty } };
    }
    if (card) return { input: { type: "choose_option", optionId: card.optionId } };
    if (fid) return { input: { type: "order_dish", dishId: fid } };
  }
  // "no not that", "nah", "nahi ye nahi": the hero's Not this (0007 §2). "no" alone with nothing offered too.
  if ((REJECT.test(t) || NO_ALONE.test(t)) && cards.length) {
    const card = targetCard(tools);
    if (card) return { input: { type: "dismiss", optionId: card.optionId } };
  }
  if (WHY.test(t)) {
    const card = targetCard(tools);
    if (card) return { reply: whyReply(ctx, card) };
    const d = th?.focus ? tools.dish(th.focus.dishId) : undefined;
    if (d) return { reply: { text: `${d.name} at ${tools.restaurantName(d.restaurantId)} is ${SPICE_WORD[d.spiceLevel]} and serves ${d.serves}. That's all I've got on it.`, actions: [{ label: "Order this", input: { type: "order_dish", dishId: d.id } }] } };
  }
  return undefined;
}

/** Reasons from the card's own data, in friend words, best first. */
function reasonsFor(tools: GuardedTools, card: OptionCard): string[] {
  const d = mainDish(tools, card);
  const out: string[] = [];
  const profile = tools.customer.tasteProfile;
  const r = card.match?.reason;
  if (r && !/%|\bover\b|\bnot\b|hotter|milder than|spicier than/i.test(r)) out.push(`${cap(r.replace(/\.$/, ""))}.`);
  if (d) {
    if (d.spiceLevel === profile.spiceLevel) out.push(`It's ${SPICE_WORD[d.spiceLevel]}, like you usually order.`);
    else out.push(`It's ${SPICE_WORD[d.spiceLevel]} (${d.spiceLevel} of 4).`);
    const like = profile.likes.find((l) => `${d.name} ${d.tags.join(" ")}`.toLowerCase().includes(l.toLowerCase()));
    if (like) out.push(`You like ${like.toLowerCase()}.`);
  }
  const s = card.social;
  if (s?.rating !== undefined && s.ratingCount) out.push(`${s.ratingCount.toLocaleString("en-IN")} people rate it ${s.rating}.`);
  out.push(`It's here in ${formatEta(card)}.`);
  out.push(`It's ${rupees(card.bill.grandTotalPaise)} all in.`);
  if (d?.serves) out.push(`One portion serves ${d.serves}.`);
  return [...new Set(out)];
}

/** "why?": the reasons in words; asked again, the next ones; then "That's all I've got on it". Never repeats a sentence. */
export function whyReply(ctx: TalkCtx, card: OptionCard): AgentReply {
  const { tools } = ctx;
  const v = talk(tools.state);
  const all = reasonsFor(tools, card);
  const given = v.why?.optionId === card.optionId ? v.why.given : 0;
  const next = all.slice(given, given + 2);
  v.why = { optionId: card.optionId, given: given + next.length };
  const actions = [{ label: "Order this", input: { type: "choose_option" as const, optionId: card.optionId } }];
  if (!next.length) return { text: "That's all I've got on it.", highlight: card.optionId, actions, suggestions: ["Show others", "Something else"] };
  const lead = given ? "Also: " : `The ${nameAt(tools, card)}: `;
  return { text: `${lead}${next.map((s, i) => (i === 0 ? s.charAt(0).toLowerCase() + s.slice(1) : s)).join(" ")}`, highlight: card.optionId, actions, suggestions: ["Why else?", "Show others"] };
}

// ---------------------------------------------------------------------------
// Food-world asks the engine missed (after the gate)
// ---------------------------------------------------------------------------

const HOURS = /\b(?:what time (?:do|does|are|will) (?:you|they|kitchens?|restaurants?|places?)(?: \w+)? (?:open|close|shut)|when (?:do|does|are|will) (?:you|they|kitchens?|restaurants?)(?: \w+)? (?:open|close|shut)|are you open|you open now|open right now|opening hours|still open|till when (?:are you|do you)|kab tak (?:khula|open)|kab khulta)\b/;
const OVERVIEW = /^(?:so )?(?:what do you have|what have you got|what s on the menu|whats on the menu|show me the menu|the menu|menu|what are my options|what options do i have|what can i (?:get|order|eat)|what s available|whats available|what is available|what all do you have|kya hai menu mein|menu mein kya hai|kya kya hai|kya milega|kya kya milega)(?: (?:here|today|tonight|now|near me))?$/;
const BROKE = /\b(?:broke|tight budget|low budget|on a budget|small budget|kam budget|budget (?:is )?tight|paise nahi|paisa nahi|short on (?:cash|money)|not much money|no money|kam paise|cheap eats)\b/;
const MOOD = /\b(?:bad day|rough day|long day|tough day|terrible day|awful day|hard day|so tired|really tired|very tired|i m tired|im tired|exhausted|stressed(?: out)?|stressful|feeling low|feeling down|feeling sad|feeling blue|i m sad|im sad|i am sad|upset|heartbroken|not feeling (?:well|good|great)|feeling sick|unwell|bura din|thak gaya|thak gayi|udaas|mood off|mood kharab)\b/;
const WITH_SIDE = /^(?:(?:something|anything|some|kuch|show me|give me|i want|i d like|maybe)\s+)?(?:(?:with|and|plus|also|along with|saath mein|ke saath)\s+)?(?:a |some )?(rice|roti|rotis|naan|bread|paratha|chapati|chawal)(?: (?:dish|dishes|items?|based|wala|wali|please|pls|too|instead))*$/;

/** The thread's ask, or a blank order. */
function baseRequest(tools: GuardedTools): ParsedRequest {
  const th = getThread(tools);
  return th ? { ...th.request } : { kind: "order", keywords: [], allergens: [] };
}

/** Questions about the service itself ("what time do you open", "what do you have?"): food world, before the gate. */
export function serviceIntent(ctx: TalkCtx, raw: string): AgentReply | undefined {
  const t = clean(raw);
  if (HOURS.test(t)) return hoursReply(ctx);
  if (OVERVIEW.test(t)) return overviewReply(ctx);
  return undefined;
}

export function foodIntent(ctx: TalkCtx, raw: string): AgentReply | undefined {
  const { tools } = ctx;
  const t = clean(raw);
  const svc = serviceIntent(ctx, raw);
  if (svc) return svc;
  const g = glossaryReply(ctx, raw);
  if (g) return g;
  if (BROKE.test(t)) return brokeReply(ctx, raw);
  if (MOOD.test(t) && !/\btired of\b/.test(t)) return moodReply(ctx, raw);
  const side = WITH_SIDE.exec(t);
  const th = getThread(tools);
  if (side && !th?.focus && !tools.state.lastClose) {
    // "with rice" and no card in focus: rice dishes (a refinement), never an add-on to an unrelated card.
    const word = /^(?:rice|chawal)$/.test(side[1]!) ? "rice" : side[1]!.replace(/s$/, "") === "chapati" ? "roti" : side[1]!.replace(/s$/, "");
    const base = baseRequest(tools);
    const req: ParsedRequest = { ...base, kind: "order", keywords: [word], dishForms: undefined, kindAsk: undefined, named: undefined, exact: undefined, cheaper: false, different: false, onlyRestaurantIds: undefined, cuisines: undefined };
    // "show me dal" then "with roti": dal with roti first; only the side when nothing has both.
    if (th?.food && base.keywords.length && !base.keywords.includes(word)) {
      const both = replyForRequest(ctx, { ...req, keywords: [...base.keywords, word] });
      if (both.options?.length) return both;
    }
    return replyForRequest(ctx, req);
  }
  const from = fromRestaurant(ctx, raw);
  if (from) return from;
  return undefined;
}

function openKitchens(tools: GuardedTools): Array<{ id: string; name: string; cuisines: string[] }> {
  // Round 17: every open kitchen in range with something the customer may eat, not only those on the
  // first search pages (a kitchen asked for by name was missed once the catalogue passed 4,000 dishes).
  const near = tools.kitchensNearby();
  if (near) return near.map((k) => ({ id: k.id, name: k.name, cuisines: k.cuisines }));
  const by = new Map<string, { id: string; name: string; cuisines: string[] }>();
  for (const h of collectHits(tools, { kind: "order", keywords: [], allergens: [] })) by.set(h.restaurant.id, { id: h.restaurant.id, name: h.restaurant.name, cuisines: h.restaurant.cuisines });
  return [...by.values()];
}

function hoursReply(ctx: TalkCtx): AgentReply {
  const n = openKitchens(ctx.tools).length;
  return {
    text: n ? `${n} kitchens near you are open right now with food you can eat. Tell me what you feel like.` : "Nothing near you is open right now. Try again a little later.",
    suggestions: foodChips(ctx),
  };
}

/** "What do you have?": kitchens open now, top 4 cuisines by count, one line, no cards. */
function overviewReply(ctx: TalkCtx): AgentReply {
  const ks = openKitchens(ctx.tools);
  const count = new Map<string, number>();
  for (const k of ks) for (const c of new Set(k.cuisines.map((x) => x.toLowerCase()))) if (!/^(?:healthy|vegan|cafe|desserts?|beverages?|bakery|sweets|asian)$/.test(c)) count.set(c, (count.get(c) ?? 0) + 1);
  const top = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4);
  if (!top.length) return { text: "Nothing near you is open right now.", suggestions: ["The usual", "Something light"] };
  const say = top.map(([c, n], i) => `${titleCase(c)}${i === 0 ? ` (${n} kitchens)` : ` (${n})`}`);
  return {
    text: `${ks.length} kitchens are open near you. Most are ${say.slice(0, -1).join(", ")} and ${say[say.length - 1]}.`,
    suggestions: top.slice(0, 3).map(([c]) => titleCase(c)),
  };
}

function titleCase(s: string): string {
  return s.replace(/\b[a-z]/g, (x) => x.toUpperCase());
}

/** Steve's call 2: the cheapest third of what fits, capped at ₹250 all in, and the reply says the number. */
function brokeReply(ctx: TalkCtx, raw: string): AgentReply {
  const { tools } = ctx;
  const stripped = clean(raw).replace(BROKE, " ").replace(/\b(?:really|very|so|and|i m|im|i am|hungry|but|kinda|bit|a)\b/g, " ").trim();
  const said = stripped ? parseRequest(stripped, tools.customer.tasteProfile.spiceLevel) : undefined;
  const base: ParsedRequest = said && said.kind === "order" && (said.keywords.length || said.meal || said.spice || said.light) ? { ...said } : { ...baseRequest(tools), kind: "order" };
  const plan = planCandidates(ctx, { ...base, budgetPaise: undefined });
  const ests = plan.candidates.map((c) => c.estPaise).filter((x) => x > 0).sort((a, b) => a - b);
  let cap = 25000;
  if (ests.length) cap = Math.min(25000, Math.ceil(ests[Math.max(0, Math.ceil(ests.length / 3) - 1)]! / 1000) * 1000);
  const req: ParsedRequest = { ...base, kind: "order", budgetPaise: cap, cheapest: false, cheaper: false };
  const reply = replyForRequest(ctx, req);
  if (!reply.options?.length) return reply;
  // Steve's call 2: say the number. The cap is ours, not a price, so the number said is the dearest card's
  // quoted total (K9: every ₹ in text comes from a quote or from the customer).
  const top = Math.max(...reply.options.map((o) => o.bill.grandTotalPaise));
  const body = reply.text.replace(new RegExp(`,? under ${rupees(cap).replace(/[₹,]/g, (c) => (c === "₹" ? "₹" : ","))}`), "");
  return { ...reply, text: `Keeping it light on the wallet: everything here is ${rupees(top)} or less all in. ${body}` };
}

/** "I had a bad day": one kind line, then comfort food (or the food they named). */
function moodReply(ctx: TalkCtx, raw: string): AgentReply {
  const { tools } = ctx;
  const rest = clean(raw).replace(MOOD, " ").replace(/\b(?:i|had|have|a|it s|its|been|was|so|really|very|feeling|today|and|but|im|i m|am|my)\b/g, " ").replace(/\s+/g, " ").trim();
  const asked = rest && hasFoodSignal(rest) ? parseRequest(rest, tools.customer.tasteProfile.spiceLevel) : undefined;
  const req: ParsedRequest = asked && asked.kind === "order" && (asked.keywords.length || asked.meal) ? asked : parseRequest("comfort food", tools.customer.tasteProfile.spiceLevel);
  const reply = replyForRequest(ctx, { ...req, kind: "order" });
  if (!reply.options?.length) return { ...reply, text: `Sorry it's been rough. ${reply.text}` };
  const names = [...new Set(reply.options.map((o) => mainName(tools, o)))].slice(0, 2);
  const like = names.length === 2 ? `${names[0]} or ${names[1]}` : names[0]!;
  return { ...reply, text: asked && req === asked ? `Sorry it's been rough. ${reply.text}` : `Sorry it's been rough. Something warm, like ${like}?${reply.filtered ? ` ${reply.filtered}` : ""}` };
}

/** "from Thukpa Bar", "Thukpa Bar wala": the thread's food at that kitchen; if it has none, say so and offer its menu. */
function fromRestaurant(ctx: TalkCtx, raw: string): AgentReply | undefined {
  const { tools } = ctx;
  // "Smash and Bun" said aloud is "Smash & Bun" on the menu: "and" never decides a kitchen's name.
  const noAnd = (x: string) => x.replace(/ (?:and|n) /g, " ");
  const t = noAnd(` ${clean(raw)} `);
  if (!/\b(?:from|at|wala|wali|waala|se|ka|ki|ke)\b/.test(t)) return undefined;
  const ks = openKitchens(tools);
  let hit: { id: string; name: string } | undefined;
  let best = 0;
  for (const k of ks) {
    const nt = noAnd(` ${clean(k.name)} `).split(" ").filter(Boolean);
    const full = ` ${nt.join(" ")} `;
    if (t.includes(full) && nt.join(" ").length > best) {
      hit = k;
      best = nt.join(" ").length;
      continue;
    }
  }
  if (!hit) {
    // One distinctive word of a kitchen's name, said with "from": "from thukpa".
    const m = /\b(?:from|at) ([a-z]+(?: [a-z]+)?)\s*$/.exec(t.trim());
    if (m) {
      const ws = m[1]!.split(" ").filter((w) => w.length >= 4 && !NAME_FILLERS.has(w));
      const cand = ks.filter((k) => ws.length && ws.every((w) => noAnd(` ${clean(k.name)} `).split(" ").includes(w)));
      if (cand.length === 1) hit = cand[0];
    }
  }
  if (!hit) return undefined;
  const th = getThread(tools);
  // Round 17: the food said in the same breath wins ("burgers from Mumbai Vada Pav Co."): the kitchen's
  // name is taken out first, so its own words ("vada pav") are never read as the dish.
  const name = noAnd(` ${clean(hit.name)} `).trim();
  const rest = ` ${t} `.replace(` ${name} `, " ").replace(/\b(?:from|at|wala|wali|waala|se|ka|ki|ke)\b/g, " ").replace(/\s+/g, " ").trim();
  const own = rest && hasFoodSignal(rest) ? parseRequest(rest, tools.customer.tasteProfile.spiceLevel, ctx.lang) : undefined;
  const saidFood = own && own.kind === "order" && (own.keywords.length || own.dishForms?.length || own.named?.length) ? own : undefined;
  const whole = /^(?:show |see )?(?:the )?(?:menu|everything|anything|all|all dishes|dishes|food|what it has)$/.test(rest);
  const base: ParsedRequest = saidFood ?? (th && !whole ? { ...th.request } : { kind: "order", keywords: [], allergens: [] });
  const req: ParsedRequest = { ...base, kind: "order", onlyRestaurantIds: [hit.id], cheaper: false, different: false };
  const plan = planCandidates(ctx, req);
  if (plan.candidates.length) return replyForRequest(ctx, req);
  const asked = saidFood ?? (th?.food ? th.request : undefined);
  const what = saidFood ? (saidFood.dishForms?.[0] ?? saidFood.named?.[0] ?? saidFood.keywords[0]!) : th?.food ? th.noun : "dishes";
  const open: ParsedRequest = { kind: "order", keywords: [], allergens: [], onlyRestaurantIds: [hit.id] };
  if (!planCandidates(ctx, open).candidates.length) return { text: `${hit.name} has nothing right now that fits you.`, suggestions: foodChips(ctx) };
  if (th || asked) {
    if (th) th.offers = [{ label: clean(`show ${hit.name}`), kind: "switch", request: open }, { label: "keep these", kind: "keep" }];
    // Nothing from another kitchen, and nothing else from this one, without a yes.
    return { text: `${hit.name} has no ${what} that fits you. Want to see what it does have?`, suggestions: th ? [`Show ${hit.name}`, "Keep these"] : [`Menu from ${hit.name}`, "Something else"] };
  }
  return replyForRequest(ctx, open);
}

// ---------------------------------------------------------------------------
// Glossary answers (§4)
// ---------------------------------------------------------------------------

const WHAT_IS = /^(?:so |and |ok )?(?:what is|what s|whats|what are|what is a|what s a|whats a|what exactly is|tell me about|tell me what|explain|define|meaning of|what does|what do you mean by|what kind of (?:dish|food|thing) is|what type of (?:dish|food) is)\s+(?:a |an |the )?(.+?)(?:\s+(?:mean|means|is|exactly|dish|made of|like))?$/;
const WHAT_IS_HI = /^(?:ye |yeh )?(.+?)\s+(?:kya hai|kya hota hai|kya hoti hai|kya hote hain|kya cheez hai|is what)$/;
const DIFF = /\b(?:difference between|diff between|differ(?:ence)?|vs|versus|compared to|or)\b/;
const HOW_MAKE = /^(?:how (?:do|can|should|would) (?:i|you|we|one) (?:make|cook|prepare)|how to (?:make|cook|prepare)|how is|how are|recipe (?:for|of)|give me (?:a|the) recipe (?:for|of)|what s the recipe for|whats the recipe for|recipe)\s+(?:a |an |the )?(.+?)(?:\s+(?:made|cooked|prepared|at home|from scratch|myself))*$|^(.+?)\s+(?:kaise banate hain|kaise banta hai|kaise banaye|kaise banayein|recipe)$/;
const HEALTH = /\b(?:healthy|healthier|unhealthy|good for (?:me|health|you)|bad for (?:me|health|you)|nutritious|protein|fattening|fat|carbs|fibre|fiber|diet friendly|weight loss|lose weight)\b/;
const CALORIES = /\b(?:calorie|calories|kcal|cals)\b/;
const CONDITION = /\b(?:diabet\w*|sugar patient|blood pressure|bp|cholesterol|pregnan\w*|kidney|heart|thyroid|pcos|pcod|gout|ibs|acidity|ulcer|liver|cancer|medical|medicine|doctor said)\b/;

const LEAD_OUT = /^(?:the |a |an |some |this |that )/;

/** The glossary entry the words are wholly about (whole remainder is one topic), or undefined. */
function topicOf(phrase: string): { entry: GlossaryEntry; said: string } | undefined {
  const p = phrase.replace(LEAD_OUT, "").replace(/\b(?:dish|food|exactly|actually|really)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!p) return undefined;
  const hits = glossaryTopics(p);
  if (hits.length !== 1) return undefined;
  const h = hits[0]!;
  const rest = p.split(" ").filter((_, i) => i < h.start || i >= h.end).filter((w) => !/^(?:at|home|in|it|is|made|of|from|with|s)$/.test(w));
  return rest.length ? undefined : { entry: h.entry, said: h.said };
}

/** Real options for a glossary topic: the cards, then "N kitchens near you make it." */
function optionsFor(ctx: TalkCtx, said: string): AgentReply | undefined {
  const r = optionsForAny(ctx, said);
  // Round 29: a "closest … Want it?" card is not the dish asked about: the answer says it isn't on menus instead.
  if (r?.options?.length && r.closest) {
    const gone = new Set(r.options.map((o) => o.optionId));
    for (const id of gone) ctx.tools.state.options.delete(id);
    ctx.tools.state.lastOptionIds = ctx.tools.state.lastOptionIds.filter((id) => !gone.has(id));
    return undefined;
  }
  return r;
}

function optionsForAny(ctx: TalkCtx, said: string): AgentReply | undefined {
  const { tools } = ctx;
  const req = parseRequest(said, tools.customer.tasteProfile.spiceLevel);
  if (req.kind !== "order" || (!req.keywords.length && !req.named && !req.exact)) {
    const kw = said.split(" ").filter((w) => w.length >= 3);
    if (!kw.length) return undefined;
    const reply = replyForRequest(ctx, { kind: "order", keywords: [said], allergens: [] });
    return reply.options?.length ? reply : undefined;
  }
  const reply = replyForRequest(ctx, { ...req, people: undefined });
  return reply.options?.length ? reply : undefined;
}

function kitchensLine(cards: OptionCard[], kind: GlossaryEntry["kind"]): string {
  const n = new Set(cards.map((c) => c.restaurant.id)).size;
  const num = ["", "One kitchen", "Two kitchens", "Three kitchens", "Four kitchens", "Five kitchens", "Six kitchens", "Seven kitchens"][n] ?? `${n} kitchens`;
  if (kind === "ingredient") return `${num} near you ${n === 1 ? "uses" : "use"} it in these.`;
  if (kind === "cuisine" || kind === "technique") return `${num} near you ${n === 1 ? "has" : "have"} these.`;
  return `${num} near you ${n === 1 ? "makes" : "make"} it.`;
}

function firstSentences(s: string, n: number): string {
  const parts = (s.match(/[^.!?]+[.!?]+/g) ?? [s]).map((x) => x.trim());
  return parts.slice(0, n).join(" ").trim();
}

/** A note when a typical version usually has one of the customer's allergens; the cards are checked from data. */
function allergyNote(tools: GuardedTools, e: GlossaryEntry, cards: OptionCard[]): string {
  const banned = bannedAllergens(tools.customer, tools.state);
  const usual = (e.allergensUsually ?? []).filter((a) => banned.has(a));
  if (!usual.length) return "";
  return cards.length ? ` It's often made with ${words(usual)}, so I've only shown ones with no ${words(usual)} listed.` : ` It's often made with ${words(usual)}.`;
}

export function glossaryReply(ctx: TalkCtx, raw: string): AgentReply | undefined {
  const { tools } = ctx;
  const t = clean(raw);
  const v = talk(tools.state);
  // Health conditions: never advice.
  if (CONDITION.test(t) && (HEALTH.test(t) || /\b(?:can i|should i|is it ok|okay for|good for|safe for|eat)\b/.test(t))) {
    return { text: "I can't advise on health conditions, a doctor can. I can show lighter picks.", suggestions: ["Something light", "High-protein", "Less oily"] };
  }
  // Calories: we don't have counts. The portion from data, and the lighter chips.
  if (CALORIES.test(t)) {
    const card = targetCard(tools);
    const d = card ? mainDish(tools, card) : getThread(tools)?.focus ? tools.dish(getThread(tools)!.focus!.dishId) : undefined;
    const topic = glossaryTopics(t)[0]?.entry;
    const fact = topic?.health ? ` ${firstSentences(topic.health, 1)}` : "";
    const portion = d ? ` The ${d.name} serves ${d.serves}.` : "";
    return { text: `We don't have calorie counts yet.${portion || fact}`, suggestions: ["Something light", "High-protein", ...(card ? ["Which is lightest?"] : [])].slice(0, 3) };
  }
  // Difference between X and Y.
  if (DIFF.test(t) && /\b(?:difference|diff|differ|vs|versus|compared|better)\b/.test(t)) {
    const hits = glossaryTopics(t);
    if (hits.length >= 2) {
      const [a, b] = [hits[0]!.entry, hits[1]!.entry];
      if (a.key !== b.key) {
        const p = glossaryPair(a.key, b.key);
        const text = p ? p.diff : `${cap(a.key)}: ${firstSentences(a.what, 1)} ${cap(b.key)}: ${firstSentences(b.what, 1)}`;
        v.topic = a.key;
        return { text, suggestions: [cap(hits[0]!.said), cap(hits[1]!.said), "Something else"] };
      }
    }
  }
  // How do I make X.
  const hm = HOW_MAKE.exec(t);
  if (hm) {
    const top = topicOf(hm[1] ?? hm[2] ?? "");
    if (top) {
      v.topic = top.entry.key;
      const opts = optionsFor(ctx, top.said);
      const how = top.entry.make ? firstSentences(top.entry.make, 3) : "I don't have a recipe for that one.";
      if (opts) return { ...opts, text: `${how} Want it made for you?` };
      return { text: `${how} I can't see it on menus near you right now.`, suggestions: foodChips(ctx) };
    }
  }
  // Is X healthy / how much protein in X.
  if (HEALTH.test(t) && /^(?:is|are|how|does|do|kya|what|which)\b|\?|\bhai\b/.test(clean(raw).replace(/\?/g, " ? ").trim() + (raw.includes("?") ? " ?" : ""))) {
    const hits = glossaryTopics(t);
    const e = hits[0]?.entry;
    if (e && hits.length === 1) {
      v.topic = e.key;
      const fact = e.health ? firstSentences(e.health, 2) : `I don't have health facts for ${e.key}.`;
      return { text: fact, suggestions: ["Something light", "High-protein", cap(hits[0]!.said)] };
    }
  }
  // What is X.
  const wm = WHAT_IS.exec(t) ?? WHAT_IS_HI.exec(t);
  if (wm) {
    const phrase = wm[1]!;
    if (/^(?:in|on|inside|with)\b/.test(phrase) || /\b(?:it|this|that|these|those|one|best|good|cheap\w*|spic\w*|the price|price|time)\b/.test(phrase)) return undefined;
    const top = topicOf(phrase);
    if (top) {
      v.topic = top.entry.key;
      const opts = optionsFor(ctx, top.said);
      const what = firstSentences(top.entry.what, 2);
      if (opts?.options?.length) {
        const focusCard = opts.options[0]!;
        return { ...opts, text: `${what}${allergyNote(tools, top.entry, opts.options)} ${kitchensLine(opts.options, top.entry.kind)}`, highlight: focusCard.optionId };
      }
      return { text: `${what}${allergyNote(tools, top.entry, [])} I can't see it on menus near you right now.`, suggestions: foodChips(ctx) };
    }
    // Not in the glossary and not a dish on our menus: say so, never invent.
    if (hasFoodSignal(phrase) && !tools.lookupDish(phrase, { openNow: false, limit: 3 }).some((h) => h.match === "exact")) {
      const kw = phrase.split(" ").filter((w) => w.length >= 4);
      const req = parseRequest(phrase, tools.customer.tasteProfile.spiceLevel);
      // "sabse sasta kya hai" is a request, not a name we don't know: the engine reads it.
      if (req.kind !== "order" || req.cheapest || req.budgetPaise || req.spice || req.meal || req.light || req.heavy || req.anything || req.fastest || req.diet || req.people) return undefined;
      if (req.keywords.length) {
        const r = replyForRequest(ctx, req);
        if (r.options?.length) return { ...r, text: `I don't know that one well. The closest on menus near you: ${nameAt(tools, r.options[0]!)}.` };
      }
      if (kw.length) return { text: "I don't know that one well, so I won't guess. Tell me what you feel like and I'll find it.", suggestions: foodChips(ctx) };
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Tone (§5)
// ---------------------------------------------------------------------------

const OPENERS = [
  (n: number, ask: string) => `Here are ${n} that fit${ask}.`,
  (n: number, ask: string) => `Found ${n} good ones near you${ask}.`,
  (n: number, ask: string, now: Date) => `${n} for ${slotWord(now)}${ask}. My pick is the first.`,
];
function slotWord(now: Date): string {
  const s = slotOf(ist(now).hour);
  return s === "breakfast" ? "breakfast" : s === "lunch" ? "lunch" : s === "snack" ? "a snack" : "tonight";
}

/** One reason in friend words for the hero, from card data only. */
export function friendReason(tools: GuardedTools, card: OptionCard, list: OptionCard[] = [card]): string | undefined {
  const d = mainDish(tools, card);
  const bits: string[] = [];
  // A spice word in the list line reads as true of every card, so it is said only when it is.
  const levels = new Set(list.flatMap((c) => c.dishes.map((x) => tools.dish(x.dishId)).filter((x) => x && !["bread", "drink", "side", "dessert"].includes(x.course)).map((x) => x!.spiceLevel)));
  const sameSpice = !!d && levels.size === 1 && levels.has(d.spiceLevel);
  if (d && sameSpice) {
    if (d.spiceLevel === tools.customer.tasteProfile.spiceLevel) bits.push(`${SPICE_WORD[d.spiceLevel]}, like you usually order`);
    else if (d.spiceLevel <= 1) bits.push(SPICE_WORD[d.spiceLevel]);
  }
  const s = card.social;
  if (!bits.length && s?.ratingCount && s.ratingCount >= 300) bits.push(`${s.ratingCount.toLocaleString("en-IN")} people rate it`);
  if (card.eta.maxMinutes <= 35) bits.push(`here in ${card.eta.maxMinutes} min`);
  return bits.length ? bits.slice(0, 2).join(" and ") : undefined;
}

const RANKED = /^(\d+) fit((?: [^.;:]*?)?)(, (?:fastest|cheapest) first)?\. (?:Best for you|First): (.+?), (₹[\d,]+) all in; every fee is included\. Tap one to order\.(?: |$)/;
const ONLY_ONE = /^Only one thing fits((?: [^:]*?)?): every fee is included in the total\. Tap one to order\.(?: |$)/;
const EXACT = /^Here's exactly what you asked for: every fee is included in the total\. Tap one to order\.(?: |$)/;
const LEFT_OUT = / ?Left out anything with [^.]*\./;

/**
 * §5 boilerplate once and list openers that rotate. The first list of a conversation keeps the fee line,
 * "Tap one to order" and the left-out line; later lists drop them unless they changed. Counts stay true.
 */
export function toneList(tools: GuardedTools, reply: AgentReply, now: Date): AgentReply {
  const cards = reply.options ?? [];
  if (!cards.length || reply.replaces || reply.more) return reply;
  const v = talk(tools.state);
  v.lists = (v.lists ?? 0) + 1;
  let text = reply.text;
  const left = LEFT_OUT.exec(text)?.[0]?.trim();
  if (!v.feeSaid) {
    // First list: keep the full line, add one friend reason for the hero.
    const m = RANKED.exec(text);
    if (m) {
      const why = friendReason(tools, cards[0]!, cards);
      if (why) text = text.replace(`: ${m[4]}, ${m[5]} all in;`, `: ${m[4]}, ${m[5]} all in, ${why};`);
      v.lastOpener = "fit";
    }
    if (/every fee is included/i.test(text)) v.feeSaid = true;
    if (left) v.leftOut = left;
    return { ...reply, text };
  }
  const m = RANKED.exec(text);
  if (m) {
    const n = Number(m[1]);
    const ask = (m[2] ?? "").trim() ? ` ${(m[2] ?? "").trim()}` : "";
    const sorted = m[3] ?? "";
    const turn = v.turns ?? v.lists;
    let pick = OPENERS[turn % OPENERS.length]!;
    let opener = pick(n, `${ask ? `,${ask}` : ""}${sorted}`, now);
    if (opener.slice(0, 8) === (v.lastOpener ?? "").slice(0, 8)) {
      pick = OPENERS[(turn + 1) % OPENERS.length]!;
      opener = pick(n, `${ask ? `,${ask}` : ""}${sorted}`, now);
    }
    v.lastOpener = opener;
    const why = friendReason(tools, cards[0]!, cards);
    const hero = `${m[4]} is ${m[5]} all in${why ? `, ${why}` : ""}.`;
    text = `${opener} ${hero} ${text.slice(m[0].length)}`.trim();
  } else if (ONLY_ONE.test(text)) {
    text = text.replace(ONLY_ONE, (_x, ask: string) => `Only one thing fits${ask}. `).trim();
  } else if (EXACT.test(text)) {
    text = text.replace(EXACT, "Here's exactly what you asked for. ").trim();
  } else {
    text = text.replace(/;? ?every fee is included(?: in the total)?\.?/i, ".").replace(/ ?Tap one to order\./, "").replace(/\.\./g, ".");
  }
  // The left-out line: only when it changed.
  if (left && left === v.leftOut) text = text.replace(LEFT_OUT, "").trim();
  else if (left) v.leftOut = left;
  return { ...reply, text: text.replace(/\s+/g, " ").trim() };
}

export type { Thread };
