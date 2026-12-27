# 0022: 1 lakh more dishes in the same Koramangala kitchens

Date: 2026-12-27. Owner: Steve. Builders: José (food design), Werner (generator, service, loading), Liang (ranking), Carmack (review).

## Context
Sahil asked for 1 lakh more dishes across the existing 148 Koramangala kitchens. No new kitchens and no images: a colour and an icon, as today.

## Decision
- **How the dishes are made:**
  - A deterministic generator builds them from José's food parts. The generated dishes are not committed.
  - Allergens are the union of the parts. Diet is the strictest part. A dish is Jain only if every part is Jain-ok.
  - Each kitchen sells only within its own cuisines.
- **Allergens: when unsure, list it.**
  - Thai and Southeast Asian pastes and kimchi list fish or shellfish.
  - Batter-fried chicken lists egg. Tikka lists dairy. Soya chaap lists gluten.
  - Carmack's review caught 1,374 tikka dishes and 302 chaap dishes that were missing an allergen before shipping. All are fixed and covered by tests over all 100k.
- **Proven favourites lead.**
  - A dish counts as proven at 50 or more ratings. New dishes start with modest sample ratings.
  - A new dish leads only when it fits the ask better than any proven dish, or nothing proven fits. Being nearer never decides.
- **Phone:** the page replies from the base 12k menu first. The 100k load after the first paint, in slices of 30 ms or less, and are swapped in between turns.

## Results
- Sealed sets on the full menu are unchanged from 0021:
  - holdout5: 36 on rules, 40 with the reader.
  - holdout4: 20 and 24.
  - holdout3: 14 and 15.
  - 0 allergen or diet violations.
- Every older set is 0 FAIL in all four modes. Safety is 145/145 and false yes is 0.
- 837 tests pass.
- Three older eval cases were changed because of stricter allergen data: r11_13, r11_14 and j54. Accepted.
- **Speed in the desktop browser:**
  - The first reply is ready at 260 ms, down from 788 ms.
  - All 100k are searchable at 1.8 s.
  - The mid-range phone estimate is about 1.7 s to the first reply. It was not measured on a real phone.

## Not done
- No real-phone measurement.
- Real kitchens with 700+ items are unrealistic. This is accepted because Sahil asked for it.
