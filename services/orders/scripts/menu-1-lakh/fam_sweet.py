from parts_dsl import pool

NONE = "|||vg|y|0|0"
F = {}

F["bakery"] = dict(
    label="Bakery: Iyengar bakery, puffs, buns, cookies, breads, croissants", depth=2,
    pools=dict(
        puff=pool("""
Veg Puff|spiced vegetable filling||vg|n|1|0
Egg Puff|half a boiled egg in onion masala|E|e|n|1|10
Chicken Puff|spiced chicken filling||n|n|1|25
Paneer Puff|paneer masala filling|D|v|n|1|20
Mushroom Puff|mushroom masala filling||vg|n|1|15
Corn Cheese Puff|corn and cheese filling|D|v|y|0|20
Chicken Tikka Puff|chicken tikka filling|D|n|n|2|35
Paneer Tikka Puff|paneer tikka filling|D|v|n|2|30
Jain Veg Puff|cabbage, capsicum and peas. No onion or potato||vg|y|1|0
"""),
        puff_size=pool("""
(1 pc)|||vg|y|0|0|portion:1_puff
(Box of 6)|||vg|y|0|0|mult:5.4|serves:3|portion:6_puffs|t:party
"""),
        bun=pool("""
Khara Bun|soft bun with green chilli, onion and curry leaf|GD|v|n|1|0
Masala Bun|bun with a spiced vegetable centre|GD|v|n|1|5
Coconut Bun|bun with sweet coconut filling|GD|v|y|0|0|t:sweet
Jam Bun|bun with mixed fruit jam|GD|v|y|0|0|t:sweet
Cream Bun|bun with vanilla cream|GD|v|y|0|5|t:sweet
Strawberry Cream Bun|bun with strawberry cream|GD|v|y|0|10|t:sweet
Chocolate Cream Bun|bun with chocolate cream|GD|v|y|0|10|t:sweet
Dilpasand|flaky pastry with coconut, tutti frutti and cherry|GD|v|y|0|15|t:sweet
Dilkush|soft bread stuffed with sweet coconut and tutti frutti|GD|v|y|0|10|t:sweet
Honey Cake|sponge soaked in honey syrup with jam and coconut|GDE|e|n|0|10|t:sweet
Benne Biscuit|crumbly butter biscuits|GD|v|y|0|10|t:sweet
Congress Kadlekai|spiced roasted peanuts|P|vg|n|1|10
Nippattu|crisp rice crackers with peanuts and curry leaf|P|vg|n|1|10
Rusk|twice-baked rusk with cardamom|GD|v|y|0|0
"""),
        cookie=pool("""
Butter|butter cookies|GD|v|y|0|0
Coconut|coconut cookies|GD|v|y|0|0
Cashew|cashew cookies|GDT|v|y|0|40
Jeera|jeera (cumin) cookies|GD|v|y|0|0
Ajwain|ajwain cookies|GD|v|y|0|0
Chocolate Chip|chocolate chip cookies|GDS|v|y|0|30
Oats Raisin|oats and raisin cookies|GD|v|y|0|20
Ragi|ragi cookies with jaggery|GD|v|y|0|20
Atta|whole-wheat atta cookies|GD|v|y|0|0
Almond|almond cookies|GDT|v|y|0|50
Badam Pista|almond and pistachio cookies|GDT|v|y|0|60
Double Chocolate|double chocolate cookies|GDS|v|y|0|40
"""),
        cookie_size=pool("""
Cookies (250 g)|||vg|y|0|0|portion:250_g
Cookies (500 g)|||vg|y|0|0|mult:1.9|portion:500_g|t:party
"""),
        bread=pool("""
Milk Bread|soft milk bread loaf|GD|v|y|0|0
Brown Bread|brown bread loaf|G|vg|y|0|10
Multigrain Bread|multigrain loaf with seeds|GZ|vg|y|0|30
Sourdough Loaf|slow-fermented sourdough loaf|G|vg|y|0|130
Garlic Loaf|soft loaf with garlic butter|GD|v|n|0|30
Fruit Bread|soft bread with tutti frutti and raisins|GD|v|y|0|10
Pav (6 pcs)|six soft ladi pav|GD|v|y|0|-10
Focaccia|rosemary and olive oil focaccia|G|vg|n|0|120
"""),
        croissant=pool("""
Butter Croissant|all-butter laminated croissant|GD|v|y|0|0
Almond Croissant|croissant with almond cream and flaked almonds|GDTE|e|n|0|50
Chocolate Croissant|croissant with dark chocolate batons|GDS|v|y|0|30
Cheese Croissant|croissant with baked cheddar|GD|v|y|0|30
Chicken Tikka Croissant|croissant with chicken tikka|GD|n|n|1|70
Pesto Paneer Croissant|croissant with pesto and paneer|GDT|v|n|0|60
Cinnamon Roll|laminated cinnamon roll with icing|GD|v|y|0|20
Blueberry Danish|danish with blueberry and custard|GDE|e|n|0|40
Apple Danish|danish with spiced apple|GD|v|y|0|30
"""),
        muffin=pool("""
Chocolate|||vg|y|0|0
Blueberry|||vg|y|0|20
Banana Walnut|with walnuts|T|vg|y|0|20
Double Chocolate|||vg|y|0|20
Orange|||vg|y|0|0
Red Velvet|with cream cheese frosting|D|v|y|0|20
Choco Chip|||vg|y|0|0
"""),
        muffin_egg=pool("""
Muffin|a soft muffin|GDE|e|n|0|0
Eggless Muffin|an eggless muffin|GD|v|y|0|0
"""),
    ),
    templates=[
        dict(id="puff", kind="snack", course="starter", name="{puff} {size}", slots=["puff", "size"], pools=dict(puff="puff", size="puff_size"), base=35,
             al="GD", desc=["Flaky butter puff pastry with {puff}.", "{puff|}, baked in flaky pastry this morning."]),
        dict(id="bun", kind="other", course="starter", name="{bun}", slots=["bun"], pools=dict(bun="bun"), base=40, portion="1 piece", desc=["{bun}.", "{bun}. Baked fresh daily."]),
        dict(id="cookie", kind="other", course="dessert", name="{cookie} {size}", slots=["cookie", "size"], pools=dict(cookie="cookie", size="cookie_size"),
             base=140, tags=["sweet"], desc=["Crisp {cookie}, baked in small batches.", "{cookie|}, packed in a box."]),
        dict(id="bread", kind="bread", course="side", name="{bread}", slots=["bread"], pools=dict(bread="bread"), base=60, portion="1 loaf (400 g)",
             desc=["{bread}, baked this morning."]),
        dict(id="croissant", kind="pastry", course="main", name="{c}", slots=["c"], pools=dict(c="croissant"), base=130, portion="1 piece",
             tags=["breakfast"], desc=["{c}, baked at dawn.", "{c}."]),
        dict(id="muffin", kind="pastry", course="dessert", name="{flavour} {egg}", slots=["flavour", "egg"], pools=dict(flavour="muffin", egg="muffin_egg"),
             base=80, portion="1 muffin", tags=["sweet"], desc=["A soft {flavour.lname} muffin, baked this morning. {egg.name|}", "{flavour.name} muffin, {flavour|}, baked this morning."]),
    ])

