// Card edits in chat ("less spicy", "cheaper") reach the order service's taste learner.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent, type TurnLog } from "../src/index.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { mockClaude, rulesLikeHandler } from "../evals/mock-claude.ts";

for (const mode of ["rules", "claude"] as const) {
  test(`${mode}: 'less spicy' twice moves the visible spice level one step, with the reason`, async () => {
    const orders = createFakeOrdersService();
    const logs: TurnLog[] = [];
    const agent = createAgent(orders, { mode, client: mockClaude(rulesLikeHandler).client, onTurn: (l) => logs.push(l) });
    const say = (text: string, conversationId?: string) => agent.handleTurn({ customerId: "cus_demo", conversationId, input: { type: "text", text } });
    const r1 = await say("dinner for two under 900, medium spicy");
    await say("less spicy", r1.conversationId);
    assert.equal(logs.at(-1)!.tasteSignal, "less_spicy");
    assert.equal(orders.getCustomer("cus_demo")!.tasteProfile.spiceLevel, 2, "one edit is not a pattern");
    const r2 = await say("dinner for two under 900, medium spicy");
    await say("less spicy", r2.conversationId);
    const view = orders.getTasteInsights("cus_demo");
    assert.equal(view.profile.spiceLevel, 1);
    assert.equal(view.learned[0]?.change, "Usual spice: medium → mild");
    assert.equal(view.profile.diet, "non_veg", "diet untouched");
  });
}

test("a plain new request sends no taste signal", async () => {
  const orders = createFakeOrdersService();
  const logs: TurnLog[] = [];
  const agent = createAgent(orders, { mode: "rules", onTurn: (l) => logs.push(l) });
  await agent.handleTurn({ customerId: "cus_demo", input: { type: "text", text: "cheapest biryani" } });
  assert.equal(logs.at(-1)!.tasteSignal, undefined);
});
