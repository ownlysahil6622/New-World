// Round 31 (decision 0028, spec docs/design/0031-voice-agent-spec.md): one total, budgets as totals, speech without
// symbols, the confirm step after a yes, "take your time"; review fixes (a swapped bill, "Pay by UPI?", no recipient). Fixture replies only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  RECIPIENT_KEY,
  answersPayMethod,
  asksPayMethod,
  billAsksPayMethod,
  billIsLatest,
  budgetTotal,
  countsSaid,
  isConfirmAsk,
  oneTotal,
  priceWords,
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
  assert.match(src, /\} else if \(confirmAsk\) \{[\s\S]{0,800}\} else if \(reply\.act && actRef\.current/, "a confirm question is checked before the act");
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

// ---------- Round 31 review (Carmack) ----------

const chatSrc = () => readFileSync(new URL("../app/chat/Chat.tsx", import.meta.url), "utf8");

// Bill A open with "Pay by UPI?", then "make it the egg biryani instead" -> "Swapped… Good to go?" (a confirm ask).
const billA = [
  { id: "m1", kind: "you", text: "yes" },
  { id: "m2", kind: "agent", rid: "r1", text: "Pay by UPI?" },
  { id: "m3", kind: "confirm" },
];
const swapped = [
  ...billA,
  { id: "m4", kind: "you", text: "make it the egg biryani instead" },
  { id: "m5", kind: "agent", rid: "r2", text: "Swapped. One Egg Biryani Box, ₹234 in total, to your home. Good to go?" },
];

test("review 1: 'pay' is handled on the phone only while the bill is the agent's latest word", () => {
  assert.equal(billIsLatest(billA, "m3"), true);
  assert.equal(billIsLatest([...billA, { id: "m4", kind: "you", text: "pay" }], "m3"), true, "the customer's own words don't count");
  assert.equal(billIsLatest([...billA, { id: "m4", kind: "agent", text: "Prices can change, so I've priced your bill again." }], "m3"), true, "a line the screen adds itself doesn't count");
  assert.equal(billIsLatest(swapped, "m3"), false, "after the swap's confirm ask, 'pay' goes to the agent");
  assert.equal(billIsLatest([...billA, { id: "m4", kind: "agent", rid: "r2", text: "About 30 minutes." }], "m3"), false, "an answer since: the agent's");
  assert.equal(billIsLatest([...billA, { id: "m4", kind: "options" }], "m3"), false);
  assert.equal(billIsLatest(billA, "nope"), false);
});

