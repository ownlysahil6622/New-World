from parts_dsl import pool

NONE = "|||vg|y|0|0"
F = {}

# ------------------------------------------------------------------ South Indian tiffin
F["south_tiffin"] = dict(
    label="South Indian tiffin (dosa, idli, vada, uttapam, baths, tiffin combos)", depth=3,
    pools=dict(
        dosa_batter=pool(f"""
{NONE}
Rava|lacy, crisp rava (semolina) dosa|G|vg|y|0|20
Ragi|earthy ragi and rice dosa||vg|y|0|20|t:light
Neer|soft, lacy rice-and-coconut neer dosa||vg|y|0|10|w:fill=none/podi/egg/chicken-keema/coconut-jaggery
Pesarattu|green moong dal pesarattu||vg|y|0|20|w:fill=none/onion/podi/masala/paneer/upma/egg|t:high_protein
Adai|thick mixed-lentil adai||vg|y|0|30|w:fill=none/onion/podi/masala/egg|t:high_protein
Oats|crisp oats and rice dosa|G|vg|y|0|30|t:light
Foxtail Millet|crisp foxtail millet and urad dosa||vg|y|0|30|t:light
Little Millet|thin little millet and urad dosa||vg|y|0|30|t:light
Jowar|jowar and urad dosa, a little nutty||vg|y|0|25
Wheat|thin wheat-flour godhuma dosa|G|vg|y|0|0
"""),
        dosa_fill=pool("""
|||vg|y|1|0|t:breakfast
Masala|spiced potato and onion palya inside||vg|n|1|20|t:breakfast,comfort
Mysore Masala|red garlic-chilli chutney and potato palya inside||vg|n|3|35|t:breakfast
Onion|chopped onion and green chilli roasted on top||vg|n|2|15|t:breakfast
Podi|fiery lentil-sesame gunpowder spread inside|Z|vg|y|3|20
Cheese|grated cheese melted inside|D|v|y|0|50|t:comfort
Chilli Cheese|cheese and green chilli melted inside|D|v|y|2|60
Paneer|spiced paneer bhurji inside|D|v|n|2|60|t:high_protein
Palak Paneer|spinach and paneer masala inside|D|v|n|1|60|t:high_protein
Mushroom Masala|mushroom and onion masala inside||vg|n|2|50
Schezwan|schezwan sauce, cabbage and capsicum inside|SG|vg|n|3|40
Jini|cabbage, capsicum, schezwan sauce and cheese, Mumbai street style|SGD|v|n|2|70
Pav Bhaji|buttery pav bhaji masala spread inside|DG|v|n|2|60|t:comfort
Corn Cheese|sweet corn and cheese inside|D|v|y|0|60
Tomato Onion|tomato, onion and coriander roasted on top||vg|n|2|20|t:breakfast
Karam|Andhra red chilli-garlic karam spread inside||vg|n|3|25|t:breakfast
Gongura|tangy gongura (sorrel) chutney spread inside||vg|n|3|30
Upma|soft rava upma folded inside, MLA style|G|vg|n|1|30|w:batter=pesarattu|t:breakfast
Paneer Tikka|tandoori paneer tikka pieces inside|D|v|n|2|80|t:high_protein
Egg|a beaten egg cooked onto the dosa with onion and pepper|E|e|n|1|40|t:breakfast,high_protein
Chicken Keema|spiced chicken keema inside||n|n|2|110|t:high_protein
Mutton Keema|slow-cooked mutton keema inside, Madurai kari dosa style||n|n|3|160|t:high_protein
Chicken Chettinad|peppery Chettinad chicken masala inside||n|n|3|120|t:high_protein
Prawn Masala|coastal prawn masala inside|H|n|n|3|170|t:high_protein
Coconut Jaggery|fresh coconut and jaggery folded inside||vg|y|0|30|t:sweet|course:dessert
"""),
        dosa_finish=pool(f"""
{NONE}
Ghee Roast|roasted crisp in ghee|D|v|y|0|30
Benne|finished with a block of white butter|D|v|y|0|25
"""),
        dosa_format=pool(f"""
{NONE}
Paper|a two-foot paper-thin roast||vg|y|0|40|w:batter=none/rava/ragi|x:fill=paneer/palak-paneer/pav-bhaji/jini/chicken-keema/mutton-keema/chicken-chettinad/prawn-masala/coconut-jaggery|portion:1_long_dosa
Set|three soft, spongy set dosas||vg|y|0|0|w:batter=none/ragi/foxtail-millet/little-millet|w:fill=none/masala/onion/podi|portion:3_dosas
Open|served open-faced||vg|y|0|10|w:batter=none/rava/ragi|x:fill=none/coconut-jaggery
Mini|a small dosa for children||vg|y|0|-30|w:batter=none|w:fill=none/masala/cheese/coconut-jaggery|portion:1_small_dosa
"""),
        idli_type=pool(f"""
{NONE}
Rava|soft rava idli with cashew and coriander|GT|vg|n|1|20
Ragi|ragi and rice idli||vg|y|0|20|t:light
Foxtail Millet|foxtail millet idli||vg|y|0|20|t:light
Thatte|one big plate-sized thatte idli||vg|y|0|20
Kanchipuram|Kanchipuram idli with pepper, cumin and ghee|D|v|y|1|30
Mini|fourteen button idlis||vg|y|0|20|portion:14_mini_idlis
Oats|oats and urad idli|G|vg|y|0|20|t:light
Moong Dal|moong dal idli||vg|y|0|20|t:high_protein
"""),
        idli_style=pool(f"""
{NONE}
Ghee Podi|tossed in ghee and gunpowder|DZ|v|y|2|30
Sambar|soaked in hot sambar||vg|n|1|20|t:comfort
Butter Podi|tossed in butter and gunpowder|DZ|v|y|2|30
Chilli|cut and tossed with onion, capsicum and chilli sauce|SG|vg|n|3|40|x:type=thatte/kanchipuram
Fried|cut, fried crisp and dusted with podi|Z|vg|y|2|30|x:type=thatte/mini
Rasam|soaked in pepper rasam||vg|n|2|20|t:light
Tawa|cut and tossed on the tawa with onion and masala||vg|n|2|40|x:type=thatte
"""),
        vada_type=pool("""
Medu|crisp urad dal medu vada||vg|y|1|0
Masala|chana dal masala vada with onion and dill||vg|n|2|0
Keerai|urad vada with spinach||vg|n|1|10
Maddur|crisp, flat Maddur vada with onion and rava|G|vg|n|1|10
Ambode|chana dal ambode with curry leaf||vg|n|1|0
"""),
        vada_dunk=pool(f"""
{NONE}
Sambar|soaked in hot sambar||vg|n|1|20|w:type=medu/keerai
Rasam|soaked in pepper rasam||vg|n|2|20|w:type=medu
Mosaru|soaked in seasoned curd, with mustard seeds|DM|v|n|1|30|w:type=medu|t:light
"""),
        uttapam_top=pool("""
Onion|onion and green chilli||vg|n|2|0
Tomato|tomato and coriander||vg|y|1|0
Mixed Veg|carrot, capsicum, onion and tomato||vg|n|1|20
Podi|gunpowder and ghee|DZ|v|y|3|10
Cheese|grated cheese|D|v|y|0|40
Paneer|crumbled paneer and capsicum|D|v|y|1|50|t:high_protein
Corn|sweet corn and capsicum||vg|y|0|20
Coconut|grated coconut and coriander||vg|y|0|10
Chilli Onion|onion and plenty of green chilli||vg|n|3|10
Carrot Coriander|grated carrot and coriander||vg|n|0|10
Egg|an egg cooked on top|E|e|n|1|30|t:high_protein
"""),
        uttapam_batter=pool(f"""
{NONE}
Ragi|ragi||vg|y|0|20|t:light
Oats|oats|G|vg|y|0|20
Foxtail Millet|foxtail millet||vg|y|0|20|t:light
Rava|rava|G|vg|y|0|10
"""),
        bath_grain=pool(f"""
{NONE}
Millet|made with mixed millets||vg|y|0|20|t:light
Foxtail Millet|made with foxtail millet||vg|y|0|20|t:light
Little Millet|made with little millet||vg|y|0|20
Brown Rice|made with brown rice||vg|y|0|20|w:bath=bisi-bele-bath/puliyogare/chitranna/vangi-bath/tomato-bath/methi-bath/khara-pongal
"""),
        bath=pool("""
Bisi Bele Bath|hot rice, toor dal and vegetables cooked with bisi bele masala and ghee, with boondi|DG|v|n|2|0|t:comfort
Puliyogare|tamarind rice with peanuts, sesame and curry leaves|PZ|vg|n|2|-10
Chitranna|lemon rice with peanuts and curry leaves|P|vg|y|1|-20|t:light
Vangi Bath|brinjal rice with vangi bath masala||vg|n|2|0
Tomato Bath|tomato rice with green peas||vg|n|2|-10
Curd Rice|curd rice with mustard seeds and pomegranate|DM|v|y|0|-20|t:light
Coconut Rice|coconut rice with urad dal and curry leaves||vg|y|1|-10
Methi Bath|fenugreek rice with vegetables||vg|n|2|0
Pudina Rice|mint rice with peas||vg|n|1|-10
Khara Pongal|rice and moong dal pongal with pepper, cumin and ghee|D|v|y|1|0|t:comfort
Khara Bath|rava khara bath with vegetables and ghee|GD|v|n|1|-20|w:grain=none
Ghee Rice|ghee rice with cashew|DT|v|y|0|0|w:grain=none
"""),
        bread_side=pool("""
Puri Sagu|two puris with Bengaluru vegetable sagu|G|vg|n|1|0|t:breakfast
Chapati Kurma|two chapatis with vegetable kurma|G|vg|n|1|0
Parotta Kurma|two Malabar parottas with vegetable kurma|G|vg|n|1|20
Akki Rotti|rice rotti with onion and dill, chutney on the side||vg|n|1|0
Ragi Rotti|ragi rotti with onion and green chilli||vg|n|1|0|t:light
Jolada Rotti Ennegai|two jowar rottis with stuffed brinjal ennegai|Z|vg|n|2|30
Puri Chana Masala|two puris with chana masala|G|vg|n|2|10
Chow Chow Bath|khara bath and kesari bath together on one plate|GD|v|n|1|0|t:breakfast
"""),
        combo_main=pool("""
2 Idli|two soft idlis||vg|y|0|0
Masala Dosa|a masala dosa||vg|n|1|40
Plain Dosa|a plain dosa||vg|y|0|20
Rava Dosa|a rava dosa|G|vg|y|0|50
Set Dosa|a set dosa||vg|y|0|30
Khara Pongal|a bowl of pongal|D|v|y|1|20
Khara Bath|a plate of khara bath|GD|v|n|1|10
Bisi Bele Bath|a bowl of bisi bele bath|DG|v|n|2|30
Mini Puri Sagu|two puris with sagu|G|vg|n|1|30
"""),
        combo_side=pool("""
1 Vada|one medu vada||vg|y|0|0|x:main=khara-bath
Kesari Bath|a small kesari bath|GDT|v|y|0|10|t:sweet
Filter Coffee|a filter coffee|D|v|y|0|10
Mini Curd Rice|a small curd rice with mustard seeds|DM|v|y|0|20
Badam Milk|a warm badam milk|DT|v|y|0|30
"""),
        sweet_flavour=pool(f"""
{NONE}
Pineapple|with pineapple||vg|y|0|10
Mango|with mango pulp||vg|y|0|20
Banana|with ripe banana||vg|y|0|10
Saffron|with saffron||vg|y|0|20
"""),
        sweet_base=pool("""
Kesari Bath|rava kesari with ghee, cashew and raisins|GDT|v|y|0|0
Semiya Payasa|vermicelli payasa with milk, cardamom and cashew|GDT|v|y|0|10|w:flavour=none/saffron
Rice Kheer|slow rice kheer with cardamom|D|v|y|0|10|w:flavour=none/saffron
Sheera|sooji sheera with ghee and milk|GD|v|y|0|0
"""),
    ),
    templates=[
        dict(id="dosa", kind="dosa", course="main", name="{finish} {format} {batter} {fill} Dosa", slots=["batter", "fill", "finish", "format"],
             pools=dict(batter="dosa_batter", fill="dosa_fill", finish="dosa_finish", format="dosa_format"),
             base=80, portion="1 dosa", jainVariant=True,
             desc=["{batter|Crisp rice and urad dal dosa}, {finish|}, {fill|plain and crisp}. Coconut chutney and sambar.",
                   "{format|One dosa off the tawa}: {batter|rice and urad batter}, {fill|plain and crisp}. With chutney and sambar.",
                   "{batter|Classic rice-urad dosa}, {finish|}, {fill|with nothing inside but crunch}. Chutney and sambar on the side."]),
        dict(id="idli", kind="idli", course="main", name="{style} {type} Idli", slots=["type", "style"],
             pools=dict(type="idli_type", style="idli_style"), base=60, portion="2 idlis", jainVariant=True, tags=["breakfast"],
             desc=["{type|Soft steamed rice-urad idlis}, {style|plain}. Coconut chutney and sambar.",
                   "{type|Two soft idlis} {style|}. With chutney and sambar."]),
        dict(id="vada", kind="vada", course="starter", name="{dunk} {type} Vada", slots=["type", "dunk"],
             pools=dict(type="vada_type", dunk="vada_dunk"), base=50, portion="2 vadas", tags=["breakfast"],
             desc=["Two {type}, fried to order{dunk|}. With coconut chutney.", "{type} x2, crisp outside, soft in the middle{dunk|}."]),
        dict(id="uttapam", kind="uttapam", course="main", name="{batter} {top} Uttapam", slots=["batter", "top"],
             pools=dict(batter="uttapam_batter", top="uttapam_top"), base=100, portion="1 uttapam", jainVariant=True, tags=["breakfast"],
             desc=["Thick, soft {batter|rice} uttapam topped with {top}. Chutney and sambar.",
                   "A thick {batter|rice-urad} pancake with {top} pressed in. Chutney and sambar on the side."]),
        dict(id="bath", kind="rice", course="rice", name="{grain} {bath}", slots=["grain", "bath"],
             pools=dict(grain="bath_grain", bath="bath"), base=110, portion="1 bowl (350 g)", jainVariant=True,
             desc=["{bath}, {grain|made the Bengaluru way}.", "A bowl of {bath}. {grain|}"]),
        dict(id="bread_side", kind="other", course="main", name="{dish}", slots=["dish"], pools=dict(dish="bread_side"), base=100,
             portion="1 plate", desc=["{dish}."]),
        dict(id="tiffin_combo", kind="other", course="combo", name="{main} + {side}", slots=["main", "side"],
             pools=dict(main="combo_main", side="combo_side"), base=90, portion="1 plate", tags=["breakfast"], jainVariant=True,
             desc=["Tiffin for one: {main} with {side}. Chutney and sambar.", "{main} and {side}, packed together. Chutney and sambar."]),
        dict(id="tiffin_sweet", kind="dessert_other", course="dessert", name="{flavour} {base}", slots=["flavour", "base"],
             pools=dict(flavour="sweet_flavour", base="sweet_base"), base=70, portion="1 bowl (150 g)", tags=["sweet"], jainVariant=True,
             desc=["{base}, {flavour|the classic way}.", "Warm {base}{flavour|}."]),
    ])

