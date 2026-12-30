# Genie r36: opening chips and the friendly-waiter wording bank

Owner: José Andrés (food adviser). Status: **proposal. The chips do not change until Sahil approves.**
Data: `services/orders/seed/restaurants.json` (148 kitchens, 12,199 dishes you can order now). Delivery times are
estimated for the demo customer in Koramangala, using the app's own formula (kitchen prep + 4 min per km + 5, top of the range).

---

## Part 1. Opening chips for "What are you in the mood for?"

### Today's set
**Comfort food · Something light · Spicy · Something quick · A treat · Surprise me**

| Chip | Real dishes | Kitchens | Rated 4+ | Up to ₹200 |
|---|---|---|---|---|
| Comfort food | 1,489 | 129 | 1,201 | 1,035 |
| Something light | 1,435 | 129 | 1,144 | 1,233 |
| Spicy (spice 3+) | 1,137 | 92 | 906 | 619 |
| Something quick ("under 25 min") | **0** | 0 | 0 | 0 |
| A treat (desserts) | 3,492 | 135 | 2,859 | 2,335 |

What's wrong with it: "Comfort food" means dal-chawal to one person and pizza to another, so whatever we show feels
like a guess. "Something quick" is about time, not food, and **for our demo address it is a promise we can't keep**:
the fastest dish arrives in about 26 minutes, so nothing makes "under 25". Time should be something the customer
adds as a filter ("under 30 minutes"), not a mood.

### Set A: "Name the food"
**Biryani · Thali & meals · Dosa & idli · Chinese & momos · Pizza & burgers · Surprise me**

| Chip | Real dishes | Kitchens | Rated 4+ | Up to ₹200 |
|---|---|---|---|---|
| Biryani | 584 | 30 | 486 | 179 |
| Thali & meals (named thali, meals, bhojan, sadya) | 66 | 40 | 55 | 25 |
| Dosa & idli (with vada, uttapam) | 1,113 | 29 | 830 | 1,078 |
| Chinese & momos | 2,263 | 68 | 1,850 | 1,461 |
| Pizza & burgers | 1,697 | 50 | 1,361 | 630 |

**Who it serves:** the regular who already knows what they want. Indians order by dish name: "biryani manga lo".
**Why it beats today:** one tap gets you real food with no guessing, and these five cover most weeknight orders.
**Weakness:** there's no sweet and nothing light, so it suits dinner better than breakfast. And it answers "what do
you want?", not "what's your mood?".

### Set B: "The shape of the meal"
**A full meal · Light & healthy · Street food · Spicy · Something sweet · Surprise me**

| Chip | What it maps to in the data | Real dishes | Kitchens | Rated 4+ | Up to ₹200 |
|---|---|---|---|---|---|
| A full meal | thali, biryani, bowls, combos | 1,184 | 131 | 968 | 415 |
| Light & healthy | tag `light`, salads, soups | 2,081 | 129 | 1,676 | 1,430 |
| Street food | chaat, rolls, momos, snacks, vada, kebab | 1,479 | 105 | 1,196 | 1,256 |
| Spicy | spice level 3 or 4 | 1,137 | 92 | 906 | 619 |
| Something sweet | dessert course | 3,364 | 134 | 2,749 | 2,215 |

**Who it serves:** everyone, especially the hungry person who hasn't decided yet, which is exactly who taps a chip.
**Why it beats today:** every chip is food you can picture and none is vague. "Quick" goes away, so we never make a
time promise we can't keep. "A full meal" and "Street food" are how people in India actually split hunger: a proper
meal versus something to munch. Each chip leads straight to a category screen, so the customer is never stuck in a
loop of wrap, thali and rice bowl.
**Time-of-day swap (the code already does this):** before 11 am, "A full meal" becomes **Breakfast** (1,353 dishes, 88 kitchens).

### My recommendation
**Go with Set B.** It still answers "what are you in the mood for?", every chip has hundreds of real, well-rated
dishes behind it, and it drops the one chip ("quick, under 25 min") that is currently untrue. Don't throw Set A away:
it works as the "broader categories" screen that comes after a chip or after "something else".

---

## Part 2. Friendly-waiter wording bank

### Rules (from Sahil, plus three of mine)
1. One or two short sentences, then at most one question.
2. Say only the best 2 aloud. The rest are "on screen". Never read a count ("I found 14").
3. One reason per dish, taken from a real fact (see the reason list below). Never two ratings in one line.
4. Never say "Checking", "Just a moment" or "Show". Never start two replies in a row with the same words: rotate the
   variants and skip the one used last.
5. **Mine:** state the price the same way every time. "Comes to {total}" always means the all-in total with delivery
   and taxes. Never mix it with the dish price in the same conversation.
6. **Mine:** if a dish serves 2, say so aloud ("it's for two"). A ₹199 "Andhra Thali for Two" spoken as a cheap
   thali is a broken promise.
7. **Mine:** use the customer's own word for the dish. If they said "thali", say "thali", not "meal".

