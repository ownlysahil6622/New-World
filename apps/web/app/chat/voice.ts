"use client";
// Voice in, via the browser's Web Speech API. Spec: docs/design/2030-spec.md §3, §9.
// Mic is on only while listening. No audio is stored or sent by us (the browser's own
// recogniser may use its vendor's service; that is the browser's, not ours).
import { useCallback, useEffect, useRef, useState } from "react";
import { endOfTurnMs } from "./turnend";

// ---------- Minimal Web Speech types (not in lib.dom for every TS version) ----------
interface SRAlternative {
  transcript: string;
  confidence: number;
}
interface SRResult {
  isFinal: boolean;
  length: number;
  [i: number]: SRAlternative;
}
interface SREvent {
  resultIndex: number;
  results: { length: number; [i: number]: SRResult };
}
interface SRErrorEvent {
  error: string;
}
interface SR {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: SRErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SRCtor = new () => SR;

function recogniser(): SRCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export type Lang = "auto" | "en" | "hi";
export const LANG_CODE: Record<Lang, string> = { auto: "en-IN", en: "en-IN", hi: "hi-IN" };

/** unknown until mounted; denied is remembered for the session ("not asked again"). */
export type Support = "unknown" | "supported" | "unsupported" | "denied";
export type TalkMode = "tap" | "hold";

export interface VoiceResult {
  text: string;
  /** 0..1, or undefined when the browser gives none. */
  confidence?: number;
  /** The recogniser lost its network mid-speech. Text is kept. */
  offline?: boolean;
}

const DENIED_KEY = "nw.mic.denied";
// Round 19: the end-of-turn pause is endOfTurnMs (turnend.ts): 1.8 s, or 3 s after an unfinished word.
/** Phones end an utterance on their own after a short pause; the turn is carried over this many restarts at most. */
const MAX_CARRY = 4;
const FIRST_WORD_MS = 6000; // tap mode with no speech at all: give up quietly

/** Phones and tablets: one mic user at a time, and continuous recognition is unreliable. */
const isMobile = () => typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

const vibrate = () => {
  try {
    navigator.vibrate?.(10);
  } catch {
    /* not on this device */
  }
};

/**
 * Round 16 (spec §7): `onQuiet` fires when a turn ends with no words and nobody cancelled it (silence, or the
 * browser's own no-speech stop). Conversation mode uses it to listen again, and to pause after 20 s of quiet.
 */
export function useVoice(opts: { lang: Lang; onResult: (r: VoiceResult) => void; onLevel?: (level: number) => void; onQuiet?: () => void }) {
  const [support, setSupport] = useState<Support>("unknown");
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [final, setFinal] = useState("");

  const rec = useRef<SR | null>(null);
  const mode = useRef<TalkMode>("tap");
  const cancelled = useRef(false);
  const offline = useRef(false);
  const finalText = useRef("");
  const interimText = useRef("");
  const conf = useRef<number | undefined>(undefined);
  /** Round 19: words heard in earlier utterances of this same turn (the browser ended one, we kept listening). */
  const carried = useRef("");
  const carriedConf = useRef<number | undefined>(undefined);
  const carries = useRef(0);
  /** The turn was ended by us (silence timer, stop): deliver. Otherwise the browser ended it on its own. */
  const byUs = useRef(false);
  const lastHeard = useRef(0);
  const silence = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const meter = useRef<{ stop: () => void } | null>(null);
  const cb = useRef(opts);
  cb.current = opts;

  useEffect(() => {
    if (!recogniser()) setSupport("unsupported");
    else if (sessionStorage.getItem(DENIED_KEY)) setSupport("denied");
    else setSupport("supported");
  }, []);

  const armSilence = useCallback((ms: number) => {
    clearTimeout(silence.current);
    if (mode.current !== "tap") return;
    silence.current = setTimeout(() => {
      byUs.current = true;
      rec.current?.stop();
    }, ms);
  }, []);

  /** Everything heard in this turn so far, carried utterances first. */
  const heardSoFar = () => [carried.current, finalText.current, interimText.current].filter(Boolean).join(" ").trim();

  const stopMeter = () => {
    meter.current?.stop();
    meter.current = null;
    cb.current.onLevel?.(0);
  };

  const startMeter = async () => {
    // Rings follow the mic level. Skipped on phones (Android and iOS): a second mic capture
    // takes the mic away from the recogniser, so it hears nothing.
    if (!cb.current.onLevel || isMobile() || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!rec.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      let raf = 0;
      let smooth = 0;
      let last = performance.now();
      const tick = (t: number) => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const rms = Math.min(1, Math.sqrt(sum / buf.length) * 4);
        // Exponential smoothing over ~80ms (--nw-dur-level).
        const k = 1 - Math.exp(-(t - last) / 80);
        last = t;
        smooth += (rms - smooth) * k;
        cb.current.onLevel?.(smooth);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      meter.current = {
        stop: () => {
          cancelAnimationFrame(raf);
          stream.getTracks().forEach((t) => t.stop());
          void ctx.close();
        },
      };
    } catch {
      /* no level, rings stay still */
    }
  };

  const start = useCallback(
    (m: TalkMode = "tap", firstWordMs: number = FIRST_WORD_MS) => {
      const Ctor = recogniser();
      if (!Ctor || rec.current) return;
      // Inside the tap: lets the phone speak our reply later (mobile needs a gesture first).
      primeSpeech();
      mode.current = m;
      cancelled.current = false;
      offline.current = false;
      byUs.current = false;
      carried.current = "";
      carriedConf.current = undefined;
      carries.current = 0;
      finalText.current = "";
      interimText.current = "";
      conf.current = undefined;
      setInterim("");
      setFinal("");

      const finish = () => {
        stopMeter();
        setListening(false);
        vibrate();
        const text = heardSoFar();
        if (!cancelled.current && text) {
          cb.current.onResult({ text, confidence: conf.current, offline: offline.current || !navigator.onLine });
        } else if (!cancelled.current && offline.current) {
          // The recogniser needs the network and lost it before any words: say so, don't go quiet.
          cb.current.onResult({ text: "", offline: true });
        } else if (!text) {
          setInterim("");
          setFinal("");
          if (!cancelled.current) cb.current.onQuiet?.();
        }
      };

      /** One recognition session. A turn is one or more of them (phones end each utterance on a short pause). */
      const open = (): boolean => {
        const r = new Ctor();
        r.lang = LANG_CODE[cb.current.lang];
        // Continuous mode repeats words and stops early on phones; one utterance per session there.
        r.continuous = !isMobile();
        r.interimResults = true;
        r.maxAlternatives = 1;

        r.onresult = (e) => {
          let fin = "";
          let mid = "";
          let low = carriedConf.current;
          for (let i = 0; i < e.results.length; i++) {
            const res = e.results[i]!;
            const alt = res[0];
            if (!alt) continue;
            if (res.isFinal) {
              fin += alt.transcript;
              if (alt.confidence > 0) low = low === undefined ? alt.confidence : Math.min(low, alt.confidence);
            } else mid += alt.transcript;
          }
          finalText.current = fin.trim();
          interimText.current = mid.trim();
          conf.current = low;
          lastHeard.current = Date.now();
          setFinal([carried.current, finalText.current].filter(Boolean).join(" "));
          setInterim(interimText.current);
          // Round 19: wait longer when the sentence is clearly unfinished ("biryani under", "something with").
          armSilence(endOfTurnMs(heardSoFar()));
        };
        r.onerror = (e) => {
          if (e.error === "not-allowed" || e.error === "service-not-allowed") {
            sessionStorage.setItem(DENIED_KEY, "1");
            setSupport("denied");
            cancelled.current = true;
          } else if (e.error === "audio-capture") {
            // No microphone on this device: typing becomes the input.
            setSupport("unsupported");
            cancelled.current = true;
          } else if (e.error === "network") {
            offline.current = true;
          } else if (e.error === "aborted") {
            cancelled.current = true;
          }
        };
        r.onend = () => {
          clearTimeout(silence.current);
          rec.current = null;
          const text = heardSoFar();
          // Round 19: the browser ended the utterance itself (phones do after ~1 s), not our pause and not a tap.
          // The turn is not over until the customer has been quiet for the full end-of-turn pause: keep listening.
          if (!cancelled.current && !byUs.current && !offline.current && text && carries.current < MAX_CARRY) {
            const wait = endOfTurnMs(text) - (Date.now() - lastHeard.current);
            if (wait > 250) {
              carried.current = text;
              carriedConf.current = conf.current;
              finalText.current = "";
              interimText.current = "";
              carries.current += 1;
              if (open()) {
                armSilence(wait);
                return;
              }
            }
          }
          finish();
        };
        rec.current = r;
        try {
          r.start();
        } catch {
          rec.current = null;
          return false;
        }
        return true;
      };

      if (!open()) return;
      setListening(true);
      vibrate();
      armSilence(firstWordMs);
      void startMeter();
    },
    [armSilence],
  );

  /** Ends the turn and sends what was heard. */
  const stop = useCallback(() => {
    clearTimeout(silence.current);
    byUs.current = true;
    rec.current?.stop();
  }, []);

  /** Ends the turn and drops it. */
  const cancel = useCallback(() => {
    cancelled.current = true;
    clearTimeout(silence.current);
    rec.current?.abort();
  }, []);

  const setMode = useCallback(
    (m: TalkMode) => {
      mode.current = m;
      if (m === "hold") clearTimeout(silence.current);
      else {
        const heard = heardSoFar();
        armSilence(heard ? endOfTurnMs(heard) : FIRST_WORD_MS);
      }
    },
    [armSilence],
  );

  const clear = useCallback(() => {
    setInterim("");
    setFinal("");
  }, []);

  useEffect(
    () => () => {
      cancelled.current = true;
      rec.current?.abort();
      meter.current?.stop();
    },
    [],
  );

  return { support, listening, interim, final, start, stop, cancel, setMode, clear };
}

// ---------- Speaking (answers out loud when the customer spoke) ----------

let primed = false;

/**
 * Call inside a tap. Phones only let a page speak after a user gesture has started speech,
 * and our reply arrives later. A silent utterance during the tap unlocks it.
 */
export function primeSpeech(): void {
  if (primed || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
    primed = true;
  } catch {
    /* no speech on this device */
  }
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const base = lang.split("-")[0];
  return (
    voices.find((v) => v.lang.replace("_", "-") === lang) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(`${base}-`)) ??
    undefined
  );
}

