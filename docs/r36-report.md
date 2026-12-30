# Genie round 36 — report

Version 36.0. Branch genie/r36-memory. Decision record: docs/decisions/0032-genie-order-memory-and-options.md.

## Results
| Test set | Chats | Replies passing |
|---|---|---|
| Sahil's acceptance tests A–G | 4/4 | 12/12 |
| Practice variants (150) | 150/150 | 546/546 |
| Sealed variants (40, unseen by fixers) | 39/40 | 139/140 (one unclear-speech line not asked as a question) |
| Earlier wish sets: dev / real / qty / sealed 75 | | 95.9% / 100% / 98.7% / 97.5% |

Wrong orders 0 and broken diet or allergy 0 on every set. Agent tests 663/663, web tests 121/121,
safety 145/145, false yes 0, all journey sets 0 failures (rules and model).

## Transcript of Sahil's chats on the new Genie (probe, 6 cards)
```
=====
C: lunch   (219 ms)
A: Lunch, nice. A biryani, a thali or a rice bowl?
   ask: Lunch, nice. A biryani, a thali or a rice bowl? [Biryani→"biryani" | Thali→"thali" | Rice bowl→"rice bowl"]
   chips: Biryani | Thali | Rice bowl
C: thali   (77 ms)
A: The Veg Meals Tamil Style is a good pick: it had 187 orders this week, and it comes to ₹228 in total, nothing with shellfish. The Gujarati Thali is close behind, and the rest are on screen. Shall I get it?
   [PICK] Veg Meals Tamil Style · Madurai Mess · ₹228 · 37 min · m75
   chips: Order this | Something else
C: under 200, 4 plus rated, under 30 minutes   (37 ms)
A: No thali under ₹200 in total, rated 4-plus and within half an hour right now. The closest is the Chettinad Veg Meals, at ₹218 in total, ₹18 over your ₹200. Want that, or should I look at something else under ₹200 in total?
   [PICK] Chettinad Veg Meals · Udupi Krishna Tiffins · ₹218 · 30 min · m35
   chips: Order this | Something else
C: I asked for a thali   (29 ms)
A: My mistake, back to thali, but still no thali under ₹200 in total, rated 4-plus and within half an hour right now. The Mini Meals is the next closest, at ₹218 in total, ₹18 over your ₹200. Want that, or shall I raise the budget a bit?
   [PICK] Mini Meals · Vinayaka Darshini · ₹218 · 30 min · m35
   chips: Order this | Something else
C: okay, up to 350   (40 ms)
A: These are all under ₹350 in total, rated 4-plus and within half an hour. The Udupi South Indian Meals is the pick, it's ₹228 in total, well inside your budget; the rest are on screen. Shall I get it?
   [PICK] Udupi South Indian Meals · Udupi Krishna Tiffins · ₹228 · 30 min · m60
   chips: Order this | Something else
=====
C: lunch   (29 ms)
A: Lunch, nice. A biryani, a thali or a rice bowl?
   ask: Lunch, nice. A biryani, a thali or a rice bowl? [Biryani→"biryani" | Thali→"thali" | Rice bowl→"rice bowl"]
   chips: Biryani | Thali | Rice bowl
C: anything apart from wrap, thali or rice bowl? broader categories   (26 ms)
A: Here's what's cooking: South Indian, North Indian, Chinese and more on screen. What sounds good?
   ask: Here's what's cooking: South Indian, North Indian, Chinese and more on screen. What sounds good? [South Indian→"South Indian" | North Indian→"North Indian" | Chinese→"Chinese" | Snacks→"Snacks" | Italian→"Italian" | Seafood→"Seafood"]
C: more options   (15 ms)
A: Plenty more: Mughlai, Punjabi and Tibetan. The full list is on screen.
   ask: Plenty more: Mughlai, Punjabi and Tibetan. The full list is on screen. [Mughlai→"Mughlai" | Punjabi→"Punjabi" | Tibetan→"Tibetan" | Karnataka→"Karnataka" | Gujarati→"Gujarati" | Asian→"Asian"]
=====
C: thali   (54 ms)
A: The Veg Meals Tamil Style is a good pick: it had 187 orders this week, and it comes to ₹228 in total, nothing with shellfish. The Gujarati Thali is close behind, and the rest are on screen. Shall I get it?
   [PICK] Veg Meals Tamil Style · Madurai Mess · ₹228 · 37 min · m75
   chips: Order this | Something else
C: under 200, 4 plus rated, under 30 minutes   (27 ms)
A: No thali under ₹200 in total, rated 4-plus and within half an hour right now. The closest is the Chettinad Veg Meals, at ₹218 in total, ₹18 over your ₹200. Want that, or should I look at something else under ₹200 in total?
   [PICK] Chettinad Veg Meals · Udupi Krishna Tiffins · ₹218 · 30 min · m35
   chips: Order this | Something else
C: forget that, I want a dosa   (83 ms)
A: Dosa it is, and these fit under ₹200 in total, rated 4-plus and within half an hour. Keep those filters?
   [PICK] Jain Benne Masala Rava Dosa · Vinayaka Darshini · ₹165 · 30 min · m60
   chips: Keep them | Drop them
=====
C: umm the uh thing with the   (1 ms)
A: Sorry, I didn't catch that. Is there a dish in mind, or shall I suggest some?
   chips: Biryani | Something light
=====
C: show me broader categories, not dishes   (18 ms)
A: Here's what's cooking: South Indian, North Indian, Chinese and more on screen. What sounds good?
   ask: Here's what's cooking: South Indian, North Indian, Chinese and more on screen. What sounds good? [South Indian→"South Indian" | North Indian→"North Indian" | Chinese→"Chinese" | Snacks→"Snacks" | Italian→"Italian" | Seafood→"Seafood"]
=====
C: lunch   (21 ms)
A: Lunch, nice. A biryani, a thali or a rice bowl?
   ask: Lunch, nice. A biryani, a thali or a rice bowl? [Biryani→"biryani" | Thali→"thali" | Rice bowl→"rice bowl"]
   chips: Biryani | Thali | Rice bowl
C: something else   (15 ms)
A: Here's what's cooking: South Indian, North Indian, Chinese and more on screen. What sounds good?
   ask: Here's what's cooking: South Indian, North Indian, Chinese and more on screen. What sounds good? [South Indian→"South Indian" | North Indian→"North Indian" | Chinese→"Chinese" | Snacks→"Snacks" | Italian→"Italian" | Seafood→"Seafood"]
C: something else   (14 ms)
A: We've got South Indian, North Indian, Chinese and others on screen. Pick one, or say surprise me.
   ask: We've got South Indian, North Indian, Chinese and others on screen. Pick one, or say surprise me. [South Indian→"South Indian" | North Indian→"North Indian" | Chinese→"Chinese" | Snacks→"Snacks" | Italian→"Italian" | Seafood→"Seafood"]
=====
C: biryani   (51 ms)
A: The Malabar Veg Biryani Mini is a good pick: it had 336 orders this week, and it comes to ₹197 in total, nothing with shellfish. The Chettinad Chicken Biryani Mini is close behind, and the rest are on screen. Shall I get it?
   [PICK] Malabar Veg Biryani Mini · Kappa & Karimeen · ₹197 · 46 min · m60
   chips: Order this | Something else
C: more options   (49 ms)
A: A few more: the Kappa Biryani with Beef, it had 265 orders this week, and the Mutton Biryani, with the rest on screen. How does that sound?
   [PICK] Kappa Biryani with Beef · Kappa & Karimeen · ₹333 · 46 min · m75
   chips: Order this | Something else
C: more options   (46 ms)
A: Here's another lot. The Malabar Chicken Biryani Mini is the pick of these, it had 233 orders this week. Shall I get it?
   [PICK] Malabar Chicken Biryani Mini · Kappa & Karimeen · ₹239 · 46 min · m60
   chips: Order this | Something else
=====
C: write me a song about my mom   (31 ms)
A: I'm better at finding food than writing songs. Hungry?
   chips: Lunch ideas | Something light | The usual
```
