// Round 18 review (Carmack): how an agent reply is laid out. Pure, no React, unit-tested (test/display.test.ts).
import type { AgentReply, OptionCard } from "@newworld/orders/types";

/**
 * The cards in the order they are shown: reply.pick first (the card the line names), then runnerUps, then
 * the rest. A hero swap's wire order puts the fresh card first (0007 + 0013), so options[0] is not the hero.
 */
export function inDisplayOrder<R extends AgentReply>(r: R): R {
  const o = r.options;
  if (!o?.length || !r.pick) return r;
  const by = new Map(o.map((c) => [c.optionId, c] as const));
  const first = [r.pick, ...(r.runnerUps ?? [])].map((id) => by.get(id)).filter((c): c is OptionCard => !!c);
  if (!first.length) return r;
  const options = [...new Set([...first, ...o])];
  return options.every((c, i) => c === o[i]) ? r : { ...r, options };
}

/**
 * An answer of its own (a pick, a count, one pick): a new answer with its line and hero, never rows appended
 * under the list before it as a "more" batch, whatever words came before it.
 */
export function isOwnAnswer(r: AgentReply): boolean {
  return !r.more && !!(r.pick || r.count || r.onePick);
}
