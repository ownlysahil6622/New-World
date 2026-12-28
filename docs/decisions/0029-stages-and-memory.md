# 0029: Genie's stages, shown-dishes memory and varied wording (round 32)

Date: 2026-12-28. Decided by: Steve (working alone, at Sahil's request).

## Context

Sahil's brief after the round 31 live test. Genie suggested dishes too early, repeated the same dishes, started an
order on "tell me about it" and said the same lines again and again. Three live bugs:

1. "Teekha hai kya?" was read as "make it spicy", so Genie switched to another dish instead of answering.
2. "Hmm, let me think" with a bill open got "Say pay to pay", a push instead of a pause.
3. "Bhai, kuch accha sa khana hai, zyada mehenga nahi" went straight to a dish. "Nahi" made it look specific.

## Decision

All in code, ₹0, offline (ai/agent/src/r32.ts and r32words.ts):

- **Exploring:** with no dish or cuisine named, offer two or three kinds of food and no dishes. For lunch: a wrap, a
  thali or a rice bowl. Only kinds with dishes open near the customer are offered. "What else?" here gives other kinds.
- **Describing:** "tell me about it / the X" gives the menu's description, the heat and how many it serves. It never
  starts an order.
- **Memory:** the dishes shown are remembered for the chat. "What else can I try?" brings dishes not shown yet (a new
  dish name before the same dish from another kitchen), or says nothing is left.
- **Bug fixes:** the bare heat question is answered about the dish on screen; the answer path still warns about
  diet or allergy clashes. "Let me think" waits (wait:true), with no chips and no pay prompt. "Not too expensive" is
  a soft limit, so the vague ask gets a question first and the cheaper picks after.
- **Budget:** the "₹N over your ₹M" warning is said once per dish, so the confirm skips a repeat. A card shown over
  the budget always says so (the fuzz guard caught the first try). The confirm always has the full total and address.
- **Confused:** say what was caught, then one simple question. Never guess.
- **Wordings:** several for each reply type (exploring, suggesting, after describing, new options, thinking,
  confused, confirming, spice), in turn and never twice in a row. Hinglish in, Hinglish out. Brackets are filled from
  menu or bill facts only. A wording needing a fact the menu lacks is skipped.

## Why

One clear flow, and the customer sets the pace. Exploring first, describing on request and asking when unsure are
how a good waiter talks. The memory stops the loop of the same two dishes.

## Checks

Round 32 tests (11). Touched tests were updated to the new wordings: round13, round20, round30, round31-talk and
round31-money. All eval sets pass in rules and model mode: safety, false-yes (0), and journeys sahil1, sahil2, spec31
and talk31. The journeys confirm rule now accepts Sahil's two-sentence confirm wordings. This touches the confirm
sentence and the budget wording (money), so it is flagged for Sahil's full run.
