// Round 30: Sahil's second live test (veg paneer biryani under ₹200, then "details of mini veg biryani", then "Pay.")
// and a friend's first test ("suggest me good thing for breakfast"). Owner: Liang.
// Assertions read the cards' own seed facts, never exact menu prices.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { servingAsk, servingLine } from "../src/r30.ts";
import { payIntent, sayPay } from "../src/voice.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const evening = new Date("2026-12-23T19:30:00+05:30");
const morning = new Date("2026-12-28T09:00:00+05:30");
function at(when: Date) {
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => when });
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
  return { orders, chat };
}
const E = at(evening);
const M = at(morning);
const hero = (r: any) => (r.options ?? []).find((o: any) => o.optionId === r.pick) ?? r.options?.[0];
const mainName = (o: { orders: any }, card: any) => o.orders.getDish(card.dishes[0].dishId).name as string;

const SAHIL = [
  "I would like to order a veg biryani",
  "I want biryani under 200, and that is supposed to be a veg paneer biryani",
  "Do you have something under 200?",
  "Can you give me details of mini veg biryani? Is it serving one person or two-person or more?",
  "No, the mini veg biryani that you mentioned above, can you give me details about it?",
  "Okay, I would like to order it",
];

// --- a: a dish named in this chat is the one asked about ---------------------------------------------------------

