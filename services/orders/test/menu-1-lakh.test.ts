// Round 27: the 100,000 generated dishes (José's food parts, docs/design/0021-menu-1-lakh.md) are honest and
// safe, every one of them. Run: npm test   (from the repo root)
// Generator: services/orders/src/menu-gen/generate.ts. Cross-check against José's Python reference:
//   services/orders/scripts/menu-gen/crosscheck.ts (see its header).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ALLERGEN_ORDER, RECIPE, generateDetailed } from "../src/menu-gen/generate.ts";
import { kwAllergens, lintDish } from "../src/menu-gen/lint.ts";
import { readBaseMenu, readFullMenu } from "../src/menu-gen/load.ts";
import { seedCustomers, validateSeed } from "../src/index.ts";

const base = readBaseMenu();
const detail = generateDetailed(base);
const all = [...detail.entries()].flatMap(([rid, d]) => d.dishes.map((x) => ({ rid, ...x })));
const RANK: Record<string, number> = { vegan: 0, veg: 1, egg: 2, non_veg: 3 };

describe("menu 1 lakh: shape", () => {
  test("exactly 100,000 new dishes, in the existing 148 kitchens, each kitchen its planned count", () => {
    assert.equal(all.length, 100_000);
    assert.equal(base.restaurants.length, 148);
    const ids = new Set(base.restaurants.map((r) => r.id));
    let moved = 0;
    for (const p of RECIPE.restaurants) {
      assert.ok(ids.has(p.id), `${p.id} is an existing kitchen`);
      const d = detail.get(p.id)!;
      assert.equal(d.dishes.length, d.target, p.id);
      moved += Math.abs(d.target - p.newDishes);
    }
    // Only the dishes the sushi rule pushed over 65% at the three Korean kitchens move (88 each way).
    assert.ok(moved <= 2 * 100, `moved ${moved}`);
  });

  test("never more than 65% of what a kitchen could make", () => {
    for (const [rid, d] of detail) assert.ok(d.dishes.length <= Math.floor(0.65 * d.capacity), `${rid}: ${d.dishes.length} of ${d.capacity}`);
  });

  test("ids are new and unique (dsh_<kitchen>-r27-...), no images, modest sample trust numbers, no offers", () => {
    const seen = new Set(base.restaurants.flatMap((r) => r.dishes.map((d) => d.id)));
    for (const { rid, seed: d } of all) {
      assert.match(d.id, /^dsh_[a-z0-9]+-r27-[a-z0-9-]+$/, d.id);
      assert.ok(!seen.has(d.id), `${rid}: duplicate id ${d.id}`);
      seen.add(d.id);
      assert.deepEqual(d.photo, { placeholder: true, alt: d.name });
      assert.ok(d.rating! >= 3.6 && d.rating! <= 4.1 && d.ratingCount! <= 40 && d.ordersThisWeek! <= 8, d.id);
      assert.doesNotMatch(`${d.name} ${d.description}`, /\b(?:offers?|discounts?|coupons?|bogo|cashback)\b|% off/i, d.id);
    }
  });

  test("no dish name twice in one kitchen (any case), new or old", () => {
    for (const r of readFullMenu().restaurants) {
      const names = r.dishes.map((d) => d.name.toLowerCase());
      assert.equal(new Set(names).size, names.length, r.id);
    }
  });

  test("mango and jackfruit are out of season (listed, not orderable); everything else is on", () => {
    for (const { seed: d } of all) assert.equal(d.available, !/\b(mango|mangoes|aam|aamras|jackfruit|kathal|chakka)\b/i.test(d.name), d.name);
  });
});

describe("menu 1 lakh: food truth (every dish)", () => {
  test("allergens are exactly the union of the parts (and the template's own)", () => {
    for (const { seed: d, built: b } of all) {
      const want = new Set([...b.templateAllergens, ...b.parts.flatMap((p) => p.allergens)]);
      // A template marked eggUnlessEggless (cakes, brownies) has egg unless its egg slot is "none" (the eggless part).
      const t = RECIPE.families[b.family]!.templates.find((x) => x.id === b.template)!;
      const eggSlot = t.slots.indexOf("egg");
      if (t.eggUnlessEggless && eggSlot >= 0 && b.parts[eggSlot]!.id === "none") want.add("egg");
      assert.deepEqual(d.allergens, ALLERGEN_ORDER.filter((a) => want.has(a)), d.id);
    }
  });

  test("diet is the strictest part; Jain only when every part is Jain-ok and the dish is veg", () => {
    for (const { seed: d, built: b } of all) {
      const rank = Math.max(...b.parts.map((p) => RANK[p.diet]!));
      assert.ok(RANK[d.diet]! >= rank, `${d.id}: ${d.diet} but a part is ${rank}`);
      if (d.jain) {
        assert.ok(b.parts.every((p) => p.jain), `${d.id}: Jain with a non-Jain part`);
        assert.equal(d.diet, "veg", d.id);
      }
    }
  });

  test("words in the name and description never name an allergen the dish does not declare", () => {
    for (const { seed: d } of all) {
      const said = [...kwAllergens(`${d.name} ${d.description}`)].filter((a) => !d.allergens.includes(a as never));
      assert.deepEqual(said, [], d.id);
    }
  });

  test("no fish, shellfish or egg allergen on a veg dish; 'eggless' never has egg", () => {
    for (const { seed: d } of all) {
      if (d.diet === "veg") assert.ok(!d.allergens.some((a) => a === "fish" || a === "shellfish" || a === "egg"), d.id);
      if (d.diet === "egg") assert.ok(!d.allergens.some((a) => a === "fish" || a === "shellfish"), d.id);
      if (/\beggless\b/i.test(d.name)) assert.ok(!d.allergens.includes("egg"), d.id);
    }
  });

  test("the round 22 food lint passes on every generated dish", () => {
    const bad = all.flatMap(({ rid, seed: d }) => lintDish({ ...d, jain: d.jain }, rid));
    assert.deepEqual(bad.slice(0, 5), []);
  });

  test("the full menu passes validateSeed", () => {
    assert.deepEqual(validateSeed(readFullMenu(), seedCustomers), []);
  });
});