export function speak(text: string, lang: string, onEnd: () => void): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) return false;
  const synth = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const v = pickVoice(lang);
  if (v) u.voice = v;
  u.rate = 1;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(guard);
    onEnd();
  };
  u.onend = finish;
  u.onerror = finish;
  // Some phones never fire onend; don't leave the UI stuck in "speaking".
  const guard = setTimeout(finish, Math.max(4000, text.length * 90));
  const go = () => {
    synth.resume(); // Chrome can be left paused
    synth.speak(u);
  };
  if (synth.speaking || synth.pending) {
    // Chrome drops a speak() that comes right after cancel(); give it a beat.
    synth.cancel();
    setTimeout(go, 80);
  } else go();
  return true;
}

// ---------- What a short utterance means locally (never pays) ----------

const YES = /^(yes|yeah|yep|yup|ya|haan|haan ji|han|ha|haa|ji|ji haan|theek hai|thik hai|theek|ok|okay|okey|sure|done|chalega|chalo|go ahead|haan theek hai|हाँ|हां|हा|जी|जी हाँ|ठीक है|ओके|चलेगा)[.!]?$/i;
export const isYes = (t: string) => YES.test(t.trim().toLowerCase().replace(/[,.!?।]/g, "").replace(/\s+/g, " "));

/** 1 or 2 for "the first one", "pehla wala", "option 2", "doosra". Short utterances only. */
/** "The second one", "doosra wala", "number 3": which row, 1 to 7 (the results list). */
export function ordinal(t: string): number | undefined {
  const s = t.toLowerCase().replace(/[,.!?।]/g, "").trim();
  if (s.split(/\s+/).length > 4) return undefined;
  const words: [number, RegExp][] = [
    [1, /^(1|one)$|\b(first|1st|pehla|pahla|pehli|pahli|ek wala|ek number)\b|\b(option|number|no) (1|one)\b|पहला|पहली|पहले/],
    [2, /^(2|two)$|\b(second|2nd|doosra|dusra|doosri|dusri|do wala|do number)\b|\b(option|number|no) (2|two)\b|दूसरा|दूसरी|दूसरे/],
    [3, /^(3|three)$|\b(third|3rd|teesra|tisra|teesri|teen wala|teen number)\b|\b(option|number|no) (3|three)\b|तीसरा|तीसरी|तीसरे/],
    [4, /^(4|four)$|\b(fourth|4th|chautha|chotha|chauthi|char wala)\b|\b(option|number|no) (4|four)\b|चौथा|चौथी|चौथे/],
    [5, /^(5|five)$|\b(fifth|5th|panchva|paanchva|paanchvi|panch wala)\b|\b(option|number|no) (5|five)\b|पांचवा|पाँचवा|पांचवी/],
    [6, /^(6|six)$|\b(sixth|6th|chhatha|chhata|chhe wala)\b|\b(option|number|no) (6|six)\b|छठा|छठी/],
    [7, /^(7|seven)$|\b(seventh|7th|satva|saatva|saat wala)\b|\b(option|number|no) (7|seven)\b|सातवा|सातवां|सातवी/],
  ];
  return words.find(([, re]) => re.test(s))?.[0];
}
