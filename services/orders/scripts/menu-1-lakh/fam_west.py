from parts_dsl import pool

NONE = "|||vg|y|0|0"
F = {}

F["pizza"] = dict(
    label="Pizza (crust and size follow the kitchen's existing crusts)", depth=3,
    pools=dict(
        topping=pool("""
Margherita|tomato sauce, mozzarella and basil|D|v|y|0|0
Double Cheese Margherita|tomato sauce and double mozzarella|D|v|y|0|60|x:crust=cheese-burst
Farmhouse|onion, capsicum, tomato and mushroom|D|v|n|1|60
Garden Veggie|capsicum, tomato, sweet corn and olives|D|v|y|0|50
Peri Peri Paneer|peri peri paneer, onion and red paprika|D|v|n|3|90
Tandoori Paneer|tandoori paneer, onion and capsicum|D|v|n|2|90
Paneer Makhani|paneer in makhani sauce with onion|DT|v|n|1|100
Achari Paneer|achari paneer with pickled onion and mustard oil|DM|v|n|2|90
Corn and Capsicum|sweet corn, capsicum and mozzarella|D|v|y|0|40
Mushroom and Olive|mushroom, black olive and oregano|D|v|n|0|70
Pesto Veggie|basil pesto, zucchini, cherry tomato and bell pepper|DT|v|n|0|90
Four Cheese|mozzarella, cheddar, parmesan and blue cheese|D|v|y|0|120
Spicy Jalapeno|jalapeno, onion, red chilli flakes and mozzarella|D|v|n|3|50
Pepperoni|chicken pepperoni and mozzarella|D|n|n|1|130
BBQ Chicken|barbecue chicken, onion and capsicum|D|n|n|1|120
Chicken Tikka|chicken tikka, onion and capsicum|D|n|n|2|120
Butter Chicken|butter chicken, onion and coriander|DT|n|n|1|130
Peri Peri Chicken|peri peri chicken, red paprika and onion|D|n|n|3|120
Chicken Keema|spicy chicken keema and green chilli|D|n|n|3|120
Kolhapuri Chicken|Kolhapuri chicken, onion and coriander|D|n|n|4|120
Chicken Sausage|chicken sausage, onion and capsicum|D|n|n|1|110
Prawn and Garlic|garlic prawns, chilli and parsley|DH|n|n|2|200
Smoked Chicken and Jalapeno|smoked chicken and jalapeno|D|n|n|2|130
Jain Margherita|tomato sauce, mozzarella and basil. No onion or garlic|D|v|y|0|10
Jain Veggie|capsicum, tomato, sweet corn and olives. No onion or garlic|D|v|y|0|60
Paneer Tikka Butter Masala|paneer tikka in butter masala, onion|DT|v|n|1|110
Burrata and Cherry Tomato|burrata, cherry tomato and basil|D|v|y|0|200
Ham and Mushroom|ham and mushroom|D|n|n|0|150|m:pork
"""),
        crust=pool("""
Hand-Tossed|classic hand-tossed base|G|vg|y|0|0|crust:regular
Thin Crust|thin, crisp base|G|vg|y|0|0|crust:thin
Pan|thick, buttery pan base|GD|v|y|0|20|crust:pan
Cheese Burst|base filled with molten cheese|GD|v|y|0|90|crust:cheese_burst
Whole Wheat|whole-wheat thin base|G|vg|y|0|20|crust:whole_wheat
Wood-Fired|blistered wood-fired Neapolitan base|G|vg|y|0|30|crust:wood_fired
"""),
        size=pool("""
(7 inch)|||vg|y|0|0|portion:1_pizza,_4_slices_(7_inch)|size:regular
(10 inch)|||vg|y|0|110|portion:1_pizza,_6_slices_(10_inch)|size:medium
(12 inch)|||vg|y|0|230|serves:2|portion:1_pizza,_8_slices_(12_inch)|size:large|t:party
"""),
        bread=pool("""
Garlic Bread|garlic butter on a baked baguette|GD|v|n|0|0
Cheese Garlic Bread|garlic butter and melted mozzarella|GD|v|n|0|40
Stuffed Garlic Bread|stuffed with cheese, corn and jalapeno|GD|v|n|1|70
Paneer Tikka Stuffed Garlic Bread|stuffed with paneer tikka and cheese|GD|v|n|2|90
Chicken Tikka Stuffed Garlic Bread|stuffed with chicken tikka and cheese|GD|n|n|2|110
Veg Calzone|folded pizza with vegetables, tomato and cheese|GD|v|n|1|130
Chicken Calzone|folded pizza with chicken, tomato and cheese|GD|n|n|1|170
Cheesy Pizza Pocket|baked pocket with cheese and herbs|GD|v|n|0|40
"""),
    ),
    templates=[
        dict(id="pizza", kind="pizza", course="main", name="{crust} {topping} Pizza {size}", slots=["topping", "crust", "size"],
             pools=dict(topping="topping", crust="crust", size="size"), base=200, jainVariant=False,
             desc=["{topping}, on a {crust}.", "{crust|}: {topping}. Baked to order.", "{topping}. {crust|}"]),
        dict(id="bread", kind="bread", course="side", name="{bread}", slots=["bread"], pools=dict(bread="bread"), base=140, portion="4 pieces",
             desc=["{bread}.", "{bread}. Baked fresh."]),
    ])

