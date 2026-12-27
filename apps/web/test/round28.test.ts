// Round 28: the test-mode transcript ("Copy my chat"). Pure helpers from app/chat/transcript.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTranscript, maskSensitive, withTimings, type TranscriptEnv } from "../app/chat/transcript.ts";

const env: TranscriptEnv = {
  at: new Date("2026-12-27T08:30:00Z"),
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)",
  screen: "375×812 @3x, window 375×664",
  connection: "4g, ~9.5 Mbps, 100 ms round trip",
  reader: "loaded in 1840 ms, first read 38 ms",
};

test("masks PINs, card numbers, phones, UPI ids and names; keeps prices and small numbers", () => {
  assert.equal(maskSensitive("my pin is 1234"), "my pin is [hidden]");
  assert.equal(maskSensitive("PIN 654321 please"), "PIN [hidden] please");
  assert.equal(maskSensitive("card 4111 1111 1111 1111 exp"), "card [hidden] exp");
  assert.equal(maskSensitive("4111-1111-1111-1111"), "[hidden]");
  assert.equal(maskSensitive("call 98765 43210"), "call [hidden]");
  assert.equal(maskSensitive("pay to someone@okbank"), "pay to [hidden]");
  assert.equal(maskSensitive("typed ••••"), "typed [hidden]");
  assert.equal(maskSensitive("my name is Priya Sharma, veg"), "my name is [name], veg");
  assert.equal(maskSensitive("Call me Ravi"), "Call me [name]");
  assert.equal(maskSensitive("call me on 98765 43210"), "call me on [hidden]");
  // Prices, counts and sizes stay.
  assert.equal(maskSensitive("biryani for 2 under ₹400"), "biryani for 2 under ₹400");
  assert.equal(maskSensitive("₹1,250 all in"), "₹1,250 all in");
  assert.equal(maskSensitive("₹1250 or Rs 1499"), "₹1250 or Rs 1499");
  assert.equal(maskSensitive("42 g protein, 30 min"), "42 g protein, 30 min");
  assert.equal(maskSensitive("this is for my mum"), "this is for my mum");
});

test("the transcript: header, You/App turns, cards with price and kitchen, reply times", () => {
  const text = buildTranscript(
    [
      { who: "you", text: "veg biryani under 400" },
      { who: "app", text: "Two fit.", ms: 812, cards: [{ name: "Veg Dum Biryani", pricePaise: 34900, kitchen: "Spice Route" }, { name: "Paneer Biryani", pricePaise: 125000, kitchen: "Hyderabad House" }] },
      { who: "you", text: "my upi pin is 4321" },
      { who: "app", text: "Type your PIN on the keypad.", ms: 40 },
    ],
    env,
  );
  const lines = text.split("\n");
  assert.equal(lines[0], "New World Foods (placeholder) - test chat");
  assert.match(text, /^Copied: 2026-12-27T08:30:00.000Z \(.*IST\)$/m);
  assert.match(text, /^Phone: Mozilla\/5\.0 \(iPhone/m);
  assert.match(text, /^Screen: 375×812 @3x/m);
  assert.match(text, /^Connection: 4g/m);
  assert.match(text, /^On-phone reader: loaded in 1840 ms, first read 38 ms$/m);
  assert.match(text, /^Messages sent: 2$/m);
  assert.match(text, /^Reply time: median 812 ms, slowest 812 ms$/m);
  assert.match(text, /^You: veg biryani under 400$/m);
  assert.match(text, /^App: Two fit\. {2}\[812 ms\]$/m);
  assert.match(text, /^ {2}- Veg Dum Biryani · ₹349 · Spice Route$/m);
  assert.match(text, /^ {2}- Paneer Biryani · ₹1,250 · Hyderabad House$/m);
  assert.match(text, /^You: my upi pin is \[hidden\]$/m);
  assert.ok(!text.includes("4321"), "the PIN never appears");
  assert.ok(text.endsWith("\n"));
});

test("no connection info and no reader: those header lines say so or are left out", () => {
  const text = buildTranscript([], { ...env, connection: undefined, reader: undefined });
  assert.ok(!/^Connection:/m.test(text));
  assert.match(text, /^On-phone reader: not on this build$/m);
  assert.match(text, /\(no chat yet\)/);
});

test("reply time is from the send to the first app line after it; restored lines get none", () => {
  const seenAt = [1000, 1812, 1900, undefined, 5000, 5300];
  const t = withTimings(
    [{ who: "you" }, { who: "app" }, { who: "app" }, { who: "you" }, { who: "app" }, { who: "app" }] as const,
    (i) => seenAt[i],
  );
  assert.deepEqual(t.map((x) => ("ms" in x ? x.ms : undefined)), [undefined, 812, undefined, undefined, undefined, undefined]);
});

test("a number the customer typed is hidden when the app echoes it back as a price", () => {
  const text = buildTranscript(
    [
      { who: "you", text: "call me on 98765 43210" },
      { who: "app", text: "Every pick here is under ₹98,765 all in. Also ₹382.", ms: 70 },
    ],
    env,
  );
  assert.ok(!/98,?765|43210/.test(text), text);
  assert.match(text, /^App: Every pick here is under ₹\[hidden\] all in\. Also ₹382\./m);
});

// Round 28: the promise line is hidden when the reply line already says it.
import { promiseSaidIn } from "../app/chat/promise.ts";
test("promise line not repeated when the reply already says it", () => {
  assert.equal(promiseSaidIn("These are under ₹400, veg.", "Both are veg. Checked."), true);
  assert.equal(promiseSaidIn("Try the Rajma Chawal from Punjab Di Tandoor.", "Both are veg. Checked."), false);
  assert.equal(promiseSaidIn("These are veg.", "All 3 are veg and Jain. Checked."), false);
  assert.equal(promiseSaidIn("These are veg.", "For 2 · all checked"), false);
});
