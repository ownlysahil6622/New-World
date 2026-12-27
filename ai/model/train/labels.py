"""The reader's outputs (no torch here, so gen.py and leak_check.py run on plain Python)."""
INTENTS = ["yes", "no", "pick1", "pick2", "pick3", "picklast", "new_search", "refine", "question", "other"]
FLAGS = ["correction", "relax_blocking", "question"]
# Word tags (BIO). Each is something decode.ts can turn into an Ask op with ask.ts's own parsers.
SLOTS = ["dish", "exclude", "rating", "price_item", "price_total", "min_total", "minutes", "people",
         "spice_max", "spice_min", "diet", "tag", "sort", "count", "size", "relax"]
TAGS = ["O"] + [f"{p}-{s}" for s in SLOTS for p in ("B", "I")]
