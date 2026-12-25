#!/usr/bin/env python3
"""Round 14: merges b*.txt (Koramangala, every dish Rs 120-220) onto base-r14-restaurants.json. Parse the menu DSL files, check them, and merge into restaurants.json (--write)."""
import json, re, sys, glob, os

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = "/Users/sbt/Desktop/Code/New World/services/orders/seed/restaurants.json"
AL = dict(G="gluten", D="dairy", E="egg", P="peanut", T="tree_nut", S="soy", Z="sesame", M="mustard", F="fish", H="shellfish")
ORDER = ["gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish"]
CO = dict(st="starter", mn="main", br="bread", ri="rice", sd="side", ds="dessert", dr="drink", cb="combo")
TG = dict(c="comfort", h="high_protein", l="light", n="dinner", p="party", s="sweet", b="breakfast")
AREAS = ["Basavanagudi", "Bellandur", "Hebbal", "HSR Layout", "Indiranagar", "Jayanagar", "JP Nagar", "Koramangala", "Malleshwaram", "Whitefield"]

# keyword -> allergen (mirror of the TS lint, plus a few extra the generator auto-adds)
KW = {
    "dairy": r"paneer|ghee|butter|buttery|buttermilk|cream|creamy|cheese|cheesy|curd|dahi|milk|milky|milkshake|khoa|khoya|mawa|malai|yoghurt|yogurt|lassi|raita|kulfi|rabri|rasmalai|shrikhand|kheer|mozzarella|chhena|labneh|chaas",
    "gluten": r"naan|roti|rotis|paratha|parathas|parotta|maida|wheat|bread|breads|breadcrumbs?|buns?|pasta|noodles?|rava|sooji|suji|semolina|chapati|kulcha|bhatura|puris?|pooris?|pav|pao|samosas?|kachori|momos?|croissants?|waffles?|pizza|burgers?|sandwich(es)?|cookies?|brownies?|vermicelli|soy sauce|pita|tortillas?|luchis?|biscuits?|ramen|udon|gyoza|tempura|panko|bulgur",
    "tree_nut": r"cashews?|kaju|almonds?|badam|pistachios?|pista|walnuts?|hazelnuts?|pecans?|pine nuts?|macadamia",
    "peanut": r"peanuts?|groundnuts?|moongphali|satay",
    "egg": r"eggs?|anda|omelettes?|mayo|mayonnaise|meringue",
    "sesame": r"sesame|til|tahini|hummus",
    "soy": r"soy|soya|tofu|edamame|miso",
    "mustard": r"mustard|kasundi|shorshe",
    "fish": r"fish|anchov(y|ies)|tuna|salmon|basa|surmai|pomfret|bangda|mackerel|karimeen|rawas|ilish|hilsa|rohu|bhetki|sardines?|nethili|kingfish|seer|bombil|katsuobushi|dashi",
    "shellfish": r"prawns?|shrimps?|crabs?|lobsters?|squid|calamari|clams?|mussels?|oysters?|chingri|tisrya",
}
MEAT = r"chicken|mutton|lamb|fish|prawns?|crabs?|pork|beef|keema|kheema|bacon|ham|salami|pepperoni|chorizo|sausages?|duck|turkey|gosht|murgh|tuna|salmon|squid|calamari|shrimps?|lobsters?|clams?|mussels?|anchov(y|ies)|rohu|bhetki|ilish|hilsa|kingfish|pomfret|surmai|bangda|mackerel|bombil|karimeen|nethili|seer|mangsho|maaz|meat|ribs"
# phrases that are NOT the allergen (same list as the TS lint, commented there)
NOT = [("gluten", r"bun bo hue|bun cha|akki roti|ragi roti|jolada roti|jowar rotis?|rice roti|rice noodles?|rice vermicelli|rice paper|rice cakes? \(gluten-free\)|gluten-free"),
       ("dairy", r"coconut[ -]milk|coconut[ -]cream|oat milk|almond milk|soy milk|peanut butter|cocoa butter|dairy-free"),
       ("egg", r"eggless (mint |chipotle |garlic )?(mayo|sauce)|eggless|egg-free|eggplant|vegan mayo"),
       ("tree_nut", r"nut-free|cashew-free")]
JAIN_BAD = r"onions?|garlic|potato(es)?|aloo|carrots?|beetroot|radish|ginger|sweet potato|yam|arbi|turnip|mushrooms?|honey"
JAIN_NEG = r"\b(no|without|free of)\s+((onions?|garlic|ginger|potato(es)?|root vegetables?|mushrooms?)(\s*(,|or|and|,\s*or)\s*)?)+"

def strip_not(text, al):
    for a, pat in NOT:
        if a == al:
            text = re.sub(pat, " ", text)
    return text

def kw_allergens(text):
    t = text.lower()
    out = set()
    for a, pat in KW.items():
        if re.search(r"\b(" + pat + r")\b", strip_not(t, a)):
            out.add(a)
    return out

