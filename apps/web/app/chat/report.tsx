"use client";
// "Something wrong?" on a delivered order (decision 0003, item 6): pick what, optional note,
// Send, and the credit is there at once. No agent, no waiting. Rules live in the service.
import { useEffect, useRef, useState } from "react";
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
}: {
  orderId: string;
  /** Set once this order was reported: "Reported · ₹X credited". */
  creditedPaise?: number;
  onReport: (orderId: string, kind: IssueKind, note?: string) => Promise<ReportResult>;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<IssueKind | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);

  if (done !== null)
    return (
      <p className="report__done" role="status">
        {rupees(done)} credit added. It comes off your next order.
      </p>
    );
  if (creditedPaise !== undefined)
    return <p className="caption report__past num">Reported · {rupees(creditedPaise)} credited</p>;

  if (!open)
    return (
      <button
        type="button"
        className="link report__open"
        onClick={() => {
          setOpen(true);
          track({ type: "tap", name: "report_open" });
        }}
      >
        Something wrong?
      </button>
    );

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

  return (
    <div className="report" ref={panel} role="group" aria-labelledby={`rq-${orderId}`}>
      <p id={`rq-${orderId}`} className="report__q">
        What went wrong?
      </p>
      <div className="report__chips">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" className="fchip" aria-pressed={kind === k} onClick={() => setKind(k)}>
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
            className="field report__note"
            rows={1}
            maxLength={200}
            placeholder="Add a note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </>
      )}
      {error && (
        <p className="over" role="alert">
          {error}
        </p>
      )}
      <div className="report__actions">
        <button type="button" className="btn report__send" disabled={!kind || sending} onClick={send}>
          {sending ? "Sending…" : "Send"}
        </button>
        <button type="button" className="link" onClick={() => (setOpen(false), setKind(null), setError(""))}>
          Cancel
        </button>
      </div>
    </div>
  );
}
