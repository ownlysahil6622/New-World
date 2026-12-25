// Round 23 review (Carmack): a dish over 20 travels as two cart lines (the cart caps a line at 20), so a
// party of 20 got "Tandoori Roti × 20, Tandoori Roti × 20". The screen shows it once, summed. Display only:
// what is sent back to the service is split again by cartLines.

export const LINE_MAX = 20;

/** Same-dish lines merged, in first-seen order: qty and any line total summed. */
export function mergeLines<T extends { dishId: string; qty: number; lineTotalPaise?: number }>(lines: readonly T[]): T[] {
  const out = new Map<string, T>();
  for (const l of lines) {
    const m = out.get(l.dishId);
    if (!m) out.set(l.dishId, { ...l });
    else {
      m.qty += l.qty;
      if (m.lineTotalPaise !== undefined && l.lineTotalPaise !== undefined) m.lineTotalPaise += l.lineTotalPaise;
    }
  }
  return [...out.values()];
}

/** Lines for a cart or quote: one qty per dish (summed), split into lines of at most 20. */
export function cartLines(lines: ReadonlyArray<{ dishId: string; qty: number }>): Array<{ dishId: string; qty: number }> {
  const out: Array<{ dishId: string; qty: number }> = [];
  for (const l of mergeLines(lines.map((x) => ({ dishId: x.dishId, qty: x.qty })))) {
    for (let left = l.qty; left > 0; left -= LINE_MAX) out.push({ dishId: l.dishId, qty: Math.min(LINE_MAX, left) });
  }
  return out;
}
