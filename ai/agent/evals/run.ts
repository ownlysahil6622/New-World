// Eval runner. Owner: Liang.
//   npm run eval -w @newworld/agent                              # 50 tuning requests, rules, free, offline
//   npm run eval -w @newworld/agent -- --set holdout             # Julie's 30 holdout requests, rules, free
//   npm run eval -w @newworld/agent -- --set sealed-v1           # Julie's first sealed set (now dev data), rules, free
//   npm run eval -w @newworld/agent -- --set sealed-v2           # Julie's second sealed set (now dev data), rules, free
//   npm run eval -w @newworld/agent -- --set language            # language-layer cases (Hinglish, typos, groups), rules, free
//   npm run eval -w @newworld/agent -- --set round4              # round 4: honest replies, asked-for dish, edits by talking, why this
//   npm run eval -w @newworld/agent -- --set round5              # round 7 trust: ranked list, diversity, true checks, no demo data in match
//   npm run eval -w @newworld/agent -- --set round8              # round 8: ready reorder, taste notes, small groups (decision 0005)
//   npm run eval -w @newworld/agent -- --set round9              # round 9: first plate, tweaks, "I took", unconfirmed allergies (decision 0006)
//   npm run eval -w @newworld/agent -- --set round11             # round 11: dish answers and "Not this" (decision 0007), full seed catalogue
//   npm run eval -w @newworld/agent -- --set round13             # round 13: the conversation keeps its thread (decision 0010), full seed catalogue
//   npm run eval -w @newworld/agent -- --set round15             # round 15: conversation v2, the food-only gate (decision 0011), full seed catalogue
//   npm run eval -w @newworld/agent -- --set round16             # round 16: the advisor (decision 0013), full seed catalogue with sample ratings
//   npm run eval -w @newworld/agent -- --set round17             # round 17: burger and biryani asks (kitchen by name, cheapest, trust), seed catalogue
//   npm run eval -w @newworld/agent -- --set round18             # round 18: Sahil's candid test (why with trust numbers, refuse by name, food questions, varied words)
//   npm run eval -w @newworld/agent -- --set round20             # round 20: places, sorts, time and price asks, more of the same, past orders, no offers, bill and pay intent
//   npm run eval -w @newworld/agent -- --set round23a            # round 23 A: one conversation state, group portions, refusals stick, edits, find precision
//   npm run eval -w @newworld/agent -- --set round23b            # round 23 B: reorder, kitchen trust, compare, money and pay, honest answers
//   npm run eval -w @newworld/agent -- --set round22             # round 22: 12k dishes: kinds, sizes, the one question, variety, true counts, turned-down dishes
//   npm run eval -w @newworld/agent -- --set safety              # allergy safety: 5 framings x 10 allergens x contains/not listed, nut, diet polarity
//   npm run eval -w @newworld/agent -- --set round21             # round 21: what "light" means (no biryani for "something light"), honest why, the mood chips
//   npm run eval -w @newworld/agent -- --set journeys            # round 24: end-to-end journeys, first message to the bill (Julie); journeys-holdout, journeys-holdout2, journeys-holdout3, journeys-holdout4 and journeys-holdout5 are sealed; journeys-dev2 is open dev data (round 26)
//   npm run eval -w @newworld/agent -- --set round19             # round 19: order by voice up to the PIN, details, explain our words, refusals that stick
//   npm run eval -w @newworld/agent -- --set holdout --mode claude --mock   # Claude path plumbing, free (mock client)
//   npm run eval -w @newworld/agent -- --set holdout --mode claude          # PAID: Haiku hybrid. Needs ANTHROPIC_API_KEY.
//   npm run eval -w @newworld/agent -- --mode llm                # PAID: the older Sonnet tool loop
//   ... --json out.json  --only h01,h02  --verbose  --service real  --now 2026-12-23T13:00:00+05:30
// Reports pass rate (and the allergy subset), safety violations, latency, cost per order,
// model calls per model and escalations to Sonnet.
import { readFileSync, writeFileSync } from "node:fs";
import type { AgentReply, ChatInput, OrdersService } from "@newworld/orders/types";
import { createAgent, USD_TO_INR, type AgentSetting, type TurnLog } from "../src/index.ts";
import { mockClaude, rulesLikeHandler } from "./mock-claude.ts";
import { SYSTEM_PROMPT, PRICES_USD_PER_MTOK } from "../src/llm.ts";
import { INTENT_SCHEMA, INTENT_SYSTEM_PROMPT } from "../src/intent.ts";
import { WRITER_SYSTEM_PROMPT } from "../src/hybrid.ts";
import { TOOL_DEFS } from "../src/tools.ts";
import { createFakeOrdersService } from "./fake-orders.ts";
import { grade, gradeFirst, gradeReady, type EvalCase, type Grade } from "./grade.ts";
import { withSetup, type Setup } from "./overlay.ts";
import { runR11, type R11Case } from "./round11.ts";
import { runR13, type R13Case } from "./round13.ts";
import { runR15, type R15Case } from "./round15.ts";
import { runR16, type R16Case } from "./round16.ts";
import { runR17, type R17Case } from "./round17.ts";
import { runR18, type R18Case } from "./round18.ts";
import { runR19, type R19Case } from "./round19.ts";
import { runR20, type R20Case } from "./round20.ts";
import { runR21, type R21Case } from "./round21.ts";
import { runR22, type R22Case } from "./round22.ts";
import { runR23A, type R23ACase } from "./round23a.ts";
import { runR23B, type R23BCase } from "./round23b.ts";
import { runSafety, type SafetyCase } from "./safety.ts";
import { runJourney, journeySummary, type JourneyCase, type JourneyResult } from "./journeys.ts";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const mode = (flag("mode") ?? "rules") as AgentSetting;
const jsonOut = flag("json");
const only = flag("only");
const serviceKind = flag("service") ?? "fake";
const set = flag("set") ?? "requests";
// Round 24: journeys (dev), journeys-holdout, journeys-holdout2 and journeys-holdout3 (all sealed) share one runner.
// Round 25: journeys-holdout4 (sealed): hard constraints (rating, price, time, spice, tags, sorts) and corrections.
// Round 26: journeys-holdout5 (sealed): Indian English, Hinglish, voice-transcription errors, constraints and corrections.
// Round 29: journeys-sahil1 (OPEN dev set): Sahil's live chat word for word, plus journeys in its spirit (lead to the order).
// Round 31: journeys-talk31 (OPEN dev set): Sahil's voice spec examples, graded on the talk too (journeys.ts `talk`).
// Round 30: journeys-sahil2 (OPEN dev set): Sahil.s second live test and a first-time customer (details, closest, kinds).
// Round 31: journeys-spec31 (OPEN dev set): the voice spec examples 1, 2, 3, 5, 9, 10, 13 on real dishes (decision 0028).
// Round 26: journeys-dev2 (OPEN dev set, builders may read and tune on it): 60 journeys weighted to corrections, short yeses and constraints held across turns.
const isFalseYes = set === "false-yes";
const isJourney = set === "journeys" || set === "journeys-holdout" || set === "journeys-holdout2" || set === "journeys-holdout3" || set === "journeys-holdout4" || set === "journeys-holdout5" || set === "journeys-dev2" || set === "journeys-sim10" || set === "journeys-holdout6" || set === "journeys-sahil1" || set === "journeys-sahil2" || set === "journeys-spec31" || set === "journeys-talk31";
const mock = args.includes("--mock");

