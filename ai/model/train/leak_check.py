"""Leak check (decision 0021): no training text may share a 6-word run with any eval file, sealed holdouts included,
and none of the quoted failure phrases may appear. Prints COUNTS ONLY: never a line of a sealed file.
Usage: python3 leak_check.py [train.jsonl]   (default: regenerates the training set from gen.py, seed 26)
Exit 1 when any holdout overlap or forbidden phrase is found. Plain Python, no packages. Owner: Liang."""
import glob, hashlib, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)


def words(t):
    return re.findall(r"[a-z0-9]+", t.lower().replace("'", "").replace("\u2019", ""))


def shingles(t, n=6):
    w = words(t)
    return {hashlib.sha1(" ".join(w[i:i + n]).encode()).hexdigest()[:16] for i in range(len(w) - n + 1)}


def strings_in(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from strings_in(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from strings_in(v)


def eval_texts(path):
    raw = open(path, encoding="utf8").read()
    if path.endswith(".jsonl"):
        for l in raw.splitlines():
            if l.strip():
                try:
                    yield from strings_in(json.loads(l))
                except json.JSONDecodeError:
                    yield l
    elif path.endswith(".json"):
        yield from strings_in(json.loads(raw))
    else:
        yield raw


def main():
    from gen import FORBIDDEN, build
    if len(sys.argv) > 1:
        train = [json.loads(l)["text"] for l in open(sys.argv[1], encoding="utf8")]
    else:
        n = int(os.environ.get("N_TRAIN", "70000"))
        train = [r["text"] for r in build(n, 26)[0]]
    # The hand-written banks in gen.py count as training text too.
    src = open(os.path.join(HERE, "gen.py"), encoding="utf8").read()
    lits = re.findall(r'"([^"\\n]{12,})"', src)
    train_sh = set()
    for t in train + lits:
        train_sh |= shingles(t)
    forbidden = sum(1 for t in train if any(f in t.lower() for f in FORBIDDEN))
    ev = os.path.join(ROOT, "ai", "agent", "evals")
    report, bad = {}, forbidden > 0
    for path in sorted(glob.glob(os.path.join(ev, "*.json*")) + glob.glob(os.path.join(ev, "*.md"))):
        name = os.path.basename(path)
        if name == "false-yes.jsonl":
            continue
        hits = 0
        for t in eval_texts(path):
            hits += len(shingles(t) & train_sh)
        report[name] = hits
        if "holdout" in name and hits:
            bad = True
    print(json.dumps({"train_rows": len(train), "train_shingles": len(train_sh), "forbidden_phrase_rows": forbidden,
                      "overlap_shingles_by_eval_file": report, "holdout_overlap": sum(v for k, v in report.items() if "holdout" in k)}))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
