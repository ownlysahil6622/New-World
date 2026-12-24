// Round 10: 1,000 Koramangala dishes. Every cuisine on the menu can be asked for by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { OptionCard } from "@newworld/orders/types";
import { createAgent } from "../src/index.ts";
import { understand } from "../src/language/understand.ts";

test("cuisine names the menu carries are understood as wishes", () => {
  for (const [text, kw] of [
    ["veg korean food", "korean"],
    ["something lebanese", "lebanese"],
    ["vietnamese please", "vietnamese"],
    ["mexican for dinner", "mexican"],
    ["japanese", "japanese"],
    ["bengali food", "bengali"],
    ["goan curry", "goan"],
    ["tibetan", "tibetan"],
  ] as const) {
    const r = understand(text, 2);
    assert.ok(r.keywords?.includes(kw), `${text} -> ${JSON.stringify(r.keywords)}`);
  }
});

test("a Koramangala customer asking for a new cuisine gets several real options from those kitchens", async () => {
  const { createOrdersService } = (await import("@newworld/orders")) as unknown as {
    createOrdersService: (o?: { now?: () => number }) => import("@newworld/orders").OrdersServiceImpl;
  };
  const evening = new Date("2026-12-23T19:30:00+05:30"); // pinned: kitchen hours never make this flaky
  const orders = createOrdersService({ now: () => evening.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => evening });
  const cuisinesOf = new Map<string, string[]>();
  for (const [text, cuisine] of [
    ["korean food", "korean"],
    ["lebanese", "lebanese"],
    ["vietnamese", "vietnamese"],
    ["mezze", "lebanese"],
    ["sushi", "japanese"],
  ] as const) {
    orders.reset();
    const r = await agent.handleTurn({ customerId: "cus_demo2", input: { type: "text", text } });
    const cards = (r.reply.options ?? []) as OptionCard[];
    assert.ok(cards.length >= 2, `${text}: ${cards.length} options`);
    for (const c of cards) {
      if (!cuisinesOf.has(c.restaurant.id)) cuisinesOf.set(c.restaurant.id, orders.getRestaurant(c.restaurant.id)!.restaurant.cuisines);
      assert.ok(cuisinesOf.get(c.restaurant.id)!.some((x) => x.includes(cuisine) || (cuisine === "lebanese" && x === "middle eastern")), `${text}: ${c.restaurant.name} is ${cuisinesOf.get(c.restaurant.id)}`);
      // cus_demo2 is allergic to shellfish: never offered.
      for (const l of c.dishes) assert.ok(!orders.getDish(l.dishId)!.allergens.includes("shellfish"), `${text}: ${l.name} has shellfish`);
    }
  }
});
