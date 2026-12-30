# Genie r37: two mood sets for "What are you in the mood for?"

Owner: José Andrés (food adviser). Status: **proposal only. Nothing changes in the app until Sahil picks.**
Follows `genie-r36-voice-and-openers.md`. Sahil's rule this round: chips are **moods**, not dish types. So r36 Set A
(Biryani, Dosa...) is out, and so is anything that names a cuisine.

**Data.** `services/orders/seed/restaurants.json`: 148 kitchens, 12,199 dishes, all `available: true`. The generated
1-lakh menu (`seed/recipes/menu-1-lakh.json`) is not what the demo serves, so I didn't count it. Delivery time is
the app's formula (`services/orders/src/pricing.ts`: prep + 4 min per km + 5, top of range = +10), measured from the
demo customer's address in Koramangala. The demo customer is **veg**, so there's a veg column too.

Columns: **Dishes** = matches · **Kitchens** = distinct restaurants · **4+** = rated 4.0 or more · **≤₹200** = menu price ·
**Veg 4+** = veg and rated 4+ · **≤40 min** = arrives within 40 min (top of range).

---

## Today's set (for comparison)
**Something light · Comfort food · Spicy · Quick, under 25 min · A treat** (+ "Surprise me" in the brief)

| Chip | Rule | Dishes | Kitchens | 4+ | ≤₹200 | Veg 4+ | ≤40 min |
|---|---|---|---|---|---|---|---|
| Something light | tag `light` | 1,435 | 129 | 1,144 | 1,233 | 896 | 1,152 |
| Comfort food | tag `comfort` | 1,489 | 129 | 1,201 | 1,035 | 846 | 1,013 |
| Spicy | `spiceLevel` ≥ 3 | 1,137 | 92 | 906 | 619 | 419 | 759 |
| Quick, under 25 min | ETA top ≤ 25 | **0** | 0 | 0 | 0 | 0 | 0 |
| A treat | `course` = dessert | 3,364 | 134 | 2,749 | 2,215 | 2,286 | 2,679 |

The problem hasn't changed: "Quick" makes a promise we can't keep, because the fastest dish's range tops out at 26 minutes.
It's also a delivery time, not a mood.

---

## Set A: "How hungry are you?"
**Really hungry · Just a bite · Light & fresh · Comfort · Something sweet · Surprise me**

| Chip | Exact rule | Dishes | Kitchens | 4+ | ≤₹200 | Veg 4+ | ≤40 min |
|---|---|---|---|---|---|---|---|
| Really hungry | `kind` in {thali, biryani, combo, bowl, curry, dal, rice, fried_rice} AND `course` not in {starter, dessert, drink, side, bread} AND no tag `light` | 1,359 | 116 | 1,104 | 561 | 525 | 645 |
| Just a bite | `course` = starter OR `kind` in {snack, chaat, roll, momos, sandwich, vada, idli, dumpling, kebab, dry_fry, manchurian, hot_dog}; never dessert/drink/side/bread | 2,266 | 121 | 1,826 | 1,682 | 1,045 | 1,809 |
| Light & fresh | tag `light` OR `kind` in {salad, soup}; not dessert/drink/side/bread | 1,773 | 118 | 1,422 | 1,126 | 985 | 1,472 |
| Comfort | tag `comfort`; not drink/side/bread | 1,437 | 129 | 1,158 | 983 | 804 | 987 |
| Something sweet | `course` = dessert | 3,364 | 134 | 2,749 | 2,215 | 2,286 | 2,679 |
| Surprise me | `rating` ≥ 4.5 AND `course` in {main, rice, combo, starter}, ranked by `ordersThisWeek` | 2,330 | 127 | 2,330 | 1,359 | 1,465 | 1,814 |

**Who it serves:** the person who knows how hungry they are but not what they want, which is most people at 8 pm.
**Why it beats today's set:** in India, hunger comes in sizes: a proper meal, or something to munch. "Really hungry"
and "Just a bite" are two answers today's set can't give, so a customer who taps "Comfort food" for a quick nibble
gets a biryani. And "Quick" is gone.
**Food-truth watch:** "Just a bite" is almost half momos (1,031 of 2,266). Show a mix of kinds on the first screen
(no more than 2 of the same kind), or the chip will read as "momos". "Really hungry" is mostly biryani (530); same fix.

## Set B: "What are you craving?"
**Fiery · Feeling healthy · Home-style · Sharing · Sweet tooth · Surprise me**

| Chip | Exact rule | Dishes | Kitchens | 4+ | ≤₹200 | Veg 4+ | ≤40 min |
|---|---|---|---|---|---|---|---|
| Fiery | `spiceLevel` ≥ 3 | 1,137 | 92 | 906 | 619 | 419 | 759 |
| Feeling healthy | tag `light` OR `high_fibre` OR `kind` in {salad, soup}; not dessert/drink/side/bread; `kind` not pizza/burger/fried_chicken | 1,870 | 116 | 1,494 | 1,227 | 1,067 | 1,560 |
| Home-style | `course` in {main, rice, combo} AND `kind` in {thali, dal, curry, rice} (dal khichdi, curd rice, Bihari thali, egg curry) | 530 | 91 | 420 | 288 | 273 | 233 |
| Sharing | tag `party` OR `serves` ≥ 2; not drink/side/bread | 2,727 | 137 | 2,215 | 612 | 1,516 | 1,940 |
| Sweet tooth | `course` = dessert | 3,364 | 134 | 2,749 | 2,215 | 2,286 | 2,679 |
| Surprise me | as in Set A | 2,330 | 127 | 2,330 | 1,359 | 1,465 | 1,814 |

**Who it serves:** the craver. "Ghar ka khana" (home food) and "kuch teekha" (something spicy) are how people talk about
food here. "Sharing" serves the friends-or-family order that today's set ignores.
**Why it beats today's set:** every chip is a feeling with a clear food answer. "Home-style" is the honest version of
"Comfort food" (dal-chawal, not pizza). "Sharing" brings up the "for two" dishes on purpose, instead of
passing them off as cheap singles.
**Food-truth watch:** "Home-style" is the smallest pool (530 dishes, 233 within 40 min), but that's still plenty. "Sharing"
is mostly over ₹200, which is right for a group order, so Genie must say "it's for two" aloud. "Fiery" for our veg demo
customer leaves 419 veg 4+ dishes, so it still works.

---

## My recommendation
**Set A.** "How hungry are you?" is the question people are really answering when they open a food app at mealtime.
Every chip leads to hundreds of real, well-rated dishes, and none of them promises a time. Today's set should go, if
only because "Quick, under 25 min" matches zero dishes at the demo address. Set B is a good second choice, and its
"Home-style" and "Sharing" chips would make strong follow-up chips after Set A.

Nothing in the app changes until Sahil decides.
