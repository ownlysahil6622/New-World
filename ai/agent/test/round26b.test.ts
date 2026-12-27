// Round 26, pass 2: the general causes behind the dev2 journey failures, each pinned by one small test. Owner: Liang.
// Pure functions only (no catalogue), so these run in milliseconds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { breaks, parseAsk, type CardFacts } from "../src/ask.ts";
import { parseRequest } from "../src/rules.ts";
import { wantsOnion } from "../src/voice.ts";
import { mergeRead, type ModelRead } from "../src/model/index.ts";

const facts = (over: Partial<CardFacts>): CardFacts => ({ itemPaise: [20000], totalPaise: 25000, minutes: 30, diets: ["veg"], names: ["Dal Khichdi"], ...over });
const read = (spans: ModelRead["spans"], words: string[]): ModelRead => ({ intent: "refine", intentP: 1, flags: { correction: 0, relax_blocking: 0, question: 0 }, spans, words, ms: 1 });

test("lost thread: a number said for a rating or a price is never a head count", () => {
  assert.equal(parseRequest("no that's lower, I asked for 4.4", 2).people, undefined);
  assert.equal(parseRequest("dinner for 4", 2).people, 4);
});

test("lost thread: 'my parents and me' is three at the table", () => {
  assert.equal(parseRequest("dinner for my parents and me", 2).people, 3);
  assert.equal(parseRequest("dinner for my parents", 2).people, 2);
});

test("lost thread: a spice limit said as a number is read and flagged to hold across turns", () => {
  const up = parseAsk("spicy mutton, spice level 3 or more");
  assert.equal(up.ask.spiceMin, 3);
  assert.equal(up.spiceNum, true);
  const down = parseAsk("that one's still hot, spice 1 or less");
  assert.equal(down.ask.spiceMax, 1);
  assert.equal(down.spiceNum, true);
  assert.deepEqual(breaks({ spiceMin: 3 }, facts({ spice: 2 }), ["spiceMin"]), ["spiceMin"]);
});

test("ignored correction: 'that's not mutton, I said mutton' insists on the food, it does not refuse it", () => {
  assert.deepEqual(parseRequest("no that's not mutton, I said mutton", 2).excludeKeywords, undefined);
  assert.deepEqual(parseRequest("no mutton", 2).excludeKeywords, ["mutton"]);
  assert.deepEqual(parseAsk("no that's not mutton, I said mutton", { dish: ["mutton"] }).ask.dish, ["mutton"]);
});

test("ignored correction: the Hindi order puts the no after the food ('fried rice cancel')", () => {
  assert.deepEqual(parseRequest("nahi fried rice cancel", 2).excludeKeywords, ["fried rice"]);
  assert.ok(!parseRequest("spicy nahi", 2).excludeKeywords);
});

test("diet only tightens: 'non-veg nahi' is not a non-veg ask; 'veg only, skipping egg' drops the egg dish", () => {
  assert.equal(parseAsk("aaj non-veg nahi, 2 log ka dinner").ask.diet, undefined);
  assert.equal(parseAsk("non veg please").ask.diet, "non_veg");
  const veg = parseAsk("something high protein, veg only, skipping egg today");
  assert.equal(veg.ask.diet, "veg");
  assert.equal(veg.ask.dish, undefined);
});

test("Jain: asking for Jain with 'no onion' is a Jain ask; wanting onion is not", () => {
  assert.equal(wantsOnion("jain food please, no onion no garlic"), false);
  assert.equal(wantsOnion("I would like to add some onions because Jain burger doesn't have onion"), true);
  assert.equal(parseAsk("jain food please, no onion no garlic").ask.jain, true);
  assert.equal(parseAsk("add some onions, jain burger doesn't have onion").ask.jain, undefined);
  assert.deepEqual(breaks({ jain: true }, facts({ jain: [false] }), ["jain"]), ["jain"]);
  assert.deepEqual(breaks({ jain: true }, facts({ jain: [true] }), ["jain"]), []);
});

test("wrong dish: a protein asked is the main's protein, by the menu's words for it", () => {
  assert.deepEqual(breaks({ dish: ["fish", "curry"] }, facts({ names: ["Egg Curry Bhakri"] }), ["dish"]), ["dish"]);
  assert.deepEqual(breaks({ dish: ["fish", "curry"] }, facts({ names: ["Meen Curry"] }), ["dish"]), []);
});

test("lost thread: a card for one is not the answer for a table of three", () => {
  assert.deepEqual(breaks({ people: 3 }, facts({ feeds: 1 }), ["people"]), ["people"]);
  assert.deepEqual(breaks({ people: 3 }, facts({ feeds: 3 }), ["people"]), []);
  assert.deepEqual(breaks({ people: 3 }, facts({ feeds: undefined }), ["people"]), []);
});

test("reader merge: a 'no' in one clause never refuses the food of the next; never refuses the food asked", () => {
  const th = {};
  const words = ["nahi", "machli", "nahi", ",", "chicken", "thali"];
  const m = mergeRead(parseAsk("nahi machli nahi, chicken thali"), {}, read([{ slot: "exclude", words: ["chicken"], start: 4, p: 1 }], words), th);
  assert.ok(!(m.parsed.ask.exclude ?? []).includes("chicken"));
  const w2 = ["not", "red", "curry", ",", "the", "green", "one"];
  const m2 = mergeRead(parseAsk("not red curry, the green one", { dish: ["curry"] }), { dish: ["curry"] }, read([{ slot: "exclude", words: ["curry"], start: 2, p: 1 }], w2), th);
  assert.ok(!(m2.parsed.ask.exclude ?? []).includes("curry"));
  const w3 = ["no", "paneer", "please"];
  const m3 = mergeRead(parseAsk("hmm"), {}, read([{ slot: "exclude", words: ["paneer"], start: 1, p: 1 }], w3), th);
  assert.deepEqual(m3.parsed.ask.exclude, ["paneer"]);
});

// Review (Carmack): over-broad matches found in review.
test("review: a refused onion keeps Jain (never loosened)", () => {
  for (const m of ["jain food please, i dont want onion or garlic", "jain food, don't want any onion", "jain thali, need it free of onion and garlic", "jain, want it onion free"]) {
    assert.equal(parseAsk(m).ask.jain, true, m);
    assert.equal(wantsOnion(m), false, m);
  }
  assert.equal(parseAsk("add some onions, jain burger doesn't have onion").ask.jain, undefined);
});

test("review: 'I dont want chicken' refuses it again, never insists on it", () => {
  assert.deepEqual(parseAsk("no chicken please, I dont want chicken").ask.exclude, ["chicken"]);
  assert.equal(parseAsk("no chicken please, I dont want chicken").ask.dish, undefined);
  assert.deepEqual(parseAsk("no fish, i want only fish free food").ask.exclude, ["fish"]);
  assert.deepEqual(parseAsk("that's not mutton, I said mutton").ask.dish, ["mutton"]);
  assert.deepEqual(parseRequest("no chicken please, I dont want chicken", 2).excludeKeywords, ["chicken"]);
});

test("review: 'main course' is not 'me'", () => {
  assert.equal(parseRequest("dinner for my parents, and main course paneer", 2).people, 2);
});

test("review: a Hindi post-negation turns down that food only when it is not asked for again", () => {
  assert.deepEqual(parseRequest("paneer nahi chahiye", 2).excludeKeywords, ["paneer"]);
  assert.equal(parseRequest("teekha paneer nahi, normal paneer chahiye", 2).excludeKeywords, undefined);
});
