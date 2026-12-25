#!/usr/bin/env python3
"""Round 22: 1,000 dishes in each of 8 categories (pizza, Chinese, momos, dosa, salad, cakes, ice cream, desserts),
composed from food components (see core.py), placed in kitchens whose cuisine fits (kitchens.py), plus a `kind`
on every dish in the seed (new ones from the generator, existing ones from their names).

  python3 services/orders/scripts/menu-r22/gen.py           # dry run: build, lint, print counts and samples
  python3 services/orders/scripts/menu-r22/gen.py --write   # write seed/restaurants.json, then place new kitchens
                                                             # (koramangala-only.mjs) and regenerate trust data
Idempotent: a re-run first removes what an earlier run added (new kitchens, dish ids "dsh_<prefix>-r22-...").
Deterministic: every choice comes from a PRNG seeded by restaurant id and category.
"""
import json, os, re, subprocess, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import rng, slug, lint, ORDER, rupees
import pizza, chinese, momos, dosa, salad, cakes, icecream, desserts
from kitchens import NEW, PLACE, MAX_MENU, VEGAN_ONLY, JAIN_ONLY

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../.."))
SEED = os.path.join(ROOT, "services/orders/seed/restaurants.json")
GEN = {"pizza": pizza, "chinese": chinese, "momos": momos, "dosa": dosa, "salad": salad, "cakes": cakes,
       "icecream": icecream, "desserts": desserts}
R22 = re.compile(r"^dsh_[a-z0-9]+-r22-")
DISH_ORDER = ["id", "name", "description", "priceRupees", "diet", "jain", "spiceLevel", "allergens", "serves", "course",
              "kind", "style", "crust", "size", "weightG", "tags", "photo", "available", "portion"]

# ---------- kind for every existing dish (conservative: "other" when unsure) ----------
NOT_CAKE = r"milk cake|fish cake|crab cake|pancake|rice cake|potato cake|prawn cake|corn cake|lentil cake|savoury cake|cakes? \(gluten-free\)"
CHINESE_CUISINE = {"chinese", "indo-chinese"}


def kind_of(d, cuisines):
    n = d["name"].lower()
    t = f"{n} {d['description'].lower()}"
    c, sweet = d["course"], d["course"] == "dessert" or "sweet" in d["tags"]
    has = lambda p, s=n: re.search(r"\b(" + p + r")\b", s) is not None
    if has("burgers?"): return "burger"
    if has("pizzas?|margherita") and not has("puff|sandwich|dosa|pasta|fries|bread|toast|pav|burger|waffle"): return "pizza"
    if has("biryanis?"): return "biryani"
    if has("momos?"): return "momos"
    if has("dumplings?|gyoza|dim sum|xiao long bao|har gow|wontons?") and not has("soup"): return "dumpling"
    if has("vada pav|dabeli|pani puri|panipuri|bhel|sev puri|dahi puri|pav bhaji|chaat|papdi|golgappa"): return "chaat"
    if has("dosas?|dose"): return "dosa"
    if has("uttapam|uthappam|uttappa"): return "uttapam"
    if has("idlis?|idly"): return "idli"
    if has("vadas?|vade") and not sweet: return "vada"
    if has("sorbet"): return "sorbet"
    if has("gelato"): return "gelato"
    if has("kulfi"): return "kulfi"
    if has("sundae"): return "sundae"
    if has("milkshake|shake|frappe|thick shake"): return "shake"
    if sweet and has("with (vanilla )?ice cream"): return "dessert_other"
    if sweet and has("scoops?") and not has("sundae"): return "ice_cream"
    if has("cheesecake"): return "cheesecake"
    if has("brownies?"): return "brownie"
    if sweet and has("pastry|pastries"): return "pastry"
    if sweet and has("cakes?|cupcakes?") and not re.search(NOT_CAKE, n): return "cake"
    if has("waffles?"): return "waffle"
    if sweet and has("ice cream|scoops?"): return "ice_cream"
    if has("salad"): return "salad"
    if has("manchurian"): return "manchurian"
    if has("fried rice"): return "fried_rice"
    if has("noodles?|chow ?mein|hakka|chopsuey|chop suey|ramen|udon|soba|pho|thukpa|pad thai|ramyeon|khow suey|laksa|mee goreng"): return "noodles"
    if has("soup|rasam|shorba|saaru|tom yum|tom kha|manchow"): return "soup"
    if c in ("drink",): return "shake" if has("shake") else "drink"
    if sweet: return "dessert_other"
    if has("rolls?|wraps?|shawarma|frankie|kathi|burrito|tacos?|quesadilla"): return "roll"
    if has("sandwich(es)?|panini|toast|sub|club"): return "sandwich"
    if has("pasta|spaghetti|penne|lasagne|lasagna|fusilli|ravioli|gnocchi|alfredo|carbonara|arrabbiata|mac and cheese"): return "pasta"
    if has("thali|meals|sadya|feast|combo meal"): return "thali"
    if has("fried chicken|chicken wings|wings|popcorn chicken|chicken strips|chicken tenders"): return "fried_chicken"
    if has("hot dogs?"): return "hot_dog"
    if has("sushi|maki|nigiri|onigiri|kimbap|gimbap|uramaki"): return "sushi"
    if has("omelettes?|bhurji|akuri|scrambled eggs?|fried eggs?|eggs benedict|egg kejriwal|poached eggs?"): return "egg"
    if has("kebabs?|kababs?|seekh|tikka|tandoori|tangdi|malai tikka|boti") and not has("masala|curry|gravy|makhani"): return "kebab"
    if has("parathas?|naan|roti|rotis|kulcha|bhatura|puris?|poori|chapati|appam|parotta|bhakri|thepla|luchi") and c in ("bread", "main", "combo"): return "bread"
    if has("dal|daal|dhal|sambar"): return "dal"
    if has("bowl") and c in ("main", "combo"): return "bowl"
    if c in ("starter", "side") and has("pakoras?|pakodas?|bajji|bajjis|baje|bhajji|puffs?|cutlets?|chop|nachos|fries|hash browns?|samosas?|kachoris?|dhokla|khandvi|khaman|fritters?|bonda"): return "snack"
    if c in ("starter", "main") and has("fry|sukka|chukka|pepper fry|roast"): return "dry_fry"
    if set(cuisines) & CHINESE_CUISINE and c in ("starter", "main") and has("chilli|schezwan|szechuan|kung pao|hot garlic|black bean|hunan|dragon|honey chilli|salt and pepper|sweet and sour|garlic", t):
        return "chinese_other"
    if c == "main" and has("curry|gravy|masala|korma|kurma|makhani|kadai|kadhai|saag|palak|rogan josh|vindaloo|stew|salan|sabzi|jhol|gassi", t): return "curry"
    if c == "rice" or has("pulao|jeera rice|curd rice|lemon rice|bisi bele|khichdi|pongal"): return "rice"
    return "other"


