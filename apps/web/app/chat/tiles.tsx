"use client";
// Honest dish tiles (spec 2030 §5): the cuisine colour, a small flat illustration of the dish
// (plate or bowl, the food, garnish, steam), the dish name and an "Illustration" label. It is drawn,
// never a fake photo. On cards an illustration is 2:1 (review round 3, Steve); real photos keep 4:3,
// except in the hero, where both are 2:1. Round 4 item 9: the art reads as food at 56px and at 2:1.
import { useState, type ReactNode } from "react";
import type { Photo } from "@newworld/orders/types";
import "./tiles.css";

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

// ---------- Dish art: flat illustrations on a 120 grid ----------
// Food colours are the same in light and dark mode (food does not change colour at night); plates
// are warm white ceramic or steel, which sit well on both pale and deep tile fills. Steam uses
// currentColor (the tile ink), so it follows the theme.

const SHADOW = "#000";
const PLATE = "#FFFBF3";
const PLATE_IN = "#F1E8DA";
const PLATE_RIM = "#DCCFBB";
const STEEL = "#D3D9DE";
const STEEL_IN = "#BCC4CB";
const STEEL_DARK = "#9EA7B0";
const GREEN = "#3E9A4C";
const GREEN_LT = "#76BE5A";

const leaf = (x: number, y: number, r: number, c = GREEN, s = 1) => (
  <path d="M0 0q5-5 10 0q-5 5-10 0z" fill={c} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} />
);
const dots = (pts: Array<[number, number]>, c: string, r = 1.6) => (
  <g fill={c}>
    {pts.map(([x, y]) => (
      <circle key={`${x},${y}`} cx={x} cy={y} r={r} />
    ))}
  </g>
);
const Steam = ({ y = 0 }: { y?: number }) => (
  <g className="art__steam" transform={`translate(0 ${y})`} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
    <path d="M46 28c-5-6 5-9 0-16" />
    <path d="M60 24c-5-6 5-9 0-16" />
    <path d="M74 28c-5-6 5-9 0-16" />
  </g>
);
const Plate = ({ steel = false }: { steel?: boolean }) => (
  <>
    <ellipse cx="60" cy="101" rx="50" ry="6" fill={SHADOW} opacity=".13" />
    <ellipse cx="60" cy="88" rx="56" ry="19" fill={steel ? STEEL_DARK : PLATE_RIM} />
    <ellipse cx="60" cy="85" rx="56" ry="18" fill={steel ? STEEL : PLATE} />
    <ellipse cx="60" cy="86" rx="43" ry="12.5" fill={steel ? STEEL_IN : PLATE_IN} />
  </>
);
// A bowl seen from the front: inner wall, then the food, then the front of the bowl over it.
const Bowl = ({
  children,
  body = PLATE,
  shade = "#E6DAC7",
  inner = "#EEE4D4",
  band,
}: {
  children: ReactNode;
  body?: string;
  shade?: string;
  inner?: string;
  band?: string;
}) => (
  <>
    <ellipse cx="60" cy="104" rx="40" ry="5" fill={SHADOW} opacity=".14" />
    <ellipse cx="60" cy="58" rx="45" ry="14" fill={inner} />
    {children}
    <ellipse cx="60" cy="100" rx="18" ry="4" fill={shade} />
    <path d="M15 58Q60 80 105 58C105 82 88 99 60 99C32 99 15 82 15 58Z" fill={body} />
    <path d="M105 58C105 82 88 99 60 99C82 94 96 82 98 64Z" fill={shade} />
    {band && <path d="M19 75Q60 92 101 75" fill="none" stroke={band} strokeWidth="3.5" />}
    <path d="M15 58Q60 80 105 58" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1.5" />
  </>
);
// A small katori or chutney cup.
const Cup = ({ x, y, fill, r = 11 }: { x: number; y: number; fill: string; r?: number }) => (
  <>
    <ellipse cx={x} cy={y + r * 0.75} rx={r} ry={r * 0.3} fill={SHADOW} opacity=".12" />
    <path d={`M${x - r} ${y}q${r} ${r * 1.3} ${r * 2} 0z`} fill={STEEL_DARK} />
    <ellipse cx={x} cy={y} rx={r} ry={r * 0.38} fill={STEEL} />
    <ellipse cx={x} cy={y + 0.4} rx={r * 0.84} ry={r * 0.3} fill={fill} />
  </>
);

// Veg dishes never show meat: the leg piece is drawn only when the name says chicken or mutton.
const MEAT = /chicken|mutton|lamb|beef|pepperoni|mughlai|non-veg/;
const VEG_PIECE = /paneer|soya|chaap|dahi|veg|tofu|gobi|mushroom|aloo/;

