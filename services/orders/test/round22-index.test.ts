// Round 22 (Carmack): the menu index. searchMenu / countMenu / lookupDish / listRestaurantCards now look up
// candidates in posting lists and hand out frozen shared dishes. These tests pin that the answers are the
// same as a plain scan would give, plus the new options (kind, style, crust, size, maxPerRestaurant,
// excludeDishIds, total, countMenu, the kind-specialist filter).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createOrdersService, dietAllows, distanceKm, isOpenAt } from "../src/index.ts";
import { tokens } from "../src/menu-index.ts";
import type { Allergen, Diet, DishHit, MenuSearchQuery } from "../src/types.ts";

const T0 = Date.parse("2026-12-23T14:00:00.000Z"); // 19:30 IST
const svc = createOrdersService({ now: () => T0 });
const CUSTOMERS = ["cus_demo", "cus_demo2", "cus_demo3"];

/** The pre-index algorithm, written out plainly over public reads: every kitchen, every dish, then sort. */
function reference(q: MenuSearchQuery): { hits: Array<{ id: string; score: number }>; total: number } {
  const c = svc.getCustomer(q.customerId)!;
  const tp = c.tasteProfile;
  const rank: Record<Diet, number> = { veg: 0, egg: 1, non_veg: 2 };
  const diet = q.diet && rank[q.diet] < rank[tp.diet] ? q.diet : tp.diet;
  const excl = new Set<Allergen>([...tp.allergens, ...(q.excludeAllergens ?? [])]);
  const qTokens = q.text ? tokens(q.text) : [];
  const likes = tp.likes.flatMap(tokens);
  const dislikes = tp.dislikes.flatMap(tokens);
  const kinds = q.kind ? new Set([q.kind]) : q.kinds ? new Set(q.kinds) : undefined;
  const out: Array<{ id: string; score: number }> = [];
  for (const { restaurant: r } of svc.listRestaurants(q.customerId)) {
    const km = distanceKm(r.location, c.address.location);
    if (km > 10) continue;
    if ((q.openNow ?? true) && !isOpenAt(r.openHours, T0)) continue;
    if (q.cuisines?.length && !r.cuisines.some((x) => q.cuisines!.includes(x))) continue;
    for (const d of svc.getRestaurant(r.id)!.dishes) {
      if (!d.available || !dietAllows(diet, d.diet) || d.allergens.some((a) => excl.has(a))) continue;
      if (tp.jain && !d.jain) continue;
      if (tp.vegan && (d.diet !== "veg" || d.allergens.some((a) => a === "dairy" || a === "egg"))) continue;
      if (q.courses?.length && !q.courses.includes(d.course)) continue;
      if (kinds && !(d.kind && kinds.has(d.kind))) continue;
      if (q.style !== undefined && d.style !== q.style) continue;
      if (q.crust !== undefined && d.crust !== q.crust) continue;
      if (q.size !== undefined && d.size !== q.size) continue;
      if (q.jain && !d.jain) continue;
      if (q.tags?.length && !d.tags.some((x) => q.tags!.includes(x))) continue;
      if (q.minSpice !== undefined && d.spiceLevel < q.minSpice) continue;
      if (q.maxSpice !== undefined && d.spiceLevel > q.maxSpice) continue;
      if (q.maxPricePaise !== undefined && d.pricePaise > q.maxPricePaise) continue;
      if (q.excludeDishIds?.includes(d.id)) continue;
      const hay = new Set(tokens([d.name, d.tags.join(" "), r.cuisines.join(" "), r.name, d.description].join(" ")));
      const nameToks = new Set(tokens(d.name + " " + d.tags.join(" ")));
      let score = 0;
      if (qTokens.length) {
        let matched = 0;
        for (const tk of qTokens) {
          if (nameToks.has(tk)) (matched++, (score += 10));
          else if (hay.has(tk)) (matched++, (score += 4));
        }
        if (!matched) continue;
        // Round 27: the query words side by side in the dish name score 5 more ("butter chicken").
        const nt = tokens(d.name);
        if (qTokens.length >= 2 && nt.some((_, s0) => qTokens.every((tk, j) => nt[s0 + j] === tk))) score += nt.length === qTokens.length ? 8 : 5;
      }
      if (likes.some((l) => hay.has(l))) score += 3;
      if (dislikes.some((l) => hay.has(l))) score -= 5;
      score -= Math.abs(d.spiceLevel - tp.spiceLevel);
      score -= km * 0.3;
      out.push({ id: d.id, score });
    }
  }
  out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { hits: out.slice(0, Math.max(1, Math.min(50, q.limit ?? 20))), total: out.length };
}

