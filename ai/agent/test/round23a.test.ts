// Round 23 (A): decision 0017 #1 one conversation state, #2 group portions, #3 refusals stick, #8 edits never
// surprise, #9 find precision. Owner: Liang. Runs on the seed catalogue at the eval clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { breadQty, maxServings, splitLines, tableFills, tooManyOfOne } from "../src/portion.ts";
import { parseRequest } from "../src/rules.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";

const NOW = Date.parse("2026-12-23T19:30:00+05:30");
const orders = createFakeOrdersService({ catalogue: "seed17", now: () => new Date(NOW) });

async function say(customerId: string, ...texts: string[]): Promise<AgentReply[]> {
  const agent = createAgent(orders, { mode: "rules", now: () => new Date(NOW) });
  let conversationId: string | undefined;
  const out: AgentReply[] = [];
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId, input: { type: "text", text } });
    conversationId = r.conversationId;
    out.push(r.reply);
  }
  return out;
}
const mains = (r: AgentReply) => (r.options?.[0]?.dishes ?? []).map((d) => orders.getDish(d.dishId)!).filter((d) => !["bread", "drink", "side", "dessert"].includes(d.course));

test("portions: servings within heads + 30%, breads at 2 a head counting packs, lines of 20 at most", () => {
  assert.equal(maxServings(4), 5);
  assert.equal(maxServings(10), 13);
  assert.equal(breadQty({ name: "Butter Naan" }, 3), 6);
  assert.equal(breadQty({ name: "Neer Dosa (4 pcs)" }, 12), 6);
  assert.equal(breadQty({ name: "Tandoori Roti" }, 20), 40);
  assert.deepEqual(splitLines([{ dishId: "a", qty: 40 }, { dishId: "b", qty: 3 }]).map((l) => l.qty), [20, 20, 3]);
  const d = (id: string, name: string, serves = 1) => ({ dish: { id, name, serves, course: "main" } as never });
  assert.ok(tooManyOfOne([{ dish: { id: "x", serves: 1 }, qty: 4 }]));
  assert.ok(!tooManyOfOne([{ dish: { id: "x", serves: 1 }, qty: 4 }], (id) => id === "x"), "a dish asked for by name may go past 3");
  for (const fill of tableFills([d("a", "Dal Makhani"), d("b", "Kadai Paneer"), d("c", "Jeera Rice"), d("e", "Pindi Chole")], 10)) {
    const s = fill.reduce((n, f) => n + f.qty, 0);
    assert.ok(s >= 10 && s <= 13, `serves ${s}`);
    for (const f of fill) assert.ok(f.qty <= 3);
  }
});

test("find: sweets by name, tikka masala is a gravy, ordinary words never become a dish", async () => {
  assert.ok(parseRequest("gulab jamun", 2).keywords.length, "gulab jamun is a food word");
  assert.equal(parseRequest("paneer tikka masala", 2).gravy, true);
  const [gj] = await say("cus_demo2", "gulab jamun");
  assert.match(gj!.options?.[0]?.dishes[0]?.name ?? "", /gulab jamun/i);
  const [dal, gravy] = await say("cus_demo2", "dal fry", "what is in the gravy?");
  // Round 27: about the dal, never a biryani pick. A kitchen's own name may say biryani ("Saffron Handi Biryani").
  const kitchens = (dal!.options ?? []).map((o) => o.restaurant.name);
  assert.doesNotMatch(kitchens.reduce((t, k) => t.split(k).join(""), gravy!.text), /biryani|My pick/i);
  const [ptm] = await say("cus_demo2", "paneer tikka masala");
  assert.doesNotMatch(mains(ptm!)[0]?.name ?? "", /chilli|biryani|pizza|roll/i);
});