function biryani(top: "leg" | "egg" | "veg" = "veg") {
  return (
    <>
      <Bowl body="#B4532A" shade="#8F3D1C" inner="#6E2E14" band="#E3A55B">
        <path d="M18 61Q22 36 60 30Q98 36 102 61Z" fill="#F7E6BD" />
        <path d="M28 52q8-11 20-6q-3 9-20 6zM74 58q11-7 22 0q-11 5-22 0z" fill="#F2B44C" />
        <path d="M60 36q14-3 20 8q-11 4-20-8z" fill="#E98B2A" />
        <g stroke="#FFF9EA" strokeWidth="2" strokeLinecap="round">
          <path d="M38 42l4-1M34 56l3-2M88 50l4 1M46 54l4 1M70 52l3-1" />
        </g>
        {top === "leg" && (
          <>
            <ellipse cx="54" cy="45" rx="16" ry="10" transform="rotate(-22 54 45)" fill="#94441B" />
            <ellipse cx="50" cy="41" rx="8" ry="3.5" transform="rotate(-22 50 41)" fill="#C8713A" />
            <path d="M66 40l12-7" stroke="#F3E6D0" strokeWidth="5" strokeLinecap="round" />
            <circle cx="80" cy="33" r="3.6" fill="#F3E6D0" />
            <circle cx="78" cy="29.5" r="3.2" fill="#F3E6D0" />
          </>
        )}
        {top === "egg" && (
          <>
            <ellipse cx="48" cy="44" rx="11" ry="8" fill="#FFFDF6" />
            <circle cx="48" cy="44" r="4.8" fill="#F4A21E" />
            <ellipse cx="70" cy="42" rx="11" ry="8" fill="#FFFDF6" />
            <circle cx="70" cy="42" r="4.8" fill="#F4A21E" />
          </>
        )}
        {top === "veg" && (
          <g>
            <rect x="42" y="38" width="12" height="10" rx="2.5" fill="#F3D9A6" />
            <path d="M44 40l3 7M49 39l3 7" stroke="#B5651D" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="60" y="36" width="12" height="10" rx="2.5" fill="#F3D9A6" />
            <path d="M62 38l3 7M67 37l3 7" stroke="#B5651D" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M52 50l8-2" stroke="#EF8432" strokeWidth="3" strokeLinecap="round" />
            {dots([[74, 50], [40, 52]], "#5DA544", 2.4)}
          </g>
        )}
        <g stroke="#7B3A12" strokeWidth="2.2" fill="none" strokeLinecap="round">
          <path d="M30 48q3-4 6 0M86 56q3-4 6 0M68 56q3-3 6 0M40 58q3-4 6 0M76 44q3-3 6 0" />
        </g>
        {leaf(34, 40, -30, GREEN)}
        {leaf(84, 46, 20, GREEN_LT)}
        {leaf(56, 56, -10, GREEN)}
      </Bowl>
      <Steam y={-6} />
    </>
  );
}

function dosa() {
  return (
    <>
      <Plate />
      <Cup x={26} y={66} fill="#F4F1E4" />
      <Cup x={50} y={60} fill="#D9692E" />
      <path d="M8 88L98 58Q110 58 112 68Q112 78 104 80L14 96Q6 96 8 88Z" fill="#E09C38" />
      <path d="M10 88L98 60Q106 60 108 64L12 92Z" fill="#F4C766" />
      <g stroke="#B8741F" strokeWidth="1.6" strokeLinecap="round" opacity=".8">
        <path d="M30 88l10-3M52 82l12-4M76 74l12-4M40 92l14-3M66 86l14-3" />
      </g>
      <ellipse cx="105" cy="69" rx="6" ry="11" transform="rotate(-14 105 69)" fill="#C9822A" />
      <ellipse cx="105" cy="69" rx="4" ry="8" transform="rotate(-14 105 69)" fill="#F2C84B" />
      {leaf(103, 64, 60, GREEN, 0.7)}
      <Steam y={18} />
    </>
  );
}

function idli() {
  const one = (x: number, y: number) => (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-15 0Q-14 -13 0 -14Q14 -13 15 0Q0 7 -15 0Z" fill="#FDFAF2" />
      <path d="M-15 0Q0 7 15 0Q0 11 -15 0Z" fill="#E2D7C3" />
      <ellipse cx="-5" cy="-8" rx="5" ry="2" fill="#fff" />
    </g>
  );
  return (
    <>
      <Plate />
      <Cup x={92} y={68} fill="#D9692E" r={13} />
      {leaf(88, 66, -20, GREEN, 0.7)}
      {one(52, 74)}
      {one(34, 86)}
      {one(66, 88)}
      <Cup x={24} y={70} fill="#F4F1E4" r={9} />
      <Steam y={16} />
    </>
  );
}

function curry(gravy: string, kind: "curry" | "soup" | "sweet" = "curry", chunk?: string) {
  const deep = kind === "sweet" ? "#E9D3A6" : "rgba(0,0,0,.18)";
  return (
    <>
      <Bowl band={kind === "sweet" ? "#C25A7C" : "#C8553D"}>
        <ellipse cx="60" cy="60" rx="42" ry="12.5" fill={gravy} />
        <ellipse cx="60" cy="63" rx="42" ry="10" fill={deep} opacity=".5" />
        <ellipse cx="60" cy="58.5" rx="37" ry="9.5" fill={gravy} />
        <ellipse cx="44" cy="57" rx="10" ry="2.2" fill="#fff" opacity=".3" />
        {chunk && (
          <g fill={chunk}>
            <rect x="34" y="55" width="10" height="8" rx="2.5" />
            <rect x="70" y="53" width="11" height="8" rx="2.5" />
            <rect x="56" y="60" width="10" height="7" rx="2.5" />
          </g>
        )}
        {kind === "curry" && (
          <path d="M46 61c2-5 14-6 16-1s-8 6-10 2" fill="none" stroke="#FFF6E6" strokeWidth="2.5" strokeLinecap="round" />
        )}
        {kind === "sweet" ? (
          <>
            <path d="M42 58l7-2M66 56l6 2M58 62l6-1" stroke="#8DBF4E" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M50 54q4-4 8 0M74 60q4-4 8 0" stroke="#E8CFA0" strokeWidth="3" fill="none" strokeLinecap="round" />
            {dots([[36, 60], [84, 57], [62, 55]], "#6A2C1A", 1.8)}
            <path d="M46 63l4-3M78 54l3 3" stroke="#D9532B" strokeWidth="1.2" strokeLinecap="round" />
          </>
        ) : (
          <>
            {leaf(74, 60, -20, GREEN, 0.9)}
            {leaf(38, 58, 30, GREEN_LT, 0.8)}
            {leaf(82, 55, 70, GREEN, 0.7)}
          </>
        )}
      </Bowl>
      {kind !== "sweet" && <Steam y={18} />}
    </>
  );
}

