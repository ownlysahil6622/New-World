"use client";
// Honest dish tiles (spec 2030 §5, Ember direction docs/design/2030-visual-direction.md): a deep cuisine
// field, the dish drawn from above and cropped edge to edge, the dish name and an "Illustration" label.
// It is drawn, never a fake photo. Sizes: card (2:1, also the hero and the dish sheet) and small (56px).
import { useId, useState, type ReactNode } from "react";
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


// ---------- Dish art: "Ember" top-down illustrations on a 120 grid ----------
// Seen from above, like a table: vessel, food, garnish, a soft shadow and one light from the top left.
// Food colours never change with the theme. Each Motif defines three shared gradients (light, rim,
// shadow) under its own id, so every round surface gets the same light without per-colour gradients.
// No filters (cheap on mid-range Android), no animation.

let P = "nw"; // gradient id prefix for the Motif being drawn (set synchronously in Motif)
let rnd = mulberry(1);
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const f1 = (n: number) => Math.round(n * 10) / 10;

const Defs = () => (
  <defs>
    <radialGradient id={`${P}l`} cx="34%" cy="28%" r="62%">
      <stop offset="0" stopColor="#fff" stopOpacity=".3" />
      <stop offset=".45" stopColor="#fff" stopOpacity=".05" />
      <stop offset="1" stopColor="#fff" stopOpacity="0" />
    </radialGradient>
    <radialGradient id={`${P}r`} cx="50%" cy="50%" r="50%">
      <stop offset=".7" stopColor="#000" stopOpacity="0" />
      <stop offset="1" stopColor="#000" stopOpacity=".32" />
    </radialGradient>
    <radialGradient id={`${P}s`} cx="50%" cy="50%" r="50%">
      <stop offset="0" stopColor="#000" stopOpacity=".55" />
      <stop offset=".6" stopColor="#000" stopOpacity=".25" />
      <stop offset="1" stopColor="#000" stopOpacity="0" />
    </radialGradient>
  </defs>
);

/** A lit round surface: base colour, rim shade, top-left light. */
const Disc = ({ x = 60, y = 60, r, fill, lit = true, rim = true }: { x?: number; y?: number; r: number; fill: string; lit?: boolean; rim?: boolean }) => (
  <>
    <circle cx={x} cy={y} r={r} fill={fill} />
    {rim && <circle cx={x} cy={y} r={r} fill={`url(#${P}r)`} />}
    {lit && <circle cx={x} cy={y} r={r} fill={`url(#${P}l)`} />}
  </>
);
/** Soft contact shadow, offset down-right from the light. */
const Shadow = ({ x = 60, y = 60, r }: { x?: number; y?: number; r: number }) => (
  <circle cx={f1(x + r * 0.07)} cy={f1(y + r * 0.12)} r={f1(r * 1.1)} fill={`url(#${P}s)`} />
);

const CERAMIC = "#F4EEE4";
const CERAMIC_IN = "#EAE2D5";
const STEEL = "#D5DBE0";
const STEEL_IN = "#B9C1C8";
const GREEN = "#3E9A4C";
const GREEN_LT = "#6DB85A";

/** Plate (ceramic or steel) with a well. */
const Plate = ({ r = 52, steel = false, x = 60, y = 60 }: { r?: number; steel?: boolean; x?: number; y?: number }) => (
  <>
    <Shadow x={x} y={y} r={r} />
    <Disc x={x} y={y} r={r} fill={steel ? STEEL : CERAMIC} />
    <circle cx={x} cy={y} r={r * 0.8} fill={steel ? STEEL_IN : CERAMIC_IN} opacity=".7" />
  </>
);
/** Bowl: rim, then the food surface inside it. */
const Bowl = ({ r = 50, rim = CERAMIC, food, x = 60, y = 60, inner = 0.8 }: { r?: number; rim?: string; food: string; x?: number; y?: number; inner?: number }) => (
  <>
    <Shadow x={x} y={y} r={r} />
    <Disc x={x} y={y} r={r} fill={rim} />
    <Disc x={x} y={y} r={r * inner} fill={food} />
  </>
);
/** Small steel katori with a filling. */
const Katori = ({ x, y, r = 13, fill }: { x: number; y: number; r?: number; fill: string }) => (
  <>
    <Shadow x={x} y={y} r={r} />
    <Disc x={x} y={y} r={r} fill={STEEL} />
    <Disc x={x} y={y} r={r * 0.78} fill={fill} rim={false} />
  </>
);

