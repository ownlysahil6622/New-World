// Round 35, Part 5 (Liang): voice, the agent side. Context mishearing fixes only when the chat state fits; unclear
// speech said back with one either/or question, never an order; "for two" vs "four" asked, never guessed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent } from "../src/index.ts";
import { fixHearing35, heardOf, trailsOff35 } from "../src/r35voice.ts";
import type { AgentReply } from "@newworld/orders/types";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const NOON = "2026-12-29T13:00:00+05:30";
function chat(at = NOON, customerId = "cus_demo2") {
  const when = new Date(at);
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => when });
  let conv: string | undefined;
  const say = async (text: string, extra: Record<string, unknown> = {}): Promise<AgentReply> => {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text, ...extra } });
    conv = r.conversationId;
    return r.reply;
  };
  return { say };
}
const qn = (t: string) => (t.match(/\?/g) ?? []).length;
const acted = (r: AgentReply) => !!(r.act || r.confirm || (r as { confirmation?: unknown }).confirmation);

test("Part 5a: mishearings are fixed only when the chat state fits, never a number or an address", () => {
  const none = { cards: false, billOpen: false, confirmOpen: false };
  const cards = { ...none, cards: true };
  const confirm = { ...cards, confirmOpen: true };
  const bill = { ...cards, billOpen: true };
  assert.equal(fixHearing35("pioneer biryani", none), "paneer biryani");
  assert.equal(fixHearing35("doll makhani with butter nan", none), "dal makhani with butter naan");
  assert.equal(fixHearing35("something spacey with roadie", none), "something spicy with roti");
  assert.equal(fixHearing35("paneer ticker without rise", none), "paneer tikka without rice");
  assert.equal(fixHearing35("wedge only", none), "veg only");
  assert.equal(fixHearing35("potato wedges", none), undefined);
  assert.equal(fixHearing35("idly", none), "idli");
  assert.equal(fixHearing35("pe", none), undefined, "pay only with a bill open");
  assert.equal(fixHearing35("pe", bill), "pay");
  assert.equal(fixHearing35("council", cards), undefined, "cancel only with a confirm or bill open");
  assert.equal(fixHearing35("council it", confirm), "cancel it");
  assert.equal(fixHearing35("guess", cards), undefined, "yes only when a yes is expected");
  assert.equal(fixHearing35("guess play sit", confirm), "yes place it");
  assert.equal(fixHearing35("auto the first one", cards), "order the first one");
  assert.equal(fixHearing35("the first won", none), undefined, "one only after a list");
  assert.equal(fixHearing35("the first won", cards), "the first one");
  assert.equal(fixHearing35("deliver to 4 pioneer road", none), undefined, "an address is never re-read");
  assert.equal(fixHearing35("four paneer biryani", cards), undefined, "a quantity is never changed");
});

test("Part 5b: a line that trails off or is only fillers is unclear; a pause or a real line is not", () => {
  for (const s of ["woh wala... hmm", "umm I want the... the", "the uh", "umm woh... woh woh", "wait what was... hmm"]) assert.ok(trailsOff35(s), s);
  for (const s of ["paneer biryani", "that one", "yes", "order the first one", "kuch spicy chahiye"]) assert.ok(!trailsOff35(s), s);
  assert.deepEqual(heardOf({ type: "text", text: "x", viaVoice: true, voiceConfidence: 0.4 }), { viaVoice: true, voiceConfidence: 0.4 });
  assert.deepEqual(heardOf({ type: "text", text: "x", viaVoice: true, voiceConfidence: 2 }), { viaVoice: true });
  assert.deepEqual(heardOf({ type: "text", text: "x" }), {});
});

test("Part 5b: unclear speech is said back with one either/or question, never an order; after two tries, tap or type", async () => {
  const { say } = chat();
  const first = await say("burger");
  assert.ok(first.options?.length);
  const a = await say("woh wala... hmm");
  assert.ok(!acted(a), a.text);
  assert.equal(qn(a.text), 1, a.text);
  assert.match(a.text, /, or |, ya /, a.text);
  const b = await say("the uh");
  assert.ok(!acted(b) && qn(b.text) === 1, b.text);
  assert.notEqual(a.text, b.text);
  const c = await say("umm woh... woh");
  assert.match(c.text, /loud|Tap or type/i, c.text);
  assert.ok(!acted(c));
});

test("Part 5b/c: a spoken yes with low confidence at the confirm is asked again, never placed", async () => {
  const { say } = chat();
  await say("paneer biryani under 200");
  const conf = await say("order the first one");
  assert.ok(conf.confirm, conf.text);
  const r = await say("yes", { viaVoice: true, voiceConfidence: 0.3 });
  // Asked again (the confirm may be said again), never moved on to payment.
  assert.ok(!r.act && !/UPI|pay/i.test(r.text), r.text);
  assert.equal(qn(r.text), 1, r.text);
  // The same yes, heard clearly, moves on (the confirm was already shown).
  const ok = await say("yes", { viaVoice: true, voiceConfidence: 0.95 });
  assert.match(ok.text, /UPI|pay/i, ok.text);
});

test("Part 5: 'for two' or 'four' by voice is asked, never guessed; typed lines are read as before", async () => {
  const v = chat();
  const r = await v.say("biryani four two", { viaVoice: true, voiceConfidence: 0.9 });
  assert.match(r.text, /two, or four/i, r.text);
  assert.ok(!acted(r));
  const t = chat();
  const typed = await t.say("biryani for two");
  assert.ok(typed.options?.length, typed.text);
});

test("Part 5: Hinglish unclear speech gets a Hinglish either/or question", async () => {
  const { say } = chat();
  await say("biryani chahiye");
  const r = await say("umm woh... woh");
  assert.match(r.text, /kaunsa|inmein|ya /i, r.text);
  assert.ok(!acted(r) && qn(r.text) === 1, r.text);
});
