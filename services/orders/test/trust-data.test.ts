// Demo trust data (decision 0004): the generator is deterministic, the seed stays inside the
// agreed ranges, the loader rejects nonsense, and the service hands the fields to callers.
// Run: npm test   (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { serialise, withTrustData, wordCount } from "../scripts/trust-data.mjs";
import {
  createOrdersService,
  loadCatalogue,
  seedCustomers,
  validateSeed,
  type SeedRestaurantsFile,
} from "../src/index.ts";

const SEED_URL = new URL("../seed/restaurants.json", import.meta.url);
const onDisk = readFileSync(SEED_URL, "utf8");
const seed = JSON.parse(onDisk) as SeedRestaurantsFile;
const T0 = Date.parse("2026-12-23T13:00:00.000Z"); // 18:30 IST
const oneDecimal = (n: number) => Math.round(n * 10) === n * 10;

describe("generator", () => {
  test("re-running gives byte-identical output (the seed on disk is what the script makes)", () => {
    assert.equal(serialise(withTrustData(seed)), onDisk, "run: node services/orders/scripts/trust-data.mjs");
  });

  test("numbers depend on the id, not on file order or on a previous run", () => {
    const stripped = structuredClone(seed);
    for (const r of stripped.restaurants) {
      delete r.rating; delete r.ratingCount; delete r.onTimePct; delete r.hygiene; delete r.reviews;
      for (const d of r.dishes) { delete d.rating; delete d.ratingCount; delete d.ordersThisWeek; }
    }
    const reversed = { ...stripped, restaurants: [...stripped.restaurants].reverse() };
    const a = withTrustData(stripped);
    const b = withTrustData(reversed);
    const byId = new Map(b.restaurants.map((r) => [r.id, r]));
    for (const r of a.restaurants) assert.deepEqual(byId.get(r.id), r, r.id);
    assert.equal(serialise(a), onDisk);
  });

  test("only trust fields change: every other field is left as written", () => {
    const keep = (f: SeedRestaurantsFile) =>
      JSON.stringify(f.restaurants.map(({ rating, ratingCount, onTimePct, hygiene, reviews, ...r }) => ({
        ...r,
        dishes: r.dishes.map(({ rating: _a, ratingCount: _b, ordersThisWeek: _c, ...d }) => d),
      })));
    assert.equal(keep(withTrustData(seed)), keep(seed));
  });
});

describe("seed ranges (plausible, varied, not all glowing)", () => {
  test("every restaurant and dish has trust data in range", () => {
    assert.equal(seed.restaurants.length, 148);
    let dishes = 0;
    for (const r of seed.restaurants) {
      assert.ok(r.rating! >= 3.7 && r.rating! <= 4.7 && oneDecimal(r.rating!), `${r.id} rating ${r.rating}`);
      assert.ok(Number.isInteger(r.ratingCount) && r.ratingCount! > 0, r.id);
      assert.ok(Number.isInteger(r.onTimePct) && r.onTimePct! >= 82 && r.onTimePct! <= 98, r.id);
      assert.ok(r.hygiene === "A" || r.hygiene === "B", r.id);
      for (const d of r.dishes) {
        dishes++;
        assert.ok(d.rating! >= 3.6 && d.rating! <= 4.9 && oneDecimal(d.rating!), `${d.id} rating ${d.rating}`);
        assert.ok(Number.isInteger(d.ratingCount) && d.ratingCount! >= 20 && d.ratingCount! <= 3000, d.id);
        assert.ok(Number.isInteger(d.ordersThisWeek) && d.ordersThisWeek! >= 0 && d.ordersThisWeek! <= 400, d.id);
        if (!d.available) assert.equal(d.ordersThisWeek, 0, `${d.id} is not available`);
      }
    }
    assert.equal(dishes, 12203);
  });

  test("varied: hygiene is mostly A with some B, ratings spread, mains rated more than drinks", () => {
    const b = seed.restaurants.filter((r) => r.hygiene === "B").length;
    assert.ok(b >= 5 && b <= seed.restaurants.length / 3, `B grades: ${b}`);
    const all = seed.restaurants.flatMap((r) => r.dishes);
    assert.ok(all.some((d) => d.rating! < 3.9) && all.some((d) => d.rating! >= 4.7));
    const avg = (course: string) => {
      const xs = all.filter((d) => d.course === course).map((d) => d.ratingCount!);
      return xs.reduce((a, x) => a + x, 0) / xs.length;
    };
    assert.ok(avg("main") > avg("drink") && avg("main") > avg("side"));
  });

  test("3 short reviews per restaurant, about real dishes, at least one fair 3-4 star", () => {
    for (const r of seed.restaurants) {
      const reviews = r.reviews!;
      assert.equal(reviews.length, 3, r.id);
      assert.ok(reviews.some((v) => v.stars <= 4), `${r.id}: all five-star`);
      assert.equal(new Set(reviews.map((v) => v.dishId)).size, 3, `${r.id}: same dish twice`);
      for (const v of reviews) {
        const dish = r.dishes.find((d) => d.id === v.dishId);
        assert.ok(dish, `${r.id}: review dish ${v.dishId} not on the menu`);
        assert.ok(v.stars >= 3 && v.stars <= 5, r.id);
        const n = wordCount(v.text);
        assert.ok(n >= 8 && n <= 20, `${r.id}: ${n} words`);
        assert.match(v.name, /^[A-Z][a-z]+ [A-Z]\.$/, `${r.id}: name "${v.name}"`);
        assert.ok(v.text.includes(dish.name.replace(/\s*\([^)]*\)\s*/g, " ").trim()), `${r.id}: text does not name the dish`);
      }
    }
  });
});