Placeholders: `{A}` `{B}` dish names · `{rA}` `{rB}` reasons · `{total}` all-in price · `{dish}` the dish they asked for
· `{filters}` the filters in spoken form ("under 200 and 4-plus") · `{kitchen}` restaurant · `{cat1..3}` category names
· `{x}` `{y}` two guesses.

### Reason phrasings, by data fact
Pick the strongest fact, in this order: it fits their filter, then popularity, then rating, then speed, then what's in it.

| Data fact | When to use it | English | Hinglish |
|---|---|---|---|
| `rating` ≥ 4.5 | top-rated in the list | "it's rated {rating}" | "{rating} rating hai" |
| `ordersThisWeek` (top in list) | most ordered | "it's the most ordered here this week" | "is hafte sabse zyada order hua hai" |
| `ratingCount` high | trust in a big number | "lots of people swear by it" | "bahut logon ka favourite hai" |
| `eta.maxMinutes` lowest | they asked for speed | "it's the quickest, about {eta} minutes" | "sabse jaldi aayega, lagbhag {eta} minute" |
| price fits the budget / lowest | they gave a budget | "it comes to {total}, well inside your budget" | "{total} mein ho jayega, budget mein" |
| `diet` veg / vegan / jain | they or their profile are veg | "it's fully veg" / "it's Jain, no onion or garlic" | "pura veg hai" / "Jain hai, bina pyaaz-lehsun" |
| `madeFrom` / description | the dish needs explaining | "it's {main thing}, with {side}" (e.g. "rice, dal and three sabzis") | "{main} ke saath {side} aata hai" |
| `serves` = 2 | always for "for two" | "it's for two" | "do logon ke liye hai" |
| `spiceLevel` 0 or 3+ | spice came up | "it's properly spicy" / "it's mild" | "achha teekha hai" / "bilkul mild hai" |

### (a) Presenting the top 2
English
1. "{A} and {B} look best. {A} {rA}. The rest are on screen."
2. "I'd go for {A}, {rA}. {B} is a close second. More on screen. Want {A}?"
3. "Two good ones: {A}, {rA}, and {B}, {rB}. The others are on screen."
4. "{A} is a good pick. {rA}, and it comes to {total}. Want that one?"
5. "Start with {A}, {rA}. If not, {B}. I've put the rest on screen."
6. "{A} stands out, {rA}. {B} is good too. Which one?"

Hinglish
1. "{A} aur {B} sabse acche lag rahe hain. {A} {rA}. Baaki screen pe hain."
2. "Main {A} lunga, {rA}. {B} bhi accha hai. {A} chalega?"
3. "Do acche options: {A}, {rA}, aur {B}, {rB}. Baaki screen pe dekh lo."
4. "{A} badhiya rahega. {rA}, aur {total} mein ho jayega. Le lein?"
5. "Pehle {A} dekho, {rA}. Nahi toh {B}. Baaki screen pe hai."
6. "{A} sabse accha hai, {rA}. {B} bhi theek hai. Kaunsa?"

### (b) Honest no-match, with the closest real option of the same dish
English
1. "No {dish} {filters} right now. The closest is {A} at {total}. Want that, or something else {filters}?"
2. "Nothing in {dish} fits {filters}, sorry. {A} comes nearest, {rA}. Shall I loosen one filter?"
3. "I couldn't find a {dish} {filters}. The nearest is {A}, {rA}. Take that, or try a different dish?"
4. "No luck with {dish} {filters}. {A} is the best match, at {total}. Want it?"
5. "That's a tight one. No {dish} {filters}. {A} is close, {rA}. Okay, or should I widen the search?"

Hinglish
1. "Abhi {filters} koi {dish} nahi hai. Sabse kareeb {A} hai, {total} ka. Woh chalega, ya {filters} kuch aur dekhun?"
2. "{filters} mein {dish} nahi mil raha, sorry. {A} sabse paas hai, {rA}. Ek filter thoda dheela karun?"
3. "{dish} {filters} nahi mila. Sabse kareeb {A} hai, {rA}. Yeh lena hai, ya koi aur dish?"
4. "{dish} {filters} abhi available nahi. Best match {A} hai, {total} ka. Le lein?"
5. "Yeh thoda mushkil hai. {filters} {dish} nahi hai. {A} kareeb hai, {rA}. Chalega, ya search badhaun?"

Example for Sahil's test A (true in today's data, if "thali" means only dishes named thali): "No thali gets here
within 30 minutes right now. The quickest good one is the Mini Maharashtrian Thali, about 34 minutes. Want that, or
something else under 30?"

### (c) Acknowledging a correction (keep the filters, search again, use different words from last time)
English
1. "Sorry, thali it is. Still {filters}."
2. "My mistake. Back to {dish}, same filters."
3. "Got it, you wanted {dish}. Here's what fits {filters}."
4. "You're right, {dish}. Let me fix that." (then the result line)
5. "Sorry about that. Only {dish} this time, {filters}."