const leaf = (x: number, y: number, rot: number, s = 1, c = GREEN) => (
  <g key={`l${x},${y}`} transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
    <path d="M0 0c3-4 9-4 12 0c-3 4-9 4-12 0z" fill={c} />
    <path d="M1 0h10" stroke="#1F5A2A" strokeWidth=".5" opacity=".6" />
  </g>
);
/** Scattered specks inside a circle (deterministic per dish). */
function specks(n: number, cx: number, cy: number, rad: number, colors: string[], r0 = 0.8, r1 = 1.8) {
  const out: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * rad;
    out.push(<circle key={`s${i}`} cx={f1(cx + Math.cos(a) * d)} cy={f1(cy + Math.sin(a) * d)} r={f1(r0 + rnd() * (r1 - r0))} fill={colors[i % colors.length]} />);
  }
  return <g>{out}</g>;
}
/** Rice grains: short pale dashes. */
function grains(n: number, cx: number, cy: number, rad: number, c = "#FFFDF6", o = 0.85) {
  const out: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * rad, x = f1(cx + Math.cos(a) * d), y = f1(cy + Math.sin(a) * d);
    out.push(<rect key={`g${i}`} x={x} y={y} width="3.6" height="1.3" rx=".65" fill={c} opacity={o} transform={`rotate(${Math.round(rnd() * 180)} ${x} ${y})`} />);
  }
  return <g>{out}</g>;
}
const scatter = (n: number, rad: number, cx = 60, cy = 60) =>
  Array.from({ length: n }, () => {
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * rad;
    return [f1(cx + Math.cos(a) * d), f1(cy + Math.sin(a) * d), Math.round(rnd() * 180)] as const;
  });

// Veg dishes never show meat: the leg piece is drawn only when the name says chicken or mutton.
const MEAT = /chicken|mutton|lamb|beef|pepperoni|mughlai|non-veg/;
const VEG_PIECE = /paneer|soya|chaap|dahi|veg|tofu|gobi|mushroom|aloo/;

