# The on-phone reader (round 26, decision 0021)

A small model that reads a customer message once, on the customer's phone, at ₹0. It outputs an intent, three
flags and word tags. It never writes text, a value, a dish or a ₹ amount: `ai/agent/src/ask.ts`'s own parsers turn
the tagged words into values, and the rules still pick, guard and price everything.

## Base model and licence

- **Base:** `google/electra-small-discriminator` (ELECTRA-small, 14M parameters), **Apache-2.0**.
  Weights taken from the Hugging Face hub's safetensors conversion (`refs/pr/2`), so no pickle file is ever loaded.
- Chosen by the speed gate (below): the largest pretrained base that met p95 ≤ 150 ms (throttled estimate) and the
  20 MB weight / 30 MB download caps. BERT-small (L-4, H-512) failed the size caps (28 MB int8 weights);
  BERT-mini (L-4, H-256) passed but is smaller and weaker.
- Vocabulary: the base model's own uncased WordPiece `vocab.txt` (30,522 entries), unchanged.

## What ships (`weights/`, committed, hashed names)

| File | Size |
|---|---|
| `reader-<hash>.onnx` (int8, dynamic quantisation) | 13.7 MB |
| `vocab-<hash>.txt` | 0.23 MB |
| `manifest.json` (labels, per-output thresholds, base, licence) | 2 KB |
| onnxruntime-web `ort.wasm.min.mjs` + `ort-wasm-simd-threaded.{mjs,wasm}` (copied at build time from node_modules) | 14.9 MB |
| **Total download** | **≈ 28.9 MB** (≤ 30 MB bar) |

`scripts/build-pages.mjs` copies all of it to `out/model/<hash>/` and sets `NEXT_PUBLIC_ASK_MODEL` to its manifest.
The service worker caches it cache-first under that hashed URL, in its own cache, never in the install precache.

## Outputs

- **intent:** yes, no, pick1, pick2, pick3, picklast, new_search, refine, question, other
- **flags:** correction, relax_blocking, question
- **word tags (BIO):** dish, exclude, rating, price_item, price_total, min_total, minutes, people, spice_max,
  spice_min, diet, tag, sort, count, size, relax

Input: `[CLS] message [SEP] ask … ; screen N ; offer yes|no ; bill yes|no [SEP]`, at most 64 pieces.

## Rebuild (₹0, local, Apple-silicon MPS)

```sh
cd ai/model
/opt/homebrew/bin/uv venv --python /opt/homebrew/bin/python3.13 .venv
/opt/homebrew/bin/uv pip install --system-certs --python .venv/bin/python torch transformers onnx onnxruntime onnxscript numpy
# base: config.json + vocab.txt (main) and model.safetensors (refs/pr/2) into .cache/bases/electra-small/
cd train
N_TRAIN=70000 ../.venv/bin/python gen.py ../data/gen          # data, labels by construction (~10 s)
../.venv/bin/python train.py electra-small ../data/gen ../runs/r 3   # ~3 min on MPS
../.venv/bin/python package.py electra-small ../runs/r/reader.pt     # int8 ONNX + vocab, hashed, into weights/
../.venv/bin/python calibrate.py ../data/gen                         # thresholds (97% precision on dev-A) into manifest
python3 leak_check.py                                                # counts only; 0 overlap with sealed holdouts
cd ../../agent && UPDATE_MODEL_EXPECTED=1 npm run test:model         # refresh the 50 saved outputs
```

`.venv/`, `.cache/`, `runs/` and `data/gen/` are git-ignored. Speed gate: `node --experimental-strip-types bench/speed.ts <model.onnx> <vocab.txt>`.

## Data

`train/gen.py`: a template grammar over the seed menu (3,000+ dish names, 46 kinds) × every Ask key × screen and
offer states, plus hand-written phrase banks (yes, no, picks, questions, chit-chat, corrections, relax, tempting
non-yes), a noise layer on ~35% of rows (typos, sound-alikes, Hinglish spellings, no punctuation). Labels by
construction; every span is checked to exist in its text. No sealed holdout text; the failure phrases quoted in
0019/0020 are dropped by `FORBIDDEN`. `train/leak_check.py` hashes 6-word shingles against every eval file.
