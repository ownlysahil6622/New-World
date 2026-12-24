# 0006: The first order

Decided by Steve on 2026-12-24. Branch: round9/first-order, stacked on round 8.

## Context

Sahil asked for the next features for first-time users: they should feel "wow, I can order", and the business should convert them to a first order.

The three leads independently found the same drop-offs:

- **Setup is a form.** It asks for diet, allergies, spice and budget before any food appears.
- **An empty first screen.** It shows the orb and three text starters, with no food, price or time.
- **Near-misses can only be fixed by typing.**
- **Hesitation at the first Pay tap.**

## Decision

### 1. One question, then food
Proposed by Jony and Sam.

- **One screen:** "Anything you can't eat?" It shows diet chips (Veg, Jain, Vegan, Eggetarian) and allergy chips together. "Nothing, show me food" is pinned at the bottom.
- **Required answer:** choosing "Nothing" *is* the answer. We never treat silence as "no allergies".
- **Defaults:** spice starts at medium. Budget comes from what you ask ("under 300"). There is no name question.
- **The first sentence fills the rest.** Diet, budget, spice and party size are read from it. One line ("I took: veg · under ₹500 · mild") offers Edit. Allergies are never guessed from text.
- **Demo profile:** "Skip, use a demo" leaves the first run. It moves to You → "Try the demo profile" so testers keep it.

### 2. Your first plate, already picked
Proposed by all three leads.

- **The hero:** home opens on one dish for right now. It fits your answer and the time of day, and comes from a kitchen with a strong on-time record. It is fully priced from a quote and shows the ETA.
- **One true reason, built only from facts we checked.** For example: "Fits veg · no peanuts · ₹233 all-in · 28 min".
- **Popularity:** any popularity line uses the sample data and carries its label (decision 0004).
- **Choices:** "Yes, this one" is pinned and opens the bill. "Something else" opens the ranked picks.
- **One-tap tweaks under the picks.** Cheaper · Milder · Lighter · Different cuisine. Each re-ranks with the same safety checks. No typing needed.
- **Returning customers:** the round 8 ready reorder takes precedence over the first plate.

### 3. A confident first pay
Proposed by all three leads.

- **First bill only:** three plain lines, each one a fact the code has checked.
  - "Every rupee shown, nothing added later."
  - "Allergies checked: peanuts ✓" (or "You told us: nothing to avoid").
  - "Late or wrong? Credit in one tap." The promise already exists (decisions 0003 and 0004), so this costs nothing new.
- **No badges, testimonials or discounts.**

### Plumbing: the first-order funnel
These events stay on the device:

- setup_shown
- setup_done
- first_food_shown
- first_pick_accepted
- tweak_used
- bill_opened
- paid, tagged first_order

/metrics adds the step-by-step drop, new user to first paid %, and the median seconds from app open to the first paid order.

## Said no to

- **First-order coupons, free delivery and countdowns.** We win on honesty, not bribes (decision 0005).
- **A login or phone wall before food.**
- **More than one hero dish on the first screen.**
- **Guessing allergies from text.**

## Needs Julie
Test the first plate against today's starters. Also test whether the reason line and the required allergy question feel caring or presumptuous.
