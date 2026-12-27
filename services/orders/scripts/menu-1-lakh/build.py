"""Menu 1 lakh: food parts for 100,000 new dishes across the existing 148 Koramangala kitchens (no new kitchens).

Owner: Jose (food). Design note: docs/design/0021-menu-1-lakh.md
  python3 services/orders/scripts/menu-1-lakh/build.py            # dry run: counts per cuisine family and per kitchen
  python3 services/orders/scripts/menu-1-lakh/build.py --write    # writes services/orders/seed/recipes/menu-1-lakh.json
This does NOT touch restaurants.json. It enumerates every dish the parts can make, lints each one with the
round-22 food-truth lint (menu-r22/core.py), and plans how many new dishes each kitchen gets.
"""
import json, re, sys, os, itertools, collections, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "../menu-r22"))
import core
from fam_india import F as F1
from fam_india2 import F as F2
from fam_world import F as F3
from fam_west import F as F4
from fam_sweet import F as F5

ROOT = os.path.abspath(os.path.join(HERE, "../../../.."))
FAM = {**F1, **F2, **F3, **F4, **F5}
import fam_more
fam_more.extend(FAM)
fam_more.extend2(FAM)
RANK = {"vegan": 0, "veg": 1, "egg": 2, "non_veg": 3}
OUT = {0: "veg", 1: "veg", 2: "egg", 3: "non_veg"}

