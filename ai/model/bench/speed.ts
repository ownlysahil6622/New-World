// Speed gate (decision 0021): one thread, onnxruntime-web WASM, in Node. Per message, tokenization included,
// ≤ 64 tokens. Usage: node --experimental-strip-types bench/speed.ts <model.onnx> <vocab.txt> [n]
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import * as ort from "onnxruntime-web";
import { readVocab, encode } from "../../agent/src/model/tokenize.ts";

const [modelPath, vocabPath, nArg] = process.argv.slice(2);
const n = Number(nArg ?? 300);
const req = createRequire(import.meta.url);
const dist = req.resolve("onnxruntime-web").replace(/[^/]+$/, "");
ort.env.wasm.numThreads = 1;
ort.env.wasm.simd = true;
ort.env.wasm.wasmPaths = dist;
const v = readVocab(readFileSync(vocabPath!, "utf8"));
const s = await ort.InferenceSession.create(new Uint8Array(readFileSync(modelPath!)), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
const msgs = [
  "haan theek hai order kar do",
  "veg burger with 4 plus rating under 300 rupees delivered in 30 min",
  "no not that one, the second, but make it less spicy and for 4 people please, my mom is jain so no onion garlic",
  "is it spicy",
  "something light and healthy, high protein, not too expensive, maybe a salad or a bowl, nothing fried, around 250 all in, quick delivery would be great because I'm in a rush",
];
const ctx = "[ASK] dish burger diet veg rating 4 [SCREEN] 3 cards [OFFER] yes";
const times: number[] = [];
for (let i = 0; i < n + 20; i++) {
  const t0 = performance.now();
  const e = encode(ctx, msgs[i % msgs.length]!, v, 64);
  const L = e.ids.length;
  const ids = new ort.Tensor("int64", BigInt64Array.from(e.ids.map(BigInt)), [1, L]);
  const mask = new ort.Tensor("int64", BigInt64Array.from(e.ids.map(() => 1n)), [1, L]);
  await s.run({ input_ids: ids, attention_mask: mask });
  if (i >= 20) times.push(performance.now() - t0);
}
times.sort((a, b) => a - b);
const p = (q: number) => times[Math.min(times.length - 1, Math.floor(q * times.length))]!.toFixed(1);
console.log(JSON.stringify({ model: modelPath, kb: Math.round(statSync(modelPath!).size / 1024), p50: p(0.5), p95: p(0.95), max: times.at(-1)!.toFixed(1) }));
