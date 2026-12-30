// Round 27 (Werner): the dish generator. 100,000 new dishes for the existing 148 Koramangala kitchens,
// built from José's food parts (docs/design/0021-menu-1-lakh.md, seed/recipes/menu-1-lakh.json).
//
// 1. Enumerate every dish each food family can make: a template's slots filled from its part pools,
//    no-silly-pairs rules (onlyWith / never), name and description from the template patterns.
//    allergens = union of parts (+ template), diet = strictest part, Jain only when every part is
//    Jain-ok. Then the round-22 food-truth lint (lint.ts, a port of menu-r22/core.py) on every dish.
//    This is a line-for-line port of scripts/menu-1-lakh/build.py enumerate_family(), so the same
//    16,361 dishes come out (scripts/menu-gen/crosscheck.ts compares the two).
// 2. Per kitchen: only its own families (plus the capped drinks / desserts a kitchen of its kind has),
//    only the diets it sells, never a name already on its menu; then pick exactly newDishes of them,
//    round-robin across templates (shuffled by a hash of the kitchen id), with the size-variant, non-veg
//    and Jain shares from the plan. Never more than 65% of the kitchen's options (the plan's capacity).
// 3. Seed fields: id dsh_<kitchen prefix>-r27-<slug>, photo placeholder (no images: colour + icon),
//    modest sample ratings and low order counts (proven favourites stay on top), mango and jackfruit
//    dishes unavailable (December).
// 4. Round 29: José's price brackets (reprice.ts, docs/design/0022-price-brackets.md): kind "other" gets a real kind
//    and every price moves through the fixed per-category map in seed/recipes/price-map.json. The recipe prices
//    above stay as they were (they rank the dishes); `raw` in GeneratedDetail keeps them.
//
// 5. Round 30: every generated dish gets `madeFrom` and the honest breakfast / high_fibre tags, and a wheat
//    dish declares gluten (made-from.ts). Then ~180 Indian breakfast dishes (breakfast.ts,
//    seed/recipes/breakfast-r30.json) are appended to the kitchens that cook them.
//
// Pure and deterministic: no Math.random, no clock. ./manifest.json pins the output.
import { createHash } from "node:crypto";
import recipeJson from "../../seed/recipes/menu-1-lakh.json" with { type: "json" };
import type { Allergen, SeedDish, SeedRestaurantsFile } from "../types.ts";
import type { GeneratedDishes } from "./compose.ts";
import { FRIED_HEAVY, lintDish, rupees } from "./lint.ts";
import { repriceKitchen } from "./reprice.ts";
import { baseName as breakfastBaseName, breakfastDishes } from "./breakfast.ts";
import { retagDish } from "./made-from.ts";

/** Bump when the output changes on purpose (then rewrite manifest.json). 7: round 36, kind "combo" (decision 0032). */
export const GENERATOR_VERSION = 7;

type PartDiet = "vegan" | "veg" | "egg" | "non_veg";
interface Part {
  id: string;
  name: string;
  phrase: string;
  allergens: Allergen[];
  diet: PartDiet;
  jain: boolean;
  spice: number;
  price: number;
  tags?: string[];
  onlyWith?: Record<string, string[]>;
  never?: Record<string, string[]>;
  needs?: string;
  serves?: number;
  priceMult?: number;
  portion?: string;
  kind?: string;
  course?: string;
  crust?: string;
  size?: string;
}
interface Template {
  id: string;
  kind: string;
  course: string;
  name: string;
  slots: string[];
  pools: Record<string, string>;
  base: number;
  portion?: string;
  jainVariant?: boolean;
  desc: string[];
  tags?: string[];
  serves?: number;
  diet?: PartDiet;
  al?: string;
  eggUnlessEggless?: boolean;
}
interface Family {
  pools: Record<string, Part[]>;
  templates: Template[];
}
export interface KitchenPlan {
  id: string;
  families: string[];
  nonVeg: boolean;
  egg: boolean;
  veganOnly: boolean;
  jainOnly: boolean;
  jainShare: number;
  nonVegShare: number;
  needs: string[];
  crusts: string[];
  blockTemplates: Record<string, string[]>;
  addOns: Record<string, string[]>;
  addOnCap: number;
  capacity: number;
  sizeVariantShareMax: number;
  newDishes: number;
}
interface Recipe {
  families: Record<string, Family>;
  restaurants: KitchenPlan[];
}
export const RECIPE = recipeJson as unknown as Recipe;

