"""Desserts (not cakes, not ice cream): Indian sweets, Bengali sweets, South Indian sweets, Western, Asian and
Middle Eastern desserts. Each item is flavour x format. Panna cotta and puddings are set with agar, never
gelatin, so they stay vegetarian. Brownies, choux, donuts, crepes and baked custards have egg unless Eggless."""
from core import C, dish, fit

D, G, T, E, S, P, Z = (C(n, "", a, d, True) for n, a, d in
                       [("milk", "D", "veg"), ("wheat", "G", "vegan"), ("nuts", "T", "vegan"), ("egg", "E", "egg"),
                        ("soy", "S", "vegan"), ("peanut", "P", "vegan"), ("sesame", "Z", "vegan")])
CHOC = C("chocolate", "", "DS", "veg", True)
HONEY = C("honey", "", "", "veg", False)
FMT = {
    "pcs": [(" (2 pcs)", 1, 1.0, "2 pieces"), (" (4 pcs)", 2, 1.85, "4 pieces")],
    "box": [(" (2 pcs)", 1, 1.0, "2 pieces"), (" (500 g Box)", 4, 4.0, "500 g box")],
    "bowl": [("", 1, 1.0, "1 bowl (150 g)"), (" (Large, 300 g)", 2, 1.8, "1 large bowl (300 g)")],
    "one": [("", 1, 1.0, "1 portion")],
    "box4": [("", 1, 1.0, "1 piece"), (" (Box of 4)", 2, 3.6, "4 pieces")],
    "cup": [(" Cup", 1, 1.0, "1 cup (120 g)"), (" Jar (Serves 2)", 2, 1.8, "1 jar (250 g)")],
}
# (families, base name, base components, kind, price, format, course tags, [(flavour name, comps, desc)])
# Desc: full sentence(s), the flavour's own. Name = "{flavour} {base}" ("" flavour = base alone).
X = [
    ("indian", "Gulab Jamun", [D, G], "dessert_other", 80, "box", [
        ("", [], "Soft khoya and maida dumplings fried in ghee, soaked in warm cardamom syrup."),
        ("Kesar", [], "Khoya dumplings fried in ghee, soaked in saffron and cardamom syrup."),
        ("Dry Fruit Stuffed", [T], "Khoya dumplings stuffed with chopped pistachio and almond, soaked in syrup."),
        ("Kala", [], "Dark, deeply caramelised khoya jamuns fried in ghee, in rose syrup."),
        ("=Gulab Jamun with Rabri", [], "Warm gulab jamun under a spoon of thick, chilled rabri.")]),
    ("indian,bengali", "Rasgulla", [D], "dessert_other", 80, "box", [
        ("", [], "Spongy chhena balls simmered in light sugar syrup. Served chilled."),
        ("Kesar", [], "Spongy chhena balls in saffron syrup. Served chilled."),
        ("Rose", [], "Spongy chhena balls in rose syrup. Served chilled."),
        ("Mango", [], "Spongy chhena balls in a light mango syrup. Served chilled.")]),
    ("indian,bengali", "Rasmalai", [D, T], "dessert_other", 120, "box", [
        ("", [], "Soft chhena discs in chilled saffron milk with pistachio and almond slivers."),
        ("Mango", [], "Chhena discs in chilled mango-saffron milk with pistachio."),
        ("Rose", [], "Chhena discs in chilled rose milk with pistachio and rose petals."),
        ("Gulkand", [], "Chhena discs in chilled milk with gulkand and pistachio.")]),
    ("indian", "Rice Kheer", [D], "dessert_other", 110, "bowl", [
        ("", [T], "Slow-cooked rice and milk pudding with cardamom, cashew and raisins."),
        ("Kesar Badam", [T], "Rice and milk pudding with saffron and almond slivers."),
        ("Gur", [], "Rice pudding sweetened with jaggery, cardamom on top."),
        ("Makhana", [T], "Creamy milk pudding with roasted fox nuts and cashew.")]),
    ("indian", "Phirni", [D], "dessert_other", 120, "one", [
        ("Rose", [T], "Ground-rice milk pudding with rose water and pistachio, set in a clay matka."),
        ("Kesar Pista", [T], "Ground-rice milk pudding with saffron and pistachio, set in a clay matka."),
        ("Mango", [], "Ground-rice milk pudding with Alphonso mango, set in a clay matka."),
        ("Gulkand", [], "Ground-rice milk pudding with gulkand, set in a clay matka.")]),
    ("indian", "Halwa", [D], "dessert_other", 120, "bowl", [
        ("Gajar", [T], "Grated carrot slow-cooked in milk and ghee with khoya and cashew."),
        ("Moong Dal", [T], "Moong dal roasted for an hour in ghee with saffron and almonds."),
        ("Badam", [T], "Ground almonds cooked in ghee and milk with saffron."),
        ("Atta", [G], "Wheat flour roasted in ghee and sweetened with jaggery, gurdwara style."),
        ("Lauki", [T], "Bottle gourd slow-cooked in milk and ghee with cardamom and cashew."),
        ("Beetroot", [T], "Grated beetroot cooked in milk and ghee with khoya and cashew.")]),
    ("indian", "Jalebi", [G, D], "dessert_other", 90, "one", [
        ("", [], "Crisp, syrupy maida spirals fried in ghee. Served warm, 150 g."),
        ("=Jalebi with Rabri", [], "Warm, crisp jalebi with a bowl of thick chilled rabri."),
        ("Paneer", [], "Soft paneer and maida jalebis fried in ghee, soaked in syrup.")]),
    ("indian", "Rabri", [D], "dessert_other", 120, "one", [
        ("Kesar", [T], "Milk reduced for hours into thick, creamy rabri with saffron and pistachio."),
        ("=Malpua with Rabri", [G], "Two ghee-fried maida pancakes in syrup, with thick rabri.")]),
    ("indian", "Shrikhand", [D], "dessert_other", 110, "one", [
        ("Kesar Elaichi", [T], "Hung curd whipped with saffron, cardamom and pistachio."),
        ("Mango", [], "Hung curd whipped with Alphonso mango pulp (amrakhand)."),
        ("Pista", [T], "Hung curd whipped with ground pistachio.")]),
    ("indian", "Mithai Box", [D, G, T], "dessert_other", 520, "one", [
        ("Assorted", [], "Kaju katli, motichoor ladoo, milk peda and a gulab jamun or two. 500 g box, serves 4."),
        ("Dry Fruit", [], "Anjeer barfi, kaju katli, badam rolls and pista barfi. 500 g box, serves 4.")]),
    ("indian", "Barfi", [D, T], "dessert_other", 140, "box", [
        ("Kaju", [], "Thin cashew fudge diamonds made with ghee."),
        ("Pista", [], "Pistachio and milk fudge squares."),
        ("Milk", [], "Soft khoya fudge squares with cardamom."),
        ("Coconut", [], "Fresh coconut and milk fudge squares."),
        ("Anjeer", [], "Fig and nut fudge rolls, no added sugar.")]),
    ("indian", "Ladoo", [D], "dessert_other", 100, "box", [
        ("Motichoor", [T], "Fine gram-flour pearls fried in ghee, bound in syrup with melon seeds and pistachio."),
        ("Besan", [T], "Gram flour roasted in ghee with cardamom and cashew."),
        ("Rava", [G, T], "Roasted semolina, ghee, coconut and cashew."),
        ("Dry Fruit", [T], "Dates, figs, almonds and cashews, no added sugar.")]),
    ("indian", "Peda", [D], "dessert_other", 100, "box", [
        ("Kesar", [T], "Soft khoya peda with saffron and pistachio."),
        ("Mathura", [], "Browned khoya peda dusted with sugar."),
        ("Dharwad", [], "Caramelised milk peda, Dharwad style.")]),
    ("bengali", "Sandesh", [D], "dessert_other", 100, "box", [
        ("Nolen Gur", [], "Fresh chhena sandesh sweetened with date-palm jaggery."),
        ("Mango", [], "Fresh chhena sandesh with mango."),
        ("Kesar", [], "Fresh chhena sandesh with saffron."),
        ("Chocolate", [S], "Fresh chhena sandesh with chocolate.")]),
    ("bengali", "Mishti Doi", [D], "dessert_other", 90, "one", [
        ("", [], "Caramelised, sweet set curd in a clay pot."),
        ("Nolen Gur", [], "Sweet set curd made with date-palm jaggery, in a clay pot.")]),
    ("bengali", "Chhena Sweets", [D], "dessert_other", 110, "box", [
        ("Cham Cham", [], "Oval chhena sweets rolled in grated khoya."),
        ("Pantua", [G], "Chhena and maida dumplings fried in ghee, soaked in syrup."),
        ("Chhena Poda", [], "Baked, caramelised chhena cake from Odisha, sliced.")]),
    ("south", "Payasam", [D], "dessert_other", 110, "bowl", [
        ("Semiya", [G, T], "Vermicelli simmered in milk with cardamom, ghee-fried cashew and raisins."),
        ("Paal", [], "Rice slow-cooked in milk until pink and creamy, Kerala style."),
        ("=Ada Pradhaman", [T], "Rice flakes in jaggery and coconut milk with ghee-fried cashew."),
        ("Moong Dal", [T], "Moong dal, jaggery and coconut milk with ghee and cashew."),
        ("Elaneer", [], "Tender coconut flesh in chilled coconut milk and milk."),
        ("Pal Ada", [], "Rice ada cooked in sweetened milk with cardamom.")]),
    ("south", "Sweet", [D], "dessert_other", 100, "box", [
        ("Mysore Pak", [], "Gram flour cooked in plenty of ghee until soft and melting."),
        ("Holige", [G], "Thin wheat flatbread stuffed with jaggery and chana dal, with ghee."),
        ("Kesari Bath", [G, T], "Semolina cooked in ghee with saffron, pineapple and cashew."),
        ("Chiroti", [G, T], "Flaky layered maida pastry with powdered sugar and almond milk.")]),
    ("indian,south", "Double Ka Meetha", [G, D, T], "dessert_other", 140, "one", [
        ("", [], "Fried bread soaked in saffron milk and syrup, topped with almonds. Hyderabadi."),
        ("Shahi Tukda", [], "Ghee-fried bread with thick rabri, saffron and pistachio.")]),
    ("indian", "Qubani Ka Meetha", [D, T], "dessert_other", 150, "one", [
        ("", [], "Stewed Hunza apricots with fresh cream and almond slivers."),
        ("=Sheer Khurma", [G], "Vermicelli in milk with dates, pistachio and almonds.")]),
    # ---- Western ----
    ("western", "Brownie", [G, E, CHOC], "brownie", 130, "box4", [
        ("Walnut", [T], "Fudgy dark chocolate brownie with toasted walnuts."),
        ("Double Chocolate", [], "Fudgy brownie with melting chocolate chunks."),
        ("Salted Caramel", [D], "Fudgy chocolate brownie with a salted caramel swirl."),
        ("Hazelnut", [T], "Fudgy chocolate brownie with roasted hazelnuts."),
        ("Peanut Butter", [P], "Fudgy chocolate brownie with a peanut butter swirl."),
        ("Cream Cheese", [D], "Chocolate brownie marbled with cream cheese.")]),
    ("western", "Eggless Brownie", [G, CHOC], "brownie", 130, "box4", [
        ("Walnut", [T], "Fudgy chocolate brownie with walnuts. Eggless."),
        ("Double Chocolate", [], "Fudgy chocolate brownie with chocolate chunks. Eggless.")]),
    ("western", "Sizzling Brownie", [G, E, CHOC, D], "brownie", 220, "one", [
        ("", [T], "Hot walnut brownie on a sizzler plate with vanilla ice cream and hot chocolate sauce.")]),
    ("western", "Mousse", [D, CHOC], "dessert_other", 150, "cup", [
        ("Dark Chocolate", [], "Airy dark chocolate mousse made with whipped cream."),
        ("White Chocolate", [], "Airy white chocolate mousse made with whipped cream."),
        ("Coffee Chocolate", [], "Airy coffee and chocolate mousse made with whipped cream."),
        ("Hazelnut Chocolate", [T], "Airy chocolate mousse with roasted hazelnut, made with whipped cream.")]),
    ("western", "Mousse", [D], "dessert_other", 150, "cup", [
        ("Mango", [], "Airy Alphonso mango mousse made with whipped cream."),
        ("Strawberry", [], "Airy strawberry mousse made with whipped cream.")]),
    ("western", "Panna Cotta", [D], "dessert_other", 170, "one", [
        ("Vanilla Bean", [], "Silky vanilla cream set with agar (no gelatin), berry compote on top."),
        ("Mango", [], "Silky cream set with agar (no gelatin), Alphonso mango on top."),
        ("Coffee", [], "Silky coffee cream set with agar (no gelatin)."),
        ("Rose", [T], "Silky rose cream set with agar (no gelatin), pistachio on top.")]),
    ("western", "Crème Brûlée", [D, E], "dessert_other", 190, "one", [
        ("Vanilla", [], "Baked egg custard with a crackling burnt-sugar top."),
        ("Coffee", [], "Coffee-scented baked egg custard with a crackling sugar top."),
        ("Cardamom", [], "Cardamom-scented baked egg custard with a crackling sugar top.")]),
    ("western", "Tart", [G, D], "dessert_other", 160, "box4", [
        ("Lemon", [E], "Buttery pastry shell with sharp lemon curd."),
        ("Chocolate Ganache", [S], "Buttery pastry shell filled with dark chocolate ganache."),
        ("Fresh Fruit", [E], "Buttery pastry shell with vanilla custard and fresh fruit."),
        ("Salted Caramel", [], "Buttery pastry shell with salted caramel and a pinch of sea salt.")]),
    ("western", "Pie", [G, D], "dessert_other", 180, "one", [
        ("Banoffee", [], "Biscuit base, toffee, banana and whipped cream."),
        ("Warm Apple", [], "Buttery pastry with cinnamon apple filling, served warm.")]),
    ("western", "Pudding", [D, E], "dessert_other", 150, "one", [
        ("Caramel Custard", [], "Baked egg custard under a dark caramel."),
        ("Bread and Butter", [G], "Baked bread, butter and egg custard pudding with raisins."),
        ("Sticky Toffee", [G], "Warm date sponge with hot toffee sauce.")]),
    ("western", "Donuts", [G, E, D], "dessert_other", 120, "pcs", [
        ("Glazed", [], "Soft, fluffy yeast donuts with a vanilla sugar glaze."),
        ("Chocolate Glazed", [S], "Soft yeast donuts dipped in chocolate glaze."),
        ("Strawberry", [], "Soft yeast donuts with strawberry glaze and sprinkles."),
        ("Custard Filled", [], "Soft yeast donuts filled with vanilla custard.")]),
    ("western", "Cookies (Box of 4)", [G, E, D], "dessert_other", 180, "one", [
        ("Choco Chip", [S], "Four chewy butter cookies loaded with chocolate chips."),
        ("Oatmeal Raisin", [], "Four chewy oat cookies with raisins and cinnamon."),
        ("Double Chocolate", [S], "Four soft cocoa cookies with chocolate chunks."),
        ("Peanut Butter", [P], "Four chewy peanut butter cookies."),
        ("Almond", [T], "Four crisp almond butter cookies.")]),
    ("western", "Eclairs", [G, E, D], "dessert_other", 140, "pcs", [
        ("Chocolate", [S], "Choux pastry filled with vanilla cream, dipped in chocolate."),
        ("Coffee", [], "Choux pastry filled with coffee cream and coffee glaze.")]),
    ("western", "Crepe", [G, E, D], "dessert_other", 190, "one", [
        ("Chocolate Hazelnut", [T, S], "Thin French crepe folded with chocolate hazelnut spread."),
        ("Banana Caramel", [], "Thin crepe with sliced banana and caramel sauce."),
        ("Lemon Sugar", [], "Thin crepe with butter, lemon and sugar.")]),
    ("western", "Trifle", [G, E, D], "dessert_other", 160, "one", [
        ("Berry", [], "Sponge, berry compote, vanilla custard and cream in a cup."),
        ("Mango", [], "Sponge, mango, vanilla custard and cream in a cup.")]),
    ("western", "Parfait", [D], "dessert_other", 170, "one", [
        ("Granola Berry", [G, T], "Greek yoghurt, berry compote and oat-almond granola."),
        ("Mango Yoghurt", [], "Greek yoghurt with Alphonso mango and honey."),
        ("Chocolate", [S, G], "Chocolate cream, cocoa crumble and whipped cream.")]),
    ("mexican,western", "Churros", [G, D], "dessert_other", 170, "one", [
        ("", [S], "Crisp cinnamon-sugar churros with a warm chocolate dip."),
        ("Dulce de Leche", [], "Crisp cinnamon-sugar churros with a dulce de leche dip.")]),
    # ---- Asian ----
    ("asian", "Darsaan", [G, Z, HONEY], "dessert_other", 150, "one", [
        ("Honey", [], "Crisp fried flat wheat noodles tossed in honey and sesame seeds."),
        ("=Darsaan with Vanilla Ice Cream", [D], "Crisp honey-sesame wheat noodles with a scoop of vanilla ice cream.")]),
    ("asian", "Toffee Banana", [G, Z], "dessert_other", 160, "one", [
        ("", [], "Banana fritters in a hard caramel shell with sesame seeds."),
        ("=Toffee Banana with Ice Cream", [D], "Caramel-coated banana fritters with sesame and vanilla ice cream.")]),
    ("asian", "Mango Sticky Rice", [], "dessert_other", 220, "one", [
        ("", [Z], "Sweet coconut-milk sticky rice with fresh mango and toasted sesame."),
        ("Black", [], "Black sticky rice in coconut milk with fresh mango.")]),
    ("asian", "Coconut Pudding", [], "dessert_other", 150, "one", [
        ("Thai", [], "Coconut milk pudding set with agar, palm sugar syrup."),
        ("Pandan", [], "Pandan and coconut milk pudding set with agar.")]),
    ("asian", "Mochi (3 pcs)", [], "dessert_other", 190, "one", [
        ("Red Bean", [], "Soft rice-flour mochi filled with sweet red bean paste."),
        ("Black Sesame", [Z], "Soft rice-flour mochi filled with black sesame paste."),
        ("Mango", [], "Soft rice-flour mochi filled with mango and coconut.")]),
    ("asian", "Bingsu", [D], "dessert_other", 280, "one", [
        ("Mango", [], "Snow-fine shaved milk ice with mango and condensed milk. Serves 1-2."),
        ("Injeolmi", [T], "Shaved milk ice with roasted soybean powder and almonds. Serves 1-2.")]),
    # ---- Middle Eastern ----
    ("middle_eastern", "Kunafa", [G, D, T], "dessert_other", 240, "one", [
        ("", [], "Crisp shredded pastry over melting sweet cheese, rose syrup and pistachio."),
        ("Chocolate", [S], "Crisp shredded pastry, chocolate, sweet cheese and pistachio.")]),
    ("middle_eastern", "Baklava", [G, D, T], "dessert_other", 180, "box", [
        ("Pistachio", [], "Flaky filo layers with pistachio and light sugar syrup."),
        ("Walnut", [], "Flaky filo layers with walnut and syrup.")]),
    ("middle_eastern", "Umm Ali", [G, D, T], "dessert_other", 190, "one", [
        ("", [], "Baked puff pastry and milk pudding with nuts and raisins, served warm.")]),
    ("middle_eastern", "Muhallabia", [D, T], "dessert_other", 150, "one", [
        ("Rose", [], "Chilled milk pudding with rose water and pistachio."),
        ("Orange Blossom", [], "Chilled milk pudding with orange blossom and almonds.")]),
    ("middle_eastern", "Basbousa", [G, D], "dessert_other", 140, "box", [
        ("", [], "Semolina and coconut cake soaked in syrup.")]),
]


def groups(profile):
    fams = set(profile["families"])
    for (fam, base, bcs, kind, price, fmt, flavours) in X:
        if not fams & set(fam.split(",")):
            continue
        for (fl, fcs, desc) in flavours:
            name0 = f"{fl} {base}".strip() if fl else base
            if fl.startswith("="):
                name0 = fl[1:]
            elif base.startswith("Eggless "):
                name0 = f"Eggless {fl} {base[8:]}"
            if base == "Sweet":
                name0 = fl
            if base == "Chhena Sweets":
                name0 = fl
            if base == "Mithai Box":
                name0 = f"{fl} Mithai Box (500 g)"
            g = []
            for (suf, serves, mult, portion) in FMT[fmt]:
                if base == "Mithai Box" and suf:
                    continue
                serves2 = 4 if base == "Mithai Box" else serves
                dsc = fit(desc, f"Serves {serves2}." if serves2 >= 2 and "erves" not in desc else "")
                tags = ["sweet"] + (["party"] if serves2 >= 4 else [])
                g.append(dish(kind, name0 + suf, dsc, bcs + fcs, price * mult, "dessert", serves2, 0, tags, portion))
            yield g
