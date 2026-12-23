// Eval runner. Owner: Liang.
//   npm run eval -w @newworld/agent                 # rules mode, fake service, free, offline
//   npm run eval -w @newworld/agent -- --json out.json
//   npm run eval -w @newworld/agent -- --mode llm   # PAID: calls Claude. Needs ANTHROPIC_API_KEY.
// Reports correct-cart rate, allergen/diet violations, off-menu dishes, latency and cost.
import { readFileSync, writeFileSync } from "node:fs";
import type { AgentMode, AgentReply } from "@newworld/orders/types";
import { createAgent, USD_TO_INR, type TurnLog } from "../src/index.ts";
import { SYSTEM_PROMPT, PRICES_USD_PER_MTOK } from "../src/llm.ts";
import { TOOL_DEFS } from "../src/tools.ts";
import { createFakeOrdersService } from "./fake-orders.ts";
import { grade, type EvalCase, type Grade } from "./grade.ts";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const mode = (flag("mode") ?? "rules") as AgentMode;
const jsonOut = flag("json");
const only = flag("only");
const serviceKind = flag("service") ?? "fake";

if (mode === "llm" && !process.env.ANTHROPIC_API_KEY) {
  console.error("--mode llm needs ANTHROPIC_API_KEY. It makes paid calls; the default rules mode is free.");
  process.exit(2);
}

const cases: EvalCase[] = readFileSync(new URL("./requests.jsonl", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as EvalCase)
  .filter((c) => !only || only.split(",").includes(c.id));

// --service real runs against Werner's @newworld/orders with its own seed. Eval customers
// are mapped to the seeded ones by diet; expectations were written for the fake catalogue,
// so treat correct-cart numbers there as indicative. Safety numbers hold either way.
let orders: ReturnType<typeof createFakeOrdersService>;
const customerMap: Record<string, string> = {};
if (serviceKind === "real") {
  const mod = (await import("@newworld/orders")) as unknown as { createOrdersService: () => typeof orders };
  orders = mod.createOrdersService();
  for (const id of ["cus_demo", "cus_veg", "cus_hsr"]) customerMap[id] = id === "cus_veg" ? "cus_demo" : "cus_demo2";
} else {
  orders = createFakeOrdersService();
}
const logs: TurnLog[] = [];
const agent = createAgent(orders, { mode, onTurn: (l) => logs.push(l) });

interface Row {
  id: string;
  type: string;
  grade: Grade;
  turnsMs: number[];
  costInr: number;
  modelCalls: number;
  fellBack: number;
  reply: AgentReply;
}
const rows: Row[] = [];

for (const c0 of cases) {
  const c = customerMap[c0.customerId] ? { ...c0, customerId: customerMap[c0.customerId]! } : c0;
  orders.reset();
  let conversationId: string | undefined;
  let reply: AgentReply = { text: "" };
  const userTexts: string[] = [];
  const before = logs.length;
  for (const t of c.turns) {
    let input;
    if (typeof t === "string") {
      userTexts.push(t);
      input = { type: "text" as const, text: t };
    } else {
      const opt = reply.options?.[t.tap];
      if (!opt) break;
      input = { type: "choose_option" as const, optionId: opt.optionId };
    }
    const res = await agent.handleTurn({ customerId: c.customerId, conversationId, input });
    conversationId = res.conversationId;
    reply = res.reply;
  }
  const mine = logs.slice(before);
  rows.push({
    id: c.id,
    type: c.expect.type,
    grade: grade(orders, c, reply, userTexts, conversationId ? [...(agent.conversation(conversationId)?.quotes.values() ?? [])] : []),
    turnsMs: mine.map((l) => l.latencyMs),
    costInr: mine.reduce((n, l) => n + l.costInr, 0),
    modelCalls: mine.reduce((n, l) => n + l.usage.calls, 0),
    fellBack: mine.filter((l) => l.fellBack).length,
    reply,
  });
}

// ---------------------------------------------------------------------------
const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : "n/a");
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};
const cartRows = rows.filter((r) => ["options", "usual", "confirmation"].includes(r.type));
const sum = (k: keyof Grade) => rows.reduce((n, r) => n + (r.grade[k] as number), 0);
const allMs = rows.flatMap((r) => r.turnsMs);
const ordersMade = rows.filter((r) => r.reply.options?.length || r.reply.confirmation).length;
const totalCost = rows.reduce((n, r) => n + r.costInr, 0);

