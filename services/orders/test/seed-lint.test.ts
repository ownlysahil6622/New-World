// Food-truth lint for services/orders/seed/restaurants.json.
// The app filters allergies and diet in code from this data, so a dish that says "paneer"
// must declare dairy, a dish that says "chicken" must be non_veg, and a Jain dish must not
// mention onion, garlic or potato. This test reads each dish's name and description and
// fails when the words and the declared allergens/diet disagree.
//
// Over-declaring is allowed (it only hides a dish from someone who could have eaten it).
// Under-declaring is the bug this test exists to catch.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Allergen, SeedDish, SeedRestaurantsFile } from "../src/types.ts";
import { lightTagProblems } from "../src/seed.ts";
import { readFullMenu } from "../src/menu-gen/load.ts";

// Round 27: the whole menu, restaurants.json plus the generated dishes.
const file: SeedRestaurantsFile = readFullMenu();

const dishes: Array<{ r: string; d: SeedDish }> = file.restaurants.flatMap((r) =>
  r.dishes.map((d) => ({ r: r.id, d })),
);

/** Whole-word match, so "butter" does not fire on "butterfly" and "egg" not on "eggplant". */
const words = (list: string) => new RegExp(`\\b(?:${list})\\b`, "i");

/** Ingredient words that must come with an allergen. */
const ALLERGEN_WORDS: Array<[Allergen, RegExp]> = [
  ["dairy", words("paneer|ghee|butter|buttery|buttermilk|cream|creamy|cheese|cheesy|curd|dahi|milk|milky|milkshake|khoa|khoya|mawa|malai|yoghurt|yogurt|lassi|raita|kulfi|rabri|rasmalai|shrikhand|kheer|mozzarella|chhena|labneh|chaas")],
  ["gluten", words("naan|roti|rotis|paratha|parathas|parotta|maida|wheat|bread|breads|breadcrumbs?|buns?|pasta|noodles?|rava|sooji|suji|semolina|chapati|kulcha|bhatura|puris?|pooris?|pav|pao|samosas?|kachori|momos?|croissants?|waffles?|pizza|burgers?|sandwich(?:es)?|cookies?|brownies?|vermicelli|soy sauce|pita|tortillas?|luchis?|biscuits?|ramen|udon|gyoza|tempura|panko|bulgur")],
  ["tree_nut", words("cashews?|kaju|almonds?|badam|pistachios?|pista|walnuts?|hazelnuts?|pecans?|pine nuts?|macadamia")],
  ["peanut", words("peanuts?|groundnuts?|moongphali|satay")],
  ["egg", words("eggs?|anda|omelettes?|mayo|mayonnaise|meringue")],
  ["sesame", words("sesame|til|tahini|hummus")],
  ["soy", words("soy|soya|tofu|edamame|miso")],
  ["mustard", words("mustard|kasundi|shorshe")],
  ["fish", words("fish|anchov(?:y|ies)|tuna|salmon|basa|surmai|pomfret|bangda|mackerel|karimeen|rawas|ilish|hilsa|rohu|bhetki|sardines?|nethili|kingfish|seer|bombil|dashi")],
  ["shellfish", words("prawns?|shrimps?|crabs?|lobsters?|squid|calamari|clams?|mussels?|oysters?|chingri")],
];

/** Words that make a dish non-veg. */
const MEAT = words(
  "chicken|mutton|lamb|fish|prawns?|crabs?|pork|beef|keema|kheema|bacon|ham|salami|pepperoni|chorizo|sausages?|duck|turkey|gosht|murgh|tuna|salmon|squid|calamari|shrimps?|lobsters?|clams?|mussels?|anchov(?:y|ies)|rohu|bhetki|ilish|hilsa|kingfish|pomfret|surmai|bangda|mackerel|bombil|karimeen|nethili|seer|mangsho|meat|ribs",
);

/** Words a Jain dish must not contain (unless negated: "no onion, garlic or potato"). */
const JAIN_BAD = words("onions?|garlic|potato(?:es)?|aloo|carrots?|beetroot|radish|ginger|sweet potato|yam|arbi|turnip|mushrooms?|honey");
const JAIN_NEGATED = /\b(?:no|without|free of)\s+(?:(?:onions?|garlic|ginger|potato(?:es)?|root vegetables?|mushrooms?)(?:\s*(?:,|or|and|,\s*or)\s*)?)+/gi;

/**
 * Explicit exceptions: a phrase that contains an allergen word but is not that allergen.
 * Each one is removed from the text before the allergen check. Keep this list short and say why.
 */
