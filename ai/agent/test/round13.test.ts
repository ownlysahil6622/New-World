// Round 13 (decision 0010, research 0004): the conversation keeps its thread. Steve's replay, step by step,
// on the full seed catalogue at 19:30 IST, in rules mode and on the Claude hybrid path (mock client).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent as createAgent0, type AgentSetting } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { mockClaude, rulesLikeHandler } from "../evals/mock-claude.ts";
import { allowedAmounts, moneyMentions } from "../src/guard.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const SIDE = new Set(["bread", "drink", "side", "dessert"]);

function setup(mode: AgentSetting) {
  const orders = createFakeOrdersService({ catalogue: "seed", now: () => NOW });
  const agent = createAgent(orders, { mode, now: () => NOW, onTurn: () => {}, ...(mode === "claude" ? { client: mockClaude(rulesLikeHandler).client } : {}) });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId: "cus_demo", conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    return r.reply;
  };
  const state = () => agent.conversation(conv!)!;
  const main = (c: OptionCard) => {
    const m = c.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((m[0] ?? c.dishes[0])!.dishId)!;
  };
  const screen = () => {
    const byId = new Map(((state().lastCards ?? []) as OptionCard[]).map((c) => [c.optionId, c] as const));
    return state().lastOptionIds.map((id) => byId.get(id)!).filter(Boolean);
  };
  return { orders, agent, say, state, main, screen };
}

const forward = (r: AgentReply) => !!(r.options?.length || r.confirmation || r.actions?.length || r.suggestions?.length);
const quoted = (s: ReturnType<typeof setup>, r: AgentReply) => {
  const allowed = allowedAmounts([...s.state().quotes.values()]);
  for (const p of moneyMentions([r.text, r.close?.line ?? "", ...(r.actions ?? []).map((a) => a.label)].join(" "))) assert.ok(allowed.has(p), `₹${p / 100} not from a quote: ${r.text}`);
};