F["pasta_continental"] = dict(
    label="Pasta, risotto, bakes and continental grills", depth=2,
    pools=dict(
        sauce=pool("""
Arrabbiata|spicy tomato arrabbiata with garlic and chilli||vg|n|3|0
Alfredo|creamy parmesan alfredo|D|v|n|0|30
Pink Sauce|half tomato, half cream sauce|D|v|n|1|20
Aglio e Olio|olive oil, garlic, chilli and parsley||vg|n|2|0
Pesto|basil pesto with parmesan and pine nuts|DT|v|n|0|50
Pomodoro|slow tomato pomodoro with basil||vg|n|0|0
Mushroom Cream|mushroom and cream sauce|D|v|n|0|40|x:add=with-mushroom
Roasted Red Pepper|roasted red pepper and tomato sauce||vg|n|1|20
Bolognese|slow chicken bolognese ragu||n|n|1|90|w:add=none
Mutton Ragu|slow mutton ragu||n|n|1|140|w:add=none
Carbonara|egg yolk, parmesan and black pepper carbonara|ED|e|n|0|60|w:add=none/chicken/mushroom
Makhani|Indian makhani cream sauce|DT|v|n|1|30
Cacio e Pepe|pecorino and black pepper|D|v|n|1|50|w:add=none
"""),
        shape=pool("""
Penne|penne|G|vg|y|0|0
Spaghetti|spaghetti|G|vg|y|0|0
Fusilli|fusilli|G|vg|y|0|0
Fettuccine|fettuccine|G|vg|y|0|20
Farfalle|farfalle|G|vg|y|0|10
Rigatoni|rigatoni|G|vg|y|0|20
Whole Wheat Penne|whole-wheat penne|G|vg|y|0|20
"""),
        add=pool(f"""
{NONE}
with Grilled Chicken|with grilled chicken||n|n|0|90|t:high_protein
with Prawns|with prawns|H|n|n|0|170|t:high_protein
with Mushroom|with sauteed mushrooms||vg|n|0|40
with Broccoli|with broccoli||vg|y|0|40
with Exotic Veg|with zucchini, bell peppers and broccoli||vg|y|0|50
with Paneer|with grilled paneer|D|v|y|0|60
with Chicken Meatballs|with chicken meatballs|GE|n|n|0|110
"""),
        bake=pool("""
Veg Lasagne|layers of pasta, vegetables, tomato and bechamel|GD|v|n|0|0
Chicken Lasagne|layers of pasta, chicken ragu and bechamel|GD|n|n|0|60
Spinach Ricotta Lasagne|layers of pasta, spinach and ricotta|GD|v|n|0|30
Baked Mac and Cheese|macaroni in a cheddar sauce, baked|GD|v|n|0|-20
Mushroom Risotto|arborio with mushroom and parmesan|D|v|n|0|20
Pesto Risotto|arborio with basil pesto and parmesan|DT|v|n|0|30
Saffron Risotto|arborio with saffron and parmesan|D|v|y|0|40
Chicken Risotto|arborio with chicken and parmesan|D|n|n|0|60
Prawn Risotto|arborio with prawns and lemon|DH|n|n|0|130
"""),
        grill_protein=pool("""
Grilled Chicken|grilled chicken breast||n|n|0|0|t:high_protein
Grilled Fish|grilled basa fillet|F|n|n|0|20|t:high_protein
Cottage Cheese Steak|thick grilled paneer steak|D|v|n|0|-40|t:high_protein
Tofu Steak|grilled tofu steak|S|vg|n|0|-60|t:high_protein
Grilled Prawns|grilled prawns|H|n|n|0|120|t:high_protein
"""),
        grill_sauce=pool("""
Lemon Butter|lemon butter sauce|D|v|n|0|0
Mushroom|mushroom sauce|D|v|n|0|0
Pepper|black pepper sauce|D|v|n|1|0
Herb|garlic and herb sauce||vg|n|0|0
Peri Peri|peri peri sauce||vg|n|3|0
BBQ|smoky barbecue sauce||vg|n|1|0
"""),
    ),
    templates=[
        dict(id="pasta", kind="pasta", course="main", name="{shape} {sauce} {add}", slots=["sauce", "shape", "add"],
             pools=dict(sauce="sauce", shape="shape", add="add"), base=230, portion="1 bowl (350 g)",
             desc=["{shape|} in {sauce}, {add|}. Garlic bread on the side.", "{shape|} in {sauce}, {add|}. Cooked to order."]),
        dict(id="bake", kind="pasta", course="main", name="{dish}", slots=["dish"], pools=dict(dish="bake"), base=300, portion="1 bowl (350 g)",
             tags=["comfort"], desc=["{dish}."]),
        dict(id="grill", kind="other", course="main", name="{protein} with {sauce}", slots=["protein", "sauce"], pools=dict(protein="grill_protein", sauce="grill_sauce"),
             base=360, portion="1 plate", tags=["high_protein"],
             desc=["{protein|} with {sauce}, mashed potato and sauteed vegetables.", "{protein|}, {sauce}. Herbed rice and vegetables on the side."]),
    ])

