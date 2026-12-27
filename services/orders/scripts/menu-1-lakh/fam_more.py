"""Second pass: widen the thin families with more real dishes. Appends to pools and adds templates."""
from parts_dsl import pool

NONE = "|||vg|y|0|0"


def extend(FAM):
    def add(fk, pk, text):
        FAM[fk]["pools"].setdefault(pk, []).extend(pool(text))

    def tmpl(fk, **t):
        FAM[fk]["templates"].append(t)

    # ---------------- Indo-Chinese: sizes for rice/noodles and gravies, more proteins and styles
    add("indo_chinese", "protein", """
American Corn|sweet corn kernels||vg|n|0|10|w:sauce=salt-and-pepper-protein/chilli-protein/butter-garlic-protein/honey-chilli-protein|w:dry=dry
Soya Chaap|soya chaap|GS|vg|n|0|40
Mixed Veg|mixed vegetables||vg|n|0|0|w:sauce=hot-garlic-protein/black-pepper-protein/sweet-and-sour-protein/schezwan-protein/hunan-protein|w:dry=gravy
""")
    add("indo_chinese", "carb_protein", """
Chicken Schezwan|chicken in schezwan|SG|n|n|2|70|x:style=schezwan/triple-schezwan
Paneer Chilli|chilli paneer|SGD|v|n|2|60|x:style=chilli-garlic
Soya|soya chunks|S|vg|n|0|20
""")
    add("indo_chinese", "carb", """
Pan-Fried Noodles|crisp pan-fried noodles under a sauce with {protein}|SG|vg|n|0|40|kind:noodles|course:main
Chopsuey|crisp noodles under a sweet-sour sauce with {protein}|SG|vg|n|0|30|kind:noodles|course:main
""")
    add("indo_chinese", "nsize", f"""
{NONE}
(Half)|||vg|y|0|-50|portion:1_box_(300_g)
(Family)|||vg|y|0|0|mult:2.6|serves:3|portion:1_large_box_(1.2_kg)|t:party
""")
    t = [x for x in FAM["indo_chinese"]["templates"] if x["id"] == "rice_noodles"][0]
    t["slots"].append("size"); t["pools"]["size"] = "nsize"; t["name"] += " {size}"

    # ---------------- North Indian: dry sabzis, more gravies and bases
    add("north_indian", "base", """
Matar Paneer|paneer and green peas|D|v|n|0|80|w:gravy=base-masala/base-makhani/base-curry/dhaba-base/kadhai-base
Dum Aloo|baby potatoes||vg|n|0|10|w:gravy=base-masala/dhaba-base/base-korma/base-makhani/achari-base/base-kolhapuri
Mushroom Matar|mushrooms and green peas||vg|n|0|40|w:gravy=base-masala/base-makhani/kadhai-base/methi-malai-base
Veg Kofta|vegetable koftas||vg|n|0|40|w:gravy=base-makhani/base-korma/base-masala/palak-base
Chicken Tikka|charred chicken tikka|D|n|n|0|150|w:gravy=base-butter-masala/base-masala/kadhai-base/base-lababdar/base-makhani/palak-base/methi-malai-base/achari-base/dhaba-base|t:high_protein
""")
    add("north_indian", "gravy", """
Shahi {base}|in a royal saffron-cashew gravy|DT|v|n|0|40|w:base=paneer/chicken/mutton/malai-kofta/veg-kofta
Tawa {base}|cooked on the tawa with onion and tomato||vg|n|2|20|w:base=paneer/chicken/mutton/mushroom/chicken-keema/mutton-keema/soya-chaap/fish/prawn
Amritsari {base}|Amritsari style with ajwain and dried mango||vg|n|2|20|w:base=chicken/fish/paneer/chana
Lahori {base}|Lahori style with green chilli and black pepper||vg|n|2|20|w:base=chicken/mutton/paneer
""")
    add("north_indian", "sabzi", """
Jeera Aloo|potatoes tossed with cumin||vg|n|1|0
Aloo Methi|potatoes with fresh fenugreek||vg|n|1|10
Bhindi Masala|okra cooked dry with onion and masala||vg|n|2|20
Baingan Bharta|smoky roasted brinjal mash with onion and tomato||vg|n|2|20
Aloo Shimla Mirch|potato and capsicum||vg|n|1|10
Gobi Masala Dry|cauliflower cooked dry with masala||vg|n|2|10
Lauki Chana Dal|bottle gourd and chana dal||vg|n|1|0|t:light
Tinda Masala|round gourd in a light masala||vg|n|1|10
Arbi Ajwaini|colocasia fried with ajwain||vg|n|2|20
Paneer Bhurji|scrambled paneer with onion and tomato|D|v|n|2|60|t:high_protein
Mix Veg Sabzi|seasonal vegetables cooked dry||vg|n|1|0
Kadhai Mushroom Dry|mushrooms, capsicum and onion, cooked dry||vg|n|2|40
Sarson Ka Saag|mustard greens with white butter and makki roti|MDG|v|n|1|60|t:comfort
Aloo Matar|potatoes and peas in a light gravy||vg|n|1|0
Jain Mix Veg|capsicum, beans, peas and cauliflower. No root vegetables||vg|y|1|0
""")
    tmpl("north_indian", id="sabzi", kind="curry", course="main", name="{sabzi} {size}", slots=["sabzi", "size"], pools=dict(sabzi="sabzi", size="dal_size"),
         base=150, portion="1 bowl (300 g)", desc=["{sabzi}.", "{sabzi}. Home style."])

    # ---------------- Kebabs: more marinades
    add("kebabs", "marinade", """
Pudina|in a fresh mint marinade|D|v|n|1|10
Chilli Garlic|in a chilli-garlic marinade|D|v|n|3|10
Kashmiri|in a mild Kashmiri chilli and fennel marinade|D|v|n|1|20
""")

    # ---------------- Street and chaat
    add("street", "chaat", """
Masala Puri|crushed puris in a hot pea masala, Bengaluru style|G|vg|n|2|0|x:style=jain/dahi
Batata Puri|puris with spiced potato and sweet chutney|G|vg|n|2|0|x:style=jain
Kachori Chaat|crushed kachori with chole, curd and chutneys|GD|v|n|2|20|x:style=jain
Chana Chor Garam|crisp flattened chana with onion, tomato and lemon||vg|n|2|-10
Moong Chilla|moong dal chilla with paneer and green chutney|D|v|n|1|30|x:style=cheese
Aloo Chaat|fried potato cubes with chutney and chaat masala||vg|n|2|0|x:style=jain
""")
    add("street", "pav", """
Bhurji Pav|paneer bhurji with two buttered pavs|GD|v|n|2|70|portion:1_plate
Chole Bhature|two fluffy bhaturas with chole|GD|v|n|2|80|w:style=none/butter/jain|portion:1_plate
Chole Kulche|two soft kulchas with matar chole|GD|v|n|2|60|w:style=none/butter/cheese|portion:1_plate
""")
    add("street", "snack_fill", """
Mini Onion|onion and spice||vg|n|1|-10|w:snack=samosa
Noodle|schezwan noodles|SG|vg|n|2|10|w:snack=samosa
Bread|bread slices stuffed with potato|G|vg|n|1|0|w:snack=pakora
Gobi|cauliflower florets||vg|n|1|0|w:snack=pakora
Paneer Tikka|paneer tikka|D|v|n|1|40|w:snack=samosa/cutlet
Beetroot|beetroot and peas||vg|n|1|0|w:snack=cutlet
""")

    # ---------------- West: more farsan and mains
    add("west", "farsan", """
Khichu|steamed rice-flour khichu with oil and methi masala||vg|y|1|-10|x:style=green-chutney
Muthiya|steamed methi and bottle gourd muthiya, tempered|G|vg|y|1|0|x:style=green-chutney
Sabudana Vada|crisp sabudana vadas with peanuts|P|vg|n|1|10|x:style=green-chutney/tadka
Kothimbir Vadi|crisp coriander and besan vadi|Z|vg|n|1|10|x:style=green-chutney
Batata Vada|spiced potato vadas||vg|n|1|0|x:style=green-chutney/jain
Dal Pakwan|crisp pakwan with Sindhi chana dal|G|vg|n|1|30|x:style=green-chutney/tadka
Mirchi Vada|Jodhpuri chilli stuffed with potato, fried in besan||vg|n|3|10|x:style=green-chutney/jain
Pyaaz Kachori|Jodhpuri onion kachori with tamarind chutney|G|vg|n|2|10|x:style=green-chutney/jain
""")
    add("west", "main", """
Bajra Rotla with Lahsun Chutney|two bajra rotlas with garlic chutney and ghee|D|v|n|3|0
Methi Thepla with Aloo Sabzi|three theplas with dry potato sabzi|GD|v|n|1|20
Puran Poli|two puran polis with ghee and katachi amti|GD|v|y|0|30|t:sweet
Jowar Bhakri with Pitla|jowar bhakri with pithla and thecha||vg|n|3|0
Kadhi Khichdi|Gujarati kadhi with moong khichdi|D|v|y|0|0|t:comfort
""")
    FAM["west"]["pools"]["main_style"].append(pool("""|||vg|y|0|0|w:main=bajra-rotla-with-lahsun-chutney/methi-thepla-with-aloo-sabzi/puran-poli/jowar-bhakri-with-pitla/kadhi-khichdi/khichdi-kadhi/dal-dhokli""")[0])

    # ---------------- Mexican: more proteins and formats
    add("mexican", "protein", """
Black Bean|black beans and corn||vg|n|1|0
Spiced Soya|spiced soya mince|S|vg|n|2|40
Cauliflower|chipotle-roasted cauliflower||vg|n|2|20
Chicken Fajita|chicken fajita with peppers||n|n|2|90|x:format=fajita-wrap
Paneer Fajita|paneer fajita with peppers|D|v|n|2|60|x:format=fajita-wrap
""")
    add("mexican", "format", """
Chimichanga|in a fried flour tortilla with cheese|GD|v|n|0|90|portion:1_chimichanga
Taco Salad|over lettuce in a crisp tortilla bowl with salsa|G|vg|n|0|60|kind:salad|portion:1_bowl_(350_g)
Fajita Wrap|in a flour tortilla with peppers and sour cream|GD|v|n|0|70|portion:1_wrap
Mexican Rice Bowl|over tomato rice with pico de gallo and beans||vg|n|1|70|kind:bowl|portion:1_bowl_(400_g)
""")

    # ---------------- Cafe: more sandwiches, pancakes, all-day plates
    add("cafe", "sand_fill", """
Aloo Tikki|aloo tikki and mint mayo|E|e|n|1|20
Mushroom Cheese|sauteed mushrooms and cheese|D|v|n|0|50
Smoked Chicken|smoked chicken and cheese|D|n|n|0|110
Tandoori Paneer|tandoori paneer and onion|D|v|n|2|60
Caprese|mozzarella, tomato and basil|D|v|y|0|80
Hummus Veggie|hummus, roasted peppers and cucumber|Z|vg|n|0|40
Chilli Chicken|chilli chicken and onion|SG|n|n|2|90
Masala Egg|masala egg bhurji|E|e|n|2|30
Peri Peri Paneer|peri peri paneer and onion|D|v|n|3|60
""")
    add("cafe", "egg_dish", """
Egg White Omelette|three egg whites with spinach and tomato|E|e|n|0|30
Keema Bhurji|eggs scrambled with mutton keema|E|n|n|2|120
Cheese Bhurji|spiced scrambled eggs with cheese|ED|e|n|1|20
Mushroom Scrambled Eggs|scrambled eggs with garlic mushrooms|ED|e|n|0|40
""")
    add("cafe", "toast", """
Classic French Toast|egg-soaked brioche with maple syrup|GDE|e|n|0|0
Banana Pancake Stack|three pancakes with banana and maple syrup|GDE|e|n|0|20
Berry Pancake Stack|three pancakes with berry compote|GDE|e|n|0|40
Granola Yogurt Bowl|thick yogurt, granola, fruit and honey|GDT|v|n|0|-20
Veg Big Breakfast|hash brown, beans, mushrooms, grilled tomato, toast and two eggs|GDE|e|n|0|160
Chicken Big Breakfast|chicken sausage, hash brown, beans, toast and two eggs|GDE|n|n|0|200
Overnight Oats|oats soaked in milk with chia, fruit and nuts|GDT|v|n|0|-30
Masala Cheese Toast|cheese, onion and green chilli on toast|GD|v|n|2|-80
""")

    # ---------------- Middle Eastern: manakish, more formats and mezze
    add("middle_eastern", "sh_protein", """
Chicken Tikka|chicken tikka|D|n|n|1|20
Soya|spiced soya chunks|S|vg|n|0|-20
""")
    add("middle_eastern", "sh_format", """
Shawarma Bowl|over hummus with salad, pickles and pita chips|GZ|vg|n|0|100|kind:bowl|portion:1_bowl_(400_g)
Open Shawarma|on an open khubz with toum and pickles|G|vg|n|0|60|portion:1_plate
""")
    add("middle_eastern", "mezze", """
Za'atar Manakish|flatbread baked with za'atar and olive oil|GZ|vg|n|0|-40
Cheese Manakish|flatbread baked with akkawi-style cheese|GD|v|n|0|0
Chicken Manakish|flatbread baked with spiced chicken and cheese|GD|n|n|1|60
Spinach Fatayer|baked pastries with spinach and sumac|G|vg|n|0|-20
Cheese Sambousek|fried pastries with cheese|GD|v|n|0|-20
Batata Harra|spicy Lebanese potatoes with garlic and coriander||vg|n|2|-40
Chicken Liver with Pomegranate|sauteed chicken livers with pomegranate molasses||n|n|1|40
Grilled Halloumi|grilled halloumi with za'atar|D|v|n|0|80
Moutabal|smoky aubergine with tahini and yogurt, with pita|ZDG|v|n|0|10
Muhammara Chicken Wings|grilled chicken wings with muhammara|T|n|n|2|80
""")

    # ---------------- Japanese and Korean
    add("japanese_korean", "ramen_protein", """
Egg|an extra soft egg|E|e|n|0|20
Chicken Karaage|chicken karaage|GSE|n|n|0|110
Prawn|poached prawns|H|n|n|0|160
""")
    add("japanese_korean", "don_style", """
Yakitori|grilled on skewers with tare|SG|vg|n|0|20|w:protein=chicken/paneer/mushroom/tofu/prawn
Curry|in Japanese curry with potato and carrot|GS|vg|n|1|10
Chilli Garlic|in a chilli-garlic glaze|SG|vg|n|2|10
""")
    add("japanese_korean", "don_base", """
Rice Bowl|over steamed Japanese rice with salad||vg|n|0|-10|kind:bowl|course:rice
Udon|with thick udon noodles in broth|GS|vg|n|0|40|kind:noodles|course:main|w:style=teriyaki/katsu/curry/spicy-miso/chilli-garlic
Yaki Soba|stir-fried with wheat noodles and cabbage|GS|vg|n|0|30|kind:noodles|course:main|w:style=teriyaki/chilli-garlic/yakitori
""")
    add("japanese_korean", "sushi_fill", """
Cucumber Avocado|cucumber and avocado||vg|n|0|40
Spicy Mushroom|spicy shiitake mushroom|S|vg|n|1|50
Paneer Tikka|paneer tikka (Indian-style roll)|D|v|n|1|60
Chicken Katsu|chicken katsu|GE|n|n|0|130
Prawn Mango|cooked prawn and mango|H|n|n|0|160
Crab Stick|crab stick (surimi: fish, may contain crab) and mayo|FEH|n|n|0|120
""")

    # ---------------- Burgers: more styles and patties
    add("burgers_fastfood", "style", """
Mexican|salsa, jalapeno and cheese|D|v|n|2|40
Mushroom Swiss|sauteed mushrooms and Swiss-style cheese|D|v|n|0|60|x:patty=mushroom
Pesto|basil pesto and tomato|DT|v|n|0|40
Kolhapuri|Kolhapuri masala mayo and onion|E|e|n|4|20
""")
    add("burgers_fastfood", "patty", """
Paneer Tikka|tandoor-style paneer tikka slab|D|v|n|1|60
Chicken Tikka|grilled chicken tikka|D|n|n|1|80
Black Bean|black bean and corn patty||vg|n|0|30
""")
    add("burgers_fastfood", "fries", """
Schezwan Fries|fries tossed in schezwan|SG|vg|n|3|20
Tandoori Mayo Fries|fries with tandoori mayo|E|e|n|2|20
Loaded Paneer Fries|fries with cheese sauce, paneer and jalapeno|D|v|n|2|90
Chilli Cheese Fries|fries with chilli beans and cheese sauce|D|v|n|2|70
Curly Fries|seasoned curly fries||vg|n|1|30
Smiley Potato Bites|crisp potato bites||vg|n|0|0
""")

    # ---------------- Bakery
    add("bakery", "puff", """
Mutton Keema Puff|spiced mutton keema filling||n|n|2|45
Schezwan Paneer Puff|schezwan paneer filling|DSG|v|n|3|30
Aloo Matar Puff|potato and peas filling||vg|n|1|0
Butter Chicken Puff|butter chicken filling|DT|n|n|1|45
""")
    add("bakery", "bun", """
Cheese Straws|baked puff pastry cheese straws|GD|v|y|0|20
Garlic Breadsticks|baked garlic breadsticks|GD|v|n|0|20
Veg Patties|baked vegetable patties in pastry|GD|v|n|1|10
Chicken Patties|baked chicken patties in pastry|GD|n|n|1|30
Kara Bread|spiced Iyengar kara bread|GD|v|n|2|10
Butter Toast|thick butter toast with sugar|GD|v|y|0|0|t:sweet
Badam Biscuit|almond-topped butter biscuits|GDT|v|y|0|20|t:sweet
Coconut Macaroons|coconut macaroons|E|e|n|0|20|t:sweet
Jeera Biscuit|salted cumin biscuits|GD|v|y|0|0
Fruit Cake Slice|a slice of fruit cake|GDE|e|n|0|20|t:sweet
""")
    add("bakery", "cookie", """
Peanut Butter|peanut butter cookies|GDP|v|y|0|20
Ginger|ginger cookies|GD|v|n|0|10
Choco Walnut|chocolate walnut cookies|GDST|v|y|0|40
Jaggery Oats|oats and jaggery cookies|GD|v|y|0|20
""")

    # ---------------- Cakes
    add("cakes", "flavour", """
Choco Truffle Raspberry|chocolate sponge with ganache and raspberry|DS|v|y|0|100
Pistachio Rose Milk|rose milk soaked sponge with pistachio|DT|v|y|0|120
Banana Caramel|banana sponge with caramel|D|v|y|0|40
Chocolate Mint|chocolate sponge with mint cream|DS|v|y|0|40
Honey Almond|honey sponge with almond cream|DT|v|n|0|80
Mango Passion Fruit|mango sponge with passion fruit cream|D|v|y|0|80
Caramel Crunch|vanilla sponge with caramel and praline crunch|DT|v|y|0|60
Carrot Walnut|carrot sponge with walnut and cream cheese frosting|DT|v|n|0|80
Hazelnut Praline|hazelnut sponge with praline cream|DT|v|y|0|100
Chocolate Peanut Butter|chocolate sponge with peanut butter cream|DSP|v|y|0|60
Paan Gulkand|paan and gulkand cream sponge|D|v|y|0|80
""")

    # ---------------- Ice cream
    add("ice_cream", "flavour", """
Choco Brownie|chocolate with brownie pieces|DGES|e|n|0|40
Cotton Candy|cotton candy|D|v|y|0|20
Caramel Popcorn|caramel popcorn|D|v|y|0|30
Rose Milk|rose milk|D|v|y|0|10
Kokum|kokum and milk|D|v|y|0|20
Anjeer|fig|DT|v|y|0|40
Kaju Kishmish|cashew and raisin|DT|v|y|0|40
Coffee Walnut|coffee and walnut|DT|v|y|0|40
Honey Fig|honey and fig|DT|v|n|0|40
Toasted Coconut Jaggery|toasted coconut and jaggery|D|v|y|0|30
""")
    add("ice_cream", "format", """
Ice Cream Cup (100 ml)|a 100 ml cup||vg|y|0|-20|portion:100_ml_cup
Ice Cream Sandwich|between two chocolate cookies|GS|vg|y|0|40|portion:1_sandwich
""")
    add("ice_cream", "sundae", """
Gulab Jamun|warm gulab jamun with vanilla ice cream and pistachio|DGT|v|y|0|20
Mango Sticky Rice|mango ice cream over coconut sticky rice|D|v|y|0|40
Rasmalai|rasmalai with kesar pista ice cream|DT|v|y|0|40
Caramel Brownie|brownie, caramel ice cream and salted caramel|DGES|e|n|0|40
""")

    # ---------------- Desserts
    add("desserts", "topping", """
Speculoos Crumble|spiced biscuit crumble and caramel|DG|v|y|0|50
Mango Cream|mango and cream|D|v|y|0|40
White Chocolate Raspberry|white chocolate and raspberry|DS|v|y|0|60
Peanut Butter Chocolate|peanut butter and chocolate|DPS|v|y|0|50
Cookies and Cream|chocolate cookie crumb and cream|DGS|v|y|0|50
Cinnamon Apple|cinnamon apple and caramel|D|v|y|0|40
Gulab Jamun Rabri|gulab jamun and rabri|DG|v|y|0|60
Coffee Caramel|coffee and caramel|D|v|y|0|40
Hazelnut Praline|hazelnut praline|DT|v|y|0|60
Berry Compote|mixed berry compote and cream|D|v|y|0|50
Coconut Jaggery|coconut and jaggery||vg|y|0|20
Dark Chocolate Sea Salt|dark chocolate and sea salt|S|vg|y|0|40
""")
    add("desserts", "base", """
Bubble Waffle|Hong Kong bubble waffle|GDE|e|n|0|20|kind:waffle
Waffle Pops|waffle bites on sticks|GDE|e|n|0|-20|kind:waffle|portion:6_pieces
Mini Pancakes|a dozen mini pancakes|GDE|e|n|0|0|kind:dessert_other|portion:12_pieces
""")
    add("desserts", "savoury_fill", """
Cheese and Corn|cheese and sweet corn|D|v|y|0|0
Mushroom Spinach|mushroom, spinach and cheese|D|v|n|0|30
Paneer Tikka|paneer tikka and cheese|D|v|n|2|40
Chicken Pesto|chicken, pesto and cheese|DT|n|n|0|70
Chicken Tikka|chicken tikka and cheese|D|n|n|2|70
Egg and Cheese|egg and cheese|DE|e|n|0|20
Pizza-Style|tomato sauce, vegetables and mozzarella|D|v|n|1|30
""")
    add("desserts", "savoury_base", """
Crepe|in a thin French crepe|GDE|e|n|0|0|kind:dessert_other
Waffle|on a crisp savoury waffle|GDE|e|n|0|20|kind:waffle
""")
    tmpl("desserts", id="savoury", kind="dessert_other", course="main", name="{fill} Savoury {base}", slots=["fill", "base"],
         pools=dict(fill="savoury_fill", base="savoury_base"), base=170, portion="1 plate", desc=["{fill|} {base}.", "Savoury {base.name}: {fill}."])

    # ---------------- Indian sweets: 1 kg and more sweets
    add("indian_sweets", "sweet", """
Kesar Rasmalai|chhena discs in saffron milk with pistachio|DT|v|y|0|80
Angoori Rasmalai|tiny chhena balls in saffron milk|DT|v|y|0|70
Rajbhog|large saffron rasgulla with dry fruit|DT|v|y|0|30
Mishti Doi|sweet set curd in a clay pot|D|v|y|0|0
Kaju Roll|cashew roll with pistachio|DT|v|y|0|220
Coconut Burfi|coconut and khoa burfi|D|v|y|0|40
Badusha|flaky glazed badusha|GD|v|y|0|0
Chandrakala|crisp khoa-stuffed chandrakala|GD|v|y|0|20
Kesar Ghevar|saffron ghevar with rabri|GD|v|y|0|120
Shahi Tukda|fried bread in rabri with nuts|GDT|v|y|0|40
Ghee Mysore Pak|crumbly pure-ghee Mysore pak|D|v|y|0|100
Karadantu|Gokak karadantu with dry fruit and edible gum|DT|v|y|0|160
Shrikhand|saffron shrikhand|DT|v|y|0|20
Petha|Agra petha||vg|y|0|-40
""")
    add("indian_sweets", "size", """
(1 kg)|||vg|y|0|0|mult:3.6|serves:8|portion:1_kg_box|t:party
""")

    # ---------------- Drinks: coolers, cold coffee, mocktails
    add("drinks", "cooler", """
Fresh Lime Soda|fresh lime with soda, sweet or salted||vg|y|0|0
Masala Lemonade|lemonade with roasted cumin and black salt||vg|y|1|0
Mint Mojito (Non-Alcoholic)|lime, mint and soda||vg|y|0|30
Kokum Sherbet|kokum and jaggery cooler||vg|y|0|10
Aam Panna|raw mango cooler with cumin||vg|y|1|10
Jaljeera|cumin and mint cooler||vg|y|1|0
Sol Kadhi|kokum and coconut milk cooler||vg|n|1|20
Chaas|spiced buttermilk with mint|D|v|n|1|-10
Rose Milk|chilled rose milk|D|v|y|0|20
Badam Milk|chilled almond milk with saffron|DT|v|y|0|40
Cold Coffee|cold coffee with milk and ice|D|v|y|0|40
Iced Americano|espresso over ice||vg|y|0|40
Cold Brew|slow-steeped cold brew coffee||vg|y|0|70
Vietnamese Iced Coffee|strong coffee with condensed milk|D|v|y|0|60
Hot Chocolate|thick hot chocolate|DS|v|y|0|60
Cappuccino|espresso with steamed milk foam|D|v|y|0|50
Latte|espresso with steamed milk|D|v|y|0|50
Oat Milk Latte|espresso with steamed oat milk|G|vg|y|0|80
Almond Milk Latte|espresso with steamed almond milk|T|vg|y|0|80
Matcha Latte|matcha with steamed milk|D|v|y|0|90
Iced Lemon Tea|black tea with lemon over ice||vg|y|0|10
Peach Iced Tea|black tea with peach over ice||vg|y|0|20
Watermelon Mint Cooler|watermelon and mint cooler||vg|y|0|20
Ginger Lemon Honey|hot ginger, lemon and honey||vg|n|0|10
""")
    add("drinks", "cooler_size", """
(Regular)|||vg|y|0|0|portion:300_ml
(Large)|||vg|y|0|0|mult:1.4|portion:450_ml
""")
    tmpl("drinks", id="cooler", kind="drink", course="drink", name="{d} {size}", slots=["d", "size"], pools=dict(d="cooler", size="cooler_size"), base=70,
         desc=["{d}.", "{d}, made to order."])
    add("drinks", "fruit2", """
Orange Carrot|orange and carrot||vg|n|0|20
Pineapple Mint|pineapple and mint||vg|y|0|10
Watermelon Lime|watermelon and lime||vg|y|0|0
Apple Beetroot Carrot|apple, beetroot and carrot (ABC)||vg|n|0|30
Cucumber Mint Lime|cucumber, mint and lime||vg|y|0|0
Spinach Apple Ginger|spinach, apple and ginger||vg|n|0|30
Pomegranate Orange|pomegranate and orange||vg|y|0|50
Amla Ginger|amla and ginger||vg|n|0|10
Mosambi Pomegranate|mosambi and pomegranate||vg|y|0|40
""")
    tmpl("drinks", id="juice2", kind="drink", course="drink", name="{f} Juice {size}", slots=["f", "size"], pools=dict(f="fruit2", size="cooler_size"), base=110,
         desc=["Fresh {f}, pressed to order. No added sugar unless you ask."])
    add("drinks", "shake_size", f"""
{NONE}
(Large)|||vg|y|0|0|mult:1.4|portion:500_ml
""")
    t = [x for x in FAM["drinks"]["templates"] if x["id"] == "shake"][0]
    t["slots"].append("size"); t["pools"]["size"] = "shake_size"; t["name"] += " {size}"

    # ---------------- Pizza: more toppings
    add("pizza", "topping", """
Paneer Tikka|paneer tikka, onion and capsicum|D|v|n|2|90
Schezwan Paneer|schezwan paneer and spring onion|DSG|v|n|3|90
Malai Mushroom|creamy mushroom and onion|D|v|n|0|80
Pesto Paneer|pesto paneer and cherry tomato|DT|v|n|0|100
Spinach and Corn|spinach, corn and garlic cream|D|v|n|0|60
Roasted Veggie|roasted pumpkin, zucchini and bell pepper|D|v|n|0|80
Truffle Mushroom|mushrooms with truffle oil|D|v|n|0|140
Hot Honey Pepperoni|chicken pepperoni with hot honey|D|n|n|2|150
Chicken Kheema Do Pyaza|chicken keema and double onion|D|n|n|2|130
Pesto Chicken|pesto chicken and sundried tomato|DT|n|n|0|140
Tandoori Chicken|tandoori chicken and onion|D|n|n|2|120
Chicken Supreme|chicken tikka, sausage, pepperoni and peppers|D|n|n|2|170
Mexican Fiesta|beans, jalapeno, corn and salsa|D|v|n|2|80
Kolhapuri Paneer|Kolhapuri paneer and onion|D|v|n|4|90
Jain Paneer Tikka|paneer tikka and capsicum. No onion or garlic|D|v|y|1|90
""")

    # ---------------- Biryani: pulao
    add("biryani", "pulao", """
Veg Pulao|basmati with vegetables and whole spices||vg|n|1|0
Paneer Pulao|basmati with paneer and peas|D|v|n|1|40
Chicken Pulao|basmati with chicken, Muslim-wedding style||n|n|1|80
Mutton Pulao|basmati with mutton, yakhni style||n|n|1|150
Kashmiri Pulao|basmati with saffron, dry fruit and fruit|DT|v|n|0|30
Egg Pulao|basmati with boiled eggs and fried onion|E|e|n|1|20
Ghee Rice with Chicken Curry|ghee rice with a chicken curry|D|n|n|2|80
Ghee Rice with Dal Fry|ghee rice with dal fry|D|v|n|1|0
""")
    tmpl("biryani", id="pulao", kind="rice", course="rice", name="{p}", slots=["p"], pools=dict(p="pulao"), base=170, portion="1 plate (500 g)",
         desc=["{p}. With raita.", "{p}."], al="D")


