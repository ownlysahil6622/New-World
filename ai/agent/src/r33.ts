// Round 33 (Sahil's brief after a lost customer, decision 0030). Owner: Steve. In code, ₹0, every mode.
// Called from pre32 (before routing): words about the dishes already shown never start a new search.
//   - "Order / get / I'll take" + a dish shown in this chat: that dish, straight to the confirm sentence (index.ts
//     turns `order` into the bill-less confirm, decision 0028). Shown means on screen or earlier in the chat.
//   - "that one", "get one", "the two": the dish on screen, or one question about the dishes shown.
//   - "Which do you suggest (and why)?", "between the two?": one of the dishes shown, with one or two reasons from real
//     data (price, rating, what they asked for, the spice they asked for), then "Shall I get that one?".
//   - The answer to "The X for ₹A, or the Y for ₹B?" orders the one named.
// Also: a yes at the confirm step said with repeats or background words ("Yes. Yes. Yes, place it.") is one yes.
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import type { ConversationState } from "./guard.ts";
import { adv } from "./advisor.ts";
import { ratingOf } from "./ask.ts";
import { clean20, words20 } from "./ask20.ts";
export { clean20 };
import { spokenOf } from "./common23.ts";
import { mainOf } from "./convo.ts";
import { talk } from "./page.ts";
import { r20 } from "./r20.ts";
import { pickCard31, s31, type Pre31 } from "./r31talk.ts";
import type { ParsedRequest, PlanContext } from "./rules.ts";
import { isAffirm, s24 } from "./state.ts";
import { checkCard } from "./wishgate.ts";
import type { Wishes } from "./wishes.ts";

interface S33 {
  /** This turn's line is a new open ask ("I'd like something for lunch, can you recommend something?"). */
  fresh?: boolean;
  /** The dishes shown in this chat (whole cards: dish, kitchen, price), newest last, capped. */
  recent?: OptionCard[];
  /** "The X for ₹A, or the Y for ₹B?" asked on this turn, about these cards. */
  which?: { ids: string[]; turn: number };
  /** Part 2: exactly the cards the app showed on the last reply with cards. */
  screen?: { ids: string[]; turn: number };
  /** Part 3: the last screen with two or more cards (positions after a one-pick answer count there). */
  prevScreen?: { ids: string[]; turn: number };
}
/** The cards on screen (the last reply's cards), live ones only. */
export function screenCards(state: ConversationState): OptionCard[] {
  const ids = s33(state).screen?.ids ?? state.lastOptionIds ?? [];
  const cards = [...((state.lastCards ?? []) as OptionCard[]), ...(s33(state).recent ?? [])];
  return ids.map((id) => cards.find((c) => c.optionId === id)).filter((c): c is OptionCard => !!c && state.options.has(c.optionId));
}
export function s33(state: ConversationState): S33 {
  const s = state as ConversationState & { s33?: S33 };
  s.s33 ??= {};
  return s.s33;
}

const turnOf = (state: ConversationState) => s24(state).turn ?? 0;
const hiOf = (state: ConversationState) => s31(state).lang === "hi";
const rs = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
const shortName = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, "");
const sing = (w: string) => w.replace(/(?:es|s)$/, "");
/** Spelling the way people type it: "makhni" is "makhani", "manchurian" "manchuria". */
const norm = (w: string) => sing(w.toLowerCase()).replace(/kh?ani$/, "khn").replace(/khni$/, "khn").replace(/ee/g, "i").replace(/aa/g, "a");
const nameWords = (n: string) => shortName(n).toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !/^(?:with|and|the|of|in|a|an)$/.test(w)).map(norm);

function live(state: ConversationState, c: OptionCard): boolean {
  return state.options.has(c.optionId);
}
/** The cards on screen now (in their order). */
function screen(state: ConversationState): OptionCard[] {
  // The screen record's cards, found among the cards kept (a revived card may only be in the recent list).
  const cards = [...((state.lastCards ?? []) as OptionCard[]), ...(s33(state).recent ?? [])];
  return (s33(state).screen?.ids ?? state.lastOptionIds ?? []).map((id) => cards.find((c) => c.optionId === id)).filter((c): c is OptionCard => !!c && live(state, c));
}
const keyOf = (c: OptionCard) => `${c.restaurant.id}|${c.dishes.map((d) => `${d.dishId}x${d.qty}`).join("+")}`;
/** Every dish shown in this chat, newest first (the screen first): live cards, then the remembered ones. */
function shown(state: ConversationState): OptionCard[] {
  const now = screen(state);
  const seen = new Set(now.map(keyOf));
  const out = [...now];
  const older = [...[...((state.lastCards ?? []) as OptionCard[])].filter((c) => live(state, c)), ...(s33(state).recent ?? [])].reverse();
  for (const c of older) if (!seen.has(keyOf(c))) {
    seen.add(keyOf(c));
    out.push(c);
  }
  return out;
}

