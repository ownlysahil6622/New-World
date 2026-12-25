"""Dosa: batter x filling x finish x format. Rice-urad batter is gluten-free; rava, oats and wheat batters are not.
Every dosa comes with coconut chutney and sambar (a Jain dosa with Jain sambar, made without onion or garlic).
Podi (gunpowder) has sesame. Peanut chutney only where the kitchen serves it, and then it says so."""
from core import C, dish, fit

# batters: key -> (component, name piece, phrase, price add, light ok)
BAT = {
    "plain": (C("rice-urad batter", "", "", "vegan", True), "", "Crisp rice and urad dal dosa", 0, True),
    "rava": (C("rava batter", "", "G", "vegan", True), "Rava", "Lacy, crisp rava (semolina) dosa", 20, False),
    "ragi": (C("ragi batter", "", "", "vegan", True), "Ragi", "Earthy ragi and rice dosa", 20, True),
    "neer": (C("neer batter", "", "", "vegan", True), "Neer", "Soft, lacy rice-and-coconut neer dosa", 10, True),
    "pesarattu": (C("moong batter", "", "", "vegan", True), "Pesarattu", "Green moong dal pesarattu dosa", 20, True),
    "adai": (C("adai batter", "", "", "vegan", True), "Adai", "Thick, protein-rich mixed lentil adai dosa", 30, True),
    "oats": (C("oats batter", "", "G", "vegan", True), "Oats", "Crisp oats and rice dosa", 30, True),
    "millet": (C("millet batter", "", "", "vegan", True), "Foxtail Millet", "Crisp foxtail millet and urad dosa", 30, True),
    "wheat": (C("wheat batter", "", "G", "vegan", True), "Wheat", "Thin wheat-flour godhuma dosa", 0, True),
}
FIN = {"none": (None, "", 0), "ghee": (C("ghee", "", "D", "veg", True), "Ghee Roast", 30), "butter": (C("butter", "", "D", "veg", True), "Benne", 25)}
v = lambda n, al="", diet="vegan", jain=False: C(n, "", al, diet, jain)
# fillings: key -> (name, components, price add, phrase, spice, light ok, jain, course, tags)
FILL = {
    "plain": ("", [], 0, "", 1, True, False, "main", ["breakfast"]),
    "jain_plain": ("Jain Plain", [], 5, "", 1, True, True, "main", ["breakfast"]),
    "masala": ("Masala", [v("potato palya")], 20, "spiced potato and onion palya inside", 1, False, False, "main", ["breakfast", "comfort"]),
    "mysore_masala": ("Mysore Masala", [v("red chutney"), v("potato palya")], 35, "red garlic-chilli chutney and potato palya inside", 3, False, False, "main", ["breakfast"]),
    "onion": ("Onion", [v("onion")], 15, "chopped onion and green chilli roasted on top", 2, True, False, "main", ["breakfast"]),
    "podi": ("Podi", [v("gunpowder", "Z")], 20, "fiery lentil-sesame gunpowder spread inside", 3, False, False, "main", ["breakfast"]),
    "cheese": ("Cheese", [v("cheese", "D", "veg")], 50, "grated cheese melted inside", 0, False, False, "main", ["comfort"]),
    "chilli_cheese": ("Chilli Cheese", [v("cheese", "D", "veg")], 60, "cheese and chopped green chilli melted inside", 2, False, False, "main", []),
    "paneer": ("Paneer", [v("paneer bhurji", "D", "veg")], 60, "spiced paneer bhurji inside", 2, False, False, "main", ["high_protein"]),
    "palak_paneer": ("Palak Paneer", [v("palak paneer", "D", "veg")], 60, "spinach and paneer masala inside", 1, False, False, "main", ["high_protein"]),
    "mushroom": ("Mushroom Masala", [v("mushroom")], 50, "mushroom and onion masala inside", 2, False, False, "main", []),
    "schezwan": ("Schezwan", [v("schezwan", "SG")], 40, "schezwan sauce, cabbage and capsicum inside", 3, False, False, "main", []),
    "spring": ("Spring", [v("veg noodles", "SG")], 50, "soy-tossed wheat noodles and vegetables inside", 2, False, False, "main", []),
    "jini": ("Jini", [v("cheese", "D", "veg"), v("schezwan", "SG")], 70, "cabbage, capsicum, schezwan sauce and cheese, Mumbai street style", 2, False, False, "main", []),
    "pav_bhaji": ("Pav Bhaji", [v("bhaji", "DG", "veg")], 60, "buttery pav bhaji masala spread inside", 2, False, False, "main", ["comfort"]),
    "corn_cheese": ("Corn Cheese", [v("cheese", "D", "veg")], 60, "sweet corn and cheese inside", 0, False, False, "main", []),
    "tomato": ("Tomato Onion", [v("onion")], 20, "tomato, onion and coriander roasted on top", 2, True, False, "main", ["breakfast"]),
    "karam": ("Karam", [v("karam")], 25, "Andhra red chilli-garlic karam spread inside", 3, False, False, "main", ["breakfast"]),
    "jain_masala": ("Jain Masala", [v("raw banana palya", jain=True)], 25, "raw banana palya inside. No onion, garlic or potato", 1, False, True, "main", ["breakfast"]),
    "jain_paneer": ("Jain Paneer", [v("paneer", "D", "veg", True)], 60, "paneer, capsicum and tomato inside. No onion or garlic", 1, False, True, "main", ["high_protein"]),
    "egg": ("Egg", [v("egg", "E", "egg")], 40, "a beaten egg cooked onto the dosa with onion and pepper", 1, False, False, "main", ["breakfast", "high_protein"]),
    "chicken_keema": ("Chicken Keema", [v("chicken", diet="nonveg")], 110, "spiced chicken keema inside", 2, False, False, "main", ["high_protein"]),
    "mutton_keema": ("Mutton Keema", [v("mutton", diet="nonveg")], 160, "slow-cooked mutton keema inside, Madurai kari dosa style", 3, False, False, "main", ["high_protein"]),
    "chicken_chettinad": ("Chicken Chettinad", [v("chicken", diet="nonveg")], 120, "peppery Chettinad chicken masala inside", 3, False, False, "main", ["high_protein"]),
    "prawn": ("Prawn Masala", [v("prawns", "H", "nonveg")], 170, "coastal prawn masala inside", 3, False, False, "main", ["high_protein"]),
    "sweet": ("Coconut Jaggery", [v("coconut jaggery")], 30, "fresh coconut and jaggery folded inside", 0, False, False, "dessert", ["sweet"]),
    "chocolate": ("Chocolate", [v("chocolate", "DS", "veg")], 60, "melted chocolate spread inside", 0, False, False, "dessert", ["sweet"]),
}
SIDES = C("coconut chutney and sambar", "", "", "vegan")
JSIDES = C("Jain sides", "", "", "vegan", True)
PEANUT = C("peanut chutney", "", "P", "vegan", True)
FMT = ["regular", "paper", "set", "family"]


