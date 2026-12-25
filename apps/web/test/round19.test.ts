// Round 19 (decision 0014, research 0008 items 11-13): order by conversation up to the PIN, count words that
// stay true, and a turn that waits for the end of the sentence. Pure helpers the chat screen uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikePin, maskPin, payIntent, planAct, upiStartStep, type ActBill, type ActCard } from "../app/chat/act.ts";
import { otherPicksLabel, plural, showMoreLabel } from "../app/chat/counts.ts";
import { endOfTurnMs, SILENCE_MS, soundsUnfinished, UNFINISHED_MS } from "../app/chat/turnend.ts";

const now = Date.parse("2026-12-25T12:00:00Z");
const cards: ActCard[] = [
  { msgId: "m1", optionId: "o1" },
  { msgId: "m1", optionId: "o2" },
  { msgId: "m2", optionId: "o3", closed: true },
];
const bill = (b: Partial<ActBill> = {}): ActBill => ({ id: "b1", state: "default", open: true, confirmByMs: now + 60_000, ...b });

test("act order opens the bill for exactly that card (what its Order tap does)", () => {
  assert.deepEqual(planAct({ kind: "order", optionId: "o2" }, { cards, now }), { do: "order", msgId: "m1", optionId: "o2" });
  assert.deepEqual(planAct({ kind: "order", optionId: "zz" }, { cards, now }), { do: "nothing", why: "no_card" });
  assert.deepEqual(planAct({ kind: "order", optionId: "o3" }, { cards, now }), { do: "nothing", why: "card_closed" });
});

test("act pay with an app on a fresh open bill: the Pay tap, and the UPI sheet opens at the PIN step", () => {
  const plan = planAct({ kind: "pay", app: "A" }, { cards, bill: bill(), now });
  assert.deepEqual(plan, { do: "pay", billId: "b1", app: "A" });
  assert.equal(upiStartStep(plan.do === "pay" ? plan.app : undefined), "pin");
  // No app named: the sheet opens at the app list.
  const plain = planAct({ kind: "pay" }, { cards, bill: bill(), now });
  assert.deepEqual(plain, { do: "pay", billId: "b1", app: undefined });
  assert.equal(upiStartStep(undefined), "app");
});

test("act pay never pays a stale or folded bill: it is priced again first; no bill, paid or busy does nothing", () => {
  assert.deepEqual(planAct({ kind: "pay", app: "B" }, { cards, bill: bill({ open: false }), now }), { do: "reopen", billId: "b1" });
  assert.deepEqual(planAct({ kind: "pay" }, { cards, bill: bill({ confirmByMs: now - 1 }), now }), { do: "reopen", billId: "b1" });
  assert.deepEqual(planAct({ kind: "pay" }, { cards, bill: bill({ state: "expired" }), now }), { do: "reopen", billId: "b1" });
  assert.deepEqual(planAct({ kind: "pay" }, { cards, bill: null, now }), { do: "nothing", why: "no_bill" });
  assert.deepEqual(planAct({ kind: "pay" }, { cards, bill: bill({ state: "paid" }), now }), { do: "nothing", why: "no_bill" });
  assert.deepEqual(planAct({ kind: "pay" }, { cards, bill: bill({ state: "paying" }), now }), { do: "nothing", why: "busy" });
  assert.deepEqual(planAct({ kind: "pay" }, { cards, bill: bill({ requoting: true }), now }), { do: "nothing", why: "busy" });
});

test("pay words read locally while a bill is open", () => {
  assert.deepEqual(payIntent("Pay with app A"), { app: "A" });
  assert.deepEqual(payIntent("pay using UPI app b."), { app: "B" });
  assert.deepEqual(payIntent("use C"), { app: "C" });
  assert.deepEqual(payIntent("app a"), { app: "A" });
  assert.deepEqual(payIntent("Pay"), {});
  assert.deepEqual(payIntent("pay with UPI"), {});
  assert.deepEqual(payIntent("okay pay now"), {});
  assert.equal(payIntent("paneer burger under 200"), null);
  assert.equal(payIntent("pay less than 200 for biryani"), null);
});

test("a PIN said or typed in the chat is recognised so it is never used or shown", () => {
  assert.equal(looksLikePin("1234"), true);
  assert.equal(looksLikePin("1 2 3 4"), true);
  assert.equal(looksLikePin("my pin is 4321"), true);
  assert.equal(looksLikePin("biryani under 200"), false);
  assert.equal(looksLikePin("2 biryanis"), false);
});

test("count labels: the heading counts what is visible now; the button names what it adds", () => {
  // Before "Show more": hero + 2 rows, 3 more in hand.
  assert.equal(otherPicksLabel(2), "2 other picks");
  assert.equal(showMoreLabel(3, "burger"), "Show 3 more burgers");
  // After: the heading counts all 5 rows on screen.
  assert.equal(otherPicksLabel(2 + 3), "5 other picks");
  // Singular forms and the fallback noun.
  assert.equal(otherPicksLabel(1), "1 other pick");
  assert.equal(showMoreLabel(1, "burger"), "Show 1 more burger");
  assert.equal(showMoreLabel(2, ""), "Show 2 more dishes");
  assert.equal(showMoreLabel(1, undefined), "Show 1 more dish");
  assert.equal(showMoreLabel(3, "biryani"), "Show 3 more biryanis");
  assert.equal(plural(undefined, 2), "picks");
});

test("turn end: 1.8 s after the last word, 3 s when the sentence ends on an unfinished word", () => {
  assert.equal(SILENCE_MS, 1800);
  assert.equal(UNFINISHED_MS, 3000);
  assert.equal(endOfTurnMs("I want a burger under 200"), SILENCE_MS);
  for (const t of ["I want a burger under", "something veg with", "biryani and", "paneer or", "give me the", "um", "show me uh", "dal aur", "something for", "I want a", "tell me about"]) {
    assert.equal(soundsUnfinished(t), true, t);
    assert.equal(endOfTurnMs(t), UNFINISHED_MS, t);
  }
  assert.equal(soundsUnfinished("veg burger"), false);
  assert.equal(soundsUnfinished("sandwich"), false, "ends in 'and' inside a word");
  assert.equal(soundsUnfinished(""), false);
  assert.equal(soundsUnfinished("pay with app A"), false, "a UPI app name, not the article");
});

test("review: a PIN-like line is masked wherever voice shows what it heard; other lines untouched", () => {
  assert.equal(maskPin("my pin is 1234"), "my pin is ••••");
  assert.equal(maskPin("1 2 3 4"), "• • • •");
  assert.equal(maskPin("2 burgers under 200"), "2 burgers under 200");
  assert.equal(maskPin(""), "");
});