/** Remembers the cards shown this turn (post32 calls it). */
export function noteShown33(state: ConversationState, cards: OptionCard[]): void {
  const s = s33(state);
  const keep = (s.recent ?? []).filter((c) => !cards.some((x) => keyOf(x) === keyOf(c)));
  s.recent = [...keep, ...cards].slice(-12);
}

/** A remembered card that left the screen memory: the same dishes from the same kitchen, quoted again (fresh price). */
function revive(ctx: PlanContext, c: OptionCard): OptionCard | undefined {
  const { tools } = ctx;
  if (live(tools.state, c)) return c;
  try {
    const q = tools.quote(tools.buildCart(c.restaurant.id, c.dishes.map((d) => ({ dishId: d.dishId, qty: d.qty }))).id);
    const card = tools.hydrateOption(q.id, c.headline, "");
    tools.state.lastCards = [...((tools.state.lastCards ?? []) as OptionCard[]), card];
    return card;
  } catch {
    return undefined;
  }
}
const dishName = (ctx: PlanContext, c: OptionCard) => shortName(mainOf(ctx.tools, c)?.name ?? c.headline);

// ---------------------------------------------------------------------------
// Reading the words (pure)
// ---------------------------------------------------------------------------

const BUY = /^(?:(?:ok|okay|yes|yeah|yep|haan|han|ji|so|then|just|no|nah|nahi|fine|alright|right|hmm|um|uh|accha|achha|please)\s+)*(?:(?:can|could) (?:i|you) (?:get|have|order)|(?:ill|id) (?:take|have|get|order|go with|go for)|(?:i (?:ll|will|d|would like to|want to|wanna)) (?:take|have|get|order|go with|go for)|i ll take|order|get|give me|book|take|go with|go for|let s (?:get|go with|order)|lets (?:get|go with|order)|place (?:an order for|the order for|order for)|send me)(?:\s+(.*))?$/;

/** Hinglish puts the verb last: "<dish> le lunga", "<dish> mangwa do", "<dish> order kar do". Strong order verbs only
 * ("chahiye" is a wish, not an order). What comes before is matched against the dishes shown, as for "order <dish>". */
const BUY_LAST = /^(?:(?:ok|okay|yes|haan|han|ji|accha|achha|theek hai|thik hai|chalo|to|toh|main|mai|hum|mujhe)\s+)*(?:(?:the|that|this|ye|yeh|wo|woh|wala|wali)\s+)?(.+?)\s+(?:wala|wali|vala)?\s*(?:le (?:lunga|lungi|lenge|lo|leta hoon|leti hoon|loon|lu)|lelo|lunga|lungi|mangwa (?:do|dijiye|dena|lo|lunga|lungi)|mangwao|mangao|mangwado|order (?:karo|kar do|kardo|kar dijiye|karna|kar dena)|book (?:karo|kar do|kardo)|de do|dedo|de dijiye|dijiye|de dena|bhej do|bhijwa do)$/;

/** "Order the chicken Manchurian combo", "no, get one", "I'll take that one": what is wanted (words), or undefined. */
export function buyWords(raw: string): string | undefined {
  if (/\?\s*$/.test(raw)) return undefined;
  const t = words20(raw).replace(/\b(?:please|pls|plz|now|for me|right now|then|yaar|bhai|ji)\b/g, " ").replace(/\s+/g, " ").trim();
  const m = BUY.exec(t) ?? BUY_LAST.exec(t);
  if (!m) return undefined;
  return (m[1] ?? "").replace(/\b(?:it|me)\b/g, " ").replace(/\s+/g, " ").trim();
}

