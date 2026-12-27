from parts_dsl import pool

NONE = "|||vg|y|0|0"
F = {}

F["indo_chinese"] = dict(
    label="Indo-Chinese wok: chilli, Manchurian, fried rice, noodles, soups", depth=3,
    pools=dict(
        protein=pool("""
Chicken|boneless chicken||n|n|0|100|t:high_protein
Paneer|paneer|D|v|n|0|70|t:high_protein
Gobi|cauliflower||vg|n|0|0
Mushroom|mushrooms||vg|n|0|30
Baby Corn|baby corn||vg|n|0|20
Prawn|prawns|H|n|n|0|180|t:high_protein
Fish|basa fish|F|n|n|0|140|t:high_protein
Tofu|tofu|S|vg|n|0|40|t:high_protein
Veg Ball|vegetable balls||vg|n|0|0|w:sauce=manchurian/hot-garlic/schezwan|x:dry=dry
Potato|crisp potato fingers||vg|n|0|-10|w:sauce=honey-chilli/chilli/salt-and-pepper/schezwan
Lotus Stem|crisp lotus stem||vg|n|0|50|w:sauce=honey-chilli/chilli/salt-and-pepper/hot-garlic
Egg|boiled eggs|E|e|n|0|20|w:sauce=chilli/manchurian/schezwan/garlic
Chicken Lollipop|frenched chicken wings in an egg batter|E|n|n|0|110|w:sauce=none/schezwan/honey-chilli/hot-garlic/dragon|w:dry=dry|t:party
"""),
        sauce=pool("""
Chilli {protein}|tossed with green chilli, onion, capsicum and soy|SG|vg|n|3|0
{protein} Manchurian|in a garlic-ginger-soy Manchurian sauce|SG|vg|n|2|0
Schezwan {protein}|in fiery schezwan sauce with dried red chilli|SG|vg|n|4|10
Garlic {protein}|in a garlic sauce|SG|vg|n|2|0
Hot Garlic {protein}|in a hot garlic sauce|SG|vg|n|3|10
Black Pepper {protein}|in a black pepper sauce|SG|vg|n|2|10
Kung Pao {protein}|with roasted peanuts and dry chilli|SGP|vg|n|3|20
Honey Chilli {protein}|in a sweet-hot honey chilli glaze with sesame|SGZ|vg|n|2|20
Dragon {protein}|in a red, sticky dragon sauce with cashew|SGT|vg|n|3|20
Salt and Pepper {protein}|wok-tossed with salt, pepper, garlic and chilli||vg|n|2|10
Lemon {protein}|in a tangy lemon sauce||vg|n|1|10|x:protein=gobi/baby-corn/potato/lotus-stem/veg-ball/tofu
Sweet and Sour {protein}|in sweet and sour sauce with pineapple||vg|n|0|10|x:protein=gobi/potato/lotus-stem/egg
Burnt Garlic {protein}|tossed with burnt garlic||vg|n|2|10
Hunan {protein}|in a Hunan chilli bean sauce|SG|vg|n|3|20
Ginger {protein}|tossed with young ginger and spring onion|SG|vg|n|1|10
Butter Garlic {protein}|tossed in butter and garlic|D|v|n|1|20|w:protein=prawn/mushroom/chicken/paneer/baby-corn
{protein}|||vg|n|0|0|w:protein=chicken-lollipop
"""),
        dry=pool("""
(Dry)|||vg|y|0|0|course:starter|portion:1_plate_(250_g)|t:party
(Gravy)|with plenty of gravy for rice||vg|y|0|20|course:main|portion:1_bowl_(400_g)|t:dinner
"""),
        carb_style=pool(f"""
{NONE}
Schezwan|schezwan||vg|n|4|10|t:
Burnt Garlic|burnt garlic||vg|n|1|10
Chilli Garlic|chilli garlic||vg|n|3|10
Singapore|Singapore curry-spiced||vg|n|2|10
Triple Schezwan|triple schezwan (rice, noodles and gravy together)||vg|n|4|60|w:carb=rice
Hong Kong|Hong Kong style, smoky with spring onion||vg|n|2|10
Sichuan Pepper|Sichuan pepper||vg|n|3|20
Butter Garlic|butter garlic|D|v|n|1|20
"""),
        carb_protein=pool("""
Veg|vegetables||vg|n|0|0
Paneer|paneer|D|v|n|0|50
Egg|egg|E|e|n|0|20
Chicken|chicken||n|n|0|60|t:high_protein
Prawn|prawns|H|n|n|0|130|t:high_protein
Mixed|chicken, egg and prawns|EH|n|n|0|130|t:high_protein
Mushroom|mushrooms||vg|n|0|30
Tofu|tofu|S|vg|n|0|30
"""),
        carb=pool("""
Fried Rice|wok-fried rice with {protein}, soy sauce and spring onion|SG|vg|n|0|0|kind:fried_rice|course:rice
Hakka Noodles|wheat hakka noodles tossed with {protein} and soy|SG|vg|n|0|10|kind:noodles|course:main
Rice Noodles|flat rice noodles tossed with {protein} and soy sauce|SG|vg|n|0|20|kind:noodles|course:main
"""),
        soup=pool("""
Hot and Sour Soup|hot and sour soup with {protein}, vinegar and pepper|SG|vg|n|2|0
Manchow Soup|manchow soup with {protein} and crisp noodles|SG|vg|n|2|0
Sweet Corn Soup|sweet corn soup with {protein}||vg|n|0|0
Lemon Coriander Soup|clear lemon coriander soup with {protein}||vg|n|1|0
Clear Soup|light clear soup with {protein}||vg|n|0|-10
Talumein Soup|talumein soup with noodles and {protein}|SG|vg|n|1|10
"""),
        soup_protein=pool("""
Veg|vegetables||vg|n|0|0
Chicken|chicken||n|n|0|40
Mushroom|mushrooms||vg|n|0|20
Prawn|prawns|H|n|n|0|80
Egg Drop|egg ribbons|E|e|n|0|20
Tofu|tofu|S|vg|n|0|20
"""),
        box_main=pool("""
Chilli Chicken|chilli chicken|SG|n|n|3|90
Chicken Manchurian|chicken Manchurian|SG|n|n|2|90
Chilli Paneer|chilli paneer|SGD|v|n|3|70
Gobi Manchurian|gobi Manchurian|SG|vg|n|2|30
Veg Manchurian|veg Manchurian balls|SG|vg|n|2|20
Schezwan Chicken|schezwan chicken|SG|n|n|4|90
Hot Garlic Mushroom|hot garlic mushrooms|SG|vg|n|3|40
Chilli Fish|chilli fish|SGF|n|n|3|130
Chilli Prawn|chilli prawns|SGH|n|n|3|160
Kung Pao Tofu|kung pao tofu with peanuts|SGP|vg|n|3|40
"""),
        box_carb=pool("""
with Veg Fried Rice|veg fried rice||vg|n|0|0
with Veg Hakka Noodles|veg hakka noodles|G|vg|n|0|0
with Schezwan Fried Rice|schezwan fried rice||vg|n|3|10
with Egg Fried Rice|egg fried rice|E|e|n|0|20
with Burnt Garlic Rice|burnt garlic fried rice||vg|n|1|10
with Chilli Garlic Noodles|chilli garlic noodles|G|vg|n|3|10
"""),
        starter=pool("""
Veg Spring Rolls|crisp rolls with cabbage, carrot and glass noodles|GS|vg|n|1|0|portion:6_pieces
Chicken Spring Rolls|crisp rolls with chicken and vegetables|GS|n|n|1|40|portion:6_pieces
Cheese Corn Spring Rolls|crisp rolls with cheese and corn|GD|v|n|0|30|portion:6_pieces
Crispy Corn|crisp sweet corn with pepper and spring onion||vg|n|1|0
Chilli Mushroom Pepper Salt|crisp mushrooms with salt, pepper and chilli||vg|n|2|20
Crispy Fried Wontons|wontons with vegetables, fried crisp|GS|vg|n|1|10|portion:8_pieces
Chicken Fried Wontons|wontons with chicken, fried crisp|GS|n|n|1|50|portion:8_pieces
Golden Fried Prawns|batter-fried prawns with sweet chilli dip|GH|n|n|1|160|portion:8_pieces
American Chopsuey|crisp noodles under a sweet-sour vegetable sauce|GS|vg|n|1|30|course:main
Chicken American Chopsuey|crisp noodles under a sweet-sour chicken sauce|GS|n|n|1|80|course:main
"""),
    ),
    templates=[
        dict(id="wok", kind="chinese_other", course="main", name="{sauce} {dry}", slots=["protein", "sauce", "dry"],
             pools=dict(protein="protein", sauce="sauce", dry="dry"), base=170,
             desc=["{protein|} {sauce}{dry|}.", "{protein|}, {sauce}. {dry|Dry, for starters.}", "Wok-tossed {protein} {sauce}. {dry|}"]),
        dict(id="rice_noodles", kind="fried_rice", course="rice", name="{style} {protein} {carb}", slots=["style", "protein", "carb"],
             pools=dict(style="carb_style", protein="carb_protein", carb="carb"), base=150, portion="1 box (450 g)", tags=["comfort"],
             desc=["{carb}{style|}.", "{style|Classic}, {carb}."]),
        dict(id="soup", kind="soup", course="starter", name="{protein} {soup}", slots=["protein", "soup"], pools=dict(protein="soup_protein", soup="soup"),
             base=110, portion="1 bowl (300 ml)", desc=["{soup}.", "{soup}. Served piping hot."]),
        dict(id="box", kind="chinese_other", course="combo", name="{main} {carb} Box", slots=["main", "carb"], pools=dict(main="box_main", carb="box_carb"),
             base=190, portion="1 box (550 g)", tags=["dinner"], desc=["Meal box: {main} with {carb}.", "{main|} and {carb}, packed together."]),
        dict(id="starter", kind="chinese_other", course="starter", name="{dish}", slots=["dish"], pools=dict(dish="starter"), base=180, portion="1 plate",
             tags=["party"], desc=["{dish}."]),
    ])

