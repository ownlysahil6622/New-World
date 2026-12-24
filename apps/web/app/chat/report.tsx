"use client";
// "Something wrong?" on a delivered order (decision 0003, item 6): pick what, optional note,
// Send, and the credit is there at once. No agent, no waiting. Rules live in the service.
import { useState } from "react";
import { Sheet } from "./sheets";
import { ApiFailure } from "../../lib/api";
import { rupees } from "../../lib/format";
import { track } from "../../lib/track";
import type { IssueKind, ReportResult } from "./support";

const KINDS: Array<[IssueKind, string]> = [
  ["missing_item", "Missing item"],
  ["wrong_item", "Wrong item"],
  ["spilled", "Spilled"],
  ["quality", "Not good"],
  ["late", "Late"],
];

export function ReportIssue({
  orderId,
  creditedPaise,
  onReport,
  bare,
  onClosed,
}: {
  orderId: string;
  /** Round 8 door moment: no trigger of its own; the sheet opens at once and onClosed reports the credit (or none). */
  bare?: boolean;
  onClosed?: (creditPaise: number | null) => void;
  /** Set once this order was reported: "Reported · ₹X credited". */
  creditedPaise?: number;
  onReport: (orderId: string, kind: IssueKind, note?: string) => Promise<ReportResult>;
}) {
  const [open, setOpen] = useState(!!bare);
  const [kind, setKind] = useState<IssueKind | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function send() {
    if (!kind) return;
    setSending(true);
    setError("");
    try {
      const r = await onReport(orderId, kind, note.trim() || undefined);
      track({ type: "tap", name: "report_sent", detail: `${kind} ${r.creditPaise}` });
      setDone(r.creditPaise);
    } catch (e) {
      const code = e instanceof ApiFailure ? (e.code as string) : "";
      setError(
        code === "already_reported"
          ? "This order was already reported."
          : code === "not_delivered"
            ? "You can report it once it's delivered."
            : code === "not_found"
              ? "We can't find this order to fix it here."
              : "Couldn't send that. Try again.",
      );
      setSending(false);
    }
  }
  const close = () => {
    if (bare) onClosed?.(done);
    setOpen(false);
    setKind(null);
    setError("");
    setSending(false);
  };

  const sheet = open && (
    <Sheet
      title={done !== null ? "Credit added" : "What went wrong?"}
      onClose={close}
      footer={
        done !== null ? (
          <button type="button" className="btn btn--solid" onClick={close}>
            Done
          </button>
        ) : (
          <>
            <button type="button" className="btn btn--solid" disabled={!kind || sending} onClick={send}>
              {sending ? "Sending…" : "Send and get credit"}
            </button>
            <button type="button" className="btn--text" onClick={close}>
              Cancel
            </button>
          </>
        )
      }
    >
      {done !== null ? (
        <div className="report__done" role="status">
          <p className="t-hero num">{rupees(done)}</p>
          <p className="t-body ink2">It comes off your next order by itself.</p>
        </div>
      ) : (
        <>
          <p className="t-body ink2">Pick one. The credit is added at once, no waiting.</p>
          <div className="picks" role="group" aria-label="What went wrong">
            {KINDS.map(([k, label]) => (
              <button key={k} type="button" className="pick" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {label}
              </button>
            ))}
          </div>
          {kind && (
            <>
              <label className="sr-only" htmlFor={`rn-${orderId}`}>
                Add a note (optional)
              </label>
              <textarea
                id={`rn-${orderId}`}
                className="well report__note"
                rows={2}
                maxLength={200}
                placeholder="Add a note (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </>
          )}
          {error && (
            <p className="note note--warn" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </Sheet>
  );

  if (bare) return sheet || null;
  if (creditedPaise !== undefined && done === null && !open)
    return <p className="t-caption ink3 report__line num">Reported · {rupees(creditedPaise)} credited</p>;

  return (
    <>
      {done === null ? (
        <button
          type="button"
          className="btn btn--sm btn--quiet report__open"
          onClick={() => {
            setOpen(true);
            track({ type: "tap", name: "report_open" });
          }}
        >
          Something wrong?
        </button>
      ) : (
        <p className="t-caption report__line num" role="status">
          {rupees(done)} credit added. It comes off your next order.
        </p>
      )}
      {sheet}
    </>
  );
}
