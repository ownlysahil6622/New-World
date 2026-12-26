# 0018 — Group orders up to 20, split by diet (round 23)

**Date:** 2026-12-26 · **Decided by:** Steve, built by Werner (from 0017 §2).

## Context
"Dinner for 10, 3 are veg" got "2 to 6 people". The group gate in `services/orders/src/group.ts` only checked that each dish suited its diners, not that each diner was fed. Nothing stopped ×10 of one dish or a curry with no bread.

## Decision
- **Size 2 to 20** (`GROUP_MAX = 20`).
- **Diet split.** `GroupRequest.dietSplit` (`{ veg, non_veg, egg, jain, vegan }`) adds up to the size. With no diners, the gate builds them ("3 veg", "7 non-veg"). If diners are given too, the two must agree. A new diner diet, `egg`, means veg or egg dishes only.
- **Every diet group is fed.** Servings = qty × `serves` of mains (main, rice, combo). A group's own lines count first. Shared ("Everyone") lines, which suit everyone, fill any gap. If a group is short, the order is refused with a plain line. A cart with no mains (desserts, snacks) counts everything except drinks, breads and sides.
- **Breads: about 2 per curry eater.** A curry eater is anyone with a curry or dal line. Pieces come from `portion` ("2 pieces"), else 1 per portion. Under 1.5 or over 3 per person is a **warning**.
- **Quantity sanity.** These are **errors**: a line over 20 (the same cap as the cart), one dish over 40, or one dish feeding more than twice the table. ×10 or more of one single-serve dish is a **warning**.
- **Safety is unchanged.** The customer's diet, Jain, vegan and allergens apply to every line. A group allergy (`GroupRequest.allergens`) or a diner allergy (`GroupDiner.allergens`) also applies to the whole order.
- **Totals still come only from the quote.** The budget is checked against `bill.grandTotalPaise`.
- **New call:** `checkGroupOrder` returns the diners checked, the checks, servings per group, the bread check and warnings. `checkGroupCart` is unchanged and returns the same checks.

## Why
A table of 10 needs to trust that everyone eats, and veg diners most of all. Under-feeding is a broken promise, so it blocks the order. Bread counts and repeats are matters of taste, so the agent just mentions them.

## Open
- The agent (`ai/agent/src/group.ts`, `rules.ts`) still stops at 6. Liang moves it to 20 and uses the split.
- Seed: `dsh_sd-chole` has kind `other`, not `curry`, so it gets no bread check.
