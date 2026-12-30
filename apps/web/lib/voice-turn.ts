// Round 34 (Part 5, item 6): a spoken turn tells the agent it was spoken, and how sure the recogniser was.
// One small adapter, so the field names are changed in one place when the agent settles them.
// The page adds them (Chat.tsx send) and the input parser keeps them (lib/server/chat-input.ts).
// Round 36 (decision 0032 #10): a spoken turn also carries the recogniser's raw transcript, so the turn log can tell
// a speech error (what was heard) from an intent error (what Genie made of it). It goes only to the agent that
// already gets the turn (on the phone in the Pages build); nothing is sent anywhere new.

/** The field names on a text turn (confirmed by the agent: ChatInput.viaVoice / ChatInput.voiceConfidence / rawText). */
export const VOICE_TURN_FIELDS = { viaVoice: "viaVoice", confidence: "voiceConfidence", raw: "rawText" } as const;

/** The longest raw transcript a turn carries (same cap as the turn's text). */
export const MAX_RAW_TEXT = 1000;

export type VoiceTurnFields = { viaVoice?: boolean; voiceConfidence?: number; rawText?: string };

/** What a text turn carries when it was spoken. Typed turns carry nothing. */
export function voiceTurnFields(viaVoice: boolean, confidence?: number, rawText?: string): VoiceTurnFields {
  if (!viaVoice) return {};
  const out: VoiceTurnFields = { viaVoice: true };
  if (typeof confidence === "number" && Number.isFinite(confidence) && confidence > 0 && confidence <= 1) out.voiceConfidence = Math.round(confidence * 100) / 100;
  if (typeof rawText === "string" && rawText.trim()) out.rawText = rawText.slice(0, MAX_RAW_TEXT);
  return out;
}

/** The parser's side: keeps only well-formed values (never trusts the page). */
export function readVoiceTurnFields(raw: Record<string, unknown>): VoiceTurnFields {
  if (raw[VOICE_TURN_FIELDS.viaVoice] !== true) return {};
  const c = raw[VOICE_TURN_FIELDS.confidence];
  const t = raw[VOICE_TURN_FIELDS.raw];
  return voiceTurnFields(true, typeof c === "number" ? c : undefined, typeof t === "string" ? t : undefined);
}
