"""Pizza: topping x crust x size. Every pizza is wheat (gluten) and, unless it says dairy-free, mozzarella (dairy).
No gluten-free bases: we cannot promise a shared pizza oven is gluten-free, so we do not claim it."""
from core import C, dish, join_and, fit

# ---------- components ----------
MOZZ = C("mozzarella", "mozzarella", "D", "veg", True)
SAUCE = C("tomato sauce", "garlic-oregano tomato sauce", "", "vegan")
JSAUCE = C("Jain tomato sauce", "tomato-basil sauce made without onion or garlic", "", "vegan", True)
OIL = C("olive oil", "olive oil", "", "vegan", True)

CRUSTS = {
    # key: (component, name piece, crust phrase, price add, size inches)
    "regular": (C("hand-tossed base", "", "G", "vegan", True), "", "Hand-tossed base", 0),
    "thin": (C("thin crust", "", "G", "vegan", True), "Thin Crust", "Crisp thin crust", 10),
    "cheese_burst": (C("cheese burst base", "", "GD", "veg", True), "Cheese Burst", "Cheese burst base, molten mozzarella inside the rim", 70),
    "pan": (C("pan base", "", "G", "vegan", True), "Pan", "Thick, soft pan base", 20),
    "wood_fired": (C("sourdough base", "", "G", "vegan", True), "Wood-Fired", "Wood-fired sourdough base, leopard-spotted edge", 40),
    "whole_wheat": (C("whole wheat base", "", "G", "vegan", True), "Whole Wheat", "Whole wheat thin base", 20),
}
SIZES = {
    "regular": ("Regular, 7 inch", 1, 1.0, "1 pizza, 4 slices (7 inch)"),
    "medium": ("Medium, 10 inch", 2, 1.8, "1 pizza, 6 slices (10 inch)"),
    "large": ("Large, 12 inch", 3, 2.45, "1 pizza, 8 slices (12 inch)"),
}

v = lambda n, al="", jain=False, spice=0, diet="vegan": C(n, n, al, diet, jain, spice=spice)
ONION, CAPS, TOM, MUSH = v("onion"), v("capsicum", jain=True), v("tomato", jain=True), v("mushroom")
CORN, JAL, OLIVE, BABYC = v("sweet corn", jain=True), v("jalapeño", jain=True, spice=1), v("black olives", jain=True), v("baby corn", jain=True)
PANEER = C("paneer", "paneer", "D", "veg", True)
CHICKEN = C("chicken", "chicken", "", "nonveg")
PRAWN = C("prawns", "prawns", "H", "nonveg")
CURD = C("curd marinade", "", "D", "veg", True)
CASHEW_MAKHANI = C("makhani", "", "DT", "veg")
SOYCHILLI = C("soy-chilli", "", "SG", "vegan", spice=2)
SAUSAGE = C("sausage", "", "GS", "nonveg")  # binders: be conservative
BBQ = C("veg BBQ sauce", "", "SM", "vegan")  # house sauce: soy and mustard, no fish
PESTO = C("basil pesto", "", "DT", "veg")  # parmesan and pine nuts
WHITE = C("garlic white sauce", "", "GD", "veg")  # flour-and-milk sauce
MUSTARD_OIL = C("mustard oil", "", "M", "vegan")
EGG = C("egg", "", "E", "egg")
ANCHOVY = C("anchovy", "", "F", "nonveg")
PORK = C("pork", "", "", "nonveg")

