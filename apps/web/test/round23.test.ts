// Round 23 (decision 0017): compare view, the calm pay moment, cards blocked after an allergy, human words for codes.
//   node --test --experimental-strip-types apps/web/test/round23.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { blockOf, codeWords, humanize, rulesOf } from "../app/chat/blocked.ts";
import { compareCards, notAPick, primaryOf, showSpice, winners, type CompareFacts } from "../app/chat/comparecols.ts";
import { isPayMoment, isRecapReply } from "../app/chat/paymoment.ts";
import { profilePatch, saidAllergens } from "../app/chat/saidprofile.ts";

const card = (optionId: string, over: { allergens?: string[]; diet?: string; spice?: number; total?: number; rating?: number } = {}): OptionCard =>
  ({
    optionId,
    quoteId: `q_${optionId}`,
    restaurant: { id: "r1", name: "Punjab Grill", area: "Koramangala" },
    headline: `Dish ${optionId}`,
    whyThis: "",
    dishes: [{ dishId: `d_${optionId}`, name: `Dish ${optionId}`, qty: 1, diet: over.diet ?? "non_veg", allergens: over.allergens ?? [], spiceLevel: over.spice ?? 2 }],
    bill: { grandTotalPaise: over.total ?? 30000 },
    eta: { minMinutes: 20, maxMinutes: 30 },
    isUsual: false,
    social: over.rating !== undefined ? { rating: over.rating } : undefined,
  }) as unknown as OptionCard;

// ---------- 3. Human words, never codes ----------

