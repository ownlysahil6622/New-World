"""Per-output thresholds on dev-A for >= 97% precision; metrics on dev-B. Runs the shipped int8 ONNX (not the fp32
checkpoint), so the numbers are the ones the phone sees. Usage: calibrate.py <data_dir> [out.json]. Owner: Liang.

dev-A / dev-B: held-out generated rows (phrase banks split 85/15 by entry, never in train) plus the messages of the dev
journeys set (evals/journeys.jsonl, never sealed holdouts), split by journey: even ids dev-A, odd ids dev-B. Journey
turns carry labels already: `order` turns are yes (or a pick when they name a place), `q` turns are questions,
everything else is not a yes."""
import json, os, re, sys
import numpy as np
import onnxruntime as ort
from arch import INTENTS, FLAGS, TAGS, SLOTS
from train import encoder

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
W = os.path.join(HERE, "..", "weights")
PREC = 0.97
FLOOR = {"intent": 0.6, "flag": 0.6, "slot": 0.8}
ORD = re.compile(r"\b(first|1st|second|2nd|third|3rd|last|top|middle|bottom)\b", re.I)


def journey_rows():
    rows = {"a": [], "b": []}
    from gen import words_with_offsets
    for i, l in enumerate(open(os.path.join(ROOT, "ai", "agent", "evals", "journeys.jsonl"))):
        if not l.strip():
            continue
        j = json.loads(l)
        for t, text in enumerate(j["turns"], 1):
            if t in j.get("order", []):
                intent = "yes" if not ORD.search(text) else "pick"
            elif t in j.get("q", []):
                intent = "question"
            else:
                intent = "notyes"
            ctx = f"ask none ; screen {3 if t > 1 else 0} ; offer {'yes' if t > 1 else 'no'} ; bill no"
            rows["a" if i % 2 == 0 else "b"].append({"text": text, "ctx": ctx, "intent": intent, "words": [w for w, _ in words_with_offsets(text)], "src": "journey"})
    return rows


def run(sess, enc, rows):
    out = []
    for r in rows:
        ids, wl = enc(r["words"], r["ctx"])
        x = np.array([ids], dtype=np.int64)
        i, f, t = sess.run(["intent", "flags", "tags"], {"input_ids": x, "attention_mask": np.ones_like(x)})
        wt = {}
        for row, w in enumerate(wl):
            if w >= 0:
                k = int(t[0, row].argmax())
                wt[w] = (TAGS[k], float(t[0, row, k]))
        out.append((i[0], f[0], [wt.get(k, ("O", 1.0)) for k in range(len(r["words"]))]))
    return out


def spans(tags):
    res, cur = [], None
    for k, (tg, p) in enumerate(tags):
        if tg == "O":
            cur = None
            continue
        bi, slot = tg.split("-", 1)
        if bi == "I" and cur and cur[0] == slot:
            cur[2].append(k)
            cur[1] = min(cur[1], p)
            continue
        cur = [slot, p, [k]]
        res.append(cur)
    return [(s, p, tuple(ix)) for s, p, ix in res]


def bar(scored, floor):
    """Lowest threshold whose precision over (p >= t) is >= PREC, never below floor. scored: [(p, correct)]."""
    if not scored:
        return 0.99
    scored = sorted(scored, key=lambda x: -x[0])
    best, tp = 0.99, 0
    for n, (p, ok) in enumerate(scored, 1):
        tp += ok
        if tp / n >= PREC:
            best = p
    return round(float(max(best, floor)), 4)


