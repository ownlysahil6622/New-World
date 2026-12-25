"""Where each category goes. Existing kitchens whose cuisine fits come first; new placeholder kitchens only
where the fitting kitchens would pass ~150 dishes. Quotas per category add up to exactly 1,000."""

MAX_MENU = 150

# New placeholder kitchens (made-up names). Location is placed in Koramangala by koramangala-only.mjs.
NEW = [
    # pizza
    dict(id="rst_pomodoro-lane-pizzeria", name="Pomodoro Lane Pizzeria", cuisines=["pizza", "italian"], prep=25, pack=25, hours=("12:00", "23:30")),
    dict(id="rst_hearthstone-slice-house", name="Hearthstone Slice House", cuisines=["pizza", "italian", "fast-food"], prep=20, pack=20, hours=("11:30", "00:00")),
    dict(id="rst_doughwala-pizza-kitchen", name="Doughwala Pizza Kitchen", cuisines=["pizza", "fusion"], prep=20, pack=20, hours=("12:00", "23:30")),
    dict(id="rst_cheesepull-pan-pizza", name="Cheesepull Pan Pizza", cuisines=["pizza", "fast-food"], prep=20, pack=20, hours=("11:00", "23:59")),
    # chinese + momos
    dict(id="rst_golden-wok-and-momo", name="Golden Wok and Momo", cuisines=["indo-chinese", "chinese", "momos"], prep=20, pack=15, hours=("12:00", "23:30")),
    dict(id="rst_jade-bowl-chinese-kitchen", name="Jade Bowl Chinese Kitchen", cuisines=["chinese", "indo-chinese", "momos"], prep=25, pack=20, hours=("12:00", "23:00")),
    dict(id="rst_ginger-garlic-wok-house", name="Ginger Garlic Wok House", cuisines=["indo-chinese", "chinese", "momos"], prep=20, pack=15, hours=("11:30", "23:30")),
    dict(id="rst_bamboo-steam-kitchen", name="Bamboo Steam Kitchen", cuisines=["chinese", "momos", "pan-asian"], prep=20, pack=15, hours=("12:00", "23:00")),
    dict(id="rst_twelve-pleats-momo-bar", name="Twelve Pleats Momo Bar", cuisines=["momos", "tibetan", "himalayan"], prep=15, pack=10, hours=("11:00", "23:00")),
    # salad
    dict(id="rst_crisp-leaf-salad-co", name="Crisp Leaf Salad Co", cuisines=["salads", "healthy", "bowls"], prep=15, pack=15, hours=("10:00", "22:30")),
    # cakes
    dict(id="rst_sugar-bloom-cake-studio", name="Sugar Bloom Cake Studio", cuisines=["cakes", "bakery", "desserts"], prep=20, pack=25, hours=("10:00", "23:00")),
    dict(id="rst_butter-paper-bakes", name="Butter Paper Bakes", cuisines=["cakes", "bakery"], prep=20, pack=20, hours=("09:00", "22:30")),
    dict(id="rst_tiny-whisk-cake-shop", name="Tiny Whisk Cake Shop", cuisines=["cakes", "desserts", "eggless"], prep=20, pack=20, hours=("10:00", "23:00")),
    dict(id="rst_cocoa-crumb-cakery", name="Cocoa Crumb Cakery", cuisines=["cakes", "bakery", "desserts"], prep=20, pack=25, hours=("10:00", "23:30")),
    # ice cream
    dict(id="rst_churn-and-cone-creamery", name="Churn and Cone Creamery", cuisines=["ice cream", "desserts"], prep=10, pack=10, hours=("11:00", "23:59")),
    dict(id="rst_gelato-galli", name="Gelato Galli", cuisines=["gelato", "ice cream", "desserts"], prep=10, pack=15, hours=("12:00", "23:59")),
    dict(id="rst_sorbet-street", name="Sorbet Street", cuisines=["ice cream", "sorbets", "vegan"], prep=10, pack=10, hours=("11:00", "23:30")),
    dict(id="rst_kulfi-kone-parlour", name="Kulfi Kone Parlour", cuisines=["ice cream", "kulfi", "desserts"], prep=10, pack=10, hours=("12:00", "23:59")),
    dict(id="rst_chill-bowl-parlour", name="Chill Bowl Parlour", cuisines=["ice cream", "sundaes", "desserts"], prep=10, pack=10, hours=("11:30", "23:59")),
]

