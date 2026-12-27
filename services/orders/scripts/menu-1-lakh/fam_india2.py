from parts_dsl import pool

NONE = "|||vg|y|0|0"
F = {}

F["parathas"] = dict(
    label="Stuffed parathas off the tawa", depth=1,
    pools=dict(
        stuffing=pool("""
Aloo|spiced potato||vg|n|1|0|t:comfort,breakfast
Gobi|grated cauliflower and green chilli||vg|n|1|10
Mooli|grated radish and ajwain||vg|n|1|10
Paneer|crumbled paneer and coriander|D|v|n|1|40|t:high_protein
Aloo Pyaz|potato and onion||vg|n|1|10
Paneer Pyaz|paneer and onion|D|v|n|1|40
Onion|onion, green chilli and coriander||vg|n|2|0
Methi|fresh fenugreek||vg|y|1|10|t:light
Cheese Corn|cheese and sweet corn|D|v|y|0|50
Mix Veg|mixed vegetables||vg|n|1|10
Dal|spiced chana dal||vg|n|1|10|t:high_protein
Sattu|roasted gram sattu with mustard oil and pickle|M|vg|n|2|20|t:high_protein
Chilli Cheese|cheese and green chilli|D|v|y|2|50
Palak Paneer|spinach and paneer|D|v|n|1|50
Mutton Keema|spiced mutton keema||n|n|2|130|t:high_protein
Chicken Keema|spiced chicken keema||n|n|2|100|t:high_protein
Egg|egg, onion and green chilli cooked into the paratha|E|e|n|1|30
Paneer Methi|paneer and fenugreek|D|v|y|1|50
Raw Banana|spiced raw banana (Jain)||vg|y|1|20
"""),
        flour=pool(f"""
{NONE}
Multigrain|multigrain atta|G|vg|y|0|20
"""),
        serve=pool("""
Paratha|one paratha with curd, pickle and white butter|GD|v|y|0|0|portion:1_paratha
Paratha (2 pcs)|two parathas with curd, pickle and white butter|GD|v|y|0|0|mult:1.8|portion:2_parathas
Paratha with Chole|one paratha with a bowl of chole and pickle|GD|v|n|0|70|kind:other|course:combo|portion:1_plate
Paratha with Dal Makhani|one paratha with dal makhani|GD|v|n|0|90|kind:other|course:combo|portion:1_plate
"""),
    ),
    templates=[dict(id="paratha", kind="bread", course="main", name="{flour} {stuffing} {serve}", slots=["flour", "stuffing", "serve"],
                    pools=dict(flour="flour", stuffing="stuffing", serve="serve"), base=90, jainVariant=True, tags=["breakfast"],
                    desc=["{flour|Whole-wheat} paratha stuffed with {stuffing}, off the tawa. {serve}.", "Stuffed with {stuffing}. {serve}."])])

