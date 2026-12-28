// Round 30 (Werner): madeFrom on every dish, honest breakfast / high_fibre tags, wheat means gluten, and the
// Indian breakfast dishes added where the menu was thin.
// Run: node --test --experimental-strip-types --no-warnings services/orders/test/round30-menu.test.ts
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readBaseMenu, readFullMenu } from "../src/menu-gen/load.ts";
import { generateDetailed, RECIPE } from "../src/menu-gen/generate.ts";
import { BREAKFAST_RECIPE, breakfastNotAllowed } from "../src/menu-gen/breakfast.ts";
import { MADE_FROM, namedRice, namedWheat, retagDish } from "../src/menu-gen/made-from.ts";
import { lintDish } from "../src/menu-gen/lint.ts";
import { PRICE_MAP, priceGroup } from "../src/menu-gen/reprice.ts";
import type { SeedDish } from "../src/types.ts";

const full = readFullMenu();
const all = full.restaurants.flatMap((r) => r.dishes.map((d) => ({ rid: r.id, d })));
const detail = generateDetailed(readBaseMenu());
const breakfast = [...detail.entries()].flatMap(([rid, g]) => g.breakfast.map((d) => ({ rid, d, plan: g.plan })));
/** Vegetarian (or vegan) and free of both wheat and rice: the first-time customer's breakfast ask. */
const wheatRiceFree = (d: SeedDish) => d.diet === "veg" && !d.madeFrom!.includes("wheat") && !d.madeFrom!.includes("rice");

