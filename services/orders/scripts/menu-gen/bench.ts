// Round 27 (Werner): the menu scale harness. Builds a big menu from the real one and measures what a
// customer would feel: download size, parse, service build (validate + index), heap, search latency
// and per-turn agent latency (rules mode, real service and the eval fake).
//
//   node --expose-gc --experimental-strip-types --no-warnings services/orders/scripts/menu-gen/bench.ts
//   (default) the real menu: restaurants.json + the 100,000 generated dishes (generate.ts)
//   ... --extra N           instead: N synthetic copies (see below; 0 = restaurants.json alone)
//   ... --turns 200         agent turns per service (journeys.jsonl then round22.jsonl, dev sets only)
//   ... --no-fake / --no-agent / --json out.json
//
// The extra dishes are synthetic: copies of each kitchen's own dishes with a prefix word ("Smoky Masala
// Dosa"), appended per kitchen through composeMenu, the same path the real generator will use. Real
// generated text will be more varied (more distinct words), so treat index sizes here as a floor.
// Numbers are for this machine (Node); a mid-range phone is roughly 4-5x slower.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { composeMenu } from "../../src/menu-gen/compose.ts";
import { generateDishes } from "../../src/menu-gen/generate.ts";
import { copyDishes } from "./synthetic.ts";
import { readBaseMenu } from "../../src/menu-gen/load.ts";
import { createOrdersServiceFrom, expandSeed, seedCustomers, slimSeed } from "../../src/core.ts";
import { createAgent } from "../../../../ai/agent/src/index.ts";
import { createFakeOrdersService } from "../../../../ai/agent/evals/fake-orders.ts";

const args = process.argv.slice(2);
const flag = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const EXTRA = flag("extra") === undefined ? undefined : Number(flag("extra"));
const TURNS = Number(flag("turns") ?? 200);
const NOW_MS = Date.parse("2026-12-23T19:30:00+05:30");
const gc = (globalThis as { gc?: () => void }).gc;
if (!gc) console.warn("run with --expose-gc for heap numbers");
const heap = () => (gc?.(), gc?.(), process.memoryUsage().heapUsed);
const mb = (b: number) => +(b / 1e6).toFixed(1);
const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))]!.toFixed(2) : 0;
};

const report: Record<string, unknown> = {};
const base = readBaseMenu();
const menu = EXTRA === undefined ? composeMenu(base, generateDishes(base)) : composeMenu(base, copyDishes(base, EXTRA));
const dishCount = menu.restaurants.reduce((a, r) => a + r.dishes.length, 0);
const slim = JSON.stringify(slimSeed(menu));
report.menu = { kitchens: menu.restaurants.length, dishes: dishCount, slimMB: mb(slim.length), gzipMB: mb(gzipSync(slim).length) };

// Parse as the page does (JSON.parse + expandSeed).
let h0 = heap();
let t = performance.now();
const parsed = expandSeed(JSON.parse(slim));
report.parse = { ms: +(performance.now() - t).toFixed(0), heapMB: mb(heap() - h0) };

// Service build, full validation (Node, tests, the server).
h0 = heap();
t = performance.now();
const svc = createOrdersServiceFrom({ restaurants: parsed, customers: seedCustomers, now: () => NOW_MS });
const buildMs = performance.now() - t;
report.buildValidated = { ms: +buildMs.toFixed(0), heapMB: mb(heap() - h0) };

// Service build as the page does it: the build already validated this exact file (hash-named).
const parsed2 = expandSeed(JSON.parse(slim));
h0 = heap();
t = performance.now();
const svc2 = createOrdersServiceFrom({ restaurants: parsed2, customers: seedCustomers, now: () => NOW_MS, trustedSeed: true } as Parameters<typeof createOrdersServiceFrom>[0]);
report.buildTrusted = { ms: +(performance.now() - t).toFixed(0), heapMB: mb(heap() - h0) };
void svc2;