test("a: 'details of mini veg biryani, is it for one or two?' answers for the dish the chat named, serving first", async () => {
  for (const o of [E, M]) {
    const r = await o.chat("cus_demo2", ...SAHIL);
    // Round 31 (decision 0028): "under 200" is the whole bill, so in the morning the in-budget mini biryani the chat
    // names is the Veg Biryani Mini (₹197 in total); the Mini Veg Biryani is ₹213. Either way: the one the chat named.
    const named = mainName(o, hero(r[3]));
    assert.match(named, /^(?:Mini Veg Biryani|Veg Biryani Mini)$/);
    for (const i of [3, 4]) {
      assert.doesNotMatch(r[i].text, /can't find/i);
      assert.equal(mainName(o, hero(r[i])), named, r[i].text);
    }
    assert.match(r[3].text, new RegExp(`^${named} serves 1, about \\d+ g\\.`));
    assert.equal(r[5].act?.kind, "order");
    const billed = r[5].confirmation.lines.map((l: any) => o.orders.getDish(l.dishId).name);
    assert.deepEqual(billed, [named]);
  }
});

test("a: 'how many people does it serve?' about the card on screen, from its own data", async () => {
  const r = await E.chat("cus_demo2", "veg biryani", "how many people does it serve?");
  const d = E.orders.getDish(hero(r[0]).dishes[0].dishId);
  assert.match(r[1].text, new RegExp(`^${d.name.replace(/\s*\([^)]*\)\s*$/, "").replace(/[()]/g, ".")} serves ${Math.max(1, d.serves)}\\b`));
});

test("a: servingAsk reads questions, never a party order", () => {
  for (const s of ["Is it serving one person or two-person or more?", "how many people does it serve", "how big is it?", "is it enough for two?", "kitne log kha sakte hain"]) assert.ok(servingAsk(s), s);
  for (const s of ["biryani for two people", "I want a big pizza", "order 2 biryanis", "veg thali for 4"]) assert.ok(!servingAsk(s), s);
  assert.equal(servingLine({ name: "Mini Veg Biryani", serves: 1, portion: "1 mini handi (400 g)" } as any), "Mini Veg Biryani serves 1, about 400 g.");
  assert.equal(servingLine({ name: "Family Pack (Serves 4)", serves: 4, portion: "1 kg" } as any), "Family Pack serves 4 (1 kg).");
});

// --- b, g: an honest closest; "closest" only when something is missing ------------------------------------------

test("b: no paneer biryani under ₹200: what is missing, the closest's price, and the in-budget one without paneer", async () => {
  const r = await M.chat("cus_demo2", "I want biryani under 200, and that is supposed to be a veg paneer biryani");
  const x = r[0];
  assert.ok(x.closest, "closest flag");
  assert.equal(x.options.length, 2);
  assert.match(x.text, /^No paneer biryani under ₹200/);
  assert.match(x.text, /₹\d+ over your ₹200/);
  const alt = x.options[1];
  assert.ok(alt.bill.grandTotalPaise <= 20000, "the alternative is within budget, in total (round 31, decision 0028)");
  assert.doesNotMatch(mainName(M, alt), /paneer/i);
  assert.match(x.text, new RegExp(`${mainName(M, alt)}[^.]*without paneer`));
  assert.match(x.text, /₹\d+ in total, without paneer/);
  assert.doesNotMatch(x.text, /all in|before fees/);
});

test("b review (Carmack): the closest over budget is never a plain yes; the question names both, yes asks which one", async () => {
  const r = await M.chat("cus_demo2", "I want biryani under 200, and that is supposed to be a veg paneer biryani", "yes", "haan", "the mini one");
  const x = r[0];
  const [a, b] = x.options.map((o: any) => mainName(M, o));
  assert.equal(x.offer, undefined, "no offer on the over-budget card");
  assert.equal(x.pick, undefined);
  assert.match(x.text, new RegExp(`The ${a}, or the ${b}\\?$`));
  assert.deepEqual(x.suggestions.slice(0, 2), [a, b]);
  assert.ok(!x.suggestions.includes("Order this"));
  for (const i of [1, 2]) {
    assert.ok(!r[i].confirmation && r[i].act?.kind !== "order", r[i].text);
    assert.match(r[i].text, /^(?:Which one|Just say which): /);
  }
  assert.equal(r[3].act?.kind, "order");
  // Round 31 (0028): the in-budget mini one is the Veg Biryani Mini (₹197 in total) in the morning.
  assert.deepEqual(r[3].confirmation.lines.map((l: any) => M.orders.getDish(l.dishId).name), [b]);
});

test("b review: a chip (the dish name) orders that dish; a question in between never does", async () => {
  const r = await M.chat("cus_demo2", "I want a veg paneer biryani under 200", "Do you have something under 200?", "Paneer Donne Biryani");
  assert.ok(!r[1].confirmation, r[1].text);
  assert.equal(r[2].act?.kind, "order", r[2].text);
  assert.deepEqual(r[2].confirmation.lines.map((l: any) => M.orders.getDish(l.dishId).name), ["Paneer Donne Biryani"]);
});

test("a review: 'mini veg biryani with paneer' says it has no paneer", async () => {
  const r = await M.chat("cus_demo2", "I want a veg paneer biryani under 200", "details of mini veg biryani with paneer");
  // Round 31 (0028): the in-budget "mini veg biryani" named in this chat is the Veg Biryani Mini (₹197 in total).
  assert.match(mainName(M, hero(r[1])), /^(?:Mini Veg Biryani|Veg Biryani Mini)$/);
  assert.match(r[1].text, /It has no paneer\./);
});

test("g: a full match is never called the closest", async () => {
  // Round 31 (0028): under 200 in total nothing fits (the Paneer Biryani is ₹207); under 250 one does.
  const r = await E.chat("cus_demo2", "veg paneer biryani under 250");
  assert.ok(!r[0].closest, r[0].text);
  assert.doesNotMatch(r[0].text, /closest/i);
  assert.match(mainName(E, hero(r[0])), /paneer/i);
});

// --- c: a spoken pay with the bill open pays; never without one -----------------------------------------------

test("c: 'Pay.', 'Pay. Pay.', 'pay pay', 'haan pay karo' with the bill open: the UPI step", async () => {
  for (const said of ["Pay.", "Pay. Pay.", "Pay. Pay. Pay.", "pay pay", "pay now", "ok pay", "haan pay karo", "payment kar do"]) {
    const r = await E.chat("cus_demo2", "veg biryani", "order it", said);
    assert.equal(r[1].act?.kind, "order");
    assert.equal(r[2].act?.kind, "pay", `${said}: ${r[2].text}`);
  }
});

test("c: pay words never pay without an open bill, and other words never pay", async () => {
  for (const said of ["Pay. Pay.", "pay pay", "haan pay karo"]) {
    const r = await E.chat("cus_demo2", "veg biryani", said);
    assert.notEqual(r[1].act?.kind, "pay", said);
    assert.equal(payIntent(said, false), undefined, said);
  }
  for (const said of ["pay later", "don't pay", "who pays the delivery?", "pay attention"]) assert.ok(!sayPay(said), said);
});

test("c review (Carmack): 'no pay' and 'pay?' never pay; 'no, let's pay' still does", async () => {
  for (const said of ["no pay", "No pay", "pay?", "Pay?", "nahi pay"]) {
    assert.equal(payIntent(said, true), undefined, said);
    const r = await E.chat("cus_demo2", "veg biryani", "order it", said);
    assert.notEqual(r[2].act?.kind, "pay", `${said}: ${r[2].text}`);
  }
  for (const said of ["no, let's pay", "No, let's pay", "no let's pay", "okay let's pay", "can I pay with app B?"]) assert.ok(payIntent(said, true), said);
});

// --- e: a vague ask gets the kinds first ---------------------------------------------------------------------------

test("e: 'suggest me good thing for breakfast': the kinds of breakfast on the menu, with chips, no cards", async () => {
  const r = await M.chat("cus_demo2", "Hi, suggest me good thing for breakfast");
  // Round 32: exploring, two or three kinds of breakfast on the menu, no dishes.
  assert.match(r[0].text, /^(?:Breakfast, nice\. |For breakfast, maybe |Breakfast it is\. ).+\?$/);
  assert.ok(!r[0].options?.length);
  assert.ok(r[0].ask.options.length >= 2);
  assert.deepEqual(r[0].suggestions, r[0].ask.options.map((o: any) => o.label));
  assert.doesNotMatch(r[0].text, /closest/i);
});

test("e: a veg customer never hears omelettes", async () => {
  const r = await M.chat("cus_demo", "what should I eat for breakfast?");
  assert.match(r[0].text, /^(?:Breakfast, nice\. |For breakfast, maybe |Breakfast it is\. ).+\?$/);
  assert.doesNotMatch(r[0].text, /omelette|egg/i);
});

test("e: a specific ask still goes straight to a dish; a mood chip is not vague", async () => {
  for (const said of ["veg biryani", "paneer burger under 200", "something light", "surprise me"]) {
    const r = await E.chat("cus_demo2", said);
    assert.ok(!/^(?:For|Right now|At this hour) .*there's/.test(r[0].text), `${said}: ${r[0].text}`);
  }
});

// --- f: an open ask shows three, and the line names them ---------------------------------------------------------

test("f: 'I need some veg options' after the kinds: three cards, the line and the voice name two (0028), offer on the top pick", async () => {
  const r = await M.chat("cus_demo2", "Hi, suggest me good thing for breakfast", "I need some veg options", "No, something else");
  for (const x of [r[1], r[2]]) {
    assert.equal(x.options.length, 3);
    assert.ok(!x.onePick && !x.count && !x.closest);
    assert.equal(x.pick, x.options[0].optionId);
    assert.deepEqual(x.runnerUps, x.options.slice(1).map((o: any) => o.optionId));
    // Round 31 (decision 0028): three cards, two named (the top pick and one other), the total only.
    assert.match(x.text, /Top pick: .+, ₹\d+ in total(?:\. Also|; also) [^.]+\./);
    // Round 31 (spec §6): never the same closing question twice in a row, so the closer may be rotated.
    assert.match(x.text, /(?:Want one of these, or something else|Does that sound good|Shall I get (?:it|the .+)|How does that sound|Want to hear more|Shall I send it home)\?$/);
    const names = x.options.map((c: any) => mainName(M, c).replace(/\s*\([^)]*\)\s*$/, ""));
    assert.equal(names.filter((n: string) => x.text.includes(n)).length, 2, x.text);
    assert.equal(names.filter((n: string) => x.spoken.includes(n)).length, 2, x.spoken);
    for (const n of names) assert.equal(x.text.includes(n), x.spoken.includes(n), `${n}: the line and the voice name the same two`);
    assert.ok(x.text.includes(names[0]) && x.spoken.includes(names[0]));
    for (const c of x.options) assert.equal(M.orders.getDish(c.dishes[0].dishId).diet, "veg");
    assert.equal(x.offer?.optionId, x.pick);
    assert.equal(x.suggestions[0], "Order this");
    assert.doesNotMatch(x.text, /closest/i);
  }
  const names = (x: any) => x.options.map((c: any) => c.dishes[0].dishId);
  assert.ok(!names(r[2]).some((id: string) => names(r[1]).includes(id)), "something else is three others");
});

test("f: 'yes' after the three opens the top pick's bill", async () => {
  const r = await M.chat("cus_demo2", "Hi, suggest me good thing for breakfast", "I need some veg options", "yes");
  assert.equal(r[2].act?.kind, "order");
  assert.equal(r[2].act.optionId, r[1].pick);
});

// --- Piece 3: what a dish is made from (Werner's madeFrom) -----------------------------------------------------------
import { readBase } from "../src/r30base.ts";
const FRIEND = [
  "Hi, suggest me good thing for breakfast",
  "I need some veg options",
  "No, something else",
  "Something which is not made of flour or rice",
  "No, I want something which is not having wheat or rice. Can you suggest me?",
  "So I'm in mood of something which have fruits and vegetables with lot of fiber",
];
const dishOf = (o: { orders: any }, c: any) => o.orders.getDish(c.dishes[0].dishId);
const allCards = (rs: any[]) => rs.flatMap((r) => r.options ?? []);

test("p3: readBase reads the no list, Hinglish too, and never 'flour' as besan or ragi", () => {
  const cases: Array<[string, string[]]> = [
    ["Something which is not made of flour or rice", ["wheat", "rice"]],
    ["No, I want something which is not having wheat or rice", ["wheat", "rice"]],
    ["without wheat or rice", ["wheat", "rice"]],
    ["no maida", ["wheat"]],
    ["rice nahi", ["rice"]],
    ["bina chawal", ["rice"]],
    ["gehun nahi chahiye", ["wheat"]],
    ["chawal aur roti nahi", ["wheat", "rice"]],
    ["no bread please", ["wheat"]],
    ["neither wheat nor rice", ["wheat", "rice"]],
    ["wheat-free breakfast", ["wheat"]],
    ["no besan flour", []],
    ["not made of ragi flour", ["millet"]],
    ["I want rice", []],
    ["veg options", []],
    ["gluten free breakfast", []],
  ];
  for (const [t, want] of cases) assert.deepEqual(readBase(t).not.sort(), want.sort(), t);
  assert.deepEqual(readBase("rice is fine now").lift, ["rice"]);
  const f = readBase("something which have fruits and vegetables with lot of fiber");
  assert.deepEqual(f.want.sort(), ["fruit", "vegetable"]);
  assert.ok(f.fibre);
});

test("p3: the friend's chat: no wheat or rice holds from turn 4 on, said back, fruit and fibre lead at the end", async () => {
  const r = await M.chat("cus_demo2", ...FRIEND);
  for (const i of [3, 4, 5]) {
    assert.match(r[i].text, /no wheat or rice/i, r[i].text);
    assert.equal(r[i].options.length, 3, r[i].text);
    for (const c of r[i].options) {
      const d = dishOf(M, c);
      assert.ok(!d.madeFrom.includes("wheat") && !d.madeFrom.includes("rice"), `${d.name}: ${d.madeFrom}`);
      assert.equal(d.diet, "veg");
      assert.ok(d.tags.includes("breakfast"), d.name);
    }
    // Three picks, two named in the line (round 31, decision 0028: the voice names at most two).
    assert.equal(r[i].options.filter((c: any) => r[i].text.includes(dishOf(M, c).name.replace(/\s*\([^)]*\)\s*$/, ""))).length, 2, r[i].text);
  }
  // Turn 5 says the same no again: three new dishes, never the same three.
  const ids = (x: any) => x.options.map((c: any) => c.dishes[0].dishId);
  assert.ok(ids(r[4]).every((id: string) => !ids(r[3]).includes(id)));
  // Turn 6: fruit or vegetables and high fibre.
  for (const c of r[5].options) {
    const d = dishOf(M, c);
    assert.ok(d.tags.includes("high_fibre"), d.name);
    assert.ok(d.madeFrom.some((m: string) => m === "fruit" || m === "vegetable"), `${d.name}: ${d.madeFrom}`);
  }
  assert.match(r[5].text, /high in fibre/);
});

