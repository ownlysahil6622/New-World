"""Tiny DSL for menu parts. A part line: 'Name|phrase|AL|diet|jain|spice|price|extra'
AL letters (as round-22 core.py): G gluten D dairy E egg P peanut T tree_nut S soy Z sesame M mustard F fish H shellfish
diet: vg vegan, v veg, e egg, n non_veg (+ meat word in extra 'm:chicken')
jain: y / n
extra tokens (space separated):
  w:slot=id1/id2   only combine with these part ids in that slot
  x:slot=id1/id2   never combine with these part ids in that slot
  t:tag1,tag2      dish tags this part adds (breakfast, comfort, light, high_protein, party, dinner, sweet, keto)
  m:pork|beef|rawfish   needs a kitchen that already sells it
  serves:N portion:"..." (portion uses _ for spaces)  mult:1.8  kind:x course:x
"""
import re

AL = dict(G="gluten", D="dairy", E="egg", P="peanut", T="tree_nut", S="soy", Z="sesame", M="mustard", F="fish", H="shellfish")
DIETS = dict(vg="vegan", v="veg", e="egg", n="non_veg")


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower().replace("&", "and")).strip("-") or "none"


def P(line):
    f = [x.strip() for x in line.split("|")]
    f += [""] * (8 - len(f))
    name, phrase, al, diet, jain, spice, price = f[:7]
    extra = " ".join(f[7:])
    d = dict(id=slug(name) if name else "none", name=name, phrase=phrase,
             allergens=[AL[c] for c in al if c in AL], diet=DIETS[diet or "vg"], jain=(jain or "y") == "y",
             spice=int(spice or 0), price=int(float(price or 0)))
    for c in al:
        assert c in AL, (line, c)
    for tok in extra.split():
        k, _, v = tok.partition(":")
        if k in ("w", "x"):
            s, _, ids = v.partition("=")
            d.setdefault("onlyWith" if k == "w" else "never", {})[s] = ids.split("/")
        elif k == "t":
            d["tags"] = v.split(",")
        elif k == "m":
            d["needs"] = v
        elif k == "serves":
            d["serves"] = int(v)
        elif k == "mult":
            d["priceMult"] = float(v)
        elif k == "portion":
            d["portion"] = v.replace("_", " ")
        elif k in ("kind", "course", "crust", "size"):
            d[k] = v
        else:
            raise ValueError((line, tok))
    return d


def pool(text):
    return [P(l) for l in text.strip().splitlines() if l.strip() and not l.strip().startswith("#")]
