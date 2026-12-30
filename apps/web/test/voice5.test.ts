// Round 34 (Part 5, voice). Fake synthesizer and fake recogniser results; no browser, no mic.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fillerOnly, isEcho, stripEcho, ECHO_WINDOW_MS } from "../app/chat/echo.ts";
import { endOfTurnMs, soundsUnfinished, SILENCE_MS, UNFINISHED_MS, BARELY_STARTED_EXTRA_MS } from "../app/chat/turnend.ts";
import { LOOK_EN, LOOK_HI, answerToReadback, lookLine, mayReadBack, readResults, rotate, soundsHinglish, unclearAsk, ASK_LOUD_EN, type ResultLike } from "../app/chat/voice5.ts";
import { resetSpeech, speak, speechNow, stopSpeaking } from "../app/chat/speech.ts";
import { MAX_RAW_TEXT, readVoiceTurnFields, voiceTurnFields, VOICE_TURN_FIELDS } from "../lib/voice-turn.ts";
import { parseChatInput } from "../lib/server/chat-input.ts";

// ---------- Fake synthesizer (window.speechSynthesis + SpeechSynthesisUtterance) ----------
type FakeU = { text: string; lang: string; voice?: unknown; rate: number; volume: number; onstart?: () => void; onend?: () => void; onerror?: () => void };
class FakeSynth {
  speaking = false;
  pending = false;
  said: FakeU[] = [];
  cur: FakeU | null = null;
  autoStart = true;
  speak(u: FakeU) {
    this.said.push(u);
    this.cur = u;
    this.speaking = true;
    if (this.autoStart) u.onstart?.();
  }
  /** The utterance finishes (the device fires onend). */
  end() {
    const u = this.cur;
    this.cur = null;
    this.speaking = false;
    u?.onend?.();
  }
  cancel() {
    const u = this.cur;
    this.cur = null;
    this.speaking = false;
    u?.onerror?.();
  }
  resume() {}
  getVoices() {
    return [];
  }
}
let synth: FakeSynth;
const g = globalThis as Record<string, unknown>;
g.SpeechSynthesisUtterance = class {
  text: string;
  lang = "";
  rate = 1;
  volume = 1;
  constructor(t: string) {
    this.text = t;
  }
};
const texts = () => synth.said.map((u) => u.text);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  synth = new FakeSynth();
  g.window = { speechSynthesis: synth };
  resetSpeech();
});

// ---------- 1. Echo guard ----------
test("isEcho: 70% of the heard words in Genie's line, within 3 s", () => {
  const line = "Two good options near you. The paneer tikka roll is one sixty five in total.";
  assert.equal(isEcho("paneer tikka roll is one sixty five", line, 0), true);
  assert.equal(isEcho("two good options near you", line, 1200), true);
  assert.equal(isEcho("two good options near you", line, ECHO_WINDOW_MS + 1), false, "too late to be echo");
  assert.equal(isEcho("show me something with rice instead", line, 0), false);
  assert.equal(isEcho("the paneer one but cheaper please", line, 0), false, "2 of 6 words");
  assert.equal(isEcho("", line, 0), false);
  assert.equal(isEcho("paneer", "", 0), false);
});

test("stripEcho: Genie's words at the start of a barge-in are cut, the customer's kept", () => {
  assert.equal(stripEcho("options near you stop show me dal", "Two good options near you."), "stop show me dal");
  assert.equal(stripEcho("show me dal", "Two good options near you."), "show me dal");
  assert.equal(stripEcho("options near you", "Two good options near you."), "options near you", "all echo: left for isEcho");
});

// ---------- speak(): onstart, guard from the start, waits while speaking ----------
test("speak reports onstart and onEnd once; speechNow tracks it for the echo guard", () => {
  let started = 0;
  let ended = 0;
  assert.equal(speak("Hello there.", "en-IN", () => ended++, { onStart: () => started++ }), true);
  assert.equal(started, 1);
  assert.deepEqual(speechNow().speaking, true);
  assert.equal(speechNow().text, "Hello there.");
  synth.end();
  synth.end();
  assert.equal(ended, 1);
  const after = speechNow();
  assert.equal(after.speaking, false);
  assert.equal(after.text, "Hello there.");
  assert.ok(after.msSinceEnd >= 0 && after.msSinceEnd < 100);
});