F["burgers_fastfood"] = dict(
    label="Burgers, fried chicken, fries and hot dogs", depth=2,
    pools=dict(
        style=pool(f"""
{NONE}
Classic|lettuce, tomato, onion and house sauce||vg|n|0|0
Double|a second patty||vg|n|0|0|mult:1.6
Cheese|a melted cheese slice|D|v|n|0|30
Peri Peri|peri peri mayo and onion|E|e|n|3|20
Tandoori|tandoori mayo and onion|E|e|n|2|20
Makhani|makhani sauce and onion|DT|v|n|1|30
BBQ|smoky barbecue sauce and crisp onion||vg|n|1|20
Jalapeno Cheese|jalapeno and cheese|D|v|n|2|40
Korean|gochujang glaze and slaw|SZG|vg|n|2|30
Schezwan|schezwan sauce and cabbage|SG|vg|n|3|20
Hot Honey|hot honey and pickles||vg|n|2|30
Truffle Mushroom|sauteed mushrooms and truffle mayo|E|e|n|0|60|x:patty=mushroom
"""),
        patty=pool("""
Aloo Tikki|crisp potato and peas patty|G|vg|n|1|0
Veg|crumbed vegetable patty|G|vg|n|0|10
Paneer|crumbed paneer patty|GD|v|n|0|50|t:high_protein
Crispy Chicken|buttermilk-fried chicken fillet|GDE|n|n|0|80|t:high_protein
Grilled Chicken|grilled chicken thigh||n|n|0|80|t:high_protein
Smashed Chicken|smashed chicken patty with crisp edges||n|n|0|90|t:high_protein
Mutton|mutton patty||n|n|0|150|t:high_protein
Fish|crumbed basa fillet|GF|n|n|0|100
Egg|fried egg and omelette|E|e|n|0|30
Mushroom|portobello mushroom||vg|n|0|60
Chickpea|crisp chickpea and herb patty||vg|n|0|30
"""),
        meal=pool(f"""
{NONE}
Meal|Comes with salted fries and a lime soda||vg|n|0|110|course:combo|portion:1_burger,_fries_and_a_drink
"""),
        fc_flavour=pool("""
Classic|||n|n|1|0
Peri Peri|peri peri dusted||n|n|3|10
Hot|tossed in hot chilli oil||n|n|3|10
Nashville Hot|dipped in cayenne oil, Nashville style||n|n|4|20
Smoky BBQ|glazed in smoky barbecue sauce||n|n|1|20
Lemon Pepper|tossed in lemon and black pepper||n|n|1|10
Hot Honey|drizzled with hot honey||n|n|2|20
"""),
        fc_cut=pool("""
Fried Chicken Wings|buttermilk-fried chicken wings|GDE|n|n|0|0|portion:6_wings
Chicken Strips|buttermilk-fried chicken strips|GDE|n|n|0|20|portion:5_strips
Popcorn Chicken|bite-size fried chicken|GDE|n|n|0|-30|portion:1_box_(200_g)
Fried Chicken (2 pcs)|two pieces of bone-in fried chicken|GDE|n|n|0|0|portion:2_pieces
Fried Chicken Bucket|eight pieces of bone-in fried chicken|GDE|n|n|0|0|mult:3.4|serves:4|portion:8_pieces|t:party
"""),
        fries=pool("""
Salted Fries|thick-cut salted fries||vg|n|0|0
Peri Peri Fries|fries with peri peri dust||vg|n|3|10
Masala Fries|fries with chaat masala||vg|n|2|10
Cheesy Fries|fries under cheese sauce|D|v|n|0|50
Loaded Chicken Fries|fries with cheese sauce, chicken and jalapeno|D|n|n|2|110
Truffle Parmesan Fries|fries with truffle oil and parmesan|D|v|n|0|80
Sweet Potato Fries|sweet potato fries with paprika||vg|n|1|50
Potato Wedges|herbed potato wedges||vg|n|1|10
"""),
        hotdog=pool("""
Classic Chicken Hot Dog|chicken sausage, mustard and ketchup in a soft bun|GM|n|n|0|0
Chilli Cheese Chicken Hot Dog|chicken sausage, chilli and cheese sauce|GD|n|n|2|30
Tandoori Chicken Hot Dog|chicken sausage with tandoori mayo and onion|GE|n|n|2|20
Veg Hot Dog|a vegetable frank, mustard and onion|GM|vg|n|0|-30
Paneer Tikka Hot Dog|paneer tikka in a soft bun with mint mayo|GDE|e|n|1|0
"""),
    ),
    templates=[
        dict(id="burger", kind="burger", course="main", name="{style} {patty} Burger {meal}", slots=["style", "patty", "meal"],
             pools=dict(style="style", patty="patty", meal="meal"), base=110, portion="1 burger",
             desc=["{patty|} on a soft bun with {style|lettuce and house sauce}. {meal|}", "Toasted bun, {patty}, {style|lettuce and sauce}. {meal|}"], al="G"),
        dict(id="fried_chicken", kind="fried_chicken", course="starter", name="{flavour} {cut}", slots=["flavour", "cut"], pools=dict(flavour="fc_flavour", cut="fc_cut"),
             base=200, tags=["party", "high_protein"], desc=["{cut}, {flavour|plain and crisp}. With a dip.", "{cut}{flavour|}."]),
        dict(id="fries", kind="snack", course="side", name="{fries}", slots=["fries"], pools=dict(fries="fries"), base=120, portion="1 box (180 g)", desc=["{fries}."]),
        dict(id="hotdog", kind="hot_dog", course="main", name="{dog}", slots=["dog"], pools=dict(dog="hotdog"), base=170, portion="1 hot dog", desc=["{dog}."]),
    ])

