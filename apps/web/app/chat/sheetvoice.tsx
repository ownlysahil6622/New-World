"use client";
// Round 20 (Sahil's live test): the conversation stays alive on the bill and UPI sheets. A compact strip at the
// top of the sheet shows what the assistant last said (or what it is hearing) and the voice state, with Pause /
// Resume, so the customer can see they are still talking to it. Typing works here too: the words go through the
// same handler as the composer ("let's pay" opens UPI; "is it spicy?" goes to the agent with the bill as context).
import { useState, type FormEvent } from "react";
import { Orb } from "./orb";
import type { BarState } from "./advisor";

export function SheetVoice({
  state,
  line,
  heard,
  onPause,
  onTalk,
  onSend,
  locked,
  recap,
}: {
  /** Round 23: the line is the pre-pay recap: shown in full (up to 4 lines), not clamped to 2. */
  recap?: boolean;
  /** null: not in a voice conversation (the strip shows the last line and a Talk button). */
  state: BarState | null;
  /** The assistant's latest line (or what it is saying now). */
  line: string;
  /** What it is hearing right now (listening) or just heard (thinking). */
  heard?: string;
  /** Pause / Resume while in a voice conversation. */
  onPause?: () => void;
  /** Start talking (not in a voice conversation, voice available). */
  onTalk?: () => void;
  /** Typed words from the strip. Absent: no field (the UPI sheet: the PIN is typed on the keypad only). */
  onSend?: (text: string) => void;
  /** The UPI sheet: voice is paused at the PIN step (decision 0014); no Resume here. */
  locked?: boolean;
}) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const word = locked ? "Paused" : state === "listening" ? "Listening" : state === "thinking" ? "Thinking" : state === "speaking" ? "Speaking" : state === "paused" ? "Paused" : "";
  const shown = (state === "listening" || state === "thinking") && heard ? heard : line;
  function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || !onSend) return;
    onSend(t);
    setText("");
    setTyping(false);
  }
  return (
    <div className="svoice" data-state={locked ? "paused" : (state ?? "idle")} role="region" aria-label="Your conversation">
      <div className="svoice__row">
        <Orb size="mini" state={locked || state === "paused" ? "paused" : state === "listening" ? "listening" : state === "thinking" ? "thinking" : "speaking"} />
        <div className="svoice__mid">
          {word && (
            <p className="svoice__word" role="status" aria-live="polite">
              {word}
            </p>
          )}
          <p className="svoice__line" data-heard={shown === heard && !!heard ? "" : undefined} data-recap={recap && shown === line ? "" : undefined}>
            {shown}
          </p>
        </div>
        {!locked && state && onPause && (
          <button type="button" className="svoice__btn" onClick={onPause} aria-label={state === "paused" ? "Resume listening" : "Pause listening"}>
            {state === "paused" ? "Resume" : "Pause"}
          </button>
        )}
        {!locked && !state && onTalk && (
          <button type="button" className="svoice__btn" onClick={onTalk} aria-label="Talk to it">
            Talk
          </button>
        )}
        {!locked && onSend && !typing && (
          <button type="button" className="svoice__btn svoice__btn--quiet" onClick={() => setTyping(true)} aria-label="Type instead">
            Type
          </button>
        )}
      </div>
      {typing && onSend && (
        <form className="svoice__form" onSubmit={submit}>
          <input
            className="svoice__input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Say pay, or ask about this bill"
            aria-label="Type to the assistant"
            enterKeyHint="send"
            autoFocus
          />
          <button type="submit" className="svoice__btn" disabled={!text.trim()}>
            Send
          </button>
        </form>
      )}
    </div>
  );
}
