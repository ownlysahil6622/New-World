"use client";
// Round 31 (spec §5, "Ordering for someone else"): the agent asked for that person's address and phone.
// A small inline form under its line: name (optional), address, phone. Saved on this phone only
// (localStorage, round31.ts RECIPIENT_KEY); the agent hears only that the details were added.
import { useEffect, useRef, useState } from "react";
import { checkRecipient, type Recipient } from "./round31";

export function RecipientForm({ saved, busy, onSave, initial }: { saved?: string; busy?: boolean; initial?: Recipient | null; onSave: (r: Recipient) => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [err, setErr] = useState<{ field: "address" | "phone"; message: string } | null>(null);
  const addrRef = useRef<HTMLTextAreaElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!saved) addrRef.current?.focus({ preventScroll: true });
  }, [saved]);

  if (saved) {
    return (
      <p className="rcpt rcpt--saved t-caption ink2" role="status">
        Saved on this phone: {saved}
      </p>
    );
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = checkRecipient({ name, address, phone });
    if (!r.ok) {
      setErr({ field: r.field, message: r.message });
      (r.field === "address" ? addrRef.current : phoneRef.current)?.focus();
      return;
    }
    setErr(null);
    onSave(r.value);
  }
  return (
    <form className="rcpt" onSubmit={submit} aria-label="Their delivery details" noValidate>
      <label className="rcpt__f">
        <span className="t-caption ink2">Their name (optional)</span>
        <input className="well" type="text" autoComplete="off" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="rcpt__f">
        <span className="t-caption ink2">Delivery address</span>
        <textarea
          ref={addrRef}
          className="well"
          rows={2}
          autoComplete="off"
          value={address}
          maxLength={200}
          placeholder="House, street, area"
          aria-invalid={err?.field === "address" || undefined}
          aria-describedby={err?.field === "address" ? "rcpt-err" : undefined}
          onChange={(e) => setAddress(e.target.value)}
        />
      </label>
      <label className="rcpt__f">
        <span className="t-caption ink2">Their phone</span>
        <input
          ref={phoneRef}
          className="well num"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={phone}
          maxLength={16}
          placeholder="10-digit mobile"
          aria-invalid={err?.field === "phone" || undefined}
          aria-describedby={err?.field === "phone" ? "rcpt-err" : undefined}
          onChange={(e) => setPhone(e.target.value)}
        />
      </label>
      {err && (
        <p id="rcpt-err" className="rcpt__err t-caption" role="alert">
          {err.message}
        </p>
      )}
      <p className="t-caption ink3">Kept on this phone only.</p>
      <button type="submit" className="btn btn--primary" disabled={busy}>
        Use these details
      </button>
    </form>
  );
}

