#!/usr/bin/env node
// Koramangala only (Sahil, round 15): the prototype serves one neighbourhood.
// Every restaurant and every demo customer moves to Koramangala. Ids, names, dishes,
// prices and allergens are untouched; only area, location and any blurb that names
// another neighbourhood change.
//
//   node services/orders/scripts/koramangala-only.mjs           # rewrite the seeds in place
//   node services/orders/scripts/koramangala-only.mjs --check   # exit 1 if the seeds are not Koramangala-only
//
// Then run trust-data.mjs (and its --check): reviews are generated from the seed.
//
// Deterministic and idempotent: a restaurant already in Koramangala, inside the box and not
// stacked on an earlier one keeps its spot. A restaurant that has to move gets a spot drawn
// from a PRNG seeded by its own id, at least MIN_GAP_KM from every other restaurant.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { rng } from "./trust-data.mjs";

const AREA = "Koramangala";
/** Koramangala, roughly: 1st to 8th Block. 4-decimal coordinates. */
export const BOX = { latMin: 12.925, latMax: 12.94, lngMin: 77.612, lngMax: 77.635 };
const MIN_GAP_KM = 0.06;
/** The neighbourhoods we used to serve. Nothing customer-facing may name them after this runs. */
export const OLD_AREAS = [
  "Jayanagar", "Indiranagar", "HSR Layout", "Whitefield", "Basavanagudi", "Malleshwaram",
  "JP Nagar", "Hebbal", "Bellandur",
];
/** Demo customers: fixed homes, spread across Koramangala (about 1 km apart). */
const CUSTOMER_HOMES = {
  cus_demo: { lat: 12.93, lng: 77.617 },
  cus_demo2: { lat: 12.9352, lng: 77.6245 },
  cus_demo3: { lat: 12.9285, lng: 77.6318 },
};

const RESTAURANTS = new URL("../seed/restaurants.json", import.meta.url);
const CUSTOMERS = new URL("../seed/customers.json", import.meta.url);

const round4 = (x) => Math.round(x * 1e4) / 1e4;
/** Unrounded straight-line distance in km (pricing.ts rounds; here we only need spacing). */
function km(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
export const inBox = (p) => p.lat >= BOX.latMin && p.lat <= BOX.latMax && p.lng >= BOX.lngMin && p.lng <= BOX.lngMax;
const key = (p) => `${p.lat},${p.lng}`;

function newSpot(id, taken) {
  const r = rng(`${id}:koramangala`);
  for (let i = 0; i < 5000; i++) {
    const p = {
      lat: round4(BOX.latMin + r() * (BOX.latMax - BOX.latMin)),
      lng: round4(BOX.lngMin + r() * (BOX.lngMax - BOX.lngMin)),
    };
    if (inBox(p) && taken.every((q) => km(p, q) >= MIN_GAP_KM)) return p;
  }
  throw new Error(`${id}: no free spot in Koramangala ${MIN_GAP_KM} km from every other kitchen`);
}

function rewriteBlurb(blurb) {
  let out = blurb;
  for (const a of OLD_AREAS) out = out.split(a).join(AREA);
  return out;
}

export function koramangalaRestaurants(file) {
  // Who stays: already Koramangala, inside the box, not stacked on an earlier stayer.
  const seen = new Set();
  const stays = new Set();
  for (const r of file.restaurants) {
    if (r.area === AREA && inBox(r.location) && !seen.has(key(r.location))) stays.add(r.id);
    if (r.area === AREA) seen.add(key(r.location));
  }
  const taken = file.restaurants.filter((r) => stays.has(r.id)).map((r) => r.location);
  return {
    ...file,
    restaurants: file.restaurants.map((r) => {
      if (stays.has(r.id)) return r;
      const location = newSpot(r.id, taken);
      taken.push(location);
      return { ...r, area: AREA, location, blurb: rewriteBlurb(r.blurb) };
    }),
  };
}

export function koramangalaCustomers(file) {
  return {
    ...file,
    customers: file.customers.map((c, i) => {
      const location = CUSTOMER_HOMES[c.id];
      if (!location) throw new Error(`${c.id}: no Koramangala home set in koramangala-only.mjs`);
      return { ...c, address: { ...c.address, line: `Demo address ${i + 1}, ${AREA}`, area: AREA, location } };
    }),
  };
}

const serialise = (file) => JSON.stringify(file, null, 2) + "\n";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const jobs = [
    [RESTAURANTS, koramangalaRestaurants],
    [CUSTOMERS, koramangalaCustomers],
  ];
  let stale = false;
  for (const [file, fn] of jobs) {
    const before = readFileSync(file, "utf8");
    const after = serialise(fn(JSON.parse(before)));
    const name = file.pathname.split("/").pop();
    if (process.argv.includes("--check")) {
      if (before !== after) {
        console.error(`seed/${name} is not Koramangala-only: run node services/orders/scripts/koramangala-only.mjs`);
        stale = true;
      }
    } else {
      writeFileSync(file, after);
      console.log(before === after ? `seed/${name}: no change.` : `seed/${name}: moved to ${AREA}.`);
    }
  }
  if (stale) process.exit(1);
  if (process.argv.includes("--check")) console.log("Seeds are Koramangala-only.");
}
