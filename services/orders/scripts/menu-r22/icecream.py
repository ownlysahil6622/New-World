"""Ice cream: flavour x format (scoop, cone, tub), plus sorbets (dairy-free), vegan coconut-milk ice creams, kulfi,
gelato and sundaes. Ice cream, kulfi and gelato are dairy unless Vegan; sorbet is dairy-free. Cones are eggless
waffle cones (gluten). Chocolate counts as soy. Sundae jelly is set with agar, so sundaes stay vegetarian."""
from core import C, dish, fit

MILK = C("milk and cream", "", "D", "veg", True)
COCO = C("coconut milk", "", "", "vegan", True)
CONE = C("eggless waffle cone", "", "G", "vegan", True)
v = lambda al="", diet="vegan", jain=True, spice=0: C("x", "", al, diet, jain, spice=spice)
# (name, comps, phrase, price add)
FL = [
    ("Vanilla Bean", [], "Madagascar vanilla bean ice cream, flecked with real seeds", 0),
    ("Belgian Chocolate", [v("S")], "rich Belgian chocolate ice cream", 30),
    ("Dark Chocolate", [v("S")], "intense 70% dark chocolate ice cream", 30),
    ("Strawberry", [], "fresh strawberry ice cream with fruit pieces", 10),
    ("Alphonso Mango", [], "Alphonso mango ice cream made with real pulp", 20),
    ("Butterscotch", [v("T")], "butterscotch ice cream with crunchy cashew praline", 10),
    ("Pista", [v("T")], "pistachio ice cream with roasted pistachio pieces", 40),
    ("Kesar Badam", [v("T")], "saffron ice cream with almond slivers", 40),
    ("Tender Coconut", [], "tender coconut ice cream with soft malai pieces", 30),
    ("Sitaphal", [], "custard apple ice cream made with fresh sitaphal pulp", 40),
    ("Chikoo", [], "fresh chikoo ice cream, naturally caramel-sweet", 20),
    ("Jackfruit", [], "ripe jackfruit ice cream with fruit pieces", 30),
    ("Guava Chilli", [v(spice=1)], "pink guava ice cream with a pinch of chilli salt", 30),
    ("Filter Coffee", [], "South Indian filter coffee ice cream with chicory", 20),
    ("Salted Caramel", [], "burnt caramel ice cream with sea salt", 30),
    ("Cookies and Cream", [v("GS")], "vanilla ice cream with crushed chocolate cookies", 30),
    ("Black Currant", [], "tangy black currant ice cream with fruit ripple", 20),
    ("Mint Choc Chip", [v("S")], "cool mint ice cream with dark chocolate chips", 20),
    ("Roasted Almond", [v("T")], "roasted almond ice cream with caramelised almonds", 40),
    ("Hazelnut", [v("T")], "roasted hazelnut ice cream", 50),
    ("Honey Fig", [v("T", "veg", False)], "fig ice cream with honey and walnut pieces", 40),
    ("Gulkand", [], "rose petal gulkand ice cream", 20),
    ("Paan", [], "betel leaf ice cream with gulkand and fennel", 20),
    ("Rose", [], "delicate rose ice cream", 10),
    ("Cinnamon", [], "warm cinnamon ice cream", 20),
    ("Strawberry Cheesecake", [v("G")], "cheesecake ice cream with strawberry ripple and biscuit crumbs", 40),
    ("Blueberry", [], "blueberry ice cream with berry ripple", 30),
    ("Banana Caramel", [], "banana ice cream with a caramel swirl", 20),
    ("Peanut Butter Chocolate", [v("PS")], "peanut butter ice cream with chocolate ribbons", 40),
    ("Tutti Frutti", [], "vanilla ice cream with candied fruit", 0),
    ("Coffee Walnut", [v("T")], "coffee ice cream with toasted walnuts", 40),
    ("Matcha", [], "Japanese green tea ice cream", 50),
    ("Black Sesame", [v("Z")], "nutty roasted black sesame ice cream", 50),
    ("Litchi", [], "fresh litchi ice cream", 20),
    ("Anjeer Dry Fruit", [v("T")], "fig ice cream with chopped cashew, almond and raisins", 40),
]
SORBET = [("Lemon", 0), ("Mango", 10), ("Raspberry", 30), ("Kokum", 10), ("Tender Coconut", 20), ("Litchi", 10), ("Jamun", 20),
          ("Watermelon Mint", 0), ("Passion Fruit", 30), ("Orange", 0), ("Pineapple Chilli", 10), ("Green Apple", 10), ("Guava", 10)]