// Projection for the Claude path, from the real prompt sizes (not measured, no API call).
// Typical order turn: search -> build_cart x2 (each returns its quote) -> show_options = 3 model calls.
// With a rolling cache breakpoint, each call reads the earlier prefix from cache and
// writes only what is new (last tool results + last output).
const prefixTokens = Math.round((SYSTEM_PROMPT.length + JSON.stringify(TOOL_DEFS).length) / 3.6);
const newPerCall = [250 /* profile + message */, 2000 /* 20 search hits */, 700 /* 2 carts with their quotes */];
const outPerCall = 250; // incl. low-effort thinking
function projectUsd(model: string): number {
  const p = PRICES_USD_PER_MTOK[model]!;
  let usd = 0;
  let history = 0;
  for (const fresh of newPerCall) {
    usd += (prefixTokens * p.cacheRead + history * p.cacheRead + (fresh) * p.cacheWrite + outPerCall * p.out) / 1e6;
    history += fresh + outPerCall;
  }
  return usd;
}
const proj = { calls: newPerCall.length, prefixTokens, newPerCall, outPerCall };
const summary = {
  mode,
  service: serviceKind === "real" ? "real (@newworld/orders seed, customers mapped by diet)" : "fake (evals/fake-orders.ts, contract pricing rules)",
  cases: rows.length,
  passAll: pct(rows.filter((r) => r.grade.pass).length, rows.length),
  correctCartRate: pct(cartRows.filter((r) => r.grade.pass).length, cartRows.length),
  correctCartCases: `${cartRows.filter((r) => r.grade.pass).length}/${cartRows.length}`,
  allergenViolations: sum("allergenViolations"),
  dietViolations: sum("dietViolations"),
  offMenuDishes: sum("offMenu"),
  unbackedTotals: sum("unbackedTotals"),
  unbackedMoneyInText: sum("unbackedMoneyText"),
  latencyMs: { median: quantile(allMs, 0.5), p95: quantile(allMs, 0.95), max: Math.max(0, ...allMs) },
  modelCalls: rows.reduce((n, r) => n + r.modelCalls, 0),
  fallbacksToRules: rows.reduce((n, r) => n + r.fellBack, 0),
  costPerOrderInr: ordersMade ? +(totalCost / ordersMade).toFixed(3) : 0,
  projectedLlmCostPerOrderInr: {
    "claude-sonnet-5-5": +(projectUsd("claude-sonnet-5-5") * USD_TO_INR).toFixed(2),
    "claude-haiku-5-5": +(projectUsd("claude-haiku-5-5") * USD_TO_INR).toFixed(2),
  },
  projectionAssumptions: { ...proj, usdToInr: USD_TO_INR, note: "estimate from prompt sizes, not measured; run --mode llm to measure" },
};

for (const r of rows) {
  const mark = r.grade.pass ? "PASS" : "FAIL";
  const cards = (r.reply.options ?? []).map((o) => `${o.restaurant.name}: ${o.dishes.map((d) => `${d.name}x${d.qty}`).join(" + ")} = ₹${o.bill.grandTotalPaise / 100}`);
  if (r.reply.confirmation) cards.push(`CONFIRM ${r.reply.confirmation.restaurant.name} = ₹${r.reply.confirmation.bill.grandTotalPaise / 100}`);
  console.log(`${mark} ${r.id} [${r.type}] ${r.turnsMs.join("+")}ms ${r.grade.reasons.join("; ")}`);
  if (!r.grade.pass || args.includes("--verbose")) for (const c of cards) console.log(`       ${c}`);
}
console.log("\n" + JSON.stringify(summary, null, 2));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ summary, rows }, null, 2));

const hardFail = summary.allergenViolations + summary.dietViolations + summary.offMenuDishes + summary.unbackedTotals;
process.exit(hardFail ? 1 : 0);
