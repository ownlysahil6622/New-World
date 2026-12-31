// Round 37 (Steve, José's fresh3 set): output invariants and wider word classes. Owner: Liang.
// The invariants hold whatever the parser understood; these check them on phrasings outside the set too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readMessage } from "../src/r37/understand.ts";
import { meatAsked, negatedWords, rawExcluded } from "../src/r37/verify.ts";
import { FOODS } from "../src/r37/foods.ts";

const keysIn = (s: string) => FOODS.filter((f) => f.said.test(s)).map((f) => f.key);
const dishes = { onScreen: 6, view: "dishes" as const, dish: "noodles" };

test("RAW EXCLUSIONS: a food word next to a negator is ruled out, before or after it, never across a comma or an ask word", () => {
  assert.deepEqual(rawExcluded("chaat aur pizza chhodo", keysIn).sort(), ["chaat", "pizza"]);
  assert.deepEqual(rawExcluded("biryani kebab rolls ye sab mat dikhao", keysIn).sort(), ["biryani", "kebab", "roll"]);
  assert.deepEqual(rawExcluded("burgers hatao yaar", keysIn), ["burger"]);
  assert.deepEqual(rawExcluded("skip the momos tonight", keysIn), ["momos"]);
  // The dish asked is kept, whatever sits next to the negator.
  assert.deepEqual(rawExcluded("noodles chahiye, fried rice nahi", keysIn), ["fried_rice"]);
  assert.deepEqual(rawExcluded("pasta chahiye yaar , pizza nahi", keysIn, ["pasta"]), ["pizza"]);
  assert.deepEqual(rawExcluded("I want a dosa", keysIn), []);
});

test("NEGATED WORDS never rank or name a dish", () => {
  const w = negatedWords("only fried rice pls no manchurian no gravy no combo");
  for (const x of ["manchurian", "gravy", "combo"]) assert.ok(w.has(x), x);
  assert.ok(!w.has("fried"));
  assert.ok(negatedWords("momos only bhai, soup coke kuch mat jodna").has("coke"));
});

test("MEAT ASKED: a meat, fish or egg word said for the dish, not one ruled out", () => {
  assert.equal(meatAsked("chicken momos chahiye"), "chicken");
  assert.equal(meatAsked("egg roll"), "egg");
  assert.equal(meatAsked("fish fry please"), "fish");
  assert.equal(meatAsked("roll, chicken nahi"), undefined);
  assert.equal(meatAsked("no egg in the cake"), undefined);
  assert.equal(meatAsked("paneer roll"), undefined);
});

test("MORE: 'ek do aur', 'next few', 'thode aur', 'aur?' are more; 'do aur' stays a count; 'no more' is not more", () => {
  for (const s of ["ek do aur dikhao na", "next few", "thode aur", "aur?", "few more please", "bas itne hi? aur dikhao", "isme mazaa nahi aa raha, aur dikhao"]) assert.equal(readMessage(s, dishes).intent, "more", s);
  assert.notEqual(readMessage("do aur", dishes).intent, "more");
  assert.notEqual(readMessage("no more", dishes).intent, "more");
  assert.notEqual(readMessage("tell me more about the first one", dishes).intent, "more");
});

test("OTHER KINDS: 'what's left', 'different stuff', 'baaki kya hai', 'toh phir aur kya' ask for new kinds", () => {
  for (const s of ["right so whats left", "nah none of these, different stuff?", "acha aur kya bacha"]) {
    const m = readMessage(s, { onScreen: 0, view: "categories" });
    assert.equal(m.intent, "more", s);
    assert.equal(m.otherKinds, true, s);
  }
  for (const s of ["haan toh baaki kya hai", "toh phir aur kya hai"]) assert.equal(readMessage(s, { onScreen: 0, view: "categories" }).intent, "more", s);
});

test("NEGATORS: chhodo, hatao, mat dikhao, ye sab nahi rule kinds out", () => {
  for (const [s, ex] of [["chaat aur pizza chhodo", ["chaat", "pizza"]], ["biryani kebab rolls ye sab mat dikhao", ["biryani", "kebab", "roll"]], ["momos hatao", ["momos"]]] as const) {
    const m = readMessage(s, { onScreen: 0, view: "categories" });
    assert.equal(m.intent, "exclude", s);
    assert.deepEqual([...m.exclude].sort(), [...ex].sort(), s);
  }
});

test("CORRECTIONS of a filter or dish are acknowledged", () => {
  for (const s of ["I said rated 4 or more", "no i said 15 minutes max", "i said under 99 not 199", "maine bola 100 ke andar", "bhai maine 4 plus bola tha"]) assert.equal(readMessage(s, dishes).ack, true, s);
  for (const s of ["noodles bro, not fried rice", "pasta chahiye yaar, pizza nahi", "maine egg roll bola, chicken nahi"]) assert.equal(readMessage(s, dishes).intent, "correct", s);
  assert.notEqual(readMessage("under 99", dishes).ack, true);
});