test("review 1: a confirm ask replaces every unpaid bill: folded for good, never paid, never re-opened", () => {
  const swap: Reply31 = { text: "Swapped. One Egg Biryani Box, ₹234 in total. Good to go?", confirm: { optionId: "opt_egg", qty: 1, totalPaise: 23400 } };
  assert.equal(isConfirmAsk(swap), true);
  const src = chatSrc();
  assert.match(src, /\} else if \(confirmAsk\) \{[\s\S]{0,600}replaceBills\(\);/, "the confirm ask folds the bills");
  assert.match(src, /m\.kind === "confirm" && m\.state !== "paid" && !m\.replaced \? \{ \.\.\.m, replaced: true, dismissed: true/);
  assert.match(src, /if \(m\.kind === "confirm"\) \{\s*\/\/[^\n]*\n\s*if \(m\.replaced\) continue;/, "actContext never sees a replaced bill (local 'pay', the act, the agent's bill context)");
  assert.match(src, /if \(!m \|\| m\.replaced\) return;\s*track\(\{ type: "tap", name: via === "words"/, "pay() refuses a replaced bill (the old Pay button, Try again)");
  assert.match(src, /if \(!m \|\| m\.replaced\) return;\s*track\(\{ type: "tap", name: "bill_reopen"/, "and never re-opens it");
  assert.match(src, /const billLatest = !!billNow && billIsLatest\(list, billNow\.id\);\s*if \(paying && billLatest\)/, "spoken 'pay' is local only while the bill is latest");
  assert.match(src, /barePay\(r\.text\) && b && billIsLatest\(msgsRef\.current, b\.id\)/);
  // With no live bill, a pay act from the agent plans nothing: no old bill is ever paid.
  assert.deepEqual(planAct({ kind: "pay" }, { cards: [], bill: null, now: 0 }), { do: "nothing", why: "no_bill" });
});

test("review 2: a bare yes after 'Pay by UPI?' answers the agent (it sends the UPI request)", () => {
  assert.equal(asksPayMethod("Pay by UPI?"), true);
  assert.equal(asksPayMethod("Pay by UPI, like last time?"), true);
  assert.equal(asksPayMethod("UPI se pay karein?"), true);
  assert.equal(asksPayMethod("Good to go?"), false);
  assert.equal(asksPayMethod("I've sent the request to UPI."), false);
  assert.equal(billAsksPayMethod(billA, "m3"), true);
  assert.equal(billAsksPayMethod(swapped, "m3"), false, "only while the bill is latest");
  assert.equal(billAsksPayMethod([{ id: "a", kind: "agent", rid: "r", text: "Mini Veg Biryani. ₹213 in total." }, { id: "b", kind: "confirm" }], "b"), false);
  for (const t of ["yes", "Yes.", "haan", "Haan ji", "UPI", "yes, UPI", "ok", "okay please", "by UPI", "go ahead"]) assert.equal(answersPayMethod(t), true, t);
  for (const t of ["pay", "UPI?", "yes but less spicy", "make it the egg biryani instead", "no"]) assert.equal(answersPayMethod(t), false, t);
  const src = chatSrc();
  const at = src.indexOf("answersPayMethod(t) && billAsksPayMethod(list, lastCard.id)");
  const pulse = src.indexOf("pulse: (c.pulse ?? 0) + 1");
  assert.ok(at > 0 && pulse > at, "read before the local 'pulse Pay' step");
  assert.match(src.slice(at, at + 300), /return void sendText\(t\);/);
});

test("review 3: delivery to someone else is cut: no form, no 'Delivering to …'s address', saved details wiped", () => {
  assert.equal(RECIPIENT_KEY, "nw.recipient.v1");
  const src = chatSrc();
  assert.doesNotMatch(src, /RecipientForm|asksRecipient|saveRecipient|recipientOn/);
  assert.match(src, /localStorage\.removeItem\(RECIPIENT_KEY\)/, "wiped on open");
  // Round 37: no saved transcript comes back at all (every session starts fresh), so neither can an old form.
  assert.doesNotMatch(src, /saved\.msgs/, "an old form never comes back from a saved transcript");
  const parts = readFileSync(new URL("../app/chat/parts.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(parts, /Delivering to|billDeliverTo|recipient/);
  assert.match(parts, /bill__to">to \{card\.deliverTo\.area\}/);
  const r31 = readFileSync(new URL("../app/chat/round31.ts", import.meta.url), "utf8");
  assert.doesNotMatch(r31, /Delivering to/);
});

test("review 4: the voice never reads 'x2': it says 'two'", () => {
  assert.equal(countsSaid("Egg Biryani Box x2"), "two Egg Biryani Box");
  assert.equal(countsSaid("Fish Tikka Biryani x2 + Kathal Dum Biryani x2 for 4"), "two Fish Tikka Biryani and two Kathal Dum Biryani for 4");
  assert.equal(countsSaid("2 × Veg Dum Biryani + 4 × Butter Naan"), "two Veg Dum Biryani and four Butter Naan");
  assert.equal(countsSaid("Swapped. One Egg Biryani Box x2."), "Swapped. Two Egg Biryani Box.");
  assert.equal(countsSaid("make it x3"), "make it three");
  assert.equal(countsSaid("Biryani ×2"), "two Biryani");
  assert.equal(countsSaid("a box of 4, extra spicy"), "a box of 4, extra spicy", "nothing else changes");
  for (const s of ["Paneer Tikka x2, ₹480 in total.", "Masala Dosa X2", "2x Masala Dosa", "Dosa ×3 + Idli x2"]) {
    const out = speechOf(s);
    assert.doesNotMatch(out, /\d\s*[x×]|[x×]\s?\d/i, out);
  }
});