F["momos_himalayan"] = dict(
    label="Momos, thukpa and Tibetan, Nepali, Naga home food", depth=2,
    pools=dict(
        style=pool("""
Steamed|steamed||vg|n|0|0|t:light
Fried|deep-fried crisp||vg|n|0|20
Pan Fried|pan-fried with a crisp base (kothey)||vg|n|0|20
Tandoori|in tandoori marinade, roasted|D|v|n|2|40
Schezwan|tossed in schezwan sauce|SG|vg|n|3|30
Chilli|tossed with chilli, onion and capsicum|SG|vg|n|3|30
Jhol|in a sesame-tomato jhol broth|Z|vg|n|2|30|t:comfort
Afghani|in a creamy cashew-pepper sauce|DT|v|n|1|50
Peri Peri|tossed in peri peri||vg|n|3|30
Butter Garlic|tossed in butter and garlic|D|v|n|1|40
Kurkure|coated in cornflakes and fried crisp||vg|n|0|40
Soup|in a clear, hot broth||vg|n|1|30|t:comfort
"""),
        wrap=pool(f"""
{NONE}
Wheat|whole-wheat wrapper|G|vg|n|0|10
Ragi|ragi-wheat wrapper|G|vg|n|0|20
"""),
        filling=pool("""
Veg|cabbage, carrot and onion|G|vg|n|1|0
Paneer|paneer and onion|GD|v|n|1|40
Corn Cheese|corn and cheese|GD|v|n|0|40
Chicken|minced chicken, ginger and spring onion|G|n|n|1|50
Chicken Cheese|chicken and cheese|GD|n|n|1|70
Mushroom|mushroom and spring onion|G|vg|n|1|30
Tofu|tofu and greens|GS|vg|n|1|30
Spinach Cheese|spinach and cheese|GD|v|n|0|40
Prawn|prawns and spring onion|GH|n|n|1|120
Pork|pork and spring onion|G|n|n|1|80|m:pork
Mutton|minced mutton and onion|G|n|n|1|100
"""),
        size=pool("""
(6 pcs)|||vg|y|0|0|portion:6_pieces
(10 pcs)|||vg|y|0|0|mult:1.55|portion:10_pieces
"""),
        soup_kind=pool("""
Thukpa|Tibetan noodle soup with {protein} and greens|G|vg|n|1|0
Thenthuk|hand-pulled noodle soup with {protein}|G|vg|n|1|10
Gyathuk|Tibetan-Chinese noodle soup with {protein}, soy and chilli|GS|vg|n|2|10
Mok Thuk|momos in a clear soup with {protein}|G|vg|n|1|20
"""),
        soup_protein=pool("""
Veg|vegetables||vg|n|0|0
Chicken|chicken||n|n|0|60
Mutton|mutton||n|n|0|110
Egg|egg|E|e|n|0|20
Pork|pork||n|n|0|90|m:pork
Tofu|tofu|S|vg|n|0|30
"""),
        plate=pool("""
Tingmo with Chicken Curry|two steamed Tibetan tingmo buns with chicken curry|G|n|n|1|0
Tingmo with Shapta|two tingmo with stir-fried shapta (chicken, chilli, onion)|G|n|n|2|20
Tingmo with Paneer Shapta|two tingmo with paneer shapta|GD|v|n|2|0
Tingmo with Mushroom Shapta|two tingmo with mushroom shapta|G|vg|n|2|-10
Pork Shapta with Tingmo|sliced pork stir-fried with chilli and onion, two tingmo|G|n|n|2|30|m:pork
Chicken Sha Phaley|crisp pastry pockets filled with spiced chicken|G|n|n|1|0
Veg Sha Phaley|crisp pastry pockets filled with cabbage and onion|G|vg|n|1|-40
Laphing|cold mung-bean jelly strips in chilli, garlic and soy sauce|SG|vg|n|3|-60
Veg Thakali Set|dal, rice, gundruk, saag, aloo tama and achar||vg|n|2|0
Chicken Thakali Set|dal, rice, chicken curry, gundruk, saag and achar||n|n|2|80
Mutton Thakali Set|dal, rice, mutton curry, gundruk, saag and achar||n|n|2|150
Smoked Pork with Bamboo Shoot|Naga smoked pork cooked with fermented bamboo shoot and raja mircha||n|n|4|80|m:pork
Smoked Pork with Axone|Naga smoked pork with axone (fermented soybean)|S|n|n|4|80|m:pork
Chicken with Bamboo Shoot|chicken cooked Naga style with bamboo shoot and chilli||n|n|3|20
Chicken Chilli Fry Nepali|Nepali-style chicken chilli fry with timur pepper||n|n|3|0
Aloo Dum Darjeeling|potatoes in a spicy Darjeeling dum||vg|n|3|-60
"""),
    ),
    templates=[
        dict(id="momo", kind="momos", course="main", name="{style} {wrap} {filling} Momos {size}", slots=["style", "wrap", "filling", "size"],
             pools=dict(style="style", wrap="wrap", filling="filling", size="size"), base=100,
             desc=["{wrap|Thin maida} momos filled with {filling}, {style}. Red chilli chutney.",
                   "Momos with {filling}, {style}. Tomato-chilli chutney on the side."]),
        dict(id="soup", kind="soup", course="main", name="{protein} {soup}", slots=["protein", "soup"], pools=dict(protein="soup_protein", soup="soup_kind"),
             base=170, portion="1 large bowl (500 g)", tags=["comfort"], desc=["{soup}.", "{soup}. A big warming bowl."]),
        dict(id="plate", kind="other", course="main", name="{dish}", slots=["dish"], pools=dict(dish="plate"), base=230, portion="1 plate", desc=["{dish}."]),
    ])

