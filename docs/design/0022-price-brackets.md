# 0022 — Price brackets per category (Koramangala, 2026)

Owner: José (food adviser). For: Werner (applies prices), Sam (budget answers). Status: proposed.
Machine-readable: `services/orders/seed/recipes/price-brackets.json` (category id = `dish.kind`).

## Why

Sahil gave us real Koramangala numbers: average order is about ₹200 for one person. Burgers
start at ₹49 and go up to about ₹500, and most sit between ₹100 and ₹220. Our menu is
priced like a ₹300 to ₹350 order. Today the median single-serve main is ₹210 to ₹280, and 62% of
our burgers cost more than ₹220. When a customer asks for "a paneer burger under 200", the
assistant should have plenty of choice, not tell them "nothing fits".

## The rule

- All prices here are **menu (item) prices**, in whole rupees, before fees and GST, for one
  portion as sold (`serves: 1`).
- **floor**: nothing cheaper. **band**: where about 70% of a category's dishes sit.
  **ceiling**: the top for a single serving (gourmet kitchens, mutton or seafood, loaded versions).
- What pushes a price up, in this order: protein (veg < egg < paneer < chicken < mutton and
  seafood), then size (half, full, for two, family), then a premium kitchen (×1.3 to ×1.4).
- A portion for two costs 1.7 to 1.9 times the single price, never 2 times. A combo costs less than
  buying its parts separately.
- Prices end in 9 from ₹49 up (49, 79, 149, 199).

## Brackets (menu price, ₹, one person)

| Category (`kind`) | Floor | Typical 70% | Ceiling | Pushes it up |
|---|---|---|---|---|
| burger | 49 | 100–220 | 500 | paneer +30, chicken +40, lamb +130, cheese or double patty +40, meal +80 |
| pizza (regular, for one) | 99 | 149–349 | 699 | paneer +40, chicken +60, cheese burst +70; medium ×1.8, large ×2.5 |
| biryani (single or half) | 129 | 169–329 | 499 | chicken +70, mutton +160; full ×1.8, handi ×3.2 |
| thali | 99 | 129–259 | 449 | non-veg +80; sadya or premium ×1.4 |
| dosa | 49 | 69–149 | 249 | ghee or benne +20, paneer or cheese +40 |
| idli / uttapam / vada | 39 / 69 / 30 | 49–109 / 79–149 / 40–89 | 179 / 199 / 149 | vada combo +30, cheese +30 |
| momos (8 pcs) | 59 | 89–189 | 329 | paneer +30, chicken +40, pork +70, fried +20, 12 pcs ×1.4 |
| roll | 59 | 89–199 | 349 | egg +20, paneer +40, chicken +50, mutton +110 |
| chinese_other / manchurian | 119 / 109 | 159–279 / 139–229 | 449 / 349 | paneer +30, chicken +50, prawn +120 |
| noodles / fried_rice | 99 | 129–229 | 399 | egg +20, chicken +50, prawn +110; for two ×1.8 |
| curry (North Indian, half) | 119 | 159–299 | 499 | paneer +30, chicken +60, mutton +150; full ×1.7 |
| dal / rice | 89 / 49 | 119–199 / 79–149 | 299 / 249 | dal makhani +40, ghee +20 |
| bread | 20 | 30–79 | 179 | butter +10, garlic or cheese +30, kulcha with chole +80 |
| kebab (6 pcs) | 129 | 179–329 | 549 | chicken +60, mutton or fish +150; platter for two ×1.9 |
| bowl / pasta / salad | 119 / 129 / 99 | 149–249 / 169–279 / 149–249 | 399 / 449 / 399 | chicken +50, prawn +110 |
| sandwich / egg / hot_dog | 59 / 59 / 69 | 99–199 / 89–179 / 99–179 | 349 / 279 / 279 | chicken +30 to +50 |
| soup | 69 | 99–179 | 299 | chicken +30, seafood +70 |
| snack / chaat | 30 | 49–129 / 49–119 | 229 / 199 | plate for three ×2 |
| fried_chicken / dry_fry | 99 / 129 | 149–279 / 179–329 | 499 | bucket ×2.2, prawn +140 |
| dumpling / sushi | 119 / 179 | 149–249 / 229–449 | 399 / 899 | prawn +90, salmon +100 (sushi is niche and may sit above ₹200) |
| dessert_other (Indian sweets) | 30 | 59–159 | 299 | box or 500 g ×3, kesar or dry fruit +40 |
| pastry / brownie / cheesecake slice | 49 / 69 / 129 | 79–149 / 89–179 / 159–279 | 199 / 299 / 399 | sizzling +80 |
| cake (slice or jar) | 79 | 119–249 | 399 | 500 g ₹449–699, 1 kg ₹799–1,299 (family) |
| ice_cream / gelato / sorbet / kulfi | 49 / 79 / 69 / 39 | 69–149 / 99–199 / 89–169 / 59–129 | 249 / 299 / 249 / 199 | 2 scoops ×1.7; 500 ml tub ₹249–549 |
| sundae / waffle | 99 / 69 | 129–249 / 99–199 | 349 / 299 | loaded +50 |
| drink | 20 | 39–129 | 199 | chai ₹20–49, lassi ₹49–99, cold coffee ₹99–179 |
| shake | 79 | 109–199 | 279 | premium +40 |