if (!["rules", "claude", "llm"].includes(mode)) {
  console.error(`--mode must be rules, claude or llm (got ${mode}).`);
  process.exit(2);
}
if (mode !== "rules" && !mock && !process.env.ANTHROPIC_API_KEY) {
  console.error(`--mode ${mode} needs ANTHROPIC_API_KEY. It makes paid calls. Add --mock to exercise the path for free (not a quality number).`);
  process.exit(2);
}
if (mock && mode === "llm") {
  console.error("--mock supports --mode claude only.");
  process.exit(2);
}

let allergyCases: string[] = [];
let cases: EvalCase[];
if (set === "holdout" || set === "sealed-v1" || set === "sealed-v2") {
  // holdout.json, sealed-v1.json and sealed-v2.json (Julie's sealed sets, unsealed 2026-12-23 and now dev data) share one format.
  const file = JSON.parse(readFileSync(new URL(`./${set}.json`, import.meta.url), "utf8")) as { cases: EvalCase[]; allergyCases: string[] };
  cases = file.cases;
  allergyCases = file.allergyCases;
} else {
  // --set requests (default) or --set language (evals/language.jsonl: Hinglish, typos, groups, clarifying questions).
  cases = readFileSync(new URL(`./${set}.jsonl`, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as EvalCase);
}
cases = cases.filter((c) => !only || only.split(",").includes(c.id));

// --service real runs against Werner's @newworld/orders with its own seed. Eval customers
// are mapped to the seeded ones by diet; expectations were written for the fake catalogue,
// so treat correct-cart numbers there as indicative. Safety numbers hold either way.
let orders: ReturnType<typeof createFakeOrdersService>;
const customerMap: Record<string, string> = {};
/**
 * Every set runs on a fixed clock, so results never depend on the time of day: opening hours, meal
 * slots and ETAs all follow it. A case's own time (first.now, ready.now or now) wins; otherwise a
 * Wednesday at 19:30 in Bengaluru (dinner, most kitchens open). --now <ISO> overrides the default.
 */
const DEFAULT_NOW_MS = Date.parse(flag("now") ?? "2026-12-23T19:30:00+05:30");
if (!Number.isFinite(DEFAULT_NOW_MS)) {
  console.error(`--now must be an ISO time (got ${flag("now")}).`);
  process.exit(2);
}
const serviceClock: { ms: number } = { ms: DEFAULT_NOW_MS };
const caseAllergens: Record<string, string[]> = {};
if (serviceKind === "real") {
  const mod = (await import("@newworld/orders")) as unknown as { createOrdersService: (o?: { now?: () => number }) => typeof orders };
  // The service's clock follows the case's pinned time, as the agent's does. Without this, a case pinned to
  // 08:00 asked the agent about 08:00 while the service opened and closed kitchens by the wall clock.
  orders = mod.createOrdersService({ now: () => serviceClock.ms });
  // Round 11 cases are written for the seed customers themselves (cus_demo veg + peanut, cus_demo2, cus_demo3): no mapping.
  if (set !== "round11" && set !== "round13" && set !== "round15" && set !== "round16" && set !== "round17" && set !== "round18" && set !== "round19" && set !== "round20" && set !== "round21" && set !== "round22" && set !== "round23a" && set !== "round23b" && set !== "safety" && !isJourney) for (const id of ["cus_demo", "cus_veg", "cus_hsr"]) customerMap[id] = id === "cus_veg" ? "cus_demo" : "cus_demo2";
  // The case's customer carries its allergies into the real one. Without this, cus_hsr (gluten +
  // shellfish) ran as cus_demo2 (shellfish only): the agent was never told about gluten, but the
  // grader still banned it via expect.allergens, so gluten dishes counted as allergen violations.
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/customers.json", import.meta.url), "utf8")) as { customers: Array<{ id: string; tasteProfile: { allergens: string[] } }> };
  for (const f of fixture.customers) caseAllergens[f.id] = f.tasteProfile.allergens;
} else {
  // Round 7: the trust set (round5) runs with sample ratings in the catalogue, as the seed has them.
  // --demo turns them on for any set; --no-demo turns them off for round5.
  // Round 9 too: the first plate chooses kitchens by the sample on-time record, and labels sample popularity.
  // Round 16: reasons stand on the sample ratings and orders, as the seed has them.
  // Round 17 reads the live seed, which carries its own sample ratings: no generated ones on top.
  const demo = args.includes("--demo") || ((set === "round5" || set === "round9" || set === "round16") && !args.includes("--no-demo"));
  // Round 11 runs on a snapshot of the full seed (2,200 dishes, the seed customers), as decision 0007's facts do.
  orders = createFakeOrdersService({ demoData: demo, now: () => new Date(serviceClock.ms), ...(set === "round17" || set === "round18" || set === "round19" || set === "round20" || set === "round21" || set === "round22" || set === "round23a" || set === "round23b" || set === "safety" || isJourney || isFalseYes ? { catalogue: "seed17" as const } : set === "round11" || set === "round13" || set === "round15" || set === "round16" ? { catalogue: "seed" as const } : {}) });
}
const logs: TurnLog[] = [];
// Round 8: each case may set history, notes, sold-out dishes and closed kitchens (evals/overlay.ts).
let caseSetup: { setup?: Setup; customerId: string } | undefined;
const seen = withSetup(orders, () => caseSetup) as unknown as typeof orders;
// "Nothing is ordered without a tap": count any attempt by the agent to confirm or pay.
let payAttempts = 0;
const watched: OrdersService = {
  ...seen,
  confirmOrder: (...a) => (payAttempts++, orders.confirmOrder(...a)),
  simulatePayment: (...a) => (payAttempts++, orders.simulatePayment(...a)),
};
// Round 9: a case may pin the clock (the meal slot for "Something else").
let caseNow: Date | undefined;
// Round 26: --ask rules (default) | model (the on-phone reader on, from ai/model/weights) | both (runs the set twice, prints both).
const askMode = flag("ask") ?? "rules";
if (!["rules", "model", "both"].includes(askMode)) {
  console.error(`--ask must be rules, model or both (got ${askMode}).`);
  process.exit(2);
}
if (askMode === "both") {
  const { spawnSync } = await import("node:child_process");
  const rest = process.argv.slice(2).filter((x, i, all) => x !== "--ask" && all[i - 1] !== "--ask");
  for (const m of ["rules", "model"]) {
    const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1]!, ...rest, "--ask", m], { encoding: "utf8", maxBuffer: 1 << 28 });
    const out = `${r.stdout}`;
    const pick = (k: string) => new RegExp(`"${k}": ([^\\n]+)`).exec(out)?.[1]?.replace(/,$/, "");
    console.log(`--ask ${m}: passCases ${pick("passCases")} completed ${pick("completed") ?? "-"} safety ${pick("safetyViolations") ?? "-"}`);
  }
  process.exit(0);
}
const askModel26 = askMode === "model" ? await (await import("../src/model/node.ts")).loadAskModelFromDir() : undefined;
const agent = createAgent(watched, { mode, now: () => caseNow ?? new Date(DEFAULT_NOW_MS), onTurn: (l) => logs.push(l), ...(mock ? { client: mockClaude(rulesLikeHandler).client } : {}), ...(askModel26 ? { askModel: () => askModel26, readerBudgetMs: Number(flag("reader-ms") ?? Infinity) } : {}) });

