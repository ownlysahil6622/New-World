# 0017 — The next 10 assistant improvements (round 23)

**Date:** 2026-12-26 · **Decided by:** Steve, from Sam's probe audit and Julie's 27-conversation test (about 1 turn in 4 ended in a fallback, lost context or dead end).

**Objective (Sahil):** the customer finds the dish they want, trusts the agent, and orders.

**Hotfix first (round 22):** allergy "is it safe?" questions. "Is it safe for a nut allergy?" answered "Yes, it lists tree nuts." It now answers the question actually asked.

## The 10

1. **One conversation state; ask when unsure.**
   - Every turn reads and writes the current list, group size, budget, refusals, cart and bill.
   - It never falls back to an unrelated confident pick: no more "Aloo Gobi Dum Biryani".
   - Pointing words ("the first one", "the third") always mean the cards on screen.
2. **Group orders that feed the table.**
   - Count servings, with breads at about 2 per person.
   - No ×10 of one dish.
   - Groups of 7–20 are split by diet.
   - Never collapses to one person.
3. **Refusals stick, by name, position or category, with no dead ends.**
   - "Not the first one", "no burgers" and "not that either" all remove what they name.
   - When the first pick misses, relax one constraint and say which.
4. **Reorder in one line.**
   - "Order that again", "same as last time for 4", "usual but less spicy" and "what I had on Friday" all work.
   - The quote is fresh; servings come from `serves`.
5. **Kitchen trust answers from the data we have.**
   - Hygiene, on-time %, reviews and the customer's own past orders, all labelled sample data.
   - "Best" means best rated or most ordered, never cheapest.
   - "Is it fresh?" gets an honest line.
6. **Compare and point.**
   - "A or B", "compare the first two", "which is cheaper/faster/spicier", and two named kitchens.
   - Facts come only from quotes.
   - The verdict follows the customer's taste.
7. **Money and pay moment.**
   - Fees and total before a bill.
   - "Is the bill final?"
   - Payment methods answered honestly.
   - The UPI app said by voice is preselected.
   - One pre-pay recap; no browse chips while paying.
   - The all-in and allergy lines are said once per conversation, not on every reply.
8. **Cart edits never surprise.**
   - "Add a soup" keeps the salad.
   - "2 plates" means 2.
   - Every edit names exactly what changed.
9. **Find precision.**
   - Common dishes are always found (gulab jamun, rasmalai).
   - "Tikka masala" means gravy, not a dry starter.
   - "Biryani or pizza?" shows one of each.
   - Question words never become dish searches.
   - Quick dish questions are answered: oily, filling, flavours.
10. **Honest about what we can't promise.**
    - Diabetic, keto, high protein, low sodium: one honesty line plus proxy filters, never a claim.
    - "Will it arrive by 8?" is worked out from the clock against the ETA band.
    - No spice notes on salads or desserts.

## Decided with this
- The group limit rises from 6 to 20, split by diet (Werner).
- The tone for unverifiable needs is plain: "I can't vouch for diabetic-friendly; these are grilled, no rice or sweets."

## Deferred
- Taste memory across sessions, shown and editable.
- Occasion words (e.g. rainy evening).
- Deep Hinglish multi-turn.

## Open for Sahil
- Turning on the language model for free-form turns (paid per chat; rules stay as guardrails). Both Julie and Sam name it as the ceiling of the rules engine.
