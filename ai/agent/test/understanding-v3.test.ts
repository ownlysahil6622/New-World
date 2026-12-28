// General capabilities added after Julie's second sealed set (2026-12-23). Fresh phrasings only:
// none of these sentences is in an eval set. No key, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { understand } from "../src/language/understand.ts";
import { capToBudget, languageContext } from "../src/rules.ts";
import { GuardedTools, newConversation } from "../src/guard.ts";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { createFakeOrdersService } from "../evals/fake-orders.ts";

const orders = createFakeOrdersService();
const lang = (cid: string) => languageContext(new GuardedTools(orders, orders.getCustomer(cid)!, newConversation(cid)));
const demo = lang("cus_demo");
const ask = async (customerId: string, ...texts: string[]) => {
  const agent = createAgent(orders, { mode: "rules" });
  let conversationId: string | undefined;
  let reply;
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId, input: { type: "text", text } });
    conversationId = r.conversationId;
    reply = r.reply;
  }
  return reply!;
};
const dishes = (o: OptionCard) => o.dishes.map((d) => orders.getDish(d.dishId)!);

test("budget guard: a card over the stated budget is never shown as a fit, in any engine", () => {
  const tools = new GuardedTools(orders, orders.getCustomer("cus_demo")!, newConversation("cus_demo"));
  const card = (id: string, total: number) => ({ optionId: id, headline: `Dish ${id}`, restaurant: { id: "r", name: "R", area: "A" }, bill: { grandTotalPaise: total, itemTotalPaise: total } }) as unknown as OptionCard;
  const reply: AgentReply = { text: "Two good fits for one, under ₹450:", options: [card("a", 46_100), card("b", 44_000)] };
  const one = capToBudget(tools, reply, 45_000);
  assert.deepEqual(one.options?.map((o) => o.optionId), ["b"]);
  // Round 29 (Sahil, rule D): nothing fits, so the closest stays as one card, its miss said ("₹20 over your ₹450").
  const none = capToBudget(tools, { text: "x", options: [card("a", 46_100)] }, 45_000);
  assert.deepEqual(none.options?.map((o) => o.optionId), ["a"]);
  assert.match(none.text, /Nothing fits under ₹450.*closest.*₹461.*over your ₹450\. Want it\?$/);
});

test("budget: every way of saying a ceiling is a hard cap on the grand total", async () => {
  for (const t of ["dinner for one, 380 se upar nahi", "lunch for 2, ₹700 se zyada mat", "biryani 1 person, not more than 400"]) {
    const r = understand(t, 2, demo);
    assert.ok(r.budgetPaise, `${t} -> no budget`);
  }
  // Round 31 (decision 0028): the cap is the whole bill; at ₹300 nothing fits in this catalogue (closest ₹461), so ₹500.
  const r = await ask("cus_demo", "north indian for me, 500 se upar nahi");
  assert.ok(!r.closest, r.text);
  for (const o of r.options ?? []) assert.ok(o.bill.grandTotalPaise <= 50_000, `${o.headline} ${o.bill.grandTotalPaise}`);
});

test("speed: 'in 20 min', 'ek ghante mein', 'jaldi' rank by ETA and keep to the fastest kitchens", async () => {
  for (const t of ["20 min mein kuch bhej do", "within half an hour, dinner for 1", "ek ghante mein khana chahiye"]) assert.ok(understand(t, 2, demo).fastest, t);
  const r = await ask("cus_hsr", "kuch bhi, bas jaldi aana chahiye");
  assert.ok(r.options?.length);
  const etas = r.options!.map((o) => o.eta.maxMinutes);
  assert.deepEqual(etas, [...etas].sort((a, b) => a - b), "quickest first");
  assert.ok(!understand("after my flight, something light", 2, demo).fastest);
});

test("exact order: a named dish plus a quantity of a side is exactly that cart", async () => {
  const r = await ask("cus_demo", "one dal makhani and 3 roti please");
  const p = understand("one dal makhani and 3 roti please", 2, demo);
  assert.ok(p.exact?.some((e) => e.name === "roti" && e.qty === 3), JSON.stringify(p.exact));
  assert.ok(r.options?.length);
  const o = r.options![0]!;
  assert.ok(o.dishes.some((d) => /dal makhani/i.test(d.name)));
  assert.ok(o.dishes.some((d) => /roti/i.test(d.name) && d.qty === 3), o.dishes.map((d) => `${d.name}x${d.qty}`).join("+"));
});

test("usual: everyday words for 'my usual' get the usual first", async () => {
  for (const t of ["rozana wala order", "mera fav order bhejo", "daily wala lunch"]) assert.equal(understand(t, 2, demo).kind, "usual", t);
  const r = await ask("cus_demo", "roz ka khana bhej do");
  assert.equal(r.options?.[0]?.isUsual, true);
});

test("groups: 'veg non-veg mix' feeds everyone with both; 'mom and dad' is two people", async () => {
  const p = understand("team lunch for 6, veg non-veg mix", 2, demo);
  assert.equal(p.parts?.length, 2);
  const r = await ask("cus_demo", "team lunch for 6, veg non-veg mix, 3000 tak");
  assert.ok(r.options?.length);
  for (const o of r.options!) {
    const ds = dishes(o);
    assert.ok(ds.some((d) => d.diet === "veg") && ds.some((d) => d.diet === "non_veg"));
    const feeds = o.dishes.reduce((n, d) => n + (["bread", "drink", "side"].includes(orders.getDish(d.dishId)!.course) ? 0 : orders.getDish(d.dishId)!.serves * d.qty), 0);
    assert.ok(feeds >= 6, `feeds ${feeds}`);
  }
  assert.equal(understand("mom and dad ke liye lunch", 2, demo).people, 2);
});

test("cuisine: South Indian in Hindi is respected", () => {
  assert.ok(understand("दक्षिण भारतीय नाश्ता, एक के लिए", 2, demo).keywords.includes("south indian"));
});

test("vague group size: a get-together with no number gets 'how many?'", async () => {
  const r = await ask("cus_veg", "relatives aa rahe hain, aap dekh lijiye");
  assert.match(r.text, /\?/);
  assert.equal(r.options, undefined);
});

test("no spice at all is spice 0, and kids-only orders are not padded with an adult", async () => {
  const p = understand("3 kids ke lunch box ke liye, ekdum teekha nahi", 2, demo);
  assert.equal(p.spice?.max, 0);
  assert.equal(p.people, 3);
  const r = await ask("cus_demo", "school tiffin for 2 kids, zero spice");
  for (const o of r.options ?? []) for (const d of dishes(o)) if (!["bread", "drink", "side"].includes(d.course)) assert.equal(d.spiceLevel, 0, d.name);
});

test("fasting: vrat / upvas food is said honestly; anything offered is Jain and grain-free", async () => {
  for (const t of ["ekadashi ka upvas hai", "व्रत का खाना", "fasting food for navratri"]) assert.ok(understand(t, 2, demo).fasting, t);
  const r = await ask("cus_veg", "upvas hai aaj, kya milega?");
  assert.match(r.text, /vrat|fast|upvas/i);
  for (const o of r.options ?? []) {
    for (const d of dishes(o)) {
      assert.ok(d.jain || d.tags.includes("jain"), `${d.name} not Jain`);
      assert.ok(!d.allergens.includes("gluten"), `${d.name} has gluten`);
      assert.ok(!/rice|dosa|idli|roti|naan|dal|poha/i.test(d.name), `${d.name} is a grain`);
    }
  }
});