F["cakes"] = dict(
    label="Cakes: whole cakes, jar cakes, bento, cupcakes, tea cakes", depth=2,
    pools=dict(
        flavour=pool("""
Black Forest|chocolate sponge, cream and cherries|D|v|y|0|0
White Forest|vanilla sponge, cream, white chocolate and cherries|DS|v|y|0|0
Pineapple|vanilla sponge with pineapple and cream|D|v|y|0|-40
Chocolate Truffle|chocolate sponge with dark chocolate ganache|DS|v|y|0|40
Dutch Truffle|dark chocolate sponge with Dutch truffle ganache|DS|v|y|0|60
Red Velvet|red velvet sponge with cream cheese frosting|D|v|y|0|80
Butterscotch|vanilla sponge with butterscotch cream and praline|DT|v|y|0|0
Rasmalai|saffron-milk soaked sponge with rasmalai pieces and pistachio|DT|v|y|0|120
Blueberry|vanilla sponge with blueberry compote and cream|D|v|y|0|80
Mango|vanilla sponge with mango and cream|D|v|y|0|60
Fresh Fruit|vanilla sponge with seasonal fruit and cream|D|v|y|0|60
Chocolate Hazelnut|chocolate sponge with hazelnut praline|DTS|v|y|0|120
Coffee Walnut|coffee sponge with walnut and mocha cream|DT|v|y|0|80
Lemon|lemon sponge with lemon curd cream|D|v|y|0|40
Rose Pistachio|rose sponge with pistachio cream|DT|v|y|0|120
Gulab Jamun|vanilla sponge with gulab jamun and cardamom cream|DG|v|y|0|100
Salted Caramel|vanilla sponge with salted caramel|D|v|y|0|60
Death by Chocolate|three layers of chocolate sponge, mousse and ganache|DS|v|y|0|140
Tiramisu|coffee-soaked sponge with mascarpone cream|D|v|y|0|140
Kesar Pista|saffron sponge with pistachio cream|DT|v|y|0|100
Strawberry|vanilla sponge with strawberry cream|D|v|y|0|40
Choco Orange|chocolate sponge with orange cream|DS|v|y|0|60
Coconut Jaggery|jaggery sponge with toasted coconut|D|v|y|0|40
Mocha|coffee-chocolate sponge with mocha cream|DS|v|y|0|60
Vanilla|vanilla sponge with vanilla cream|D|v|y|0|-40
Caramel Biscuit|vanilla sponge with spiced caramel biscuit crumb|DG|v|y|0|120
Filter Coffee|filter coffee sponge with chicory cream|D|v|y|0|80
"""),
        egg=pool(f"""
{NONE}
Eggless|Eggless.||vg|y|0|20
"""),
        size=pool("""
Cake (500 g)|||vg|y|0|0|serves:4|portion:500_g,_about_6_slices|t:party
Cake (1 kg)|||vg|y|0|0|mult:1.9|serves:8|portion:1_kg,_about_12_slices|t:party
Bento Cake (250 g)|||vg|y|0|0|mult:0.6|serves:2|portion:250_g_mini_cake
Jar Cake|||vg|y|0|0|mult:0.38|portion:1_jar_(200_g)
Pastry|||vg|y|0|0|mult:0.25|portion:1_slice_(120_g)|kind:pastry
Cupcakes (Box of 6)|||vg|y|0|0|mult:0.9|serves:3|portion:6_cupcakes
"""),
        teacake=pool("""
Banana Walnut Tea Cake|banana loaf with walnuts|GDT|v|y|0|0
Plum Tea Cake|spiced plum cake with dried fruit|GDT|v|y|0|40
Marble Tea Cake|vanilla and chocolate marble loaf|GDS|v|y|0|0
Orange Tea Cake|orange loaf with candied peel|GD|v|y|0|0
Carrot Walnut Tea Cake|carrot loaf with walnuts and cinnamon|GDT|v|n|0|20
Lemon Drizzle Tea Cake|lemon loaf with drizzle icing|GD|v|y|0|10
Date and Walnut Tea Cake|date loaf with walnuts|GDT|v|y|0|20
"""),
        tea_egg=pool(f"""
{NONE}
Eggless|Eggless.||vg|y|0|10
"""),
    ),
    templates=[
        dict(id="cake", kind="cake", course="dessert", name="{egg} {flavour} {size}", slots=["egg", "flavour", "size"],
             pools=dict(egg="egg", flavour="flavour", size="size"), base=480, tags=["sweet"], al="G", eggUnlessEggless=True,
             desc=["{flavour}. {egg|Made with eggs.}", "{flavour|}. {egg|}", "Freshly baked: {flavour}. {egg|}"]),
        dict(id="teacake", kind="cake", course="dessert", name="{egg} {cake}", slots=["egg", "cake"], pools=dict(egg="tea_egg", cake="teacake"), base=320,
             portion="1 loaf (400 g)", serves=4, tags=["sweet"], eggUnlessEggless=True, desc=["{cake}. {egg|}", "{cake}, sliced and boxed. {egg|}"]),
    ])

