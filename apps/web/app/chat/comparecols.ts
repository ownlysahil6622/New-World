// Round 23 (decision 0017 §6): "A or B", "compare the first two". The pure part of the compare view: which cards
// stand side by side, which column carries the primary Order (the verdict's pick), and which value in a row is
// the better one. Facts come only from the cards' quotes. Pure, unit-tested (test/round23.test.ts).
import type { AgentReply, OptionCard } from "@newworld/orders/types";

/** At 375 px two columns are what fits with the facts readable. */
export const COMPARE_MAX = 2;

/** The cards to compare, in the agent's column order. Null when fewer than two are on the reply (no compare). */
export function compareCards(reply: Pick<AgentReply, "compare" | "options">): OptionCard[] | null {
  const ids = reply.compare?.optionIds;
  if (!Array.isArray(ids) || !reply.options?.length) return null;
  const byId = new Map(reply.options.map((c) => [c.optionId, c]));
  const cards = [...new Set(ids)].map((id) => byId.get(id)).filter((c): c is OptionCard => !!c).slice(0, COMPARE_MAX);
  return cards.length >= 2 ? cards : null;
}

/** The column whose Order is the primary (pink) action: the verdict's pick when it is compared, else the first. */
export function primaryOf(cards: readonly OptionCard[], pick?: string): string | undefined {
  return cards.find((c) => c.optionId === pick)?.optionId ?? cards[0]?.optionId;
}

export interface CompareFacts {
  optionId: string;
  totalPaise: number;
  etaMin: number;
  etaMax: number;
  /** Highest spice level among the card's dishes, 0–4. */
  spice: number;
  rating?: number;
}

/** Which column wins each row (lowest ₹, fastest, highest rating). Undefined on a tie: nothing is bolded. */
export function winners(facts: readonly CompareFacts[]): { price?: string; eta?: string; rating?: string } {
  const best = (score: (f: CompareFacts) => number | undefined, low: boolean): string | undefined => {
    const scored = facts.map((f) => ({ id: f.optionId, s: score(f) })).filter((x): x is { id: string; s: number } => x.s !== undefined);
    if (scored.length < 2) return undefined;
    const top = scored.reduce((a, b) => (low ? (b.s < a.s ? b : a) : b.s > a.s ? b : a));
    return scored.filter((x) => x.s === top.s).length > 1 ? undefined : top.id;
  };
  return {
    price: best((f) => f.totalPaise, true),
    eta: best((f) => (f.etaMin + f.etaMax) / 2, true),
    rating: best((f) => f.rating, false),
  };
}

/** Spice is a row only when it tells the two apart or one of them has heat; never "No spice · No spice" on desserts. */
export function showSpice(facts: readonly CompareFacts[]): boolean {
  return facts.some((f) => f.spice > 0);
}

/**
 * Words that use an ordinal without choosing it: "compare the first two", "first or second?", "is the first one
 * spicy?", "not the first one". These go to the agent (compare, answer, refusal); only a plain pick
 * ("the second one", "first") opens that card's bill on the phone.
 */
export function notAPick(text: string): boolean {
  const t = text.toLowerCase().replace(/[’`]/g, "'");
  return /\b(compare|comparison|vs|versus|or|between|difference|which|cheaper|faster|spicier|milder|better|best|not|no|don'?t|nahi|mat|instead|than)\b|\?|\b(is|are|does|do|has|how|what|why)\b/.test(t);
}
