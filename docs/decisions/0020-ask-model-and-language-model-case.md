# 0020: One model of what the customer asked for, plus the case for a language model (round 25)

Date: 2026-12-27. Decided by Steve.

## Context
Sahil's live chat failed:
1. He asked for "veg burger with 4 plus rating" and got a 3.8 burger.
2. He corrected it ("that's 3.8, I want 4 plus"), and the assistant repeated the same offer.

Root causes:
- There was no rating constraint at all.
- Understanding was about 19.6k lines of phrase rules, so any attribute without a rule was silently dropped.
- The round 24 recover fallback repeated the offer after a "no".
- Nothing checked a reply against what was asked.

## Decision
- **`ask.ts`:** one Ask schema holding every constraint the menu can filter or sort on. `parseAsk` turns any message into ops (add, replace, remove, relax). The Ask lives in state.ts and carries across turns.
- **`obey.ts`:** before every reply, cards that break a hard constraint are dropped. When nothing fits, the reply says so honestly ("nothing rated 4.9+, closest is X at 4.8"), with one relax chip.
- **Ratings:** the rating on the card is the dish's own, else the kitchen's. Filter and card use the same number.
- **Fallback:** never repeats an offer after a no or a new constraint.
- **Failures:** a crash or throw falls back to the guarded reply. The fuzz test covers 2,100 conversations.
- **Guards:** allergen, diet, ₹ from quote and PIN are unchanged. Carmack verified them.

## Result (real service)
| Set | Round 24 | Round 25 |
|---|---|---|
| Sahil's chat, 3 customers | fails | works |
| Holdout 4 (40, constraints, never seen) | 17 | 18 |
| Holdout 3 (30, never seen) | 14 | 14 |

Every older set passes. 781 tests pass.

## What this proves
Constraints the assistant understands are now always obeyed. But understanding itself is the ceiling. Unseen phrasings still fail: "haan bilkul, kar do", "nothing from a bakery", "above 4.5".

The rules path cannot get there phrase by phrase. The Ask schema is exactly the contract a language model can fill.

## Open for Sahil (money)
Recommendation:
- Claude Haiku 5.5 fills the Ask from each message. The rules keep picking, guarding and pricing.
- Estimated cost is about 25 paise for a typical 5-message chat: list price $0.10 per million input tokens and $0.50 per million output tokens, at about ₹85/$.
- This needs a small server so the key is never in the public site.

**Sahil, 2026-12-27: not yet.** We stay on the rules only, at ₹0. We'll come back to this when Sahil raises it.