F["rolls"] = dict(
    label="Kathi rolls, frankies and wraps", depth=2,
    pools=dict(
        style=pool(f"""
{NONE}
Kolhapuri|Kolhapuri masala||vg|n|4|10
Peri Peri|peri peri||vg|n|3|10
Schezwan|schezwan sauce|SG|vg|n|3|10
Achari|pickle spice and mustard oil|M|vg|n|2|10
Tandoori|tandoori masala|D|v|n|2|0
Cheesy|cheese|D|v|y|0|40
Makhani|makhani sauce|DT|v|n|1|20
"""),
        filling=pool("""
Paneer Tikka|paneer tikka|D|v|n|1|50|t:high_protein
Chicken Tikka|chicken tikka|D|n|n|1|80|t:high_protein
Malai Chicken|malai chicken tikka|D|n|n|0|90|x:style=kolhapuri/peri-peri/schezwan|t:high_protein
Mutton Seekh|mutton seekh kebab||n|n|1|130|t:high_protein
Chicken Seekh|chicken seekh kebab||n|n|1|90|t:high_protein
Egg|a double egg layer|E|e|n|0|20
Egg Chicken|egg layer and chicken tikka|ED|n|n|1|100|t:high_protein
Egg Paneer|egg layer and paneer tikka|ED|e|n|1|70
Aloo|spiced potato||vg|n|1|0
Mushroom|tawa mushroom masala||vg|n|1|30
Soya Chaap|soya chaap tikka|GSD|v|n|1|40
Chilli Chicken|chilli chicken|SG|n|n|2|90|x:style=schezwan/makhani|t:high_protein
Chilli Paneer|chilli paneer|SGD|v|n|2|60|x:style=schezwan/makhani
Butter Chicken|butter chicken|DT|n|n|1|100|w:style=none/cheesy|t:high_protein
Fish Tikka|fish tikka|FD|n|n|1|130|x:style=schezwan/makhani|t:high_protein
Veg Seekh|veg seekh kebab|D|v|n|1|30
"""),
        wrap=pool("""
Kathi Roll|wrapped in an egg-washed paratha, Kolkata style, with onion, lemon and green chilli|GE|e|n|0|0|x:filling=egg/egg-chicken/egg-paneer
Frankie|rolled in a soft maida roti, Mumbai style, with frankie masala and onion|G|vg|n|0|0
Wrap|in a whole-wheat wrap with lettuce and mint mayo|GE|e|n|0|20
Rumali Roll|rolled in a thin rumali roti with onion and green chutney|G|vg|n|0|10
Paratha Roll|in a layered lachha paratha with onion and green chutney|GD|v|n|0|20
"""),
        size=pool(f"""
{NONE}
(Double Decker)|||vg|y|0|0|mult:1.6|portion:1_double_roll
"""),
    ),
    templates=[dict(id="roll", kind="roll", course="main", name="{style} {filling} {wrap} {size}", slots=["style", "filling", "wrap", "size"],
                    pools=dict(style="style", filling="filling", wrap="wrap", size="size"), base=90, portion="1 roll",
                    desc=["{filling|} with {style|house masala}, {wrap}."])])