F["pan_asian"] = dict(
    label="Thai, Vietnamese, Burmese, Singapore and Malaysian", depth=2,
    pools=dict(
        sauce=pool("""
Thai Basil|stir-fried with holy basil, chilli, garlic and soy sauce|SG|vg|n|3|0
Lemongrass Chilli|with lemongrass, fresh chilli and soy sauce|SG|vg|n|3|0
Satay|in a peanut satay sauce|PSG|vg|n|1|20
Sambal|in a hot chilli sambal with shrimp paste|H|n|n|4|10
Black Bean|in a fermented black bean sauce|SG|vg|n|2|10
Sweet Chilli|in a sweet chilli glaze||vg|n|1|0
Penang|in a Penang curry sauce with coconut milk, shrimp paste and fish sauce|FH|n|n|2|20
Rendang|in a slow, dry rendang with toasted coconut||vg|n|2|40|w:protein=chicken/mutton/tofu/mushroom
Ginger Scallion|with young ginger, scallion and soy sauce|SG|vg|n|1|0
Sriracha Lime|in a hot chilli-garlic sauce with lime||vg|n|3|0
"""),
        protein=pool("""
Tofu|tofu|S|vg|n|0|40|t:high_protein
Chicken|chicken||n|n|0|100|t:high_protein
Prawn|prawns|H|n|n|0|180|t:high_protein
Mushroom|mixed mushrooms||vg|n|0|40
Paneer|paneer|D|v|n|0|60
Mutton|mutton||n|n|0|180|w:sauce=rendang
Fish|basa fish|F|n|n|0|140
Vegetable|seasonal vegetables||vg|n|0|0
"""),
        base=pool("""
Bowl|over jasmine rice with greens||vg|n|0|0|kind:bowl
Fried Rice|tossed through jasmine fried rice with soy sauce|SG|vg|n|0|10|kind:fried_rice|course:rice
Rice Noodles|tossed with flat rice noodles||vg|n|0|10|kind:noodles
Stir-Fry|as a stir-fry, rice on the side||vg|n|0|20|kind:other
"""),
        curry_colour=pool("""
Green|Thai green curry with coconut milk, basil, bamboo shoot, fish sauce and shrimp paste|FH|n|n|3|0
Red|Thai red curry with coconut milk, bell pepper, fish sauce and shrimp paste|FH|n|n|3|0
Yellow|Thai yellow curry with coconut milk, potato, fish sauce and shrimp paste|FH|n|n|2|0
Massaman|Massaman curry with peanuts, potato, fish sauce and shrimp paste|PFH|n|n|1|20
Panang|thick Panang curry with kaffir lime, fish sauce and shrimp paste|FH|n|n|2|10
"""),
        curry_with=pool(f"""
{NONE}
and Jasmine Rice|with steamed jasmine rice||vg|y|0|60|course:combo
"""),
        soup=pool("""
Pho|Vietnamese pho: rice noodles in a clear star-anise broth with {protein}, herbs and lime||vg|n|1|0
Tom Yum|hot-sour tom yum with {protein}, lemongrass, galangal, fish sauce and shrimp paste|FH|n|n|3|-60
Tom Kha|coconut-galangal tom kha with {protein} and fish sauce|F|n|n|1|-50
Khow Suey|Burmese coconut curry noodles with {protein} and crisp toppings|G|vg|n|2|20
Curry Laksa|coconut curry laksa with rice noodles, {protein}, shrimp paste and fish sauce|FH|n|n|3|40
Mohinga|Burmese rice noodle soup with {protein} and banana stem|F|n|n|2|0|w:protein=fish
"""),
        street=pool("""
Pad Thai|wok-fried rice noodles with tamarind, {protein}, peanuts, bean sprouts, dried shrimp and fish sauce|PSEGFH|n|n|1|0
Mee Goreng|Malaysian fried egg noodles with {protein} and a shrimp-paste sambal|GSEH|n|n|3|0
Nasi Goreng|Indonesian fried rice with shrimp paste, {protein} and a fried egg|SEGH|n|n|2|0
Char Kway Teow|smoky flat rice noodles with {protein}, egg and soy sauce|SEG|e|n|2|10
Banh Mi|Vietnamese baguette with pickled carrot, {protein}, coriander and mayo|GE|e|n|1|-60
Rice Paper Rolls|fresh rolls with {protein}, herbs and peanut dip|P|vg|n|0|-60
Satay Skewers|grilled {protein} skewers with peanut sauce|PSG|vg|n|1|-30
Kottu Roti|chopped godhamba roti with {protein}, egg and curry|GE|e|n|3|0
"""),
    ),
    templates=[
        dict(id="stirfry", kind="bowl", course="main", name="{sauce} {protein} {base}", slots=["sauce", "protein", "base"],
             pools=dict(sauce="sauce", protein="protein", base="base"), base=220, portion="1 bowl (400 g)",
             desc=["{protein|} {sauce}, {base}.", "{protein|}, {sauce}, {base}. Lime on the side."]),
        dict(id="curry", kind="curry", course="main", name="Thai {colour} Curry with {protein} {rice}", slots=["colour", "protein", "rice"],
             pools=dict(colour="curry_colour", protein="protein", rice="curry_with"), base=220, portion="1 bowl (350 g)", tags=["dinner"],
             desc=["{colour}, with {protein}{rice|}.", "{colour}, made with {protein}. {rice|}"]),
        dict(id="soup", kind="soup", course="main", name="{protein} {soup}", slots=["protein", "soup"], pools=dict(protein="protein", soup="soup"),
             base=250, portion="1 large bowl (500 g)", tags=["comfort"], desc=["{soup}.", "{soup}. A full meal in a bowl."]),
        dict(id="street", kind="other", course="main", name="{protein} {street}", slots=["protein", "street"], pools=dict(protein="protein", street="street"),
             base=230, portion="1 plate", desc=["{street}.", "{street}. Street style."]),
    ])

