"""Cakes: flavour x form (500 g, 1 kg, 2 kg, pastry slice, cupcakes, jar, bento, tea cake) x egg / eggless / vegan.
Sponge is wheat (gluten) and dairy; it has egg unless the name says Eggless (or Vegan: eggless and dairy-free).
Chocolate counts as soy (lecithin) and dairy, to be safe. Praline is cashew (tree nut)."""
from core import C, dish, fit

SPONGE = {"egg": C("sponge", "", "GED", "egg", True), "eggless": C("eggless sponge", "", "GD", "veg", True),
          "vegan": C("vegan sponge", "", "G", "vegan", True)}
CREAM = C("fresh cream", "", "D", "veg", True)
CHOC = C("chocolate", "", "DS", "veg", True)
DCHOC = C("dark chocolate (dairy-free)", "", "S", "vegan", True)
v = lambda al="", diet="vegan", jain=True: C("x", "", al, diet, jain)
# flavours: (name, components, phrase, price add, tea-cake friendly, vegan friendly)
FL = [
    ("Chocolate Truffle", [CHOC], "chocolate sponge layered with dark chocolate truffle ganache", 60, False, True),
    ("Black Forest", [CHOC, CREAM], "chocolate sponge with whipped cream, cherries and chocolate shavings", 30, False, False),
    ("White Forest", [CHOC, CREAM], "vanilla sponge with whipped cream, cherries and white chocolate curls", 40, False, False),
    ("Red Velvet", [v("D", "veg")], "cocoa-tinted red velvet sponge with cream cheese frosting", 80, False, False),
    ("Pineapple", [CREAM], "vanilla sponge soaked in syrup, fresh cream and pineapple", 0, False, False),
    ("Butterscotch", [CREAM, v("DT", "veg")], "vanilla sponge, butterscotch sauce, fresh cream and crunchy cashew praline", 30, False, False),
    ("Blueberry", [CREAM], "vanilla sponge with fresh cream and blueberry compote", 70, False, False),
    ("Alphonso Mango", [CREAM], "vanilla sponge with mango cream and Alphonso mango pulp", 70, False, False),
    ("Rasmalai", [CREAM, v("DT", "veg")], "saffron-milk soaked sponge with rasmalai pieces, cream and pistachio", 120, False, False),
    ("Hazelnut Praline", [CHOC, v("T")], "chocolate sponge with hazelnut praline and milk chocolate ganache", 120, False, False),
    ("Coffee Mocha", [CHOC, CREAM], "coffee-soaked chocolate sponge with mocha cream", 60, False, False),
    ("Tiramisu", [v("D", "veg")], "coffee-soaked sponge with mascarpone cream and cocoa", 130, False, False),
    ("Lemon Drizzle", [], "zesty lemon sponge with a sharp lemon glaze", 20, True, True),
    ("Carrot and Walnut", [v("TD", "veg", False)], "spiced carrot sponge with walnuts and cream cheese frosting", 80, True, False),
    ("Banana Walnut", [v("T")], "moist banana sponge studded with walnuts", 40, True, True),
    ("Tender Coconut", [CREAM], "vanilla sponge with tender coconut cream and malai", 70, False, False),
    ("Fresh Strawberry", [CREAM], "vanilla sponge with whipped cream and fresh strawberries", 70, False, False),
    ("Chocolate Orange", [CHOC], "chocolate sponge with orange zest and dark chocolate ganache", 60, False, True),
    ("Salted Caramel", [CREAM, v("D", "veg")], "vanilla sponge with salted caramel and caramel cream", 70, False, False),
    ("Dark Chocolate Fudge", [CHOC], "dense chocolate sponge with thick dark chocolate fudge", 70, False, True),
    ("Gulab Jamun", [CREAM, v("GD", "veg")], "cardamom sponge and cream with soft gulab jamun pieces", 90, False, False),
    ("Pista Rose", [CREAM, v("T")], "rose-scented sponge with pistachio cream and dried rose petals", 110, False, False),
    ("Kesar Badam", [CREAM, v("T")], "saffron sponge with almond cream and toasted almond flakes", 110, False, False),
    ("Honey Almond", [CREAM, v("T", "veg", False)], "honey-soaked sponge with fresh cream and toasted almonds", 80, True, False),
    ("Fresh Fruit", [CREAM], "vanilla sponge with whipped cream and seasonal fresh fruit", 60, False, False),
    ("Mixed Berry", [CREAM], "vanilla sponge with berry compote and whipped cream", 90, False, False),
    ("Choco Chip", [CHOC], "vanilla sponge loaded with chocolate chips", 30, True, False),
    ("Marble", [CHOC], "swirled vanilla and chocolate sponge", 10, True, False),
    ("Plum", [v("T")], "dark, spiced plum cake with soaked raisins, dates and cashews (alcohol-free)", 60, True, False),
    ("Mawa", [v("D", "veg")], "Irani-style mawa sponge with cardamom", 30, True, False),
    ("Cookies and Cream", [CREAM, v("GDS", "veg")], "vanilla sponge with cream and crushed chocolate cookies", 70, False, False),
    ("Chocolate Peanut Butter", [CHOC, v("P")], "chocolate sponge with peanut butter frosting", 80, False, False),
    ("Matcha White Chocolate", [CHOC], "green tea sponge with white chocolate ganache", 120, False, False),
    ("Filter Coffee", [CREAM], "chicory-coffee sponge with filter coffee cream", 60, False, False),
    ("Gulkand Paan", [CREAM], "betel-leaf cream, gulkand and fennel on vanilla sponge", 90, False, False),
    ("Coconut Jaggery", [], "jaggery sponge with toasted coconut", 30, True, True),
    ("Almond Praline", [CREAM, v("T")], "vanilla sponge with almond praline cream", 90, False, False),
    ("Chocolate Overload", [CHOC], "three chocolate sponges, chocolate ganache and chocolate shards", 110, False, False),
    ("Litchi Rose", [CREAM], "vanilla sponge with litchi cream and rose syrup", 90, False, False),
    ("Caramel Pecan", [CREAM, v("TD", "veg")], "brown sugar sponge with caramel cream and candied pecans", 120, False, False),
    ("Choco Mint", [CHOC, CREAM], "chocolate sponge with mint cream and dark chocolate", 70, False, False),
    ("Orange Almond", [v("T")], "orange-zest sponge with ground almonds", 50, True, True),
    ("Lemon Blueberry", [CREAM], "lemon sponge with blueberry compote and lemon cream", 80, False, False),
    ("Rainbow", [CREAM], "six thin colourful vanilla layers with whipped cream", 70, False, False),
    ("Spiced Caramel Biscuit", [CREAM, v("GDS", "veg")], "vanilla sponge with caramelised biscuit spread and cream", 100, False, False),
]
CHEESE = [  # cheesecakes: cream cheese (dairy), biscuit base (gluten); baked ones have egg unless Eggless
    ("New York", "classic vanilla baked cheesecake"), ("Blueberry", "baked cheesecake topped with blueberry compote"),
    ("Mango", "baked cheesecake with an Alphonso mango layer"), ("Strawberry", "baked cheesecake with a strawberry glaze"),
    ("Salted Caramel", "baked cheesecake with salted caramel"), ("Chocolate Hazelnut", "chocolate hazelnut baked cheesecake"),
    ("Lemon", "zesty lemon baked cheesecake"), ("Mixed Berry", "baked cheesecake with mixed berry compote"),
    ("Rasmalai", "baked cheesecake with rasmalai and pistachio"), ("Filter Coffee", "baked cheesecake with a coffee swirl"),
]
CHEESE_EXTRA = {"Chocolate Hazelnut": C("hz", "", "TDS", "veg"), "Rasmalai": C("rm", "", "TD", "veg")}
# forms: key -> (name suffix, kind, weightG, serves, price multiplier vs 500 g, portion, party)
FORMS = {
    "500": (" Cake (500 g)", "cake", 500, 4, 1.0, "500 g, about 6 slices", True),
    "1000": (" Cake (1 kg)", "cake", 1000, 8, 1.85, "1 kg, about 12 slices", True),
    "2000": (" Cake (2 kg)", "cake", 2000, 16, 3.5, "2 kg, about 24 slices", True),
    "slice": (" Pastry", "pastry", 120, 1, 0.26, "1 slice (120 g)", False),
    "cupcake": (" Cupcakes (Box of 4)", "cake", 240, 2, 0.55, "4 cupcakes", False),
    "jar": (" Jar Cake", "cake", 200, 1, 0.38, "1 jar (200 g)", False),
    "bento": (" Bento Cake (250 g)", "cake", 250, 2, 0.62, "250 g mini cake", False),
    "tea": (" Tea Cake (400 g)", "cake", 400, 4, 0.7, "1 loaf (400 g), 8 slices", False),
}