F["street"] = dict(
    label="Chaat, pav, street snacks (Mumbai, Delhi, Indori, Banaras)", depth=2,
    pools=dict(
        chaat_style=pool(f"""
{NONE}
Dahi|topped with sweet curd|D|v|n|0|20
Delhi|Delhi style, with tamarind and green chutney||vg|n|2|0
Banarasi|Banarasi style, with tamatar and ghee|D|v|n|2|10
Cheese|finished with grated cheese|D|v|n|1|30
Jain|made without onion, potato or garlic||vg|y|1|0
"""),
        chaat=pool("""
Aloo Tikki Chaat|crisp potato tikkis with chole, chutneys and sev|G|vg|n|2|0|x:style=jain
Papdi Chaat|crisp papdi with chickpeas, chutneys and sev|G|vg|n|2|0
Samosa Chaat|broken samosa with chole and chutneys|G|vg|n|2|10|x:style=jain
Raj Kachori|a big crisp kachori filled with sprouts, curd and chutneys|GD|v|n|2|30|x:style=dahi
Dahi Bhalla|soft urad bhallas in curd with chutneys|D|v|y|1|10|x:style=dahi/cheese
Palak Patta Chaat|crisp spinach leaf fritters with curd and chutneys|D|v|n|1|30|x:style=dahi
Sev Puri|flat puris with potato, onion, chutneys and sev|G|vg|n|2|0
Dahi Puri|puris with potato, sweet curd and chutneys|GD|v|n|1|10|x:style=dahi
Pani Puri|crisp puris with spiced water and filling|G|vg|n|2|-10|x:style=dahi/cheese
Bhel Puri|puffed rice with onion, tomato and chutneys|G|vg|n|2|-10|x:style=dahi
Ragda Pattice|potato pattice in a white-pea ragda|G|vg|n|2|10|x:style=jain
Sprouts Chaat|moong sprouts with onion, tomato and lemon||vg|n|1|0|t:light,high_protein|x:style=cheese
Corn Chaat|sweet corn with lemon and chaat masala||vg|y|1|-10|x:style=dahi
Tokri Chaat|a crisp potato basket filled with chaat|GD|v|n|2|40|x:style=jain
"""),
        pav_style=pool(f"""
{NONE}
Butter|with extra butter|D|v|y|0|20
Cheese|with grated cheese|D|v|y|0|40
Schezwan|with schezwan chutney|SG|vg|n|3|20
Jain|made with raw banana, no onion or garlic||vg|y|1|10
Kolhapuri|with Kolhapuri red masala||vg|n|4|10
"""),
        pav=pool("""
Vada Pav|spiced potato vada in a pav with dry garlic chutney|G|vg|n|2|0|x:style=jain|portion:1_vada_pav
Pav Bhaji|mashed vegetable bhaji with two buttered pavs|GD|v|n|2|80|portion:1_plate
Misal Pav|sprouted moth misal with farsan and two pavs|G|vg|n|3|60|portion:1_plate
Usal Pav|white-pea usal with two pavs|G|vg|n|2|40|portion:1_plate
Dabeli|sweet-spicy potato in a pav with pomegranate and peanuts|GP|vg|n|2|10|x:style=kolhapuri|portion:1_dabeli
Masala Pav|pav tossed in bhaji masala with onion|GD|v|n|2|30|portion:2_pavs
Anda Bhurji Pav|egg bhurji with two buttered pavs|GDE|e|n|2|60|x:style=jain|portion:1_plate
Keema Pav|mutton keema with two buttered pavs|GD|n|n|2|150|w:style=none/butter|portion:1_plate
"""),
        snack_fill=pool("""
Punjabi Aloo|potato and peas||vg|n|1|0|w:snack=samosa
Paneer|spiced paneer|D|v|n|1|20|w:snack=samosa/pakora
Chicken Keema|chicken keema||n|n|2|40|w:snack=samosa/cutlet
Corn Cheese|corn and cheese|D|v|n|0|20|w:snack=samosa
Onion|sliced onion||vg|n|2|0|w:snack=pakora/kachori/samosa
Mirchi|big green chillies stuffed with spiced potato||vg|n|3|0|w:snack=bajji
Aloo|potato slices||vg|n|1|0|w:snack=bajji
Raw Banana|raw banana slices||vg|y|1|0|w:snack=bajji
Mixed Veg|mixed vegetables||vg|n|1|0|w:snack=pakora/cutlet
Palak|spinach leaves||vg|y|1|0|w:snack=pakora
Moong Dal|moong dal||vg|n|1|0|w:snack=kachori/pakora
Pyaaz|spiced onion||vg|n|2|0|w:snack=kachori
Matar|green peas||vg|n|1|0|w:snack=kachori
Fish|seer fish|F|n|n|2|70|w:snack=cutlet
Chicken|chicken||n|n|2|40|w:snack=pakora
"""),
        snack=pool("""
Samosa|crisp, flaky samosa|G|vg|n|0|30
Pakora|crisp besan pakora||vg|n|0|40
Bajji|besan-battered bajji||vg|n|0|30
Kachori|flaky kachori|G|vg|n|0|30
Cutlet|crumbed cutlet|G|vg|n|0|50
"""),
        snack_size=pool("""
(2 pcs)|||vg|y|0|0|portion:2_pieces
(Box of 6)|||vg|y|0|0|mult:2.6|serves:3|portion:6_pieces|t:party
"""),
    ),
    templates=[
        dict(id="chaat", kind="chaat", course="starter", name="{style} {chaat}", slots=["style", "chaat"], pools=dict(style="chaat_style", chaat="chaat"),
             base=80, portion="1 plate", jainVariant=False,
             desc=["{chaat}, {style|made to order}.", "{chaat}. {style|}. Assembled when you order so it stays crisp."]),
        dict(id="pav", kind="chaat", course="main", name="{style} {pav}", slots=["style", "pav"], pools=dict(style="pav_style", pav="pav"), base=50,
             desc=["{pav}, {style|}.", "{pav}, {style|Mumbai style}."]),
        dict(id="snack", kind="snack", course="starter", name="{fill} {snack} {size}", slots=["fill", "snack", "size"],
             pools=dict(fill="snack_fill", snack="snack", size="snack_size"), base=30,
             desc=["{snack}, filled with {fill}. Green chutney on the side.", "{fill|} {snack}, fried fresh. With chutney."]),
    ])