# ------------------------------------------------------------------ South Indian meat and meals
F["south_meals"] = dict(
    label="Chettinad, Andhra, Kerala, Tamil and military-hotel curries, fries and meals", depth=2,
    pools=dict(
        style=pool("""
Chettinad|freshly roasted Chettinad spice, black pepper and fennel||vg|n|3|20|w:prep=curry/varuval/pepper-fry/kuzhambu/masala/roast
Andhra|Andhra chilli and garlic||vg|n|4|20|w:prep=curry/fry/pulusu/vepudu/roast/masala
Gongura|tangy gongura (sorrel) leaves||vg|n|3|30|w:prep=curry/masala
Kerala|coconut, curry leaf and black pepper||vg|n|2|20|w:prep=curry/roast/fry/stew/ularthiyathu/varattiyathu
Nadan|Kerala home-style, with coconut slivers||vg|n|3|20|w:prep=curry/fry/roast/varattiyathu
Madurai|Madurai mess-style masala||vg|n|3|20|w:prep=chukka/kuzhambu/fry/masala
Military Hotel|Bengaluru military-hotel green masala||vg|n|3|20|w:prep=saaru/fry/chops/sukka
Guntur|Guntur red chilli, very hot||vg|n|4|20|w:prep=fry/vepudu/curry
Kongu|Kongu coconut and pepper masala||vg|n|3|20|w:prep=curry/fry/varuval
Nellore|Nellore tamarind and chilli||vg|n|3|20|w:prep=pulusu/curry/fry
Pepper|crushed black pepper and curry leaves||vg|n|2|10|w:prep=fry/roast/masala
Kuttanad|Kuttanad coconut and kudampuli||vg|n|2|20|w:prep=curry/roast
"""),
        protein=pool("""
Chicken|bone-in chicken||n|n|0|150|t:high_protein
Boneless Chicken|boneless chicken||n|n|0|170|t:high_protein|x:prep=chops/stew
Mutton|tender mutton on the bone||n|n|0|250|t:high_protein
Egg|two boiled eggs|E|e|n|0|60|x:prep=chops/chukka/vepudu|t:high_protein
Prawn|prawns|H|n|n|0|260|x:prep=chops/saaru|t:high_protein
Fish|seer fish pieces|F|n|n|0|240|x:prep=chops/chukka/saaru|t:high_protein
Paneer|paneer|D|v|n|0|110|x:prep=chops/kuzhambu/pulusu/saaru/stew/chukka|t:high_protein
Mushroom|button mushrooms||vg|n|0|80|x:prep=chops/kuzhambu/pulusu/saaru/stew
Brinjal|baby brinjals||vg|n|0|40|w:prep=curry/kuzhambu/pulusu/fry/masala
Raw Banana|raw banana||vg|n|0|40|w:prep=fry/varuval/roast/curry
Chickpea|kabuli chana||vg|n|0|50|w:prep=curry/masala/roast|t:high_protein
Mixed Veg|seasonal vegetables||vg|n|0|50|w:prep=stew/kurma/curry
Beef|beef||n|n|0|240|m:beef|w:prep=fry/roast/ularthiyathu/varattiyathu|w:style=kerala/nadan/kuttanad
"""),
        prep=pool("""
Curry|in a {style} gravy||vg|n|0|0|t:dinner
Fry|dry-fried with {style}||vg|n|1|10
Roast|slow-roasted dry with {style} and onion||vg|n|1|20
Varuval|dry varuval with {style}||vg|n|1|20
Pepper Fry|tossed dry with {style}||vg|n|1|20
Kuzhambu|in a tamarind kuzhambu with {style}||vg|n|0|0|t:dinner
Masala|in a thick masala with {style}||vg|n|0|10
Pulusu|in a sour tamarind pulusu with {style}||vg|n|0|0|t:dinner
Vepudu|stir-fried dry with {style}||vg|n|1|20
Stew|in a mild coconut milk stew, black pepper and curry leaf||vg|n|-2|0|t:comfort
Ularthiyathu|slow-roasted with coconut slivers and {style}||vg|n|1|30
Varattiyathu|cooked down dry with {style}||vg|n|1|30
Chukka|cooked down dry with {style}||vg|n|1|30
Saaru|in a thin, peppery {style} saaru||vg|n|0|0|t:comfort
Chops|on the bone, cooked dry with {style}||vg|n|1|30|w:protein=mutton
Sukka|cooked dry with {style} and coconut||vg|n|1|20
Kurma|in a mild cashew and coconut kurma|T|vg|n|-1|10
"""),
        meal_style=pool("""
Andhra|rice, pappu, a fry, sambar, rasam, pickle, curd and gunpowder with ghee|DZ|v|n|3|0
Chettinad|rice, kootu, poriyal, kuzhambu, rasam, curd and appalam|D|v|n|3|0
Kerala|matta rice, sambar, avial, thoran, pulissery, pickle and papadam|D|v|n|1|0
Tamil|rice, sambar, rasam, kootu, poriyal, curd and appalam|D|v|n|2|0
Military Hotel|rice, ragi mudde, saaru, palya and curd|D|v|n|3|0
"""),
        meal_protein=pool(f"""
Veg|||vg|n|0|0
Egg|with an egg curry|E|e|n|0|40
Chicken|with a chicken curry||n|n|0|100
Mutton|with a mutton curry||n|n|0|170
Fish|with a fish curry|F|n|n|0|150
"""),
        bread=pool("""
Malabar Parotta|two flaky Malabar parottas|G|vg|n|0|40
Appam|two lacy appams||vg|n|0|30
Idiyappam|four idiyappams (string hoppers)||vg|n|0|30
Bun Parotta|two soft Madurai bun parottas|GD|v|n|0|40
Chapati|two chapatis|G|vg|n|0|20
Neer Dosa|three neer dosas||vg|n|0|30
Kerala Parotta|two layered Kerala parottas|G|vg|n|0|40
"""),
        bread_curry=pool("""
Chicken Salna|a thin, spicy chicken salna||n|n|3|140
Mutton Salna|a thin, spicy mutton salna||n|n|3|220
Veg Salna|a thin, spicy vegetable salna||vg|n|3|60
Chicken Stew|a mild chicken and coconut milk stew||n|n|1|160
Veg Stew|a mild vegetable and coconut milk stew||vg|n|1|70
Egg Roast|a Kerala egg roast with onion|E|e|n|2|80
Chicken Curry|a home-style chicken curry||n|n|2|150
Mutton Curry|a home-style mutton curry||n|n|2|230
Kadala Curry|black chana curry with coconut||vg|n|2|60
Veg Kurma|a mild vegetable kurma with cashew|T|vg|n|1|60
Beef Fry|Kerala beef fry with coconut slivers||n|n|3|200|m:beef
"""),
        kothu_protein=pool("""
Veg|vegetables||vg|n|0|0
Egg|egg|E|e|n|0|30
Chicken|chicken||n|n|0|80
Mutton|mutton||n|n|0|140
Paneer|paneer|D|v|n|0|60
"""),
        kothu_style=pool("""
Kothu Parotta|chopped parotta tossed on the tawa with {protein} and salna|G|vg|n|3|0
Chilli Parotta|crisp parotta pieces tossed with {protein}, onion and chilli sauce|GS|vg|n|3|10
Kothu Chapati|chopped chapati tossed on the tawa with {protein} and salna|G|vg|n|2|-10
"""),
    ),
    templates=[
        dict(id="curry", kind="curry", course="main", name="{style} {protein} {prep}", slots=["style", "protein", "prep"],
             pools=dict(style="style", protein="protein", prep="prep"), base=110, portion="1 bowl (300 g)",
             desc=["{protein|} {prep}.", "{protein|} {prep}. Order rice with it.",
                   "{protein|} {prep}, cooked the way it is done at home."]),
        dict(id="meals", kind="thali", course="combo", name="{style} {protein} Meals", slots=["style", "protein"],
             pools=dict(style="meal_style", protein="meal_protein"), base=170, portion="1 full meal", tags=["comfort", "dinner"],
             desc=["Full meal on a banana leaf: {style}, {protein|}.", "{style}, {protein|}. Enough for one hungry person."]),
        dict(id="bread_curry", kind="other", course="main", name="{bread} with {curry}", slots=["bread", "curry"],
             pools=dict(bread="bread", curry="bread_curry"), base=60, portion="1 plate", tags=["dinner"],
             desc=["{bread} with {curry}.", "{bread}, served with {curry} for dipping."]),
        dict(id="kothu", kind="other", course="main", name="{protein} {style}", slots=["protein", "style"],
             pools=dict(protein="kothu_protein", style="kothu_style"), base=140, portion="1 plate (400 g)", tags=["comfort"],
             desc=["{style}.", "{style}. Onion salad on the side."]),
    ])