const Paneer = ({ x, y, rot = 0, s = 1 }: { x: number; y: number; rot?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
    <rect x="-4.5" y="-4" width="9" height="8" rx="1.8" fill="#FBEFD6" />
    <path d="M-3 -2.5l2 5M1 -3l2 5" stroke="#C7782E" strokeWidth="1" strokeLinecap="round" opacity=".8" />
  </g>
);

function biryani(top: "leg" | "egg" | "veg" = "veg") {
  return (
    <>
      <Bowl r={53} rim="#9C4422" food="#F3E3BE" inner={0.84} />
      <circle cx="60" cy="60" r="53" fill="none" stroke="#D88A45" strokeWidth="1.4" opacity=".7" />
      <g fill="#F0A436" opacity=".75">
        <ellipse cx="40" cy="48" rx="13" ry="7" transform="rotate(-20 40 48)" />
        <ellipse cx="76" cy="76" rx="12" ry="6.5" transform="rotate(15 76 76)" />
        <ellipse cx="68" cy="36" rx="9" ry="5" fill="#E27F24" />
      </g>
      {grains(70, 60, 60, 40)}
      <g stroke="#7B3A12" strokeWidth="1.6" fill="none" strokeLinecap="round">
        {scatter(9, 36).map(([x, y], i) => (
          <path key={`o${i}`} d={`M${x} ${y}q2-3 4 0`} />
        ))}
      </g>
      {top === "leg" && (
        <g>
          <ellipse cx="52" cy="58" rx="15" ry="9.5" transform="rotate(-28 52 58)" fill="#8E3E17" />
          <ellipse cx="49" cy="55" rx="8" ry="3.4" transform="rotate(-28 49 55)" fill="#C0692F" />
          <path d="M64 51l11-6" stroke="#F3E6D0" strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="77" cy="45" r="3.2" fill="#F3E6D0" />
          <circle cx="75" cy="42" r="2.8" fill="#F3E6D0" />
          <ellipse cx="72" cy="72" rx="9" ry="6" transform="rotate(20 72 72)" fill="#9A4A1E" />
        </g>
      )}
      {top === "egg" && (
        <g>
          <ellipse cx="50" cy="56" rx="10" ry="7.5" fill="#FFFDF6" />
          <circle cx="50" cy="56" r="4.4" fill="#F4A21E" />
          <ellipse cx="71" cy="64" rx="10" ry="7.5" fill="#FFFDF6" />
          <circle cx="71" cy="64" r="4.4" fill="#F4A21E" />
        </g>
      )}
      {top === "veg" && (
        <g>
          <Paneer x={50} y={54} rot={-12} />
          <Paneer x={68} y={50} rot={14} />
          <Paneer x={62} y={68} rot={4} />
          <path d="M44 68l6-2M74 62l5 2" stroke="#EF8432" strokeWidth="2.4" strokeLinecap="round" />
          {specks(6, 60, 60, 24, ["#5DA544"], 1.4, 1.9)}
        </g>
      )}
      {leaf(34, 42, -30, 1.1)}
      {leaf(80, 40, 20, 1, GREEN_LT)}
      {leaf(40, 76, 160, 1)}
      <path d="M78 80a6 6 0 0 1 10 -6" stroke="#F4E2A8" strokeWidth="3" fill="none" strokeLinecap="round" />
    </>
  );
}

function dosa() {
  return (
    <>
      <path d="M-30 96C0 30 60 0 150 14V150H-30Z" fill="#2E7234" />
      <path d="M-30 96C0 30 60 0 150 14" fill="none" stroke="#9ED07E" strokeWidth="1.6" opacity=".7" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={`v${i}`} d={`M${6 + i * 20} ${84 - i * 11}q14 16 22 46`} stroke="#7FBF66" strokeWidth=".7" fill="none" opacity=".35" />
      ))}
      <g transform="rotate(-20 60 52)">
        <rect x="8" y="46" width="104" height="22" rx="11" fill="#000" opacity=".28" />
        <rect x="4" y="40" width="106" height="22" rx="11" fill="#E39A35" />
        <rect x="4" y="40" width="106" height="11" rx="5.5" fill="#F6CF79" opacity=".7" />
        {Array.from({ length: 30 }, (_, i) => (
          <ellipse key={`d${i}`} cx={f1(12 + rnd() * 92)} cy={f1(43 + rnd() * 16)} rx={f1(0.8 + rnd() * 2.2)} ry={f1(0.5 + rnd() * 0.9)} fill="#8A4410" opacity={f1(0.25 + rnd() * 0.35)} />
        ))}
        <ellipse cx="108" cy="51" rx="4.5" ry="10" fill="#F2C33E" />
        {specks(4, 108, 51, 5, ["#2A1A0A", "#3E9A4C"], 0.5, 0.9)}
      </g>
      <Katori x={28} y={94} r={15} fill="#C2611F" />
      {specks(5, 28, 94, 8, ["#F0C25A", "#5D8F2F"], 0.9, 1.6)}
      <Katori x={64} y={100} r={13} fill="#F2EEDC" />
      {specks(6, 64, 100, 7, ["#1F140B", "#C8361C"], 0.5, 0.9)}
    </>
  );
}

