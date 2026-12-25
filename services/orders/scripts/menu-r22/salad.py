"""Salads: protein x base, one dressing and one crunch chosen per kitchen, in Regular and Large.
Dressings and crunch declare their own allergens (honey mustard = mustard, sesame-soy = sesame + soy + gluten,
peanut-lime = peanut, classic Caesar = anchovy + egg + parmesan + mustard, croutons = gluten ...)."""
from core import C, dish, rng, fit

# bases: key -> (name, component, phrase, low-carb, protein groups allowed)
BASE = {
    "garden": ("Garden", C("lettuce", "", "", "vegan", True), "Crisp lettuce, cucumber and cherry tomato", True, "*"),
    "spinach": ("Baby Spinach", C("spinach", "", "", "vegan", True), "Baby spinach, cucumber and cherry tomato", True, "*"),
    "rocket": ("Rocket", C("rocket", "", "", "vegan", True), "Peppery rocket leaves and cherry tomato", True, "*"),
    "kale": ("Kale", C("kale", "", "", "vegan", True), "Massaged kale with shaved cucumber", True, "*"),
    "quinoa": ("Quinoa", C("quinoa", "", "", "vegan", True), "Fluffy quinoa with cucumber, peppers and herbs", False, "*"),
    "couscous": ("Couscous", C("couscous", "", "G", "vegan", True), "Herbed wheat couscous with cucumber and tomato", False, "*"),
    "millet": ("Millet", C("millet", "", "", "vegan", True), "Foxtail millet with cucumber, carrot and herbs", False, "*"),
    "sprouts": ("Sprouts", C("sprouts", "", "", "vegan", True), "Sprouted moong with cucumber, tomato and lemon", False, "veg,paneer,egg,chicken"),
    "kachumber": ("Kachumber", C("kachumber", "", "", "vegan"), "Diced cucumber, tomato and onion with green chilli", True, "veg,paneer,chicken,chickpea"),
    "greek": ("Greek", C("greek", "", "D", "veg", True), "Cucumber, tomato, olives and feta", True, "veg,chicken,prawn,falafel,chickpea,tofu"),
    "slaw": ("Asian Slaw", C("slaw", "", "", "vegan", True), "Shredded cabbage, carrot and peppers", True, "veg,chicken,prawn,tofu,edamame,fish,paneer"),
    "soba": ("Soba Noodle", C("soba", "", "SG", "vegan"), "Chilled buckwheat-and-wheat soba noodles with cucumber and spring onion", False, "veg,chicken,prawn,tofu,edamame"),
    "pasta": ("Pasta", C("pasta", "", "G", "vegan", True), "Chilled fusilli pasta with peppers, olives and cherry tomato", False, "veg,chicken,paneer,tuna,feta"),
    "beet": ("Roasted Beetroot", C("beetroot", "", "", "vegan"), "Roasted beetroot with greens and orange segments", False, "veg,feta,chickpea,paneer,tofu"),
    "watermelon": ("Watermelon", C("watermelon", "", "", "vegan", True), "Chilled watermelon with mint and cucumber", False, "veg,feta"),
    "caesar": ("Caesar", C("romaine", "", "", "vegan", True), "Crisp romaine with shaved parmesan", True, "veg,chicken,prawn,egg,paneer,tofu"),
}
# proteins: key -> (name, components, phrase, price add, high protein, fried, group)
PRO = {
    "veg": ("", [], "", 0, False, False, "veg"),
    "grilled_chicken": ("Grilled Chicken", [C("chicken", "", "", "nonveg")], "herb-grilled chicken breast", 90, True, False, "chicken"),
    "peri_chicken": ("Peri-Peri Chicken", [C("chicken", "", "", "nonveg")], "peri-peri grilled chicken", 90, True, False, "chicken"),
    "tikka_chicken": ("Chicken Tikka", [C("chicken", "", "", "nonveg"), C("curd", "", "D", "veg")], "curd-marinated chicken tikka", 100, True, False, "chicken"),
    "smoked_chicken": ("Smoked Chicken", [C("chicken", "", "", "nonveg")], "sliced smoked chicken", 100, True, False, "chicken"),
    "tuna": ("Tuna", [C("tuna", "", "F", "nonveg")], "flaked tuna", 120, True, False, "tuna,fish"),
    "salmon": ("Smoked Salmon", [C("salmon", "", "F", "nonveg")], "smoked salmon ribbons", 220, True, False, "fish"),
    "prawn": ("Grilled Prawn", [C("prawns", "", "H", "nonveg")], "garlic-grilled prawns", 170, True, False, "prawn"),
    "egg": ("Boiled Egg", [C("egg", "", "E", "egg")], "two soft-boiled eggs", 40, True, False, "egg"),
    "paneer_tikka": ("Paneer Tikka", [C("paneer", "", "D", "veg", True), C("curd", "", "D", "veg", True)], "curd-marinated paneer tikka", 70, True, False, "paneer"),
    "grilled_paneer": ("Grilled Paneer", [C("paneer", "", "D", "veg", True)], "grilled paneer cubes", 70, True, False, "paneer"),
    "tofu": ("Sesame Tofu", [C("tofu", "", "SZ", "vegan")], "sesame-crusted tofu", 60, True, False, "tofu"),
    "chickpea": ("Chickpea", [C("chickpeas", "", "", "vegan", True)], "spiced chickpeas", 30, False, False, "chickpea"),
    "falafel": ("Falafel", [C("falafel", "", "GZ", "vegan")], "crisp falafel", 60, False, True, "falafel"),
    "feta": ("Feta", [C("feta", "", "D", "veg", True)], "crumbled feta", 60, False, False, "feta"),
    "halloumi": ("Grilled Halloumi", [C("halloumi", "", "D", "veg", True)], "grilled halloumi", 110, True, False, "paneer"),
    "edamame": ("Edamame", [C("edamame", "", "S", "vegan", True)], "edamame beans", 50, True, False, "edamame"),
    "mushroom": ("Grilled Mushroom", [C("mushroom", "", "", "vegan")], "grilled mushrooms", 40, False, False, "veg"),
}
# dressings: key -> (phrase, components, sweet)
DR = {
    "lemon": ("lemon and herb vinaigrette", [], False),
    "balsamic": ("balsamic vinaigrette", [], False),
    "honeymustard": ("honey mustard dressing", [C("honey mustard", "", "M", "veg")], True),
    "sesamesoy": ("sesame-soy dressing", [C("sesame soy", "", "ZSG", "vegan")], False),
    "peanutlime": ("peanut-lime dressing with soy sauce", [C("peanut lime", "", "PSG", "vegan")], False),
    "tahini": ("tahini-lemon dressing", [C("tahini", "", "Z", "vegan", True)], False),
    "yoghurt": ("yoghurt-mint dressing", [C("yoghurt", "", "D", "veg", True)], False),
    "miso": ("miso-ginger dressing", [C("miso", "", "SG", "vegan")], False),
    "chillilime": ("chilli-lime dressing", [C("chilli lime", "", "", "vegan", True, spice=1)], False),
    "mustard": ("wholegrain mustard vinaigrette", [C("mustard", "", "M", "vegan", True)], False),
    "orange": ("orange-ginger dressing", [], True),
    "goddess": ("green goddess yoghurt dressing", [C("yoghurt", "", "D", "veg", True)], False),
    "pesto": ("basil pesto dressing with pine nuts and parmesan", [C("pesto", "", "DT", "veg", True)], False),
    "caesar": ("classic Caesar dressing (anchovy, egg yolk, parmesan, mustard)", [C("caesar", "", "FEDM", "nonveg")], False),
    "veg_caesar": ("eggless Caesar dressing with parmesan and mustard", [C("veg caesar", "", "DM", "veg", True)], False),
}
CR = {
    "none": ("", [], False),
    "croutons": ("garlic croutons", [C("croutons", "", "G", "vegan")], True),
    "almonds": ("toasted almonds", [C("almonds", "", "T", "vegan", True)], False),
    "walnuts": ("walnuts", [C("walnuts", "", "T", "vegan", True)], False),
    "seeds": ("pumpkin and sunflower seeds", [], False),
    "sesame": ("toasted sesame seeds", [C("sesame", "", "Z", "vegan", True)], False),
    "peanuts": ("roasted peanuts", [C("peanuts", "", "P", "vegan", True)], False),
    "wonton": ("crisp wonton strips", [C("wonton", "", "G", "vegan")], True),
    "pomegranate": ("pomegranate", [], False),
}
DRESS_FOR = {
    "garden": ["lemon", "balsamic", "honeymustard", "mustard", "goddess"], "spinach": ["balsamic", "honeymustard", "lemon", "orange"],
    "rocket": ["balsamic", "lemon", "pesto"], "kale": ["tahini", "lemon", "goddess", "balsamic"], "quinoa": ["lemon", "tahini", "chillilime", "yoghurt"],
    "couscous": ["lemon", "tahini", "yoghurt"], "millet": ["lemon", "chillilime", "yoghurt"], "sprouts": ["chillilime", "lemon"],
    "kachumber": ["chillilime", "lemon", "yoghurt"], "greek": ["lemon"], "slaw": ["sesamesoy", "peanutlime", "miso"],
    "soba": ["sesamesoy", "miso", "peanutlime"], "pasta": ["pesto", "balsamic", "lemon"], "beet": ["orange", "balsamic", "yoghurt"],
    "watermelon": ["chillilime", "lemon"], "caesar": ["caesar", "veg_caesar"],
}
CRUNCH_FOR = {
    "garden": ["croutons", "seeds", "walnuts", "none"], "spinach": ["walnuts", "almonds", "seeds", "pomegranate"], "rocket": ["walnuts", "almonds", "seeds"],
    "kale": ["almonds", "seeds", "pomegranate"], "quinoa": ["seeds", "pomegranate", "almonds"], "couscous": ["pomegranate", "almonds"],
    "millet": ["seeds", "pomegranate", "peanuts"], "sprouts": ["peanuts", "pomegranate", "none"], "kachumber": ["none", "peanuts", "pomegranate"],
    "greek": ["none"], "slaw": ["peanuts", "sesame", "wonton"], "soba": ["sesame", "peanuts"], "pasta": ["none", "seeds"],
    "beet": ["walnuts", "seeds"], "watermelon": ["seeds", "none"], "caesar": ["croutons", "seeds"],
}
SIZES = [("", 1, 1.0, "1 bowl (350 g)"), (" (Large)", 1, 1.4, "1 large bowl (500 g)")]