describe("review copy reads like people, not a template", () => {
  const all = seed.restaurants.flatMap((r) =>
    r.reviews!.map((v) => ({ r, v, dish: r.dishes.find((d) => d.id === v.dishId)! })));
  const spoken = (name: string) => name.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  /** The review with the dish's own name taken out, so "Chilli Chicken" or "Egg Puff" in a name does not count. */
  const body = (x: (typeof all)[number]) => x.v.text.replace(spoken(x.dish.name), "");

  test("all 444 review texts are unique", () => {
    assert.equal(all.length, 444);
    const seen = new Map<string, string>();
    for (const { r, v } of all) {
      assert.ok(!seen.has(v.text), `"${v.text}" in ${r.id} and ${seen.get(v.text)}`);
      seen.set(v.text, r.id);
    }
  });

  test("no sentence is reused: each review's opening observation appears once in the whole seed", () => {
    const firsts = all.map((x) => body(x).split(/(?<=\.)\s/)[0]);
    const dupes = firsts.filter((s, i) => firsts.indexOf(s) !== i);
    assert.deepEqual(dupes, []);
  });

  test("no meat, fish or egg words in a review of a veg dish", () => {
    const meat = /\b(chicken|mutton|lamb|goat|fish|prawns?|crab|eggs?|meat|beef|pork|keema|seafood|bones?|kebabs?)\b/i;
    for (const x of all) {
      if (x.dish.diet !== "veg") continue;
      assert.doesNotMatch(body(x), meat, `${x.dish.id} is veg: "${x.v.text}"`);
    }
  });

  test("spice talk (complaint or praise) only on dishes at spice level 2 or more", () => {
    const spice = /\b(spicy|spicier|chilli|chillies|heat|fiery|sweat|burn(t|ing)?)\b/i;
    for (const x of all) {
      if (spice.test(body(x))) assert.ok(x.dish.spiceLevel >= 2, `${x.dish.id} is spice ${x.dish.spiceLevel}: "${x.v.text}"`);
    }
  });

  test("stars still spread: some 3s, mostly 4s, plenty of 5s", () => {
    const n = (s: number) => all.filter((x) => x.v.stars === s).length;
    assert.ok(n(3) >= all.length * 0.06 && n(3) <= all.length * 0.22, `3 stars: ${n(3)} of ${all.length}`);
    assert.ok(n(4) > n(5) && n(5) >= 35, `4 stars: ${n(4)}, 5 stars: ${n(5)}`);
  });
});

