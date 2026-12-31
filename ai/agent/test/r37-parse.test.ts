// Round 37 (Steve, fresh2): the parser (src/r37/parse.ts). Owner: Liang.
// Typos resolve to menu food words; negated food words are exclusions, never the search; numbers by unit and cue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readMessage, PLAIN } from "../src/r37/understand.ts";
import { fixFoodTypos, negationScope, slotsOf } from "../src/r37/parse.ts";

test("typos resolve to the menu's food words, never from common words or into allergen/diet words", () => {
  const fx = (s: string) => fixFoodTypos(` ${s} `, PLAIN).trim();
  assert.equal(fx("biryaani"), "biryani");
  assert.equal(fx("sanwich"), "sandwich");
  assert.equal(fx("sandwhich"), "sandwich");
  assert.equal(fx("rol"), "roll");
  assert.equal(fx("friedrice"), "fried rice");
  assert.equal(fx("fried rise"), "fried rice");
  for (const w of ["price", "nice", "dish", "wish", "sasta", "rest", "load", "wale", "pure", "meat", "veggie"]) assert.equal(fx(w), w, w);
});

test("negation scope: every food a negator covers is excluded, before or after the list, any joiner", () => {
  const cases: Array<[string, string[]]> = [
    ["no rolls no thali no biriyani", ["roll", "thali", "biryani"]],
    ["sandwich pizza dosai kuch nahi chahiye", ["dosa", "pizza", "sandwich"]],
    ["idli, paneer, noodles hata do", ["idli", "paneer", "noodles"]],
    ["bina noodles, biryaani, panner ke kya milega", ["noodles", "biryani", "paneer"]],
    ["everything except fried rice, biryani n kebab", ["fried_rice", "biryani", "kebab"]],
    ["rule out burger, pizzaa and dosa", ["burger", "pizza", "dosa"]],
    ["fried rice, biryani, momos - not in the mood for any", ["fried_rice", "biryani", "momos"]],
    ["rol biriyani sanwich kuch nahi chahiye", ["roll", "biryani", "sandwich"]],
    ["pizza ya burger mat dikhana", ["pizza", "burger"]],
  ];
  for (const [s, keys] of cases) {
    const m = readMessage(s);
    assert.deepEqual([...m.exclude].sort(), [...keys].sort(), s);
    assert.equal(m.foods.length, 0, `${s}: a negated food is never the search`);
    assert.equal(m.intent, "exclude", s);
  }
  // A comma right after "no no" ends the scope: "no no, rolls" is a correction to rolls.
  const c = readMessage("no no, rolls", { onScreen: 6, view: "dishes", dish: "burger" });
  assert.deepEqual(c.foods, ["roll"]);
  assert.equal(c.intent, "correct");
  // A weak "no" with a bare comma takes only its first item.
  assert.deepEqual(negationScope(" no paneer , north indian dinner ").excluded, ["paneer"]);
});

test("slots: price, rating and time from units and cues, in any order", () => {
  const sl = (s: string) => slotsOf(` ${s.replace(/,/g, " , ")} `);
  assert.deepEqual(sl("40 min delivery, 4 stars up, budget 320 tops"), { maxMinutes: 40, minRating: 4, maxPaise: 32000 });
  assert.deepEqual(sl("280 max, atleast 4 rated, deliver in 50"), { maxPaise: 28000, minRating: 4, maxMinutes: 50 });
  for (const [s, p, r, mi] of [
    ["max 320 rs, 4 star se upar, 40 min", 320, 4, 40],
    ["55 ke under, rating 4.5 upar, 20 min mein pahuche", 55, 4.5, 20],
    ["under 380, 4+ rating, within 40 mins", 380, 4, 40],
  ] as const) {
    const m = readMessage(s, { onScreen: 6, view: "dishes", dish: "pizza" });
    assert.equal(m.maxPaise, p * 100, s);
    assert.equal(m.minRating, r, s);
    assert.equal(m.maxMinutes, mi, s);
    assert.equal(m.minPaise, undefined, s);
  }
  for (const [s, p] of [["thoda sasta, 240 tak", 240], ["240 se zyada nahi", 240], ["200 max now", 200], ["drop it to 60", 60], ["cheaper, under 300", 300], ["100 se kam mein dikhao", 100]] as const) {
    const m = readMessage(s, { onScreen: 6, view: "dishes", dish: "pizza" });
    assert.equal(m.maxPaise, p * 100, s);
    assert.equal(m.foods.length, 0, s);
    // "mein" alone is never a delivery time ("100 se kam mein": a price).
    assert.equal(m.maxMinutes, undefined, s);
  }
});

test("intent from what is left: more, other kinds, correction, dish alone, broad", () => {
  const d = { onScreen: 6, view: "dishes", dish: "pizza" };
  for (const s of ["load more", "next wale", "keep em coming", "aur dikha na", "aur", "hmm what are the rest", "more pls"]) assert.equal(readMessage(s, d).intent, "more", s);
  for (const s of ["diff categories pls", "none of that, what else u got", "something other than those", "kuch alag dikha"]) assert.equal(readMessage(s, { onScreen: 0, view: "categories" }).otherKinds, true, s);
  for (const s of ["abe pizza chahiye", "pizza!! not this", "pizza bola na", "i said pizza dude"]) assert.equal(readMessage(s, d).intent, "correct", s);
  for (const s of ["dosa akela, combo nahi", "just dosa, no combo", "sirf idlis chahiye, side wala nahi"]) {
    const m = readMessage(s);
    assert.equal(m.only, true, s);
    assert.equal(m.exclude.length, 0, s);
    assert.equal(m.foods.length, 1, s);
  }
  for (const s of ["what do i eat tonite", "khaane ka time ho gaya, kya loon"]) assert.equal(readMessage(s).intent, "broad", s);
  const meat = readMessage("chicken or mutton, anything");
  assert.equal(meat.diet, "non_veg");
  assert.equal(meat.foods.length, 0);
});
