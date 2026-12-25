"use client";
// Dish details (decision 0003, item 7): tap any dish in Browse or on an option card.
// A sheet, not a page: the art fills the top, facts are big words, the action sits in a bar that never scrolls.
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Allergen, Diet, Photo, SpiceLevel } from "@newworld/orders/types";
import { allergenWords, rupees, SPICE_LABEL } from "../../lib/format";
import { useDialog } from "./a11y";
import { DietMark, Spice, Stepper } from "./parts";
import { DishTile, familyFor } from "./foodtile";
import { ActionBar } from "./orb";
import { AllergyTag } from "./results";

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

const DIET_WORD: Record<Diet, string> = { veg: "Veg", egg: "Egg", non_veg: "Non-veg" };
const DIET_LABEL: Record<Diet, string> = { veg: "vegetarian", egg: "contains egg", non_veg: "non-vegetarian" };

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
  const scroller = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  const [drag, setDrag] = useState(0);
  const start = useRef<{ y: number; id: number } | null>(null);

  // Swipe down to close: from the art, or anywhere when the sheet is scrolled to the top.
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((scroller.current?.scrollTop ?? 0) > 0) return;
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

  return createPortal(
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="sheet sheet--dish"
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
        <div className="sheet__scroll" ref={scroller}>
          <div className="dish__art">
            {dish ? (
              <DishTile name={dish.name} id={dish.id} family={familyFor(dish.name, cuisineHint)} photo={dish.photo} restaurantName={restaurantName} diet={dish.diet} />
            ) : (
              <i className="sk sk--fill" />
            )}
            <span className="grabber grabber--on-art" aria-hidden="true" />
            <button type="button" className="btn btn--sm btn--secondary dish__close" onClick={onClose} aria-label="Close dish details">
              Close
            </button>
          </div>
          {!dish ? (
            <div className="dish__body">
              <p className="t-caption ink3" role="status">
                Loading the details…
              </p>
            </div>
          ) : (
            <div className="dish__body">
              <p className="t-eyebrow ink3">{restaurantName}</p>
              <div className="dish__head">
                <h2 className="t-title dish__name">
                  <DietMark diet={dish.diet} />
                  <span>{dish.name}</span>
                </h2>
                {dish.pricePaise !== undefined && <span className="dish__price num">{rupees(dish.pricePaise)}</span>}
              </div>
              {dish.description && <p className="t-body ink2 dish__desc">{dish.description}</p>}
              <dl className="facts">
                {dish.serves !== undefined && (
                  <div className="fact">
                    <dt>
                      {dish.serves === 1 ? "person" : "people"}
                      {dish.portion ? ` · ${dish.portion}` : ""}
                    </dt>
                    <dd className="num">{dish.serves}</dd>
                  </div>
                )}
                <div className="fact">
                  <dt>
                    <Spice level={dish.spiceLevel} bare />
                  </dt>
                  <dd>{dish.spiceLevel >= 3 ? "Hot" : SPICE_LABEL[dish.spiceLevel]}</dd>
                </div>
                <div className="fact">
                  <dt>{DIET_LABEL[dish.diet]}</dt>
                  <dd>{dish.jain ? "Jain" : DIET_WORD[dish.diet]}</dd>
                </div>
              </dl>
              <p className="dish__allergens">
                <span className="t-eyebrow ink3">Allergens</span>
                {dish.allergens.length ? `Contains ${allergenWords(dish.allergens)}.` : "None listed by the restaurant."}
              </p>
              {hidden && (
                <p className="chipline chipline--allergy" role="note">
                  <AllergyTag />
                  {dish.hiddenFor!.replace(/, hidden for you$/, "")}: hidden for you, so it can&apos;t be added.
                </p>
              )}
              {!hidden && note && <p className="note note--warn">{note}</p>}
            </div>
          )}
        </div>
        <ActionBar inSheet>
          {canAdd && dish ? (
            qty > 0 ? (
              <div className="actionbar__row">
                <Stepper qty={qty} name={dish.name} min={min} onChange={onQty!} />
                <button type="button" className="btn btn--solid" onClick={onClose}>
                  <span className="num">Done · {rupees(dish.pricePaise! * qty)}</span>
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn--solid" onClick={() => onQty!(1)}>
                <span className="num">Add · {rupees(dish.pricePaise!)}</span>
              </button>
            )
          ) : (
            <button type="button" className="btn btn--solid" onClick={onClose}>
              Close
            </button>
          )}
        </ActionBar>
      </div>
    </div>,
    document.body,
  );
}