# ---------------------------------------------------------------- cuisine tag -> families
TAG = {
    "south indian": ["south_tiffin"], "udupi": ["south_tiffin"], "karnataka": ["south_tiffin", "south_meals"], "dosa": ["south_tiffin"],
    "davangere": ["south_tiffin"], "tiffin": ["south_tiffin"], "millet": ["south_tiffin", "bowls_salads"], "rice bowls": ["south_tiffin"],
    "chettinad": ["south_meals"], "tamil": ["south_meals", "south_tiffin"], "andhra": ["south_meals"], "kerala": ["south_meals", "coastal"],
    "military hotel": ["south_meals", "biryani"], "meals": ["south_meals"],
    "mangalorean": ["coastal"], "coastal": ["coastal"], "seafood": ["coastal"], "goan": ["coastal"], "konkani": ["coastal"], "malvani": ["coastal"],
    "sri lankan": ["coastal", "pan_asian"],
    "north indian": ["north_indian"], "punjabi": ["north_indian", "parathas"], "mughlai": ["north_indian", "kebabs"], "homestyle": [],
    "amritsari": ["north_indian", "parathas"], "thali": [], "late night": [],
    "kebabs": ["kebabs"], "awadhi": ["kebabs", "biryani"], "lucknowi": ["kebabs", "biryani"], "kashmiri": ["kebabs", "north_indian"], "grill": ["kebabs", "middle_eastern"],
    "biryani": ["biryani"], "hyderabadi": ["biryani", "kebabs"], "ambur": ["biryani"], "mandi": ["biryani"], "arabian": ["biryani", "middle_eastern"],
    "parathas": ["parathas"], "rolls": ["rolls"], "kolkata": ["rolls", "east"], "mumbai": ["street", "rolls"],
    "street food": ["street"], "street-food": ["street"], "chaat": ["street"], "snacks": [], "indori": ["street"], "maharashtrian": ["west", "street"],
    "gujarati": ["west"], "rajasthani": ["west"], "jain": ["west"],
    "bengali": ["east"], "bihari": ["east"], "odia": ["east"], "assamese": ["east", "momos_himalayan"],
    "chinese": ["indo_chinese"], "indo-chinese": ["indo_chinese"], "noodles": ["indo_chinese", "momos_himalayan"], "soups": ["momos_himalayan"],
    "momos": ["momos_himalayan"], "tibetan": ["momos_himalayan"], "himalayan": ["momos_himalayan"], "nepali": ["momos_himalayan"], "thakali": ["momos_himalayan"],
    "northeast": ["momos_himalayan"], "naga": ["momos_himalayan"], "dumplings": ["momos_himalayan", "indo_chinese"], "bao": ["indo_chinese"],
    "thai": ["pan_asian"], "pan-asian": ["pan_asian"], "asian": ["pan_asian"], "vietnamese": ["pan_asian"], "burmese": ["pan_asian"],
    "singaporean": ["pan_asian"], "malaysian": ["pan_asian"],
    "japanese": ["japanese_korean"], "sushi": ["japanese_korean"], "ramen": ["japanese_korean"], "korean": ["japanese_korean"], "rice-bowls": ["japanese_korean"],
    "pizza": ["pizza"], "italian": ["pasta_continental"], "pasta": ["pasta_continental"], "continental": ["pasta_continental", "cafe"], "fusion": [],
    "burgers": ["burgers_fastfood"], "american": ["burgers_fastfood"], "fast-food": ["burgers_fastfood"], "fried-chicken": ["burgers_fastfood"], "hot-dogs": ["burgers_fastfood"],
    "sandwiches": ["cafe"], "cafe": ["cafe"], "breakfast": [], "eggs": ["cafe"], "egg": ["cafe"], "irani": ["cafe"], "parsi": ["cafe"],
    "lebanese": ["middle_eastern"], "middle eastern": ["middle_eastern"], "middle-eastern": ["middle_eastern"], "mediterranean": ["middle_eastern"], "shawarma": ["middle_eastern"],
    "mexican": ["mexican"], "tex-mex": ["mexican"],
    "healthy": ["bowls_salads"], "salads": ["bowls_salads"], "bowls": ["bowls_salads"], "vegan": ["bowls_salads"],
    "bakery": ["bakery"], "iyengar bakery": ["bakery"], "cakes": ["cakes"], "eggless": ["cakes"],
    "ice cream": ["ice_cream"], "gelato": ["ice_cream"], "sorbets": ["ice_cream"], "kulfi": ["ice_cream"], "sundaes": ["ice_cream"],
    "desserts": ["desserts"], "waffles": ["desserts"], "crepes": ["desserts"],
    "indian sweets": ["indian_sweets"], "sweets": ["indian_sweets"], "mithai": ["indian_sweets"],
    "juices": ["drinks"], "shakes": ["drinks"], "beverages": ["drinks"], "chai": ["drinks", "street"], "coffee": ["drinks"],
}
# Generic tags only count when nothing more specific explains the kitchen (applied per restaurant below)
GENERIC = {"breakfast": ["cafe"], "snacks": ["street"], "homestyle": ["north_indian"], "thali": ["north_indian"], "late night": ["north_indian", "biryani"], "fusion": ["burgers_fastfood"]}
# Hand corrections where tags mislead
OVERRIDE = {
    "rst_little-jaggery": ["indian_sweets", "desserts"],
    "rst_odia-dalma-ghar": ["east"],
    "rst_rajma-chawal-house": ["north_indian"],
    "rst_thali-in-a-box": ["north_indian", "south_tiffin", "east", "west"],
    "rst_filter-kaapi-bar": ["drinks", "south_tiffin", "indian_sweets"],
    "rst_chai-bun-tapri": ["drinks", "street", "bakery"],
    "rst_leafy-vegan-kitchen": ["bowls_salads", "pasta_continental", "pan_asian"],
    "rst_sorbet-street": ["ice_cream"],
    "rst_hopper-house-kitchen": ["coastal", "south_meals"],
    "rst_fruit-bowl-and-smoothie": ["bowls_salads", "drinks"],
    "rst_daybreak-kitchen": ["cafe", "pasta_continental", "desserts"],
    "rst_morning-ledger-cafe": ["cafe", "pasta_continental", "desserts"],
    "rst_yolk-and-toast": ["cafe", "desserts"],
    "rst_crumb-and-crust-bakehouse": ["bakery", "cakes", "desserts", "cafe"],
    "rst_benne-crust-iyengar-bakery": ["bakery", "cakes"],
    "rst_iris-irani-cafe": ["cafe", "bakery", "drinks"],
    "rst_hawker-lane": ["pan_asian", "indo_chinese"],
    "rst_bao-and-dumpling-bar": ["indo_chinese", "momos_himalayan"],
    "rst_bamboo-steam-kitchen": ["indo_chinese", "momos_himalayan", "pan_asian"],
    "rst_vinayaka-darshini": ["south_tiffin"],
    "rst_benne-dose-darshini": ["south_tiffin"],
    "rst_dosa-camp": ["south_tiffin"],
    "rst_indori-poha-stop": ["street", "west"],
    "rst_anda-bhurji-cart": ["cafe", "street"],
    "rst_three-am-shawarma-grill": ["middle_eastern", "kebabs", "rolls"],
    "rst_night-owl-kebab-and-roll": ["kebabs", "rolls", "biryani"],
    "rst_midnight-dhaba-24x7": ["north_indian", "biryani", "kebabs"],
    "rst_sandwich-depot": ["cafe", "street", "burgers_fastfood"],
    "rst_tawa-tales-paratha": ["parathas", "north_indian"],
    "rst_paratha-tadka-junction": ["parathas", "north_indian"],
    "rst_cold-spoon-creamery": ["ice_cream", "desserts"],
    "rst_burmese-khow-suey-stall": ["pan_asian"],
}
TEMPLATE_BLOCK = {  # kitchens that sell a family but not every template in it
    "rst_filter-kaapi-bar": {"south_tiffin": ["dosa", "uttapam", "bread_side", "bath"]},
    "rst_chai-bun-tapri": {"street": ["chaat"], "bakery": ["bread", "croissant", "muffin"]},
    "rst_chitranna-rice-co": {"south_tiffin": ["dosa", "idli", "vada", "uttapam"]},
}