function kebab(meat: string, char: string, skewers = true) {
  const chunk = (x: number, y: number, c = meat) => (
    <g transform={`translate(${x} ${y}) rotate(-24)`}>
      <rect x="-9" y="-7" width="18" height="14" rx="4.5" fill={c} />
      <path d="M-5 -5l3 10M2 -5l3 10" stroke={char} strokeWidth="2" strokeLinecap="round" opacity=".8" />
    </g>
  );
  return (
    <>
      <Plate />
      <path d="M90 80a9 9 0 0 1 18 0z" fill="#F6D84A" />
      <path d="M92 80a7 7 0 0 1 14 0" fill="none" stroke="#FFF3B0" strokeWidth="1.5" />
      <g fill="none" stroke="#B5578A" strokeWidth="2.4">
        <ellipse cx="24" cy="88" rx="9" ry="4" />
        <ellipse cx="32" cy="92" rx="8" ry="3.5" />
      </g>
      {skewers ? (
        <>
          <path d="M12 86L108 44M20 96L112 56" stroke="#C9A27A" strokeWidth="2.6" strokeLinecap="round" />
          {chunk(34, 76)}
          {chunk(52, 68, "#5DA544")}
          {chunk(70, 60)}
          {chunk(88, 52)}
          {chunk(42, 86)}
          {chunk(60, 78)}
          {chunk(78, 70, "#E7B6C9")}
          {chunk(96, 62)}
        </>
      ) : (
        <>
          {chunk(44, 80)}
          {chunk(64, 82)}
          {chunk(54, 70)}
          {chunk(74, 70)}
          {chunk(36, 70)}
          {chunk(60, 60)}
          <path d="M40 64l8 4M66 74l8-3M50 84l6-5" stroke={GREEN_LT} strokeWidth="2.4" strokeLinecap="round" />
          {dots([[46, 74], [70, 64], [58, 76], [80, 76]], "#FFF5DC", 1.2)}
          <path d="M82 60q6 6 2 14" stroke="#D6402B" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        </>
      )}
      {leaf(100, 72, -30, GREEN, 0.9)}
      <Steam y={14} />
    </>
  );
}

function bread() {
  const naan = (c: string, edge: string) => (
    <path d="M10 82Q12 52 52 48Q96 44 110 70Q106 96 62 98Q14 100 10 82Z" fill={c} stroke={edge} strokeWidth="2" />
  );
  return (
    <>
      <ellipse cx="60" cy="102" rx="50" ry="6" fill={SHADOW} opacity=".13" />
      <g transform="translate(6 -12) rotate(-6 60 74)">{naan("#D9A55E", "#B97C34")}</g>
      {naan("#EDC27C", "#C98A3E")}
      <g fill="#F7DDA8">
        <ellipse cx="34" cy="70" rx="9" ry="4" />
        <ellipse cx="80" cy="64" rx="11" ry="4" />
        <ellipse cx="62" cy="88" rx="12" ry="4" />
      </g>
      <g fill="#A8622A">
        <ellipse cx="28" cy="80" rx="3.5" ry="2.2" />
        <ellipse cx="50" cy="62" rx="3" ry="2" />
        <ellipse cx="90" cy="78" rx="4" ry="2.4" />
        <ellipse cx="44" cy="90" rx="3" ry="1.8" />
        <ellipse cx="96" cy="66" rx="2.5" ry="1.6" />
      </g>
      <path d="M52 70l14-4 12 5-14 5z" fill="#FCE48A" />
      <path d="M52 70l12 5v4l-12-5z" fill="#EFC94E" />
      <path d="M64 75l14-4v4l-14 4z" fill="#F6D768" />
      <path d="M66 79q2 6 0 9" stroke="#FCE48A" strokeWidth="2.4" strokeLinecap="round" />
      {dots([[38, 76], [72, 86], [84, 72], [56, 82]], GREEN, 1.5)}
      <Steam y={18} />
    </>
  );
}

function noodles(strand = "#E9C16C", sauce?: string) {
  return (
    <>
      <Bowl band={sauce ? "#C8553D" : "#2F6F6A"}>
        <path d="M20 61Q28 38 60 36Q92 38 100 61Z" fill={strand} />
        <g fill="none" stroke="#C99640" strokeWidth="2" strokeLinecap="round" opacity=".7">
          <path d="M26 56q6-7 12 0t12 0t12 0t12 0t12 0" />
          <path d="M32 48q6-7 12 0t12 0t12 0t12 0" />
          <path d="M42 41q6-6 12 0t12 0t12 0" />
        </g>
        <g fill="none" stroke="#FBE3A6" strokeWidth="1.6" strokeLinecap="round">
          <path d="M30 52q6-6 12 0t12 0t12 0t12 0" />
        </g>
        {sauce ? (
          <>
            <path d="M40 46q10-8 22-2q10-6 18 4q-6 8-20 6q-14 4-20-8z" fill={sauce} />
            {leaf(52, 44, -20, GREEN)}
            {leaf(66, 48, 30, GREEN_LT)}
            {dots([[46, 54], [74, 52], [58, 40], [84, 56]], "#FFF6DA", 1.6)}
          </>
        ) : (
          <>
            <path d="M36 50l10-4M70 54l10-3M56 42l8 3" stroke="#EF8432" strokeWidth="3" strokeLinecap="round" />
            <path d="M46 56l8-2M80 46l6 4M30 58l6-3" stroke="#5DA544" strokeWidth="3" strokeLinecap="round" />
            {dots([[62, 50], [42, 44], [86, 52]], "#D6402B", 2)}
          </>
        )}
      </Bowl>
      {!sauce && (
        <g stroke="#B9824B" strokeWidth="3.6" strokeLinecap="round">
          <path d="M80 6L58 46" />
          <path d="M92 8L66 46" />
        </g>
      )}
      <Steam y={sauce ? 8 : 4} />
    </>
  );
}