def main():
    data = sys.argv[1]
    man = json.load(open(os.path.join(W, "manifest.json")))
    sess = ort.InferenceSession(os.path.join(W, man["model"]), providers=["CPUExecutionProvider"])
    enc = encoder("electra-small")
    load = lambda n: [json.loads(l) for l in open(os.path.join(data, n))]
    jr = journey_rows()
    dev_a, dev_b = load("dev_a.jsonl"), load("dev_b.jsonl")
    pa, pb = run(sess, enc, dev_a), run(sess, enc, dev_b)
    ja, jb = run(sess, enc, jr["a"]), run(sess, enc, jr["b"])
    th = {}
    for k, name in enumerate(INTENTS):
        # A reader yes or pick is only ever used with cards on screen (and a yes only with a live offer): its
        # precision is measured where it is used.
        use = (lambda r: "offer yes" in r["ctx"]) if name == "yes" else (lambda r: "screen 0" not in r["ctx"]) if name.startswith("pick") else (lambda r: True)
        sc = [(float(i[k]), r["intent"] == name) for r, (i, _, _) in zip(dev_a, pa) if int(i.argmax()) == k and use(r)]
        if name == "yes":
            sc += [(float(i[k]), r["intent"] == "yes") for r, (i, _, _) in zip(jr["a"], ja) if int(i.argmax()) == k]
        th[f"intent:{name}"] = bar(sc, FLOOR["intent"])
    for k, name in enumerate(FLAGS):
        sc = [(float(f[k]), name in r["flags"]) for r, (_, f, _) in zip(dev_a, pa) if f[k] >= 0.5]
        th[f"flag:{name}"] = bar(sc, FLOOR["flag"])
    for slot in SLOTS:
        sc = []
        for r, (_, _, tg) in zip(dev_a, pa):
            gold = set(spans([(t, 1.0) for t in r["tags"]]))
            gold = {(s, ix) for s, _, ix in gold}
            for s, p, ix in spans(tg):
                if s == slot:
                    sc.append((p, (s, ix) in gold))
        th[f"slot:{slot}"] = bar(sc, FLOOR["slot"])
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..", "data", "thresholds.json")
    json.dump(th, open(out, "w"), indent=1)
    # The shipped manifest carries the thresholds of the model it names.
    man["thresholds"] = th
    json.dump(man, open(os.path.join(W, "manifest.json"), "w"), indent=1)

    # dev-B report, at the thresholds.
    rep = {}
    for k, name in enumerate(INTENTS):
        t = th[f"intent:{name}"] if name != "yes" else max(0.9, th["intent:yes"])
        use = (lambda r: "offer yes" in r["ctx"]) if name == "yes" else (lambda r: "screen 0" not in r["ctx"]) if name.startswith("pick") else (lambda r: True)
        pred = [int(i.argmax()) == k and i[k] >= t and use(r) for r, (i, _, _) in zip(dev_b, pb)]
        gold = [r["intent"] == name and use(r) for r in dev_b]
        tp = sum(p and g for p, g in zip(pred, gold))
        rep[name] = {"p": round(tp / max(sum(pred), 1), 3), "r": round(tp / max(sum(gold), 1), 3), "n": sum(gold)}
    for k, name in enumerate(FLAGS):
        pred = [f[k] >= th[f"flag:{name}"] for _, f, _ in pb]
        gold = [name in r["flags"] for r in dev_b]
        tp = sum(p and g for p, g in zip(pred, gold))
        rep[f"flag:{name}"] = {"p": round(tp / max(sum(pred), 1), 3), "r": round(tp / max(sum(gold), 1), 3), "n": sum(gold)}
    for slot in SLOTS:
        tp = fp = fn = 0
        for r, (_, _, tg) in zip(dev_b, pb):
            gold = {(s, ix) for s, _, ix in spans([(t, 1.0) for t in r["tags"]]) if s == slot}
            pred = {(s, ix) for s, p, ix in spans(tg) if s == slot and p >= th[f"slot:{slot}"]}
            tp += len(gold & pred); fp += len(pred - gold); fn += len(gold - pred)
        rep[f"slot:{slot}"] = {"p": round(tp / max(tp + fp, 1), 3), "r": round(tp / max(tp + fn, 1), 3), "n": tp + fn}
    # Journeys dev-B: the yes head on real scripted turns (and false yes on everything that is not one).
    ty = max(0.9, th["intent:yes"])
    yes_pred = [int(i.argmax()) == 0 and i[0] >= ty for i, _, _ in jb]
    gold = [r["intent"] == "yes" for r in jr["b"]]
    tp = sum(p and g for p, g in zip(yes_pred, gold))
    rep["journeys_devB_yes"] = {"p": round(tp / max(sum(yes_pred), 1), 3), "r": round(tp / max(sum(gold), 1), 3), "n": sum(gold), "false_yes": int(sum(bool(p) and not g for p, g in zip(yes_pred, gold))), "turns": len(gold)}
    print(json.dumps({"thresholds": th, "devB": rep}, default=lambda o: o.item() if hasattr(o, "item") else str(o)))


if __name__ == "__main__":
    main()
