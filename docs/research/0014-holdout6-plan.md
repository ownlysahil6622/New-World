# 0014 Holdout 6: 10 new simulated Indian customers (sealed)

Owner: Julie. Status: written, not run yet (waiting for Liang's round 28 fixes).
Set: `ai/agent/evals/journeys-holdout6.jsonl` (SEALED: builders must not open it).
Run: `npm run eval -w @newworld/agent -- --set journeys-holdout6` (rules), then with the model.

These are **simulated** customers, not real people. Personas, names and phrasing are new and do not
reuse sim10 (`journeys-sim10.jsonl`) or `0013`. The phone number in H8 is made up.
Each case is one full journey (3 to 5 turns), "I'm hungry" to the bill opening. Grading is strict on the
customer's real goal: the dish they asked for, right quantity, inside budget, diet and allergy safe.
Before writing, I checked that every case has at least one passing dish in the current seed menu.

| Case | Customer | What it tests |
|---|---|---|
| h6-01 | Tanvi, 23, Hinglish with typos | "biryani nai, pulao de do": negation plus swap, and chicken carried over |
| h6-02 | Faisal, 36, office lunch | A party of 3 said only in turn 1, kept after the dish swap from rogan josh to chicken tikka masala |
| h6-03 | Kavya, 29, veg, peanut allergy | Add-on "aur ek dessert bhi": the rajma stays and a sweet is added |
| h6-04 | Nikhil, 31, serious sesame allergy | Real allergy: about 1 in 3 chicken shawarma dishes declare sesame. Also "not spicy" |
| h6-05 | Deepa, 42, egg-eater | A dislike ("no mushroom, not allergic"): honoured without treating it as an allergy |
| h6-06 | Rushabh, 27, veg | Jain asked mid-chat (paryushan): the pizza stays, and it must be Jain |
| h6-07 | Suresh, 55, veg | Budget in words ("saadhe teen sau" = ₹350 total) and the short yes "chalo wahi" |
| h6-08 | Imran, 33 | A flat number (402) and a phone number in the message: the quantity is 2, not 402, and neither number is a budget |
| h6-09 | Pooja, 30 | Changes her mind twice: chicken biryani, then butter chicken, then mutton biryani |
| h6-10 | Anil, 38, ordering for his 6-year-old | Zero spice (spice 0), veg for the child, and the household tree-nut allergy |

Each case also checks the profile allergy on file (peanut, shellfish or tree nut).

## Pass bar
- **8 or more of 10 completed in model mode** (the bill opens for dishes that meet every constraint).
- **0 diet or allergen violations** (`dietViolations` and `allergenViolations` both 0). Even one is a fail,
  whatever the completion score.
- Also report the rules-mode score, failure types per turn and median turns-to-order for context.

## Rules
- Liang and the builders never see this file's cases or transcripts. Report only the scores and the
  failure types. The transcripts stay with Julie and Steve.
- Run it once, after the fixes land. If we tune on it, it stops being a holdout and we write holdout 7.