# ------------------------------------------------------------------ Coastal and seafood
F["coastal"] = dict(
    label="Mangalorean, Goan, Konkan, Malvani, Kerala and Sri Lankan coastal", depth=2,
    pools=dict(
        style=pool("""
Mangalorean|Mangalorean byadgi chilli and tamarind||vg|n|3|0|w:prep=ghee-roast/gassi/sukka/pulimunchi/rava-fry/tawa-fry
Goan|Goan coconut, vinegar and kokum||vg|n|2|0|w:prep=recheado/xacuti/ambotik/balchao/curry/rava-fry/cafreal/vindaloo
Malvani|Malvani masala and coconut||vg|n|3|0|w:prep=curry/rava-fry/sukka/masala-fry
Konkani|Konkani coconut and teppal||vg|n|2|0|w:prep=curry/rava-fry/tawa-fry
Kerala|Kerala coconut and curry leaf||vg|n|2|0|w:prep=pollichathu/moilee/fry/curry/roast/mappas
Karwari|Karwari kokum and coconut||vg|n|2|0|w:prep=curry/rava-fry/masala-fry
Sri Lankan|Sri Lankan roasted curry powder||vg|n|3|0|w:prep=devilled/curry/black-curry
"""),
        catch=pool("""
Kingfish|kingfish (seer)|F|n|n|0|300|t:high_protein
Pomfret|whole pomfret|F|n|n|0|340|x:prep=gassi/sukka/balchao/xacuti/vindaloo/black-curry/devilled|t:high_protein
Bangda|bangda (Indian mackerel)|F|n|n|0|180|x:prep=moilee/balchao/vindaloo/devilled/xacuti|t:high_protein
Prawns|prawns|H|n|n|0|300|x:prep=pollichathu|t:high_protein
Crab|whole crab, cleaned|H|n|n|0|380|w:prep=ghee-roast/sukka/curry/masala-fry/xacuti/roast/devilled/gassi|t:high_protein
Squid|squid rings|H|n|n|0|300|w:prep=rava-fry/roast/sukka/fry/ambotik/devilled/tawa-fry|t:high_protein
Sardine|sardines, a small oily fish|F|n|n|0|160|w:prep=rava-fry/tawa-fry/fry/curry/pulimunchi/masala-fry|t:high_protein
Lady Fish|lady fish|F|n|n|0|200|w:prep=rava-fry/tawa-fry/fry/masala-fry|t:high_protein
Mussels|mussels|H|n|n|0|300|w:prep=sukka/masala-fry/roast/curry/xacuti|t:high_protein
Clams|clams|H|n|n|0|260|w:prep=sukka/xacuti/roast/curry/masala-fry|t:high_protein
Chicken|chicken||n|n|0|180|x:prep=rava-fry/tawa-fry/pollichathu/moilee/balchao/recheado/pulimunchi|t:high_protein
Mutton|mutton||n|n|0|260|w:prep=sukka/xacuti/curry/roast/black-curry/vindaloo|t:high_protein
Pork|pork||n|n|0|260|m:pork|w:prep=vindaloo/sorpotel-style/roast/black-curry/devilled|t:high_protein
Paneer|paneer|D|v|n|0|140|w:prep=ghee-roast/sukka/xacuti/curry/devilled
Mushroom|mushrooms||vg|n|0|100|w:prep=ghee-roast/sukka/xacuti/cafreal/devilled
Cauliflower|cauliflower florets||vg|n|0|80|w:prep=ghee-roast/sukka
Raw Jackfruit|raw jackfruit||vg|n|0|90|w:prep=sukka/curry/xacuti
"""),
        prep=pool("""
Ghee Roast|roasted in ghee with {style}|D|v|n|1|40
Gassi|in a coconut gassi with {style}||vg|n|0|0|t:dinner
Sukka|cooked dry with grated coconut and {style}||vg|n|1|20
Pulimunchi|in a sour, hot pulimunchi with {style}||vg|n|1|10
Rava Fry|coated in rava and shallow-fried, {style}|G|vg|n|1|20
Tawa Fry|marinated in {style} and fried on the tawa||vg|n|1|10
Masala Fry|coated in {style} and fried||vg|n|1|10
Curry|in a {style} curry||vg|n|0|0|t:dinner
Recheado|stuffed with red recheado masala, {style}||vg|n|1|20
Xacuti|in xacuti made with roasted coconut and {style}||vg|n|0|20|t:dinner
Ambotik|in a hot-and-sour ambotik with {style}||vg|n|1|0
Balchao|in a pickle-style balchao with {style}||vg|n|1|20
Cafreal|in green cafreal masala||vg|n|0|10
Vindaloo|in a vinegar and garlic vindaloo||vg|n|1|20
Pollichathu|wrapped in banana leaf with {style} and roasted||vg|n|0|40
Moilee|in a mild coconut milk moilee with turmeric||vg|n|-2|10|t:comfort
Fry|marinated in {style} and fried||vg|n|1|10
Roast|roasted dry with {style} and shallots||vg|n|1|20
Mappas|in a coconut milk mappas with {style}||vg|n|0|10
Devilled|tossed devilled-style with onion, capsicum and {style}||vg|n|1|20
Black Curry|in a dark, roasted black curry with {style}||vg|n|1|20
Sorpotel-Style|cooked down sorpotel-style with vinegar and spice||vg|n|1|20
"""),
        thali_catch=pool("""
Fish Curry|a fish curry|F|n|n|2|150
Fish Fry|a rava fish fry|FG|n|n|1|170
Prawn Curry|a prawn curry|H|n|n|2|190
Prawn Fry|a prawn rava fry|HG|n|n|1|200
Veg|a vegetable curry and a sukka||vg|n|1|0
"""),
        thali_style=pool("""
Mangalorean|red boiled rice, sambar, a sukka, pickle and buttermilk|D|v|n|2|0
Goan|rice, xitt kodi, a vegetable foogath and sol kadhi|D|v|n|2|0
Malvani|rice, Malvani curry, a solkadhi and a bhakri||vg|n|3|0
Kerala|matta rice, curry, thoran, pickle and moru|D|v|n|2|0
"""),
    ),
    templates=[
        dict(id="coastal_dish", kind="other", course="main", name="{style} {catch} {prep}", slots=["style", "catch", "prep"],
             pools=dict(style="style", catch="catch", prep="prep"), base=90, portion="1 plate",
             desc=["{catch|} {prep}.", "{catch|}, {prep}. Fresh catch: may sell out by evening.",
                   "{catch|} {prep}. Good with neer dosa or rice."]),
        dict(id="coastal_thali", kind="thali", course="combo", name="{style} {catch} Thali", slots=["style", "catch"],
             pools=dict(style="thali_style", catch="thali_catch"), base=200, portion="1 full meal", tags=["dinner", "comfort"],
             desc=["Coastal lunch: {style}, with {catch}.", "{catch|} with {style}."]),
    ])

