// Round 16 review (John): the hero earns trust, one-pick answers say why, counts and safety hold.
// Real orders service (Koramangala seed with sample ratings), Wednesday 19:30 IST, rules mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { GuardedTools, newConversation } from "../src/guard.ts";
import { trustFirst, trustPriceRoom } from "../src/advisor.ts";
import { missedChecks, profileFit, trustStrength } from "../src/reasons.ts";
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

// Round 17: these tests assert decision 0013's trust-first rule as a property, not one catalogue's outcome
// (the 1,000-dish burger and biryani seed moved which burger is top rated, as data should).

/** A card with a trust signal (top rated nearby or known for it) and a weaker card, from real lists. */
async function trustPair(): Promise<{ strong: OptionCard; weak: OptionCard; tools: GuardedTools; req: ParsedRequest }> {
  for (const f of ["burger", "biryani", "momos", "pizza", "dosa", "roll", "noodles", "thali"]) {
    const s = talk();
    const r = await s.say(`show me 7 ${f}`);
    const tools = s.tools();
    const cards = r.options ?? [];
    const strong = cards.find((c) => trustStrength(tools, c) > 0);
    const weak = strong && cards.find((c) => c !== strong && trustStrength(tools, c) < trustStrength(tools, strong));
    if (strong && weak) return { strong, weak, tools, req: { kind: "order", keywords: [f], allergens: [], dishForms: [f] } };
  }
  throw new Error("no card in the seed carries a trust signal");
}

test("the hero earns trust: 'a burger' leads with the strongest-trust card the rule allows", async () => {
  const s = talk();
  const r = await s.say("Hey, I would like to get a burger today");
  const cards = r.options ?? [];
  const [hero] = cards;
  assert.ok(hero && cards.length >= 2, r.text);
  assert.equal(r.pick, hero.optionId);
  assert.doesNotMatch(r.text, /\bbest\b/i);
  const tools = s.tools();
  const strength = (c: OptionCard) => trustStrength(tools, c);
  // No card on screen that fits as well and costs no more could have led instead: it would have won the swap.
  for (const c of cards.slice(1)) {
    const wouldLead = strength(c) > strength(hero) && total(c) <= total(hero) && missedChecks(c) <= missedChecks(hero) && profileFit(c) >= profileFit(hero);
    assert.ok(!wouldLead, `${c.headline} (trust ${strength(c)}, ₹${total(c) / 100}) should have led over ${hero.headline}`);
  }
  // The rule is stable: running it again on the answer keeps the hero.
  assert.equal(trustFirst(tools, cards, burger)[0], hero);
  // When the hero is top rated nearby, the line says so (round 18: no sample label in the sentence; the UI footnote says it).
  if (hero.reasons?.some((x) => x.kind === "top_nearby")) assert.match(r.text, /top-rated burger near you|the highest for a burger near you/);
  assert.doesNotMatch(r.text, /sample/);
  // Every card says why (at least one reason from data).
  for (const c of cards) assert.ok((c.reasons?.length ?? 0) > 0, c.headline);
  // "Which one should I try?" picks the same hero, and says two reasons.
  const one = await s.say("Hey, which one that you should think that I should try?");
  assert.equal(one.onePick, true);
  assert.equal(one.options?.[0]?.optionId, hero.optionId);
  assert.match(one.text, /, and /, `two reasons in one sentence: ${one.text}`);
});

test("the trust swap: a stronger-trust card within the price room that fits as well leads; the old first is runner-up 1", async () => {
  const { strong, weak, tools, req } = await trustPair();
  // Same fit, and the strong card ~18% dearer: inside the room, which is never under 25%.
  const first = { ...weak, match: strong.match, bill: { ...weak.bill, grandTotalPaise: Math.ceil(total(strong) * 0.85) } };
  assert.ok(total(strong) <= total(first) + trustPriceRoom(total(first)));
  const out = trustFirst(tools, [first, strong], req);
  assert.equal(out[0], strong, "the trusted card leads");
  assert.equal(out[1], first, "the old first becomes runner-up 1");
});

test("trustFirst keeps the customer's own ranking: cheapest, cheaper, faster, named, wallet", async () => {
  const { strong, weak, tools, req } = await trustPair();
  const first = { ...weak, match: strong.match, bill: { ...weak.bill, grandTotalPaise: total(strong) } };
  const planner = [first, strong];
  assert.equal(trustFirst(tools, planner, req)[0], strong, "a plain ask: the trusted card leads");
  for (const extra of [{ cheapest: true }, { cheaper: true }, { fastest: true }, { named: ["some dish"] }] as Partial<ParsedRequest>[]) {
    assert.equal(trustFirst(tools, planner, { ...req, ...extra })[0], first, JSON.stringify(extra));
  }
  assert.equal(trustFirst(tools, planner, req, "Keeping it light on the wallet: everything here is ₹300 or less all in.")[0], first, "light on the wallet");
});

test("trustFirst never trades fit or a lot of money for trust", async () => {
  const { strong, weak, tools, req } = await trustPair();
  const first = { ...weak, match: strong.match, bill: { ...weak.bill, grandTotalPaise: total(strong) } };
  // Dearer than the room allows: no swap.
  const dear = { ...strong, bill: { ...strong.bill, grandTotalPaise: total(first) + trustPriceRoom(total(first)) + 100 } };
  assert.equal(trustFirst(tools, [first, dear], req)[0], first);
  // A failed profile check the first card doesn't have: no swap.
  const miss = { ...strong, match: { ...strong.match!, checks: [...strong.match!.checks, { kind: "spice", ok: false, label: "Slightly milder than you like" } as never] } };
  assert.equal(trustFirst(tools, [first, miss], req)[0], first);
  // A lower profile fit: no swap.
  const lower = strong.match!.parts!.map((p) => (p.label !== "Asked-for" ? { ...p, points: p.points - 10 } : p));
  const worse = { ...strong, match: { ...strong.match!, parts: lower } };
  assert.ok(profileFit(worse) < profileFit(first));
  assert.equal(trustFirst(tools, [first, worse], req)[0], first);
});

test("cheapest and budget asks are untouched by the trust swap", async () => {
  const cheap = await talk().say("cheapest burger");
  const totals = (cheap.options ?? []).map(total);
  assert.equal(totals[0], Math.min(...totals), `the cheapest leads: ${totals}`);
  const under = await talk().say("burger under 250");
  assert.ok((under.options ?? []).length > 0);
  // Round 29 (Steve): a budget is the food price (item total).
  for (const o of under.options ?? []) assert.ok(o.bill.itemTotalPaise <= 25000, `${o.headline} ₹${o.bill.itemTotalPaise / 100} is within the budget`);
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