/** "which one do you suggest and why?", "between the two?", "what would you pick?": one of the dishes shown. */
export function suggestAsk(raw: string): boolean {
  const t = clean20(raw);
  if (/\b(?:dono|both|teeno|in) (?:mein|me|main) (?:se )?(?:kaunsa|konsa|kaun sa|kon sa|kaunsi|konsi|better|accha|achha)\b/.test(t)) return true;
  if (/\b(?:aap|tum|aapka|aapki|tumhara)?\s*(?:kaunsa|konsa|kaun sa|kon sa|kaunsi|konsi|kya) (?:suggest|recommend|lenge|loge|khaoge|khayenge|pasand) (?:karoge|karenge|karte|karo|karein|karna|hai|hain)?\b/.test(t)) return true;
  if (/\b(?:which (?:one |dish )?(?:would|will|do) you (?:pick|choose|go with|go for|take|have|eat)|which (?:one )?(?:should i|do i) (?:get|take|pick|choose|order|go with)|what would you (?:get|have|order)|aap (?:batao|bataiye) kaunsa|kaunsa (?:mangwau|mangaun|order karu|order karun|le lu|le lun))\b/.test(t)) return true;
  return /\b(?:which (?:one |of (?:them|these|those|the two) )?(?:do|would|should|will) (?:you|i) (?:suggest|recommend|pick|choose|go (?:for|with)|get|take|order)|which (?:one )?(?:is |s )?(?:better|best|good|nicer|tastier)|what (?:do|would) you (?:suggest|recommend|pick|choose)|your (?:pick|suggestion|recommendation|choice)|you (?:pick|choose|decide)|between (?:the (?:two|2)|them|these|those|these (?:two|2)|those (?:two|2)|both)|which of (?:the|these|those) (?:two|three|2|3)|(?:kaunsa|konsa|kaun sa|kon sa) (?:better|accha|acha|lu|lun|loon|lena chahiye|best))\b/.test(t) && !/\b(?:restaurant|place|kitchen|address|payment|upi)\b/.test(t);
}

/** "Yes. Yes. Yes, place it.", "yes yes place it, one sec mom": one clear yes at the confirm step, never a no. */
export function oneYes(raw: string): boolean {
  if (/\?/.test(raw)) return false;
  const t = words20(raw);
  if (/\b(?:no|not|nahi|nahin|don t|dont|cancel|change|wait|ruko|stop|but|par|lekin|instead|other|different|else|later|hold)\b/.test(t)) return false;
  const parts = raw.split(/[.!,;]+|\s+-\s+/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length || !isAffirm(parts[0]!)) return false;
  // Every part is a yes, or the yes is said with "place it / order it" (the rest is background, not food).
  const go = /\b(?:place it|place the order|order it|confirm|book it|send it|go ahead|do it|kar do|kardo|mangwa do)\b/.test(t);
  return parts.every((p) => isAffirm(p)) || (go && parts.length <= 4);
}

// ---------------------------------------------------------------------------
// The dishes shown, by name
// ---------------------------------------------------------------------------

/** The cards whose dish the words name best ("dal makhani rice box"), best first; ties all returned. */
function byName(ctx: PlanContext, words: string, cards: OptionCard[]): OptionCard[] {
  const ws = words.replace(/\b(?:the|a|an|one|that|this|combo|meal|from|at|with|and|of|in|wala|wali|vala)\b/g, " ").split(/\s+/).filter((w) => w.length > 1).map(norm);
  if (!ws.length) return [];
  const scored = cards.map((c) => {
    // The size in brackets ("Medium, 10 inch") is part of the name they read off the card.
    const full = mainOf(ctx.tools, c)?.name ?? c.headline;
    const size = (/\(([^)]*)\)\s*$/.exec(full)?.[1] ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 1).map(norm);
    const ns = [...nameWords(dishName(ctx, c) + " " + c.restaurant.name), ...size];
    const hit = ws.filter((w) => ns.includes(w)).length;
    return { c, hit, extra: Math.max(0, nameWords(dishName(ctx, c)).length - hit) };
  });
  // Most of what they said must be in the name (a new dish name is a new search, not one of these).
  const ok = scored.filter((x) => x.hit >= 1 && x.hit === ws.length);
  if (!ok.length) return [];
  const best = Math.max(...ok.map((x) => x.hit));
  const top = ok.filter((x) => x.hit === best);
  const tight = Math.min(...top.map((x) => x.extra));
  const out: OptionCard[] = [];
  for (const x of top.filter((y) => y.extra === tight)) if (!out.some((o) => dishName(ctx, o) === dishName(ctx, x.c) && o.restaurant.id === x.c.restaurant.id)) out.push(x.c);
  return out;
}

