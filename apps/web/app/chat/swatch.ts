// Round 20 (research 0009 item 16): the placeholder dish art is a colour tile and one simple icon.
// Pure (no React) so it is tested in node: the shade is a hash of the dish id into a curated palette,
// and the icon is picked from the dish's name by its form (burger, bowl, pizza, roll, noodles, dessert, drink, plate).

/** Ten warm, muted, light shades. The icon ink (TILE_INK) passes 4.5:1 on every one (tested). */
export const TILE_PALETTE = [
  "#F3E1CC", // apricot
  "#E6EBC6", // pistachio (round 21: was clay blush)
  "#EBDFC6", // wheat
  "#E1E7D3", // sage
  "#D9E6DF", // mint stone
  "#E2E0EE", // lavender (round 21: was mauve)
  "#F2E5C2", // butter
  "#E9D5C6", // milky cocoa
  "#DCE2E9", // fog
  "#EDDCC4", // biscuit (round 21: was rose)
] as const;

/** The icon colour on every tile: a warm dark brown. */
export const TILE_INK = "#4A3A2C";

export type TileIcon = "burger" | "bowl" | "pizza" | "roll" | "noodles" | "dessert" | "drink" | "plate";

/** FNV-1a, 32-bit: the same id always gives the same shade, on every phone. */
export function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The tile shade for a dish (pass its dishId; the name when no id is known). */
export function tileShade(key: string): string {
  return TILE_PALETTE[hashId(key) % TILE_PALETTE.length]!;
}

// First match wins. Drinks first ("mango shake" is a drink), dessert before bowl ("rice kheer").
const FORMS: Array<[TileIcon, RegExp]> = [
  ["drink", /\b(coffee|chai|tea|lassi|juice|shake|milkshake|smoothie|soda|cola|mojito|drinks?|beverages?|buttermilk|chaas|lemonade|nimbu pani|cooler|frappe)\b/],
  ["burger", /\b(burgers?|sliders?|vada pav|dabeli)\b/],
  ["pizza", /\b(pizzas?|calzone|garlic bread)\b/],
  ["roll", /\b(rolls?|wraps?|kathi|frankie|shawarma|burrito|tacos?|quesadilla)\b/],
  ["noodles", /\b(noodles?|hakka|chow ?mein|ramen|pasta|spaghetti|penne|thukpa|maggi|pad thai|udon)\b/],
  ["dessert", /\b(desserts?|sweets?|ice ?cream|kulfi|gulab jamun|jamun|rasmalai|kheer|halwa|payasam|jalebi|brownie|cake|pastry|ladoo|laddu|barfi|mithai|phirni|rasgulla|waffles?|pancakes?|mousse|cheesecake|sundae|falooda|shrikhand)\b/],
  ["bowl", /\b(biryani|pulao|rice|khichdi|bowls?|curry|dal|thali|meals|haleem|sambar|rasam|soup|korma|gravy|makhani)\b/],
];

/** Which icon a dish (or a category like "Burgers") gets. Unknown forms get a plain plate. */
export function tileIcon(...texts: Array<string | undefined>): TileIcon {
  const hay = texts.filter(Boolean).join(" ").toLowerCase();
  for (const [icon, re] of FORMS) if (re.test(hay)) return icon;
  return "plate";
}

// ---------- WCAG contrast (for the palette test) ----------

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** "Burgers · 90" -> { name: "Burgers", count: 90 }. A plain label has no count. */
export function categoryOf(label: string): { name: string; count?: number } {
  const m = label.match(/^(.*?)\s*[·•|-]\s*(\d[\d,]*)\s*$/);
  if (!m) return { name: label.trim() };
  return { name: m[1]!.trim(), count: Number(m[2]!.replace(/,/g, "")) };
}