/** One enumerated dish, before it is placed in a kitchen. */
export interface Built {
  name: string;
  description: string;
  priceRupees: number;
  diet: "veg" | "egg" | "non_veg";
  jain: boolean;
  spiceLevel: number;
  allergens: Set<Allergen>;
  serves: number;
  course: string;
  kind: string;
  tags: string[];
  portion?: string;
  needs: string[];
  family: string;
  template: string;
  vegan: boolean;
  crust?: string;
  size?: string;
  /** The parts this dish is made of, and its template's own allergens (for the safety tests). */
  parts: readonly Part[];
  templateAllergens: ReadonlySet<Allergen>;
}

const AL: Record<string, Allergen> = { G: "gluten", D: "dairy", E: "egg", P: "peanut", T: "tree_nut", S: "soy", Z: "sesame", M: "mustard", F: "fish", H: "shellfish" };
export const ALLERGEN_ORDER: readonly Allergen[] = ["gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish"];
const RANK: Record<PartDiet, number> = { vegan: 0, veg: 1, egg: 2, non_veg: 3 };
const OUT = ["veg", "veg", "egg", "non_veg"] as const;

// ---------------------------------------------------------------- names and descriptions (build.py)
function subst(s: string, names: Record<string, string>): string {
  for (let i = 0; i < 3; i++) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in names ? names[k]! : m));
  return s;
}

function clean(s: string): string {
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/\s+([,.:;)])/g, "$1");
  s = s.replace(/\(\s+/g, "(");
  s = s.replace(/,\s*,/g, ",");
  s = s.replace(/,\s*\./g, ".");
  s = s.replace(/\.\s*\./g, ".");
  s = s.replace(/:\s*\./g, ".");
  s = s.replace(/\ba ([AEIOU])/g, "an $1");
  s = s.replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
  return s;
}

function renderDesc(pat: string, combo: Record<string, Part>): string {
  const phr: Record<string, string> = {};
  const nm: Record<string, string> = {};
  for (const [s, p] of Object.entries(combo)) (phr[s] = p.phrase), (nm[s] = p.name);
  let out = clean(
    pat.replace(/\{([\w.]+)(\|([^}]*))?\}/g, (_m, key: string, _g2: string | undefined, fb: string | undefined) => {
      if (key.includes(".")) {
        const [s, attr] = key.split(".") as [string, string];
        return " " + (attr === "lname" ? (nm[s] ?? "").toLowerCase() : (nm[s] ?? "")) + " ";
      }
      let v = phr[key] ?? "";
      v = v.replace(/\{(\w+)\}/g, (_mm, k: string) => phr[k] || (nm[k] ?? "").toLowerCase());
      if (!v) return " " + (fb ?? "") + " ";
      return " " + v + " ";
    }),
  );
  if (out && !".!?".includes(out[out.length - 1]!)) out += ".";
  return out;
}

function compatible(combo: Record<string, Part>): boolean {
  for (const p of Object.values(combo)) {
    for (const [s2, ids] of Object.entries(p.onlyWith ?? {})) if (combo[s2] && !ids.includes(combo[s2]!.id)) return false;
    for (const [s2, ids] of Object.entries(p.never ?? {})) if (combo[s2] && ids.includes(combo[s2]!.id)) return false;
  }
  return true;
}

/** Python's `" ".join(...)`-free helpers: rstrip(". "). */
function rstripDotSpace(s: string): string {
  let e = s.length;
  while (e > 0 && (s[e - 1] === "." || s[e - 1] === " ")) e--;
  return s.slice(0, e);
}

/** core.fit: add sentences while the description stays within 160 characters. */
function fit(desc: string, ...extras: string[]): string {
  for (const e of extras) if (e && desc.length + 1 + e.length <= 160) desc = desc + " " + e;
  return desc;
}

