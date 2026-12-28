// Round 15: the prototype serves Koramangala only. Run: npm test   (from the repo root)
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { seedCustomers, seedRestaurants } from "../src/index.ts";

const inBox = (p: { lat: number; lng: number }) => p.lat >= 12.925 && p.lat <= 12.94 && p.lng >= 77.612 && p.lng <= 77.635;
const OLD = /Jayanagar|Indiranagar|HSR|Whitefield|Basavanagudi|Malleshwaram|JP Nagar|Hebbal|Bellandur|Electronic City|VV Puram/;

test("every restaurant is in Koramangala, at its own spot; the catalogue keeps its size", () => {
  const rs = seedRestaurants.restaurants;
  assert.equal(rs.length, 148);
  // Round 27: restaurants.json's 12,203 plus 100,000 generated dishes, in the same 148 kitchens.
  assert.equal(rs.reduce((n, r) => n + r.dishes.length, 0), 112380); // round 30: + 177 breakfast dishes
  for (const r of rs) {
    assert.equal(r.area, "Koramangala", r.id);
    assert.ok(inBox(r.location), `${r.id} is outside Koramangala`);
  }
  assert.equal(new Set(rs.map((r) => `${r.location.lat},${r.location.lng}`)).size, rs.length, "no two kitchens stacked");
  assert.doesNotMatch(JSON.stringify(rs), OLD, "no blurb or review names another neighbourhood");
});

test("demo customers live in Koramangala, apart from each other", () => {
  const cs = seedCustomers.customers;
  for (const c of cs) {
    assert.equal(c.address.area, "Koramangala", c.id);
    assert.match(c.address.line, /, Koramangala$/);
    assert.ok(inBox(c.address.location), c.id);
  }
  assert.equal(new Set(cs.map((c) => `${c.address.location.lat},${c.address.location.lng}`)).size, cs.length);
});

test("koramangala-only.mjs --check: the seeds are what the script makes", () => {
  const script = fileURLToPath(new URL("../scripts/koramangala-only.mjs", import.meta.url));
  assert.match(execFileSync(process.execPath, [script, "--check"], { encoding: "utf8" }), /Koramangala-only/);
});
