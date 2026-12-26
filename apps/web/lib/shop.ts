// Explore, cart and orders history: the "browse and tap" path next to talking.
// Shared by the API routes (server) and lib/browser/backend.ts (GitHub Pages build), so both
// modes return the same shapes. Pure functions over the order service; no state of its own.
import { computeEta, dietAllows, reviewsForProfile, type OrdersServiceImpl } from "@newworld/orders/core";
import type { Bill, CartLine, ConfirmationCard, Dish, Eta, QuoteLine, RestaurantReview } from "@newworld/orders/types";
import { allergenWords } from "./format";

export interface MenuDish extends Dish {
  /** Set when the customer's diet or allergies rule it out: "Contains peanuts, hidden for you". */
  hiddenFor?: string;
}

export interface CatalogueRestaurant {
  id: string;
  name: string;
  area: string;
  cuisines: string[];
  blurb: string;
  distanceKm: number;
  eta: Eta;
  openNow: boolean;
  /** Within the delivery radius. Out-of-range restaurants are listed but cannot be ordered from. */
  inRange: boolean;
  /** Cheapest dish this customer can order, in paise. */
  fromPaise: number;
  /**
   * Demo trust data (decision 0004): sample numbers in the prototype, never real reviews.
   * Each dish in `dishes` also carries rating, ratingCount and ordersThisWeek.
   */
  rating?: number;
  ratingCount?: number;
  onTimePct?: number;
  hygiene?: "A" | "B";
  /** Up to 3 short sample reviews; dishId points at a dish in `dishes`. */
  reviews?: RestaurantReview[];
  dishes: MenuDish[];
}

export interface CatalogueResponse {
  restaurants: CatalogueRestaurant[];
  /** All cuisines, most restaurants first. */
  cuisines: string[];
  /** The rules the catalogue already applied, for one honest line on screen. */
  profile: { diet: "veg" | "egg" | "non_veg"; allergens: string[]; jain?: boolean; vegan?: boolean };
}

export interface CartQuoteResponse {
  lines: QuoteLine[];
  bill: Bill;
  eta: Eta;
}

export interface CheckoutResponse {
  confirmation: ConfirmationCard;
}

export interface PastOrder {
  orderId: string;
  restaurantId: string;
  restaurantName: string;
  placedAt: string;
  grandTotalPaise: number;
  lines: Array<CartLine & { name: string; available: boolean }>;
  /** False when a dish is gone or no longer fits the profile: reorder is offered as "Open menu". */
  canReorder: boolean;
}

export interface OrdersListResponse {
  orders: PastOrder[];
}



function hiddenReason(d: Dish, diet: "veg" | "egg" | "non_veg", allergens: readonly string[], strict: { jain?: boolean; vegan?: boolean } = {}): string | undefined {
  // Diet first: a vegetarian never sees chicken listed, even struck through.
  if (!dietAllows(diet, d.diet)) return diet === "veg" ? "Not vegetarian, hidden for you" : "Not in your diet, hidden for you";
  const hit = d.allergens.filter((a) => allergens.includes(a));
  if (hit.length) return `Contains ${allergenWords(hit)}, hidden for you`;
  if (strict.jain && !d.jain) return "Not marked Jain, hidden for you";
  if (strict.vegan && d.allergens.some((a) => a === "dairy" || a === "egg")) return "Not vegan, hidden for you";
  return undefined;
}

