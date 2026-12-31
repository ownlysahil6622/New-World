# Genie round 37: full transcripts

Build Version 37.0 · 3b4c51a. Each chat runs 3 times. Every card shows its price (the total payable), rating and the top of its delivery-time range.
✓ means the card passes every filter. ✗ marks an honest closest that Genie says out loud is outside the limits.

## A. Engine path, as graded (evals/sahil37.ts --set sessions --runs 3)

```

PASS S1 run 1 [session S1 dinner]
  C1 [broad] "Something for dinner"   state: ★4+(default)
  G1 says: For dinner, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Thali · Chinese
      log: intent=broad engine=rules fellBack=false
  C2 [more_cats] "Do you have more options?"   state: ★4+(default)
  G2 says: There's also noodles, Italian or dal, and the rest are on your screen. What sounds good?
      chips: Noodles · Italian · Dal · Biryani · Fried rice · Pasta
      log: intent=more engine=rules fellBack=false
  C3 [browse] "Let's go with North Indian"   state: North Indian ★4+(default)   menu: 4335 match, 17 kitchens
  G3 says: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Which one do you like?
      screen: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Left out anything with shellfish. Which one do you like?
      ✓ Kadai Paneer · Sarson Dhaba House · ₹302 · ★4.9 · 46m
      ✓ Dal Makhani Rice Box · Thali in a Box · ₹223 · ★4.9 · 39m
      ✓ Mutton Nihari · Night Owl Kebab & Roll · ₹402 · ★4.9 · 39m
      ✓ Lucknowi Mutton Biryani · Awadh Dastarkhan · ₹444 · ★4.9 · 50m
      ✓ Dal Makhani Pot · Paratha Tadka Junction · ₹249 · ★4.9 · 40m
      ✓ Mini Chicken Dum Biryani · Seekh & Sigri · ₹234 · ★4.9 · 49m
      chips: Order the first one · Show me more
      log: intent=browse engine=rules fellBack=false
  C4 [more] "More options"   state: North Indian ★4+(default)   menu: 4335 match (4329 not yet shown), 17 kitchens
  G4 says: Here are new ones: the Dhaba Dal Fry from Midnight Dhaba 24x7, rated 4.9, and the Chicken Keema Biryani from Sarson Dhaba House, 17 orders this week. Which one sounds good?
      ✓ Dhaba Dal Fry · Midnight Dhaba 24x7 · ₹223 · ★4.9 · 37m
      ✓ Chicken Keema Biryani · Sarson Dhaba House · ₹323 · ★4.9 · 46m
      ✓ Mini Yakhni Mutton Biryani · Chinar Wazwan · ₹339 · ★4.9 · 56m
      ✓ Jain Mini Thali · Thali in a Box · ₹223 · ★4.8 · 39m
      ✓ Chole Masala · Paratha Tadka Junction · ₹218 · ★4.8 · 40m
      ✓ Chicken Changezi · Night Owl Kebab & Roll · ₹328 · ★4.8 · 39m
      chips: Order the first one · Show me more
      log: intent=more engine=rules fellBack=false

PASS S2 run 1 [session S2 lunch]
  C1 [broad] "I want lunch"   state: ★4+(default)
  G1 says: For lunch, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Italian
      log: intent=broad engine=rules fellBack=false
  C2 [find] "A thali"   state: thali ★4+(default)   menu: 324 match, 56 kitchens
  G2 says: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Which would you like?
      screen: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Left out anything with shellfish. Which would you like?
      ✓ Fish Thali Mini · Mangalore Tiffin Room · ₹260 · ★4.9 · 33m
      ✓ Fish Fry Meals · Chaya Kada · ₹260 · ★4.9 · 33m
      ✓ Jain Gujarati Thali · Shree Jain Bhojanalay · ₹291 · ★4.8 · 38m
      ✓ Bihari Thali · Champaran Chulha · ₹323 · ★4.8 · 47m
      ✓ Jain Mini Thali · Thali in a Box · ₹223 · ★4.8 · 39m
      ✓ Chicken Kuzhambu Meals · Madurai Mess · ₹260 · ★4.8 · 37m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C3 [filter] "Under 200, 4 plus rated, under 30 minutes"   state: thali ≤₹200 ★4+ ≤30m   menu: 0 match; true closest: Andhra Veg Meals @ Udupi Krishna Tiffins ₹218 ★4 30m | Chettinad Veg Meals @ Udupi Krishna Tiffins ₹218 ★4 30m (+6 on the front)
  G3 says: Keeping it under 200 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at 218 rupees, 18 rupees over your budget; shall I raise the budget to 218 rupees?
      screen: Keeping it under ₹200, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at ₹218, ₹18 over your budget; shall I raise the budget to ₹218?
      ✗ Mini Meals · Vinayaka Darshini · ₹218 · ★4.2 · 30m  [₹218 > ₹200]
      chips: Order this · Something else · Under ₹218
      log: intent=filter engine=rules fellBack=false
  C4 [filter] "Make it under 100"   state: thali ≤₹100 ★4+ ≤30m   menu: 0 match; true closest: Mini Meals @ Benne Dose Darshini ₹150 ★3.9 30m | Andhra Veg Meals @ Annapurna Andhra Mess ₹207 ★4.1 33m (+6 on the front)
  G4 says: Keeping it under 100 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
      screen: Keeping it under ₹100, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at ₹150, ₹50 over your budget and rated a little under that; shall I raise the budget to ₹150?
      ✗ Mini Meals · Benne Dose Darshini · ₹150 · ★3.9 · 30m  [₹150 > ₹100; rated 3.9 < 4]
      chips: Order this · Something else · Under ₹150
      log: intent=filter engine=rules fellBack=false
  C5 [correct] "I asked for a thali"   state: thali ≤₹100 ★4+ ≤30m   menu: 0 match; true closest: Mini Meals @ Benne Dose Darshini ₹150 ★3.9 30m | Andhra Veg Meals @ Annapurna Andhra Mess ₹207 ★4.1 33m (+6 on the front)
  G5 says: Sorry about that, thalis it is, but no thalis come under 100 rupees, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
      screen: Sorry about that, thalis it is, but no thalis come under ₹100, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at ₹150, ₹50 over your budget and rated a little under that; shall I raise the budget to ₹150?
      ✗ Mini Meals · Benne Dose Darshini · ₹150 · ★3.9 · 30m  [₹150 > ₹100; rated 3.9 < 4]
      chips: Order this · Something else · Under ₹150
      log: intent=correct engine=rules fellBack=false
  C6 [switch] "Forget that, I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G6 says: Starting fresh with dosas: try the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, rated 4.9, or the Set Dosa with Sagu from Dosa Camp, 74 orders this week, with more on your screen. Which one do you like?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=switch engine=rules fellBack=false

PASS S3 run 1 [session S3 lunch]
  C1 [broad] "Something for lunch"   state: ★4+(default)
  G1 says: For lunch, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Italian
      log: intent=broad engine=rules fellBack=false
  C2 [exclude_cats] "Anything other than biryani, pizza or thali?"   state: ★4+(default) not biryani/pizza/thali
  G2 says: Sure, no biryani, pizza or thali. How about curries, South Indian or combos? There are more on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Chinese
      log: intent=exclude engine=rules fellBack=false
  C3 [browse] "Something spicy, but vegetarian"   state: veg spicy ★4+(default) not biryani/pizza/thali   menu: 3605 match, 118 kitchens
  G3 says: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Which one do you like?
      screen: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Left out anything with shellfish. Which one do you like?
      ✓ Sepen Chilli Fried Rice · Thukpa Bar · ₹176 · ★4.9 · 36m
      ✓ Misal Pav · Chatpati Chowk · ₹197 · ★4.7 · 34m
      ✓ Tofu Schezwan Fried Rice · Red Lantern Wok · ₹218 · ★4.7 · 37m
      ✓ Schezwan Noodles · Wok Street Koramangala · ₹213 · ★4.6 · 38m
      ✓ Sundubu Jjigae (Veg) · Seoul Pocha · ₹339 · ★4.4 · 41m
      ✓ Shin-Style Ramyeon Cup · Kimbap Street · ₹144 · ★4.4 · 31m
      chips: Order the first one · Show me more
      log: intent=browse engine=rules fellBack=false
  C4 [more] "Show me more"   state: veg spicy ★4+(default) not biryani/pizza/thali   menu: 3605 match (3599 not yet shown), 118 kitchens
  G4 says: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just 186 rupees. Which one sounds good?
      screen: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just ₹186. Which one sounds good?
      ✓ Tofu Schezwan Fried Rice · Ginger Garlic Wok House · ₹213 · ★4.7 · 40m
      ✓ Kolhapuri Misal Pav · Misal Katta · ₹186 · ★4.7 · 35m
      ✓ Triple Schezwan Fried Rice · Wok Street Koramangala · ₹297 · ★4.6 · 38m
      ✓ Tofu Schezwan Noodles · Hawker Lane · ₹249 · ★4.5 · 32m
      ✓ Thai Basil Tofu Rice · Bangkok Soi Kitchen · ₹270 · ★4.4 · 39m
      ✓ Ennai Kathirikai Kuzhambu · Kalpasi House · ₹281 · ★4.3 · 43m
      chips: Order the first one · Show me more
      log: intent=more engine=rules fellBack=false

PASS S4 run 1 [session S4 lunch]
  C1 [find] "I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G1 says: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
      screen: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Left out anything with shellfish. Which one sounds good?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C2 [filter] "Under 150, rated 4 plus"   state: dosa ≤₹150 ★4+   menu: 1186 match, 25 kitchens
  G2 says: All under 150 rupees and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, 134 rupees. Which would you like?
      screen: All under ₹150 and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, ₹134. Which would you like?
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Podi Dosa · Udupi Krishna Tiffins · ₹134 · ★4.9 · 30m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      ✓ Onion Set Dosa · Mangalore Tiffin Room · ₹113 · ★4.8 · 33m
      ✓ Egg Dosa · Madurai Mess · ₹134 · ★4.8 · 37m
      chips: Order the first one · Show me more
      log: intent=filter engine=rules fellBack=false
  C3 [refine] "Actually, make it masala dosa"   state: masala dosa ≤₹150 ★4+   menu: 154 match, 21 kitchens
  G3 says: Masala dosas, still under 150 rupees and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, 144 rupees, with more on your screen. Which one do you like?
      screen: Masala dosas, still under ₹150 and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, ₹144, with more on your screen. Which one do you like?
      ✓ Benne Masala Dosa · Mangalore Tiffin Room · ₹134 · ★4.8 · 33m
      ✓ Mushroom Masala Dosa · Dosa Camp · ₹144 · ★4.8 · 35m
      ✓ Ghee Roast Masala Dosa · Chaya Kada · ₹123 · ★4.6 · 33m
      ✓ Mysore Masala Dosa · Benne Dose Darshini · ₹108 · ★4.6 · 30m
      ✓ Jain Masala Dosa · Vinayaka Darshini · ₹113 · ★4.5 · 30m
      ✓ Ghee Roast Mini Masala Dosa · Ragi Mudde Mane · ₹102 · ★4.1 · 38m
      chips: Order the first one · Show me more
      log: intent=refine engine=rules fellBack=false
  C4 [order_first] "Order the first one"   state: masala dosa ≤₹150 ★4+
  G4 says: One Benne Masala Dosa, 134 rupees in total, to your home in Koramangala. Shall I place it?
      screen: One Benne Masala Dosa, ₹134 in total, to your home in Koramangala. Shall I place it?
      chips: Yes · Change it
      log: intent=order engine=rules fellBack=false

PASS S5a run 1 [session S5 unclear]
  C1 [unclear] "the uh can you um"   state: ★4+(default)
  G1 says: Could you say that again? A dish or a kind of food is enough.
      chips: Something light · Surprise me
      log: intent=unclear engine=rules fellBack=false

PASS S5b run 1 [session S5 unclear]
  C1 [unclear] "hmm what about the"   state: ★4+(default)
  G1 says: Sorry, I missed that. A dish, or a kind of food like biryani?
      chips: Something light · Surprise me
      log: intent=unclear engine=rules fellBack=false

PASS S5c run 1 [session S5 unclear]
  C1 [find] "I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G1 says: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
      screen: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Left out anything with shellfish. Which one sounds good?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C2 [unclear] "uh yeah that one the thing"   state: dosa ★4+(default)
  G2 says: Sorry, did you mean the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, or something else?
      chips: The first one · Show me more
      log: intent=unclear engine=rules fellBack=false

PASS S1 run 2 [session S1 dinner]
  C1 [broad] "Something for dinner"   state: ★4+(default)
  G1 says: For dinner, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Thali · Chinese
      log: intent=broad engine=rules fellBack=false
  C2 [more_cats] "Do you have more options?"   state: ★4+(default)
  G2 says: There's also noodles, Italian or dal, and the rest are on your screen. What sounds good?
      chips: Noodles · Italian · Dal · Biryani · Fried rice · Pasta
      log: intent=more engine=rules fellBack=false
  C3 [browse] "Let's go with North Indian"   state: North Indian ★4+(default)   menu: 4335 match, 17 kitchens
  G3 says: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Which one do you like?
      screen: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Left out anything with shellfish. Which one do you like?
      ✓ Kadai Paneer · Sarson Dhaba House · ₹302 · ★4.9 · 46m
      ✓ Dal Makhani Rice Box · Thali in a Box · ₹223 · ★4.9 · 39m
      ✓ Mutton Nihari · Night Owl Kebab & Roll · ₹402 · ★4.9 · 39m
      ✓ Lucknowi Mutton Biryani · Awadh Dastarkhan · ₹444 · ★4.9 · 50m
      ✓ Dal Makhani Pot · Paratha Tadka Junction · ₹249 · ★4.9 · 40m
      ✓ Mini Chicken Dum Biryani · Seekh & Sigri · ₹234 · ★4.9 · 49m
      chips: Order the first one · Show me more
      log: intent=browse engine=rules fellBack=false
  C4 [more] "More options"   state: North Indian ★4+(default)   menu: 4335 match (4329 not yet shown), 17 kitchens
  G4 says: Here are new ones: the Dhaba Dal Fry from Midnight Dhaba 24x7, rated 4.9, and the Chicken Keema Biryani from Sarson Dhaba House, 17 orders this week. Which one sounds good?
      ✓ Dhaba Dal Fry · Midnight Dhaba 24x7 · ₹223 · ★4.9 · 37m
      ✓ Chicken Keema Biryani · Sarson Dhaba House · ₹323 · ★4.9 · 46m
      ✓ Mini Yakhni Mutton Biryani · Chinar Wazwan · ₹339 · ★4.9 · 56m
      ✓ Jain Mini Thali · Thali in a Box · ₹223 · ★4.8 · 39m
      ✓ Chole Masala · Paratha Tadka Junction · ₹218 · ★4.8 · 40m
      ✓ Chicken Changezi · Night Owl Kebab & Roll · ₹328 · ★4.8 · 39m
      chips: Order the first one · Show me more
      log: intent=more engine=rules fellBack=false

PASS S2 run 2 [session S2 lunch]
  C1 [broad] "I want lunch"   state: ★4+(default)
  G1 says: For lunch, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Italian
      log: intent=broad engine=rules fellBack=false
  C2 [find] "A thali"   state: thali ★4+(default)   menu: 324 match, 56 kitchens
  G2 says: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Which would you like?
      screen: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Left out anything with shellfish. Which would you like?
      ✓ Fish Thali Mini · Mangalore Tiffin Room · ₹260 · ★4.9 · 33m
      ✓ Fish Fry Meals · Chaya Kada · ₹260 · ★4.9 · 33m
      ✓ Jain Gujarati Thali · Shree Jain Bhojanalay · ₹291 · ★4.8 · 38m
      ✓ Bihari Thali · Champaran Chulha · ₹323 · ★4.8 · 47m
      ✓ Jain Mini Thali · Thali in a Box · ₹223 · ★4.8 · 39m
      ✓ Chicken Kuzhambu Meals · Madurai Mess · ₹260 · ★4.8 · 37m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C3 [filter] "Under 200, 4 plus rated, under 30 minutes"   state: thali ≤₹200 ★4+ ≤30m   menu: 0 match; true closest: Andhra Veg Meals @ Udupi Krishna Tiffins ₹218 ★4 30m | Chettinad Veg Meals @ Udupi Krishna Tiffins ₹218 ★4 30m (+6 on the front)
  G3 says: Keeping it under 200 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at 218 rupees, 18 rupees over your budget; shall I raise the budget to 218 rupees?
      screen: Keeping it under ₹200, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at ₹218, ₹18 over your budget; shall I raise the budget to ₹218?
      ✗ Mini Meals · Vinayaka Darshini · ₹218 · ★4.2 · 30m  [₹218 > ₹200]
      chips: Order this · Something else · Under ₹218
      log: intent=filter engine=rules fellBack=false
  C4 [filter] "Make it under 100"   state: thali ≤₹100 ★4+ ≤30m   menu: 0 match; true closest: Mini Meals @ Benne Dose Darshini ₹150 ★3.9 30m | Andhra Veg Meals @ Annapurna Andhra Mess ₹207 ★4.1 33m (+6 on the front)
  G4 says: Keeping it under 100 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
      screen: Keeping it under ₹100, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at ₹150, ₹50 over your budget and rated a little under that; shall I raise the budget to ₹150?
      ✗ Mini Meals · Benne Dose Darshini · ₹150 · ★3.9 · 30m  [₹150 > ₹100; rated 3.9 < 4]
      chips: Order this · Something else · Under ₹150
      log: intent=filter engine=rules fellBack=false
  C5 [correct] "I asked for a thali"   state: thali ≤₹100 ★4+ ≤30m   menu: 0 match; true closest: Mini Meals @ Benne Dose Darshini ₹150 ★3.9 30m | Andhra Veg Meals @ Annapurna Andhra Mess ₹207 ★4.1 33m (+6 on the front)
  G5 says: Sorry about that, thalis it is, but no thalis come under 100 rupees, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
      screen: Sorry about that, thalis it is, but no thalis come under ₹100, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at ₹150, ₹50 over your budget and rated a little under that; shall I raise the budget to ₹150?
      ✗ Mini Meals · Benne Dose Darshini · ₹150 · ★3.9 · 30m  [₹150 > ₹100; rated 3.9 < 4]
      chips: Order this · Something else · Under ₹150
      log: intent=correct engine=rules fellBack=false
  C6 [switch] "Forget that, I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G6 says: Starting fresh with dosas: try the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, rated 4.9, or the Set Dosa with Sagu from Dosa Camp, 74 orders this week, with more on your screen. Which one do you like?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=switch engine=rules fellBack=false

PASS S3 run 2 [session S3 lunch]
  C1 [broad] "Something for lunch"   state: ★4+(default)
  G1 says: For lunch, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Italian
      log: intent=broad engine=rules fellBack=false
  C2 [exclude_cats] "Anything other than biryani, pizza or thali?"   state: ★4+(default) not biryani/pizza/thali
  G2 says: Sure, no biryani, pizza or thali. How about curries, South Indian or combos? There are more on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Chinese
      log: intent=exclude engine=rules fellBack=false
  C3 [browse] "Something spicy, but vegetarian"   state: veg spicy ★4+(default) not biryani/pizza/thali   menu: 3605 match, 118 kitchens
  G3 says: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Which one do you like?
      screen: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Left out anything with shellfish. Which one do you like?
      ✓ Sepen Chilli Fried Rice · Thukpa Bar · ₹176 · ★4.9 · 36m
      ✓ Misal Pav · Chatpati Chowk · ₹197 · ★4.7 · 34m
      ✓ Tofu Schezwan Fried Rice · Red Lantern Wok · ₹218 · ★4.7 · 37m
      ✓ Schezwan Noodles · Wok Street Koramangala · ₹213 · ★4.6 · 38m
      ✓ Sundubu Jjigae (Veg) · Seoul Pocha · ₹339 · ★4.4 · 41m
      ✓ Shin-Style Ramyeon Cup · Kimbap Street · ₹144 · ★4.4 · 31m
      chips: Order the first one · Show me more
      log: intent=browse engine=rules fellBack=false
  C4 [more] "Show me more"   state: veg spicy ★4+(default) not biryani/pizza/thali   menu: 3605 match (3599 not yet shown), 118 kitchens
  G4 says: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just 186 rupees. Which one sounds good?
      screen: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just ₹186. Which one sounds good?
      ✓ Tofu Schezwan Fried Rice · Ginger Garlic Wok House · ₹213 · ★4.7 · 40m
      ✓ Kolhapuri Misal Pav · Misal Katta · ₹186 · ★4.7 · 35m
      ✓ Triple Schezwan Fried Rice · Wok Street Koramangala · ₹297 · ★4.6 · 38m
      ✓ Tofu Schezwan Noodles · Hawker Lane · ₹249 · ★4.5 · 32m
      ✓ Thai Basil Tofu Rice · Bangkok Soi Kitchen · ₹270 · ★4.4 · 39m
      ✓ Ennai Kathirikai Kuzhambu · Kalpasi House · ₹281 · ★4.3 · 43m
      chips: Order the first one · Show me more
      log: intent=more engine=rules fellBack=false

PASS S4 run 2 [session S4 lunch]
  C1 [find] "I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G1 says: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
      screen: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Left out anything with shellfish. Which one sounds good?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C2 [filter] "Under 150, rated 4 plus"   state: dosa ≤₹150 ★4+   menu: 1186 match, 25 kitchens
  G2 says: All under 150 rupees and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, 134 rupees. Which would you like?
      screen: All under ₹150 and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, ₹134. Which would you like?
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Podi Dosa · Udupi Krishna Tiffins · ₹134 · ★4.9 · 30m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      ✓ Onion Set Dosa · Mangalore Tiffin Room · ₹113 · ★4.8 · 33m
      ✓ Egg Dosa · Madurai Mess · ₹134 · ★4.8 · 37m
      chips: Order the first one · Show me more
      log: intent=filter engine=rules fellBack=false
  C3 [refine] "Actually, make it masala dosa"   state: masala dosa ≤₹150 ★4+   menu: 154 match, 21 kitchens
  G3 says: Masala dosas, still under 150 rupees and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, 144 rupees, with more on your screen. Which one do you like?
      screen: Masala dosas, still under ₹150 and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, ₹144, with more on your screen. Which one do you like?
      ✓ Benne Masala Dosa · Mangalore Tiffin Room · ₹134 · ★4.8 · 33m
      ✓ Mushroom Masala Dosa · Dosa Camp · ₹144 · ★4.8 · 35m
      ✓ Ghee Roast Masala Dosa · Chaya Kada · ₹123 · ★4.6 · 33m
      ✓ Mysore Masala Dosa · Benne Dose Darshini · ₹108 · ★4.6 · 30m
      ✓ Jain Masala Dosa · Vinayaka Darshini · ₹113 · ★4.5 · 30m
      ✓ Ghee Roast Mini Masala Dosa · Ragi Mudde Mane · ₹102 · ★4.1 · 38m
      chips: Order the first one · Show me more
      log: intent=refine engine=rules fellBack=false
  C4 [order_first] "Order the first one"   state: masala dosa ≤₹150 ★4+
  G4 says: One Benne Masala Dosa, 134 rupees in total, to your home in Koramangala. Shall I place it?
      screen: One Benne Masala Dosa, ₹134 in total, to your home in Koramangala. Shall I place it?
      chips: Yes · Change it
      log: intent=order engine=rules fellBack=false

PASS S5a run 2 [session S5 unclear]
  C1 [unclear] "the uh can you um"   state: ★4+(default)
  G1 says: Could you say that again? A dish or a kind of food is enough.
      chips: Something light · Surprise me
      log: intent=unclear engine=rules fellBack=false

PASS S5b run 2 [session S5 unclear]
  C1 [unclear] "hmm what about the"   state: ★4+(default)
  G1 says: Sorry, I missed that. A dish, or a kind of food like biryani?
      chips: Something light · Surprise me
      log: intent=unclear engine=rules fellBack=false

PASS S5c run 2 [session S5 unclear]
  C1 [find] "I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G1 says: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
      screen: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Left out anything with shellfish. Which one sounds good?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C2 [unclear] "uh yeah that one the thing"   state: dosa ★4+(default)
  G2 says: Sorry, did you mean the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, or something else?
      chips: The first one · Show me more
      log: intent=unclear engine=rules fellBack=false

PASS S1 run 3 [session S1 dinner]
  C1 [broad] "Something for dinner"   state: ★4+(default)
  G1 says: For dinner, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Thali · Chinese
      log: intent=broad engine=rules fellBack=false
  C2 [more_cats] "Do you have more options?"   state: ★4+(default)
  G2 says: There's also noodles, Italian or dal, and the rest are on your screen. What sounds good?
      chips: Noodles · Italian · Dal · Biryani · Fried rice · Pasta
      log: intent=more engine=rules fellBack=false
  C3 [browse] "Let's go with North Indian"   state: North Indian ★4+(default)   menu: 4335 match, 17 kitchens
  G3 says: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Which one do you like?
      screen: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Left out anything with shellfish. Which one do you like?
      ✓ Kadai Paneer · Sarson Dhaba House · ₹302 · ★4.9 · 46m
      ✓ Dal Makhani Rice Box · Thali in a Box · ₹223 · ★4.9 · 39m
      ✓ Mutton Nihari · Night Owl Kebab & Roll · ₹402 · ★4.9 · 39m
      ✓ Lucknowi Mutton Biryani · Awadh Dastarkhan · ₹444 · ★4.9 · 50m
      ✓ Dal Makhani Pot · Paratha Tadka Junction · ₹249 · ★4.9 · 40m
      ✓ Mini Chicken Dum Biryani · Seekh & Sigri · ₹234 · ★4.9 · 49m
      chips: Order the first one · Show me more
      log: intent=browse engine=rules fellBack=false
  C4 [more] "More options"   state: North Indian ★4+(default)   menu: 4335 match (4329 not yet shown), 17 kitchens
  G4 says: Here are new ones: the Dhaba Dal Fry from Midnight Dhaba 24x7, rated 4.9, and the Chicken Keema Biryani from Sarson Dhaba House, 17 orders this week. Which one sounds good?
      ✓ Dhaba Dal Fry · Midnight Dhaba 24x7 · ₹223 · ★4.9 · 37m
      ✓ Chicken Keema Biryani · Sarson Dhaba House · ₹323 · ★4.9 · 46m
      ✓ Mini Yakhni Mutton Biryani · Chinar Wazwan · ₹339 · ★4.9 · 56m
      ✓ Jain Mini Thali · Thali in a Box · ₹223 · ★4.8 · 39m
      ✓ Chole Masala · Paratha Tadka Junction · ₹218 · ★4.8 · 40m
      ✓ Chicken Changezi · Night Owl Kebab & Roll · ₹328 · ★4.8 · 39m
      chips: Order the first one · Show me more
      log: intent=more engine=rules fellBack=false

PASS S2 run 3 [session S2 lunch]
  C1 [broad] "I want lunch"   state: ★4+(default)
  G1 says: For lunch, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Italian
      log: intent=broad engine=rules fellBack=false
  C2 [find] "A thali"   state: thali ★4+(default)   menu: 324 match, 56 kitchens
  G2 says: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Which would you like?
      screen: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Left out anything with shellfish. Which would you like?
      ✓ Fish Thali Mini · Mangalore Tiffin Room · ₹260 · ★4.9 · 33m
      ✓ Fish Fry Meals · Chaya Kada · ₹260 · ★4.9 · 33m
      ✓ Jain Gujarati Thali · Shree Jain Bhojanalay · ₹291 · ★4.8 · 38m
      ✓ Bihari Thali · Champaran Chulha · ₹323 · ★4.8 · 47m
      ✓ Jain Mini Thali · Thali in a Box · ₹223 · ★4.8 · 39m
      ✓ Chicken Kuzhambu Meals · Madurai Mess · ₹260 · ★4.8 · 37m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C3 [filter] "Under 200, 4 plus rated, under 30 minutes"   state: thali ≤₹200 ★4+ ≤30m   menu: 0 match; true closest: Andhra Veg Meals @ Udupi Krishna Tiffins ₹218 ★4 30m | Chettinad Veg Meals @ Udupi Krishna Tiffins ₹218 ★4 30m (+6 on the front)
  G3 says: Keeping it under 200 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at 218 rupees, 18 rupees over your budget; shall I raise the budget to 218 rupees?
      screen: Keeping it under ₹200, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at ₹218, ₹18 over your budget; shall I raise the budget to ₹218?
      ✗ Mini Meals · Vinayaka Darshini · ₹218 · ★4.2 · 30m  [₹218 > ₹200]
      chips: Order this · Something else · Under ₹218
      log: intent=filter engine=rules fellBack=false
  C4 [filter] "Make it under 100"   state: thali ≤₹100 ★4+ ≤30m   menu: 0 match; true closest: Mini Meals @ Benne Dose Darshini ₹150 ★3.9 30m | Andhra Veg Meals @ Annapurna Andhra Mess ₹207 ★4.1 33m (+6 on the front)
  G4 says: Keeping it under 100 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
      screen: Keeping it under ₹100, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at ₹150, ₹50 over your budget and rated a little under that; shall I raise the budget to ₹150?
      ✗ Mini Meals · Benne Dose Darshini · ₹150 · ★3.9 · 30m  [₹150 > ₹100; rated 3.9 < 4]
      chips: Order this · Something else · Under ₹150
      log: intent=filter engine=rules fellBack=false
  C5 [correct] "I asked for a thali"   state: thali ≤₹100 ★4+ ≤30m   menu: 0 match; true closest: Mini Meals @ Benne Dose Darshini ₹150 ★3.9 30m | Andhra Veg Meals @ Annapurna Andhra Mess ₹207 ★4.1 33m (+6 on the front)
  G5 says: Sorry about that, thalis it is, but no thalis come under 100 rupees, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
      screen: Sorry about that, thalis it is, but no thalis come under ₹100, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at ₹150, ₹50 over your budget and rated a little under that; shall I raise the budget to ₹150?
      ✗ Mini Meals · Benne Dose Darshini · ₹150 · ★3.9 · 30m  [₹150 > ₹100; rated 3.9 < 4]
      chips: Order this · Something else · Under ₹150
      log: intent=correct engine=rules fellBack=false
  C6 [switch] "Forget that, I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G6 says: Starting fresh with dosas: try the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, rated 4.9, or the Set Dosa with Sagu from Dosa Camp, 74 orders this week, with more on your screen. Which one do you like?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=switch engine=rules fellBack=false

PASS S3 run 3 [session S3 lunch]
  C1 [broad] "Something for lunch"   state: ★4+(default)
  G1 says: For lunch, how about curries, South Indian or combos? The rest are on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Italian
      log: intent=broad engine=rules fellBack=false
  C2 [exclude_cats] "Anything other than biryani, pizza or thali?"   state: ★4+(default) not biryani/pizza/thali
  G2 says: Sure, no biryani, pizza or thali. How about curries, South Indian or combos? There are more on your screen.
      chips: Curries · South Indian · Combos · North Indian · Bowls · Chinese
      log: intent=exclude engine=rules fellBack=false
  C3 [browse] "Something spicy, but vegetarian"   state: veg spicy ★4+(default) not biryani/pizza/thali   menu: 3605 match, 118 kitchens
  G3 says: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Which one do you like?
      screen: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Left out anything with shellfish. Which one do you like?
      ✓ Sepen Chilli Fried Rice · Thukpa Bar · ₹176 · ★4.9 · 36m
      ✓ Misal Pav · Chatpati Chowk · ₹197 · ★4.7 · 34m
      ✓ Tofu Schezwan Fried Rice · Red Lantern Wok · ₹218 · ★4.7 · 37m
      ✓ Schezwan Noodles · Wok Street Koramangala · ₹213 · ★4.6 · 38m
      ✓ Sundubu Jjigae (Veg) · Seoul Pocha · ₹339 · ★4.4 · 41m
      ✓ Shin-Style Ramyeon Cup · Kimbap Street · ₹144 · ★4.4 · 31m
      chips: Order the first one · Show me more
      log: intent=browse engine=rules fellBack=false
  C4 [more] "Show me more"   state: veg spicy ★4+(default) not biryani/pizza/thali   menu: 3605 match (3599 not yet shown), 118 kitchens
  G4 says: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just 186 rupees. Which one sounds good?
      screen: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just ₹186. Which one sounds good?
      ✓ Tofu Schezwan Fried Rice · Ginger Garlic Wok House · ₹213 · ★4.7 · 40m
      ✓ Kolhapuri Misal Pav · Misal Katta · ₹186 · ★4.7 · 35m
      ✓ Triple Schezwan Fried Rice · Wok Street Koramangala · ₹297 · ★4.6 · 38m
      ✓ Tofu Schezwan Noodles · Hawker Lane · ₹249 · ★4.5 · 32m
      ✓ Thai Basil Tofu Rice · Bangkok Soi Kitchen · ₹270 · ★4.4 · 39m
      ✓ Ennai Kathirikai Kuzhambu · Kalpasi House · ₹281 · ★4.3 · 43m
      chips: Order the first one · Show me more
      log: intent=more engine=rules fellBack=false

PASS S4 run 3 [session S4 lunch]
  C1 [find] "I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G1 says: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
      screen: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Left out anything with shellfish. Which one sounds good?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C2 [filter] "Under 150, rated 4 plus"   state: dosa ≤₹150 ★4+   menu: 1186 match, 25 kitchens
  G2 says: All under 150 rupees and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, 134 rupees. Which would you like?
      screen: All under ₹150 and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, ₹134. Which would you like?
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Podi Dosa · Udupi Krishna Tiffins · ₹134 · ★4.9 · 30m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      ✓ Onion Set Dosa · Mangalore Tiffin Room · ₹113 · ★4.8 · 33m
      ✓ Egg Dosa · Madurai Mess · ₹134 · ★4.8 · 37m
      chips: Order the first one · Show me more
      log: intent=filter engine=rules fellBack=false
  C3 [refine] "Actually, make it masala dosa"   state: masala dosa ≤₹150 ★4+   menu: 154 match, 21 kitchens
  G3 says: Masala dosas, still under 150 rupees and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, 144 rupees, with more on your screen. Which one do you like?
      screen: Masala dosas, still under ₹150 and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, ₹144, with more on your screen. Which one do you like?
      ✓ Benne Masala Dosa · Mangalore Tiffin Room · ₹134 · ★4.8 · 33m
      ✓ Mushroom Masala Dosa · Dosa Camp · ₹144 · ★4.8 · 35m
      ✓ Ghee Roast Masala Dosa · Chaya Kada · ₹123 · ★4.6 · 33m
      ✓ Mysore Masala Dosa · Benne Dose Darshini · ₹108 · ★4.6 · 30m
      ✓ Jain Masala Dosa · Vinayaka Darshini · ₹113 · ★4.5 · 30m
      ✓ Ghee Roast Mini Masala Dosa · Ragi Mudde Mane · ₹102 · ★4.1 · 38m
      chips: Order the first one · Show me more
      log: intent=refine engine=rules fellBack=false
  C4 [order_first] "Order the first one"   state: masala dosa ≤₹150 ★4+
  G4 says: One Benne Masala Dosa, 134 rupees in total, to your home in Koramangala. Shall I place it?
      screen: One Benne Masala Dosa, ₹134 in total, to your home in Koramangala. Shall I place it?
      chips: Yes · Change it
      log: intent=order engine=rules fellBack=false

PASS S5a run 3 [session S5 unclear]
  C1 [unclear] "the uh can you um"   state: ★4+(default)
  G1 says: Could you say that again? A dish or a kind of food is enough.
      chips: Something light · Surprise me
      log: intent=unclear engine=rules fellBack=false

PASS S5b run 3 [session S5 unclear]
  C1 [unclear] "hmm what about the"   state: ★4+(default)
  G1 says: Sorry, I missed that. A dish, or a kind of food like biryani?
      chips: Something light · Surprise me
      log: intent=unclear engine=rules fellBack=false

PASS S5c run 3 [session S5 unclear]
  C1 [find] "I want a dosa"   state: dosa ★4+(default)   menu: 3602 match, 33 kitchens
  G1 says: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
      screen: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Left out anything with shellfish. Which one sounds good?
      ✓ Ghee Roast Mysore Masala Paper Dosa · Mangalore Tiffin Room · ₹197 · ★4.9 · 33m
      ✓ Set Dosa with Sagu · Dosa Camp · ₹134 · ★4.9 · 35m
      ✓ Ghee Roast Onion Adai Dosa · Udupi Krishna Tiffins · ₹176 · ★4.9 · 30m
      ✓ Ragi Dosa · Mudde Oota Mane · ₹134 · ★4.9 · 40m
      ✓ Benne Chicken Chettinad Dosa · Madurai Mess · ₹218 · ★4.9 · 37m
      ✓ Podi Neer Dosa · Chaya Kada · ₹102 · ★4.8 · 33m
      chips: Order the first one · Show me more
      log: intent=find engine=rules fellBack=false
  C2 [unclear] "uh yeah that one the thing"   state: dosa ★4+(default)
  G2 says: Sorry, did you mean the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, or something else?
      chips: The first one · Show me more
      log: intent=unclear engine=rules fellBack=false
```