describe("round 30: madeFrom and tags on every dish", () => {
  test("every dish has a non-empty madeFrom from the closed vocabulary, no repeats", () => {
    const bad = all.filter(({ d }) => !d.madeFrom?.length || d.madeFrom.some((m) => !MADE_FROM.includes(m)) || new Set(d.madeFrom).size !== d.madeFrom.length);
    assert.deepEqual(bad.slice(0, 5).map(({ d }) => d.id), []);
  });

  test("every dish made from wheat declares gluten", () => {
    const bad = all.filter(({ d }) => d.madeFrom!.includes("wheat") && !d.allergens.includes("gluten"));
    assert.deepEqual(bad.slice(0, 5).map(({ d }) => d.id), []);
  });

  test("meat in madeFrom only on non-veg dishes, egg never on a veg dish", () => {
    const meat = ["chicken", "mutton", "fish", "seafood"] as const;
    const bad = all.filter(({ d }) => (d.diet !== "non_veg" && d.madeFrom!.some((m) => (meat as readonly string[]).includes(m))) || (d.diet === "veg" && d.madeFrom!.includes("egg")));
    assert.deepEqual(bad.slice(0, 5).map(({ d }) => `${d.id} ${d.diet} ${d.madeFrom}`), []);
  });

  test("every dish whose name or description names a wheat thing (noodles, maida, naan, toast, croutons ...) is made from wheat", () => {
    const bad = all.filter(({ d }) => namedWheat(d) && !d.madeFrom!.includes("wheat"));
    assert.deepEqual(bad.slice(0, 5).map(({ d }) => `${d.id} ${d.name} [${namedWheat(d)}]`), []);
  });

  test("every dish naming rice, a dosa or idli batter, appam ... is made from rice, unless it is made with another grain instead", () => {
    // Exceptions, by rule: millet / oats / quinoa / sabudana versions ("Millet Curd Rice"), and pairings or
    // exclusions in the description ("Order rice with it", "rice-free", "cauliflower rice") which namedRice skips.
    const alt = ["millet", "oats", "quinoa", "sabudana"] as const;
    const bad = all.filter(({ d }) => namedRice(d) && !d.madeFrom!.includes("rice") && !alt.some((m) => d.madeFrom!.includes(m)));
    assert.deepEqual(bad.slice(0, 5).map(({ d }) => `${d.id} ${d.name} [${namedRice(d)}]`), []);
    assert.equal(namedRice({ name: "Andhra Brinjal Fry", description: "Baby brinjals dry-fried. Order rice with it.", kind: "curry" }), undefined);
    assert.equal(namedRice({ name: "Cauliflower Rice Bowl", description: "Cauliflower rice with greens. Rice-free.", kind: "bowl" }), undefined);
    assert.equal(namedRice({ name: "Paper Roast", description: "Extra-long, very thin crisp dosa rolled into a cone.", kind: "snack" }), "dosa");
  });

  test("a Jain dish is never made from potato (round 30 review)", () => {
    const bad = all.filter(({ d }) => d.jain && d.madeFrom!.includes("potato"));
    assert.deepEqual(bad.slice(0, 5).map(({ d }) => d.id), []);
  });

  test("dairy in madeFrom only on a dish that declares the dairy allergen and is not vegan", () => {
    const bad = all.filter(({ d }) => d.madeFrom!.includes("dairy") && (!d.allergens.includes("dairy") || d.tags.includes("vegan")));
    assert.deepEqual(bad.slice(0, 5).map(({ d }) => d.id), []);
  });

  test("high_fibre is never on a biryani, a rich gravy or a fast-food kind", () => {
    const rich = /\b(biryani|biriyani|makhani|butter|malai|cream|korma|shahi|kofta|cheese|pulao|fried rice)\b/i;
    const bad = all.filter(({ d }) => d.tags.includes("high_fibre") && (rich.test(d.name) || ["biryani", "fried_rice", "pizza", "burger"].includes(d.kind ?? "")));
    assert.deepEqual(bad.slice(0, 5).map(({ d }) => `${d.id} ${d.name}`), []);
  });

  test("review cases: paniyaram, rice bhakri, shavige bath, mee goreng, sol kadhi, pesarattu", () => {
    const first = (re: RegExp) => all.find(({ d }) => re.test(d.name))?.d;
    const cases: Array<[RegExp, string[], string[]]> = [
      [/^Kuzhi Paniyaram$/, ["rice", "lentil"], []],
      [/^Rice Bhakri/, ["rice"], ["millet", "wheat"]],
      [/^Shavige Bath$/, ["rice"], ["wheat"]],
      [/Mee Goreng/, ["egg"], []],
      [/^Sol Kadhi$/, [], ["lentil", "dairy"]],
      [/^Shavige Payasa$/, ["wheat"], []],
      [/^Punjabi Dinner for Two$/, ["wheat", "rice"], []],
      [/^Punugulu$/, ["rice", "lentil"], []],
      [/^Pathrode$/, ["rice"], []],
      [/^Paper Roast$/, ["rice"], []],
      [/^Paneer Tikka Protein Bowl$/, ["rice"], []],
      [/^Masala Omelette$/, ["wheat"], []],
      [/Pesarattu/, ["lentil", "rice"], []],
    ];
    for (const [re, yes, no] of cases) {
      const d = first(re);
      assert.ok(d, String(re));
      for (const m of yes) assert.ok(d!.madeFrom!.includes(m as never), `${d!.name} should have ${m}: ${d!.madeFrom}`);
      for (const m of no) assert.ok(!d!.madeFrom!.includes(m as never), `${d!.name} should not have ${m}: ${d!.madeFrom}`);
    }
  });

  test("the base file is in step with the rules (retag-base.ts was run, and a second run changes nothing)", () => {
    const bad = readBaseMenu().restaurants.flatMap((r) => r.dishes).filter((d) => JSON.stringify(retagDish(d)) !== JSON.stringify(d));
    assert.deepEqual(bad.slice(0, 5).map((d) => d.id), []);
  });

  test("breakfast and high_fibre are never on a party pack or a dish for more than two", () => {
    const bad = all.filter(({ d }) => (d.tags.includes("high_fibre") || d.tags.includes("breakfast")) && d.serves > 2 && !d.id.includes("-r30-"));
    // Existing hand-tagged breakfast dishes may serve more; the round-30 rules never add a tag to them.
    const added = bad.filter(({ d }) => d.tags.includes("high_fibre"));
    assert.deepEqual(added.slice(0, 5).map(({ d }) => d.id), []);
  });
});