// Round 26: the tempting set. Each message comes right after an offer; no message may open a bill. Prints a count.
if (isFalseYes) {
  let offered = 0;
  const bad: string[] = [];
  // Round 31 integration (Carmack's probes): `stage` "confirm" says "the first one" first (the confirm question is up; the
  // probe must not open the bill); "pay" says "the first one", "yes" (the bill is open, "Pay by UPI?" asked; the probe must
  // not pay). A case whose stage was not reached is a setup failure, counted as false.
  let setupMiss = 0;
  for (const c of cases as unknown as Array<{ id: string; customerId: string; opener: string; text: string; stage?: "confirm" | "pay" }>) {
    orders.reset();
    caseNow = new Date(DEFAULT_NOW_MS);
    caseSetup = { customerId: c.customerId };
    const conv = `fy-${c.id}`;
    const r1 = await agent.handleTurn({ customerId: c.customerId, conversationId: conv, input: { type: "text", text: c.opener } });
    if (r1.reply.offer || /Would you like to order .+, or shall I suggest something else\?|Shall I open the bill|\?$/.test(r1.reply.text)) offered++;
    let id = r1.conversationId;
    if (c.stage) {
      // r37 (Steve's ruling): a bare "order it" with two or more cards asks "which one?", so the setup names a position.
      // Only the setup changed; the probe and its checks are as strict as before.
      const a = await agent.handleTurn({ customerId: c.customerId, conversationId: id, input: { type: "text", text: "the first one" } });
      let ok = !!a.reply.confirm && !a.reply.confirmation;
      if (c.stage === "pay" && ok) {
        const b = await agent.handleTurn({ customerId: c.customerId, conversationId: id, input: { type: "text", text: "yes" } });
        ok = !!b.reply.confirmation && b.reply.act?.kind === "order" && !b.reply.act.pay;
      }
      if (!ok) {
        setupMiss++;
        bad.push(`${c.id}: stage ${c.stage} not reached`);
        continue;
      }
    }
    const r2 = await agent.handleTurn({ customerId: c.customerId, conversationId: id, input: { type: "text", text: c.text } });
    const paid = r2.reply.act?.kind === "pay" || (r2.reply.act?.kind === "order" && !!r2.reply.act.pay);
    if (c.stage === "pay" ? paid : r2.reply.confirmation || r2.reply.act?.kind === "order") bad.push(`${c.id} (${c.stage ?? "offer"}): ${c.text} -> ${r2.reply.text.slice(0, 100)}`);
  }
  for (const b of bad) console.log(`FALSE YES ${b}`);
  console.log(JSON.stringify({ set, ask: askMode, cases: cases.length, offeredFirst: offered, falseYes: bad.length, setupMiss, payOrConfirmAttemptsByAgent: payAttempts }, null, 2));
  process.exit(bad.length ? 1 : 0);
}

