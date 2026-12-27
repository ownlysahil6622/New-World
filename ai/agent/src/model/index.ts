// Round 26 (decision 0021): the on-phone reader. Owner: Liang.
// A small pretrained encoder (ELECTRA-small, Apache-2.0), int8, run by onnxruntime-web on one thread. It reads a
// message once and says: an intent, three flags, and which words are a dish, a number and so on. It never writes
// text, a value, a dish or a ₹ amount. Rules first; merge.ts fills only what the rules missed.
import type { Ask } from "../ask.ts";
import { createRunner, type Runner } from "./infer.ts";
import { bar, type ModelRead, type Thresholds } from "./merge.ts";
import { spansOf } from "./decode.ts";
import { encode, readVocab, type Vocab } from "./tokenize.ts";

export { mergeRead, modelQuestion, bar, type ModelRead, type Thresholds, type Merged } from "./merge.ts";

export interface Manifest {
  version: number;
  base: string;
  licence: string;
  model: string;
  vocab: string;
  maxLen: number;
  intents: string[];
  flags: string[];
  tags: string[];
  thresholds: Thresholds;
}

/** What is on screen when the message comes in. */
export interface ScreenCtx {
  cards: number;
  offer: boolean;
  bill: boolean;
}

export interface AskModel {
  read(text: string, prevAsk: Ask | undefined, screen: ScreenCtx): Promise<ModelRead>;
  thresholds: Thresholds;
  manifest: Manifest;
}

/** The Ask so far in a few words, as the training contexts say it ("burger veg rating 4 under 300"). */
export function askWords(a: Ask | undefined): string {
  if (!a) return "none";
  const w: string[] = [...(a.dish ?? [])];
  if (a.diet === "veg" || a.vegan || a.jain) w.push(a.jain ? "jain" : a.vegan ? "vegan" : "veg");
  if (a.minRating !== undefined) w.push(`rating ${a.minRating}`);
  if (a.maxTotalPaise !== undefined) w.push(`under ${Math.round(a.maxTotalPaise / 100)}`);
  if (a.maxMinutes !== undefined) w.push(`${a.maxMinutes} min`);
  if (a.people !== undefined) w.push(`for ${a.people}`);
  if (a.spiceMax !== undefined) w.push("mild");
  if (a.spiceMin !== undefined) w.push("spicy");
  if (a.sort) w.push(a.sort);
  return w.slice(0, 8).join(" ") || "none";
}

export function contextOf(a: Ask | undefined, s: ScreenCtx): string {
  return `ask ${askWords(a)} ; screen ${Math.min(3, Math.max(0, s.cards))} ; offer ${s.offer ? "yes" : "no"} ; bill ${s.bill ? "yes" : "no"}`;
}

function checkManifest(m: Manifest): Manifest {
  if (!m || m.version !== 1 || !Array.isArray(m.intents) || !Array.isArray(m.flags) || !Array.isArray(m.tags) || !m.tags.length || m.tags[0] !== "O") throw new Error("bad model manifest");
  for (const f of ["correction", "relax_blocking", "question"]) if (!m.flags.includes(f)) throw new Error(`manifest has no flag ${f}`);
  return { ...m, thresholds: m.thresholds && typeof m.thresholds === "object" ? m.thresholds : {} };
}

/** Builds an AskModel from its parts. Throws on anything malformed: the caller falls back to rules. */
export async function loadAskModel(src: { manifest: Manifest; model: Uint8Array; vocab: string; wasmPaths?: string; ortUrl?: string }): Promise<AskModel> {
  const manifest = checkManifest(src.manifest);
  if (!src.model?.byteLength) throw new Error("empty model file");
  const vocab: Vocab = readVocab(src.vocab);
  const runner: Runner = await createRunner(src.model, { wasmPaths: src.wasmPaths, ortUrl: src.ortUrl });
  const th = manifest.thresholds;
  const model: AskModel = {
    manifest,
    thresholds: th,
    async read(text, prevAsk, screen) {
      const t0 = performance.now();
      const e = encode(contextOf(prevAsk, screen), text.slice(0, 400), vocab, manifest.maxLen || 64);
      const out = await runner.run(e);
      if (out.intent.length !== manifest.intents.length || out.flags.length !== manifest.flags.length || out.nTags !== manifest.tags.length) throw new Error("model output does not match its manifest");
      let best = 0;
      for (let i = 1; i < out.intent.length; i++) if (out.intent[i]! > out.intent[best]!) best = i;
      const flag = (n: string) => out.flags[manifest.flags.indexOf(n)] ?? 0;
      const tags: Array<{ tag: string; p: number }> = [];
      e.wordOf.forEach((w, row) => {
        if (w < 0) return;
        let k = 0;
        for (let j = 1; j < out.nTags; j++) if (out.tags[row * out.nTags + j]! > out.tags[row * out.nTags + k]!) k = j;
        tags[w] = { tag: manifest.tags[k]!, p: out.tags[row * out.nTags + k]! };
      });
      const probs = [out.intent[best]!, flag("correction"), flag("relax_blocking"), flag("question"), ...tags.map((x) => x.p)];
      if (probs.some((p) => !Number.isFinite(p) || p < 0 || p > 1.0001)) throw new Error("model output is not a probability");
      return {
        intent: manifest.intents[best]!,
        intentP: out.intent[best]!,
        flags: { correction: flag("correction"), relax_blocking: flag("relax_blocking"), question: flag("question") },
        spans: spansOf(e.words, tags),
        words: e.words,
        ms: performance.now() - t0,
      };
    },
  };
  // Review (Carmack): one warm-up pass at load, so the customer's first message is not the slow cold run
  // (and a model that cannot run at all fails here, where the caller keeps rules on).
  await model.read("hi", undefined, { cards: 0, offer: false, bill: false });
  return model;
}

/**
 * For the app (Guillermo): load from the site when chat opens. `manifestUrl` is process.env.NEXT_PUBLIC_ASK_MODEL
 * (e.g. "/New-World/model/3f9c0a1b2c4d/manifest.json"); the weights, vocab, ort.wasm.min.mjs and ort's .wasm sit in
 * the same hashed folder. Throws on any failure: keep rules on.
 */
export async function loadAskModelFromUrl(manifestUrl: string, fetcher: typeof fetch = fetch): Promise<AskModel> {
  const base = manifestUrl.replace(/[^/]*$/, "");
  const get = async (u: string) => {
    const r = await fetcher(u);
    if (!r.ok) throw new Error(`${u}: ${r.status}`);
    return r;
  };
  const manifest = (await (await get(manifestUrl)).json()) as Manifest;
  const [model, vocab] = await Promise.all([get(base + manifest.model).then((r) => r.arrayBuffer()), get(base + manifest.vocab).then((r) => r.text())]);
  return loadAskModel({ manifest, model: new Uint8Array(model), vocab, wasmPaths: base, ortUrl: new URL(`${base}ort.wasm.min.mjs`, globalThis.location?.href ?? "http://localhost/").href });
}

export { bar as threshold };
