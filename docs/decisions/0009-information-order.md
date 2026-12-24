# 0009: One order for information, one voice per screen (round 12)

Decided by Steve on 2026-12-24. Branch: round12/hierarchy.

## Context
Sahil felt that information across the app could be organised better, and asked us to look at visual hierarchy.

- Julie (research) and José (food) reached the same view on their own: the app leads with its own logic, the match %, while customers lead with their own questions.
- Jony audited every screen. The spec is docs/design/round12-hierarchy-spec.md.

## Decision
1. **Every dish, everywhere, answers the customer's questions in one order:**
   - diet mark, with an allergy line when the dish touches the customer's profile
   - name, then a food line built only from our data ("Black bean patty · mild · serves 1")
   - ₹ all-in · time · ★ rating
   - one reason
   - Not this
2. **Proof lives in the details sheet:** checks, reviews and how the score is worked out. Match % appears once in the app, at the bottom of the sheet, collapsed.
3. **Each screen gets exactly one primary,** four type levels and three weights. Cut more than we add: the hero card goes from 13 elements to 6.
4. **A dish answer shows the dish as a card you can act on,** not an empty screen.
5. **The placeholder-art marker stays,** but quietly: a corner glyph with an accessible label. Honesty isn't negotiable; noise is.

## Calls on Jony's open items
- **`serves` is added to cards.** It's an additive contract change; the data already exists.
- **The first bill keeps decision 0006's three checked lines,** below the price breakdown. The total appears once, big, and again on Pay.
- **Wrong art for some dishes (burger, feijoada → thali): fixed this round.** Sahil's rating called the art our biggest gap.
- **The sheet's kitchen reviews must respect the customer's diet.** A veg customer never sees reviews of non-veg dishes.
- **Out of scope:** José's "how it travels" note (a new data field) and Julie's sheet-open test (next research round).