function idli() {
  return (
    <>
      <Plate r={53} steel />
      <Katori x={84} y={36} r={14} fill="#C2611F" />
      {specks(4, 84, 36, 7, ["#F0C25A", "#5D8F2F"], 0.8, 1.4)}
      <Katori x={88} y={70} r={12} fill="#F2EEDC" />
      {specks(5, 88, 70, 6, ["#1F140B", "#C8361C"], 0.5, 0.8)}
      <Shadow x={40} y={44} r={15} />
      <Disc x={40} y={44} r={15} fill="#FBF8EF" />
      <Shadow x={54} y={66} r={15} />
      <Disc x={54} y={66} r={15} fill="#FBF8EF" />
      <Shadow x={30} y={76} r={13} />
      <Disc x={30} y={76} r={13} fill="#C98436" />
      <circle cx="30" cy="76" r="4" fill="#8F5422" />
      {specks(5, 30, 76, 10, ["#7E4A1E"], 0.5, 0.9)}
    </>
  );
}

function curry(gravy: string, kind: "curry" | "soup" | "sweet" = "curry", chunk?: string) {
  const rim = kind === "sweet" ? "#EDE8F0" : kind === "soup" ? CERAMIC : "#2E2925";
  return (
    <>
      <Bowl r={52} rim={rim} food={gravy} inner={kind === "curry" ? 0.8 : 0.84} />
      {kind === "curry" && (
        <>
          <path d="M42 54q10-10 22-4q10 6 4 14" fill="none" stroke="#FFF6E5" strokeWidth="2.6" strokeLinecap="round" opacity=".75" />
          {chunk && (
            <g>
              {scatter(5, 22).map(([x, y, r], i) => (
                <rect key={`c${i}`} x={x - 4.5} y={y - 4} width="9" height="8" rx="2" fill={chunk} transform={`rotate(${r} ${x} ${y})`} />
              ))}
            </g>
          )}
          {specks(6, 60, 60, 30, ["#3E9A4C", "#6DB85A"], 1, 1.8)}
          {leaf(70, 42, 30, 1)}
        </>
      )}
      {kind === "soup" && (
        <>
          <circle cx="60" cy="60" r="24" fill="#fff" opacity=".1" />
          {specks(10, 60, 60, 32, ["#3E9A4C", "#F2C14E", "#FFF6E5"], 0.8, 1.6)}
          {leaf(56, 56, -20, 1.2)}
        </>
      )}
      {kind === "sweet" && (
        <>
          <circle cx="54" cy="54" r="18" fill="#fff" opacity=".14" />
          {specks(8, 60, 60, 30, ["#8FC15A"], 1.2, 1.9)}
          <g stroke="#E0531C" strokeWidth="1" strokeLinecap="round" fill="none">
            {scatter(8, 28).map(([x, y, r], i) => (
              <path key={`f${i}`} d={`M${x} ${y}q3-2 6 0`} transform={`rotate(${r} ${x} ${y})`} />
            ))}
          </g>
        </>
      )}
    </>
  );
}

function kebab(meat: string, char: string, skewers = true) {
  return (
    <>
      <Plate r={53} />
      {skewers ? (
        [0, 1].map((k) => (
          <g key={`k${k}`} transform={`rotate(-24 60 60) translate(0 ${k ? 12 : -12})`}>
            <path d="M8 60H112" stroke="#C9A06A" strokeWidth="2" strokeLinecap="round" />
            {[24, 42, 60, 78, 96].map((x) => (
              <g key={`p${x}`}>
                <rect x={x - 8} y="53" width="16" height="14" rx="5" fill={meat} />
                <path d={`M${x - 4} 55l-2 10M${x + 3} 55l-2 10`} stroke={char} strokeWidth="1.8" strokeLinecap="round" opacity=".75" />
                <rect x={x - 8} y="53" width="16" height="6" rx="3" fill="#fff" opacity=".14" />
              </g>
            ))}
          </g>
        ))
      ) : (
        <g>
          {scatter(11, 28).map(([x, y, r], i) => (
            <g key={`m${i}`} transform={`rotate(${r} ${x} ${y})`}>
              <rect x={x - 7} y={y - 6} width="14" height="12" rx="5" fill={meat} />
              <rect x={x - 7} y={y - 6} width="14" height="5" rx="2.5" fill="#fff" opacity=".16" />
            </g>
          ))}
          <g stroke="#5DA544" strokeWidth="1.8" strokeLinecap="round">
            {scatter(6, 26).map(([x, y], i) => (
              <path key={`g${i}`} d={`M${x} ${y}l3 1`} />
            ))}
          </g>
        </g>
      )}
      <g fill="none" stroke="#E8C8E0" strokeWidth="1.6">
        <circle cx="86" cy="88" r="6" />
        <circle cx="94" cy="82" r="5" />
      </g>
      <path d="M26 88a9 9 0 0 1 16 2z" fill="#E9E26A" />
    </>
  );
}

