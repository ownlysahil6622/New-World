// Pricing, distance and ETA rules (docs/decisions/0002). Pure functions, integer paise only.
// Customer-facing money is whole rupees: menu prices, packaging and delivery fees are whole
// rupees by construction, and each tax line is rounded to the nearest rupee, so every amount
// on a card, the grand total and the UPI amount are whole rupees (paise stays the unit).
import type { Bill, Eta, LatLng, TaxLine } from "./types.ts";

export const SERVICE_RADIUS_KM = 10;
export const BASE_DELIVERY_FEE_PAISE = 2500; // up to 3 km
export const BASE_DELIVERY_KM = 3;
export const PER_EXTRA_KM_PAISE = 800; // per started km beyond 3
export const PLATFORM_FEE_PAISE = 0;
export const GST_FOOD_PCT = 5; // on items + packaging
export const GST_DELIVERY_PCT = 18; // on delivery
export const QUOTE_TTL_MS = 10 * 60_000;
export const CONFIRM_TTL_MS = 10 * 60_000;

/** Straight-line distance in km, rounded to 0.1 km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export function deliveryFeePaise(km: number): number {
  if (km <= BASE_DELIVERY_KM) return BASE_DELIVERY_FEE_PAISE;
  // Round with a small tolerance first so 4.0 km never becomes 2 extra km through float noise.
  const extraKm = Math.ceil(Math.round((km - BASE_DELIVERY_KM) * 1000) / 1000);
  return BASE_DELIVERY_FEE_PAISE + extraKm * PER_EXTRA_KM_PAISE;
}

/** Percentage of an integer paise amount, rounded half up to the paisa. */
export function pctOf(amountPaise: number, pct: number): number {
  return Math.round((amountPaise * pct) / 100);
}

/** Percentage of an integer paise amount, rounded half up to the whole rupee (result in paise). */
export function pctOfToRupee(amountPaise: number, pct: number): number {
  return Math.round((amountPaise * pct) / 10_000) * 100;
}

const isWholeRupees = (paise: number) => Number.isInteger(paise) && paise % 100 === 0;

export function computeBill(input: {
  itemTotalPaise: number;
  packagingFeePaise: number;
  distanceKm: number;
}): Bill {
  const { itemTotalPaise, packagingFeePaise } = input;
  // Seed prices and fees are whole rupees (validated on load). Fail loudly if that ever breaks,
  // because the customer would then see paise on a card.
  if (!isWholeRupees(itemTotalPaise) || !isWholeRupees(packagingFeePaise))
    throw new Error(`computeBill needs whole rupees, got items ${itemTotalPaise}, packaging ${packagingFeePaise} paise`);
  const deliveryFee = deliveryFeePaise(input.distanceKm);
  const taxLines: TaxLine[] = [
    {
      label: `GST on food and packaging (${GST_FOOD_PCT}%)`,
      ratePct: GST_FOOD_PCT,
      amountPaise: pctOfToRupee(itemTotalPaise + packagingFeePaise, GST_FOOD_PCT),
    },
    {
      label: `GST on delivery (${GST_DELIVERY_PCT}%)`,
      ratePct: GST_DELIVERY_PCT,
      amountPaise: pctOfToRupee(deliveryFee, GST_DELIVERY_PCT),
    },
  ];
  const taxesPaise = taxLines.reduce((s, t) => s + t.amountPaise, 0);
  return {
    itemTotalPaise,
    deliveryFeePaise: deliveryFee,
    packagingFeePaise,
    platformFeePaise: PLATFORM_FEE_PAISE,
    taxesPaise,
    taxLines,
    grandTotalPaise: itemTotalPaise + deliveryFee + packagingFeePaise + PLATFORM_FEE_PAISE + taxesPaise,
  };
}

/** Travel minutes: 4 min per km, rounded up. */
export function travelMinutes(km: number): number {
  return Math.ceil(Math.round(km * 4 * 1000) / 1000);
}

/** prep + 4 min/km + 5 min, shown as a 10-minute range starting there. */
export function computeEta(prepTimeMinutes: number, km: number): Eta {
  const base = prepTimeMinutes + travelMinutes(km) + 5;
  return { minMinutes: base, maxMinutes: base + 10 };
}

/** "₹712" or "₹712.50". For customer-facing messages only. */
export function formatRupees(paise: number): string {
  const r = Math.floor(paise / 100);
  const p = paise % 100;
  return p === 0 ? `₹${r}` : `₹${r}.${String(p).padStart(2, "0")}`;
}
