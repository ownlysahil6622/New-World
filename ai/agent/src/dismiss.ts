// "Not this" (decision 0007 §2, decision 0008 §4). Owner: Liang.
// One tap (or a swipe) removes a card and puts one fresh card in the same slot. In code, no model,
// ₹0, a few ms. Learning lasts this conversation only: never recordTasteSignal, never a note,
// never a profile change (G9).
import type { AgentReply, OptionCard, ReplyAction } from "@newworld/orders/types";
import { rupees, type GuardedTools } from "./guard.ts";
import { planCandidates, quoteTopOptions, type ParsedRequest, type Plan, type PlanContext } from "./rules.ts";
import { annotateWhy } from "./why.ts";
import { ist, slotOf } from "./nudge.ts";
import { cardForHit, dishKey, similarHits } from "./answer.ts";

const SIDE = new Set(["bread", "drink", "side", "dessert"]);
/** Dismissals in a row before the reason row shows (decision 0008 §4: 2, not 3). */
export const REASON_AFTER = 2;
/** Kitchen penalty after two dismissals from it (§2.3). Down the ranking, never out. */
const KITCHEN_PENALTY = 10;
/** Prefer a different kitchen from the dismissed card when scores are this close. */
const KITCHEN_SWAP = 5;
const MAX_TRIES = 8;

export const REASON_ACTIONS: ReplyAction[] = [
  { label: "Too spicy", input: { type: "tweak", tweak: "milder" } },
  { label: "Too pricey", input: { type: "tweak", tweak: "cheaper" } },
  { label: "Different cuisine", input: { type: "tweak", tweak: "different_cuisine" } },
];

export const NOTHING_LEFT = "That's everything that fits what you asked. Want to change something?";
export const UNDO_GONE = "That one's gone. Ask for it by name and I'll find it.";

/** The card's main dish name, normalised: the key for shown and dismissed. */
export function cardKey(tools: GuardedTools, card: OptionCard): string {
  const mains = card.dishes.filter((d) => !SIDE.has(tools.dish(d.dishId)?.course ?? "main"));
  return dishKey((mains[0] ?? card.dishes[0])?.name ?? card.headline);
}

/** Every card the customer sees goes into "shown" (§2.2: no repeats in this conversation). */
export function recordShown(tools: GuardedTools, cards: OptionCard[] | undefined): void {
  if (!cards?.length) return;
  const st = tools.state;
  st.shownDishIds ??= new Set();
  for (const c of cards) st.shownDishIds.add(cardKey(tools, c));
}

function liveCards(tools: GuardedTools): OptionCard[] {
  const byId = new Map(((tools.state.lastCards ?? []) as OptionCard[]).map((c) => [c.optionId, c] as const));
  return tools.state.lastOptionIds.map((id) => byId.get(id)).filter((c): c is OptionCard => !!c && tools.state.options.has(c.optionId));
}

type Candidate = Plan["candidates"][number];

function candKey(c: Candidate): string {
  const mains = c.lines.filter((l) => !l.side && !SIDE.has(l.hit.dish.course));
  return dishKey((mains[0] ?? c.lines[0])!.hit.dish.name);
}

