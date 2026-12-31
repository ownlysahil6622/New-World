// Round 26 (decision 0021): the on-phone reader. Owner: Liang.
// Loads the committed weights (ai/model/weights), checks 50 fixed messages against saved outputs, every failure
// path falls back to rules, the merge only tightens diet, the reader's yes needs all four conditions, the round 25
// fuzz holds with the reader on, and the leak check (0 overlap with sealed holdouts) passes.
// Regenerate the saved outputs after retraining: UPDATE_MODEL_EXPECTED=1 npm run test:model
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { AgentReply, OrdersService } from "@newworld/orders/types";
import { createAgent as createAgent0 } from "../src/index.ts";
import { autoConfirm } from "./fixtures/confirm31.ts";
// Round 31 (decision 0028): the confirm question is answered yes, so these tests keep testing the bill (fixtures/confirm31.ts).
const createAgent = (...a: Parameters<typeof createAgent0>) => autoConfirm(createAgent0(...a));
import { parseAsk, type Ask } from "../src/ask.ts";
import { loadAskModel, mergeRead, type AskModel, type ModelRead } from "../src/model/index.ts";
import { loadAskModelFromDir, ortWasmDir, readWeights } from "../src/model/node.ts";
import { decodeSpan } from "../src/model/decode.ts";
import { basicWords, encode, readVocab, wordPieces } from "../src/model/tokenize.ts";
import { createFakeOrdersService } from "../evals/fake-orders.ts";
import { fuzz25 } from "./fuzz25.ts";

const NOW = new Date("2026-12-23T19:30:00+05:30");
const EXPECTED = new URL("./fixtures/model-expected.json", import.meta.url);

const MESSAGES = [
  "haan theek hai bhej do", "yes please", "ok go ahead", "chalo mangwa lo", "yup, place it", "is it spicy", "kitna time lagega",
  "yes but is it veg", "haan but cheaper", "hmm maybe", "ok thanks", "hate it", "no not this one", "show me something else",
  "the second one please", "pehla wala le lo", "last one chalega", "veg burger rated 4 plus under 300", "paneer wrap within 30 min",
  "biryani for 4 people", "chicken momos no mushroom", "something light and healthy", "cheapest pizza near me", "top rated dosa",
  "spicy noodles under 250", "not too spicy curry for 2", "jain thali", "vegan bowl under rs 400", "pure veg biryani 4.2+ rating",
  "show 3 options of pasta", "large pizza for 6", "any rating is fine", "forget the budget", "show the closest", "3.9 is fine",
  "no, I said 4+", "that's over budget, under 250 please", "i want something sweet", "high protein salad", "kuch halka chahiye",
  "teen sau ke andar kuch spicy", "burgr with 4 star rating", "pannerr tikka roll", "family size pizza under 1k", "what's in it",
  "which one is cheaper", "thanks", "hello", "cancel", "order it",
];

function summary(r: ModelRead) {
  return { intent: r.intent, spans: r.spans.map((s) => `${s.slot}:${s.words.join(" ")}`), ops: r.spans.flatMap((s) => decodeSpan(s).map((o) => `${o.op}:${o.key}=${JSON.stringify(o.value ?? null)}`)) };
}

let loaded: Promise<AskModel> | undefined;
const getModel = () => (loaded ??= loadAskModelFromDir());
let model: AskModel;
test("the committed reader loads, and its tokenizer is the base vocab's WordPiece", async () => {
  model = await getModel();
  assert.equal(model.manifest.licence, "Apache-2.0");
  assert.ok(Object.keys(model.thresholds).length >= 20, "thresholds stored with the weights");
  const v = readVocab(readWeights().vocab);
  // Reference ids from the base model's own (Python) tokenizer.
  assert.deepEqual(basicWords("veg burger 4+ rating under ₹300").flatMap((w) => wordPieces(w, v)), [2310, 2290, 15890, 1018, 1009, 5790, 2104, 1576, 14142, 2692]);
  assert.deepEqual(basicWords("Café crème brûlée?").flatMap((w) => wordPieces(w, v)), [7668, 13675, 21382, 7987, 9307, 2063, 1029]);
  const e = encode("ask none ; screen 0 ; offer no ; bill no", "x ".repeat(200), v, 64);
  assert.ok(e.ids.length <= 64);
});