F["ice_cream"] = dict(
    label="Ice cream, gelato, sorbet, kulfi and sundaes", depth=2,
    pools=dict(
        flavour=pool("""
Vanilla Bean|vanilla bean|D|v|y|0|0
Belgian Chocolate|Belgian chocolate|DS|v|y|0|30
Strawberry|strawberry|D|v|y|0|10
Butterscotch|butterscotch with praline|DT|v|y|0|10
Tender Coconut|tender coconut|D|v|y|0|30
Mango|mango|D|v|y|0|30
Sitaphal|custard apple|D|v|y|0|40
Chikoo|chikoo (sapota)|D|v|y|0|20
Filter Coffee|filter coffee|D|v|y|0|20
Paan|paan with gulkand|D|v|y|0|30
Gulkand|rose gulkand|D|v|y|0|30
Kesar Pista|saffron and pistachio|DT|v|y|0|40
Salted Caramel|salted caramel|D|v|y|0|30
Cookies and Cream|cookies and cream|DGS|v|y|0|30
Mint Chocolate Chip|mint with chocolate chips|DS|v|y|0|20
Black Currant|black currant|D|v|y|0|20
Roasted Almond|roasted almond|DT|v|y|0|40
Hazelnut|hazelnut|DT|v|y|0|50
Jackfruit|jackfruit|D|v|y|0|30
Jaggery|jaggery and sesame|DZ|v|y|0|20
Guava Chilli|pink guava with chilli|D|v|y|1|30
Tiramisu|tiramisu with coffee and cocoa|DG|v|y|0|50
Raisin Caramel|raisin and caramel|D|v|y|0|30
Pistachio|pistachio|DT|v|y|0|50
Peanut Butter Chocolate|peanut butter and chocolate|DPS|v|y|0|30
Blueberry Cheesecake|blueberry cheesecake|DG|v|y|0|50
Malai Kulfi|malai kulfi|D|v|y|0|30
Rabri|rabri|D|v|y|0|40
Cinnamon|cinnamon|D|v|y|0|20
Dark Chocolate Sea Salt|dark chocolate with sea salt|DS|v|y|0|40
"""),
        format=pool("""
Ice Cream (1 Scoop)|one scoop||vg|y|0|0|portion:1_scoop_(80_g)
Ice Cream (2 Scoops)|two scoops||vg|y|0|0|mult:1.8|portion:2_scoops_(160_g)
Ice Cream Waffle Cone|one scoop in a waffle cone made with egg|GE|e|y|0|30|portion:1_scoop_in_a_waffle_cone
Ice Cream Tub (500 ml)|a 500 ml tub||vg|y|0|0|mult:3.6|serves:4|portion:500_ml_tub|t:party
Ice Cream Tub (1 L)|a one-litre tub||vg|y|0|0|mult:6.4|serves:8|portion:1_litre_tub|t:party
Milkshake|blended into a thick milkshake||vg|y|0|80|kind:shake|course:drink|portion:350_ml
"""),
        sorbet=pool("""
Lemon Mint|lemon and mint||vg|y|0|0
Mango Chilli|mango and chilli||vg|y|1|20
Raspberry|raspberry||vg|y|0|40
Kokum|kokum||vg|y|0|10
Watermelon|watermelon||vg|y|0|0
Jamun|jamun||vg|y|0|20
Tender Coconut|tender coconut water||vg|y|0|20
Dark Chocolate|dark chocolate (water-based)|S|vg|y|0|30
Pineapple Basil|pineapple and basil||vg|y|0|10
Kala Khatta|kala khatta||vg|y|0|0
Orange|orange||vg|y|0|0
Passion Fruit|passion fruit||vg|y|0|40
"""),
        sorbet_size=pool("""
Sorbet (1 Scoop)|||vg|y|0|0|portion:1_scoop_(80_g)
Sorbet (2 Scoops)|||vg|y|0|0|mult:1.8|portion:2_scoops_(160_g)
Sorbet Tub (500 ml)|||vg|y|0|0|mult:3.6|serves:4|portion:500_ml_tub|t:party
"""),
        kulfi=pool("""
Malai|malai||v|y|0|0
Kesar Pista|saffron and pistachio|T|v|y|0|20
Mango|mango||v|y|0|20
Rose|rose||v|y|0|10
Paan|paan||v|y|0|20
Badam|almond|T|v|y|0|20
Chocolate|chocolate|S|v|y|0|10
Sitaphal|custard apple||v|y|0|30
Gulkand|gulkand||v|y|0|20
Filter Coffee|filter coffee||v|y|0|20
"""),
        kulfi_format=pool("""
Kulfi Stick|on a stick||vg|y|0|0|portion:1_kulfi_(70_g)
Matka Kulfi|set in a small clay matka||vg|y|0|30|portion:1_matka_(100_g)
Kulfi Falooda|sliced over falooda with rose syrup, sabja and vermicelli|G|vg|y|0|70|portion:1_bowl_(300_g)
"""),
        sundae=pool("""
Hot Chocolate Fudge|vanilla ice cream, hot chocolate fudge, nuts and cream|DTS|v|y|0|0
Brownie|warm brownie, vanilla ice cream and fudge|DGES|e|n|0|30
Death by Chocolate|chocolate cake, chocolate ice cream, fudge and nuts|DGETS|e|n|0|60
Banana Split|banana, three scoops, fudge and nuts|DTS|v|y|0|20
Mango Mastani|mango ice cream, mango pulp and dry fruits|DT|v|y|0|10
Gadbad|layers of ice cream, fruit jelly, fruit and nuts, Mangalore style|DT|v|y|0|20
Falooda Sundae|kulfi, rose syrup, sabja, vermicelli and nuts|DGT|v|y|0|20
Butterscotch Crunch|butterscotch ice cream, caramel and praline|DT|v|y|0|0
Tender Coconut Delight|tender coconut ice cream, coconut and jaggery|D|v|y|0|10
Filter Coffee Affogato|vanilla ice cream drowned in hot filter coffee|D|v|y|0|-20
Strawberry Cheesecake|strawberry ice cream, cheesecake crumble and berries|DG|v|y|0|40
Choco Lava|chocolate lava cake with vanilla ice cream|DGES|e|n|0|20
"""),
    ),
    templates=[
        dict(id="ice", kind="ice_cream", course="dessert", name="{flavour} {format}", slots=["flavour", "format"], pools=dict(flavour="flavour", format="format"),
             base=90, tags=["sweet"], desc=["{flavour|} ice cream, {format}. Churned with whole milk.", "{format|}: {flavour}, made with whole milk."], al="D"),
        dict(id="sorbet", kind="sorbet", course="dessert", name="{sorbet} {size}", slots=["sorbet", "size"], pools=dict(sorbet="sorbet", size="sorbet_size"),
             base=100, tags=["sweet"], desc=["{sorbet|} sorbet. Dairy-free.", "Fruit sorbet, {sorbet}. Dairy-free."]),
        dict(id="kulfi", kind="kulfi", course="dessert", name="{kulfi} {format}", slots=["kulfi", "format"], pools=dict(kulfi="kulfi", format="kulfi_format"),
             base=70, tags=["sweet"], al="D", desc=["Slow-reduced milk kulfi, {kulfi}, {format}.", "{kulfi|} kulfi, {format}."]),
        dict(id="sundae", kind="sundae", course="dessert", name="{sundae} Sundae", slots=["sundae"], pools=dict(sundae="sundae"), base=220, portion="1 sundae cup",
             tags=["sweet"], desc=["{sundae}."]),
    ])

