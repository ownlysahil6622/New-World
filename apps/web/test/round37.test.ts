// Round 37 (decision 0033): one voice choke point, the latest build on the phone, fresh state every session.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fallbackLine, heardMoney, rupeeSign, spokenLine, spokenOr } from "../app/chat/say.ts";
import { speechOf } from "../app/chat/round31.ts";
import { isEcho } from "../app/chat/echo.ts";
import { LOOK_AFTER_MS } from "../app/chat/voice5.ts";
import { RELOADED_KEY, reloadOnce, updateAction } from "../app/update.ts";
import { KEY, VERSION, readSaved, writeSaved } from "../lib/browser/stored.ts";
import { APP_VERSION } from "../app/version.ts";

// ---------- speak(): prices as "N rupees", never a symbol, never an empty line ----------

test("spokenLine: every price form is said as N rupees", () => {
  assert.equal(spokenLine("The Masala Dosa from Vidyarthi Bhavan, ₹144."), "The Masala Dosa from Vidyarthi Bhavan, 144 rupees.");
  assert.equal(spokenLine("Under $144, rated 4 plus."), "Under 144 rupees, rated 4 plus.");
  assert.equal(spokenLine("It's Rs 99 or Rs. 120 or INR 1,250."), "It's 99 rupees or 120 rupees or 1250 rupees.");
  assert.equal(spokenLine("₹ 228 in total"), "228 rupees in total");
  assert.equal(spokenLine("144 rupees"), "144 rupees");
  assert.equal(spokenLine("₹144 rupees"), "144 rupees", "never 'rupees rupees'");
  assert.equal(spokenLine("₹119 (₹165 all in)"), "165 rupees in total", "one price, the total");
});

test("spokenLine: no $, ₹, stars, bullets or dots out loud", () => {
  const said = spokenLine("Paper Dosa · ★4.3 · ₹150\n- Ghee Roast\n- Set Dosa");
  assert.doesNotMatch(said, /[$₹★·•\n]/);
  assert.match(said, /150 rupees/);
  assert.match(said, /rated 4\.3/);
});

test("spokenLine: an empty or symbol-only line is never spoken", () => {
  assert.equal(spokenLine(""), "");
  assert.equal(spokenLine("   "), "");
  assert.equal(spokenLine(" · ✓ … "), "");
  assert.equal(spokenLine("$"), "");
});

test("spokenLine { bill }: the bill line keeps its round 31 words byte for byte", () => {
  for (const line of ["Madurai Mess. ₹228 in total. Say pay, or tap Pay.", "Udupi Krishna Tiffins. ₹1,250 in total. Say pay, or tap Pay.", "Thali House. Your credit covers it. Say place the order, or tap it."]) {
    assert.equal(spokenLine(line, { bill: true }), speechOf(line));
  }
  assert.equal(spokenLine("Madurai Mess. ₹228 in total. Say pay, or tap Pay.", { bill: true }), "Madurai Mess. two twenty-eight in total. Say pay, or tap Pay.");
});

test("spokenOr: the agent's spoken line wins only when it has words", () => {
  assert.equal(spokenOr("The thali, 228 rupees.", "screen"), "The thali, 228 rupees.");
  assert.equal(spokenOr("", "screen line"), "screen line");
  assert.equal(spokenOr("   ", "screen line"), "screen line");
  assert.equal(spokenOr(undefined, "screen line"), "screen line");
});

test("fallbackLine: a voice turn always has something to say", () => {
  assert.equal(fallbackLine("My mistake, back to thali. More on screen."), "My mistake, back to thali.");
  assert.equal(fallbackLine(""), "It's on your screen.");
  assert.equal(fallbackLine(" · "), "It's on your screen.");
  assert.ok(spokenLine(fallbackLine("")));
});

test("heardMoney: the recogniser's $ is rupees; nothing else changes", () => {
  assert.equal(heardMoney("under $200 and 4 plus"), "under ₹200 and 4 plus");
  assert.equal(heardMoney("make it under $1,000"), "make it under ₹1000");
  assert.equal(heardMoney("I asked for a thali"), "I asked for a thali");
  assert.equal(rupeeSign("Rs. 99"), "₹99");
});

test("echo guard: a quick answer that re-uses Genie's words is the customer, not an echo", () => {
  const line = "Still no thali under 200 rupees in total, rated 4 plus. Want that, or should I raise the budget a bit?";
  assert.equal(isEcho("I asked for a thali", line, 500), false, "the customer's own word 'asked' keeps the turn");
  assert.equal(isEcho("raise the budget a bit", line, 500), true, "Genie's own words still count as echo");
  assert.equal(isEcho("for a", line, 500), false, "small words alone are never an echo");
});