VEGAN_ONLY = {"rst_leafy-vegan-kitchen", "rst_sorbet-street"}
JAIN_ONLY = {"rst_shree-jain-bhojanalay"}
# Kitchens where the new dishes must be veg (egg allowed only where named). Existing kitchens: worked out from their menus.
VEG_ONLY_NEW = {"rst_tiny-whisk-cake-shop": "veg", "rst_crisp-leaf-salad-co": None}

P = lambda **k: k
ALL_ST = None

PLACE = {
    "pizza": [
        ("rst_ember-dough", 136, P(crusts=["wood_fired", "thin"], sizes=["regular", "large"], styles="cg")),
        ("rst_forno-ottanta", 122, P(crusts=["wood_fired", "whole_wheat", "regular"], sizes=["medium", "large"], styles="cg")),
        ("rst_mini-pizza-slice-shop", 109, P(crusts=["regular", "pan", "cheese_burst"], sizes=["regular"], styles="cd")),
        ("rst_little-fork-pasta", 40, P(crusts=["thin"], sizes=["medium"], styles="cg")),
        ("rst_pasta-bowl-kitchen", 40, P(crusts=["regular"], sizes=["regular", "medium"], styles="c")),
        ("rst_pomodoro-lane-pizzeria", 138, P(crusts=["wood_fired", "thin"], sizes=["regular", "medium", "large"], styles="cg")),
        ("rst_hearthstone-slice-house", 138, P(crusts=["regular", "thin"], sizes=["regular", "medium", "large"], styles="c")),
        ("rst_doughwala-pizza-kitchen", 138, P(crusts=["regular", "whole_wheat", "cheese_burst"], sizes=["regular", "medium", "large"], styles="d")),
        ("rst_cheesepull-pan-pizza", 139, P(crusts=["pan", "cheese_burst"], sizes=["regular", "medium", "large"], styles="cd")),
    ],
    "chinese": [
        ("rst_chilli-garlic-lane", 130, P()),
        ("rst_red-lantern-wok", 120, P()),
        ("rst_wok-street-koramangala", 115, P()),
        ("rst_fried-rice-cart", 110, P(sections="nrqc", styles=["manchurian", "chilli"])),
        ("rst_bao-and-dumpling-bar", 50, P(sections="sq", styles=["kungpao", "sesame", "blackbean", "gingerscallion", "chillioil", "mapo"])),
        ("rst_hawker-lane", 45, P(sections="snr", styles=["pepper", "chilli", "kungpao", "sesame", "garlicpepper"])),
        ("rst_lemongrass-lane", 30, P(sections="sn", styles=["kungpao", "blackbean", "gingerscallion", "cantonese", "sesame"])),
        ("rst_golden-wok-and-momo", 100, P()),
        ("rst_jade-bowl-chinese-kitchen", 100, P()),
        ("rst_ginger-garlic-wok-house", 100, P()),
        ("rst_bamboo-steam-kitchen", 100, P()),
    ],
    "momos": [
        ("rst_dzo-momo-house", 120, P(wrappers=["wheat", "whole"], sweet=True)),
        ("rst_momo-mandi", 120, P(wrappers=["wheat", "ragi"], sweet=True)),
        ("rst_yak-and-barley", 115, P(wrappers=["wheat"], styles=["steamed", "fried", "pan_fried", "jhol", "chilli"])),
        ("rst_thukpa-bar", 110, P(wrappers=["wheat", "whole"], styles=["steamed", "fried", "pan_fried", "jhol", "chilli", "kurkure"])),
        ("rst_thakali-nepali-kitchen", 100, P(wrappers=["wheat"], styles=["steamed", "fried", "jhol", "pan_fried"])),
        ("rst_kohima-kitchen", 60, P(wrappers=["wheat"], fillings=["veg", "chicken", "pork", "fish", "mushroom", "prawn"])),
        ("rst_bao-and-dumpling-bar", 55, P(wrappers=["wheat"], styles=["steamed", "pan_fried", "chilli", "fried"])),
        ("rst_golden-wok-and-momo", 50, P(wrappers=["wheat"])),
        ("rst_jade-bowl-chinese-kitchen", 50, P(wrappers=["wheat"])),
        ("rst_ginger-garlic-wok-house", 50, P(wrappers=["wheat"])),
        ("rst_bamboo-steam-kitchen", 50, P(wrappers=["wheat", "whole"])),
        ("rst_twelve-pleats-momo-bar", 120, P(wrappers=["wheat", "whole", "ragi"], sweet=True)),
    ],
    "dosa": [
        ("rst_dosa-camp", 125, P(batters=["plain", "rava", "ragi", "oats", "millet"], fillings=[
            "plain", "jain_plain", "masala", "mysore_masala", "onion", "podi", "cheese", "chilli_cheese", "paneer", "palak_paneer", "mushroom",
            "schezwan", "spring", "jini", "pav_bhaji", "corn_cheese", "tomato", "jain_masala", "jain_paneer", "chocolate", "sweet"],
            formats=["regular", "paper", "set", "family"])),
        ("rst_tulsi-tiffin-room", 120, P(batters=["plain", "rava", "ragi", "neer"], fillings=[
            "plain", "jain_plain", "masala", "mysore_masala", "onion", "podi", "paneer", "tomato", "jain_masala", "jain_paneer", "cheese", "mushroom"])),
        ("rst_kambli-udupi-upahara", 110, P(batters=["plain", "rava", "ragi", "wheat"], fillings=[
            "plain", "jain_plain", "masala", "mysore_masala", "onion", "podi", "tomato", "jain_masala", "cheese", "paneer", "sweet"])),
        ("rst_benne-dose-darshini", 110, P(batters=["plain", "ragi", "rava"], finishes=["butter", "ghee", "none"], fillings=[
            "plain", "masala", "mysore_masala", "onion", "podi", "tomato", "jain_plain", "jain_masala", "paneer", "cheese"])),
        ("rst_udupi-krishna-tiffins", 110, P(batters=["plain", "rava", "ragi", "pesarattu", "adai"], fillings=[
            "plain", "jain_plain", "masala", "mysore_masala", "onion", "podi", "tomato", "jain_masala", "jain_paneer", "paneer"])),
        ("rst_vinayaka-darshini", 110, P(batters=["plain", "rava", "ragi", "wheat"], fillings=[
            "plain", "jain_plain", "masala", "mysore_masala", "onion", "podi", "tomato", "jain_masala", "cheese", "paneer", "mushroom"])),
        ("rst_mangalore-tiffin-room", 100, P(batters=["plain", "neer", "rava", "ragi"], fillings=[
            "plain", "jain_plain", "masala", "mysore_masala", "onion", "podi", "tomato", "jain_masala", "sweet", "mushroom", "paneer"])),
        ("rst_ragi-mudde-mane", 60, P(batters=["ragi", "millet", "plain"], fillings=["plain", "masala", "onion", "podi", "tomato", "jain_plain", "paneer"],
                                       formats=["regular", "set"])),
        ("rst_siridhanya-millet-kitchen", 50, P(batters=["millet", "ragi", "oats", "pesarattu", "adai"], fillings=["plain", "onion", "podi", "masala", "paneer", "jain_plain", "jain_masala"],
                                                 finishes=["none", "ghee"])),
        ("rst_madurai-mess", 40, P(batters=["plain", "rava"], fillings=["plain", "egg", "chicken_keema", "mutton_keema", "chicken_chettinad", "podi", "masala", "karam"], peanut=True)),
        ("rst_karaikudi-chettinad-kitchen", 35, P(batters=["plain"], fillings=["egg", "chicken_keema", "mutton_keema", "chicken_chettinad", "prawn", "podi", "karam", "masala"], peanut=True)),
        ("rst_chaya-kada", 30, P(batters=["plain", "neer"], fillings=["plain", "egg", "chicken_keema", "onion", "podi", "masala"], finishes=["none", "ghee"])),
    ],
    "salad": [
        ("rst_field-and-fork", 120, P()),
        ("rst_green-grain-bowls", 105, P()),
        ("rst_fresh-field-bowls", 110, P()),
        ("rst_protein-bowl-lab", 105, P(proteins=["grilled_chicken", "peri_chicken", "tikka_chicken", "smoked_chicken", "tuna", "prawn", "egg",
                                                   "paneer_tikka", "grilled_paneer", "tofu", "halloumi", "edamame", "salmon", "chickpea"])),
        ("rst_fruit-bowl-and-smoothie", 110, P(bases=["garden", "spinach", "rocket", "kale", "quinoa", "millet", "sprouts", "kachumber", "beet", "watermelon", "greek", "pasta", "couscous", "slaw"],
                                                proteins=["veg", "feta", "grilled_paneer", "paneer_tikka", "chickpea", "tofu", "edamame", "mushroom", "halloumi"])),
        ("rst_leafy-vegan-kitchen", 90, P()),
        ("rst_falafel-pita-house", 50, P(bases=["garden", "quinoa", "couscous", "greek", "kale", "rocket", "beet"], proteins=["veg", "falafel", "chickpea", "feta", "halloumi", "grilled_chicken", "tofu"])),
        ("rst_cedar-table-mezze", 40, P(bases=["garden", "quinoa", "couscous", "greek", "rocket", "beet"], proteins=["veg", "falafel", "chickpea", "feta", "halloumi", "grilled_chicken", "prawn"])),
        ("rst_siridhanya-millet-kitchen", 30, P(bases=["millet", "sprouts", "kachumber", "quinoa"], proteins=["veg", "paneer_tikka", "grilled_paneer", "chickpea", "tofu", "mushroom"])),
        ("rst_daybreak-kitchen", 40, P()),
        ("rst_morning-ledger-cafe", 30, P()),
        ("rst_yolk-and-toast", 25, P(proteins=["egg", "grilled_chicken", "smoked_chicken", "veg", "feta", "salmon"])),
        ("rst_stack-and-toast", 25, P()),
        ("rst_zaatar-and-coal", 20, P(bases=["garden", "greek", "couscous", "quinoa", "rocket"], proteins=["veg", "falafel", "grilled_chicken", "chickpea", "feta", "halloumi"])),
        ("rst_crisp-leaf-salad-co", 100, P()),
    ],
    "cakes": [
        ("rst_crumb-and-crust-bakehouse", 100, P(vegan=True)),
        ("rst_benne-crust-iyengar-bakery", 100, P(eggs=["eggless"], forms=["500", "1000", "slice", "cupcake", "tea"], cheesecake=False)),
        ("rst_morning-ledger-cafe", 40, P(forms=["slice", "jar", "tea", "500"])),
        ("rst_daybreak-kitchen", 40, P(forms=["slice", "jar", "tea"])),
        ("rst_iris-irani-cafe", 40, P(forms=["slice", "tea", "500"])),
        ("rst_whisk-and-crepe-co", 30, P(forms=["slice", "jar", "bento"])),
        ("rst_grid-iron-waffles", 20, P(forms=["slice", "jar"], cheesecake=False)),
        ("rst_chai-bun-tapri", 30, P(eggs=["eggless"], forms=["tea", "slice"], cheesecake=False)),
        ("rst_filter-kaapi-bar", 20, P(eggs=["eggless"], forms=["slice", "tea"], cheesecake=False)),
        ("rst_stack-and-toast", 25, P(forms=["slice", "jar"])),
        ("rst_yolk-and-toast", 25, P(forms=["slice", "jar", "tea"])),
        ("rst_little-jaggery", 20, P(eggs=["eggless"], forms=["slice", "jar", "500"])),
        ("rst_sugar-bloom-cake-studio", 128, P(forms=["500", "1000", "2000", "bento", "slice"], vegan=True)),
        ("rst_butter-paper-bakes", 127, P(forms=["500", "1000", "slice", "cupcake", "tea", "jar"])),
        ("rst_tiny-whisk-cake-shop", 128, P(eggs=["eggless"], forms=["500", "1000", "bento", "slice", "cupcake", "jar"], vegan=True)),
        ("rst_cocoa-crumb-cakery", 127, P(forms=["500", "1000", "2000", "slice", "jar", "bento"])),
    ],
    "icecream": [
        ("rst_cold-spoon-creamery", 120, P()),
        ("rst_kulfi-and-falooda-gali", 80, P(sections="kis", formats=["single", "double", "tub"])),
        ("rst_grid-iron-waffles", 30, P(sections="iu", formats=["single", "double"])),
        ("rst_press-and-pour", 40, P(sections="sv", formats=["single", "double", "tub"])),
        ("rst_squeeze-and-stir", 40, P(sections="si", formats=["single", "double"])),
        ("rst_fruit-bowl-and-smoothie", 15, P(sections="s", formats=["single", "double", "tub"])),
        ("rst_little-jaggery", 15, P(sections="ik", formats=["single", "tub"])),
        ("rst_whisk-and-crepe-co", 20, P(sections="iu", formats=["single", "double"])),
        ("rst_churn-and-cone-creamery", 150, P(sections="iu")),
        ("rst_gelato-galli", 150, P(sections="isv", gelato=True, formats=["single", "double", "tub", "family"])),
        ("rst_sorbet-street", 59, P(sections="sv")),
        ("rst_kulfi-kone-parlour", 131, P(sections="kiu", formats=["single", "cone", "tub", "family"])),
        ("rst_chill-bowl-parlour", 150, P(sections="iuv", formats=["single", "double", "cone", "family"])),
    ],
    "desserts": [
        ("rst_little-jaggery", 100, P(families=["indian", "bengali", "south"])),
        ("rst_mithai-mandir", 120, P(families=["indian", "bengali", "south"])),
        ("rst_kulfi-and-falooda-gali", 40, P(families=["indian"])),
        ("rst_whisk-and-crepe-co", 60, P(families=["western"])),
        ("rst_grid-iron-waffles", 50, P(families=["western"])),
        ("rst_filter-kaapi-bar", 40, P(families=["south", "indian"])),
    ] + [(r, n, P(families=f)) for (r, n, f) in [
        ("rst_sarson-dhaba", 15, ["indian"]), ("rst_saffron-handi", 15, ["indian"]), ("rst_nawabi-deg", 15, ["indian"]),
        ("rst_seekh-and-sigri", 15, ["indian"]), ("rst_awadh-dastarkhan", 15, ["indian"]), ("rst_chinar-wazwan", 12, ["indian"]),
        ("rst_amritsari-tandoor", 15, ["indian"]), ("rst_punjab-di-tandoor", 15, ["indian"]), ("rst_midnight-dhaba-24x7", 15, ["indian"]),
        ("rst_biryani-for-one", 15, ["indian"]), ("rst_hasiru-donne-biryani", 12, ["indian", "south"]), ("rst_palar-valley-biryani", 12, ["indian", "south"]),
        ("rst_ruchi-andhra-bhojanam", 12, ["south", "indian"]), ("rst_gongura-garden", 12, ["south", "indian"]), ("rst_kalpasi-house", 12, ["south"]),
        ("rst_shorshe-bari", 20, ["bengali"]), ("rst_kolkata-cabin", 20, ["bengali"]), ("rst_saatvik-thali", 15, ["indian"]),
        ("rst_marwar-rasoi", 15, ["indian"]), ("rst_thali-in-a-box", 15, ["indian", "bengali", "south"]),
        ("rst_gujarati-farsan-ghar", 12, ["indian"]), ("rst_odia-dalma-ghar", 10, ["bengali"]), ("rst_kappa-and-karimeen", 10, ["south"]),
        ("rst_thattukada-koramangala", 10, ["south"]), ("rst_backwater-spoon", 10, ["south"]), ("rst_karaikudi-chettinad-kitchen", 10, ["south"]),
        ("rst_annapurna-andhra-mess", 10, ["south"]), ("rst_arabian-mandi-lounge", 12, ["middle_eastern", "indian"]),
        ("rst_zaatar-and-coal", 10, ["middle_eastern"]), ("rst_cedar-table-mezze", 10, ["middle_eastern"]), ("rst_falafel-pita-house", 10, ["middle_eastern"]),
        ("rst_smash-and-bun", 12, ["western"]), ("rst_griddle-and-grind-burgers", 12, ["western"]), ("rst_little-fork-pasta", 12, ["western"]),
        ("rst_pasta-bowl-kitchen", 12, ["western"]), ("rst_masa-mesa", 2, ["mexican"]), ("rst_taqueria-cinco", 2, ["mexican"]),
        ("rst_crispy-coop-fried-chicken", 10, ["western"]), ("rst_hot-dog-and-fries-co", 10, ["western"]), ("rst_sandwich-depot", 10, ["western"]),
        ("rst_bangkok-soi-kitchen", 8, ["asian"]), ("rst_lemongrass-lane", 8, ["asian"]), ("rst_hansik-bapsang", 6, ["asian"]),
        ("rst_seoul-pocha", 6, ["asian"]), ("rst_kumo-bento", 6, ["asian"]), ("rst_hawker-lane", 5, ["asian"]),
        ("rst_wok-street-koramangala", 5, ["asian"]),
        ("rst_mumbai-vada-pav-co", 8, ["indian"]), ("rst_chole-kulche-corner", 8, ["indian"]), ("rst_rajma-chawal-house", 8, ["indian"]),
        ("rst_paratha-tadka-junction", 8, ["indian"]), ("rst_tawa-tales-paratha", 8, ["indian"]), ("rst_madurai-mess", 8, ["south"]),
        ("rst_iris-irani-cafe", 10, ["western", "indian"]),
    ]],
}
