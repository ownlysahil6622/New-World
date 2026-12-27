// Round 27 (Werner): checks or rewrites services/orders/src/menu-gen/manifest.json.
//   node --experimental-strip-types --no-warnings services/orders/scripts/menu-gen/manifest.ts           # check (exit 1 on drift)
//   node --experimental-strip-types --no-warnings services/orders/scripts/menu-gen/manifest.ts --write   # after a deliberate generator change
// The manifest pins what the generator emits (count, per-kitchen counts, checksum). The test
// services/orders/test/menu-gen.test.ts fails when the output drifts from it.
import { writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { MANIFEST_URL, manifestFor, readBaseMenu, readManifest } from "../../src/menu-gen/load.ts";

const t = performance.now();
const now = manifestFor(readBaseMenu());
const ms = Math.round(performance.now() - t);
if (process.argv.includes("--write")) {
  writeFileSync(MANIFEST_URL, JSON.stringify(now, null, 2) + "\n");
  console.log(`manifest.json written: ${now.count} generated dishes in ${Object.keys(now.perRestaurant).length} kitchens (${ms} ms)`);
} else if (isDeepStrictEqual(now, readManifest())) {
  console.log(`manifest.json matches: ${now.count} generated dishes (${ms} ms)`);
} else {
  console.error(`manifest.json is out of date: generator now emits ${now.count} dishes, checksum ${now.checksum.slice(0, 12)}. Run with --write if the change is deliberate.`);
  process.exit(1);
}
