#!/usr/bin/env node
// One-off: convert José's seed files into the contract shape
// (SeedRestaurantsFile / SeedCustomersFile in ../src/types.ts).
//
//   node services/orders/scripts/convert-seed.mjs
//
// Rewrites seed/restaurants.json and seed/customers.json in place. José's originals
// are in git (commit c3b0b7d). Safe to re-run: files already at `version: 1` are skipped.
//
// What it does, and nothing more:
// - ids: r_foo_bar -> rst_foo-bar, d_xx_foo -> dsh_xx-foo (history references remapped).
// - prices and fees stay whole rupees (the loader multiplies by 100).
// - every dish, description, price, allergen, tag and availability flag is kept as is.
// - diet: veg:true -> "veg". veg:false -> "egg" when the only animal product is egg
//   (egg allergen, no fish/shellfish, no meat word in name/description), else "non_veg".
//   The list of "egg" dishes is printed so a human can check it.
// - jain: kept as `jain` and also added as a "jain" tag so text search finds it.
// - category -> course (lowercase). cuisines lowercased. photo path kept as photo.url,
//   placeholder stays true until real photos exist.
// - Fields the contract needs that José did not write are derived, not invented:
//   location = the area's approximate centre (+ a few metres so places do not overlap),
//   openHours = open all day ("00:00"-"00:00"), blurb = "<Cuisines> in <Area>.".
// - Dropped (not in the contract): restaurant rating and José's distanceKm (distance is
//   computed from real coordinates now).
// - Customers: c_demo1 -> cus_demo (the UI default), c_demo2 -> cus_demo2.
//   Fake phone and a fake "Demo address" in the customer's area. allergies -> allergens,
//   budgetPerPerson (rupees) -> usualBudgetPerPersonPaise. Orders kept in full, newest first,
//   placed at 19:30 IST on José's date.
import { readFileSync, writeFileSync } from "node:fs";

const RESTAURANTS = new URL("../seed/restaurants.json", import.meta.url);
const CUSTOMERS = new URL("../seed/customers.json", import.meta.url);

// Approximate neighbourhood centres, Bengaluru (public map data, rounded).
const AREA_CENTRE = {
  Jayanagar: { lat: 12.9308, lng: 77.5838 },
  Koramangala: { lat: 12.9352, lng: 77.6245 },
  Indiranagar: { lat: 12.9719, lng: 77.6412 },
  "HSR Layout": { lat: 12.9116, lng: 77.6474 },
  Whitefield: { lat: 12.9698, lng: 77.75 },
  Basavanagudi: { lat: 12.9422, lng: 77.5755 },
  Malleshwaram: { lat: 13.0035, lng: 77.571 },
  "JP Nagar": { lat: 12.9077, lng: 77.5851 },
  Hebbal: { lat: 13.0358, lng: 77.597 },
  Bellandur: { lat: 12.926, lng: 77.6762 },
};

const COURSES = new Set(["starter", "main", "bread", "rice", "side", "dessert", "drink", "combo"]);
const MEAT = /\b(chicken|mutton|lamb|ham|bacon|pork|beef|prawns?|fish|crab|squid|keema|meat|sausage|salami|pepperoni)\b/i;

const kebab = (s) => s.replace(/_/g, "-").toLowerCase();
const restaurantId = (id) => {
  if (!id.startsWith("r_")) throw new Error(`unexpected restaurant id ${id}`);
  return "rst_" + kebab(id.slice(2));
};
const dishId = (id) => {
  if (!id.startsWith("d_")) throw new Error(`unexpected dish id ${id}`);
  return "dsh_" + kebab(id.slice(2));
};
const centre = (area) => {
  const c = AREA_CENTRE[area];
  if (!c) throw new Error(`no centre for area "${area}": add it to AREA_CENTRE`);
  return c;
};
const titleList = (xs) => xs.join(", ");

function diet(d) {
  if (d.veg) return "veg";
  const text = `${d.name} ${d.description}`;
  const seafood = d.allergens.includes("fish") || d.allergens.includes("shellfish");
  if (d.allergens.includes("egg") && !seafood && !MEAT.test(text)) return "egg";
  return "non_veg";
}

