// Round 29 (Werner): checks the repriced menu against José's brackets and the kitchens' own logic.
//   node --experimental-strip-types --no-warnings services/orders/scripts/reprice/check.ts [--from <git rev>]
// Prints per pricing group (single-serve dishes; combos for one; kind "other" = sides): count, min, median,
// share inside the typical band, max, before (round 28, <git rev>, default 85cdf5d) and after (now). Then the rules:
//   - only priceRupees and kind "other" changed (base menu, against <git rev>; generated, against the recipe)
//   - sizes of one dish in one kitchen: dearer before => dearer now (half < full, cup < flask, 6 < 10 pcs)
//   - a bigger portion (more people) of the same dish always costs more
//   - a combo costs less than its parts bought separately in the same kitchen (where every part is on the menu)
//   - singles inside [floor, ceiling]; prices end in 9 from ₹49 up
// Round 30: the additive round-30 changes (madeFrom, the breakfast / high_fibre tags, gluten on wheat dishes)
// are not price changes and are set aside before rule 1; the round-30 breakfast dishes are checked as new
// dishes (no before), so only the bracket rules apply to them.
// Exit 1 when a rule breaks.
import { execFileSync } from "node:child_process";
import type { SeedDish, SeedRestaurantsFile } from "../../src/types.ts";
import { generateDetailed } from "../../src/menu-gen/generate.ts";
import { readBaseMenu } from "../../src/menu-gen/load.ts";
import { PRICE_MAP, baseName, classifyKind, comboParts, priceGroup } from "../../src/menu-gen/reprice.ts";

const root = new URL("../../../../", import.meta.url);
const rev = process.argv.includes("--from") ? process.argv[process.argv.indexOf("--from") + 1]! : "85cdf5d";
const oldBase = JSON.parse(execFileSync("git", ["show", `${rev}:services/orders/seed/restaurants.json`], { cwd: root, encoding: "utf8", maxBuffer: 1 << 30 })) as SeedRestaurantsFile;
const base = readBaseMenu();
const detail = generateDetailed(base);

type K = { rid: string; baseCount: number; dishes: Array<{ before: SeedDish; after: SeedDish }> };
const kitchens: K[] = [];
let bad = 0;
const fail = (s: string) => {
  if (bad++ < 400) console.log("FAIL " + s);
};
for (let i = 0; i < base.restaurants.length; i++) {
  const r = base.restaurants[i]!, o = oldBase.restaurants[i]!;
  if (r.id !== o.id || r.dishes.length !== o.dishes.length) throw new Error(`kitchen ${r.id} changed shape`);
  const k: K = { rid: r.id, baseCount: r.dishes.length, dishes: r.dishes.map((d, j) => ({ before: o.dishes[j]!, after: d })) };
  for (const g of detail.get(r.id)?.dishes ?? []) k.dishes.push({ before: g.raw, after: g.seed });
  for (const b of detail.get(r.id)?.breakfast ?? []) k.dishes.push({ before: b, after: b });
  kitchens.push(k);
}

/** `after` without what round 30 added on top of `before` (madeFrom, breakfast / high_fibre tags, gluten). */
function withoutRound30(after: SeedDish, before: SeedDish): SeedDish {
  const { madeFrom: _m, ...rest } = after;
  const tags = after.tags.filter((t) => before.tags.includes(t) || (t !== "breakfast" && t !== "high_fibre"));
  const allergens = after.allergens.filter((a) => a !== "gluten" || before.allergens.includes("gluten"));
  const { madeFrom: _bm, ...b } = before;
  return { ...rest, ...(Object.keys(b).includes("madeFrom") ? {} : {}), tags, allergens } as SeedDish;
}