test("state: position words are the cards on screen; refusals stick and come back in rejected", async () => {
  // Round 27: ask about a card that really is cheaper than the first (which one it is depends on the menu).
  const [burgers] = await say("cus_demo2", "burger");
  assert.ok(burgers!.options && burgers!.options.length >= 3);
  const lowest = burgers!.options!.reduce((i, o, k, all) => (o.bill.grandTotalPaise < all[i]!.bill.grandTotalPaise ? k : i), 0);
  const [, cheaper] = await say("cus_demo2", "burger", `why is the ${["first", "second", "third", "fourth", "fifth"][lowest]} one cheaper?`);
  assert.match(cheaper!.text, new RegExp(`^The ${orders.getDish(burgers!.options![lowest]!.dishes[0]!.dishId)!.name} is .*less than`));
  const [b, no, again] = await say("cus_demo2", "burger", "I dont want the first one", "burger again");
  const first = b!.options![0]!.dishes[0]!.dishId;
  assert.ok(no!.rejected?.includes(first), "the turned-down dish comes back in reply.rejected");
  for (const o of [...(no!.options ?? []), ...(again!.options ?? [])]) assert.ok(!o.dishes.some((d) => d.dishId === first), "a turned-down dish never comes back");
  const [, none] = await say("cus_demo2", "burger", "none of these");
  assert.match(none!.text, /^None of those/);
});

test("state: ask when unsure; never an unrelated confident pick", async () => {
  const [m] = await say("cus_demo2", "just medium");
  assert.ok(!m!.options?.length);
  assert.match(m!.text, /\?/);
  const [, pp] = await say("cus_demo2", "dinner for 4 under 1500, two of us are veg", "what does that come to per person?");
  assert.match(pp!.text, /in total for 4/); // round 31 (decision 0028): "in total"
  assert.doesNotMatch(pp!.text, /My pick/);
});

test("edits: the reply names exactly what changed; breads feed the table; an add never swaps the kitchen", async () => {
  const [, two] = await say("cus_demo2", "veg steamed momos for 3", "make it 2 plates");
  assert.match(two!.text, /Now 2 ×.*was 3/);
  const [, , naan] = await say("cus_demo2", "dal makhani", "make it for 3", "add naan");
  // Round 29b: with breads priced as breads the dal card for 3 already carries 6 naan; then nothing is added.
  assert.match(naan!.text, /Added 6 ×|^Already on it\. Now 6 × /);
  const [pizza, gb] = await say("cus_demo2", "pizza for 2", "add garlic bread");
  const kitchen = pizza!.options![0]!.restaurant.id;
  for (const o of gb!.options ?? []) assert.equal(o.restaurant.id, kitchen, "same kitchen");
  assert.doesNotMatch(gb!.text, /Jain/);
});

test("groups: a table of 10 gets a few dishes that feed it, never 10 of one; 20 rotis per line at most", async () => {
  const [p] = await say("cus_demo2", "party for 10 veg, under 2500");
  assert.ok(p!.options?.length, p!.text);
  for (const o of p!.options!) {
    const ms = o.dishes.map((d) => ({ d: orders.getDish(d.dishId)!, qty: d.qty })).filter((x) => x.d.course !== "bread");
    for (const x of ms) assert.ok(x.qty <= 3, `${x.qty} × ${x.d.name}`);
    const s = ms.reduce((n, x) => n + x.d.serves * x.qty, 0);
    assert.ok(s >= 10 && s <= 13, `serves ${s}`);
  }
  const [big] = await say("cus_demo", "dal makhani for 20");
  for (const o of big!.options ?? []) for (const d of o.dishes) assert.ok(d.qty <= 20);
});

test("either and pairs: 'biryani or pizza' is one of each; two dishes 'together' come from one kitchen", async () => {
  const [e] = await say("cus_demo2", "biryani or pizza tonight? I cant decide");
  const names = (e!.options ?? []).flatMap((o) => o.dishes.map((d) => d.name.toLowerCase()));
  assert.ok(names.some((n) => n.includes("biryani")) && names.some((n) => n.includes("pizza")));
  const [t] = await say("cus_demo2", "Hakka noodles and chilli chicken together");
  const hero = t!.options![0]!;
  assert.ok(hero.dishes.some((d) => /noodles/i.test(d.name)) && hero.dishes.some((d) => /chilli chicken/i.test(d.name)));
});

test("safety answer: the thread follows the safe list, so 'Show more' is about it, not the dish turned down", async () => {
  const [, safe, more] = await say("cus_demo2", "butter chicken", "is it safe for a nut allergy?", "show 3 more");
  if (!safe!.options?.length) return; // nothing safe near: nothing to follow
  assert.doesNotMatch((safe!.suggestions ?? []).join(" "), /butter chicken/i);
  assert.doesNotMatch(more!.text, /butter chickens/i);
  for (const o of more!.options ?? []) for (const d of o.dishes) assert.ok(!orders.getDish(d.dishId)!.allergens.some((a) => a === "tree_nut" || a === "peanut"), d.name);
});
