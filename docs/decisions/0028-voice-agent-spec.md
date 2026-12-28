# 0028 — Adopt Sahil's voice agent spec

**Date:** 2026-12-28 · **Decided by:** Sahil, on Steve's four recommendations

## Context
Sahil wrote a behaviour spec for the voice ordering agent (`docs/design/0031-voice-agent-spec.md`).
Most of it matches what we built. Four points conflicted with earlier decisions.

## Decision
1. **Budget means the full amount.** "Under 200" is the total payable, with delivery, packaging and
   taxes included. This replaces decision 0025's food-price reading. "Food price" or "item price"
   still sets a food-only budget.
2. **Two options spoken, three cards on screen.** The voice names at most two and says how they
   differ. The screen still shows up to three cards.
3. **Say the total only.** Write "₹165 in total" and say "one sixty-five in total". No more
   "₹119 (₹165 all in)".
4. **Vague asks.** With nothing known, ask an either-or question ("Something light, or properly
   filling?"). When a meal is named ("breakfast"), list the kinds of food on the menu (decision 0027).

Everything else in the spec is adopted as written: short replies, one question, varied closing
questions, a new question after two rejections, a one-sentence confirmation after a yes, then
payment method, allergy honesty, the situation table, and Hinglish replies.

Also fixed: a food rule said mid-chat ("not made of flour or rice") sets the filter. Before, it was
read as a question about the dish on screen.

## Why
Customers mean the full amount when they say a budget, and one number is easier to hear than two.
A voice user can hold two options in their head, not three.
