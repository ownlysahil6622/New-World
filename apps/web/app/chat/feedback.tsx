"use client";
// Round 3: "Was this right?" after the latest reply, the usage switch and "Send to Steve" in the You panel,
// and the one-time prototype note. Everything stays on the phone (lib/track.ts).
import { useEffect, useRef, useState } from "react";
import { buildReport, clearEvents, copyReport, downloadReport, events, setTrackingOn, shareReport, trackingOn, type FeedbackReason } from "../../lib/track";

const REASONS: FeedbackReason[] = ["Didn't understand", "Wrong food", "Too expensive", "Too slow", "Other"];

function Thumb({ down }: { down?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" style={down ? { transform: "rotate(180deg)" } : undefined}>
      <path
        d="M6.5 9v8H3.5V9h3zm0 0l3-6.2c1.2 0 2 .9 2 2V8h3.6c.9 0 1.6.9 1.4 1.8l-1.3 5.6c-.2.9-1 1.6-1.9 1.6H6.5"
        stroke="currentColor"
        strokeWidth="1.6"
        fill="none"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export type Rating = { rating: "up" | "down"; reasons?: FeedbackReason[]; note?: string };

/**
 * "Was this right? 👍 👎" once, after the latest turn's cards (review r3 fix 4). 👎 opens
 * "What went wrong?" with chips and a line of text, scrolled into view.
 */
export function FeedbackRow({ value, onRate }: { value?: Rating; onRate: (r: Rating) => void }) {
  const [open, setOpen] = useState(false);
  const [reasons, setReasons] = useState<FeedbackReason[]>([]);
  const [note, setNote] = useState("");
  const [gone, setGone] = useState(false);
  const panelRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (open) requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }, [open]);
  // Rated: "Thanks…" for 3s, then it fades out.
  useEffect(() => {
    if (!value || open) return;
    const t = setTimeout(() => setGone(true), 3000);
    return () => clearTimeout(t);
  }, [value, open]);
  if (value && !open) {
    if (gone) return null;
    return (
      <p className="fb fb--done t-caption ink3" role="status">
        {value.rating === "up" ? "Thanks. Glad that helped." : "Thanks. The team will see this."}
      </p>
    );
  }
  return (
    <div className="fb">
      {!open && (
        <div className="fb__thumbs">
          <span className="t-caption ink3 fb__ask">Was this right?</span>
          <button type="button" className="fb__btn" aria-label="Yes, this was right" onClick={() => onRate({ rating: "up" })}>
            <Thumb />
          </button>
          <button type="button" className="fb__btn" aria-label="No. Tell us what went wrong." aria-expanded={open} onClick={() => setOpen(true)}>
            <Thumb down />
          </button>
        </div>
      )}
      {open && (
        <form
          ref={panelRef}
          className="fb__panel"
          onSubmit={(e) => {
            e.preventDefault();
            setOpen(false);
            onRate({ rating: "down", reasons, note: note.trim() || undefined });
          }}
        >
          <p className="t-label fb__q">What went wrong?</p>
          <div className="fb__chips" role="group" aria-label="Reasons">
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                className="pick"
                aria-pressed={reasons.includes(r)}
                onClick={() => setReasons((x) => (x.includes(r) ? x.filter((y) => y !== r) : [...x, r]))}
              >
                {r}
              </button>
            ))}
          </div>
          <label htmlFor="fb-note" className="sr-only">
            Tell us more
          </label>
          <input id="fb-note" className="well fb__note" placeholder="Tell us more (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="fb__actions">
            <button type="submit" className="btn btn--solid btn--sm fb__send">
              Send
            </button>
            <button type="button" className="btn--text" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** You panel: "Usage tracking: on", "Send to Steve", "Clear my data". */
export function UsageSection({ withClear = true }: { withClear?: boolean } = {}) {
  const [on, setOn] = useState(trackingOn);
  const [count, setCount] = useState(() => events().length);
  const [said, setSaid] = useState("");
  useEffect(() => {
    const wiped = () => setCount(0);
    window.addEventListener("nw:clear-feedback", wiped);
    return () => window.removeEventListener("nw:clear-feedback", wiped);
  }, []);

  async function send() {
    const text = buildReport();
    const r = await shareReport(text);
    setSaid(
      r === "shared"
        ? "Sent. Thank you."
        : r === "copied"
          ? "Copied. Paste it into a message to Steve."
          : r === "cancelled"
            ? ""
            : "Couldn't open sharing. Use Download file.",
    );
  }

  return (
    <section className="learned__switches usage" aria-labelledby="l-usage">
      <h3 id="l-usage" className="learned__h">
        Help us improve
      </h3>
      <label className="switch">
        <span>Usage tracking: {on ? "on" : "off"}</span>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          onChange={(e) => {
            setTrackingOn(e.target.checked);
            setOn(e.target.checked);
          }}
        />
        <i aria-hidden="true" />
      </label>
      <p className="t-caption ink3">
        Keeps what you type or say (as text), taps and your feedback on this phone only. No audio. Nothing leaves unless you send it.
      </p>
      <div className="usage__actions">
        <button type="button" className="btn btn--sm btn--glass" onClick={send} disabled={!count}>
          Send to Steve
        </button>
        <button type="button" className="btn--text" onClick={() => copyReport(buildReport()).then((ok) => setSaid(ok ? "Copied." : "Couldn't copy. Use Download file."))} disabled={!count}>
          Copy
        </button>
        <button type="button" className="btn--text" onClick={() => (downloadReport(buildReport()), setSaid("Downloaded."))} disabled={!count}>
          Download file
        </button>
      </div>
      <p className="t-caption ink3" role="status">
        {said || `${count} ${count === 1 ? "event" : "events"} recorded.`}
      </p>
      {withClear && <ClearMyData onCleared={() => (setCount(0), setSaid("Cleared."))} />}
    </section>
  );
}

/** "Clear my data": everything recorded on this phone, after a confirm. */
export function ClearMyData({ onCleared }: { onCleared?: () => void }) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <>
      {confirmClear ? (
        <div className="forget" role="alertdialog" aria-label="Clear usage data?">
          <p>Delete everything recorded on this phone? This can't be undone.</p>
          <div>
            <button
              type="button"
              className="btn btn--sm btn--danger"
              onClick={() => {
                clearEvents();
                // Steve: "Clear my data" means all of it, including 👍/👎 notes kept in the chat.
                window.dispatchEvent(new Event("nw:clear-feedback"));
                setConfirmClear(false);
                setDone(true);
                onCleared?.();
              }}
            >
              Clear
            </button>
            <button type="button" className="btn--text" onClick={() => setConfirmClear(false)}>
              Keep
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn--text learned__forget" onClick={() => setConfirmClear(true)}>
          Clear my data
        </button>
      )}
      {done && (
        <p className="t-caption ink3" role="status">
          Cleared.
        </p>
      )}
    </>
  );
}