F["cafe"] = dict(
    label="Cafe and all-day breakfast: eggs, sandwiches, toasts, Irani and Parsi", depth=2,
    pools=dict(
        egg_dish=pool("""
Masala Omelette|two-egg omelette with onion, tomato and chilli|E|e|n|2|0
Cheese Omelette|two-egg omelette with cheddar|ED|e|n|0|20
Mushroom Cheese Omelette|two-egg omelette with mushroom and cheese|ED|e|n|0|40
Spinach Feta Omelette|two-egg omelette with spinach and feta|ED|e|n|0|50
Chicken Omelette|two-egg omelette with shredded chicken|E|n|n|1|60
Anda Bhurji|spiced scrambled eggs with onion and tomato|E|e|n|2|0
Parsi Akuri|soft Parsi-style scrambled eggs with green chilli|ED|e|n|1|20
Eggs Kejriwal|cheese toast with a fried egg and green chilli|EDG|e|n|1|40
Eggs Benedict|poached eggs and hollandaise on an English muffin|EDG|e|n|0|110
Eggs Florentine|poached eggs on spinach and hollandaise|EDG|e|n|0|110
Shakshuka|eggs poached in spiced tomato and pepper|E|e|n|2|80
Scrambled Eggs|soft buttery scrambled eggs|ED|e|n|0|0
Sunny Side Up Eggs|two fried eggs, sunny side up|E|e|n|0|-10
"""),
        egg_side=pool("""
on Sourdough|on toasted sourdough|G|vg|n|0|40
with Buttered Toast|with buttered toast|GD|v|n|0|0
with Hash Brown|with a hash brown and toast|G|vg|n|0|50
with Pav|with two buttered pavs|GD|v|n|0|0
"""),
        sand_fill=pool("""
Bombay Masala|potato masala, beetroot, cucumber, tomato and green chutney||vg|n|2|0
Cheese Chilli|cheese and green chilli|D|v|n|2|20
Paneer Tikka|paneer tikka and onion|D|v|n|2|60
Chicken Tikka|chicken tikka and onion|D|n|n|2|80
Chicken Mayo|shredded chicken in mayo|E|n|n|0|60
Egg Mayo|chopped egg in mayo|E|e|n|0|30
Corn Spinach|creamed corn and spinach|D|v|y|0|30
Pesto Mozzarella|pesto, mozzarella and tomato|DT|v|n|0|80
Coleslaw|crunchy coleslaw|E|e|n|0|10
Veg Club|cheese, vegetables and mayo in three layers|DE|e|n|0|60
Chicken Club|chicken, egg, cheese and lettuce in three layers|DE|n|n|0|120
BBQ Chicken|barbecue chicken and onion||n|n|1|80
Tuna Melt|tuna mayo with melted cheese|FDE|n|n|0|120
Jain Cheese|cheese, capsicum and tomato. No onion or potato|D|v|y|0|20
"""),
        sand_bread=pool("""
Grilled Sandwich|on white bread, grilled|G|vg|y|0|0
Brown Bread Sandwich|on brown bread, grilled|G|vg|y|0|10
Multigrain Toastie|in a multigrain toastie|G|vg|y|0|30
Sourdough Toastie|in a sourdough toastie|G|vg|y|0|50
Focaccia Sandwich|in a focaccia|G|vg|y|0|60
Croissant Sandwich|in a butter croissant|GD|v|y|0|70
"""),
        irani=pool("""
Bun Maska|soft bun with a thick layer of butter|GD|v|n|0|0
Brun Maska|crusty brun with butter|GD|v|n|0|10
Bun Maska Jam|bun with butter and mixed fruit jam|GD|v|n|0|10
Chicken Dhansak|chicken in lentil-vegetable dhansak with brown rice||n|n|2|200
Mutton Dhansak|mutton in lentil-vegetable dhansak with brown rice||n|n|2|260
Veg Dhansak|vegetables in lentil dhansak with brown rice||vg|n|2|120
Chicken Berry Pulao|Parsi berry pulao with chicken and barberries|T|n|n|1|220
Salli Boti|mutton in a sweet-sour gravy with crisp potato salli||n|n|1|260
Patra Ni Machhi|fish in coconut-coriander chutney steamed in banana leaf|F|n|n|1|260
Mutton Cutlet|crumbed mutton mince cutlets|GE|n|n|1|160
Chicken Farcha|Parsi fried chicken|GE|n|n|1|180
Keema Pav|mutton keema with two buttered pavs|GD|n|n|2|160
Lagan Nu Custard|baked Parsi wedding custard|DE|e|n|0|80|course:dessert|t:sweet
"""),
        toast=pool("""
Avocado Toast|smashed avocado, chilli and lime on sourdough|G|vg|n|1|0
Mushroom on Toast|garlic mushrooms on sourdough|GD|v|n|0|-20
Chilli Cheese Toast|cheese and green chilli on toast|GD|v|n|2|-80
Hummus Toast|hummus, cucumber and za'atar on sourdough|GZ|vg|n|0|-30
Ricotta and Fig Toast|ricotta, fig and honey on sourdough|GD|v|n|0|30
"""),
    ),
    templates=[
        dict(id="eggs", kind="egg", course="main", name="{dish} {side}", slots=["dish", "side"], pools=dict(dish="egg_dish", side="egg_side"),
             base=150, portion="1 plate", tags=["breakfast", "high_protein"], desc=["{dish}, {side}.", "{dish}. {side|}"]),
        dict(id="sandwich", kind="sandwich", course="main", name="{fill} {bread}", slots=["fill", "bread"], pools=dict(fill="sand_fill", bread="sand_bread"),
             base=130, portion="1 sandwich", jainVariant=False, desc=["{fill}, {bread}. Ketchup on the side.", "{bread|}: {fill}."]),
        dict(id="irani", kind="other", course="main", name="{dish}", slots=["dish"], pools=dict(dish="irani"), base=70, portion="1 plate", desc=["{dish}."]),
        dict(id="toast", kind="sandwich", course="main", name="{dish}", slots=["dish"], pools=dict(dish="toast"), base=240, portion="2 slices",
             tags=["breakfast"], desc=["{dish}."]),
    ])