# Toppings: (name, description of what's on it, extra components, price add, spice, styles, tags, jain)
# styles: c classic, d desi, g gourmet. A Wood-Fired base takes c and g only.
T = [
    ("Margherita", "fresh basil and mozzarella", [], 0, 0, "cg", [], False),
    ("Double Cheese Margherita", "a double layer of mozzarella and basil", [], 40, 0, "c", ["comfort"], False),
    ("Farmhouse", "onion, capsicum, tomato and mushroom with mozzarella", [ONION, CAPS, TOM, MUSH], 40, 0, "c", [], False),
    ("Veggie Supreme", "onion, capsicum, mushroom, olives, sweet corn and jalapeño", [ONION, CAPS, MUSH, OLIVE, CORN, JAL], 70, 1, "c", [], False),
    ("Paneer Tikka", "curd-marinated paneer tikka, onion and capsicum", [PANEER, CURD, ONION, CAPS], 80, 2, "cd", ["high_protein"], False),
    ("Peri-Peri Paneer", "paneer tossed in peri-peri, red onion and capsicum", [PANEER, ONION, CAPS], 80, 2, "cd", ["high_protein"], False),
    ("Kadhai Paneer", "paneer in kadhai masala with onion and capsicum", [PANEER, ONION, CAPS], 80, 2, "d", ["high_protein"], False),
    ("Achari Paneer", "paneer in a mustard-oil pickle masala with onion", [PANEER, ONION, MUSTARD_OIL], 80, 2, "d", [], False),
    ("Paneer Makhani", "paneer in a buttery tomato-cashew makhani sauce with onion", [PANEER, CASHEW_MAKHANI, ONION], 90, 1, "d", ["comfort"], False),
    ("Chilli Paneer", "paneer in soy sauce and chilli with spring onion and capsicum", [PANEER, SOYCHILLI, ONION, CAPS], 80, 2, "d", [], False),
    ("Corn and Cheese", "sweet corn and extra mozzarella", [CORN], 20, 0, "c", ["comfort"], False),
    ("Corn and Jalapeño", "sweet corn and pickled jalapeño", [CORN, JAL], 30, 1, "c", [], False),
    ("Mexican Green Wave", "capsicum, onion, tomato, jalapeño and Mexican herbs", [CAPS, ONION, TOM, JAL], 50, 2, "c", [], False),
    ("Garden Fresh", "capsicum, tomato, onion and black olives", [CAPS, TOM, ONION, OLIVE], 40, 0, "c", [], False),
    ("Mushroom Truffle", "sautéed mushroom, garlic white sauce and truffle-scented oil", [MUSH, WHITE], 110, 0, "g", [], False),
    ("Spinach and Ricotta", "wilted spinach, ricotta and garlic", [C("ricotta", "", "D", "veg")], 90, 0, "g", [], False),
    ("Pesto Veg", "basil pesto, zucchini and cherry tomato", [PESTO, TOM], 90, 0, "g", [], False),
    ("Grilled Veggie", "char-grilled zucchini, eggplant, bell peppers and red onion", [CAPS, ONION], 70, 0, "cg", [], False),
    ("Four Cheese", "mozzarella, cheddar, parmesan and gouda", [], 110, 0, "cg", ["comfort"], False),
    ("Olive and Sun-Dried Tomato", "black olives, sun-dried tomato and oregano", [OLIVE, TOM], 70, 0, "g", [], False),
    ("Pineapple and Jalapeño", "pineapple and pickled jalapeño", [JAL], 40, 1, "c", [], False),
    ("Roasted Pumpkin and Feta", "roasted pumpkin, feta and rocket", [C("feta", "", "D", "veg")], 110, 0, "g", [], False),
    ("Caramelised Onion and Goat Cheese", "slow-cooked onion, goat cheese and thyme", [ONION, C("goat cheese", "", "D", "veg")], 130, 0, "g", [], False),
    ("Broccoli and Sun-Dried Tomato", "broccoli, sun-dried tomato and chilli flakes", [TOM], 80, 1, "g", [], False),
    ("Tandoori Mushroom", "curd-marinated tandoori mushroom and onion", [MUSH, CURD, ONION], 60, 2, "d", [], False),
    ("Baby Corn and Capsicum", "baby corn, capsicum and oregano", [BABYC, CAPS], 40, 0, "c", [], False),
    ("Chilli Garlic Mushroom", "mushroom in chilli-garlic oil with red onion", [MUSH, ONION], 60, 3, "cd", [], False),
    ("Schezwan Veg", "schezwan sauce, cabbage, capsicum and onion", [C("schezwan sauce", "", "SG", "vegan", spice=3), CAPS, ONION], 50, 3, "d", [], False),
    ("Burrata and Cherry Tomato", "fresh burrata torn over cherry tomato and basil", [C("burrata", "", "D", "veg"), TOM], 180, 0, "g", [], False),
    ("Desi Aloo Masala", "spiced potato, onion, green chilli and coriander", [v("potato"), ONION], 30, 2, "d", ["comfort"], False),
    ("Gobi Manchurian", "cauliflower manchurian in soy sauce, spring onion and capsicum", [C("gobi manchurian", "", "SG", "vegan"), CAPS], 60, 2, "d", [], False),
    ("Hara Bhara", "spinach, green peas, paneer and mint chutney", [PANEER], 70, 1, "d", [], False),
    ("Chilli Cheese", "extra mozzarella, green chilli and chilli flakes", [], 30, 2, "cd", [], False),
    ("Smoked Cheese and Peppers", "smoked scamorza cheese and roasted bell peppers", [CAPS], 120, 0, "g", [], False),
    # Jain: no onion, garlic, potato, mushroom or other roots, on a Jain tomato sauce.
    ("Jain Margherita", "basil and mozzarella. No onion or garlic", [], 0, 0, "cd", [], True),
    ("Jain Veggie Delight", "capsicum, tomato, sweet corn, olives and baby corn. No onion, garlic or mushroom", [CAPS, TOM, CORN, OLIVE, BABYC], 50, 0, "cd", [], True),
    ("Jain Paneer Tikka", "curd-marinated paneer, capsicum and tomato. No onion or garlic", [PANEER, CURD, CAPS, TOM], 80, 1, "cd", ["high_protein"], True),
    ("Jain Corn and Cheese", "sweet corn and extra mozzarella. No onion or garlic", [CORN], 20, 0, "cd", [], True),
    ("Jain Mexican", "capsicum, jalapeño, tomato and sweet corn. No onion or garlic", [CAPS, JAL, TOM, CORN], 50, 1, "cd", [], True),
    ("Jain Paneer Makhani", "paneer in a tomato-cashew makhani sauce. No onion or garlic", [PANEER, C("Jain makhani", "", "DT", "veg", True)], 90, 0, "d", [], True),
    # Non-veg
    ("Chicken Tikka", "curd-marinated chicken tikka, onion and capsicum", [CHICKEN, CURD, ONION, CAPS], 120, 2, "cd", ["high_protein"], False),
    ("Butter Chicken", "chicken in a buttery tomato-cashew makhani sauce with onion", [CHICKEN, CASHEW_MAKHANI, ONION], 130, 1, "d", ["high_protein", "comfort"], False),
    ("Peri-Peri Chicken", "peri-peri grilled chicken, red onion and capsicum", [CHICKEN, ONION, CAPS], 120, 2, "c", ["high_protein"], False),
    ("BBQ Chicken", "smoky BBQ chicken, red onion and sweet corn", [CHICKEN, BBQ, ONION, CORN], 120, 1, "c", ["high_protein"], False),
    ("Chicken Pepperoni", "chicken pepperoni and oregano", [CHICKEN], 130, 1, "cg", [], False),
    ("Chicken Pepperoni and Jalapeño", "chicken pepperoni and pickled jalapeño", [CHICKEN, JAL], 140, 2, "c", [], False),
    ("Chicken Keema and Onion", "spiced chicken keema and red onion", [CHICKEN, ONION], 120, 2, "d", ["high_protein"], False),
    ("Chicken Sausage and Peppers", "chicken sausage, bell peppers and onion", [CHICKEN, SAUSAGE, CAPS, ONION], 120, 1, "c", [], False),
    ("Smoked Chicken and Mushroom", "smoked chicken, mushroom and garlic", [CHICKEN, MUSH], 130, 0, "cg", ["high_protein"], False),
    ("Tandoori Chicken", "curd-marinated tandoori chicken, onion and mint chutney", [CHICKEN, CURD, ONION], 120, 2, "d", ["high_protein"], False),
    ("Chilli Chicken", "chicken in soy sauce and chilli with spring onion and capsicum", [CHICKEN, SOYCHILLI, ONION, CAPS], 120, 3, "d", [], False),
    ("Chicken Seekh Kebab", "sliced chicken seekh kebab, onion and green chilli", [CHICKEN, ONION], 130, 2, "d", ["high_protein"], False),
    ("Chicken Supreme", "chicken tikka, chicken sausage, keema, onion and capsicum", [CHICKEN, CURD, SAUSAGE, ONION, CAPS], 170, 2, "c", ["high_protein"], False),
    ("Prawn and Garlic", "garlic prawns, cherry tomato and parsley", [PRAWN, TOM], 200, 1, "g", [], False),
    ("Tandoori Prawn", "curd-marinated tandoori prawns and onion", [PRAWN, CURD, ONION], 200, 2, "d", [], False),
    ("Mutton Keema", "slow-cooked mutton keema, onion and green chilli", [C("mutton", "", "", "nonveg"), ONION], 170, 2, "d", ["high_protein"], False),
    ("Pork Pepperoni", "pork pepperoni and oregano", [PORK], 150, 1, "cg", [], False),
    ("Ham and Pineapple", "smoked pork ham and pineapple", [PORK], 140, 0, "c", [], False),
    ("Spicy Pork Sausage", "spicy pork sausage, red onion and chilli flakes", [PORK, SAUSAGE, ONION], 150, 2, "cg", [], False),
    ("Chettinad Chicken", "chicken in Chettinad pepper masala with onion and curry leaves", [CHICKEN, ONION], 130, 3, "d", ["high_protein"], False),
    ("Ghee Roast Chicken", "Mangalorean ghee roast chicken and onion", [CHICKEN, C("ghee", "", "D", "veg"), ONION], 140, 3, "d", ["high_protein"], False),
    ("Egg Masala", "masala-tossed boiled egg, onion and capsicum", [EGG, ONION, CAPS], 60, 2, "d", [], False),
    ("Anchovy and Olive", "anchovy fillets, black olives and capers", [ANCHOVY, OLIVE], 170, 0, "g", [], False),
    ("Meat Feast", "chicken pepperoni, chicken sausage, keema and BBQ chicken", [CHICKEN, SAUSAGE, BBQ], 190, 1, "c", ["high_protein"], False),
]
VEGAN_T = [
    ("Marinara", "garlic, oregano and olive oil. Dairy-free", [OIL], -20, 0, "cg"),
    ("Vegan Garden", "grilled peppers, onion, olives and tomato. Dairy-free", [CAPS, ONION, OLIVE, TOM, OIL], 40, 0, "cg"),
    ("Vegan Mushroom and Chilli", "mushroom, red onion and chilli flakes. Dairy-free", [MUSH, ONION, OIL], 40, 1, "cg"),
]


