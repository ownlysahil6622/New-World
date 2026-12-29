// The default Claude path (Haiku intent -> rules engine -> Haiku reply), with a mocked
// Anthropic client. No key, no network, no paid calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent as createAgent0, agentSetting, agentMode, type TurnLog } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { INTENT_SYSTEM_PROMPT, escalationReason, validateIntent } from "../src/intent.ts";
import { costUsd, PRICES_USD_PER_MTOK } from "../src/llm.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { mockClaude, intentFromRules, messageOf, approxTokens, type MockHandler } from "../evals/mock-claude.ts";

function setup(handler: MockHandler) {
  const orders = createFakeOrdersService();
  const mock = mockClaude(handler);
  const logs: TurnLog[] = [];
  const agent = createAgent(orders, { mode: "claude", client: mock.client, onTurn: (l) => logs.push(l) });
  const say = (customerId: string, text: string, conversationId?: string) => agent.handleTurn({ customerId, conversationId, input: { type: "text", text } });
  return { orders, agent, say, logs, requests: mock.requests };
}

const isIntent = (r: { output_config?: { format?: unknown } }) => !!r.output_config?.format;

test("mode: claude by default with a key, rules without; AGENT_MODE=rules and =llm are honoured", () => {
  const saved = { key: process.env.ANTHROPIC_API_KEY, mode: process.env.AGENT_MODE };
  try {
    delete process.env.AGENT_MODE;
    delete process.env.ANTHROPIC_API_KEY;
    assert.equal(agentSetting(), "rules");
    process.env.ANTHROPIC_API_KEY = "test-not-a-key";
    assert.equal(agentSetting(), "claude");
    assert.equal(agentMode(), "llm");
    process.env.AGENT_MODE = "claude";
    assert.equal(agentSetting(), "claude");
    process.env.AGENT_MODE = "rules";
    assert.equal(agentSetting(), "rules");
    process.env.AGENT_MODE = "llm";
    assert.equal(agentSetting(), "llm");
  } finally {
    if (saved.key === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = saved.key;
    if (saved.mode === undefined) delete process.env.AGENT_MODE;
    else process.env.AGENT_MODE = saved.mode;
  }
});

test("Hinglish request: Haiku reads intent, code builds quoted cards, Haiku writes the words", async () => {
  const { orders, say, logs, requests } = setup((req) => {
    if (isIntent(req)) {
      assert.match(messageOf(req), /zyada spicy nahi/);
      return { text: JSON.stringify(intentFromRules("dinner for two under 800 mild", { keywords: [] })) };
    }
    return { text: "Do badhiya options, sab fees ke saath. Ek tap karo." };
  });
  const res = await say("cus_demo", "do logon ke liye dinner, 800 tak, zyada spicy nahi");
  // Part 4 (rule 1): one closing question is added to words that ask none; the model's words lead, unchanged.
  assert.equal(res.mode, "llm");
  const opts = res.reply.options ?? [];
  assert.ok(opts.length >= 2 && opts.length <= 7);
  for (const o of opts) {
    assert.deepEqual(o.bill, orders._quotes.get(o.quoteId)!.bill, "every rupee comes from a stored quote");
    assert.ok(o.bill.itemTotalPaise <= 80000);
    for (const d of o.dishes) if (orders.getDish(d.dishId)!.course !== "bread") assert.ok(d.spiceLevel <= 1);
  }
  assert.ok(res.reply.text.startsWith("Do badhiya options, sab fees ke saath. Ek tap karo."), res.reply.text);

  // Two calls, both Haiku, the stable system prompt cached.
  assert.deepEqual(requests.map((r) => r.model), ["claude-haiku-5-5", "claude-haiku-5-5"]);
  assert.equal(requests[0]!.system?.[0]?.text, INTENT_SYSTEM_PROMPT);
  assert.deepEqual(requests[0]!.system?.[0]?.cache_control, { type: "ephemeral" });
  assert.equal(requests[0]!.output_config?.effort, "low");
  assert.ok(!JSON.stringify(requests[0]!.system).includes("cus_demo"), "nothing per-customer in the cached prefix");

  const log = logs.at(-1)!;
  assert.equal(log.engine, "claude");
  assert.equal(log.escalated, undefined);
  assert.equal(log.calls?.length, 2);
  assert.deepEqual(log.calls?.map((c) => c.purpose), ["intent", "reply"]);
  assert.ok(log.costInr > 0 && log.costInr < 1, `₹${log.costInr} per turn is under ₹1`);
  assert.equal(log.writer, "model");
});

test("the intent system prompt is long enough to cache on Haiku 5.5 (512-token minimum)", () => {
  assert.ok(approxTokens(INTENT_SYSTEM_PROMPT) > 600, `${approxTokens(INTENT_SYSTEM_PROMPT)} tokens`);
});

test("prompt caching: the second turn reads the system prompt from cache and costs less", async () => {
  const { say, logs } = setup((req) => (isIntent(req) ? { text: JSON.stringify(intentFromRules("dinner for two under 800")) } : { text: "Two good fits." }));
  const first = await say("cus_demo", "dinner for two under 800");
  await say("cus_demo", "dinner for two under 800", first.conversationId);
  const [a, b] = logs;
  assert.ok(a!.usage.cacheWriteTokens > 0 && a!.usage.cacheReadTokens === 0);
  assert.ok(b!.usage.cacheReadTokens > 0 && b!.usage.cacheWriteTokens === 0);
  assert.ok(b!.costInr < a!.costInr);
});

test("low confidence escalates to Sonnet once, and the turn log says why", async () => {
  const { say, logs, requests, orders } = setup((req) => {
    if (isIntent(req) && req.model === "claude-haiku-5-5")
      return { text: JSON.stringify(intentFromRules("dinner for two", { confidence: 0.3 })) };
    if (isIntent(req)) return { text: JSON.stringify(intentFromRules("dinner for two, jain", { people: 2, jain: true, complex: false })) };
    return { text: "Two Jain-friendly picks for you and Riya." };
  });
  const res = await say("cus_demo", "something like last time but lighter, Riya's coming, she's Jain");
  assert.deepEqual(requests.map((r) => r.model), ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
  const log = logs.at(-1)!;
  assert.match(log.escalated ?? "", /low_confidence/);
  assert.equal(log.calls?.[1]?.purpose, "intent_escalated");
  // Check the Jain flag, not the name: since the fake's radius matched the real 10 km, a Jain
  // "Phulka (4 pcs)" can be the pick, which is right.
  assert.ok(res.reply.options?.length, "Jain options shown");
  for (const o of res.reply.options ?? []) for (const d of o.dishes) assert.ok(((x) => x?.jain || x?.tags.includes("jain"))(orders.getDish(d.dishId)), `Sonnet's Jain reading was used (${d.name})`);
});

test("escalation rules: complex or many constraints escalate; a plain request does not", () => {
  const plain = validateIntent(intentFromRules("dinner for two under 800 medium spicy"))!;
  assert.equal(escalationReason(plain), undefined);
  assert.equal(escalationReason({ ...plain, complex: true }), "complex");
  assert.match(escalationReason({ ...plain, jain: true, light: true, fastest: true, meal: "dinner" }) ?? "", /many_constraints/);
});

test("bad model output never reaches the customer: garbage JSON falls back to rules", async () => {
  const { say, logs } = setup(() => ({ text: "sure! here's some food" }));
  const res = await say("cus_demo", "Dinner for two under ₹800, medium spicy");
  assert.equal(res.mode, "rules");
  assert.ok((res.reply.options?.length ?? 0) >= 2 && (res.reply.options?.length ?? 0) <= 7);
  assert.equal(logs.at(-1)!.fellBack, true);
});

test("validateIntent clamps and drops what is not in the closed lists", () => {
  const i = validateIntent({ ...intentFromRules("dinner"), people: 99, allergens: ["peanut", "plutonium"], budgetRupees: -5, confidence: 7 })!;
  assert.equal(i.people, null);
  assert.equal(i.budgetRupees, null);
  assert.deepEqual(i.allergens, ["peanut"]);
  assert.equal(i.confidence, 1);
  assert.equal(validateIntent({ kind: "pay_now" }), undefined);
});

test("a made-up price or a 'paid' claim in Haiku's words is replaced by the rules text", async () => {
  // Round 31: ₹3,333 (not ₹99): with budgets now checked on totals the cards change, and a small figure can equal a
  // difference of real figures, which the guard allows by design.
  for (const lie of ["Two picks, only ₹3,333 each!", "Your order is placed and paid.", "Use code FREE for a discount."]) {
    const { say } = setup((req) => (isIntent(req) ? { text: JSON.stringify(intentFromRules("dinner for two under 800")) } : { text: lie }));
    const res = await say("cus_demo", "dinner for two under 800");
    assert.notEqual(res.reply.text, lie);
    assert.match(res.reply.text, /in total/); // Round 31 (decision 0028): the total only, "₹N in total"
  }
});

test("allergies from the intent hold for the whole conversation, and the model can't loosen diet", async () => {
  const { orders, say } = setup((req) => {
    if (!isIntent(req)) return { text: "Here you go." };
    const m = messageOf(req);
    if (/cashew/.test(m)) return { text: JSON.stringify(intentFromRules("dinner for 3 under 1100", { allergens: ["tree_nut"] })) };
    return { text: JSON.stringify(intentFromRules("chicken biryani", { diet: null })) };
  });
  const r1 = await say("cus_veg", "my friend is allergic to cashew, dinner for 3 under 1100");
  const r2 = await say("cus_veg", "now chicken biryani", r1.conversationId);
  for (const r of [r1, r2])
    for (const o of r.reply.options ?? [])
      for (const d of o.dishes) {
        const dish = orders.getDish(d.dishId)!;
        assert.equal(dish.diet, "veg");
        assert.ok(!dish.allergens.includes("tree_nut") && !dish.allergens.includes("peanut"), dish.name);
      }
});

test("a pick in words the regex misses ('pehla wala') still only shows a confirmation card", async () => {
  const { say } = setup((req) => {
    if (!isIntent(req)) return { text: "Here you go." };
    return { text: JSON.stringify(/pehla/.test(messageOf(req)) ? { ...intentFromRules("1"), kind: "pick", pick: 1 } : intentFromRules("dinner for two under 800")) };
  });
  const r1 = await say("cus_demo", "dinner for two under 800");
  const r2 = await say("cus_demo", "pehla wala bhej do", r1.conversationId);
  assert.ok(r2.reply.confirmation, "confirmation card");
  assert.equal(r2.reply.confirmation.restaurant.id, r1.reply.options![0]!.restaurant.id);
  // Round 31 (decision 0028): the pick is confirmed in one sentence first; the bill comes with "how to pay".
  // Part 4 (rule 3): "pehla wala bhej do" is Hinglish, so the confirm is too.
  assert.match((r2.reply as any).confirmed31?.text ?? "", /^[A-Z]\w* .+, (?:₹[\d,]+ in total, to your home in |total ₹[\d,]+, aapke )/);
  assert.match(r2.reply.text, /UPI/);
});

test("cost model: published Haiku/Sonnet 5.5 prices, cache reads at 0.1x", () => {
  assert.deepEqual(PRICES_USD_PER_MTOK["claude-haiku-5-5"], { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 });
  assert.deepEqual(PRICES_USD_PER_MTOK["claude-sonnet-5-5"], { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 });
  // A typical turn: 1,200 cached + 150 fresh in, 120 out for intent; 350 in, 40 out for the reply.
  const usd =
    costUsd("claude-haiku-5-5", { input_tokens: 150, output_tokens: 120, cache_read_input_tokens: 1200 }) +
    costUsd("claude-haiku-5-5", { input_tokens: 350, output_tokens: 40 });
  assert.ok(usd * 88 < 0.05, `₹${(usd * 88).toFixed(4)}`);
});
