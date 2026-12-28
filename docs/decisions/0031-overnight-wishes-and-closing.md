# 0031 — Overnight: remember every wish, close the order (round 34)

Date: 2026-12-28 · Owner: Steve · Status: in progress

Sahil's brief (overnight, no questions): a customer should never have to say the same thing twice, and someone
ready to buy should reach payment without being distracted. Parts 1–7 in order, with a restore point before and
after each part.

## Decisions made for Sahil (safest sensible choice)

1. **Restore points are git tags** (`restore/r34-N-...`), pushed to the repo. The live site's gh-pages commit
   before tonight was `028f482f5760` (version nw-1ebf9c0a0b4e). To roll back, republish that commit.
2. **Who does what.** Carmack plans and reviews. Liang builds the agent changes. Werner builds the test bench.
   Guillermo does voice and the version label. Jony and José review wordings. Sam stays out, so Steve makes the
   AI-lead calls.
3. **The test bench comes before Part 1.** Each part needs it to be tested, so it is built first, in new files
   only. The 75 final conversations use foods kept out of the 300 dev ones, and nobody fixing Genie opens them.
4. **"Light" is a real filter**, not just a ranking hint: the customer said it, so every dish must be light.
5. **A cuisine wish leaves out kitchens whose cuisine the data can't confirm.** "Indian" covers the regional
   Indian cuisines in the data (North Indian, South Indian, Punjabi, Mughlai and so on). "Chinese" covers
   Indo-Chinese too.
6. **The closest dish never relaxes diet, allergies or a "no X".** It may miss only one other wish (budget,
   rating, spice, speed, light).
7. **Old tests.** An old test is changed only when it contradicts tonight's brief (for example, it expected a dish
   that breaks a wish the customer said). Each change is listed below with its reason. No test is changed just to
   make it pass.
8. **Checks per part.** The whole test suite runs after each part, not only the touched tests, because Part 1
   touches allergies and prices.
9. **What counts on the test bench.** A yes to the confirm passes if it opens the bill and asks only how to pay
   ("Great. Pay by UPI?"), as in Sahil's example. A swapped dish or kitchen before the yes is a wrong order.
   Asking again after "not ordering" is a failure. "Better than today" is measured against a clean run of the
   version that was live before tonight (tag `restore/r34-0-start`).
