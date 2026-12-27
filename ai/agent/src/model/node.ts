// Round 26: load the committed reader from disk in Node (tests, evals). Not for the browser bundle. Owner: Liang.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadAskModel, type AskModel, type Manifest } from "./index.ts";

export const WEIGHTS_DIR = fileURLToPath(new URL("../../../model/weights/", import.meta.url));

export function ortWasmDir(): string {
  return createRequire(import.meta.url).resolve("onnxruntime-web").replace(/[^/\\]+$/, "");
}

export async function loadAskModelFromDir(dir = WEIGHTS_DIR): Promise<AskModel> {
  const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8")) as Manifest;
  return loadAskModel({ manifest, model: new Uint8Array(readFileSync(`${dir}/${manifest.model}`)), vocab: readFileSync(`${dir}/${manifest.vocab}`, "utf8"), wasmPaths: ortWasmDir() });
}

/** The same, for the test of the loader's failure paths. */
export function readWeights(dir = WEIGHTS_DIR): { manifest: Manifest; model: Uint8Array; vocab: string } {
  const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8")) as Manifest;
  return { manifest, model: new Uint8Array(readFileSync(`${dir}/${manifest.model}`)), vocab: readFileSync(`${dir}/${manifest.vocab}`, "utf8") };
}
