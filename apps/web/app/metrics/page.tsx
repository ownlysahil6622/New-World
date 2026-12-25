"use client";
// Hidden page (decision 0005, plumbing): our three launch targets, from the events on this phone.
// Not linked from the app. Nothing here leaves the phone.
import Link from "next/link";
import { useEffect, useState } from "react";
import { metricsSummary, type MetricsSummary } from "../chat/round8";
import type { FirstOrderFunnel, FunnelStep } from "@newworld/orders/types";

const COUNT_WORDS: Partial<Record<keyof MetricsSummary["counts"], string>> = {
  first_message: "First messages",
  first_pick_accepted: "Top pick taken",
  paid: "Orders paid",
  reorder: "Orders again",
  door_answer: "Answers at the door",
  // Round 11 (decision 0007 G10): counts only.
  dish_question: "Questions about a dish",
  dismissed: "Picks removed (Not this)",
  undo_dismiss: "Removals undone",
};

/** Round 9 (decision 0006): the first-order funnel, step by step. */
const STEP_WORDS: Record<FunnelStep, string> = {
  setup_shown: "Opened the app (first visit)",
  setup_done: "Answered the old setup question (before round 21)",
  first_food_shown: "Saw their first food",
  first_pick_accepted: "Took a pick",
  bill_opened: "Opened the bill",
  paid: "Paid a first order",
};

function Funnel({ f }: { f: FirstOrderFunnel }) {
  return (
    <section className="funnel" aria-labelledby="funnel-h">
      <h2 id="funnel-h" className="t-headline">
        First order
      </h2>
      <div className="metrics__list funnel__tops">
        <Target name="New to first paid" value={f.newToFirstPaidPct} unit="%" target="as high as we can" ok={(f.newToFirstPaidPct ?? 0) > 0} />
        <Target name="Open to first paid (middle value)" value={f.medianSecondsToFirstPaid} unit=" s" target="under 60 s" ok={f.medianSecondsToFirstPaid !== undefined && f.medianSecondsToFirstPaid < 60} />
      </div>
      <table className="funnel__table num">
        <thead>
          <tr>
            <th scope="col">Step</th>
            <th scope="col">People</th>
            <th scope="col">Lost</th>
          </tr>
        </thead>
        <tbody>
          {f.steps.map((s) => (
            <tr key={s.step}>
              <th scope="row">{STEP_WORDS[s.step] ?? s.step}</th>
              <td>{s.count}</td>
              <td className="ink3">{s.dropPct === undefined ? "–" : `${Math.round(s.dropPct)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="t-caption ink2 num funnel__side">
        Tweaks used: <b>{f.tweaksUsed ?? 0}</b> <span className="ink3">(optional, so not a step)</span>
      </p>
    </section>
  );
}

function Target({ name, value, unit, target, ok }: { name: string; value?: number; unit: string; target: string; ok?: boolean }) {
  const has = value !== undefined && Number.isFinite(value);
  return (
    <section className="metric" aria-label={`${name}: ${has ? `${Math.round(value!)}${unit}` : "no data yet"}. Target ${target}.`}>
      <p className="t-label ink2">{name}</p>
      <div className="metric__top">
        <b className="metric__value num">{has ? `${Math.round(value!)}${unit}` : "–"}</b>
        <span className="metric__state" data-ok={has ? String(!!ok) : undefined}>
          {has ? (ok ? "On target" : "Not there yet") : "No data yet"}
        </span>
      </div>
      <p className="t-caption ink3">Target: {target}</p>
    </section>
  );
}

export default function MetricsPage() {
  const [s, setS] = useState<MetricsSummary | null | "loading">("loading");
  useEffect(() => setS(metricsSummary()), []);
  const sum = s === "loading" ? null : s;

  return (
    <main className="metrics">
      <h1 className="t-title">How we&apos;re doing</h1>
      <p className="t-label ink2">Data on this phone only.</p>
      {s === "loading" ? (
        <p className="t-caption ink3">Loading…</p>
      ) : !sum ? (
        <p className="t-caption ink3">Nothing recorded yet, or the usage log is off under You.</p>
      ) : (
        <>
          <div className="metrics__list">
            <Target name="Time to order (middle value)" value={sum.medianSecondsToOrder} unit=" s" target="under 60 s" ok={sum.medianSecondsToOrder !== undefined && sum.medianSecondsToOrder < 60} />
            <Target name="Top pick taken" value={sum.firstPickAcceptedPct} unit="%" target="50% or more" ok={sum.firstPickAcceptedPct !== undefined && sum.firstPickAcceptedPct >= 50} />
            <Target name="Ordered again within 30 days" value={sum.reorderWithin30dPct} unit="%" target="40% or more" ok={sum.reorderWithin30dPct !== undefined && sum.reorderWithin30dPct >= 40} />
          </div>
          {sum.funnel && <Funnel f={sum.funnel} />}
          <div className="metrics__counts num" aria-label="Counts">
            {(Object.keys(COUNT_WORDS) as Array<keyof MetricsSummary["counts"]>).map((k) => (
              <span key={k} style={{ display: "contents" }}>
                <span className="ink2">{COUNT_WORDS[k]}</span>
                <b>{sum.counts[k] ?? 0}</b>
              </span>
            ))}
          </div>
        </>
      )}
      <div className="actionbar">
        <Link href="/" className="btn btn--solid">
          Back to the app
        </Link>
      </div>
    </main>
  );
}
