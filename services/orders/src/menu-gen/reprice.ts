// Round 29 (Werner): real Koramangala price brackets (José, docs/design/0022-price-brackets.md).
//
// Two pure steps, used the same way for the base menu (restaurants.json, rewritten once by
// scripts/reprice/apply.ts) and for the generated dishes (generate.ts, at load):
//
// 1. classifyKind: the 11,449 dishes tagged kind "other" get a real kind from their name and course.
//    Meals that carry their own bread or rice ("X with 2 Naan", "Appam with Chicken Curry", "Dosa + Coffee")
//    become "thali" (a real thali by name) or "combo" (round 36), never "curry", so a group order never asks for
//    bread they already have; both are priced in the thali group. Kinds that the
//    seed's food-safety rules tie to an allergen (pizza and momos need gluten) are given only when the dish
//    declares it. Sides (raita, chutney, pickle, salan) stay "other" and are priced as sides.
//
// 2. repriceKitchen: every price moves through a fixed, monotone map per category (seed/recipes/price-map.json,
//    fitted once by scripts/reprice/fit.ts on the round-28 menu): at least 70% of a category's single-serve dishes,
//    on the base menu and on the whole menu, land in José's typical band; a thin tail runs to the ceiling.
//    A dish is priced by what it is served as: a bread as a bread, a side of a main kind as a side (round 29b). Because the map is monotone, what made
//    a dish dearer before (paneer over aloo, chicken over paneer, a premium kitchen) still makes it dearer.
//    - Sizes of one dish in one kitchen ("(Half)"/"(Full)", "(Cup)"/"(Flask, serves 4)", "(6 pcs)"/"(10 pcs)"):
//      the cheapest is priced, the others keep their old ratio to it, and a bigger size always costs more.
//    - Portions for 2+ that stand alone: priced per person as a single of their kind, times the old total.
//    - Combos for one: their own band (José's combo_for_1 overlay), and never more than their parts bought
//      separately in the same kitchen (then 10% under the parts).
//    - Prices end in 9 from ₹49 up (49, 79, 159, 199); under ₹49 whole tens; ₹500 and up end in 49 or 99.
//
// Only `priceRupees` and (for "other") `kind` change. No fs, no clock, no randomness.
import type { DishKind, SeedDish } from "../types.ts";
import priceMapJson from "../../seed/recipes/price-map.json" with { type: "json" };

export interface Bracket {
  floor: number;
  bandLow: number;
  bandHigh: number;
  ceiling: number;
}
export interface PriceMap {
  version: number;
  /** Pricing group -> bracket. Groups are kinds, plus "side" (kind other) and "combo_for_1". */
  brackets: Record<string, Bracket>;
  /** Pricing group -> knots [old price, new price before rounding], old ascending. */
  knots: Record<string, Array<[number, number]>>;
  /** Overlay ceilings for portions for two and for three or more. */
  forTwoCeiling: number;
  familyCeiling: number;
  /** Old (round 28) prices of base-menu dishes that share a size family with generated dishes, by dish id. */
  baseOld?: Record<string, number>;
}
export const PRICE_MAP = priceMapJson as unknown as PriceMap;

// ---------------------------------------------------------------- 1. kind for "other"
type Rule = [RegExp, DishKind];
/** A meal that carries its own bread or rice, or a "+" combo: thali or combo (a meal), whatever leads it. */
const MEAL =
  /\s\+\s|\bwith (?:\d+|two|three|four) |\bwith (?:jeera |steamed |plain |ghee |lemon )?rice\b|\bwith (?:beaten rice|phulka|rotis?|naan|parotta|porotta|chapati|kulcha|bhature|pav|puri|poori|appam|tingmo|rice and)\b|\b(?:combo|meals?|box|set|oota|thali|dawat|bhoj|dinner|lunch|breakfast|brunch|tiffin|for (?:one|two|three|four)|chawal|bhaat|bhata|parotta kurma|chapati kurma|puri sagu|poori sagu|puri chana|litti chokha|chole bhature|chole kulche|rajma chawal|ragi mudde|mudde)\b|^(?:[\w-]+ )?(?:appam|dosa|parotta|porotta|idiyappam|chapati|puttu|tingmo|rotti|roti|poi|sanna|sannas|pav|puri|poori|bhature|kulche|paratha|hoppers?|litti|rice|rice and curry)\s+with\b/;
