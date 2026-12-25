"use client";
// Round 20 (research 0009 item 4): restaurants in an answer ("nearest burger place", "a proper burger place").
// A different shape from a dish card, so a place never looks like a dish: a storefront mark (never a food tile),
// the name first and bigger, cuisines, rating · distance · time, and up to 3 dishes that fit
// as plain text rows with their menu price. The card opens the menu; a dish row opens that dish.
import type { RestaurantCard } from "@newworld/orders/types";
import { StoreMark } from "./foodtile";
import { restaurantView } from "./rcard.ts";

export function RestaurantList({
  cards,
  busy,
  onOpen,
  onDish,
}: {
  cards: RestaurantCard[];
  busy?: boolean;
  /** Tap the card: that restaurant's menu, fitting dishes first. */
  onOpen: (c: RestaurantCard) => void;
  /** Tap a dish row: that dish's sheet. */
  onDish: (c: RestaurantCard, dishId: string) => void;
}) {
  if (!cards.length) return null;
  return (
    <ul className="rlist" aria-label={cards.length === 1 ? "1 restaurant" : `${cards.length} restaurants`}>
      {cards.map((c, i) => {
        const v = restaurantView(c);
        return (
          <li key={c.restaurantId} className="rcard" data-lead={i === 0 || undefined} data-restaurant={c.restaurantId}>
            <button type="button" className="rcard__open" disabled={busy} onClick={() => onOpen(c)} aria-label={`${v.label}. Open the menu`} />
            <div className="rcard__head">
              <span className="rcard__mark" aria-hidden="true">
                <StoreMark size={i === 0 ? 24 : 20} />
              </span>
              <div className="rcard__id">
                <h3 className="rcard__name">{v.name}</h3>
                {v.cuisines && <p className="rcard__cuisines">{v.cuisines}</p>}
              </div>
              <span className="rcard__go" aria-hidden="true">
                Menu
                <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 3.5L10.5 8 6 12.5" />
                </svg>
              </span>
            </div>
            <p className="rcard__facts num">
              {v.facts}
            </p>
            {v.dishes.length > 0 && (
              <ul className="rcard__dishes" aria-label={`Dishes that fit at ${v.name}`}>
                {v.dishes.map((d) => (
                  <li key={d.dishId}>
                    <button type="button" className="rcard__dish" disabled={busy} onClick={() => onDish(c, d.dishId)} aria-haspopup="dialog" aria-label={`${d.name}, menu price ${d.price}${d.rating ? `, ${d.rating.replace("★", "rated")}` : ""}. Details`}>
                      <span className="rcard__dishname">{d.name}</span>
                      {d.rating && <span className="rcard__dishrating">{d.rating}</span>}
                      <span className="rcard__dishprice num">{d.price}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
