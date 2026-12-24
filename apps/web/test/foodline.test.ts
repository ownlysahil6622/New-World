// Round 12 §7: the food-line formatter. Clause cut at , . ; or " with " (never mid-word, dropped when too
// long), heat words 0–4, serves summed and never guessed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLAUSE_MAX, ROW_LINE_MAX, SHARED_FOR, cardDiet, coverLine, firstClause, foodLine, heatWord, servesOf } from "../app/chat/foodline.ts";
import { GROUP_SHARED_LABEL } from "../../../services/orders/src/group.ts";

test("first clause: cut at , . ; or with", () => {
  assert.equal(firstClause("Black bean and beet patty, vegan mayo, lettuce."), "Black bean and beet patty");
  assert.equal(firstClause("Slow-cooked black lentils. Finished with butter."), "Slow-cooked black lentils");
  assert.equal(firstClause("Paneer tikka; smoky"), "Paneer tikka");
  assert.equal(firstClause("Rice with dal and pickle"), "Rice");
  assert.equal(firstClause("Rice WITH dal"), "Rice");
  assert.equal(firstClause("Withered greens stir fry"), "Withered greens stir fry", "never cuts inside a word");
  assert.equal(firstClause("Without onion, garlic"), "Without onion");
  assert.equal(firstClause(""), "");
  assert.equal(firstClause(undefined), "");
});

test("heat words 0–4", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => heatWord(n)), ["no heat", "mild", "medium", "hot", "very hot"]);
  assert.equal(heatWord(undefined), undefined);
});

test("serves: summed over qty; absent anywhere means omitted", () => {
  assert.equal(servesOf([{ serves: 1, qty: 2 }, { serves: 2, qty: 1 }]), 4);
  assert.equal(servesOf([{ serves: 1, qty: 1 }, { qty: 1 }]), undefined);
  assert.equal(servesOf([]), undefined);
});

test("food line: clause · heat · serves, clause dropped when over the slot", () => {
  const d = { description: "Black bean and beet patty, vegan mayo", spiceLevel: 1, serves: 1, qty: 1 };
  assert.equal(foodLine([d]), "Black bean and beet patty · mild · serves 1");
  assert.equal(foodLine([d], CLAUSE_MAX.row), "Black bean and beet patty · mild · serves 1", "25 chars fit a row (26)");
  assert.equal(foodLine([{ ...d, description: "Black bean and beetroot patty, mayo" }], CLAUSE_MAX.row), "mild · serves 1", "over 26 is dropped, not cut");
  assert.equal(foodLine([{ ...d, serves: undefined }]), "Black bean and beet patty · mild");
  assert.equal(foodLine([{ description: "Dark, tangy chickpeas", spiceLevel: 0, qty: 1 }]), "no heat", "a lone word is not a clause");
  assert.equal(foodLine([{ description: "Dal tadka, ghee", spiceLevel: 0, qty: 1 }]), "Dal tadka · no heat");
  assert.equal(foodLine([{ description: "Penne in a spicy tomato, garlic", spiceLevel: 2, serves: 1, qty: 1 }], CLAUSE_MAX.row, ROW_LINE_MAX), "medium · serves 1", "a row line that would overflow drops its clause");
  assert.equal(foodLine([{ description: "Masala dosa, chutney", spiceLevel: 1, serves: 1, qty: 1 }], CLAUSE_MAX.row, ROW_LINE_MAX), "Masala dosa · mild · serves 1");
  assert.equal(foodLine([]), "");
  // Combos: the main (first) dish gives the clause and the heat.
  assert.equal(foodLine([{ description: "Dum biryani, raita", spiceLevel: 3, serves: 2, qty: 1 }, { description: "Cool raita", spiceLevel: 0, serves: 2, qty: 1 }]), "Dum biryani · hot · serves 4");
  assert.ok(!foodLine([d]).includes("…"), "never an ellipsis");
});

// Steve's review: a group pick says at a glance that every diner is covered, counted from the assignments.
test("group cover line: counted, never assumed", () => {
  const diners = [{ label: "1 veg", count: 1, diet: "veg" as const }, { label: "3 others", count: 3 }];
  const a = (forLabel: string) => ({ dishId: "d", qty: 1, forLabel, checks: [] });
  assert.equal(SHARED_FOR, GROUP_SHARED_LABEL);
  assert.equal(coverLine({ size: 4, diners, assignments: [a("1 veg"), a("3 others")] }), "Covers all 4 · 1 veg");
  assert.equal(coverLine({ size: 4, diners, assignments: [a(SHARED_FOR)] }), "Covers all 4 · 1 veg");
  assert.equal(coverLine({ size: 4, diners, assignments: [a("3 others")] }), "Covers 3 of 4");
  assert.equal(coverLine({ size: 2, diners: [{ label: "2 people", count: 2 }], assignments: [a("2 people")] }), "Covers all 2");
});

test("one diet mark for a combo or group: the least restrictive dish wins", () => {
  assert.equal(cardDiet([{ diet: "veg" }, { diet: "non_veg" }]), "non_veg");
  assert.equal(cardDiet([{ diet: "veg" }, { diet: "egg" }]), "egg");
  assert.equal(cardDiet([{ diet: "veg" }]), "veg");
  assert.equal(cardDiet([]), undefined);
});
