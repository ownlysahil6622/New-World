// Round 31 (B): Sahil's voice spec, how the assistant talks (docs/design/0031-voice-agent-spec.md, decision 0028).
// Owner: Liang. The live service and seed; assertions read behaviour (sentences, questions, the situation's line,
// filters held), never exact prices. Money words and the confirm sentence are Liang A's and are not asserted here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent as createAgent0, SYSTEM_PROMPT, WRITER_SYSTEM_PROMPT } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Integration (Liang A): the yes gets the confirm sentence first (decision 0028); these tests keep testing the bill.
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { PROMPT_VOICE_RULES } from "../src/prompt-rules.ts";
import { feelSearch, inHurry, isNotNow, isThinking, langOf, partOfSpeech, recipientAdded, rejects, sentencesOf, someoneElse, trim31, upset, vagueStart } from "../src/r31talk.ts";
import { withSetup } from "../evals/overlay.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const evening = new Date("2026-12-28T20:00:00+05:30");
function at(when: Date, unavailable: string[] = []) {
  const base = createOrdersService({ now: () => when.getTime() });
  const orders = unavailable.length ? withSetup(base, () => ({ customerId: "cus_demo2", setup: { unavailable } })) : base;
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
  return { orders: base, chat };
}
const E = at(evening);
const SAFETY = /^Left out anything with [^.]+\.$/;
/** Spec §6 on one reply: one to three sentences (the allergy line is safety, not counted), one question at most. */
function talkOk(r: any) {
  const xs = sentencesOf(r.text);
  assert.ok(xs.filter((x) => !SAFETY.test(x)).length <= 3, `more than 3 sentences: ${r.text}`);
  assert.ok(xs.filter((x) => /\?$/.test(x)).length <= 1, `more than one question: ${r.text}`);
  if (r.spoken) assert.ok(sentencesOf(r.spoken).filter((x) => /\?$/.test(x)).length <= 1, `spoken: ${r.spoken}`);
}
const lastQ = (r: any) => sentencesOf(r.text).filter((x) => /\?$/.test(x)).at(-1);
const made = (orders: any, card: any) => card.dishes.flatMap((d: any) => orders.getDish(d.dishId)?.madeFrom ?? []);

// --- readers (pure) ---------------------------------------------------------------------------------------------

test("readers: thinking, not now, upset, hurry, part heard, someone else, rejections, language", () => {
  for (const t of ["let me think", "hmm", "Hmm, ek minute", "one sec", "give me a minute", "ruko"]) assert.ok(isThinking(t), t);
  for (const t of ["let me think about pizza", "hmm biryani", "yes"]) assert.ok(!isThinking(t), t);
  for (const t of ["maybe later", "I shouldn't", "not now, thanks", "abhi nahi", "rehne do"]) assert.ok(isNotNow(t), t);
  for (const t of ["later tonight biryani", "no", "not this one"]) assert.ok(!isNotNow(t), t);
  assert.equal(upset("last time my food came cold"), "cold");
  assert.equal(upset("my order was very late"), "late");
  assert.equal(upset("I want something cold"), undefined);
  assert.ok(inHurry("I need food in 20 minutes, I have a meeting") && inHurry("jaldi") && !inHurry("biryani"));
  assert.ok(partOfSpeech("I want the... under two hundred four plus"));
  assert.ok(!partOfSpeech("I want the paneer burger under 200"));
  assert.equal(someoneElse("send lunch to my dad"), "dad");
  assert.equal(someoneElse("mere papa ke liye khana bhejo"), "dad");
  assert.equal(someoneElse("dinner for me and my dad"), undefined);
  assert.equal(someoneElse("my dad likes biryani"), undefined);
  assert.deepEqual(recipientAdded("I've added Asha's address and phone."), { name: "Asha" });
  assert.deepEqual(recipientAdded("I've added their address and phone."), {});
  for (const t of ["no", "no not that either", "something else", "I don't like it", "nahi"]) assert.ok(rejects(t), t);
  for (const t of ["no onion", "yes", "under 200"]) assert.ok(!rejects(t), t);
  assert.equal(feelSearch("cheesy"), "cheese burst pizza");
  assert.equal(langOf("kuch accha sa khana hai"), "hi");
  assert.equal(langOf("I want a paneer burger"), "en");
  assert.ok(vagueStart("I'm hungry but I don't know what to eat") && vagueStart("kuch accha sa khana hai"));
  for (const t of ["I'm hungry, what's good for dinner?", "hungry for biryani", "something light"]) assert.ok(!vagueStart(t), t);
});

