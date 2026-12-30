# 0032 — Genie round 36: order memory, honest no-match, six options

Date: 2026-12-30. Decided by Steve after Carmack's diagnosis and José's review.

## Context
Sahil's test: "thali" then "under 200, 4+, under 30 min" gave a Bun Maska Chai Combo; a correction repeated it;
"broader categories" got a fallback; lunch always offered wrap / thali / rice bowl; replies read every price and rating;
only 3 options showed.

## Causes (Carmack)
1. The wish list did keep "thali". The menu data labels every combo as kind "thali" (228 dishes, 37 real thalis),
   so the check let a chai combo through as a thali.
2. Nothing reads a correction ("I asked for a thali"), so the same search ran again.
3. No "browse categories" intent; "apart from" was read as wanting those dishes; off-topic words run before food intent.
4. Lunch categories are a fixed list per meal.
5. One reply template for every card; screen text is spoken as-is.
6. Three cards hard-coded in five places.

## Decisions
1. **Extend the existing wish list; no second state.** Add shown, selected, excluded kinds, last intent, last reply key.
2. **Fix the data, not a word list.** Combos not named thali / meals / bhojan / sadya / oota get kind "combo" (Werner).
3. **Prices mean the total the customer pays**, as before (0031). "Under 200" = total ≤ ₹200.
4. **Dish and filters are strict.** No match → say so, closest real option of the same dish, one way forward.
5. **Never the same reply twice in a row**, judged by the options shown plus the text without its question.
6. **Six cards on screen** (top pick plus 5 rows); only the best 2 spoken; "more" never repeats.
7. **Categories come from the menu data**, counted from open dishes, never a fixed list.
8. **"Forget that, I want X"** switches to X and asks whether to keep the old filters.
9. **Unclear speech** gets one short question; the off-topic reply only when clearly off topic and no food words.
10. **Every turn logs the raw text and the detected intent.**
11. **Opening chips stay as they are until Sahil picks** (José recommends Set B; see docs/design/genie-r36-voice-and-openers.md).
