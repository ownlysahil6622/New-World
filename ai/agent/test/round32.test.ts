// Round 32 (Sahil's brief, decision 0029): stages, shown-dishes memory, the three live bugs, the over-budget warning
// once per dish, the confused question, and wordings in turn in the customer's language. Owner: Steve.
// The live service and seed; assertions read behaviour, never exact prices.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { bareSpice, describeAsk, spiceQuestion, whatElse } from "../src/r32.ts";
import { vagueStart } from "../src/r31talk.ts";
import { fill, word, wordings } from "../src/r32words.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const lunch = new Date("2026-12-28T13:00:00+05:30");
function at(when: Date) {
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders as never, { mode: "rules", onTurn: () => {}, now: () => when });
  async function chat(customerId: string, ...texts: string[]) {
    let conv: string | undefined;
    const out: any[] = [];
    for (const text of texts) {
      const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
      conv = r.conversationId;
      out.push(r.reply);
    }
    return { out, state: agent.conversation(conv!) as any };
  }
  return { orders, chat };
}
const L = at(lunch);
const qs = (t: string) => (t.match(/\?/g) ?? []).length;
const dishNames = (r: any) => (r.options ?? []).map((c: any) => c.dishes.map((d: any) => d.name).join("+"));
const dishIds = (r: any) => (r.options ?? []).map((c: any) => c.dishes.map((d: any) => d.dishId).join("+"));
const kindsOf = (r: any) => (r.ask?.options ?? []).map((o: any) => o.label as string);

// --- reading the words -------------------------------------------------------------------------------------------

test("reading: spice questions, describe asks, what-else asks, the vague Hinglish ask", () => {
  for (const q of ["Teekha hai kya?", "is it spicy?", "how spicy is it?", "kitna teekha hai?", "teekha toh nahi hai na?", "is it too spicy?"]) assert.ok(spiceQuestion(q) && bareSpice(q), q);
  for (const q of ["make it spicy", "something spicy", "I want it less spicy", "spicy biryani", "kam teekha chahiye"]) assert.ok(!spiceQuestion(q), q);
  assert.ok(!bareSpice("is the first one spicy?"), "a position goes to the answer path");
  assert.ok(!bareSpice("is dal makhani spicy?"), "a dish named goes to the answer path");
  assert.deepEqual(describeAsk("tell me about it"), { it: true });
  assert.deepEqual(describeAsk("Tell me about the paneer biryani"), { name: "paneer biryani" });
  assert.deepEqual(describeAsk("iske baare mein batao"), { it: true });
  assert.equal(describeAsk("tell me about the price"), undefined);
  for (const q of ["What else can I try?", "what else is there", "show me other options", "aur kya hai"]) assert.ok(whatElse(q), q);
  for (const q of ["what else is in it?", "something else", "no"]) assert.ok(!whatElse(q), q);
  assert.ok(vagueStart("Bhai, kuch accha sa khana hai, zyada mehenga nahi"), "live bug 3: still a vague ask");
  assert.ok(vagueStart("I'm hungry, nothing too expensive"));
});

test("wordings: in turn, never the same twice in a row, in the customer's language, brackets always filled", () => {
  const st = {};
  const seen: string[] = [];
  for (let i = 0; i < 7; i++) seen.push(word(st, "think", false));
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
  assert.ok(new Set(seen).size >= 3, "several wordings used");
  assert.ok(wordings("think").includes(word({}, "think", true)) && /sochiye|jaldi|aaram/i.test(word({}, "think", true)));
  // A wording needing a fact the menu lacks (no rating) is never said with a bracket left in.
  const s2 = {};
  for (let i = 0; i < 6; i++) assert.doesNotMatch(word(s2, "suggest", false, { dish: "Dal Khichdi", theDish: "the Dal Khichdi", total: "₹150", place: "Annapoorna" }), /\{|\}/);
  assert.equal(fill("{Dish} try kijiye. Total {total}.", { dish: "paneer biryani", total: "₹207" }), "Paneer biryani try kijiye. Total ₹207.");
});