def fams_for(r):
    if r["id"] in OVERRIDE:
        return OVERRIDE[r["id"]]
    out = []
    for t in r["cuisines"]:
        for f in TAG.get(t, []):
            if f not in out:
                out.append(f)
    if not out:
        for t in r["cuisines"]:
            out += [f for f in GENERIC.get(t, []) if f not in out]
    if "breakfast" in r["cuisines"] and "south_tiffin" not in out and "parathas" not in out and "cafe" not in out:
        out.append("cafe")
    return out


# ---------------------------------------------------------------- enumerate one family
def subst(s, names):
    for _ in range(3):
        s = re.sub(r"\{(\w+)\}", lambda m: names.get(m.group(1), m.group(0)), s)
    return s


def clean(s):
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\s+([,.:;)])", r"\1", s)
    s = re.sub(r"\(\s+", "(", s)
    s = re.sub(r",\s*,", ",", s)
    s = re.sub(r",\s*\.", ".", s)
    s = re.sub(r"\.\s*\.", ".", s)
    s = re.sub(r":\s*\.", ".", s)
    s = re.sub(r"\ba ([AEIOU])", r"an \1", s)
    s = re.sub(r"(^|[.!?]\s+)([a-z])", lambda m: m.group(1) + m.group(2).upper(), s)
    return s


def render_desc(pat, combo):
    phr = {s: p["phrase"] for s, p in combo.items()}
    nm = {s: p["name"] for s, p in combo.items()}

    def rep(m):
        key, fb = m.group(1), m.group(3)
        if "." in key:
            s, attr = key.split(".")
            return " " + (nm.get(s, "").lower() if attr == "lname" else nm.get(s, "")) + " "
        v = phr.get(key, "")
        v = re.sub(r"\{(\w+)\}", lambda mm: phr.get(mm.group(1), "") or nm.get(mm.group(1), "").lower(), v)
        if not v:
            return " " + (fb or "") + " "
        return " " + v + " "
    out = clean(re.sub(r"\{([\w.]+)(\|([^}]*))?\}", rep, pat))
    if out and out[-1] not in ".!?":
        out += "."
    return out


def compatible(combo):
    for s, p in combo.items():
        for s2, ids in p.get("onlyWith", {}).items():
            if s2 in combo and combo[s2]["id"] not in ids:
                return False
        for s2, ids in p.get("never", {}).items():
            if s2 in combo and combo[s2]["id"] in ids:
                return False
    return True