test("trim31: fillers go first, the allergy line stays and is not counted, one question", () => {
  const t = trim31("Try the X from Y. Rated 4.5 (sample data). These are veg. It's ₹119 (₹176 all in). Left out anything with peanuts. Want it?");
  assert.equal(t, "Try the X from Y. It's ₹119 (₹176 all in). Left out anything with peanuts. Want it?");
  assert.equal(trim31("Want it? Does that sound good?"), "Does that sound good?");
  // A line with news is never cut to make three.
  assert.match(trim31("For 4: 2 medium pizzas. Try the X. It's ₹500 (₹560 all in). Say \"dessert\" when you're ready for one. Want it?"), /dessert/);
});

// --- the mid-chat food rule (round 30 live bug) -----------------------------------------------------------------

test("mid-chat: 'Something which is not made of flour or rice' with a biryani on screen is new picks under the filter", async () => {
  const { out, state } = await E.chat("cus_demo2", "biryani", "Something which is not made of flour or rice");
  const r = out[1];
  assert.ok(r.options?.length, r.text);
  assert.doesNotMatch(r.text, /^The .*Biryani|gluten|lists dairy/i, "never an answer about the dish on screen");
  assert.match(r.text, /no wheat or rice/i);
  for (const c of r.options) for (const m of made(E.orders, c)) assert.ok(!["wheat", "rice"].includes(m), `${c.headline}: ${m}`);
  assert.deepEqual(state.notMadeFrom, ["wheat", "rice"]);
  talkOk(r);
});