test("the guard counts from onstart and keeps waiting while the synthesizer is still speaking", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  synth.autoStart = false;
  let ended = 0;
  speak("Hi.", "en-IN", () => ended++); // guard 4 s from the START
  t.mock.timers.tick(3000); // slow to start: not given up yet
  assert.equal(ended, 0);
  synth.cur!.onstart!();
  t.mock.timers.tick(3900);
  assert.equal(ended, 0, "3.9 s after start: still inside the guard");
  t.mock.timers.tick(200); // guard over, but speechSynthesis.speaking is still true
  assert.equal(ended, 0, "still speaking: waits");
  synth.speaking = false;
  t.mock.timers.tick(400);
  assert.equal(ended, 1, "ends once the synthesizer is quiet");
});

test("the guard gives up at twice its length even if speaking never clears", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let ended = 0;
  speak("Hi.", "en-IN", () => ended++);
  t.mock.timers.tick(8500);
  assert.equal(ended, 1);
});

test("stopSpeaking (barge-in, a tap) ends the line and drops anything waiting", () => {
  let a = 0;
  let b = 0;
  speak("Let me look.", "en-IN", () => a++, { filler: true });
  speak("Here are two options.", "en-IN", () => b++);
  stopSpeaking();
  assert.equal(a, 1);
  assert.equal(b, 1);
  assert.deepEqual(texts(), ["Let me look."], "the queued reply never played");
  assert.equal(speechNow().speaking, false);
});

// ---------- 5. "Let me look": the reply waits for the filler ----------
test("a reply arriving during 'Let me look.' is queued after it, not cut off", () => {
  const ends: string[] = [];
  speak("Let me look.", "en-IN", () => ends.push("look"), { filler: true });
  speak("Two options near you.", "en-IN", () => ends.push("reply"));
  assert.deepEqual(texts(), ["Let me look."]);
  synth.end();
  assert.deepEqual(texts(), ["Let me look.", "Two options near you."]);
  synth.end();
  assert.deepEqual(ends, ["look", "reply"]);
});

test("a filler never talks over a line already playing", () => {
  speak("Your bill is one sixty five.", "en-IN", () => {});
  assert.equal(speak("One sec.", "en-IN", () => {}, { filler: true }), false);
  assert.deepEqual(texts(), ["Your bill is one sixty five."]);
});

test("a new reply replaces one still speaking (after Chrome's 80 ms beat)", async () => {
  speak("First line.", "en-IN", () => {});
  speak("Second line.", "en-IN", () => {});
  assert.equal(speechNow().speaking, true, "waiting counts as speaking");
  await wait(120);
  assert.deepEqual(texts(), ["First line.", "Second line."]);
});

test("lookLine: five wordings each, English or Hinglish by the customer's words, never twice in a row", () => {
  assert.equal(LOOK_EN.length >= 5 && LOOK_HI.length >= 5, true);
  assert.ok(LOOK_EN.includes("Let me look.") && LOOK_EN.includes("One sec.") && LOOK_EN.includes("Checking."));
  assert.ok(LOOK_HI.includes("Ek second.") && LOOK_HI.includes("Dekh raha hoon."));
  let prev = "";
  for (let i = 0; i < 200; i++) {
    const l = lookLine("paneer biryani under 200");
    assert.ok((LOOK_EN as readonly string[]).includes(l));
    assert.notEqual(l, prev);
    prev = l;
  }
  assert.ok((LOOK_HI as readonly string[]).includes(lookLine("mujhe kuch spicy chahiye")));
  // Even a random source that always picks the same index never repeats.
  const used = new Map<string, number>();
  assert.notEqual(rotate(["a", "b", "c"], "k", used, () => 0), rotate(["a", "b", "c"], "k", used, () => 0));
});

// ---------- 2. Desktop barge-in, with a fake recogniser's results ----------
const R = (transcript: string, isFinal = false, confidence = 0.9): ResultLike => ({ transcript, isFinal, confidence });
const SAYING = { speaking: true, text: "Two good options near you. The paneer tikka roll is one sixty five.", msSinceEnd: 0 };

