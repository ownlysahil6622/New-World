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
    assert.equal(r1.thread?.dishWord, "biryani");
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
      assert.match(r2.text, /^That's every biryani near you: \d+\./);
      assert.ok(r2.suggestions?.some((c) => /nearby|longer wait|up to/i.test(c)), "a widening is offered");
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

    // 5. which one is best for me?: ONE dish from the list on screen (round 16, decision 0013 §2: a one-pick
    // answer, chips Why this? / Show 2 others, the Order button is on the card, never ordered before the tap).
    const before5 = screen();
    const r5 = await say("which one is best for me?");
    assert.equal(r5.onePick, true, r5.text);
    assert.equal(r5.options?.length, 1, "one card");
    assert.ok(before5.some((c) => c.optionId === r5.options![0]!.optionId), "a card on screen, not a new search");
    // Round 24 (0019 #7): the first chip is the step toward the bill.
    assert.deepEqual(r5.suggestions, ["Order this", "Something else", "Why this?", "Show 2 others"]);
    assert.equal(r5.confirmation, undefined, "never ordered before the tap");
    assert.equal(s.state().quotes.get(r5.options![0]!.quoteId)?.bill.grandTotalPaise, r5.options![0]!.bill.grandTotalPaise, "the card's ₹ is its quote's");
    quoted(s, r5);
    const back = await say("show 2 others");
    assert.ok((back.options?.length ?? 0) >= 1 && (back.options?.length ?? 0) <= 3, back.text);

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

    // 8. something lighter: biryani isn't light; say so, offer the switch, never switch silently.
    const r8 = await say("something lighter");
    for (const o of r8.options ?? []) assert.match(main(o).name, /biryani/i);
    if (!r8.options?.length) {
      assert.match(r8.text, /isn't really light/);
      assert.ok(r8.suggestions?.includes("Switch to light"));
    }
    quoted(s, r8);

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
    void page0;
  });
}

test("'order this' after a one pick opens the bill on the same quote: the ₹ matches exactly", async () => {
  const { say } = setup("rules");
  await say("show me biryani");
  const r = await say("you pick");
  assert.equal(r.onePick, true, r.text);
  const card = r.options![0]!;
  const res = await say("order this");
  assert.equal(res.confirmation?.bill.grandTotalPaise, card.bill.grandTotalPaise);
  // Round 31 (decision 0028): confirmed in one sentence with the same total, then the bill and "how to pay".
  assert.ok((res as any).confirmed31?.text.includes(`₹${(card.bill.grandTotalPaise / 100).toLocaleString("en-IN")} in total`));
  assert.match(res.text, /UPI/);
});

test("'show me 5 more' honours the number, capped at 7; 'ek aur' stays one more plate", async () => {
  const { say } = setup("rules");
  await say("something light");
  const r = await say("show me 5 more");
  assert.ok((r.options?.length ?? 0) <= 5);
  assert.equal(r.more?.requested, 5);
  const r2 = await say("show me 12 more");
  assert.equal(r2.more?.requested, 7);
  const e = setup("rules");
  await e.say("dal makhani");
  const r3 = await e.say("ek aur");
  assert.equal(r3.more, undefined);
});

