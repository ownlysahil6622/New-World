// Round 34 (Part 5, voice): pure pieces the chat screen and voice.ts use. Unit-tested in test/voice5.test.ts.
import { isEcho, stripEcho } from "./echo.ts";

// ---------- Language ----------

const HINGLISH = /\b(hai|hain|kya|kuch|mujhe|muje|chahiye|chaiye|nahi|nahin|nai|wala|wali|karo|kar|dikhao|dikha|bhi|aur|accha|achha|thoda|haan|ji|yaar|mera|meri|kaun|kaunsa|abhi|batao|bata|lena|dena|khana|hoon|hun)\b/i;

/** True when the customer spoke Hinglish (or Hindi): two Hinglish words, or Devanagari. */
export function soundsHinglish(text: string): boolean {
  if (/[\u0900-\u097F]/.test(text)) return true;
  const hits = (text.toLowerCase().match(new RegExp(HINGLISH.source, "gi")) ?? []).length;
  return hits >= 2 || (hits === 1 && text.trim().split(/\s+/).length <= 3);
}

// ---------- Rotating wordings: never the same one twice in a row ----------

/** Picks one wording; never the index used last time for this list (kept per list key). */
export function rotate(list: readonly string[], key: string, lastUsed: Map<string, number>, rnd: () => number = Math.random): string {
  if (list.length === 1) return list[0]!;
  const prev = lastUsed.get(key);
  let i = Math.floor(rnd() * list.length) % list.length;
  if (i === prev) i = (i + 1) % list.length;
  lastUsed.set(key, i);
  return list[i]!;
}

/** Item 5: said once per turn when a reply takes over LOOK_AFTER_MS (voice mode only). */
export const LOOK_EN = ["Let me look.", "One sec.", "Checking.", "Just a moment.", "Looking now."] as const;
export const LOOK_HI = ["Ek second.", "Dekh raha hoon.", "Ruko, dekhta hoon.", "Bas ek second.", "Abhi dekhta hoon."] as const;
/** How long a reply may take before Genie says one of the lines above. Round 37 (Sahil): only past 2 s. */
export const LOOK_AFTER_MS = 2000;

const used = new Map<string, number>();

export function lookLine(heard: string, rnd?: () => number): string {
  return soundsHinglish(heard) ? rotate(LOOK_HI, "look-hi", used, rnd) : rotate(LOOK_EN, "look-en", used, rnd);
}

// ---------- Item 4: unclear speech, said back with one question ----------

const ASK_EN = ["I heard “{t}”. Is that right?", "Did you say “{t}”?", "I think you said “{t}”. Right?", "Just checking: “{t}”?", "“{t}”, is that what you said?"] as const;
const ASK_HI = ["Maine suna “{t}”. Sahi hai?", "Aapne kaha “{t}”?", "“{t}”, yahi bola na?", "Bas confirm kar raha hoon: “{t}”?", "“{t}”, sahi suna maine?"] as const;
/** After two unclear tries in a row: one plain way out, no third guess. */
export const ASK_LOUD_EN = "It's loud there. Tap or type it.";
export const ASK_LOUD_HI = "Yahan shor hai. Tap karo ya type karo.";
/** The customer said no to the readback. */
const AGAIN_EN = ["Okay, say it again.", "Sorry, once more?", "Got it wrong. Say it again?"] as const;
const AGAIN_HI = ["Theek hai, phir se bolo.", "Sorry, ek baar aur?", "Galat suna. Phir se bolo?"] as const;

/** The readback: what was heard, in quotes, and one yes/no question. Long text is cut to its last 8 words. */
export function unclearAsk(heard: string, tries: number, rnd?: () => number): string {
  const hi = soundsHinglish(heard);
  if (tries >= 3) return hi ? ASK_LOUD_HI : ASK_LOUD_EN;
  const w = heard.trim().replace(/[.?!।]+$/u, "").split(/\s+/);
  const t = w.length > 8 ? `…${w.slice(-8).join(" ")}` : w.join(" ");
  return (hi ? rotate(ASK_HI, "ask-hi", used, rnd) : rotate(ASK_EN, "ask-en", used, rnd)).replace("{t}", t);
}