function md5Mod(s: string, n: number, k: number): number {
  const h = BigInt("0x" + createHash("md5").update(s, "utf8").digest("hex"));
  return Number((h + BigInt(k)) % BigInt(n));
}

function* product(lists: Part[][]): Generator<Part[]> {
  const n = lists.length;
  if (lists.some((l) => l.length === 0)) return;
  const ix = new Array<number>(n).fill(0);
  for (;;) {
    yield ix.map((i, s) => lists[s]![i]!);
    let s = n - 1;
    while (s >= 0 && ++ix[s]! === lists[s]!.length) (ix[s] = 0), s--;
    if (s < 0) return;
  }
}

function* enumerateFamily(fk: string, fam: Family): Generator<Built> {
  for (const t of fam.templates) {
    const slots = t.slots;
    const lists = slots.map((s) => fam.pools[t.pools[s]!]!);
    for (const parts of product(lists)) {
      const combo: Record<string, Part> = {};
      slots.forEach((s, i) => (combo[s] = parts[i]!));
      if (!compatible(combo)) continue;
      const names: Record<string, string> = {};
      for (const s of slots) names[s] = combo[s]!.name;
      const name = clean(subst(t.name, names));
      if (!name) continue;
      const tAl = new Set<Allergen>([...(t.al ?? "")].filter((c) => c in AL).map((c) => AL[c]!));
      const al = new Set<Allergen>(tAl);
      for (const p of parts) for (const a of p.allergens) al.add(a);
      let rank = Math.max(...parts.map((p) => RANK[p.diet]), RANK[t.diet ?? "vegan"]);
      if (t.eggUnlessEggless && combo.egg?.id === "none") (al.add("egg"), (rank = Math.max(rank, 2)));
      if ((t.al ?? "").toLowerCase().includes("egg") || (t.al ?? "").includes("E")) rank = Math.max(rank, 2);
      const sp = parts.map((p) => p.spice);
      const spice = Math.max(0, Math.min(4, Math.max(...sp) + Math.min(0, Math.min(...sp))));
      let mult = 1.0;
      for (const p of parts) mult *= p.priceMult ?? 1.0;
      const price = (t.base + parts.reduce((a, p) => a + p.price, 0)) * mult;
      const serves = Math.max(...parts.map((p) => p.serves ?? 1), t.serves ?? 1);
      let portion = t.portion;
      let course = t.course;
      let kind = t.kind;
      const extra: { crust?: string; size?: string } = {};
      for (const p of parts) {
        if (p.portion !== undefined) portion = p.portion;
        if (p.course !== undefined) course = p.course;
        if (p.kind !== undefined) kind = p.kind;
        if (p.crust !== undefined) extra.crust = p.crust;
        if (p.size !== undefined) extra.size = p.size;
      }
      let tags = [...(t.tags ?? [])];
      for (const p of parts) tags.push(...(p.tags ?? []).filter((x) => x));
      if (parts.some((p) => p.tags?.includes("sweet")) && course === "main") course = "dessert";
      tags = [...new Set(tags)];
      const needs = [...new Set(parts.filter((p) => p.needs).map((p) => p.needs!))].sort();
      const opts = t.desc.map((_, k) => renderDesc(t.desc[md5Mod(name, t.desc.length, k)]!, combo));
      let desc = opts.find((x) => x.length <= 160);
      if (desc === undefined) desc = opts.reduce((a, b) => (b.length < a.length ? b : a));
      const base: Built = {
        name, description: desc, priceRupees: rupees(price), diet: OUT[rank]!, jain: false, spiceLevel: spice, allergens: al, serves,
        course, kind, tags, portion, needs, family: fk, template: t.id, vegan: rank === 0, ...extra,
        parts, templateAllergens: tAl,
      };
      if (rank === 0 && !tags.includes("vegan")) base.tags = [...tags, "vegan"];
      const allJain = parts.every((p) => p.jain) && rank <= 1;
      if (allJain && /\bJain\b/.test(name)) (base.jain = true), (base.tags = [...base.tags, "jain"]);
      yield base;
      if (allJain && t.jainVariant && !/\bJain\b/.test(name)) {
        yield {
          ...base, name: name + " (Jain)", jain: true, tags: [...base.tags, "jain"],
          description: fit(rstripDotSpace(desc) + ".", "Jain: no onion, garlic or root vegetables."),
        };
      }
    }
  }
}