test("humanize: the live round-22 error reads as a plain refusal with human allergen words", () => {
  const t = humanize("Sorry, I couldn't get that ready (Butter Chicken contains tree_nut.). Want me to look again?");
  assert.equal(t, "Butter Chicken contains tree nuts, so I can't order it for you. Want something similar without it?");
  assert.doesNotMatch(t, /tree_nut|_/);
  const two = humanize("Sorry, I couldn't get that ready (Kaju Curry contains tree_nut, dairy)");
  assert.match(two, /^Kaju Curry contains tree nuts and dairy, so I can't order it/);
});

test("humanize: codes anywhere become words; ordinary text and ids are left alone", () => {
  assert.equal(humanize("Paneer Tikka contains peanut, sesame."), "Paneer Tikka contains peanuts and sesame.");
  assert.equal(humanize("Chicken 65 is non_veg, which does not fit a veg diet."), "Chicken 65 is non-veg, which does not fit a veg diet.");
  assert.equal(humanize("Error: allergen_conflict"), "Error: an allergy or diet conflict");
  assert.equal(humanize("Your order opt_8f2 is ready."), "Your order opt_8f2 is ready.");
  assert.equal(humanize("No. It lists tree nuts. Here are 2 similar dishes."), "No. It lists tree nuts. Here are 2 similar dishes.");
  assert.equal(codeWords("dish_unavailable"), "sold out");
  assert.equal(codeWords("tree_nut"), "tree nuts");
});

// ---------- 3. Stale cards after an allergy ----------

test("blockOf: an allergy said after the card blocks it with the human words", () => {
  const butter = card("bc", { allergens: ["dairy", "tree_nut"] });
  assert.deepEqual(blockOf(butter.dishes, rulesOf({ allergens: [] }, ["tree_nut"])), { kind: "allergy", label: "Contains tree nuts" });
  assert.equal(blockOf(butter.dishes, rulesOf({ allergens: [] }, [])), null);
  assert.equal(blockOf(butter.dishes, undefined), null);
});

test("blockOf: a stricter diet blocks non-veg cards; allergy wins over diet", () => {
  const chicken = card("c", { diet: "non_veg" });
  const egg = card("e", { diet: "egg", allergens: ["egg"] });
  assert.deepEqual(blockOf(chicken.dishes, { allergens: [], diet: "veg" }), { kind: "diet", label: "Not veg" });
  assert.equal(blockOf(egg.dishes, { allergens: [], diet: "egg" }), null);
  assert.deepEqual(blockOf(card("p", { diet: "veg", allergens: ["dairy"] }).dishes, { allergens: [], diet: "vegan" }), { kind: "diet", label: "Not vegan" });
  assert.deepEqual(blockOf(chicken.dishes.map((d) => ({ ...d, allergens: ["peanut"] })), { allergens: ["peanut"], diet: "veg" }), { kind: "allergy", label: "Contains peanuts" });
});

test("rulesOf: profile plus chat allergies, de-duplicated", () => {
  assert.deepEqual(rulesOf({ allergens: ["peanut"], diet: "veg" }, ["peanut", "tree_nut"]), { allergens: ["peanut", "tree_nut"], diet: "veg" });
  assert.equal(rulesOf(undefined, []), undefined);
});

test("'is it safe for a nut allergy?' is heard as both nut allergies (singular 'nut' counts now)", () => {
  assert.deepEqual(saidAllergens("is it safe for a nut allergy?").sort(), ["peanut", "tree_nut"]);
  assert.deepEqual(saidAllergens("I have a nut allergy").sort(), ["peanut", "tree_nut"]);
  assert.deepEqual(saidAllergens("peanut allergy"), ["peanut"], "peanut is not 'nut'");
  assert.deepEqual(saidAllergens("doughnut please"), []);
  assert.deepEqual(profilePatch("I have a nut allergy", { diet: "non_veg", allergens: [] })?.allergens?.sort(), ["peanut", "tree_nut"]);
});

// ---------- 1. Compare ----------

test("compareCards: the agent's columns, in its order, only cards on the reply, at most 2", () => {
  const options = [card("a"), card("b"), card("c")];
  assert.deepEqual(compareCards({ options, compare: { optionIds: ["b", "a"] } })?.map((c) => c.optionId), ["b", "a"]);
  assert.deepEqual(compareCards({ options, compare: { optionIds: ["c", "b", "a"] } })?.map((c) => c.optionId), ["c", "b"]);
  assert.equal(compareCards({ options, compare: { optionIds: ["a", "zzz"] } }), null, "one real card is no compare");
  assert.equal(compareCards({ options }), null);
  assert.equal(compareCards({ options: [], compare: { optionIds: ["a", "b"] } }), null);
});

test("primaryOf: the verdict's pick carries the pink Order; else the first column", () => {
  const cols = [card("a"), card("b")];
  assert.equal(primaryOf(cols, "b"), "b");
  assert.equal(primaryOf(cols, "zzz"), "a");
  assert.equal(primaryOf(cols), "a");
});

test("winners: cheaper, faster and better rated are marked; ties mark nothing", () => {
  const f = (id: string, total: number, eta: number, rating?: number, spice = 0): CompareFacts => ({ optionId: id, totalPaise: total, etaMin: eta, etaMax: eta + 10, spice, rating });
  assert.deepEqual(winners([f("a", 28900, 30, 4.5), f("b", 31900, 20, 4.2)]), { price: "a", eta: "b", rating: "a" });
  assert.deepEqual(winners([f("a", 30000, 30), f("b", 30000, 30)]), { price: undefined, eta: undefined, rating: undefined });
  assert.equal(showSpice([f("a", 1, 1, undefined, 0), f("b", 1, 1, undefined, 0)]), false, "no spice row on desserts");
  assert.equal(showSpice([f("a", 1, 1, undefined, 0), f("b", 1, 1, undefined, 3)]), true);
});

test("notAPick: compare, questions and refusals that name an ordinal never open a bill", () => {
  for (const t of ["compare the first two", "first or second?", "the first vs the second", "is the first one spicy", "not the first one", "which is cheaper, first or second", "no, the second"])
    assert.equal(notAPick(t), true, t);
  for (const t of ["the second one", "first", "the first one", "doosra wala", "option 2", "order the third one"]) assert.equal(notAPick(t), false, t);
});

// ---------- 2. Pay moment ----------

test("isPayMoment: bill open, UPI open, or a pay act", () => {
  assert.equal(isPayMoment({ billOpen: true, upiOpen: false }), true);
  assert.equal(isPayMoment({ billOpen: false, upiOpen: true }), true);
  assert.equal(isPayMoment({ billOpen: false, upiOpen: false, replyAct: { kind: "pay", app: "A" } }), true);
  assert.equal(isPayMoment({ billOpen: false, upiOpen: false, replyAct: { kind: "order", optionId: "a" } }), false);
  assert.equal(isPayMoment({ billOpen: false, upiOpen: false }), false);
});

test("isRecapReply: a bill or pay reply that names the money; 'Good choice.' is not a recap", () => {
  const conf = { orderId: "o" } as unknown as AgentReply["confirmation"];
  assert.equal(isRecapReply({ text: "Butter Chicken from Punjab Grill, ₹412 all in, 35 min. Say pay.", confirmation: conf }), true);
  assert.equal(isRecapReply({ text: "Good choice.", confirmation: conf }), false);
  assert.equal(isRecapReply({ text: "Paying ₹412 with app A.", act: { kind: "pay", app: "A" } }), true);
  assert.equal(isRecapReply({ text: "₹412 is the total." }), false);
});

// ---------- Wiring (source checks, so a refactor can't silently drop them) ----------

const chat = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");

test("Chat wiring: chips and Show more hide in the pay moment; codes are humanized; blocked cards never order", () => {
  assert.match(chat, /chips\.length > 0 && !busy && !payMoment/);
  assert.match(chat, /answerHere && !payMoment \? moreButton/);
  assert.match(chat, /reply\.act\?\.kind !== "pay"/);
  assert.match(chat, /text: (?:oneTotal\()?humanize\(x\.text\)/);
  assert.match(chat, /async function choose\([^)]*\) \{\n\s+if \(refuseBlocked\(/);
  assert.match(chat, /blocked: blockOf\(c\.dishes, rules\)/);
  assert.match(chat, /canOrder=\{[^}]*!blockOf\(card\.dishes, rules\)\}/);
  assert.match(chat, /<CompareView/);
});

test("AgentReply.compare is the additive shape Liang B builds against", () => {
  const types = readFileSync(new URL("../../../services/orders/src/types.ts", import.meta.url), "utf8");
  assert.match(types, /compare\?: \{ optionIds: string\[\] \};/);
});

// ---------- Carmack review (round 23) ----------
import { aboutSomeoneElse } from "../app/chat/saidprofile.ts";
import { cartLines, mergeLines } from "../app/chat/mergelines.ts";

test("review: someone else's allergy holds for the chat but is never saved to the customer's profile", () => {
  const me = { diet: "non_veg" as const, allergens: ["shellfish" as const] };
  assert.deepEqual(saidAllergens("one of them can't eat gluten"), ["gluten"]);
  assert.equal(profilePatch("one of them can't eat gluten", me), null);
  assert.equal(profilePatch("my mom is allergic to peanuts", me), null);
  assert.equal(profilePatch("she can't have dairy", me), null);
  assert.ok(aboutSomeoneElse("two of us are allergic to nuts"));
  // The customer's own words still save.
  assert.deepEqual(profilePatch("I'm allergic to peanuts", me), { allergens: ["shellfish", "peanut"] });
  assert.deepEqual(profilePatch("I can't eat gluten", me), { allergens: ["shellfish", "gluten"] });
});

test("review: same-dish lines merge for display; cart lines split again at 20", () => {
  const lines = [
    { dishId: "roti", name: "Tandoori Roti", qty: 20, lineTotalPaise: 60000 },
    { dishId: "dal", name: "Dal Makhani", qty: 10, lineTotalPaise: 250000 },
    { dishId: "roti", name: "Tandoori Roti", qty: 20, lineTotalPaise: 60000 },
  ];
  assert.deepEqual(mergeLines(lines).map((l) => `${l.name} x${l.qty} ${l.lineTotalPaise}`), ["Tandoori Roti x40 120000", "Dal Makhani x10 250000"]);
  assert.equal(lines[0]!.qty, 20, "the input is not changed");
  assert.deepEqual(cartLines([{ dishId: "roti", qty: 40 }, { dishId: "dal", qty: 3 }, { dishId: "dal", qty: 2 }]), [
    { dishId: "roti", qty: 20 },
    { dishId: "roti", qty: 20 },
    { dishId: "dal", qty: 5 },
  ]);
});

test("review: breads and drinks don't add to 'serves N'", async () => {
  const { servesOf } = await import("../app/chat/foodline.ts");
  assert.equal(servesOf([{ name: "Dal Makhani", serves: 1, qty: 10 }, { name: "Tandoori Roti", serves: 1, qty: 20 }]), 10);
  assert.equal(servesOf([{ name: "Butter Naan", serves: 1, qty: 4 }]), 4, "a bread alone still says what it is");
  assert.equal(servesOf([{ name: "Veg Biryani and Butter Naan Combo", serves: 1, qty: 2 }]), 2);
});