F["desserts"] = dict(
    label="Waffles, crepes, pancakes, brownies, cheesecakes, jar desserts", depth=2,
    pools=dict(
        topping=pool("""
Chocolate Overload|dark, milk and white chocolate|DS|v|y|0|40
Chocolate Hazelnut|chocolate hazelnut spread|DTS|v|y|0|50
Salted Caramel|salted caramel sauce|D|v|y|0|30
Banana Chocolate|banana and chocolate sauce|DS|v|y|0|30
Strawberry Cream|strawberries and cream|D|v|y|0|40
Blueberry Cream Cheese|blueberry compote and cream cheese|D|v|y|0|60
Maple Butter|maple syrup and butter|D|v|y|0|20
Biscuit Crumble Caramel|spiced caramel biscuit crumble|DG|v|y|0|50
Red Velvet|red velvet batter with cream cheese|D|v|y|0|40
Lemon Sugar|lemon and sugar||vg|y|0|0
Tiramisu|coffee, mascarpone and cocoa|D|v|y|0|60
Kesar Pista|saffron cream and pistachio|DT|v|y|0|50
"""),
        base=pool("""
Belgian Waffle|crisp Belgian waffle|GDE|e|n|0|0|kind:waffle
Eggless Belgian Waffle|crisp eggless Belgian waffle|GD|v|y|0|0|kind:waffle
Stick Waffle|waffle on a stick|GDE|e|n|0|-30|kind:waffle
Crepe|thin French crepe|GDE|e|n|0|10|kind:dessert_other
Pancakes|three fluffy pancakes|GDE|e|n|0|20|kind:dessert_other|portion:3_pancakes
"""),
        brownie=pool("""
Classic Fudge|dense fudge brownie|GDES|e|n|0|0
Walnut|fudge brownie with walnuts|GDEST|e|n|0|20
Eggless Fudge|eggless fudge brownie|GDS|v|y|0|0
Salted Caramel|brownie with a salted caramel swirl|GDES|e|n|0|20
Hazelnut|brownie with hazelnut|GDEST|e|n|0|30
Cream Cheese|brownie with a cream cheese swirl|GDES|e|n|0|30
Chocolate Hazelnut Spread|brownie topped with chocolate hazelnut spread|GDEST|e|n|0|30
Double Chocolate|brownie with chocolate chunks|GDES|e|n|0|10
"""),
        brownie_size=pool("""
Brownie|||vg|y|0|0|portion:1_piece
Brownie Box (4 pcs)|||vg|y|0|0|mult:3.6|serves:4|portion:4_pieces|t:party
Brownie with Ice Cream|||vg|y|0|60|portion:1_brownie_and_1_scoop
"""),
        jar=pool("""
Chocolate Mousse|dark chocolate mousse|DS|v|y|0|0|kind:dessert_other
Tiramisu|coffee-soaked sponge and mascarpone|DGE|e|n|0|60|kind:dessert_other
Caramel Biscuit Cheesecake|baked cheesecake with spiced caramel biscuit|DGE|e|n|0|80|kind:cheesecake
Blueberry Cheesecake|baked cheesecake with blueberry|DGE|e|n|0|80|kind:cheesecake
New York Cheesecake|classic baked cheesecake|DGE|e|n|0|60|kind:cheesecake
Mango Cheesecake|no-bake mango cheesecake|DG|v|y|0|60|kind:cheesecake
Panna Cotta|vanilla panna cotta with berry compote|D|v|y|0|30|kind:dessert_other
Banoffee|banana, toffee and cream on biscuit|DG|v|y|0|40|kind:dessert_other
Mango Sago|mango, coconut milk and sago||vg|y|0|0|kind:dessert_other
Rasmalai Tres Leches|three-milk sponge with rasmalai|DGE|e|n|0|60|kind:dessert_other
"""),
        jar_size=pool("""
Jar|||vg|y|0|0|portion:1_jar_(200_g)
Slice|||vg|y|0|20|portion:1_slice_(120_g)|w:jar=caramel-biscuit-cheesecake/blueberry-cheesecake/new-york-cheesecake/mango-cheesecake/tiramisu
"""),
    ),
    templates=[
        dict(id="waffle", kind="waffle", course="dessert", name="{topping} {base}", slots=["topping", "base"], pools=dict(topping="topping", base="base"),
             base=170, portion="1 plate", tags=["sweet"], desc=["{base}, with {topping}.", "{base|} topped with {topping}. Made to order."]),
        dict(id="brownie", kind="brownie", course="dessert", name="{b} {size}", slots=["b", "size"], pools=dict(b="brownie", size="brownie_size"), base=110,
             tags=["sweet"], desc=["{b}.", "{b}, baked today."]),
        dict(id="jar", kind="dessert_other", course="dessert", name="{jar} {size}", slots=["jar", "size"], pools=dict(jar="jar", size="jar_size"), base=180,
             tags=["sweet"], desc=["{jar}.", "{jar}, set overnight."]),
    ])

