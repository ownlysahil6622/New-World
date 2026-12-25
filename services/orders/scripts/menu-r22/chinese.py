"""Indo-Chinese: base x sauce style x dry/gravy, plus noodles, fried rice, soups, rolls and combos.
Soy sauce = soy + gluten. Batter (maida, cornflour) = gluten. Kung pao = peanut. Dragon = cashew. Sesame oil = sesame."""
from core import C, dish, fit

# ---------- bases: (component, name, phrase, price add, high_protein) ----------
B = {
    "paneer": (C("paneer", "", "D", "veg"), "Paneer", "paneer cubes", 40, True),
    "gobi": (C("gobi", "", "G", "vegan"), "Gobi", "batter-fried cauliflower", 0, False),
    "babycorn": (C("baby corn", "", "G", "vegan"), "Baby Corn", "batter-fried baby corn", 10, False),
    "mushroom": (C("mushroom", "", "", "vegan"), "Mushroom", "button mushrooms", 20, False),
    "tofu": (C("tofu", "", "S", "vegan"), "Tofu", "silken-firm tofu", 40, True),
    "vegballs": (C("veg balls", "", "G", "vegan"), "Veg", "cabbage-carrot balls bound with maida", 0, False),
    "potato": (C("potato", "", "G", "vegan"), "Potato", "crisp potato fingers in batter", 0, False),
    "lotus": (C("lotus stem", "", "G", "vegan"), "Lotus Stem", "crisp lotus stem slices in batter", 40, False),
    "broccoli": (C("broccoli", "", "", "vegan"), "Broccoli", "broccoli florets", 30, False),
    "soya": (C("soya chunks", "", "S", "vegan"), "Soya Chunk", "soya chunks", 10, True),
    "corn": (C("corn", "", "G", "vegan"), "Corn", "golden-fried sweet corn kernels in batter", 0, False),
    "chicken": (C("chicken", "", "", "nonveg"), "Chicken", "boneless chicken", 70, True),
    "prawn": (C("prawns", "", "H", "nonveg"), "Prawns", "prawns", 150, True),
    "fish": (C("fish", "", "F", "nonveg"), "Fish", "basa fish fillet", 110, True),
    "egg": (C("egg", "", "E", "egg"), "Egg", "boiled eggs", 10, True),
}
SOY = C("soy sauce", "", "SG", "vegan")
# Styles: (key, name, position p=prefix s=suffix, allergens comp, spice, formats, phrase, bases or None for all)
ALLV = list(B)
S = [
    ("chilli", "Chilli", "p", SOY, 2, "dg", "tossed with green chilli, capsicum, onion and soy sauce", None),
    ("manchurian", "Manchurian", "s", SOY, 2, "dg", "in a garlic-ginger-soy manchurian sauce with spring onion", ["vegballs", "gobi", "paneer", "mushroom", "babycorn", "chicken", "fish", "prawn", "soya"]),
    ("schezwan", "Schezwan", "p", C("schezwan", "", "SG", "vegan"), 3, "dg", "in fiery schezwan sauce with dried red chilli and garlic", None),
    ("hotgarlic", "Hot Garlic", "p", SOY, 3, "dg", "in a hot garlic sauce with red chilli and soy sauce", None),
    ("pepper", "Black Pepper", "p", SOY, 2, "d", "wok-tossed with crushed black pepper, onion and soy sauce", None),
    ("saltpepper", "Salt and Pepper", "p", C("batter", "", "G", "vegan"), 1, "d", "crisp-fried in a light batter, tossed with salt, pepper, garlic and spring onion", ["paneer", "tofu", "babycorn", "mushroom", "corn", "chicken", "prawn", "fish", "lotus"]),
    ("kungpao", "Kung Pao", "p", C("kung pao", "", "PSG", "vegan"), 2, "d", "with roasted peanuts, dried red chilli and soy sauce", ["paneer", "tofu", "chicken", "prawn", "mushroom", "babycorn", "potato"]),
    ("hunan", "Hunan", "p", SOY, 3, "dg", "in a smoky Hunan chilli sauce with soy sauce", ["paneer", "tofu", "chicken", "prawn", "fish", "mushroom"]),
    ("honeychilli", "Honey Chilli", "p", C("honey chilli", "", "SGZ", "veg"), 2, "d", "glazed in honey, chilli and soy sauce, finished with sesame seeds", ["potato", "lotus", "gobi", "babycorn", "chicken"]),
    ("sweetsour", "Sweet and Sour", "p", C("batter", "", "G", "vegan"), 0, "g", "in a tangy tomato-vinegar sauce with pineapple, capsicum and onion", ["paneer", "vegballs", "chicken", "prawn", "fish", "tofu"]),
    ("lemon", "Lemon Coriander", "p", C("lemon sauce", "", "", "vegan"), 1, "dg", "in a light lemon and fresh coriander sauce", ["paneer", "tofu", "chicken", "prawn", "fish", "mushroom", "broccoli"]),
    ("dragon", "Dragon", "p", C("dragon sauce", "", "SGT", "vegan"), 3, "d", "with cashews, red chilli and a sweet-spicy dragon sauce", ["paneer", "chicken", "prawn", "potato", "babycorn"]),
    ("gingerscallion", "Ginger Spring Onion", "p", SOY, 1, "dg", "with fresh ginger, spring onion and light soy sauce", ["chicken", "fish", "prawn", "tofu", "mushroom", "broccoli", "paneer"]),
    ("blackbean", "Black Bean", "p", SOY, 1, "dg", "in a fermented black bean and soy sauce with peppers", ["chicken", "fish", "prawn", "tofu", "mushroom", "broccoli", "paneer"]),
    ("buttergarlic", "Butter Garlic", "p", C("butter", "", "D", "veg"), 1, "d", "tossed in butter, garlic and parsley", ["prawn", "mushroom", "chicken", "fish", "paneer", "broccoli"]),
    ("burntgarlic", "Burnt Garlic", "p", SOY, 1, "d", "tossed with burnt garlic, spring onion and soy sauce", ["chicken", "prawn", "mushroom", "broccoli", "paneer", "babycorn", "tofu"]),
    ("crispy", "Crispy Fried", "p", C("batter", "", "G", "vegan"), 1, "d", "in a crisp golden batter with chilli salt", ["corn", "babycorn", "lotus", "chicken", "prawn", "potato", "fish"]),
    ("sesame", "Sesame", "p", C("sesame glaze", "", "ZSG", "vegan"), 1, "d", "in a sticky sesame-soy glaze with toasted sesame seeds", ["chicken", "tofu", "paneer", "prawn", "potato"]),
    ("chillioil", "Szechuan Chilli Oil", "p", C("chilli oil", "", "ZSG", "vegan"), 3, "d", "in Szechuan pepper chilli oil with sesame and soy sauce", ["chicken", "tofu", "paneer", "mushroom", "prawn"]),
    ("cantonese", "Cantonese", "p", SOY, 1, "g", "in a mild Cantonese-style soy and garlic gravy with vegetables", ["chicken", "prawn", "fish", "tofu", "paneer", "mushroom", "broccoli"]),
    ("garlicpepper", "Garlic Pepper", "p", SOY, 2, "d", "with crushed garlic, black pepper and soy sauce", ["chicken", "prawn", "mushroom", "paneer", "babycorn", "fish"]),
    ("mapo", "Mapo", "p", C("mapo sauce", "", "SG", "vegan"), 3, "g", "in a spicy chilli bean and soy sauce with spring onion", ["tofu"]),
]

