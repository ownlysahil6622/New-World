// Round 37 (Guillermo): every chip Genie offers must be understood. The chips are collected from Genie's own replies
// across real conversations, then each one is sent back in the state it was offered in. A chip that gets "missed that"
// or "say that again" fails. Also Guillermo's list of chip words after cards, and the tweak chips in r37 voice.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, ChatInput } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { OLD_TEMPLATES } from "../src/r37/verify.ts";

const mod = (await import("@newworld/orders")) as { createOrdersService: (o?: { now?: () => number }) => unknown };
const NOW = new Date("2026-12-28T13:00:00+05:30");
const UNCLEAR = /missed that|say that again|didn't catch|could you say|samajh nahi|phir boliye|sunai nahi/i;

function chat(customerId: string) {
  const orders = mod.createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders as never, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  return async (x: string | ChatInput): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: typeof x === "string" ? { type: "text", text: x } : x });
    conv = r.conversationId;
    return r.reply;
  };
}

/** The chips a reply offers, as the words the app sends. */
function chipsOf(r: AgentReply): string[] {
  const out = [...(r.suggestions ?? []), ...(r.ask?.options ?? []).map((o) => o.text)];
  for (const a of r.actions ?? []) if (a.input?.type === "text") out.push(a.input.text);
  return [...new Set(out)];
}

const SCENARIOS: Array<{ cus: string; says: string[] }> = [
  { cus: "cus_demo2", says: ["Something for dinner", "Do you have more options?", "Let's go with North Indian", "More options"] },
  { cus: "cus_demo2", says: ["I want lunch", "A thali", "Under 200, 4 plus rated, under 30 minutes", "Make it under 100", "I asked for a thali"] },
  { cus: "cus_demo2", says: ["Something for lunch", "Anything other than biryani, pizza or thali?", "Something spicy, but vegetarian", "Show me more"] },
  { cus: "cus_demo2", says: ["I want a dosa", "Under 150, rated 4 plus", "Actually, make it masala dosa"] },
  { cus: "cus_demo2", says: ["hi", "biryani", "which is best for me?", "is the first one spicy?"] },
  { cus: "cus_demo2", says: ["uh the um", "the thing"] },
  { cus: "cus_demo2", says: ["no rice", "dosa"] },
  { cus: "cus_demo", says: ["I'm allergic to dairy", "paneer"] },
  { cus: "cus_demo", says: ["For 4 people", "biryani"] },
  { cus: "cus_demo", says: ["last time the food came cold"] },
];

test("every chip Genie offers is understood in the state it was offered in", async () => {
  const bad: string[] = [];
  let tried = 0;
  for (const sc of SCENARIOS) {
    for (let i = 0; i < sc.says.length; i++) {
      const say = chat(sc.cus);
      let r: AgentReply = { text: "" };
      for (const s of sc.says.slice(0, i + 1)) r = await say(s);
      for (const chip of chipsOf(r)) {
        const s2 = chat(sc.cus);
        for (const s of sc.says.slice(0, i + 1)) await s2(s);
        const x = await s2(chip);
        tried++;
        if (UNCLEAR.test(x.text)) bad.push(`${sc.says.slice(0, i + 1).join(" > ")} > [${chip}]: ${x.text}`);
        const old = OLD_TEMPLATES.find((re) => re.test(x.text));
        if (old) bad.push(`${chip}: old template ${old}: ${x.text}`);
      }
    }
  }
  assert.ok(tried > 30, `only ${tried} chips tried`);
  assert.deepEqual(bad, []);
});

test("Guillermo's chip words after cards are understood, and the tweak chips speak in r37 voice", async () => {
  const words = ["Something else", "Cheaper", "Even cheaper", "Add a drink", "Something faster", "quicker ones", "faster please", "Too slow", "Under 25 min", "A treat", "A sweet treat", "Order this", "Show me more", "Surprise me", "Something light"];
  for (const w of words) {
    const say = chat("cus_demo2");
    await say("biryani");
    const r = await say(w);
    assert.doesNotMatch(r.text, UNCLEAR, `${w}: ${r.text}`);
  }
  for (const tweak of ["cheaper", "milder", "lighter", "different_cuisine"] as const) {
    const say = chat("cus_demo2");
    await say("biryani");
    const r = await say({ type: "tweak", tweak });
    assert.doesNotMatch(r.text, /^(?:Cheaper|Lighter|Milder): |in total|picks, best first|, was ₹/, `${tweak}: ${r.text}`);
    assert.doesNotMatch(r.text, UNCLEAR, tweak);
  }
});

test("'which is best for me?' after a list: one answer, chips 'Order this' and 'Something else' (at most one more)", async () => {
  const say = chat("cus_demo2");
  const list = await say("biryani");
  const r = await say("which is best for me?");
  assert.doesNotMatch(r.text, UNCLEAR);
  assert.equal(r.confirm, undefined);
  const chips = r.suggestions ?? [];
  assert.ok(chips.includes("Order this") && chips.includes("Something else") && chips.length <= 3, JSON.stringify(chips));
  assert.ok(!chips.some((c) => /Show 2 others|Yes, open the bill/.test(c)));
  const o = await say("Order this");
  const named = list.options!.find((c) => r.text.includes(c.dishes[0]!.name.replace(/\s*\([^)]*\)\s*$/, "")));
  assert.ok(named, "the answer names a card on screen");
  assert.ok(o.confirm, "Order this goes to the confirm");
  assert.equal(o.confirm!.optionId, named!.optionId, "the card named, not the first one");
});

test("'show me 3 more' gives at most 3 new dishes; 'show me 9 more' at most 6", async () => {
  for (const [ask, cap] of [["show me 3 more", 3], ["show me 9 more", 6], ["2 more", 2]] as const) {
    const say = chat("cus_demo2");
    const first = await say("biryani");
    const r = await say(ask);
    assert.ok((r.options?.length ?? 0) <= cap, `${ask}: ${r.options?.length}`);
    const seen = new Set(first.options!.map((o) => o.dishes[0]!.dishId));
    for (const o of r.options ?? []) assert.ok(!seen.has(o.dishes[0]!.dishId), `${ask}: repeat`);
  }
});
