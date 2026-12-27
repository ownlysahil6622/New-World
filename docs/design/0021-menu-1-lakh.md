# 0021 — Menu 1 lakh: 100,000 new dishes, same 148 kitchens

Owner: José (food). For: Steve, Carmack, Werner. Status: food design done; generator not written yet.

## What this is

Sahil asked for 1 lakh more dishes across our **existing 148 Koramangala kitchens**, with no new
kitchens and no images (a colour and an icon). Nobody types 100,000 dishes. A dish is built from
**parts** (base, protein or vegetable, preparation, sauce, bread or rice, size), and each part states
what it contains. The script assembles the parts, and the round-22 food-truth lint
(`menu-r22/core.py`) checks every result.

- Parts, templates, rules and the per-kitchen plan: `services/orders/seed/recipes/menu-1-lakh.json`
- Source that writes it, and enumerates and lints every dish: `services/orders/scripts/menu-1-lakh/build.py`
  (`--write` rebuilds the JSON; it never touches `restaurants.json`)

## 1. Cuisines and what the parts can make

All 128 cuisine tags in the data map to 28 food families (`cuisineMap`, plus hand fixes in
`kitchenOverrides`). "Dishes" means every combination that passes the combination rules and the lint.
"Base" means the same dish without its size variants.

| Family | Dishes | Base | Kitchens | | Family | Dishes | Base | Kitchens |
|---|---|---|---|---|---|---|---|---|
| South tiffin | 1,663 | 1,266 | 23 | | Momos / Himalayan | 1,372 | 706 | 12 |
| South meals (Chettinad, Andhra, Kerala) | 549 | 549 | 17 | | Indo-Chinese | 1,676 | 816 | 11 |
| Coastal / seafood | 337 | 337 | 11 | | Pan-Asian (Thai, Viet, Burmese) | 957 | 957 | 10 |
| North Indian | 648 | 411 | 16 | | Japanese / Korean | 295 | 295 | 6 |
| Kebabs / tandoor | 393 | 196 | 11 | | Pizza | 779 | 265 | 7 |
| Biryani / mandi | 552 | 165 | 11 | | Pasta / continental | 564 | 564 | 10 |
| Parathas | 172 | 114 | 7 | | Burgers / fried chicken | 762 | 762 | 8 |
| Rolls / frankies | 1,082 | 541 | 5 | | Cafe / breakfast / Irani | 232 | 232 | 9 |
| Street / chaat | 209 | 181 | 14 | | Middle Eastern | 330 | 330 | 5 |
| West (Gujarati, Rajasthani, Jain) | 236 | 115 | 10 | | Mexican | 174 | 174 | 2 |
| East (Bengali, Bihari, Odia) | 148 | 148 | 8 | | Bowls / salads | 1,332 | 1,320 | 10 |
| Cakes | 470 | 394 | 6 | | Bakery | 113 | 84 | 7 |
| Ice cream / kulfi / sorbet | 482 | 390 | 7 | | Desserts (waffles, crepes) | 245 | 245 | 16 |
| Indian sweets | 227 | 64 | 4 | | Drinks | 362 | 177 | 6 |

That is **16,361 distinct dishes**. Names repeat across kitchens, as they do on real menus (twenty
kitchens sell Masala Dosa). Counted per kitchen, the options add up to **174,411**, against 100,000
needed. No kitchen uses more than 65% of its options.

Each part carries its diet (vegan, veg, egg or non-veg), whether it is Jain-ok, its allergens (the
same ten names the seed uses), its spice contribution (0–4) and its price step in ₹. Examples it
makes: *Ghee Roast Ragi Mysore Masala Dosa*, *Millet Bisi Bele Bath*, *Kolhapuri Paneer Tikka
Frankie*, *Thai Basil Tofu Bowl*, *Gongura Mutton Curry*, *Mangalorean Kingfish Ghee Roast*,
*Rotti with Kori Gassi*, *Achari Paneer Tikka (Full)*, *Lucknowi Mutton Biryani (Mini Handi)*,
*Pan Fried Wheat Chicken Momos (10 pcs)*, *Eggless Rasmalai Cake (1 kg)*, *Paan Kulfi Stick*.

## 2. Rules that keep it real (all machine-readable in the JSON)

- **Stay in the kitchen.** A kitchen only gets its own families. On top of that it can carry a capped
  drinks and dessert section of the kind it would really have: 45 for Indian kitchens, 30 for Asian,
  50 for western, 40 for sweet shops.
