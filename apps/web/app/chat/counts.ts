// Round 19 (research 0008 item 12, Steve's call): count words that are true at every moment.
// The heading counts the other picks on screen now; the button names what it adds. Pure, unit-tested.

/** "biryani" -> "biryanis", "thali" -> "thalis", "dish" -> "dishes". Lower case; "picks" when unknown. */
export function plural(noun: string | undefined, n: number): string {
  const w = (noun ?? "").trim().toLowerCase();
  if (!w) return n === 1 ? "pick" : "picks";
  if (n === 1) return w;
  if (/s$/.test(w)) return w;
  if (/(ch|sh|x)$/.test(w)) return `${w}es`;
  return `${w}s`;
}

/** The heading over the runner-ups: every other pick visible right now. "1 other pick", "5 other picks". */
export function otherPicksLabel(visibleOthers: number): string {
  return `${visibleOthers} other ${visibleOthers === 1 ? "pick" : "picks"}`;
}

/** Round 36: the button when Genie fetches the next ones (how many is Genie's call): "Show more thalis". */
export function askMoreLabel(noun?: string): string {
  return `Show more ${plural(noun?.trim() ? noun : "dish", 2)}`;
}

/** The button under the list: what one tap adds. "Show 3 more burgers", "Show 1 more dish". */
export function showMoreLabel(adds: number, noun?: string): string {
  return `Show ${adds} more ${plural(noun?.trim() ? noun : "dish", adds)}`;
}