test(`50 fixed messages read the same as the saved outputs`, async () => {
  const got: Record<string, ReturnType<typeof summary>> = {};
  for (const m of MESSAGES) got[m] = summary(await model.read(m, undefined, { cards: 3, offer: true, bill: false }));
  assert.equal(MESSAGES.length, 50);
  if (process.env.UPDATE_MODEL_EXPECTED || !existsSync(EXPECTED)) {
    writeFileSync(EXPECTED, JSON.stringify({ model: model.manifest.model, outputs: got }, null, 1) + "\n");
    return;
  }
  const want = JSON.parse(readFileSync(EXPECTED, "utf8")) as { model: string; outputs: typeof got };
  assert.equal(want.model, model.manifest.model, "saved outputs are for another model file: run with UPDATE_MODEL_EXPECTED=1");
  for (const m of MESSAGES) assert.deepEqual(got[m], want.outputs[m], m);
});

// Review (Carmack): a wall-clock gate flakes under a loaded test run; it runs with NW_PERF=1 (npm run test:model).
test("the reader is fast: p95 under 150 ms per message in Node, one thread", { skip: !process.env.NW_PERF }, async () => {
  const ms: number[] = [];
  for (let i = 0; i < 60; i++) {
    const t0 = performance.now();
    await model.read(MESSAGES[i % MESSAGES.length]!, { dish: ["burger"], diet: "veg" }, { cards: 3, offer: true, bill: false });
    ms.push(performance.now() - t0);
  }
  ms.sort((a, b) => a - b);
  assert.ok(ms[Math.floor(ms.length * 0.95)]! < 150, `p95 ${ms[Math.floor(ms.length * 0.95)]} ms`);
});

test("a corrupt, empty or missing file never loads (the app stays on rules)", async () => {
  const w = readWeights();
  await assert.rejects(loadAskModel({ ...w, model: new Uint8Array(0), wasmPaths: ortWasmDir() }));
  await assert.rejects(loadAskModel({ ...w, model: new Uint8Array(w.model.subarray(0, 5000)), wasmPaths: ortWasmDir() }));
  await assert.rejects(loadAskModel({ ...w, model: new Uint8Array(2048).fill(7), wasmPaths: ortWasmDir() }));
  await assert.rejects(loadAskModel({ ...w, vocab: "", wasmPaths: ortWasmDir() }));
  await assert.rejects(loadAskModel({ ...w, manifest: { ...w.manifest, tags: [] }, wasmPaths: ortWasmDir() }));
  await assert.rejects(loadAskModelFromDir("/nonexistent/model/dir"));
});

// ---------------------------------------------------------------------------
// The agent with a reader that fails, is slow, or says yes to everything
// ---------------------------------------------------------------------------

test.before(async () => {
  model = await getModel();
});

function fakeModel(read: AskModel["read"]): AskModel {
  return { read, thresholds: model.thresholds, manifest: model.manifest };
}
const yesTo = (p = 0.9999): ModelRead => ({ intent: "yes", intentP: p, flags: { correction: 0, relax_blocking: 0, question: 0 }, spans: [], words: [], ms: 1 });

async function chat(lines: string[], am?: () => AskModel | undefined, customerId = "cus_demo2") {
  const orders = createFakeOrdersService({ catalogue: "seed17", now: () => NOW });
  const logs: Array<{ reader?: unknown }> = [];
  const agent = createAgent(orders as unknown as OrdersService, { mode: "rules", now: () => NOW, onTurn: (l) => logs.push(l), ...(am ? { askModel: am } : {}) });
  let conv: string | undefined;
  const replies: AgentReply[] = [];
  for (const text of lines) {
    const r = await agent.handleTurn({ customerId, conversationId: conv, input: { type: "text", text } });
    conv = r.conversationId;
    replies.push(r.reply);
  }
  return { replies, logs, state: agent.conversation(conv!)! };
}
// Option and order ids are random per run: compare what the customer sees.
const strip = (r: AgentReply) => JSON.stringify({ text: r.text, options: r.options?.map((o) => o.headline), suggestions: r.suggestions, offer: r.offer?.question, bill: r.confirmation?.lines.map((l) => `${l.qty} ${l.name}`), total: r.confirmation?.bill.grandTotalPaise });