function lightOk(d: Built): Built {
  if (!d.tags.includes("light")) return d;
  if (d.serves > 2 || d.tags.includes("party") || FRIED_HEAVY.test(d.name) || ["cake", "pastry", "cheesecake", "brownie", "pizza"].includes(d.kind))
    d.tags = d.tags.filter((x) => x !== "light");
  return d;
}

let ALL: Map<string, Map<string, Built>> | undefined;
/** Every dish each family can make, lint-clean, first of each name kept (build.py's ALL). */
export function allFamilyDishes(): Map<string, Map<string, Built>> {
  if (ALL) return ALL;
  ALL = new Map();
  for (const [fk, fam] of Object.entries(RECIPE.families)) {
    const seen = new Map<string, Built>();
    for (let d of enumerateFamily(fk, fam)) {
      d = lightOk(d);
      if (seen.has(d.name)) continue;
      if (lintDish(d, fk).length) continue;
      seen.set(d.name, d);
    }
    ALL.set(fk, seen);
  }
  return ALL;
}

// ---------------------------------------------------------------- per kitchen
/**
 * Round 27 (Werner, for José to confirm): templates that belong to one cuisine only. The plan gave the
 * shared japanese_korean family's sushi template to Korean kitchens too, so "sushi" found Kimchi Maki at
 * Seoul Pocha (ai/agent/test/round10.test.ts). Sushi stays with kitchens that list Japanese or sushi.
 */
const CUISINE_ONLY: Record<string, readonly string[]> = { "japanese_korean/sushi": ["japanese", "sushi"] };
const CUISINES = new Map<string, readonly string[]>();
export function setKitchenCuisines(base: SeedRestaurantsFile): void {
  for (const r of base.restaurants) CUISINES.set(r.id, r.cuisines);
}

function allowed(d: Built, p: KitchenPlan): boolean {
  const only = CUISINE_ONLY[`${d.family}/${d.template}`];
  if (only && !(CUISINES.get(p.id) ?? []).some((c) => only.includes(c))) return false;
  if (d.diet === "non_veg" && !p.nonVeg) return false;
  if (d.diet === "egg" && !p.egg) return false;
  if (p.veganOnly && !d.vegan) return false;
  if (p.jainOnly && !d.jain) return false;
  if (d.jain && p.jainShare === 0 && !p.jainOnly) return false;
  if (d.needs.some((n) => !p.needs.includes(n))) return false;
  if (d.crust && !p.crusts.includes(d.crust)) return false;
  if ((p.blockTemplates[d.family] ?? []).includes(d.template)) return false;
  return true;
}

/** build.py candidates(): the kitchen's own-family dishes, and its add-on (drinks, desserts) dishes. */
export function kitchenCandidates(p: KitchenPlan, existingNames: ReadonlySet<string>): { main: Built[]; extra: Built[] } {
  const all = allFamilyDishes();
  const main = new Map<string, Built>();
  const extra = new Map<string, Built>();
  for (const fk of p.families)
    for (const [n, d] of all.get(fk) ?? []) if (!existingNames.has(n.toLowerCase()) && !main.has(n) && allowed(d, p)) main.set(n, d);
  for (const [fk, ts] of Object.entries(p.addOns))
    for (const [n, d] of all.get(fk) ?? [])
      if (ts.includes(d.template) && !existingNames.has(n.toLowerCase()) && !main.has(n) && !extra.has(n) && allowed(d, p)) extra.set(n, d);
  return { main: [...main.values()], extra: [...extra.values()] };
}

/** build.py capacity: the kitchen's options. */
export function kitchenCapacity(p: KitchenPlan, c: { main: Built[]; extra: Built[] }): number {
  return c.main.length + Math.min(c.extra.length, Math.trunc(p.addOnCap / 0.65));
}