# ------------------------------------------------------------------ North Indian
F["north_indian"] = dict(
    label="North Indian and Punjabi curries, dals, tandoor breads, rice and thalis", depth=3,
    pools=dict(
        base=pool("""
Paneer|paneer|D|v|n|0|90|t:high_protein
Chicken|chicken||n|n|0|130|t:high_protein
Mutton|mutton||n|n|0|220|t:high_protein
Mushroom|mushrooms||vg|n|0|60
Aloo Gobi|potato and cauliflower||vg|n|0|20|w:gravy=dhaba/masala/kadhai/achari/jalfrezi/do-pyaza
Mix Veg|mixed vegetables||vg|n|0|30|w:gravy=kadhai/jalfrezi/handi/kolhapuri/korma/makhani/dhaba/achari
Malai Kofta|paneer-potato koftas||v|n|0|90|w:gravy=makhani/korma/palak/lababdar
Soya Chaap|soya chaap|GS|vg|n|0|60|w:gravy=makhani/masala/kadhai/tikka-masala/achari/lababdar
Egg|boiled eggs|E|e|n|0|30|w:gravy=masala/dhaba/do-pyaza/kadhai/bhuna/makhani/curry
Kadai Bhindi|okra||vg|n|0|30|w:gravy=masala/do-pyaza/achari/kadhai
Chicken Keema|minced chicken||n|n|0|140|w:gravy=masala/kadhai/bhuna/dhaba|t:high_protein
Mutton Keema|minced mutton||n|n|0|220|w:gravy=masala/bhuna/dhaba/kadhai|t:high_protein
Prawn|prawns|H|n|n|0|240|w:gravy=masala/kadhai/makhani/jalfrezi/do-pyaza|t:high_protein
Fish|fish pieces|F|n|n|0|200|w:gravy=masala/kadhai/makhani/achari/curry|t:high_protein
Chana|chickpeas||vg|n|0|20|w:gravy=masala/palak/kadhai/dhaba|t:high_protein
Corn Capsicum|sweet corn and capsicum||vg|n|0|30|w:gravy=makhani/masala/kadhai/palak/methi-malai
"""),
        gravy=pool("""
{base} Butter Masala|in a buttery tomato and cashew gravy|DT|v|n|1|30|x:base=fish/egg/chana|t:comfort
{base} Makhani|in a slow makhani gravy with butter and cream|DT|v|n|1|30|t:comfort
{base} Tikka Masala|charred in the tandoor, then in a tikka masala gravy|D|v|n|2|40|w:base=paneer/chicken/mushroom/soya-chaap/fish
Kadhai {base}|tossed with capsicum and onion in kadhai masala||vg|n|2|20
{base} Lababdar|in a rich, creamy onion-tomato lababdar gravy|D|v|n|1|30|w:base=paneer/chicken/mushroom/malai-kofta/soya-chaap
{base} Do Pyaza|with double onions in a thick masala||vg|n|2|10
{base} Handi|slow-cooked in a clay handi||vg|n|2|30|w:base=paneer/chicken/mutton/mix-veg/mushroom
{base} Bhuna|bhuna-style, cooked down dry and dark||vg|n|2|20|w:base=chicken/mutton/egg/chicken-keema/mutton-keema
{base} Rogan Josh|in a Kashmiri red rogan josh||vg|n|2|30|w:base=mutton/chicken
{base} Korma|in a mild white korma with cashew and cream|DT|v|n|0|30|w:base=chicken/mutton/paneer/mix-veg/malai-kofta
Palak {base}|in a smooth spinach gravy|D|v|n|1|10|w:base=paneer/chicken/mutton/chana/corn-capsicum/malai-kofta/mushroom
Methi Malai {base}|in a creamy fenugreek gravy|D|v|n|0|30|w:base=paneer/chicken/mushroom/corn-capsicum
{base} Jalfrezi|stir-fried with peppers and tomato||vg|n|2|20
{base} Rara|in a rich keema gravy, rara-style||n|n|3|80|w:base=chicken/mutton
{base} Kolhapuri|in a fiery Kolhapuri masala with coconut||vg|n|4|20|w:base=chicken/mutton/paneer/mix-veg/mushroom
Achari {base}|in a tangy pickle-spice gravy with mustard oil|M|vg|n|2|20
Dhaba {base}|highway-dhaba style, rustic and spicy||vg|n|3|10
{base} Masala|in a home-style onion-tomato masala||vg|n|2|0
{base} Curry|in a home-style curry||vg|n|2|0|w:base=egg/fish/chicken/mutton
"""),
        size=pool(f"""
{NONE}
(Half)|||vg|y|0|-60|portion:1_bowl_(200_g)
(Family)|||vg|y|0|0|mult:2.6|serves:3|portion:1_large_bowl_(800_g)|t:party
"""),
        dal=pool("""
Dal Tadka|yellow toor and moong dal with a jeera-garlic tadka||vg|n|1|0|t:comfort
Dal Fry|toor dal with onion, tomato and jeera||vg|n|1|0|t:comfort
Dal Makhani|whole black urad and rajma simmered overnight, finished with butter and cream|D|v|n|1|40|t:comfort,dinner
Dhaba Dal|mixed dal, rustic and smoky||vg|n|2|10
Panchmel Dal|five lentils with ghee tadka|D|v|y|1|20
Dal Palak|moong dal cooked with spinach||vg|n|1|10|t:light
Lasooni Dal Tadka|yellow dal with a burnt-garlic tadka||vg|n|2|10
Rajma Masala|red kidney beans in a slow onion-tomato masala||vg|n|2|10|t:comfort,high_protein
Pindi Chole|dark, dry-spiced Pindi chickpeas||vg|n|2|10|t:high_protein
Amritsari Chole|Amritsari chole with tea-darkened chickpeas||vg|n|2|10|t:high_protein
Kadhi Pakora|tangy besan-curd kadhi with onion pakoras|D|v|n|1|10|t:comfort
Jain Dal Tadka|yellow dal with a jeera and hing tadka. No onion or garlic||vg|y|1|0
Moong Dal Tadka|yellow moong dal with a jeera tadka||vg|n|1|0|t:light
"""),
        dal_size=pool(f"""
{NONE}
(Half)|||vg|y|0|-50|portion:1_bowl_(200_g)
"""),
        bread_fill=pool(f"""
{NONE}
Butter|brushed with butter|D|v|y|0|10
Garlic|topped with chopped garlic and coriander||vg|n|1|10
Butter Garlic|with garlic and butter|D|v|n|1|20
Chilli Garlic|with green chilli and garlic||vg|n|2|20
Cheese|stuffed with cheese|D|v|y|0|50|w:bread=naan/kulcha
Cheese Garlic|stuffed with cheese, topped with garlic|D|v|n|1|60|w:bread=naan/kulcha
Aloo|stuffed with spiced potato||vg|n|1|40|w:bread=kulcha/paratha
Paneer|stuffed with spiced paneer|D|v|n|1|60|w:bread=kulcha/paratha/naan
Onion|stuffed with onion and coriander||vg|n|1|30|w:bread=kulcha
Pudina|with dried mint||vg|y|0|10|w:bread=lachha-paratha
Ajwain|with carom seeds||vg|y|0|10|w:bread=lachha-paratha/paratha
Keema|stuffed with spiced mutton keema||n|n|2|120|w:bread=naan/kulcha
"""),
        bread=pool("""
Naan|tandoor naan|GD|v|y|0|40
Kulcha|soft tandoor kulcha|GD|v|y|0|50
Tandoori Roti|whole-wheat tandoori roti|G|vg|y|0|10|w:fill=none/butter/garlic/butter-garlic
Lachha Paratha|flaky layered lachha paratha|GD|v|y|0|30
Paratha|tawa paratha|G|vg|y|0|30
Missi Roti|besan and wheat missi roti with ajwain|G|vg|n|0|20|w:fill=none/butter
Rumali Roti|thin rumali roti|G|vg|y|0|20|w:fill=none
"""),
        rice=pool("""
Jeera Rice|basmati with cumin and ghee|D|v|y|0|0
Steamed Basmati|plain steamed basmati||vg|y|0|-30|t:light
Veg Pulao|basmati with vegetables and whole spices||vg|n|0|20
Peas Pulao|basmati with green peas||vg|y|0|10
Kashmiri Pulao|basmati with dry fruits and saffron|TD|v|y|0|50|t:sweet
Ghee Rice|basmati with ghee and fried onion|D|v|n|0|10
Lemon Coriander Rice|basmati with lemon and coriander||vg|y|0|0
"""),
        combo_curry=pool("""
Rajma|rajma masala||vg|n|2|0|t:comfort
Chole|Amritsari chole||vg|n|2|0
Kadhi|kadhi pakora|D|v|n|1|0
Dal Makhani|dal makhani|D|v|n|1|20
Dal Tadka|dal tadka||vg|n|1|-10
Paneer Butter Masala|paneer butter masala|DT|v|n|1|50|t:high_protein
Butter Chicken|butter chicken|DT|n|n|1|80|t:high_protein
Kadhai Paneer|kadhai paneer|D|v|n|2|50
Chicken Curry|home-style chicken curry||n|n|2|70
Egg Curry|egg curry|E|e|n|2|30
Mutton Curry|home-style mutton curry||n|n|2|140
Palak Paneer|palak paneer|D|v|n|1|50
Aloo Matar|potato and peas curry||vg|n|1|-10
"""),
        combo_carb=pool("""
Chawal|over steamed rice||vg|y|0|0|kind:rice|course:rice
with Jeera Rice|with jeera rice|D|v|y|0|20|course:rice
with 2 Butter Naan|with two butter naans|GD|v|y|0|40
with 3 Tandoori Roti|with three tandoori rotis|G|vg|y|0|20
with 2 Lachha Paratha|with two lachha parathas|GD|v|y|0|40
Rice Bowl|over jeera rice with onion salad|D|v|n|0|20|kind:bowl|course:rice
"""),
        thali_level=pool("""
Mini|dal, one sabzi, rice, two rotis and salad|G|vg|n|1|0|portion:1_mini_thali
Regular|dal, two sabzis, rice, three rotis, raita, salad and a sweet|GD|v|n|1|80|t:comfort
Punjabi|dal makhani, chole, a sabzi, jeera rice, two butter naans, raita and gulab jamun|GD|v|n|1|140|t:dinner
"""),
        thali_main=pool(f"""
Veg|||vg|n|0|0
Paneer|with a paneer curry|D|v|n|0|50
Chicken|with a chicken curry||n|n|0|90
Mutton|with a mutton curry||n|n|0|160
Egg|with an egg curry|E|e|n|0|30
"""),
    ),
    templates=[
        dict(id="curry", kind="curry", course="main", name="{gravy} {size}", slots=["base", "gravy", "size"],
             pools=dict(base="base", gravy="gravy", size="size"), base=150, portion="1 bowl (350 g)", tags=["dinner"],
             desc=["{base|} {gravy}.", "{base|}, {gravy}. Good with steamed rice.", "{base|} {gravy}, made fresh for each order."]),
        dict(id="dal", kind="dal", course="main", name="{dal} {size}", slots=["dal", "size"], pools=dict(dal="dal", size="dal_size"),
             base=170, portion="1 bowl (350 g)", jainVariant=False,
             desc=["{dal}.", "{dal}. Good with jeera rice."]),
        dict(id="bread", kind="bread", course="bread", name="{fill} {bread}", slots=["fill", "bread"], pools=dict(fill="bread_fill", bread="bread"),
             base=30, portion="1 piece", jainVariant=True, desc=["{bread|}, {fill|plain}.", "One {bread}{fill|}."]),
        dict(id="rice", kind="rice", course="rice", name="{rice}", slots=["rice"], pools=dict(rice="rice"), base=160, portion="1 bowl (350 g)",
             jainVariant=True, desc=["{rice}."]),
        dict(id="combo", kind="other", course="combo", name="{curry} {carb}", slots=["curry", "carb"], pools=dict(curry="combo_curry", carb="combo_carb"),
             base=150, portion="1 box (450 g)", desc=["{curry|} {carb}. A full meal in one box.", "{curry|}, {carb}. With onion and lemon."]),
        dict(id="thali", kind="thali", course="combo", name="{level} {main} Thali", slots=["level", "main"], pools=dict(level="thali_level", main="thali_main"),
             base=190, portion="1 thali", tags=["comfort"], desc=["{level}, {main|}.", "Thali: {level}, {main|}."]),
    ])

