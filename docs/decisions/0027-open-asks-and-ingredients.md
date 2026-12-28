# 0027 — Open asks get choices; "no wheat or rice" is a hard rule

**Date:** 2026-12-28 · **Decided by:** Sahil and Steve, from Sahil's and a first-time user's live tests

## Context

- **Sahil's biryani chat.** The app forgot a dish it had just suggested ("I can't find a mini veg
  biryani"). Its "closest" offer gave no price and no reason, and a spoken "Pay" didn't pay.
- **A first-time user's breakfast chat.** "Suggest something for breakfast" got one random
  non-veg dish. The app called full matches "closest". It ignored "not wheat or rice" and
  answered "fruits and vegetables with lots of fibre" with a biryani.

## Decision

1. **Greeting.** The app opens with "Good morning / afternoon / evening! What would you like to
   order today?"
2. **Follow-ups.** A question about a dish named in the chat answers about that dish, including
   how many it serves.
3. **Honest closest.** When nothing fits every ask, the reply says what is missing, gives the
   price, and offers the best in-budget option. It names both dishes and asks which one. A bare
   "yes" never picks the over-budget dish.
4. **Vague asks get kinds of food first.** For example: "For breakfast there's dosa, idli…, what
   sounds good?" Specific asks still go straight to a dish.
5. **Open asks show three picks.** The reply names the other two, so a voice user hears them.
6. **"Closest" only when something asked for is really missing.**
7. **Voice "pay".** "Pay" pays only while the bill is open. "Pay. Pay. Pay." counts as one.
   "no pay" and "pay?" do not pay. The PIN is still typed.
8. **Ingredients.**
   - Every dish lists what it is made from (`madeFrom`).
   - "No wheat or rice" (and Hinglish forms) is a hard filter for the rest of the chat, like diet.
   - Fibre, fruit and vegetable asks rank on those labels.
9. **Menu.**
   - Light dishes we already had are now tagged for breakfast.
   - 177 Indian breakfast dishes were added: chilla, upma, poha, dhokla, sundal, sabudana, ragi,
     fruit and oats bowls.
   - "High fibre" is kept to dishes that really are.

## Why

- A first-time user asking something vague needs a map, not a guess.
- A voice user can't see the other cards, so the reply has to say their names.
- A food preference the customer said out loud must be kept as strictly as an allergy.
  Otherwise the app looks like it isn't listening.

## Checks

- Each piece got its own tests and a Carmack review, plus the safety and false-yes sets.
- The fuzz speed budget is now measured on its own (`npm run test:perf`), not under the parallel
  suite.