export function againLine(heard: string, rnd?: () => number): string {
  return soundsHinglish(heard) ? rotate(AGAIN_HI, "again-hi", used, rnd) : rotate(AGAIN_EN, "again-en", used, rnd);
}

const NO = /^(no|nope|nah|na|nahi|nahin|nai|galat|wrong|not that|no no|nahi nahi|नहीं|ना)$/i;
/** A bare "no" to the readback (anything longer is a new turn). */
export const isBareNo = (t: string) => NO.test(t.trim().toLowerCase().replace(/[,.!?।]/g, "").replace(/\s+/g, " "));

/** What to do with words heard while a readback ("Did you say …?") waits for an answer. */
export function answerToReadback(text: string, isYes: (t: string) => boolean): "send_heard" | "say_again" | "new_turn" {
  if (isYes(text)) return "send_heard";
  if (isBareNo(text)) return "say_again";
  return "new_turn";
}

/** May the readback be spoken? Never on the UPI sheet, never with a bill open, never for a PIN; voice mode only. */
export function mayReadBack(c: { convo: boolean; paused: boolean; upiOpen: boolean; billOpen: boolean; pin: boolean }): boolean {
  return c.convo && !c.paused && !c.upiOpen && !c.billOpen && !c.pin;
}

// ---------- Item 1: reading recognition results while Genie speaks (desktop barge-in) ----------

export interface ResultLike {
  isFinal: boolean;
  transcript: string;
  confidence: number;
}

export interface ReadResults {
  fin: string;
  mid: string;
  low: number | undefined;
  /** Every heard word so far is Genie's own (ignore this event: no words shown, no turn timer). */
  echo: boolean;
  /** The customer is talking over Genie: stop speaking. */
  bargeIn: boolean;
}

/**
 * One recognition event, read against what Genie is saying. Final results that are Genie's own words are added to
 * `echoFinals` (by index) and skipped from then on. The leading echo is cut from what the customer said.
 */
export function readResults(
  results: readonly ResultLike[],
  speech: { speaking: boolean; text: string; msSinceEnd: number },
  echoFinals: Set<number>,
  lowStart: number | undefined,
): ReadResults {
  let fin = "";
  let mid = "";
  let low = lowStart;
  const guard = speech.speaking || speech.msSinceEnd <= 3000;
  results.forEach((r, i) => {
    if (echoFinals.has(i)) return;
    if (r.isFinal) {
      if (guard && isEcho(r.transcript, speech.text, speech.msSinceEnd)) {
        echoFinals.add(i);
        return;
      }
      fin += r.transcript;
      if (r.confidence > 0) low = low === undefined ? r.confidence : Math.min(low, r.confidence);
    } else mid += r.transcript;
  });
  const all = [fin, mid].map((x) => x.trim()).filter(Boolean).join(" ");
  // Nothing left but Genie's own finals: still an echo (nothing shown, no timer).
  if (!all) return { fin: "", mid: "", low, echo: echoFinals.size > 0, bargeIn: false };
  if (!guard) return { fin: fin.trim(), mid: mid.trim(), low, echo: false, bargeIn: false };
  if (isEcho(all, speech.text, speech.msSinceEnd)) return { fin: "", mid: "", low: lowStart, echo: true, bargeIn: false };
  // After Genie stopped, words of the customer's own are kept whole ("dal makhani" after a line about dal).
  if (!speech.speaking) return { fin: fin.trim(), mid: mid.trim(), low, echo: false, bargeIn: false };
  // Talking over Genie: cut its words off the front, and stop it.
  const f = stripEcho(fin.trim(), speech.text);
  const m = fin.trim() ? mid.trim() : stripEcho(mid.trim(), speech.text);
  return { fin: f, mid: m, low, echo: false, bargeIn: speech.speaking };
}