/** The best fresh card for the slot, re-running whatever produced the cards on screen. */
function replacement(ctx: PlanContext, now: Date, exclude: Set<string>, dismissedRid: string): OptionCard | undefined {
  const { tools } = ctx;
  const st = tools.state;
  const penalty = (rid: string) => ((st.dismissedKitchens?.get(rid) ?? 0) >= 2 ? KITCHEN_PENALTY : 0);
  const src = st.cardSource;
  if (src?.kind === "similar") {
    const d = tools.dish(src.dishId);
    if (!d) return undefined;
    const ranked = similarHits(ctx, d, src.tweak)
      .filter(({ h }) => !exclude.has(dishKey(h.dish.name)))
      .map((x) => ({ ...x, score: x.score - penalty(x.h.restaurant.id) }))
      .sort((a, b) => b.score - a.score);
    preferOther(ranked, (x) => x.h.restaurant.id, dismissedRid);
    for (const { h } of ranked.slice(0, MAX_TRIES)) {
      const card = cardForHit(ctx, h);
      if (card) return card;
    }
    return undefined;
  }
  // The request behind the cards (first plate and "Something else" cards ran one too); else picks for the slot.
  const slot = slotOf(ist(now).hour);
  const prev = src?.kind === "first" ? undefined : (st.lastRequest as ParsedRequest | undefined);
  const req: ParsedRequest = prev
    ? { ...prev, kind: prev.kind === "usual" ? "order" : prev.kind, clarify: undefined, cheaper: false, different: false, lessSpicy: false, moreSpicy: false }
    : { kind: "order", keywords: [], allergens: [], ...(slot ? { meal: slot } : {}) };
  if (req.kind !== "order") return undefined;
  const plan = planCandidates(ctx, req);
  const pool = [...plan.candidates, ...(plan.alternates ?? [])]
    .filter((c) => !exclude.has(candKey(c)))
    .map((c) => ({ c, score: c.score - penalty(c.restaurantId) }));
  const seenKeys = new Set<string>();
  // Round 27: proven dishes first (plan.lead), as on the first cards; then the best score.
  const lead = (c: Candidate) => plan.lead?.(c) ?? 1;
  const ranked = pool.sort((a, b) => lead(b.c) - lead(a.c) || b.score - a.score).filter((x) => (seenKeys.has(`${x.c.restaurantId}|${candKey(x.c)}`) ? false : (seenKeys.add(`${x.c.restaurantId}|${candKey(x.c)}`), true)));
  preferOther(ranked, (x) => x.c.restaurantId, dismissedRid);
  for (const { c } of ranked.slice(0, MAX_TRIES)) {
    const cards = quoteTopOptions(tools, { ...plan, candidates: [c], alternates: undefined }, 1);
    const card = cards[0];
    if (!card) continue;
    const people = Math.max(req.people ?? 1, (req.parts ?? []).reduce((n, p) => n + p.count, 0), 1);
    annotateWhy(tools, [card], { budgetPaise: req.budgetPaise, spice: req.spice, people });
    return card;
  }
  return undefined;
}

/** Moves the best candidate from another kitchen first when it is within KITCHEN_SWAP points. */
function preferOther<T extends { score: number }>(ranked: T[], rid: (x: T) => string, dismissedRid: string): void {
  const top = ranked[0];
  if (!top || rid(top) !== dismissedRid) return;
  const i = ranked.findIndex((x) => rid(x) !== dismissedRid && x.score >= top.score - KITCHEN_SWAP);
  if (i > 0) ranked.unshift(...ranked.splice(i, 1));
}

