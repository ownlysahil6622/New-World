"""Prints the 6-word shingle hashes of the reader's training text (ai/model/train, leak_check.py rules), one per line.
wishes-gen.ts --avoid-train uses it so the sealed wish holdout shares no 6-word run with training text. Owner: Werner."""
import os, sys
TRAIN = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "model", "train")
sys.path.insert(0, TRAIN)
import re
from leak_check import shingles
from gen import build
n = int(os.environ.get("N_TRAIN", "70000"))
train = [r["text"] for r in build(n, 26)[0]]
src = open(os.path.join(TRAIN, "gen.py"), encoding="utf8").read()
lits = re.findall(r'"([^"\\n]{12,})"', src)
out = set()
for t in train + lits:
    out |= shingles(t)
sys.stdout.write("\n".join(sorted(out)) + "\n")