function bread() {
  return (
    <>
      <Plate r={53} />
      {([
        [48, 54, 30],
        [70, 68, 28],
      ] as const).map(([x, y, r], i) => (
        <g key={`b${i}`}>
          <Shadow x={x} y={y} r={r} />
          <Disc x={x} y={y} r={r} fill="#E3B474" />
          {specks(12, x, y, r - 4, ["#A2622A", "#8A4F1F", "#C98A45"], 1.2, 2.8)}
        </g>
      ))}
      <rect x="62" y="58" width="12" height="9" rx="2.5" fill="#FBE7A0" transform="rotate(12 68 62)" />
      {leaf(40, 40, -30, 1)}
    </>
  );
}

function noodles(strand = "#E9C16C", sauce?: string) {
  if (sauce)
    return (
      <>
        <Bowl r={53} food={sauce} />
        {scatter(14, 30).map(([x, y, r], i) => (
          <g key={`n${i}`} transform={`translate(${x} ${y}) rotate(${r})`}>
            <rect x="-8" y="-3.2" width="16" height="6.4" rx="2.6" fill={strand} />
            <path d="M-4 -3l-1.6 6M0 -3l-1.6 6M4 -3l-1.6 6" stroke="#C9773E" strokeWidth=".7" opacity=".55" />
            <rect x="-8" y="-3.2" width="16" height="6.4" rx="2.6" fill={sauce} opacity={f1(0.2 + rnd() * 0.35)} />
          </g>
        ))}
        {specks(14, 60, 60, 36, ["#FFF6E5"], 0.6, 1.2)}
        {leaf(52, 48, -20, 1.5)}
        {leaf(68, 62, 40, 1.3, GREEN_LT)}
      </>
    );
  return (
    <>
      <Bowl r={53} rim="#2E2925" food="#C88A3F" />
      <g fill="none" strokeLinecap="round">
        {Array.from({ length: 12 }, (_, i) => {
          const y = 30 + i * 5.2, o = rnd() * 8;
          return <path key={`w${i}`} d={`M${24 + o} ${y}q6-5 12 0t12 0t12 0t12 0t12 0`} stroke={strand} strokeWidth="2.4" />;
        })}
      </g>
      {specks(14, 60, 60, 34, ["#EF8432", "#5DA544", "#F7F2E2"], 1, 2)}
      <path d="M30 26l64 38M34 22l62 36" stroke="#3B2A1E" strokeWidth="2.6" strokeLinecap="round" />
    </>
  );
}

function pizza(meat = false) {
  return (
    <>
      <Shadow r={53} />
      <Disc r={53} fill="#D9A055" />
      <Disc r={45} fill="#C9402B" rim={false} />
      {scatter(9, 32).map(([x, y], i) => (
        <circle key={`z${i}`} cx={x} cy={y} r={f1(6 + rnd() * 3)} fill="#FBF3DC" opacity=".95" />
      ))}
      {meat
        ? scatter(7, 32).map(([x, y], i) => <Disc key={`p${i}`} x={x} y={y} r={5.5} fill="#9E2B1C" rim={false} />)
        : null}
      {leaf(50, 52, -20, 1.4)}
      {leaf(66, 66, 40, 1.3, GREEN_LT)}
      <g stroke="#7A3A14" strokeWidth=".8" opacity=".35">
        <path d="M60 8V112M8 60H112M23 23l74 74M97 23L23 97" />
      </g>
    </>
  );
}