describe("loader validation", () => {
  const problemsWith = (mut: (f: SeedRestaurantsFile) => void) => {
    const f = structuredClone(seed);
    mut(f);
    return validateSeed(f, seedCustomers);
  };
  const r0 = seed.restaurants[0]!.id;
  const d0 = seed.restaurants[0]!.dishes[0]!.id;

  test("the shipped seed is valid", () => assert.deepEqual(validateSeed(seed, seedCustomers), []));

  test("fields are optional: a seed without trust data still loads", () => {
    assert.deepEqual(problemsWith((f) => {
      for (const r of f.restaurants) {
        delete r.rating; delete r.reviews; delete r.hygiene;
        for (const d of r.dishes) delete d.rating;
      }
    }), []);
  });

  const bad: Array<[string, (f: SeedRestaurantsFile) => void, RegExp]> = [
    ["dish rating over 5", (f) => { f.restaurants[0]!.dishes[0]!.rating = 5.2; }, new RegExp(`${d0}: rating`)],
    ["dish rating with two decimals", (f) => { f.restaurants[0]!.dishes[0]!.rating = 4.25; }, /rating must be 1.0-5.0/],
    ["negative ratingCount", (f) => { f.restaurants[0]!.dishes[0]!.ratingCount = -1; }, /ratingCount must be/],
    ["fractional ordersThisWeek", (f) => { f.restaurants[0]!.dishes[0]!.ordersThisWeek = 2.5; }, /ordersThisWeek must be/],
    ["restaurant rating of 0", (f) => { f.restaurants[0]!.rating = 0; }, new RegExp(`${r0}: rating`)],
    ["onTimePct over 100", (f) => { f.restaurants[0]!.onTimePct = 101; }, /onTimePct must be/],
    ["hygiene C", (f) => { (f.restaurants[0] as { hygiene?: string }).hygiene = "C"; }, /hygiene must be "A" or "B"/],
    ["review of another restaurant's dish", (f) => { f.restaurants[0]!.reviews![0]!.dishId = f.restaurants[1]!.dishes[0]!.id; }, /is not on this menu/],
    ["review with 6 stars", (f) => { f.restaurants[0]!.reviews![0]!.stars = 6; }, /stars must be/],
    ["review with empty text", (f) => { f.restaurants[0]!.reviews![0]!.text = " "; }, /text missing/],
    ["review without a name", (f) => { f.restaurants[0]!.reviews![0]!.name = ""; }, /name missing/],
    ["too many reviews", (f) => { const v = f.restaurants[0]!.reviews!; v.push(...v, ...v); }, /at most 5 reviews/],
  ];
  for (const [name, mut, re] of bad) {
    test(`rejects ${name}`, () => {
      const p = problemsWith(mut);
      assert.ok(p.some((x) => re.test(x)), `expected ${re}, got ${JSON.stringify(p)}`);
      assert.throws(() => loadCatalogue((() => { const f = structuredClone(seed); mut(f); return f; })(), seedCustomers));
    });
  }
});

describe("service exposes trust data", () => {
  const svc = createOrdersService({ now: () => T0 });
  const r = seed.restaurants[0]!;
  const d = r.dishes[0]!;

  test("getRestaurant returns restaurant trust fields, reviews and dish ratings", () => {
    const got = svc.getRestaurant(r.id)!;
    assert.equal(got.restaurant.rating, r.rating);
    assert.equal(got.restaurant.ratingCount, r.ratingCount);
    assert.equal(got.restaurant.onTimePct, r.onTimePct);
    assert.equal(got.restaurant.hygiene, r.hygiene);
    assert.deepEqual(got.restaurant.reviews, r.reviews);
    const gd = got.dishes.find((x) => x.id === d.id)!;
    assert.deepEqual([gd.rating, gd.ratingCount, gd.ordersThisWeek], [d.rating, d.ratingCount, d.ordersThisWeek]);
  });

  test("getDish returns rating, ratingCount, ordersThisWeek", () => {
    const gd = svc.getDish(d.id)!;
    assert.deepEqual([gd.rating, gd.ratingCount, gd.ordersThisWeek], [d.rating, d.ratingCount, d.ordersThisWeek]);
  });

  test("searchMenu hits carry dish ratings and restaurant rating, on-time and hygiene", () => {
    const hits = svc.searchMenu({ customerId: "cus_demo", limit: 10 });
    assert.ok(hits.length > 0);
    for (const h of hits) {
      assert.equal(typeof h.dish.rating, "number");
      assert.equal(typeof h.dish.ordersThisWeek, "number");
      assert.equal(typeof h.restaurant.rating, "number");
      assert.equal(typeof h.restaurant.onTimePct, "number");
      assert.ok(h.restaurant.hygiene === "A" || h.restaurant.hygiene === "B");
    }
  });

  test("returned data is a copy: editing it does not change the catalogue", () => {
    const got = svc.getRestaurant(r.id)!;
    got.restaurant.reviews![0]!.stars = 1;
    assert.throws(() => { got.dishes[0]!.rating = 1; }, TypeError); // round 22: dishes are frozen
    assert.equal(svc.getRestaurant(r.id)!.restaurant.reviews![0]!.stars, r.reviews![0]!.stars);
    assert.equal(svc.getDish(r.dishes[0]!.id)!.rating, r.dishes[0]!.rating);
  });
});