// Round 27 review (Carmack): allergens a dish's name implies but no keyword lint catches, checked the way the
// hand-written seed lists them (every seed Chicken Tikka lists dairy, every Soya Chaap gluten and soy).
describe("menu 1 lakh: hidden allergens of common Indian preparations", () => {
  test("tikka (curd marinade) lists dairy; soya chaap lists gluten and soy; Caesar dressing is never an anchovy one", () => {
    const bad: string[] = [];
    for (const { seed: d } of all) {
      if (/\btikka\b/i.test(d.name) && !d.allergens.includes("dairy")) bad.push(`${d.name}: tikka without dairy`);
      if (/\bsoya chaap\b/i.test(d.name) && !(d.allergens.includes("gluten") && d.allergens.includes("soy"))) bad.push(`${d.name}: soya chaap without gluten+soy`);
      if (/\bcaesar\b/i.test(`${d.name} ${d.description}`) && !d.allergens.includes("fish") && !/vegetarian Caesar/i.test(d.description)) bad.push(`${d.name}: Caesar dressing, fish not listed`);
    }
    assert.deepEqual(bad.slice(0, 10), [], `${bad.length} dishes`);
  });
});

// Round 27, last review (Steve: conservative wins on sample data). Checked on the WHOLE menu, generated and
// hand-written seed alike, so neither side can drift back.
describe("menu 1 lakh: fish sauce, shrimp paste and other usual hidden allergens", () => {
  const full = readFullMenu().restaurants.flatMap((r) => r.dishes.map((d) => ({ rid: r.id, d })));
  const text = (d: { name: string; description: string }) => `${d.name} ${d.description}`;
  // Dishes that usually carry fish sauce or shrimp paste (salted shrimp in kimchi).
  const PASTE = /\b(?:tom yum|tom kha|curry laksa|laksa|penang|panang|nasi goreng|nasi lemak|mee goreng|kimchi|thai (?:green|red|yellow) curry|(?:green|red|yellow|massaman) curry paste|massaman|som tam|papaya salad|pad thai)\b/i;

  test("tom yum, laksa, Penang, Thai curries, nasi goreng, kimchi, som tam, pad thai: list fish or shellfish and are never veg", () => {
    const bad: string[] = [];
    let n = 0;
    for (const { d } of full) {
      if (!PASTE.test(text(d))) continue;
      n++;
      if (!(d.allergens.includes("fish") || d.allergens.includes("shellfish"))) bad.push(`${d.id} ${d.name}: no fish/shellfish`);
      if (d.diet !== "non_veg") bad.push(`${d.id} ${d.name}: diet ${d.diet}`);
      if (/\bvegan (?:kimchi|curry paste|green curry paste|red curry paste)|vegetarian curry paste|made without fish sauce|kimchi is vegan/i.test(d.description))
        bad.push(`${d.id} ${d.name}: claims a fish-free paste`);
    }
    assert.ok(n > 1000, `only ${n} paste dishes found`);
    assert.deepEqual(bad.slice(0, 10), [], `${bad.length} problems`);
  });

  test("handvo lists dairy; puliyogare sesame; a waffle cone egg; batter-fried chicken egg; Chicken Tikka Sandwich dairy", () => {
    const bad: string[] = [];
    const need = (d: { id: string; name: string; allergens: string[] }, a: string, why: string) => {
      if (!d.allergens.includes(a)) bad.push(`${d.id} ${d.name}: ${why} without ${a}`);
    };
    const seen = { handvo: 0, puliyogare: 0, cone: 0, fried: 0, sandwich: 0 };
    for (const { d } of full) {
      const t = text(d);
      if (/\bhandvo\b/i.test(d.name)) (seen.handvo++, need(d, "dairy", "handvo"));
      if (/\bpuliyogare\b/i.test(d.name)) (seen.puliyogare++, need(d, "sesame", "puliyogare"));
      if (/\bwaffle cone\b/i.test(t) || /\bbubble waffle cone\b/i.test(d.name)) {
        seen.cone++, need(d, "egg", "waffle cone");
        if (/\beggless\b/i.test(t) || d.diet === "veg" || d.tags?.includes("vegan")) bad.push(`${d.id} ${d.name}: waffle cone called eggless/veg/vegan`);
      }
      // Batter-fried chicken: the usual egg-and-flour batter. Fried momos and dosa batter are not it.
      if (/\b(?:fried chicken|chicken 65|popcorn chicken|chicken lollipop|korean fried chicken|korean fried (?:boneless )?chicken|crispy chicken|chicken strips)\b/i.test(t) && !/\b(?:momos?|dosa|grilled|tandoori|roast(?:ed)?|steamed|fried rice|pepper-fried|kerala fried|varuthathu|fry piece|pan-fried|stir-fried|tossed in schezwan|in schezwan sauce)\b/i.test(t))
        (seen.fried++, need(d, "egg", "batter-fried chicken"));
      if (/^chicken tikka sandwich$/i.test(d.name)) (seen.sandwich++, need(d, "dairy", "chicken tikka sandwich"));
    }
    for (const [k, v] of Object.entries(seen)) assert.ok(v > 0, `no ${k} dishes found`);
    assert.deepEqual(bad.slice(0, 10), [], `${bad.length} problems`);
  });
});
