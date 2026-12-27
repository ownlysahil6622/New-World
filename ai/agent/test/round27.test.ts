// Round 27: "Start fresh" (✕) ends what was asked for, not only the thread. Owner: Steve.
// Found live: a budget and "chicken" from the last chat carried into a new request for a veg dish.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

test("start fresh clears the carried ask: a new dish request is not held to the old budget or dish", async () => {
  const evening = new Date("2026-12-23T19:30:00+05:30");
  const orders = createOrdersService({ now: () => evening.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => evening });
  const turn = async (conversationId: string | undefined, input: any) => agent.handleTurn({ customerId: "cus_demo", conversationId, input });
  let r = await turn(undefined, { type: "text", text: "bhaiya kuch chicken chahiye, rating 4 se upar, 300 ke andar" });
  const conv = r.conversationId;
  r = await turn(conv, { type: "text", text: "ha thik hai, mangwa do" });
  r = await turn(conv, { type: "start_fresh" });
  r = await turn(conv, { type: "text", text: "achari soya chaap tikka" });
  const reply = r.reply as any;
  assert.doesNotMatch(reply.text, /can't add/i);
  // The old "rating 4 se upar" no longer shapes the new request.
  assert.doesNotMatch(reply.text, /Rated \d\.\d \(sample data\)/);
  const names = (reply.options ?? []).flatMap((o: any) => o.dishes.map((d: any) => d.name));
  assert.ok(names.some((n: string) => /soya chaap/i.test(n)), `expected a soya chaap card, got ${names.join(", ")}`);
});