F["west"] = dict(
    label="Gujarati, Rajasthani, Maharashtrian and Jain home food and farsan", depth=1,
    pools=dict(
        farsan_style=pool(f"""
{NONE}
Masala|with a chilli-garlic tempering||vg|n|2|10
Green Chutney|layered with green chutney||vg|y|1|10
Tadka|with a mustard seed and curry leaf tadka|M|vg|y|1|0
Jain|made without onion or garlic||vg|y|0|0
"""),
        farsan=pool("""
Khaman Dhokla|soft, spongy besan khaman with green chilli and coriander||vg|y|1|0
White Dhokla|rice and urad white dhokla with pepper||vg|y|0|0
Rava Dhokla|instant rava dhokla|G|vg|y|0|0
Khandvi|thin besan rolls with a mustard seed tadka|DM|v|y|1|20|x:style=tadka/sandwich
Patra|colocasia leaf rolls steamed and tempered|Z|vg|n|1|10|x:style=green-chutney/jain
Handvo|baked rice-lentil cake with curd, bottle gourd and sesame|DZ|v|n|1|20|x:style=green-chutney
Methi Thepla|fenugreek thepla with curd and chhundo|GD|v|y|1|0|x:style=green-chutney/tadka
Doodhi Thepla|bottle gourd thepla with curd and pickle|GD|v|y|1|0|x:style=green-chutney/tadka
Fafda Jalebi|crisp fafda with papaya sambharo and a jalebi|GD|v|y|0|30|x:style=green-chutney/tadka/masala
Sev Khamani|crumbled khaman with sev and pomegranate||vg|y|1|0|x:style=green-chutney
Thalipeeth|multigrain bhajani thalipeeth with white butter|D|v|n|2|20|x:style=green-chutney/tadka
Sabudana Khichdi|sabudana with peanuts and green chilli|P|vg|y|1|10|x:style=green-chutney/tadka
Poha|flattened rice with peanuts and curry leaves|P|vg|n|1|-10|x:style=green-chutney
"""),
        farsan_size=pool(f"""
{NONE}
(250 g)|||vg|y|0|20|portion:250_g
"""),
        main_style=pool("""
Rajasthani|||vg|n|0|0|w:main=dal-baati-churma/gatte-ki-sabzi/ker-sangri/panchmel-dal/papad-ki-sabzi/bajra-khichdi/kadhi-pakora
Gujarati|||vg|n|0|0|w:main=undhiyu/sev-tameta/dal-dhokli/khichdi-kadhi/kadhi-pakora/bharela-ringan
Kathiyawadi|||vg|n|0|0|w:main=sev-tameta/bharela-ringan/lasaniya-bataka/dal-dhokli
Maharashtrian|||vg|n|0|0|w:main=pithla-bhakri/zunka-bhakri/bharli-vangi/varan-bhaat/kolhapuri-misal/puneri-misal
"""),
        main=pool("""
Dal Baati Churma|three ghee-dipped baatis, panchmel dal and sweet churma|GD|v|y|1|80|t:comfort
Gatte Ki Sabzi|besan gatte in a curd gravy|D|v|y|2|10
Ker Sangri|desert beans and berries cooked dry with spice||vg|y|2|40
Panchmel Dal|five lentils with ghee|D|v|y|1|0
Papad Ki Sabzi|papad in a curd gravy|D|v|y|2|0
Bajra Khichdi|pearl millet and moong khichdi with ghee|D|v|y|1|10|t:light
Kadhi Pakora|tangy kadhi with pakoras|D|v|n|1|0
Undhiyu|winter vegetables slow-cooked with methi muthiya||vg|n|2|60
Sev Tameta|tomato curry topped with sev||vg|y|2|-10
Dal Dhokli|wheat dumplings in a sweet-sour dal|G|vg|y|1|10|t:comfort
Khichdi Kadhi|moong khichdi with Gujarati kadhi|D|v|y|0|10|t:comfort,light
Bharela Ringan|stuffed brinjal with peanut and coconut|P|vg|n|2|20
Lasaniya Bataka|baby potatoes in a red garlic masala||vg|n|3|0
Pithla Bhakri|besan pithla with a jowar bhakri||vg|n|2|0
Zunka Bhakri|dry besan zunka with a jowar bhakri||vg|n|2|0
Bharli Vangi|stuffed brinjal with peanut and goda masala|P|vg|n|2|20
Varan Bhaat|plain toor varan, rice and ghee|D|v|y|0|-20|t:comfort,light
Kolhapuri Misal|fiery Kolhapuri misal with farsan and two pavs|G|vg|n|4|10
Puneri Misal|Puneri misal with poha, farsan and two pavs|G|vg|n|3|10
"""),
        thali_style=pool("""
Gujarati|dal, kadhi, two shaaks, rotli, rice, farsan, salad and a sweet|GD|v|n|1|0
Rajasthani|dal, gatte, a shaak, bajra roti, rice and churma|GD|v|n|2|20
Kathiyawadi|sev tameta, ringan bharta, bajra rotla, khichdi and chaas|GD|v|n|2|10
Maharashtrian|varan, two bhajis, bhakri, rice, koshimbir and a sweet|GD|v|n|2|0
Jain|Jain dal, two shaaks without roots, rotli, rice, farsan and a sweet|GD|v|y|1|20
"""),
        thali_size=pool("""
Mini|||vg|y|0|0|portion:1_mini_thali
Full|||vg|y|0|90|portion:1_full_thali|t:comfort
"""),
    ),
    templates=[
        dict(id="farsan", kind="snack", course="starter", name="{style} {farsan} {size}", slots=["style", "farsan", "size"],
             pools=dict(style="farsan_style", farsan="farsan", size="farsan_size"), base=80, portion="1 plate", tags=["breakfast"], jainVariant=True,
             desc=["{farsan}, {style|}. Made fresh in the morning.", "{farsan}, {style|the classic way}."]),
        dict(id="main", kind="curry", course="main", name="{style} {main}", slots=["style", "main"], pools=dict(style="main_style", main="main"),
             base=150, portion="1 plate", jainVariant=True, desc=["{main}.", "{main}. Home style."]),
        dict(id="thali", kind="thali", course="combo", name="{size} {style} Thali", slots=["size", "style"], pools=dict(size="thali_size", style="thali_style"),
             base=180, desc=["{style}.", "A {size|} thali: {style}."]),
    ])

