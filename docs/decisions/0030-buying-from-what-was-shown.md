# 0030 — Buying from what was shown

Date: 2026-12-28 · Owner: Steve · Status: decided

## Context

A tester's friend tried to order three times and gave up. Here is what we found in the code:

1. **"Order the chicken Manchurian combo"** searched the menu again. Genie only checked the dishes on screen.
   That combo had been shown two replies earlier, so the new search found a different combo (noodles).
2. **"Yes. Yes. Yes, place it."** got one more "Shall I place it?". The yes was not the problem. Because of (1),
   the reply before it was not a confirmation, so this yes only reached the confirm step.
3. **"Which one do you suggest and why?"** was read as "suggest me something to eat", so Genie went back to
   "A wrap, a thali or a rice bowl?". Nothing checked that dishes were already showing.
4. **"Between the two?"** has no food words, so Genie treated it as off-topic.
5. **"No, get one"** was read as "no", a rejection. Genie did not understand "get one".
6. **"Something more?"** and **"What are the other options?"** were not in the list of "show me others"
   phrases.
7. **"a bit milder than you like"** used the spice level saved in the profile (often just the default) as if the
   customer had said it.

## Decision

- Genie remembers the dishes it showed in this chat (dish, restaurant, price; the last 12).
- "Order", "get", "I'll take" or "give me" plus a dish shown in this chat goes straight to the confirm sentence:
  "One X, ₹N in total, to your home in Koramangala. Shall I place it?" No new search and no options.
  If that dish has scrolled out of memory, Genie quotes the same dish from the same kitchen again.
- "That one" means the dish on screen. "Get one", "the two" or "both" asks one question, only about the dishes
  shown: "The X for ₹A, or the Y for ₹B?". The answer ("the rice box", "the first", "the cheaper one") confirms it.
- "Which do you suggest?" or "between the two?" picks one of the dishes shown. Genie gives reasons from data:
  cheaper, rated higher, or the thing they asked for that the other dish lacks. It never picks a dish outside a
  limit the customer set. Then it asks "Shall I get that one?", and a yes leads to the confirm sentence.
- Once dishes have been shown, Genie never goes back to "a wrap, a thali or a rice bowl?" for a follow-up.
  A new open ask that names a meal, hunger or starting over ("I'd like something for lunch, can you recommend
  something?") explores again (fix, same day: the first version blocked it in any chat that had shown dishes). "Something more?" and
  "What are the other options?" show fresh dishes.
- At "Shall I place it?", a yes said several times, or with "place it" and a few background words, counts as one
  yes. Any no, but, wait, change or question still stops it. The next line starts "Great." ("Great. Pay by UPI?").
- A taste ("the heat you like") is mentioned only if the customer said a spice level in this chat. On cards, the
  near-miss heat stays, as a plain fact: "Spice level".
- Unchanged: no order is placed without a clear yes to the confirm sentence. The bill and payment did not change.

## Why

The customer had already chosen. Showing options again, or asking about other options, makes them do the work
twice. One question, about the dishes they can see, is the most we may ask.

Code: `ai/agent/src/r33.ts`. Tests: `ai/agent/test/round33.test.ts`.
