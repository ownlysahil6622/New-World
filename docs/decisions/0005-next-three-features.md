# 0005 — The next three features

Status: decided by Steve, 2026-12-24. Branch: round8/next-three (stacked on round 7).

## Context
Sahil asked the team to pick and ship the next three features end to end. Proposals came from:
- Sundar (product): ready reorder, taste memory, group orders.
- Sam (AI): ready before you ask, memory you can see, a spending limit.
- Jony (design): ready when you open, pay in one sheet, the door moment.

## Decision

### 1. Ready when you open
All three leads ranked this first. It serves the under-60-seconds and repeat-in-30-days targets.
- When there is a clear pattern (the same dish ordered 2 or more times), home opens on that order, fully priced.
- **It shows:**
  - The all-in price from a fresh quote.
  - The ETA.
  - One true reason, for example "You've ordered this 3 times · most often on Fridays".
  - What changed since last time, for example "₹20 more than last time". If the kitchen is closed, it says so and offers the closest safe match.
- **Controls:** one pinned "Order again · ₹X" opens the bill, and "Something else" sits underneath.
- **Re-checks:** diet and allergens are checked again in code.
- **Tap to pay:** paying still needs the customer's tap.
- **No pattern:** with no clear pattern, home stays as it is today.
- **After delivery:** the delivered screen offers "Order again".

### 2. The door moment, plus taste memory you can see
Sundar's and Sam's memory ideas merged with Jony's door moment.
- **On delivery:** a calm full screen shows "Delivered · N min early/late" with three pinned choices.
  - "Loved it"
  - "Not for me", with one optional tap for a reason: too spicy, too bland, too oily, too small.
  - "Something's wrong", which goes to the existing one-tap credit.
- **Notes:** each answer becomes a note under You → "What I've learned". Every note shows where it came from and its date, and has Delete.
- **Ranking:** notes nudge the ranking only.
  - A loved dish can earn the reason "You loved this on 12 Dec".
  - A "not for me" dish drops out of picks.
  - "Too spicy" lowers the spice the agent aims for.
- **Limits:** notes never relax diet or allergies. A deleted note stops counting on the next message.
- **No stars:** there are no star ratings and no forms.

### 3. Small group orders
From Sundar. It moves "the usual" up a level from one person to a household.
- **One sentence:** "dinner for 4, one is veg, under 1200" becomes one restaurant, one cart sized for 4, and one bill.
- **Checks:** the veg person's dishes are checked as veg. The profile's allergies apply to everyone. The budget covers the whole group.
- **Trust sheet:** it says who each dish is for and that each check passed.
- **Size:** 2 to 6 people. Talk edits still work.
- **Out:** split bills, share links, more than one restaurant.

### Plumbing: local metrics
Events are logged on the device: first message, first pick accepted, paid, reorder, door answer. A hidden page shows our three launch targets. Without it we cannot tell whether any of this worked. None of it leaves the phone.

## Said no to
- **Spending limits and auto-pay.** They break "no payment without a tap" before we have earned trust (Sam agreed).
- **Coupons, points, streaks.** These are dark patterns against our honesty edge.
- **Pay in one sheet.** The bill is where credit and consent live, so we keep it. We may revisit it after the customer test.
- **Push notifications.** They need real infrastructure and consent.

## Needs Julie
Test whether a predicted reorder feels helpful or creepy. The honest reason and the "Something else" button are our hedge.