const QUERIES: Array<Omit<MenuSearchQuery, "customerId">> = [
  {},
  { text: "biryani" },
  { text: "paneer tikka pizza", limit: 50 },
  { text: "something sweet chocolate" },
  { courses: ["main"], maxSpice: 2, limit: 50 },
  { courses: ["dessert"], maxPricePaise: 20000 },
  { cuisines: ["chinese"], text: "noodles" },
  { kind: "pizza", limit: 50 },
  { kind: "momos", style: "steamed" },
  { kind: "pizza", crust: "thin", size: "large" },
  { kinds: ["cake", "pastry", "cheesecake"], limit: 30 },
  { kind: "dosa", text: "masala", openNow: false },
  { tags: ["light"], courses: ["main", "combo"] },
  { text: "dal makhani", diet: "veg", excludeAllergens: ["dairy"] },
];

describe("round 22 index: same answers as a plain scan", () => {
  for (const cid of CUSTOMERS)
    for (const q of QUERIES)
      test(`${cid} ${JSON.stringify(q)}`, () => {
        const got = svc.searchMenu({ customerId: cid, ...q });
        const want = reference({ customerId: cid, ...q });
        assert.deepEqual(got.map((h) => h.dish.id), want.hits.map((h) => h.id));
        assert.equal(got.total, want.total, "total counts every match, beyond the page");
        const n = svc.countMenu(cid, q);
        assert.equal(n.dishes, want.total, "countMenu agrees with searchMenu");
      });
});

describe("round 22 searchMenu options", () => {
  test("kind: every hit is that kind; a kind the menu lacks gives nothing", () => {
    const pizzas = svc.searchMenu({ customerId: "cus_demo2", kind: "pizza", limit: 50 });
    assert.equal(pizzas.length, 50);
    assert.ok(pizzas.every((h) => h.dish.kind === "pizza"));
    assert.ok(pizzas.total > 50);
    assert.equal(svc.searchMenu({ customerId: "cus_demo2", kind: "pizza", kinds: ["cake"] }).length, 0);
  });

  test("diet and allergens still apply: a veg customer never sees a non-veg pizza, a peanut allergy never a peanut", () => {
    const hits = svc.searchMenu({ customerId: "cus_demo", kind: "pizza", limit: 50 });
    assert.ok(hits.length > 0);
    for (const h of hits) {
      assert.equal(h.dish.diet, "veg");
      assert.ok(!h.dish.allergens.includes("peanut"));
    }
    const veg = svc.countMenu("cus_demo", { kind: "pizza" });
    const all = svc.countMenu("cus_demo2", { kind: "pizza" });
    assert.ok(veg.dishes < all.dishes);
  });

  test("maxPerRestaurant caps one kitchen; the best dish still leads", () => {
    const free = svc.searchMenu({ customerId: "cus_demo2", text: "pizza", limit: 30 });
    const capped = svc.searchMenu({ customerId: "cus_demo2", text: "pizza", limit: 30, maxPerRestaurant: 2 });
    const per = new Map<string, number>();
    for (const h of capped) per.set(h.restaurant.id, (per.get(h.restaurant.id) ?? 0) + 1);
    assert.ok([...per.values()].every((n) => n <= 2));
    assert.ok(per.size > new Set(free.map((h) => h.restaurant.id)).size, "more kitchens in the page");
    assert.equal(capped[0]!.dish.id, free[0]!.dish.id);
    assert.equal(capped.total, free.total, "total ignores the cap");
  });

  test("excludeDishIds: never returned, and not counted", () => {
    const first = svc.searchMenu({ customerId: "cus_demo2", kind: "momos", limit: 5 });
    const drop = first.slice(0, 3).map((h) => h.dish.id);
    const again = svc.searchMenu({ customerId: "cus_demo2", kind: "momos", limit: 5, excludeDishIds: drop });
    assert.ok(again.every((h) => !drop.includes(h.dish.id)));
    assert.equal(again.total, first.total - 3);
    assert.equal(svc.countMenu("cus_demo2", { kind: "momos", excludeDishIds: drop }).dishes, first.total - 3);
  });

  test("style, crust and size are exact", () => {
    for (const h of svc.searchMenu({ customerId: "cus_demo2", kind: "momos", style: "tandoori", limit: 50 })) assert.equal(h.dish.style, "tandoori");
    for (const h of svc.searchMenu({ customerId: "cus_demo2", crust: "cheese_burst", size: "medium", limit: 50 })) {
      assert.equal(h.dish.crust, "cheese_burst");
      assert.equal(h.dish.size, "medium");
    }
  });

  test("total is not enumerable: old callers and deepEqual see a plain array", () => {
    const hits = svc.searchMenu({ customerId: "cus_demo", text: "dosa", limit: 3 });
    assert.deepEqual(Object.keys(hits), ["0", "1", "2"]);
    assert.equal(typeof hits.total, "number");
    assert.equal(JSON.stringify(hits).startsWith("["), true);
  });

  test("countMenu: kitchens too, bad input refused", () => {
    const n = svc.countMenu("cus_demo2", { kind: "pizza" });
    const kitchens = new Set(svc.searchMenu({ customerId: "cus_demo2", kind: "pizza", limit: 50, maxPerRestaurant: 1 }).map((h) => h.restaurant.id));
    assert.equal(n.kitchens, kitchens.size);
    assert.throws(() => svc.countMenu("cus_nobody", {}), /not found|No customer/i);
  });
});

