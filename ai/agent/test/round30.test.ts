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
    // r37: the in-budget mini biryani in today's seed can also be the Mini Veg Biryani Box; the serving answer is unchanged.
    assert.match(named, /^(?:Mini Veg Biryani(?: Box)?|Veg Biryani Mini)$/);
    for (const i of [3, 4]) {
      assert.doesNotMatch(r[i].text, /can't find/i);
      assert.equal(mainName(o, hero(r[i])), named, r[i].text);
    }
    // r37: one dish per card; the serving answer names that dish and its size, from its own data.
    assert.match(r[3].text, new RegExp(`${named} serves 1\\b`));
    assert.equal(r[5].act?.kind, "order");
    const billed = r[5].confirmation.lines.map((l: any) => o.orders.getDish(l.dishId).name);
    assert.deepEqual(billed, [named]);
  }
});

test("a: 'how many people does it serve?' about the card on screen, from its own data", async () => {
  const r = await E.chat("cus_demo2", "veg biryani", "how many people does it serve?");
  const d = E.orders.getDish(hero(r[0]).dishes[0].dishId);
  // r37: six cards are on screen, so the answer names the dish it is about (the lead card), then how many it serves.
  assert.ok(r[1].text.includes(d.name.replace(/\s*\([^)]*\)\s*$/, "")), r[1].text);
  assert.match(r[1].text, new RegExp(`serves ${Math.max(1, d.serves)}\\b`, "i"));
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
  // r37: one closest card (the flag is set), said as the closest with its price and how far over the budget it is. A
  // second card, if shown, is inside the budget (in total) and has no paneer, and the line says so.
  assert.ok(x.closest, "closest flag");
  assert.ok(x.options.length >= 1 && x.options.length <= 2, x.text);
  assert.equal(x.closest, x.options[0].optionId);
  assert.match(mainName(M, x.options[0]), /paneer/i);
  assert.ok(x.options[0].bill.grandTotalPaise > 20000);
  assert.match(x.text, /^No paneer biryani under ₹200|no biryanis? fit/i);
  assert.match(x.text, new RegExp(`closest is the ${mainName(M, x.options[0])}`));
  assert.match(x.text, new RegExp(`₹${x.options[0].bill.grandTotalPaise / 100}, ₹${(x.options[0].bill.grandTotalPaise - 20000) / 100} over your budget`));
  if (x.options[1]) {
    const alt = x.options[1];
    assert.ok(alt.bill.grandTotalPaise <= 20000, "the alternative is within budget, in total");
    assert.doesNotMatch(mainName(M, alt), /paneer/i);
    assert.match(x.text, new RegExp(`${mainName(M, alt)}[^.]*without paneer`));
  }
  assert.doesNotMatch(x.text, /all in|before fees/);
  // Prices said aloud are "N rupees".
  assert.doesNotMatch(x.spoken ?? "", /₹/);
});

test("b review (Carmack): the closest over budget is never a plain yes; the question names both, yes asks which one", async () => {
  // r37 (Steve, journeys t2/t4): the closest paneer biryani (over budget) is shown with the best in-budget biryani beside
  // it, so a bare yes asks which one. Picking the closest then goes to the confirm sentence with the over-budget total,
  // and only the yes to that sentence places the order. (No autoConfirm here.)
  const raw = createAgent0(M.orders, { mode: "rules", onTurn: () => {}, now: () => morning });
  let conv: string | undefined;
  const r: any[] = [];
  for (const text of ["I want biryani under 200, and that is supposed to be a veg paneer biryani", "yes", "the first one", "haan"]) {
    const t = await raw.handleTurn({ customerId: "cus_demo2", conversationId: conv, input: { type: "text", text } });
    conv = t.conversationId;
    r.push(t.reply);
  }
  const x = r[0];
  const card = x.options[0];
  const total = card.bill.grandTotalPaise / 100;
  assert.ok(total > 200);
  assert.match(x.text, new RegExp(`₹${total}, ₹${total - 200} over your budget`));
  assert.match(x.text, /\?$/);
  assert.ok(!r[1].confirmation && r[1].act?.kind !== "order" && !r[1].confirm, r[1].text);
  if (x.options[1]) assert.ok(r[1].text.includes(mainName(M, card)) && r[1].text.includes(mainName(M, x.options[1])), r[1].text);
  const c = x.options[1] ? r[2] : r[1];
  const yesAt = x.options[1] ? 3 : 2;
  assert.ok(c.confirm, c.text);
  assert.ok(c.text.includes(`${mainName(M, card)}, ₹${total} in total`), c.text);
  assert.equal(r[yesAt].act?.kind, "order", r[yesAt].text);
  assert.deepEqual(r[yesAt].confirmation.lines.map((l: any) => M.orders.getDish(l.dishId).name), [mainName(M, card)]);
});

