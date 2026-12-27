// Round 28 (C): a variant of the dish on screen. Owner: Liang.
// "the plain one is fine" after masala dosa is the plain masala dosa (the classic one), never a "Plain Dosa" or a
// "Jain Plain Dosa" because the name has the word. "half portion is enough" keeps the dish and picks a half or small
// size when one exists; when none does, the dish stays and the reply says so.
import type { OptionCard } from "@newworld/orders/types";
import { mainOf } from "./convo.ts";
import { cardForHit } from "./answer.ts";
import type { PlanContext } from "./rules.ts";

const SIZE_WORDS = /\b(?:half|small|mini|quarter|regular|kids?|chhota|large|full|family|jumbo|bada|big|medium|\d+ ?inch|\d+ ?pcs?|\d+ ?pieces?)\b/g;
const SMALL = /\b(?:half|small|mini|quarter|kids?|chhota|regular)\b/;
const LARGE = /\b(?:large|full|family|jumbo|bada|big)\b/;
const PLAIN = /\b(?:plain|classic|regular|original|sada|simple|normal|special)\b/;

const clean = (n: string) => n.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
/** The dish's own words, without its size or style words: "Masala Dosa (Large)" -> ["masala", "dosa"]. */
const core = (n: string) => clean(n).replace(SIZE_WORDS, " ").replace(PLAIN, " ").split(" ").filter((w) => w.length > 1);

export function variantTurn(ctx: PlanContext, pickId: string, va: { kind: "plain" | "small" | "large"; word: string }): { card: OptionCard; note?: string } | undefined {
  const { tools } = ctx;
  const cards = ((tools.state as { lastCards?: OptionCard[] }).lastCards ?? []).filter((c) => tools.state.options.has(c.optionId));
  const pick = cards.find((c) => c.optionId === pickId);
  if (!pick) return undefined;
  const main = mainOf(tools, pick)?.name ?? pick.headline;
  const want = core(main);
  if (!want.length) return undefined;
  const same = (name: string) => {
    const have = new Set(clean(name).split(" "));
    // The same dish: every core word, and nothing new that names another dish ("Jain", "Ragi", "Paneer").
    return want.every((w) => have.has(w)) && core(name).length <= want.length + 0;
  };
  const sameCards = cards.filter((c) => same(mainOf(tools, c)?.name ?? c.headline));
  if (va.kind === "plain") {
    const named = sameCards.find((c) => new RegExp(`\\b${va.word}\\b`).test((mainOf(tools, c)?.name ?? c.headline).toLowerCase()));
    const plainest = [...sameCards].sort((a, b) => clean(mainOf(tools, a)?.name ?? a.headline).length - clean(mainOf(tools, b)?.name ?? b.headline).length)[0];
    return { card: named ?? (same(main) ? pick : plainest ?? pick) };
  }
  const size = va.kind === "small" ? SMALL : LARGE;
  // Sizes often sit in brackets ("(Regular, 7 inch)"), so the size test reads the whole name.
  const sized = (n: string) => size.test(n.toLowerCase());
  if (sized(main)) return { card: pick };
  const onScreen = sameCards.find((c) => sized(mainOf(tools, c)?.name ?? c.headline) && c.optionId !== pickId);
  if (onScreen) return { card: onScreen };
  const hits = tools.lookupDish(want.join(" "), { openNow: true, limit: 40 }).filter((h) => same(h.dish.name) && sized(h.dish.name) && clean(h.dish.name) !== clean(main));
  hits.sort((a, b) => Number(b.restaurant.id === pick.restaurant.id) - Number(a.restaurant.id === pick.restaurant.id));
  for (const h of hits) {
    const card = cardForHit(ctx, h as never);
    if (card) return { card };
  }
  const what = va.kind === "small" ? "half or small" : "bigger";
  return { card: pick, note: `There's no ${what} size of the ${main.replace(/\s*\([^)]*\)/g, "")} near you, so it's the usual portion.` };
}
