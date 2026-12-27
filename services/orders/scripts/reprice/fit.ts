// Round 29 (Werner): fit José's price brackets onto the menu, once, and rewrite the base menu.
//   node --experimental-strip-types --no-warnings services/orders/scripts/reprice/fit.ts [--from <git rev>] [--write]
//
// Reads the round-28 menu (the base restaurants.json at <git rev>, default 85cdf5d, plus the generator's own
// recipe prices), classifies kind "other", and for each pricing group (a kind, "side", "combo_for_1") fits a
// monotone map from old price to new: a dish at old-price quantile q gets
//   q < lo:       floor .. bandLow (linear)
//   lo .. hi:     bandLow .. bandHigh (linear)  -> most of the group inside José's typical band
//   q > hi:       bandHigh .. ceiling (thin tail, ((q-hi)/(1-hi))^2.2)
// q is the mix of the base menu's and the generated dishes' own quantiles (base 2/3 when it has 30+ dishes), and
// [lo, hi] starts at [15%, 85%] and widens until 76% of the base and of all dishes sit in band (round 29b, see
// fitGroup). Ties share their mid quantile. With --write it writes seed/recipes/price-map.json and rewrites
// seed/restaurants.json from the old base through repriceKitchen (prices and kind "other" only).
// Running it again gives the same files (it always starts from the old base at <git rev>).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import type { SeedDish, SeedRestaurantsFile } from "../../src/types.ts";
import { generateDetailed } from "../../src/menu-gen/generate.ts";
import { classifyKind, familyKey, niceRound, priceGroup, repriceKitchen, type Bracket, type PriceMap } from "../../src/menu-gen/reprice.ts";

const root = new URL("../../../../", import.meta.url);
const rev = process.argv.includes("--from") ? process.argv[process.argv.indexOf("--from") + 1]! : "85cdf5d";
const oldBaseText = execFileSync("git", ["show", `${rev}:services/orders/seed/restaurants.json`], { cwd: root, encoding: "utf8", maxBuffer: 1 << 30 });
const oldBase = JSON.parse(oldBaseText) as SeedRestaurantsFile;
const brJson = JSON.parse(readFileSync(new URL("services/orders/seed/recipes/price-brackets.json", root), "utf8")) as {
  categories: Record<string, Bracket>;
  overlays: Record<string, Bracket>;
};

const brackets: Record<string, Bracket> = {};
for (const [k, b] of Object.entries(brJson.categories)) brackets[k] = { floor: b.floor, bandLow: b.bandLow, bandHigh: b.bandHigh, ceiling: b.ceiling };
const c1 = brJson.overlays.combo_for_1!;
brackets.combo_for_1 = { floor: c1.floor, bandLow: c1.bandLow, bandHigh: c1.bandHigh, ceiling: c1.ceiling };
// José: sides such as raita at ₹40-89 (kind "other" after re-tagging is only sides).
brackets.side = { floor: 20, bandLow: 40, bandHigh: 99, ceiling: 179 };

// Old prices of every single-serve dish, by pricing group, kept apart by source: the base menu (12,203 real dishes)
// and the generated dishes (recipe prices).
const old = new Map<string, { base: number[]; gen: number[] }>();
const add = (d: SeedDish, src: "base" | "gen") => {
  const kind = classifyKind(d);
  const g = priceGroup({ ...d, kind });
  if (!g) return;
  let a = old.get(g);
  if (!a) old.set(g, (a = { base: [], gen: [] }));
  a[src].push(d.priceRupees);
};
for (const r of oldBase.restaurants) for (const d of r.dishes) add(d, "base");
const detail = generateDetailed(oldBase);
for (const g of detail.values()) for (const { raw } of g.dishes) add(raw, "gen");

