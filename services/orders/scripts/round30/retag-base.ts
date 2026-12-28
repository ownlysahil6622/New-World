// Round 30 (Werner): writes madeFrom, the breakfast / high_fibre tags and the wheat-means-gluten fix into
// restaurants.json (the hand-checked base menu). The generated dishes get the same rules at load
// (src/menu-gen/generate.ts). Idempotent: a second run changes nothing.
//   node --experimental-strip-types --no-warnings services/orders/scripts/round30/retag-base.ts           # report only
//   node --experimental-strip-types --no-warnings services/orders/scripts/round30/retag-base.ts --write   # rewrite restaurants.json
import { writeFileSync } from "node:fs";
import { BASE_MENU_URL, readBaseMenu } from "../../src/menu-gen/load.ts";
import { retagDish, retagOf } from "../../src/menu-gen/made-from.ts";

const base = readBaseMenu();
let dishes = 0, changed = 0, gluten = 0, breakfast = 0, fibre = 0;
for (const r of base.restaurants) {
  r.dishes = r.dishes.map((d) => {
    dishes++;
    const t = retagOf(d);
    if (t.addGluten) gluten++;
    if (t.addTags.includes("breakfast")) breakfast++;
    if (t.addTags.includes("high_fibre")) fibre++;
    const out = retagDish(d);
    if (JSON.stringify(out) !== JSON.stringify(d)) changed++;
    return out;
  });
}
console.log(`base menu: ${dishes} dishes, ${changed} change; gluten added to ${gluten}; breakfast tag added to ${breakfast}; high_fibre added to ${fibre}`);
if (process.argv.includes("--write")) {
  writeFileSync(BASE_MENU_URL, JSON.stringify(base, null, 2) + "\n");
  console.log("restaurants.json written");
}
