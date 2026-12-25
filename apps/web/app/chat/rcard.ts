// Round 20 (research 0009 item 4): what a restaurant card says, as data. Pure, so it is tested in node;
// restaurants.tsx draws it. A restaurant reads name first, then cuisines, then rating · distance · time,
// then up to 3 dishes that fit the ask (name and ₹ menu price).
import type { RestaurantCard } from "@newworld/orders/types";

export interface RestaurantView {
  id: string;
  name: string;
  /** "North Indian, Mughlai" (first 3, capitalised). */
  cuisines: string;
  /** "★ 4.3 (1.2k) · 1.8 km · 25–35 min": every part from the service, a missing one left out. */
  facts: string;
  dishes: Array<{ dishId: string; name: string; price: string; rating?: string }>;
  /** Spoken / screen-reader summary of the card. */
  label: string;
}

/** "fried-chicken" -> "Fried chicken", "fast_food" -> "Fast food". */
const cap = (s: string) => s.replace(/[-_]+/g, " ").replace(/^([a-z])/, (_, b: string) => b.toUpperCase());

function count(n: number): string {
  if (n >= 1000) return `${(Math.round(n / 100) / 10).toString().replace(/\.0$/, "")}k`;
  return String(n);
}

export function distance(km: number): string {
  if (km < 1) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  return `${Math.round(km * 10) / 10} km`;
}

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export function restaurantView(c: RestaurantCard, maxDishes = 3): RestaurantView {
  const parts: string[] = [];
  if (c.rating !== undefined) parts.push(`★ ${c.rating.toFixed(1)}${c.ratingCount ? ` (${count(c.ratingCount)})` : ""}`);
  parts.push(distance(c.distanceKm));
  parts.push(`${c.eta.minMinutes}–${c.eta.maxMinutes} min`);
  const dishes = c.topDishes.slice(0, maxDishes).map((d) => ({
    dishId: d.dishId,
    name: d.name,
    price: `₹${inr.format(d.priceRupees)}`,
    rating: d.rating !== undefined ? `★ ${d.rating.toFixed(1)}` : undefined,
  }));
  const cuisines = c.cuisines.slice(0, 3).map(cap).join(", ");
  const label = [
    `Restaurant: ${c.name}`,
    cuisines,
    c.rating !== undefined ? `rated ${c.rating.toFixed(1)}` : "",
    distance(c.distanceKm),
    `${c.eta.minMinutes} to ${c.eta.maxMinutes} minutes`,
  ]
    .filter(Boolean)
    .join(", ");
  return { id: c.restaurantId, name: c.name, cuisines, facts: parts.join(" · "), dishes, label };
}
