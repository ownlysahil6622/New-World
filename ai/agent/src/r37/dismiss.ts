// Round 37 (decision 0033, Steve's KEEP list): "Not this", undo and the reason chips on the one path.
// A dismissed card gets one fresh card in the same slot from the same r37 request (filters, exclusions and the
// rating floor kept), never a dish already shown or dismissed. In code, no model, never a profile change.
import type { AgentReply, OptionCard, ReplyAction } from "@newworld/orders/types";
import { rupees } from "../guard.ts";
import type { PlanContext } from "../rules.ts";
import { search } from "./filter.ts";
import { cardsOf } from "./index.ts";
import { state37 } from "./state.ts";

/** Dismissals in a row before the reason row shows (decision 0008 §4). */
export const REASON_AFTER = 2;
export const REASON_ACTIONS: ReplyAction[] = [
  { label: "Too spicy", input: { type: "tweak", tweak: "milder" } },
  { label: "Too pricey", input: { type: "tweak", tweak: "cheaper" } },
  { label: "Different cuisine", input: { type: "tweak", tweak: "different_cuisine" } },
];
export const NOTHING_LEFT = "That's everything that fits what you asked. Want to change something?";
export const UNDO_GONE = "That one's gone. Ask for it by name and I'll find it.";

interface Dismissal37 {
  optionId: string;
  slot: number;
  card: OptionCard;
  option: { quoteId: string } & Record<string, unknown>;
  replacementId?: string;
  dishIds: string[];
}
interface Dismiss37State {
  dismissed: string[];
  streak: number;
  last?: Dismissal37;
}
function ds(ctx: PlanContext): Dismiss37State {
  const s = ctx.tools.state as { d37?: Dismiss37State };
  return (s.d37 ??= { dismissed: [], streak: 0 });
}

/** Dish ids dismissed in this conversation: never shown again by the r37 search. */
export function dismissedIds(ctx: PlanContext): string[] {
  return ds(ctx).dismissed;
}

/** Dismissals in a row so far (the reason row shows from REASON_AFTER). */
export function streakOf(ctx: PlanContext): number {
  return ds(ctx).streak;
}

/** Any other input ends the undo window and the streak. */
export function otherInput(ctx: PlanContext): void {
  const d = ds(ctx);
  d.last = undefined;
  d.streak = 0;
}

function onScreen(ctx: PlanContext): OptionCard[] {
  const st = ctx.tools.state;
  const byId = new Map(((st.lastCards ?? []) as OptionCard[]).map((c) => [c.optionId, c] as const));
  return st.lastOptionIds.map((id) => byId.get(id)).filter((c): c is OptionCard => !!c && st.options.has(c.optionId));
}

/** `{type:"dismiss"}`: one fresh card for the same slot, or an honest "that's everything". */
export function dismiss37(ctx: PlanContext, optionId: string): AgentReply {
  const { tools } = ctx;
  const st = tools.state;
  const d = ds(ctx);
  const cards = onScreen(ctx);
  const slot = st.lastOptionIds.indexOf(optionId);
  const card = cards.find((c) => c.optionId === optionId);
  const option = st.options.get(optionId);
  if (slot < 0 || !card || !option) return { text: "That one's already gone." };
  const ids = card.dishes.map((x) => x.dishId);
  for (const id of ids) if (!d.dismissed.includes(id)) d.dismissed.push(id);
  d.streak++;
  st.options.delete(optionId);
  const s37 = state37(st);
  // Never a dish on screen, shown for this request, or dismissed in this conversation.
  const skip = new Set<string>([...d.dismissed, ...s37.shownDishes, ...cards.flatMap((c) => c.dishes.map((x) => x.dishId))]);
  const pool = search(ctx, s37.req, { skip });
  // Another kitchen first, when one fits.
  const ranked = [...pool.fits.filter((c) => c.rid !== card.restaurant.id), ...pool.fits.filter((c) => c.rid === card.restaurant.id)];
  const fresh = cardsOf(ctx, s37.req, ranked, 1, { shown: skip })[0];
  const all = (st.lastCards ?? []) as OptionCard[];
  const undo = { optionId, label: "Undo" };
  d.last = { optionId, slot, card, option: option as Dismissal37["option"], replacementId: fresh?.optionId, dishIds: ids };
  if (!fresh) {
    st.lastOptionIds = st.lastOptionIds.filter((id) => id !== optionId);
    st.lastCards = all.filter((c) => c.optionId !== optionId);
    s37.screen = [...st.lastOptionIds];
    if (s37.offer?.optionId === optionId) s37.offer = undefined;
    s37.aloud = s37.aloud?.filter((id) => id !== optionId);
    return {
      text: NOTHING_LEFT,
      spoken: NOTHING_LEFT,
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
  for (const x of fresh.dishes) if (!s37.shownDishes.includes(x.dishId)) s37.shownDishes.push(x.dishId);
  st.lastOptionIds = st.lastOptionIds.map((id) => (id === optionId ? fresh.optionId : id));
  st.lastCards = all.map((c) => (c.optionId === optionId ? fresh : c));
  s37.screen = [...st.lastOptionIds];
  s37.aloud = s37.aloud?.map((id) => (id === optionId ? fresh.optionId : id));
  if (s37.offer?.optionId === optionId) s37.offer = { optionId: fresh.optionId, turn: s37.turn };
  const nm = `${(fresh.dishes[0]?.name ?? fresh.headline).replace(/\s*\([^)]*\)\s*$/, "")} from ${fresh.restaurant.name.replace(/\.$/, "")}`;
  const text = `Here's another: the ${nm}, ${rupees(fresh.bill.grandTotalPaise)}.`;
  return {
    text,
    spoken: text.replace(/₹(\d[\d,]*)/g, "$1 rupees"),
    options: [fresh],
    replaces: optionId,
    undo,
    ...(d.streak >= REASON_AFTER ? { actions: REASON_ACTIONS } : {}),
  };
}

/** `{type:"undo_dismiss"}`: the latest dismissal only, until the next other input. */
export function undo37(ctx: PlanContext, optionId: string): AgentReply {
  const { tools } = ctx;
  const st = tools.state;
  const d = ds(ctx);
  const ld = d.last;
  if (!ld || ld.optionId !== optionId) return { text: UNDO_GONE, spoken: UNDO_GONE };
  d.last = undefined;
  const card = { ...ld.card };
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
    return { text: UNDO_GONE, spoken: UNDO_GONE };
  }
  st.options.set(optionId, option as never);
  const all = (st.lastCards ?? []) as OptionCard[];
  if (ld.replacementId && st.lastOptionIds.includes(ld.replacementId)) {
    st.options.delete(ld.replacementId);
    st.lastOptionIds = st.lastOptionIds.map((id) => (id === ld.replacementId ? optionId : id));
    st.lastCards = all.map((c) => (c.optionId === ld.replacementId ? card : c));
  } else {
    const at = Math.min(ld.slot, st.lastOptionIds.length);
    st.lastOptionIds = [...st.lastOptionIds.slice(0, at), optionId, ...st.lastOptionIds.slice(at)];
    st.lastCards = [...all.filter((c) => c.optionId !== optionId), card];
  }
  d.dismissed = d.dismissed.filter((id) => !ld.dishIds.includes(id));
  d.streak = Math.max(0, d.streak - 1);
  const s37 = state37(st);
  s37.screen = [...st.lastOptionIds];
  return { text, spoken: text, options: [card], ...(ld.replacementId ? { replaces: ld.replacementId } : {}) };
}
