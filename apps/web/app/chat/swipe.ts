"use client";
// Round 11 (round11-light-spec §5): swipe left on a pick is a shortcut for "Not this", never the only way.
// It starts only after 10px of travel within 30° of horizontal, so vertical scrolling always wins
// (the element is touch-action: pan-y, and the browser's own scroll cancels us). Commit: past 35% of the
// width, or a left fling faster than 0.6 px/ms after at least 48px. A second finger cancels. Swipe right: a 12px rubber band.
import { useRef, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from "react";
import { prefersReducedMotion } from "./a11y";

const START = 10;
const TAN30 = 0.577;
const COMMIT_FRACTION = 0.35;
const FLING = 0.6;
const FLING_MIN = 48;

export function useSwipeDismiss(onCommit: () => void, enabled: boolean) {
  const body = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const s = useRef<null | { id: number; x0: number; y0: number; dx: number; h: boolean; lastX: number; lastT: number; v: number; armed: boolean }>(null);
  const swallowClick = useRef(false);

  function reset(animate: boolean) {
    const el = body.current;
    if (el) {
      el.style.transition = animate ? "transform var(--nw-dur-snappy) var(--nw-spring-snappy)" : "";
      el.style.transform = "";
    }
    if (root.current) {
      delete root.current.dataset.swiping;
      delete root.current.dataset.armed;
    }
    s.current = null;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if (!enabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (s.current) return reset(true); // a second finger cancels
    s.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, h: false, lastX: e.clientX, lastT: e.timeStamp, v: 0, armed: false };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const st = s.current;
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x0;
    const dy = e.clientY - st.y0;
    if (!st.h) {
      if (Math.abs(dx) < START && Math.abs(dy) < START) return;
      if (Math.abs(dx) >= START && Math.abs(dy) <= Math.abs(dx) * TAN30) {
        st.h = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* capture is optional */
        }
        if (root.current) root.current.dataset.swiping = "";
      } else {
        s.current = null; // vertical: the page scrolls, we stay out of it
        return;
      }
    }
    const dt = Math.max(1, e.timeStamp - st.lastT);
    st.v = (e.clientX - st.lastX) / dt;
    st.lastX = e.clientX;
    st.lastT = e.timeStamp;
    st.dx = dx;
    const el = body.current;
    if (!el) return;
    const reduce = prefersReducedMotion();
    const x = dx < 0 ? dx : Math.min(12, dx * 0.3);
    if (!reduce) {
      el.style.transition = "none";
      el.style.transform = `translateX(${x}px)`;
    }
    const armed = -dx > el.offsetWidth * COMMIT_FRACTION;
    if (armed !== st.armed) {
      st.armed = armed;
      if (root.current) {
        if (armed) root.current.dataset.armed = "";
        else delete root.current.dataset.armed;
      }
      if (armed)
        try {
          navigator.vibrate?.(8);
        } catch {
          /* no vibration */
        }
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLElement>) {
    const st = s.current;
    if (!st || e.pointerId !== st.id) return;
    if (!st.h) {
      s.current = null;
      return;
    }
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 350);
    const el = body.current;
    // A fling counts only after a real drag (FLING_MIN), so a quick flick at the edge of a scroll never removes a pick.
    const commit = st.dx < 0 && (st.armed || (st.v < -FLING && -st.dx >= FLING_MIN));
    if (commit && el) {
      el.style.transition = "transform var(--nw-dur-swipe-out) var(--nw-ease-out), opacity var(--nw-dur-swipe-out) var(--nw-ease-out)";
      el.style.transform = "translateX(-110%)";
      el.style.opacity = "0";
      s.current = null;
      onCommit();
      return;
    }
    reset(true);
  }

  function onPointerCancel() {
    if (s.current) reset(true);
  }

  /** After a swipe, the tap that ends it must not open the sheet. */
  function onClickCapture(e: ReactMouseEvent) {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.preventDefault();
    e.stopPropagation();
  }

  return { body, root, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture } };
}
