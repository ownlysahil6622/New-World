// npm run build:pages -> apps/web/out: the browser-only static site for GitHub Pages.
// 1. next build with STATIC_EXPORT=1 (rules-mode agent and order service run in the page,
//    state in localStorage; no API routes, no keys).
// 2. Adds what an installable web app needs: manifest, icons (drawn here, no downloads),
//    an offline-shell service worker, and .nojekyll so Pages serves the _next folder.
// 0. Round 22: the menu (12k dishes) is NOT bundled into the JS. It is validated here, written as
//    (round 27: the page trusts it after that and skips its own full validation, see backend.ts)
//    seed/menu.<hash>.json with default fields left out (services/orders/src/slim.ts), and fetched
//    by the page (apps/web/lib/browser/menu.ts). The service worker caches it after first use.
// 0b. Round 26 (decision 0021): the on-phone reader (ai/model/weights: int8 ONNX + vocab + manifest, plus
//    onnxruntime-web's own ort.wasm.min.mjs and .wasm) goes to model/<hash>/, one folder named by the hash of
//    everything in it, so every URL is versioned. NEXT_PUBLIC_ASK_MODEL names its manifest, the way the menu is
//    named. Never in the install precache; the service worker caches it first use, cache-first.
// 0c. Round 27 (first reply speed): TWO menu files. seed/menu.<hash>.json is the base menu (restaurants.json,
//    12k dishes, exactly as before): the page builds its service from it and replies at once. seed/menu-gen.<hash>.ndjson
//    holds the 100k generated dishes, one kitchen per line (so the page can parse it a line at a time in idle
//    slices); the page indexes it after first paint and adds it to the service between turns (extendMenu).
//    Node, the API routes and the evals still load the whole menu up front (readFullMenu).
// Env: PAGES_BASE_PATH (default /New-World) for a different repo name or a custom domain ("").
// Runs with --experimental-strip-types (package.json) so it can use the service's own validator.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "apps/web");
const out = join(web, "out");
const base = process.env.PAGES_BASE_PATH ?? "/New-World";

// Round 11 (docs/design/round11-light-spec.md): one light theme. Canvas and accent from tokens-2030.css.
const BRAND = "#C2366F"; // --nw-accent (pink); white on it 5.18:1
const PAPER = "#FAF8F6"; // --nw-bg (porcelain canvas)
const ON_BRAND = "#FFFFFF"; // --nw-on-brand

// ---------- 0. The menu as a fetched, slim JSON file ----------
const seedDir = join(root, "services/orders/seed");
// Round 27: the whole menu: restaurants.json plus the generated dishes (services/orders/src/menu-gen/).
const { readBaseMenu } = await import("../services/orders/src/menu-gen/load.ts");
const { generateDishes } = await import("../services/orders/src/menu-gen/generate.ts");
const { composeMenu } = await import("../services/orders/src/menu-gen/compose.ts");
const baseSeed = readBaseMenu();
const generated = generateDishes(baseSeed);
const restaurantsSeed = composeMenu(baseSeed, generated);
const customersSeed = JSON.parse(readFileSync(join(seedDir, "customers.json"), "utf8"));
const { validateSeed } = await import("../services/orders/src/seed.ts");
const { slimSeed, expandSeed } = await import("../services/orders/src/slim.ts");
// Both the base alone (what the page runs on first) and the whole menu (what it runs on once the rest is in).
for (const [what, rf] of [["base menu", baseSeed], ["whole menu", restaurantsSeed]]) {
  const seedProblems = validateSeed(rf, customersSeed);
  if (seedProblems.length) throw new Error(`The ${what} does not validate (${seedProblems.length}):\n${seedProblems.slice(0, 20).join("\n")}`);
}
const menuJson = JSON.stringify(slimSeed(baseSeed));
if (!isDeepStrictEqual(expandSeed(JSON.parse(menuJson)), baseSeed)) throw new Error("slimSeed/expandSeed do not round-trip the seed");
const menuFile = `seed/menu.${createHash("sha256").update(menuJson).digest("hex").slice(0, 12)}.json`;
// The generated dishes: a header line, then one line per kitchen {id, dishes} in base kitchen order.
const genKitchens = baseSeed.restaurants.filter((r) => generated[r.id]?.length).map((r) => ({ id: r.id, dishes: generated[r.id] }));
const genSlim = slimSeed({ version: 1, restaurants: genKitchens }).restaurants;
const genCount = genKitchens.reduce((n, k) => n + k.dishes.length, 0);
const genText = [JSON.stringify({ version: 1, kind: "generated", kitchens: genSlim.length, dishes: genCount }), ...genSlim.map((k) => JSON.stringify(k))].join("\n") + "\n";
{
  // Round trip: base + the parsed lines, composed the way the page does it, is exactly the whole menu.
  const [head, ...lines] = genText.trimEnd().split("\n");
  if (JSON.parse(head).dishes !== genCount) throw new Error("generated menu header count is wrong");
  const back = Object.fromEntries(lines.map((l) => JSON.parse(l)).map((k) => [k.id, expandSeed({ restaurants: [k] }).restaurants[0].dishes]));
  if (!isDeepStrictEqual(composeMenu(expandSeed(JSON.parse(menuJson)), back), restaurantsSeed)) throw new Error("base + generated file does not compose back to the whole menu");
}
const genFile = `seed/menu-gen.${createHash("sha256").update(genText).digest("hex").slice(0, 12)}.ndjson`;

