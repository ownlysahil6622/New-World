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

test("closing: never the round 29 fixed offer, never the same closing question twice in a row, and the yes still orders", async () => {
  const { out } = await E.chat("cus_demo2", "paneer burger", "veg", "spicy", "less spicy", "under 200", "yes");
  let prev: string | undefined;
  for (const r of out.slice(0, -1)) {
    assert.doesNotMatch(`${r.text} ${r.spoken ?? ""}`, /or shall I suggest something else/);
    talkOk(r);
    const q = lastQ(r);
    if (q) assert.notEqual(q, prev, `repeated: ${q}`);
    prev = q;
  }
  assert.ok(out.at(-1).confirmation, out.at(-1).text);
});

// --- spec examples ----------------------------------------------------------------------------------------------

test("example 4: in a hurry: 'Quick one, then. Veg or non-veg?', then a pick inside the time limit", async () => {
  const { out } = await E.chat("cus_demo2", "I have a meeting, need something quick", "veg");
  assert.equal(out[0].text, "Quick one, then. Veg or non-veg?");
  assert.ok(out[1].options?.length, out[1].text);
  talkOk(out[1]);
});

test("example 6: vague: two either-or questions at most, then one clear suggestion", async () => {
  const { out } = await E.chat("cus_demo2", "I'm hungry but I don't know what to eat", "properly filling", "rice", "yes");
  assert.match(out[0].text, /^(?:Something light, or a proper meal|Light, or something filling|A light bite, or a full meal)\?$/);
  assert.equal(out[1].text, "Filling it is. Rice, or something with bread?");
  assert.ok(out[2].options?.length && out[2].pick, out[2].text);
  talkOk(out[2]);
  assert.ok(out[3].confirmation, out[3].text);
  // A meal named keeps round 30's kinds of food.
  const { out: m } = await E.chat("cus_demo2", "I'm hungry, what's good for dinner?");
  // Round 32: exploring, two or three kinds of food and no dishes.
  assert.match(m[0].text, /^(?:Dinner, nice\. |For dinner, maybe |Dinner it is\. )/);
  assert.ok(!m[0].options?.length, "no dishes while exploring");
});

test("example 7: 'let me think' is 'Take your time.' with no new card; wait for the web; the pick still orders", async () => {
  const { out } = await E.chat("cus_demo2", "paneer burger", "let me think", "ok order it");
  assert.equal(out[1].text, "Take your time.");
  assert.equal(out[1].wait, true);
  assert.ok(!out[1].options?.length);
  assert.ok(out[2].confirmation, out[2].text);
});

test("example 8: two rejections: a new question instead of a third guess; the answer searches fresh", async () => {
  const { out, state } = await E.chat("cus_demo2", "biryani", "no", "no, not that either", "crunchy");
  assert.ok(out[1].options?.length);
  assert.equal(out[2].text, "Fair enough. What do you feel like: hot, cold, crunchy or cheesy?");
  assert.ok(!out[2].options?.length);
  assert.ok(out[3].options?.length, out[3].text);
  assert.ok(state.rejected22?.length >= 1, "the second one turned down stays out");
});

test("example 11: allergy and a named dish: what the menu does and doesn't confirm; check with the restaurant; it holds", async () => {
  const { out } = await E.chat("cus_demo2", "I am allergic to peanuts. Is the Vegan Thai Curry ok?", "show me something veg then");
  assert.ok(out[1].options?.length, out[1].text);
  // The safety path's own words (it leads with "No", never "safe"), ending with the spec's ask.
  assert.match(out[0].text, /^No peanuts are listed for it, but the kitchen can't promise there's no trace\. Please check with the restaurant before you order\.$/);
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
  assert.match(out[1].text, /^The menu doesn't list calories for the .+, so I'd only be guessing\.$/);
  assert.match(out[2].text, /^The menu (?:says it's|only says) /);
  assert.doesNotMatch(out[2].text, /can't find|Still on/i);
});

test("example 16: 'two hundred four plus' is under 200 and 4+, never 204; only the missing part is asked", async () => {
  const { out, state } = await E.chat("cus_demo2", "I want the... under two hundred four plus", "paneer burger");
  // Round 32: what was caught, then one simple question (the confused wordings, in turn).
  assert.match(out[0].text, /^(?:I got under 200, rated 4 or more\. Which dish did you want|Under 200, rated 4 or more, got it\. Which dish was that|I caught under 200, rated 4 or more\. What dish should I look for)\?$/);
  assert.equal(state.s24.ask.maxTotalPaise, 20000);
  assert.equal(state.s24.ask.minRating, 4);
  assert.ok(out[1].options?.length);
  const hero = out[1].options.find((o: any) => o.optionId === out[1].pick) ?? out[1].options[0];
  assert.match(hero.dishes[0].name, /burger/i);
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
  assert.equal(out[0].text, "I'm sorry, that's a rotten way to have dinner. Shall we report that first, or get you something hot now?");
  for (const r of out) assert.doesNotMatch(r.text, /refund/i);
  assert.doesNotMatch(out[1].text, /^I'm sorry/);
  talkOk(out[1]);
});

test("example 19: Hinglish in, Hinglish out, every rule kept", async () => {
  const { out } = await E.chat("cus_demo2", "kuch accha sa khana hai", "veg", "chawal", "haan");
  assert.equal(out[0].text, "Bilkul. Veg ya non-veg?");
  assert.equal(out[1].text, "Chawal, ya roti ke saath kuch?");
  assert.match(out[2].text, /(?:Kaisa laga|Mangwa doon|Chalega|Aur bataun)\?$/);
  for (const c of out[2].options) for (const d of c.dishes) assert.equal(E.orders.getDish(d.dishId).diet, "veg");
  assert.ok(out[3].confirmation, out[3].text);
});

test("example 20: not ordering: let them go warmly, no last offer", async () => {
  const { out } = await E.chat("cus_demo2", "paneer burger", "maybe later");
  assert.match(out[1].text, /^No problem at all\./);
  assert.doesNotMatch(out[1].text, /\?/);
  assert.ok(!out[1].options?.length && !out[1].confirmation);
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
