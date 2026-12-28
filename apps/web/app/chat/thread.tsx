"use client";
// Round 13: a conversation that keeps the thread. Spec: docs/design/round13-conversation-spec.md ·
// Contract: docs/decisions/0010-conversation-spec.md.
// The pieces: the thread anchor in the top bar, the divider over a "more" batch, the reply chips (every
// reply ends with 2–3; they wrap, never scroll sideways), the mention (the agent pointing at one card
// already on screen) and the close well (the one-line summary before Order).
// Every fact here comes from the reply or the catalogue. Every ₹ comes from a quote (the card's bill or
// the close's quoted total), never from arithmetic in the UI.
import { useEffect, useRef, useState } from "react";
import type { AgentReply, Diet, OptionCard, ReplyAction, Tweak } from "@newworld/orders/types";
import { allergenWords, etaRange, rupees } from "../../lib/format";
import { DietMark, type CardQuote } from "./parts";
import { BlockedNote, allergyLineOf, etaOf, nameOf, totalOf } from "./results";
import { cardDiet, foodLine, CLAUSE_MAX, ROW_LINE_MAX } from "./foodline";
import { DishTile, FoodIcon, familyFor } from "./foodtile";
import { categoryOf, tileIcon } from "./swatch.ts";
import { oneTotal } from "./round31";

// ---------- The thread as the UI keeps it ----------

/** What we are still looking for. Shown as the anchor pill; null when there is no thread. */
export interface ThreadView {
  /** Changes when a brand-new request replaces the thread (the anchor crossfades). */
  id: string;
  /** "Biryani", "veg", "under ₹400", "mild", "for 2": dish first, dropped from the end to fit. */
  facets: string[];
  /** The plural noun for "3 more biryanis" (lower case). */
  noun: string;
  /** The facet that changed on the last turn (tinted for 1.2 s). */
  changed?: string;
  /** What the edit sheet starts from. */
  dish?: string;
  /** Every fit near the customer has been shown: no "Show 3 more" (the honesty line says so). */
  exhausted?: boolean;
}

/** The reply as round 13 reads it. `kind` is optional: an agent may say what kind of reply it is. */
export type Reply13 = AgentReply & { kind?: string };

// Round 19: plural lives in counts.ts (pure, unit-tested); re-exported for older imports.
export { plural } from "./counts";

export function facetLabel(f: string | { label: string }): string {
  return typeof f === "string" ? f : f.label;
}

/** The anchor's words: the dish capitalised, the rest as given. */
export function anchorText(t: ThreadView): string {
  return t.facets.map((f, i) => (i === 0 ? f.charAt(0).toUpperCase() + f.slice(1) : f)).join(" · ");
}

// ---------- The anchor (top bar) ----------

/**
 * "Biryani · veg · under ₹400 ⌄  ✕". Text button opens "What we're looking for"; ✕ starts fresh.
 * Facets are dropped from the end to fit (never an ellipsis).
 */
export function ThreadAnchor({ thread, onEdit, onClear, disabled }: { thread: ThreadView; onEdit: () => void; onClear: () => void; disabled?: boolean }) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(thread.facets.length);
  // Re-measure when the facets change: drop facets from the end until the line fits.
  useEffect(() => setShown(thread.facets.length), [thread.facets.join("|")]);
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    if (el.scrollWidth > el.clientWidth + 1 && shown > 1) setShown((n) => n - 1);
  });
  const visible = thread.facets.slice(0, shown);
  const spoken = thread.facets.join(", ");
  return (
    <div className="anchor" key={thread.id}>
      <button type="button" className="anchor__text" onClick={onEdit} disabled={disabled} aria-label={`Looking for: ${spoken}. Edit`} aria-haspopup="dialog">
        <span ref={textRef} className="anchor__words">
          {visible.map((f, i) => (
            <span key={`${i}-${f}`} className="anchor__facet" data-changed={thread.changed === f || undefined}>
              {i > 0 && <span aria-hidden="true"> · </span>}
              {i === 0 ? f.charAt(0).toUpperCase() + f.slice(1) : f}
            </span>
          ))}
        </span>
        <svg className="anchor__chev" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button type="button" className="anchor__clear" onClick={onClear} disabled={disabled} aria-label="Start fresh">
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  );
}

// ---------- Reply chips: every reply ends with somewhere to go ----------