function pizza(meat = false) {
  const top = meat ? "#BF3A2B" : "#E2482F";
  const pep = (x: number, y: number) => (
    <>
      <ellipse cx={x} cy={y} rx="5.5" ry="3.2" fill={top} />
      {!meat && <ellipse cx={x} cy={y} rx="2.6" ry="1.4" fill="#F59A7E" />}
    </>
  );
  return (
    <>
      <ellipse cx="60" cy="102" rx="52" ry="6" fill={SHADOW} opacity=".13" />
      <ellipse cx="58" cy="82" rx="54" ry="20" fill="#C98535" />
      <ellipse cx="58" cy="80" rx="54" ry="20" fill="#E0A04C" />
      <ellipse cx="58" cy="81" rx="46" ry="16" fill="#D9502F" />
      <path d="M14 80Q18 66 56 65Q98 66 102 80Q98 95 58 96Q16 95 14 80Z" fill="#F7D15F" />
      {pep(36, 78)}
      {pep(58, 88)}
      {pep(80, 76)}
      {pep(30, 88)}
      {leaf(48, 74, 10, "#3E8E3A")}
      {leaf(70, 84, -30, "#3E8E3A")}
      <g fill="none" stroke="#3B3B3B" strokeWidth="1.8">
        <ellipse cx="88" cy="86" rx="3" ry="2" />
        <ellipse cx="46" cy="90" rx="3" ry="2" />
      </g>
      <path d="M50 68q-2 6 2 12M56 66q4 6 1 14" stroke="#F7D15F" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M48 66L88 22Q102 28 106 46Z" fill="#F7D15F" />
      <path d="M48 66L106 46L104 52Q78 62 50 68Z" fill="#E8B545" />
      <path d="M88 22Q102 28 106 46" stroke="#C98535" strokeWidth="8" fill="none" strokeLinecap="round" />
      <ellipse cx="80" cy="38" rx="5" ry="4" fill={top} />
      <ellipse cx="68" cy="50" rx="4.5" ry="3.5" fill={top} />
      {leaf(86, 46, -40, "#3E8E3A", 0.8)}
      <path d="M62 60q1 5-1 8" stroke="#F7D15F" strokeWidth="2.4" strokeLinecap="round" />
    </>
  );
}

function salad(fruit = false) {
  return (
    <>
      <Bowl body="#C79A64" shade="#A67A48" inner="#8E6638">
        {fruit ? (
          <>
            <path d="M20 61Q26 42 60 40Q94 42 100 61Z" fill="#F6E7A6" />
            <g fill="#F7B733">
              <rect x="28" y="46" width="11" height="10" rx="2" />
              <rect x="66" y="40" width="11" height="10" rx="2" />
              <rect x="84" y="50" width="10" height="9" rx="2" />
            </g>
            <circle cx="52" cy="48" r="8" fill="#9CCB4B" />
            <circle cx="52" cy="48" r="3" fill="#E8F3C8" />
            {dots([[49, 44], [56, 45], [55, 52], [48, 51]], "#2B2B2B", 0.9)}
            {dots([[42, 56], [76, 56], [62, 54], [36, 40]], "#B1294B", 4)}
            {leaf(58, 36, -40, GREEN)}
          </>
        ) : (
          <>
            <path d="M18 62Q22 42 40 44Q46 32 60 37Q76 28 86 42Q102 44 102 62Z" fill="#4E8E2E" />
            <path d="M24 58Q30 46 44 50Q50 40 62 46Q76 38 84 50Q96 50 98 60Z" fill="#7DBE4A" />
            <g fill="#E2482F">
              <circle cx="38" cy="50" r="6" />
              <circle cx="78" cy="46" r="6" />
            </g>
            <g fill="#fff" opacity=".5">
              <circle cx="36" cy="48" r="1.8" />
              <circle cx="76" cy="44" r="1.8" />
            </g>
            <g fill="#DDEFB5" stroke="#4E8E2E" strokeWidth="1.6">
              <ellipse cx="58" cy="52" rx="7" ry="4.5" />
              <ellipse cx="88" cy="56" rx="6" ry="4" />
            </g>
            <g fill="#FFFDF4">
              <rect x="46" y="56" width="7" height="6" rx="1.5" />
              <rect x="66" y="56" width="7" height="6" rx="1.5" />
            </g>
            {dots([[30, 58], [72, 52], [62, 44], [94, 50]], "#E3B66A", 2.4)}
          </>
        )}
      </Bowl>
    </>
  );
}

