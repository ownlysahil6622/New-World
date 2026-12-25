"use client";
// The usage switch and "Send to Steve" in the You panel. Round 16: "Was this right?" after answers is gone
// (Order and Not this are the feedback). Everything stays on the phone (lib/track.ts).
import { useEffect, useState } from "react";
import { buildReport, clearEvents, copyReport, downloadReport, events, setTrackingOn, shareReport, trackingOn } from "../../lib/track";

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

