// Round 30: time-of-day greeting, up to three cards per answer, and "Pay." said by voice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { greeting, greetingHello } from "../app/chat/greeting.ts";
import { keepQuestion, orderThisTarget, shownCount, voicedLine } from "../app/chat/threecards.ts";
import { payIntent, saidOnce } from "../app/chat/act.ts";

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

test("an answer shows every card it brought, up to three", () => {
  assert.equal(shownCount(0, {}), 0);
  assert.equal(shownCount(1, {}), 1);
  assert.equal(shownCount(3, {}), 3);
  assert.equal(shownCount(5, {}), 3);
  assert.equal(shownCount(5, { count: 5 }), 5);
  assert.equal(shownCount(4, { more: true }), 4);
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

test("'Order this' means the top pick unless another card was tapped", () => {
  const ids = ["hero", "b", "c"];
  assert.equal(orderThisTarget(ids), "hero");
  assert.equal(orderThisTarget(ids, "c"), "c");
  assert.equal(orderThisTarget(ids, "gone"), "hero");
  assert.equal(orderThisTarget(ids, undefined, "b"), "b");
  assert.equal(orderThisTarget(ids, "c", "b"), "c");
  assert.equal(orderThisTarget([], "c"), undefined);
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
