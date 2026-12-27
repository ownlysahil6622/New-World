// Round 29 (Werner): José's price brackets (docs/design/0022-price-brackets.md) on the whole menu.
// The full before/after table: node --experimental-strip-types --no-warnings services/orders/scripts/reprice/check.ts
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readBaseMenu, readFullMenu } from "../src/menu-gen/load.ts";
import { PRICE_MAP, baseName, classifyKind, comboParts, niceRound, priceGroup } from "../src/menu-gen/reprice.ts";
import { computeBill } from "../src/pricing.ts";

const menu = readFullMenu();
const all = menu.restaurants.flatMap((r) => r.dishes.map((d) => ({ r, d })));
const baseAll = readBaseMenu().restaurants.flatMap((r) => r.dishes.map((d) => ({ r, d })));
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;

describe("round 29: real Koramangala price brackets", () => {
  // Round 29b (Carmack): "single burger" = kind burger, serves 1, not a combo (no fries-and-drink meals, no "for two").
  // The base menu (12,203 real dishes, 478 single burgers) and the whole menu (with generated dishes, 1,338) both count.
  test("burgers: from ₹49, most in ₹100-220 on the base menu and the whole menu, median ₹150-170, thin tail to ₹500", () => {
    const stats = (b: number[]) => ({ band: b.filter((p) => p >= 100 && p <= 220).length / b.length, med: med(b), over300: b.filter((p) => p > 300).length / b.length });
    const single = ({ d }: { d: (typeof all)[number]["d"] }) => priceGroup(d) === "burger";
    const b = all.filter(single).map(({ d }) => d.priceRupees);
    const baseB = baseAll.filter(single).map(({ d }) => d.priceRupees);
    assert.equal(baseB.length, 478);
    for (const [name, s] of [["whole menu", stats(b)], ["base menu", stats(baseB)]] as const) {
      assert.ok(s.band >= 0.7 && s.band <= 0.9, `${name} band share ${s.band}`);
      assert.ok(s.med >= 150 && s.med <= 170, `${name} median ${s.med}`);
      assert.ok(s.over300 <= 0.08, `${name} over ₹300: ${s.over300}`);
    }
    assert.equal(Math.min(...b), 49);
    assert.ok(Math.max(...b) <= 500);
    // A typical single burger lands near Sahil's ₹200 order: ₹159 + ₹10 box + 2 km.
    assert.equal(computeBill({ itemTotalPaise: 15900, packagingFeePaise: 1000, distanceKm: 2 }).grandTotalPaise, 20700);
  });

  test("round 29b: a bread is priced as a bread whatever its old tag (Tandoori Roti was kind kebab at ₹129)", () => {
    const roti = baseAll.filter(({ d }) => d.name === "Tandoori Roti");
    assert.ok(roti.length >= 3);
    for (const { d } of roti) {
      assert.equal(d.kind, "bread");
      assert.ok(d.priceRupees <= 49, `${d.id} ₹${d.priceRupees}`);
    }
    for (const { d } of all) {
      if (d.course === "bread" && d.serves === 1) assert.equal(priceGroup(d), "bread", d.id);
      if (d.course === "bread" && d.serves === 1) assert.ok(d.priceRupees <= PRICE_MAP.brackets.bread!.ceiling, `${d.id} ₹${d.priceRupees}`);
      if (d.course === "side" && d.serves === 1) assert.ok(d.priceRupees <= PRICE_MAP.brackets.side!.ceiling, `${d.id} ₹${d.priceRupees}`);
      if (d.course === "main") assert.notEqual(priceGroup(d), "side", `${d.id} ${d.name} is a main priced as a side`);
    }
  });

  test("every category: most single servings in the typical band (70% aimed; old price ties move it), none under the floor", () => {
    const by = new Map<string, number[]>();
    for (const { d } of all) {
      const g = priceGroup(d);
      if (g) (by.get(g) ?? by.set(g, []).get(g)!).push(d.priceRupees);
      // A half or mini of a dish may sit under the floor to stay under the full one.
      const br = g ? PRICE_MAP.brackets[g]! : undefined;
      if (br && g !== "combo_for_1" && !/\((?:Half|Mini|Quarter|Small)\b/.test(d.name)) assert.ok(d.priceRupees >= br.floor - 9, `${d.id} ₹${d.priceRupees} under ${g} floor`);
    }
    for (const [g, ps] of by) {
      const br = PRICE_MAP.brackets[g]!;
      const share = ps.filter((p) => p >= br.bandLow && p <= br.bandHigh).length / ps.length;
      if (ps.length >= 100) assert.ok(share >= 0.55 && share <= 0.97, `${g}: ${share}`);
    }
  });

  test("prices end in 9 from ₹49 up, whole tens below", () => {
    for (const { d } of all) assert.equal(niceRound(d.priceRupees), d.priceRupees, `${d.id} ₹${d.priceRupees}`);
  });

  test("kind 'other' is only sides now", () => {
    const other = all.filter(({ d }) => d.kind === "other");
    assert.ok(other.length < 400, String(other.length));
    for (const { d } of all) assert.equal(classifyKind(d), d.kind, d.id);
  });

  test("in each kitchen: a bigger portion costs more, half < full, and a combo costs less than its parts", () => {
    const bad: string[] = [];
    for (const r of menu.restaurants) {
      const fam = new Map<string, typeof r.dishes>();
      for (const d of r.dishes) {
        const k = `${d.kind}|${baseName(d.name)}`;
        (fam.get(k) ?? fam.set(k, []).get(k)!).push(d);
      }
      for (const f of fam.values())
        for (const x of f) for (const y of f) if (x.serves < y.serves && x.priceRupees >= y.priceRupees) bad.push(`${r.id}: ${x.name} >= ${y.name}`);
      const byName = new Map(r.dishes.filter((d) => d.course !== "combo").map((d) => [d.name.toLowerCase(), d.priceRupees]));
      const half = (n: string) => r.dishes.find((d) => d.name === `${n} (Half)`);
      for (const d of r.dishes) {
        const full = /^(.*) \(Full\)$/.exec(d.name);
        const h = full && half(full[1]!);
        if (h && h.priceRupees >= d.priceRupees) bad.push(`${r.id}: ${h.name} >= ${d.name}`);
        if (d.course !== "combo") continue;
        const parts = comboParts(d.name);
        if (parts.length >= 2 && parts.every((p) => byName.has(p.name))) {
          const sum = parts.reduce((s, p) => s + byName.get(p.name)! * p.qty, 0);
          if (d.priceRupees >= sum) bad.push(`${r.id}: ${d.name} ₹${d.priceRupees} >= parts ₹${sum}`);
        }
      }
    }
    assert.deepEqual(bad.slice(0, 5), []);
  });

  test("Sahil's ask has real choice: veg paneer burgers under ₹200 rated 4+", () => {
    const n = all.filter(({ d }) => d.kind === "burger" && d.diet === "veg" && /paneer/i.test(d.name) && d.serves === 1 && d.course !== "combo" && d.priceRupees <= 200 && (d.rating ?? 0) >= 4).length;
    assert.ok(n >= 40, String(n));
  });
});