function thali() {
  const roti = (
    <>
      <ellipse cx="80" cy="90" rx="20" ry="8.5" fill="#C98A3E" />
      <ellipse cx="80" cy="88.5" rx="20" ry="8.5" fill="#E7B96E" />
      {dots([[72, 87], [86, 90], [80, 85], [90, 86]], "#B3702E", 1.6)}
    </>
  );
  return (
    <>
      <ellipse cx="60" cy="104" rx="54" ry="6" fill={SHADOW} opacity=".13" />
      <ellipse cx="60" cy="82" rx="58" ry="24" fill={STEEL_DARK} />
      <ellipse cx="60" cy="79" rx="58" ry="23" fill={STEEL} />
      <ellipse cx="60" cy="80" rx="49" ry="18" fill={STEEL_IN} />
      <Cup x={26} y={72} fill="#E8A93A" />
      <Cup x={48} y={63} fill="#6E9E34" />
      <Cup x={74} y={63} fill="#C9482B" />
      <Cup x={96} y={72} fill="#F6F3EA" />
      {dots([[46, 63], [51, 64]], "#B7D97A", 1.2)}
      <ellipse cx="40" cy="89" rx="17" ry="7" fill="#E9E2D2" />
      <path d="M24 88Q28 76 40 75Q52 76 56 88Q40 94 24 88Z" fill="#FCF9F1" />
      {leaf(38, 78, -10, GREEN, 0.7)}
      {roti}
      <path d="M56 96q6-4 10 0z" fill="#C9482B" />
      <Steam y={14} />
    </>
  );
}

function chaat() {
  const puri = (x: number, y: number) => (
    <g transform={`translate(${x} ${y})`}>
      <circle r="8" fill="#E5AE58" />
      <ellipse cx="0" cy="-2" rx="4" ry="2.6" fill="#9C5E22" />
    </g>
  );
  return (
    <Bowl body="#4E8A3A" shade="#3C7030" inner="#355F2A">
      <path d="M18 61Q24 38 60 36Q96 38 102 61Z" fill="#C68B4A" />
      {puri(36, 46)}
      {puri(82, 46)}
      <path d="M30 54q8-6 14 0t14 0t14 0t14 0t10 0" fill="none" stroke="#FFFBF0" strokeWidth="4" strokeLinecap="round" />
      <path d="M40 44q6 6 12 0t12 0" fill="none" stroke="#7A3417" strokeWidth="2.6" strokeLinecap="round" />
      <g stroke="#F2C14E" strokeWidth="1.8" strokeLinecap="round">
        <path d="M46 38l3 4M52 36l-2 5M58 37l3 4M64 36l-2 5M70 38l3 4M56 44l3 4M62 43l-2 5M48 46l2 4M72 46l-2 5M30 56l3 3M88 54l-2 4M76 54l3 4M40 56l-2 4" />
      </g>
      {dots([[44, 50], [66, 48], [78, 56], [52, 56], [90, 50]], "#C8233F", 2.2)}
      {dots([[38, 52], [60, 52], [84, 58]], "#5E9E3A", 2)}
      {leaf(58, 40, -20, GREEN, 0.8)}
    </Bowl>
  );
}

function sweet(ball = "#6F2E12", hi = "#A2502A", syrup = "#E6A13E") {
  const one = (x: number, y: number) => (
    <g>
      <circle cx={x} cy={y} r="14" fill={ball} />
      <path d={`M${x - 14} ${y}a14 14 0 0 0 28 0q-14 8-28 0z`} fill="#000" opacity=".15" />
      <ellipse cx={x - 5} cy={y - 6} rx="5" ry="3" fill={hi} />
      <ellipse cx={x - 6} cy={y - 7} rx="2" ry="1.2" fill="#fff" opacity=".7" />
    </g>
  );
  return (
    <Bowl band="#C25A7C">
      <ellipse cx="60" cy="60" rx="42" ry="12.5" fill={syrup} />
      <ellipse cx="46" cy="58" rx="10" ry="2" fill="#fff" opacity=".3" />
      {one(44, 50)}
      {one(74, 48)}
      <path d="M42 38l6-2M72 36l6 2M58 58l6-1" stroke="#8DBF4E" strokeWidth="2.6" strokeLinecap="round" />
      {leaf(56, 40, -30, "#D9536F", 0.9)}
    </Bowl>
  );
}

function cake(top: string, front: string, side: string, layer?: string) {
  return (
    <>
      <Plate />
      <path d="M28 56L70 48L96 58L54 66Z" fill={top} />
      <path d="M28 56L54 66V92L28 82Z" fill={front} />
      <path d="M54 66L96 58V84L54 92Z" fill={side} />
      {layer && (
        <g fill="none" stroke={layer} strokeWidth="3.5">
          <path d="M28 69L54 79L96 71" />
        </g>
      )}
      <path d="M40 56q8 4 16 0t16-2t14 2" fill="none" stroke="#3B1C0C" strokeWidth="2.4" strokeLinecap="round" opacity=".55" />
      <circle cx="64" cy="54" r="5" fill="#B1294B" />
      <ellipse cx="62.5" cy="52.5" rx="1.6" ry="1" fill="#fff" opacity=".6" />
      {leaf(66, 50, -40, GREEN, 0.8)}
      <path d="M88 90q6-6 14-2" fill="none" stroke="#3B1C0C" strokeWidth="2.4" strokeLinecap="round" opacity=".5" />
    </>
  );
}

