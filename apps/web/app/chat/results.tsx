"use client";
// Shared pick helpers (round 7 trust, round 11 light, round 12 order of facts). Round 16 draws the answer itself
// in advisor.tsx (hero, runner-ups, reasons); the old ranked list, its sort menu and its rows are gone.
// Rules: every marker comes from the reply, and a missing marker renders nothing (never a made-up number).
import type { MatchCheck, OptionCard } from "@newworld/orders/types";
import { allergenWords, etaRange, rupees } from "../../lib/format";
import type { CardQuote } from "./parts";

/** The all-in total on screen: a re-quote after a quantity change wins over the original. */
export function totalOf(card: OptionCard, quote?: CardQuote): number {
  return quote?.state === "ok" ? quote.bill.grandTotalPaise : card.bill.grandTotalPaise;
}
export function etaOf(card: OptionCard, quote?: CardQuote) {
  return quote?.state === "ok" ? quote.eta : card.eta;
}

export function nameOf(card: OptionCard): string {
  return card.headline || card.dishes[0]?.name || "this";
}

const RULE_KINDS = new Set<MatchCheck["kind"]>(["diet", "allergy"]);
const SOFT_KINDS = new Set<MatchCheck["kind"]>(["spice", "budget"]);

/** Turns a check label into the words of the list promise: "Veg" -> "veg", "No peanuts" -> "peanut-free". */
function ruleWord(label: string): string {
  const no = label.match(/^No (.+)$/i);
  if (no) return `${no[1]!.toLowerCase().replace(/nuts$/, "nut").replace(/\s+/g, "-")}-free`;
  return /^(Jain)$/.test(label) ? label : label.toLowerCase();
}

/**
 * The one line over the list, e.g. "All 7 are veg and peanut-free. Checked." Only diet and allergy checks
 * that are true for EVERY option; nothing when there are none (or when match is missing anywhere).
 */
export function promiseLine(cards: OptionCard[]): string | null {
  if (!cards.length || cards.some((c) => !c.match?.checks?.length)) return null;
  const first = cards[0]!.match!.checks.filter((k) => RULE_KINDS.has(k.kind) && k.ok);
  const shared = first.filter((k) => cards.every((c) => c.match!.checks.some((x) => x.kind === k.kind && x.label === k.label && x.ok)));
  if (!shared.length) return null;
  const words = shared.map((k) => ruleWord(k.label));
  const list = words.length === 1 ? words[0]! : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
  const lead = cards.length === 1 ? "It's" : cards.length === 2 ? "Both are" : `All ${cards.length} are`;
  return `${lead} ${list}. Checked.`;
}

/** The dish-specific checks for the hero: spice and budget, ok or near. */
export function softChecks(card: OptionCard): MatchCheck[] {
  return (card.match?.checks ?? []).filter((k) => SOFT_KINDS.has(k.kind));
}
export const fmtCount = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

// ---------- Marks ----------

const TICK = "M3 8.5l3 3L13 4.5";
export function CheckMark({ ok }: { ok: boolean }) {
  return (
    <svg className="res-tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ok ? TICK : "M3 8h10"} />
    </svg>
  );
}

export type DismissVia = "tap" | "swipe" | "voice" | "key";

export function NotThis({ name, onClick, row }: { name: string; onClick: () => void; row?: boolean }) {
  return (
    <button type="button" className={`notthis${row ? " notthis--row" : ""}`} onClick={onClick} aria-label={`Not this: remove ${name} and show another`}>
      <span aria-hidden="true">✕</span> Not this
    </button>
  );
}

/** "Contains peanuts" when a pick touches the customer's own allergens (spec §1, the allergy line). */
export function allergyLineOf(dishes: Array<{ allergens: string[] }>, avoid?: string[]): string | null {
  if (!avoid?.length) return null;
  const hit = [...new Set(dishes.flatMap((d) => d.allergens).filter((a) => avoid.includes(a)))];
  return hit.length ? `Contains ${allergenWords(hit)}` : null;
}

/** Round 21 (pink-brand-spec §2): an allergy warning never relies on colour alone. It is true red (never the
 *  brand pink) and always carries the warning icon and the word "Allergy". */
export function AllergyTag() {
  return (
    <span className="allergy-tag">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path d="M8 1.6 15 14H1L8 1.6Z" fill="currentColor" />
        <path d="M8 6v3.6" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="8" cy="11.7" r="0.95" fill="#FFFFFF" />
      </svg>
      Allergy
    </span>
  );
}

/** "[!] Allergy · Contains peanuts": the line under a pick that touches the customer's own allergens. */
export function AllergyLine({ text, as: Tag = "p", className = "" }: { text: string; as?: "p" | "span"; className?: string }) {
  return (
    <Tag className={`allergy-line ${className}`.trim()} role="note">
      <AllergyTag />
      <span className="allergy-line__sep" aria-hidden="true"> · </span>
      {text}
    </Tag>
  );
}

/**
 * Round 23 (decision 0017): stands where Order was on a card the customer's rules now rule out (an allergy or a
 * stricter diet said after the card appeared). Allergy: the red tag, icon and the word "Allergy", then the human
 * words ("Contains tree nuts"). Diet: plain grey words ("Not veg"). Never a button.
 */
export function BlockedNote({ block, className = "" }: { block: { kind: "allergy" | "diet"; label: string }; className?: string }) {
  return (
    <span className={`blocked-note ${className}`.trim()} data-kind={block.kind} role="note">
      {block.kind === "allergy" && <AllergyTag />}
      <span className="blocked-note__text">{block.label}</span>
    </span>
  );
}

/** "₹356 in total · 32–42 min · ★ 4.5": the price leads, in ink; the rest is quiet. */
export function FactLine({ total, loading, eta, rating, forN, allIn = true, size = "card" }: { total: number; loading?: boolean; eta: { minMinutes: number; maxMinutes: number }; rating?: number; forN?: number; allIn?: boolean; size?: "card" | "row" }) {
  return (
    <span className={`fact-line fact-line--${size} num`}>
      <b>{loading ? "…" : rupees(total)}</b>
      <span>
        {forN ? ` for ${forN}` : ""}
        {allIn ? " in total" : ""} · <span className="res-nowrap">{etaRange(eta)}</span>
        {rating !== undefined && (
          <>
            {" · "}
            <span className="res-star">★ {rating.toFixed(1)}</span>
          </>
        )}
      </span>
    </span>
  );
}