def strip_previous(seed):
    new_ids = {k["id"] for k in NEW}
    seed["restaurants"] = [r for r in seed["restaurants"] if r["id"] not in new_ids]
    for r in seed["restaurants"]:
        r["dishes"] = [d for d in r["dishes"] if not R22.match(d["id"])]


def prefix_of(r, used):
    if r["dishes"]:
        p = r["dishes"][0]["id"][4:].split("-")[0]
    else:
        p = "".join(w[0] for w in r["id"][4:].split("-"))[:4]
    base, i = p, 2
    while p in used and used[p] != r["id"]:
        p = f"{base}{i}"; i += 1
    used[p] = r["id"]
    return p


def new_restaurant(k):
    cz = ", ".join(x if x.isupper() else x.title() if x not in ("indo-chinese",) else "Indo-Chinese" for x in k["cuisines"][:2])
    return {"id": k["id"], "name": k["name"], "area": "Koramangala",
            # Outside the Koramangala box on purpose: koramangala-only.mjs gives it its own spot (seeded by its id).
            "location": {"lat": 12.9716, "lng": 77.5946},
            "cuisines": k["cuisines"], "prepTimeMinutes": k["prep"], "packagingFeeRupees": k["pack"],
            "openHours": {"open": k["hours"][0], "close": k["hours"][1]},
            "blurb": f"{cz} in Koramangala.", "dishes": []}


def ordered(d):
    out = {k: d[k] for k in DISH_ORDER if k in d}
    out.update({k: v for k, v in d.items() if k not in out})
    return out