def enumerate_family(fk):
    fam = FAM[fk]
    for t in fam["templates"]:
        slots = t["slots"]
        lists = [fam["pools"][t["pools"][s]] for s in slots]
        for i, parts in enumerate(itertools.product(*lists)):
            combo = dict(zip(slots, parts))
            if not compatible(combo):
                continue
            names = {s: p["name"] for s, p in combo.items()}
            name = clean(subst(t["name"], names))
            if not name:
                continue
            ps = list(parts)
            al = set(core.AL[c] for c in t.get("al", "")) | set(a for p in ps for a in p["allergens"])
            rank = max([RANK[p["diet"]] for p in ps] + [RANK[t.get("diet", "vegan")]])
            if t.get("eggUnlessEggless") and combo.get("egg", {}).get("id") == "none":
                al.add("egg"); rank = max(rank, 2)
            if "egg" in t.get("al", "").lower() or "E" in t.get("al", ""):
                rank = max(rank, 2)
            sp = [p["spice"] for p in ps]
            spice = max(0, min(4, max(sp) + min(0, min(sp))))
            mult = 1.0
            for p in ps:
                mult *= p.get("priceMult", 1.0)
            price = (t["base"] + sum(p["price"] for p in ps)) * mult
            serves = max([p.get("serves", 1) for p in ps] + [t.get("serves", 1)])
            portion = t.get("portion")
            course, kind = t["course"], t["kind"]
            extra = {}
            for p in ps:
                portion = p.get("portion", portion)
                course = p.get("course", course)
                kind = p.get("kind", kind)
                for k in ("crust", "size"):
                    if k in p:
                        extra[k] = p[k]
            tags = list(t.get("tags", []))
            for p in ps:
                tags += [x for x in p.get("tags", []) if x]
            if any(p.get("tags") and "sweet" in p["tags"] for p in ps) and course == "main":
                course = "dessert"
            tags = list(dict.fromkeys(tags))
            needs = sorted({p["needs"] for p in ps if p.get("needs")})
            h = int(hashlib.md5(name.encode()).hexdigest(), 16)
            opts = [render_desc(t["desc"][(h + k) % len(t["desc"])], combo) for k in range(len(t["desc"]))]
            desc = next((x for x in opts if len(x) <= 160), min(opts, key=len))
            base = dict(name=name, description=desc, priceRupees=core.rupees(price), diet=OUT[rank], jain=False, spiceLevel=spice,
                        allergens=al, serves=serves, course=course, kind=kind, tags=tags, portion=portion, needs=needs, family=fk, template=t["id"],
                        vegan=rank == 0, **extra)
            if rank == 0 and "vegan" not in tags:
                base["tags"] = tags + ["vegan"]
            alljain = all(p["jain"] for p in ps) and rank <= 1
            if alljain and re.search(r"\bJain\b", name):
                base["jain"] = True
                base["tags"] = base["tags"] + ["jain"]
            yield base
            if alljain and t.get("jainVariant") and not re.search(r"\bJain\b", name):
                j = dict(base, name=name + " (Jain)", jain=True, tags=base["tags"] + ["jain"])
                j["description"] = core.fit(desc.rstrip(". ") + ".", "Jain: no onion, garlic or root vegetables.")
                yield j


def light_ok(d):
    if "light" not in d["tags"]:
        return d
    if d["serves"] > 2 or "party" in d["tags"] or re.search(core.FRIED_HEAVY, d["name"], re.I) or d["kind"] in ("cake", "pastry", "cheesecake", "brownie", "pizza"):
        d["tags"] = [x for x in d["tags"] if x != "light"]
    return d


ALL = {}
LINT = collections.Counter()
SAMPLES_BAD = collections.defaultdict(list)
for fk in FAM:
    seen = {}
    for d in enumerate_family(fk):
        d = light_ok(d)
        if d["name"] in seen:
            continue
        errs = core.lint(d, fk)
        if errs:
            LINT[fk] += 1
            if len(SAMPLES_BAD[fk]) < 6:
                SAMPLES_BAD[fk].append(errs[0])
            continue
        seen[d["name"]] = d
    ALL[fk] = seen

if __name__ == "__main__":
    tot = 0
    for fk, ds in ALL.items():
        c = collections.Counter(d["diet"] for d in ds.values())
        print(f"{fk:20s} {len(ds):6d}  lint-dropped {LINT[fk]:5d}  {dict(c)}")
        tot += len(ds)
    print("TOTAL", tot)
    for fk, v in SAMPLES_BAD.items():
        for e in v:
            print("  BAD", e)


