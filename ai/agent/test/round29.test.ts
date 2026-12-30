// Round 29: Sahil's live test (veg paneer burger, 4+, under ₹200, less spicy, for himself). Owner: Liang.
// Lead the customer to the order. Assertions read the card's own seed facts, never exact menu prices, so a
// repriced menu does not break them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { mergeFollowUp, parseRequest, priceAllIn } from "../src/rules.ts";
import { parseAsk } from "../src/ask.ts";
import { offerLine } from "../src/state.ts";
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
const hero = (r: any) => (r.options ?? []).find((o: any) => o.optionId === r.pick) ?? r.options?.[0];
const main = (card: any) => orders.getDish(card.dishes[0].dishId);
const SAHIL = [
  "Hey, I would like to order a burger.",
  "No, I don't want Kanda Bhaji burger. Can you recommend me veg burger with paneer in it?",
  "I want veg paneer burger.",
  "I want 4+ rated and also under 200.",
  "Also, one more condition that I don't want spicy. Less spicy is what I want.",
];
/** Every main on the card meets Sahil's ask: paneer burger, veg, 4+, under ₹X food price, mild, one plate. */
function meetsSahil(card: any, budget: number) {
  const d = main(card);
  assert.match(card.dishes.map((x: any) => x.name).join(" "), /paneer/i);
  assert.match(card.dishes.map((x: any) => x.name).join(" "), /burger/i);
  assert.equal(d.diet, "veg");
  assert.ok((d.rating ?? 0) >= 4, `rated ${d.rating}`);
  assert.ok((d.spiceLevel ?? 0) <= 1, `spice ${d.spiceLevel}`);
  assert.ok(card.bill.itemTotalPaise <= budget * 100, `food ₹${card.bill.itemTotalPaise / 100} over ₹${budget}`);
  assert.ok(card.dishes.every((x: any) => x.qty === 1), "one plate");
}

// --- "for two": the cause ---------------------------------------------------------------------------------

test("'one more condition' adds a limit, never a diner; 'add one more person' still adds one", () => {
  const prev = parseRequest("veg paneer burger under 200", 1);
  const a = mergeFollowUp(prev, parseRequest("Also, one more condition that I don't want spicy.", 1), "Also, one more condition that I don't want spicy.");
  assert.ok(!a?.people || a.people === 1, `people ${a?.people}`);
  const b = mergeFollowUp(prev, parseRequest("ek aur baat, kam teekha", 1), "ek aur baat, kam teekha");
  assert.ok(!b?.people || b.people === 1, `people ${b?.people}`);
  const c = mergeFollowUp(prev, parseRequest("add one more person", 1), "add one more person");
  assert.equal(c?.people, 2);
});

test("Sahil's flow never says 'for two' and never doubles the plate", async () => {
  const replies = await chat("cus_demo", ...SAHIL, "I am just ordering for myself, not for anyone else.");
  for (const r of replies) {
    assert.doesNotMatch(r.text, /for two|\bx2\b|×2/i, r.text);
    for (const o of r.options ?? []) assert.ok(o.dishes.every((d: any) => d.qty === 1), r.text);
  }
});

// --- A: not pushy ------------------------------------------------------------------------------------------


// --- B, C: say back every ask, keep every ask -------------------------------------------------------------

test("B, C: each limit is kept across turns and said back on the card that meets them", async () => {
  const r = await chat("cus_demo", ...SAHIL);
  const last = r.at(-1);
  meetsSahil(hero(last), 200);
  // r37: limits are said back as "All veg, mild, under ₹200 and rated 4 plus" ("200 rupees" spoken); "in total" only at the confirm.
  assert.match(last.text, /paneer/i);
  assert.match(last.text, /veg/);
  assert.match(last.text, /under ₹200\b/);
  assert.match(last.spoken ?? last.text, /under 200 rupees/);
  assert.doesNotMatch(last.text, /in total/);
  assert.match(last.text, /rated 4 plus/);
  assert.match(last.text, /mild|not spicy/);
});

test("C: raising the budget keeps the dish, diet, rating and spice", async () => {
  const r = await chat("cus_demo", ...SAHIL, "Okay, so I'll update my budget from 200 to 300. Can you show me the burger now?");
  meetsSahil(hero(r.at(-1)), 300);
});