function salad(fruit = false) {
  return (
    <>
      <Bowl r={53} rim="#EDE8DE" food={fruit ? "#F6E7C8" : "#7DB04A"} />
      {fruit ? (
        <>
          {scatter(5, 26).map(([x, y, r], i) => (
            <path key={`w${i}`} d={`M${x} ${y}l10 0a10 10 0 0 1 -10 9z`} fill="#E8504A" transform={`rotate(${r} ${x} ${y})`} />
          ))}
          {scatter(4, 26).map(([x, y], i) => (
            <g key={`k${i}`}>
              <circle cx={x} cy={y} r="6" fill="#8DC04A" />
              <circle cx={x} cy={y} r="2" fill="#F1E8C0" />
            </g>
          ))}
          {scatter(5, 24).map(([x, y], i) => (
            <rect key={`m${i}`} x={x - 4} y={y - 4} width="8" height="8" rx="2" fill="#F4B33C" />
          ))}
          {specks(12, 60, 60, 30, ["#B0123A"], 1.2, 1.8)}
        </>
      ) : (
        <>
          {scatter(10, 30).map(([x, y, r], i) => (
            <path key={`g${i}`} d={`M${x} ${y}c6-8 16-8 20 0c-4 8-14 8-20 0z`} fill={rnd() > 0.5 ? "#5E9A33" : "#9BC85A"} transform={`rotate(${r} ${x} ${y})`} />
          ))}
          {scatter(4, 24).map(([x, y], i) => (
            <Disc key={`t${i}`} x={x} y={y} r={5.5} fill="#E0482F" rim={false} />
          ))}
          {specks(10, 60, 60, 28, ["#E9C98A"], 2, 2.8)}
          {scatter(3, 22).map(([x, y, r], i) => (
            <rect key={`p${i}`} x={x - 5} y={y - 4} width="10" height="8" rx="2" fill="#F6E8C8" transform={`rotate(${r} ${x} ${y})`} />
          ))}
        </>
      )}
    </>
  );
}

function thali() {
  const kat: Array<[number, number, string]> = [
    [34, 34, "#E6AE3A"],
    [60, 25, "#F1D78E"],
    [86, 34, "#D9572B"],
    [97, 60, "#6E8F3A"],
    [23, 60, "#F6E8C7"],
  ];
  return (
    <>
      <Plate r={56} steel />
      {kat.map(([x, y, c]) => (
        <Katori key={`t${x}`} x={x} y={y} r={13} fill={c} />
      ))}
      {specks(5, 86, 34, 6, ["#FBEFD9"], 1.4, 2)}
      {specks(6, 97, 60, 7, ["#9BC157", "#3D5E1E"], 1, 1.6)}
      <ellipse cx="48" cy="82" rx="20" ry="14" fill="#FBF8EF" />
      {grains(22, 48, 82, 14)}
      {leaf(44, 74, -30, 0.9)}
      <Shadow x={80} y={82} r={17} />
      <Disc x={80} y={82} r={17} fill="#DDAA63" />
      {specks(8, 80, 82, 13, ["#A86A2C"], 0.9, 1.8)}
      <Disc x={86} y={88} r={16} fill="#E3B474" />
      {specks(8, 86, 88, 12, ["#A86A2C"], 0.9, 1.8)}
      <path d="M58 98a5 5 0 0 1 9 0z" fill="#F7E36A" />
    </>
  );
}

function chaat() {
  const pts: Array<[number, number]> = [
    [38, 38], [66, 32], [88, 54], [36, 68], [62, 60], [76, 86],
  ];
  return (
    <>
      <Plate r={54} />
      {pts.map(([x, y], i) => (
        <g key={`p${i}`}>
          <Shadow x={x} y={y} r={12} />
          <Disc x={x} y={y} r={12} fill="#E3A548" />
          <ellipse cx={x} cy={y - 1} rx="6" ry="5" fill="#5A3416" />
        </g>
      ))}
      {specks(14, 60, 58, 36, ["#E7C67A", "#8F1F2A", "#F2E7C9"], 0.8, 1.4)}
      <Katori x={34} y={94} r={11} fill="#7DBE55" />
    </>
  );
}

