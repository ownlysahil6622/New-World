// Round 29 (Werner): fit José's price brackets onto the menu, once, and rewrite the base menu.
//   node --experimental-strip-types --no-warnings services/orders/scripts/reprice/fit.ts [--from <git rev>] [--write]
//
// Reads the round-28 menu (the base restaurants.json at <git rev>, default 85cdf5d, plus the generator's own
// recipe prices), classifies kind "other", and for each pricing group (a kind, "side", "combo_for_1") fits a
// monotone map from old price to new: a dish at old-price quantile q gets
//   q < 15%:      floor .. bandLow (linear)
//   15% .. 85%:   bandLow .. bandHigh (linear)  -> 70% of the group inside José's typical band
//   q > 85%:      bandHigh .. ceiling (thin tail, ((q-.85)/.15)^1.6)
// Ties share their mid quantile. With --write it writes seed/recipes/price-map.json and rewrites
// seed/restaurants.json from the old base through repriceKitchen (prices and kind "other" only).
// Running it again gives the same files (it always starts from the old base at <git rev>).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import type { SeedDish, SeedRestaurantsFile } from "../../src/types.ts";
import { generateDetailed } from "../../src/menu-gen/generate.ts";
import { classifyKind, familyKey, priceGroup, repriceKitchen, type Bracket, type PriceMap } from "../../src/menu-gen/reprice.ts";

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

// Old prices of every single-serve dish, by pricing group (old base + generated at recipe prices).
const old = new Map<string, number[]>();
const add = (d: SeedDish) => {
  const kind = classifyKind(d);
  const g = priceGroup({ ...d, kind });
  if (!g) return;
  let a = old.get(g);
  if (!a) old.set(g, (a = []));
  a.push(d.priceRupees);
};
for (const r of oldBase.restaurants) for (const d of r.dishes) add(d);
const detail = generateDetailed(oldBase);
for (const g of detail.values()) for (const { raw } of g.dishes) add(raw);

function target(b: Bracket, q: number): number {
  if (q < 0.15) return b.floor + (b.bandLow - b.floor) * (q / 0.15);
  if (q <= 0.85) return b.bandLow + (b.bandHigh - b.bandLow) * ((q - 0.15) / 0.7);
  return b.bandHigh + (b.ceiling - b.bandHigh) * Math.pow((q - 0.85) / 0.15, 1.6);
}

const knots: Record<string, Array<[number, number]>> = {};
for (const [g, prices] of [...old].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const b = brackets[g];
  if (!b) throw new Error(`no bracket for pricing group ${g}`);
  prices.sort((x, y) => x - y);
  const n = prices.length;
  const k: Array<[number, number]> = [];
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && prices[j] === prices[i]) j++;
    const q = (i + (j - i) / 2) / n;
    k.push([prices[i]!, Math.round(target(b, q) * 10) / 10]);
    i = j;
  }
  knots[g] = k;
}
// Base dishes that share a size family with generated dishes: their old price, so the generator can line up
// "Rava Dosa (Jain)" (generated) with "Rava Dosa" (base).
const baseOld: Record<string, number> = {};
for (const r of oldBase.restaurants) {
  const gen = new Set((detail.get(r.id)?.dishes ?? []).map(({ raw }) => familyKey({ ...raw, kind: classifyKind(raw) })));
  for (const d of r.dishes) if (gen.has(familyKey({ ...d, kind: classifyKind(d) }))) baseOld[d.id] = d.priceRupees;
}
const map: PriceMap = {
  version: 1,
  brackets,
  knots,
  forTwoCeiling: brJson.overlays.for_two!.ceiling,
  familyCeiling: brJson.overlays.family_pack!.ceiling,
  baseOld,
};

if (process.argv.includes("--write")) {
  writeFileSync(new URL("services/orders/seed/recipes/price-map.json", root), JSON.stringify(map) + "\n");
  // The base menu: prices and kind "other" only, everything else byte-for-byte as it was.
  const next: SeedRestaurantsFile = { ...oldBase, restaurants: oldBase.restaurants.map((r) => ({ ...r, dishes: repriceKitchen(r.dishes, map) })) };
  writeFileSync(new URL("services/orders/seed/restaurants.json", root), JSON.stringify(next, null, 2) + "\n");
  console.log(`price-map.json: ${Object.keys(knots).length} groups; restaurants.json repriced from ${rev}. Now rerun this with --write once more is not needed; run scripts/menu-gen/manifest.ts --write.`);
} else {
  console.log(`dry run: ${Object.keys(knots).length} groups (${[...old].map(([g, a]) => `${g}:${a.length}`).join(" ")})`);
}