test("p3: the no list is a hard filter on every later path (engine, something else, a dish asked, yes)", async () => {
  const r = await M.chat("cus_demo2", "no rice", "biryani", "something else", "dosa", "ok order it");
  for (const c of allCards(r)) assert.ok(!dishOf(M, c).madeFrom.includes("rice"), dishOf(M, c).name);
  assert.match(r[1].text, /no rice/i);
  assert.equal(r[4].act?.kind, "order");
  for (const l of r[4].confirmation.lines) assert.ok(!M.orders.getDish(l.dishId).madeFrom.includes("rice"));
});

test("p3: Hinglish 'chawal aur roti nahi' and 'gluten free breakfast' never show wheat; a gluten ask stays an allergy", async () => {
  const r = await M.chat("cus_demo", "chawal aur roti nahi, breakfast me kya hai?");
  assert.match(r[0].text, /no wheat or rice/i);
  for (const c of allCards(r)) assert.ok(!dishOf(M, c).madeFrom.some((m: string) => m === "wheat" || m === "rice"));
  const g = await M.chat("cus_demo2", "gluten free breakfast");
  for (const c of allCards(g)) assert.ok(!dishOf(M, c).madeFrom.includes("wheat") && !dishOf(M, c).allergens.includes("gluten"), dishOf(M, c).name);
  assert.match(g[0].text, /gluten/);
});