// Round 29b (Carmack): the first fit pooled both sources, so the base menu, which is spread wider than the recipes,
// kept only 50% of its burgers in band (70% only for the pool). Now each group's quantile is the 50/50 mix of the two
// sources' own quantiles (a source with under 30 dishes counts by its size), and the band's quantile edges [lo, hi]
// widen from [15%, 85%] until at least 72% of the base dishes and 72% of all dishes land in the band (at most
// [5%, 95%]). Above the band the tail is thin (power 2.2), so few dishes reach the ceiling.
const MIN_SHARE = Number(process.env.MIN_SHARE ?? 0.76);
const MAX_ALL = Number(process.env.MAX_ALL ?? 0.93);
const W_BASE = Number(process.env.W_BASE ?? 0.67);
const TAIL_POW = 2.2;
function target(b: Bracket, q: number, lo: number, hi: number): number {
  if (q < lo) return b.floor + (b.bandLow - b.floor) * (q / lo);
  if (q <= hi) return b.bandLow + (b.bandHigh - b.bandLow) * ((q - lo) / (hi - lo));
  return b.bandHigh + (b.ceiling - b.bandHigh) * Math.pow((q - hi) / (1 - hi), TAIL_POW);
}
/** Fraction of sorted `s` that is <= x (ties: half). */
function cdf(s: number[], x: number): number {
  if (!s.length) return 0;
  let lt = 0, le = 0;
  for (const v of s) {
    if (v < x) lt++;
    if (v <= x) le++;
  }
  return (lt + le) / 2 / s.length;
}
function fitGroup(b: Bracket, base: number[], gen: number[]) {
  base.sort((x, y) => x - y);
  gen.sort((x, y) => x - y);
  const n = base.length + gen.length;
  const wBase = !base.length ? 0 : !gen.length ? 1 : base.length >= 30 ? W_BASE : base.length / n;
  const xs = [...new Set([...base, ...gen])].sort((x, y) => x - y);
  const qOf = new Map(xs.map((x) => [x, wBase * cdf(base, x) + (1 - wBase) * cdf(gen, x)]));
  const knotsFor = (lo: number, hi: number): Array<[number, number]> => xs.map((x) => [x, Math.round(target(b, qOf.get(x)!, lo, hi) * 10) / 10]);
  // Share in band after rounding, for one source, under these knots.
  const share = (k: Array<[number, number]>, s: number[]) => {
    if (!s.length) return 1;
    const m = new Map(k);
    return s.filter((x) => {
      const p = Math.min(b.ceiling, Math.max(b.floor, niceRound(m.get(x)!)));
      return p >= b.bandLow && p <= b.bandHigh;
    }).length / s.length;
  };
  let lo = 0.15, hi = 0.85, k = knotsFor(lo, hi);
  while ((share(k, base) < MIN_SHARE || share(k, [...base, ...gen]) < MIN_SHARE) && lo > 0.05) {
    const l2 = Math.round((lo - 0.01) * 100) / 100, h2 = Math.round((hi + 0.01) * 100) / 100;
    const k2 = knotsFor(l2, h2);
    if (share(k2, [...base, ...gen]) > MAX_ALL && share(k, [...base, ...gen]) >= MIN_SHARE) break;
    [lo, hi, k] = [l2, h2, k2];
  }
  return { knots: k, lo, hi, base: share(k, base), all: share(k, [...base, ...gen]) };
}

const knots: Record<string, Array<[number, number]>> = {};
const report: string[] = [];
for (const [g, { base, gen }] of [...old].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const b = brackets[g];
  if (!b) throw new Error(`no bracket for pricing group ${g}`);
  const f = fitGroup(b, base, gen);
  knots[g] = f.knots;
  report.push(`${g.padEnd(14)} band q ${f.lo.toFixed(2)}-${f.hi.toFixed(2)}  est. in band: base ${(f.base * 100).toFixed(0)}%, all ${(f.all * 100).toFixed(0)}%`);
}
// Base dishes that share a size family with generated dishes: their old price, so the generator can line up
// "Rava Dosa (Jain)" (generated) with "Rava Dosa" (base).
const baseOld: Record<string, number> = {};
for (const r of oldBase.restaurants) {
  const gen = new Set((detail.get(r.id)?.dishes ?? []).map(({ raw }) => familyKey({ ...raw, kind: classifyKind(raw) })));
  for (const d of r.dishes) if (gen.has(familyKey({ ...d, kind: classifyKind(d) }))) baseOld[d.id] = d.priceRupees;
}
const map: PriceMap = {
  version: 2,
  brackets,
  knots,
  forTwoCeiling: brJson.overlays.for_two!.ceiling,
  familyCeiling: brJson.overlays.family_pack!.ceiling,
  baseOld,
};

console.log(report.join("\n"));
if (process.argv.includes("--write")) {
  writeFileSync(new URL("services/orders/seed/recipes/price-map.json", root), JSON.stringify(map) + "\n");
  // The base menu: prices and kind "other" only, everything else byte-for-byte as it was.
  const next: SeedRestaurantsFile = { ...oldBase, restaurants: oldBase.restaurants.map((r) => ({ ...r, dishes: repriceKitchen(r.dishes, map) })) };
  writeFileSync(new URL("services/orders/seed/restaurants.json", root), JSON.stringify(next, null, 2) + "\n");
  console.log(`price-map.json: ${Object.keys(knots).length} groups; restaurants.json repriced from ${rev}. Now rerun this with --write once more is not needed; run scripts/menu-gen/manifest.ts --write.`);
} else {
  console.log(`dry run: ${Object.keys(knots).length} groups`);
}