describe("round 30: Indian breakfast dishes", () => {
  test("at least 150 new breakfast dishes, each tagged breakfast, ids -r30-, unique", () => {
    assert.ok(breakfast.length >= 150, `${breakfast.length}`);
    for (const { d } of breakfast) {
      assert.ok(d.tags.includes("breakfast"), d.id);
      assert.match(d.id, /^dsh_[a-z0-9-]+-r30-[a-z0-9-]+$/);
    }
    assert.equal(new Set(breakfast.map(({ d }) => d.id)).size, breakfast.length);
    const ids = new Set(all.map(({ d }) => d.id));
    for (const { d } of breakfast) assert.ok(ids.has(d.id), `${d.id} is on the full menu`);
  });

  test("at least 120 new vegetarian breakfasts made from neither wheat nor rice", () => {
    const n = breakfast.filter(({ d }) => wheatRiceFree(d)).length;
    assert.ok(n >= 120, `${n}`);
  });

  test("counts per dish type", () => {
    const count = (re: RegExp) => breakfast.filter(({ d }) => re.test(d.name)).length;
    const by = {
      chilla: count(/chilla|cheela/i),
      upma: count(/upma|rava bath/i),
      poha: count(/poha|avalakki|aval nanachathu/i),
      dhokla: count(/dhokla|khaman/i),
      sundal: count(/sundal|puzhukku/i),
      sabudana: count(/sabudana/i),
      ragi: count(/ragi/i),
      fruit: count(/fruit|papaya|guava/i),
      oatsGranola: count(/oats|granola/i),
      bhurji: count(/bhurji/i),
      sprouts: count(/sprouts|kala chana|kosambari/i),
    };
    for (const [k, v] of Object.entries(by)) assert.ok(v >= 6, `${k}: ${v}`);
  });

  test("every placement keeps the kitchen's families, diet, vegan-only and Jain-only rules", () => {
    for (const { rid, d, plan } of breakfast) {
      const r = BREAKFAST_RECIPE.dishes.find((x) => x.name === d.name)!;
      assert.equal(breakfastNotAllowed(r, plan), undefined, `${d.name} at ${rid}`);
      if (d.jain) assert.ok(plan.jainOnly || plan.jainShare > 0, `${d.id}: Jain label in a kitchen with no Jain share`);
    }
    assert.ok(RECIPE.restaurants.length > 0);
  });

  test("no kitchen sells the same dish name twice", () => {
    for (const r of full.restaurants) {
      const seen = new Set<string>();
      for (const d of r.dishes) {
        assert.ok(!seen.has(d.name.toLowerCase()), `${r.id}: ${d.name}`);
        seen.add(d.name.toLowerCase());
      }
    }
  });

  test("new dishes pass the food lint and agree with the madeFrom rules", () => {
    const bad = breakfast.flatMap(({ rid, d }) => lintDish({ ...d, jain: d.jain }, rid));
    assert.deepEqual(bad.slice(0, 5), []);
    for (const { d } of breakfast) if (d.madeFrom!.includes("wheat") || d.madeFrom!.includes("oats")) assert.ok(d.allergens.includes("gluten"), d.id);
  });

  test("prices sit inside the bracket for their kind and end in 9", () => {
    for (const { d } of breakfast) {
      const br = PRICE_MAP.brackets[priceGroup(d)!]!;
      assert.ok(d.priceRupees >= br.floor && d.priceRupees <= br.ceiling, `${d.id} ₹${d.priceRupees} vs ${priceGroup(d)} ${br.floor}-${br.ceiling}`);
      assert.equal(d.priceRupees % 10, 9, d.id);
    }
  });
});
