// Round 24 (decision 0019): the offer in the chat. Pure helpers from app/chat/act.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasSentence, offerOnce, upiLine, upiStartStep } from "../app/chat/act.ts";

const q = "Shall I open the bill for the Wheat Bun Burger?";

test("knows when the line on screen already ends with the question (rules mode)", () => {
  assert.equal(hasSentence(`Try the Wheat Bun Burger from Protein Bay. 42 g protein. ${q}`, q), true);
  assert.equal(hasSentence("Try the Wheat Bun Burger from Protein Bay.", q), false);
  assert.equal(hasSentence("shall i open the bill for the wheat bun burger", q), true);
});

test("speaks the question once: appended when missing, never doubled", () => {
  assert.equal(offerOnce("Try the Wheat Bun Burger.", q), `Try the Wheat Bun Burger. ${q}`);
  assert.equal(offerOnce(`Try the Wheat Bun Burger. ${q}`, q), `Try the Wheat Bun Burger. ${q}`);
  assert.equal(offerOnce(`Try it. ${q} ${q}`, q), `Try it. ${q}`);
  assert.equal(offerOnce("", q), q);
});

test("the UPI line never asks for the PIN out loud, and an unnamed app opens at the app list", () => {
  assert.match(upiLine(), /type your pin/i);
  assert.match(upiLine("A"), /keypad/i);
  assert.equal(upiStartStep(), "app");
  assert.equal(upiStartStep("A"), "pin");
});