function sweet(ball = "#6F2E12", hi = "#A2502A", syrup = "#E6A13E") {
  return (
    <>
      <Bowl r={52} rim="#EDE8F0" food={syrup} inner={0.82} />
      {([
        [48, 50],
        [72, 58],
        [56, 74],
      ] as const).map(([x, y], i) => (
        <g key={`b${i}`}>
          <Shadow x={x} y={y} r={13} />
          <Disc x={x} y={y} r={13} fill={ball} />
          <ellipse cx={x - 4} cy={y - 5} rx="5" ry="3" fill={hi} opacity=".8" />
        </g>
      ))}
      {specks(6, 60, 60, 30, ["#8FC15A"], 1, 1.6)}
    </>
  );
}

function rasmalai() {
  return (
    <>
      {curry("#F1C76A", "sweet")}
      {([
        [48, 52],
        [70, 66],
      ] as const).map(([x, y]) => (
        <g key={`r${x}`}>
          <Shadow x={x} y={y} r={15} />
          <Disc x={x} y={y} r={15} fill="#FBF1DC" />
          {specks(4, x, y, 9, ["#8FC15A"], 1, 1.6)}
        </g>
      ))}
    </>
  );
}

function cake(top: string, front: string, side: string, layer?: string) {
  return (
    <>
      <Plate r={50} />
      <g transform="rotate(-12 60 60)">
        <rect x="36" y="38" width="50" height="50" rx="6" fill="#000" opacity=".22" transform="translate(3 5)" />
        <rect x="34" y="36" width="50" height="50" rx="6" fill={side} />
        <rect x="34" y="36" width="50" height="44" rx="6" fill={top} />
        {layer && <rect x="34" y="80" width="50" height="3" fill={layer} />}
        <rect x="34" y="83" width="50" height="3" rx="1.5" fill={front} />
        <rect x="38" y="40" width="26" height="10" rx="5" fill="#fff" opacity=".16" />
        {specks(8, 59, 58, 18, [side, front], 0.8, 1.6)}
      </g>
    </>
  );
}

function drink(liquid: string, opts: { ice?: boolean; mint?: boolean; lime?: boolean; fizz?: boolean } = {}) {
  return (
    <>
      <Shadow r={42} />
      <circle cx="60" cy="60" r="42" fill="#fff" opacity=".22" />
      <circle cx="60" cy="60" r="42" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2.4" />
      <Disc r={37} fill={liquid} />
      {opts.ice &&
        ([
          [46, 50, 12],
          [68, 46, -18],
          [58, 70, 30],
        ] as const).map(([x, y, r], i) => (
          <rect key={`i${i}`} x={x - 9} y={y - 9} width="18" height="18" rx="4" fill="#fff" opacity=".42" transform={`rotate(${r} ${x} ${y})`} />
        ))}
      {opts.fizz && specks(14, 60, 60, 30, ["#fff"], 0.6, 1.3)}
      {opts.lime && (
        <g>
          <circle cx="82" cy="40" r="11" fill="#9CCB3C" />
          <circle cx="82" cy="40" r="8.6" fill="#DDF0A0" />
          <path d="M82 31.4V48.6M73.4 40H90.6M76 34l12 12M88 34L76 46" stroke="#9CCB3C" strokeWidth=".9" />
        </g>
      )}
      {opts.mint && (
        <>
          {leaf(48, 54, -20, 1.4)}
          {leaf(58, 50, 30, 1.3, GREEN_LT)}
        </>
      )}
      <path d="M60 60L102 18" stroke="#F8F2EA" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="60" cy="60" r="2.6" fill="#E9E2D6" />
    </>
  );
}

function cup(surface = "#8A4F2A", crema = "#C68C58") {
  return (
    <>
      <Plate r={50} steel />
      <path d="M90 52h10a8 8 0 0 1 0 16h-10" fill="none" stroke={STEEL} strokeWidth="5" />
      <Shadow r={33} />
      <Disc r={33} fill={STEEL} />
      <Disc r={27} fill={surface} rim={false} />
      <circle cx="60" cy="60" r="20" fill={crema} opacity=".85" />
      {specks(14, 60, 60, 17, ["#F3DFC3", "#E8C9A2"], 0.8, 2)}
    </>
  );
}