F["middle_eastern"] = dict(
    label="Lebanese, Arabian and Mediterranean: shawarma, mezze, grills, falafel", depth=2,
    pools=dict(
        sh_style=pool(f"""
{NONE}
Classic|garlic toum, pickles and fries||vg|n|1|0
Peri Peri|peri peri sauce||vg|n|3|10
Spicy|red chilli sauce||vg|n|3|0
Arabic|toum, pickles and fries, Arabic style||vg|n|1|10
Tandoori|tandoori mayo|E|e|n|2|10
Cheesy|cheese sauce|D|v|n|0|30
"""),
        sh_protein=pool("""
Chicken|chicken shawarma off the spit||n|n|0|0|t:high_protein
Paneer|grilled paneer|D|v|n|0|0
Falafel|crisp chickpea falafel||vg|n|0|-20
Mushroom|grilled mushrooms||vg|n|0|-20
Mutton|spiced mutton||n|n|0|60
"""),
        sh_format=pool("""
Shawarma Roll|rolled in Arabic khubz|G|vg|n|0|0|portion:1_roll
Shawarma Plate|on a plate with khubz, hummus, pickles and fries|GZ|vg|n|0|110|portion:1_plate
Rumali Shawarma|rolled in a thin rumali roti|G|vg|n|0|10|portion:1_roll
Shawarma Rice Bowl|over Arabic rice with garlic sauce and salad||vg|n|0|80|kind:bowl|portion:1_bowl_(400_g)
"""),
        mezze=pool("""
Classic Hummus|chickpea and tahini hummus with olive oil, with pita|ZG|vg|n|0|0
Beetroot Hummus|hummus with roasted beetroot, with pita|ZG|vg|n|0|20
Roasted Red Pepper Hummus|hummus with roasted red pepper, with pita|ZG|vg|n|1|20
Spicy Hummus|hummus with chilli and paprika, with pita|ZG|vg|n|2|10
Hummus Beiruti|hummus with parsley, garlic and chilli, with pita|ZG|vg|n|1|10
Hummus with Chicken Shawarma|hummus topped with chicken shawarma, with pita|ZG|n|n|1|100
Baba Ganoush|smoky aubergine with tahini, with pita|ZG|vg|n|0|10
Muhammara|red pepper and walnut dip, with pita|TG|vg|n|2|40
Labneh with Za'atar|thick strained curd with za'atar and olive oil, with pita|DZG|v|n|0|30
Fattoush|crisp pita salad with sumac|G|vg|n|1|0|t:light
Tabbouleh|parsley, bulgur and tomato salad|G|vg|n|0|0|t:light
"""),
        grill_protein=pool("""
Chicken|chicken||n|n|0|0|t:high_protein
Mutton|mutton||n|n|0|120|t:high_protein
Paneer|paneer|D|v|n|0|-40
Prawn|prawns|H|n|n|0|140
"""),
        grill=pool("""
Shish Taouk|garlic-yogurt marinated cubes, grilled on skewers|D|v|n|1|0|w:protein=chicken/paneer
Kofta Kebab|spiced mince kofta on skewers||vg|n|1|0|w:protein=chicken/mutton
Shish Kebab|charcoal-grilled cubes on skewers||vg|n|1|10
Mixed Grill Plate|taouk, kofta and kebab with rice and garlic sauce|D|v|n|1|120|w:protein=chicken/mutton
"""),
        falafel=pool("""
Falafel Wrap|crisp falafel, tahini, pickles and salad in pita|GZ|vg|n|0|0
Falafel Bowl|falafel over mujaddara rice with hummus and salad|Z|vg|n|0|80|kind:bowl
Falafel Plate|six falafel with hummus, salad and pita|GZ|vg|n|0|60
Mujaddara Bowl|lentils and rice with crisp onion and yogurt|D|v|n|0|40|kind:bowl
Halloumi Wrap|grilled halloumi, tomato and mint in pita|GD|v|n|0|60
"""),
    ),
    templates=[
        dict(id="shawarma", kind="roll", course="main", name="{style} {protein} {format}", slots=["style", "protein", "format"],
             pools=dict(style="sh_style", protein="sh_protein", format="sh_format"), base=140,
             desc=["{protein|} with {style|toum and pickles}, {format}."]),
        dict(id="mezze", kind="other", course="starter", name="{dish}", slots=["dish"], pools=dict(dish="mezze"), base=200, portion="1 bowl (250 g)",
             desc=["{dish}."]),
        dict(id="grill", kind="kebab", course="main", name="{protein} {grill}", slots=["protein", "grill"], pools=dict(protein="grill_protein", grill="grill"),
             base=320, portion="1 plate", tags=["high_protein"], desc=["{protein|}: {grill}. Garlic toum and pickles.", "{grill}, made with {protein}."]),
        dict(id="falafel", kind="roll", course="main", name="{dish}", slots=["dish"], pools=dict(dish="falafel"), base=200, portion="1 plate", desc=["{dish}."]),
    ])

