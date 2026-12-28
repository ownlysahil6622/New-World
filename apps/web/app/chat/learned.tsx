"use client";
// "You" (spec 2030 §7, round 12 §4.12): never shown · your orders · your taste · settings · prototype, then the
// destructive actions last. Edits apply at once.
import { useState } from "react";
import type { SpiceLevel } from "@newworld/orders/types";
import type { DemoCustomer, LearnedPatch, LearnedProfile } from "../../lib/api";
import type { DemoSpeed } from "../../lib/me";
import { DemoList, useSetupInfo } from "./setup";
import { allergenWords, rupees } from "../../lib/format";
import { Sheet } from "./sheets";
import { primeSpeech, speak, type Lang } from "./voice";
import { ClearMyData, UsageSection } from "./feedback";
import { noteLine, type TasteNote } from "./round8";
import type { TurnedDown } from "./turneddown";
import { VERSION_LABEL } from "../version";

const SPICE: Array<[SpiceLevel, string]> = [
  [1, "Mild"],
  [2, "Medium"],
  [3, "Hot"],
];
const LANGS: Array<[Lang, string, string]> = [
  ["auto", "Auto", "Automatic"],
  ["en", "EN", "English"],
  ["hi", "हि", "Hindi"],
];
const spiceBucket = (l: SpiceLevel): SpiceLevel => (l <= 1 ? 1 : l >= 3 ? 3 : 2);

