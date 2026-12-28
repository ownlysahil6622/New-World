# 0026 — Remove the AI lead role, and match checks to the size of the change

**Date:** 2026-12-28 · **Decided by:** Sahil, on Steve's recommendation

## Context

Round 29 took a long time. Most of the time went into the chain around each fix,
not the fix itself:

- AI work went through two agents: Sam planned and reviewed, Liang built.
- Carmack's reviews and the fixes after them ran in loops.
- Every fix, however small, ran 927 tests and about 8 eval sets, most of them in two modes.

## Options

1. Remove three roles: Sam, Sundar and José.
2. Remove only Sam. Sundar and José are rarely called, so they cost no time.
3. Keep the team and only lighten the checks.

## Decision

- **Sam Altman (AI lead) is removed.** Liang now reports to Steve and owns the
  assistant's behaviour, what it says, and recommendations. Carmack reviews AI code
  the same way he reviews the rest.
- **Sundar and José stay on the bench.** Steve calls them only when their area changes.
- **Checks match the size of the change.** Small fixes get one builder, one review,
  and only the tests and eval sets they touch. Big or risky changes still get the full
  chain: prices, the menu, the bill, payment, allergies, what counts as a "yes", privacy.
  The rules are in `CLAUDE.md`.

## Why

- Removing Sam cuts one handoff from most requests, since most of our work is AI work.
- Removing Sundar and José would save almost nothing.
- Carmack stays because his reviews keep finding real bugs before Sahil sees them.
- The safety and false-yes sets still run on every assistant change. They are fast, and
  they protect what matters most.
- Older design docs that name Sam as the owner of copy or behaviour now mean Liang.

## Update, 2026-12-28

Sahil decided that the full suite runs only when he asks for it, including on big or
risky changes. Each change runs only the tests it touches, plus safety and false-yes for
any assistant change. When a change touches prices, the bill, payment, allergies or
privacy, Steve flags it so Sahil can ask for the full run.