F["mexican"] = dict(
    label="Mexican and Tex-Mex", depth=1,
    pools=dict(
        protein=pool("""
Refried Bean|refried beans||vg|n|1|0
Grilled Veggie|grilled peppers, onion and zucchini||vg|n|1|10
Mushroom|chipotle mushrooms||vg|n|2|20
Paneer|chipotle paneer|D|v|n|2|50
Chipotle Chicken|chipotle chicken||n|n|2|80|t:high_protein
Pollo Asado|grilled citrus chicken||n|n|1|90|t:high_protein
Chicken Tinga|shredded chicken in tomato-chipotle tinga||n|n|2|80|t:high_protein
Baja Fish|beer-battered-style crisp fish|GF|n|n|1|120
Prawn|garlic-chilli prawns|H|n|n|2|150
Jackfruit|pulled jackfruit barbacoa||vg|n|2|40
Pork Carnitas|slow-cooked pork carnitas||n|n|1|120|m:pork
"""),
        format=pool("""
Tacos|three soft corn tacos with salsa, onion and coriander||vg|n|0|60|portion:3_tacos
Burrito|a flour tortilla wrapped round rice, beans, cheese and salsa|GD|v|n|0|80|portion:1_burrito
Burrito Bowl|over Mexican rice with beans, salsa, lettuce and sour cream|D|v|n|0|100|kind:bowl|portion:1_bowl_(450_g)
Quesadilla|in a toasted flour tortilla with melted cheese|GD|v|n|0|60|portion:1_quesadilla_(4_wedges)
Enchiladas|rolled corn wraps baked under red sauce and cheese|D|v|n|0|110|portion:2_enchiladas
Nachos|on corn chips with cheese sauce, beans, salsa and jalapeno|D|v|n|1|60|course:starter|portion:1_plate
Tostadas|on crisp, flat corn tostadas with beans and slaw||vg|n|0|50|portion:2_tostadas
"""),
    ),
    templates=[dict(id="mex", kind="other", course="main", name="{protein} {format}", slots=["protein", "format"], pools=dict(protein="protein", format="format"),
                    base=140, desc=["{protein|}, {format}.", "{protein|}, {format}. Lime on the side."])])