# ---------------------------------------------------------------- restaurant plan and capacity
SEED = json.load(open(f"{ROOT}/services/orders/seed/restaurants.json"))["restaurants"]
VEGAN_ONLY = {"rst_leafy-vegan-kitchen", "rst_sorbet-street"}
JAIN_ONLY = {"rst_shree-jain-bhojanalay"}


INDIAN = {"south_tiffin", "south_meals", "coastal", "north_indian", "kebabs", "biryani", "parathas", "rolls", "street", "west", "east"}
ASIAN = {"indo_chinese", "momos_himalayan", "pan_asian", "japanese_korean"}
WEST = {"pizza", "pasta_continental", "burgers_fastfood", "cafe", "middle_eastern", "mexican", "bowls_salads"}
SWEET = {"cakes", "ice_cream", "desserts", "indian_sweets", "bakery"}


def addons_for(fams):
    """Beverage and dessert sections a real kitchen of this kind carries, capped. Never a family it already sells."""
    f = set(fams)
    if f & INDIAN:
        a, cap = {"drinks": ["cooler", "chai"], "indian_sweets": ["kheer"]}, 45
    elif f & ASIAN:
        a, cap = {"drinks": ["cooler"], "ice_cream": ["sundae"]}, 30
    elif f & WEST:
        a, cap = {"drinks": ["cooler", "shake"], "desserts": ["brownie", "jar"]}, 50
    elif f & SWEET:
        a, cap = {"drinks": ["shake", "cooler"]}, 40
    else:
        a, cap = {}, 0
    return {k: v for k, v in a.items() if k not in f}, cap


def plan_for(r):
    ds = r["dishes"]
    txt = " ".join((d["name"] + " " + d["description"]).lower() for d in ds)
    nonveg = sum(d["diet"] == "non_veg" for d in ds)
    egg = sum(d["diet"] == "egg" or "egg" in d["allergens"] for d in ds)
    jain = sum(d["jain"] for d in ds)
    p = dict(id=r["id"], name=r["name"], cuisines=r["cuisines"], existing=len(ds), families=fams_for(r),
             nonVeg=nonveg > 0, egg=(egg > 0 or nonveg > 0) and r["id"] not in VEGAN_ONLY, veganOnly=r["id"] in VEGAN_ONLY,
             jainOnly=r["id"] in JAIN_ONLY, jainShare=round(jain / len(ds), 2), nonVegShare=round(nonveg / len(ds), 2),
             needs=sorted(k for k, pat in (("pork", r"\bpork\b"), ("beef", r"\bbeef\b"), ("rawfish", r"\bsushi|sashimi|nigiri\b")) if re.search(pat, txt)),
             crusts=sorted({d["crust"] for d in ds if d.get("crust")}) or ["regular", "thin"],
             blockTemplates=TEMPLATE_BLOCK.get(r["id"], {}))
    p["addOns"], p["addOnCap"] = addons_for(p["families"])
    return p


def allowed(d, p):
    if d["diet"] == "non_veg" and not p["nonVeg"]:
        return False
    if d["diet"] == "egg" and not p["egg"]:
        return False
    if p["veganOnly"] and not d["vegan"]:
        return False
    if p["jainOnly"] and not d["jain"]:
        return False
    if d["jain"] and p["jainShare"] == 0 and not p["jainOnly"]:
        return False
    if any(n not in p["needs"] for n in d["needs"]):
        return False
    if d.get("crust") and d["crust"] not in p["crusts"]:
        return False
    if d["template"] in p["blockTemplates"].get(d["family"], []):
        return False
    return True


def candidates(p, existing_names):
    out, extra = {}, {}
    for fk in p["families"]:
        for n, d in ALL[fk].items():
            if n.lower() in existing_names or n in out:
                continue
            if allowed(d, p):
                out[n] = d
    for fk, ts in p["addOns"].items():
        for n, d in ALL[fk].items():
            if d["template"] in ts and n.lower() not in existing_names and n not in out and allowed(d, p):
                extra[n] = d
    return out, extra


