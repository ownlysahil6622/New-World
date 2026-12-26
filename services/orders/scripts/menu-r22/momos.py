"""Momos: filling x style x wrapper x count. Wrappers are wheat (gluten). Every plate comes with a
roasted tomato and sesame achar (sesame), as most Himalayan kitchens serve it."""
from core import C, dish, fit

WRAP = {"wheat": (C("wheat wrapper", "", "G", "vegan", True), "", "Thin wheat wrappers"),
        "whole": (C("whole wheat wrapper", "", "G", "vegan", True), "Whole Wheat ", "Whole wheat wrappers"),
        "ragi": (C("ragi wrapper", "", "G", "vegan", True), "Ragi ", "Ragi and wheat wrappers")}
ACHAR = C("sesame achar", "", "Z", "vegan")
JACHAR = C("Jain sesame achar", "", "Z", "vegan", True)  # made without garlic
# (key, name, components, price add, filling phrase, hp, light-ok, jain)
F = [
    ("veg", "Veg", [C("veg", "", "", "vegan")], 0, "cabbage, carrot, onion and ginger", False, True, False),
    ("paneer", "Paneer", [C("paneer", "", "D", "veg")], 30, "spiced paneer and onion", True, True, False),
    ("corncheese", "Corn and Cheese", [C("cheese", "", "D", "veg")], 30, "sweet corn and melted cheese", False, False, False),
    ("mushroom", "Mushroom", [C("mushroom", "", "", "vegan")], 20, "mushroom, onion and garlic", False, True, False),
    ("spinach", "Spinach and Cheese", [C("cheese", "", "D", "veg")], 30, "spinach and soft cheese", False, False, False),
    ("tofu", "Tofu", [C("tofu", "", "S", "vegan")], 20, "tofu, cabbage and spring onion", True, True, False),
    ("soya", "Soya", [C("soya", "", "S", "vegan")], 10, "minced soya, onion and coriander", True, True, False),
    ("jain", "Jain Veg", [C("jain veg", "", "", "vegan", True)], 10, "cabbage, capsicum and sweet corn. No onion, garlic or ginger", False, True, True),
    ("chicken", "Chicken", [C("chicken", "", "", "nonveg")], 30, "minced chicken, onion and coriander", True, True, False),
    ("chickencheese", "Chicken Cheese", [C("chicken", "", "", "nonveg"), C("cheese", "", "D", "veg")], 50, "minced chicken and melted cheese", True, False, False),
    ("pork", "Pork", [C("pork", "", "", "nonveg")], 50, "minced pork, ginger and spring onion", True, False, False),
    ("lamb", "Lamb", [C("lamb", "", "", "nonveg")], 80, "minced lamb, onion and Himalayan spices", True, False, False),
    ("prawn", "Prawn", [C("prawns", "", "H", "nonveg")], 100, "chopped prawns, ginger and spring onion", True, True, False),
    ("fish", "Fish", [C("fish", "", "F", "nonveg")], 70, "minced fish, coriander and ginger", True, True, False),
]
# (style key, name, components, price add, phrase, spice, course)
ST = [
    ("steamed", "Steamed", [], 0, "steamed until just tender", 1, "starter"),
    ("fried", "Fried", [], 20, "deep-fried until crisp", 1, "starter"),
    ("pan_fried", "Pan-Fried", [], 20, "pan-fried for crisp golden bottoms", 1, "starter"),
    ("tandoori", "Tandoori", [C("curd marinade", "", "D", "veg", True)], 50, "marinated in spiced curd and charred in the tandoor", 2, "starter"),
    ("jhol", "Jhol", [C("jhol", "", "Z", "vegan")], 30, "steamed and served in a tangy tomato, sesame and chilli broth", 2, "main"),
    ("kurkure", "Kurkure", [C("cornflake crumb", "", "G", "vegan")], 40, "crumbed in crushed cornflakes and fried crunchy", 1, "starter"),
    ("chilli", "Chilli", [C("soy chilli", "", "SG", "vegan")], 40, "fried, then tossed with chilli, capsicum, onion and soy sauce", 3, "starter"),
    ("afghani", "Afghani", [C("afghani cream", "", "DT", "veg")], 70, "steamed and baked in a creamy cashew and pepper sauce", 1, "starter"),
    ("butter_garlic", "Butter Garlic", [C("butter", "", "D", "veg")], 40, "steamed, then tossed in butter, garlic and parsley", 1, "starter"),
]
COUNTS = [("6 pcs", 6, 1, 0.8), ("8 pcs", 8, 1, 1.0), ("12 pcs", 12, 2, 1.4)]
SWEET = [
    ("Chocolate Momos", "Wheat wrappers filled with dark chocolate, fried crisp, dusted with cocoa.", [C("chocolate", "", "DS", "veg")]),
    ("Chocolate Hazelnut Momos", "Wheat wrappers filled with chocolate and roasted hazelnut, fried crisp.", [C("choc hazelnut", "", "DST", "veg")]),
    ("Coconut Jaggery Momos", "Steamed wheat wrappers filled with fresh coconut and jaggery, cardamom on top.", [C("coconut jaggery", "", "", "vegan")]),
]


def groups(profile):
    wraps = profile.get("wrappers", ["wheat"])
    styles = profile.get("styles")
    fills = profile.get("fillings")
    counts = profile.get("counts", ["6 pcs", "8 pcs", "12 pcs"])
    for wk in wraps:
        wc, wname, wph = WRAP[wk]
        for (fk, fname, fc, fadd, fph, hp, lightok, jain) in F:
            if fills and fk not in fills:
                continue
            for (sk, sname, sc, sadd, sph, sp, course) in ST:
                if styles and sk not in styles:
                    continue
                if jain and sk not in ("steamed", "fried", "pan_fried"):
                    continue
                g = []
                for (cl, n, serves, mult) in COUNTS:
                    if cl not in counts:
                        continue
                    name = f"{wname}{fname} {sname} Momos ({cl})"
                    desc = f"{wph}, {fph}, {sph}."
                    desc = fit(desc, "With tomato-sesame achar." if sk != "jhol" else "")
                    if len(desc) > 160:
                        desc = f"{wph}, {fph}, {sph}."
                    light = sk == "steamed" and lightok and serves == 1
                    tags = (["light"] if light else []) + (["high_protein"] if hp and sk in ("steamed", "tandoori", "jhol") else [])
                    tags += ["party"] if serves >= 2 and n >= 12 else []
                    parts = [wc, JACHAR if jain else ACHAR] + fc + sc
                    g.append(dish("momos", name, desc, parts, (120 + fadd + sadd) * mult, course, serves, sp, tags, f"{n} pieces",
                                  jain=jain, style=sk))
                yield g
    if profile.get("sweet"):
        for (nm, desc, comps) in SWEET:
            yield [dish("momos", nm + " (6 pcs)", desc, [WRAP["wheat"][0]] + comps, 160, "dessert", 1, 0, ["sweet"], "6 pieces",
                        style="fried" if "fried" in desc else "steamed")]
