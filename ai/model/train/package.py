"""Export the trained reader to int8 ONNX with hashed file names in ai/model/weights/, plus vocab and manifest.json.
Usage: package.py <base> <checkpoint.pt> [thresholds.json]. Owner: Liang."""
import hashlib, json, os, shutil, sys
from arch import BASES, HF_IDS, INTENTS, FLAGS, TAGS
from export import export

HERE = os.path.dirname(os.path.abspath(__file__))
W = os.path.join(HERE, "..", "weights")


def h8(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()[:10]


def main():
    base, ckpt = sys.argv[1], sys.argv[2]
    th_path = sys.argv[3] if len(sys.argv) > 3 else None
    os.makedirs(W, exist_ok=True)
    old = json.load(open(os.path.join(W, "manifest.json"))) if os.path.exists(os.path.join(W, "manifest.json")) else {}
    tmp = os.path.join(W, "_reader.onnx")
    export(base, tmp, ckpt)
    model = f"reader-{h8(tmp)}.onnx"
    vocab_src = os.path.join(BASES[base], "vocab.txt")
    vocab = f"vocab-{h8(vocab_src)}.txt"
    for f in os.listdir(W):
        if (f.startswith("reader-") and f != model) or (f.startswith("vocab-") and f != vocab):
            os.remove(os.path.join(W, f))
    os.replace(tmp, os.path.join(W, model))
    shutil.copyfile(vocab_src, os.path.join(W, vocab))
    th = json.load(open(th_path)) if th_path else old.get("thresholds", {})
    man = {"version": 1, "base": HF_IDS[base], "licence": "Apache-2.0", "model": model, "vocab": vocab, "maxLen": 64,
           "intents": INTENTS, "flags": FLAGS, "tags": TAGS, "thresholds": th}
    json.dump(man, open(os.path.join(W, "manifest.json"), "w"), indent=1)
    print(json.dumps({k: man[k] for k in ("model", "vocab")}), os.path.getsize(os.path.join(W, model)) // 1024, "KB")


if __name__ == "__main__":
    main()
