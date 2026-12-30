// Carmack (Steve's ask): one language per reply line, the language of the customer's latest message. reply.ts joins
// a filter lead to the one card that fits ("…, and only one fits: …"); that join follows the reply's language.
// The allergy note ("Left out anything with …") is added later by index.ts and is not checked here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import type { OrdersService } from "@newworld/orders/types";

const NOW = new Date("2026-12-23T09:30:00+05:30");
const { createOrdersService } = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => OrdersService };

async function chat(customerId: string, ...texts: string[]) {
  const orders = createOrdersService({ now: () => NOW.getTime() });
  const agent = createAgent(orders, { mode: "rules", now: () => NOW, onTurn: () => {} });
  let conv: string | undefined;
  const out = [];
  for (const text of texts) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    out.push(r.reply);
  }
  return out;
}
// The reply minus the allergy note (index.ts adds it after the line is built).
const body = (t: string) => t.replace(/\s*Left out anything with [^.]+\./g, "");
const ENGLISH_JOIN = /\b(?:and only one fits|Only one \w+ fits|Shall I get it|Which one|Which would you like|I'd start with|is also good|close behind|is a good pick)\b/;
const HINGLISH_JOIN = /\b(?:aur bas ek|Bas ek mila|Mangwa doon|kaunsa|accha rahega|dekho)\b/i;

test("a Hinglish correction under a budget is one Hinglish line (never 'Sab ₹90 tak, and only one fits')", async () => {
  for (const cus of ["cus_demo", "cus_demo2"]) {
    const [, r] = await chat(cus, "plain dosa under 90", "galat, masala dosa chahiye tha");
    assert.ok(r!.options?.length, r!.text);
    assert.doesNotMatch(body(r!.text), ENGLISH_JOIN, `${cus}: ${r!.text}`);
  }
});

test("the same correction in English is one English line", async () => {
  for (const cus of ["cus_demo", "cus_demo2"]) {
    const [, r] = await chat(cus, "plain dosa under 90", "sorry, I wanted masala dosa");
    assert.ok(r!.options?.length, r!.text);
    assert.doesNotMatch(body(r!.text), HINGLISH_JOIN, `${cus}: ${r!.text}`);
  }
});
