// Round 15 (decision 0011 §3): the cards currently on screen, page by page. Owner: Liang.
// "The second one" means the 2nd card of the LAST page the customer saw (after a "more" batch, or after a
// dismiss swapped a card in), never the first list's. The full list (lastOptionIds) is still what compare,
// recommend and Not this read; ordinals read the page.
import type { AgentReply } from "@newworld/orders/types";
import type { ConversationState } from "./guard.ts";

/** Round 15 conversation memory. Plain JSON, so the browser build can save it. */
export interface TalkState {
  /** optionIds of the latest batch shown, in display order. */
  page?: string[];
  /** The card the last reply highlighted, if any. */
  highlight?: string;
  /** "why?" asked about this card, and how many reasons were given. */
  why?: { optionId: string; given: number };
  /** The last agent text, so no sentence repeats turn to turn (R5). */
  lastText?: string;
  /** Turns handled in this conversation. */
  turns?: number;
  /** List replies so far, and the opener used last. */
  lists?: number;
  lastOpener?: string;
  /** The left-out line already said, and the fee line said. */
  leftOut?: string;
  feeSaid?: boolean;
  /** The last refusal line (rotate, never twice in a row). */
  lastRefusal?: string;
  /** The last glossary topic asked about. */
  topic?: string;
}

export function talk(state: ConversationState): TalkState {
  const s = state as ConversationState & { talk?: TalkState };
  s.talk ??= {};
  return s.talk;
}

/** The page on screen now: the latest batch, filtered to cards still live and still on screen. */
export function pageIds(state: ConversationState): string[] {
  const t = talk(state);
  const live = (t.page ?? []).filter((id) => state.lastOptionIds.includes(id) && state.options.has(id));
  return live.length ? live : state.lastOptionIds;
}

/** After every reply: the new page, a swap after a dismiss or undo, the highlight. */
export function trackPage(state: ConversationState, reply: AgentReply): void {
  const t = talk(state);
  if (reply.replaces) {
    const fresh = reply.options?.[0]?.optionId;
    const page = t.page ?? [];
    if (page.includes(reply.replaces)) t.page = fresh ? page.map((id) => (id === reply.replaces ? fresh : id)) : page.filter((id) => id !== reply.replaces);
  } else if (reply.options?.length) {
    t.page = reply.options.map((o) => o.optionId);
  }
  if (reply.options?.length && !reply.replaces) t.highlight = undefined;
  if (reply.highlight) t.highlight = reply.highlight;
}