/** `{type:"dismiss", optionId}`: one fresh card for the same slot, or "that's everything". */
export function dismissReply(ctx: PlanContext, optionId: string, now: Date): AgentReply {
  const { tools } = ctx;
  const st = tools.state;
  const cards = liveCards(tools);
  const slot = st.lastOptionIds.indexOf(optionId);
  const card = cards.find((c) => c.optionId === optionId);
  const option = st.options.get(optionId);
  if (slot < 0 || !card || !option) return { text: "That one's already gone." };

  const name = cardKey(tools, card);
  st.dismissed ??= new Set();
  st.dismissedKitchens ??= new Map();
  st.shownDishIds ??= new Set();
  st.dismissed.add(name);
  st.dismissedKitchens.set(card.restaurant.id, (st.dismissedKitchens.get(card.restaurant.id) ?? 0) + 1);
  st.dismissStreak = (st.dismissStreak ?? 0) + 1;
  st.options.delete(optionId);

  // Never on screen now, shown earlier, or dismissed in this conversation (keyed by name, §2.2).
  const exclude = new Set<string>([...st.shownDishIds, ...st.dismissed, ...cards.map((c) => cardKey(tools, c))]);
  // The planner may set lastRequest/lastOptionIds; the slot list is ours to keep.
  const keepIds = [...st.lastOptionIds];
  const keepReq = st.lastRequest;
  const fresh = replacement(ctx, now, exclude, card.restaurant.id);
  st.lastOptionIds = keepIds;
  st.lastRequest = keepReq;

  const allCards = (st.lastCards ?? []) as OptionCard[];
  const undo = { optionId, label: "Undo" };
  st.lastDismissal = { optionId, slot, card, option, replacementId: fresh?.optionId, name, restaurantId: card.restaurant.id };
  if (!fresh) {
    st.lastOptionIds = keepIds.filter((id) => id !== optionId);
    st.lastCards = allCards.filter((c) => c.optionId !== optionId);
    return {
      text: NOTHING_LEFT,
      options: [],
      replaces: optionId,
      undo,
      actions: [
        { label: "Cheaper", input: { type: "tweak", tweak: "cheaper" } },
        { label: "Different cuisine", input: { type: "tweak", tweak: "different_cuisine" } },
        { label: "Something else", input: { type: "first_picks" } },
      ],
    };
  }
  st.lastOptionIds = keepIds.map((id) => (id === optionId ? fresh.optionId : id));
  st.lastCards = allCards.map((c) => (c.optionId === optionId ? fresh : c));
  return {
    text: "Here's another.",
    options: [fresh],
    replaces: optionId,
    undo,
    ...((st.dismissStreak ?? 0) >= REASON_AFTER ? { actions: REASON_ACTIONS } : {}),
  };
}

/** `{type:"undo_dismiss", optionId}`: the latest dismissal only, until the next other input. */
export function undoReply(ctx: PlanContext, optionId: string): AgentReply {
  const { tools } = ctx;
  const st = tools.state;
  const ld = st.lastDismissal;
  if (!ld || ld.optionId !== optionId) return { text: UNDO_GONE };
  st.lastDismissal = undefined;
  const card = ld.card as OptionCard;
  const option = { ...ld.option };
  let text = "Back where it was.";
  try {
    const q = tools.liveQuote(option.quoteId);
    if (q.id !== option.quoteId) {
      const was = card.bill.grandTotalPaise;
      option.quoteId = q.id;
      card.quoteId = q.id;
      card.bill = q.bill;
      card.eta = q.eta;
      if (q.bill.grandTotalPaise !== was) text = `Back. ${rupees(q.bill.grandTotalPaise)} now, was ${rupees(was)}.`;
    }
  } catch {
    return { text: UNDO_GONE };
  }
  st.options.set(optionId, option);
  const allCards = (st.lastCards ?? []) as OptionCard[];
  if (ld.replacementId && st.lastOptionIds.includes(ld.replacementId)) {
    st.options.delete(ld.replacementId);
    st.lastOptionIds = st.lastOptionIds.map((id) => (id === ld.replacementId ? optionId : id));
    st.lastCards = allCards.map((c) => (c.optionId === ld.replacementId ? card : c));
  } else {
    const at = Math.min(ld.slot, st.lastOptionIds.length);
    st.lastOptionIds = [...st.lastOptionIds.slice(0, at), optionId, ...st.lastOptionIds.slice(at)];
    const cardAt = Math.min(ld.slot, allCards.length);
    st.lastCards = [...allCards.slice(0, cardAt), card, ...allCards.slice(cardAt)];
  }
  // The dish is no longer dismissed; the replacement stays "shown" (§2.4).
  st.dismissed?.delete(ld.name);
  const k = st.dismissedKitchens?.get(ld.restaurantId) ?? 0;
  if (k > 1) st.dismissedKitchens!.set(ld.restaurantId, k - 1);
  else st.dismissedKitchens?.delete(ld.restaurantId);
  st.dismissStreak = Math.max(0, (st.dismissStreak ?? 0) - 1);
  return { text, options: [card], ...(ld.replacementId ? { replaces: ld.replacementId } : {}) };
}
