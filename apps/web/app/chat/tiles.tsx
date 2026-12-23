"use client";
// Honest dish tiles (spec 2030 §5): flat cuisine colour, one line-drawn vessel, the dish name,
// and an "Illustration" label. Never pretends to be a photo. On cards an illustration is 2:1 (review
// round 3, Steve); real photos keep 4:3, except in the hero, where both are 2:1.
import { useState, type ReactNode } from "react";
import type { Photo } from "@newworld/orders/types";

export type Family =
  | "biryani"
  | "south"
  | "tandoor"
  | "wok"
  | "italian"
  | "healthy"
  | "thali"
  | "chaat"
  | "cafe"
  | "sweet"
  | "neutral";

// First match wins. Dish words come before restaurant cuisines.
const WORDS: Array<[Family, RegExp]> = [
  ["biryani", /biryani|pulao|mughlai|haleem|handi|korma|phirni/],
  ["chaat", /chaat|pani ?puri|golgappa|bhel|sev puri|vada pav|pav bhaji|street food|kachori|samosa/],
  ["sweet", /dessert|sweet|rasmalai|gulab|jamun|kheer|halwa|payasam|jalebi|rasgulla|barfi|ladoo|kulfi|brownie|cake/],
  ["cafe", /coffee|chai|tea|cafe|breakfast|continental|sandwich|toast|pancake|omelette|egg bhurji|croissant/],
  ["south", /dosa|idli|vada|uttapam|appam|sambar|rasam|pongal|bath|kerala|andhra|gongura|chettinad|coastal|mangalorean|seafood|fish|prawn|ghee roast|parotta|neer|south indian|meals/],
  ["wok", /noodle|hakka|manchurian|fried rice|chilli|schezwan|momo|thai|curry bowl|pad |pan-asian|chinese|indo-chinese|wok|dim sum|ramen/],
  ["italian", /pizza|pasta|garlic bread|italian|lasagne|risotto|margherita/],
  ["healthy", /salad|bowl|healthy|quinoa|smoothie|millet|sprout/],
  ["thali", /thali|gujarati|rajasthani|jain|dal baati|dhokla|khichdi|undhiyu/],
  ["tandoor", /tikka|kebab|kabab|tandoor|naan|kulcha|roti|dal makhani|butter|paneer|punjabi|north indian|seekh|chole|rajma|sigri/],
];

export function familyFor(...texts: Array<string | string[] | undefined>): Family {
  const hay = texts.flat().filter(Boolean).join(" ").toLowerCase();
  for (const [f, re] of WORDS) if (re.test(hay)) return f;
  return "neutral";
}

// ---------- The 10 motifs: single-line vessels, drawn on a 120 grid ----------

const MOTIFS: Record<Exclude<Family, "neutral">, ReactNode> = {
  // Handi: round pot, rim, domed lid with a knob.
  biryani: (
    <>
      <path d="M22 60 Q20 106 60 108 Q100 106 98 60 Z" />
      <path d="M18 60 L102 60" />
      <path d="M30 60 Q60 30 90 60" />
      <circle cx="60" cy="40" r="5" />
    </>
  ),
  // Banana leaf: leaf with midrib and veins.
  south: (
    <>
      <path d="M6 96 Q40 22 116 26 Q96 104 6 96 Z" />
      <path d="M10 94 Q60 62 112 30" />
      <path d="M36 78 L40 58 M56 66 L64 46 M76 54 L88 38 M34 80 L52 88 M54 68 L76 78 M74 56 L96 62" />
    </>
  ),
  // Skewer: a long stick with three pieces and a ring handle.
  tandoor: (
    <>
      <path d="M8 112 L112 8" />
      <circle cx="40" cy="80" r="11" />
      <circle cx="60" cy="60" r="11" />
      <circle cx="80" cy="40" r="11" />
      <circle cx="104" cy="16" r="5" />
    </>
  ),
  // Wok: shallow pan, long handle, chopsticks.
  wok: (
    <>
      <path d="M8 60 L104 60 Q96 98 56 98 Q16 98 8 60 Z" />
      <path d="M104 64 L124 56" />
      <path d="M38 54 Q44 42 50 54 Q56 66 62 54 Q68 42 74 54" />
      <path d="M66 14 L96 54 M78 10 L102 50" />
    </>
  ),
  // Pizza peel: round paddle, handle, a pizza with slice lines.
  italian: (
    <>
      <circle cx="54" cy="62" r="38" />
      <path d="M90 74 L124 88 M92 64 L126 78" />
      <circle cx="54" cy="62" r="28" />
      <path d="M54 34 L54 90 M26 62 L82 62" />
    </>
  ),
  // Bowl: deep bowl on a foot, two leaves on top.
  healthy: (
    <>
      <path d="M12 56 L108 56 Q106 102 60 102 Q14 102 12 56 Z" />
      <path d="M44 102 L46 110 L74 110 L76 102" />
      <path d="M36 56 Q42 36 58 44 Q54 56 36 56 Z" />
      <path d="M62 56 Q72 30 88 42 Q80 56 62 56 Z" />
    </>
  ),
  // Thali: big plate with katoris.
  thali: (
    <>
      <circle cx="60" cy="62" r="50" />
      <circle cx="60" cy="62" r="42" />
      <circle cx="40" cy="44" r="11" />
      <circle cx="70" cy="36" r="11" />
      <circle cx="86" cy="64" r="11" />
      <path d="M36 80 Q48 66 62 80 Z" />
    </>
  ),
  // Leaf cone: a paper or leaf cone, filled to the top.
  chaat: (
    <>
      <path d="M28 34 L92 34 L60 114 Z" />
      <path d="M28 34 Q36 18 48 28 Q58 14 70 28 Q82 18 92 34" />
      <path d="M40 56 L80 56" />
    </>
  ),
  // Cup: tumbler cup on a saucer, two wisps of steam.
  cafe: (
    <>
      <path d="M26 44 L86 44 L80 100 Q78 106 72 106 L40 106 Q34 106 32 100 Z" />
      <path d="M86 56 Q106 58 102 74 Q98 88 82 86" />
      <path d="M10 112 L110 112" />
      <path d="M46 34 Q40 24 46 14 M64 34 Q58 24 64 14" />
    </>
  ),
  // Small plate: shallow plate with two round sweets.
  sweet: (
    <>
      <ellipse cx="60" cy="96" rx="52" ry="14" />
      <ellipse cx="60" cy="96" rx="40" ry="9" />
      <circle cx="46" cy="76" r="14" />
      <circle cx="76" cy="76" r="14" />
    </>
  ),
};

export function Motif({ family }: { family: Family }) {
  if (family === "neutral") return null;
  return (
    <svg className="tile__motif" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        {MOTIFS[family]}
      </g>
    </svg>
  );
}

export function DishTile({
  name,
  family,
  photo,
  restaurantName,
  badge,
  size = "card",
}: {
  name: string;
  family: Family;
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
  return (
    <div
      className={`tile tile--${size}`}
      data-family={family}
      role="img"
      aria-label={`Illustration of ${name}. Photo coming soon.`}
    >
      {size === "card" && (
        <span className="tile__name" aria-hidden="true">
          {name}
        </span>
      )}
      <Motif family={family} />
      {size === "card" && (
        <span className="tile__label" aria-hidden="true">
          Illustration
        </span>
      )}
      {badge}
    </div>
  );
}