Hinglish
1. "Sorry, {dish} hi dikhata hoon. {filters} wahi rahega."
2. "Galti meri. Wapas {dish}, same filters."
3. "Samajh gaya, {dish} chahiye tha. {filters} mein yeh hain."
4. "Haan, {dish}. Theek karta hoon." (then the result line)
5. "Maaf karna. Ab sirf {dish}, {filters}."

### (d) Showing categories
English
1. "Here's what's cooking: {cat1}, {cat2}, {cat3} and more on screen. What sounds good?"
2. "Plenty beyond that: {cat1}, {cat2}, {cat3}. The full list is on screen."
3. "How about {cat1} or {cat2}? There are more on screen."
4. "We've got {cat1}, {cat2}, {cat3} and others. Pick one, or say surprise me."
5. "Lots to choose from: {cat1}, {cat2}, {cat3}. Tap one on screen."

Hinglish
1. "{cat1}, {cat2}, {cat3}, aur bhi bahut kuch screen pe hai. Kya mann hai?"
2. "Aur bhi options hain: {cat1}, {cat2}, {cat3}. Poori list screen pe."
3. "{cat1} ya {cat2} kaisa rahega? Baaki screen pe hai."
4. "{cat1}, {cat2}, {cat3} sab hai. Ek chuno, ya bolo surprise me."
5. "Bahut kuch hai: {cat1}, {cat2}, {cat3}. Screen pe tap kar lo."

### (e) More options (always new dishes, same filters)
English
1. "A few more: {A}, {rA}, and {B}. Rest on screen."
2. "Here's another lot. {A} is the pick of these, {rA}."
3. "More {dish}, same filters. {A} and {B} look good."
4. "Fresh ones on screen. Try {A}, {rA}."
5. "That's the last of them {filters}. {A} is the best of this batch." (only when the list has run out)

Hinglish
1. "Kuch aur: {A}, {rA}, aur {B}. Baaki screen pe."
2. "Yeh naye options hain. Inmein {A} best hai, {rA}."
3. "Aur {dish}, same filters. {A} aur {B} acche hain."
4. "Naye options screen pe hain. {A} try karo, {rA}."
5. "{filters} mein bas itne hi the. Inmein {A} sabse accha hai."

### (f) Switching dish: ask whether to keep the old filters
English
1. "Dosa it is. Keep {filters}?"
2. "Switching to {dish}. Same {filters}, or start fresh?"
3. "Sure, {dish}. Should I keep {filters}?"
4. "{dish}, got it. Still {filters}?"
5. "Okay, {dish} now. Keep the old filters or drop them?"

Hinglish
1. "{dish} hi sahi. {filters} rakhun?"
2. "{dish} pe aa gaye. Wahi {filters}, ya naye sire se?"
3. "Theek hai, {dish}. {filters} rehne doon?"
4. "{dish}, done. {filters} abhi bhi?"
5. "Ok, ab {dish}. Purane filters rakhun ya hata doon?"

### (g) One short question when speech is unclear
English
1. "Sorry, did you mean {x} or {y}?"
2. "I didn't quite catch that. Was it {x}?"
3. "Did you mean other types of food, or more {dish}?"
4. "Sorry, one more time? A dish, or a price?"
5. "Just to be sure, {x}?"

Hinglish
1. "Sorry, {x} bola ya {y}?"
2. "Theek se sunai nahi diya. {x} tha?"
3. "Doosra khana dekhna hai, ya aur {dish}?"
4. "Ek baar phir bolo? Dish ya price?"
5. "Pakka, {x}?"

---

## Food-truth risks found in the data (need a decision before the demo)
1. **The "thali" label is loose.** 228 dishes carry the `thali` kind, but only 37 have "thali" in the name (66 if you
   count meals, bhojan and sadya). Chole Bhature, Rajma Chawal, Chow Chow Bath and Litti Chokha are all tagged thali.
   If someone asks for a thali and Genie offers Chole Bhature, that is the same "silent swap" Sahil complained about.
   **Fix:** a "thali" search should match only dishes named thali, meals, bhojan or sadya. (Engineering, via Steve.)
2. **"Under 200": the dish price or the total?** The Bihari Thali is ₹259 on the menu and ₹323 all-in. Sahil heard
   323. Under 200 by dish price, real thalis exist (North Indian Mini Thali 159 and rated 4.2, Udupi South Indian
   Meals 179 and rated 4.6). By total, almost none do. **I recommend the total**, because that's what the customer pays
   and what Genie says aloud. This needs Steve's call.
3. **"Quick, under 25 min" is untrue for the demo address.** The fastest dish takes about 26 minutes. Today's chip
   label promises something we can't deliver.
4. **"For two" dishes are mixed in with singles** (Andhra Thali for Two at ₹199, rated 4.9, looks like the best cheap
   thali). Rule 6 above covers what Genie says. The search should also rank them below single servings when the
   customer is ordering for one.
