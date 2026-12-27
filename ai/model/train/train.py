"""Train the reader on MPS. Usage: train.py <base> <data_dir> <out_dir> [epochs]. Owner: Liang."""
import json, os, sys, time, random
import torch
from torch import nn
import unicodedata
from gen import words_with_offsets
from arch import Reader, INTENTS, FLAGS, TAGS, BASES

MAX = 64
TAG_ID = {t: i for i, t in enumerate(TAGS)}


def encoder(base):
    vocab = {}
    for i, w in enumerate(open(os.path.join(BASES[base], "vocab.txt"), encoding="utf8").read().split("\n")):
        if w and w not in vocab:
            vocab[w] = i
    CLS, SEP, UNK = vocab["[CLS]"], vocab["[SEP]"], vocab["[UNK]"]

    def norm(w):
        return "".join(c for c in unicodedata.normalize("NFD", w.lower()) if unicodedata.category(c) != "Mn")

    def pieces(w):
        """Greedy longest-match WordPiece (tokenize.ts wordPieces)."""
        w = norm(w)
        if not w:
            return []
        if len(w) > 100:
            return [UNK]
        out, s = [], 0
        while s < len(w):
            e, hit = len(w), None
            while s < e:
                sub = ("##" if s else "") + w[s:e]
                if sub in vocab:
                    hit = vocab[sub]
                    break
                e -= 1
            if hit is None:
                return [UNK]
            out.append(hit)
            s = e
        return out

    def enc(words, ctx):
        """[CLS] message pieces [SEP] context pieces [SEP]; a label on each word's first piece only (as tokenize.ts)."""
        ids, labs, first = [CLS], [-100], []
        ctx_ids = [i for w, _ in words_with_offsets(ctx) for i in pieces(w)][:24]
        room = MAX - 3 - len(ctx_ids)
        for wi, w in enumerate(words):
            p = pieces(w) or [UNK]
            if len(ids) - 1 + len(p) > room:
                break
            first.append(len(ids))
            ids += p
            labs += [wi] + [-100] * (len(p) - 1)
        ids += [SEP] + ctx_ids + [SEP]
        labs += [-100] * (len(ctx_ids) + 2)
        return ids, labs
    return enc


def load(path, enc):
    rows = []
    for l in open(path):
        r = json.loads(l)
        ids, wl = enc(r["words"], r["ctx"])
        tags = [TAG_ID[r["tags"][w]] if w >= 0 else -100 for w in wl]
        rows.append((ids, INTENTS.index(r["intent"]), [1.0 if f in r["flags"] else 0.0 for f in FLAGS], tags))
    return rows


def batches(rows, bs, shuffle):
    idx = list(range(len(rows)))
    if shuffle:
        random.shuffle(idx)
    for i in range(0, len(idx), bs):
        b = [rows[j] for j in idx[i:i + bs]]
        L = max(len(x[0]) for x in b)
        ids = torch.zeros(len(b), L, dtype=torch.long)
        mask = torch.zeros(len(b), L, dtype=torch.long)
        tags = torch.full((len(b), L), -100, dtype=torch.long)
        for k, (x, _, _, t) in enumerate(b):
            ids[k, :len(x)] = torch.tensor(x)
            mask[k, :len(x)] = 1
            tags[k, :len(t)] = torch.tensor(t)
        yield ids, mask, torch.tensor([x[1] for x in b]), torch.tensor([x[2] for x in b]), tags


def evaluate(model, rows, dev):
    model.eval()
    ok_i = n = 0
    tp = fp = fn = 0
    with torch.no_grad():
        for ids, mask, yi, yf, yt in batches(rows, 256, False):
            i, f, t = model(ids.to(dev), mask.to(dev))
            ok_i += (i.argmax(-1).cpu() == yi).sum().item()
            n += len(yi)
            pt = t.argmax(-1).cpu()
            m = yt != -100
            tp += ((pt == yt) & m & (yt != 0)).sum().item()
            fp += ((pt != yt) & m & (pt != 0)).sum().item()
            fn += ((pt != yt) & m & (yt != 0)).sum().item()
    model.train()
    return {"intent_acc": round(ok_i / max(n, 1), 4), "tag_p": round(tp / max(tp + fp, 1), 4), "tag_r": round(tp / max(tp + fn, 1), 4)}


def main():
    base, data, out = sys.argv[1], sys.argv[2], sys.argv[3]
    epochs = int(sys.argv[4]) if len(sys.argv) > 4 else 3
    random.seed(26)
    torch.manual_seed(26)
    enc = encoder(base)
    train = load(os.path.join(data, "train.jsonl"), enc)
    dev_a = load(os.path.join(data, "dev_a.jsonl"), enc)
    dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    model = Reader(base).to(dev)
    opt = torch.optim.AdamW(model.parameters(), lr=float(os.environ.get("LR", "2e-4")), weight_decay=0.01)
    steps = epochs * ((len(train) + 63) // 64)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=opt.param_groups[0]["lr"], total_steps=steps, pct_start=0.1)
    ce = nn.CrossEntropyLoss(ignore_index=-100)
    bce = nn.BCEWithLogitsLoss()
    t0 = time.time()
    for ep in range(epochs):
        tot = 0.0
        for k, (ids, mask, yi, yf, yt) in enumerate(batches(train, 64, True)):
            i, f, t = model(ids.to(dev), mask.to(dev))
            loss = ce(i, yi.to(dev)) + bce(f, yf.to(dev)) + ce(t.reshape(-1, t.shape[-1]), yt.to(dev).reshape(-1))
            opt.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            tot += loss.item()
        print(json.dumps({"epoch": ep + 1, "loss": round(tot / (k + 1), 4), "dev_a": evaluate(model, dev_a, dev), "sec": round(time.time() - t0)}), flush=True)
    os.makedirs(out, exist_ok=True)
    torch.save(model.cpu().state_dict(), os.path.join(out, "reader.pt"))


if __name__ == "__main__":
    main()