function breakfast(pancakes = false) {
  if (pancakes)
    return (
      <>
        <Plate r={53} />
        <Shadow r={34} />
        <Disc r={34} fill="#D99A4E" />
        <Disc r={30} fill="#E4AE62" rim={false} />
        <path d="M38 52q12-10 24 0t20 4q-6 14-22 10t-22-14z" fill="#B5641E" opacity=".7" />
        <rect x="52" y="48" width="14" height="10" rx="2.5" fill="#FBE7A0" />
        {([[34, 80], [84, 82], [88, 36]] as const).map(([x, y], i) => (
          <g key={`b${i}`}>
            <Disc x={x} y={y} r={5} fill="#3B3A8E" rim={false} />
            <Disc x={x + 7} y={y + 3} r={4.5} fill="#C8233F" rim={false} />
          </g>
        ))}
      </>
    );
  return (
    <>
      <Plate r={53} />
      <path d="M30 44c4-14 26-18 34-6c10 2 10 18 0 24c-6 10-26 10-32 0c-8-4-6-14-2-18z" fill="#FFFDF6" />
      <Disc x={46} y={50} r={8.5} fill="#F4A21E" />
      {([
        [76, 64, 8],
        [64, 80, -14],
      ] as const).map(([x, y, r], i) => (
        <g key={`t${i}`} transform={`rotate(${r} ${x} ${y})`}>
          <rect x={x - 15} y={y - 13} width="30" height="26" rx="6" fill="#B9733A" />
          <rect x={x - 12} y={y - 10} width="24" height="20" rx="4" fill="#E9B872" />
        </g>
      ))}
      {specks(5, 40, 50, 14, ["#1F140B", "#3E9A4C"], 0.6, 1)}
    </>
  );
}

function fish() {
  return (
    <>
      <Plate r={54} />
      <g transform="rotate(-18 60 60)">
        <path d="M18 60c10-18 48-22 66-6l16-12v36l-16-12c-18 16-56 12-66-6z" fill="#000" opacity=".22" transform="translate(2 4)" />
        <path d="M18 60c10-18 48-22 66-6l16-12v36l-16-12c-18 16-56 12-66-6z" fill="#C2481E" />
        <path d="M24 56c14-10 40-12 56-2" stroke="#E8823A" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".7" />
        <path d="M44 48l-4 24M56 46l-4 26M68 48l-4 22" stroke="#7E2A10" strokeWidth="1.6" strokeLinecap="round" opacity=".6" />
        <circle cx="28" cy="58" r="2.4" fill="#1F140B" />
      </g>
      <path d="M78 86a10 10 0 0 1 18 2z" fill="#E9E26A" />
      {leaf(36, 86, 10, 1.2)}
      {leaf(46, 92, -30, 1, GREEN_LT)}
    </>
  );
}

function rice(base: string, flecks?: Array<[string, Array<[number, number]>]>) {
  return (
    <>
      <Bowl r={52} food={base} />
      {grains(60, 60, 60, 36, "#FFFFFF", 0.55)}
      {flecks?.map(([c, pts]) => (
        <g key={c}>{specks(pts.length * 3, 60, 60, 32, [c], 1.4, 2.2)}</g>
      ))}
      {leaf(54, 52, -30, 1.1)}
      {leaf(62, 56, 40, 1, GREEN_LT)}
    </>
  );
}

function cloche() {
  return (
    <>
      <Plate r={54} />
      <Shadow r={40} />
      <Disc r={40} fill="#D8DDE2" />
      <path d="M38 44a28 28 0 0 1 20 -12" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".8" />
      <Disc r={7} fill="#B8C0C8" />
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
  [/rasmalai|rasgulla|rosogolla/, () => rasmalai()],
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
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  // Drawing is synchronous: set this Motif's gradient prefix and a seed from the dish, then draw.
  P = `nw${id}`;
  rnd = mulberry(hash(`${family}|${name ?? ""}`));
  return (
    <svg className="tile__art" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <Defs />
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
