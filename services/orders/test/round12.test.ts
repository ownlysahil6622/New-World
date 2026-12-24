// Round 12 (decision 0009): kitchen reviews in the trust sheet respect the customer's diet.
// Run: npm test   (from the repo root)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOrdersService, dishFitsProfile, reviewsForProfile, seedRestaurants, type ReviewProfile } from "../src/index.ts";
import type { Dish, RestaurantReview } from "../src/types.ts";

const orders = createOrdersService();
const kitchens = seedRestaurants.restaurants.map((r) => orders.getRestaurant(r.id)!);

const PROFILES: Record<string, ReviewProfile> = {
  veg: { diet: "veg", allergens: [] },
  egg: { diet: "egg", allergens: [] },
  jain: { diet: "veg", allergens: [], jain: true },
  vegan: { diet: "veg", allergens: [], vegan: true },
  nonVeg: { diet: "non_veg", allergens: [] },
  peanut: { diet: "non_veg", allergens: ["peanut"] },
};

for (const [name, p] of Object.entries(PROFILES)) {
  test(`${name}: every review left is about a dish this customer can eat`, () => {
    let kept = 0;
    for (const { restaurant, dishes } of kitchens) {
      const byId = new Map(dishes.map((d) => [d.id, d]));
      for (const r of reviewsForProfile(restaurant.reviews, dishes, p)) {
        const d = byId.get(r.dishId!);
        assert.ok(d, `${restaurant.name}: review must name a dish on the menu`);
        assert.ok(dishFitsProfile(d, p), `${name} saw a review of ${d.name} (${d.diet})`);
        kept++;
      }
    }
    assert.ok(kept > 0, `${name} still sees some reviews`);
  });
}

test("a veg customer never sees the Ros Omelette review; a non-veg customer does", () => {
  const k = kitchens.find(({ dishes }) => dishes.some((d) => d.name === "Ros Omelette"))!;
  const omelette = k.dishes.find((d) => d.name === "Ros Omelette")!;
  const about = (rs: RestaurantReview[]) => rs.some((r) => r.dishId === omelette.id);
  assert.ok(about(k.restaurant.reviews ?? []), "fixture: the seed has a review of it");
  assert.ok(!about(reviewsForProfile(k.restaurant.reviews, k.dishes, PROFILES.veg!)));
  assert.ok(about(reviewsForProfile(k.restaurant.reviews, k.dishes, PROFILES.nonVeg!)));
});

const dish = (id: string, diet: Dish["diet"], extra: Partial<Dish> = {}) =>
  ({ id, diet, allergens: [], jain: false, ...extra }) as Pick<Dish, "id" | "diet" | "allergens" | "jain">;
const review = (dishId: string | undefined, text = "Good.") => ({ dishId, name: "Sample", stars: 4, text });

test("no review left means an empty list, never a wrong one", () => {
  const dishes = [dish("dsh_chicken", "non_veg"), dish("dsh_egg", "egg")];
  const rs = [review("dsh_chicken"), review("dsh_egg")];
  assert.deepEqual(reviewsForProfile(rs, dishes, PROFILES.veg!), []);
  assert.deepEqual(reviewsForProfile(undefined, dishes, PROFILES.veg!), []);
  assert.equal(reviewsForProfile(rs, dishes, PROFILES.egg!).length, 1);
});

test("Jain, vegan and allergy rules apply; unknown or unlinked dishes are dropped for anyone with a rule", () => {
  const dishes = [
    dish("dsh_paneer", "veg", { allergens: ["dairy"] }),
    dish("dsh_jain", "veg", { jain: true }),
    dish("dsh_satay", "veg", { allergens: ["peanut"] }),
  ];
  const rs = [review("dsh_paneer"), review("dsh_jain"), review("dsh_satay"), review(undefined), review("dsh_gone")];
  assert.deepEqual(reviewsForProfile(rs, dishes, PROFILES.jain!).map((r) => r.dishId), ["dsh_jain"]);
  assert.deepEqual(reviewsForProfile(rs, dishes, PROFILES.vegan!).map((r) => r.dishId), ["dsh_jain", "dsh_satay"]);
  assert.deepEqual(reviewsForProfile(rs, dishes, PROFILES.peanut!).map((r) => r.dishId), ["dsh_paneer", "dsh_jain"]);
  assert.equal(reviewsForProfile(rs, dishes, PROFILES.nonVeg!).length, 5, "no rules: nothing to filter");
});

test("a review on a veg dish that names meat or egg is dropped for veg customers", () => {
  const dishes = [dish("dsh_dal", "veg")];
  const rs = [review("dsh_dal", "Dal was great, better than their chicken."), review("dsh_dal", "Had it with an omelette.")];
  assert.equal(reviewsForProfile(rs, dishes, PROFILES.veg!).length, 0);
  assert.equal(reviewsForProfile(rs, dishes, PROFILES.egg!).length, 1);
  assert.equal(reviewsForProfile(rs, dishes, PROFILES.nonVeg!).length, 2);
});

test("no absurd over-filtering: paneer bhurji and meaty mushrooms are veg; egg bhurji is not", () => {
  const dishes = [dish("dsh_pb", "veg"), dish("dsh_mx", "veg")];
  const ok = [review("dsh_pb", "The Paneer Bhurji Sandwich was packed well."), review("dsh_mx", "Mushrooms were meaty and well browned.")];
  assert.equal(reviewsForProfile(ok, dishes, PROFILES.veg!).length, 2);
  assert.equal(reviewsForProfile([review("dsh_pb", "Better than their egg bhurji.")], dishes, PROFILES.veg!).length, 0);
});

test("seed: every veg-dish review a veg customer could read survives the text check", () => {
  let checked = 0;
  for (const k of kitchens) {
    const r = seedRestaurants.restaurants.find((x) => x.id === k.restaurant.id)!;
    const dishOf = (id?: string) => k.dishes.find((d) => d.id === id);
    const fit = (r.reviews ?? []).filter((x) => {
      const d = dishOf(x.dishId);
      return d && d.diet === "veg" && dishFitsProfile(d, PROFILES.veg!);
    });
    checked += fit.length;
    assert.equal(reviewsForProfile(fit, k.dishes, PROFILES.veg!).length, fit.length, k.restaurant.name);
  }
  assert.ok(checked > 100, `checked ${checked}`);
});