def groups(profile):
    """Yield groups of pizzas (one topping on one crust, every size the kitchen sells)."""
    crusts, sizes = profile["crusts"], profile["sizes"]
    styles = profile.get("styles", "cdg")
    for ck in crusts:
        comp, cname, cphrase, cadd = CRUSTS[ck]
        for (tn, tdesc, parts, add, spice, st, tags, jain) in T:
            if ck == "wood_fired" and not set(st) & set("cg"):
                continue
            if not set(st) & set(styles):
                continue
            if ck == "cheese_burst" and tn in ("Chilli Cheese", "Four Cheese", "Double Cheese Margherita"):
                continue
            sauce = JSAUCE if jain else (PESTO if tn == "Pesto Veg" else SAUCE)
            base = 210 + add + cadd
            g = []
            for sk in sizes:
                slabel, serves, mult, portion = SIZES[sk]
                name = f"{tn} {cname + ' ' if cname else ''}Pizza ({slabel})"
                sauce_txt = "basil pesto" if sauce is PESTO else sauce.desc
                desc = f"{cphrase}, {sauce_txt}, {tdesc}" + ("" if "mozzarella" in tdesc or "cheese" in tdesc.lower() or "burrata" in tdesc else ", mozzarella") + "."
                if len(desc) > 160:
                    desc = f"{cname or 'Hand-tossed'} base, {tdesc}" + ("" if "mozzarella" in tdesc else ", mozzarella") + "."
                desc = fit(desc, f"Serves {serves}." if serves > 1 else "")
                tg = list(tags) + (["party"] if serves >= 3 else []) + (["dinner"] if serves == 2 else [])
                g.append(dish("pizza", name, desc, [comp, sauce, MOZZ] + parts, base * mult, "main", serves, spice, tg, portion,
                              jain=jain, crust=ck, size=sk))
            yield g
        if ck in ("cheese_burst",):
            continue
        for (tn, tdesc, parts, add, spice, st) in VEGAN_T:
            if not set(st) & set(styles):
                continue
            g = []
            for sk in sizes:
                slabel, serves, mult, portion = SIZES[sk]
                name = f"{tn} {cname + ' ' if cname else ''}Pizza ({slabel})"
                desc = fit(f"{cphrase}, tomato sauce, {tdesc}.", f"Serves {serves}." if serves > 1 else "")
                tg = ["party"] if serves >= 3 else []
                g.append(dish("pizza", name, desc, [comp, SAUCE] + parts, (200 + add + cadd) * mult, "main", serves, spice, tg, portion, crust=ck, size=sk))
            yield g
