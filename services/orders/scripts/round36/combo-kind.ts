// Round 36 (Werner, decision 0032): kind "thali" only for real thalis; every other meal combo becomes kind "combo".
// Rewrites restaurants.json (the hand-checked base menu); the generated dishes get the same rule at load
// (src/menu-gen/reprice.ts classifyKind). Only `kind` changes: no price, rating, name or other field.
// Idempotent: a second run changes nothing.
//   node --experimental-strip-types --no-warnings services/orders/scripts/round36/combo-kind.ts           # report only
//   node --experimental-strip-types --no-warnings services/orders/scripts/round36/combo-kind.ts --write   # rewrite restaurants.json
import { writeFileSync } from "node:fs";
import { BASE_MENU_URL, readBaseMenu } from "../../src/menu-gen/load.ts";
import { thaliOrCombo } from "../../src/menu-gen/reprice.ts";

const base = readBaseMenu();
let thali = 0, combo = 0;
for (const r of base.restaurants) {
  for (const d of r.dishes) {
    if (d.kind !== "thali") continue;
    d.kind = thaliOrCombo(d);
    if (d.kind === "thali") thali++;
    else combo++;
  }
}
console.log(`base menu: ${thali} stay thali, ${combo} become combo`);
if (process.argv.includes("--write")) {
  writeFileSync(BASE_MENU_URL, JSON.stringify(base, null, 2) + "\n");
  console.log("restaurants.json written");
}