def extend2(FAM):
    def add(fk, pk, text):
        FAM[fk]["pools"].setdefault(pk, []).extend(pool(text))

    def tmpl(fk, **t):
        FAM[fk]["templates"].append(t)

    add("north_indian", "combo_curry", """
Chole Masala|chole masala||vg|n|2|0
Dal Fry|dal fry||vg|n|1|-10
Rajma Masala|rajma masala||vg|n|2|0
Chicken Tikka Masala|chicken tikka masala|D|n|n|2|90
Kadhai Chicken|kadhai chicken||n|n|2|80
Mutton Rogan Josh|mutton rogan josh||n|n|2|150
Dum Aloo|dum aloo||vg|n|2|0
Malai Kofta|malai kofta|DT|v|n|1|50
Paneer Tikka Masala|paneer tikka masala|D|v|n|2|60
Chicken Keema|chicken keema masala||n|n|2|80
Egg Bhurji|egg bhurji|E|e|n|2|20
Mushroom Masala|mushroom masala||vg|n|2|30
""")
    add("north_indian", "combo_carb", """
with 2 Missi Roti|with two missi rotis|G|vg|n|0|20
with Jeera Rice and Raita|with jeera rice and raita|D|v|n|0|40|course:rice
with Laccha Onion and 2 Phulka|with two phulkas and onion|G|vg|n|0|10
""")
    add("momos_himalayan", "filling", """
Chicken Tikka|chicken tikka|GD|n|n|2|70
Paneer Tikka|paneer tikka|GD|v|n|2|50
Cheese Corn Spinach|cheese, corn and spinach|GD|v|n|0|50
Chilli Garlic Veg|vegetables with chilli and garlic|G|vg|n|2|10|x:style=chilli/chilli-garlic/schezwan
""")
    add("momos_himalayan", "style", """
Malai|in a creamy malai sauce|D|v|n|0|50
Achari|tossed in pickle spice|M|vg|n|2|30
Chilli Garlic|tossed in chilli garlic oil||vg|n|3|30
""")
    add("pan_asian", "sauce", """
Tamarind Chilli|in a sweet-sour tamarind chilli sauce||vg|n|2|0
Thai Garlic Pepper|with crushed garlic and white pepper|SG|vg|n|1|0
Lemongrass Coconut|in a lemongrass and coconut milk sauce||vg|n|1|10
Tom Yum|in a hot-sour tom yum paste with fish sauce and shrimp paste|FH|n|n|3|10
""")
    add("pan_asian", "base", """
Brown Rice Bowl|over brown rice with greens||vg|n|0|10|kind:bowl
Sticky Rice Bowl|over sticky rice with greens||vg|n|0|20|kind:bowl
""")
    add("pan_asian", "protein", """
Egg|two fried eggs|E|e|n|0|20
Soya Chunks|soya chunks|S|vg|n|0|10
""")
    add("ice_cream", "format", """
Ice Cream with Warm Brownie|one scoop over a warm brownie|GES|e|n|0|90|portion:1_brownie_and_1_scoop
Ice Cream Float|one scoop floating in chilled soda||vg|y|0|50|kind:drink|course:drink|portion:350_ml
""")
    t = [x for x in FAM["burgers_fastfood"]["templates"] if x["id"] == "burger"][0]
    tmpl("burgers_fastfood", id="wrap", kind="roll", course="main", name="{style} {patty} Wrap", slots=["style", "patty"],
         pools=dict(style="style", patty="patty"), base=120, portion="1 wrap", al="G",
         desc=["{patty|} in a toasted flour tortilla with {style|lettuce and house sauce}.", "A tortilla wrap with {patty} and {style|lettuce}."])
    add("coastal", "cbread", """
Neer Dosa|three neer dosas||vg|n|0|30
Appam|two appams||vg|n|0|30
Sanna|three soft Mangalorean sannas||vg|n|0|30
Goan Poi|two Goan poi breads|G|vg|n|0|20
Boiled Rice|a bowl of red boiled rice||vg|n|0|0
Rotti|crisp Mangalorean rice rotti||vg|n|0|30
""")
    add("coastal", "ccurry", """
Fish Curry|a coconut fish curry|F|n|n|2|160
Prawn Curry|a coconut prawn curry|H|n|n|2|200
Crab Curry|a spicy crab curry|H|n|n|3|260
Kori Gassi|Mangalorean chicken gassi||n|n|2|150
Mutton Xacuti|Goan mutton xacuti||n|n|2|230
Egg Gassi|egg gassi with coconut|E|e|n|2|70
Kadle Manoli|black chana and ivy gourd sukka||vg|n|2|60
Veg Kurma|a mild vegetable kurma|T|vg|n|1|60
Mushroom Sukka|mushroom sukka with coconut||vg|n|2|80
""")
    tmpl("coastal", id="bread_curry", kind="other", course="main", name="{bread} with {curry}", slots=["bread", "curry"],
         pools=dict(bread="cbread", curry="ccurry"), base=60, portion="1 plate", tags=["dinner"],
         desc=["{bread} with {curry}.", "{bread}, with {curry} for dipping."])
    add("japanese_korean", "korean", """
Korean Corn Cheese|sweet corn baked with mayo and cheese|DE|e|n|0|-60
Kimchi Fried Rice with Egg|kimchi fried rice (kimchi made with fish sauce and salted shrimp) with a fried egg|SGEFH|n|n|2|-20
Bulgogi Paneer Rice Bowl|bulgogi paneer over rice|SGZD|v|n|1|0
Korean Ramyeon|spicy instant-style ramyeon with egg and spring onion|GSE|e|n|3|-60
Cheese Ramyeon|spicy ramyeon with egg and melted cheese|GSED|e|n|3|-40
Chicken Ramyeon|spicy ramyeon with chicken and egg|GSE|n|n|3|0
Hotteok|sweet Korean pancake with brown sugar and nuts|GT|vg|n|0|-120|course:dessert
""")
    add("east", "catch", """
Parshe|whole parshe (mullet) fish|F|n|n|0|240
Tangra|tangra fish|F|n|n|0|220
Basa|basa fish fillet|F|n|n|0|160
""")
    add("east", "veg", """
Posto Bora|crisp poppy seed fritters||vg|n|0|-40
Mochar Chop|banana flower croquettes|G|vg|n|1|-30
Kolkata Egg Devil|crumbed egg chop|GE|e|n|1|-40
Kolkata Chicken Cutlet|crumbed chicken cutlet with kasundi|GM|n|n|1|0
Kolkata Fish Fry|crumbed bhetki fish fry with kasundi|GMF|n|n|1|60
Kosha Mangsho with Luchi|kosha mangsho with four luchis|G|n|n|2|200
Bihari Chicken Kebab|Bihari kebab strips marinated in mustard oil and spice|M|n|n|2|80
Sattu Paratha with Chokha|sattu paratha with smoky aloo-baingan chokha|G|vg|n|2|-20
Dal Pitha|rice dumplings stuffed with spiced chana dal||vg|n|1|-40
Chhena Poda|Odia caramelised baked chhena|D|v|y|0|-40|course:dessert|t:sweet
Machha Besara|fish in Odia mustard gravy|MF|n|n|2|100
Chingudi Malaikari|Odia prawns in coconut milk|H|n|n|1|150
""")