test("C: 'less spicy', 'don't want spicy', 'zyada teekha nahi' are spice ceilings, never a heat ask", () => {
  for (const t of ["less spicy is what I want", "I don't want spicy", "kam teekha"]) assert.equal(parseAsk(t, {}).ask.spiceMax, 1, t);
  for (const t of ["zyada teekha nahi", "not too spicy"]) assert.equal(parseAsk(t, {}).ask.spiceMax, 2, t);
  for (const t of ["less spicy", "zyada teekha nahi"]) assert.equal(parseAsk(t, {}).ask.spiceMin, undefined, t);
});

test("G: 4+ is a 4.0 floor", () => {
  assert.equal(parseAsk("I want 4+ rated", {}).ask.minRating, 4);
});

// --- Budget = the food price ------------------------------------------------------------------------------

test("budget: 'under ₹X' is the food price; the reply shows both prices", () => {
  assert.equal(priceAllIn({ itemTotalPaise: 15900, grandTotalPaise: 20900 } as any), "₹159 (₹209 all in)");
  assert.equal(priceAllIn({ itemTotalPaise: 20900, grandTotalPaise: 20900 } as any), "₹209 all in");
});

// --- D: nothing fits -> the closest as a card, and a yes takes it ----------------------------------------

test("D: nothing fits shows the closest as a card with one line, and 'that's fine' orders it", async () => {
  const [, b, c] = await chat("cus_demo", "paneer wrap chahiye", "4.5 plus rating and under 60", "ok thats fine");
  assert.ok(b.options?.length, `no card: ${b.text}`);
  // r37: the closest is one card with the flag, its miss said in one line ("₹137 over your budget"), one question.
  assert.equal(b.options.length, 1, b.text);
  assert.equal(b.closest, b.options[0].optionId);
  assert.match(b.text, /the closest is the .+ at ₹[\d,]+, ₹[\d,]+ over your budget/i, b.text);
  assert.equal(b.text.split("?").length - 1, 1, `one question: ${b.text}`);
  assert.match(b.spoken ?? b.text, /under 60 rupees/);
  assert.doesNotMatch(b.text, /in total/);
  assert.deepEqual(b.suggestions.slice(0, 2), ["Order this", "Something else"]);
  assert.ok(c.confirmation, c.text);
});

test("D: a price said back as a yes orders the card on screen ('the 272 burger is fine')", async () => {
  const r = await chat("cus_demo", ...SAHIL);
  const card = hero(r.at(-1));
  const rupees = Math.round(card.bill.grandTotalPaise / 100);
  const [y] = await (async () => {
    let conv: string | undefined;
    for (const text of SAHIL) conv = (await agent.handleTurn({ customerId: "cus_demo", conversationId: conv, input: { type: "text", text } })).conversationId;
    return [(await agent.handleTurn({ customerId: "cus_demo", conversationId: conv, input: { type: "text", text: `Okay, the ${rupees} burger is fine.` } })).reply];
  })();
  assert.ok(y.confirmation, y.text);
});

// --- E: show me ---------------------------------------------------------------------------------------------

test("E: 'can you show me?' shows the card last offered, never 'outside my kitchen'", async () => {
  for (const ask of ["Can you show me?", "Can you show it to me?", "Can you show me the burger that you're recommending above?", "dikhao"]) {
    const r = await chat("cus_demo", ...SAHIL, ask);
    const before = hero(r.at(-2));
    const after = hero(r.at(-1));
    assert.ok(after, `${ask}: ${r.at(-1).text}`);
    assert.doesNotMatch(r.at(-1).text, /outside my kitchen|only help with food/i);
    assert.equal(main(after).id, main(before).id, ask);
  }
});

// --- F: a question about the card -------------------------------------------------------------------------

test("F: 'does it have paneer? is it 4+ and under 300?' is answered for that card, yes or no each", async () => {
  const r = await chat("cus_demo", ...SAHIL, "Does it have a paneer? Is it 4+ rated and under 300?");
  const t = r.at(-1).text;
  // r37: a question about the lead card answers that card (answer.dishId), each part yes or no, and never picks it.
  assert.equal(r.at(-1).answer?.dishId, main(hero(r.at(-2))).id, t);
  assert.ok(!r.at(-1).confirmation, t);
  assert.match(t, /paneer/);
  assert.match(t, /4\+|4 plus|rated 4\.\d/);
  assert.match(t, /under ₹300|₹[\d,]+/);
});