VEGAN = [("Dark Chocolate", [v("S")], 40), ("Mango", [], 20), ("Coconut", [], 10), ("Peanut Butter", [v("P")], 40), ("Coffee", [], 20)]
KULFI = [
    ("Malai", [], "classic slow-reduced milk kulfi with cardamom"), ("Kesar Pista", [v("T")], "saffron kulfi with pistachio"),
    ("Mango", [], "Alphonso mango kulfi"), ("Badam", [v("T")], "almond kulfi"), ("Gulkand", [], "rose gulkand kulfi"),
    ("Paan", [], "betel leaf and gulkand kulfi"), ("Rose", [], "rose kulfi"), ("Chocolate", [v("S")], "chocolate kulfi"),
    ("Sitaphal", [], "custard apple kulfi"), ("Chikoo", [], "chikoo kulfi"),
]
SUNDAE = [
    ("Hot Chocolate Fudge", [v("ST")], "Vanilla ice cream, hot chocolate fudge and a cashew-almond crunch"),
    ("Brownie", [v("GES", "egg")], "Warm chocolate brownie (with egg), vanilla ice cream and chocolate sauce"),
    ("Banana Split", [v("ST")], "Banana with three scoops, chocolate sauce, cream and chopped almonds"),
    ("Death by Chocolate", [v("GES", "egg")], "Chocolate cake (with egg), chocolate ice cream, fudge sauce and chocolate chips"),
    ("Tutti Frutti", [], "Vanilla ice cream, candied fruit, fruit syrup and cream"),
    ("Mango Mania", [], "Mango ice cream, fresh mango, mango coulis and cream"),
    ("Kesar Pista", [v("T")], "Saffron and pista ice creams with pistachio and saffron syrup"),
    ("Butterscotch Crunch", [v("T")], "Butterscotch ice cream, caramel sauce and cashew praline"),
    ("Gadbad", [v("T")], "Mangalore-style layers of ice creams, fruit, agar jelly and nuts"),
    ("Strawberry Cheesecake", [v("G")], "Strawberry ice cream, cheesecake cream, biscuit crumbs and strawberry sauce"),
    ("Cookie Crumble", [v("GS")], "Cookies and cream ice cream, crushed chocolate cookies and fudge"),
    ("Coffee Walnut", [v("T")], "Filter coffee ice cream, walnut crunch and coffee caramel"),
    ("Chikoo Chocolate", [v("S")], "Chikoo ice cream, chocolate sauce and cream"),
    ("Sitaphal Rabri", [], "Sitaphal ice cream with chilled rabri and fresh custard apple"),
]
FMT = {
    "single": (" (Single Scoop)", 1, 1.0, "1 scoop (80 g)"),
    "double": (" (Double Scoop)", 1, 1.7, "2 scoops (160 g)"),
    "cone": (" Cone", 1, 1.25, "1 scoop in a waffle cone"),
    "tub": (" Tub (500 ml)", 3, 3.6, "500 ml tub"),
    "family": (" Family Pack (1 litre)", 6, 6.4, "1 litre tub"),
}