PROT = {  # for noodles / rice / soups: (component list, name, price add, hp)
    "veg": ([C("veg", "", "", "vegan")], "Veg", 0, False),
    "paneer": ([B["paneer"][0]], "Paneer", 40, True),
    "mushroom": ([B["mushroom"][0]], "Mushroom", 20, False),
    "egg": ([B["egg"][0]], "Egg", 20, False),
    "chicken": ([B["chicken"][0]], "Chicken", 60, True),
    "prawn": ([B["prawn"][0]], "Prawn", 120, True),
    "mixed": ([B["chicken"][0], B["prawn"][0], B["egg"][0]], "Mixed Meat", 130, True),
    "tofu": ([B["tofu"][0]], "Tofu", 30, True),
}
PROT_DESC = {"veg": "cabbage, carrot, beans and capsicum", "paneer": "paneer and vegetables", "mushroom": "mushroom and vegetables",
             "egg": "scrambled egg and vegetables", "chicken": "shredded chicken and vegetables", "prawn": "prawns and vegetables",
             "mixed": "chicken, prawns, egg and vegetables", "tofu": "tofu and vegetables"}
NOODLE = C("hakka noodles", "", "G", "vegan")
RICE = C("rice", "", "", "vegan")
# (name piece, components, spice, phrase)
NSTYLE = [
    ("Hakka Noodles", [SOY], 1, "Wok-tossed eggless wheat noodles with {p}, soy sauce and spring onion."),
    ("Schezwan Noodles", [C("schezwan", "", "SG", "vegan")], 3, "Wheat noodles tossed in fiery schezwan sauce with {p}."),
    ("Chilli Garlic Noodles", [SOY], 2, "Wheat noodles with {p}, burnt chilli, garlic and soy sauce."),
    ("Burnt Garlic Noodles", [SOY], 1, "Wheat noodles with {p}, burnt garlic and spring onion."),
    ("Singapore Rice Noodles", [SOY], 2, "Thin rice noodles with {p}, a little curry powder and soy sauce."),
    ("Pan-Fried Noodles", [SOY], 1, "Crisp pan-fried wheat noodles under a glossy gravy of {p}."),
    ("Black Pepper Noodles", [SOY], 2, "Wheat noodles with {p}, crushed black pepper and soy sauce."),
    ("Shanghai Noodles", [SOY], 1, "Thick wheat noodles with {p} in a dark soy glaze."),
]
RSTYLE = [
    ("Fried Rice", [SOY], 1, "Wok-fried rice with {p}, soy sauce and spring onion."),
    ("Schezwan Fried Rice", [C("schezwan", "", "SG", "vegan")], 3, "Rice wok-fried in fiery schezwan sauce with {p}."),
    ("Burnt Garlic Fried Rice", [SOY], 1, "Rice wok-fried with burnt garlic, {p} and spring onion."),
    ("Chilli Garlic Fried Rice", [SOY], 2, "Rice wok-fried with chilli, garlic, {p} and soy sauce."),
    ("Singapore Fried Rice", [SOY], 2, "Rice wok-fried with {p}, curry powder and soy sauce."),
    ("Hong Kong Fried Rice", [SOY], 2, "Rice wok-fried with {p}, red chilli paste and soy sauce."),
    ("Pot Rice", [SOY], 1, "Rice with {p} in a light soy gravy, served in a clay pot."),
]
SOUPS = [
    ("Hot and Sour Soup", [SOY], 2, "Peppery, vinegary soup with {p}, mushroom, tofu and soy sauce.", False, [C("tofu", "", "S", "vegan")]),
    ("Manchow Soup", [SOY, C("fried noodles", "", "G", "vegan")], 2, "Garlic-ginger soup with {p} and soy sauce, crisp fried noodles on top.", False, []),
    ("Sweet Corn Soup", [], 0, "Thick, gentle sweet corn soup with {p}.", True, []),
    ("Lemon Coriander Soup", [], 1, "Clear lemon and coriander broth with {p}.", True, []),
    ("Talumein Soup", [SOY, NOODLE], 1, "Clear broth with {p}, wheat noodles and soy sauce.", False, []),
    ("Clear Soup", [], 0, "Light clear broth with {p} and spring onion.", True, []),
    ("Wonton Soup", [C("wontons", "", "G", "vegan")], 0, "Clear broth with wheat-wrapper wontons of {p}.", False, []),
]
SPRING = [
    ("Veg Spring Rolls (4 pcs)", "Crisp wheat-wrapper rolls stuffed with cabbage, carrot and glass noodles. Sweet chilli dip.", "veg", 0),
    ("Chicken Spring Rolls (4 pcs)", "Crisp wheat-wrapper rolls stuffed with shredded chicken and cabbage. Sweet chilli dip.", "chicken", 60),
    ("Paneer Spring Rolls (4 pcs)", "Crisp wheat-wrapper rolls stuffed with paneer and vegetables. Sweet chilli dip.", "paneer", 40),
    ("Prawn Spring Rolls (4 pcs)", "Crisp wheat-wrapper rolls stuffed with minced prawns and cabbage. Sweet chilli dip.", "prawn", 110),
]
ROLL_WRAP = C("spring roll wrapper", "", "G", "vegan")