test("F: when the card fails the question, the reply says no and leads to one that fits", async () => {
  const r = await chat("cus_demo", "aloo tikki burger", "Does it have paneer?");
  const t = r.at(-1).text;
  // r37: the honest answer from the menu's own data ("The menu doesn't say ... paneer"), never a guessed yes.
  assert.match(t, /no paneer|doesn't have paneer|menu doesn't (?:say|list|mention)[^.]*paneer|can't confirm paneer/i);
  assert.doesNotMatch(t, /^Yes/);
  const card = hero(r.at(-1));
  if (card) assert.match(card.dishes.map((d: any) => d.name).join(" "), /paneer/i);
});

// --- for myself -----------------------------------------------------------------------------------------------

test("'I am just ordering for myself' keeps one plate and the same search", async () => {
  const r = await chat("cus_demo", ...SAHIL, "I am just ordering for myself, not for anyone else.");
  const last = r.at(-1);
  meetsSahil(hero(last), 200);
  assert.doesNotMatch(last.text, /Still on|Want help picking/);
});

// --- After the bill opens: "show me" shows it again (Sahil's chat replay) -----------------------------------

/** Like chat(), but passes the open bill back the way the app does after a confirmation. */
async function chatWithBill(customerId: string, ...texts: string[]) {
  let conv: string | undefined;
  let bill: any;
  const out: any[] = [];
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, ...(bill ? { bill } : {}) } });
    conv = r.conversationId;
    const rep = r.reply as any;
    if (rep.confirmation) bill = { open: true, orderId: rep.confirmation.orderId, ...(rep.act?.kind === "order" ? { optionId: rep.act.optionId } : {}), totalPaise: rep.confirmation.bill.grandTotalPaise };
    out.push(rep);
  }
  return out;
}

test("a: with the bill open, 'can you show me?' shows the order being placed again, never 'outside my kitchen'", async () => {
  // Round 37 rewrite: several burgers fit, so there is no single offer for a bare yes; the bill opens on a pick.
  for (const [yes, ask] of [["the first one", "Can you show me?"], ["that one", "Can you show it to me?"], ["order the first one", "show me the bill"], ["pehla wala", "dikhao"]] as const) {
    const r = await chatWithBill("cus_demo", "I want veg paneer burger.", yes, ask);
    const bill = r[1].confirmation;
    assert.ok(bill, `${yes}: ${r[1].text}`);
    const last = r.at(-1);
    assert.doesNotMatch(last.text, /outside my kitchen|only help with food/i, ask);
    assert.match(last.text, /^(?:Here it is|Yeh raha): .+paneer burger/i, last.text); // Part 4 (rule 3): "dikhao" is Hinglish
    assert.ok(last.confirmation, `${ask}: the bill comes back`);
    assert.deepEqual(last.confirmation.lines.map((l: any) => l.dishId), bill.lines.map((l: any) => l.dishId));
    assert.equal(last.suggestions?.[0], "Pay now");
  }
  // A new food with the bill open is a new search, not the bill.
  const p = await chatWithBill("cus_demo", "I want veg paneer burger.", "yes", "show me pizza");
  assert.ok(!p.at(-1).confirmation && p.at(-1).options?.some((o: any) => /pizza/i.test(o.dishes.map((d: any) => d.name).join(" "))), p.at(-1).text);
});

// --- The fee promise is folded into the price ----------------------------------------------------------------


// --- Every pick line with active asks says them back (Steve's repro, cus_demo2) -------------------------------

