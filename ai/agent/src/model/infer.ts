// Round 26 (decision 0021): one pass of the reader with onnxruntime-web, one thread, WASM. Owner: Liang.
// onnxruntime-web is imported only when a model is loaded, so the app bundle does not carry it until chat opens.
import type { Encoded } from "./tokenize.ts";

export interface RawOut {
  intent: Float32Array;
  flags: Float32Array;
  /** [n ids x tags], row-major. */
  tags: Float32Array;
  nTags: number;
}

export interface Runner {
  run(e: Encoded): Promise<RawOut>;
}

type Ort = typeof import("onnxruntime-web");

/**
 * A session over these model bytes. In the browser `ortUrl` is the site's own copy of ort.wasm.min.mjs and
 * `wasmPaths` the folder with its .wasm, so the app bundler never sees onnxruntime (no 15 MB asset in the app
 * shell). In Node (tests, evals) the package itself is imported.
 */
export async function createRunner(bytes: Uint8Array, where: { wasmPaths?: string; ortUrl?: string } = {}): Promise<Runner> {
  const spec = where.ortUrl ?? "onnxruntime-web";
  const ort: Ort = await import(/* webpackIgnore: true */ spec);
  const { wasmPaths } = where;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  if (wasmPaths) ort.env.wasm.wasmPaths = wasmPaths;
  ort.env.logLevel = "error";
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  for (const name of ["input_ids", "attention_mask"]) if (!session.inputNames.includes(name)) throw new Error(`model has no input ${name}`);
  for (const name of ["intent", "flags", "tags"]) if (!session.outputNames.includes(name)) throw new Error(`model has no output ${name}`);
  return {
    async run(e: Encoded): Promise<RawOut> {
      const n = e.ids.length;
      const ids = new ort.Tensor("int64", BigInt64Array.from(e.ids, (x) => BigInt(x)), [1, n]);
      const mask = new ort.Tensor("int64", new BigInt64Array(n).fill(1n), [1, n]);
      const out = await session.run({ input_ids: ids, attention_mask: mask });
      const tags = out.tags!;
      return { intent: out.intent!.data as Float32Array, flags: out.flags!.data as Float32Array, tags: tags.data as Float32Array, nTags: tags.dims[2]! };
    },
  };
}