function drink(liquid: string, opts: { ice?: boolean; mint?: boolean; lime?: boolean; fizz?: boolean } = {}) {
  return (
    <>
      <ellipse cx="60" cy="106" rx="26" ry="4.5" fill={SHADOW} opacity=".14" />
      <path d="M38 26H82L77 100Q76.6 106 70 106H50Q43.4 106 43 100Z" fill="#fff" opacity=".55" />
      <path d="M40.5 44H79.5L75.6 99Q75.3 102.5 71 102.5H49Q44.7 102.5 44.4 99Z" fill={liquid} />
      <ellipse cx="60" cy="44" rx="19.5" ry="3.5" fill="#fff" opacity=".35" />
      {opts.ice && (
        <g fill="#fff" opacity=".6">
          <rect x="47" y="46" width="11" height="10" rx="2" transform="rotate(-12 52 51)" />
          <rect x="62" y="52" width="11" height="10" rx="2" transform="rotate(14 67 57)" />
        </g>
      )}
      {opts.fizz && dots([[52, 70], [64, 80], [56, 88], [68, 64], [60, 94]], "#fff", 1.6)}
      <path d="M44 34L48 98" stroke="#fff" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" />
      <path d="M68 50L86 6" stroke="#D9473A" strokeWidth="4.5" strokeLinecap="round" />
      {opts.lime && (
        <g transform="translate(82 30)">
          <circle r="11" fill="#7CB342" />
          <circle r="9" fill="#D7EE9C" />
          <path d="M0 0V-8M0 0L7 4M0 0L-7 4" stroke="#9CC95A" strokeWidth="1.4" />
        </g>
      )}
      {opts.mint && (
        <>
          {leaf(48, 40, -40, GREEN)}
          {leaf(56, 38, -70, GREEN_LT)}
        </>
      )}
    </>
  );
}

function cup(surface = "#8A4F2A", crema = "#C68C58") {
  return (
    <>
      <ellipse cx="60" cy="104" rx="44" ry="5" fill={SHADOW} opacity=".13" />
      <ellipse cx="60" cy="96" rx="44" ry="10" fill={PLATE_RIM} />
      <ellipse cx="60" cy="94" rx="44" ry="9.5" fill={PLATE} />
      <ellipse cx="60" cy="94" rx="24" ry="4.5" fill={PLATE_IN} />
      <path d="M88 64q18-2 16 12q-2 12-18 10" fill="none" stroke={PLATE_RIM} strokeWidth="5.5" />
      <path d="M30 58Q30 94 60 94Q90 94 90 58Z" fill={PLATE} />
      <path d="M90 58Q90 94 60 94Q82 88 84 60Z" fill="#E6DAC7" />
      <ellipse cx="60" cy="58" rx="30" ry="8" fill="#E6DAC7" />
      <ellipse cx="60" cy="58.5" rx="27" ry="6.5" fill={crema} />
      <ellipse cx="60" cy="58.5" rx="21" ry="4.8" fill={surface} />
      <path d="M60 61.5c-6-3-7-6-3.5-6.5c2 0 3.5 1.5 3.5 2.5c0-1 1.5-2.5 3.5-2.5c3.5.5 2.5 3.5-3.5 6.5z" fill="#F6E7D2" />
      <Steam y={18} />
    </>
  );
}

function breakfast(pancakes = false) {
  if (pancakes) {
    const disc = (y: number) => (
      <>
        <ellipse cx="60" cy={y + 3} rx="32" ry="9" fill="#C9843A" />
        <ellipse cx="60" cy={y} rx="32" ry="9" fill="#E8B060" />
      </>
    );
    return (
      <>
        <Plate />
        {disc(80)}
        {disc(70)}
        {disc(60)}
        <path d="M34 60Q40 52 60 52Q82 52 86 60Q86 66 80 72Q78 80 76 72Q60 70 44 70Q40 78 38 70Q32 66 34 60Z" fill="#A0521C" opacity=".85" />
        <path d="M52 56l10-3 10 3-10 4z" fill="#FCE48A" />
        <path d="M52 56l10 4v3l-10-4z" fill="#EFC94E" />
        {dots([[38, 90], [84, 92], [92, 84]], "#B1294B", 3.4)}
        {leaf(30, 82, -20, GREEN)}
      </>
    );
  }
  return (
    <>
      <Plate />
      <path d="M58 84L60 58Q60 48 70 48Q74 42 82 46Q92 44 94 54L92 84Z" fill="#B9742F" transform="translate(10 -4)" />
      <path d="M58 84L60 58Q60 48 70 48Q74 42 82 46Q92 44 94 54L92 84Z" fill="#B9742F" />
      <path d="M62 82L63.5 59Q64 52 70.5 52Q74 47 82 50Q89 49 90 56L88.5 82Z" fill="#EEC987" />
      <path d="M14 84Q12 68 30 68Q40 60 52 68Q62 74 56 84Q48 94 32 92Q16 92 14 84Z" fill="#FFFDF6" />
      <circle cx="36" cy="78" r="9.5" fill="#F4A21E" />
      <ellipse cx="33" cy="75" rx="3.4" ry="2.2" fill="#FFD36A" />
      {dots([[24, 84], [46, 86], [42, 70]], "#3B3B3B", 0.9)}
      {leaf(46, 72, -30, GREEN, 0.8)}
      <circle cx="96" cy="90" r="6" fill="#E2482F" />
      <circle cx="94.5" cy="88.5" r="1.6" fill="#fff" opacity=".5" />
      <Steam y={10} />
    </>
  );
}

