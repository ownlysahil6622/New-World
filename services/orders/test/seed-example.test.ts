// Smoke test: the example seed matches the contract's basic rules.
// Werner replaces this with full seed validation for restaurants.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SeedRestaurantsFile } from "../src/types.ts";

const file = JSON.parse(
  readFileSync(new URL("../seed/restaurants.example.json", import.meta.url), "utf8"),
) as SeedRestaurantsFile;

test("example seed follows id, money and length rules", () => {
  assert.equal(file.version, 1);
  for (const r of file.restaurants) {
    assert.match(r.id, /^rst_[a-z0-9-]+$/);
    assert.ok(Number.isInteger(r.packagingFeeRupees));
    for (const d of r.dishes) {
      assert.match(d.id, /^dsh_[a-z0-9-]+$/);
      assert.ok(Number.isInteger(d.priceRupees) && d.priceRupees > 0);
      assert.ok(d.description.length <= 160, d.id);
      assert.ok(Array.isArray(d.allergens), d.id);
    }
  }
});