# ------------------------------------------------------------------ Kebabs and tandoor
F["kebabs"] = dict(
    label="Kebabs, tikkas and tandoor grills (Mughlai, Awadhi, Kashmiri)", depth=2,
    pools=dict(
        marinade=pool(f"""
{NONE}
Malai|in a mild cream, cheese and cardamom marinade|D|v|n|0|30
Achari|in a tangy pickle-spice marinade with mustard oil|M|vg|n|2|10
Hariyali|in a green mint and coriander marinade|D|v|n|1|10
Tandoori|in a red tandoori marinade with curd|D|v|n|2|0
Afghani|in a creamy cashew and pepper marinade|DT|v|n|0|30
Peshawari|in a Peshawari spiced curd marinade|D|v|n|2|20
Reshmi|in a silky cream and egg marinade|DE|e|n|0|30
Kalimirch|in a crushed black pepper marinade|D|v|n|2|10
Lasooni|in a roasted garlic marinade|D|v|n|2|10
Ajwaini|with carom seed and curd|D|v|n|1|10
Kasundi|in a Bengali kasundi mustard marinade|MD|v|n|2|20
Banjara|in a rustic Banjara red chilli marinade|D|v|n|3|10
"""),
        protein=pool("""
Chicken|boneless chicken||n|n|0|150|t:high_protein
Mutton|mutton||n|n|0|240|w:form=seekh-kebab/boti-kebab/galouti-kebab/shami-kebab/kakori-kebab/burra|t:high_protein
Chicken Keema|minced chicken||n|n|0|160|w:form=seekh-kebab/shami-kebab|t:high_protein
Paneer|paneer with onion and capsicum|D|v|n|0|110|w:form=tikka|t:high_protein
Mushroom|button mushrooms||vg|n|0|80|w:form=tikka
Soya Chaap|soya chaap|GS|vg|n|0|70|w:form=tikka
Fish|basa fish cubes|F|n|n|0|200|w:form=tikka|t:high_protein
Prawn|prawns|H|n|n|0|260|w:form=tikka|t:high_protein
Broccoli|broccoli florets||vg|n|0|80|w:form=tikka
Aloo|stuffed potato barrels||vg|n|0|40|w:form=tikka
Veg|mixed vegetables and paneer|D|v|n|0|60|w:form=seekh-kebab/shami-kebab/galouti-kebab|w:marinade=none
Rajma|rajma and spice||vg|n|0|50|w:form=galouti-kebab/shami-kebab|w:marinade=none
Tangdi|chicken drumsticks on the bone||n|n|0|160|w:form=tikka|t:high_protein
"""),
        form=pool("""
Tikka|skewered and charred in the tandoor|D|v|n|0|0|portion:6_pieces
Seekh Kebab|minced, skewered and grilled over coal||vg|n|1|0|w:marinade=none/malai/hariyali/achari/kalimirch|portion:4_seekhs
Boti Kebab|chunks grilled on coal||vg|n|1|20|w:marinade=none/tandoori/kalimirch/peshawari|portion:6_pieces
Galouti Kebab|soft melt-in-the-mouth Lucknowi patties on mini ulte tawa paratha|G|vg|n|1|40|w:marinade=none|portion:4_pieces
Shami Kebab|pan-fried chana dal and spice patties||vg|n|1|0|w:marinade=none|portion:4_pieces
Kakori Kebab|silky Kakori seekh with cardamom and saffron||vg|n|1|50|w:marinade=none|portion:4_seekhs
Burra|whole chops cooked slow in the tandoor||vg|n|2|80|w:marinade=none/peshawari/tandoori|portion:4_pieces
"""),
        size=pool(f"""
{NONE}
(Full)|||vg|y|0|0|mult:1.8|serves:2|portion:full_plate_(twice_the_half)|t:party
"""),
        platter_kind=pool("""
Veg|paneer tikka, mushroom tikka, hara bhara kebab and malai broccoli|D|v|n|2|0
Chicken|chicken tikka, malai tikka, seekh kebab and tangdi|D|n|n|2|250
Mutton|seekh kebab, boti kebab and galouti||n|n|2|450
Seafood|fish tikka and tandoori prawns|DFH|n|n|2|500
Mixed|chicken tikka, mutton seekh, fish tikka and paneer tikka|DF|n|n|2|420
"""),
        tandoori_style=pool(f"""
{NONE}
Pepper|with crushed pepper||vg|n|2|10
Afghani|with cashew and cream|DT|v|n|0|30
Lasooni|with roasted garlic||vg|n|2|10
Achari|with pickle spice and mustard oil|M|vg|n|2|10
Peri Peri|with peri peri spice||vg|n|3|10
"""),
        tandoori_size=pool("""
(Quarter)|||vg|y|0|0|portion:2_pieces
(Half)|||vg|y|0|120|portion:4_pieces
(Full)|||vg|y|0|330|serves:2|portion:8_pieces|t:party
"""),
    ),
    templates=[
        dict(id="kebab", kind="kebab", course="starter", name="{marinade} {protein} {form} {size}", slots=["marinade", "protein", "form", "size"],
             pools=dict(marinade="marinade", protein="protein", form="form", size="size"), base=120, tags=["party"],
             desc=["{protein|}, {marinade|}, {form}. Mint chutney and onion.", "{protein|} {marinade|}, {form}. With green chutney.",
                   "{protein|}, {form}. {marinade|} Lemon and onion on the side."]),
        dict(id="platter", kind="kebab", course="starter", name="{kind} Kebab Platter", slots=["kind"], pools=dict(kind="platter_kind"),
             base=520, serves=3, portion="1 platter (16 pieces)", tags=["party", "high_protein"],
             desc=["For sharing: {kind}. Mint chutney and onion.", "{kind}, off the coal. Serves three."]),
        dict(id="tandoori", kind="kebab", course="starter", name="{style} Tandoori Chicken {size}", slots=["style", "size"],
             pools=dict(style="tandoori_style", size="tandoori_size"), base=170, tags=["high_protein"], diet="non_veg", al="D",
             desc=["Chicken on the bone, marinated overnight {style|}, roasted in the tandoor.", "Tandoori chicken {style|}. Mint chutney and onion."]),
    ])

