// Round 27 (Werner): the round-22 food-truth lint, ported from services/orders/scripts/menu-r22/core.py
// (same word lists as services/orders/test/seed-lint.test.ts). Runs on every generated dish: a dish whose
// name or description names a food its parts do not declare never reaches the menu.
import type { Allergen } from "../types.ts";

export const KW: Record<string, string> = {
  dairy: "paneer|ghee|butter|buttery|buttermilk|cream|creamy|cheese|cheesy|curd|dahi|milk|milky|milkshake|khoa|khoya|mawa|malai|yoghurt|yogurt|lassi|raita|kulfi|rabri|rasmalai|shrikhand|kheer|mozzarella|chhena|labneh|chaas",
  gluten: "naan|roti|rotis|paratha|parathas|parotta|maida|wheat|bread|breads|breadcrumbs?|buns?|pasta|noodles?|rava|sooji|suji|semolina|chapati|kulcha|bhatura|puris?|pooris?|pav|pao|samosas?|kachori|momos?|croissants?|waffles?|pizza|burgers?|sandwich(es)?|cookies?|brownies?|vermicelli|soy sauce|pita|tortillas?|luchis?|biscuits?|ramen|udon|gyoza|tempura|panko|bulgur",
  tree_nut: "cashews?|kaju|almonds?|badam|pistachios?|pista|walnuts?|hazelnuts?|pecans?|pine nuts?|macadamia",
  peanut: "peanuts?|groundnuts?|moongphali|satay",
  egg: "eggs?|anda|omelettes?|mayo|mayonnaise|meringue",
  sesame: "sesame|til|tahini|hummus",
  soy: "soy|soya|tofu|edamame|miso",
  mustard: "mustard|kasundi|shorshe",
  fish: "fish|anchov(y|ies)|tuna|salmon|basa|surmai|pomfret|bangda|mackerel|karimeen|rawas|ilish|hilsa|rohu|bhetki|sardines?|nethili|kingfish|seer|bombil|dashi",
  shellfish: "prawns?|shrimps?|crabs?|lobsters?|squid|calamari|clams?|mussels?|oysters?|chingri",
};
const MEAT =
  "chicken|mutton|lamb|fish|prawns?|crabs?|pork|beef|keema|kheema|bacon|ham|salami|pepperoni|chorizo|sausages?|duck|turkey|gosht|murgh|tuna|salmon|squid|calamari|shrimps?|lobsters?|clams?|mussels?|anchov(y|ies)|rohu|bhetki|ilish|hilsa|kingfish|pomfret|surmai|bangda|mackerel|bombil|karimeen|nethili|seer|mangsho|meat|ribs";
const NOT: Array<[string, RegExp]> = [
  ["gluten", /\b(akki|ragi|jolada|rice) roti\b|\bjowar rotis?\b|\brice (noodles?|vermicelli|paper)\b|\bbun (bo hue|cha)\b|\bgluten-free\b/gi],
  ["dairy", /\b(coconut|oat|almond|soy)[ -](milk|cream)\b|\b(peanut|cocoa) butter\b|\bdairy-free\b/gi],
  ["egg", /\beggless ((mint|chipotle|garlic) )?(mayo|sauce)\b|\beggless\b|\begg-free\b|\bvegan mayo\b/gi],
  ["tree_nut", /\b(nut|cashew)-free\b/gi],
];
const KW_RE = Object.entries(KW).map(([a, p]) => [a, new RegExp(`\\b(${p})\\b`, "i")] as const);
const MEAT_RE = new RegExp(`\\b(${MEAT})\\b`, "i");
const JAIN_BAD = /\b(onions?|garlic|potato(es)?|aloo|carrots?|beetroot|radish|ginger|sweet potato|yam|arbi|turnip|mushrooms?|honey)\b/i;
const JAIN_NEG = /\b(no|without|free of)\s+((onions?|garlic|ginger|potato(es)?|root vegetables?|mushrooms?)(\s*(,|or|and|,\s*or)\s*)?)+/gi;
const OFFER = /\b(offers?|discounts?|coupons?|bogo|buy one get one|cashback)\b|% off/i;
export const FRIED_HEAVY = /\bfried\b|crispy|tempura|cheese burst|cheese-burst|four cheese|loaded/i;

/** Allergens the words of `text` say are in it (core.kw_allergens). */
export function kwAllergens(text: string): Set<string> {
  const out = new Set<string>();
  for (const [a, re] of KW_RE) {
    let t = text;
    for (const [na, np] of NOT) if (na === a) t = t.replace(np, " ");
    if (re.test(t)) out.add(a);
  }
  return out;
}

export interface LintDish {
  name: string;
  description: string;
  allergens: ReadonlySet<Allergen> | readonly Allergen[];
  diet: string;
  jain: boolean | undefined;
  tags: readonly string[];
  serves: number;
  kind?: string;
  priceRupees: number;
}

/** Problems with one dish; empty means it is honest (core.lint). */
export function lintDish(d: LintDish, where: string): string[] {
  const errs: string[] = [];
  const w = `${where} ${d.name}`;
  const text = `${d.name} ${d.description}`;
  const al = new Set<string>(d.allergens);
  const miss = [...kwAllergens(text)].filter((a) => !al.has(a)).sort();
  if (miss.length) errs.push(`${w}: text names ${miss.join(",")} but components do not declare it`);
  const m = MEAT_RE.exec(text);
  if (m && d.diet !== "non_veg") errs.push(`${w}: says '${m[0]}' but diet ${d.diet}`);
  if (d.diet === "non_veg" && !m) errs.push(`${w}: non_veg but the name/description never says what meat`);
  if ((al.has("fish") || al.has("shellfish")) && d.diet !== "non_veg") errs.push(`${w}: fish allergen but not non_veg`);
  if (al.has("egg") && d.diet === "veg") errs.push(`${w}: egg allergen but veg`);
  if (/\beggless\b/i.test(d.name) && al.has("egg")) errs.push(`${w}: named eggless but has egg`);
  if (d.jain) {
    const b = JAIN_BAD.exec(text.replace(JAIN_NEG, " "));
    if (b) errs.push(`${w}: jain but mentions ${b[0]}`);
  }
  if (OFFER.test(text)) errs.push(`${w}: offer text`);
  if (!(d.description.length >= 1 && d.description.length <= 160)) errs.push(`${w}: description ${d.description.length} chars`);
  if (d.tags.includes("light")) {
    if (d.serves > 2 || d.tags.includes("party") || FRIED_HEAVY.test(d.name)) errs.push(`${w}: tagged light but is not`);
    if (["cake", "pastry", "cheesecake", "brownie", "pizza"].includes(d.kind ?? "")) errs.push(`${w}: ${d.kind} tagged light`);
  }
  if (!(d.priceRupees >= 20 && d.priceRupees <= 3000)) errs.push(`${w}: price ${d.priceRupees}`);
  return errs;
}

/** Python round(): halves go to the even neighbour. */
function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff > 0.5) return f + 1;
  if (diff < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/** Menu-style price: nearest ₹10 (Python rounding), never below ₹40 (core.rupees). */
export function rupees(x: number): number {
  return Math.max(40, roundHalfEven(x / 10.0) * 10);
}