test("B: a rating plus a budget in one turn is said back on the pick: paneer, veg, under ₹200 in total at ₹Y, rated N", async () => {
  const r = await chat("cus_demo2", "Hey, I would like to order a burger", "Can you recommend me veg burger with paneer in it?", "I want 4+ rated and also under 200", "Also I dont want spicy. Less spicy is what I want");
  for (const t of [r[2], r[3]]) {
    const card = hero(t);
    assert.ok(card, t.text);
    const d = main(card);
    assert.match(card.dishes.map((x: any) => x.name).join(" "), /paneer.*burger|burger.*paneer/i);
    assert.equal(d.diet, "veg");
    assert.ok((d.rating ?? 0) >= 4, `rated ${d.rating}`);
    // Round 31 (decision 0028): "under 200" is the whole bill.
    assert.ok(card.bill.grandTotalPaise <= 20000, `total ₹${card.bill.grandTotalPaise / 100}`);
    // r37: the say-back leads the line ("All veg, under ₹200 and rated 4 plus: ..."), then the lead card by name;
    // "200 rupees" when spoken; "in total" only at the confirm.
    assert.match(t.text, /^All veg, (?:mild, )?under ₹200 and rated 4 plus: /, t.text);
    assert.match(t.spoken ?? "", /under 200 rupees/);
    assert.ok(t.text.includes(`${d.name} from `), t.text);
    assert.doesNotMatch(t.text, /in total/);
    for (const o of t.options) {
      const x = main(o);
      assert.ok(x.diet === "veg" && (x.rating ?? 0) >= 4 && o.bill.grandTotalPaise <= 20000 && /paneer/i.test(x.name), `${x.name}`);
    }
  }
  assert.match(r[3].text, /, mild\b/);
});

// --- Carmack's review: "show me <food>" with the bill open is a new ask; laughter is not a yes ------------------

test("a: with the bill open, 'show me <another food>' is a new ask, never the bill again", async () => {
  // r37: several cards are said aloud, so a bare yes asks "which one?"; the bill opens on a pick by position.
  for (const ask of ["show me a dessert", "show me drinks", "show me gulab jamun", "show me something sweet"]) {
    const r = await chatWithBill("cus_demo", "I want veg paneer burger.", "the first one", ask);
    assert.ok(r[1].confirmation, r[1].text);
    const last = r.at(-1);
    assert.doesNotMatch(last.text, /^(?:Here it is|Still open): /, `${ask}: ${last.text}`);
    assert.doesNotMatch(last.text, /outside my kitchen|only help with food/i, ask);
  }
  // Naming the bill's own dish in full is still the bill; one word of it ("the burger") is a new ask (Carmack's re-review).
  const b = await chatWithBill("cus_demo", "I want veg paneer burger.", "the first one");
  const full = (b[1].confirmation.lines.map((l: any) => orders.getDish(l.dishId)?.name).find(Boolean) as string).replace(/\s*\([^)]*\)/g, "");
  const c = await chatWithBill("cus_demo", "I want veg paneer burger.", "the first one", `show me the ${full}`);
  assert.match(c.at(-1).text, /^Here it is: /);
});

test("'ha ha' and 'hahaha' are laughter, never a yes; 'ha' and 'ha bhai' are", async () => {
  const { isAffirm } = await import("../src/state.ts");
  for (const s of ["ha ha", "hahaha", "Ha ha!", "haha ok", "ha ha ha"]) assert.equal(isAffirm(s), false, s);
  for (const s of ["ha", "ha bhai", "ha thik", "haan"]) assert.equal(isAffirm(s), true, s);
  for (const s of ["ha ha", "hahaha"]) {
    const r = await chat("cus_demo", "I want veg paneer burger.", s);
    assert.ok(!r[1].confirmation && r[1].act?.kind !== "order", `${s}: ${r[1].text}`);
  }
});

// --- Carmack's review: an all-in budget is the whole bill ------------------------------------------------------

