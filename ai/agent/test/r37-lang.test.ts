// Round 37 (Carmack, via Steve): the reply's language. Owner: Liang.
// 1. The allergy line is Hinglish in a Hinglish reply ("Shellfish wali cheezein hata di hain."), English otherwise.
// 2. English filter words ("under 90") are an English signal in a Hinglish chat; neutral words keep the chat's language.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgent, leftOutHi } from "../src/index.ts";
const { createOrdersService } = (await import("@newworld/orders")) as any;

const lunch = new Date("2026-12-29T13:30:00+05:30");
function at(when: Date) {
  const orders = createOrdersService({ now: () => when.getTime() });
  const agent = createAgent(orders, { mode: "rules", onTurn: () => {}, now: () => when });
  return async (customerId: string, ...texts: string[]) => {
    let conv: string | undefined;
    const out: any[] = [];
    for (const text of texts) {
      const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
      conv = r.conversationId;
      out.push(r.reply);
    }
    return out;
  };
}
const chat = at(lunch);
const HINGLISH = /\b(?:hai|hain|kaunsa|chalega|dekho|bhi|ya|mein|pehle|phir)\b/i;

test("leftOutHi: the line in Hinglish only when the chat and the reply are Hinglish", () => {
  const hi = { text: "Paneer Dosa accha rahega. Left out anything with peanuts and tree nuts. Kaunsa chalega?", spoken: "Paneer Dosa accha rahega. Left out anything with peanuts and tree nuts. Kaunsa chalega?", filtered: "Left out anything with peanuts and tree nuts." };
  const r = leftOutHi(hi, true);
  assert.equal(r.text, "Paneer Dosa accha rahega. Peanuts aur nuts wali cheezein hata di hain. Kaunsa chalega?");
  assert.doesNotMatch(r.spoken!, /Left out/);
  assert.equal(r.filtered, "Peanuts aur nuts wali cheezein hata di hain.");
  // An English reply keeps the English line, even in a chat that was Hinglish before.
  const en = { text: "The Paneer Dosa is a good pick. Left out anything with peanuts. Which one sounds good?" };
  assert.equal(leftOutHi(en, true).text, en.text);
  assert.equal(leftOutHi(hi, false).text, hi.text);
});

test("A Hinglish reply with cards says the allergy line in Hinglish; an English one in English", async () => {
  const [h] = await chat("cus_demo2", "dosa chahiye");
  assert.ok(h.options?.length, h.text);
  assert.match(h.text, HINGLISH);
  assert.doesNotMatch(h.text, /Left out anything with/, h.text);
  assert.match(h.text, /wali cheezein hata di hain\./, h.text);
  const [e] = await chat("cus_demo2", "I want a dosa");
  assert.match(e.text, /Left out anything with shellfish\./, e.text);
  assert.doesNotMatch(e.text, /cheezein/);
});

test("'under 90' is English in a Hinglish chat; a neutral dish name keeps Hinglish", async () => {
  const r = await chat("cus_demo2", "dosa chahiye", "masala dosa under 90");
  assert.doesNotMatch(r[1].text, /\b(?:hai|hain|kaunsa|chalega|dekho|mein|tak|sirf)\b/i, r[1].text);
  assert.match(r[1].text, /\b(?:under|fits|Shall I|Which)\b/, r[1].text);
  const n = await chat("cus_demo2", "dosa chahiye", "paneer dosa");
  assert.match(n[1].text, HINGLISH, n[1].text);
});