/** Words to send (echoed as the customer's message), a structured action, or a one-tap tweak. */
/** Round 16: `local` chips act on the answer on screen ("Why this?" expands the hero's reasons; "Show 2 others"). */
export type Chip = { label: string; text?: string; action?: ReplyAction; tweak?: Tweak; local?: "why" | "others"; /** Round 24 (0019): the step toward the bill ("Order this", round 29): a filled pink chip. */ primary?: boolean };

/** Wrapping chips under a reply. Only the latest reply's chips are live; older rows are not drawn. */
export function ReplyChips({ chips, busy, onChip, label = "Next steps", moods }: { chips: Chip[]; busy: boolean; onChip: (c: Chip) => void; label?: string; moods?: boolean }) {
  if (!chips.length) return null;
  // Round 20 (research 0009 item 9): "what should I eat today?" gets category choices ("Burgers · 90").
  // Labels with a count are categories: a tidy wrap of larger chips, each with its dish icon and the count.
  const cats = chips.map((c) => categoryOf(c.label));
  if (cats.filter((c) => c.count !== undefined).length >= Math.max(2, Math.ceil(chips.length / 2))) {
    return (
      <div className="catchips" role="group" aria-label="Categories">
        {chips.map((c, i) => {
          const cat = cats[i]!;
          return (
            <button
              key={c.label}
              type="button"
              className="catchip"
              disabled={busy}
              onClick={() => onChip(c)}
              aria-label={cat.count !== undefined ? `${cat.name}, ${cat.count} ${cat.count === 1 ? "option" : "options"}` : cat.name}
            >
              <span className="catchip__icon" aria-hidden="true">
                <FoodIcon icon={tileIcon(cat.name)} size={22} />
              </span>
              <span className="catchip__name">{cat.name}</span>
              {cat.count !== undefined && <span className="catchip__count num" aria-hidden="true">{cat.count} {cat.count === 1 ? "option" : "options"}</span>}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div className="replychips" data-moods={moods || undefined} role="group" aria-label={label}>
      {chips.map((c) => (
        <button key={c.label} type="button" className={`chip chip--btn replychips__chip${c.primary ? " chip--primary" : ""}`} disabled={busy} onClick={() => onChip(c)}>
          {c.label}
        </button>
      ))}
    </div>
  );
}

// ---------- The mention: the agent points at one card already on screen ----------

export function MentionCard({
  card,
  quote,
  ring,
  avoid,
  onOpen,
}: {
  card: OptionCard;
  quote?: CardQuote;
  /** The answer wears the ring; a second (compared) mention does not. */
  ring: boolean;
  avoid?: string[];
  onOpen: () => void;
}) {
  const first = card.dishes[0];
  const mark = cardDiet(card.dishes);
  const name = nameOf(card);
  const total = totalOf(card, quote);
  const eta = etaOf(card, quote);
  const allergy = allergyLineOf(card.dishes, avoid);
  const food = foodLine(card.dishes, CLAUSE_MAX.row, ROW_LINE_MAX);
  return (
    <div className="mention" data-ring={ring || undefined}>
      <button
        type="button"
        className="mention__open"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`${name} from ${card.restaurant.name}.${allergy ? ` ${allergy}.` : ""}${food ? ` ${food}.` : ""} ${rupees(total)} in total, ${eta.minMinutes} to ${eta.maxMinutes} minutes. Opens details and checks.`}
      >
        <span className="res-row__art">{first && <DishTile name={first.name} id={first.dishId} family={familyFor(first.name, card.headline)} diet={first.diet} photo={first.photo} size="small" />}</span>
        <span className="res-row__mid">
          <span className="res-row__name">
            {mark && <DietMark diet={mark} />}
            <span>{name}</span>
          </span>
          {allergy ? <span className="res-row__food allergy-line">{allergy}</span> : food && <span className="res-row__food">{food}</span>}
          <span className="fact-line fact-line--row num">
            <b>{rupees(total)}</b>
            <span>
              {" "}in total · <span className="res-nowrap">{etaRange(eta)}</span>
            </span>
          </span>
        </span>
        <svg className="mention__chev" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}

// ---------- The close well ----------

/** The confidence close as the UI shows it. `totalPaise` is the quote's grand total, the bill's number. */
export interface CloseView {
  dishId: string;
  restaurantId: string;
  quoteId: string;
  /** The agent's one line, shown verbatim when the parts below are missing. */
  line: string;
  qty: number;
  totalPaise?: number;
  eta?: { minMinutes: number; maxMinutes: number };
  name?: string;
  /** The rest of the card the close is about ("4 Tandoori Roti"), from the agent's line. Its ₹ is in the total. */
  with?: string;
  kitchen?: string;
  area?: string;
  diet?: Diet;
  allergens?: string[];
  /** The bill came back with a different total: the old ₹ is struck through. */
  movedToPaise?: number;
}

/** The close as the agent sent it: every number is the quote's (decision 0010 §4). */
export function closeOf(reply: AgentReply): CloseView | undefined {
  const c = reply.close;
  if (!c) return undefined;
  // "Kadai Paneer + 4 Tandoori Roti, Sarson Dhaba · ...": the lines after the dish are part of the same quote.
  const head = c.line.split(" · ")[0] ?? "";
  const parts = head.replace(/, [^,]+$/, "").split(" + ");
  const withWhat = parts.length > 1 ? parts.slice(1).join(", ") : undefined;
  return { dishId: c.dishId, restaurantId: c.restaurantId, quoteId: c.quoteId, line: c.line, qty: c.qty || 1, totalPaise: c.totalPaise, eta: c.eta, ...(withWhat ? { with: withWhat } : {}) };
}

/**
 * The close well. `compact` when the mention right above already shows the dish: the well then carries
 * only what the mention doesn't (quantity, where it goes, the quoted ₹ and time, what we checked).
 */
export function CloseWell({ close, avoid, dietWord, compact, onOrder, orderDisabled, blocked }: { close: CloseView; avoid?: string[]; dietWord?: string; compact?: boolean; /** Round 16: Order lives on the well (opens the bill), not pinned. */ onOrder?: () => void; orderDisabled?: boolean; /** Round 23: ruled out by the customer's rules: the reason stands where Order was. */ blocked?: { kind: "allergy" | "diet"; label: string } | null }) {
  const allergy = close.allergens && !blocked ? allergyLineOf([{ allergens: close.allergens }], avoid) : null;
  // Decision 0007 wording: "no peanuts listed", never "safe" or "allergen-free".
  const checks = [dietWord, ...(avoid?.length && close.allergens && !allergy ? [`no ${avoid.map((x) => allergenWords([x])).join(", no ")} listed`] : [])].filter(Boolean);
  const hasParts = (compact || !!close.name) && close.totalPaise !== undefined;
  if (!hasParts)
    return (
      <div className="close" aria-label="Your order">
        <p className="close__line">{oneTotal(close.line)}</p>
      </div>
    );
  const moved = close.movedToPaise !== undefined && close.movedToPaise !== close.totalPaise;
  return (
    <div className="close" data-compact={compact || undefined} data-blocked={blocked ? blocked.kind : undefined} role="group" aria-label={`Your order: ${close.name ?? "this"} times ${close.qty}, ${rupees(close.totalPaise!)} in total`}>
      {!compact && (
        <p className="close__name">
          {close.diet && <DietMark diet={close.diet} />}
          <span>
            {close.name} × {close.qty}
          </span>
        </p>
      )}
      {compact && <p className="close__eyebrow">Your order{close.qty > 1 ? `: ${close.qty} of these` : ""}</p>}
      {close.with && <p className="close__where">with {close.with}</p>}
      {(close.kitchen || close.area) && <p className="close__where">{[close.kitchen, close.area && `to ${close.area}`].filter(Boolean).join(" · ")}</p>}
      {allergy && <p className="allergy-line close__allergy">{allergy}</p>}
      <p className="close__total num">
        {moved ? (
          <>
            <s className="ink3">{rupees(close.totalPaise!)}</s> <b>{rupees(close.movedToPaise!)}</b>
          </>
        ) : (
          <b key={close.totalPaise} className="xfade">
            {rupees(close.totalPaise!)}
          </b>
        )}
        {/* The bill's own time words (the same quote's ETA), so the two never disagree. */}
        <span className="close__eta"> in total{close.eta ? ` · ${etaRange(close.eta)}` : ""}</span>
      </p>
      {checks.length > 0 && (
        <p className="close__checks">
          <svg className="res-tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 8.5l3 3L13 4.5" />
          </svg>
          Checked: {checks.join(" · ")}
        </p>
      )}
      {moved && <p className="close__moved">Price changed since I said {rupees(close.totalPaise!)}</p>}
      {blocked && <BlockedNote block={blocked} className="close__order" />}
      {onOrder && !blocked && (
        <button
          type="button"
          className="adv-order close__order"
          disabled={orderDisabled}
          onClick={onOrder}
          aria-label={`Order ${close.name ?? "this"}, ${rupees(close.totalPaise!)} in total. You'll see the bill before paying.`}
        >
          Order
        </button>
      )}
    </div>
  );
}