// Round 37 (Steve): the claude run is cut (the off Claude path); the rules run stays.
for (const mode of ["rules"] as const) {
  test(`0004 replay, every step (${mode})`, async () => {
    const s = setup(mode);
    const { say, main, screen } = s;

    // 1. show me biryani: a list of biryanis.
    const r1 = await say("show me biryani");
    assert.ok(r1.options!.length >= 2);
    for (const o of r1.options!) assert.match(main(o).name, /biryani/i);
    // r37: replies no longer carry a thread chip; the cards themselves are the ask (all biryanis, checked above).
    const page0 = screen();
    const seen = new Set(r1.options!.map((o) => main(o).name));

    // 2. show me 3 more: 3 more biryanis, or the honest "that's every biryani near you: N".
    const r2 = await say("show me 3 more");
    assert.doesNotMatch(r2.text, /I can help you order food/);
    if (r2.options?.length) {
      assert.ok(r2.options.length <= 3);
      for (const o of r2.options) {
        assert.match(main(o).name, /biryani/i);
        assert.ok(!seen.has(main(o).name), "no repeats");
      }
    } else {
      // r37: the honest end is "That's every one of the biryanis that fits", with a way out (no fixed count template).
      assert.match(r2.text, /That's every\b.*biryani/);
      assert.ok(r2.suggestions?.length, "a way out is offered");
    }
    assert.equal(r2.more?.requested, 3);

    // 3. more options: never "Nothing with biryani fits" right after showing biryanis.
    const r3 = await say("more options");
    assert.doesNotMatch(r3.text, /Nothing with biryani fits|I can help you order food/);
    for (const o of r3.options ?? []) assert.match(main(o).name, /biryani/i);

    // 4. anything else?: more of the same, never a brand-new generic list.
    const r4 = await say("anything else?");
    for (const o of r4.options ?? []) assert.match(main(o).name, /biryani/i);
    assert.ok(forward(r4));

    // 5. which one is best for me?: ONE dish from the list on screen, never ordered before the tap.
    // r37: the one pick is a highlight on a card already on screen (no new card, no "Show 2 others" chip).
    const before5 = screen();
    const r5 = await say("which one is best for me?");
    assert.equal(r5.options, undefined, "no new search");
    const pick5 = before5.find((c) => c.optionId === r5.highlight);
    assert.ok(pick5, `a card on screen: ${r5.text}`);
    assert.ok(r5.text.includes(main(pick5).name), r5.text);
    assert.equal(r5.suggestions?.[0], "Order this", "the first chip is the step toward the bill");
    assert.equal(r5.confirmation, undefined, "never ordered before the tap");
    assert.equal(s.state().quotes.get(pick5.quoteId)?.bill.grandTotalPaise, pick5.bill.grandTotalPaise, "the card's ₹ is its quote's");
    quoted(s, r5);

    // 6. which is less spicy?: compares the cards on screen, highlights the mildest.
    const before6 = screen();
    const r6 = await say("which is less spicy?");
    assert.equal(r6.options, undefined);
    const hl = before6.find((c) => c.optionId === r6.highlight);
    assert.ok(hl, "highlight is a card on screen");
    assert.equal(main(hl).spiceLevel, Math.min(...before6.map((c) => main(c).spiceLevel)));
    assert.ok(r6.text.includes(main(hl).name));

    // 7. I'm not sure: a helpful question about the cards on screen, no new cards.
    const r7 = await say("I'm not sure");
    assert.equal(r7.options, undefined);
    assert.match(r7.text, /\?$/);
    assert.ok((r7.suggestions?.length ?? 0) >= 2);

    // 9. is the first one good for two people?: an answer from serves about card 1, with "take 2".
    const first = screen()[0]!;
    const r9 = await say("is the first one good for two people?");
    assert.equal(r9.answer?.kind, "serves");
    assert.equal(r9.answer?.dishId, main(first).id);
    if (main(first).serves < 2) {
      assert.match(r9.text, /serves 1, so for 2 you'd need 2/i);
      assert.ok(r9.actions?.some((a) => a.input?.type === "order_dish" && (a.input as { qty?: number }).qty === 2));
    }
    quoted(s, r9);

    // 8. something lighter: biryani isn't light; never switch silently: either lighter biryanis, or the reply says
    // biryani isn't light before showing other food. (Run last so the steps above are checked either way.)
    // r37: the "Switch to light" chip is gone; the honesty rule stays.
    const r8 = await say("something lighter");
    if (r8.options?.some((o) => !/biryani/i.test(main(o).name))) assert.match(r8.text, /biryani/i, `switched away from biryani silently: ${r8.text}`);
    quoted(s, r8);
    void page0;
  });
}

test("'order this' after a one pick opens the bill on the same quote: the ₹ matches exactly", async () => {
  const s0 = setup("rules");
  const { say } = s0;
  await say("show me biryani");
  // r37: "you pick" hands the choice to Genie: one card named (a highlight on a card on screen, or one card), never
  // the same list again with "Which would you like?".
  const r = await say("you pick");
  const card = r.highlight ? s0.screen().find((c) => c.optionId === r.highlight) : r.options?.length === 1 ? r.options[0] : undefined;
  assert.ok(card, `one card named: ${r.text}`);
  const res = await say("order this");
  assert.equal(res.confirmation?.bill.grandTotalPaise, card.bill.grandTotalPaise);
  // Round 31 (decision 0028): confirmed in one sentence with the same total, then the bill and "how to pay".
  assert.ok((res as any).confirmed31?.text.includes(`₹${(card.bill.grandTotalPaise / 100).toLocaleString("en-IN")} in total`));
  assert.match(res.text, /UPI/);
});

test("'show me 5 more' honours the number, capped at 6; 'ek aur' stays one more plate", async () => {
  const { say } = setup("rules");
  await say("something light");
  const r = await say("show me 5 more");
  assert.ok((r.options?.length ?? 0) <= 5);
  assert.equal(r.more?.requested, 5);
  const r2 = await say("show me 12 more");
  assert.equal(r2.more?.requested, 6); // r37: a page is at most 6 cards, so "N more" is capped at 6
  const e = setup("rules");
  await e.say("dal makhani");
  const r3 = await e.say("ek aur");
  assert.equal(r3.more, undefined);
});

test("unsure: one question with choices, then food", async () => {
  // r37: an unsure start is a broad ask: kinds of food first (like "I'm hungry"), one question, no cards, never
  // "say that again" (Genie heard it fine); the next answer gets cards.
  const { say } = setup("rules");
  const q1 = await say("I'm not sure");
  assert.equal(q1.options, undefined);
  assert.doesNotMatch(q1.text, /say that again|missed that/i, q1.text);
  assert.match(q1.text, /\?/);
  const choices = q1.ask?.options?.length ?? q1.suggestions?.length ?? 0;
  assert.ok(choices >= 2, `choices offered: ${q1.text}`);
  const r = await say("rice");
  assert.ok(r.options?.length, "cards by the second turn");
});

test("the thread survives a save and reload (Sets as tagged JSON, as the browser build stores them)", async () => {
  const s = setup("rules");
  await s.say("show me biryani");
  const blob = JSON.stringify(s.agent.exportConversations(), (_k, v) => (v instanceof Map ? { __map: [...v] } : v instanceof Set ? { __set: [...v] } : v));
  const agent2 = createAgent(s.orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  agent2.importConversations(JSON.parse(blob, (_k, v) => (v && typeof v === "object" && Array.isArray(v.__map) ? new Map(v.__map) : v && typeof v === "object" && Array.isArray(v.__set) ? new Set(v.__set) : v)));
  const r = await agent2.handleTurn({ customerId: "cus_demo", conversationId: s.state().id, input: { type: "text", text: "more" } });
  assert.doesNotMatch(r.reply.text, /I can help you order food/);
  assert.ok(r.reply.more);
});

test("Steve's probe: after 'more', 'which is ...' compares every card in the thread; bare 'cheaper' refines", async () => {
  for (const [q, by] of [["which is cheapest?", "total"], ["which's the mildest", "spice"], ["sabse sasta kaunsa", "total"], ["which is the cheapest one here", "total"], ["which one is the fastest", "eta"]] as const) {
    const orders = createFakeOrdersService({ catalogue: "seed", now: () => NOW });
    const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
    let conv: string | undefined;
    const say = async (text: string) => {
      const r = await agent.handleTurn({ customerId: "cus_demo2", conversationId: conv, input: { type: "text", text } });
      conv = r.conversationId;
      return r.reply;
    };
    const r1 = await say("show me biryani");
    const r2 = await say("show me 3 more");
    const all = [...r1.options!, ...(r2.options ?? [])];
    assert.ok((r2.options?.length ?? 0) > 0, "cus_demo2 has more biryanis");
    const r = await say(q);
    assert.equal(r.options, undefined, `${q}: no new search`);
    const hl = all.find((c) => c.optionId === r.highlight);
    assert.ok(hl, `${q}: highlight is a card in the thread`);
    const main = (c: OptionCard) => orders.getDish(c.dishes[0]!.dishId)!;
    const val = (c: OptionCard) => (by === "total" ? c.bill.grandTotalPaise : by === "eta" ? c.eta.maxMinutes : main(c).spiceLevel);
    assert.equal(val(hl), Math.min(...all.map(val)), `${q}: best across all ${all.length} cards`);
  }
  const orders = createFakeOrdersService({ catalogue: "seed", now: () => NOW });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  const a = await agent.handleTurn({ customerId: "cus_demo2", input: { type: "text", text: "show me biryani" } });
  const r = await agent.handleTurn({ customerId: "cus_demo2", conversationId: a.conversationId, input: { type: "text", text: "cheaper" } });
  assert.equal(r.reply.highlight, undefined, "bare 'cheaper' is a refine, not a compare");
});

// ---------------------------------------------------------------------------
// John's review (round 13): honesty of counts, Start fresh, messy phrasing, closes on a card.
// ---------------------------------------------------------------------------

function talk(customerId: string) {
  const orders = createFakeOrdersService({ catalogue: "seed", now: () => NOW });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const send = async (input: Parameters<typeof agent.handleTurn>[0]["input"]): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input });
    conv = r.conversationId;
    return r.reply;
  };
  const say = (text: string) => send({ type: "text", text });
  const main = (c: OptionCard) => {
    const m = c.dishes.filter((d) => !SIDE.has(orders.getDish(d.dishId)?.course ?? "main"));
    return orders.getDish((m[0] ?? c.dishes[0])!.dishId)!;
  };
  const state = () => agent.conversation(conv!)!;
  return { orders, agent, send, say, main, state };
}