F["japanese_korean"] = dict(
    label="Japanese ramen, don, sushi and Korean street and comfort food", depth=1,
    pools=dict(
        broth=pool("""
Shoyu|clear soy broth|SG|vg|n|0|0
Miso|rich miso broth|SG|vg|n|1|10
Spicy Miso|spicy miso broth with chilli oil|SG|vg|n|3|20
Tantanmen|sesame and chilli tantanmen broth|SZG|vg|n|3|30
Shio|light salt broth||vg|n|0|0
Chicken Paitan|rich, cloudy chicken paitan broth||n|n|0|40|x:protein=chicken-chashu/chicken-karaage
"""),
        ramen_protein=pool("""
Chicken Chashu|sliced chicken chashu||n|n|0|90
Pork Chashu|sliced pork chashu||n|n|0|130|m:pork
Tofu|crisp tofu|S|vg|n|0|40
Mushroom|roasted mushrooms||vg|n|0|40
Prawn Tempura|prawn tempura|GHE|n|n|0|150
"""),
        don_style=pool("""
Katsu|panko-crumbed and fried, with tonkatsu sauce|GES|e|n|0|0|w:protein=chicken/pork/tofu/paneer/prawn
Teriyaki|glazed in teriyaki|SG|vg|n|0|0
Karaage|Japanese fried, with kewpie-style mayo|GSE|e|n|1|10|w:protein=chicken/tofu
Bulgogi|in sweet soy-garlic bulgogi marinade|SGZ|vg|n|1|20|w:protein=chicken/pork/tofu/mushroom/paneer
Gochujang|glazed in gochujang chilli paste|SGZ|vg|n|3|20
Spicy Miso|in a spicy miso glaze|SG|vg|n|2|10
"""),
        don_protein=pool("""
Chicken|chicken||n|n|0|100
Pork|pork||n|n|0|140|m:pork
Tofu|tofu|S|vg|n|0|40
Paneer|paneer|D|v|n|0|60
Mushroom|mushrooms||vg|n|0|40
Prawn|prawns|H|n|n|0|180
"""),
        don_base=pool("""
Don|over Japanese rice with pickles and spring onion||vg|n|0|0|kind:bowl|course:rice
Bibimbap|over rice with namul vegetables, a fried egg and gochujang|EZSG|e|n|1|40|kind:bowl|course:rice|w:style=bulgogi/gochujang
Kimchi Fried Rice|tossed with kimchi fried rice (kimchi made with fish sauce and salted shrimp) and a fried egg|ESGFH|n|n|2|30|kind:fried_rice|course:rice|w:style=bulgogi/gochujang
"""),
        sushi_fill=pool("""
Cucumber|cucumber and sesame|Z|vg|n|0|0
Avocado|avocado and cucumber||vg|n|0|60
Tempura Prawn|tempura prawn and kewpie-style mayo|GHE|n|n|0|180
Salmon|raw salmon|F|n|n|0|260|m:rawfish
Spicy Tuna|raw tuna with chilli mayo|FE|n|n|2|260|m:rawfish
Teriyaki Chicken|teriyaki chicken|SG|n|n|0|120
Crispy Tofu|crispy tofu and spring onion|S|vg|n|0|60
Asparagus Tempura|asparagus tempura|G|vg|n|0|80
Mango Cream Cheese|mango and cream cheese|D|v|n|0|70
Smoked Salmon Cream Cheese|smoked salmon and cream cheese|FD|n|n|0|280
Kimchi|kimchi (made with fish sauce and salted shrimp) and pickled radish|SGFH|n|n|2|40
"""),
        sushi_roll=pool("""
Maki|thin maki roll|SG|vg|n|0|0|portion:6_pieces
Uramaki|inside-out uramaki roll|SZG|vg|n|0|40|portion:8_pieces
Hand Roll|cone-shaped temaki hand roll|SG|vg|n|0|-40|portion:1_hand_roll
"""),
        korean=pool("""
Classic Tteokbokki|chewy rice cakes in sweet-hot gochujang with fish cake|SGF|n|n|3|0
Cheese Tteokbokki|rice cakes in gochujang with melted cheese|SGD|v|n|3|30
Rose Tteokbokki|rice cakes in a creamy gochujang rose sauce|SGD|v|n|2|30
Rabokki|rice cakes and ramyeon noodles in gochujang|SG|vg|n|3|30
Veg Kimbap|seaweed rice roll with egg, pickled radish and vegetables|ESG|e|n|0|-20
Tuna Kimbap|seaweed rice roll with tuna mayo|FESG|n|n|0|20
Bulgogi Chicken Kimbap|seaweed rice roll with bulgogi chicken|SGZ|n|n|1|20
Cheese Kimbap|seaweed rice roll with cheese and egg|DESG|e|n|0|0
Veg Japchae|glass noodles with vegetables, sesame and soy sauce|SZG|vg|n|0|0
Chicken Japchae|glass noodles with chicken, vegetables, sesame and soy sauce|SZG|n|n|0|50
Kimchi Jjigae|kimchi and gochujang stew with tofu; the kimchi has fish sauce and salted shrimp|SGFH|n|n|3|20
Sundubu Jjigae|soft tofu stew with egg and chilli|SEG|e|n|3|20
Kimchi Pancake|crisp kimchi jeon; the kimchi has fish sauce and salted shrimp|GSFH|n|n|2|-20
Veg Mandu|Korean dumplings with vegetables and glass noodles|GS|vg|n|0|-20
Chicken Mandu|Korean dumplings with chicken|GS|n|n|0|0
"""),
        kfc_flavour=pool("""
Soy Garlic|glazed in soy garlic|SG|n|n|1|0
Yangnyeom|glazed in sweet-hot yangnyeom sauce|SG|n|n|3|0
Gochujang Honey|glazed in gochujang and honey|SGZ|n|n|2|10
Snow Cheese|dusted with sweet cheese powder|GD|n|n|0|20
Classic Crispy|double-fried, plain and crisp|G|n|n|0|-10
"""),
        kfc_cut=pool("""
Chicken Wings|chicken wings in an egg batter|E|n|n|0|0|portion:6_wings
Boneless Chicken|boneless chicken pieces in an egg batter|E|n|n|0|20|portion:1_box_(300_g)
Chicken Drumsticks|chicken drumsticks in an egg batter|E|n|n|0|40|portion:4_drumsticks
"""),
    ),
    templates=[
        dict(id="ramen", kind="noodles", course="main", name="{broth} {protein} Ramen", slots=["broth", "protein"], pools=dict(broth="broth", protein="ramen_protein"),
             base=280, portion="1 large bowl (550 g)", tags=["comfort"],
             desc=["Wheat ramen noodles in {broth} with {protein}, a soft egg and nori.", "{broth|}, wheat noodles, {protein}, spring onion and a soft egg."], al="EG"),
        dict(id="don", kind="bowl", course="rice", name="{style} {protein} {base}", slots=["style", "protein", "base"],
             pools=dict(style="don_style", protein="don_protein", base="don_base"), base=230, portion="1 bowl (400 g)",
             desc=["{protein|}, {style}, {base}.", "{protein|} {style}, {base}."]),
        dict(id="sushi", kind="sushi", course="main", name="{fill} {roll}", slots=["fill", "roll"], pools=dict(fill="sushi_fill", roll="sushi_roll"),
             base=230, desc=["{roll|}: {fill}. Pickled ginger and wasabi on the side.", "{roll|} with {fill}. Soy on the side."]),
        dict(id="korean", kind="other", course="main", name="{dish}", slots=["dish"], pools=dict(dish="korean"), base=260, portion="1 plate", desc=["{dish}."]),
        dict(id="kfc", kind="fried_chicken", course="starter", name="{flavour} Korean Fried {cut}", slots=["flavour", "cut"], pools=dict(flavour="kfc_flavour", cut="kfc_cut"),
             base=320, tags=["party", "high_protein"], desc=["Korean fried {cut}, double-fried and {flavour}.", "Crisp Korean fried {cut}, {flavour}. Pickled radish on the side."]),
    ])
