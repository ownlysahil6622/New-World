"""The reader: a small pretrained encoder with three heads (intent, flags, word tags). Owner: Liang.
One pass, no text generation. Shared by train.py, export.py and the speed gate."""
import os
import torch
from torch import nn
from transformers import AutoModel, AutoConfig

HERE = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault("HF_HOME", os.path.join(HERE, "..", ".cache", "hf"))

from labels import INTENTS, FLAGS, SLOTS, TAGS  # noqa: F401

# Hugging Face ids (Apache 2.0). Weights are the hub's safetensors conversions (refs/pr), assembled by fetch_base.sh
# into .cache/bases/<name>/ (config.json + vocab.txt + model.safetensors), so no pickle is ever loaded.
HF_IDS = {
    "bert-mini": "google/bert_uncased_L-4_H-256_A-4",
    "bert-small": "google/bert_uncased_L-4_H-512_A-8",
    "electra-small": "google/electra-small-discriminator",
}
BASES = {k: os.path.join(HERE, "..", ".cache", "bases", k) for k in HF_IDS}


class Reader(nn.Module):
    def __init__(self, base: str, pretrained: bool = True):
        super().__init__()
        name = BASES.get(base, base)
        self.enc = AutoModel.from_pretrained(name) if pretrained else AutoModel.from_config(AutoConfig.from_pretrained(name))
        h = self.enc.config.hidden_size
        self.drop = nn.Dropout(0.1)
        self.intent = nn.Linear(h, len(INTENTS))
        self.flags = nn.Linear(h, len(FLAGS))
        self.tags = nn.Linear(h, len(TAGS))

    def forward(self, input_ids, attention_mask):
        out = self.enc(input_ids=input_ids, attention_mask=attention_mask, token_type_ids=torch.zeros_like(input_ids))
        hs = self.drop(out.last_hidden_state)
        cls = hs[:, 0]
        return self.intent(cls), self.flags(cls), self.tags(hs)


class Exported(nn.Module):
    """What ships: probabilities, so the TypeScript side never does softmax on logits it could misread."""

    def __init__(self, reader: Reader):
        super().__init__()
        self.r = reader

    def forward(self, input_ids, attention_mask):
        i, f, t = self.r(input_ids, attention_mask)
        return torch.softmax(i, -1), torch.sigmoid(f), torch.softmax(t, -1)