test("p3: 'rice is fine now' lifts it; start fresh clears it", async () => {
  const r = await M.chat("cus_demo2", "no rice", "rice is fine now, veg biryani");
  assert.match(dishOf(M, hero(r[1])).name, /biryani/i);
  assert.ok(dishOf(M, hero(r[1])).madeFrom.includes("rice"));
});

test("p3: nothing fits is said honestly and never shows a dish that breaks a no", async () => {
  const r = await M.chat("cus_demo2", "veg", "breakfast without wheat, rice, millet, oats, corn, potato, sabudana, fruit or vegetables");
  const x = r[1];
  for (const c of x.options ?? []) {
    const d = dishOf(M, c);
    assert.ok(!d.madeFrom.some((m: string) => ["wheat", "rice", "millet", "oats", "corn", "potato", "sabudana", "fruit", "vegetable"].includes(m)), d.name);
  }
  assert.match(x.text, /no wheat, rice, potato, corn, oats, millet, sabudana, fruit or vegetables|Nothing/i);
});

test("p3: a pizza after 'no wheat' explains the real reason (made with wheat), never an allergy", async () => {
  const r = await E.chat("cus_demo2", "no wheat", "pizza");
  for (const c of allCards(r)) assert.ok(!dishOf(E, c).madeFrom.includes("wheat"));
  if (!r[1].options?.length) assert.match(r[1].text, /made with wheat/);
});