test("mid-chat: 'No, I want something which is not having wheat or rice. Can you suggest me?' is never a comparison", async () => {
  const { out } = await E.chat("cus_demo2", "veg biryani", "No, I want something which is not having wheat or rice. Can you suggest me?", "ok order the first one");
  const r = out[1];
  assert.equal(r.compare, undefined);
  assert.doesNotMatch(r.text, /From each kitchen's own list|gluten/i);
  assert.ok(r.options?.length);
  for (const c of r.options) for (const m of made(E.orders, c)) assert.ok(!["wheat", "rice"].includes(m), `${c.headline}: ${m}`);
  const bill = out[2].confirmation;
  assert.ok(bill, out[2].text);
  for (const l of bill.lines) for (const m of E.orders.getDish(l.dishId).madeFrom ?? []) assert.ok(!["wheat", "rice"].includes(m));
});

// --- closing questions ------------------------------------------------------------------------------------------


// --- spec examples ----------------------------------------------------------------------------------------------


test("example 6: vague: two either-or questions at most, then one clear suggestion", async () => {
  // r37: a vague ask shows categories first (one question, no dishes); a mood or a base then shows dishes that fit,
  // led by the best fit; with two or more cards said aloud a bare yes asks which one, and a pick by position orders.
  const { out } = await E.chat("cus_demo2", "I'm hungry but I don't know what to eat", "properly filling", "rice", "yes", "the first one");
  assert.ok(!out[0].options?.length, "no dishes while exploring");
  assert.equal(sentencesOf(out[0].text).filter((x) => /\?$/.test(x)).length, 1, out[0].text);
  talkOk(out[0]);
  assert.ok(out[1].options?.length && out[1].pick, out[1].text);
  assert.ok(out[2].options?.length && out[2].pick, out[2].text);
  const lead = out[2].options.find((o: any) => o.optionId === out[2].pick);
  assert.ok(made(E.orders, lead).includes("rice"), `'rice' leads with a rice dish, not ${lead.headline}`);
  talkOk(out[2]);
  assert.match(out[3].text, /^Which one/, out[3].text);
  assert.ok(!out[3].confirmation);
  assert.ok(out[4].confirmation, out[4].text);
  // A meal named keeps round 30's kinds of food.
  const { out: m } = await E.chat("cus_demo2", "I'm hungry, what's good for dinner?");
  // Round 32: exploring, two or three kinds of food and no dishes.
  // r37: no fragment openers ("Dinner, nice."); the meal is said inside the sentence.
  assert.match(m[0].text, /dinner/i);
  assert.doesNotMatch(m[0].text, /^\w+(?: \w+)?, nice\./);
  assert.ok(!m[0].options?.length, "no dishes while exploring");
});

test("example 7: 'let me think' is 'Take your time.' with no new card; wait for the web; the pick still orders", async () => {
  // r37 (Steve's ruling): a bare "order it" with two or more cards asks "which one?", so the order names a position.
  const { out } = await E.chat("cus_demo2", "paneer burger", "let me think", "ok order the first one");
  assert.equal(out[1].text, "Take your time.");
  assert.equal(out[1].wait, true);
  assert.ok(!out[1].options?.length);
  assert.ok(out[2].confirmation, out[2].text);
});

test("example 8: two rejections: a new question instead of a third guess; the answer searches fresh", async () => {
  const { out, state } = await E.chat("cus_demo2", "biryani", "no", "no, not that either", "crunchy");
  assert.ok(out[1].options?.length, out[1].text);
  // r37: the second "no" gets one fresh question with no cards (old exact wording dropped), never a dead end.
  assert.ok(!out[2].options?.length);
  assert.equal(sentencesOf(out[2].text).filter((x) => /\?$/.test(x)).length, 1, out[2].text);
  assert.doesNotMatch(out[2].text, /say that again|missed that|didn't catch/i, out[2].text);
  assert.ok(out[3].options?.length, out[3].text);
  // r37: no rejected22 list; the second card turned down is never shown again (by dish id).
  const second = out[1].options![0]!.dishes[0]!.dishId;
  assert.ok(!(out[3].options ?? []).some((o: any) => o.dishes.some((d: any) => d.dishId === second)), "the second one turned down stays out");
  void state;
});

test("example 11: allergy and a named dish: what the menu does and doesn't confirm; check with the restaurant; it holds", async () => {
  const { out } = await E.chat("cus_demo2", "I am allergic to peanuts. Is the Vegan Thai Curry ok?", "show me something veg then");
  assert.ok(out[1].options?.length, out[1].text);
  // The safety path's own words: what the menu lists, never "safe", and the spec's ask, unconditionally.
  // r37: wording may vary; the unconditional "check with the restaurant before you order" stays required.
  assert.match(out[0].text, /(?:No peanuts are listed|doesn't list [^.]*peanuts)/i, out[0].text);
  assert.match(out[0].text, /check with the restaurant before you order\./i, out[0].text);
  assert.doesNotMatch(out[0].text, /\bsafe\b/);
  for (const c of out[1].options ?? []) for (const d of c.dishes) assert.ok(!E.orders.getDish(d.dishId).allergens.includes("peanut"));
  // On screen: the safety answer ends with the same ask.
  const { out: b } = await E.chat("cus_demo2", "paneer burger", "I am allergic to peanuts, is it safe?");
  assert.match(b[1].text, /Please check with the restaurant before you order\.$/);
});

test("example 14: for someone else: cut this round (Steve): the saved address only, said honestly; a yes goes on", async () => {
  const { out, state } = await E.chat("cus_demo2", "send lunch to my dad", "yes");
  assert.equal(out[0].needs, undefined);
  assert.match(out[0].text, /^I can only deliver to your saved address for now\./);
  assert.equal(state.deliverTo, undefined);
  assert.ok(!/their address|dad's address/.test(out[1].text), out[1].text);
  // Food said with it: after the yes, that food is searched (to the saved address).
  const { out: f } = await E.chat("cus_demo2", "order a veg thali for my mom", "yes");
  assert.equal(f[0].needs, undefined);
  assert.ok(f[1].options?.length && f[1].options.some((o: any) => /thali/i.test(o.dishes.map((d: any) => d.name).join(" "))), f[1].text);
});

test("example 15: the menu lacks the detail: never a guess", async () => {
  const { out } = await E.chat("cus_demo2", "paneer burger", "how many calories?", "what else is in it?");
  // r37: never a guessed number; the menu's lack is said. With two cards said aloud, "it" may ask which one.
  assert.doesNotMatch(out[1].text, /\d+\s*(?:k?cal|calories)/i, out[1].text);
  assert.match(out[1].text, /(?:doesn't list|can't find|don't have) calories/i, out[1].text);
  assert.match(out[2].text, /^(?:The menu (?:says it's|only says|lists) |Which one)/, out[2].text);
  assert.doesNotMatch(out[2].text, /can't find|Still on|missed that|say that again/i);
});

test("example 16: 'two hundred four plus' is under 200 and 4+, never 204; only the missing part is asked", async () => {
  const { out, state } = await E.chat("cus_demo2", "I want the... under two hundred four plus", "paneer burger");
  // r37: what was caught is kept in the one order state (req.maxPaise, req.minRating); the reply is one short
  // question or cards that keep both limits, never "four" read as a dish word; the next dish keeps both.
  assert.equal(state.r37.req.maxPaise, 20000);
  assert.equal(state.r37.req.minRating, 4);
  assert.doesNotMatch(out[0].text, /\b204\b|four cheese/i, out[0].text);
  for (const o of out[0].options ?? []) assert.ok(o.bill.grandTotalPaise <= 20000, `${o.headline}: over ₹200`);
  assert.ok(out[1].options?.length);
  const hero = out[1].options.find((o: any) => o.optionId === out[1].pick) ?? out[1].options[0];
  assert.match(hero.dishes[0].name, /burger/i);
  for (const o of out[1].options) assert.ok(o.bill.grandTotalPaise <= 20000 && (E.orders.getDish(o.dishes[0].dishId).rating ?? 0) >= 4, o.headline);
});

test("example 17: sold out: the bad news and the closest one in the same turn", async () => {
  const id = E.orders.searchMenu({ customerId: "cus_demo2", text: "mini veg biryani", limit: 10, openNow: false }).find((h: any) => h.dish.name === "Mini Veg Biryani").dish.id;
  const S = at(evening, [id]);
  const { out } = await S.chat("cus_demo2", "I want the mini veg biryani", "yes");
  assert.match(out[0].text, /^Sorry, the Mini Veg Biryani is sold out right now\. The closest is the .+ from .+\. Shall I get that instead\?$/);
  assert.ok(out[0].options?.length && out[0].pick);
  assert.ok(out[1].confirmation, out[1].text);
  assert.notEqual(out[1].confirmation.lines[0].dishId, id);
});

test("example 18: upset: one apology, report or something hot; never a refund promise", async () => {
  const { out } = await E.chat("cus_demo2", "last time my food came cold", "report it");
  // r37: old exact wording dropped; one apology and one either-or question (report, or something hot/warm).
  assert.match(out[0].text, /^I'm sorry\b/);
  assert.match(out[0].text, /report .*, or get you something (?:hot|warm)/i, out[0].text);
  assert.equal(sentencesOf(out[0].text).filter((x) => /\?$/.test(x)).length, 1);
  for (const r of out) assert.doesNotMatch(r.text, /refund/i);
  assert.doesNotMatch(out[1].text, /^I'm sorry/);
  talkOk(out[1]);
});

test("example 19: Hinglish in, Hinglish out, every rule kept", async () => {
  // r37: a vague ask shows categories first (in Hinglish, never "sunai nahi diya"); each later reply stays Hinglish;
  // a bare "haan" with two cards said aloud asks which one, and "pehla wala" picks by position.
  const { out } = await E.chat("cus_demo2", "kuch accha sa khana hai", "veg", "chawal", "haan", "pehla wala");
  assert.doesNotMatch(out[0].text, /sunai nahi|say that again|missed that/i, out[0].text);
  assert.ok(!out[0].options?.length);
  for (const r of out.slice(0, 4)) assert.doesNotMatch(r.text, /\b(?:Which (?:one|would)|I'd start with|Try the|sounds good)\b/, `Hinglish out: ${r.text}`);
  for (const r of [out[1], out[2]]) for (const c of r.options ?? []) for (const d of c.dishes) assert.equal(E.orders.getDish(d.dishId).diet, "veg");
  assert.ok(out[2].options?.length, out[2].text);
  assert.match(out[2].text, /\?$/);
  assert.ok(!out[3].confirmation, "a bare haan with two cards aloud asks which one");
  assert.ok(out[4].confirmation, out[4].text);
});


test("name: the customer's name at most twice a chat", async () => {
  const { out } = await E.chat("cus_demo2", "biryani", "burger", "pizza", "dosa", "thali", "rolls");
  const n = out.reduce((k, r) => k + (r.text.match(/\bRohan\b/g) ?? []).length, 0);
  assert.ok(n <= 2, `${n}`);
});

test("Claude-mode prompt: the spec's rules, compact, in both prompts that write words", () => {
  for (const p of [SYSTEM_PROMPT, WRITER_SYSTEM_PROMPT]) assert.ok(p.includes(PROMPT_VOICE_RULES));
  for (const w of ["Priorities", "Remember", "Steps", "two rejections", "Take your time", "check with the restaurant", "one question", "Before every reply"]) assert.ok(PROMPT_VOICE_RULES.includes(w), w);
  assert.ok(PROMPT_VOICE_RULES.length < 2600, `${PROMPT_VOICE_RULES.length} chars`);
});
