// Speaking: Genie's answers out loud when the customer spoke (browser speechSynthesis, free and on the device).
// Round 34 (Part 5): moved out of voice.ts so it can be tested with a fake synthesizer (test/voice5.test.ts).
// - speak() reports onstart; the "phone never fired onend" guard counts from the start, not from the call, and
//   while the synthesizer still says it is speaking it keeps waiting (up to a hard cap).
// - A short filler ("Let me look.") is never cut off by the reply: the reply waits for it (queued).
// - What was said last, and when it ended, is kept for the echo guard (echo.ts).

/** Sentence length guard: about 90 ms a character, never under 4 s. */
const guardMs = (text: string) => Math.max(4000, text.length * 90);
/** If the synthesizer never starts (some phones), give up after this long. */
const START_GIVE_UP_MS = 2500;
/** After the guard, poll speechSynthesis.speaking this often, up to twice the guard. */
const POLL_MS = 400;

type Item = { text: string; lang: string; onEnd: () => void; onStart?: () => void; filler: boolean };

interface Live {
  item: Item;
  started: boolean;
  done: boolean;
  finish: () => void;
}

let live: Live | null = null;
let queued: Item | null = null;
let last: { text: string; endedAt: number } = { text: "", endedAt: 0 };
let primed = false;

const synth = (): SpeechSynthesis | undefined => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : undefined);

/** Test hook: forget all state (fake synthesizer between tests). */
export function resetSpeech(): void {
  live = null;
  queued = null;
  last = { text: "", endedAt: 0 };
  primed = false;
}

/**
 * What Genie is saying now (or said last) and how long ago it stopped. msSinceEnd is 0 while it speaks,
 * Infinity before it ever spoke. Used by the echo guard.
 */
export function speechNow(now = Date.now()): { speaking: boolean; text: string; msSinceEnd: number } {
  if (live && !live.done) return { speaking: true, text: live.item.text, msSinceEnd: 0 };
  if (queued) return { speaking: true, text: queued.text, msSinceEnd: 0 };
  return { speaking: false, text: last.text, msSinceEnd: last.endedAt ? now - last.endedAt : Infinity };
}

/**
 * Call inside a tap. Phones only let a page speak after a user gesture has started speech,
 * and our reply arrives later. A silent utterance during the tap unlocks it.
 */
export function primeSpeech(): void {
  const s = synth();
  if (primed || !s) return;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    s.speak(u);
    primed = true;
  } catch {
    /* no speech on this device */
  }
}

function pickVoice(s: SpeechSynthesis, lang: string): SpeechSynthesisVoice | undefined {
  const voices = s.getVoices?.() ?? [];
  const base = lang.split("-")[0];
  return voices.find((v) => v.lang.replace("_", "-") === lang) ?? voices.find((v) => v.lang.toLowerCase().startsWith(`${base}-`)) ?? undefined;
}

function play(item: Item): void {
  const s = synth()!;
  const u = new SpeechSynthesisUtterance(item.text);
  u.lang = item.lang;
  const v = pickVoice(s, item.lang);
  if (v) u.voice = v;
  u.rate = 1;
  let guard: ReturnType<typeof setTimeout> | undefined;
  let capAt = 0;
  const me: Live = {
    item,
    started: false,
    done: false,
    finish: () => {
      if (me.done) return;
      me.done = true;
      clearTimeout(guard);
      if (live === me) live = null;
      last = { text: item.text, endedAt: Date.now() };
      item.onEnd();
      // A reply that waited for the filler goes now.
      const next = queued;
      queued = null;
      if (next) play(next);
    },
  };
  /** The guard ran out: if the synthesizer still says it is speaking, wait a little more (up to the cap). */
  const check = () => {
    if (me.done) return;
    if (s.speaking && Date.now() < capAt) guard = setTimeout(check, POLL_MS);
    else me.finish();
  };
  u.onstart = () => {
    if (me.started || me.done) return;
    me.started = true;
    clearTimeout(guard);
    const g = guardMs(item.text);
    capAt = Date.now() + 2 * g;
    guard = setTimeout(check, g);
    item.onStart?.();
  };
  u.onend = () => me.finish();
  u.onerror = () => me.finish();
  live = me;
  // Never started (no voice, blocked): don't leave the UI stuck in "speaking".
  guard = setTimeout(() => {
    if (!me.started) me.finish();
  }, START_GIVE_UP_MS + guardMs(item.text));
  try {
    s.resume(); // Chrome can be left paused
    s.speak(u);
  } catch {
    me.finish();
  }
}

/**
 * Say `text`. Returns false when this device cannot speak. A filler (`opts.filler`) that is playing is never cut
 * off: the next line waits for it. Any other line playing is replaced.
 */
export function speak(text: string, lang: string, onEnd: () => void, opts: { onStart?: () => void; filler?: boolean } = {}): boolean {
  const s = synth();
  if (!s || !text.trim()) return false;
  const item: Item = { text, lang, onEnd, onStart: opts.onStart, filler: !!opts.filler };
  const playing = !!live && !live.done;
  // A filler never talks over anything, and never replaces a line that is waiting.
  if (item.filler && (playing || queued)) return false;
  if (queued || (playing && live!.item.filler)) {
    // The reply waits for "Let me look." to finish (or for the 80 ms below). A line already waiting never played:
    // it is replaced, and its onEnd runs so its caller is not left "speaking".
    const dropped = queued;
    queued = item;
    dropped?.onEnd();
    return true;
  }
  if (playing || s.speaking || s.pending) {
    stopSpeaking();
    // Chrome drops a speak() that comes right after cancel(); give it a beat. Waiting counts as speaking
    // (speechNow), so the echo guard and the bar see it at once.
    queued = item;
    setTimeout(() => {
      const next = queued;
      if (!next || (live && !live.done)) return;
      queued = null;
      play(next);
    }, 80);
    return true;
  }
  play(item);
  return true;
}

/** Stop speaking now (barge-in, a tap on the bar, Pause). Everything waiting is dropped; each onEnd still runs once. */
export function stopSpeaking(): void {
  const dropped = queued;
  queued = null;
  const cur = live;
  try {
    synth()?.cancel();
  } catch {
    /* no speech here */
  }
  cur?.finish();
  dropped?.onEnd();
}