def groups(profile):
    rid = profile["rid"]
    bases = profile.get("bases", list(BASE))
    pros = profile.get("proteins", list(PRO))
    for bk in bases:
        bname, bc, bph, lowcarb, allowed = BASE[bk]
        for pk in pros:
            pname, pcs, pph, padd, hp, fried, grp = PRO[pk]
            if allowed != "*" and not set(grp.split(",")) & set(allowed.split(",")):
                continue
            if bk == "greek" and pk == "feta":
                continue
            r = rng(f"{rid}:{bk}:{pk}")
            dk = r.choice(DRESS_FOR[bk])
            if dk == "caesar" and pcs and all(c.diet != "nonveg" for c in pcs) or (dk == "caesar" and not pcs):
                dk = "veg_caesar"
            if profile.get("vegan_only") or profile.get("veg_only"):
                if dk in ("caesar",):
                    dk = "veg_caesar"
            ck = r.choice(CRUNCH_FOR[bk])
            dph, dcs, sweet = DR[dk]
            cph, ccs, carbcrunch = CR[ck]
            name = " ".join(x for x in (pname, bname) if x) + " Salad"
            if not pname and bk in ("garden", "caesar", "greek"):
                name = {"garden": "Garden Salad", "caesar": "Classic Caesar Salad", "greek": "Greek Salad"}[bk]
            if not pname and bk == "caesar" and dk == "veg_caesar":
                name = "Veg Caesar Salad"
            topping = ", ".join(x for x in (pph, cph) if x)
            desc = f"{bph}" + (f", with {topping}" if topping else "") + f", in a {dph}."
            if len(desc) > 160:
                desc = f"{bph}" + (f", with {pph}" if pph else "") + f", in a {dph}."
            g = []
            for (sl, serves, mult, portion) in SIZES:
                large = bool(sl)
                hp_ok = hp and not carbcrunch and not sweet
                keto = hp_ok and lowcarb and bk not in ("beet", "watermelon") and ck not in ("pomegranate",) and grp not in ("chickpea", "falafel")
                tags = []
                if not fried and not large and bk not in ("pasta", "caesar") and not carbcrunch and dk not in ("caesar", "veg_caesar", "honeymustard"):
                    tags.append("light")
                if hp_ok:
                    tags.append("high_protein")
                if keto:
                    tags.append("keto")
                comps = [bc] + pcs + dcs + ccs
                g.append(dish("salad", name + sl, desc, comps, (200 + padd) * mult, "main", serves, None, tags, portion))
            yield g