def groups(profile):
    forms = profile.get("forms", ["500", "1000", "slice", "cupcake", "jar", "bento", "tea"])
    eggs = profile.get("eggs", ["egg", "eggless"])
    for (fn, fcs, fph, add, tea, veganok) in FL:
        for ek in eggs + (["vegan"] if profile.get("vegan") and veganok else []):
            g = []
            for fk in forms:
                suf, kind, wg, serves, mult, portion, party = FORMS[fk]
                if fk == "tea" and not tea:
                    continue
                if tea and fk in ("cupcake",) and fn in ("Plum", "Mawa"):
                    continue
                comps = [SPONGE[ek]] + fcs
                if ek == "vegan":
                    comps = [SPONGE["vegan"]] + [DCHOC if c is CHOC else c for c in fcs]
                    if any(c.diet != "vegan" for c in comps):
                        continue
                pre = {"egg": "", "eggless": "Eggless ", "vegan": "Vegan "}[ek]
                name = f"{pre}{fn}{suf}"
                lead = {"slice": "A slice of", "cupcake": "Four cupcakes:", "jar": "Layered in a jar:", "bento": "A mini cake for two:"}.get(fk, "")
                desc = (f"{lead} {fph}." if lead else f"{fph[0].upper()}{fph[1:]}.")
                tail = {"egg": "", "eggless": "Eggless.", "vegan": "Eggless and dairy-free."}[ek]
                desc = fit(desc, tail, f"Serves {serves}." if serves >= 4 else "")
                if ek == "vegan":
                    desc = desc.replace("chocolate", "dairy-free chocolate", 1) if "chocolate" in desc and "dairy-free chocolate" not in desc and len(desc) < 145 else desc
                tags = ["sweet"] + (["party"] if party else [])
                price = (460 + add + (20 if ek != "egg" else 0)) * mult
                g.append(dish(kind, name, desc, comps, price, "dessert", serves, 0, tags, portion, weightG=wg))
            if g:
                yield g
    if profile.get("cheesecake", True):
        for (cn, cph) in CHEESE:
            for ek in [e for e in eggs if e in ("egg", "eggless")]:
                comps = [C("cream cheese", "", "D", "veg"), C("biscuit base", "", "G", "vegan"),
                         C("egg", "", "E", "egg") if ek == "egg" else None, CHEESE_EXTRA.get(cn)]
                pre = "Eggless " if ek == "eggless" else ""
                g = []
                for (suf, wg, serves, price, portion, party) in [(" Cheesecake Slice", 130, 1, 190, "1 slice (130 g)", False),
                                                                   (" Cheesecake (1 kg)", 1000, 8, 1450, "1 kg, about 10 slices", True)]:
                    desc = fit(f"{cph[0].upper()}{cph[1:]} on a buttery biscuit base.",
                               "Eggless." if ek == "eggless" else "", f"Serves {serves}." if serves > 1 else "")
                    g.append(dish("cheesecake", f"{pre}{cn}{suf}", desc, comps, price + (30 if cn in CHEESE_EXTRA else 0), "dessert",
                                  serves, 0, ["sweet"] + (["party"] if party else []), portion, weightG=wg))
                yield g
