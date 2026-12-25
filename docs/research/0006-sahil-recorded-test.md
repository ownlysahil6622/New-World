# 0006: Sahil's recorded test (round 16)

Steve, 2026-12-25. Sahil recorded himself using the live app (after round 15) and passed on what he saw.
His verdict: "still very average". Below are his points in order, then what Steve reproduced.

## What Sahil hit
1. **First screen after setup.** He picked "can't eat fish", then "show me the food", and one dish took the whole
   screen. It wasn't clear what to do next. "Something is needed from the user side to get to a recommendation":
   ask the customer for a little input first instead of guessing.
2. **The big "Something else" button competes with the agent.** The agent you talk to should be the first thing
   you tap. Getting to what the customer wants should take one tap; the greeting ("Try dinner for 2 under 800…")
   doesn't get you there.
3. **No reason why.** "I'd like a burger" gave 7 picks and no why: best in town? Is this place known for it?
   "Slightly milder than you like" is a good signal, but it's buried. This is where trust is earned, and it isn't.
4. **Voice stops listening after each turn.** It should keep listening during a conversation, with the customer
   able to pause and resume it.
5. **"Hey, which one do you think I should try?" reset to the greeting.** The thread was lost.
6. **The pinned "Order this / Something else" bar doesn't make sense.** Order belongs next to the dish the
   customer is looking at, not fixed at the bottom.
7. **"Recommend me 5 burgers" became food for 5 people** (6 cards, Tikki Burger x5 + Butter Kulchas x10).
   Asked for 5, got 6.
8. **"Which burger should I order today?" and "Just give me one burger that you think is best" both gave 7
   cards.** When he asks for one, give one, with the reason, and invite a follow-up.

## Steve's reproduction (rules engine, real menu, cus_demo2)
- "I would like to get a burger today" → 7 cards, then "which one do you think I should try?" → "Still on burger:
  want 3 more?" (in the app by voice, the leading "Hey" made it the greeting).
- "Can you recommend me 5 burgers?" → "6 fit for 5. Tikki Burger x5 + Two Butter Kulchas x10, ₹1,978".
- "which burger should I order today?" and "just give me one burger…" → 7 cards each.

## The theme
The product still behaves like a search results page with a chat box. Sahil wants an advisor: it asks a little,
recommends one thing with a reason he can trust, keeps listening, and lets him act right where he's looking.
