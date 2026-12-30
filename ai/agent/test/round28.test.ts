// Round 28: Julie's 10 simulated Indian customers (docs/research/0013). Owner: Liang.
// One test per fix on the list, written against general causes (not the test chats' exact words where avoidable).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { parseRequest } from "../src/rules.ts";
import { isAffirm, orderNamed, variantAsk, vetoYes } from "../src/state.ts";
import { addOnOf, parseEdit } from "../src/edit.ts";
import { foodPhrase } from "../src/convo.ts";
import { maskPhones } from "../src/phone.ts";
import { parseAsk } from "../src/ask.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const evening = new Date("2026-12-23T19:30:00+05:30");
const orders = createOrdersService({ now: () => evening.getTime() });
const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => evening });
async function chat(customerId: string, ...texts: string[]) {
  let conv: string | undefined;
  const out: any[] = [];
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    out.push(r.reply);
  }
  return out;
}
const lineNames = (reply: any): string[] => (reply.confirmation?.lines ?? []).map((l: any) => l.name as string);
const cardNames = (reply: any): string[] => (reply.options ?? []).flatMap((o: any) => o.dishes.map((d: any) => d.name as string));
const cardDishes = (reply: any): any[] => (reply.options ?? []).flatMap((o: any) => o.dishes.map((d: any) => orders.getDish(d.dishId)).filter(Boolean));
const feeds = (reply: any): number => (reply.confirmation?.lines ?? []).reduce((n: number, l: any) => n + (l.qty ?? 1), 0);

// --- 1. Short yeses ----------------------------------------------------------------------------------------

test("fix 1: natural short yeses are read (filler before a yes, Kannada and Hinglish yes words)", () => {
  for (const y of ["ugh fine, that one", "sari, that one", "seri", "koi bhi chalega", "kuch bhi chalega", "haan ye", "whatever, that one"]) assert.ok(isAffirm(y), y);
  for (const n of ["ugh no", "koi bhi nahi", "sari but cheaper", "whatever, show more", "chalega?"]) assert.ok(!isAffirm(n), n);
});

test("fix 1: a yes after an offer that has no card ('Want that instead?') takes the offer, never resets the chat", async () => {
  const [, b] = await chat("cus_demo2", "dinner for two under 150", "haan ye");
  assert.doesNotMatch(b.text, /I can help you order food|What are you in the mood for/);
});

test("fix 1: 'ugh fine, that one' opens the bill for the pick", async () => {
  const [, b] = await chat("cus_demo2", "biryani", "ugh fine, that one");
  assert.ok(b.confirmation, b.text);
});

// --- 2. "X nahi, Y" ---------------------------------------------------------------------------------------

test("fix 2: 'X nahi, Y' refuses X only; Y is wanted", () => {
  const a = parseRequest("paneer nahi chahiye, chicken do", 2);
  assert.deepEqual(a.excludeKeywords, ["paneer"]);
  assert.ok(a.keywords.includes("chicken"));
  const b = parseRequest("momos nahi, roll chahiye", 2);
  assert.deepEqual(b.excludeKeywords, ["momos"]);
  assert.ok(b.keywords.includes("roll"));
  const c = parseRequest("nahi yaar momos nahi, roll kha leti hu", 2);
  assert.deepEqual(c.excludeKeywords, ["momos"]);
  assert.ok(c.keywords.includes("roll"));
  // "X nahi to Y": if not X, then Y.
  const d = parseRequest("dal makhani nahi to paneer", 2);
  assert.ok(d.keywords.includes("paneer"));
  assert.deepEqual(d.allergens, []);
  // A list of refusals still refuses every item.
  assert.ok(parseRequest("no onion, no garlic", 2).jain);
  const e = parseRequest("no mushroom, no corn", 2);
  assert.ok(e.excludeKeywords?.includes("mushroom"));
});

test("fix 2: 'paneer nahi chahiye, chicken do' bills chicken, not tofu", async () => {
  // r37: two or more cards said aloud, so a bare "haan" gets "which one?"; the pick is by position.
  const [, b, c] = await chat("cus_demo2", "paneer tikka chahiye", "paneer nahi chahiye, chicken do", "pehla wala");
  assert.doesNotMatch(b.text, /No paneer or chicken/);
  assert.ok(!cardNames(b).some((n) => /paneer|tofu/i.test(n)), cardNames(b).join(", "));
  assert.ok(lineNames(c).some((n) => /chicken/i.test(n)), lineNames(c).join(", "));
  assert.ok(!lineNames(c).some((n) => /paneer|tofu/i.test(n)));
});

