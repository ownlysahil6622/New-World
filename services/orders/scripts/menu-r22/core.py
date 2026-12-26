"""Round 22 core: food components, dish assembly and the food-truth lint.

A dish is never typed by hand. It is assembled from components, and each component declares
what it contains. The dish's allergens are the union of its components; its diet is the
strictest one all of them allow (vegan < veg < egg < non-veg); it is Jain only when it is built
as a Jain variant AND every component is Jain-safe. The lint below then re-reads the dish name and
description and fails if a word there (paneer, prawn, soy sauce ...) is not backed by a declared
allergen or diet, so a component with a missing allergen cannot slip through.
"""
import re, hashlib, random

AL = dict(G="gluten", D="dairy", E="egg", P="peanut", T="tree_nut", S="soy", Z="sesame", M="mustard", F="fish", H="shellfish")
ORDER = ["gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish"]
DIET_RANK = {"vegan": 0, "veg": 1, "egg": 2, "nonveg": 3}
DIET_OUT = {0: "veg", 1: "veg", 2: "egg", 3: "non_veg"}


class C:
    """A food component. al: allergen letters (see AL). diet: vegan|veg|egg|nonveg.
    jain: safe for Jain food (no onion, garlic, potato, roots, mushroom, honey)."""

    def __init__(self, name, desc="", al="", diet="vegan", jain=False, price=0, spice=0, **kw):
        self.name, self.desc, self.price, self.spice = name, desc, price, spice
        self.al = {AL[x] for x in al if x in AL}
        bad = [x for x in al if x not in AL and x not in ", "]
        assert not bad, (name, bad)
        assert diet in DIET_RANK, (name, diet)
        self.diet, self.jain = diet, jain
        self.kw = kw

    def __getattr__(self, k):
        try:
            return self.__dict__["kw"][k]
        except KeyError:
            raise AttributeError(k)

    def __repr__(self):
        return f"C({self.name!r})"


def rng(key):
    return random.Random(int(hashlib.sha256(key.encode()).hexdigest()[:16], 16))


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower().replace("&", "and")).strip("-")


def rupees(x):
    """Menu-style price: nearest 10, never below 40."""
    return max(40, int(round(x / 10.0)) * 10)


def dish(kind, name, desc, parts, price, course, serves=1, spice=None, tags=(), portion=None, jain=False, **extra):
    """Assemble one dish dict from components. extra: variant fields (style, crust, size, weightG)."""
    parts = [p for p in parts if p is not None]
    al = set().union(*[p.al for p in parts]) if parts else set()
    rank = max([DIET_RANK[p.diet] for p in parts] or [0])
    vegan = rank == 0
    if jain:
        assert rank <= 1, (name, "jain but not veg")
        unsafe = [p.name for p in parts if not p.jain]
        assert not unsafe, (name, "jain dish with non-jain components", unsafe)
    tg = list(dict.fromkeys(tags))
    if vegan and "vegan" not in tg:
        tg.append("vegan")
    if jain and "jain" not in tg:
        tg.append("jain")
    if spice is None:
        spice = min(4, max([p.spice for p in parts] or [0]))
    d = dict(name=name, description=desc, priceRupees=rupees(price), diet=DIET_OUT[rank], jain=bool(jain),
             spiceLevel=int(spice), allergens=al, serves=int(serves), course=course, tags=tg,
             photo=dict(placeholder=True, alt=name), available=True)
    if portion:
        d["portion"] = portion
    d["kind"] = kind
    for k, v in extra.items():
        if v is not None:
            d[k] = v
    return d