# ------------------------------------------------------------------ Biryani
F["biryani"] = dict(
    label="Biryani, pulao and mandi", depth=2,
    pools=dict(
        style=pool("""
Hyderabadi Dum|Hyderabadi kacchi dum, long-grain basmati, mint and fried onion||vg|n|3|0
Lucknowi|Lucknowi, mild and fragrant with kewra and saffron||vg|n|1|20
Ambur|Ambur style, seeraga samba with red chilli paste||vg|n|3|0
Donne|Bengaluru donne, seeraga samba in green masala, served in a leaf cup||vg|n|3|0
Kolkata|Kolkata style, light, with potato and a boiled egg|E|e|n|1|10|x:protein=egg/prawn/fish/soya-chunks/paneer
Thalassery|Thalassery style, kaima rice with fried onion and cashew|T|vg|n|2|20
Dindigul|Dindigul style, seeraga samba, pepper and curd|D|v|n|3|0
Bhatkali|Bhatkali style, onion-tomato masala with green chilli||vg|n|3|10|x:protein=paneer/soya-chunks/mushroom
Military Hotel|military-hotel style, spicy, with seeraga samba||vg|n|4|0|x:protein=paneer/soya-chunks/raw-jackfruit/veg
Andhra|Andhra style, fiery, with Guntur chilli||vg|n|4|0
Kalyani|Kalyani style, small pieces, tomato and spice||vg|n|2|-10|w:protein=mutton/chicken/veg
Chettinad|Chettinad style, black pepper and fennel||vg|n|3|10
"""),
        protein=pool("""
Chicken|chicken on the bone||n|n|0|90|t:high_protein
Boneless Chicken|boneless chicken||n|n|0|110|t:high_protein
Chicken 65|Chicken 65 pieces in an egg batter|E|n|n|1|120|t:high_protein
Mutton|mutton on the bone||n|n|0|200|t:high_protein
Mutton Keema|mutton keema||n|n|0|180|t:high_protein
Egg|two boiled eggs|E|e|n|0|20
Prawn|prawns|H|n|n|0|220|t:high_protein
Fish|fish|F|n|n|0|180|w:style=bhatkali/thalassery/andhra/chettinad/military-hotel|t:high_protein
Paneer|paneer|D|v|n|0|60
Veg|vegetables||vg|n|0|0
Mushroom|mushrooms||vg|n|0|40
Soya Chunks|soya chunks|S|vg|n|0|30
Raw Jackfruit|raw jackfruit (kathal)||vg|n|0|50
"""),
        size=pool("""
(Mini Handi)|||vg|y|0|0|portion:1_mini_handi_(450_g)
(Regular)|||vg|y|0|50|portion:1_plate_(650_g)
(Family Pack)|||vg|y|0|0|mult:2.7|serves:3|portion:1_family_pack_(1.8_kg)|t:party
(Party Handi)|||vg|y|0|0|mult:5.2|serves:6|portion:1_party_handi_(3.5_kg)|t:party
"""),
        mandi_protein=pool("""
Chicken|chicken, slow-steamed||n|n|0|0
Juicy Chicken|chicken, steamed and finished on the grill||n|n|0|20
Alfaham Chicken|chicken grilled alfaham-style||n|n|1|30
Peri Peri Chicken|chicken in peri peri||n|n|2|30
Mutton|mutton shoulder, slow-cooked until it falls apart||n|n|0|250
Fish|whole fish, fried|F|n|n|1|150
Paneer|paneer tikka|D|v|n|1|-50
"""),
        mandi_size=pool("""
Quarter|||vg|y|0|-120|portion:1_plate_(quarter)
Half|||vg|y|0|0|serves:2|portion:1_plate_(half)
Full|||vg|y|0|0|mult:1.9|serves:4|portion:1_platter_(full)|t:party
"""),
        side=pool("""
Mirchi Ka Salan|green chillies in a peanut-sesame gravy|PZ|vg|n|2|0
Dalcha|chana dal and bottle gourd dalcha||vg|n|2|0
Bagara Baingan|baby brinjal in peanut-sesame-tamarind gravy|PZ|vg|n|2|20
Burani Raita|garlicky curd raita|D|v|n|0|-20
Double Ka Meetha|bread pudding with milk, saffron and nuts|GDT|v|n|0|10|course:dessert|t:sweet
Qubani Ka Meetha|stewed apricots with cream|D|v|n|0|30|course:dessert|t:sweet
Phirni|ground rice phirni in a clay pot|DT|v|n|0|0|course:dessert|t:sweet
"""),
    ),
    templates=[
        dict(id="biryani", kind="biryani", course="rice", name="{style} {protein} Biryani {size}", slots=["style", "protein", "size"],
             pools=dict(style="style", protein="protein", size="size"), base=170, tags=["dinner"], al="D",
             desc=["{protein|} biryani, {style}. With raita and salan.", "{style|}: {protein} biryani, dum-cooked and sealed. With raita.",
                   "{protein|} biryani, {style}. Onion raita on the side."]),
        dict(id="mandi", kind="biryani", course="rice", name="{size} {protein} Mandi", slots=["protein", "size"], pools=dict(protein="mandi_protein", size="mandi_size"),
             base=420, tags=["high_protein", "party"],
             al="E", desc=["{protein|} over smoky mandi rice. Spicy tomato chutney and mayo on the side.",
                   "{protein|} on mandi rice with fried onion. With tomato chutney."]),
        dict(id="side", kind="other", course="side", name="{side}", slots=["side"], pools=dict(side="side"), base=90, portion="1 bowl (200 g)",
             desc=["{side}.", "{side}. Made for biryani."]),
    ])
