"use client";
// Dish details (decision 0003, item 7): tap any dish in Browse or on an option card.
// What it is, how many it serves, spice, diet, allergens, and Add. No surprises.
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Allergen, Diet, Photo, SpiceLevel } from "@newworld/orders/types";
import { allergenWords, rupees } from "../../lib/format";
import { useDialog } from "./a11y";
import { DietMark, Spice, Stepper } from "./parts";
import { DishTile, familyFor } from "./tiles";

export interface DishInfo {
  id: string;
  name: string;
  description: string;
  diet: Diet;
  jain?: boolean;
  spiceLevel: SpiceLevel;
  allergens: Allergen[];
  photo?: Photo;
  pricePaise?: number;
  serves?: number;
  portion?: string;
  /** "Contains peanuts, hidden for you": shown honestly, and it can't be added. */
  hiddenFor?: string;
}

const DIET_LABEL: Record<Diet, string> = { veg: "Vegetarian", egg: "Contains egg", non_veg: "Non-vegetarian" };

export function DishSheet({
  dish,
  restaurantName,
  cuisineHint,
  qty,
  min = 0,
  disabled,
  note,
  onQty,
  onClose,
}: {
  /** null while the details load. */
  dish: DishInfo | null;
  restaurantName: string;
  cuisineHint?: string;
  qty: number;
  min?: number;
  disabled?: boolean;
  /** Why Add is off, e.g. "Closed right now". */
  note?: string;
  onQty?: (n: number) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  const [drag, setDrag] = useState(0);
  const start = useRef<{ y: number; id: number } | null>(null);

  // Swipe down to close: from the handle and head, or anywhere when the sheet is scrolled to the top.
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((ref.current?.scrollTop ?? 0) > 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, textarea")) return;
    start.current = { y: e.clientY, id: e.pointerId };
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const dy = Math.max(0, e.clientY - s.y);
    if (dy > 6) e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag(dy);
  }
  function up() {
    const dy = drag;
    start.current = null;
    setDrag(0);
    if (dy > 90) onClose();
  }

  const hidden = !!dish?.hiddenFor;
  const canAdd = !!onQty && !hidden && !disabled && dish?.pricePaise !== undefined;
  const title = dish?.name ?? "Dish";

  return (
    <div className="scrim scrim--dish" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="sheet dsheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        tabIndex={-1}
        style={drag ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div className="dsheet__grab" aria-hidden="true">
          <i />
        </div>
        <button type="button" className="dsheet__close" onClick={onClose} aria-label="Close dish details">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
          </svg>
        </button>
        {!dish ? (
          <div className="dsheet__body">
            <div className="dsheet__skeleton" aria-hidden="true" />
            <p className="caption" role="status">
              Loading the details…
            </p>
          </div>
        ) : (
          <div className="dsheet__body">
            <DishTile name={dish.name} family={familyFor(dish.name, cuisineHint)} photo={dish.photo} restaurantName={restaurantName} veg={dish.diet === "veg"} />
            <div className="dsheet__head">
              <h2 className="dsheet__name">
                <DietMark diet={dish.diet} />
                <span>{dish.name}</span>
              </h2>
              {dish.pricePaise !== undefined && <span className="dsheet__price num">{rupees(dish.pricePaise)}</span>}
            </div>
            <p className="caption dsheet__where">{restaurantName}</p>
            {dish.description && <p className="dsheet__desc">{dish.description}</p>}
            <dl className="dsheet__facts">
              {dish.serves !== undefined && (
                <div>
                  <dt>Serves</dt>
                  <dd className="num">
                    {dish.serves === 1 ? "1 person" : `${dish.serves} people`}
                    {dish.portion ? ` · ${dish.portion}` : ""}
                  </dd>
                </div>
              )}
              <div>
                <dt>Diet</dt>
                <dd>
                  {DIET_LABEL[dish.diet]}
                  {dish.jain ? " · Jain" : ""}
                </dd>
              </div>
              <div>
                <dt>Spice</dt>
                <dd>
                  <Spice level={dish.spiceLevel} />
                </dd>
              </div>
              <div>
                <dt>Allergens</dt>
                <dd>{dish.allergens.length ? `Contains ${allergenWords(dish.allergens)}` : "None listed by the restaurant"}</dd>
              </div>
            </dl>
            {hidden && (
              <p className="allergy dsheet__hidden" role="note">
                {dish.hiddenFor!.replace(/, hidden for you$/, "")}: hidden for you, so it can&apos;t be added.
              </p>
            )}
            {!hidden && note && <p className="over">{note}</p>}
            {canAdd && (
              <div className="dsheet__add">
                {qty > 0 ? (
                  <>
                    <span className="caption num">{rupees(dish.pricePaise! * qty)} for {qty}</span>
                    <Stepper qty={qty} name={dish.name} min={min} onChange={onQty!} />
                  </>
                ) : (
                  <button type="button" className="btn" onClick={() => onQty!(1)}>
                    Add · <span className="num">{rupees(dish.pricePaise!)}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