test("budget: 'all in', 'total ... including delivery' and (round 31) a plain 'under ₹X' cap the grand total; 'food price' caps the food", async () => {
  for (const [say, cap] of [["veg burger, total under 150 including delivery", 150], ["veg paneer burger under 200 all in", 200], ["veg burger under 180, everything included", 180]] as const) {
    const [a] = await chat("cus_demo2", say);
    assert.ok(a.options?.length, `${say}: ${a.text}`);
    for (const o of a.options) assert.ok(o.bill.grandTotalPaise <= cap * 100, `${say}: a ₹${o.bill.grandTotalPaise / 100} all-in card`);
    // r37: every price is the total payable, said back as "under ₹X" ("X rupees" spoken); "in total" only at the confirm.
    assert.match(a.text, new RegExp(`under ₹${cap}\\b`), a.text);
    assert.match(a.spoken ?? "", new RegExp(`under ${cap} rupees`), a.spoken);
    assert.doesNotMatch(a.text, /in total/);
  }
  // Round 31 (decision 0028): a plain budget is the whole bill too.
  const [p] = await chat("cus_demo2", "veg paneer burger under 200");
  for (const o of p.options) assert.ok(o.bill.grandTotalPaise <= 20000);
  assert.match(p.text, /under ₹200\b/);
  // "food price" sets a food-only budget: every card's food is within it.
  // r37: no "for the food (₹N), ₹M in total" line before the confirm; the total is said there.
  const [f] = await chat("cus_demo2", "veg paneer burger under 200 food price");
  assert.ok(f.options?.length, f.text);
  for (const o of f.options) assert.ok(o.bill.itemTotalPaise <= 20000);
  assert.doesNotMatch(f.text, /in total/);
});

test("budget raise on an offered pick: 'I'm ok with 300' and '300 bhi chalega' raise the cap and show the card with the offer", async () => {
  for (const raise of ["I'm ok with 300", "I am ok with 300", "300 bhi chalega"]) {
    const [, r] = await chat("cus_demo2", "veg paneer burger under 100", raise);
    assert.ok(r.options?.length, `${raise}: ${r.text}`);
    assert.doesNotMatch(r.text, /^Still on/, r.text);
    // Round 37 rewrite: the raised cap is said back ("under ₹300" / "₹300 tak"); a single fit carries the offer,
    // several fits ask which one (a bare yes is never guessed onto a card).
    assert.match(r.text, /under ₹300|₹300 tak/, r.text);
    if (r.options.length === 1) assert.equal(r.offer?.kind, "bill", `${raise}: the offer stands`);
    for (const o of r.options) assert.match(o.dishes[0].name, /paneer/i, `${raise}: still paneer burgers`);
    for (const o of r.options) assert.ok(o.bill.grandTotalPaise <= 30000);
  }
});

test("closest: a reply that offers its closest card carries the code flag, and the graders read the flag, not the words", async () => {
  const [r] = await chat("cus_demo2", "veg burger rated 5 or more");
  assert.equal(r.options?.length, 1, r.text);
  assert.equal(r.closest, r.options[0].optionId);
  // r37: a rating lowered to find the closest is said aloud ("rated a little under that"), and the card is below 5.
  assert.match(r.text, /closest is the .+(?:rated a little under|rated [\d.]+)/i, r.text);
  assert.ok((main(r.options[0]).rating ?? 0) < 5);
  const { closestCard } = await import("../evals/grade.ts");
  assert.equal(closestCard({ ...r, closest: undefined }), false, "the same words without the flag are not a closest offer");
});

// --- Round 29b (Werner's data): a bread's pack size comes from its portion, as the service reads it ------------

test("bread pieces: the portion ('4 pieces') counts before the name, so 'Rotli, Four' is one order for two", async () => {
  const { breadPieces, breadQty } = await import("../src/portion.ts");
  assert.equal(breadPieces({ name: "Rotli, Four", portion: "4 pieces" }), 4);
  assert.equal(breadQty({ name: "Rotli, Four", portion: "4 pieces" }, 2), 1);
  assert.equal(breadQty({ name: "Rotli, Four", portion: "4 pieces" }, 4), 2);
  assert.equal(breadPieces({ name: "Kerala Parotta (2 pcs)" }), 2, "no portion: the name still counts");
  assert.equal(breadPieces({ name: "Butter Naan", portion: "1 piece" }), 1);
  assert.equal(breadPieces({ name: "Tandoori Roti" }), 1);
  // The real menu: every bread with "N pieces" in its portion is N pieces to the planner.
  const four = orders.getDish("dsh_vgf-rotli-four") as { name: string; portion?: string } | undefined;
  assert.ok(four, "Rotli, Four is on the menu");
  assert.equal(four!.portion, "4 pieces");
  assert.equal(breadQty(four!, 2), 1);
});