export const SIZE_RE = /\s*\((Half|Full|Family|Family Pack|Party Handi|Mini Handi|Regular|Large|Quarter|\d+ ?(pcs|g|kg|ml|L|inch)|Box of \d+|1 pc|Cup|Flask[^)]*|Double Decker|1 Scoop|2 Scoops)\)/;

/** Deterministic 32-bit hash (FNV-1a) for shuffles and sample numbers. */
function fnv(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Picks exactly p.newDishes: round-robin over templates (each template's dishes shuffled by a hash of
 * kitchen id + name), add-ons capped at addOnCap, size variants at sizeVariantShareMax, non-veg within
 * 10 points of today's share, Jain at least today's share where the kitchen has Jain options.
 */
export function pickForKitchen(p: KitchenPlan, c: { main: Built[]; extra: Built[] }): Built[] {
  const N = p.newDishes;
  const extra = c.extra.slice(0, p.addOnCap);
  const groups = new Map<string, Built[]>();
  for (const d of [...c.main, ...extra]) {
    const k = `${d.family}/${d.template}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = []));
    g.push(d);
  }
  const queues = [...groups.values()].map((g) => g.map((d) => ({ d, h: fnv(`${p.id}|${d.name}`) })).sort((a, b) => a.h - b.h || (a.d.name < b.d.name ? -1 : 1)).map((x) => x.d));
  // A size variant is a dish whose base dish (name without "(Half)", "(10 pcs)", "(1 kg)") is already on
  // the list: build.py counts sizes the same way (distinct bases + capped extra sizes).
  const baseOf = (d: Built) => d.name.replace(SIZE_RE, "");
  const sizeMax = Math.floor(p.sizeVariantShareMax * N);
  const nvMax = p.nonVeg ? Math.floor(Math.min(1, p.nonVegShare + 0.1) * N) : 0;
  const nvMin = p.nonVeg ? Math.ceil(Math.max(0, p.nonVegShare - 0.1) * N) : 0;
  const jainMin = Math.ceil(p.jainShare * N);
  const picked: Built[] = [];
  const taken = new Set<Built>();
  const bases = new Set<string>();
  let sizes = 0, nv = 0, jain = 0;
  // Pass 1 keeps every share; later passes relax the softest rules first, so the count is always exact.
  for (const strict of [3, 2, 1, 0]) {
    let progress = true;
    while (picked.length < N && progress) {
      progress = false;
      for (const q of queues) {
        if (picked.length >= N) break;
        const left = N - picked.length;
        const ok = (d: Built) => {
          if (taken.has(d)) return false;
          const isNv = d.diet === "non_veg";
          if (strict >= 1 && sizes >= sizeMax && bases.has(baseOf(d))) return false;
          if (strict >= 2 && isNv && nv >= nvMax) return false;
          if (strict >= 2 && !isNv && nvMin - nv >= left) return false;
          if (strict >= 3 && !d.jain && jainMin - jain >= left) return false;
          return true;
        };
        // Keep pace with the shares as we go (not all at the end): prefer what the list is short of.
        const at = picked.length + 1;
        const wantJain = jain < (jainMin * at) / N;
        const wantNv = nv < (nvMin * at) / N ? true : nv + 1 > (nvMax * at) / N ? false : undefined;
        const fresh = (d: Built) => !bases.has(baseOf(d));
        const prefs: Array<(d: Built) => boolean> = [
          (d) => (!wantJain || d.jain) && (wantNv === undefined || (d.diet === "non_veg") === wantNv) && fresh(d),
          (d) => (!wantJain || d.jain) && (wantNv === undefined || (d.diet === "non_veg") === wantNv),
          (d) => (wantNv === undefined || (d.diet === "non_veg") === wantNv) && fresh(d),
          fresh,
          () => true,
        ];
        // Preferences look a little way down the queue (keeps the spread and the build fast); the last looks at all.
        let i = -1;
        for (let k = 0; k < prefs.length && i < 0; k++) {
          const lim = k === prefs.length - 1 ? q.length : Math.min(q.length, 48);
          for (let j = 0; j < lim; j++) if (ok(q[j]!) && prefs[k]!(q[j]!)) {
            i = j;
            break;
          }
        }
        if (i < 0) continue;
        const d = q[i]!;
        q.splice(i, 1);
        taken.add(d);
        picked.push(d);
        if (bases.has(baseOf(d))) sizes++;
        else bases.add(baseOf(d));
        if (d.diet === "non_veg") nv++;
        if (d.jain) jain++;
        progress = true;
      }
    }
  }
  // Menu order: by family and template as José lists them, so a kitchen's new dishes read in sections.
  const order = new Map([...groups.keys()].map((k, i) => [k, i]));
  return picked.sort((a, b) => order.get(`${a.family}/${a.template}`)! - order.get(`${b.family}/${b.template}`)! || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

const SEASONAL_OFF = /\b(mango|mangoes|aam|aamras|jackfruit|kathal|chakka)\b/i;

function slug(s: string): string {
  return s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "none";
}

/** Each kitchen's id prefix: its most used dish-id prefix that no other kitchen uses (else its own slug). */
function kitchenPrefixes(base: SeedRestaurantsFile): Map<string, string> {
  const owners = new Map<string, Set<string>>();
  const counts = new Map<string, Map<string, number>>();
  for (const r of base.restaurants) {
    const m = new Map<string, number>();
    for (const d of r.dishes) {
      const pre = d.id.slice(4).split("-")[0]!;
      m.set(pre, (m.get(pre) ?? 0) + 1);
      let o = owners.get(pre);
      if (!o) owners.set(pre, (o = new Set()));
      o.add(r.id);
    }
    counts.set(r.id, m);
  }
  const out = new Map<string, string>();
  for (const r of base.restaurants) {
    const own = [...counts.get(r.id)!].filter(([pre]) => owners.get(pre)!.size === 1).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    // A kitchen whose only prefix is shared (green-grain-bowls and griddle-and-grind both use "ggb"): the
    // shared prefix plus the first free digit, so every new id still names one kitchen.
    let pre = own[0]?.[0];
    if (!pre) {
      const shared = [...counts.get(r.id)!.keys()][0] ?? "k";
      for (let k = 2; !pre; k++) if (!owners.has(`${shared}${k}`)) pre = `${shared}${k}`;
      owners.set(pre, new Set([r.id]));
    }
    out.set(r.id, pre);
  }
  return out;
}

/** A Built dish as a seed dish of kitchen `rid`. */
function toSeed(d: Built, rid: string, prefix: string): SeedDish {
  const id = `dsh_${prefix}-r27-${slug(d.name)}`;
  const h = fnv(id);
  const out: SeedDish = {
    id,
    name: d.name,
    description: d.description,
    priceRupees: d.priceRupees,
    diet: d.diet,
    jain: d.jain,
    spiceLevel: d.spiceLevel as SeedDish["spiceLevel"],
    allergens: ALLERGEN_ORDER.filter((a) => d.allergens.has(a)),
    serves: d.serves,
    course: d.course as SeedDish["course"],
    kind: d.kind as SeedDish["kind"],
    tags: d.tags,
    ...(d.portion ? { portion: d.portion } : {}),
    ...(d.crust ? { crust: d.crust as SeedDish["crust"] } : {}),
    ...(d.size ? { size: d.size as SeedDish["size"] } : {}),
    photo: { placeholder: true, alt: d.name },
    // Out of season in December (Steve): mango and jackfruit dishes are listed but not orderable.
    available: !SEASONAL_OFF.test(d.name),
    // Sample trust data, kept modest so today's proven favourites lead: 3.6-4.1 stars, few ratings, few orders.
    rating: 3.6 + (h % 6) / 10,
    ratingCount: 4 + ((h >>> 8) % 37),
    ordersThisWeek: (h >>> 16) % 9,
  };
  out.rating = Math.round(out.rating! * 10) / 10;
  void rid;
  return out;
}

/** Per kitchen: the generated seed dishes and, in the same order, what each was built from (for tests and tools). */
export interface GeneratedDetail {
  plan: KitchenPlan;
  /** The kitchen's options (build.py capacity) after its own rules. */
  capacity: number;
  /** How many dishes it got: plan.newDishes, unless the 65% rule moved some (see generateDetailed). */
  target: number;
  /**
   * seed: as served (round 29 prices and kind, round 30 madeFrom, tags and gluten); raw: as built, at the
   * recipe's own (round 27) price and kind, without the round-30 additions.
   */
  dishes: Array<{ seed: SeedDish; built: Built; raw: SeedDish }>;
  /** Round 30: the breakfast dishes appended after the round-27 ones (breakfast.ts). */
  breakfast: SeedDish[];
}

let MEMO: { base: SeedRestaurantsFile; out: GeneratedDishes; detail: Map<string, GeneratedDetail> } | undefined;

export function generateDetailed(base: SeedRestaurantsFile): Map<string, GeneratedDetail> {
  if (MEMO && MEMO.base === base) return MEMO.detail;
  const plans = new Map(RECIPE.restaurants.map((p) => [p.id, p]));
  const prefixes = kitchenPrefixes(base);
  setKitchenCuisines(base);
  const out: Record<string, SeedDish[]> = {};
  const detail = new Map<string, GeneratedDetail>();
  const work: Array<{ r: (typeof base.restaurants)[number]; p: KitchenPlan; c: ReturnType<typeof kitchenCandidates>; cap: number; target: number }> = [];
  for (const r of base.restaurants) {
    const p = plans.get(r.id);
    if (!p || !p.newDishes) continue;
    const c = kitchenCandidates(p, new Set(r.dishes.map((d) => d.name.toLowerCase())));
    const cap = kitchenCapacity(p, c);
    work.push({ r, p, c, cap, target: p.newDishes });
  }
  // Never more than 65% of a kitchen's options. Where a rule here took options away (CUISINE_ONLY: the Korean
  // kitchens lost sushi), the dishes over 65% move to kitchens that share a food family and have room, first
  // come in menu order, so the total stays exactly 100,000. Then any kitchen with room.
  let spare = 0;
  for (const w of work) {
    const max = Math.floor(0.65 * w.cap);
    if (w.target > max) (spare += w.target - max), (w.target = max);
  }
  for (const pass of [0, 1]) {
    for (const w of work) {
      if (!spare) break;
      const shares = work.some((o) => o.p.newDishes > o.target && o.p.families.some((f) => w.p.families.includes(f)));
      if (pass === 0 && !shares) continue;
      const room = Math.floor(0.65 * w.cap) - w.target;
      const add = Math.min(room, spare);
      if (add > 0) (w.target += add), (spare -= add);
    }
  }
  for (const { r, p, c, cap, target } of work) {
    const picked = pickForKitchen({ ...p, newDishes: target }, c);
    const raws = picked.map((built) => toSeed(built, r.id, prefixes.get(r.id)!));
    // Round 29: José's price brackets and real kinds for "other" (reprice.ts); the base menu is the context
    // that keeps a generated combo under its parts. Round 30: madeFrom, breakfast / high_fibre, gluten.
    const seeds = repriceKitchen(raws, undefined, r.dishes).map((s) => retagDish(s));
    const dishes = picked.map((built, i) => ({ seed: seeds[i]!, built, raw: raws[i]! }));
    out[r.id] = dishes.map((x) => x.seed);
    detail.set(r.id, { plan: p, capacity: cap, target, dishes, breakfast: [] });
  }
  // Round 30: breakfast dishes, after each kitchen's round-27 dishes, never a name the kitchen already has.
  const names = new Map(base.restaurants.map((r) => [r.id, new Set([...r.dishes, ...(out[r.id] ?? [])].map((d) => breakfastBaseName(d.name)))]));
  for (const [rid, list] of breakfastDishes(plans, names, prefixes)) {
    out[rid] = [...(out[rid] ?? []), ...list];
    const d = detail.get(rid);
    if (d) d.breakfast = list;
    else throw new Error(`breakfast dishes for ${rid}, a kitchen the generator does not plan`);
  }
  MEMO = { base, out, detail };
  return detail;
}

export function generateDishes(base: SeedRestaurantsFile): GeneratedDishes {
  generateDetailed(base);
  return MEMO!.out;
}