def groups(profile):
    secs = profile.get("sections", "iskvu")
    fmts = profile.get("formats", ["single", "double", "cone", "tub", "family"])
    word = "Gelato" if profile.get("gelato") else "Ice Cream"
    kind = "gelato" if profile.get("gelato") else "ice_cream"
    if "i" in secs:
        for (fn, fcs, ph, add) in FL:
            g = []
            for fk in fmts:
                suf, serves, mult, portion = FMT[fk]
                name = f"{fn} {word}{suf}"
                lead = {"cone": "One scoop of", "double": "Two scoops of", "tub": "A 500 ml tub of", "family": "A 1 litre tub of"}.get(fk, "A scoop of")
                desc = f"{lead} {ph}" + (", in an eggless waffle cone." if fk == "cone" else ".")
                if word == "Gelato":
                    desc = desc.replace("ice cream", "gelato")
                desc = fit(desc, f"Serves {serves}." if serves > 1 else "")
                comps = [MILK, CONE if fk == "cone" else None] + fcs
                tags = ["sweet"] + (["party"] if serves >= 3 else [])
                g.append(dish(kind, name, desc, comps, (110 + add) * mult, "dessert", serves, None, tags, portion))
            yield g
    if "s" in secs:
        for (fn, add) in SORBET:
            g = []
            for fk in [f for f in fmts if f in ("single", "double", "tub")]:
                suf, serves, mult, portion = FMT[fk]
                lead = {"double": "Two scoops of", "tub": "A 500 ml tub of"}.get(fk, "A scoop of")
                desc = fit(f"{lead} {fn.lower()} sorbet made with fruit, sugar and water. Dairy-free.", f"Serves {serves}." if serves > 1 else "")
                tags = ["sweet"] + (["light"] if serves == 1 else ["party"])
                sp = 1 if "Chilli" in fn else 0
                g.append(dish("sorbet", f"{fn} Sorbet{suf}", desc, [v(spice=sp)], (100 + add) * mult, "dessert", serves, sp, tags, portion))
            yield g
    if "v" in secs:
        for (fn, fcs, add) in VEGAN:
            g = []
            for fk in [f for f in fmts if f in ("single", "double", "cone", "tub")]:
                suf, serves, mult, portion = FMT[fk]
                desc = fit(f"{fn} frozen dessert made with coconut milk. Dairy-free and eggless" +
                           (", in an eggless waffle cone." if fk == "cone" else "."), f"Serves {serves}." if serves > 1 else "")
                g.append(dish(kind if kind == "gelato" else "ice_cream", f"Vegan {fn} Frozen Dessert{suf}", desc,
                              [COCO, CONE if fk == "cone" else None] + fcs, (140 + add) * mult, "dessert", serves, 0,
                              ["sweet"] + (["party"] if serves >= 3 else []), portion))
            yield g
    if "k" in secs:
        for (fn, fcs, ph) in KULFI:
            g = []
            for (suf, serves, price, portion, extra, lead) in [
                    (" Kulfi (Stick)", 1, 80, "1 stick (70 g)", [], "A stick of"),
                    (" Matka Kulfi", 1, 120, "1 clay matka (100 g)", [], "A clay matka of"),
                    (" Kulfi Falooda", 1, 190, "1 tall glass", [C("falooda", "", "G", "vegan", True)], "Sliced"),
            ]:
                if lead == "Sliced":
                    desc = f"Sliced {ph} over vermicelli, sweet basil seeds and rose syrup."
                else:
                    desc = f"{lead} dense {ph}, set the old way."
                g.append(dish("kulfi", f"{fn}{suf}", desc, [MILK] + fcs + extra, price + (20 if fcs else 0), "dessert", serves, 0, ["sweet"], portion))
            yield g
    if "u" in secs:
        for (fn, fcs, ph) in SUNDAE:
            g = []
            for (suf, serves, mult, portion) in [(" Sundae", 1, 1.0, "1 sundae glass"), (" Sundae (Serves 2)", 2, 1.8, "1 large sundae boat")]:
                desc = fit(ph + ".", "Serves 2." if serves == 2 else "")
                diet_parts = [MILK] + fcs
                g.append(dish("sundae", f"{fn}{suf}", desc, diet_parts, 190 * mult, "dessert", serves, 0, ["sweet"], portion))
            yield g