def _name(st, bname, fmt):
    core = f"{bname} {st[1]}" if st[2] == "s" else f"{st[1]} {bname}"
    if len(st[5]) > 1:
        core += " (Dry)" if fmt == "d" else " (Gravy)"
    return core


def groups(profile):
    secs = profile.get("sections", "sbnrqc")  # s styles, n noodles, r rice, q soups, o rolls, c combos
    only = profile.get("styles")
    if "s" in secs:
        for st in S:
            if only and st[0] not in only:
                continue
            for bk in (st[7] or ALLV):
                comp, bname, bph, add, hp = B[bk]
                if st[0] == "manchurian" and bk == "vegballs":
                    bname = "Veg"
                elif bk == "vegballs":
                    continue
                g = []
                for fmt in st[5]:
                    name = _name(st, bname, fmt)
                    if fmt == "d":
                        desc = f"{bph[0].upper() + bph[1:]} {st[6]}."
                        desc = fit(desc, "Dry, with crisp edges." if len(st[5]) > 1 else "")
                        course, price = "starter", 210 + add
                    else:
                        desc = f"{bph[0].upper() + bph[1:]} {st[6]}, with plenty of gravy for steamed rice."
                        course, price = "main", 230 + add
                    tags = (["high_protein"] if hp and st[0] not in ("crispy", "saltpepper", "honeychilli", "sweetsour") else [])
                    tags += ["dinner"] if fmt == "g" else []
                    kind = "manchurian" if st[0] == "manchurian" else "chinese_other"
                    g.append(dish(kind, name, desc, [comp, st[3]], price, course, 1, max(st[4], 0), tags,
                                  "1 plate (8-10 pieces)" if fmt == "d" else "1 bowl (400 g)"))
                yield g
    if "n" in secs:
        for (nm, comps, sp, ph) in NSTYLE:
            for pk, (pc, pname, add, hp) in PROT.items():
                base = RICE if "Rice Noodles" in nm else NOODLE
                yield [dish("noodles", f"{pname} {nm}", ph.format(p=PROT_DESC[pk]), [base] + comps + pc, 200 + add, "main", 1, sp,
                            ["comfort"] + (["dinner"] if pk in ("chicken", "mixed", "prawn") else []), "1 box (450 g)")]
    if "r" in secs:
        for (nm, comps, sp, ph) in RSTYLE:
            for pk, (pc, pname, add, hp) in PROT.items():
                yield [dish("fried_rice", f"{pname} {nm}", ph.format(p=PROT_DESC[pk]), [RICE] + comps + pc, 190 + add, "rice", 1, sp,
                            ["comfort"], "1 box (450 g)")]
    if "q" in secs:
        for (nm, comps, sp, ph, light, extra) in SOUPS:
            for pk in ("veg", "chicken", "prawn", "mushroom", "egg"):
                if pk in ("prawn", "egg", "mushroom") and nm in ("Manchow Soup", "Talumein Soup"):
                    continue
                pc, pname, add, hp = PROT[pk]
                p = {"veg": "finely chopped vegetables", "chicken": "shredded chicken", "prawn": "small prawns",
                     "mushroom": "sliced mushroom", "egg": "egg ribbons"}[pk]
                if pk == "egg" and nm != "Sweet Corn Soup":
                    continue
                yield [dish("soup", f"{pname} {nm}", ph.format(p=p), comps + pc + extra, 130 + add // 2, "starter", 1, sp,
                            ["light"] if light else [], "1 bowl (300 ml)")]
    if "o" in secs:
        for (nm, desc, pk, add) in SPRING:
            yield [dish("chinese_other", nm, desc, [ROLL_WRAP] + PROT[pk][0], 180 + add, "starter", 1, 1, [], "4 pieces")]
    if "c" in secs:
        for (sk, bk) in [("chilli", "chicken"), ("chilli", "paneer"), ("manchurian", "gobi"), ("manchurian", "vegballs"),
                         ("schezwan", "chicken"), ("hotgarlic", "prawn"), ("chilli", "mushroom"), ("manchurian", "chicken"),
                         ("chilli", "fish"), ("blackbean", "tofu"), ("kungpao", "chicken"), ("chilli", "babycorn")]:
            st = next(x for x in S if x[0] == sk)
            comp, bname, bph, add, hp = B[bk]
            for (side, sc) in [("Veg Fried Rice", [RICE, SOY]), ("Veg Hakka Noodles", [NOODLE, SOY])]:
                main = _name(st, bname, "g").replace(" (Gravy)", "")
                name = f"{main} Gravy with {side} Combo"
                desc = f"{bph[0].upper() + bph[1:]} {st[6]}, with a box of {side.lower()}. A full meal for one."
                if len(desc) > 160:
                    desc = f"{main} in gravy with a box of {side.lower()}. A full meal for one."
                yield [dish("chinese_other", name, desc, [comp, st[3]] + sc, 280 + add, "combo", 1, st[4], ["dinner"], "1 bowl + 1 box")]