Overlays (they match on `course` and `serves` and override the band for that category):

| Overlay | Match | Floor | Typical | Ceiling |
|---|---|---|---|---|
| combo_for_1 | course combo, serves 1 | 99 | 149–279 | 449 |
| for_two | serves 2 | 199 | 279–549 | 899 |
| family_pack | serves 3+ | 399 | 549–999 | 1,799 |

`other` (11,449 dishes, median ₹220) is not a category. Werner should re-tag these dishes to a real
`kind` before pricing them. Until then, price mains like `curry`, and price sides such as raita at ₹40–89.

## Current vs proposed (median, single serving)

Burgers today: 2,249 dishes, median ₹250, p90 ₹360, max ₹1,400. Only 38% sit in ₹100–220.
Proposed median: **₹159**. Other large gaps: pizza ₹450 → ~₹249, biryani ₹420 → ~₹229, momos
₹230 → ~₹139, curry ₹280 → ~₹219, noodles ₹260 → ~₹169, pasta ₹320 → ~₹219. The full current table is
in the JSON (`current`).

## Fees and all-in (see `services/orders/src/pricing.ts`)

All-in = menu price + packaging (set per restaurant, ₹5–30, median ₹15) + delivery (₹25 up to 3 km,
plus ₹8 for each extra km) + 5% GST on food and packaging + 18% GST on delivery. The platform fee is
₹0. These fees are realistic for Bengaluru, so keep them.

| Order | Packaging | Distance | All-in |
|---|---|---|---|
| ₹140 burger | 10 | 2 km | ₹188 |
| ₹160 burger | 10 | 2 km | ₹209 |
| ₹180 burger | 15 | 2 km | ₹235 |
| ₹180 burger | 15 | 5 km | ₹253 |

So a typical single burger lands at about ₹190 to ₹210 all-in, close to ₹200. Fees add about ₹45 to
₹55 to one item. A ₹180 burger only reaches about ₹260 at more than 5 km. Packaging should follow
the box: ₹5–10 for single-box items (burger, roll, dosa, momos, drinks), ₹15–20 for curry, biryani
and thali, and ₹25–30 only for family packs. Packaging should never be more than 10% of the
cheapest main on the menu.

## Open: needs a decision (Steve, with Sam)

When a customer says "under ₹200", **match on the menu price and show the all-in price as a
fact** ("₹179 · ₹226 all-in"). People budget from the menu price. If we match on the all-in price,
almost every single-item ₹200 request misses by ₹30 to ₹50, and the assistant ends up saying "72
rupees over", which is the dead end Sahil hit.
