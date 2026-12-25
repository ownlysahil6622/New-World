// Round 21 (Sahil): no setup question; diet and allergies said in chat are saved. Headings vs actions.
//   node --test --experimental-strip-types apps/web/test/round21.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { profilePatch, saidAllergens, saidDiet } from "../app/chat/saidprofile.ts";

test("allergies said in chat: only clear statements, from the closed list", () => {
  assert.deepEqual(saidAllergens("I'm allergic to peanuts"), ["peanut"]);
  assert.deepEqual(saidAllergens("peanut allergy, and I can't have prawns"), ["peanut", "shellfish"]);
  assert.deepEqual(saidAllergens("I am lactose intolerant"), ["dairy"]);
  assert.deepEqual(saidAllergens("allergic to nuts").sort(), ["peanut", "tree_nut"]);
  assert.deepEqual(saidAllergens("I'm allergic to tree nuts"), ["tree_nut"]);
  assert.deepEqual(saidAllergens("I can’t eat eggs"), ["egg"]);
  assert.deepEqual(saidAllergens("allergic to shellfish"), ["shellfish"], "shellfish is not fish");
  // Wishes and negatives are never saved.
  assert.deepEqual(saidAllergens("peanut chutney please"), []);
  assert.deepEqual(saidAllergens("no egg in the biryani"), []);
  assert.deepEqual(saidAllergens("I'm not allergic to anything"), []);
  assert.deepEqual(saidAllergens("no allergies"), []);
  assert.deepEqual(saidAllergens("something light"), []);
});

test("diet said in chat: only about the customer, never one dish", () => {
  assert.equal(saidDiet("I'm vegetarian"), "veg");
  assert.equal(saidDiet("I am a vegan"), "vegan");
  assert.equal(saidDiet("we're Jain"), "jain");
  assert.equal(saidDiet("I only eat veg"), "veg");
  assert.equal(saidDiet("I'm eggetarian"), "egg");
  assert.equal(saidDiet("veg biryani"), undefined);
  assert.equal(saidDiet("I'm not vegetarian"), undefined);
  assert.equal(saidDiet("something light"), undefined);
});

test("the patch only adds allergies and only tightens the diet", () => {
  assert.deepEqual(profilePatch("I'm allergic to peanuts", { diet: "non_veg", allergens: [] }), { allergens: ["peanut"] });
  assert.equal(profilePatch("I'm allergic to peanuts", { diet: "non_veg", allergens: ["peanut"] }), null, "already saved");
  assert.deepEqual(profilePatch("I'm vegetarian and allergic to sesame", { diet: "non_veg", allergens: ["peanut"] }), { diet: "veg", allergens: ["peanut", "sesame"] });
  assert.equal(profilePatch("I'm vegetarian", { diet: "vegan", allergens: [] }), null, "never loosens vegan to veg");
  assert.equal(profilePatch("something light", { diet: "non_veg", allergens: [] }), null);
});

test("no setup gate; the bill never claims an allergy check nobody gave", () => {
  const read = (f: string) => readFileSync(new URL(`../app/chat/${f}`, import.meta.url), "utf8");
  const chat = read("Chat.tsx");
  const setup = read("setup.tsx");
  assert.ok(!/FirstRunSetup|Nothing, show me food|setNeedsSetup|confirmNeeded/.test(chat + setup), "no first-run screen and no confirm gate");
  const first = read("first.tsx");
  assert.match(first, /No allergies mentioned\. Tell me if you have one\./);
  assert.match(first, /NOTHING_SAID\.test\(lines\.allergies\)/, "the service's 'You told us: nothing to avoid' is not shown as a tick");
  assert.ok(!read("learned.tsx").includes('"no allergies"'), "You says 'no allergies mentioned', not 'no allergies'");
});

test("under the hero: the heading is a heading, the action is a button", () => {
  const chat = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/chat/chat.css", import.meta.url), "utf8");
  assert.match(chat, /<h3 className="adv-or">/, "the other-picks label is a semantic heading");
  assert.ok(!/<button[^>]*className="adv-or"/.test(chat), "and never a button");
  const or = css.match(/\.adv-or \{([^}]*)\}/)![1]!;
  assert.match(or, /color: var\(--nw-ink-3\)/);
  assert.match(or, /cursor: default/);
  const more = css.match(/\.adv-more \{([^}]*)\}/)![1]!;
  assert.match(more, /color: var\(--nw-accent-ink\)/, "accent ink");
  assert.match(more, /box-shadow: inset 0 0 0 1px var\(--nw-line-strong\)/, "a secondary button's hairline");
  assert.match(more, /min-height: (4[4-9]|5\d)px/, ">= 44px");
  assert.match(css, /\.adv-more:active:not\(:disabled\) \{[^}]*background/, "a pressed state");
  assert.match(chat, /<MoreIcon kind="down" \/>/, "a chevron on Show more");
});