const NOT_THE_ALLERGEN: Array<[Allergen, RegExp, string]> = [
  ["gluten", /\b(?:akki|ragi|jolada|rice) roti\b|\bjowar rotis?\b/gi, "Karnataka rotis of rice, ragi or jowar flour: no wheat"],
  ["gluten", /\brice (?:noodles?|vermicelli|paper)\b/gi, "rice noodles, rice vermicelli and rice paper are wheat-free"],
  ["gluten", /\bbun (?:bo hue|cha)\b/gi, "Vietnamese bún is rice vermicelli, not a bread bun"],
  ["gluten", /\bgluten-free\b/gi, "the dish says it is gluten-free"],
  ["dairy", /\b(?:coconut|oat|almond|soy)[ -](?:milk|cream)\b/gi, "plant milks and coconut milk are not dairy"],
  ["dairy", /\b(?:peanut|cocoa) butter\b/gi, "peanut butter and cocoa butter are not dairy"],
  ["dairy", /\bdairy-free\b/gi, "the dish says it is dairy-free"],
  ["egg", /\beggless (?:(?:mint|chipotle|garlic) )?(?:mayo|sauce)\b|\beggless\b|\begg-free\b|\bvegan mayo\b/gi, "eggless / vegan versions"],
  ["tree_nut", /\b(?:nut|cashew)-free\b/gi, "the dish says it is nut-free"],
];

function textFor(d: SeedDish, a: Allergen): string {
  let t = `${d.name} ${d.description}`;
  for (const [al, re, _why] of NOT_THE_ALLERGEN) if (al === a) t = t.replace(re, " ");
  return t;
}

test("seed ids are unique and well formed", () => {
  const seen = new Set<string>();
  for (const r of file.restaurants) {
    assert.match(r.id, /^rst_[a-z0-9-]+$/);
    assert.ok(!seen.has(r.id), `duplicate id ${r.id}`);
    seen.add(r.id);
  }
  for (const { d } of dishes) {
    assert.match(d.id, /^dsh_[a-z0-9-]+$/);
    assert.ok(!seen.has(d.id), `duplicate id ${d.id}`);
    seen.add(d.id);
  }
});

test("prices are positive whole rupees and every dish serves at least one", () => {
  const bad = dishes.filter(({ d }) => !(Number.isInteger(d.priceRupees) && d.priceRupees > 0) || !(Number.isInteger(d.serves) && d.serves >= 1));
  assert.deepEqual(bad.map(({ d }) => d.id), []);
});

test("every ingredient named in a dish is declared as an allergen", () => {
  const problems: string[] = [];
  for (const { d } of dishes)
    for (const [a, re] of ALLERGEN_WORDS) {
      const m = textFor(d, a).match(re);
      if (m && !d.allergens.includes(a)) problems.push(`${d.id}: says "${m[0]}" but does not declare ${a}`);
    }
  assert.deepEqual(problems, []);
});

test("diet matches the dish: meat or fish is non_veg, egg is never veg", () => {
  const problems: string[] = [];
  for (const { d } of dishes) {
    const t = `${d.name} ${d.description}`;
    const meat = t.match(MEAT);
    if (meat && d.diet !== "non_veg") problems.push(`${d.id}: says "${meat[0]}" but diet is ${d.diet}`);
    if ((d.allergens.includes("fish") || d.allergens.includes("shellfish")) && d.diet !== "non_veg")
      problems.push(`${d.id}: declares fish/shellfish but diet is ${d.diet}`);
    if (d.allergens.includes("egg") && d.diet === "veg") problems.push(`${d.id}: declares egg but diet is veg`);
    if (d.diet === "egg" && !d.allergens.includes("egg")) problems.push(`${d.id}: diet egg but egg not declared`);
  }
  assert.deepEqual(problems, []);
});

test("Jain dishes are veg and do not mention onion, garlic, potato or root vegetables", () => {
  const problems: string[] = [];
  for (const { d } of dishes) {
    if (!d.jain) continue;
    if (d.diet !== "veg") problems.push(`${d.id}: Jain but diet ${d.diet}`);
    const t = `${d.name} ${d.description}`.replace(JAIN_NEGATED, " ");
    const m = t.match(JAIN_BAD);
    if (m) problems.push(`${d.id}: Jain but mentions "${m[0]}"`);
  }
  assert.deepEqual(problems, []);
});

test("the lint's own word matching does not misfire", () => {
  const dairy = ALLERGEN_WORDS.find(([a]) => a === "dairy")![1];
  const egg = ALLERGEN_WORDS.find(([a]) => a === "egg")![1];
  assert.ok(!dairy.test("butterfly prawns"));
  assert.ok(dairy.test("garlic butter"));
  assert.ok(!egg.test("eggplant parmigiana"));
  const fake = { name: "Eggless Cake", description: "Made with eggless mayo." } as SeedDish;
  assert.ok(!egg.test(textFor(fake, "egg")));
  assert.ok(!JAIN_BAD.test("Plain dosa, no onion, garlic or potato.".replace(JAIN_NEGATED, " ")));
});

test("a dish tagged light is not a party pack, feeds at most 2 and is not fried (round 9)", () => {
  assert.deepEqual(dishes.flatMap(({ d }) => lightTagProblems(d)), []);
  assert.ok(dishes.filter(({ d }) => d.tags.includes("light")).length > 200, "the Lighter tweak needs light dishes");
});