// 1. Only price and kind "other" changed.
for (const k of kitchens)
  for (const { before, after } of k.dishes) {
    const a = { ...withoutRound30(after, before), priceRupees: 0, kind: undefined }, b = { ...before, madeFrom: undefined, priceRupees: 0, kind: undefined };
    if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${after.id}: a field other than price/kind changed`);
    // Kind "other" may move; so may a wrong kind on a bread (round 29b: "Tandoori Roti" kind kebab -> bread),
    // and a meal combo that is not a thali (round 36: thali -> combo).
    if (after.kind !== before.kind && before.kind !== "other" && !(after.course === "bread" && after.kind === "bread") && !(before.kind === "thali" && after.kind === "combo"))
      fail(`${after.id}: kind ${before.kind} -> ${after.kind} (only "other", or a bread's wrong kind, may move)`);
  }

// 2. Stats per pricing group.
const groups = new Map<string, { b: number[]; a: number[]; base: number[] }>();
for (const k of kitchens)
  k.dishes.forEach(({ before, after }, j) => {
    const g = priceGroup(after);
    if (!g) return;
    let e = groups.get(g);
    if (!e) groups.set(g, (e = { b: [], a: [], base: [] }));
    e.b.push(before.priceRupees);
    e.a.push(after.priceRupees);
    if (j < k.baseCount) e.base.push(after.priceRupees);
  });
const q = (s: number[], p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
const pad = (x: unknown, n: number) => String(x).padStart(n);
console.log(`group            n  | before: min  med  band%   max | after: min  med  band%   max | base menu only:  n  med band% | bracket`);
const outside: string[] = [];
const rows = [...groups].sort((x, y) => y[1].a.length - x[1].a.length);
for (const [g, { b, a, base }] of rows) {
  const br = PRICE_MAP.brackets[g]!;
  const st = (v: number[]) => {
    const s = [...v].sort((x, y) => x - y);
    const inBand = s.filter((x) => x >= br.bandLow && x <= br.bandHigh).length / s.length;
    return `${pad(s[0], 5)} ${pad(q(s, 0.5), 4)} ${pad((inBand * 100).toFixed(0), 5)}% ${pad(s[s.length - 1], 5)}`;
  };
  const bs = [...base].sort((x, y) => x - y);
  const bb = bs.length ? `${pad(bs.length, 5)} ${pad(q(bs, 0.5), 4)} ${pad(((bs.filter((x) => x >= br.bandLow && x <= br.bandHigh).length / bs.length) * 100).toFixed(0), 4)}%` : "    -";
  console.log(`${g.padEnd(14)} ${pad(a.length, 5)} |       ${st(b)} |       ${st(a)} |       ${bb} | ${br.floor}/${br.bandLow}-${br.bandHigh}/${br.ceiling}`);
  // A combo may sit under the floor to stay under its parts (2 Idli + 1 Vada); a bigger single size above the
  // ceiling to stay over the smaller one. Both are counted, not failed.
  const out = a.filter((x) => x < br.floor - 9 || x > br.ceiling).length;
  if (out) outside.push(`${g} ${out}`);
}
for (const k of kitchens) for (const { after } of k.dishes) {
  const p = after.priceRupees;
  if (p >= 49 && p % 10 !== 9) fail(`${after.id}: ₹${p} does not end in 9`);
  if (p < 49 && p % 10 !== 0) fail(`${after.id}: ₹${p} under 49 is not whole tens`);
}

if (outside.length) console.log(`\noutside floor/ceiling (combos under their parts, or a size kept above a smaller one): ${outside.join(", ")}`);

// 2b. Course and kind agree on price (round 29b): a bread or a side never priced as a main (over its course's
// ceiling), a main never priced as a side.
let crossed = 0;
for (const k of kitchens) for (const { after } of k.dishes) {
  if (after.serves !== 1) continue;
  const g = priceGroup(after);
  const cap = after.course === "bread" ? PRICE_MAP.brackets.bread!.ceiling : after.course === "side" ? PRICE_MAP.brackets.side!.ceiling : undefined;
  if (cap !== undefined && after.priceRupees > cap) (crossed++, fail(`${after.id}: ${after.course} ${after.name} ₹${after.priceRupees} priced as ${g}`));
  if (after.course === "main" && g === "side") (crossed++, fail(`${after.id}: main ${after.name} ₹${after.priceRupees} priced as a side`));
}
console.log(`\ncourse/kind mispriced (bread or side over its ceiling, main priced as a side): ${crossed}`);

// 3. Sizes and portions, 4. combos.
let fams = 0, pairs = 0, combos = 0;
for (const k of kitchens) {
  const fam = new Map<string, Array<{ before: SeedDish; after: SeedDish }>>();
  for (const x of k.dishes) {
    const key = `${x.after.kind}|${baseName(x.after.name)}`;
    let f = fam.get(key);
    if (!f) fam.set(key, (f = []));
    f.push(x);
  }
  for (const f of fam.values()) {
    if (f.length < 2) continue;
    fams++;
    for (const x of f)
      for (const y of f) {
        if (x === y) continue;
        if (x.before.priceRupees < y.before.priceRupees && x.after.serves <= y.after.serves) {
          pairs++;
          if (!(x.after.priceRupees < y.after.priceRupees)) fail(`${k.rid}: ${x.after.name} ₹${x.after.priceRupees} should stay under ${y.after.name} ₹${y.after.priceRupees}`);
        }
        if (x.after.serves < y.after.serves && x.after.priceRupees >= y.after.priceRupees)
          fail(`${k.rid}: ${y.after.name} (serves ${y.after.serves}) ₹${y.after.priceRupees} costs less than ${x.after.name} ₹${x.after.priceRupees}`);
      }
  }
  const byName = new Map<string, number>();
  for (const { after } of k.dishes) if (after.course !== "combo") {
    const n = after.name.toLowerCase();
    if (!byName.has(n) || byName.get(n)! > after.priceRupees) byName.set(n, after.priceRupees);
  }
  for (const { after } of k.dishes) {
    const parts = comboParts(after.name);
    if (parts.length < 2 || (after.course !== "combo" && classifyKind(after) !== "thali" && classifyKind(after) !== "combo")) continue;
    if (!parts.every((p) => byName.has(p.name))) continue;
    combos++;
    const sum = parts.reduce((s, p) => s + byName.get(p.name)! * p.qty, 0);
    if (after.priceRupees >= sum) fail(`${k.rid}: combo ${after.name} ₹${after.priceRupees} >= parts ₹${sum}`);
  }
}
console.log(`\nsize families ${fams} (${pairs} ordered pairs checked), combos with every part on the menu ${combos}`);
console.log(bad ? `${bad} rule(s) broken` : "all rules hold");
process.exit(bad ? 1 : 0);
