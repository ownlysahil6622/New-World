# 0008: Sahil's test, round 19 (ordering by voice)

Date: 2026-12-25. Sahil, live build after round 18, voice and typing. Verdict: "overall experience is much better", with the gaps below.

## Conversation (agent)
1. **"Can you tell me more details about this biryani?"** jumped to a different dish (the Mini Veg Biryani) instead of describing the pick on screen (the Soya Chunk Biryani Mini Handi). A details ask about "this" means the current pick: what's in it, portion, serves, spice, allergens, price all in, time.
2. **"Can you tell me more details about chickpea kurma biryani?"** was treated as a search ("Chickpea biryani, sure."). Details of a named dish are a description, not a new list.
3. **The budget got lost.** After the details turn, "Can you recommend me biryani under 200?" returned the ₹224 Mini Veg Biryani. Saying it again worked. A budget said in the same sentence must always apply.
4. **"Help me place the order"** reset to "What are you in the mood for?". This is the biggest miss.
5. **"Can you help me with a veg burger?"** → "I can't find help burger on menus near you right now". "Help" was read as food. The second try worked.
6. **"Shall I open the bill?"** was offered unprompted after a paneer burger answer. Never offer the bill until the customer signals they want this one ("I'll take it", "order this", "let's go with this burger", "place the order").
7. **"I would like to add some onions… Jain burger doesn't have onion, recommend something else"** went back to a dish he had refused. The mild ask had chosen a Jain burger. Wanting onion means: no Jain-only picks.
8. **Refusals still don't stick.** "Not the Kanda Bhaji burger, something else" got "Different food, or more burger?". "…some other burger" and "No, I don't want Kanda Bhaji burger. Some other burger." returned the Kanda Bhaji three more times. A dish refused by name stays out for the rest of the chat, whatever the wording and whether or not it's on screen.
9. **"Can you recommend me something veg with paneer?"** gave Dhaba Dal Fry. Paneer was ignored.
10. **"What do you mean by milder?"** was refused by the food-only gate ("I only help with food"). "What do you mean by milder a bit? The burger you are recommending me" started a new search. Words the app itself used (milder, spicier, known for it, all in, near) must be explained: "Milder means less heat: this one is 1 of 4, you usually have 2 of 4."

## Screen and voice (web)
11. **Order by conversation, up to the PIN.** "Help me place this order": the bill opens by itself. "Pay with app A": the UPI sheet opens with app A chosen, at the PIN step. The customer types the PIN themselves.
12. **The count is confusing.** The heading says "2 more", the button says "Show 3 more", and after tapping it the heading still says "2 more" over 5 dishes. Keep the shape (one pick, two alternatives, more on request), but make the words true at every moment.
13. **It answers before he finishes speaking.** Voice sent the turn mid-sentence. It must wait for him to finish.

## Steve's calls
- **Payment (decision 0014).** Voice may open the bill and the UPI sheet, and pick the UPI app. The step that moves money, the PIN, is always typed by the customer. Voice never enters or hears a PIN; a spoken PIN is ignored and the customer is told to type it.
- **Count wording.** The heading counts what you can see now ("2 other picks", then "5 other picks" after expanding). The button names what it adds ("Show 3 more burgers") and disappears when nothing is left.
- **Listening.** Wait longer before ending a turn, and longer still when the sentence is clearly unfinished (it ends on "and", "with", "under", "but", "or", "the", "for", "a").
