"use client";
// The rounded composer (text field + mic; the mic becomes a send arrow once there is text). Round 16: the pinned
// [Something else] [Order] row is gone: Order lives on each card. In voice mode the voice bar takes its place.
import { forwardRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { BrowseIcon } from "./orb";
import { warmReader } from "../../lib/api";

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
          onFocus={warmReader}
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