/** "The rice box for ₹223, or the dal makhani for ₹396?" about two of the dishes shown. */
function whichOf(ctx: PlanContext, cards: OptionCard[]): AgentReply {
  const state = ctx.tools.state;
  const two = cards.slice(0, 2);
  const hi = hiOf(state);
  const names = two.map((c) => dishName(ctx, c));
  // Two dishes with the same name: the kitchen tells them apart.
  const label = (c: OptionCard, i: number) => (names[0] === names[1] ? `the one from ${c.restaurant.name}` : `the ${names[i]}`);
  const q = hi ? `${label(two[0]!, 0).replace(/^the /, "")} ${rs(two[0]!.bill.grandTotalPaise)} wala, ya ${label(two[1]!, 1).replace(/^the /, "")} ${rs(two[1]!.bill.grandTotalPaise)} wala?` : `${label(two[0]!, 0)} for ${rs(two[0]!.bill.grandTotalPaise)}, or ${label(two[1]!, 1)} for ${rs(two[1]!.bill.grandTotalPaise)}?`;
  const text = q.charAt(0).toUpperCase() + q.slice(1);
  s33(state).which = { ids: two.map((c) => c.optionId), turn: turnOf(state) };
  return { text, spoken: spokenOf(text), suggestions: names[0] === names[1] ? two.map((c) => c.restaurant.name) : names };
}

/** One of the dishes shown, with one or two reasons from real data, then "Shall I get that one?". */
function suggestOne(ctx: PlanContext, cards: OptionCard[]): AgentReply | undefined {
  const { tools } = ctx;
  const state = tools.state;
  const hi = hiOf(state);
  const lr = state.lastRequest as ParsedRequest | undefined;
  const asked = [...(lr?.keywords ?? []), ...(lr?.dishForms ?? []), ...((s24(state).ask?.dish as string[] | undefined) ?? [])].map((w) => w.toLowerCase().replace(/_/g, " "));
  // Part 4 (honesty): only a heat said this chat (on the wish list) is "the heat you asked for".
  const spiceAsked = !!lr?.spice && !!(state as { s24?: { wishes?: { spice?: unknown } } }).s24?.wishes?.spice;
  const facts = cards.slice(0, 3).map((c) => {
    const d = mainOf(tools, c);
    const text = `${d?.name ?? ""} ${d?.description ?? ""}`.toLowerCase();
    return { c, d, text, rating: ratingOf(d, tools.restaurant(c.restaurant.id)), total: c.bill.grandTotalPaise, fit: undefined as string | undefined };
  });
  // What they asked for that sets a dish apart ("you wanted rice": the rice box has rice, the other doesn't).
  for (const f of facts) f.fit = asked.find((w) => w.length > 2 && new RegExp(`\\b${w}`).test(f.text) && facts.some((o) => o !== f && !new RegExp(`\\b${w}`).test(o.text)));
  // Never a pick that breaks a limit they set (a "closest" card on screen is said with its miss, not suggested).
  const ask = s24(state).ask as { minRating?: number; maxTotalPaise?: number } | undefined;
  const inLimits = facts.filter((f) => (!ask?.minRating || (f.rating ?? 0) >= ask.minRating) && (!ask?.maxTotalPaise || f.total <= ask.maxTotalPaise));
  if (!inLimits.length) return undefined;
  facts.splice(0, facts.length, ...inLimits);
  const score = (f: (typeof facts)[number]) => (f.fit ? 2 : 0) + (f.rating ?? 0) - f.total / 100000;
  const best = [...facts].sort((a, b) => score(b) - score(a))[0]!;
  const others = facts.filter((f) => f !== best);
  const cheaper = others.length > 0 && others.every((o) => best.total < o.total);
  const higher = best.rating !== undefined && others.every((o) => o.rating === undefined || best.rating! > o.rating);
  const bits: string[] = [];
  if (cheaper) bits.push(hi ? `sasta hai, ${rs(best.total)}` : `cheaper at ${rs(best.total)}`);
  else bits.push(hi ? `total ${rs(best.total)}` : `${rs(best.total)} in total`);
  if (best.rating !== undefined && (higher || bits.length < 2)) bits.push(hi ? `rating ${best.rating}` : higher && others.length ? `rated higher at ${best.rating}` : `rated ${best.rating}`);
  if (best.fit) bits.push(hi ? `aapne ${best.fit} bola tha` : `you wanted ${best.fit}`);
  else if (spiceAsked && best.d) bits.push(hi ? "aapki maangi teekhapan" : "it's the heat you asked for");
  const live0 = revive(ctx, best.c);
  if (live0) best.c = live0;
  const name = dishName(ctx, best.c);
  const why = bits.length > 2 ? `${bits.slice(0, -1).join(", ")}, ${hi ? "aur" : "and"} ${bits.at(-1)}` : bits.join(hi ? ", " : " and ");
  const q = hi ? "Yahi mangwa doon?" : "Shall I get that one?";
  const text = hi ? `${name}. ${why.charAt(0).toUpperCase()}${why.slice(1)}. ${q}` : `The ${name}. It's ${why}. ${q}`;
  // A one pick from the cards on screen, as the advisor's own (round 16): "Show 2 others" brings the rest back.
  const a = adv(state);
  a.others = cards.filter((c) => c.optionId !== best.c.optionId);
  a.list = true;
  a.onePickId = best.c.optionId;
  state.lastOptionIds = [best.c.optionId];
  // This card is the offer: a yes orders it (the confirm sentence first).
  r20(state).billOffer = { optionId: best.c.optionId, turn: talk(state).turns ?? 0 };
  (s24(state) as { offer?: unknown }).offer = { kind: "bill", optionId: best.c.optionId, turn: turnOf(state) };
  return { text, spoken: spokenOf(text), options: [best.c], pick: best.c.optionId, onePick: true, runnerUps: [], offer: { kind: "bill", optionId: best.c.optionId, question: q }, suggestions: ["Order this", "Something else", "Why this?", "Show 2 others"] } as AgentReply;
}