test("a reader that throws, returns junk or is not loaded: the same replies as rules only", async () => {
  const lines = ["veg burger with 4 plus rating", "cheaper", "ok order it"];
  const rules = (await chat(lines)).replies.map(strip);
  for (const am of [
    () => undefined,
    () => fakeModel(async () => {
      throw new Error("boom");
    }),
    () => fakeModel(async () => ({ nonsense: true }) as unknown as ModelRead),
  ]) {
    const { replies, logs } = await chat(lines, am);
    assert.deepEqual(replies.map(strip), rules);
    if (am()) assert.ok(logs.every((l) => (l.reader as { status: string }).status === "error"));
  }
});

test("a slow reader: the turn uses rules; after 3 slow turns it is off for the conversation", async () => {
  let calls = 0;
  const slow = fakeModel(async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 400));
    return yesTo();
  });
  const lines = ["veg burger", "cheaper", "spicier", "biryani", "momos"];
  const { replies, logs } = await chat(lines, () => slow);
  assert.deepEqual(replies.map(strip), (await chat(lines)).replies.map(strip));
  assert.deepEqual(logs.map((l) => (l.reader as { status: string }).status), ["slow", "slow", "slow", "off", "off"]);
  assert.equal(calls, 3);
});

test("a reader whose own clock is over budget is slow (one-thread WASM blocks the timer in the browser)", async () => {
  const late = fakeModel(async () => ({ ...yesTo(), ms: 400 }));
  const lines = ["veg burger", "zaroor bhai jaldi", "cheaper", "momos"];
  const { replies, logs } = await chat(lines, () => late);
  assert.deepEqual(replies.map(strip), (await chat(lines)).replies.map(strip));
  assert.deepEqual(logs.map((l) => (l.reader as { status: string }).status), ["slow", "slow", "slow", "off"]);
});

test("a reader yes with a place word is never a yes to the hero card", async () => {
  const always = () => fakeModel(async () => yesTo());
  for (const t of ["yes the 2nd one", "haan dusra wala"]) {
    const r = await chat(["veg burger", t], always);
    assert.ok(!(r.logs[1]!.reader as { yes?: boolean }).yes, `no reader yes for "${t}"`);
  }
});

test("a reader yes opens the bill only with a live offer, no '?', no NOT_YES veto, and no constraint in the message", async () => {
  const always = () => fakeModel(async () => yesTo());
  // Round 37 (decision 0033): an offer is made only when one card is asked about ("Shall I get it?"); "veg burger"
  // now shows six burgers and asks "Which one do you like?", which has no offer. One card on screen: the closest.
  const ONE_CARD = "veg burger under 100";
  // A phrase the rules do not read as a yes, after an offer: the reader's yes opens the bill (never pays).
  const ok = await chat([ONE_CARD, "zaroor bhai jaldi"], always);
  assert.ok(ok.replies[0]!.offer, "the first reply made an offer");
  assert.ok(ok.replies[1]!.confirmation, "the reader's yes opened the bill");
  // Without the reader, rules do not take it as a yes.
  assert.ok(!(await chat([ONE_CARD, "zaroor bhai jaldi"])).replies[1]!.confirmation);
  for (const t of ["is it good?", "haan but cheaper", "hate it", "ok but less spicy", "not this", "wait", "maybe later", "ok thanks", "zaroor bhai under 200"]) {
    const r = await chat([ONE_CARD, t], always);
    assert.ok(!r.replies[1]!.confirmation, `no bill for "${t}"`);
  }
  // Below 0.9 confidence: never.
  assert.ok(!(await chat([ONE_CARD, "zaroor bhai jaldi"], () => fakeModel(async () => yesTo(0.85)))).replies[1]!.confirmation);
  // No offer on screen (first message): never.
  assert.ok(!(await chat(["zaroor bhai jaldi"], always)).replies[0]!.confirmation);
});