function fish() {
  return (
    <>
      <Plate />
      <path d="M12 82Q38 60 78 70L100 58Q94 76 102 94L78 82Q38 100 12 82Z" fill="#C2652B" />
      <path d="M16 82Q40 66 76 74Q44 78 16 82Z" fill="#E08A3A" />
      <g stroke="#8E3F17" strokeWidth="2.2" strokeLinecap="round">
        <path d="M38 72l4 14M50 70l4 16M62 71l3 14" />
      </g>
      <circle cx="24" cy="78" r="3.2" fill="#FFF8EA" />
      <circle cx="24" cy="78" r="1.5" fill="#2B2B2B" />
      <path d="M84 94a9 9 0 0 1 18 0z" fill="#F6D84A" />
      <g fill="none" stroke="#B5578A" strokeWidth="2.2">
        <ellipse cx="22" cy="96" rx="8" ry="3.4" />
      </g>
      {leaf(70, 62, -20, GREEN)}
      {leaf(80, 64, 20, GREEN_LT)}
      {leaf(34, 64, -30, GREEN, 0.8)}
      <Steam y={18} />
    </>
  );
}

function rice(base: string, flecks?: Array<[string, Array<[number, number]>]>) {
  return (
    <>
      <Bowl band="#C8553D">
        <path d="M18 61Q24 36 60 33Q96 36 102 61Z" fill={base} />
        <g stroke="#fff" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round">
          <path d="M38 46l4-1M50 40l3 1M66 42l4-1M80 48l3 1M44 54l4 1M70 54l3-1M58 50l4 1" />
        </g>
        {flecks?.map(([c, pts]) => (
          <g key={c}>{dots(pts, c, 2.2)}</g>
        ))}
        {leaf(54, 34, -30, GREEN, 0.9)}
        {leaf(62, 36, 40, GREEN_LT, 0.8)}
      </Bowl>
      <Steam y={4} />
    </>
  );
}

function cloche() {
  return (
    <>
      <Plate />
      <path d="M20 84Q20 42 60 40Q100 42 100 84Z" fill="#D8DDE2" />
      <path d="M100 84Q100 42 60 40Q90 50 88 84Z" fill="#B8C0C8" />
      <path d="M32 72Q34 54 52 48" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="4" strokeLinecap="round" />
      <path d="M18 84H102" stroke="#AEB6BE" strokeWidth="3" strokeLinecap="round" />
      <circle cx="60" cy="36" r="6" fill="#B8C0C8" />
    </>
  );
}