const RULES: Rule[] = [
  // Sides first: they stay "other" (priced as sides).
  [/\b(?:raita|chutney|pickle|achar|sambol|toum|curd|kimchi(?! pancake)|coleslaw|add-on|extra|toppings|white butter|papad|salan|japanese pickles|pickled)\b/, "other"],
  [/\b(?:kottu|kothu|chilli parotta|stir-fry|stir fry)\b/, "dry_fry"],
  [/\b(?:don|donburi|oyakodon|kra pao|bibimbap)\b/, "bowl"],
  [/\b(?:rice paper rolls?|tostadas?)\b/, "roll"],
  [/\b(?:hot ?dog|corn dog|chicken dog|veg dog|dog trio|dog)\b/, "hot_dog"],
  [/\b(?:noodles?|chow ?mein|pad thai|pad see ew|char kway teow|mee goreng|yakisoba|ramen|ramyeon|japchae|thukpa|thenthuk|gyathuk|laksa|pho|bun bo hue|bun cha|udon|soba|tantanmen|mohinga|khow suey|hakka)\b/, "noodles"],
  [/\b(?:fried rice|nasi goreng|schezwan rice|triple schezwan)\b/, "fried_rice"],
  [/\b(?:linguine|tagliatelle|spaghetti|penne|fettuccine|lasagne|gnocchi|ravioli|mac and|mac\b|macaroni|pasta)\b/, "pasta"],
  [/\b(?:potstickers?|mandu|gyoza|dim ?sum|har gow|siu mai|dumplings?)\b/, "dumpling"],
  [/\b(?:banh mi|toastie|melt|sandwich|croque|pão|pao|bao|keema bun|pav)\b/, "sandwich"],
  [/\b(?:burrito|chimichanga|wrap|kimbap|taco|tacos|quesadilla|kathi|frankie)\b/, "roll"],
  [/\b(?:benedict|florentine|shakshuka|omelette|bhurji|kalakki|podimas|egg hoppers|egg poha|ghotala|egg atho|tamago)\b/, "egg"],
  [/\b(?:karaage|dakgangjeong|fried chicken|strips|popcorn chicken|wings)\b/, "fried_chicken"],
  [/\b(?:salad|fattoush|tabbouleh|som tam|larb|kosambari|usli)\b/, "salad"],
  [/\b(?:soup|minestrone|pozole|jjigae|shorba|rasam)\b/, "soup"],
  [/\b(?:chaat|golgappe|phuchka|pani ?puri|bhalla|ragda|jhalmuri|samosa chole|tikki chole|dahi)\b/, "chaat"],
  [/\b(?:pesarattu|adai)\b/, "dosa"],
  [/\b(?:don|donburi|oyakodon|bibimbap|mandi|nasi lemak|lamprais|chicken rice|tofu rice|bulgogi rice|basil chicken|risotto|steak|grilled chicken|grilled fish|doner box|stroganoff|shepherd'?s pie|galette|quiche|overnight oats|chia|fruit bowl|papaya|watermelon|feta bowl|mujaddara|falafel plate|hash)\b/, "bowl"],
  [/\b(?:kebab|kabab|tikka(?! masala)|satay|yakitori|sekuwa|seekh|tawook|taouk|al faham|grill|chops|ribs|kanti|shish|sukuti|choila|tabak maaz|samgyeopsal|shawarma|pathar ka gosht)\b/, "kebab"],
  [/\b(?:rotti|roti|rotla|paratha|kulcha|naan|phulka|rotli|bhakri|appam|hoppers|idiyappam|puttu|thalipeeth|sannas|amboli|ghavan|kadubu|girda|sheermal|kubbus|pita|manakish|focaccia|loaf|tingmo|poi|bread|breadsticks|pull-apart|croissant|pancake|pajeon)\b/, "bread"],
  [/\b(?:bath|pongal|upma|puliyogare|kuska|pulao|biryani rice|podi rice|pappu rice|ulavacharu rice|curd rice|lemon rice|vangi|bisi bele|tomato rice|ghee rice)\b/, "rice"],
  [/\b(?:dal|daal|dhal|pappu|dalma|dalcha|varan|kootu|sambar)\b/, "dal"],
  [/\b(?:65|555|pepper dry|fry|fried|vepudu|varuval|chukka|sukka|ghee roast|chilli (?:chicken|pork|fish|paneer|prawns?)|tempura|amritsari|apollo|devilled|butter garlic|stir-fry|kottu|kothu|chilli parotta|cafreal|recheado|kabiraji|paturi|thokku|ularthiyathu|kola urundai|agedashi|glazed tofu|fried cauliflower|kangkung|morning glory|asian greens|edamame)\b/, "dry_fry"],
  [/\b(?:bhaji|bhajiya|pakoda|pakora|bonda|punugulu|paniyaram|paddu|patra|pathrode|vadi|gota|fafda|khakhra|congress|nippattu|kodubale|mixture|nachos|wedges|fries|onion rings|corn|elote|croquettes?|arancini|bruschetta|danish|bun|maska|biscuit|toast|tteokbokki|rabokki|laphing|sha phaley|shapale|shapaley|samosa|kachori|tikki|poppers|hummus|baba ganoush|muhammara|labneh|falafel|guacamole|refried|poha|misal|usal|sev|khaman|khichu|khopra|handvo|dhokla|ambade|kadambuttu|kadala|ghugni|chura|jhal|piaji|lukhmi|bhaja|rissóis|rissois|fish cakes|corn cheese|kimchi pancake|pickle|cutlet|mozzarella)\b/, "snack"],
];
const SIDE_WORDS = /\b(?:raita|chutney|pickle|achar|sambol|toum|curd|coleslaw|add-on|extra|toppings|white butter|papad)\b/;
/** Kinds the seed's food-safety rules tie to an allergen (seed.ts WHEAT_KINDS / DAIRY_KINDS): never guessed. */
const PIZZA_NAMES = /\b(?:pizza|margherita|marinara|diavola|quattro formaggi|funghi|ortolana|pollo pesto|pepperoni|farmhouse slice|cheese slice|slice)\b/;

/** Kinds a dish served as a bread may keep (neer dosa, sheermal, buns); any other kind on a bread becomes "bread". */
const BREAD_COURSE_KINDS: ReadonlySet<string> = new Set(["bread", "dosa", "dessert_other"]);

/**
 * Round 36 (Werner, decision 0032): a real thali by name. Thali, meals ("South Indian Meals", "Kerala Meals Mini"),
 * bhojan, sadya, oota, bhoj and the Nepali thakali set are thalis. A "meal" (one) is a thali only when it is a plated
 * grain meal (rice, roti, mudde or millet on the plate), so "Himalayan Meal for Two" (momos, thenthuk) is a combo.
 */
const THALI_NAME = /\b(?:thalis?|meals|bhojan|bhojanam|sadya|sadhya|oota|bhoj|thakali set)\b/i;
const PLATED_GRAIN = /\b(?:rice|rotti|roti|chapati|phulka|mudde|millet|ragi|jowar)\b/i;

/**
 * "thali" for a real thali, else "combo". The meal check (a whole meal on its own, bread or rice included) is the
 * same for both; only "is this a thali" differs. Before round 36 every meal combo was "thali", so a Bun Maska Chai
 * Combo passed for a thali.
 */
export function thaliOrCombo(d: { name: string; description?: string }): "thali" | "combo" {
  if (THALI_NAME.test(d.name)) return "thali";
  if (/\bmeal\b/i.test(d.name) && PLATED_GRAIN.test(`${d.name} ${d.description ?? ""}`)) return "thali";
  return "combo";
}

/** The kind a dish should have. Dishes with kind "other" (or none) get one; a bread with a wrong kind becomes "bread". */
export function classifyKind(d: Pick<SeedDish, "name" | "course" | "kind" | "allergens" | "serves"> & { description?: string }): DishKind | undefined {
  // Round 29b (Carmack): an old wrong tag on a bread ("Tandoori Roti" was kind "kebab", a loaf was "sandwich") priced
  // it as that kind (₹30 roti -> ₹129). A dish served as a bread is a bread, unless it is a dosa or a sweet bread.
  if (d.course === "bread" && d.kind !== undefined && d.kind !== "other" && !BREAD_COURSE_KINDS.has(d.kind)) return "bread";
  if (d.kind === "thali") return thaliOrCombo(d);
  if (d.kind !== undefined && d.kind !== "other") return d.kind;
  const n = d.name.toLowerCase();
  if (d.course === "dessert") return "dessert_other";
  if (d.course === "drink") return "drink";
  if (PIZZA_NAMES.test(n) && d.allergens.includes("gluten") && !/\b(?:dog|garlic bread|cake)\b/.test(n)) return "pizza";
  if (d.course === "combo" || MEAL.test(n)) {
    if (/\b(?:grill|platter)\b/.test(n) && !/\bmezze\b/.test(n)) return "kebab";
    if (/\b(?:triple schezwan|fried rice)\b/.test(n)) return "fried_rice";
    if (/\bnasi lemak\b|\blamprais\b|\bmandi\b|\bdon\b|\bbibimbap\b/.test(n) && d.serves === 1) return "bowl";
    if (/\bmezze\b|\bfarsan\b|\bstrips and fries\b|\bbiscuit pack\b/.test(n)) return "snack";
    if (/\b(?:dog and fries|dog)\b/.test(n)) return "hot_dog";
    if (/\bslice\b/.test(n) && d.allergens.includes("gluten")) return "pizza";
    return thaliOrCombo(d);
  }
  if (d.course === "side" || SIDE_WORDS.test(n)) return "other";
  if (d.course === "bread") return "bread";
  // The side words (kimchi, salan) name a side only off the main course: "Kimchi Jjigae" is a soup, not a ₹169 side.
  for (const [re, k] of RULES) if (re.test(n) && !(k === "other" && d.course === "main")) return k;
  if (d.course === "starter") return "snack";
  if (d.course === "rice") return "rice";
  // José: price the remaining mains like a curry (they are: haleem, nihari, kosha mangsho, avial, shukto, gongura ...).
  return "curry";
}

// ---------------------------------------------------------------- 2. prices
/** Nice Indian menu endings: under ₹49 whole tens, then ...9, and from ₹500 ...49 or ...99. */
export function niceRound(p: number): number {
  if (p < 44) return Math.max(10, Math.round(p / 10) * 10);
  if (p < 49) return 49;
  if (p < 500) return Math.round((p + 1) / 10) * 10 - 1;
  return Math.round((p + 1) / 50) * 50 - 1;
}
/** The next nice price strictly above p. */
export function niceAbove(p: number): number {
  let q = niceRound(p);
  for (let step = 1; q <= p; step++) q = niceRound(p + step * (p < 500 ? 10 : 50));
  return q;
}
/** The nice price at or below p (for "under the parts"). */
export function niceAtOrBelow(p: number): number {
  let q = niceRound(p);
  for (let step = 1; q > p && step < 100; step++) q = niceRound(p - step * (p <= 500 ? 10 : 50));
  return Math.max(10, q);
}

/** Kinds a side may keep for pricing: their own bands are side-sized (fries at ₹99, a vada, a cup of soup). */
const SIDE_KEEPS_KIND: ReadonlySet<string> = new Set(["snack", "vada", "chaat", "soup", "bread"]);

/** The pricing group of a single-serve dish: its kind, "side" for kind other, "combo_for_1" for a combo. */
export function priceGroup(d: Pick<SeedDish, "course" | "serves" | "kind">): string | undefined {
  if (d.serves > 1) return undefined;
  if (d.course === "combo") return "combo_for_1";
  return singleGroup(d);
}
/**
 * The group a dish is priced in per person: "bread" for anything served as a bread, "side" for kind other and for a
 * side of a main kind (a side Caesar salad is not a ₹189 main), else its kind. Fries and other snacks served as a
 * side keep the snack band. Course wins over kind (round 29b): a ₹30 roti tagged kebab became ₹129.
 */
export function singleGroup(d: Pick<SeedDish, "course" | "kind">): string {
  if (d.course === "bread") return "bread";
  if (!d.kind || d.kind === "other") return "side";
  if (d.course === "side" && !SIDE_KEEPS_KIND.has(d.kind)) return "side";
  // Round 36: a combo is priced exactly as it was when it was labelled "thali" (only the label changed).
  if (d.kind === "combo") return "thali";
  return d.kind;
}

function interp(knots: ReadonlyArray<readonly [number, number]>, x: number): number {
  const n = knots.length;
  if (!n) return x;
  if (x <= knots[0]![0]) return knots[0]![1] * (n > 1 ? 1 : x / knots[0]![0]);
  if (x >= knots[n - 1]![0]) {
    // Beyond the last known price: keep the top's ratio (still monotone).
    const [xo, yo] = knots[n - 1]!;
    return (yo * x) / xo;
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (knots[mid]![0] <= x) lo = mid;
    else hi = mid;
  }
  const [x0, y0] = knots[lo]!, [x1, y1] = knots[hi]!;
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** New price, unrounded and unclamped, for one dish priced in `group` from its old price. */
export function mapPrice(group: string, oldRupees: number, map: PriceMap = PRICE_MAP): number {
  const k = map.knots[group];
  return k ? interp(k, oldRupees) : oldRupees;
}

function clampNice(p: number, b: Bracket | undefined): number {
  let q = niceRound(p);
  if (b) {
    const lo = niceRound(b.floor) < b.floor ? niceAbove(b.floor) : niceRound(b.floor);
    const hi = niceAtOrBelow(b.ceiling);
    q = Math.min(hi, Math.max(lo, q));
  }
  return q;
}

/** A dish's base name: the name without size or variant brackets and "for two"-style tails. */
export function baseName(name: string): string {
  let s = name;
  for (let i = 0; i < 3; i++) s = s.replace(/\s*\([^)]*\)\s*$/, "");
  s = s.replace(/,\s*(?:two|three|four|pair)\s*$/i, "").replace(/\s+(?:for (?:one|two|three|four)|single|small|large|mini|pair)\s*$/i, "");
  return s.trim().toLowerCase();
}

/** Size-family key: kind and base name. */
export function familyKey(d: Pick<SeedDish, "kind" | "name">): string {
  return `${d.kind ?? ""}|${baseName(d.name)}`;
}

/** The parts a combo names ("Aloo Matar with 2 Butter Naan" -> [Aloo Matar x1, Butter Naan x2]). */
export function comboParts(name: string): Array<{ name: string; qty: number }> {
  const s = name.replace(/\s*\((?:jain|veg|chicken|egg)\)\s*$/i, "");
  const raw = s.split(/\s+\+\s+|\s+with\s+|\s+and\s+(?=\d|[A-Z])/);
  if (raw.length < 2) return [];
  return raw.map((p) => {
    const m = /^(\d+|two|three|four)\s+(.*)$/i.exec(p.trim());
    const words: Record<string, number> = { two: 2, three: 3, four: 4 };
    if (!m) return { name: p.trim().toLowerCase(), qty: 1 };
    const q = /^\d+$/.test(m[1]!) ? Number(m[1]) : words[m[1]!.toLowerCase()]!;
    // "2 Butter Naan" on a menu that sells "Butter Naan"; "2 Idli" where the menu sells "Idli (2 pcs)" is not matched.
    return { name: m[2]!.trim().toLowerCase(), qty: q };
  });
}

/**
 * Reprices one kitchen's dishes (old prices in, new prices out; same order, same objects shallow-copied).
 * `context` is the rest of the kitchen's menu already at new prices (for the generated dishes: the base menu):
 * it keeps combos under their parts and sizes in order across the base and generated menus.
 */
export function repriceKitchen(dishes: readonly SeedDish[], map: PriceMap = PRICE_MAP, context: readonly SeedDish[] = []): SeedDish[] {
  const out = dishes.map((d) => {
    const kind = classifyKind(d);
    return kind && kind !== d.kind ? { ...d, kind } : { ...d };
  });
  // Families of sizes: same base name and kind in this kitchen. A base-menu dish in `context` whose old price the
  // map remembers (map.baseOld) joins its family at its new, fixed price, so generated sizes line up with it.
  type Member = { old: number; serves: number; idx?: number; fixed?: number };
  const fam = new Map<string, Member[]>();
  const join = (d: SeedDish, m: Member) => {
    const k = familyKey(d);
    let f = fam.get(k);
    if (!f) fam.set(k, (f = []));
    f.push(m);
  };
  const old = dishes.map((d) => d.priceRupees);
  out.forEach((d, i) => join(d, { old: old[i]!, serves: d.serves, idx: i }));
  for (const c of context) {
    const o = map.baseOld?.[c.id];
    if (o !== undefined && fam.has(familyKey(c))) join(c, { old: o, serves: c.serves, fixed: c.priceRupees });
  }
  const priced = new Array<number>(out.length);
  /** One dish on its own: its group's map, or per person as a single of its kind. */
  const own = (i: number): number => {
    const d = out[i]!;
    const g = priceGroup(d);
    if (g) return clampNice(mapPrice(g, old[i]!, map), map.brackets[g]);
    const per = old[i]! / d.serves;
    const single = singleGroup(d);
    const ratio = mapPrice(single, per, map) / per;
    const ceil = d.serves === 2 ? map.forTwoCeiling : map.familyCeiling;
    return Math.min(niceAtOrBelow(ceil), niceRound(old[i]! * ratio));
  };
  for (const f of fam.values()) {
    if (f.length === 1) {
      if (f[0]!.idx !== undefined) priced[f[0]!.idx] = own(f[0]!.idx);
      continue;
    }
    // Fewest people first, then cheapest. The first is priced on its own (or a fixed base dish leads); the others keep
    // their old ratio to the nearest fixed or anchor price; then a bigger or dearer size always costs more.
    const order = [...f].sort((a, b) => a.serves - b.serves || a.old - b.old || (a.fixed !== undefined ? -1 : 0) - (b.fixed !== undefined ? -1 : 0) || (a.idx ?? -1) - (b.idx ?? -1));
    const refs = order.filter((m) => m.fixed !== undefined);
    const p = order.map((m) => m.fixed);
    if (!refs.length) {
      const a = order[0]!;
      p[0] = own(a.idx!);
      refs.push({ ...a, fixed: p[0] });
    }
    order.forEach((m, k) => {
      if (p[k] !== undefined) return;
      const ref = refs.reduce((best, r) => (Math.abs(Math.log(r.old / m.old)) < Math.abs(Math.log(best.old / m.old)) ? r : best));
      let v = niceRound((ref.fixed! * m.old) / ref.old);
      const g = priceGroup(out[m.idx!]!);
      const br = g ? map.brackets[g] : undefined;
      if (br && v > br.ceiling) v = niceAtOrBelow(br.ceiling);
      p[k] = v;
    });
    // Up: more people, or dearer before => dearer now; same old price and people => same price.
    const same = (x: Member, y: Member) => x.old === y.old && x.serves === y.serves;
    for (let k = 1; k < order.length; k++) {
      if (order[k]!.fixed !== undefined) continue;
      if (same(order[k]!, order[k - 1]!)) p[k] = p[k - 1];
      else if (p[k]! <= p[k - 1]!) p[k] = niceAbove(p[k - 1]!);
    }
    // Down: never at or above a dearer fixed size.
    for (let k = order.length - 2; k >= 0; k--) {
      if (order[k]!.fixed !== undefined || same(order[k]!, order[k + 1]!)) continue;
      if (p[k]! >= p[k + 1]!) p[k] = Math.max(k ? niceAbove(p[k - 1]!) : 10, niceAtOrBelow(p[k + 1]! - 1));
    }
    order.forEach((m, k) => {
      if (m.idx !== undefined) priced[m.idx] = p[k]!;
    });
  }
  out.forEach((d, i) => (d.priceRupees = priced[i]!));
  // Combos never cost more than their parts bought separately here (then 10% under the parts).
  const byName = new Map<string, number>();
  for (const d of [...context, ...out]) if (d.course !== "combo") {
    const k = d.name.toLowerCase();
    if (!byName.has(k) || byName.get(k)! > d.priceRupees) byName.set(k, d.priceRupees);
  }
  for (const d of out) {
    if (d.course !== "combo" && !MEAL.test(d.name.toLowerCase())) continue;
    const parts = comboParts(d.name);
    if (parts.length < 2) continue;
    let sum = 0;
    let all = true;
    for (const p of parts) {
      const v = byName.get(p.name);
      if (v === undefined) (all = false);
      else sum += v * p.qty;
    }
    if (all && d.priceRupees >= sum) d.priceRupees = niceAtOrBelow(sum * 0.9);
  }
  return out;
}
