# 0014: Order by voice, up to the PIN

Status: accepted (Steve), 2026-12-25. Source: docs/research/0008.

## Context
Until now the rule was "only the Pay tap pays". Ordering always ended with taps: Order on a card, then Pay on the bill, then an app, then the PIN. Sahil wants the conversation to carry the order all the way to the PIN: "help me place this order", then "pay with A". He enters the PIN himself.

## Options
1. Keep taps for everything after the card. This is safe, but the conversation breaks off at the moment of intent.
2. Voice drives everything, including the PIN. Rejected: a spoken PIN can be overheard, and money must never move on speech alone.
3. **Voice drives everything up to the PIN, and the customer types the PIN.**

## Decision
Option 3.
- **What voice and typing can do.** An order intent ("place the order", "I'll take this", "order the second one", "let's go with this burger") opens the bill for that card. A pay intent ("pay", "pay with UPI", "pay with app A", "use B") opens the UPI sheet. If an app is named, that app is chosen and the sheet sits at the PIN step.
- **The PIN.** It is entered only by the customer's own key presses. A spoken or typed PIN in the chat is never used or stored, and the reply says to type it in the keypad. If the PIN is never entered, no money moves.
- **No offering.** The assistant never offers the bill unless the customer has signalled intent.
- **Unchanged guards.** Every ₹ comes from a quote, the allergy confirmation step stays, and a stale bill is re-priced before pay.

## Why
This puts the conversation where the customer is, while keeping the one step that moves money in the customer's hands. The UPI here is simulated ("Test payment · no real money moves"). The rule is written for the real one.