// ---------------------------------------------------------------------------
// Before routing (from pre32)
// ---------------------------------------------------------------------------

export function pre33(ctx: PlanContext, said: string, o: { billOpen: boolean; focusId?: string }): (Pre31 & { order?: OptionCard }) | undefined {
  const state = ctx.tools.state;
  const s = s33(state);
  const turn = turnOf(state);
  if (o.billOpen) return undefined;
  // The confirm question is open: its yes, its swap and its questions are the money step's (r31money.ts).
  const m31 = (state as { m31?: { stage?: string; turn?: number } }).m31;
  const confirmOpen = m31?.stage === "confirm" && m31.turn === turn - 1;
  const all = shown(state);
  if (!all.length) return undefined;
  // "Which one do you suggest and why?" while the confirm question is open: one of the dishes shown (the one being
  // confirmed and the ones shown with it), with a reason; the confirm stays open (its yes still bills that dish).
  if (confirmOpen) {
    // "No, get one", "get that one", "order it" right after a pick was suggested: that dish, confirmed (qty 1).
    const bw = buyWords(said);
    if (bw !== undefined && /^(?:|one|that|this|that one|this one|it|the one|any one|ek)$/.test(bw)) {
      const id = adv(state).onePickId;
      const c = id ? all.find((x) => x.optionId === id) : undefined;
      const card = c ? revive(ctx, c) : undefined;
      if (card) return { order: card };
    }
    // Part 3 (brief 3.3): a swap before payment ("change it to the second one", "make it the paneer one instead",
    // "nahi, doosra wala"): that dish, confirmed with its own total.
    const sw = /\b(?:change (?:it |that )?to|switch (?:it )?to|swap (?:it )?(?:for|with|to)|instead|rather|make it the|replace (?:it )?with|badal do|badal ke|ki jagah)\b/.test(words20(said)) || /^(?:no|nahi|nah)\b.*\b(?:doosra|dusra|second|other|first|pehla|third|teesra)\b/.test(words20(said));
    if (sw && !/\?/.test(said)) {
      const tw = words20(said);
      // A position counts in the list the customer last saw with several dishes (a one-pick answer has one card).
      const listNow = screen(state);
      const prevIds = s33(state).prevScreen?.ids ?? [];
      const prevCards = prevIds.map((id) => all.find((c) => c.optionId === id)).filter((c): c is OptionCard => !!c);
      const screenNow = listNow;
      const pos = /\b(?:first|1st|pehla|pehle|pehli)\b/.test(tw) ? 0 : /\b(?:second|2nd|doosra|doosre|dusra|dusre|other)\b/.test(tw) ? 1 : /\b(?:third|3rd|teesra|teesre)\b/.test(tw) ? 2 : /\blast\b/.test(tw) ? screenNow.length - 1 : -1;
      // "The second one" with fewer dishes just shown (one pick on screen): never a guess from an older list. Which one?
      const pendId = (m31 as { pending?: { optionId: string } }).pending?.optionId;
      const others = prevCards.filter((c) => c.optionId !== pendId && c.dishes[0]?.dishId !== screenNow[0]?.dishes[0]?.dishId);
      if (pos >= 0 && !screenNow[pos] && others.length >= 2) return { reply: whichOf(ctx, others) };
      let target: OptionCard | undefined = pos >= 0 ? screenNow[pos] : undefined;
      if (!target) {
        const rest = tw.replace(/\b(?:change|it|that|to|switch|swap|for|with|instead|rather|make|replace|badal|do|ke|ki|jagah|no|nahi|nah|please|the|one|wala|wali)\b/g, " ").replace(/\s+/g, " ").trim();
        const hits = rest ? byName(ctx, rest, screenNow.length ? screenNow : all) : [];
        if (hits.length === 1) target = hits[0];
        else if (hits.length >= 2) return { reply: whichOf(ctx, hits) };
      }
      const pend0 = (m31 as { pending?: { optionId: string } }).pending;
      if (target && target.optionId !== pend0?.optionId) {
        const card = revive(ctx, target);
        if (card) return { order: card };
      }
    }
    // The dish being confirmed named again ("Banana Walnut Jar Cake le lunga"): that same order, confirmed again
    // (never a new search that may lead with another kitchen's dish).
    const pend = (m31 as { pending?: { optionId: string } }).pending;
    if (bw && pend) {
      const pc = all.find((c) => c.optionId === pend.optionId);
      if (pc && byName(ctx, bw, [pc]).length) {
        const card = revive(ctx, pc);
        if (card) return { order: card };
      }
    }
    if (!suggestAsk(said)) return undefined;
    const names = new Set<string>();
    const from = all.filter((c) => { const k = `${c.restaurant.id}|${dishName(ctx, c)}`; if (names.has(k)) return false; names.add(k); return true; }).slice(0, 3);
    const r = from.length >= 2 ? suggestOne(ctx, from) : undefined;
    if (r) {
      // The pick is the dish being confirmed: the confirm stays open (its yes bills it). Another dish: the confirm
      // closes, and the pick is the offer now ("wahi order karo", "get one" then confirm that one).
      const m = m31 as { stage?: string; turn?: number; pending?: { optionId: string }; dishes?: string[] };
      const same = m.pending && (m.pending.optionId === r.pick || (() => { const a = all.find((c) => c.optionId === m.pending!.optionId); const b = all.find((c) => c.optionId === r.pick); return !!a && !!b && a.restaurant.id === b.restaurant.id && dishName(ctx, a) === dishName(ctx, b); })());
      if (same) m.turn = turn;
      else {
        m.stage = undefined;
        m.pending = undefined;
        m.dishes = undefined;
      }
      return { reply: r, keep: true };
    }
    return undefined;
  }
  const now = screen(state);
  const t = words20(said);

  // The answer to "The X for ₹A, or the Y for ₹B?".
  if (s.which && s.which.turn === turn - 1) {
    const cards = s.which.ids.map((id) => all.find((c) => c.optionId === id)).filter((c): c is OptionCard => !!c);
    s.which = undefined;
    const pos = /\b(?:first|1st|pehla|pehli|former)\b/.test(t) ? 0 : /\b(?:second|2nd|doosra|dusra|doosri|dusri|latter|other)\b/.test(t) ? 1 : -1;
    const hit = pos >= 0 ? [cards[pos]!].filter(Boolean) : byName(ctx, t.replace(/^(?:the|that|yes|ok|okay|haan)\s+/, ""), cards);
    const cheap = /\b(?:cheaper|cheap|sasta|sasti|less)\b/.test(t) ? [...cards].sort((a, b) => a.bill.grandTotalPaise - b.bill.grandTotalPaise)[0] : undefined;
    const pick = cheap ?? (hit.length === 1 ? hit[0] : undefined);
    if (pick && !/\?/.test(said)) {
      const card = revive(ctx, pick);
      if (card) return { order: card };
    }
  }

  // "Which one do you suggest and why?", "Between the two?": one of the dishes shown, never a new search. Only
  // dishes that keep every wish said since (a card shown before "make it continental" is not suggested after it).
  if (suggestAsk(said)) {
    const wl = (state as { s24?: { wishes?: Wishes } }).s24?.wishes;
    const fits = (c: OptionCard) => !wl || checkCard(ctx, wl, c).fails.length === 0;
    const nowFit = now.filter(fits);
    const allFit = all.filter(fits);
    // Nothing shown fits every wish any more: the dishes on screen still (one is suggested with its facts, never a new search).
    const hardOk = (c: OptionCard) => !wl || !checkCard(ctx, wl, c).fails.some((k) => ["diet", "vegan", "jain", "allergens", "noCuisines"].includes(k) || k.startsWith("avoid:"));
    const nowSafe = now.filter(hardOk);
    // The dishes on screen first (the ones "which one?" is about); older ones only when the screen has none left.
    const from = nowFit.length ? nowFit : nowSafe.length ? nowSafe : allFit.slice(0, 2);
    const r = from.length ? suggestOne(ctx, from) : undefined;
    // The screen stays (the pick is one of the cards on it); its chips stand as made.
    if (r) return { reply: r, keep: true };
  }

  // Part 3 (brief 3.1): a bare position ("umm the first one", "pehla wala", "the second") with that dish on screen is a
  // pick: it goes to the confirm (dish, quantity 1, total, address), which still needs a yes.
  {
    const bare = clean20(said).replace(/[?.!,]/g, " ").replace(/\b(?:umm|um|uh|hmm|the|one|wala|wali|vala|vali|waala|please|plz|ok|okay|achha|haan|yes|dish|ji)\b/g, " ").replace(/\s+/g, " ").trim();
    const bi = /^(?:first|1st|pehla|pehli|pehle)$/.test(bare) ? 0 : /^(?:second|2nd|doosra|doosri|doosre|dusra|dusri|dusre)$/.test(bare) ? 1 : /^(?:third|3rd|teesra|teesri|teesre)$/.test(bare) ? 2 : -1;
    const wB = (state as { s24?: { wishes?: Wishes } }).s24?.wishes;
    const okB = (c: OptionCard) => !wB || !checkCard(ctx, wB, c).fails.some((k) => ["diet", "vegan", "jain", "allergens", "noCuisines"].includes(k) || k.startsWith("avoid:"));
    // With several cards the reader's own path keeps the on-screen order (pick, then runner-ups); one card is this one.
    if (bi === 0 && now.length === 1 && !/\?/.test(said) && okB(now[0]!)) {
      const card = revive(ctx, now[bi]!);
      if (card) return { order: card };
    }
  }
  // "Order / get / I'll take" + what.
  const want = buyWords(said);
  if (want === undefined) return undefined;
  // "order", "order it", "get that", "go with this burger": the pick on screen (the one offered), as before.
  if (!want || /^(?:this|that|these|those)\b/.test(want)) return undefined;
  // "that one", "this one", "it", "the same": the dish on screen they mean (the pick or the one tapped).
  if (!want || /^(?:that|this|the same|same|that one|this one|the one|it|that dish|this dish|ye|yeh|wo|woh|vo|wahi|vahi|yahi|wohi|vohi|wo wala|vo wala|ye wala|yeh wala|wahi wala)(?: one)?$/.test(want)) {
    // Part 2 (brief 2.4): "wahi order karo" right after a one-pick suggestion is that dish.
    const one = adv(state).onePickId;
    const pickNow = one && now.length === 1 && now[0]!.optionId === one ? now[0] : undefined;
    if (pickNow && !o.focusId) {
      const card = revive(ctx, pickNow);
      if (card) return { order: card };
    }
    const pick = pickCard31(ctx, o.focusId);
    if (!want && now.length >= 2 && !o.focusId) return { reply: whichOf(ctx, now) };
    if (pick) return { order: pick };
    if (now.length === 1) return { order: now[0]! };
    return now.length >= 2 ? { reply: whichOf(ctx, now) } : undefined;
  }
  // "get one", "one please", "the two", "both": one question about the dishes on screen (or just the one).
  if (/^(?:one|any one|anyone|any|one of them|one of these|the two|both|both of them|the two of them|either|either one|ek|koi ek)$/.test(want)) {
    const from = now.length ? now : all.slice(0, 2);
    if (from.length === 1) {
      const card = revive(ctx, from[0]!);
      if (card) return { order: card };
    }
    return { reply: whichOf(ctx, from) };
  }
  // Part 3 (brief 3.1): a position in English or Hinglish ("pehla wala le lunga", "the second one") after the list on
  // screen, even when a describe came in between: that card. Fewer shown than the position: the reader's own path.
  const posW = want.replace(/\b(?:umm|um|uh|the|one|wala|wali|vala|vali|waala|dish)\b/g, " ").replace(/\s+/g, " ").trim();
  const posI = /^(?:first|1st|pehla|pehli|pehle)$/.test(posW) ? 0 : /^(?:second|2nd|doosra|doosri|doosre|dusra|dusri|dusre)$/.test(posW) ? 1 : /^(?:third|3rd|teesra|teesri|teesre)$/.test(posW) ? 2 : -1;
  const wP = (state as { s24?: { wishes?: Wishes } }).s24?.wishes;
  const okP = (c: OptionCard) => !wP || !checkCard(ctx, wP, c).fails.some((k) => ["diet", "vegan", "jain", "allergens", "noCuisines"].includes(k) || k.startsWith("avoid:"));
  if (posI >= 0 && now[posI] && okP(now[posI]!)) {
    const card = revive(ctx, now[posI]!);
    if (card) return { order: card };
  }
  // A position ("the first one"): the reader's own path (orderRef) handles it.
  if (/\b(?:first|second|third|last|1st|2nd|3rd)\b/.test(want)) return undefined;
  // A dish named: one shown in this chat, else it is something new (the normal search). Only cards that still keep
  // every hard wish (diet, Jain, allergies, a "no X", a cuisine said no to), and the cards just shown first.
  const w = (state as { s24?: { wishes?: Wishes } }).s24?.wishes;
  const keeps = (c: OptionCard) => !w || !checkCard(ctx, w, c).fails.some((k) => ["diet", "vegan", "jain", "allergens", "noCuisines"].includes(k) || k.startsWith("avoid:"));
  const onNow = byName(ctx, want, now.filter(keeps));
  const hits = onNow.length ? onNow : byName(ctx, want, all.filter(keeps));
  if (hits.length === 1) {
    const card = revive(ctx, hits[0]!);
    if (card) return { order: card };
  }
  if (hits.length >= 2) return { reply: whichOf(ctx, hits) };
  return undefined;
}