SIZE_RE = re.compile(r"\s*\((Half|Full|Family|Family Pack|Party Handi|Mini Handi|Regular|Large|Quarter|\d+ ?(pcs|g|kg|ml|L|inch)|Box of \d+|1 pc|Cup|Flask[^)]*|Double Decker|1 Scoop|2 Scoops)\)")


def size_share(fams):
    f = set(fams)
    if f == {"indian_sweets"} or f == {"indian_sweets", "desserts"}:
        return 0.67   # mithai is sold by weight: 250 g, 500 g, 1 kg boxes are the menu
    if f & {"pizza", "biryani", "cakes", "ice_cream", "indian_sweets"}:
        return 0.5    # sizes are how these are really sold (7/10/12 inch, mini handi/family pack, 500 g/1 kg, scoop/tub)
    return 0.35


TARGET, HEADROOM, MAXNEW = 100_000, 0.65, 1300
PLANS = []
for r in SEED:
    p = plan_for(r)
    ex = {d["name"].lower() for d in r["dishes"]}
    main, extra = candidates(p, ex)
    p["capacity"] = len(main) + min(len(extra), int(p["addOnCap"] / HEADROOM))
    names = list(main) + list(extra)[: p["addOnCap"]]
    base = {SIZE_RE.sub("", x) for x in names}
    share = size_share(p["families"])
    p["sizeVariantShareMax"] = share
    p["usable"] = len(base) + min(len(names) - len(base), int(share / (1 - share) * len(base)))
    PLANS.append(p)



def allocate():
    cap = {p["id"]: min(MAXNEW, int(p["capacity"] * HEADROOM), int(p["usable"] * 0.9)) for p in PLANS}
    w = {p["id"]: 1.0 + p["existing"] / 150 for p in PLANS}
    lo, hi = 0.0, 10000.0
    for _ in range(100):
        k = (lo + hi) / 2
        s = sum(min(cap[i], k * w[i]) for i in cap)
        lo, hi = (k, hi) if s < TARGET else (lo, k)
    n = {i: int(min(cap[i], hi * w[i])) for i in cap}
    short = TARGET - sum(n.values())
    for i in sorted(n, key=lambda i: cap[i] - n[i], reverse=True):
        if short <= 0:
            break
        if n[i] < cap[i]:
            n[i] += 1; short -= 1
    return n, sum(cap.values())


def export(path):
    n, capsum = allocate()
    random_pick = lambda xs, k, key: sorted(xs, key=lambda d: hashlib.md5((key + d["name"]).encode()).hexdigest())[:k]
    fams = {}
    for fk, fam in FAM.items():
        ds = list(ALL[fk].values())
        fams[fk] = dict(label=fam["label"], depth=fam["depth"], distinctDishes=len(ds),
                        distinctBaseDishes=len({SIZE_RE.sub("", re.sub(r"\s*\(Jain\)", "", d["name"])) for d in ds}),
                        byDiet=dict(collections.Counter(d["diet"] for d in ds)),
                        pools=fam["pools"], templates=fam["templates"],
                        samples=[{k: (sorted(v) if isinstance(v, set) else v) for k, v in d.items() if k not in ("family", "vegan")}
                                 for d in random_pick(ds, 6, fk)])
    rest = []
    for p in PLANS:
        q = {k: v for k, v in p.items()}
        q["newDishes"] = n[p["id"]]
        rest.append(q)
    out = dict(
        version=1, target=TARGET, doc="docs/design/0021-menu-1-lakh.md", source="services/orders/scripts/menu-1-lakh/build.py",
        conventions=dict(
            allergens=core.ORDER,
            partDiet="vegan | veg | egg | non_veg. Dish diet = strictest part (vegan<veg<egg<non_veg); output veg/egg/non_veg as the seed does, plus tag 'vegan' when every part is vegan.",
            jain="A part is jain-ok only without onion, garlic, potato, root vegetables, mushroom or honey. A '(Jain)' variant exists only for templates with jainVariant=true, only when every part is jain-ok, and only in kitchens that already sell Jain dishes.",
            spice="0-4. Dish spice = highest part spice, lowered by any negative part (stew, moilee).",
            price="(template.base + sum(part.price)) x product(part.priceMult), rounded to the nearest Rs 10, never below Rs 40 (core.rupees).",
            names="template.name with {slot} replaced by part names; a part name may itself hold {slot}. Collapse spaces.",
            descriptions="template.desc patterns; {slot} = part phrase, {slot|fallback} when the phrase is empty, {slot.name}/{slot.lname} = part name. Max 160 characters: try the next pattern if too long.",
            serves_portion_course_kind="template defaults; a part may override (size parts set portion, serves, priceMult).",
            onlyWith_never="part.onlyWith[slot] = only these part ids in that slot; part.never[slot] = never these. These are the no-silly-combos rules.",
            needs="part.needs pork|beef|rawfish: only in kitchens whose current menu already has it (restaurants[].needs).",
            templateAl="template.al adds allergens every dish of that template has (letters as core.AL); template.diet raises the floor; eggUnlessEggless adds egg unless the 'Eggless' part is chosen.",
            lint="Every enumerated dish passes services/orders/scripts/menu-r22/core.py lint(); the generator must run it again on what it writes.",
        ),
        rules=RULES,
        cuisineMap=TAG, genericTags=GENERIC, kitchenOverrides=OVERRIDE, templateBlock=TEMPLATE_BLOCK,
        addOns=dict(indian=addons_for(["north_indian"]), asian=addons_for(["indo_chinese"]), western=addons_for(["pizza"]), sweet=addons_for(["cakes"])),
        totals=dict(families=len(FAM), distinctDishes=sum(len(v) for v in ALL.values()),
                    kitchenCandidateSum=sum(p["capacity"] for p in PLANS), allocated=sum(n.values()), sumOfCaps=capsum),
        families=fams, restaurants=rest)
    with open(path, "w") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
        f.write("\n")
    return out


