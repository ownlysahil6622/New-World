// Round 18 review: the web lays out a reply with reply.pick as the hero, and an answer with its own pick is
// never appended as a "more" batch.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AgentReply, OptionCard } from "@newworld/orders/types";
import { inDisplayOrder, isOwnAnswer } from "../app/chat/display.ts";

const card = (id: string) => ({ optionId: id }) as unknown as OptionCard;

test("hero swap wire order (fresh card first) is shown pick first, then runnerUps", () => {
  const r: AgentReply = { text: "No Kanda Bhaji Burger, then. I'd go with B.", options: [card("fresh"), card("B"), card("C")], pick: "B", runnerUps: ["C", "fresh"] };
  assert.deepEqual(inDisplayOrder(r).options!.map((c) => c.optionId), ["B", "C", "fresh"]);
  // Cards not in runnerUps keep their place after them; a reply already in order is returned as is.
  const r2: AgentReply = { text: "", options: [card("fresh"), card("B"), card("C")], pick: "B", runnerUps: ["C"] };
  assert.deepEqual(inDisplayOrder(r2).options!.map((c) => c.optionId), ["B", "C", "fresh"]);
  const r3: AgentReply = { text: "", options: [card("A"), card("B")], pick: "A", runnerUps: ["B"] };
  assert.equal(inDisplayOrder(r3), r3);
  const r4: AgentReply = { text: "", options: [card("A"), card("B")] };
  assert.equal(inDisplayOrder(r4), r4, "no pick: wire order");
});

test("a search reply in an existing thread is its own answer; a real batch is not", () => {
  assert.equal(isOwnAnswer({ text: "Yes, 22 paneer burgers near you.", options: [card("A")], pick: "A" }), true);
  assert.equal(isOwnAnswer({ text: "Here are 5 veg burgers.", options: [card("A")], count: 5 } as AgentReply), true);
  assert.equal(isOwnAnswer({ text: "3 more burgers.", options: [card("A")], more: { requested: 3, added: 3, totalNearby: 9 } } as AgentReply), false);
  assert.equal(isOwnAnswer({ text: "It's already gone. Here are 3 more: try A.", options: [card("A")], more: { requested: 3, added: 3, totalNearby: 9 } } as AgentReply), false);
});