export function catalogue(orders: OrdersServiceImpl, customerId: string): CatalogueResponse {
  const c = orders.getCustomer(customerId);
  if (!c) throw Object.assign(new Error("Customer not found."), { code: "not_found" });
  const { diet, allergens } = c.tasteProfile;
  const strict = { jain: c.tasteProfile.jain, vegan: c.tasteProfile.vegan };
  const restaurants: CatalogueRestaurant[] = orders.listRestaurants(customerId).map(({ restaurant: r, distanceKm, openNow, inRange }) => {
    const dishes: MenuDish[] = (orders.getRestaurant(r.id)?.dishes ?? []).map((d) => {
      const why = hiddenReason(d, diet, allergens, strict);
      return why ? { ...d, hiddenFor: why } : d;
    });
    const orderable = dishes.filter((d) => !d.hiddenFor && d.available);
    const meals = orderable.filter((d) => d.course === "main" || d.course === "rice" || d.course === "combo");
    return {
      id: r.id,
      name: r.name,
      area: r.area,
      cuisines: r.cuisines,
      blurb: r.blurb,
      distanceKm,
      eta: computeEta(r.prepTimeMinutes, distanceKm),
      openNow,
      inRange,
      // "from ₹40" was a raita: price the cheapest real meal (main, rice or combo), else omit (0).
      fromPaise: meals.length ? Math.min(...meals.map((d) => d.pricePaise)) : 0,
      rating: r.rating,
      ratingCount: r.ratingCount,
      onTimePct: r.onTimePct,
      hygiene: r.hygiene,
      // Round 12: only reviews of dishes this customer can eat (server side; none left means none shown).
      reviews: reviewsForProfile(r.reviews, dishes, { diet, allergens, ...strict }),
      dishes,
    };
  });
  const count = new Map<string, number>();
  for (const r of restaurants) for (const k of r.cuisines) count.set(k, (count.get(k) ?? 0) + 1);
  const cuisines = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
  return { restaurants, cuisines, profile: { diet, allergens, jain: strict.jain, vegan: strict.vegan } };
}

function validLines(v: unknown): CartLine[] {
  if (!Array.isArray(v) || !v.length) throw Object.assign(new Error("The cart is empty."), { code: "bad_request" });
  return v.map((l) => {
    const x = l as { dishId?: unknown; qty?: unknown };
    if (typeof x.dishId !== "string" || !Number.isInteger(x.qty) || (x.qty as number) < 1)
      throw Object.assign(new Error("Each line needs a dishId and a whole qty of 1 or more."), { code: "bad_request" });
    return { dishId: x.dishId, qty: x.qty as number };
  });
}

/** Prices a cart without ordering anything (option-card quantity changes, the cart bar). */
export function quoteCart(orders: OrdersServiceImpl, customerId: string, restaurantId: string, lines: unknown): CartQuoteResponse {
  const q = orders.quote(orders.buildCart(customerId, restaurantId, validLines(lines)).id);
  return { lines: q.lines, bill: q.bill, eta: q.eta };
}

/**
 * Cart → confirmation card (an order in "awaiting_confirmation"). The same last step the agent
 * takes; paying is still the customer's tap on the card.
 */
export function checkout(orders: OrdersServiceImpl, customerId: string, restaurantId: string, lines: unknown): CheckoutResponse {
  const q = orders.quote(orders.buildCart(customerId, restaurantId, validLines(lines)).id);
  return { confirmation: orders.placeOrder(q.id).confirmation };
}

export function ordersList(orders: OrdersServiceImpl, customerId: string): OrdersListResponse {
  const c = orders.getCustomer(customerId);
  if (!c) throw Object.assign(new Error("Customer not found."), { code: "not_found" });
  const { diet, allergens } = c.tasteProfile;
  const strict = { jain: c.tasteProfile.jain, vegan: c.tasteProfile.vegan };
  return {
    orders: c.orderHistory.slice(0, 30).map((h) => {
      const r = orders.getRestaurant(h.restaurantId);
      const lines = h.lines.map((l) => {
        const d = r?.dishes.find((x) => x.id === l.dishId);
        return { ...l, name: d?.name ?? "A dish no longer on the menu", available: !!d && d.available && !hiddenReason(d, diet, allergens, strict) };
      });
      return {
        orderId: h.orderId,
        restaurantId: h.restaurantId,
        restaurantName: r?.restaurant.name ?? "A restaurant",
        placedAt: h.placedAt,
        grandTotalPaise: h.grandTotalPaise,
        lines,
        canReorder: !!r && lines.every((l) => l.available),
      };
    }),
  };
}