// Search latency.
const queries: Array<Record<string, unknown>> = [
  { text: "paneer" }, { text: "spicy chicken biryani" }, { kind: "pizza" }, { text: "something sweet", maxPricePaise: 20000 },
  { text: "dosa", diet: "veg" }, { text: "masala" }, { courses: ["dessert"] }, { text: "butter chicken", maxPerRestaurant: 1 },
  { kinds: ["cake", "pastry"], limit: 50 }, { text: "momos", maxSpice: 2 }, { tags: ["comfort"] }, {},
];
const customers = ["cus_demo", "cus_demo2", "cus_demo3"];
const times: number[] = [];
const countTimes: number[] = [];
for (let i = 0; i < 10; i++)
  for (const cid of customers)
    for (const qq of queries) {
      t = performance.now();
      svc.searchMenu({ customerId: cid, ...qq } as never);
      times.push(performance.now() - t);
      t = performance.now();
      svc.countMenu(cid, qq as never);
      countTimes.push(performance.now() - t);
    }
const lookTimes: number[] = [];
for (let i = 0; i < 10; i++)
  for (const name of ["masala dosa", "chiken biryani", "paneer tikka", "margherita pizza", "gulab jamun"]) {
    t = performance.now();
    svc.lookupDish({ customerId: "cus_demo2", name });
    lookTimes.push(performance.now() - t);
  }
report.search = {
  searchMenu: { p50: q(times, 0.5), p95: q(times, 0.95), max: q(times, 1) },
  countMenu: { p50: q(countTimes, 0.5), p95: q(countTimes, 0.95) },
  lookupDish: { p50: q(lookTimes, 0.5), p95: q(lookTimes, 0.95) },
};

// Per-turn agent latency, rules mode, on the dev conversation sets (never the sealed holdouts).
type Case = { id: string; customerId: string; turns: Array<string | { tap: number }> };
function devCases(): Case[] {
  const read = (f: string) =>
    readFileSync(new URL(`../../../../ai/agent/evals/${f}`, import.meta.url), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Case);
  return [...read("journeys.jsonl"), ...read("round22.jsonl")].filter((c) => Array.isArray(c.turns));
}
async function agentTurns(orders: ReturnType<typeof createFakeOrdersService>, label: string) {
  const agent = createAgent(orders, { mode: "rules", now: () => new Date(NOW_MS), onTurn: () => {} });
  const ms: number[] = [];
  const slow: Array<[number, string]> = [];
  const resetMs: number[] = [];
  let turns = 0;
  for (const c of devCases()) {
    if (turns >= TURNS) break;
    let t0 = performance.now();
    orders.reset();
    resetMs.push(performance.now() - t0);
    let conversationId: string | undefined;
    let options: Array<{ optionId: string }> | undefined;
    for (const turn of c.turns) {
      if (turns >= TURNS) break;
      const input =
        typeof turn === "string" ? { type: "text" as const, text: turn } : options?.[turn.tap] ? { type: "choose_option" as const, optionId: options[turn.tap]!.optionId } : undefined;
      if (!input) break;
      t0 = performance.now();
      const res = await agent.handleTurn({ customerId: c.customerId, conversationId, input });
      ms.push(performance.now() - t0);
      slow.push([+(performance.now() - t0).toFixed(0), `${c.id}: ${typeof turn === "string" ? turn : `tap ${turn.tap}`}`]);
      turns++;
      conversationId = res.conversationId;
      options = res.reply.options;
    }
  }
  slow.sort((a, b) => b[0] - a[0]);
  report[label] = { turns, p50: q(ms, 0.5), p95: q(ms, 0.95), max: q(ms, 1), resetP95: q(resetMs, 0.95), slowest: slow.slice(0, 5).map(([m, w]) => `${m} ms ${w}`) };
}
if (!args.includes("--no-agent")) {
  await agentTurns(svc as never, "agentReal");
  if (!args.includes("--no-fake")) {
    t = performance.now();
    const fake = createFakeOrdersService({ menu: { restaurants: parsed, customers: seedCustomers }, now: () => new Date(NOW_MS) });
    const fakeBuild = +(performance.now() - t).toFixed(0);
    await agentTurns(fake, "agentFake");
    (report.agentFake as Record<string, unknown>).buildMs = fakeBuild;
  }
}

console.log(JSON.stringify(report, null, 2));
const out = flag("json");
if (out) writeFileSync(out, JSON.stringify(report, null, 2));