// --- Sahil's seven checks ------------------------------------------------------------------------------------------

test("1. 'I want something for lunch' gets kinds of food, no dishes (three lunch kinds, most ordered first)", async () => {
  const { out } = await L.chat("cus_demo2", "I want something for lunch");
  assert.ok(!out[0].options?.length, "no dishes");
  // Round 36 (Sahil, fix 4): the kinds come from the menu data (most ordered near the customer), not a fixed three.
  // r37: a broad ask shows categories first: three kinds spoken as one question, the full set as ask options (chips).
  assert.match(out[0].text, /(?:a |an )?[a-z ]+, (?:a |an )?[a-z ]+ or (?:a |an )?[a-z ]+\?/i);
  const kinds = kindsOf(out[0]);
  assert.ok(kinds.length >= 3, "the kinds are on screen");
  for (const k of kinds.slice(0, 3)) assert.match(out[0].text, new RegExp(k, "i"), `the spoken three are the first three kinds: ${k}`);
  assert.equal(qs(out[0].text), 1);
});

test("2. 'What else can I try?' gets new options: other kinds while exploring, unseen dishes after a pick, then 'none left'", async () => {
  // r37: kinds are ask options now (not suggestions); the end of the kinds is said plainly ("every kind of food").
  const w = "What else can I try?";
  const { out } = await L.chat("cus_demo2", "I want something for lunch", w, w, w, w, w, w, w);
  const kinds = out.slice(0, 2).map(kindsOf);
  assert.ok(kinds[0].length && kinds[1].length, "kinds both times");
  assert.ok(!out[1].options?.length && !kinds[0].some((k: string) => kinds[1].includes(k)), "other kinds, not the same ones");
  assert.ok(out.some((r: any) => /every kind of food/i.test(r.text)), "the honest end: none left");
  const b = await L.chat("cus_demo2", "I want a paneer biryani", "What else can I try?", "What else can I try?");
  // r37: one dish per card; the same dish name from another kitchen is a different card, so "not shown again" is by dish id.
  const seen = new Set<string>(dishIds(b.out[0]));
  for (const r of [b.out[1], b.out[2]]) {
    assert.ok(r.options?.length, r.text);
    for (const n of dishIds(r)) { assert.ok(!seen.has(n), `not shown again: ${n}`); seen.add(n); }
  }
  assert.notDeepEqual(dishNames(b.out[1]), dishNames(b.out[2]));
  assert.ok(!b.out[1].act && !b.out[1].confirmation, "never an order");
  // Before any ask, it explores for the time of day (never "outside my kitchen").
  const c = await L.chat("cus_demo2", "What else can I try?");
  assert.doesNotMatch(c.out[0].text, /outside my kitchen|only help with food/i);
  assert.ok(!c.out[0].options?.length && kindsOf(c.out[0]).length >= 2); // r37: kinds are ask options
});

test("3. 'Tell me about the paneer biryani' describes it (what it is, heat, serves), never an order", async () => {
  const { out } = await L.chat("cus_demo2", "Tell me about the paneer biryani", "tell me about it");
  for (const r of out) {
    assert.match(r.text, /paneer/i);
    // Part 4 (José's recipe): one deciding fact (a portion, the heat of a main, or a rating), never all three.
    assert.match(r.text, /spicy|mild|serves|pieces|rated/i);
    assert.ok(!r.act && !r.confirmation && !r.confirm, "no order");
    assert.equal(qs(r.text), 1);
  }
});