- **No silly pairs.** Parts carry `onlyWith` and `never` lists. Gongura only goes with curry or masala.
  Neer dosa only takes a few fillings. Pomfret is never made into balchao. Kimchi fried rice is only
  Korean-glazed. Bolognese never gets a second protein. Sweet parts make desserts, never mains.
  Butter Chicken Tiramisu cannot be built, because no template mixes those families.
- **Diet follows the kitchen.** No non-veg where there is none today, and no egg in eggless or Udupi
  kitchens. The vegan kitchens get vegan dishes only, and the Jain kitchen gets Jain dishes only.
  Each kitchen keeps its non-veg share within 10 points of today's. Pork, beef and raw fish only go
  where the menu already has them.
- **Honest allergens.** Soy sauce, gochujang and miso count as **gluten** as well as soy. Thai and
  South-East Asian pastes (Thai curries, tom yum, laksa, Penang, sambal, nasi goreng) and kimchi list
  fish and/or shellfish (fish sauce, shrimp paste, salted shrimp) and are never veg (round 27 review:
  conservative wins). Batter-fried chicken and waffle cones list egg; handvo dairy. Cakes contain egg unless they are
  named Eggless. Every Jain variant ends with "Jain: no onion, garlic or root vegetables."
- **Prices** sit in today's Koramangala bands (median main ₹250, starter ₹170, drink ₹180).
  Sizes multiply the price: a family pack is 2.7× the price and serves 3; a 1 kg cake is 1.9× the
  500 g. Size variants are capped at 35% of a kitchen's new dishes (50% for pizza, biryani, cakes and
  ice cream, 67% for mithai, which is sold by weight).
- **Pizza** only uses the crusts that kitchen already bakes.

## 3. Descriptions (how they should read)

One or two short sentences, at most 160 characters. Say what it is, how it is cooked, then one
honest, useful detail (what it comes with, the portion, "may sell out by evening"). Name allergen
foods in plain words: paneer, cashew, peanuts, sesame, soy sauce. Never write *delicious*,
*mouth-watering*, *authentic* or *best*, and never mention an offer or a brand.

- *Ghee Roast Ragi Podi Dosa*: "Earthy ragi and rice dosa, roasted crisp in ghee, fiery lentil-sesame gunpowder spread inside. Coconut chutney and sambar."
- *Mangalorean Sardine Rava Fry*: "Sardines, a small oily fish, coated in rava and shallow-fried, Mangalorean byadgi chilli and tamarind. Fresh catch: may sell out by evening."
- *Appam with Kadala Curry*: "Two lacy appams, served with black chana curry with coconut for dipping."

Each template has 2–3 patterns, so neighbouring dishes do not all read the same.

## 4. How the 1 lakh is spread

Weight = 1 + (today's menu size ÷ 150). Each kitchen is capped at 65% of its own options, never
more than 1,300. The rest is water-filled until the total is exactly 100,000. Exact numbers per kitchen
are in `restaurants[].newDishes`. Median 650, mean 676.

- 19 kitchens get under 200: Bihari, Odia, Bengali, the Mexican pair, small chaat counters,
  Gujarati farsan. Their real menus are narrow, and padding them would be dishonest.
- 59 get 200–700: coastal, burgers, cafes, cakes, ice cream, pizza, pan-Asian.
- 70 get 700–1,300: tiffin houses, Chettinad and Andhra messes, the Indo-Chinese and momo kitchens,
  biryani houses, bowl kitchens.

## Risks to food quality (my strong view)

1. **A real kitchen does not cook 1,000 dishes.** On our app it will still read as honest only if the
   menu is grouped into sections (Dosas, Idli & Vada, Rice & Baths, Curries, Breads, Biryani,
   Starters, Momos, Noodles & Rice, Soups, Pizza, Pasta, Burgers & Wraps, Bowls, Desserts, Drinks),
   searched rather than scrolled, and opens on the kitchen's top 20 dishes. New dishes should get
   modest sample ratings and order counts so they never push proven favourites off the top, and
   "suggest me something" should lead with those favourites.
2. **Seafood at volume.** The coastal kitchens get about 260 new seafood dishes each. Keep "may sell
   out" honest; never claim a catch time.
3. **Travel.** Paper dosa, tempura and fries go soft in a bag. Pack them open and flat, and do not
   promise "crisp on arrival".
4. **Seasonal fruit** (mango, sitaphal, jackfruit, chikoo) should be unavailable out of season.

**Needs Steve's call:** do we accept menus of up to about 1,450 items per kitchen (today's plus the
new ones)? I can live with it only if we ship the grouping and top-20 rule above.