// --- Carmack's final review (round 30) ---------------------------------------------------------------------------------
import { madeFromHit } from "../src/made.ts";
const noWheatRice = (o: { orders: any }, c: any) => {
  for (const x of c.dishes) {
    const d = o.orders.getDish(x.dishId);
    assert.ok(!madeFromHit(d, ["wheat", "rice"]), `${d.name}: ${d.madeFrom} ${d.allergens}`);
    assert.ok(!d.allergens.includes("gluten") && !d.madeFrom.includes("wheat") && !d.madeFrom.includes("rice"), d.name);
  }
};

test("review B1: wheat is also anything that declares gluten (dinner and the 09:00 breakfast probes)", async () => {
  const d = await E.chat("cus_demo2", "something for dinner", "no wheat or rice", "something else");
  for (const r of d.slice(1)) for (const c of r.options ?? []) noWheatRice(E, c);
  assert.ok(!allCards(d.slice(1)).some((c: any) => /talumein/i.test(dishOf(E, c).name)));
  const b = await M.chat("cus_demo2", "Hi, suggest me good thing for breakfast", "no wheat or rice", "something else");
  for (const r of b.slice(1)) for (const c of r.options ?? []) noWheatRice(M, c);
  assert.ok(!allCards(b.slice(1)).some((c: any) => /yolk & toast|masala omelette/i.test(dishOf(M, c).name)));
  assert.equal(madeFromHit({ name: "Veg Talumein Soup", madeFrom: ["vegetable"], allergens: ["gluten", "soy"] } as any, ["wheat"]), "wheat");
});

