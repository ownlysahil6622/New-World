"use client";
// Ember shared pieces (docs/design/2030-visual-direction.md §8): the orb, the dock, the live order pill,
// the fixed bottom action bar and the keyboard lift. CSS only for motion; no animation library.
import { useEffect, type ReactNode } from "react";

/** Round 16: "paused" is the voice bar's still, grey orb. */
export type OrbState = "idle" | "listening" | "thinking" | "speaking" | "paused";

/** The living orb. Layers: halo, two ripples, body (swirl + mind), sheen. Decorative: the button around it carries the label. */
export function Orb({ state = "idle", size = "dock" }: { state?: OrbState; size?: "mini" | "dock" }) {
  return (
    <span className={`orb orb--${size}`} data-state={state} aria-hidden="true">
      <span className="orb__halo" />
      {size !== "mini" && (
        <>
          <span className="orb__ring" />
          <span className="orb__ring" />
        </>
      )}
      <span className="orb__body">
        <span className="orb__swirl" />
        <span className="orb__mind" />
      </span>
      <span className="orb__sheen" />
    </span>
  );
}

export function BrowseIcon({ filled }: { filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="2.2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2.2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2.2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2.2" />
    </svg>
  );
}

export function TypeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="2.5" y="6" width="19" height="12" rx="3" />
      <path d="M6.5 10h1M10 10h1M13.5 10h1M17 10h1M8 14h8" strokeLinecap="round" />
    </svg>
  );
}

/** The one bottom surface: Browse · orb · Type. Labels always shown. */
export function Dock({ browseOn, onBrowse, onType, children }: { browseOn?: boolean; onBrowse: () => void; onType: () => void; children: ReactNode }) {
  return (
    <nav className="dock glass" aria-label="Main">
      <button type="button" className="dock__side" data-on={browseOn || undefined} aria-current={browseOn ? "page" : undefined} onClick={onBrowse}>
        <BrowseIcon filled={browseOn} />
        Browse
      </button>
      {children}
      <button type="button" className="dock__side" onClick={onType}>
        <TypeIcon />
        Type
      </button>
    </nav>
  );
}

/**
 * The fixed bottom action bar (§6, system rule): never scrolls, sits above the safe area and the
 * on-screen keyboard. `inSheet` makes it sticky at the bottom of a sheet instead of the screen.
 */
export function ActionBar({ children, inSheet, className = "" }: { children: ReactNode; inSheet?: boolean; className?: string }) {
  return <div className={`actionbar${inSheet ? " actionbar--sheet" : ""} ${className}`}>{children}</div>;
}

/** Live order pill: black capsule at the top centre while an order is active. */
export function LivePill({
  minutes,
  progress,
  delivered,
  stage,
  expanded,
  onClick,
}: {
  minutes: number | null;
  progress: number;
  delivered: boolean;
  /** The order's real step ("Cooking", "On the way"): the pill never says more than is true. */
  stage?: string;
  expanded?: boolean;
  onClick: () => void;
}) {
  const C = 69.1;
  const off = C * (1 - Math.min(1, Math.max(0.04, progress)));
  const time = delivered ? "Here" : minutes === null ? "…" : `${minutes} min`;
  const label = delivered
    ? `Your food is at the door. ${expanded ? "Close tracker" : "Open tracker"}`
    : `Order: ${(stage ?? "on the way").toLowerCase()}${minutes !== null ? `, about ${minutes} minutes` : ""}. ${expanded ? "Close tracker" : "Open tracker"}`;
  return (
    <button type="button" className="live" data-expanded={expanded || undefined} onClick={onClick} aria-label={label}>
      <span className="live__ring" aria-hidden="true">
        <svg viewBox="0 0 26 26">
          <circle cx="13" cy="13" r="11" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="3" />
          <circle cx="13" cy="13" r="11" fill="none" stroke={delivered ? "#6FE39A" : "#FFB43E"} strokeWidth="3" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={off} />
        </svg>
      </span>
      {expanded && <span className="live__what">{delivered ? "Delivered" : stage ?? "On the way"}</span>}
      <b className="num">{time}</b>
      {expanded && (
        <svg className="live__chev" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}

/**
 * Lifts fixed bottom bars above the on-screen keyboard. Android Chrome resizes the layout for us
 * (interactive-widget=resizes-content); iOS Safari does not, so we read visualViewport into --kb.
 */
export function useKeyboardInset() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        root.style.setProperty("--kb", `${kb > 40 ? Math.round(kb) : 0}px`);
      });
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
}

export function Lock() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M5 7V5a3 3 0 016 0v2h.5A1.5 1.5 0 0113 8.5v5A1.5 1.5 0 0111.5 15h-7A1.5 1.5 0 013 13.5v-5A1.5 1.5 0 014.5 7H5zm1.5 0h3V5a1.5 1.5 0 00-3 0v2z" />
    </svg>
  );
}

export function Check({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