function convertRestaurants(src) {
  if (src.version === 1) {
    console.log("restaurants.json already converted, skipping");
    return null;
  }
  const eggDishes = [];
  const perArea = {};
  const restaurants = src.restaurants.map((r) => {
    const n = (perArea[r.area] = (perArea[r.area] ?? 0) + 1) - 1;
    const c = centre(r.area);
    // Spread places in the same area by ~300 m so they do not sit on one pin.
    const location = {
      lat: Number((c.lat + 0.0027 * n).toFixed(5)),
      lng: Number((c.lng - 0.0027 * n).toFixed(5)),
    };
    const dishes = r.dishes.map((d) => {
      const course = d.category.toLowerCase();
      if (!COURSES.has(course)) throw new Error(`${d.id}: unknown category ${d.category}`);
      const dt = diet(d);
      if (dt === "egg") eggDishes.push(`${d.id} (${d.name})`);
      const tags = [...d.tags];
      if (d.jain && !tags.includes("jain")) tags.push("jain");
      const out = {
        id: dishId(d.id),
        name: d.name,
        description: d.description,
        priceRupees: d.price,
        diet: dt,
        jain: Boolean(d.jain),
        spiceLevel: d.spice,
        allergens: [...d.allergens],
        serves: d.serves,
        course,
        tags,
        photo: { placeholder: true, alt: d.name, ...(d.photo ? { url: d.photo } : {}) },
        available: d.available,
      };
      return out;
    });
    return {
      id: restaurantId(r.id),
      name: r.name,
      area: r.area,
      location,
      cuisines: r.cuisines.map((x) => x.toLowerCase()),
      prepTimeMinutes: r.prepMinutes,
      packagingFeeRupees: r.packagingFee,
      openHours: { open: "00:00", close: "00:00" },
      blurb: `${titleList(r.cuisines)} in ${r.area}.`.slice(0, 120),
      dishes,
    };
  });
  console.log(`diet "egg" (was veg:false, egg is the only animal product): ${eggDishes.length}`);
  for (const e of eggDishes) console.log("  " + e);
  return { version: 1, city: "Bengaluru", restaurants };
}

function convertCustomers(src) {
  if (src.version === 1) {
    console.log("customers.json already converted, skipping");
    return null;
  }
  const ids = { c_demo1: "cus_demo", c_demo2: "cus_demo2" };
  const customers = src.customers.map((c, i) => {
    const id = ids[c.id] ?? "cus_" + kebab(c.id.replace(/^c_/, ""));
    const tp = c.tasteProfile;
    const pastOrders = c.orders
      .map((o) => ({
        restaurantId: restaurantId(o.restaurantId),
        lines: o.items.map((it) => ({ dishId: dishId(it.dishId), qty: it.qty })),
        // 19:30 IST on José's date.
        placedAt: new Date(`${o.date}T19:30:00+05:30`).toISOString(),
      }))
      .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
    return {
      id,
      name: c.name,
      phone: `+91 90000 0000${i + 1}`,
      address: {
        label: "Home",
        line: `Demo address ${i + 1}, ${c.area}`,
        area: c.area,
        location: centre(c.area),
      },
      tasteProfile: {
        diet: tp.diet,
        allergens: [...(tp.allergies ?? [])],
        spiceLevel: tp.spiceLevel,
        likes: [],
        dislikes: [],
        ...(tp.budgetPerPerson ? { usualBudgetPerPersonPaise: tp.budgetPerPerson * 100 } : {}),
      },
      pastOrders,
    };
  });
  return { version: 1, customers };
}

const r = convertRestaurants(JSON.parse(readFileSync(RESTAURANTS, "utf8")));
if (r) {
  writeFileSync(RESTAURANTS, JSON.stringify(r, null, 2) + "\n");
  const n = r.restaurants.reduce((s, x) => s + x.dishes.length, 0);
  console.log(`wrote restaurants.json: ${r.restaurants.length} restaurants, ${n} dishes`);
}
const c = convertCustomers(JSON.parse(readFileSync(CUSTOMERS, "utf8")));
if (c) {
  writeFileSync(CUSTOMERS, JSON.stringify(c, null, 2) + "\n");
  const n = c.customers.reduce((s, x) => s + x.pastOrders.length, 0);
  console.log(`wrote customers.json: ${c.customers.length} customers, ${n} past orders`);
}