def parse():
    rs = []
    for f in sorted(glob.glob(os.path.join(HERE, "b*.txt"))):
        for ln, line in enumerate(open(f), 1):
            line = line.rstrip("\n")
            if not line.strip() or line.startswith("#"):
                continue
            where = f"{os.path.basename(f)}:{ln}"
            if line.startswith("@"):
                p = line[1:].split("|")
                assert len(p) == 12, (where, len(p))
                pre, slug, name, area, lat, lng, cui, prep, pack, op, cl, blurb = p
                assert area == "Koramangala", where
                assert len(blurb) <= 120, (where, len(blurb))
                rs.append(dict(pre=pre, r=dict(id="rst_" + slug, name=name, area=area,
                    location=dict(lat=float(lat), lng=float(lng)), cuisines=cui.split(","),
                    prepTimeMinutes=int(prep), packagingFeeRupees=int(pack), openHours=dict(open=op, close=cl),
                    blurb=blurb, dishes=[])))
                continue
            p = line.split("|")
            assert len(p) in (9, 10), (where, len(p), line)
            name, desc, price, diet, spice, al, serves, course, tags = p[:9]
            portion = p[9] if len(p) == 10 else None
            jain = diet == "vj"
            dietv = {"v": "veg", "vj": "veg", "e": "egg", "n": "non_veg"}[diet]
            als = set() if al == "-" else {AL[x] for x in al.split(",")}
            tg = [] if tags == "-" else [TG[x] if x in TG else x for x in tags.split(",")]
            if jain and "jain" not in tg:
                tg.append("jain")
            slug = re.sub(r"[^a-z0-9]+", "-", name.lower().replace("&", "and")).strip("-")
            d = dict(id=f"dsh_{rs[-1]['pre']}-{slug}", name=name, description=desc, priceRupees=int(price),
                     diet=dietv, jain=jain, spiceLevel=int(spice), allergens=als, serves=int(serves),
                     course=CO[course], tags=tg, photo=dict(placeholder=True, alt=name), available=True)
            if portion:
                d["portion"] = portion
            d["_where"] = where
            rs[-1]["r"]["dishes"].append(d)
    return rs

def check(rs):
    errs, added = [], []
    for x in rs:
        for d in x["r"]["dishes"]:
            w = d["_where"] + " " + d["name"]
            text = (d["name"] + " " + d["description"]).lower()
            if not 120 <= d["priceRupees"] <= 220: errs.append(f"{w}: price {d['priceRupees']} outside 120-220")
            if len(d["description"]) > 160: errs.append(f"{w}: desc {len(d['description'])}")
            kws = kw_allergens(text)
            miss = kws - d["allergens"]
            if miss:
                added.append(f"{w}: +{sorted(miss)}")
                d["allergens"] |= miss
            meat = re.search(r"\b(" + MEAT + r")\b", text)
            if meat and d["diet"] != "non_veg": errs.append(f"{w}: meat word '{meat.group(0)}' but diet {d['diet']}")
            if ("fish" in d["allergens"] or "shellfish" in d["allergens"]) and d["diet"] != "non_veg": errs.append(f"{w}: fish allergen but not non_veg")
            if "egg" in d["allergens"] and d["diet"] == "veg": errs.append(f"{w}: egg allergen but veg")
            if d["diet"] == "egg" and "egg" not in d["allergens"]: errs.append(f"{w}: egg diet w/o egg allergen")
            if d["jain"]:
                t2 = re.sub(JAIN_NEG, " ", text)
                b = re.search(r"\b(" + JAIN_BAD + r")\b", t2)
                if b: errs.append(f"{w}: jain but mentions {b.group(0)}")
            if d["course"] == "combo" and re.search(r"for (two|four)", text):
                n = 2 if "for two" in text else 4
                if d["serves"] != n: errs.append(f"{w}: says for {n} but serves {d['serves']}")
    return errs, added

def main():
    rs = parse()
    errs, added = check(rs)
    seed = json.load(open(os.path.join(HERE, "base-r14-restaurants.json")))
    old_ids = {r["id"] for r in seed["restaurants"]} | {d["id"] for r in seed["restaurants"] for d in r["dishes"]}
    ids = set(old_ids)
    for x in rs:
        r = x["r"]
        if r["id"] in ids: errs.append(f"dup {r['id']}")
        ids.add(r["id"])
        for d in r["dishes"]:
            if d["id"] in ids: errs.append(f"dup {d['id']} {d['_where']}")
            ids.add(d["id"])
    n = sum(len(x["r"]["dishes"]) for x in rs)
    for a in added: print("AUTO", a)
    for e in errs: print("ERR", e)
    for x in rs: print(f"{x['r']['name']:32} {x['r']['area']:13} {len(x['r']['dishes'])}")
    print("restaurants", len(rs), "dishes", n)
    if "--write" in sys.argv:
        assert not errs
        for x in rs:
            for d in x["r"]["dishes"]:
                del d["_where"]
                d["allergens"] = [a for a in ORDER if a in d["allergens"]]
            seed["restaurants"].append(x["r"])
        open(SEED, "w").write(json.dumps(seed, indent=2, ensure_ascii=False) + "\n")
        print("written")

main()
