// Round 16 review (John): the hero earns trust, one-pick answers say why, counts and safety hold.
// Real orders service (Koramangala seed with sample ratings), Wednesday 19:30 IST, rules mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { GuardedTools, newConversation } from "../src/guard.ts";
import { trustFirst, trustPriceRoom } from "../src/advisor.ts";
import { profileFit, trustStrength } from "../src/reasons.ts";
import type { ParsedRequest } from "../src/rules.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const { createOrdersService } = (await import("@newworld/orders")) as unknown as {
  createOrdersService: (o?: { now?: () => number }) => import("@newworld/orders").OrdersServiceImpl;
};

function talk(customerId = "cus_demo2") {
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const say = async (text: string): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    return r.reply;
  };
  const tools = () => new GuardedTools(orders, orders.getCustomer(customerId)!, newConversation(customerId));
  return { say, orders, tools };
}

const total = (c: OptionCard) => c.bill.grandTotalPaise;
const burger: ParsedRequest = { kind: "order", keywords: ["burger"], allergens: [], dishForms: ["burger"] };

test("price room: 25% more, at least ₹100 more, never over 50% more", () => {
  assert.equal(trustPriceRoom(21300), 10000, "a ₹213 bill: ₹100 (25% would be ₹53)");
  assert.equal(trustPriceRoom(80000), 20000, "a ₹800 bill: 25%");
  assert.equal(trustPriceRoom(12000), 6000, "a ₹120 bill: capped at 50%");
});

test("the hero earns trust: 'a burger' leads with the top-rated-nearby burger, the old first becomes runner-up 1", async () => {
  const s = talk();
  const r = await s.say("Hey, I would like to get a burger today");
  const [hero, first] = r.options ?? [];
  assert.ok(hero && first, r.text);
  assert.equal(r.pick, hero.optionId);
  assert.ok(hero.reasons?.some((x) => x.kind === "top_nearby"), `the hero is top rated nearby: ${JSON.stringify(hero.reasons)}`);
  assert.match(r.text, /top-rated burger near you \(sample ratings\)/, "the line says why, with the sample label");
  assert.doesNotMatch(r.text, /\bbest\b/i);
  // The swap is the rule's, not a burger special case: stronger trust, within the price room, fits as well.
  const tools = s.tools();
  assert.ok(trustStrength(tools, hero) > trustStrength(tools, first));
  assert.ok(total(hero) <= total(first) + trustPriceRoom(total(first)), `₹${total(hero) / 100} vs ₹${total(first) / 100}`);
  assert.ok(profileFit(hero) >= profileFit(first));
  assert.equal(first.reasons?.[0]?.kind, "contrast", "runner-up 1 says how it differs");
  assert.match(first.reasons![0]!.claim, /^₹\d+ less$/);
  // "Which one should I try?" picks the same trusted hero, and says two reasons.
  const one = await s.say("Hey, which one that you should think that I should try?");
  assert.equal(one.onePick, true);
  assert.equal(one.options?.[0]?.optionId, hero.optionId);
  assert.match(one.text, /, and /, `two reasons in one sentence: ${one.text}`);
});

test("trustFirst keeps the customer's own ranking: cheapest, cheaper, faster, named, wallet", () => {
  const s = talk();
  return s.say("I would like a burger").then((r) => {
    const [hero, first, ...rest] = r.options!;
    const planner = [first!, hero!, ...rest];
    const tools = s.tools();
    assert.equal(trustFirst(tools, planner, burger)[0], hero, "a plain ask: the trusted card leads");
    for (const req of [{ cheapest: true }, { cheaper: true }, { fastest: true }, { named: ["paneer crunch burger"] }] as Partial<ParsedRequest>[]) {
      assert.equal(trustFirst(tools, planner, { ...burger, ...req })[0], first, JSON.stringify(req));
    }
    assert.equal(trustFirst(tools, planner, burger, "Keeping it light on the wallet: everything here is ₹300 or less all in.")[0], first, "light on the wallet");
  });
});

test("trustFirst never trades fit or a lot of money for trust", async () => {
  const s = talk();
  const r = await s.say("I would like a burger");
  const [hero, first, ...rest] = r.options!;
  const tools = s.tools();
  // Dearer than the room allows: no swap.
  const dear = { ...hero!, bill: { ...hero!.bill, grandTotalPaise: total(first!) + trustPriceRoom(total(first!)) + 100 } };
  assert.equal(trustFirst(tools, [first!, dear, ...rest], burger)[0], first);
  // A failed profile check the first card doesn't have: no swap.
  const miss = { ...hero!, match: { ...hero!.match!, checks: [...hero!.match!.checks, { kind: "spice", ok: false, label: "Slightly milder than you like" } as never] } };
  assert.equal(trustFirst(tools, [first!, miss, ...rest], burger)[0], first);
  // A lower profile fit (History part): no swap.
  const parts = hero!.match!.parts!.map((p) => (p.label === "Spice" ? { ...p, points: p.points - 10 } : p));
  const worse = { ...hero!, match: { ...hero!.match!, parts } };
  assert.equal(trustFirst(tools, [first!, worse, ...rest], burger)[0], first);
});

test("cheapest and budget asks are untouched by the trust swap", async () => {
  const cheap = await talk().say("cheapest burger");
  const totals = (cheap.options ?? []).map(total);
  assert.equal(totals[0], Math.min(...totals), `the cheapest leads: ${totals}`);
  const under = await talk().say("burger under 250");
  assert.ok((under.options ?? []).length > 0);
  for (const o of under.options ?? []) assert.ok(total(o) <= 25000, `${o.headline} ₹${total(o) / 100} is within the budget`);
});

test("one pick after one pick says it is the same pick, and never repeats its sentence", async () => {
  const s = talk();
  await s.say("I want a burger. Can you recommend me 5 burgers?");
  const a = await s.say("Can you tell me which burger that should I order today?");
  const b = await s.say("Just give me one burger that you think is the best for me today to try.");
  assert.equal(a.options?.length, 1);
  assert.equal(b.options?.length, 1);
  assert.equal(a.options![0]!.optionId, b.options![0]!.optionId, "the same pick");
  assert.match(b.text, /^Still the /);
  const sentences = (t: string) => t.split(/(?<=[.?!])\s+/).filter((x) => x.length > 25);
  assert.ok(!sentences(b.text).some((x) => sentences(a.text).includes(x)), `no repeat: ${a.text} / ${b.text}`);
});

test("a burger is a meal on its own: no kulcha rides along, for one or for three", async () => {
  for (const t of ["show me 7 burgers", "burgers for 3"]) {
    const r = await talk().say(t);
    for (const o of r.options ?? []) assert.ok(!o.dishes.some((d) => /kulcha|naan|roti|parotta/i.test(d.name)), `${t}: ${o.dishes.map((d) => d.name).join(" + ")}`);
  }
});