export { hiOf as hi33 };

/** A new open ask names a meal or hunger, or starts over: the food types come back even after dishes were shown. */
export function freshAsk(raw: string): boolean {
  return /\b(?:breakfast|brunch|lunch|dinner|supper|snack|snacks|nashta|khana|hungry|bhook|bhukh|start over|start again|start fresh|new order|something (?:different|new)|kuch alag)\b/.test(words20(raw));
}
/** Exploring is shut once dishes were shown, unless this line is a new open ask (decision 0030, fix 1). */
export function exploreShut(state: ConversationState): boolean {
  const shown = (state as { s32?: { shown?: string[] } }).s32?.shown?.length;
  return !!shown && !s33(state).fresh;
}

/**
 * Part 2 (brief 2.2): "more" said another way, read as "show me 3 more" of the same search (every wish kept, every
 * dish shown in this chat left out). "move" is a likely mishearing of "more" only right after a reply with cards and
 * with no confirm or bill open; "something similar", "anything like that", "aise aur dikhao", "isse milta julta",
 * "same type ka aur", "kuch aur dikhao" ask for more of the same kind.
 */
export function moreLike(raw: string, o: { cards: boolean; busy: boolean }): boolean {
  if (!o.cards || o.busy) return false;
  const t = clean20(raw).replace(/\b(?:please|pls|plz|yaar|bhai|ji|then|na)\b/g, " ").replace(/[?.!,]/g, " ").replace(/\s+/g, " ").trim();
  if (/^(?:ok |okay |and )?(?:move|moov|mor|moore|mour|moar)(?: (?:options?|ones?|dishes))?$/.test(t)) return true;
  return /^(?:ok |okay |and )?(?:(?:something|anything|some|any|kuch|koi) (?:similar|like (?:that|this|these|those|it))(?: (?:please|options?|dishes|ones?))?|similar (?:options?|ones?|dishes|stuff|items?)|(?:show (?:me )?)?(?:more|others?|some more|a few more) (?:like (?:that|this|these|those|it)|similar(?: ones?)?)|(?:any|some) more like (?:that|this|it)|aise (?:aur|or)(?: (?:dikhao|batao|options?|hai|hain|chahiye))?|(?:isse|is se|isko|isi se|usse|us se) milta(?:-| )?julta(?: (?:dikhao|batao|kuch|hai))?|milta(?:-| )?julta(?: (?:kuch|dikhao|batao))?|same (?:type|kind|tarah) (?:ka|ki|ke|of) (?:aur|more|kuch)?(?: (?:dikhao|batao|options?))?|same type ka|kuch aur dikhao|aur dikhao|aur dikha do|or dikhao|similar|something like that|more of (?:that|these|this|those)(?: kind)?)$/.test(t);
}