test("review B2: rice by name or description, unless the name says another grain", () => {
  const hit = (name: string, description = "", madeFrom: string[] = ["lentil"]) => madeFromHit({ name, description, madeFrom, allergens: [] } as any, ["rice"]);
  for (const n of ["Paper Roast", "Punugulu", "Pathrode", "Ghee Podi Idli", "Veg Pulao Bowl", "Appam with Stew", "Kuzhi Paniyaram"]) assert.equal(hit(n), "rice", n);
  assert.equal(hit("Rajma Curry", "Rajma served with steamed rice"), "rice");
  assert.equal(hit("Thai Green Curry Bowl", "green curry over jasmine rice"), "rice");
  assert.equal(hit("Millet Chicken Biryani", "foxtail millet biryani", ["millet", "chicken"]), undefined);
  assert.equal(hit("Onion Foxtail Millet Dosa", "", ["millet", "lentil", "vegetable"]), undefined);
  assert.equal(hit("Masala Khandvi", "gram flour rolls"), undefined);
});

test("review B3: 'please dont give me roti' is a no, never a lift; 'give rice' after it lifts only rice", () => {
  assert.deepEqual(readBase("please dont give me roti").not, ["wheat"]);
  assert.deepEqual(readBase("please dont give me roti").lift, []);
  const r = readBase("dont give me roti, give rice");
  assert.deepEqual(r.not, ["wheat"]);
  assert.deepEqual(r.lift, ["rice"]);
});

test("review SF1: quantities are not a hard no ('not too much rice', 'without much rice', 'free rice?')", () => {
  for (const t of ["not too much rice", "biryani without much rice", "I do not eat much rice", "free rice?", "less rice please", "extra rice"]) {
    assert.deepEqual(readBase(t).not, [], t);
    assert.deepEqual(readBase(t).lift, [], t);
  }
  assert.deepEqual(readBase("free from wheat").not, ["wheat"]);
});

