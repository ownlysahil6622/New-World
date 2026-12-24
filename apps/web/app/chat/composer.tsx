"use client";
// Round 11 (round11-light-spec §3): the pinned bottom stack. One action row ([Something else] [Primary · ₹X])
// and one rounded composer (text field + mic; the mic becomes a send arrow once there is text).
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { BrowseIcon } from "./orb";

export function MicIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  );
}
export function SendIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
    </svg>
  );
}

/** Round 12 §3: 26 characters at most, so it never truncates at 375. */
export const COMPOSER_PLACEHOLDER = "Ask, or say what you want";

export const Composer = forwardRef<
  HTMLTextAreaElement,
  {
    value: string;
    onChange: (v: string) => void;
    onSubmit: () => void;
    onKeyDown?: (e: ReactKeyboardEvent<HTMLTextAreaElement>) => void;
    /** Mic (tap to talk). Absent when the browser has no voice: the button is Send only. */
    onMic?: () => void;
    micPulse?: boolean;
    onBrowse?: () => void;
    browseOn?: boolean;
    placeholder?: string;
    note?: ReactNode;
    id?: string;
    label?: string;
  }
>(function Composer({ value, onChange, onSubmit, onKeyDown, onMic, micPulse, onBrowse, browseOn, placeholder = COMPOSER_PLACEHOLDER, note, id = "msg", label = "Message" }, ref) {
  const has = value.trim().length > 0;
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {note && (
        <p className="t-caption ink2 composer__note" role="status">
          {note}
        </p>
      )}
      <div className="composer__box">
        {onBrowse && (
          <button type="button" className="composer__icon" aria-label={browseOn ? "Close Browse" : "Browse menus"} aria-pressed={!!browseOn} onClick={onBrowse}>
            <BrowseIcon filled={browseOn} />
          </button>
        )}
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <textarea
          id={id}
          ref={ref}
          className="composer__field"
          rows={1}
          placeholder={placeholder}
          value={value}
          enterKeyHint="send"
          autoComplete="off"
          onChange={(e) => {
            onChange(e.target.value);
            autosize(e.target);
          }}
          onKeyDown={onKeyDown}
        />
        {has || !onMic ? (
          <button type="submit" className="composer__btn" aria-label="Send" disabled={!has}>
            <SendIcon />
          </button>
        ) : (
          <button type="button" className="composer__btn composer__mic" data-pulse={micPulse || undefined} aria-label="Talk: tap and say it your way" onClick={onMic}>
            <MicIcon />
          </button>
        )}
      </div>
    </form>
  );
});

export function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
}

/**
 * The main button's label on one line: the full label if it fits, else the short one ("Order · ₹156").
 * The aria-label on the button always carries the full sentence.
 */
export function FitLabel({ long, short }: { long: ReactNode; short: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    setFits(true);
  }, [long]);
  // Web fonts can arrive after the first measure and widen the text: measure again then.
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => live && setFits(true));
    return () => {
      live = false;
    };
  }, []);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !fits) return;
    if (el.scrollWidth > el.clientWidth + 1) setFits(false);
  });
  return (
    <span ref={ref} className="fitlabel">
      {fits ? long : short}
    </span>
  );
}

/** [Something else] [Primary]: same height, same row, never below each other (spec §6). */
/** Round 13 §1 rule 6: with nothing in focus there is no primary, and "Something else" runs full width. */
export function ActionRow({ onElse, elseDisabled, children }: { onElse: () => void; elseDisabled?: boolean; children?: ReactNode }) {
  return (
    <div className="actionrow" data-solo={!children || undefined}>
      <button type="button" className="btn btn--secondary actionrow__else" disabled={elseDisabled} onClick={onElse}>
        Something else
      </button>
      {children}
    </div>
  );
}
