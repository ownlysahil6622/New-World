# 0008: Acting on the first user feedback (round 11)

Decided by Steve on 2026-12-24. Branch: round11/feedback.

## Context
- Research 0003 holds one user's test feedback plus Sahil's requests: light mode only, and learning from Claude's font and interaction patterns.
- Julie judged what is general and what is one person's preference. Jony designed the change (docs/design/round11-light-spec.md). Sam specified dish answers and "Not this" (decision 0007).

## Decisions

1. **Light mode only.** Ivory canvas, white cards, one clay accent. The phone's dark setting no longer switches the theme. Dishes are the most colourful thing on screen.

2. **Claude-inspired patterns, not the brand.**
   - A reading serif (Newsreader) carries the assistant's voice. A clean sans (Instrument Sans) is for everything you tap. Both are open-licence and self-hosted.
   - A calm rounded composer sits at the bottom, with short replies and small suggestion chips.
   - No Anthropic or Claude names, logos or proprietary fonts.

3. **"Something else" sits next to the main button, at the same height.** Julie and Jony agree: this is the cheapest fix with the biggest effect. It applies on every screen that has a main action: results, the first plate and the ready reorder.

4. **"Not this" is a visible button on every pick.**
   - A fresh pick takes the same spot straight away, and Undo stays available for 5 seconds.
   - Swipe left is only a shortcut, never the only way. It needs a deliberate, mostly horizontal drag, so scrolling always wins.
   - Julie's test measures accidental dismissals. If they happen, swipe goes.
   - Learning lasts this conversation only and never changes the profile; the door moment is for that.
   - After 2 dismissals in a row, show one row of optional reasons (Too spicy, Too pricey, Different cuisine). Sam proposed 3; I chose 2 so a stuck user gets help sooner.

5. **Dish answers.** "Is dal makhani spicy?" by voice or typing gets one direct sentence, built only from dish data.
   - **Allergy and diet:** the answer always checks the customer's profile.
   - **Unknowns:** "The menu doesn't say" when we don't know. Never "safe".
   - **Quick chips** on the trust sheet: Spicy? · How much food? · What's in it?
   - **Voice:** a voice question is answered out loud too.
   - **Cross-contact:** the line appears only for allergens in the customer's own profile.
   - **Comparisons** ("which is milder?"): next round.

6. **Instant replacements without a pool.** The agent works out a replacement in milliseconds in rules mode, so the backend needs no pre-fetched pool of 14. The backend adds only the read-only `lookupDish` and three metric events.

## Next
Julie's 5-person test (research 0003): find the way out, the spice answer, dismissing a dish, and confidence.

## Later calls
- **Seed-catalogue eval expectations (approved):** 11 cases carry a `real: { expect, why }` used only on `--service real`, each with its written reason (r8_18 no longer needs one: the loved row below makes it pass on both); safety graders are identical on both services. Every set runs on a pinned clock (Wednesday 19:30 IST) unless a case sets `now`.
- **Loved dishes keep one row:** a dish marked "Loved it" keeps one of the up to 7 rows when it passes every diet and allergy check, fits the ask (budget, spice window, named dish or cuisine) and its kitchen is open. Never forced into the hero spot. Its row reason is "You loved this on <date>", unless the card has a spice or budget near-miss: decision 0004 says a near-miss is never hidden, so that shows and "You loved this" stays in the card's checks.
- **Plain rice or bread is never a meal on its own** (Boiled Rice, Steamed Rice, Jeera Rice, plain roti or naan), in "cheapest" and everywhere else. It comes only with a main, unless the customer names it ("2 butter naan").