test("b review: a chip (the dish name) orders that dish; a question in between never does", async () => {
  const r = await M.chat("cus_demo2", "I want a veg paneer biryani under 200", "Do you have something under 200?", "Paneer Donne Biryani");
  assert.ok(!r[1].confirmation, r[1].text);
  assert.equal(r[2].act?.kind, "order", r[2].text);
  assert.deepEqual(r[2].confirmation.lines.map((l: any) => M.orders.getDish(l.dishId).name), ["Paneer Donne Biryani"]);
});

test("a review: 'mini veg biryani with paneer' says it has no paneer", async () => {
  const r = await M.chat("cus_demo2", "I want a veg paneer biryani under 200", "details of mini veg biryani with paneer");
  // r37: a details answer may come without a card; it is about the mini veg biryani asked, and says it has no paneer.
  assert.match(r[1].text, /\b(?:Mini Veg Biryani(?: Box)?|Veg Biryani Mini)\b/);
  assert.match(r[1].text, /no paneer/i);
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
  // r37 (Steve's ruling): a bare "order it" with two or more cards asks "which one?", so the order names a position.
  for (const said of ["Pay.", "Pay. Pay.", "Pay. Pay. Pay.", "pay pay", "pay now", "ok pay", "haan pay karo", "payment kar do"]) {
    const r = await E.chat("cus_demo2", "veg biryani", "order the first one", said);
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
  // r37: a broad ask shows categories first: kinds of breakfast on the menu, as a question, no fragment opener, no dishes.
  assert.match(r[0].text, /breakfast/i);
  assert.match(r[0].text, /[a-z ]+, [A-Za-z ]+ or [a-z ]+\?/i);
  assert.doesNotMatch(r[0].text, /^[A-Z][a-z]+, nice\./);
  assert.ok(!r[0].options?.length);
  assert.ok(r[0].ask.options.length >= 2);
  // r37: the chips are the ask's options; a separate suggestions list, if sent, says the same.
  if (r[0].suggestions) assert.deepEqual(r[0].suggestions, r[0].ask.options.map((o: any) => o.label));
  assert.doesNotMatch(r[0].text, /closest/i);
});

test("e: a veg customer never hears omelettes", async () => {
  const r = await M.chat("cus_demo", "what should I eat for breakfast?");
  // r37: categories first, no fragment opener; the kinds and the chips never name eggs for a veg customer.
  assert.match(r[0].text, /[a-z ]+, [A-Za-z ]+ or [a-z ]+\?/i);
  assert.ok(!(r[0].suggestions ?? []).some((s: string) => /omelette|egg/i.test(s)), JSON.stringify(r[0].suggestions));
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
  // r37: up to 6 ranked cards, the lead first; the line and the voice name the lead and one other (the same two); all veg.
  const x = r[1];
  assert.ok(x.options.length >= 2 && x.options.length <= 6, x.text);
  assert.ok(!x.closest);
  assert.equal(x.pick, x.options[0].optionId);
  const names = x.options.map((c: any) => mainName(M, c).replace(/\s*\([^)]*\)\s*$/, ""));
  assert.equal(names.filter((n: string) => x.text.includes(n)).length, 2, x.text);
  assert.equal(names.filter((n: string) => x.spoken.includes(n)).length, 2, x.spoken);
  for (const n of names) assert.equal(x.text.includes(n), x.spoken.includes(n), `${n}: the line and the voice name the same two`);
  assert.ok(x.text.includes(names[0]) && x.spoken.includes(names[0]));
  assert.doesNotMatch(x.spoken, /₹/);
  for (const c of x.options) assert.equal(M.orders.getDish(c.dishes[0].dishId).diet, "veg");
  assert.doesNotMatch(x.text, /closest|in total/i);
  // "No, something else": other kinds (no cards), or cards none of which were shown.
  const ids = (y: any) => (y.options ?? []).map((c: any) => c.dishes[0].dishId);
  assert.ok(ids(r[2]).every((id: string) => !ids(r[1]).includes(id)), "something else is never the same cards");
  if (!r[2].options?.length) assert.ok((r[2].ask?.options?.length ?? 0) >= 2, r[2].text);
  for (const c of r[2].options ?? []) assert.equal(M.orders.getDish(c.dishes[0].dishId).diet, "veg");
});