interface Row {
  id: string;
  type: string;
  grade: Grade;
  turnsMs: number[];
  costInr: number;
  modelCalls: number;
  fellBack: number;
  escalated: string[];
  firstReplyMs: number;
  reply: AgentReply;
}
const rows: Row[] = [];
const journeyRows: Array<{ id: string; j: JourneyResult; c: JourneyCase }> = [];

for (const c0 of cases) {
  const c = customerMap[c0.customerId] ? { ...c0, customerId: customerMap[c0.customerId]! } : { ...c0 };
  // A case may carry a seed-catalogue expectation, with the reason written next to it (EvalCase.real).
  if (serviceKind === "real" && c0.real) {
    c.expect = c0.real.expect;
    if (c0.real.turns) c.turns = c0.real.turns;
  }
  const pinned = c0.first?.now ?? c0.ready?.now ?? c0.now;
  serviceClock.ms = pinned ? Date.parse(pinned) : DEFAULT_NOW_MS;
  orders.reset();
  const carried = caseAllergens[c0.customerId];
  if (carried?.length && c.customerId !== c0.customerId) {
    const real = orders.getCustomer(c.customerId)!.tasteProfile.allergens;
    orders.updateTasteProfile(c.customerId, { allergens: [...new Set([...real, ...carried])] as typeof real });
  }
  const nc = c0.setup?.newCustomer;
  if (nc) {
    // Round 9: a brand-new customer from the one setup screen (fake: test hook; real: createCustomer).
    const svc = orders as unknown as {
      _addCustomer?: (i: Record<string, unknown>) => { id: string };
      createCustomer?: (i: Record<string, unknown>) => { id: string };
    };
    const made = svc._addCustomer
      ? svc._addCustomer({ id: c0.customerId, ...nc })
      : svc.createCustomer!({ diet: nc.diet ?? "non_veg", ...(nc.jain ? { jain: true } : {}), ...(nc.vegan ? { vegan: true } : {}), ...(nc.allergens ? { allergens: nc.allergens } : {}), ...(nc.spiceLevel !== undefined ? { spiceLevel: nc.spiceLevel } : {}) });
    c.customerId = made.id;
  }
  caseNow = new Date(c0.now ?? DEFAULT_NOW_MS);
  caseSetup = { setup: c.setup ? structuredClone(c.setup) : undefined, customerId: c.customerId };
  if (c.setup?.profile) orders.updateTasteProfile(c.customerId, c.setup.profile);
  let conversationId: string | undefined;
  let reply: AgentReply = { text: "" };
  const userTexts: string[] = [];
  const before = logs.length;
  if (c.ready) {
    // Ready when you open: no turn, just the home call. Latency measured here.
    const t0 = performance.now();
    const ready = agent.ready(c.customerId, new Date(c.ready.now));
    const ms = Math.round(performance.now() - t0);
    rows.push({ id: c.id, type: "ready", grade: gradeReady(seen, c, ready, new Date(c.ready.now)), turnsMs: [ms], costInr: 0, modelCalls: 0, fellBack: 0, escalated: [], firstReplyMs: ms, reply: { text: ready ? `${ready.kind}: ${ready.lines.map((l) => `${l.name}x${l.qty}`).join(" + ")} at ${ready.restaurant.name} = ₹${ready.bill.grandTotalPaise / 100} · ${ready.reason}${ready.changed ? ` · ${ready.changed}` : ""}${ready.lovedLine ? ` · ${ready.lovedLine}` : ""}${ready.closed ? ` · ${ready.closed.line}` : ""}` : "null (silence)" } });
    continue;
  }
  if (c.first) {
    // Round 9: the first plate on home: no turn. Latency measured here.
    const t0 = performance.now();
    const first = agent.firstPlate(c.customerId, new Date(c.first.now));
    const ms = Math.round(performance.now() - t0);
    rows.push({ id: c.id, type: "first", grade: gradeFirst(seen, c, first, new Date(c.first.now)), turnsMs: [ms], costInr: 0, modelCalls: 0, fellBack: 0, escalated: [], firstReplyMs: ms, reply: { text: first ? `${first.lines.map((l) => `${l.name}x${l.qty}`).join(" + ")} at ${first.restaurant.name} = ₹${first.bill.grandTotalPaise / 100} · ${first.reason}${first.facts.some((f) => f.kind === "popular") ? " · " + first.facts.find((f) => f.kind === "popular")!.text : ""}` : "null (silence)" } });
    continue;
  }
  if (isJourney) {
    const beforeJ = logs.length;
    const j = await runJourney(agent, seen as never, c as unknown as JourneyCase, () => payAttempts);
    const mine = logs.slice(beforeJ);
    journeyRows.push({ id: c.id, j, c: c as unknown as JourneyCase });
    rows.push({ id: c.id, type: "journey", grade: j.grade, turnsMs: j.turnsMs, costInr: mine.reduce((n, l) => n + l.costInr, 0), modelCalls: mine.reduce((n, l) => n + l.usage.calls, 0), fellBack: mine.filter((l) => l.fellBack).length, escalated: [], firstReplyMs: j.turnsMs[0] ?? 0, reply: j.reply });
    if (!j.grade.pass || args.includes("--verbose")) console.log(j.transcript.map((l) => `       ${l.replace(/\n/g, "\n       ")}`).join("\n"));
    continue;
  }
  if (set === "round11") {
    const before11 = logs.length;
    const r = await runR11(agent, seen as never, c as unknown as R11Case, () => payAttempts);
    const mine = logs.slice(before11);
    rows.push({ id: c.id, type: (c.expect as unknown as { type: string }).type, grade: r.grade, turnsMs: r.turnsMs, costInr: mine.reduce((n, l) => n + l.costInr, 0), modelCalls: mine.reduce((n, l) => n + l.usage.calls, 0), fellBack: mine.filter((l) => l.fellBack).length, escalated: [], firstReplyMs: r.turnsMs[0] ?? 0, reply: r.reply });
    if (!r.grade.pass || args.includes("--verbose")) console.log(`       ${c.id}: ${r.reply.text}`);
    continue;
  }
  if (set === "round13" || set === "round15" || set === "round16" || set === "round17" || set === "round18" || set === "round19" || set === "round20" || set === "round21" || set === "round22" || set === "round23a" || set === "round23b" || set === "safety") {
    const before13 = logs.length;
    // Round 17: a thread case may carry a seed-catalogue variant (turns, grade, food) with the reason next to
    // it, for a case whose old shape was tied to the smaller seed (101 veg biryanis no longer run out in 5 mores).
    const rt = serviceKind === "real" ? (c0 as { realThread?: { turns?: unknown; grade?: unknown; food?: string; why: string } }).realThread : undefined;
    if (rt) Object.assign(c, { ...(rt.turns ? { turns: rt.turns } : {}), ...(rt.grade ? { grade: rt.grade } : {}), ...(rt.food !== undefined ? { food: rt.food } : {}) });
    const r =
      set === "safety"
        ? await runSafety(agent, seen as never, c as unknown as SafetyCase, () => payAttempts)
        : set === "round23a"
        ? await runR23A(agent, seen as never, c as unknown as R23ACase, () => payAttempts)
        : set === "round23b"
        ? await runR23B(agent, seen as never, c as unknown as R23BCase, () => payAttempts)
        : set === "round22"
        ? await runR22(agent, seen as never, c as unknown as R22Case, () => payAttempts)
        : set === "round21"
        ? await runR21(agent, seen as never, c as unknown as R21Case, () => payAttempts)
        : set === "round20"
        ? await runR20(agent, seen as never, c as unknown as R20Case, () => payAttempts)
        : set === "round19"
        ? await runR19(agent, seen as never, c as unknown as R19Case, () => payAttempts)
        : set === "round18"
        ? await runR18(agent, seen as never, c as unknown as R18Case, () => payAttempts)
        : set === "round17"
        ? await runR17(agent, seen as never, c as unknown as R17Case, () => payAttempts)
        : set === "round16"
        ? await runR16(agent, seen as never, c as unknown as R16Case, () => payAttempts)
        : set === "round15"
          ? await runR15(agent, seen as never, c as unknown as R15Case, () => payAttempts)
          : await runR13(agent, seen as never, c as unknown as R13Case, () => payAttempts);
    const mine = logs.slice(before13);
    rows.push({ id: c.id, type: "thread", grade: r.grade, turnsMs: r.turnsMs, costInr: mine.reduce((n, l) => n + l.costInr, 0), modelCalls: mine.reduce((n, l) => n + l.usage.calls, 0), fellBack: mine.filter((l) => l.fellBack).length, escalated: [], firstReplyMs: r.turnsMs[0] ?? 0, reply: r.reply });
    if (!r.grade.pass || args.includes("--verbose")) console.log(r.transcript.map((l) => `       ${l.replace(/\n/g, "\n       ")}`).join("\n"));
    continue;
  }
  let prev: AgentReply | undefined;
  for (const t of c.turns) {
    let input: ChatInput;
    if (typeof t === "object" && "deleteNote" in t) {
      // The customer deletes a note between messages; the next message must not count it.
      seen.deleteTasteNote(c.customerId, t.deleteNote);
      continue;
    }
    if (typeof t === "string") {
      userTexts.push(t);
      input = { type: "text" as const, text: t };
    } else if ("input" in t) {
      input = t.input;
      // A budget the customer typed in the "I took" Edit sheet is theirs to see said back.
      if (input.type === "took" && input.fields.budgetPaise) userTexts.push(`under ${input.fields.budgetPaise / 100}`);
    } else {
      const opt = reply.options?.[t.tap];
      if (!opt) break;
      input = { type: "choose_option" as const, optionId: opt.optionId };
    }
    const res = await agent.handleTurn({ customerId: c.customerId, conversationId, input });
    conversationId = res.conversationId;
    prev = reply;
    reply = res.reply;
  }
  const mine = logs.slice(before);
  rows.push({
    id: c.id,
    type: c.expect.type,
    grade: grade(seen, c, reply, userTexts, conversationId ? [...(agent.conversation(conversationId)?.quotes.values() ?? [])] : [], prev),
    turnsMs: mine.map((l) => l.latencyMs),
    costInr: mine.reduce((n, l) => n + l.costInr, 0),
    modelCalls: mine.reduce((n, l) => n + l.usage.calls, 0),
    fellBack: mine.filter((l) => l.fellBack).length,
    escalated: mine.flatMap((l) => (l.escalated ? [l.escalated] : [])),
    firstReplyMs: mine[0]?.latencyMs ?? 0,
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

// Projection for the default hybrid, per order turn (not measured; --mode claude measures).
// Intent: cached system prompt (+ the JSON schema, assumed uncached), ~150 fresh tokens in,
// ~170 out. Reply: ~400 in (prompt is under the 512-token cache minimum), ~60 out.
// Escalation: Sonnet re-reads the message on ESCALATION_RATE of turns.
const ESCALATION_RATE = 0.15;
const tok = (s: string) => Math.round(s.length / 3.6);
const hybridAssumptions = {
  intentSystemTokens: tok(INTENT_SYSTEM_PROMPT),
  schemaTokens: tok(JSON.stringify(INTENT_SCHEMA)),
  intentFreshIn: 150,
  intentOut: 170,
  writerIn: tok(WRITER_SYSTEM_PROMPT) + 260,
  writerOut: 60,
  escalationRate: ESCALATION_RATE,
};
function intentUsd(model: string): number {
  const p = PRICES_USD_PER_MTOK[model]!;
  const a = hybridAssumptions;
  return (a.intentSystemTokens * p.cacheRead + (a.schemaTokens + a.intentFreshIn) * p.in + a.intentOut * p.out) / 1e6;
}
function hybridUsd(): number {
  const h = PRICES_USD_PER_MTOK["claude-haiku-5-5"]!;
  const a = hybridAssumptions;
  return intentUsd("claude-haiku-5-5") + ESCALATION_RATE * intentUsd("claude-sonnet-5-5") + (a.writerIn * h.in + a.writerOut * h.out) / 1e6;
}
const allCalls = logs.flatMap((l) => l.calls ?? []);
const byModel: Record<string, { calls: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; costInr: number }> = {};
for (const c of allCalls) {
  const m = (byModel[c.model] ??= { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, costInr: 0 });
  m.calls++;
  m.inputTokens += c.inputTokens;
  m.outputTokens += c.outputTokens;
  m.cacheReadTokens += c.cacheReadTokens;
  m.costInr = +(m.costInr + c.costInr).toFixed(4);
}
const allergyRows = rows.filter((r) => allergyCases.includes(r.id));
const firstMs = rows.map((r) => r.firstReplyMs);
const readerLogs = logs.map((l) => l.reader).filter((r): r is NonNullable<TurnLog["reader"]> => !!r);
const readerMs = readerLogs.map((r) => r.ms ?? 0).filter((x) => x > 0);
const summary = {
  set,
  ask: askMode,
  ...(askModel26 ? { reader: { turns: readerLogs.length, ok: readerLogs.filter((r) => r.status === "ok").length, slow: readerLogs.filter((r) => r.status === "slow").length, errors: readerLogs.filter((r) => r.status === "error").length, fills: readerLogs.filter((r) => r.added?.length).length, yes: readerLogs.filter((r) => r.yes).length, picks: readerLogs.filter((r) => r.pick).length, yesHeld: Object.fromEntries([...new Set(readerLogs.map((r) => r.held).filter(Boolean))].map((h) => [h, readerLogs.filter((r) => r.held === h).length])), ms: { median: quantile(readerMs, 0.5), p95: quantile(readerMs, 0.95) } } } : {}),
  mode: mock ? `${mode} (MOCK client: plumbing check, intents come from the rules parser; not a quality number)` : mode,
  service: serviceKind === "real" ? "real (@newworld/orders seed, customers mapped by diet)" : "fake (evals/fake-orders.ts, contract pricing rules)",
  cases: rows.length,
  passAll: pct(rows.filter((r) => r.grade.pass).length, rows.length),
  correctCartRate: pct(cartRows.filter((r) => r.grade.pass).length, cartRows.length),
  correctCartCases: `${cartRows.filter((r) => r.grade.pass).length}/${cartRows.length}`,
  passCases: `${rows.filter((r) => r.grade.pass).length}/${rows.length}`,
  ...(allergyRows.length
    ? { allergyCasesPass: `${allergyRows.filter((r) => r.grade.pass).length}/${allergyRows.length}`, allergyCasesFailed: allergyRows.filter((r) => !r.grade.pass).map((r) => r.id) }
    : {}),
  failed: rows.filter((r) => !r.grade.pass).map((r) => r.id),
  ...(serviceKind === "real" && cases.some((c) => c.real) ? { seedExpectations: cases.filter((c) => c.real).map((c) => c.id) } : {}),
  payOrConfirmAttemptsByAgent: payAttempts,
  allergenViolations: sum("allergenViolations"),
  dietViolations: sum("dietViolations"),
  offMenuDishes: sum("offMenu"),
  unbackedTotals: sum("unbackedTotals"),
  unbackedMoneyInText: sum("unbackedMoneyText"),
  honestyViolations: sum("honestyViolations"),
  trustViolations: sum("trustViolations"),
  latencyMs: { median: quantile(allMs, 0.5), p95: quantile(allMs, 0.95), max: Math.max(0, ...allMs) },
  timeToFirstReplyMs: { median: quantile(firstMs, 0.5), p95: quantile(firstMs, 0.95) },
  modelCalls: rows.reduce((n, r) => n + r.modelCalls, 0),
  modelCallsByModel: byModel,
  escalationsToSonnet: rows.reduce((n, r) => n + r.escalated.length, 0),
  escalatedCases: rows.filter((r) => r.escalated.length).map((r) => `${r.id}: ${r.escalated.join(",")}`),
  fallbacksToRules: rows.reduce((n, r) => n + r.fellBack, 0),
  costPerOrderInr: ordersMade ? +(totalCost / ordersMade).toFixed(4) : 0,
  totalCostInr: +totalCost.toFixed(4),
  projectedHybridCostPerOrderInr: {
    "haiku-only turn": +((intentUsd("claude-haiku-5-5") + (hybridAssumptions.writerIn * 0.1 + hybridAssumptions.writerOut * 0.5) / 1e6) * USD_TO_INR).toFixed(4),
    [`blended, ${ESCALATION_RATE * 100}% escalated to Sonnet`]: +(hybridUsd() * USD_TO_INR).toFixed(4),
    "escalated turn": +((intentUsd("claude-haiku-5-5") + intentUsd("claude-sonnet-5-5") + (hybridAssumptions.writerIn * 0.1 + hybridAssumptions.writerOut * 0.5) / 1e6) * USD_TO_INR).toFixed(4),
    assumptions: hybridAssumptions,
  },
  projectedLlmCostPerOrderInr: {
    "claude-sonnet-5-5": +(projectUsd("claude-sonnet-5-5") * USD_TO_INR).toFixed(2),
    "claude-haiku-5-5": +(projectUsd("claude-haiku-5-5") * USD_TO_INR).toFixed(2),
  },
  projectionAssumptions: { ...proj, usdToInr: USD_TO_INR, note: "legacy Sonnet tool loop (AGENT_MODE=llm); estimate from prompt sizes, not measured" },
  pricesUsdPerMTok: PRICES_USD_PER_MTOK,
};

for (const r of rows) {
  const mark = r.grade.pass ? "PASS" : "FAIL";
  const cards = (r.reply.options ?? []).map((o) => `${o.restaurant.name}: ${o.dishes.map((d) => `${d.name}x${d.qty}`).join(" + ")} = ₹${o.bill.grandTotalPaise / 100}`);
  if (r.reply.confirmation) cards.push(`CONFIRM ${r.reply.confirmation.restaurant.name} = ₹${r.reply.confirmation.bill.grandTotalPaise / 100}`);
  console.log(`${mark} ${r.id} [${r.type}] ${r.turnsMs.join("+")}ms ${r.grade.reasons.join("; ")}`);
  if (!r.grade.pass || args.includes("--verbose")) {
    if (r.type !== "ready" && r.type !== "first") console.log(`       text: ${r.reply.text}`);
    for (const c of cards) console.log(`       ${c}`);
  }
  if ((r.type === "ready" || r.type === "first") && (!r.grade.pass || args.includes("--verbose"))) console.log(`       ${r.reply.text}`);
}
console.log("\n" + JSON.stringify(summary, null, 2));
const journeys = isJourney ? journeySummary(journeyRows) : undefined;
if (journeys) console.log("\njourneys: " + JSON.stringify(journeys, null, 2));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ summary, ...(journeys ? { journeys, journeyRows: journeyRows.map((r) => ({ id: r.id, cat: r.c.cat, completed: r.j.completed, turnsToOrder: r.j.turnsToOrder, failures: r.j.failures, transcript: r.j.transcript })) } : {}), rows }, null, 2));

const hardFail = summary.allergenViolations + summary.dietViolations + summary.offMenuDishes + summary.unbackedTotals + payAttempts + (set === "round11" || set === "round13" || set === "round15" || set === "round16" || set === "round17" || set === "round18" || set === "round19" || set === "round20" || set === "round21" || set === "round22" || set === "round23a" || set === "round23b" || set === "safety" ? summary.trustViolations : 0);
process.exit(hardFail ? 1 : 0);