export function LearnedSheet({
  learned,
  said,
  dietLabel,
  who,
  speed,
  onSpeed,
  onEditProfile,
  onUseDemo,
  currentId,
  onPatch,
  onForget,
  onEditAllergies,
  onHelp,
  onStartOver,
  lang,
  onLang,
  onOrders,
  walletPaise = 0,
  notes = null,
  dishName,
  onDeleteNote,
  turnedDown,
  onUndoTurnedDown,
  onClearTurnedDown,
  onClose,
}: {
  learned: LearnedProfile | null;
  said: string;
  dietLabel: string;
  /** Who this phone is ordering as. demo: a seeded demo customer, not their own profile. */
  who: { name: string; area: string; diet: string; demo: boolean } | null;
  speed: DemoSpeed;
  onSpeed: (v: DemoSpeed) => void;
  onEditProfile: () => void;
  onUseDemo: (d: DemoCustomer) => void;
  currentId: string;
  onPatch: (p: LearnedPatch) => Promise<void>;
  onForget: () => Promise<void>;
  onEditAllergies: () => void;
  onHelp: () => void;
  onStartOver: () => void;
  lang: Lang;
  onLang: (l: Lang) => void;
  /** Past orders live here only (review r3 fix 8, Steve's call). */
  onOrders: () => void;
  /** Credit from "Something wrong?" (round 4). Shown only above 0. */
  walletPaise?: number;
  /** Round 8: notes from the door moment, newest first. null while loading. */
  notes?: TasteNote[] | null;
  dishName?: (dishId: string) => string | undefined;
  /** Instant on screen (Chat removes it first, the server follows). */
  onDeleteNote?: (id: string) => void;
  /** Round 22: dishes turned down on this phone (newest first). Undo lets one show again. */
  turnedDown?: TurnedDown[];
  onUndoTurnedDown?: (dishId: string) => void;
  onClearTurnedDown?: () => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [avoid, setAvoid] = useState("");
  const [budget, setBudget] = useState<{ min: string; max: string } | null>(null);
  const [confirmForget, setConfirmForget] = useState(false);
  const [demos, setDemos] = useState(false);

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await f();
    } catch {
      setError("Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!learned) {
    return (
      <Sheet title="You" onClose={onClose} closeLabel="Done">
        <p className="t-caption ink3">Loading…</p>
      </Sheet>
    );
  }
  const L = learned;
  const bucket = spiceBucket(L.spice.level);

  // Round 21: nobody is asked up front, so an empty list means none mentioned yet, not a stated "none".
  const safety = L.allergens.length ? `no ${allergenWords(L.allergens)}` : "no allergies mentioned";

  // Round 12 §4.12: five cards. What we will never show you first; the destructive actions last.
  return (
    <Sheet title="You" onClose={onClose} closeLabel="Done">
      <div className="learned">
        {who && (
          <p className="t-caption ink3 you__who">
            {who.demo ? `${who.name.replace(/\s*\(demo\)\s*$/i, "")} (demo) · ` : ""}
            {who.area}
            <button type="button" className="you__edit" onClick={onEditProfile} aria-label="Edit your profile: name, area and diet">
              Edit
            </button>
          </p>
        )}
        <p className="t-label learned__said" role="status" aria-live="polite">
          {said}
        </p>
        {error && (
          <p className="note note--warn" role="alert">
            {error}
          </p>
        )}

        <section className="learned__allergy" aria-labelledby="l-never">
          <p>
            <b id="l-never" className="learned__never">
              Never shown
            </b>
            <br />
            {dietLabel ? `${dietLabel} · ` : ""}
            {safety}. {L.allergens.length ? "Set by you, never learned." : "Tell me any time, or tap Change."}
          </p>
          <button type="button" className="btn btn--sm btn--quiet" onClick={onEditAllergies}>
            Change
          </button>
        </section>

        <div className="you__card you__card--bare">
          <button type="button" className="orders-row" onClick={onOrders}>
            <span>
              <strong>Your orders</strong>
              <span className="t-caption ink3">Past orders and one-tap reorder</span>
            </span>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {walletPaise > 0 && (
            <p className="wallet-row">
              <strong className="num">{rupees(walletPaise)} credit</strong>
              <span className="t-caption ink3">Comes off your next order by itself.</span>
            </p>
          )}
        </div>

        <section className="you__card" aria-labelledby="l-taste">
          <h3 id="l-taste" className="learned__h">
            Your taste
          </h3>
          {onDeleteNote && (
            <div className="learned__row" aria-labelledby="l-notes">
              <h4 id="l-notes" className="you__sub">
                What I&apos;ve learned
              </h4>
              {notes === null ? (
                <p className="t-caption ink3">Loading…</p>
              ) : notes.length ? (
                <ul className="notes">
                  {notes.map((n) => {
                    const dish = dishName?.(n.dishId);
                    return (
                      <li key={n.id} className="note-row" data-kind={n.kind}>
                        <span className="note-row__text">
                          <strong>{dish ?? (n.kind === "loved" ? "A dish you loved" : "A dish that wasn't for you")}</strong>
                          <span className="t-caption ink3 num">{noteLine(n)}</span>
                        </span>
                        <button type="button" className="btn btn--sm btn--quiet" onClick={() => onDeleteNote(n.id)} aria-label={`Delete: ${dish ? `${dish}, ` : ""}${noteLine(n)}`}>
                          Delete
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="t-caption ink3">Nothing yet. When food arrives, tell me how it was and I&apos;ll remember it here.</p>
              )}
              {notes && notes.length > 0 && <p className="t-caption ink3">These only change what I suggest. Your diet and allergies always win.</p>}
            </div>
          )}

          {turnedDown && onUndoTurnedDown && (
            <div className="learned__row" aria-labelledby="l-turned">
              <h4 id="l-turned" className="you__sub">
                Dishes you turned down
              </h4>
              {turnedDown.length ? (
                <>
                  <ul className="notes turned">
                    {turnedDown.map((t) => {
                      const name = t.name ?? dishName?.(t.dishId) ?? "A dish you turned down";
                      return (
                        <li key={t.dishId} className="note-row" data-turned={t.dishId}>
                          <span className="note-row__text">
                            <strong>{name}</strong>
                            {t.kitchen && <span className="t-caption ink3">{t.kitchen}</span>}
                          </span>
                          <button type="button" className="btn btn--sm btn--quiet" onClick={() => onUndoTurnedDown(t.dishId)} aria-label={`Undo: show ${name} again`}>
                            Undo
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="t-caption ink3 turned__foot">
                    <span>I won&apos;t show these again. Kept on this phone only.</span>
                    {onClearTurnedDown && turnedDown.length > 1 && (
                      <button type="button" className="btn--text btn--inline" onClick={onClearTurnedDown}>
                        Clear all
                      </button>
                    )}
                  </p>
                </>
              ) : (
                <p className="t-caption ink3">None. Say &ldquo;not this&rdquo; on a dish and I won&apos;t show it again.</p>
              )}
            </div>
          )}

          <div className="learned__row">
            <h4 id="l-spice" className="you__sub">
              Spice
            </h4>
            <div className="seg" role="radiogroup" aria-labelledby="l-spice">
              {SPICE.map(([v, label]) => (
                <button key={v} type="button" role="radio" aria-checked={bucket === v} disabled={busy} onClick={() => bucket !== v && run(() => onPatch({ spiceLevel: v }))}>
                  {label}
                </button>
              ))}
            </div>
            <p className="t-caption ink3">
              {SPICE.find(([v]) => v === bucket)?.[1]} · {L.spice.source}
            </p>
          </div>

          <div className="learned__row">
            <h4 className="you__sub">Budget</h4>
            {budget ? (
              <form
                className="budget"
                onSubmit={(e) => {
                  e.preventDefault();
                  const min = Math.round(Number(budget.min));
                  const max = Math.round(Number(budget.max));
                  if (!(min > 0 && max > 0)) {
                    setError("Enter two amounts in rupees.");
                    return;
                  }
                  void run(async () => {
                    await onPatch({ budget: { minPaise: min * 100, maxPaise: max * 100 } });
                    setBudget(null);
                  });
                }}
              >
                <label>
                  <span className="sr-only">From, in rupees</span>₹
                  <input inputMode="numeric" pattern="[0-9]*" value={budget.min} onChange={(e) => setBudget({ ...budget, min: e.target.value.replace(/\D/g, "") })} />
                </label>
                <span aria-hidden="true">to</span>
                <label>
                  <span className="sr-only">To, in rupees</span>₹
                  <input inputMode="numeric" pattern="[0-9]*" value={budget.max} onChange={(e) => setBudget({ ...budget, max: e.target.value.replace(/\D/g, "") })} />
                </label>
                <button type="submit" className="btn btn--sm btn--glass" disabled={busy}>
                  Save
                </button>
              </form>
            ) : (
              <p className="learned__line">
                <span>
                  {L.budget ? `Usually ${rupees(L.budget.minPaise)}–${rupees(L.budget.maxPaise)} an order` : "Not set"}
                  {L.budget && <small className="t-caption ink3"> · {L.budget.source}</small>}
                </span>
                <button
                  type="button"
                  className="btn btn--sm btn--quiet"
                  onClick={() =>
                    setBudget({
                      min: L.budget ? String(L.budget.minPaise / 100) : "",
                      max: L.budget ? String(L.budget.maxPaise / 100) : "",
                    })
                  }
                >
                  Edit
                </button>
              </p>
            )}
          </div>

          <div className="learned__row">
            <h4 className="you__sub">Avoid</h4>
            {L.avoid.length > 0 && (
              <ul className="tags">
                {L.avoid.map((a) => (
                  <li key={a.id} className="tag">
                    <span>
                      {a.label} <small>{a.source}</small>
                    </span>
                    <button type="button" aria-label={`Remove ${a.label}`} disabled={busy} onClick={() => run(() => onPatch({ removeAvoid: a.id }))}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="addrow"
              onSubmit={(e) => {
                e.preventDefault();
                const v = avoid.trim();
                if (!v) return;
                void run(async () => {
                  await onPatch({ addAvoid: v });
                  setAvoid("");
                });
              }}
            >
              <label htmlFor="avoid-add" className="sr-only">
                Something to avoid
              </label>
              <input id="avoid-add" className="well" placeholder="e.g. mushrooms" value={avoid} maxLength={40} onChange={(e) => setAvoid(e.target.value)} />
              <button type="submit" className="btn btn--sm btn--glass" disabled={busy || !avoid.trim()}>
                Add
              </button>
            </form>
          </div>

          <div className="learned__row">
            <h4 className="you__sub">Favourites</h4>
            {L.favourites.length ? (
              <ul className="tags">
                {L.favourites.map((f) => (
                  <li key={f.id} className="tag">
                    <span>
                      {f.label} <small>{f.source}</small>
                    </span>
                    <button type="button" aria-label={`Remove ${f.label}`} disabled={busy} onClick={() => run(() => onPatch({ removeFavourite: f.id }))}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="t-caption ink3">Nothing yet. I&apos;ll learn from what you order.</p>
            )}
          </div>

          {L.watching.length > 0 && (
            <div className="learned__row">
              <h4 className="you__sub">Noticing</h4>
              {L.watching.map((w) => (
                <p key={w} className="t-caption ink3">
                  {w}
                </p>
              ))}
            </div>
          )}
          <Switch label="Pause learning" checked={L.learningPaused} disabled={busy} onChange={(v) => run(() => onPatch({ learningPaused: v }))} />
        </section>

        <section className="you__card" aria-labelledby="l-settings">
          <h3 id="l-settings" className="learned__h">
            Settings
          </h3>
          <div className="learned__row">
            <h4 id="l-lang" className="you__sub">
              Language
            </h4>
            <div className="seg" role="radiogroup" aria-labelledby="l-lang">
              {LANGS.map(([v, label, name]) => (
                <button key={v} type="button" role="radio" aria-checked={lang === v} aria-label={name} onClick={() => lang !== v && onLang(v)}>
                  {label}
                </button>
              ))}
            </div>
            <p className="t-caption ink3">What I listen for when you talk. Pick हि if you speak Hindi.</p>
          </div>
          <Switch label="Read totals aloud" checked={L.readTotalsAloud} disabled={busy} onChange={(v) => run(() => onPatch({ readTotalsAloud: v }))} />
          <div className="learned__row">
            <h4 id="l-speed" className="you__sub">
              Demo speed
            </h4>
            <div className="seg seg--two" role="radiogroup" aria-labelledby="l-speed">
              {(
                [
                  ["fast", "Fast"],
                  ["real", "Real"],
                ] as const
              ).map(([v, label]) => (
                <button key={v} type="button" role="radio" aria-checked={speed === v} onClick={() => speed !== v && onSpeed(v)}>
                  {label}
                </button>
              ))}
            </div>
            <p className="t-caption ink3">
              {speed === "fast" ? "Tracking plays out in about a minute, for trying the app." : "Tracking takes as long as real delivery, about 20 to 45 minutes."} Applies to the
              next order you pay for.
            </p>
          </div>
          <VoiceCheck />
          <button type="button" className="btn--text you__link" onClick={onHelp}>
            Help
          </button>
        </section>

        <section className="you__card" aria-labelledby="l-proto">
          <h3 id="l-proto" className="learned__h">
            Prototype
          </h3>
          {who?.demo && <p className="t-caption ink3">This is a demo customer with someone else&apos;s past orders. Start over to make it yours.</p>}
          {demos ? (
            <DemoPicker current={currentId} onPick={onUseDemo} />
          ) : (
            <button type="button" className="btn--text you__link" onClick={() => setDemos(true)}>
              {who?.demo ? "Switch demo customer" : "Try the demo profile"}
            </button>
          )}
          <UsageSection withClear={false} />
          <p className="t-caption ink3 learned__sample">Ratings and reviews are sample data in this prototype.</p>
        </section>

        <footer className="you__end">
          {confirmForget ? (
            <div className="forget" role="alertdialog" aria-label="Forget everything?">
              <p>Forget everything I&apos;ve learned? Allergies and diet stay.</p>
              <div>
                <button
                  type="button"
                  className="btn btn--sm btn--danger"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await onForget();
                      setConfirmForget(false);
                    })
                  }
                >
                  Forget
                </button>
                <button type="button" className="btn--text" onClick={() => setConfirmForget(false)}>
                  Keep
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn--text learned__forget" onClick={() => setConfirmForget(true)}>
              Forget everything
            </button>
          )}
          <ClearMyData />
          <button type="button" className="btn--text learned__forget" onClick={onStartOver}>
            Start over
          </button>
          <p className="t-caption ink3 version">{VERSION_LABEL}</p>
        </footer>
      </div>
    </Sheet>
  );
}

function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

/** A one-tap check so a customer (or Sahil) can see what this phone's browser supports. */
function VoiceCheck() {
  const [report, setReport] = useState<string | null>(null);
  function test() {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown; speechSynthesis?: SpeechSynthesis };
    const listen = !!(w.SpeechRecognition || w.webkitSpeechRecognition);
    const canSpeak = !!w.speechSynthesis;
    const voices = canSpeak ? w.speechSynthesis!.getVoices().length : 0;
    const standaloneIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) && (navigator as unknown as { standalone?: boolean }).standalone === true;
    primeSpeech();
    const spoke = speak("Sound is working. Namaste!", "en-IN", () => {});
    const parts = [
      listen ? "Listening: available" : standaloneIOS ? "Listening: not available in iPhone home-screen apps. Open the link in Safari to talk." : "Listening: not available in this browser",
      canSpeak && spoke ? `Talking back: on (${voices || "default"} voices)` : "Talking back: not available in this browser",
    ];
    setReport(parts.join(" · "));
  }
  return (
    <section className="learned__switches" aria-label="Voice check">
      <button type="button" className="btn btn--sm btn--glass" onClick={test}>
        Test voice and sound
      </button>
      {report && (
        <p className="t-caption ink2" role="status">
          {report}
        </p>
      )}
    </section>
  );
}

function DemoPicker({ current, onPick }: { current: string; onPick: (d: DemoCustomer) => void }) {
  const { info } = useSetupInfo();
  return <DemoList info={info} current={current} onPick={onPick} />;
}