def groups(profile):
    bats, fills, fins = profile["batters"], profile["fillings"], profile.get("finishes", ["none", "ghee", "butter"])
    fmts = profile.get("formats", ["regular", "paper", "set"])
    peanut = profile.get("peanut", False)
    for bk in bats:
        bc, bname, bph, badd, blight = BAT[bk]
        for fk in fills:
            fname, fcs, fadd, fph, sp, flight, fjain, course, ftags = FILL[fk]
            if bk == "neer" and fk not in ("plain", "jain_plain", "sweet", "chicken_keema", "egg", "podi"):
                continue
            if bk in ("pesarattu", "adai") and fk not in ("plain", "onion", "podi", "masala", "paneer", "jain_masala", "egg"):
                continue
            g = []
            for nk in fins:
                ncomp, nname, nadd = FIN[nk]
                if fk in ("sweet", "chocolate") and nk == "ghee":
                    continue
                for fmt in fmts:
                    if fmt != "regular" and bk != "plain":
                        continue
                    if fmt == "set" and fk not in ("plain", "jain_plain", "masala", "onion", "podi", "jain_masala"):
                        continue
                    if fmt in ("paper", "family") and course == "dessert":
                        continue
                    jain = fjain
                    pre = []
                    if fname.startswith("Jain "):
                        pre, fname2 = ["Jain"], fname[5:]
                        if fname2 == "Plain" and (nname or fmt != "regular" or bname):
                            fname2 = ""
                    else:
                        fname2 = fname
                    parts = pre + [p for p in (nname, fname2) if p]
                    if fmt == "set":
                        name = " ".join(parts + ["Set Dosa"])
                    elif fmt == "paper":
                        name = " ".join(parts + ["Paper Dosa"])
                    elif fmt == "family":
                        name = " ".join(parts + ["Family Paper Dosa (Serves 2)"])
                    else:
                        name = " ".join(parts + ([bname] if bname else []) + ["Dosa"])
                    if fk == "plain" and nk == "none" and fmt == "regular":
                        name = f"{bname} Dosa" if bname else "Plain Dosa"
                    # description
                    if fmt == "set":
                        lead = "Three soft, spongy set dosas"
                    elif fmt == "paper":
                        lead = "A metre-long, paper-thin crisp dosa"
                    elif fmt == "family":
                        lead = "An extra-long paper dosa for two to share"
                    else:
                        lead = bph
                    bits = []
                    if nk == "ghee":
                        bits.append("roasted in ghee")
                    elif nk == "butter":
                        bits.append("finished with a generous dollop of butter")
                    if fph:
                        bits.append(fph)
                    desc = lead + (", " + ", ".join(bits) if bits else "") + "."
                    side = "Coconut chutney and Jain sambar made without onion or garlic." if jain else (
                        "Coconut chutney, peanut chutney and sambar." if peanut else "Coconut chutney and sambar.")
                    if course == "dessert":
                        side = ""
                    desc = fit(desc, side)
                    serves = 2 if fmt == "family" else 1
                    comps = [bc, ncomp, (JSIDES if jain else SIDES) if course != "dessert" else None,
                             PEANUT if peanut and course != "dessert" else None] + fcs
                    light = blight and flight and nk == "none" and fmt in ("regular", "set", "paper") and serves == 1
                    tags = list(ftags) + (["light"] if light else [])
                    price = 80 + badd + fadd + nadd + (30 if fmt == "paper" else 0) + (10 if fmt == "set" else 0)
                    price = price * (1.9 if fmt == "family" else 1)
                    style = fmt if fmt in ("set", "paper") else ("paper" if fmt == "family" else (
                        bk if bk != "plain" else ({"ghee": "ghee_roast", "butter": "benne"}.get(nk, "plain") if fk in ("plain", "jain_plain") else fk)))
                    g.append(dish("dosa", name, desc, comps, price, course, serves, sp, tags,
                                  {"set": "3 pieces", "family": "1 extra-long dosa"}.get(fmt, "1 dosa"), jain=jain, style=style or "plain"))
            yield g