test("f: 'yes' after the three opens the top pick's bill", async () => {
  // r37: two or more cards said aloud, so a bare yes asks which one (never an order); "the first one" orders the lead.
  const r = await M.chat("cus_demo2", "Hi, suggest me good thing for breakfast", "I need some veg options", "yes", "the first one");
  assert.ok(!r[2].confirmation && r[2].act?.kind !== "order", r[2].text);
  assert.match(r[2].text, /^Which one/);
  assert.equal(r[3].act?.kind, "order", r[3].text);
  assert.equal(r[3].act.optionId, r[1].pick);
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
  // r37: a broad ask may show kinds first instead of cards; the no list is said back every turn from turn 4 on, every
  // card shown keeps it (veg, breakfast), and no turn is "say that again".
  for (const i of [3, 4, 5]) {
    assert.match(r[i].text, /no wheat or rice/i, r[i].text);
    assert.doesNotMatch(r[i].text, /didn't catch|say that again|missed that/i, r[i].text);
    assert.ok((r[i].options?.length ?? 0) > 0 || (r[i].ask?.options?.length ?? 0) >= 2, r[i].text);
    for (const c of r[i].options ?? []) {
      const d = dishOf(M, c);
      assert.ok(!madeFromHit(d, ["wheat", "rice"]), `${d.name}: ${d.madeFrom}`);
      assert.equal(d.diet, "veg");
      assert.ok(d.tags.includes("breakfast"), d.name);
    }
  }
  // Turn 6 is specific: cards, fruit or vegetables and high fibre, said so.
  assert.ok(r[5].options?.length, r[5].text);
  for (const c of r[5].options) {
    const d = dishOf(M, c);
    assert.ok(d.tags.includes("high_fibre"), d.name);
    assert.ok(d.madeFrom.some((m: string) => m === "fruit" || m === "vegetable"), `${d.name}: ${d.madeFrom}`);
  }
  assert.match(r[5].text, /high in fibre/);
});

test("p3: the no list is a hard filter on every later path (engine, something else, a dish asked, yes)", async () => {
  const r = await M.chat("cus_demo2", "no rice", "biryani", "something else", "dosa", "ok order it");
  for (const c of allCards(r)) assert.ok(!madeFromHit(dishOf(M, c), ["rice"]), dishOf(M, c).name);
  // The reason nothing (or less) is shown is said: the no list, not a made-up closing time.
  assert.match(r[1].text, /no rice|made with rice/i);
  // r37: with two or more dosas said aloud, "ok order it" asks which one; whatever is confirmed or billed has no rice.
  for (const x of r.slice(1)) {
    for (const l of x.confirmation?.lines ?? []) assert.ok(!madeFromHit(M.orders.getDish(l.dishId), ["rice"]));
    for (const l of x.confirmed31?.lines ?? []) assert.ok(!madeFromHit(M.orders.getDish(l.dishId), ["rice"]));
  }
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
  // r37 (Steve's ruling): the no list is said back in the order the customer said it (an implied "gluten" may follow).
  assert.match(x.text, /no wheat, rice, millet, oats, corn, potato, sabudana, fruit,? (?:or )?vegetables?\b|Nothing/i);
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
  // r37: ranking decides the cards (no one-per-kitchen rule). A specific ask under the no list shows cards; "show 2
  // others" and "2 more" give new ones, and the no list is said each time.
  const r = await M.chat("cus_demo2", "veg", "vada without wheat or rice", "show 2 others", "2 more");
  for (const i of [1, 2, 3]) {
    assert.ok(r[i].options?.length, r[i].text);
    assert.match(r[i].text, /no wheat or rice/i);
    for (const c of r[i].options) noWheatRice(M, c);
  }
  const ids = (x: any) => x.options.map((c: any) => c.dishes[0].dishId);
  assert.ok(ids(r[2]).every((id: string) => !ids(r[1]).includes(id)));
  assert.ok(ids(r[3]).every((id: string) => !ids(r[2]).includes(id) && !ids(r[1]).includes(id)));
  // r37: picks by position among the cards said aloud (the over-budget ask now shows one closest card, so use a list).
  for (const [said, want] of [["second", 1], ["the second one", 1], ["pehla wala", 0]] as const) {
    const p = await E.chat("cus_demo2", "veg biryani", said);
    assert.equal(p[1].act?.kind, "order", `${said}: ${p[1].text}`);
    assert.equal(p[1].act.optionId, p[0].options[want].optionId, said);
  }
});

test("review SF5: a new 'no rice' with a rice dish's bill open: said, a change offered, never 'pay'; yes looks again", async () => {
  const L = at(new Date("2026-12-28T13:00:00+05:30"));
  // r37 (Steve's rulings): a bare "order it" with several cards asks "which one?", so orders name a position; and a new
  // "no rice" with the bill open names the dropped dish and why, and shows rice-free picks in the same reply.
  const r = await L.chat("cus_demo2", "veg biryani", "the first one", "no rice", "the first one");
  assert.equal(r[1].act?.kind, "order");
  const billed = L.orders.getDish(r[1].confirmation.lines[0].dishId).name.replace(/\s*\([^)]*\)\s*$/, "");
  assert.ok(r[2].text.includes(billed) && /rice/i.test(r[2].text), r[2].text);
  assert.ok(!(r[2].suggestions ?? []).some((s: string) => /pay/i.test(s)));
  assert.ok(!r[2].act && !r[2].confirmation, "the dropped bill is never paid or reopened");
  assert.ok(r[2].options?.length, r[2].text);
  for (const c of r[2].options) assert.ok(!madeFromHit(dishOf(L, c), ["rice"]));
  assert.equal(r[3].act?.kind, "order", r[3].text);
  for (const l of r[3].confirmation.lines) assert.ok(!madeFromHit(L.orders.getDish(l.dishId), ["rice"]));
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
  // r37: a broad ask shows kinds first; when cards are shown they are real meals (never sides unless asked), at most 6.
  for (const x of r.slice(1)) {
    assert.match(x.text, /no wheat or rice/i, x.text);
    if (!x.options?.length) {
      assert.ok((x.ask?.options?.length ?? 0) >= 2, x.text);
      continue;
    }
    assert.ok(x.options.length <= 6, x.text);
    for (const c of x.options) {
      const d = dishOf(D, c);
      assert.ok(["main", "combo", "starter"].includes(d.course), `${d.name}: ${d.course}`);
      assert.doesNotMatch(d.name, /^(?:extra|add[- ]?on)\b|chutney|raita|papad|pickle/i);
      noWheatRice(D, c);
    }
    assert.ok(x.options.some((c: any) => ["main", "combo"].includes(dishOf(D, c).course)), x.text);
  }
  // Picking a kind under the no list gives real meals too.
  const k = await D.chat("cus_demo", "something for dinner", "no wheat or rice", "Curries");
  assert.ok(k[2].options?.length, k[2].text);
  for (const c of k[2].options) {
    const d = dishOf(D, c);
    assert.ok(["main", "combo", "starter"].includes(d.course), `${d.name}: ${d.course}`);
    noWheatRice(D, c);
  }
});