describe("round 22 frozen shared dishes", () => {
  test("getDish and searchMenu hand out the same frozen object", () => {
    const h = svc.searchMenu({ customerId: "cus_demo", text: "dosa", limit: 1 })[0] as DishHit;
    const d = svc.getDish(h.dish.id)!;
    assert.equal(d, h.dish);
    assert.ok(Object.isFrozen(d) && Object.isFrozen(d.allergens) && Object.isFrozen(d.tags));
  });

  test("a closed kitchen drops out at once (the per-turn view is rebuilt), and comes back", () => {
    const s = createOrdersService({ now: () => T0 });
    const h = s.searchMenu({ customerId: "cus_demo", text: "dosa", limit: 1 })[0]!;
    s.setKitchenClosed(h.restaurant.id, true);
    assert.ok(s.searchMenu({ customerId: "cus_demo", text: "dosa", limit: 50 }).every((x) => x.restaurant.id !== h.restaurant.id));
    s.setKitchenClosed(h.restaurant.id, false);
    assert.equal(s.searchMenu({ customerId: "cus_demo", text: "dosa", limit: 1 })[0]!.dish.id, h.dish.id);
  });

  test("a new allergy said mid-session is applied on the next search", () => {
    const s = createOrdersService({ now: () => T0 });
    assert.ok(s.searchMenu({ customerId: "cus_demo2", kind: "cake", limit: 50 }).some((x) => x.dish.allergens.includes("egg")));
    s.updateTasteProfile("cus_demo2", { allergens: ["shellfish", "egg"] });
    assert.ok(s.searchMenu({ customerId: "cus_demo2", kind: "cake", limit: 50 }).every((x) => !x.dish.allergens.includes("egg")));
  });
});

describe("round 22 lookupDish over the name index", () => {
  test("exact and typo-tolerant matches as before", () => {
    const exact = svc.lookupDish({ customerId: "cus_demo", name: "masala dosa", openNow: false });
    assert.ok(exact.length > 0 && exact.every((h) => h.match === "exact"));
    const typo = svc.lookupDish({ customerId: "cus_demo", name: "panner tikka", openNow: false });
    assert.ok(typo.length > 0 && typo.every((h) => /paneer/i.test(h.dish.name)));
    assert.deepEqual(svc.lookupDish({ customerId: "cus_demo", name: "zzzz qqqq" }), []);
  });
});

describe("round 22 listRestaurantCards kind specialists", () => {
  test("kind: only kitchens with 2+ of that kind; top dishes are that kind and fit the customer", () => {
    const cards = svc.listRestaurantCards("cus_demo", { kind: "pizza", limit: 20 });
    assert.ok(cards.length > 0);
    for (const c of cards) {
      const menu = svc.getRestaurant(c.restaurantId)!.dishes;
      assert.ok(menu.filter((d) => d.kind === "pizza" && d.available).length >= 2, c.name);
      for (const t of c.topDishes) {
        const d = svc.getDish(t.dishId)!;
        assert.equal(d.kind, "pizza");
        assert.equal(d.diet, "veg");
      }
    }
    const loose = svc.listRestaurantCards("cus_demo", { kind: "pizza", minKindDishes: 1, limit: 20 });
    assert.ok(loose.length >= cards.length);
  });

  test("strict sort: a total order, so the same ask gives the same list every time", () => {
    for (const sort of ["nearest", "rating", "fastest"] as const) {
      const a = svc.listRestaurantCards("cus_demo2", { kind: "momos", sort, limit: 20 });
      const b = svc.listRestaurantCards("cus_demo2", { kind: "momos", sort, limit: 20 });
      assert.deepEqual(a.map((c) => c.restaurantId), b.map((c) => c.restaurantId));
      for (let i = 1; i < a.length; i++) {
        if (sort === "nearest") assert.ok(a[i - 1]!.distanceKm <= a[i]!.distanceKm);
        if (sort === "rating") assert.ok((a[i - 1]!.rating ?? 0) >= (a[i]!.rating ?? 0));
        if (sort === "fastest") assert.ok(a[i - 1]!.eta.minMinutes <= a[i]!.eta.minMinutes);
      }
    }
  });

  test("an unknown kind is a bad request", () => {
    assert.throws(() => svc.listRestaurantCards("cus_demo", { kind: "spaceship" as never }), /Unknown kind/);
  });
});

describe("round 22 speed (loose guard, not a benchmark)", () => {
  test("200 warm searches over 12k dishes in well under a second", () => {
    const t = performance.now();
    for (let i = 0; i < 200; i++) svc.searchMenu({ customerId: "cus_demo2", courses: ["main"], maxSpice: (i % 5) as 0, limit: 50 });
    assert.ok(performance.now() - t < 1000, `${(performance.now() - t).toFixed(0)} ms`);
  });
});
