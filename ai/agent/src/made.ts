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

/**
 * Review (Carmack, round 30): belt and braces over madeFrom, for rice. A dish whose name or description says rice
 * (rice, dosa, idli, appam, biryani, pulao, "rice batter", "with rice", "over rice" ...) counts as rice, unless its
 * name says the grain is another one ("Millet Chicken Biryani", "Foxtail Millet Dosa") and madeFrom agrees.
 */
const RICE_WORDS = /\b(?:rice|chawal|biryani|biriyani|pulao|pulav|pilaf|khichdi|khichuri|pongal|dosas?|dosai|idli|idly|idlis|appams?|puttu|idiyappam|uttapam|uthappam|paniyaram|paddu|punugulu|pathrode|poha|pohe|aval|kozhukattai|paper roast|risotto|sushi|bisi ?bele|congee|kanji)\b/i;
const RICE_DESC = /\b(?:rice|rice batter|dosa batter|idli batter|chawal|basmati|sona masoori|jeera samba|seeraga samba|ponni|matta)\b/i;
const OTHER_GRAIN = /\b(?:millets?|ragi|nachni|jowar|bajra|foxtail|kodo|barnyard|little millet|samai|saame|sama|korra|navane|varagu|quinoa|oats?|sabudana|sago|kuttu|buckwheat|rajgira|amaranth|cauliflower rice)\b/i;

function riceLike(d: { name: string; description?: string; madeFrom?: MadeFrom[] }): boolean {
  if (d.madeFrom?.includes("rice")) return true;
  const otherGrain = OTHER_GRAIN.test(d.name) && !!d.madeFrom?.length && !d.madeFrom.includes("rice");
  if (RICE_WORDS.test(d.name) && !otherGrain) return true;
  const desc = (d.description ?? "").replace(/\b(?:not|no|without|never) (?:\w+ ){0,2}rice\b/gi, " ");
  // "served with rice", "over steamed rice", "rice batter": rice is on the plate, whatever the name says.
  if (/\b(?:with|over|and|on|plus|of|in|from|made from|made with|served with)\b(?: \w+){0,3} (?:rice|chawal)\b|\brice (?:batter|flour|noodles?|paper|vermicelli|cakes?)\b/i.test(desc)) return !(otherGrain && /\b(?:millet|ragi|jowar|quinoa) rice\b/i.test(desc));
  if (!otherGrain && RICE_DESC.test(desc) && !d.madeFrom?.length) return true;
  return false;
}

/** The first base of the "no" list this dish is made from, else undefined. Conservative: a "no" always holds. */
export function madeFromHit(d: { name: string; description?: string; madeFrom?: MadeFrom[]; allergens: string[] }, no: readonly string[] | undefined): MadeFrom | undefined {
  if (!no?.length) return undefined;
  for (const b of no as MadeFrom[]) {
    if (d.madeFrom?.includes(b)) return b;
    // Review (Carmack): wheat is also anything that declares gluten (soy sauce, a noodle soup, toast on the side).
    if (b === "wheat" && d.allergens.includes("gluten")) return b;
    if (b === "rice" && riceLike(d)) return b;
    if (!d.madeFrom?.length && NAME_BASE[b]?.test(d.name)) return b;
  }
  return undefined;
}