// ---------- 0b. The on-phone reader ----------
const weightsDir = join(root, "ai/model/weights");
const ortDir = join(root, "node_modules/onnxruntime-web/dist");
const readerManifest = JSON.parse(readFileSync(join(weightsDir, "manifest.json"), "utf8"));
const modelParts = [
  ["manifest.json", join(weightsDir, "manifest.json")],
  [readerManifest.model, join(weightsDir, readerManifest.model)],
  [readerManifest.vocab, join(weightsDir, readerManifest.vocab)],
  ["ort.wasm.min.mjs", join(ortDir, "ort.wasm.min.mjs")],
  ["ort-wasm-simd-threaded.mjs", join(ortDir, "ort-wasm-simd-threaded.mjs")],
  ["ort-wasm-simd-threaded.wasm", join(ortDir, "ort-wasm-simd-threaded.wasm")],
];
const modelHash = createHash("sha256");
for (const [name, p] of modelParts) modelHash.update(name).update(readFileSync(p));
const modelDir = `model/${modelHash.digest("hex").slice(0, 12)}`;
const modelBytes = modelParts.reduce((n, [, p]) => n + statSync(p).size, 0);
// Decision 0021's ship bar: the whole reader download is 30 MB or less.
if (modelBytes > 30e6) throw new Error(`The on-phone reader is ${(modelBytes / 1e6).toFixed(1)} MB; the bar is 30 MB.`);

// Round 34: the build id shown under the version label (apps/web/app/version.ts): git short sha of HEAD.
let buildId = process.env.NEXT_PUBLIC_BUILD_ID || "dev";
if (!process.env.NEXT_PUBLIC_BUILD_ID) {
  try { buildId = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim() || "dev"; } catch { buildId = "dev"; }
}

// ---------- 1. Static export (build folder is the output, so a running dev server's .next is untouched) ----------
rmSync(out, { recursive: true, force: true });
execFileSync(join(root, "node_modules/.bin/next"), ["build"], {
  cwd: web,
  stdio: "inherit",
  env: { ...process.env, STATIC_EXPORT: "1", PAGES_BASE_PATH: base, NEXT_DIST_DIR: "out", NEXT_PUBLIC_SEED_FILE: menuFile, NEXT_PUBLIC_SEED_GEN_FILE: genFile, NEXT_PUBLIC_ASK_MODEL: `${base}/${modelDir}/manifest.json`, NEXT_PUBLIC_BUILD_ID: buildId },
});
if (!existsSync(join(out, "index.html"))) throw new Error("next build did not produce apps/web/out/index.html");
mkdirSync(join(out, "seed"), { recursive: true });
writeFileSync(join(out, menuFile), menuJson);
writeFileSync(join(out, genFile), genText);
mkdirSync(join(out, modelDir), { recursive: true });
for (const [name, p] of modelParts) writeFileSync(join(out, modelDir, name), readFileSync(p));