F["east"] = dict(
    label="Bengali, Kolkata cabin, Bihari, Odia and Assamese", depth=1,
    pools=dict(
        catch=pool("""
Rohu|rohu (rui) fish|F|n|n|0|180
Bhetki|bhetki fillet|F|n|n|0|260|t:high_protein
Pabda|whole pabda fish|F|n|n|0|240
Chingri|prawns|H|n|n|0|280|t:high_protein
Katla|katla fish|F|n|n|0|180
Chicken|chicken||n|n|0|150|w:prep=kosha/rezala/dak-bungalow/jhol/kasundi/curry
Mutton|mutton||n|n|0|240|w:prep=kosha/rezala/jhol/curry
Egg|two boiled eggs|E|e|n|0|60|w:prep=kosha/jhol/curry/dak-bungalow
Paneer|paneer|D|v|n|0|100|w:prep=kosha/kalia/jhol/curry
Chhana|chhana (fresh cheese) koftas|D|v|n|0|80|w:prep=kalia/curry
"""),
        prep=pool("""
Kalia|in a rich, sweet-spicy kalia gravy||vg|n|0|30
Jhol|in a thin, light jhol with potato and nigella||vg|n|0|0|t:comfort,light
Shorshe|in a sharp mustard gravy with green chilli|M|vg|n|1|20|x:catch=chingri
Paturi|in mustard paste, wrapped in banana leaf and steamed|M|vg|n|1|40|x:catch=chingri
Bhapa|steamed with mustard and coconut|M|vg|n|1|30
Malaikari|in a coconut milk malaikari||vg|n|-1|40|w:catch=chingri
Doi|in a curd gravy|D|v|n|0|20
Posto|in a poppy seed paste||vg|n|0|30
Kosha|cooked down slowly to a dark, dry gravy||vg|n|2|30
Rezala|in a white rezala gravy with curd and poppy|D|v|n|0|40
Dak Bungalow|dak bungalow style with potato and a boiled egg|E|e|n|1|30
Kasundi|tossed in kasundi mustard|M|vg|n|2|20
Curry|in a home-style curry||vg|n|1|0
Fry|in a crisp, egg-crumbed Kolkata cabin fry, with kasundi|GME|vg|n|0|40|w:catch=bhetki/chicken/chingri
"""),
        veg=pool("""
Shukto|mixed vegetables with bitter gourd and milk|DM|v|n|0|0|t:light
Aloo Posto|potatoes in poppy seed paste||vg|n|1|0
Dhokar Dalna|lentil cakes in a ginger-tomato gravy||vg|n|1|20
Chhanar Dalna|chhana koftas in a ginger gravy|D|v|n|1|30
Mochar Ghonto|banana flower with coconut||vg|n|1|30
Cholar Dal|chana dal with coconut and raisins||vg|n|0|0
Begun Bhaja|crisp fried brinjal slices||vg|n|0|-30
Luchi Aloor Dom|four luchis with dum aloo|G|vg|n|1|40|t:breakfast
Kolkata Mughlai Paratha|egg-stuffed paratha with minced onion|GE|e|n|1|40
Chicken Mughlai Paratha|egg and chicken keema stuffed paratha|GE|n|n|1|90
Litti Chokha|two coal-roasted sattu littis with ghee and smoky chokha|GD|v|n|2|0|t:comfort
Litti with Mutton Curry|two littis with Champaran mutton curry|GD|n|n|2|180
Champaran Mutton|mutton slow-cooked in a sealed clay pot with whole garlic and mustard oil|M|n|n|2|260
Dalma|toor dal with vegetables, Odia style||vg|n|1|0|t:light
Pakhala with Badi Chura|fermented water rice with fried badi and roasted potato||vg|n|1|20|t:light
Santula|mild Odia mixed vegetable stew||vg|n|0|0|t:light
Masor Tenga|light, sour Assamese fish curry with tomato|F|n|n|1|150
Aloo Pitika|mashed potato with mustard oil and green chilli|M|vg|n|2|-30
Duck with Ash Gourd|Assamese duck curry with ash gourd||n|n|2|280
"""),
    ),
    templates=[
        dict(id="fish_meat", kind="curry", course="main", name="{catch} {prep}", slots=["catch", "prep"], pools=dict(catch="catch", prep="prep"),
             base=90, portion="1 bowl (300 g)", tags=["dinner"],
             desc=["{catch|} {prep}.", "{catch|} {prep}. Best with steamed rice."]),
        dict(id="veg", kind="other", course="main", name="{dish}", slots=["dish"], pools=dict(dish="veg"), base=150, portion="1 plate",
             desc=["{dish}."]),
    ])