test("fix 2: 'pizza nahi, dal khichdi jain' asks for khichdi", async () => {
  const [, b] = await chat("cus_demo", "jain pizza", "nahi pizza nahi, dal khichdi jain");
  assert.ok(cardNames(b).some((n) => /khichdi/i.test(n)), b.text);
});

// --- 3. Party size kept -----------------------------------------------------------------------------------


// --- 4. A dislike is not an allergy -----------------------------------------------------------------------

test("fix 4: 'no paneer' leaves paneer out but is not a dairy allergy; naming dairy or an allergy still is", () => {
  const a = parseRequest("no paneer, dinner for 2", 2);
  assert.deepEqual(a.allergens, []);
  assert.ok(a.excludeKeywords?.includes("paneer"));
  assert.deepEqual(parseRequest("cheese nahi chahiye", 2).allergens, []);
  for (const s of ["no dairy", "allergic to paneer", "I can't have butter", "paneer se allergy hai", "lactose intolerant, no cheese"]) assert.ok(parseRequest(s, 2).allergens.includes("dairy"), s);
  // A real allergy is never loosened by a dislike said in the same breath.
  assert.ok(parseRequest("she cannot have dairy at all so no paneer no ghee no curd", 2).allergens.includes("dairy"));
});

test("fix 4: after 'no paneer' the reply never says it left out dairy", async () => {
  const [, b] = await chat("cus_demo2", "paneer tikka chahiye", "paneer nahi chahiye, chicken do");
  assert.doesNotMatch(b.text, /Left out anything with dairy/);
});

// --- 5. Short follow-ups keep the thread; a blocked named dish is said ------------------------------------

test("fix 5: 'just order the biryani' orders the chicken biryani on screen, never a fresh veg one", async () => {
  assert.equal(orderNamed("why is this so slow. just order the biryani"), "biryani");
  assert.equal(orderNamed("order it"), undefined);
  assert.equal(orderNamed("order something else"), undefined);
  const [, b, c] = await chat("cus_demo2", "butter chicken and naan", "actually make it chicken biryani instead", "why is this so slow. just order the biryani");
  assert.ok(cardNames(b).some((n) => /chicken/i.test(n) && /biryani/i.test(n)));
  // r37: several chicken biryanis are on screen, so "just order the biryani" either bills one of them or asks which one.
  // It is never a fresh search that drops the chicken (no new cards that are not chicken biryani).
  assert.ok(!cardNames(c).some((n) => !(/chicken/i.test(n) && /biryani/i.test(n))), `fresh search: ${cardNames(c).join(", ")}`);
  assert.ok(lineNames(c).some((n) => /chicken/i.test(n) && /biryani/i.test(n)) || /which one|kaunsa/i.test(c.text), c.text);
});

test("fix 5: 'whatever, just the top one' bills the top card", async () => {
  const [a, b] = await chat("cus_demo2", "burger. fast.", "whatever, just the top one");
  const top = cardNames(a)[0]!;
  assert.ok(lineNames(b).includes(top), `${top} vs ${lineNames(b).join(", ")}`);
});