test("filler: only when the wait passes 2 s", () => {
  assert.equal(LOOK_AFTER_MS, 2000);
});

// ---------- The latest build on the phone ----------

const A = "aaaaaaaaaaaa";
const B = "bbbbbbbbbbbb";

test("updateAction: update only when a newer release exists, once, and never mid-chat", () => {
  assert.equal(updateAction({ current: A, latest: B, reloadedFor: null, chatStarted: false }), "update");
  assert.equal(updateAction({ current: A, latest: A, reloadedFor: null, chatStarted: false }), "none", "already the latest");
  assert.equal(updateAction({ current: A, latest: B, reloadedFor: B, chatStarted: false }), "none", "already reloaded for B: no loop");
  assert.equal(updateAction({ current: A, latest: B, reloadedFor: null, chatStarted: true }), "none", "never wipes a chat");
  assert.equal(updateAction({ current: A, latest: undefined, reloadedFor: null, chatStarted: false }), "none", "offline");
  assert.equal(updateAction({ current: undefined, latest: B, reloadedFor: null, chatStarted: false }), "none", "dev build");
  assert.equal(updateAction({ current: A, latest: "<script>", reloadedFor: null, chatStarted: false }), "none", "odd value");
  assert.equal(RELOADED_KEY, "nw.reloadedFor");
});

test("reloadOnce: controllerchange and the timeout together reload once; a started chat blocks it", () => {
  let n = 0;
  const go = reloadOnce(() => n++, () => true);
  assert.equal(go(), true);
  assert.equal(go(), false);
  assert.equal(go(), false);
  assert.equal(n, 1);
  let m = 0;
  let chat = true;
  const go2 = reloadOnce(() => m++, () => !chat);
  assert.equal(go2(), false);
  chat = false;
  assert.equal(go2(), true);
  assert.equal(m, 1);
});

// ---------- Fresh state every session ----------

test("stored: a blob saved by an earlier build (v1) is dropped; v2 keeps orders, never conversations", () => {
  assert.equal(KEY, "nw.backend.v1");
  assert.equal(VERSION, 2);
  const v1 = JSON.stringify({ v: 1, orders: { o: 1 }, conversations: [{ id: "conv_old" }], learned: { __map: [] } });
  assert.equal(readSaved(v1), undefined);
  assert.equal(readSaved(null), undefined);
  assert.equal(readSaved("{not json"), undefined);
  const blob = writeSaved({ o: 2 }, new Map([["cus_1", { x: 1 }]]));
  assert.doesNotMatch(blob, /conversations/);
  const back = readSaved<{ o: number }, Map<string, unknown>>(blob);
  assert.deepEqual(back?.orders, { o: 2 });
  assert.ok(back?.learned instanceof Map);
});

test("version label: round 37", () => {
  assert.equal(APP_VERSION, "37.0");
});

// ---------- Phone-only bugs (Julie's phone driver) ----------
import { asksAlready, offerOnce, selectsCardByName } from "../app/chat/act.ts";

test("a correction is a turn for Genie, never a card opened by name", () => {
  const names = ["Full Maharashtrian Thali"];
  const unique = ["full", "maharashtrian"];
  assert.equal(selectsCardByName("I asked for a thali", names, unique), false);
  assert.equal(selectsCardByName("thali", names, unique), false, "the request's own dish word");
  assert.equal(selectsCardByName("I said thali not that", names, unique), false);
  assert.equal(selectsCardByName("actually the maharashtrian one", names, unique), false, "a correction word");
  assert.equal(selectsCardByName("Full Maharashtrian Thali", names, unique), true, "the whole dish name");
  assert.equal(selectsCardByName("the full maharashtrian thali please", names, unique), true);
  assert.equal(selectsCardByName("the maharashtrian one", names, unique), true, "a word only this card has");
  assert.equal(selectsCardByName("open the maharashtrian", names, unique), true);
  assert.equal(selectsCardByName("the thali one", names, unique), false, "a word other cards share");
});

test("one question per reply: no closing question after a line that asks", () => {
  const q = "Shall I get the Veg Meals?";
  assert.equal(offerOnce("Shall I get the Veg Meals for 228 rupees?", q), "Shall I get the Veg Meals for 228 rupees?");
  assert.equal(offerOnce("Any of these?", "Would you like to order the Mini Meals?"), "Any of these?");
  assert.equal(offerOnce(`Shall I get it? ${q}`, q), "Shall I get it?");
  assert.equal(offerOnce("The Veg Meals is a good pick.", q), `The Veg Meals is a good pick. ${q}`);
  assert.equal(asksAlready("Biryani or dosa?"), true);
  assert.equal(asksAlready("Here they are."), false);
});