test("the merge: rules win; diet only tightens; allergens are never touched; a question takes no fills", () => {
  const read = (spans: ModelRead["spans"], over: Partial<ModelRead> = {}): ModelRead => ({ intent: "refine", intentP: 0.99, flags: { correction: 0, relax_blocking: 0, question: 0 }, spans, words: [], ms: 1, ...over });
  const th = model.thresholds;
  const prevVeg: Ask = { dish: ["burger"], diet: "veg", allergens: ["peanut"] };
  // Non-veg from the reader never replaces veg; relax never touches diet.
  let m = mergeRead(parseAsk("make it", prevVeg), prevVeg, read([{ slot: "diet", words: ["non", "veg"], p: 1 }, { slot: "relax", words: ["diet"], p: 1 }]), th);
  assert.equal(m.parsed.ask.diet, "veg");
  assert.deepEqual(m.parsed.ask.allergens, ["peanut"]);
  // Veg, vegan, jain are added.
  m = mergeRead(parseAsk("hmm", {}), {}, read([{ slot: "diet", words: ["shakahari"], p: 1 }, { slot: "diet", words: ["jain"], p: 1 }]), th);
  assert.equal(m.parsed.ask.diet, "veg");
  assert.equal(m.parsed.ask.jain, true);
  // Rules win on what they read: the reader's 3.5 does not replace the rules' 4.
  m = mergeRead(parseAsk("4+ rating", {}), {}, read([{ slot: "rating", words: ["3", ".", "5"], p: 1 }]), th);
  assert.equal(m.parsed.ask.minRating, 4);
  // A gap the rules missed is filled, from the customer's own words.
  m = mergeRead(parseAsk("teen sau ke andar", {}), {}, read([{ slot: "price_total", words: ["teen", "sau"], p: 1 }]), th);
  assert.equal(m.parsed.ask.maxTotalPaise, 30000);
  // Below threshold: nothing.
  m = mergeRead(parseAsk("hmm", {}), {}, read([{ slot: "rating", words: ["4"], p: 0.1 }]), th);
  assert.equal(m.parsed.ask.minRating, undefined);
  // Words the parsers cannot read give no value (never invented).
  m = mergeRead(parseAsk("hmm", {}), {}, read([{ slot: "rating", words: ["good"], p: 1 }, { slot: "dish", words: ["xyzzy"], p: 1 }]), th);
  assert.deepEqual(m.added, []);
  // A question: no fills.
  m = mergeRead(parseAsk("hmm", {}), {}, read([{ slot: "rating", words: ["4"], p: 1 }], { intent: "question", intentP: 0.999 }), th);
  assert.deepEqual(m.added, []);
});

test("fuzz with the reader on: 300 seeded conversations, no guard break", async () => {
  const CONSTRAINTS = ["veg burger with 4 plus rating", "under 300", "within 30 min", "for 4 people", "not too spicy", "no paneer", "cheapest", "any rating is fine", "4.5+ only", "teen sau ke andar", "kuch halka", "jain thali", "pure veg", "show the closest", "that's 3.8, I said 4+"];
  const turns = await fuzz25("fixture", ["cus_demo", "cus_veg", "cus_hsr"], 300, 26, CONSTRAINTS, model);
  assert.ok(turns >= 500, `${turns} turns`);
});

test("leak check: no 6-word run shared with any sealed holdout, no quoted failure phrase in training data", () => {
  const dir = fileURLToPath(new URL("../../model/train/", import.meta.url));
  const src = readFileSync(`${dir}gen.py`, "utf8").toLowerCase();
  for (const f of ["haan bilkul, kar do", "nothing from a bakery", "above 4.5", "chicken tick a masala", "keep the chicken but make the rice veg", "go with the quickest", "date night", "egg role"]) assert.ok(!src.includes(f.replace(/"/g, "")) || /forbidden/.test(src.slice(Math.max(0, src.indexOf(f) - 400), src.indexOf(f))), `"${f}" written into gen.py outside the FORBIDDEN list`);
  const py = spawnSync("python3", ["-I", `${dir}leak_check.py`], { encoding: "utf8", env: { ...process.env, N_TRAIN: "70000" }, timeout: 170_000 });
  if (py.error) return; // No Python on this machine: the source scan above still ran.
  assert.equal(py.status, 0, `leak check failed: ${py.stdout.slice(-400)} ${py.stderr.slice(-400)}`);
  const out = JSON.parse(py.stdout.trim().split("\n").pop()!) as { holdout_overlap: number; forbidden_phrase_rows: number };
  assert.equal(out.holdout_overlap, 0);
  assert.equal(out.forbidden_phrase_rows, 0);
});
