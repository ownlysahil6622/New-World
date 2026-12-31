# 0034: Mood chips are Set A, "How hungry are you?"

**Date:** 2027-01-01 · **Decided by:** Sahil (founder), on Steve's and José's recommendation

## Context
The chips under Genie's mood question were Something light · Comfort food · Spicy · Quick, under 25 min · A treat.
"Quick, under 25 min" matched zero dishes at the demo address (the fastest range tops out at 26 min), and it is a
delivery time, not a mood. José proposed two sets of moods (docs/design/genie-r37-mood-sets.md).

## Options
- Set A, "How hungry are you?": Really hungry · Just a bite · Light & fresh · Comfort · Something sweet · Surprise me
- Set B, "What are you craving?": Fiery · Feeling healthy · Home-style · Sharing · Sweet tooth · Surprise me
- Keep today's set

## Decision
Set A. Each chip uses José's rule exactly, on the menu's own fields (ai/agent/src/r37/filter.ts `moodFits`).
- The first screen never shows more than 2 dishes of one kind, so "Just a bite" isn't all momos and "Really hungry"
  isn't all biryani.
- "Surprise me" puts dishes for one before "for two" sets.
- A vegan profile doesn't see "Something sweet".
- With "The usual" showing, "Comfort" drops so the list stays at six.

## Why
People opening a food app at mealtime are answering "how hungry am I?". Every chip leads to hundreds of real
dishes rated 4 or more, and none promises a delivery time.

## Open
- The menu tags let Ragi Dosa and Set Dosa into "Light & fresh" and a pizza into "Comfort". The rule is followed as written.
  José may tighten the tags later.
- Typing "something light" on its own still uses the older light rule.
- Set B's "Home-style" and "Sharing" are candidates for follow-up chips.