F["bowls_salads"] = dict(
    label="Healthy bowls and salads", depth=3,
    pools=dict(
        style=pool("""
Teriyaki|teriyaki glaze, edamame and pickled carrot|SG|vg|n|0|20
Mediterranean|hummus, olives, cucumber and tomato|Z|vg|n|0|20
Peri Peri|peri peri dressing and charred corn||vg|n|3|10
Tandoori|tandoori marinade and mint yogurt|D|v|n|2|10
Thai Peanut|peanut-lime dressing, cabbage and herbs|PSG|vg|n|1|20
Gochujang|gochujang glaze, quick-pickled slaw and sesame|SZG|vg|n|3|20
Pesto|basil pesto and roasted vegetables|DT|v|n|0|30
Harissa|harissa, roasted peppers and yogurt|D|v|n|3|20
Miso Ginger|miso-ginger dressing and greens|SG|vg|n|0|20
Lemon Herb|lemon-herb dressing and greens||vg|n|0|0
Chipotle|chipotle crema, beans and salsa|D|v|n|2|20
Thai Basil|Thai basil, chilli, lime and soy sauce|SG|vg|n|2|10
Burrito|black beans, salsa, corn and lettuce||vg|n|1|20
Poke|soy-sesame dressing, cucumber, edamame and seaweed|SZG|vg|n|0|30
Kolhapuri|Kolhapuri masala and onion salad||vg|n|4|10
"""),
        protein=pool("""
Grilled Chicken|grilled chicken||n|n|0|90|t:high_protein
Paneer|grilled paneer|D|v|n|0|70|t:high_protein
Tofu|crisp tofu|S|vg|n|0|50|t:high_protein
Chickpea|roasted chickpeas||vg|n|0|20|t:high_protein
Egg|two boiled eggs|E|e|n|0|30|t:high_protein
Prawn|grilled prawns|H|n|n|0|180|t:high_protein
Salmon|grilled salmon|F|n|n|0|320|t:high_protein
Rajma|spiced rajma||vg|n|0|20|t:high_protein
Soya Chunks|spiced soya chunks|S|vg|n|0|30|t:high_protein
Tempeh|grilled tempeh|S|vg|n|0|80|t:high_protein
Mushroom|roasted mushrooms||vg|n|0|40
Falafel|baked falafel|Z|vg|n|0|50
"""),
        base=pool("""
Quinoa Bowl|on quinoa||vg|y|0|40|t:light
Brown Rice Bowl|on brown rice||vg|y|0|0
Millet Bowl|on foxtail millet||vg|y|0|10|t:light
Red Rice Bowl|on Kerala red rice||vg|y|0|10
Salad Bowl|on mixed greens||vg|y|0|0|t:light,keto
Soba Bowl|on cold buckwheat-wheat soba noodles|G|vg|y|0|30
Couscous Bowl|on herbed couscous|G|vg|y|0|20
"""),
        salad_protein=pool(f"""
{NONE}
Grilled Chicken|grilled chicken||n|n|0|90|t:high_protein
Paneer|grilled paneer|D|v|y|0|70|t:high_protein
Tofu|crisp tofu|S|vg|y|0|50|t:high_protein
Egg|a boiled egg|E|e|n|0|30
Prawn|grilled prawns|H|n|n|0|180|t:high_protein
"""),
        salad=pool("""
Caesar Salad|romaine, parmesan, croutons and vegetarian Caesar dressing|DGE|e|n|0|0
Greek Salad|cucumber, tomato, olives, onion and feta|D|v|n|0|20
Asian Sesame Salad|cabbage, carrot and edamame with soy-sesame dressing|SZG|vg|n|0|0
Kosambari Salad|moong dal, cucumber and coconut with lemon||vg|y|0|-40
Sprouts Salad|moong sprouts, onion, tomato and lemon||vg|n|1|-40
Watermelon Feta Salad|watermelon, feta and mint|D|v|y|0|20
Quinoa Salad|quinoa, cucumber, cherry tomato and lemon||vg|y|0|20
Chickpea Salad|chickpeas, onion, tomato and cumin dressing||vg|n|1|-10
Thai Raw Papaya Salad|raw papaya, peanuts, lime, chilli, dried shrimp and fish sauce|PFH|n|n|3|0
Burrata Salad|burrata, heirloom tomato and basil|D|v|y|0|160
"""),
    ),
    templates=[
        dict(id="bowl", kind="bowl", course="main", name="{style} {protein} {base}", slots=["style", "protein", "base"],
             pools=dict(style="style", protein="protein", base="base"), base=200, portion="1 large bowl (500 g)",
             desc=["{protein|} {base} with {style}.", "{base|} with {protein} and {style}. Dressing on the side.",
                   "{protein|}, {style}, {base}."]),
        dict(id="salad", kind="salad", course="main", name="{protein} {salad}", slots=["protein", "salad"], pools=dict(protein="salad_protein", salad="salad"),
             base=200, portion="1 large bowl (300 g)", tags=["light"], jainVariant=True,
             desc=["{salad}{protein|}.", "{salad}. Dressing on the side so it stays crisp."]),
    ])