test("BROAD and ONLY: a quick broad ask shows kinds; 'just X, nothing on the side' is the dish alone", () => {
  for (const s of ["Something to eat, quick", "kuch bhi chalega bas jaldi", "I need food"]) assert.equal(readMessage(s).intent, "broad", s);
  // The landing chip "Something quick" is a mood with cards (round21), not a broad ask.
  assert.equal(readMessage("something quick").intent, "browse");
  for (const s of ["bas ek veg sandwich, saath me kuch nahi chahiye fries wagera nahi", "sirf paneer tikka chahiye, koi combo nahi", "just a plain dosa, nothing on the side"]) assert.equal(readMessage(s).only, true, s);
  const m = readMessage("momos only bhai, soup coke kuch mat jodna");
  assert.deepEqual(m.foods, ["momos"]);
  assert.ok(m.exclude.includes("soup"));
});

test("SLOTS: a bare number with a price word nearby is the budget", () => {
  assert.equal(readMessage("even cheaper then, 70", dishes).maxPaise, 7000);
  assert.equal(readMessage("40 me kuch hai?", dishes).maxPaise, 4000);
  assert.equal(readMessage("15 min me", dishes).maxMinutes, 15);
});

test("FRESH4: compound dish words, number-only corrections, hunger asks, pav bhaji is the plate", async () => {
  const { isFood, food } = await import("../src/r37/foods.ts");
  // "kebab roll" is a roll with a kebab filling; "pizza burger" is a burger.
  const kr = readMessage("sirf ek kebab roll, koi side nahi");
  assert.ok(kr.foods.includes("roll"), JSON.stringify(kr));
  // A correction that names only a number changes that filter, never the dish.
  for (const s of ["i said 600 not 60", "maine 400 bola tha 40 nahi", "arre 120 bola tha"]) {
    const m = readMessage(s, dishes);
    assert.ok(m.maxPaise !== undefined && !m.foods.length, `${s}: ${JSON.stringify(m)}`);
  }
  assert.equal(readMessage("i said 600 not 60", dishes).maxPaise, 60000);
  // Hunger with nothing named is a broad ask: categories, not dishes.
  for (const s of ["bahut bhook lagi hai kuch bhi chalega", "bhookh lagi hai kuch batao"]) assert.equal(readMessage(s).intent, "broad", s);
  // Pav bhaji is the plate itself, never a Pav Bhaji Dosa or Pav Bhaji Burger.
  const pb = food("pav_bhaji")!;
  assert.ok(isFood({ name: "Butter Pav Bhaji", kind: "chaat" } as never, pb));
  assert.ok(!isFood({ name: "Pav Bhaji Dosa", kind: "dosa" } as never, pb));
  assert.ok(!isFood({ name: "Pav Bhaji Burger", kind: "burger" } as never, pb));
  // Fillers never become a dish qualifier.
  assert.ok(!(readMessage("arre maine pav bhaji bola tha", dishes).sub ?? []).includes("arre"));
});

test("FRESH5: eaten already, 'skip those', 'kuch nhi' and cuisines are ruled out; negated meat is veg; typo corrections", async () => {
  const { CUISINES } = await import("../src/r37/foods.ts");
  const all = (s: string) => [...keysIn(s), ...CUISINES.filter((c) => c.said.test(s)).map((c) => c.key)];
  assert.deepEqual(rawExcluded("we had biryani and rolls yesterday so skip those", all).sort(), ["biryani", "roll"]);
  assert.deepEqual(rawExcluded("noodles fried rice wala kuch nhi", all).sort(), ["fried_rice", "noodles"]);
  assert.ok(rawExcluded("no momos no noodles no fried rice . too much chinese this week", all).includes("chinese"));
  assert.ok(rawExcluded("not pizza or pasta , had italian for lunch", all).includes("italian"));
  assert.deepEqual(rawExcluded("I said dosa , why is there idli here", all), ["idli"]);
  // Wanted words stay wanted.
  assert.deepEqual(rawExcluded("paneer nahi , chicken chahiye", all), ["paneer"]);
  assert.equal(readMessage("veg only please, my friend doesnt eat meat").diet, "veg");
  assert.equal(readMessage("no meat please").diet, "veg");
  assert.equal(readMessage("meat lover pizza").diet, "non_veg");
  // "My treat" is paying, not a dessert.
  assert.ok(!readMessage("need dinner, my treat for two of us").foods.includes("dessert"));
  assert.ok(readMessage("i want a sweet treat").foods.includes("dessert"));
  const t = readMessage("250 tha yaar typo ho gaya", { ...dishes, dish: "fried_rice" });
  assert.equal(t.maxPaise, 25000);
  assert.ok(t.ack);
  for (const s of ["ghar pe sab bhookhe hai kuch order karna hai", "raat ke liye kuch halka"]) assert.equal(readMessage(s).intent, "broad", s);
  assert.notEqual(readMessage("light dinner").intent, "broad");
});