test("unsure: at most two questions, then food", async () => {
  const { say } = setup("rules");
  const q1 = await say("I'm not sure");
  assert.equal(q1.options, undefined);
  assert.deepEqual(q1.suggestions, ["Rich", "Light", "Surprise me"]);
  const q2 = await say("rich");
  assert.equal(q2.options, undefined);
  const r = await say("rice");
  assert.ok(r.options?.length, "cards by the third turn");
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
      const first = /^(?:(\d+) fit\b|Here (?:is|are) (\d+) )/.exec(r1.text);
      let shown = r1.options.length;
      if (first) assert.equal(Number(first[1] ?? first[2]), shown, `${cus} ${q}: "${r1.text}" counts its cards`);
      const ids = new Set(r1.options.map((c) => c.optionId));
      const keys = new Set(r1.options.map((c) => s.main(c).name));
      const cust = s.orders.getCustomer(cus)!;
      let ended = false;
      for (let i = 0; i < 12 && !ended; i++) {
        const r = await s.say("show me 3 more");
        for (const c of r.options ?? []) {
          assert.ok(!ids.has(c.optionId), `${cus} ${q}: no card twice`);
          assert.ok(!keys.has(s.main(c).name), `${cus} ${q}: no dish twice across pages (${s.main(c).name})`);
          ids.add(c.optionId);
          keys.add(s.main(c).name);
          for (const d of c.dishes.map((x) => s.orders.getDish(x.dishId)!)) {
            assert.ok(cust.tasteProfile.diet === "non_veg" || d.diet === "veg" || (cust.tasteProfile.diet === "egg" && d.diet === "egg"), `${cus}: diet held on a more page (${d.name})`);
            for (const a of cust.tasteProfile.allergens) assert.ok(!d.allergens.includes(a), `${cus}: ${a} held on a more page (${d.name})`);
          }
        }
        shown += r.options?.length ?? 0;
        assert.equal(r.more?.totalNearby, shown, `${cus} ${q}: the total is the cards shown`);
        const all = /That's every .+ near you: (\d+)\./.exec(r.text);
        if (all) {
          assert.equal(Number(all[1]), shown, `${cus} ${q}: "${r.text}" after ${shown} shown`);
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
  assert.equal(f.thread, null);
  assert.equal(f.options, undefined);
  assert.equal(s.state().thread, undefined);
  assert.deepEqual(s.state().lastOptionIds, []);
  const m = await s.say("show me 3 more");
  assert.equal(m.options, undefined, "nothing to add to after a fresh start");
  assert.doesNotMatch(m.text, /biryani|Still on/i);
  assert.ok(m.suggestions?.length, "never a dead end");
  const p = await s.say("show me dosa");
  assert.equal(p.thread?.dishWord, "dosa");
  for (const c of p.options ?? []) for (const d of c.dishes) assert.ok(!s.orders.getDish(d.dishId)!.allergens.includes("dairy"), "an allergy said in chat outlives Start fresh");
  // Typed, too.
  const t = await s.say("start over");
  assert.equal(t.thread, null);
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
  const ch = await s.say("what about the chicken one");
  assert.match(ch.text, /\?$/);
  for (const a of ch.actions ?? []) assert.ok(a.input?.type === "text" && a.input.focus?.optionId && onScreen().has(a.input.focus.optionId));
  const q = await s.say("is the chicken one spicy?");
  assert.ok(!q.answer, "ambiguous: asks first");
  const mut = await s.say("is the mutton one spicy?");
  if (mut.answer) assert.ok([...onScreen()].some((id) => s.state().lastCards!.some((c) => (c as OptionCard).optionId === id && (c as OptionCard).dishes.some((d) => d.dishId === mut.answer!.dishId))), "the answer is about a card on screen");
  const back = await s.say("go back to the first one");
  assert.ok(back.close, "a close on the first card");
  assert.equal(back.highlight, r0.options![0]!.optionId);
  const spicy = await s.say("is that one spicy");
  assert.equal(spicy.answer?.dishId, back.close!.dishId, "'that one' is the card in focus");
  // Round 24 (0019 #1): "ok that" is a yes to the card in focus: its bill opens (never pays).
  const ok = await s.say("ok that");
  assert.ok(ok.confirmation?.lines.some((l) => l.dishId === back.close!.dishId), "the bill is for the card in focus");
  const none = await s.say("none of these");
  assert.ok(none.options?.length || /That's every/.test(none.text));
  const diff = await s.say("something different");
  assert.ok(diff.suggestions?.length);
  // A fresh word after "something different" starts a new thread.
  const pz = await s.say("actually, pizza");
  assert.equal(pz.thread?.dishWord, "pizza");
  // "sasta wala" stays an edit, "pehla wala" stays a pick.
  const e = talk("cus_demo");
  await e.say("dinner for two");
  assert.ok((await e.say("sasta wala")).options?.length);
  assert.ok((await e.say("pehla wala")).confirmation);
});

test("a close on a card is that card: sides included, the same ₹ as the card and the bill", async () => {
  const s = talk("cus_demo2");
  const r = await s.say("paneer butter masala for two");
  const first = r.options![0]!;
  const c = await s.say("go back to the first one");
  assert.equal(c.close?.totalPaise, first.bill.grandTotalPaise, "close ₹ = card ₹");
  const bill = await s.say("order it");
  assert.equal(bill.confirmation?.bill.grandTotalPaise, c.close!.totalPaise, "bill ₹ = close ₹");
  assert.deepEqual(bill.confirmation!.lines.map((l) => l.dishId).sort(), first.dishes.map((d) => d.dishId).sort(), "every line of the card");
  // The UI's "Order" on the close sends order_dish with the close's dish and qty: the same bill.
  const s2 = talk("cus_demo2");
  await s2.say("paneer butter masala for two");
  const c2 = await s2.say("go back to the first one");
  const b2 = await s2.send({ type: "order_dish", dishId: c2.close!.dishId, qty: c2.close!.qty });
  assert.equal(b2.confirmation?.bill.grandTotalPaise, c2.close!.totalPaise);
  assert.match(b2.text, /Tap Pay/, "only Pay confirms");
});

test("the anchor says what is shown: hot asked, medium shown -> 'medium'", async () => {
  const s = talk("cus_demo");
  const r = await s.say("spicy biryani");
  assert.ok(r.options?.length);
  assert.match(r.text, /nothing hot fits/);
  const spice = r.thread?.facets.find((f) => f.key === "spice")?.label;
  const levels = new Set(r.options!.map((c) => s.main(c).spiceLevel));
  assert.equal(spice, "medium", `anchor "${spice}" for cards at spice ${[...levels]}`);
  const m = await s.say("show me 3 more");
  assert.equal(m.thread?.facets.find((f) => f.key === "spice")?.label, "medium");
});

test("after a refine, 'more' never shows a dish already shown in the thread; the total stays true", async () => {
  for (const refine of ["cheaper", "less spicy", "milder"]) {
    const s = talk("cus_demo2");
    const r1 = await s.say("show me biryani");
    const before = new Set(r1.options!.map((c) => s.main(c).name));
    const r2 = await s.say(refine);
    const current = new Set((r2.options ?? []).map((c) => s.main(c).name));
    const shownAfter = new Set(current);
    let ended = false;
    for (let i = 0; i < 12 && !ended; i++) {
      const m = await s.say("show me 3 more");
      for (const c of m.options ?? []) {
        const n = s.main(c).name;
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