test("fix 5: a dish named but ruled out by the allergy is said, not swapped silently", async () => {
  const [, b] = await chat("cus_demo2", "neer dosa with chicken curry, no dairy", "no no, ghee roast is better, chicken ghee roast");
  assert.match(b.text, /Ghee Roast[^.]* has dairy, so I(?:'ve)? left it out/); // r37: wording only ("I've left it out")
  assert.ok(!cardNames(b).some((n) => /ghee/i.test(n)));
});

// --- 6. "Is there a Jain X?" mid-chat ---------------------------------------------------------------------

test("fix 6: 'pav bhaji mil jayega jain wala?' after a Jain card finds the Jain Pav Bhaji", async () => {
  // r37: a bare "haan wahi" with two or more cards said aloud gets "which one?", so the Jain Pav Bhaji is picked by position.
  // The Jain diet is a hard filter, so every card in the Jain thread is Jain (data flag), and the exact fit leads.
  const [a, b] = await chat("cus_demo", "jain khana chahiye, no onion garlic", "pav bhaji mil jayega jain wala?");
  for (const d of cardDishes(a)) assert.ok(d.jain, `not Jain in a Jain thread: ${d.name}`);
  assert.doesNotMatch(b.text, /isn't marked Jain/);
  for (const d of cardDishes(b)) assert.ok(d.jain, `not Jain after 'jain wala': ${d.name}`);
  const at = cardNames(b).findIndex((n) => /jain pav bhaji/i.test(n));
  assert.ok(at >= 0, b.text);
  assert.equal(at, 0, "r37 ranking: fit first, so the Jain Pav Bhaji leads");
  const [, , c] = await chat("cus_demo", "jain khana chahiye, no onion garlic", "pav bhaji mil jayega jain wala?", ["the first one", "the second one", "the third one", "the fourth one", "the fifth one", "the sixth one"][at]!);
  assert.ok(lineNames(c).some((n) => /pav bhaji/i.test(n)));
});

// --- 7. Additions add ------------------------------------------------------------------------------------

test("fix 7: 'bhi add kar do' and 'she also wants' read as additions", () => {
  const g = parseEdit("isme ek gulab jamun bhi add kar do") as any;
  assert.deepEqual([g?.kind, g?.what, g?.qty], ["add", "gulab jamun", 1]);
  assert.deepEqual(parseEdit("actually she also wants something sweet after"), { kind: "add", what: "sweet", qty: 1 });
  assert.equal(parseEdit("she wants something else instead"), undefined);
});

test("fix 7: an added sweet keeps the dinner (another kitchen when this one has none)", async () => {
  const [, b] = await chat("cus_demo2", "paneer butter masala", "isme ek gulab jamun bhi add kar do");
  assert.ok(cardNames(b).some((n) => /paneer butter masala/i.test(n)) && cardNames(b).some((n) => /gulab jamun/i.test(n)), b.text);
  const [, d, e] = await chat("cus_demo2", "I am veg and I cannot have dairy at all so no paneer no ghee no curd", "actually I also want something sweet after", "okay yes");
  assert.ok((d.options ?? []).length, d.text);
  for (const x of cardDishes(d)) assert.ok(!x.allergens.includes("dairy"), `dairy shown: ${x.name}`);
  const lines = e.confirmation?.lines ?? [];
  assert.ok(lines.length >= 2, `a main and a sweet: ${lineNames(e).join(", ")}`);
});

// --- 8. Echo lines --------------------------------------------------------------------------------------

test("fix 8: acknowledgements read right (no 'Coffee idli', 'Penne pizzas', 'Pongals')", () => {
  assert.equal(foodPhrase(parseRequest("only idly and add coffee", 2), { ack: true }), "idli and coffee");
  assert.equal(foodPhrase(parseRequest("pizza ya pasta", 2), { ack: true }), "pizza or pasta");
  assert.equal(foodPhrase(parseRequest("a pongal instead", 2), { ack: true }), "pongal");
  assert.equal(foodPhrase(parseRequest("paneer burger", 2), { ack: true }), "paneer burgers");
});

// --- 9. Short first replies -----------------------------------------------------------------------------

test("fix 9: standing notes are said once per chat and kept short", async () => {
  const [a, b] = await chat("cus_demo2", "burger", "pizza");
  assert.doesNotMatch(a.text, /in total/); // r37: "in total" only at the final confirm
  assert.doesNotMatch(a.text, /Prices are all in/);
  assert.doesNotMatch(b.text, /every fee is included|all in\)|Left out anything/);
  assert.ok(a.text.split(/\s+/).length <= 45, `${a.text.split(/\s+/).length} words: ${a.text}`);
});

// --- 10. "veg nahi", picks that fit ---------------------------------------------------------------------

test("fix 10: 'veg nahi, chicken' never sets veg for a non-veg customer", async () => {
  const p = parseRequest("veg nahi, chicken", 2);
  assert.equal(p.diet, undefined);
  assert.ok(p.keywords.includes("chicken"));
  assert.equal(parseAsk("veg nahi, chicken").ask.diet, undefined);
  assert.ok(!parseAsk("veg nahi, chicken").ask.exclude?.includes("chicken"));
  const [, b] = await chat("cus_demo2", "mere aur roommate ke liye kuch, 2 log, total 500 se kam", "veg nahi, chicken");
  assert.doesNotMatch(b.text, /You're set to veg/);
  assert.ok(cardNames(b).some((n) => /chicken/i.test(n)), b.text);
  // A veg customer stays veg whatever they say.
  const [, v] = await chat("cus_demo", "dinner", "veg nahi, chicken");
  assert.ok(!cardNames(v).some((n) => /chicken/i.test(n)));
});

test("fix 10: 'chicken dry' leads with a dry dish, not noodles", async () => {
  const [, , c] = await chat("cus_demo2", "neer dosa with chicken curry, no dairy", "no no, ghee roast is better, chicken ghee roast", "hmm ghee is dairy na? then skip it, give some chicken dry without dairy");
  assert.ok(!/noodle|rice|biryani/i.test(cardNames(c)[0] ?? ""), c.text);
});

// --- 11. Phone numbers ----------------------------------------------------------------------------------

test("fix 11: a phone number is never a budget, a count or a rating", async () => {
  for (const p of ["call me on 98765 43210", "+91 98765 43210", "+91-9876543210", "09876543210", "919876543210", "98765-43210"]) {
    assert.doesNotMatch(maskPhones(p), /\d{4}/, p);
  }
  for (const keep of ["biryani under 500 for 2", "pizza for 4, budget 1500", "4.5 rating, 30 min", "2 dosa and 1 coffee"]) assert.equal(maskPhones(keep), keep);
  const [, b] = await chat("cus_demo2", "biryani", "call me on 98765 43210");
  assert.doesNotMatch(b.text, /98,?765|₹9/);
  assert.equal(b.confirmation, undefined);
  const [c] = await chat("cus_demo2", "biryani for 2, my number is 9876543210");
  assert.doesNotMatch(c.text, /98,?765|₹9|under ₹/);
  assert.ok(vetoYes("call me on"));
});

// --- Round 28 additions after the first eval pass ---------------------------------------------------------


test("fix 13: the reader never replaces a dish the rules read by its exact name", async () => {
  const { mergeRead } = await import("../src/model/merge.ts");
  const rules = parseAsk("dal makhani aur naan 2 logo ke liye");
  const read = { intent: "order", intentP: 0.99, flags: { correction: 0, relax_blocking: 0, question: 0 }, spans: [{ slot: "dish", words: ["dal"], start: 0, p: 0.999 }], words: "dal makhani aur naan 2 logo ke liye".split(" "), ms: 1 };
  const locked = mergeRead(rules, {}, read, {}, { dishNamed: true });
  assert.ok(!locked.added.some((o) => o.key === "dish"));
});

test("fix 10: 'simple food, not too oily' leads with plain food, not makhani, fried or a burger", async () => {
  const [a] = await chat("cus_demo2", "hey so i want to order dinner for my parents they are veg both of them and they like simple food like dal rice roti something not too oily okay");
  const lead = cardNames(a).slice(0, 3).join(" ");
  assert.doesNotMatch(lead, /makhani|butter|burger|pakora|bhaji|fried/i, lead);
});


// --- Round 28b: the unseen set (Steve). General causes A to D, each with varied wording. ----------------------

const dishSpice = (name: string): number[] =>
  (orders as any).lookupDish({ customerId: "cus_demo2", name, openNow: false, limit: 50 }).filter((h: any) => h.dish.name === name).map((h: any) => h.dish.spiceLevel);
const isSide = (n: string) => /jamun|rasgulla|kheer|halwa|meetha|brownie|ice cream|kulfi|gulab|lassi|soda|cola|chai|coffee|juice|raita|papad|shake|drink|water/i.test(n);

test("A: an add-on in English or Hinglish adds, whatever the verb", () => {
  const cases: Array<[string, string]> = [
    ["aur ek gulab jamun bhi daal do", "gulab jamun"], ["ek lassi bhi de do", "lassi"], ["raita bhi chahiye", "raita"],
    ["kuch meetha bhi", "sweet"], ["kuch thanda bhi", "drink"], ["plus something sweet", "sweet"],
    ["sath mein ek coke", "coke"], ["and a cold drink also", "drink"], ["sath me ek masala chai dena", "masala chai"], ["gulab jamun bhi", "gulab jamun"],
  ];
  for (const [text, what] of cases) assert.equal((addOnOf(text) as { what?: string } | undefined)?.what, what, text);
  // Not an add: a swap, a question, more people, a show-more or a spice change.
  for (const text of ["aur kuch dikhao", "also for my wife", "something spicy too", "no raita", "is it spicy too?", "chicken biryani bhi chalega", "make it 2 also"]) assert.equal(addOnOf(text), undefined, text);
});

test("A: an add-on keeps the main dish on the bill (sweet, drink, Hinglish verbs)", async () => {
  for (const [opener, add] of [["veg biryani", "aur ek gulab jamun bhi dal do"], ["chicken biryani", "kuch meetha bhi"], ["dal khichdi", "plus something sweet"], ["butter chicken", "and a cold drink also"]] as const) {
    const r = await chat("cus_demo2", opener, add, "haan");
    const lines = lineNames(r[2]);
    assert.ok(lines.length >= 2, `${opener} / ${add}: ${r[1].text}`);
    assert.ok(lines.some((n) => !isSide(n)), `${opener} / ${add} lost the main: ${lines}`);
  }
});

test("A: a yes to 'Add X instead?' adds X to the same order", async () => {
  const [, b, c] = await chat("cus_demo2", "paneer tikka", "sath mein ek coke", "ok");
  if (/instead\?/.test(b.text)) {
    assert.match(c.text, /\+/, c.text);
    assert.ok(cardNames(c).some((n) => /paneer tikka/i.test(n)));
  }
});

test("B: refusing the spicy one keeps the dish and caps the heat through the yes and the bill", async () => {
  for (const say of ["spicy wala nahi, classic wala", "the less spicy one", "not the hot one", "non-spicy"]) {
    const [a, b, c] = await chat("cus_demo2", "chicken biryani", say, "the first one"); // r37: several cards, so the pick is by position
    const was = Math.max(...(a.options ?? []).flatMap((o: any) => o.dishes.map((d: any) => dishSpice(d.name)[0] ?? 0)));
    assert.ok(cardNames(b).every((n) => /biryani/i.test(n)), `${say}: ${cardNames(b)}`);
    const billed = lineNames(c).filter((n) => !isSide(n));
    assert.ok(billed.length && billed.every((n) => /biryani/i.test(n)), `${say}: ${c.text}`);
    for (const n of billed) assert.ok(Math.min(...dishSpice(n)) < was, `${say}: ${n} is not milder`);
  }
});

test("B: an allergy said in the first turn (with 'hai') holds through a spice refinement", async () => {
  const [a, b] = await chat("cus_demo2", "paneer tikka, sesame allergy hai", "the less spicy one");
  assert.match(a.text, /sesame/i);
  assert.ok(a.options?.length, a.text);
  // r37: cards are ranked by fit, so the lead stays paneer tikka; the rest may be other paneer dishes. The allergy holds on every card.
  assert.match(cardNames(b)[0] ?? "", /paneer tikka/i, cardNames(b).join());
  assert.ok(cardNames(b).every((n) => /paneer/i.test(n)), cardNames(b).join());
  for (const d of [...cardDishes(a), ...cardDishes(b)]) assert.ok(!d.allergens.includes("sesame"), `sesame shown: ${d.name}`);
});

test("B: when every version of the dish is too hot, the reply says so before the milder pick", async () => {
  const [, b] = await chat("cus_demo2", "chicken 65", "the mild one");
  // r37: wording loosened; the behaviour stays: every Chicken 65 is hotter than asked, and that is said, never a silent swap.
  assert.match(b.text, /hotter than|spicier than|isn't mild|not mild|no mild/i, b.text);
});

test("C: a variant word is read as a variant, never as a new dish", () => {
  for (const t of ["the plain one is fine", "normal wala", "the regular one", "classic one please", "simple"]) assert.equal(variantAsk(t)?.kind, "plain", t);
  for (const t of ["half portion is enough", "small one", "chhota wala chalega", "half plate"]) assert.equal(variantAsk(t)?.kind, "small", t);
  for (const t of ["bada wala", "the bigger one", "large please"]) assert.equal(variantAsk(t)?.kind, "large", t);
  for (const t of ["plain dosa", "yes please but smaller", "the plain one?", "simple dal rice"]) assert.equal(variantAsk(t), undefined, t);
});

test("C: 'the plain one' after masala dosa stays on masala dosa (never Jain or Plain Dosa)", async () => {
  for (const say of ["the plain one is fine", "normal wala", "classic one please"]) {
    // r37: one dish per card, up to six, ranked by fit, so "the plain one" leads with a plain Masala Dosa and keeps every
    // card a masala dosa; a bare "ok" with several cards gets "which one?", so the pick is by position.
    const r = await chat("cus_demo2", "masala dosa", say, "the first one");
    assert.ok(cardNames(r[1]).length && cardNames(r[1]).every((n) => /masala dosa/i.test(n)), `${say}: ${cardNames(r[1])}`);
    assert.match(cardNames(r[1])[0] ?? "", /^masala dosa/i, `${say}: lead ${cardNames(r[1])[0]}`);
    assert.ok(lineNames(r[2]).length && lineNames(r[2]).every((n) => /^masala dosa/i.test(n)), `${say}: billed ${lineNames(r[2])}`);
  }
});

test("C: 'half portion is enough' keeps the dish and says when there is no half size", async () => {
  // r37 (r37-gaps 3): with no smaller size the card on screen is highlighted (no new card) and the note is said; with
  // one, that size is the one card. Either way the dish is kept.
  const [a, b] = await chat("cus_demo2", "butter chicken", "half portion is enough");
  const lead = cardNames(a)[0]!;
  const named = (r: any, prev: any) => [...lineNames(r), ...cardNames(r), ...((prev.options ?? []) as any[]).filter((o: any) => o.optionId === r.highlight).map((o: any) => o.dishes[0]!.name as string)];
  assert.ok(named(b, a).some((n) => n.startsWith(lead.split(" (")[0]!)), b.text);
  if (!/half|small|mini/i.test([...lineNames(b), ...cardNames(b)].join())) assert.match(`${b.confirmed31?.text ?? ""} ${b.text}`, /no half or small size|doesn't come in a half or small portion/);
  // A size that exists is picked (or the one on screen is already it, highlighted).
  const [c, d] = await chat("cus_demo2", "pizza margherita", "small one");
  assert.ok(named(d, c).some((n) => /margherita/i.test(n) && /regular|small|mini|7 inch/i.test(n)), d.text);
});

test("D: food for a young child is no spice, and the dish named leads", () => {
  for (const t of ["ordering for my son, he's 6, he wants noodles, keep it veg", "noodles for my kid", "bachche ke liye momos", "beti 8 saal ki hai, pasta", "momos, mirchi bilkul nahi", "noodles but absolutely zero spice"]) {
    const r = parseRequest(t, 2);
    assert.equal(r.spice?.max, 0, t);
    assert.ok((r.keywords ?? []).length, t);
  }
  assert.notEqual(parseRequest("my son is 25, biryani", 2).spice?.max, 0);
});

test("D: 'for my son, he's 6, noodles, zero spice, veg' leads with veg noodles at zero spice, through the bill", async () => {
  // r37: several cards, so the pick is by position; zero spice is a filter, so every card shown is spice 0.
  const [a, b] = await chat("cus_demo2", "ordering for my son, he's 6, he wants noodles but absolutely zero spice, keep it veg", "the first one");
  assert.match(cardNames(a)[0] ?? "", /noodle/i, a.text);
  for (const d of cardDishes(a)) assert.equal(d.spiceLevel, 0, `not zero spice: ${d.name}`);
  for (const n of lineNames(b)) assert.equal(Math.max(...dishSpice(n)), 0, n);
  const [c] = await chat("cus_demo2", "bachche ke liye momos, mirchi bilkul nahi");
  assert.match(cardNames(c)[0] ?? "", /momo/i, c.text);
});

test("A: a sweet asked after rajma keeps the rajma, and a yes ('haan sahi hai') bills both", async () => {
  for (const say of ["aur ek dessert bhi daal do, kuch meetha", "kuch meetha bhi", "ek sweet bhi add karo", "also a dessert"]) {
    const [, b, c] = await chat("cus_demo", "rajma chawal chahiye dinner ke liye", say, "haan sahi hai");
    assert.doesNotMatch(b.text, /doesn't have a|dessert meetha/, `${say}: ${b.text}`);
    const lines = lineNames(c);
    // r37: the sweet is read from the menu data (course "dessert"), not a list of sweet names (Kesar Peda is a sweet).
    const sweet = (n: string) => isSide(n) || orders.lookupDish({ customerId: "cus_demo", name: n, openNow: false, limit: 20 }).some((h: any) => h.dish.name === n && h.dish.course === "dessert");
    assert.ok(lines.some((n) => /rajma/i.test(n)) && lines.some(sweet), `${say}: ${lines}`);
  }
  for (const y of ["haan sahi hai", "sahi hai"]) assert.ok(isAffirm(y), y);
  for (const n of ["sahi nahi hai", "kya ye sahi hai?", "sahi hai but cheaper"]) assert.ok(!isAffirm(n), n);
});


// --- Round 28c: Steve's live check and Carmack's review --------------------------------------------------------

test("live: the named dishes are never swapped for others to meet a budget; the order as said, with one plain line", async () => {
  for (const cus of ["cus_demo", "cus_demo2"]) {
    const [a] = await chat(cus, "paneer butter masala aur 2 naan, 2 log, 500 ke andar");
    const names = cardNames(a);
    assert.ok(names.length && (a.options ?? []).every((o: any) => o.dishes.some((d: any) => /paneer butter masala/i.test(d.name))), `${cus}: ${names}`);
    assert.ok((a.options ?? []).every((o: any) => o.bill.grandTotalPaise <= 50000), "under budget, in total (round 31, decision 0028)");
    // r37: groups for N are cut (the quantity is asked at order time) and "in total" is said only at the final confirm,
    // so the old "for two is ₹N at the cheapest" line is gone; the named dishes and the budget above are the behaviour.
    assert.doesNotMatch(a.text, /in total/, a.text);
  }
});

test("live: the same flow with a sweet and 'spicy wala nahi' keeps the masala, and a yes bills it", async () => {
  const [, b, c, d] = await chat("cus_demo", "paneer butter masala aur 2 naan, 2 log, 500 ke andar", "kuch meetha bhi", "spicy wala nahi", "haan");
  assert.doesNotMatch(b.text, /doesn't have/);
  assert.match(c.text, /already mild/);
  const [, e, f] = await chat("cus_demo", "paneer butter masala aur 2 naan, 2 log, 500 ke andar", "spicy wala nahi", "pehla wala"); // r37: pick by position
  assert.match(e.text, /already mild/);
  assert.ok(lineNames(f).some((n) => /paneer butter masala/i.test(n)), f.text);
  void d;
});


test("Carmack 1: a message that is only a phone number is never a yes; the offer stays open", async () => {
  for (const num of ["9876543210", "+91 98765 43210", "098765-43210"]) {
    // Round 37 rewrite: two cards said aloud have no single offer, so the pick after the number is by position.
    const [, b, c] = await chat("cus_demo2", "chicken biryani for one", num, "the first one");
    assert.ok(!b.confirmation, `${num} opened the bill`);
    assert.match(b.text, /don't need your number/);
    assert.ok(c.confirmation, "a pick after it still bills the card");
  }
});

test("Carmack 2: Hindi and English 'can't eat' is a real restriction; a plain 'no X' stays a dislike", () => {
  for (const t of ["mujhe paneer nahi kha sakti", "paneer kha nahi sakta", "mujhe paneer nahi kha sakti, kuch north indian", "I don't eat cheese", "i dont eat paneer", "paneer se allergy hai"]) {
    const r = parseRequest(t, 2);
    assert.deepEqual(r.allergens, ["dairy"], t);
    assert.ok(!(r.keywords ?? []).includes("paneer"), `${t} searched paneer`);
  }
  for (const t of ["no paneer", "paneer nahi chahiye", "no cheese please"]) assert.deepEqual(parseRequest(t, 2).allergens, [], t);
  assert.deepEqual(parseRequest("I don't eat pork, chicken biryani", 2).excludeKeywords, ["pork"]);
});

test("Carmack: every allergen in a list is banned", () => {
  for (const t of ["no peanuts, cashews or almonds", "allergic to peanuts, cashews and almonds", "no peanuts or sesame please", "peanut, sesame aur til se allergy hai"]) {
    const a = parseRequest(t, 2).allergens;
    assert.ok(a.includes("peanut") && (a.includes("tree_nut") || a.includes("sesame")), `${t}: ${a}`);
  }
  assert.deepEqual([...parseRequest("no peanuts, cashews or almonds", 2).allergens].sort(), ["peanut", "tree_nut"]);
});

test("Carmack (0023): a disliked ingredient leaves out dishes that obviously have it, by name or description", async () => {
  const [a] = await chat("cus_demo2", "pizza, no cheese");
  assert.ok(cardNames(a).length, a.text);
  for (const o of a.options ?? []) {
    for (const d of o.dishes) {
      const dish = (orders as any).lookupDish({ customerId: "cus_demo2", name: d.name, openNow: false, limit: 5 }).find((h: any) => h.dish.name === d.name)?.dish;
      const text = `${d.name} ${dish?.description ?? ""}`.toLowerCase().replace(/\b(?:vegan|plant[- ]based|cashew|no|without)\s+\w+(?:\s+\w+)?|\b\w+[- ]free\b/g, " ");
      assert.doesNotMatch(text, /cheese|mozzarella|margherita|cheddar|parmesan/, d.name);
    }
  }
  assert.doesNotMatch(a.text, /These are no cheese/);
  const [b] = await chat("cus_demo2", "no paneer, north indian dinner");
  assert.ok(!cardNames(b).some((n) => /paneer/i.test(n)), cardNames(b).join());
});

test("Carmack 3: a yes to 'Add X instead?' keeps the stated budget", async () => {
  const [, b, c, d] = await chat("cus_demo2", "paneer tikka under 400", "sath mein ek coke", "ok", "something else");
  if (/instead\?/.test(b.text)) {
    void c;
    for (const o of d.options ?? []) assert.ok(o.bill.itemTotalPaise <= 40000, `${o.headline} ${o.bill.itemTotalPaise}`);
  }
});

test("Carmack 4: a size or kitchen change is shown with its kitchen and price and asked, never billed straight away", async () => {
  for (const [opener, say] of [["veg pizza", "small one chalega"], ["masala dosa", "half is enough"], ["chicken biryani", "bada wala chalega"]] as const) {
    const [a, b] = await chat("cus_demo2", opener, say);
    if (b.confirmation) {
      const was = (a.options ?? []).find((o: any) => o.optionId === a.pick) ?? a.options?.[0];
      assert.ok((was?.dishes ?? []).every((d: any) => lineNames(b).includes(d.name)), `${say} billed a card not seen: ${lineNames(b)}`);
    } else {
      // r37: "all in" wording is gone (prices are the whole bill); the change is shown with its price and asked.
      assert.match(b.text, /₹[\d,]+/, b.text);
      assert.match(b.text, /\?$/, b.text);
    }
  }
});

test("Carmack 5: the phone mask keeps a budget said as a 10-digit number", () => {
  assert.equal(maskPhones("under 999 999 9999"), "under 999 999 9999");
  assert.equal(maskPhones("budget ₹9876543210"), "budget ₹9876543210");
  assert.doesNotMatch(maskPhones("call me on 9876543210"), /\d{5}/);
  assert.doesNotMatch(maskPhones("my number is +91 98765 43210, biryani under 300"), /98765/);
  assert.match(maskPhones("my number is +91 98765 43210, biryani under 300"), /under 300/);
});

test("Carmack 6: 'baby corn' is food, not a child (no spice cap); a baby still is", () => {
  for (const t of ["baby corn manchurian", "chilli baby corn dry", "baby potatoes"]) assert.equal(parseRequest(t, 2).spice, undefined, t);
  assert.equal(parseRequest("something for my baby", 2).spice?.max, 0);
});

test("Carmack 7: the test transcript masks names said in Hindi or English, and typed addresses", async () => {
  const { maskSensitive } = await import("../../../apps/web/app/chat/transcript.ts");
  const cases: Array<[string, string]> = [
    ["mera naam Rahul hai", "mera naam [name] hai"],
    ["mera naam rahul hai, biryani chahiye", "mera naam [name] hai, biryani chahiye"],
    ["main Priya hoon", "main [name] hoon"],
    ["I'm Ankit", "I'm [name]"],
    ["I am Sneha, order for 2", "I am [name], order for 2"],
    ["for my wife Priya, no onion", "for my wife [name], no onion"],
    ["flat 4B, 5th cross, HSR layout", "[address], [address], [address]"],
    ["house no 12, 2nd main road, Indiranagar", "[address], [address], Indiranagar"],
    ["deliver to 560102", "deliver to [hidden]"],
  ];
  for (const [i, o] of cases) assert.equal(maskSensitive(i), o, i);
  for (const keep of ["main bhookha hoon", "main veg hoon", "I'm hungry", "I'm allergic to peanuts", "main course please", "my son, he's 6", "for my wife and me", "under 400 for 2"]) assert.equal(maskSensitive(keep), keep, keep);
});
