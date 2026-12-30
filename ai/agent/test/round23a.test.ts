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
  // r37: up to 6 cards now, so the ordinal list goes to "sixth"; the answer is about that card (its name), any wording.
  const [, cheaper] = await say("cus_demo2", "burger", `why is the ${["first", "second", "third", "fourth", "fifth", "sixth"][lowest]} one cheaper?`);
  assert.match(cheaper!.text, new RegExp(orders.getDish(burgers!.options![lowest]!.dishes[0]!.dishId)!.name));
  const [b, no, again] = await say("cus_demo2", "burger", "I dont want the first one", "burger again");
  const first = b!.options![0]!.dishes[0]!.dishId;
  assert.ok(no!.rejected?.includes(first), "the turned-down dish comes back in reply.rejected");
  for (const o of [...(no!.options ?? []), ...(again!.options ?? [])]) assert.ok(!o.dishes.some((d) => d.dishId === first), "a turned-down dish never comes back");
  // r37: no fixed "None of those" opener; the behaviour is that nothing shown comes back.
  const [shown, none] = await say("cus_demo2", "burger", "none of these");
  const seen = new Set((shown!.options ?? []).flatMap((o) => o.dishes.map((d) => d.dishId)));
  for (const o of none!.options ?? []) for (const d of o.dishes) assert.ok(!seen.has(d.dishId), `${d.name} came back after 'none of these'`);
  assert.equal(none!.confirmation, undefined);
});

test("state: ask when unsure; never an unrelated confident pick", async () => {
  const [m] = await say("cus_demo2", "just medium");
  assert.ok(!m!.options?.length);
  assert.match(m!.text, /\?/);
  // r37: the per-person split of a dinner for 4 was a group cart (cut); the 'just medium' check stays.
});

test("edits: a quantity change is that card at the new quantity; an add never swaps the kitchen", async () => {
  // r37: one dish per card; "make it 2 plates" is 2 of the lead card (no "Now 2 × … was 3" wording).
  // Breads sized for the table were a group feature (cut).
  const [momos, two] = await say("cus_demo2", "veg steamed momos for 3", "make it 2 plates");
  const lead = momos!.options![0]!.dishes[0]!.dishId;
  const qty = two!.confirmation?.lines.find((l) => l.dishId === lead)?.qty ?? two!.options?.[0]?.dishes.find((d) => d.dishId === lead)?.qty;
  assert.equal(qty, 2, two!.text);
  const [pizza, gb] = await say("cus_demo2", "pizza for 2", "add garlic bread");
  const kitchen = pizza!.options![0]!.restaurant.id;
  assert.ok(gb!.options?.length, gb!.text);
  for (const o of gb!.options ?? []) assert.equal(o.restaurant.id, kitchen, `same kitchen: ${o.restaurant.name}`);
  assert.doesNotMatch(gb!.text, /Jain/);
});

test("either and pairs: 'biryani or pizza' is one of each; two dishes 'together' come from one kitchen", async () => {
  const [e] = await say("cus_demo2", "biryani or pizza tonight? I cant decide");
  const names = (e!.options ?? []).flatMap((o) => o.dishes.map((d) => d.name.toLowerCase()));
  assert.ok(names.some((n) => n.includes("biryani")) && names.some((n) => n.includes("pizza")));
  const [t] = await say("cus_demo2", "Hakka noodles and chilli chicken together");
  // r37: one dish per card, so the pair is two cards: a noodles card and a chilli chicken card, from one kitchen.
  const cards = t!.options ?? [];
  const noodles = cards.find((o) => o.dishes.some((d) => /noodles/i.test(d.name)));
  const cc = cards.find((o) => o.dishes.some((d) => /chilli chicken/i.test(d.name) && !/noodles/i.test(d.name)));
  assert.ok(noodles && cc, t!.text);
  assert.equal(noodles!.restaurant.id, cc!.restaurant.id, "together: one kitchen");
});

test("safety answer: the thread follows the safe list, so 'Show more' is about it, not the dish turned down", async () => {
  const [, safe, more] = await say("cus_demo2", "butter chicken", "is it safe for a nut allergy?", "show 3 more");
  if (!safe!.options?.length) return; // nothing safe near: nothing to follow
  assert.doesNotMatch((safe!.suggestions ?? []).join(" "), /butter chicken/i);
  assert.doesNotMatch(more!.text, /butter chickens/i);
  for (const o of more!.options ?? []) for (const d of o.dishes) assert.ok(!orders.getDish(d.dishId)!.allergens.some((a) => a === "tree_nut" || a === "peanut"), d.name);
});