test("review SF2-SF4: three kitchens; 'show 2 others' and '2 more' give new picks; 'second' / 'pehla' pick in the pair", async () => {
  const r = await M.chat("cus_demo2", "veg", "breakfast without wheat or rice", "show 2 others", "2 more");
  for (const i of [1, 2, 3]) {
    assert.equal(new Set(r[i].options.map((c: any) => c.restaurant.id)).size, r[i].options.length, r[i].text);
    assert.match(r[i].text, /no wheat or rice/);
  }
  const ids = (x: any) => x.options.map((c: any) => c.dishes[0].dishId);
  assert.ok(ids(r[2]).every((id: string) => !ids(r[1]).includes(id)));
  assert.ok(ids(r[3]).every((id: string) => !ids(r[2]).includes(id)));
  for (const [said, want] of [["second", 1], ["the second one", 1], ["pehla wala", 0]] as const) {
    const p = await M.chat("cus_demo2", "I want a veg paneer biryani under 200", said);
    assert.equal(p[1].act?.kind, "order", `${said}: ${p[1].text}`);
    assert.equal(p[1].act.optionId, p[0].options[want].optionId, said);
  }
});

test("review SF5: a new 'no rice' with a rice dish's bill open: said, a change offered, never 'pay'; yes looks again", async () => {
  const L = at(new Date("2026-12-28T13:00:00+05:30"));
  const r = await L.chat("cus_demo2", "veg biryani", "order it", "no rice", "yes", "ok order it");
  assert.equal(r[1].act?.kind, "order");
  assert.match(r[2].text, /^Your .+ has rice\. Want something without rice instead\?$/);
  assert.ok(!r[2].suggestions.some((s: string) => /pay/i.test(s)));
  assert.ok(r[3].options.length, r[3].text);
  for (const c of r[3].options) assert.ok(!madeFromHit(dishOf(L, c), ["rice"]));
  assert.equal(r[4].act?.kind, "order");
  for (const l of r[4].confirmation.lines) assert.ok(!madeFromHit(L.orders.getDish(l.dishId), ["rice"]));
});

test("review SF6: nothing fits under a no: a 'Wheat is fine' chip, no 'bigger budget' without a budget", async () => {
  const r = await E.chat("cus_demo2", "no wheat", "pizza");
  if (!r[1].options?.length) {
    assert.ok(r[1].suggestions.includes("Wheat is fine"), JSON.stringify(r[1].suggestions));
    assert.doesNotMatch(r[1].text, /bigger budget/);
  }
  for (const c of allCards(r)) assert.ok(!madeFromHit(dishOf(E, c), ["wheat"]));
});

test("final: base-filter picks are real meals (no sides, extras, chutneys, drinks or desserts) for the meal asked", async () => {
  const D = at(new Date("2026-12-28T20:00:00+05:30"));
  const r = await D.chat("cus_demo", "something for dinner", "no wheat or rice", "something else");
  for (const x of r.slice(1)) {
    assert.equal(x.options.length, 3, x.text);
    for (const c of x.options) {
      const d = dishOf(D, c);
      assert.ok(["main", "combo", "starter"].includes(d.course), `${d.name}: ${d.course}`);
      assert.doesNotMatch(d.name, /^(?:extra|add[- ]?on)\b|chutney|raita|papad|pickle/i);
    }
    assert.ok(x.options.some((c: any) => ["main", "combo"].includes(dishOf(D, c).course)), x.text);
  }
});

test("final: the spoken line of a base-filter reply names two of the three picks (round 31, decision 0028)", async () => {
  const D = at(new Date("2026-12-28T20:00:00+05:30"));
  const r = await D.chat("cus_demo", "something for dinner", "no wheat or rice");
  const x = r[1];
  assert.equal(x.options.length, 3);
  assert.equal(x.options.filter((c: any) => x.spoken.includes(dishOf(D, c).name.replace(/\s*\([^)]*\)\s*$/, ""))).length, 2, `${x.spoken}`);
  assert.doesNotMatch(x.spoken, /₹|rupees/);
});