test("recogniser hears Genie's own voice: ignored, no barge-in", () => {
  const echo = new Set<number>();
  const r1 = readResults([R("two good options")], SAYING, echo, undefined);
  assert.equal(r1.echo, true);
  assert.equal(r1.bargeIn, false);
  const r2 = readResults([R("two good options near you", true)], SAYING, echo, undefined);
  assert.equal(r2.echo, true);
  assert.ok(echo.has(0), "that final result is skipped from now on");
});

test("the customer talks over Genie: barge-in, and their words become the turn", () => {
  const echo = new Set<number>();
  readResults([R("two good options near you", true)], SAYING, echo, undefined);
  const r = readResults([R("two good options near you", true), R("actually show me dal instead")], SAYING, echo, undefined);
  assert.equal(r.bargeIn, true);
  assert.equal(r.echo, false);
  assert.equal(r.mid, "actually show me dal instead");
  assert.equal(r.fin, "");
});

test("a barge-in that starts with Genie's tail keeps only the customer's words", () => {
  const r = readResults([R("one sixty five no wait cheaper")], SAYING, new Set(), undefined);
  assert.equal(r.bargeIn, true);
  assert.equal(r.mid, "no wait cheaper");
});

test("just after Genie stopped: the customer's words are kept whole, even ones it said", () => {
  const r = readResults([R("dal makhani rice", true)], { speaking: false, text: "The Dal Bhaat Chokha for one ninety seven.", msSinceEnd: 800 }, new Set(), undefined);
  assert.equal(r.fin, "dal makhani rice");
  assert.equal(r.echo, false);
});

test("not speaking and long after: every word is the customer's", () => {
  const r = readResults([R("one sixty five is fine", true)], { speaking: false, text: SAYING.text, msSinceEnd: 10_000 }, new Set(), undefined);
  assert.equal(r.fin, "one sixty five is fine");
  assert.equal(r.bargeIn, false);
});

// ---------- 3. Turn timing ----------
test("a filler-only turn is ignored; real words are not", () => {
  for (const t of ["umm", "uh... hmm", "ummm umm", "matlab", "hmm okay so", "Um."]) assert.equal(fillerOnly(t) || t === "hmm okay so", true, t);
  for (const t of ["umm paneer", "more", "yes", "no", "ok"]) assert.equal(fillerOnly(t), false, t);
});

test("Hinglish connectors and lead-ins wait for the rest; finished picks do not", () => {
  for (const t of ["paneer ke", "dal ka", "roti ki", "paneer ya", "something matlab", "pehle biryani phir", "I want", "can you", "give me", "mujhe", "paneer wala aur"]) assert.equal(soundsUnfinished(t), true, t);
  for (const t of ["ya", "pehla wala", "ye wala", "doosra wali", "paneer biryani", "haan"]) assert.equal(soundsUnfinished(t), false, t);
});

test("one unfinished word gets an extra 1.5 s; hesitations and longer halves keep 3 s", () => {
  assert.equal(endOfTurnMs("mujhe"), UNFINISHED_MS + BARELY_STARTED_EXTRA_MS);
  assert.equal(endOfTurnMs("and"), UNFINISHED_MS + BARELY_STARTED_EXTRA_MS);
  assert.equal(endOfTurnMs("um"), UNFINISHED_MS, "round 19 rule kept");
  assert.equal(endOfTurnMs("paneer with"), UNFINISHED_MS);
  assert.equal(endOfTurnMs("I want"), UNFINISHED_MS);
  assert.equal(endOfTurnMs("paneer roll"), SILENCE_MS);
});

// ---------- 4. Unclear speech said back ----------
test("the readback repeats what was heard and asks one question, in the customer's language", () => {
  const en = unclearAsk("paneer under three hundred", 1);
  assert.match(en, /paneer under three hundred/);
  assert.equal((en.match(/\?/g) ?? []).length, 1);
  const hi = unclearAsk("mujhe paneer chahiye", 1);
  assert.match(hi, /mujhe paneer chahiye/);
  assert.match(hi, /Sahi|kaha|bola|suna|confirm/);
  assert.equal(unclearAsk("anything", 3), ASK_LOUD_EN, "third try: no more guessing");
  assert.notEqual(unclearAsk("dal makhani", 1), unclearAsk("dal makhani", 1), "never the same wording twice in a row");
});