test("4. 'Teekha hai kya?' answers about the dish on screen (live bug 1), in Hinglish", async () => {
  const { out } = await L.chat("cus_demo2", "I want a paneer biryani", "Teekha hai kya?", "is it spicy?");
  const pick = out[0].pick;
  assert.match(out[1].text, /teekha/i);
  assert.doesNotMatch(out[1].text, /^Hot, then|My pick/i);
  assert.ok(!out[1].options?.length, "no new search");
  assert.equal(out[1].highlight, pick, "the same dish");
  assert.match(out[2].text, /Paneer Biryani is|It's .*spicy|mild/i);
});

test("5. 'Let me think' with a bill open waits and orders nothing (live bug 2)", async () => {
  // r37: with two or more cards said aloud a bare yes gets "which one?", so the pick is by position.
  const { out } = await L.chat("cus_demo2", "veg biryani", "the first one", "yes", "hmm let me think");
  assert.ok(out[2].confirmation, "the bill is open");
  const t = out[3];
  assert.ok(/^(?:Take your time|No rush|Sure, take a moment)\.$/.test(t.text), t.text);
  assert.equal(t.wait, true);
  assert.ok(!t.act && !t.confirmation, "nothing ordered or paid");
  assert.doesNotMatch(t.text, /pay/i);
  assert.deepEqual(t.suggestions ?? [], []);
});

test("6. 'Paneer biryani under 200' keeps the budget; the warning is said once; the confirm has the full total", async () => {
  const { out } = await L.chat("cus_demo2", "Paneer biryani under 200", "Paneer Biryani");
  assert.match(out[0].text, /₹\d+ over your (?:₹200|budget)/); // r37: the warning names the gap; the budget was said earlier in the line
  assert.match(out[0].spoken ?? out[0].text, /\d+ rupees over your/, "r37: spoken as rupees");
  for (const c of out[0].options ?? []) if (!/Paneer Biryani/.test(c.dishes[0].name) || c.bill.grandTotalPaise <= 20000) assert.ok(c.bill.grandTotalPaise <= 20000 || c.optionId === out[0].closest);
  assert.ok(out[1].confirm, out[1].text);
  assert.match(out[1].text, /₹\d+ in total|for ₹\d+/);
  assert.match(out[1].text, /Koramangala/);
  assert.doesNotMatch(out[1].text, /over your/, "said once, at the suggestion");
});

test("7. something unclear gets one simple question, never a guess", async () => {
  for (const said of ["I want the... um... the thing", "I want the... under two hundred four plus"]) {
    const { out } = await L.chat("cus_demo2", said);
    assert.ok(!out[0].options?.length, `${said}: no guess`);
    assert.equal(qs(out[0].text), 1, out[0].text);
  }
});

test("live bug 3: the vague Hinglish ask gets a question first, then the cheaper picks", async () => {
  const { out } = await L.chat("cus_demo2", "Bhai, kuch accha sa khana hai, zyada mehenga nahi", "veg", "chawal");
  assert.ok(!out[0].options?.length, "a question, not a dish");
  assert.match(out[0].text, /\?$/);
  assert.match(out[0].text, /ya|kuch|veg/i);
  assert.ok(out[2].options?.length, out[2].text);
});

test("confirm wordings: in turn and in Hinglish for a Hinglish chat, always the total and the address", async () => {
  // r37: a bare yes with two or more cards said aloud gets "which one?", so the picks are by position.
  const a = await L.chat("cus_demo2", "veg biryani", "the first one", "change it", "veg biryani", "the second one");
  const confirms = a.out.filter((r: any) => r.confirm).map((r: any) => r.text);
  assert.ok(confirms.length >= 1);
  for (const t of confirms) assert.match(t, /₹\d+.*Koramangala/);
  const h = await L.chat("cus_demo2", "mujhe paneer biryani chahiye", "pehla wala"); // r37: pick by position, not a bare haan
  const c = h.out.find((r: any) => r.confirm);
  assert.ok(c, h.out.map((r: any) => r.text).join(" | "));
  assert.match(c.text, /total ₹\d+|₹\d+ total/);
  assert.match(c.text, /Koramangala/);
  assert.match(c.text, /Order kar doon|Place kar doon|order kar doon|Order place kar doon|Order karein/); // Part 4: a clear yes
});
