// Round 37 (Steve, fresh set): word-class understanding (src/r37/markers.ts). Owner: Liang.
// Each intent is a marker set in English and Hinglish; these check the classes, including phrasings outside Julie's set.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readMessage } from "../src/r37/understand.ts";

const intent = (s: string) => readMessage(s, { onScreen: 6, view: "dishes", dish: "dosa" }).intent;

test("MORE and OTHER KINDS: any mix of markers and fillers is a 'more', never 'say that again'", () => {
  for (const s of ["Got any others?", "Keep going", "aage dikhao", "Next ones please", "kuch aur hai?", "aur batao", "Show me a few more", "keep them coming", "baaki dikhao", "go on", "any other options?"]) assert.equal(intent(s), "more", s);
  for (const s of ["Give me different options", "Anything else besides these?", "doosre type dikhao", "inke alawa kuch aur?", "ye nahi, aur kya hai?", "Not feeling these, what else?", "Show me other kinds", "inke siwa kya hai", "none of these work, what else", "these don't work for me"]) {
    const m = readMessage(s, { onScreen: 0, view: "categories" });
    assert.equal(m.intent, "more", s);
    assert.equal(m.otherKinds, true, s);
  }
  // A count is a quantity, never a plain "more"; a food word makes it a search.
  assert.notEqual(intent("do aur"), "more");
  assert.notEqual(intent("more dosa"), "more");
});

test("LOWER PRICE: a cap word before or after the number sets the budget only", () => {
  for (const [s, n] of [["Bring it down to 60", 60], ["40 ke neeche lao", 40], ["drop it to 120", 120], ["keep it under 90", 90], ["150 tak lao", 150], ["120 se kam", 120]] as const) {
    const m = readMessage(s, { onScreen: 6, view: "dishes", dish: "dosa" });
    assert.equal(m.maxPaise, n * 100, s);
    assert.equal(m.foods.length, 0, s);
  }
});

test("CORRECTION: acknowledged as a correction; 'wrong' and 'ye nahi' are never dish words", () => {
  for (const s of ["Wrong one, burger please", "ye nahi, noodles chahiye tha", "galat hai, maine pizza manga tha", "That's not what I asked, I want noodles", "naa, dosa bola tha", "that's wrong, I wanted pizza"]) {
    const m = readMessage(s, { onScreen: 6, view: "dishes", dish: "idli" });
    assert.equal(m.intent, "correct", s);
    assert.ok(!(m.sub ?? []).some((w) => /^(?:wrong|ye|nahi|galat|maine|naa|bola)$/.test(w)), `${s}: ${m.sub}`);
  }
});

test("EXCLUSION: lists with 'mat dikhana', 'anything but', 'nothing with' are no-lists; 'bas X, extra nahi' is only X", () => {
  for (const s of ["pizza, paneer ya momos mat dikhana", "Anything but paneer, burger or kebab", "No paneer, fried rice or idli please, what else?", "nothing with paneer, burger or kebab please", "burger, pizza ya momos nahi chahiye"]) {
    const m = readMessage(s);
    assert.equal(m.intent, "exclude", s);
    assert.equal(m.exclude.length, 3, s);
    assert.equal(m.foods.length, 0, s);
  }
  for (const [s, f] of [["bas kebab, extra nahi", "kebab"], ["Only fried rice, no extras", "fried_rice"], ["Just the noodles, nothing on the side", "noodles"], ["sirf biryani, aur kuch nahi", "biryani"]] as const) {
    const m = readMessage(s);
    assert.deepEqual(m.foods, [f], s);
    assert.equal(m.exclude.length, 0, s);
    assert.equal(m.sub, undefined, s);
  }
});

test("TASTE: heat, negators, mild words and intensifiers as classes", () => {
  for (const s of ["ekdum mirchi wala", "Really hot food please", "mirchi wala veg", "Hot and vegetarian", "teekha wala", "something fiery", "very spicy veg"]) assert.equal(readMessage(s).spice, "spicy", s);
  for (const s of ["Veg, nothing spicy", "Something gentle and veg", "veg, mirchi bilkul nahi", "kam teekha", "zyada teekha nahi", "not too spicy", "spicy nahi chahiye"]) assert.equal(readMessage(s).spice, "mild", s);
  assert.equal(readMessage("veg, mirchi bilkul nahi").noSpice, true);
  assert.notEqual(readMessage("hot soup").spice, "spicy");
});

test("BROAD: Hinglish dinner and lunch asks are food, never off-topic or unclear", () => {
  for (const s of ["aaj raat kya khayein?", "raat ke khane mein kya hai?", "raat ko kya mangaye", "kuch khilao", "aaj dinner mein kya hai"]) assert.equal(readMessage(s).intent, "broad", s);
});
