// Set A mood chips (Sahil's pick, docs/design/genie-r37-mood-sets.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { moodsFor } from "../app/chat/moods.ts";

const ready = { bill: { grandTotalPaise: 24900 } } as any;
const labels = (c: any, r: any) => moodsFor(c, r).map((m) => m.label);

test("Set A: six moods, in order, with what each sends", () => {
  assert.deepEqual(moodsFor(null, null), [
    { label: "Really hungry", text: "I'm really hungry" },
    { label: "Just a bite", text: "Just a bite" },
    { label: "Light & fresh", text: "Something light and fresh" },
    { label: "Comfort", text: "Comfort food" },
    { label: "Something sweet", text: "Something sweet" },
    { label: "Surprise me", text: "Surprise me" },
  ]);
});

test("Set A: a vegan profile never sees Something sweet", () => {
  assert.deepEqual(labels({ tasteProfile: { vegan: true } }, null), ["Really hungry", "Just a bite", "Light & fresh", "Comfort", "Surprise me"]);
});

test("Set A: the usual comes first; Comfort drops to keep six, Surprise me stays", () => {
  assert.deepEqual(labels({ tasteProfile: {} }, ready), ["The usual · ₹249", "Really hungry", "Just a bite", "Light & fresh", "Something sweet", "Surprise me"]);
  assert.equal(moodsFor(null, ready)[0]?.text, "The usual");
  // Vegan with the usual already fits six: nothing else drops.
  assert.deepEqual(labels({ tasteProfile: { vegan: true } }, ready), ["The usual · ₹249", "Really hungry", "Just a bite", "Light & fresh", "Comfort", "Surprise me"]);
});

test("Set A: the old chips are gone", () => {
  const all = [moodsFor(null, null), moodsFor(null, ready)].flat().map((m) => m.label).join("|");
  assert.doesNotMatch(all, /Quick|under 25|A treat|Spicy|Something light\b/);
});