F["indian_sweets"] = dict(
    label="Indian sweets and mithai", depth=2,
    pools=dict(
        sweet=pool("""
Kaju Katli|cashew katli with silver leaf|DT|v|y|0|200
Kesar Kaju Katli|saffron cashew katli|DT|v|y|0|220
Badam Barfi|almond barfi|DT|v|y|0|220
Pista Barfi|pistachio barfi|DT|v|y|0|260
Coconut Barfi|coconut barfi|D|v|y|0|40
Milk Barfi|plain milk barfi|D|v|y|0|60
Chocolate Barfi|chocolate milk barfi|DS|v|y|0|80
Anjeer Barfi|fig and dry fruit barfi|T|vg|y|0|240
Besan Ladoo|roasted besan ladoo with ghee|D|v|y|0|40
Motichoor Ladoo|fine boondi ladoo|D|v|y|0|40
Coconut Ladoo|coconut ladoo|D|v|y|0|30
Rava Ladoo|rava ladoo with cashew|GDT|v|y|0|20
Dry Fruit Ladoo|sugar-free dates and dry fruit ladoo|T|vg|y|0|220
Ragi Ladoo|ragi and jaggery ladoo|D|v|y|0|40
Til Ladoo|sesame and jaggery ladoo|Z|vg|y|0|30
Dharwad Peda|caramelised Dharwad peda|D|v|y|0|60
Kesar Peda|saffron peda|D|v|y|0|80
Mathura Peda|brown Mathura peda|D|v|y|0|60
Mysore Pak|crumbly ghee Mysore pak|D|v|y|0|80
Soft Mysore Pak|soft, ghee-rich Mysore pak|D|v|y|0|100
Gulab Jamun|soft gulab jamun in syrup|DG|v|y|0|0
Kala Jamun|dark kala jamun in syrup|DG|v|y|0|10
Rasgulla|spongy chhena rasgulla in syrup|D|v|y|0|0
Rasmalai|chhena discs in saffron milk|DT|v|y|0|60
Sandesh|soft Kolkata sandesh|D|v|y|0|40
Chamcham|chhena chamcham with khoa|D|v|y|0|40
Kalakand|grainy milk kalakand|D|v|y|0|60
Milk Cake|caramelised Alwar milk cake|D|v|y|0|60
Gajar Halwa|carrot halwa with khoa|DT|v|n|0|40
Moong Dal Halwa|moong dal halwa with ghee|DT|v|y|0|80
Badam Halwa|almond halwa|DT|v|y|0|200
Dharwad Kunda|slow-reduced milk kunda|D|v|y|0|60
Jalebi|crisp jalebi in syrup|GD|v|y|0|-20
Imarti|urad imarti in syrup|D|v|y|0|0
Malpua|fried malpua with rabri|GD|v|y|0|40
Ghevar|Rajasthani ghevar with rabri|GD|v|y|0|100
Peanut Chikki|peanut chikki|P|vg|y|0|-40
Dry Fruit Chikki|dry fruit chikki|T|vg|y|0|60
Kobbari Mithai|Karnataka coconut mithai|D|v|y|0|20
Holige|obbattu with chana dal and jaggery|GD|v|y|0|0
"""),
        size=pool("""
(250 g)|||vg|y|0|0|portion:250_g_box
(500 g)|||vg|y|0|0|mult:1.9|serves:4|portion:500_g_box|t:party
(2 pcs)|||vg|y|0|0|mult:0.35|portion:2_pieces
"""),
        kheer=pool("""
Rice Kheer|slow rice kheer with cardamom|DT|v|y|0|0
Makhana Kheer|makhana kheer with saffron|DT|v|y|0|20
Sabudana Kheer|sabudana kheer|D|v|y|0|0
Seviyan Kheer|vermicelli kheer with dates|GDT|v|y|0|0
Rabri|thick slow-reduced rabri|DT|v|y|0|40
Ada Pradhaman|rice ada in jaggery and coconut milk|T|vg|y|0|20
Paal Payasam|Kerala milk payasam|D|v|y|0|10
Phirni|ground rice phirni in a clay pot|DT|v|y|0|10
Basundi|thickened milk basundi with nuts|DT|v|y|0|30
Shrikhand|saffron shrikhand|DT|v|y|0|10
Aamras|thick mango pulp with cardamom||vg|y|0|20
"""),
    ),
    templates=[
        dict(id="mithai", kind="dessert_other", course="dessert", name="{sweet} {size}", slots=["sweet", "size"], pools=dict(sweet="sweet", size="size"),
             base=180, tags=["sweet"], jainVariant=False, desc=["{sweet}, made fresh each morning.", "{sweet}. Packed in a small box.", "{sweet}."]),
        dict(id="kheer", kind="dessert_other", course="dessert", name="{kheer}", slots=["kheer"], pools=dict(kheer="kheer"), base=110, portion="1 bowl (200 g)",
             tags=["sweet"], desc=["{kheer}.", "{kheer}, served chilled."]),
    ])

