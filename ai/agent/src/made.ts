// Round 30 (piece 3): the guard's test for a base said no to in chat ("no wheat or rice"). No imports beyond types,
// so guard.ts can use it without a cycle. Owner: Liang.
import type { MadeFrom } from "@newworld/orders/types";

/** Words that give a base away when a dish has no madeFrom (older catalogues): conservative, so "no" always holds. */
const NAME_BASE: Partial<Record<MadeFrom, RegExp>> = {
  wheat: /\b(?:wheat|atta|maida|rava|rawa|sooji|suji|semolina|naan|kulcha|paratha|roti|chapati|phulka|puri|poori|bhature|bread|toast|sandwich|burger|pizza|pasta|noodles?|momos?|kachori|samosa|upma|dalia|pav|bun|wrap|roll|cake|cookie|pastry|waffle|pancake)\b/i,
  rice: /\b(?:rice|biryani|pulao|pulav|khichdi|pongal|dosa|idli|appam|puttu|poha|risotto|sushi|bisi ?bele|chawal)\b/i,
  potato: /\b(?:potato|aloo|fries)\b/i,
  corn: /\b(?:corn|makki|bhutta|nachos|tacos?)\b/i,
};

/** The first base of the "no" list this dish is made from, else undefined. */
export function madeFromHit(d: { name: string; madeFrom?: MadeFrom[]; allergens: string[] }, no: readonly string[] | undefined): MadeFrom | undefined {
  if (!no?.length) return undefined;
  if (d.madeFrom?.length) return d.madeFrom.find((m) => no.includes(m));
  for (const b of no as MadeFrom[]) {
    if (b === "wheat" && d.allergens.includes("gluten")) return b;
    if (NAME_BASE[b]?.test(d.name)) return b;
  }
  return undefined;
}
