# 0012: Koramangala only, for now

- **Date:** 2026-12-25 · **Decided by:** Sahil (founder), carried out by Steve and Werner
- **Status:** accepted

## Context
Our kitchens were spread over 10 Bengaluru areas, most of them thin (4–7 kitchens each). Sahil: "Build for just
one location, Koramangala. Get rid of the rest. Map all the restaurants and dishes there so we have more data.
Koramangala by default."

## Decision
- All 129 kitchens and 3,203 dishes are in Koramangala. The 47 kitchens from other areas got new, distinct spots
  inside Koramangala; their dishes, prices and allergens did not change. Blurbs and sample-review lines no longer
  name other areas.
- All demo customers live in Koramangala, and Koramangala is the default area. The area list comes from the data,
  so it now has exactly one entry.
- `services/orders/scripts/koramangala-only.mjs` (deterministic, `--check`) and `test/koramangala.test.ts` keep it
  that way. Anyone re-running an old menu generator must run it, then `trust-data.mjs`.

## Effect for the customer (demo customer Ananya)
Median distance 4.4 km → 1.0 km, median delivery fee ₹41 → ₹25, median ETA start 40 → 28 min, kitchens in range
116 → 129.

## Why
One dense neighbourhood is a better test of the 2030 experience than ten thin ones: more choice per request,
honest short delivery times, and one place to get right before we expand.

## Later
Expanding to a second area means reversing this: an area list with more than one entry, and the "Change area"
control back in the UI.