// ---------- 2a. Icons: "NW" monogram on brand pink, plain PNG encoder ----------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Distance from p to segment ab. */
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Strokes in a unit square, scaled about the centre by `scale` (maskable icons keep a safe zone). */
function strokes(scale) {
  const top = 0.37, bot = 0.63;
  const paths = [
    // N
    [[0.235, bot], [0.235, top], [0.415, bot], [0.415, top]],
    // W
    [[0.475, top], [0.545, bot], [0.62, 0.43], [0.695, bot], [0.765, top]],
  ];
  const segs = [];
  for (const path of paths)
    for (let i = 0; i < path.length - 1; i++) {
      const [a, b] = [path[i], path[i + 1]];
      const s = (v) => 0.5 + (v - 0.5) * scale;
      segs.push([s(a[0]), s(a[1]), s(b[0]), s(b[1])]);
    }
  return { segs, width: 0.026 * scale };
}

function drawIcon(size, scale) {
  const bg = hex(BRAND), fg = hex(ON_BRAND);
  const { segs, width } = strokes(scale);
  const px = Buffer.alloc(size * size * 4);
  const N = 4; // 4x4 supersampling
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < N; sy++)
        for (let sx = 0; sx < N; sx++) {
          const u = (x + (sx + 0.5) / N) / size, v = (y + (sy + 0.5) / N) / size;
          if (segs.some(([ax, ay, bx, by]) => segDist(u, v, ax, ay, bx, by) <= width)) hit++;
        }
      const a = hit / (N * N), o = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) px[o + c] = Math.round(bg[c] * (1 - a) + fg[c] * a);
      px[o + 3] = 255;
    }
  return png(size, size, px);
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync(join(out, "icons"), { recursive: true });
const icons = [
  ["icon-192.png", 192, 1],
  ["icon-512.png", 512, 1],
  ["maskable-512.png", 512, 0.8], // letters inside the 80% safe zone
  ["apple-touch-icon.png", 180, 0.92],
  ["favicon-32.png", 32, 1.25],
];
for (const [name, size, scale] of icons) writeFileSync(join(out, "icons", name), drawIcon(size, scale));
// Browsers ask for /favicon.ico at the site root; Pages serves the repo under /New-World/, so
// the <link rel=icon> tags in the page are what count. Nothing else to do here.

