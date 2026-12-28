// Round 31 (decision 0028, spec docs/design/0031-voice-agent-spec.md): one total, budgets as totals, speech without
// symbols, the confirm step after a yes, someone else's details, "take your time". Fixture replies only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  asksRecipient,
  billDeliverTo,
  budgetTotal,
  checkRecipient,
  isConfirmAsk,
  oneTotal,
  phoneDigits,
  priceWords,
  recipientSummary,
  recipientTurn,
  speechOf,
  spokenFirst,
  waitsForCustomer,
  type Reply31,
} from "../app/chat/round31.ts";
import { planAct } from "../app/chat/act.ts";

test("one price on screen: '₹119 (₹165 all in)' becomes '₹165 in total'", () => {
  assert.equal(oneTotal("It's ₹119 (₹165 all in)."), "It's ₹165 in total.");
  assert.equal(oneTotal("Masala Dosa, ₹119 (₹165 all-in), 30 min."), "Masala Dosa, ₹165 in total, 30 min.");
  assert.equal(oneTotal("₹1,250 (₹1,402 all in)"), "₹1,402 in total");
  assert.equal(oneTotal("₹356 all-in · 32–42 min"), "₹356 in total · 32–42 min");
  assert.equal(oneTotal("₹213 total, all in. Say pay."), "₹213 in total. Say pay.");
  assert.equal(oneTotal("119 rupees, 165 rupees all in."), "165 rupees in total.");
  assert.equal(oneTotal("It's ₹165 in total."), "It's ₹165 in total.", "already one price: unchanged");
  assert.equal(oneTotal("Rated 4.4, 30 min."), "Rated 4.4, 30 min.");
});

test("the 'Looking for' chip reads a budget as the total", () => {
  assert.equal(budgetTotal("under ₹200"), "under ₹200 total");
  assert.equal(budgetTotal("under ₹1,000"), "under ₹1,000 total");
  assert.equal(budgetTotal("under ₹200 all in"), "under ₹200 total");
  assert.equal(budgetTotal("under ₹200 total"), "under ₹200 total", "said once");
  assert.equal(budgetTotal("food under ₹200"), "food under ₹200", "a food-only budget stays food-only");
  assert.equal(budgetTotal("veg"), "veg");
  assert.equal(budgetTotal("for 2"), "for 2");
});

test("prices are said the way a person says them", () => {
  assert.equal(priceWords(165), "one sixty-five");
  assert.equal(priceWords(213), "two thirteen");
  assert.equal(priceWords(179), "one seventy-nine");
  assert.equal(priceWords(205), "two oh five");
  assert.equal(priceWords(200), "two hundred");
  assert.equal(priceWords(99), "ninety-nine");
  assert.equal(priceWords(40), "forty");
  assert.equal(priceWords(1200), "twelve hundred");
  assert.equal(priceWords(2000), "two thousand");
  assert.equal(priceWords(1250), "one thousand two hundred fifty");
});

test("speech never reads ₹, symbols or lists", () => {
  assert.equal(speechOf("It's ₹119 (₹165 all in)."), "It's one sixty-five in total.");
  assert.equal(speechOf("One Mini Veg Biryani, ₹213 in total, to your home in Koramangala?"), "One Mini Veg Biryani, two thirteen in total, to your home in Koramangala?");
  assert.equal(speechOf("₹356 all-in · 32–42 min · ★ 4.5"), "three fifty-six in total, 32–42 min, rated 4.5");
  assert.equal(speechOf("Options:\n- Poha\n- Upma"), "Options: Poha. Upma", "a list becomes sentences");
  assert.equal(speechOf("It's 186 rupees all in."), "It's one eighty-six in total.");
  for (const s of ["₹1,250 (₹1,402 all in) · ★ 4.1", "Top pick: X · ₹99", "• one\n• two"]) {
    const out = speechOf(s);
    assert.doesNotMatch(out, /[₹★·•]/, out);
  }
  assert.doesNotMatch(speechOf("Biryani for 2, 30 min."), /thirty|two hundred/, "only prices become words");
});

test("read-aloud speaks the agent's spoken line when there is one (two names, not three)", () => {
  const line = "Top pick: Masala Dosa. Also Poha and Upma. Want one?";
  assert.equal(spokenFirst("The Masala Dosa, or the Poha. Light or filling?", line), "The Masala Dosa, or the Poha. Light or filling?");
  assert.equal(spokenFirst(undefined, line), line);
  assert.equal(spokenFirst("  ", "₹165 in total."), "one sixty-five in total.");
});

// ---------- The confirm step (spec §3.5): follow the reply, never pre-empt it ----------

const card = { optionId: "opt_1" } as const;
const confirmQ: Reply31 = {
  text: "One Mini Veg Biryani, ₹213 in total, to your home in Koramangala?",
  spoken: "One Mini Veg Biryani, two thirteen in total, to your home in Koramangala?",
  confirm: { optionId: card.optionId, qty: 1, totalPaise: 21300, to: "Home, Koramangala" },
  suggestions: ["Yes", "Change it"],
};