test("'no not that, something not chinese': the card goes and the rest is the request, so no Chinese card leads", async () => {
  // r37: a broad ask shows categories first, so the exclusion is said back with the categories and holds on the dishes.
  const [, q, r] = await chat("cus_demo2", "food for me and my gf under 600 total", "no not that, something not chinese", "curries");
  assert.match(q.text, /no Chinese/i, q.text);
  assert.doesNotMatch(q.text.replace(/no Chinese/i, ""), /chinese|noodles|manchurian/i, q.text);
  assert.ok(r.options?.length, r.text);
  for (const o of r.options) assert.ok(o.bill.grandTotalPaise <= 60000, `${o.headline}: over ₹600`);
  for (const o of r.options) {
    const cuisines: string[] = orders.getRestaurant(o.restaurant.id)?.restaurant?.cuisines ?? [];
    assert.ok(!cuisines.some((c) => /chinese/i.test(c)), `${o.headline} at ${o.restaurant.name} is ${cuisines.join("/")}`);
  }
});


// --- Carmack's re-review: every all-in phrasing, a raise keeps all in, "total" never steals a head count --------

test("all in: Hinglish and 'inclusive' phrasings cap the whole bill; a bare raise keeps all in; 'food price' switches back", async () => {
  for (const [say, cap] of [["veg burger sab mila ke 120", 120], ["veg burger total 120", 120], ["veg burger 120 mein sab kuch", 120], ["veg burger under 120 all inclusive", 120], ["120 all inclusive burger", 120], ["final price 150 burger", 150]] as const) {
    const [a] = await chat("cus_demo2", say);
    assert.ok(a.options?.length, `${say}: ${a.text}`);
    for (const o of a.options) assert.ok(o.bill.grandTotalPaise <= cap * 100, `${say}: ₹${o.bill.grandTotalPaise / 100} all in`);
    // r37: the cap is said back as "under ₹X" ("₹X tak" in Hinglish); "in total" only at the confirm.
    assert.match(a.text, new RegExp(`under ₹${cap}\\b|₹${cap} tak`), `${say}: ${a.text}`);
  }
  const [, raised] = await chat("cus_demo2", "veg burger under 120 all in", "under 130 now");
  for (const o of raised.options) assert.ok(o.bill.grandTotalPaise <= 13000, `raise: ₹${o.bill.grandTotalPaise / 100} all in`);
  assert.match(raised.text, /under ₹130\b/);
  const [, food] = await chat("cus_demo2", "veg burger under 120 all in", "under 200 food price");
  assert.doesNotMatch(food.text, /in total|all in/);
  for (const o of food.options) assert.ok(o.bill.itemTotalPaise <= 20000);
  for (const t of ["total 2 people", "2 total", "burger for 2 total"]) assert.equal(parseAsk(t).ask.maxTotalPaise, undefined, t);
});

test("with the bill open: 'show me burgers' / 'show me paneer' are new asks; only the bill dish's full name shows the bill; drinks show drinks", async () => {
  // r37 (Steve's ruling): a bare "order it" with two or more cards asks "which one?", so the order names a position.
  const head = ["veg paneer burger under 200", "ok order the first one"];
  for (const t of ["show me burgers", "show me paneer"]) {
    const r = (await chatWithBill("cus_demo2", ...head, t))[2];
    assert.doesNotMatch(r.text, /^(?:Here it is|Still open)/, `${t}: ${r.text}`);
  }
  const bill = (await chatWithBill("cus_demo2", ...head))[1];
  const name = bill.confirmation.lines.map((l: any) => orders.getDish(l.dishId)?.name).find(Boolean) as string;
  const again = (await chatWithBill("cus_demo2", ...head, `show me the ${name.replace(/\s*\([^)]*\)/g, "")}`))[2];
  assert.match(again.text, /^Here it is/, again.text);
  for (const t of ["show me something to drink", "show me drinks"]) {
    const r = (await chatWithBill("cus_demo2", ...head, t))[2];
    assert.ok(r.options?.length, `${t}: ${r.text}`);
    for (const o of r.options) for (const d of o.dishes) assert.equal(orders.getDish(d.dishId)?.course, "drink", `${t}: ${d.name}`);
  }
});