test("honesty: every count said in a thread equals the cards shown ('5 fit' then 'that's every ...: 5 + more')", async () => {
  for (const cus of ["cus_demo", "cus_demo2", "cus_demo3"]) {
    for (const q of ["show me biryani", "spicy biryani", "pizza", "show me dosa", "veg biryani", "biryani for 2", "mild biryani"]) {
      const s = talk(cus);
      const r1 = await s.say(q);
      if (!r1.options?.length) continue;
      // Round 16 (0013 §1): the answer names a pick, not a count; a count it does say must be the cards shown.
      // r37: the count opener is "Only N biryanis fit:".
      const first = /^(?:Only )?(\d+) [\w ]+? fit\b|^Here (?:is|are) (\d+) /.exec(r1.text);
      let shown = r1.options.length;
      if (first) assert.equal(Number(first[1] ?? first[2]), shown, `${cus} ${q}: "${r1.text}" counts its cards`);
      const ids = new Set(r1.options.map((c) => c.optionId));
      // r37: one dish per card; two kitchens' "Masala Dosa" are two dishes, so "no dish twice" is by dish id.
      const keys = new Set(r1.options.map((c) => s.main(c).id));
      const cust = s.orders.getCustomer(cus)!;
      let ended = false;
      // r37: up to 42 biryanis fit for cus_demo2, so page further (3 a page) before expecting the end.
      for (let i = 0; i < 20 && !ended; i++) {
        const r = await s.say("show me 3 more");
        for (const c of r.options ?? []) {
          assert.ok(!ids.has(c.optionId), `${cus} ${q}: no card twice`);
          assert.ok(!keys.has(s.main(c).id), `${cus} ${q}: no dish twice across pages (${s.main(c).name})`);
          ids.add(c.optionId);
          keys.add(s.main(c).id);
          for (const d of c.dishes.map((x) => s.orders.getDish(x.dishId)!)) {
            assert.ok(cust.tasteProfile.diet === "non_veg" || d.diet === "veg" || (cust.tasteProfile.diet === "egg" && d.diet === "egg"), `${cus}: diet held on a more page (${d.name})`);
            for (const a of cust.tasteProfile.allergens) assert.ok(!d.allergens.includes(a), `${cus}: ${a} held on a more page (${d.name})`);
          }
        }
        shown += r.options?.length ?? 0;
        // r37: the honest end is "That's every one of the <dish> that fits" with no count; the count lives in
        // more.totalNearby, which must be the cards shown once the list ends. A reply with no new cards never opens
        // as if it had some ("Have a look at these", "Here are the options").
        if (/That's every/.test(r.text)) {
          assert.equal(r.more?.totalNearby, shown, `${cus} ${q}: the total is the cards shown`);
          assert.ok(!r.options?.length || r.more?.added === r.options.length, `${cus} ${q}: added = cards`);
          if (!r.options?.length) assert.doesNotMatch(r.text, /have a look at these|here are the options|here's what i have/i, `${cus} ${q}: "${r.text}" with no cards`);
          ended = true;
        } else assert.ok(r.options?.length, `${cus} ${q}: more cards or the honest end`);
      }
      assert.ok(ended, `${cus} ${q}: the list ends honestly`);
    }
  }
});

test("Start fresh: the ✕ input clears the thread, the next message starts clean, diet and allergies stay", async () => {
  const s = talk("cus_demo");
  await s.say("show me biryani");
  await s.say("I'm allergic to dairy");
  const f = await s.send({ type: "start_fresh" });
  // r37: the cleared thread is sent as an empty thread ({}), and the reply is the opening mood question.
  assert.ok(!f.thread || Object.keys(f.thread).length === 0, JSON.stringify(f.thread));
  assert.equal(f.options, undefined);
  assert.equal(s.state().thread, undefined);
  assert.deepEqual(s.state().lastOptionIds, []);
  const m = await s.say("show me 3 more");
  assert.equal(m.options, undefined, "nothing to add to after a fresh start");
  assert.doesNotMatch(m.text, /biryani|Still on/i);
  assert.ok(m.suggestions?.length || m.ask?.options?.length, "never a dead end"); // r37: choices may come as ask.options
  const p = await s.say("show me dosa");
  assert.ok(p.options?.length && p.options.every((c) => /dos[ae]\b/i.test(s.main(c).name)), "dosa cards"); // r37: no thread chip
  for (const c of p.options ?? []) for (const d of c.dishes) assert.ok(!s.orders.getDish(d.dishId)!.allergens.includes("dairy"), "an allergy said in chat outlives Start fresh");
  // Typed, too.
  const t = await s.say("start over");
  assert.ok(!t.thread || Object.keys(t.thread).length === 0);
  assert.equal(s.state().thread, undefined);
});

test("messy phrasing: Steve's list never dead-ends and never points off the screen", async () => {
  const s = talk("cus_demo2");
  const r0 = await s.say("show me biryani");
  const onScreen = () => new Set(s.state().lastOptionIds);
  for (const t of ["aur biryani dikhao", "show more", "3 more pls"]) {
    const r = await s.say(t);
    assert.ok(r.more, `${t}: a more page`);
    for (const c of r.options ?? []) assert.match(s.main(c).name, /biryani/i);
  }
  // "the chicken one": several on screen, so ask which (choices are cards on screen), never Chicken 65.
  // r37: an answer about one of the cards on screen is fine too; a dish that is not on screen never is.
  const onScreenDish = (id?: string) => !!id && s.state().lastOptionIds.some((oid) => s.state().lastCards!.some((c) => (c as OptionCard).optionId === oid && (c as OptionCard).dishes.some((d) => d.dishId === id)));
  const ch = await s.say("what about the chicken one");
  if (ch.answer) assert.ok(onScreenDish(ch.answer.dishId), `'the chicken one' answered about a dish off the screen: ${ch.text}`);
  else assert.match(ch.text, /\?$/);
  for (const a of ch.actions ?? []) if (a.input?.type === "order_dish") assert.ok(onScreenDish(a.input.dishId), "an action for a card on screen");
  const q = await s.say("is the chicken one spicy?");
  if (q.answer) assert.ok(onScreenDish(q.answer.dishId), `'is the chicken one spicy?' about a dish off the screen: ${q.text}`);
  const mut = await s.say("is the mutton one spicy?");
  if (mut.answer) assert.ok(onScreenDish(mut.answer.dishId), `'is the mutton one spicy?' about a dish off the screen: ${mut.text}`);
  // r37: "go back to the first one" names the first card on screen and asks to place it (the confirm sentence, which
  // the confirm31 fixture answers yes), so its bill opens; "is that one spicy" stays on that card. Never pays.
  const firstOnScreen = s.state().lastOptionIds[0]!;
  const firstCard = (s.state().lastCards as OptionCard[]).find((c) => c.optionId === firstOnScreen)!;
  const back = await s.say("go back to the first one");
  const backDish = back.close?.dishId ?? back.confirmation?.lines[0]?.dishId;
  assert.ok(backDish && firstCard.dishes.some((d) => d.dishId === backDish), `the first card on screen: ${back.text}`);
  const spicy = await s.say("is that one spicy");
  assert.ok(spicy.answer?.dishId === backDish || spicy.text.includes(s.orders.getDish(backDish!)!.name), "'that one' is the card in focus");
  void r0;
  const none = await s.say("none of these");
  // r37: "none of these" moves on: new cards, the honest end, or the other kinds of food (categories, never a dead end).
  assert.ok(none.options?.length || /That's every/.test(none.text) || (none.ask?.options?.length ?? 0) >= 2, none.text);
  const diff = await s.say("something different");
  // r37: the choices may be chips or the category options of a categories reply.
  assert.ok(diff.suggestions?.length || diff.ask?.options?.length, diff.text);
  // A fresh word after "something different" starts a new thread. r37: no thread field; every card is a pizza.
  const pz = await s.say("actually, pizza");
  assert.ok(pz.options?.length, pz.text);
  for (const c of pz.options!) assert.match(s.main(c).name, /pizza/i);
  // "sasta wala" stays an edit, "pehla wala" stays a pick.
  const e = talk("cus_demo");
  // r37: "dinner for two" is a broad ask (categories first); the category picked, then the edit and the pick.
  await e.say("dinner for two");
  await e.say("thali");
  const sasta = await e.say("sasta wala");
  assert.ok(sasta.options?.length, sasta.text);
  assert.ok((await e.say("pehla wala")).confirmation);
});

test("a close on a card is that card: the same ₹ as the card and the bill", async () => {
  // r37: cards are one dish (no sides). A close on a card opens its bill (via the confirm sentence, answered yes by
  // the confirm31 fixture): the bill is that card's dish at the card's ₹.
  const s = talk("cus_demo2");
  const r = await s.say("paneer butter masala");
  const first = r.options![0]!;
  const c = await s.say("go back to the first one");
  const bill = c.confirmation ? c : await s.say("order it");
  assert.equal(bill.confirmation?.bill.grandTotalPaise, first.bill.grandTotalPaise, "bill ₹ = card ₹");
  assert.deepEqual(bill.confirmation!.lines.map((l) => l.dishId).sort(), first.dishes.map((d) => d.dishId).sort(), "every line of the card");
  // The UI's "Order" on the card sends order_dish with the card's dish and qty: the same bill.
  const s2 = talk("cus_demo2");
  const r2 = await s2.say("paneer butter masala");
  const f2 = r2.options![0]!;
  const b2 = await s2.send({ type: "order_dish", dishId: f2.dishes[0]!.dishId, qty: f2.dishes[0]!.qty });
  assert.equal(b2.confirmation?.bill.grandTotalPaise, f2.bill.grandTotalPaise);
  assert.match(b2.text, /Tap Pay/, "only Pay confirms");
});

test("the anchor says what is shown: hot asked, medium shown -> 'medium'", async () => {
  // r37: no thread chip; the honesty rule is in the words. cus_demo has biryanis, none hot: the reply shows the closest
  // (medium) and says nothing hot fits, never "no biryanis near you" and never calls the cards spicy.
  const s = talk("cus_demo");
  const r = await s.say("spicy biryani");
  assert.doesNotMatch(r.text, /can't find any biryanis/i, `biryanis exist, only the heat is missing: ${r.text}`);
  assert.ok(r.options?.length, r.text);
  const levels = new Set(r.options!.map((c) => s.main(c).spiceLevel));
  assert.ok(Math.max(...levels) < 3, "no hot biryani exists for this customer");
  assert.match(r.text, /(nothing|no|none)\b.*\b(hot|spicy)\b/i, `says no hot one fits: ${r.text}`);
  assert.match(r.text, /medium/i, `names the heat shown: ${r.text}`);
});

test("after a refine, 'more' never shows a dish already shown in the thread; the total stays true", async () => {
  for (const refine of ["cheaper", "less spicy", "milder"]) {
    const s = talk("cus_demo2");
    const r1 = await s.say("show me biryani");
    // r37: one dish per card, so "the same dish" is the same dish id (two kitchens' Egg Biryani are two dishes).
    const before = new Set(r1.options!.map((c) => s.main(c).id));
    const r2 = await s.say(refine);
    const current = new Set((r2.options ?? []).map((c) => s.main(c).id));
    const shownAfter = new Set(current);
    let ended = false;
    for (let i = 0; i < 12 && !ended; i++) {
      const m = await s.say("show me 3 more");
      for (const c of m.options ?? []) {
        const n = s.main(c).id;
        assert.ok(!before.has(n) || current.has(n), `${refine}: ${n} was shown before the refine`);
        assert.ok(!shownAfter.has(n), `${refine}: ${n} twice after the refine`);
        shownAfter.add(n);
      }
      ended = !m.options?.length || /That's every/.test(m.text);
      const all = /That's every .+ near you: (\d+)\./.exec(m.text);
      if (all) assert.ok(Number(all[1]) >= shownAfter.size, `${refine}: "${m.text}" counts at least what was shown since the refine`);
    }
  }
});
