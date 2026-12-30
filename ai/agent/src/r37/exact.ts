// Round 37 (Steve's KEEP list): an exact order of several items ("2 butter naan and dal makhani", "one dal makhani and
// 3 roti"), searched across the full menu near the customer. One card per kitchen that has every item, best first.
// The quantities are the customer's own; nothing is added, nothing swapped.
import { readMessage } from "./understand.ts";
import type { Dish, OptionCard } from "@newworld/orders/types";
import type { PlanContext } from "../rules.ts";
import { understand } from "../language/understand.ts";
import { languageContext } from "../rules.ts";
import { hardOk, kitchens } from "./filter.ts";
import { emptyRequest } from "./state.ts";

export interface ExactItem {
  name: string;
  qty: number;
}

const words = (s: string) =>
  s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean).map((w) => w.replace(/(?<=[a-z]{3})s$/, ""));

/** The items of an exact order said in one message, when there are two or more. */
export function exactItems(ctx: PlanContext, said: string): ExactItem[] | undefined {
  // Only when two dish names are joined ("and", "+", a comma): a single dish is a search.
  if (!/\b(?:and|aur|plus)\b|[+,&]/i.test(said)) return undefined;
  // A no-list ("no paneer, fried rice or idli please, what else?") is never an order.
  if (readMessage(said).exclude.length) return undefined;
  let ex: Array<{ name: string; qty?: number; partial?: boolean }> | undefined;
  try {
    const lang = languageContext(ctx.tools, ctx.clock?.() ?? new Date());
    ex = (understand(said, ctx.tools.customer.tasteProfile.spiceLevel, lang) as { exact?: typeof ex }).exact;
  } catch {
    return undefined;
  }
  if (!ex || ex.length < 2 || ex.every((e) => e.partial)) return undefined;
  const out = ex.map((e) => ({ name: e.name, qty: e.qty ?? 1 })).filter((e) => e.name && e.qty >= 1 && e.qty <= 20);
  return out.length >= 2 ? out : undefined;
}

/** The best dish in this menu for one item: every item word in its name, the shortest name, then the best rated. */
function matchIn(menu: Dish[], item: ExactItem): Dish | undefined {
  const want = words(item.name);
  if (!want.length) return undefined;
  return menu
    .filter((d) => {
      const n = words(d.name);
      return want.every((w) => n.includes(w));
    })
    .sort((a, b) => {
      const exactA = words(a.name).join(" ") === want.join(" ") ? 0 : 1;
      const exactB = words(b.name).join(" ") === want.join(" ") ? 0 : 1;
      return exactA - exactB || words(a.name).length - words(b.name).length || (b.rating ?? 0) - (a.rating ?? 0) || a.id.localeCompare(b.id);
    })[0];
}

/** Up to `n` cards, one per kitchen that has every item (safe for this customer), best rated first. */
export function exactCards(ctx: PlanContext, items: ExactItem[], n = 3): { cards: OptionCard[]; missing?: string } {
  const tools = ctx.tools;
  const req = emptyRequest();
  const found: Array<{ rid: string; lines: Array<{ d: Dish; qty: number }>; score: number }> = [];
  const anywhere = new Set<string>();
  for (const k of kitchens(ctx)) {
    const menu = tools.kitchenMenu(k.id).filter((d) => hardOk(ctx, req, d, k.tags));
    const lines: Array<{ d: Dish; qty: number }> = [];
    for (const it of items) {
      const d = matchIn(menu, it);
      if (d) {
        anywhere.add(it.name);
        lines.push({ d, qty: it.qty });
      }
    }
    if (lines.length !== items.length) continue;
    const score = lines.reduce((s, l) => s + (l.d.rating ?? 3.5), 0) / lines.length;
    found.push({ rid: k.id, lines, score });
  }
  if (!found.length) {
    const missing = items.find((it) => !anywhere.has(it.name))?.name;
    return { cards: [], missing };
  }
  found.sort((a, b) => b.score - a.score || a.rid.localeCompare(b.rid));
  const cards: OptionCard[] = [];
  for (const f of found) {
    if (cards.length >= n) break;
    try {
      tools.safeKitchenMenu(f.rid, {});
      for (const l of f.lines) if (!tools.state.seenDishIds.has(l.d.id)) tools.allowDish(l.d);
      const q = tools.quote(tools.buildCart(f.rid, f.lines.map((l) => ({ dishId: l.d.id, qty: l.qty }))).id);
      const head = f.lines.map((l) => `${l.qty > 1 ? `${l.qty} × ` : ""}${l.d.name.replace(/\s*\([^)]*\)\s*$/, "")}`).join(" + ");
      cards.push(tools.hydrateOption(q.id, head, ""));
    } catch {
      // closed or sold out: the next kitchen
    }
  }
  return { cards };
}