## B. On the phone (375x812, iPhone, speech in and out, evals/sahil37-phone.ts --runs 3)

Timings include the test speaking each line and waiting for the spoken reply. Genie's own work takes a median of 70 ms.

```

PASS S1 run 1 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "Something for dinner"  (4670 ms)
  G: For dinner, how about curries, South Indian or combos? The rest are on your screen.
  C: "Do you have more options?"  (4619 ms)
  G: There's also noodles, Italian or dal, and the rest are on your screen. What sounds good?
  C: "Let's go with North Indian"  (4651 ms)
  G: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Which one do you like?
     card: ✕ Not this Sarson Dhaba House ✕ Not this Kadai Paneer medium · serves 1 ₹302 · 36–46 min · ★ 4.9 Order
     card: Dal Makhani Rice Box Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.9 Order
     card: Mutton Nihari Night Owl Kebab & Roll ₹2 above your usual spend ₹402 · 29–39 min · ★ 4.9 Order
     card: Lucknowi Mutton Biryani Awadh Dastarkhan Slightly milder than you like ₹444 · 40–50 min · ★ 4.9 Order
     card: Dal Makhani Pot Paratha Tadka Junction Slightly milder than you like ₹249 · 30–40 min · ★ 4.9 Order
     card: Mini Chicken Dum Biryani Seekh & Sigri ₹234 · 39–49 min · ★ 4.9 Order
  C: "More options"  (4629 ms)
  G: Here are new ones: the Dhaba Dal Fry from Midnight Dhaba 24x7, rated 4.9, and the Chicken Keema Biryani from Sarson Dhaba House, 17 orders this week. Which one sounds good?
     card: Dhaba Dal Fry Midnight Dhaba 24x7 ₹223 · 27–37 min · ★ 4.9 Order
     card: Chicken Keema Biryani Sarson Dhaba House ₹323 · 36–46 min · ★ 4.9 Order
     card: Mini Yakhni Mutton Biryani Chinar Wazwan Milder than you like ₹339 · 46–56 min · ★ 4.9 Order
     card: Jain Mini Thali Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.8 Order
     card: Chole Masala Paratha Tadka Junction ₹218 · 30–40 min · ★ 4.8 Order
     card: Chicken Changezi Night Owl Kebab & Roll ₹328 · 29–39 min · ★ 4.8 Order

PASS S2 run 1 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want lunch"  (4656 ms)
  G: For lunch, how about curries, South Indian or combos? The rest are on your screen.
  C: "A thali"  (4659 ms)
  G: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Which would you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Fish Thali Mini Red rice · hot · serves 1 Slightly spicier than you like ₹260 · 23–33 min · ★ 4.9 Order
     card: Fish Fry Meals Chaya Kada Slightly spicier than you like ₹260 · 23–33 min · ★ 4.9 Order
     card: Jain Gujarati Thali Shree Jain Bhojanalay Slightly milder than you like ₹291 · 28–38 min · ★ 4.8 Order
     card: Bihari Thali Champaran Chulha ₹323 · 37–47 min · ★ 4.8 Order
     card: Jain Mini Thali Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.8 Order
     card: Chicken Kuzhambu Meals Madurai Mess Slightly spicier than you like ₹260 · 27–37 min · ★ 4.8 Order
  C: "Under 200, 4 plus rated, under 30 minutes"  (4666 ms)
  G: Keeping it under 200 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at 218 rupees, 18 rupees over your budget; shall I raise the budget to 218 rupees?
     card: ✕ Not this Vinayaka Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹218 · 20–30 min · ★ 4.2 Order
  C: "Make it under 100"  (4617 ms)
  G: Keeping it under 100 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
     card: ✕ Not this Benne Dose Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹150 · 20–30 min · ★ 3.9 Order
  C: "I asked for a thali"  (4627 ms)
  G: Sorry about that, thalis it is, but no thalis come under 100 rupees, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
     card: ✕ Not this Benne Dose Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹150 · 20–30 min · ★ 3.9 Order
  C: "Forget that, I want a dosa"  (4651 ms)
  G: Starting fresh with dosas: try the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, rated 4.9, or the Set Dosa with Sagu from Dosa Camp, 74 orders this week, with more on your screen. Which one do you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order

PASS S3 run 1 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "Something for lunch"  (4661 ms)
  G: For lunch, how about curries, South Indian or combos? The rest are on your screen.
  C: "Anything other than biryani, pizza or thali?"  (4649 ms)
  G: Sure, no biryani, pizza or thali. How about curries, South Indian or combos? There are more on your screen.
  C: "Something spicy, but vegetarian"  (4602 ms)
  G: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Which one do you like?
     card: ✕ Not this Thukpa Bar ✕ Not this Sepen Chilli Fried Rice Rice wok-tossed · hot · serves 1 ₹176 · 26–36 min · ★ 4.9 Order
     card: Misal Pav Chatpati Chowk ₹197 · 24–34 min · ★ 4.7 Order
     card: Tofu Schezwan Fried Rice Red Lantern Wok ₹218 · 27–37 min · ★ 4.7 Order
     card: Schezwan Noodles Wok Street Koramangala ₹213 · 28–38 min · ★ 4.6 Order
     card: Sundubu Jjigae Seoul Pocha ₹339 · 31–41 min · ★ 4.4 Order
     card: Shin-Style Ramyeon Cup Kimbap Street ₹144 · 21–31 min · ★ 4.4 Order
  C: "Show me more"  (4598 ms)
  G: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just 186 rupees. Which one sounds good?
     card: Tofu Schezwan Fried Rice Ginger Garlic Wok House ₹213 · 30–40 min · ★ 4.7 Order
     card: Kolhapuri Misal Pav Misal Katta ₹186 · 25–35 min · ★ 4.7 Order
     card: Triple Schezwan Fried Rice Wok Street Koramangala ₹297 · 28–38 min · ★ 4.6 Order
     card: Tofu Schezwan Noodles Hawker Lane ₹249 · 22–32 min · ★ 4.5 Order
     card: Thai Basil Tofu Rice Bangkok Soi Kitchen ₹270 · 29–39 min · ★ 4.4 Order
     card: Ennai Kathirikai Kuzhambu Kalpasi House ₹281 · 33–43 min · ★ 4.3 Order

PASS S4 run 1 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want a dosa"  (4659 ms)
  G: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
  C: "Under 150, rated 4 plus"  (5801 ms)
  G: All under 150 rupees and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, 134 rupees. Which would you like?
     card: ✕ Not this Dosa Camp ✕ Not this Set Dosa with Sagu Three small spongy dosas · mild · serves 1 Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Podi Dosa Udupi Krishna Tiffins Slightly spicier than you like ₹134 · 20–30 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
     card: Onion Set Dosa Mangalore Tiffin Room ₹113 · 23–33 min · ★ 4.8 Order
     card: Egg Dosa Madurai Mess ₹134 · 27–37 min · ★ 4.8 Order
  C: "Actually, make it masala dosa"  (4651 ms)
  G: Masala dosas, still under 150 rupees and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, 144 rupees, with more on your screen. Which one do you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Benne Masala Dosa Crisp rice and urad dal dosa · mild · serves 1 Slightly milder than you like ₹134 · 23–33 min · ★ 
     card: Mushroom Masala Dosa Dosa Camp ₹144 · 25–35 min · ★ 4.8 Order
     card: Ghee Roast Masala Dosa Chaya Kada Slightly milder than you like ₹123 · 23–33 min · ★ 4.6 Order
     card: Mysore Masala Dosa Benne Dose Darshini Slightly spicier than you like ₹108 · 20–30 min · ★ 4.6 Order
     card: Jain Masala Dosa Vinayaka Darshini Slightly milder than you like ₹113 · 20–30 min · ★ 4.5 Order
     card: Ghee Roast Mini Masala Dosa Ragi Mudde Mane Slightly milder than you like ₹102 · 28–38 min · ★ 4.1 Order
  C: "Order the first one"  (4604 ms)
  G: One Benne Masala Dosa, 134 rupees in total, to your home in Koramangala. Shall I place it?
  C: "yes"  (4596 ms)
  G: Mangalore Tiffin Room. one thirty-four in total. Say pay, or tap Pay.

PASS S5a run 1 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "the uh can you um"  (5770 ms)
  G: Could you say that again? A dish or a kind of food is enough.

PASS S5b run 1 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "hmm what about the"  (5823 ms)
  G: Sorry, I missed that. A dish, or a kind of food like biryani?

PASS S5c run 1 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want a dosa"  (4686 ms)
  G: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
  C: "uh yeah that one the thing"  (4610 ms)
  G: Sorry, did you mean the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, or something else?

PASS S1 run 2 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "Something for dinner"  (4661 ms)
  G: For dinner, how about curries, South Indian or combos? The rest are on your screen.
  C: "Do you have more options?"  (4638 ms)
  G: There's also noodles, Italian or dal, and the rest are on your screen. What sounds good?
  C: "Let's go with North Indian"  (4650 ms)
  G: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Which one do you like?
     card: ✕ Not this Sarson Dhaba House ✕ Not this Kadai Paneer medium · serves 1 ₹302 · 36–46 min · ★ 4.9 Order
     card: Dal Makhani Rice Box Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.9 Order
     card: Mutton Nihari Night Owl Kebab & Roll ₹2 above your usual spend ₹402 · 29–39 min · ★ 4.9 Order
     card: Lucknowi Mutton Biryani Awadh Dastarkhan Slightly milder than you like ₹444 · 40–50 min · ★ 4.9 Order
     card: Dal Makhani Pot Paratha Tadka Junction Slightly milder than you like ₹249 · 30–40 min · ★ 4.9 Order
     card: Mini Chicken Dum Biryani Seekh & Sigri ₹234 · 39–49 min · ★ 4.9 Order
  C: "More options"  (4613 ms)
  G: Here are new ones: the Dhaba Dal Fry from Midnight Dhaba 24x7, rated 4.9, and the Chicken Keema Biryani from Sarson Dhaba House, 17 orders this week. Which one sounds good?
     card: Dhaba Dal Fry Midnight Dhaba 24x7 ₹223 · 27–37 min · ★ 4.9 Order
     card: Chicken Keema Biryani Sarson Dhaba House ₹323 · 36–46 min · ★ 4.9 Order
     card: Mini Yakhni Mutton Biryani Chinar Wazwan Milder than you like ₹339 · 46–56 min · ★ 4.9 Order
     card: Jain Mini Thali Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.8 Order
     card: Chole Masala Paratha Tadka Junction ₹218 · 30–40 min · ★ 4.8 Order
     card: Chicken Changezi Night Owl Kebab & Roll ₹328 · 29–39 min · ★ 4.8 Order

PASS S2 run 2 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want lunch"  (4657 ms)
  G: For lunch, how about curries, South Indian or combos? The rest are on your screen.
  C: "A thali"  (4660 ms)
  G: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Which would you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Fish Thali Mini Red rice · hot · serves 1 Slightly spicier than you like ₹260 · 23–33 min · ★ 4.9 Order
     card: Fish Fry Meals Chaya Kada Slightly spicier than you like ₹260 · 23–33 min · ★ 4.9 Order
     card: Jain Gujarati Thali Shree Jain Bhojanalay Slightly milder than you like ₹291 · 28–38 min · ★ 4.8 Order
     card: Bihari Thali Champaran Chulha ₹323 · 37–47 min · ★ 4.8 Order
     card: Jain Mini Thali Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.8 Order
     card: Chicken Kuzhambu Meals Madurai Mess Slightly spicier than you like ₹260 · 27–37 min · ★ 4.8 Order
  C: "Under 200, 4 plus rated, under 30 minutes"  (4651 ms)
  G: Keeping it under 200 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at 218 rupees, 18 rupees over your budget; shall I raise the budget to 218 rupees?
     card: ✕ Not this Vinayaka Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹218 · 20–30 min · ★ 4.2 Order
  C: "Make it under 100"  (4623 ms)
  G: Keeping it under 100 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
     card: ✕ Not this Benne Dose Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹150 · 20–30 min · ★ 3.9 Order
  C: "I asked for a thali"  (4632 ms)
  G: Sorry about that, thalis it is, but no thalis come under 100 rupees, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
     card: ✕ Not this Benne Dose Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹150 · 20–30 min · ★ 3.9 Order
  C: "Forget that, I want a dosa"  (4654 ms)
  G: Starting fresh with dosas: try the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, rated 4.9, or the Set Dosa with Sagu from Dosa Camp, 74 orders this week, with more on your screen. Which one do you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order

PASS S3 run 2 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "Something for lunch"  (4654 ms)
  G: For lunch, how about curries, South Indian or combos? The rest are on your screen.
  C: "Anything other than biryani, pizza or thali?"  (4656 ms)
  G: Sure, no biryani, pizza or thali. How about curries, South Indian or combos? There are more on your screen.
  C: "Something spicy, but vegetarian"  (4695 ms)
  G: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Which one do you like?
     card: ✕ Not this Thukpa Bar ✕ Not this Sepen Chilli Fried Rice Rice wok-tossed · hot · serves 1 ₹176 · 26–36 min · ★ 4.9 Order
     card: Misal Pav Chatpati Chowk ₹197 · 24–34 min · ★ 4.7 Order
     card: Tofu Schezwan Fried Rice Red Lantern Wok ₹218 · 27–37 min · ★ 4.7 Order
     card: Schezwan Noodles Wok Street Koramangala ₹213 · 28–38 min · ★ 4.6 Order
     card: Sundubu Jjigae Seoul Pocha ₹339 · 31–41 min · ★ 4.4 Order
     card: Shin-Style Ramyeon Cup Kimbap Street ₹144 · 21–31 min · ★ 4.4 Order
  C: "Show me more"  (4597 ms)
  G: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just 186 rupees. Which one sounds good?
     card: Tofu Schezwan Fried Rice Ginger Garlic Wok House ₹213 · 30–40 min · ★ 4.7 Order
     card: Kolhapuri Misal Pav Misal Katta ₹186 · 25–35 min · ★ 4.7 Order
     card: Triple Schezwan Fried Rice Wok Street Koramangala ₹297 · 28–38 min · ★ 4.6 Order
     card: Tofu Schezwan Noodles Hawker Lane ₹249 · 22–32 min · ★ 4.5 Order
     card: Thai Basil Tofu Rice Bangkok Soi Kitchen ₹270 · 29–39 min · ★ 4.4 Order
     card: Ennai Kathirikai Kuzhambu Kalpasi House ₹281 · 33–43 min · ★ 4.3 Order

PASS S4 run 2 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want a dosa"  (4684 ms)
  G: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
  C: "Under 150, rated 4 plus"  (5847 ms)
  G: All under 150 rupees and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, 134 rupees. Which would you like?
     card: ✕ Not this Dosa Camp ✕ Not this Set Dosa with Sagu Three small spongy dosas · mild · serves 1 Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Podi Dosa Udupi Krishna Tiffins Slightly spicier than you like ₹134 · 20–30 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
     card: Onion Set Dosa Mangalore Tiffin Room ₹113 · 23–33 min · ★ 4.8 Order
     card: Egg Dosa Madurai Mess ₹134 · 27–37 min · ★ 4.8 Order
  C: "Actually, make it masala dosa"  (4660 ms)
  G: Masala dosas, still under 150 rupees and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, 144 rupees, with more on your screen. Which one do you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Benne Masala Dosa Crisp rice and urad dal dosa · mild · serves 1 Slightly milder than you like ₹134 · 23–33 min · ★ 
     card: Mushroom Masala Dosa Dosa Camp ₹144 · 25–35 min · ★ 4.8 Order
     card: Ghee Roast Masala Dosa Chaya Kada Slightly milder than you like ₹123 · 23–33 min · ★ 4.6 Order
     card: Mysore Masala Dosa Benne Dose Darshini Slightly spicier than you like ₹108 · 20–30 min · ★ 4.6 Order
     card: Jain Masala Dosa Vinayaka Darshini Slightly milder than you like ₹113 · 20–30 min · ★ 4.5 Order
     card: Ghee Roast Mini Masala Dosa Ragi Mudde Mane Slightly milder than you like ₹102 · 28–38 min · ★ 4.1 Order
  C: "Order the first one"  (4514 ms)
  G: One Benne Masala Dosa, 134 rupees in total, to your home in Koramangala. Shall I place it?
  C: "yes"  (4750 ms)
  G: Mangalore Tiffin Room. one thirty-four in total. Say pay, or tap Pay.

PASS S5a run 2 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "the uh can you um"  (5778 ms)
  G: Could you say that again? A dish or a kind of food is enough.

PASS S5b run 2 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "hmm what about the"  (5822 ms)
  G: Sorry, I missed that. A dish, or a kind of food like biryani?

PASS S5c run 2 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want a dosa"  (4668 ms)
  G: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
  C: "uh yeah that one the thing"  (4529 ms)
  G: Sorry, did you mean the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, or something else?

PASS S1 run 3 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "Something for dinner"  (4645 ms)
  G: For dinner, how about curries, South Indian or combos? The rest are on your screen.
  C: "Do you have more options?"  (4636 ms)
  G: There's also noodles, Italian or dal, and the rest are on your screen. What sounds good?
  C: "Let's go with North Indian"  (4656 ms)
  G: Try the Kadai Paneer from Sarson Dhaba House, 112 orders this week, or the Dal Makhani Rice Box from Thali in a Box, rated 4.9, with more on your screen. Which one do you like?
     card: ✕ Not this Sarson Dhaba House ✕ Not this Kadai Paneer medium · serves 1 ₹302 · 36–46 min · ★ 4.9 Order
     card: Dal Makhani Rice Box Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.9 Order
     card: Mutton Nihari Night Owl Kebab & Roll ₹2 above your usual spend ₹402 · 29–39 min · ★ 4.9 Order
     card: Lucknowi Mutton Biryani Awadh Dastarkhan Slightly milder than you like ₹444 · 40–50 min · ★ 4.9 Order
     card: Dal Makhani Pot Paratha Tadka Junction Slightly milder than you like ₹249 · 30–40 min · ★ 4.9 Order
     card: Mini Chicken Dum Biryani Seekh & Sigri ₹234 · 39–49 min · ★ 4.9 Order
  C: "More options"  (4615 ms)
  G: Here are new ones: the Dhaba Dal Fry from Midnight Dhaba 24x7, rated 4.9, and the Chicken Keema Biryani from Sarson Dhaba House, 17 orders this week. Which one sounds good?
     card: Dhaba Dal Fry Midnight Dhaba 24x7 ₹223 · 27–37 min · ★ 4.9 Order
     card: Chicken Keema Biryani Sarson Dhaba House ₹323 · 36–46 min · ★ 4.9 Order
     card: Mini Yakhni Mutton Biryani Chinar Wazwan Milder than you like ₹339 · 46–56 min · ★ 4.9 Order
     card: Jain Mini Thali Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.8 Order
     card: Chole Masala Paratha Tadka Junction ₹218 · 30–40 min · ★ 4.8 Order
     card: Chicken Changezi Night Owl Kebab & Roll ₹328 · 29–39 min · ★ 4.8 Order

PASS S2 run 3 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want lunch"  (4659 ms)
  G: For lunch, how about curries, South Indian or combos? The rest are on your screen.
  C: "A thali"  (4658 ms)
  G: I'd start with the Fish Thali Mini from Mangalore Tiffin Room, 148 orders this week; the Fish Fry Meals from Chaya Kada is also good, rated 4.9. Which would you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Fish Thali Mini Red rice · hot · serves 1 Slightly spicier than you like ₹260 · 23–33 min · ★ 4.9 Order
     card: Fish Fry Meals Chaya Kada Slightly spicier than you like ₹260 · 23–33 min · ★ 4.9 Order
     card: Jain Gujarati Thali Shree Jain Bhojanalay Slightly milder than you like ₹291 · 28–38 min · ★ 4.8 Order
     card: Bihari Thali Champaran Chulha ₹323 · 37–47 min · ★ 4.8 Order
     card: Jain Mini Thali Thali in a Box Slightly milder than you like ₹223 · 29–39 min · ★ 4.8 Order
     card: Chicken Kuzhambu Meals Madurai Mess Slightly spicier than you like ₹260 · 27–37 min · ★ 4.8 Order
  C: "Under 200, 4 plus rated, under 30 minutes"  (4650 ms)
  G: Keeping it under 200 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Vinayaka Darshini at 218 rupees, 18 rupees over your budget; shall I raise the budget to 218 rupees?
     card: ✕ Not this Vinayaka Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹218 · 20–30 min · ★ 4.2 Order
  C: "Make it under 100"  (4620 ms)
  G: Keeping it under 100 rupees, rated 4 plus and within 30 minutes, but no thalis fit all of that right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
     card: ✕ Not this Benne Dose Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹150 · 20–30 min · ★ 3.9 Order
  C: "I asked for a thali"  (4623 ms)
  G: Sorry about that, thalis it is, but no thalis come under 100 rupees, rated 4 plus and within 30 minutes right now. The closest is the Mini Meals from Benne Dose Darshini at 150 rupees, 50 rupees over your budget and rated a little under that; shall I raise the budget to 150 rupees?
     card: ✕ Not this Benne Dose Darshini ✕ Not this Mini Meals mild · serves 1 Slightly milder than you like ₹150 · 20–30 min · ★ 3.9 Order
  C: "Forget that, I want a dosa"  (4648 ms)
  G: Starting fresh with dosas: try the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, rated 4.9, or the Set Dosa with Sagu from Dosa Camp, 74 orders this week, with more on your screen. Which one do you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order

PASS S3 run 3 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "Something for lunch"  (4667 ms)
  G: For lunch, how about curries, South Indian or combos? The rest are on your screen.
  C: "Anything other than biryani, pizza or thali?"  (4653 ms)
  G: Sure, no biryani, pizza or thali. How about curries, South Indian or combos? There are more on your screen.
  C: "Something spicy, but vegetarian"  (4697 ms)
  G: Try the Sepen Chilli Fried Rice from Thukpa Bar, rated 4.9, or the Misal Pav from Chatpati Chowk, 114 orders this week, with more on your screen. Which one do you like?
     card: ✕ Not this Thukpa Bar ✕ Not this Sepen Chilli Fried Rice Rice wok-tossed · hot · serves 1 ₹176 · 26–36 min · ★ 4.9 Order
     card: Misal Pav Chatpati Chowk ₹197 · 24–34 min · ★ 4.7 Order
     card: Tofu Schezwan Fried Rice Red Lantern Wok ₹218 · 27–37 min · ★ 4.7 Order
     card: Schezwan Noodles Wok Street Koramangala ₹213 · 28–38 min · ★ 4.6 Order
     card: Sundubu Jjigae Seoul Pocha ₹339 · 31–41 min · ★ 4.4 Order
     card: Shin-Style Ramyeon Cup Kimbap Street ₹144 · 21–31 min · ★ 4.4 Order
  C: "Show me more"  (4596 ms)
  G: Here are new ones: the Tofu Schezwan Fried Rice from Ginger Garlic Wok House, rated 4.7, and the Kolhapuri Misal Pav from Misal Katta, just 186 rupees. Which one sounds good?
     card: Tofu Schezwan Fried Rice Ginger Garlic Wok House ₹213 · 30–40 min · ★ 4.7 Order
     card: Kolhapuri Misal Pav Misal Katta ₹186 · 25–35 min · ★ 4.7 Order
     card: Triple Schezwan Fried Rice Wok Street Koramangala ₹297 · 28–38 min · ★ 4.6 Order
     card: Tofu Schezwan Noodles Hawker Lane ₹249 · 22–32 min · ★ 4.5 Order
     card: Thai Basil Tofu Rice Bangkok Soi Kitchen ₹270 · 29–39 min · ★ 4.4 Order
     card: Ennai Kathirikai Kuzhambu Kalpasi House ₹281 · 33–43 min · ★ 4.3 Order

PASS S4 run 3 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want a dosa"  (4662 ms)
  G: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
  C: "Under 150, rated 4 plus"  (5799 ms)
  G: All under 150 rupees and rated 4 plus: I'd start with the Set Dosa with Sagu from Dosa Camp, 74 orders this week; the Ragi Dosa from Mudde Oota Mane is also good, 134 rupees. Which would you like?
     card: ✕ Not this Dosa Camp ✕ Not this Set Dosa with Sagu Three small spongy dosas · mild · serves 1 Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Podi Dosa Udupi Krishna Tiffins Slightly spicier than you like ₹134 · 20–30 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
     card: Onion Set Dosa Mangalore Tiffin Room ₹113 · 23–33 min · ★ 4.8 Order
     card: Egg Dosa Madurai Mess ₹134 · 27–37 min · ★ 4.8 Order
  C: "Actually, make it masala dosa"  (4657 ms)
  G: Masala dosas, still under 150 rupees and rated 4 plus: try the Benne Masala Dosa from Mangalore Tiffin Room, 64 orders this week, or the Mushroom Masala Dosa from Dosa Camp, 144 rupees, with more on your screen. Which one do you like?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Benne Masala Dosa Crisp rice and urad dal dosa · mild · serves 1 Slightly milder than you like ₹134 · 23–33 min · ★ 
     card: Mushroom Masala Dosa Dosa Camp ₹144 · 25–35 min · ★ 4.8 Order
     card: Ghee Roast Masala Dosa Chaya Kada Slightly milder than you like ₹123 · 23–33 min · ★ 4.6 Order
     card: Mysore Masala Dosa Benne Dose Darshini Slightly spicier than you like ₹108 · 20–30 min · ★ 4.6 Order
     card: Jain Masala Dosa Vinayaka Darshini Slightly milder than you like ₹113 · 20–30 min · ★ 4.5 Order
     card: Ghee Roast Mini Masala Dosa Ragi Mudde Mane Slightly milder than you like ₹102 · 28–38 min · ★ 4.1 Order
  C: "Order the first one"  (4608 ms)
  G: One Benne Masala Dosa, 134 rupees in total, to your home in Koramangala. Shall I place it?
  C: "yes"  (4605 ms)
  G: Mangalore Tiffin Room. one thirty-four in total. Say pay, or tap Pay.

PASS S5a run 3 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "the uh can you um"  (5773 ms)
  G: Could you say that again? A dish or a kind of food is enough.

PASS S5b run 3 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "hmm what about the"  (5824 ms)
  G: Sorry, I missed that. A dish, or a kind of food like biryani?

PASS S5c run 3 [phone 375x812, Version 37.0 · 3b4c51a (on screen: Version 37.0 · 3b4c51a); HEAD 3b4c51a]
  C: "I want a dosa"  (4656 ms)
  G: The Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room is a good pick, rated 4.9, and the Set Dosa with Sagu from Dosa Camp is close behind, 74 orders this week. Which one sounds good?
     card: ✕ Not this Mangalore Tiffin Room ✕ Not this Ghee Roast Mysore Masala Paper Dosa A metre-long · hot · serves 1 Slightly spicier than you like ₹197 · 23–33 min · 
     card: Set Dosa with Sagu Dosa Camp Slightly milder than you like ₹134 · 25–35 min · ★ 4.9 Order
     card: Ghee Roast Onion Adai Dosa Udupi Krishna Tiffins ₹176 · 20–30 min · ★ 4.9 Order
     card: Ragi Dosa Mudde Oota Mane Slightly milder than you like ₹134 · 30–40 min · ★ 4.9 Order
     card: Benne Chicken Chettinad Dosa Madurai Mess Slightly spicier than you like ₹218 · 27–37 min · ★ 4.9 Order
     card: Podi Neer Dosa Chaya Kada Slightly spicier than you like ₹102 · 23–33 min · ★ 4.8 Order
  C: "uh yeah that one the thing"  (4529 ms)
  G: Sorry, did you mean the Ghee Roast Mysore Masala Paper Dosa from Mangalore Tiffin Room, or something else?

```