# ---------- The food-truth lint (same words as services/orders/test/seed-lint.test.ts) ----------
KW = {
    "dairy": r"paneer|ghee|butter|buttery|buttermilk|cream|creamy|cheese|cheesy|curd|dahi|milk|milky|milkshake|khoa|khoya|mawa|malai|yoghurt|yogurt|lassi|raita|kulfi|rabri|rasmalai|shrikhand|kheer|mozzarella|chhena|labneh|chaas",
    "gluten": r"naan|roti|rotis|paratha|parathas|parotta|maida|wheat|bread|breads|breadcrumbs?|buns?|pasta|noodles?|rava|sooji|suji|semolina|chapati|kulcha|bhatura|puris?|pooris?|pav|pao|samosas?|kachori|momos?|croissants?|waffles?|pizza|burgers?|sandwich(es)?|cookies?|brownies?|vermicelli|soy sauce|pita|tortillas?|luchis?|biscuits?|ramen|udon|gyoza|tempura|panko|bulgur",
    "tree_nut": r"cashews?|kaju|almonds?|badam|pistachios?|pista|walnuts?|hazelnuts?|pecans?|pine nuts?|macadamia",
    "peanut": r"peanuts?|groundnuts?|moongphali|satay",
    "egg": r"eggs?|anda|omelettes?|mayo|mayonnaise|meringue",
    "sesame": r"sesame|til|tahini|hummus",
    "soy": r"soy|soya|tofu|edamame|miso",
    "mustard": r"mustard|kasundi|shorshe",
    "fish": r"fish|anchov(y|ies)|tuna|salmon|basa|surmai|pomfret|bangda|mackerel|karimeen|rawas|ilish|hilsa|rohu|bhetki|sardines?|nethili|kingfish|seer|bombil|dashi",
    "shellfish": r"prawns?|shrimps?|crabs?|lobsters?|squid|calamari|clams?|mussels?|oysters?|chingri",
}
MEAT = r"chicken|mutton|lamb|fish|prawns?|crabs?|pork|beef|keema|kheema|bacon|ham|salami|pepperoni|chorizo|sausages?|duck|turkey|gosht|murgh|tuna|salmon|squid|calamari|shrimps?|lobsters?|clams?|mussels?|anchov(y|ies)|rohu|bhetki|ilish|hilsa|kingfish|pomfret|surmai|bangda|mackerel|bombil|karimeen|nethili|seer|mangsho|meat|ribs"
NOT = [("gluten", r"\b(akki|ragi|jolada|rice) roti\b|\bjowar rotis?\b|\brice (noodles?|vermicelli|paper)\b|\bbun (bo hue|cha)\b|\bgluten-free\b"),
       ("dairy", r"\b(coconut|oat|almond|soy)[ -](milk|cream)\b|\b(peanut|cocoa) butter\b|\bdairy-free\b"),
       ("egg", r"\beggless ((mint|chipotle|garlic) )?(mayo|sauce)\b|\beggless\b|\begg-free\b|\bvegan mayo\b"),
       ("tree_nut", r"\b(nut|cashew)-free\b")]
JAIN_BAD = r"onions?|garlic|potato(es)?|aloo|carrots?|beetroot|radish|ginger|sweet potato|yam|arbi|turnip|mushrooms?|honey"
JAIN_NEG = r"\b(no|without|free of)\s+((onions?|garlic|ginger|potato(es)?|root vegetables?|mushrooms?)(\s*(,|or|and|,\s*or)\s*)?)+"
OFFER = r"\b(offers?|discounts?|coupons?|bogo|buy one get one|cashback)\b|% off"
FRIED_HEAVY = r"\bfried\b|crispy|tempura|cheese burst|cheese-burst|four cheese|loaded"


def kw_allergens(text):
    out = set()
    for a, pat in KW.items():
        t = text
        for na, np in NOT:
            if na == a:
                t = re.sub(np, " ", t, flags=re.I)
        if re.search(r"\b(" + pat + r")\b", t, re.I):
            out.add(a)
    return out


def lint(d, where):
    """Problems with one generated dish; empty means it is honest."""
    errs = []
    w = f"{where} {d['name']}"
    text = d["name"] + " " + d["description"]
    miss = kw_allergens(text) - d["allergens"]
    if miss:
        errs.append(f"{w}: text names {sorted(miss)} but components do not declare it")
    m = re.search(r"\b(" + MEAT + r")\b", text, re.I)
    if m and d["diet"] != "non_veg":
        errs.append(f"{w}: says '{m.group(0)}' but diet {d['diet']}")
    if d["diet"] == "non_veg" and not m:
        errs.append(f"{w}: non_veg but the name/description never says what meat")
    if ({"fish", "shellfish"} & d["allergens"]) and d["diet"] != "non_veg":
        errs.append(f"{w}: fish allergen but not non_veg")
    if "egg" in d["allergens"] and d["diet"] == "veg":
        errs.append(f"{w}: egg allergen but veg")
    if re.search(r"\beggless\b", d["name"], re.I) and "egg" in d["allergens"]:
        errs.append(f"{w}: named eggless but has egg")
    if d["jain"]:
        t2 = re.sub(JAIN_NEG, " ", text, flags=re.I)
        b = re.search(r"\b(" + JAIN_BAD + r")\b", t2, re.I)
        if b:
            errs.append(f"{w}: jain but mentions {b.group(0)}")
    if re.search(OFFER, text, re.I):
        errs.append(f"{w}: offer text")
    if not 1 <= len(d["description"]) <= 160:
        errs.append(f"{w}: description {len(d['description'])} chars")
    if "light" in d["tags"]:
        if d["serves"] > 2 or "party" in d["tags"] or re.search(FRIED_HEAVY, d["name"], re.I):
            errs.append(f"{w}: tagged light but is not")
        if d["kind"] in ("cake", "pastry", "cheesecake", "brownie", "pizza"):
            errs.append(f"{w}: {d['kind']} tagged light")
    if not 40 <= d["priceRupees"] <= 3000:
        errs.append(f"{w}: price {d['priceRupees']}")
    return errs


def cap(s):
    """Sentence-case the first letter only."""
    return s[:1].upper() + s[1:]


def join_and(xs):
    xs = [x for x in xs if x]
    if len(xs) <= 1:
        return "".join(xs)
    return ", ".join(xs[:-1]) + " and " + xs[-1]


def fit(desc, *extras):
    """Add optional sentences to a description while it stays within 160 characters."""
    for e in extras:
        if e and len(desc) + 1 + len(e) <= 160:
            desc = desc + " " + e
    return desc
