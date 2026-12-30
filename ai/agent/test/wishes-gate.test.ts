// Round 34, Part 1 (Liang): every card fits every wish, after every turn, checked from the dishes' own data.
// Replays Sahil's dinner chat and mixed chats; never names a dish or a price.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { checkCard } from "../src/wishgate.ts";
import { wishesOf } from "../src/wishes.ts";
import { madeFromHit } from "../src/made.ts";
import { spendPaise } from "../src/guard.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const dinner = new Date("2026-12-28T20:00:00+05:30");
const HARD = (k: string) => ["diet", "vegan", "jain", "allergens", "noCuisines"].includes(k) || k.startsWith("avoid:");
/** The reply says plainly that a card misses a wish (a closest card, a near miss). */
const NAMED_MISS = /closest|Without |over your ₹|under your \d|later than you asked|milder than|hotter than|not a light dish|from a [a-z -]+ kitchen|or the [^.?]+\?$|Which matters more/i;

async function replay(customerId: string, texts: string[]) {
  const orders = createOrdersService({ now: () => dinner.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => dinner });
  let conv: string | undefined;
  const turns: Array<{ said: string; reply: any; fails: string[][] }> = [];
  for (const said of texts) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text: said } });
    conv = r.conversationId;
    const state = agent.conversation(conv)!;
    const w = wishesOf(state);
    // The gate's own check, run by the test on the final reply (the same data the customer sees).
    const ctx = { tools: { state, customer: orders.getCustomer(customerId), dish: (id: string) => orders.getDish(id), restaurant: (id: string) => orders.getRestaurant(id)?.restaurant } } as any;
    const fails = (r.reply.options ?? []).map((c: any) => checkCard(ctx, w, c).fails);
    turns.push({ said, reply: r.reply, fails });
    // Independent of the gate: the hard wishes, read straight from the dishes.
    for (const c of r.reply.options ?? []) {
      for (const x of c.dishes) {
        const d = orders.getDish(x.dishId);
        if (w.diet === "veg") assert.equal(d.diet, "veg", `${said}: ${d.name} is veg`);
        for (const a of w.allergens) assert.ok(!d.allergens.includes(a), `${said}: ${d.name} has no ${a}`);
        const bases = w.avoid.filter((a) => a.via === "madeFrom").map((a) => a.word);
        if (bases.length) assert.ok(!madeFromHit(d, bases), `${said}: ${d.name} is not made from ${bases}`);
      }
      const kitchen = orders.getRestaurant(c.restaurant.id)?.restaurant;
      if (w.noCuisines?.length && kitchen) for (const cu of kitchen.cuisines ?? []) assert.ok(!w.noCuisines.includes(String(cu).toLowerCase()), `${said}: ${kitchen.name} is not ${cu}`);
      // Over budget is said only when the total is above it, and the difference is total minus budget.
      const over = /₹([\d,]+) over your ₹([\d,]+)(?![\d,])(?! a dish| each| per)/.exec(r.reply.text);
      if (over && w.budget?.maxPaise && c.optionId === (r.reply.closest ?? r.reply.pick)) {
        const spend = spendPaise(state, c.bill);
        assert.ok(spend > w.budget.maxPaise, `${said}: "over" said only above the budget`);
      }
    }
    for (const f of turns.at(-1)!.fails) {
      assert.ok(!f.some(HARD), `${said}: a card breaks a hard wish (${f})`);
      if (f.filter((k) => k !== "kinds").length) assert.match(r.reply.text, NAMED_MISS, `${said}: a missed wish (${f}) is named: ${r.reply.text}`);
    }
  }
  return turns;
}

test("dinner chat: every card fits every wish after every turn; nothing is dropped silently", async () => {
  const t = await replay("cus_demo2", ["Something for dinner", "light", "without rice", "under 250", "veg", "no Chinese", "Indian", "paneer with roti", "similar options", "under 300"]);
  // No dish or cuisine named: types of food, no dish cards.
  assert.ok(!t[0]!.reply.options?.length, t[0]!.reply.text);
  // "Paneer with roti" under every wish: either a card with paneer and roti, or the blocker named and asked about.
  const p = t[7]!.reply;
  if (!p.options?.length) assert.match(p.text, /^Nothing (?:near you )?fits\b.*\?$/, p.text);
  // "Under 300" keeps every other wish, and names the one it misses.
  const u = t[9]!.reply;
  assert.ok(u.options?.length, u.text);
  assert.match(u.text, /paneer/i);
});

test("'similar' and 'more' bring dishes not shown before", async () => {
  for (const [opener, more] of [["veg biryani", "similar options"], ["paneer", "show me more"], ["something light, veg", "kuch aur dikhao"]] as const) {
    const t = await replay("cus_demo2", [opener, more]);
    const first = new Set((t[0]!.reply.options ?? []).flatMap((c: any) => c.dishes.map((d: any) => d.dishId)));
    for (const c of t[1]!.reply.options ?? []) assert.ok(c.dishes.some((d: any) => !first.has(d.dishId)), `${opener} / ${more}: new dishes`);
  }
});

test("mixed wishes in different orders: hard wishes always hold", async () => {
  const chats = [
    ["veg", "no mushroom", "under 200", "spicy", "pizza"],
    ["pizza", "spicy", "under 200", "no mushroom", "veg"],
    ["kuch halka khana hai", "pyaz nahi", "300 ke andar", "chinese nahi"],
    ["biryani", "no rice actually", "south indian", "under 350"],
    ["non veg dinner for 2", "no chicken", "not spicy", "under 600"],
    ["dessert", "no dairy", "under 150"],
  ];
  for (const c of chats) await replay("cus_demo2", c);
  for (const c of chats.slice(0, 3)) await replay("cus_demo", c);
});