def main():
    seed = json.load(open(SEED))
    strip_previous(seed)
    before_r, before_d = len(seed["restaurants"]), sum(len(r["dishes"]) for r in seed["restaurants"])
    old_kinds = collections.Counter()
    for r in seed["restaurants"]:
        for i, d in enumerate(r["dishes"]):
            d["kind"] = kind_of(d, r["cuisines"])
            old_kinds[d["kind"]] += 1
            r["dishes"][i] = ordered(d)
    for k in NEW:
        seed["restaurants"].append(new_restaurant(k))
    byid = {r["id"]: r for r in seed["restaurants"]}
    used_pre = {}
    pre = {r["id"]: prefix_of(r, used_pre) for r in seed["restaurants"]}
    all_ids = {d["id"] for r in seed["restaurants"] for d in r["dishes"]}

    errs, added, per_cat, samples = [], collections.defaultdict(list), collections.Counter(), collections.defaultdict(list)
    for cat, places in PLACE.items():
        total = sum(q for _, q, _ in places)
        if total != 1000:
            errs.append(f"{cat}: quotas add up to {total}, not 1000")
        for rid, quota, prof in places:
            r = byid.get(rid)
            if not r:
                errs.append(f"{cat}: unknown kitchen {rid}"); continue
            prof = dict(prof, rid=rid)
            old = [d for d in r["dishes"] if not R22.match(d["id"])]
            existing_new = rid in {k["id"] for k in NEW}
            diets = {d["diet"] for d in old}
            veg_only = (not existing_new and "non_veg" not in diets) or rid in ("rst_tiny-whisk-cake-shop", "rst_sorbet-street")
            egg_ok = existing_new or "egg" in diets or "non_veg" in diets
            if rid == "rst_tiny-whisk-cake-shop":
                egg_ok = False
            vegan_only, jain_only = rid in VEGAN_ONLY, rid in JAIN_ONLY
            if vegan_only:
                prof["vegan_only"] = True
            if veg_only:
                prof["veg_only"] = True
            names = {d["name"].lower() for d in r["dishes"]}
            mult = 0.92 + rng(f"{rid}:price").random() * 0.2
            gs = list(GEN[cat].groups(prof))
            rng(f"{rid}:{cat}").shuffle(gs)
            got = []
            for g in gs:
                for d in g:
                    if len(got) >= quota:
                        break
                    if veg_only and d["diet"] == "non_veg": continue
                    if not egg_ok and d["diet"] == "egg": continue
                    if vegan_only and "vegan" not in d["tags"]: continue
                    if jain_only and not d["jain"]: continue
                    if d["name"].lower() in names: continue
                    names.add(d["name"].lower())
                    got.append(d)
            if len(got) < quota:
                errs.append(f"{cat}: {rid} has only {len(got)} candidates for a quota of {quota}")
            for d in got:
                d["priceRupees"] = rupees(d["priceRupees"] * mult)
                d["id"] = f"dsh_{pre[rid]}-r22-{slug(d['name'])}"
                if d["id"] in all_ids:
                    errs.append(f"duplicate id {d['id']}")
                all_ids.add(d["id"])
                errs.extend(lint(d, f"{cat}/{rid}"))
                d["allergens"] = [a for a in ORDER if a in d["allergens"]]
                added[rid].append(ordered(d))
                samples[cat].append((rid, d))
            per_cat[cat] += len(got)

    for rid, ds in added.items():
        byid[rid]["dishes"].extend(ds)
    for r in seed["restaurants"]:
        if len(r["dishes"]) > MAX_MENU:
            errs.append(f"{r['id']}: {len(r['dishes'])} dishes (max {MAX_MENU})")
        if not r["dishes"]:
            errs.append(f"{r['id']}: no dishes")

    new_kinds = collections.Counter(d["kind"] for ds in added.values() for d in ds)
    after_d = sum(len(r["dishes"]) for r in seed["restaurants"])
    for e in errs[:60]:
        print("ERR", e)
    print(f"errors {len(errs)}")
    print("per category", dict(per_cat))
    print(f"restaurants {before_r} -> {len(seed['restaurants'])}, dishes {before_d} -> {after_d}")
    print("old kinds", dict(old_kinds.most_common()))
    print("new kinds", dict(new_kinds.most_common()))
    if "--samples" in sys.argv:
        for cat, xs in samples.items():
            r = rng(f"samples:{cat}")
            print(f"\n== {cat}")
            for rid, d in r.sample(xs, 10):
                print(f"  [{rid[4:]}] {d['name']} | {d['description']} | Rs {d['priceRupees']} | {d['diet']}{' jain' if d['jain'] else ''} | "
                      f"spice {d['spiceLevel']} | {','.join(d['allergens']) or '-'} | serves {d['serves']} | {d['course']} | {','.join(d['tags'])} | {d.get('portion', '')}")
    if "--ranges" in sys.argv:
        for cat, places in PLACE.items():
            for rid, q, _ in places:
                print(f"  {cat:9} {rid:40} +{q:4} -> {len(byid[rid]['dishes'])}")
    if "--write" in sys.argv:
        if errs:
            sys.exit("not written: fix the errors above")
        open(SEED, "w").write(json.dumps(seed, indent=2, ensure_ascii=False) + "\n")
        print("written", SEED)
        for script in ("koramangala-only.mjs", "trust-data.mjs"):
            subprocess.run(["node", os.path.join(ROOT, "services/orders/scripts", script)], check=True)


main()