RULES = [
    "Stay inside the kitchen: only families in restaurants[].families, plus the capped addOns (drinks, desserts) a kitchen of that kind really carries.",
    "No new kitchens. Restaurant count stays 148, all in Koramangala.",
    "Diet follows the kitchen: no non_veg where the current menu has none; no egg where it has none (eggless cake shop, pure-veg Udupi); vegan-only kitchens get vegan dishes only; the Jain-only kitchen gets Jain dishes only.",
    "Keep each kitchen's non-veg share within 10 points of today's (restaurants[].nonVegShare) and its Jain share at least today's.",
    "Pork, beef and raw fish only where the kitchen already sells them. No beef anywhere else.",
    "Pizza crusts only from the crusts the kitchen already bakes (restaurants[].crusts).",
    "Size variants (Half/Full, 7/10/12 inch, 250 g/500 g/1 kg, 6/10 pcs, Regular/Large) at most restaurants[].sizeVariantShareMax of a kitchen's new dishes.",
    "Never duplicate a name already on the kitchen's menu (case-insensitive). Same dish name in two kitchens is fine; real menus repeat.",
    "Use at most 65% of a kitchen's candidate dishes: pick spread across templates first (round-robin by template, then by part), never exhaust one template.",
    "Every new dish keeps the seed schema: id dsh_<prefix>-m1l-<slug>, photo {placeholder:true, alt:name} (no images: colour + icon), available true, sample rating/ratingCount/ordersThisWeek as round 22 does.",
    "No offers, discounts or brand names in names or descriptions. Ratings are sample data.",
    "Seasonal fruit (mango, sitaphal, jackfruit, chikoo): set available=false outside its season, or say 'seasonal' in the description.",
    "Fresh-catch seafood descriptions may say 'may sell out by evening'; never promise 'today's catch' with a time.",
]


if __name__ == "__main__":
    if "--write" in sys.argv:
        o = export(os.path.join(ROOT, "services/orders/seed/recipes/menu-1-lakh.json"))
        print("wrote", o["totals"])
        sys.exit(0)
    n, capsum = allocate()
    print("sum of 60% capacities", capsum, "allocated", sum(n.values()))
    for p in sorted(PLANS, key=lambda p: p["capacity"]):
        print(f'{p["id"][4:]:32s} ex {p["existing"]:3d} cap {p["capacity"]:5d} new {n[p["id"]]:5d} {",".join(p["families"])}')
