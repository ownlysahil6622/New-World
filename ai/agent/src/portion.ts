// Round 23 (decision 0017 #2): portions that feed the table. Owner: Liang.
// One module for "how much food for N people", from each dish's own `serves`:
//   - servings of the mains cover every head and stay within heads + 30%;
//   - at most 3 of the same dish on one card unless the customer asked for that dish by name;
//   - breads at about 2 pieces per person who has a curry ("(2 pcs)" packs count as two);
//   - never fewer servings than people (a group never collapses to one person).
// Pure functions over dishes, no service calls. Free, offline, browser-safe.
import type { Dish } from "@newworld/orders/types";

/** At most this many of one dish on a card, unless the dish was asked for by name. */
export const MAX_SAME = 3;
/** Servings may run this far over the head count (a little spare, never a feast for two). */
export const OVER_SHARE = 0.3;
/** Bread pieces per person who has a curry. */
export const BREADS_PER_PERSON = 2;

/** The most servings a table of `heads` should get: heads + 30%, and at least one spare portion's room. */
export function maxServings(heads: number): number {
  return Math.max(heads + 1, Math.floor(heads * (1 + OVER_SHARE)));
}

/** Pieces in a portion, as the menu data says it ("4 pieces", "2 rotis"); the same reading as the service's group.ts. */
const PIECE_RE = /(\d+)\s*(?:pieces?|pcs?|buns?|pav|flatbreads?|rotis?|rotlis?|naans?|kulchas?|parathas?|puris?|bhaturas?)\b/i;

/**
 * Pieces in one order of this bread. The dish's own portion first ("4 pieces" on "Rotli, Four", round 29b), as the
 * service reads it; else the name ("Kerala Parotta (2 pcs)" is two); else one (a plain naan).
 */
export function breadPieces(d: Pick<Dish, "name"> & { portion?: string }): number {
  const p = d.portion ? PIECE_RE.exec(d.portion) : null;
  if (p) return Math.max(1, Number(p[1]));
  const m = d.name.match(/\((\d+)\s*(?:pcs|pieces|nos)?\)/i) ?? d.name.match(/\b(\d+)\s*(?:pcs|pieces)\b/i);
  return m ? Math.max(1, Number(m[1])) : 1;
}

/** One cart line takes at most this many (the service's MAX_QTY_PER_LINE); one dish at most LINE_MAX x 2 (GROUP_MAX_DISH_QTY). */
export const LINE_MAX = 20;

/** Bread orders for `eaters` people at about 2 pieces each, at most 40 (sent as two lines of up to 20, see splitLines). */
export function breadQty(d: Pick<Dish, "name"> & { portion?: string }, eaters: number): number {
  return Math.min(LINE_MAX * 2, Math.max(1, Math.ceil((BREADS_PER_PERSON * Math.max(1, eaters)) / breadPieces(d))));
}

/** Lines over LINE_MAX split into lines of at most LINE_MAX ("40 x Tandoori Roti" for 20 people is 20 + 20). */
export function splitLines<T extends { qty: number }>(lines: T[]): T[] {
  return lines.flatMap((l) => {
    if (l.qty <= LINE_MAX) return [l];
    const out: T[] = [];
    for (let left = l.qty; left > 0; left -= LINE_MAX) out.push({ ...l, qty: Math.min(LINE_MAX, left) });
    return out;
  });
}

/** Servings of these mains. */
export function servingsOf(lines: Array<{ dish: Pick<Dish, "serves">; qty: number }>): number {
  return lines.reduce((n, l) => n + Math.max(1, l.dish.serves) * l.qty, 0);
}

/** True when some dish on the card is more than MAX_SAME orders (ignoring the dishes in `asked`). */
export function tooManyOfOne(lines: Array<{ dish: Pick<Dish, "id" | "serves">; qty: number }>, asked: (id: string) => boolean = () => false): boolean {
  return lines.some((l) => l.qty > MAX_SAME && !asked(l.dish.id));
}

/** Name without sizes and counts, to tell two dishes apart ("Paneer Tikka (8 pcs)" = "Paneer Tikka"). */
function base(n: string): string {
  return n.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Ways to feed `heads` people from these dishes (one kitchen's mains, best first): a few different dishes, each at
 * most MAX_SAME orders, servings between heads and heads + 30%. Returns up to `limit` fills, each a different
 * leading dish, so the planner can score them like any other card. A rice or biryani and a curry mix is tried first.
 */
export function tableFills<T extends { dish: Dish }>(pool: T[], heads: number, limit = 6): Array<Array<{ hit: T; qty: number }>> {
  if (heads < 2 || !pool.length) return [];
  const cap = maxServings(heads);
  const seen = new Set<string>();
  const distinct: T[] = [];
  for (const h of pool) {
    const k = base(h.dish.name);
    if (seen.has(k) || h.dish.serves > cap) continue;
    seen.add(k);
    distinct.push(h);
  }
  const out: Array<Array<{ hit: T; qty: number }>> = [];
  const keys = new Set<string>();
  const rice = (h: T) => h.dish.course === "rice" || /biryani|pulao|fried rice/i.test(h.dish.name);
  for (let s = 0; s < distinct.length && out.length < limit; s++) {
    const seed = distinct[s]!;
    // The seed, then the others, alternating rice and not-rice so a table gets a mix.
    const rest = distinct.filter((h) => h !== seed);
    const order = [seed, ...rest.filter((h) => rice(h) !== rice(seed)).slice(0, 1), ...rest];
    const lines: Array<{ hit: T; qty: number }> = [];
    let left = heads;
    for (const h of order) {
      if (left <= 0) break;
      if (lines.some((l) => l.hit === h)) continue;
      const serves = Math.max(1, h.dish.serves);
      // Spread the table: no dish takes more than its share while others can still come.
      const share = Math.max(1, Math.ceil(heads / Math.max(2, Math.ceil(heads / MAX_SAME))));
      let qty = Math.min(MAX_SAME, Math.ceil(Math.min(left, share) / serves));
      if (qty < 1) continue;
      // Never overshoot the cap.
      while (qty > 1 && servingsOf([...lines.map((l) => ({ dish: l.hit.dish, qty: l.qty })), { dish: h.dish, qty }]) > cap) qty--;
      if (servingsOf([...lines.map((l) => ({ dish: l.hit.dish, qty: l.qty })), { dish: h.dish, qty }]) > cap) continue;
      lines.push({ hit: h, qty });
      left -= serves * qty;
      if (lines.length >= 6) break;
    }
    if (left > 0) {
      // Top up the cheapest-serving line still under MAX_SAME.
      for (const l of lines) {
        while (left > 0 && l.qty < MAX_SAME && servingsOf([...lines.map((x) => ({ dish: x.hit.dish, qty: x.qty }))]) + l.hit.dish.serves <= cap) {
          l.qty++;
          left -= Math.max(1, l.hit.dish.serves);
        }
      }
    }
    if (left > 0) continue;
    const key = lines.map((l) => `${l.hit.dish.id}x${l.qty}`).sort().join(",");
    if (keys.has(key)) continue;
    keys.add(key);
    out.push(lines);
  }
  return out;
}