// Dish words, first match wins. Tested against the dish (or label) name only; when nothing matches,
// the tile's family picks the art. Order matters: "paneer tikka pizza" is a pizza, "egg biryani" a biryani.
const ORANGE = "#D9622B";
const ART: Array<[RegExp, (n: string) => ReactNode]> = [
  [/pancake|waffle/, () => breakfast(true)],
  [/cold brew|iced tea|thai iced/, (n) => drink(/cold brew/.test(n) ? "#5A3220" : "#E0782F", { ice: true })],
  [/lassi|badam milk/, () => drink("#FBF2DC")],
  [/buttermilk|chaas/, () => drink("#F1F2E6", { mint: true })],
  [/lime|soda|sherbet|kokum|juice|mojito/, (n) => drink(/kokum/.test(n) ? "#8E2A5C" : "#DDEFB5", { ice: true, lime: true, fizz: true })],
  [/smoothie|shake/, () => drink("#E9C58C")],
  [/\bcola\b/, () => drink("#4A2516", { ice: true, fizz: true })],
  [/coffee|cappuccino|\blatte\b|espresso|\bcafe\b/, () => cup()],
  [/chai|\btea\b/, () => cup("#B98050", "#D9A877")],
  [/brownie/, () => cake("#5A2E17", "#4A2512", "#3E1E0E")],
  [/cheesecake/, () => cake("#F4C24A", "#F7E4B5", "#EED7A0", "#C9944E")],
  [/tiramisu|\bcake|pastry/, () => cake("#8A5A3A", "#F2E2C4", "#E7D2AE", "#7A4A2A")],
  [/tukda|double ka meetha/, () => cake("#D88A3A", "#F0C77E", "#E2B266", "#F6E3B4")],
  [/kesari|halwa/, () => curry("#F0922E", "sweet")],
  [/payasam|kheer|phirni|rasmalai|shrikhand|basundi/, () => curry("#F3E3BF", "sweet")],
  [/chia|sticky rice|pudding/, () => curry("#F4B33C", "sweet")],
  [/oats|yoghurt|yogurt|granola/, () => curry("#F1E8D6", "sweet")],
  [/kulfi|ice cream|gelato/, () => sweet("#F5E6C4", "#FFF7E4", "#F2D28C")],
  [/holige|bobbatlu|naan|roti|kulcha|paratha|parotta|phulka|bhature|chapati|garlic bread|rotti/, () => bread()],
  [/fruit/, () => salad(true)],
  [/gulab|jamun|mysore pak|jalebi|barfi|ladoo|sweet|dessert/, () => sweet()],
  [/biryani/, (n) => biryani(/egg/.test(n) ? "egg" : MEAT.test(n) ? "leg" : "veg")],
  [/pizza|margherita|pepperoni/, (n) => pizza(MEAT.test(n))],
  [/penne|pasta|alfredo|arrabbiata|spaghetti|lasagne/, () => noodles("#F2D58E", "#C9402B")],
  [/noodle|hakka|pad thai|soba|ramen|chow ?mein/, () => noodles()],
  [/fried rice|pulao/, () => rice("#F5E3B5", [["#EF8432", [[40, 46], [70, 42], [84, 54]]], ["#5DA544", [[52, 52], [30, 56], [76, 50]]]])],
  [/salad|bowl|quinoa|sprout|som tam|avocado|healthy/, () => salad()],
  [/soup|tom yum|tom kha|rasam|manchow/, (n) => curry(/tomato/.test(n) ? "#C9402B" : "#E07A3A", "soup")],
  [/omelette|egg|toast|sandwich|benedict|breakfast/, () => breakfast()],
  [/kebab|kabab|seekh|tikka|tandoori|satay|chaap|sigri/, (n) => (VEG_PIECE.test(n) ? kebab("#F1C27A", "#B5651D") : kebab("#B4501F", "#5E2410"))],
  [/\(gravy\)/, (n) => curry(ORANGE, "curry", VEG_PIECE.test(n) ? "#FBEFD6" : "#B4501F")],
  [/manchurian|chilli|dragon|65|vepudu|starter/, (n) => kebab(VEG_PIECE.test(n) ? "#D98A3A" : "#A23A1A", "#5E2410", false)],
  [/karimeen|bangude|anjal|pomfret|fish|seafood|coastal|mangalorean|fry\b/, () => fish()], // = FISH_ART
  [/pani ?puri|puri|sev|bhel|chaat|pav bhaji|vada pav|dabeli|samosa|street food/, () => chaat()],
  [/idli|vada|dhokla|khandvi|idiyappam/, () => idli()],
  [/dosa|pesarattu|uttapam|appam|chilla|crepe/, () => dosa()],
  [/curd rice|boiled|jasmine|jeera|steamed rice|^rice/, () => rice("#FBF6EA", [["#C8233F", [[44, 48], [74, 50]]], ["#3B2A1E", [[52, 44], [56, 46], [66, 46], [62, 54], [38, 54], [82, 54]]]])],
  [/pongal|poha|upma|khichdi/, () => rice("#F2CD5E", [["#C68A4C", [[44, 46], [72, 44], [80, 54]]]])],
  [/bisi bele|ulavacharu|tomato rice|bath/, () => rice("#C9692F", [["#F6E3B4", [[46, 46], [70, 48]]]])],
  [/makhani|rogan|ularthiyathu|roast|sukka|beef|mutton/, (n) => curry("#7B2E16", "curry", /dal/.test(n) ? undefined : VEG_PIECE.test(n) ? "#FBEFD6" : "#5A2010")],
  [/saag|palak|green curry|gongura/, () => curry("#5E8F2E", "curry", "#F4E8D0")],
  [/dal|pappu|kadala|chole|rajma|sambar|tadka/, () => curry("#E0A630", "curry")],
  [/stew|korma|avial|malai|raita|kadhi|alfredo/, () => curry("#F1E3C4", "curry", "#E8A93A")],
  [/paneer|tofu/, () => curry(ORANGE, "curry", "#FBEFD6")],
  [/curry|masala|butter|chicken|pulusu|salan|vankaya|changezi|gravy|prawn|crab/, (n) => curry(ORANGE, "curry", MEAT.test(n) || /prawn|crab|fish|meen/.test(n) ? "#B4501F" : "#FBEFD6")],
  [/thali|meals|sadya|for two|combo|platter|box/, () => thali()],
];

const FAMILY_ART: Record<Family, () => ReactNode> = {
  biryani: () => biryani(),
  south: dosa,
  tandoor: () => curry(ORANGE, "curry", "#FBEFD6"),
  wok: () => noodles(),
  italian: () => pizza(),
  healthy: () => salad(),
  thali: thali,
  chaat: chaat,
  cafe: () => breakfast(),
  sweet: () => sweet(),
  neutral: cloche,
};

const FISH_ART = /karimeen|bangude|anjal|pomfret|fish|seafood|coastal|mangalorean|fry\b/;

/**
 * Review r4: a veg dish is never drawn with meat or fish, whatever its name ("Aloo Fry", "Hara Bhara
 * Kebab", "Kathal Roast"): with `veg`, the name is read as veg (light pieces) and the fish art is skipped.
 */
export function artKey(name: string | undefined, veg?: boolean): { hay: string; skipFish: boolean } {
  const hay = (name ?? "").toLowerCase();
  return { hay: veg && hay ? `${hay.replace(new RegExp(MEAT.source, "g"), "")} (veg)` : hay, skipFish: !!veg };
}

function artFor(family: Family, name?: string, veg?: boolean): ReactNode {
  const { hay, skipFish } = artKey(name, veg);
  if (hay) for (const [re, draw] of ART) if (re.test(hay) && !(skipFish && re.source === FISH_ART.source)) return draw(hay);
  return FAMILY_ART[family]();
}

/** The dish illustration on its own. `name` refines the art within the family (a naan, not a curry). */
export function Motif({ family, name, veg }: { family: Family; name?: string; veg?: boolean }) {
  return (
    <svg className="tile__art" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      {artFor(family, name, veg)}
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
  veg,
}: {
  name: string;
  family: Family;
  /** A veg dish: never drawn with meat or fish. */
  veg?: boolean;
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
      className={`tile tile--${size} tile--drawn`}
      data-family={family}
      role="img"
      aria-label={`Illustration of ${name}. Photo coming soon.`}
    >
      {size === "card" && (
        <span className="tile__name" aria-hidden="true">
          {name}
        </span>
      )}
      <Motif family={family} name={name} veg={veg} />
      {size === "card" && (
        <span className="tile__label" aria-hidden="true">
          Illustration
        </span>
      )}
      {badge}
    </div>
  );
}