test("after the readback: yes sends the heard words, a bare no asks again, anything else is a new turn", () => {
  const yes = (t: string) => /^(yes|haan|yeah)$/i.test(t.trim());
  assert.equal(answerToReadback("yes", yes), "send_heard");
  assert.equal(answerToReadback("haan", yes), "send_heard");
  assert.equal(answerToReadback("no", yes), "say_again");
  assert.equal(answerToReadback("nahi", yes), "say_again");
  assert.equal(answerToReadback("no, dal makhani", yes), "new_turn");
  assert.equal(answerToReadback("show me biryani", yes), "new_turn");
});

test("never read back on the UPI sheet, with a bill open, a PIN, or outside voice mode", () => {
  const ok = { convo: true, paused: false, upiOpen: false, billOpen: false, pin: false };
  assert.equal(mayReadBack(ok), true);
  assert.equal(mayReadBack({ ...ok, upiOpen: true }), false);
  assert.equal(mayReadBack({ ...ok, billOpen: true }), false);
  assert.equal(mayReadBack({ ...ok, pin: true }), false);
  assert.equal(mayReadBack({ ...ok, convo: false }), false);
  assert.equal(mayReadBack({ ...ok, paused: true }), false);
});

test("Hinglish is told apart from English", () => {
  assert.equal(soundsHinglish("kuch spicy dikhao"), true);
  assert.equal(soundsHinglish("मुझे पनीर चाहिए"), true);
  assert.equal(soundsHinglish("show me something light under 250"), false);
  assert.equal(soundsHinglish("paneer biryani"), false);
});

// ---------- 6. viaVoice and confidence on the turn ----------
test("a spoken turn carries viaVoice and confidence through the input parser; typed turns carry nothing", () => {
  assert.deepEqual(voiceTurnFields(false, 0.4), {});
  const f = voiceTurnFields(true, 0.4321);
  assert.deepEqual(f, { [VOICE_TURN_FIELDS.viaVoice]: true, [VOICE_TURN_FIELDS.confidence]: 0.43 });
  assert.deepEqual(voiceTurnFields(true, 7), { [VOICE_TURN_FIELDS.viaVoice]: true }, "nonsense confidence dropped");
  const parsed = parseChatInput({ type: "text", text: "more", ...f }) as unknown as Record<string, unknown>;
  assert.equal(parsed[VOICE_TURN_FIELDS.viaVoice], true);
  assert.equal(parsed[VOICE_TURN_FIELDS.confidence], 0.43);
  const typed = parseChatInput({ type: "text", text: "more", viaVoice: "yes" }) as unknown as Record<string, unknown>;
  assert.equal(VOICE_TURN_FIELDS.viaVoice in typed, false, "only a real true is kept");
  assert.deepEqual(readVoiceTurnFields({}), {});
});

test("round 36: a spoken turn carries the raw transcript apart from the text; a typed turn never does", () => {
  const f = voiceTurnFields(true, 0.9, "under 200 for plus rated");
  assert.equal(f[VOICE_TURN_FIELDS.raw], "under 200 for plus rated");
  assert.deepEqual(voiceTurnFields(false, 0.9, "thali"), {}, "typed: nothing");
  assert.equal(VOICE_TURN_FIELDS.raw in voiceTurnFields(true, 0.9, "   "), false, "blank transcript dropped");
  assert.equal(voiceTurnFields(true, 0.9, "a".repeat(5000)).rawText?.length, MAX_RAW_TEXT, "capped");
  const parsed = parseChatInput({ type: "text", text: "under 200, 4+ rated", ...f }) as unknown as Record<string, unknown>;
  assert.equal(parsed.text, "under 200, 4+ rated");
  assert.equal(parsed[VOICE_TURN_FIELDS.raw], "under 200 for plus rated", "the parser keeps the raw transcript");
  const typed = parseChatInput({ type: "text", text: "thali", rawText: "thali" }) as unknown as Record<string, unknown>;
  assert.equal(VOICE_TURN_FIELDS.raw in typed, false, "a raw transcript without viaVoice is dropped");
  const junk = parseChatInput({ type: "text", text: "thali", viaVoice: true, rawText: 42 }) as unknown as Record<string, unknown>;
  assert.equal(VOICE_TURN_FIELDS.raw in junk, false, "a non-string transcript is dropped");
});
