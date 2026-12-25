"use client";
// Round 20 (research 0009 item 16): placeholder dish art is a colour tile with one simple icon.
// A shade per dish (hash of its id into a warm palette, swatch.ts) so dishes look different from each other,
// and one icon by the dish's form. Obviously not a photo, and it says so ("Placeholder: no photo yet").
// A real restaurant photo, when one exists, still wins. Replaces the round 11 drawn tiles (tiles.tsx),
// which were heavy to render and looked alike in a list.
import { useState, type ReactNode } from "react";
import type { Photo } from "@newworld/orders/types";
import { tileIcon, tileShade, type TileIcon } from "./swatch.ts";
import type { Diet, Family } from "./art.ts";

export { familyFor, type Diet, type Family } from "./art.ts";

export const PLACEHOLDER_LABEL = "Placeholder: no photo yet";

const PATHS: Record<TileIcon, ReactNode> = {
  burger: (
    <>
      <path d="M4 11c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z" />
      <rect x="3.5" y="13" width="17" height="2.6" rx="1.3" />
      <path d="M4.5 17.8h15v.4a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z" />
    </>
  ),
  bowl: (
    <>
      <path d="M3.5 11.5h17a8.5 8 0 0 1-17 0z" />
      <path d="M7 11.5c.6-2.4 2.6-3.8 5-3.8s4.4 1.4 5 3.8" />
      <path d="M10 4.5c-.6.8-.6 1.6 0 2.4M14 4.5c-.6.8-.6 1.6 0 2.4" />
    </>
  ),
  pizza: (
    <>
      <path d="M12 21L3.5 6.6a15 15 0 0 1 17 0z" />
      <path d="M5 9.1a12.5 12.5 0 0 1 14 0" />
      <circle cx="10" cy="11.5" r="1.1" />
      <circle cx="14.2" cy="12.6" r="1.1" />
      <circle cx="12" cy="16" r="0.9" />
    </>
  ),
  roll: (
    <>
      <rect x="2.5" y="9.2" width="19" height="6.6" rx="3.3" transform="rotate(-28 12 12.5)" />
      <path d="M9.3 9.4l2.6 5.1M12.9 7.5l2.6 5" />
    </>
  ),
  noodles: (
    <>
      <path d="M3.5 12h17a8.5 7.5 0 0 1-17 0z" />
      <path d="M7.5 12c0-2.2 1.6-2.2 1.6-4.6M10.6 12c0-2.2 1.6-2.2 1.6-4.6" />
      <path d="M14 12.5L17.5 3M16.5 12.5L21 4.5" />
    </>
  ),
  dessert: (
    <>
      <path d="M7 11.2a5 5 0 0 1 10 0z" />
      <path d="M7.6 11.2L12 21l4.4-9.8" />
      <path d="M10 14.5l3.2 2.2M11.3 12l3 2" />
    </>
  ),
  drink: (
    <>
      <path d="M6.5 8h11l-1.3 11.8a1.6 1.6 0 0 1-1.6 1.4H9.4a1.6 1.6 0 0 1-1.6-1.4z" />
      <path d="M7 12.5h10" />
      <path d="M13 8l1.8-4.8h3" />
    </>
  ),
  plate: (
    <>
      <circle cx="12" cy="12.5" r="8" />
      <circle cx="12" cy="12.5" r="4.4" />
    </>
  ),
};

/** One dish icon (24 grid, stroke, currentColor). Also used on category chips. */
export function FoodIcon({ icon, size = 24, className }: { icon: TileIcon; size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[icon]}
    </svg>
  );
}

/** A restaurant's mark: a small storefront, never a food tile, so a place never looks like a dish. */
export function StoreMark({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4.5 10.5V20h15v-9.5" />
      <path d="M3 7.6L4.6 4h14.8L21 7.6a2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0z" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

export function DishTile({
  name,
  id,
  photo,
  restaurantName,
  badge,
  size = "card",
}: {
  name: string;
  /** The dish id: picks the shade, so the same dish has the same colour everywhere. Falls back to the name. */
  id?: string;
  /** Kept for callers; the tile no longer draws food, so diet can't be drawn wrong. */
  family?: Family;
  veg?: boolean;
  diet?: Diet;
  photo?: Photo;
  restaurantName?: string;
  badge?: ReactNode;
  size?: "card" | "small";
}) {
  const [failed, setFailed] = useState(false);
  const real = !!photo && !photo.placeholder && !!photo.url && !failed;
  if (real) {
    return (
      <div className={`tile tile--photo tile--${size}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo!.url} alt={photo!.alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />
        {size === "card" && <span className="tile__label">Photo from {restaurantName ?? "the restaurant"}</span>}
        {badge}
      </div>
    );
  }
  const icon = tileIcon(name);
  return (
    <div
      className={`tile tile--${size} tile--swatch`}
      data-icon={icon}
      style={{ background: tileShade(id ?? name) }}
      role="img"
      aria-label={`${name}. ${PLACEHOLDER_LABEL}`}
      title={PLACEHOLDER_LABEL}
    >
      <FoodIcon icon={icon} className="tile__icon" />
      {size === "card" && (
        <span className="tile__nophoto" aria-hidden="true">
          No photo yet
        </span>
      )}
      {badge}
    </div>
  );
}