F["drinks"] = dict(
    label="Juices, shakes, smoothies, lassi, chai and coffee", depth=2,
    pools=dict(
        fruit=pool("""
Orange|orange||vg|y|0|20
Watermelon|watermelon||vg|y|0|0
Pineapple|pineapple||vg|y|0|10
Mosambi|mosambi||vg|y|0|10
Pomegranate|pomegranate||vg|y|0|50
Musk Melon|musk melon||vg|y|0|10
Grape|black grape||vg|y|0|20
Guava|guava||vg|y|0|10
Apple|apple||vg|y|0|30
Carrot|carrot||vg|n|0|0
Beetroot|beetroot||vg|n|0|0
Amla|amla||vg|y|0|10
Cucumber|cucumber||vg|y|0|0
Tender Coconut|tender coconut water||vg|y|0|30
"""),
        add=pool(f"""
{NONE}
Mint|with mint||vg|y|0|0|x:fruit=beetroot/grape/pomegranate
Ginger|with ginger||vg|n|0|0|x:fruit=watermelon/musk-melon/tender-coconut
Lime|with lime||vg|y|0|0|x:fruit=orange/mosambi
Chilli Salt|with chilli and black salt||vg|y|1|0|w:fruit=guava/pineapple/watermelon
"""),
        size=pool("""
Juice (300 ml)|||vg|y|0|0|portion:300_ml
Juice (500 ml)|||vg|y|0|0|mult:1.5|portion:500_ml
"""),
        shake_flavour=pool("""
Chocolate|chocolate|S|vg|y|0|10
Mango|mango pulp||vg|y|0|20
Strawberry|strawberry||vg|y|0|20
Banana|banana||vg|y|0|0
Chocolate Cookie|chocolate cookie crumb|GS|vg|y|0|30
Butterscotch|butterscotch praline|T|vg|y|0|20
Kesar Pista|saffron and pistachio|T|vg|y|0|40
Rose|rose syrup||vg|y|0|0
Dry Fruit|dates, cashew and almond|T|vg|y|0|50
Peanut Butter Banana|peanut butter and banana|P|vg|y|0|30
Caramel Biscuit|spiced caramel biscuit|G|vg|y|0|40
Cold Coffee|strong coffee||vg|y|0|10
Salted Caramel|salted caramel||vg|y|0|20
Blueberry|blueberry||vg|y|0|40
Chikoo|chikoo||vg|y|0|20
Sitaphal|custard apple||vg|y|0|40
Avocado|avocado and honey||vg|n|0|60
Dates and Almond|dates and almond|T|vg|y|0|40
"""),
        shake_type=pool("""
Milkshake|blended with whole milk and ice cream|D|v|y|0|0|kind:shake
Thick Shake|blended thick with extra ice cream|D|v|y|0|40|kind:shake
Smoothie|blended with curd and fruit, no ice cream|D|v|y|0|20|kind:drink
Vegan Smoothie|blended with oat milk|G|vg|y|0|50|kind:drink
Lassi|churned with thick curd|D|v|y|0|-10|kind:drink|x:flavour=chocolate-cookie/caramel-biscuit/cold-coffee/peanut-butter-banana/salted-caramel/blueberry/avocado
"""),
        chai=pool("""
Masala Chai|milk tea with masala|D|v|n|0|0
Adrak Chai|milk tea with ginger|D|v|n|0|0
Elaichi Chai|milk tea with cardamom|D|v|y|0|0
Cutting Chai|half-glass of strong milk tea|D|v|y|0|-10
Irani Chai|slow-brewed Irani chai with mawa|D|v|y|0|10
Sulaimani Tea|black tea with lemon and spice||vg|y|0|0
Kashmiri Kahwa|green tea with saffron and almond|T|vg|y|0|30
Tandoori Chai|milk chai smoked in a hot clay kulhad|D|v|n|0|20
Lemongrass Chai|milk tea with lemongrass|D|v|y|0|0
Jaggery Chai|milk tea sweetened with jaggery|D|v|y|0|10
Filter Coffee|decoction filter coffee with hot milk|D|v|y|0|10
Jaggery Filter Coffee|filter coffee with milk, sweetened with jaggery|D|v|y|0|20
Strong Filter Coffee|extra-strong decoction filter coffee with milk|D|v|y|0|10
Badam Milk|warm milk with ground almond and saffron|DT|v|y|0|30
"""),
        chai_size=pool("""
(Cup)|||vg|y|0|0|portion:1_cup_(120_ml)
(Flask, serves 4)|||vg|y|0|0|mult:3.6|serves:4|portion:1_flask_(500_ml)|t:party
"""),
    ),
    templates=[
        dict(id="juice", kind="drink", course="drink", name="{fruit} {add} {size}", slots=["fruit", "add", "size"], pools=dict(fruit="fruit", add="add", size="size"),
             base=90, desc=["Fresh {fruit} juice{add|}, pressed to order. No added sugar unless you ask.", "{fruit|} juice {add|}. Pressed when you order."]),
        dict(id="shake", kind="shake", course="drink", name="{flavour} {type}", slots=["flavour", "type"], pools=dict(flavour="shake_flavour", type="shake_type"),
             base=140, portion="350 ml", tags=["sweet"], desc=["{flavour|}, {type}."]),
        dict(id="chai", kind="drink", course="drink", name="{chai} {size}", slots=["chai", "size"], pools=dict(chai="chai", size="chai_size"), base=30,
             desc=["{chai}.", "{chai}, made fresh."]),
    ])
