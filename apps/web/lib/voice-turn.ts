// Round 34 (Part 5, item 6): a spoken turn tells the agent it was spoken, and how sure the recogniser was.
// One small adapter, so the field names are changed in one place when the agent settles them.
// The page adds them (Chat.tsx send) and the input parser keeps them (lib/server/chat-input.ts).

/** The field names on a text turn. Placeholder names until the agent side confirms its own. */
export const VOICE_TURN_FIELDS = { viaVoice: "viaVoice", confidence: "voiceConfidence" } as const;

export type VoiceTurnFields = Partial<Record<(typeof VOICE_TURN_FIELDS)[keyof typeof VOICE_TURN_FIELDS], boolean | number>>;

/** What a text turn carries when it was spoken. Typed turns carry nothing. */
export function voiceTurnFields(viaVoice: boolean, confidence?: number): VoiceTurnFields {
  if (!viaVoice) return {};
  const out: VoiceTurnFields = { [VOICE_TURN_FIELDS.viaVoice]: true };
  if (typeof confidence === "number" && Number.isFinite(confidence) && confidence > 0 && confidence <= 1) out[VOICE_TURN_FIELDS.confidence] = Math.round(confidence * 100) / 100;
  return out;
}

/** The parser's side: keeps only well-formed values (never trusts the page). */
export function readVoiceTurnFields(raw: Record<string, unknown>): VoiceTurnFields {
  if (raw[VOICE_TURN_FIELDS.viaVoice] !== true) return {};
  const c = raw[VOICE_TURN_FIELDS.confidence];
  return voiceTurnFields(true, typeof c === "number" ? c : undefined);
}
