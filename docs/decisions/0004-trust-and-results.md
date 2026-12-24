# 0004 — Simple enough for anyone, results you can trust

- **Date:** 2026-12-24 · **Decided by:** Steve · **Branch:** round7/trust-and-results (after the Ember redesign shipped)

## What Sahil said

1. The design looks like 2012. Make it look like 2030.
2. Make it so simple anyone can use it.
3. "I'm not getting trust that these are the right dishes for me."
4. Two big recommendations is the wrong approach. Scrolling through big cards doesn't work.

## Decisions

### A. Results: one best pick plus a short ranked list, not two big cards
- **Top:** "Best for you": one compact hero (about 40% of the screen, not full height), the all-in price, and the reason.
- **Below:** up to **6 more** as **compact rows**: a 56px art tile, dish name, restaurant, all-in price, ETA, rating, and one match line.
  You can scan 7 choices on one screen with almost no scrolling. "Show more" adds 6 more.
- **Above the list:** one row of quick sorts, **Best match · Cheapest · Fastest · Top rated**, that re-sorts instantly.
  It never makes a new request.
- Tap a row to see dish details and trust details. Tap "Order this" to see the bill. Paying still needs its own tap.

### B. Trust markers (what makes "this is right for me" believable)
Each marker has to be checkable. Nothing is vague like "AI picked this".
1. **Checked for you** (real, from your profile, computed in code): ✓ Veg · ✓ No peanuts · ✓ Medium spice ·
   ✓ ₹58 under budget. If something is a near-miss, it says so ("Slightly spicier than you like").
2. **Match score** (real): a % from those checks plus your taste history. The breakdown is one tap away.
3. **Your history** (real): "You've ordered this 3 times" · "From a place you rated well".
4. **What others think** (demo data): dish rating (★ 4.5 · 1.2k ratings), restaurant rating, ordered N times this
   week nearby, 2–3 short reviews on the dish page.
5. **Reliability** (demo data): "On time 94%" for the restaurant, and a hygiene grade (A/B).
6. **Price promise** (real): "All-in price. What you see is what you pay." The bill must match the row to the rupee.
7. **Guarantee** (real): "Not right? Credit in one tap." This is the round 4 feature, shown before you buy.

**Honesty rule:** demo ratings, reviews, on-time % and hygiene grades are sample data in a prototype. The dish
page and the You panel say once, plainly: "Ratings and reviews are sample data in this prototype." We never mix
demo numbers into the "Checked for you" list, which is only real checks.

### C. Simple enough for anyone
- One main action per screen, written in words ("Order this", "Pay ₹694"), never icon-only.
- Big type, plain words, no jargon ("all-in price", not "incl. taxes and fees").
- The home screen shows only: the assistant, 3 ideas for right now, and Browse.
- Every screen answers "where am I, what can I do" in under 3 seconds.

## Contract

`services/orders/src/types.ts`:
- `Dish`: `rating?: number` (1 decimal, 3.6–4.9), `ratingCount?: number`, `ordersThisWeek?: number`.
- `Restaurant`: `rating?`, `ratingCount?`, `onTimePct?: number`, `hygiene?: "A" | "B"`,
  `reviews?: { dishId?: string; name: string; stars: number; text: string }[]`.
- `OptionCard`:
  - `match?: { score: number; checks: { label: string; ok: boolean; kind: "diet" | "allergy" | "spice" | "budget" | "history" }[] }`
  - `social?: { rating?: number; ratingCount?: number; ordersThisWeek?: number; restaurantRating?: number; onTimePct?: number; hygiene?: "A" | "B" }`
  - `history?: { timesOrdered?: number }`
- `AgentReply.options` may hold up to **7**, ranked best first. `options[0]` is the hero.

## Later calls (Steve, after Jony's design)

- **Design approved** (docs/design/trust-results-spec.md, mockup `?s=results` / `?s=trust`): compact "Best for you"
  hero plus 6 rows, sorts re-rank on the device, and a tap opens the trust sheet (it never silently selects).
- **The match % must add up in front of you.** `match.parts` sum exactly to `match.score`: Spice 30, Budget 25,
  History 25, Asked-for 20. No hidden "starting point".
- **Every row reason is a checkable fact** ("₹76 under budget", "Ordered 2 times", "Fastest: 22–32 min"), never a
  vibe ("Quick and mild").
- Dish-level reviews are not needed yet: the sheet says "About this kitchen" honestly.