// ---------- 2b. Manifest ----------
const manifest = {
  name: "New World Foods (placeholder)",
  short_name: "New World",
  description: "Tell us what you feel like. Two honest options, every rupee shown. Prototype: test payments only.",
  id: `${base}/`,
  start_url: `${base}/`,
  scope: `${base}/`,
  display: "standalone",
  orientation: "portrait",
  background_color: PAPER,
  theme_color: PAPER, // matches the page and the meta theme-color in layout.tsx
  lang: "en-IN",
  icons: [
    { src: `${base}/icons/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
    { src: `${base}/icons/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
    { src: `${base}/icons/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};
writeFileSync(join(out, "manifest.webmanifest"), JSON.stringify(manifest, null, 2));

// ---------- 2c. Service worker: precache the shell, network-first pages, cache-first assets ----------
function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const files = walk(out)
  .map((p) => relative(out, p).split("\\").join("/"))
  .filter((f) => !f.endsWith(".txt") && !f.endsWith(".map") && f !== "sw.js" && !f.startsWith("."));
// The menu is left out of the install precache (it would double the first visit's download while the
// page is still loading); it is cached the first time it passes through, and once more after activate.
// Round 26: the reader (about 29 MB) is never precached: it is fetched only when chat opens.
const urls = files.filter((f) => f !== menuFile && f !== genFile && !f.startsWith("model/")).map((f) => `${base}/${f}`.replace(/index\.html$/, ""));
// Round 37 (decision 0033 #10): the release id is a hash of every file's name AND bytes (the menu and the reader are
// already named by their own hashes), so any change to the site is a new release, committed or not. It names the
// service worker's cache, is written into every page (<meta name="nw-release">), and is served as version.json,
// which the page fetches with cache: "no-store" on open to see whether it is the latest build (app/pwa.tsx).
const releaseHash = createHash("sha256").update(files.join("\n"));
for (const f of files) if (f !== menuFile && f !== genFile && !f.startsWith("model/")) releaseHash.update(f).update(readFileSync(join(out, f)));
const version = releaseHash.digest("hex").slice(0, 12);
for (const f of files.filter((x) => x.endsWith(".html"))) {
  const html = readFileSync(join(out, f), "utf8");
  if (!html.includes("<head>")) throw new Error(`${f}: no <head> to carry the release id`);
  writeFileSync(join(out, f), html.replace("<head>", `<head><meta name="nw-release" content="${version}"/>`));
}
const appVersion = /APP_VERSION = "([^"]+)"/.exec(readFileSync(join(web, "app/version.ts"), "utf8"))?.[1] ?? "?";
writeFileSync(join(out, "version.json"), JSON.stringify({ release: version, build: buildId, app: appVersion }));

// Secret scan: nothing that looks like a key ships in the static site.
const SECRET = /sk-ant-[a-z0-9_-]{8,}|ANTHROPIC_API_KEY\s*[=:]\s*["']?[a-z0-9_-]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}/i;
for (const f of files) {
  if (!/\.(js|json|html|css|txt|webmanifest)$/.test(f)) continue;
  const hit = readFileSync(join(out, f), "utf8").match(SECRET);
  if (hit) throw new Error(`Secret-looking text in ${f}: ${hit[0].slice(0, 12)}...`);
}

const sw = `// Generated by scripts/build-pages.mjs. Offline shell for the static New World prototype.
const CACHE = "nw-${version}";
const SHELL = ${JSON.stringify(urls)};
const START = ${JSON.stringify(`${base}/`)};
const MENU = ${JSON.stringify(`${base}/${menuFile}`)};
// Round 27: the 100k generated dishes, fetched by the page after first paint. Cached like the menu.
const MENU_GEN = ${JSON.stringify(`${base}/${genFile}`)};
const MODEL = ${JSON.stringify(`${base}/model/`)};
const MODEL_NOW = ${JSON.stringify(`${base}/${modelDir}/`)};
// The reader keeps its own cache across app versions (its URLs are hashed); only other model folders are pruned.
const MODEL_CACHE = "nwm-1";
// Round 37: always from the network, never cached here (the page asks it with cache: "no-store").
const VERSION_URL = ${JSON.stringify(`${base}/version.json`)};

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("nw-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      // The menu: usually already in the HTTP cache from the page's own fetch, so no second download.
      .then(() => caches.open(CACHE).then((c) => Promise.all([MENU, MENU_GEN].map((u) => c.match(u).then((hit) => hit || c.add(u))))))
      .then(() => caches.open(MODEL_CACHE).then((c) => c.keys().then((ks) => Promise.all(ks.filter((k) => !new URL(k.url).pathname.startsWith(MODEL_NOW)).map((k) => c.delete(k))))))
      .catch(() => {}),
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname === VERSION_URL) return;
  if (req.mode === "navigate") {
    // Fresh page when online, the cached shell when not. Round 37: revalidated with the server ("no-cache"), so the
    // HTTP cache (GitHub Pages keeps pages up to 10 minutes) never hands back an older build's page.
    e.respondWith(
      fetch(req.url, { cache: "no-cache", credentials: "same-origin" })
        .then((res) => (res.redirected || !res.ok ? fetch(req) : res))
        .catch(() => fetch(req))
        .catch(() => caches.match(START)),
    );
    return;
  }
  // Round 26: the on-phone reader, cache-first under its hashed folder (a new model is a new URL).
  const isModel = new URL(req.url).pathname.startsWith(MODEL);
  const path = new URL(req.url).pathname;
  if (path === MENU || path === MENU_GEN || isModel) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(isModel ? MODEL_CACHE : CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
`;
writeFileSync(join(out, "sw.js"), sw);
writeFileSync(join(out, ".nojekyll"), "");

console.log(`build id: ${buildId}`);
console.log(`reader: ${modelDir} ${(modelBytes / 1e6).toFixed(1)} MB (not precached)`);
console.log(`\nbuild:pages done -> ${relative(root, out)} (base path "${base}", ${files.length} files, cache nw-${version}, menu ${menuFile} ${(menuJson.length / 1e6).toFixed(2)} MB, generated ${genFile} ${(genText.length / 1e6).toFixed(2)} MB, ${genCount} dishes)`);
