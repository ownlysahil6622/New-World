// Round 30: time-of-day greeting, up to three cards per answer (six from round 36), and "Pay." said by voice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { greeting, greetingHello } from "../app/chat/greeting.ts";
import { keepQuestion, MAX_SHOWN, MORE_TEXT, shownCount, tappedTarget, voicedLine } from "../app/chat/threecards.ts";
import { askMoreLabel } from "../app/chat/counts.ts";
import { barePay, payIntent, saidOnce } from "../app/chat/act.ts";

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m);

test("greeting follows the phone's clock: morning 5–11:59, afternoon 12–16:59, evening 17–4:59", () => {
  assert.equal(greeting(at(5)), "Good morning! What would you like to order today?");
  assert.equal(greetingHello(at(11, 59)), "Good morning!");
  assert.equal(greetingHello(at(12)), "Good afternoon!");
  assert.equal(greetingHello(at(16, 59)), "Good afternoon!");
  assert.equal(greeting(at(17)), "Good evening! What would you like to order today?");
  assert.equal(greetingHello(at(23, 30)), "Good evening!");
  assert.equal(greetingHello(at(0)), "Good evening!");
  assert.equal(greetingHello(at(4, 59)), "Good evening!");
});

test("an answer shows every card it brought, up to six (round 36: hero plus five rows)", () => {
  assert.equal(MAX_SHOWN, 6);
  assert.equal(shownCount(0, {}), 0);
  assert.equal(shownCount(1, {}), 1);
  assert.equal(shownCount(3, {}), 3);
  assert.equal(shownCount(5, {}), 5, "fewer than six: every one shows");
  assert.equal(shownCount(6, {}), 6);
  assert.equal(shownCount(9, {}), 6, "never more than six at once");
  assert.equal(shownCount(5, { count: 5 }), 5);
  assert.equal(shownCount(4, { more: true }), 4);
});

test("round 36: Show more asks Genie for new options; its label never promises a count it does not know", () => {
  assert.equal(MORE_TEXT, "more options");
  assert.equal(askMoreLabel("thali"), "Show more thalis");
  assert.equal(askMoreLabel(undefined), "Show more dishes");
});

test("the line keeps its closing question as a third sentence, never more", () => {
  const full = "Top pick: Masala Dosa. Also Poha and Aloo Paratha. Want one of these, or something else?";
  assert.equal(keepQuestion(full, "Top pick: Masala Dosa. Also Poha and Aloo Paratha."), full);
  assert.equal(keepQuestion("A. B. C. D?", "A. B."), "A. B.");
  assert.equal(keepQuestion("A. B.", "A. B."), "A. B.");
});

test("the voice says all three names when the line names the other two", () => {
  const line = "Top pick: Masala Dosa. Also Poha and Aloo Paratha. Want one of these, or something else?";
  assert.equal(voicedLine("Try the Masala Dosa. Want it?", line, ["Poha", "Aloo Paratha"]), line);
  assert.equal(voicedLine(undefined, line, ["Poha"]), line);
  // A spoken line that already names them, or a line that names no one else, keeps the agent's words.
  assert.equal(voicedLine("Masala Dosa, or Poha, or Aloo Paratha?", line, ["Poha", "Aloo Paratha"]), "Masala Dosa, or Poha, or Aloo Paratha?");
  assert.equal(voicedLine("Try the Masala Dosa.", "Try the Masala Dosa. It's crisp.", ["Poha"]), "Try the Masala Dosa.");
});

test("'Order this' / yes go to the tapped card on screen; nothing tapped is the agent's call", () => {
  const ids = ["hero", "b", "c"];
  assert.equal(tappedTarget(ids, "c"), "c");
  assert.equal(tappedTarget(ids), undefined);
  assert.equal(tappedTarget(ids, null), undefined);
  assert.equal(tappedTarget(ids, "gone"), undefined);
});

test("'Pay.' said by voice, once or again in the same turn, is a pay", () => {
  assert.deepEqual(payIntent("Pay."), {});
  assert.deepEqual(payIntent("Pay. Pay."), {});
  assert.deepEqual(payIntent("Pay. Pay. Pay."), {});
  assert.deepEqual(payIntent("pay now pay now"), {});
  assert.deepEqual(payIntent("Pay with app A. Pay with app A."), { app: "A" });
  assert.equal(saidOnce("pay pay pay"), "pay");
  assert.equal(saidOnce("pay less pay"), "pay less pay");
  assert.equal(payIntent("pay pay for biryani"), null);
});

test("a question or a 'no' before a bare pay is not a pay; 'no, let's pay' is", () => {
  assert.equal(payIntent("no pay"), null);
  assert.equal(payIntent("No, pay?"), null);
  assert.equal(payIntent("pay?"), null);
  assert.equal(payIntent("nope pay"), null);
  assert.deepEqual(payIntent("No, let's pay"), {});
  assert.deepEqual(payIntent("okay pay"), {});
});

test("only bare pay words skip the low-confidence check", () => {
  for (const t of ["Pay.", "Pay. Pay. Pay.", "pay now", "Ok pay", "haan pay", "pay karo", "pay kar do"]) assert.equal(barePay(t), true, t);
  for (const t of ["no pay", "No, pay", "nah pay", "pay?", "use B", "app C", "proceed", "checkout", "place the order", "pay with app A"]) assert.equal(barePay(t), false, t);
});
