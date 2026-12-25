// Round 22 P0 safety hotfix: food words never become allergies; "nut" is peanuts and tree nuts; "tree nut" is tree nuts.
// The full answer matrix is the eval set `safety` (evals/safety.jsonl, 144 cases on fake and real).
import { test } from "node:test";
import assert from "node:assert/strict";
import { understand } from "../src/language/understand.ts";
import { SAFETY_RE } from "../src/answer.ts";

const allergens = (s: string) => [...understand(s, 2).allergens].sort();

test("a dish named next to an allergy is never read as an allergen", () => {
  assert.deepEqual(allergens("I have a nut allergy, is the butter chicken safe?"), ["peanut", "tree_nut"]);
  assert.deepEqual(allergens("nut allergy hai butter chicken chalega"), ["peanut", "tree_nut"]);
  assert.deepEqual(allergens("fish curry no onion"), []);
  assert.deepEqual(allergens("no onion in the egg curry"), []);
  assert.deepEqual(allergens("is the egg curry ok, nut allergy"), ["peanut", "tree_nut"]);
});

test("allergies said in a list still count", () => {
  assert.deepEqual(allergens("without nuts and dairy"), ["dairy", "peanut", "tree_nut"]);
  assert.deepEqual(allergens("sesame aur dairy dono se allergy, lunch for 1"), ["dairy", "sesame"]);
  assert.deepEqual(allergens("my son is allergic to nuts and sesame"), ["peanut", "sesame", "tree_nut"]);
  assert.deepEqual(allergens("mujhe peanuts se allergy hai"), ["peanut"]);
  assert.deepEqual(allergens("I have a tree nut allergy"), ["tree_nut"]);
});

test("safety framings are recognised, plain contains-questions are not", () => {
  for (const s of ["is it safe for a nut allergy", "is it ok for me", "can i eat this", "butter chicken chalega", "kha sakte hai", "is it suitable for someone with a dairy allergy", "can a vegan have this", "good for someone with a nut allergy"])
    assert.ok(SAFETY_RE.test(s), s);
  for (const s of ["does it contain nuts", "is it spicy", "is it good", "is it good for 2"]) assert.ok(!SAFETY_RE.test(s), s);
});
