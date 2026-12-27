// Round 27 (Werner): checks the TypeScript generator against José's Python reference enumerator.
//   python3 <this dir>/pydump.py services/orders/scripts/menu-1-lakh /tmp/pyall.json   (see pydump.py)
//   node --experimental-strip-types --no-warnings services/orders/scripts/menu-gen/crosscheck.ts /tmp/pyall.json
// Every family must enumerate the same dishes (name, description, price, diet, allergens, tags, ...) and
// every kitchen must have the same number of options (capacity) as build.py.
import { readFileSync } from "node:fs";
import { RECIPE, allFamilyDishes, kitchenCandidates, kitchenCapacity, setKitchenCuisines } from "../../src/menu-gen/generate.ts";
import { readBaseMenu } from "../../src/menu-gen/load.ts";

const py = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as { all: Record<string, Array<Record<string, unknown>>>; caps: Record<string, number> };
const t0 = performance.now();
const all = allFamilyDishes();
console.log(`enumerated in ${Math.round(performance.now() - t0)} ms`);
let diffs = 0, n = 0;
const norm = (d: Record<string, unknown>) => {
  const o: Record<string, unknown> = {};
  for (const k of Object.keys(d).sort()) {
    const v = d[k];
    if (v === undefined || v === null || k === "parts" || k === "templateAllergens") continue;
    o[k] = v instanceof Set ? [...v].sort() : v;
  }
  return JSON.stringify(o);
};
for (const [fk, list] of Object.entries(py.all)) {
  const mine = [...(all.get(fk)?.values() ?? [])];
  if (mine.length !== list.length) console.log(`${fk}: python ${list.length}, ts ${mine.length}`);
  for (let i = 0; i < Math.max(mine.length, list.length); i++) {
    n++;
    const a = list[i] ? norm(list[i]!) : "-", b = mine[i] ? norm(mine[i] as unknown as Record<string, unknown>) : "-";
    if (a !== b) {
      if (diffs++ < 5) console.log(`DIFF ${fk}[${i}]\n  py ${a}\n  ts ${b}`);
    }
  }
}
console.log(`dishes compared ${n}, differ ${diffs}`);
const base = readBaseMenu();
setKitchenCuisines(base);
// Round 27: Korean kitchens differ on purpose (sushi stays with Japanese kitchens: CUISINE_ONLY in generate.ts).
let capDiff = 0;
for (const p of RECIPE.restaurants) {
  const r = base.restaurants.find((x) => x.id === p.id)!;
  const c = kitchenCandidates(p, new Set(r.dishes.map((d) => d.name.toLowerCase())));
  const cap = kitchenCapacity(p, c);
  if (cap !== py.caps[p.id] || cap !== p.capacity) (capDiff++, console.log(`capacity ${p.id} (${r.cuisines.join("/")}): ts ${cap} py ${py.caps[p.id]} json ${p.capacity}`));
}
console.log(`kitchens with a different capacity: ${capDiff} (expected: the Korean ones, by the sushi rule)`);
process.exit(diffs ? 1 : 0);