test("a confirm question is not the bill: no act runs on it", () => {
  assert.equal(isConfirmAsk(confirmQ), true);
  // An old-style order act that comes with a question waits for its answer too.
  assert.equal(isConfirmAsk({ text: "One Mini Veg Biryani, ₹213 in total, to your home?", act: { kind: "order", optionId: "opt_1" } }), true);
  // Even with an act attached, the `confirm` field wins.
  assert.equal(isConfirmAsk({ ...confirmQ, act: { kind: "order", optionId: "opt_1" } }), true);
});

test("the reply that carries the bill (or the order act) opens it", () => {
  assert.equal(isConfirmAsk({ text: "Opening the bill for the Mini Veg Biryani. Tap Pay with UPI to confirm, or say \"pay\".", act: { kind: "order", optionId: "opt_1" } }), false);
  assert.equal(isConfirmAsk({ text: "Here's your bill.", confirmation: {} as never }), false);
  assert.equal(isConfirmAsk({ text: "Does that sound good?" }), false, "an offer is not a confirm question");
  // The order act itself still plans exactly what the Order tap does.
  assert.deepEqual(planAct({ kind: "order", optionId: "opt_1" }, { cards: [{ msgId: "m1", optionId: "opt_1" }], now: 0 }), { do: "order", msgId: "m1", optionId: "opt_1" });
});

test("Chat: a yes about a tapped card goes to the agent with that card as focus; Order taps stay direct", () => {
  const src = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");
  assert.match(src, /return yesToAgent\(t, hit\.c\.optionId, viaVoice\);/);
  assert.match(src, /send\(\{ type: "text", text: t, focus: \{ optionId \} \}, t\)/);
  assert.match(src, /\} else if \(confirmAsk\) \{[\s\S]{0,400}\} else if \(reply\.act && actRef\.current/, "a confirm question is checked before the act");
});

// ---------- Someone else (spec §5) ----------

test("the agent asking for someone else's address and phone shows the form", () => {
  assert.equal(asksRecipient({ text: "Sure. What's their address and phone number?", needs: "recipient" }), true);
  assert.equal(asksRecipient({ text: "Happy to send it to them. What's their address and phone number?" }), true);
  assert.equal(asksRecipient({ text: "Delivering to your home in Koramangala. Does that sound good?" }), false);
  assert.equal(asksRecipient({ text: "What's your phone?" }), false);
});

test("their details: address and a 10-digit mobile; name optional; nothing sensitive goes to the agent", () => {
  // Fake test data only.
  assert.equal(phoneDigits("+91 98765 43210"), "9876543210");
  assert.equal(phoneDigits("098765-43210"), "9876543210");
  assert.equal(phoneDigits("12345"), null);
  assert.equal(phoneDigits("1234567890"), null, "Indian mobiles start 6-9");
  const bad = checkRecipient({ address: "MG Rd", phone: "9876543210" });
  assert.equal(bad.ok, false);
  assert.equal(!bad.ok && bad.field, "address");
  const badPhone = checkRecipient({ address: "12 Test Lane, Indiranagar, Bengaluru", phone: "123" });
  assert.equal(!badPhone.ok && badPhone.field, "phone");
  const ok = checkRecipient({ name: "  Test   Person ", address: "12 Test Lane, Indiranagar, Bengaluru", phone: "98765 43210" });
  assert.ok(ok.ok);
  if (!ok.ok) return;
  assert.deepEqual(ok.value, { name: "Test Person", address: "12 Test Lane, Indiranagar, Bengaluru", phone: "9876543210" });
  const said = recipientTurn(ok.value);
  assert.equal(said, "I've added Test Person's address and phone.");
  assert.doesNotMatch(said, /Test Lane|Indiranagar|9876|3210/, "never the address or the number");
  assert.equal(recipientTurn({ address: "12 Test Lane, Indiranagar", phone: "9876543210" }), "I've added their address and phone.");
  assert.equal(recipientSummary(ok.value), "Test Person · Indiranagar, Bengaluru · phone ending 3210");
});

test("'take your time' waits for the customer", () => {
  assert.equal(waitsForCustomer({ text: "Take your time." }), true);
  assert.equal(waitsForCustomer({ text: "No rush.", wait: true }), true);
  assert.equal(waitsForCustomer({ text: "Something light, or properly filling?" }), false);
});

test("Steve: 'the second one' goes to the agent like a yes, with that card as focus", () => {
  const src = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");
  const at = src.indexOf("const n = notAPick(t) ? undefined : ordinal(t);");
  assert.ok(at > 0);
  const block = src.slice(at, at + 600);
  assert.match(block, /return yesToAgent\(t, hit\.c\.optionId, viaVoice\);/);
  assert.doesNotMatch(block, /choose\(/, "never opens the bill itself");
});

test("Steve: the bill says where a saved recipient's order goes, never the address itself", () => {
  assert.equal(billDeliverTo(null, "Koramangala"), "to Koramangala");
  assert.equal(billDeliverTo({ name: "Test Person" }, "Koramangala"), "Delivering to Test Person's address · saved on this phone");
  assert.equal(billDeliverTo({}, "Koramangala"), "Delivering to their address · saved on this phone");
  const src = readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");
  assert.match(src, /state: "paid", payment: res\.payment \}\)\);\s*clearRecipient\(\);/, "cleared after the order");
  assert.match(src, /name: "thread_start_fresh" \}\);\s*clearRecipient\(\);/, "cleared on Start fresh");
});
