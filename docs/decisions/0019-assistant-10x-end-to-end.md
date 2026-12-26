# 0019: Assistant 10x: from first message to the bill (round 24)

Date: 2026-12-26. Decided by Steve, after Sam's plan and Julie's baseline (research 0010).

## Context
Sahil asked for an assistant that is 10x better and takes the customer end to end, from first message to the order. As a reference he shared a rival's voice assistant. It gave advice when the customer asked it to search. It misheard "wheat bun" as "weed bun". It used past orders, and that went down well. It also offered "want me to open one?", then refused when the customer said "yeah sure".

Julie measured our assistant on 80 scripted journeys (60 dev, 20 sealed holdout). Only 32 of 80 (40%) reached an open bill. Of the 48 failures, 35 had the right dish on screen and lost only at the customer's "yes". The rest broke on loose dish matching ("weed bun burger" got the Kanda Bhaji Burger) or on dropped threads (a budget change lost the head count).

## What 10x means (measured, every round)
- **Journeys completed:** 90% or more on dev, and 85% or more on the sealed holdout, which builders never read.
- **Failing turns:** cut 10x, from 58 across the 80 journeys to 6 or fewer.
- **Zero** `ignored_yes`, `scope_refusal_on_food` and `lecture_instead_of_act`.
- **Median turns to the bill:** 3 or fewer for a specific ask, 5 or fewer for a vague one. At most 1 question before the first cards.
- **Gates:** zero guard breaks. Every older eval set stays green on fake and real. The rules path stays free, with p95 under 150 ms.

## Decision: the 10 changes
1. **Every offer waits for its answer.** A reply that offers something records the offer, and the "yes" does it. This covers "yeah sure", "ok do it", "go ahead", "that one", "haan", "haan order kar do", and "yes that's better, order".
2. **Short replies act on the pick on screen.** This covers "that one", "make it 2", "same but 2", "cheaper", "healthier", "another", "no not masala, plain".
3. **Asks add up.** "Pizza" then "a healthy one" means healthy pizza. Only a new food replaces the food. Changing the budget keeps the head count. If nothing fits, drop one condition and say which one.
4. **Food first, then at most one question.** Any food word gets cards. A health ask gets cards plus one honest line, never advice alone. A food word never triggers the scope refusal.
5. **Forgive mishearing.** Sound-alikes are matched: "weed bun" means wheat bun, also "panner", "biriyani", "mo mos". Named attributes steer the pick: "wheat bun" means multigrain or millet, "soupy", "meetha". When unsure, show the best guess and ask "X, right?". Allergen and diet words are never guessed.
6. **Use past orders.** One line ("You had X from Y on Friday", sample data), past orders break ties, and "the usual" or "same as last time" works.
7. **Every reply has one step forward.** The first chip moves toward the bill.
8. **Recover instead of "didn't catch".** Re-read the message against what is on screen, act on the best guess, and offer 2 chips.
9. **The whole order in one sentence.** "Same as last time for 2, pay by UPI" opens the bill, then the UPI step, and stops at the PIN.
10. **Known gaps.** The compare verdict carries "(sample data)". The "Show 3 more" label names the current food.

## Rule changes (amending round 19 V5 and 0014)
- Once a dish is the clear pick (focused, picked, or the single top answer), the assistant **may end with one closing question: "Shall I open the bill for X?"** Asking is not acting. The "yes" opens the bill, and only a typed PIN pays. 0014's PIN rule is unchanged.
- The spoken line no longer ends with "Want the other two?". The other picks stay as cards and chips, so a "yes" can only mean the offer on the table.
- "Haan order kar do" and every other "place it" phrase open the bill. They are never refused as "I never place orders".

## Engineering rule
All conversation state (goal, constraints, the pick on screen, the last offer, any pending question) lives in one place, a new `state.ts`, read by the existing routing. No new rNN module.

## Cut this round
Taste-memory screens, occasion words, deep Hinglish beyond yes, place-it and quantity phrases, more "why" variety, voice personality, more compare modes, and new screens. The paid model stays off. Sam estimates rules reach about 90%, and a model would add the long tail. That is still Sahil's decision on cost.

## Result (2026-12-26, measured on the real service)
| Set | Before (main) | After round 24 |
|---|---|---|
| Dev journeys (60) | 26 | 60 |
| Holdout 1 (20), used to steer fixes | 6 | 18 |
| Holdout 2 (25), used to steer the last fixes | 7 | 24 |
| **Holdout 3 (30), never seen by anyone building** | **4** | **14** |

- Holdout 3 is the honest number. Completion on unseen conversations rose from 13% to 47%, about 3.5x. That is well short of the 85% target.
- Gates: zero guard breaks, every older eval passes, 761 tests pass, and warm p95 is about 45 ms.
- Carmack's review found and fixed four bugs:
  - an allergen dropped on "order … from there";
  - a sound-alike that invented "wheat";
  - "is it good" read as a yes;
  - the offer spoken twice.
- What still fails on unseen talk: Hinglish place-it phrases, misheard dish names ("tick a masala", "kati role"), compound edits ("keep the chicken but make the rice veg"), "go with the quickest", occasions ("date night"), and multi-item orders.
- Conclusion: the rules path has hit its ceiling on the long tail. Reaching 10x needs a language model to turn what the customer said into conversation state, while the rules keep acting and guarding. This is Sahil's call on cost.
- "X, right?" for unsure matches (change 5) was not built. It is carried over.
