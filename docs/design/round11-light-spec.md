# Round 11: one light theme, calmer controls, "Not this", quick answers

- **Owner:** Jony · **Builds:** Guillermo · **Answers copy:** Sam · **Date:** 2026-12-24 · **Branch:** round11/feedback
- **Why:** `docs/research/0003-user-feedback-assistant.md`. Dark hides the food; big buttons trap people; there is no quick "no"; people want a quick answer to "is it spicy?".
- **Tokens:** `docs/design/tokens-2030.css`, rewritten in place (same names, new values, new tokens marked NEW). No new file: `layout.tsx` already imports it, and one source of truth is cleaner.
- **Supersedes:** colour, type and shape in `2030-visual-direction.md`; §1 bottom bar and the sorts row in `trust-results-spec.md`. Everything else in those specs still holds.

## 0. The idea in four lines

1. **Paper, not night.** Ivory canvas, white cards, one clay accent. Food art is the only thing with strong colour.
2. **The assistant speaks in a serif; everything you touch is sans.** You always know who is talking.
3. **Every pick can be refused in one visible tap,** and something new takes its place at once.
4. **"Something else" sits beside the main button, always.** No one hunts for the way out.

What we took from studying calm assistant products (patterns only, no names, logos or fonts): a warm off-white page, a reading serif for the assistant's words, a rounded composer pinned at the bottom, short replies with suggestion chips under them, small quiet inline actions, hairlines instead of heavy shadows, and visible "thinking". What stays ours: the food art as hero, the orb as the voice, every rupee shown, pinned money actions.

## 1. Light only

- One theme. Delete every `[data-theme="dark"]`, `[data-theme="light"]` and `@media (prefers-color-scheme: …)` block in `chat.css` and `tiles.css` (lines today: 219, 474, 586, 826 and the `.moment__art` variants). Keep the light values as the only values.
- `:root { color-scheme: only light; }` (in tokens) stops Android forced-dark repainting us.
- `layout.tsx`: `themeColor: "#FAF7F2"` (single value), `colorScheme: "only light"`. PWA `statusBarStyle: "default"` (dark text on ivory). Manifest `theme_color` and `background_color`: `#FAF7F2`.
- Remove any theme toggle or `?theme=` handling from the app (keep the mockup's if you like; it is not shipped).
- Hard-coded cream-on-dark values (`#F8F2EA`, `rgba(8,6,5,…)`, `.btn--light`, `.btn--glass-dark`, `.moment__art::after`, tile scrims) all go. Search for `F8F2EA` and `8, 6, 5`: each hit becomes a token.

## 2. Tokens (summary; exact values in the CSS)

### Colour, with contrast on the canvas `#FAF7F2`

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `bg` | #FAF7F2 | canvas | — |
| `bg-2` | #FFFFFF | cards, composer, sheets, secondary buttons | — |
| `bg-3` | #F2EDE4 | wells, chips, answer blocks, skeletons | — |
| `bg-4` | #E9E2D6 | pressed bg-3 | — |
| `line` / `line-strong` | #E5DED2 / #CFC6B8 | 1px hairlines (decorative) | — |
| `ink` | #1C1915 | primary text | 16.4 (17.5 on white) |
| `ink-2` | #4F4840 | secondary text | 8.4 |
| `ink-3` | #6B6258 | captions, meta (smallest grey) | 5.6 (5.1 on bg-3) |
| `accent` | #B5532C | primary fill, mic, focus ring | white on it 4.95 |
| `accent-press` | #96421F | pressed primary | white on it 6.8 |
| `accent-ink` | #A84B26 | clay as text | 5.3 (4.9 on bg-3) |
| `accent-tint` | #F6E7DF | swipe field, selected chip | accent-ink on it 4.7 |
| `ok-ink` / `ok-tint` | #2D6A3E / #E7F1E9 | checks | 6.1 / 5.6 on tint |
| `near-ink` / `near-tint` | #8A4A00 / #FBEFD9 | near-misses | 6.4 / 6.0 on tint |
| `allergy-ink` / `allergy-bg` | #A3123C / #FBE8EC | allergy | 7.3 / 6.6 on tint |
| `star` | #A55F00 | ratings | 4.6 |
| `toast-bg` + `toast-action` | #1C1915 + #F2A27E | undo toast | white 17.5, Undo 8.5 |
| `veg` / `nonveg` / `egg` | #178A43 / #C8322F / #B26F00 | diet marks (graphic, ≥3:1) | 4.4 / 5.3 / 4.1 on white |

**One accent rule:** clay fills exactly one thing per screen: the primary pinned button (or the mic when no primary exists). Clay text is for links and the "New" tag only.

### Fonts

| Role | Font | Why |
|---|---|---|
| Assistant's voice (questions, replies, answers, reasons) | **Newsreader** variable (OFL 1.1, `@fontsource-variable/newsreader`, opsz + italic files) | A serif drawn for reading on screens, with optical sizes 6–72, so it is crisp at 15px and graceful at 30px. Warm, contemporary, not bookish. Gives the "someone thoughtful is talking" feel without any licensed face. |
| UI (names, prices, buttons, chips, labels) | **Instrument Sans** variable (OFL 1.1, `@fontsource-variable/instrument-sans`, wdth file) | Quiet, slightly warm grotesque with clear numerals and a narrow width axis for long dish names. Calmer than Bricolage, which was a display face doing UI work. |

Bricolage retires: two fonts, one job each. Money and time stay sans with `tabular-nums`. Serif never appears on a button.

### Type scale

| Token | Font | Size / line / weight | Use |
|---|---|---|---|
| display | serif | 30 / 1.15 / 440, −0.015em | the moment's question ("Masala dosa from Tulsi?"), screen headlines spoken by the assistant |
| voice | serif | 17 / 1.5 / 400 | assistant replies, Q&A answers, the results header line |
| voice-sm | serif | 15 / 1.45 / 400 | reasons inside cards, "I took…" line |
| hero | sans | 40 / 1.0 / 640, −0.03em, tabular | bill total, countdown |
| title | sans | 22 / 1.2 / 620 | dish name on hero, first plate, sheet |
| headline | sans | 17 / 1.3 / 600 | row names, section heads |
| body | sans | 16 / 1.45 / 430 | |
| label | sans | 15 / 1.25 / 560 | buttons, chips |
| caption | sans | 13 / 1.35 / 500 | meta, notes; smallest text allowed |
| eyebrow | sans | 13 / 1.3 / 560, **sentence case**, ink-3 | drop `text-transform: uppercase` in `.t-eyebrow` |

### Shape, shadow, sizes

- Radii: tags 8 · chips 12 (rounded rectangles, not pills) · **buttons 14** · rows/wells 16 · cards 20 · composer 24 · sheets 28 · pill only for the live pill, the mic and toasts.
- Depth: white card = `bg-2` + `--nw-edge` (1px `line` hairline) + `--nw-shadow-card`. Composer: `--nw-shadow-composer`. Nothing heavier except sheets and the toast.
- Pinned primary 52 high. Every tap target ≥44×44, including chips (visual 36, hit 44 via padding or `::before` inset −4px).

### Components that change everywhere

| Component | Spec |
|---|---|
| **Primary** `.btn--primary` (replaces `.btn--solid` and `.btn--ember` for money actions) | `accent` fill, white 16/600 label, radius 14, 52 high. Press: `accent-press`, scale 0.98. Disabled: `bg-4` fill, `ink-3` text (no opacity tricks). |
| **Secondary** `.btn--secondary` (new) | `bg-2`, 1px `line-strong` inset, `ink` 16/560, radius 14, 52 high. Press: `bg-3`. |
| **Text button** `.btn--text` | `ink-2` 15/560, 44 high, no fill; press fills `bg-3`. |
| **Chip** `.chip--btn`, `.pick` | `bg-2`, 1px `line` inset, radius 12, 36 visual / 44 hit, 15/560, padding 0 14. Selected: `accent-tint` fill, `accent-ink` text, 1px `accent` inset. Chips always wrap or scroll in one row; never stack into a column of big buttons. |
| **Composer** (new, replaces the dock) | See §3. |
| **Assistant line** (new) | Orb mini 20 + serif `voice` text, no bubble, no background. The user's own words: right-aligned `bg-3` block, radius 16, sans body, max 80% width. |
| **Thinking** (new) | Orb mini breathing + serif italic `voice-sm` in `ink-3` with a soft shimmer: the agent's real steps, one at a time, cross-fading ("Reading what you asked" → "Checking 38 kitchens nearby" → "Leaving out peanuts"). If the agent sends no steps: "Thinking…". Never more than 3 lines; replaced in place by the reply. |
| **Undo toast** (new) | Floats 12 above the pinned stack, centred, max 335 wide, 48 high, radius pill, `toast-bg`, white 15/520 text + "Undo" 15/640 in `toast-action` (44 hit). 5s, pauses while touched or focused. `role="status"`. |
| **Diet mark, spice dots** | Same shapes, new colours above. Spice dot off = `bg-4`. |

## 3. The pinned bottom stack (all conversational screens)

Top to bottom, inside one `glass` layer with a 20px fade above it:

1. **Undo toast** when present (floats, does not push).
2. **Action row**, when there is a decision: `[Something else]` secondary + `[Primary · ₹X]` primary, gap 8.
   - Something else: auto width, min 120, padding 0 16.
   - Primary: flex 1. Label "Yes, this one · ₹233", "Order again · ₹412", "Order Dosa · ₹156". If the label does not fit on one line, drop the dish name: "Order · ₹156". The aria-label always says the full sentence.
3. **Composer**, 12 below: `bg-2`, radius 24, 52 high (grows to 4 lines, max 132), hairline + `shadow-composer`. Placeholder in `ink-3` sans 16: **"Ask about a dish, or say what you want"**. Right: 44 round **mic** button, `accent` fill, white mic glyph (the one clay thing if there is no primary). When text is typed it becomes a send arrow, same place, same size. Focus: hairline becomes `line-strong`.
4. Safe area + 8.

Height with action row: 8 + 52 + 12 + 52 + 8 + safe area. The stage's bottom padding is the measured `--pinned-h` + 24, as today.

**Where it appears:** home / first plate, ready reorder, results, explore. **Not** on setup, sheets, bill, tracker, door, You: those keep their single pinned action bar as today, restyled with the new buttons.

**Voice:** tapping the mic opens the listening stage as today (orb stage 168, live transcript in serif display), on the ivory page. The orb keeps its warm colours; drop the purple "mind" layer; thinking = the orb's slow spin plus the thinking line.

## 4. Screens

### 4.1 Setup ("Anything you can't eat?")

- Ivory page, no art. Top: brand caption `ink-3`. Question in serif display 30: "Anything you can't eat?". One serif `voice-sm` line under it, `ink-2`: "I'll never show you anything that breaks this."
- Two groups with sans headline labels: "I eat" (Veg · Jain · Vegan · Eggetarian · Everything) and "Keep out" (Peanuts · Dairy · Gluten · Shellfish · Eggs · Soy · + Other). Chips as §2: wrap, 8 gap. Allergy chips when selected: `allergy-bg` + `allergy-ink` + 1px allergy inset, with a ✓.
- Pinned bar: one primary full width. Label is live: **"Nothing, show me food"** when nothing is picked, **"Done · show me food"** once anything is picked. "Skip" stays out (decision 0006).

### 4.2 Home and the first plate (also the ready reorder)

The big change: **the art is no longer full-bleed under a dark scrim.** It sits in a card, and the words sit on paper.

- Top bar 56: brand caption left, "You" right (44 round, `bg-2` + hairline, sans 13/600 initials or "You").
- **Art card:** full width minus 40, height 240 (4:3-ish), radius 20, light family field (§4.9), hairline. "Illustration" tag bottom-left: white 92% pill, `ink-2` 11/600, radius 8.
- 16 below: eyebrow (sans 13 `ink-3`): "Friday, 8 pm · for you" or "Your first plate".
- Question in serif display: **"Masala dosa from Tulsi Tiffin Room?"**. Long names: step down to 26.
- Meta line, sans 15 `ink-2`: veg mark · "28 min" · "★ 4.3" (`star`).
- Price line: sans 22/640 tabular "₹233" + caption "all-in".
- Reason, serif `voice-sm` `ink-2`, one line: "Fits veg · no peanuts · on time 9 of 10" (facts only, decision 0006).
- **Quick-question chips** (new, under the reason, one wrapped row): **Spicy? · How much food? · What's in it?** Tapping one shows the answer inline (§7).
- Pinned: `[Something else]` `[Yes, this one · ₹233]` + composer. Ready reorder: `[Something else]` `[Order again · ₹412]`.
- Below the fold (unchanged in content): ideas rail, restyled to white tiles with light fields.

### 4.3 Results

Replaces the round 7 layout from the top down. Same data, same rules, more picks on screen.

| Zone | Spec |
|---|---|
| Header | Orb mini 20 + serif `voice`: **"7 light dinners for you."** then on the next line sans caption in `ok-ink` with a tick: "All veg and peanut-free. Checked." |
| Sort | No segmented row any more. Right of the header's first line: a text button 44 high, sans 15/560 `ink-2`: **"Best match ⌄"**. Opens a small menu sheet (radio list: Best match · Cheapest · Fastest · Top rated). Saves a 56px row. |
| Tweak chips | One row under the header, scrolls sideways if needed: **Cheaper · Milder · Lighter · Different cuisine** (only those the agent says can still change something, decision 0006). |
| Hero | White card, radius 20, hairline + `shadow-card`. Art band 128 (light field, tag top-left "Best for you" as a white pill, match pill top-right "97% match" white pill with ok-ink ring). Body padding 14/16: name (title 22) + price (sans 26/640) on one line; restaurant · ETA · ★ in caption `ink-3`; two checks in `ok-ink`/`near-ink` caption; history line. **Footer row** (new): quick-question chips **Spicy? · How much? · What's in it?** left, **"✕ Not this"** text button right (44 hit, `ink-2` 14/560). |
| Rows | 76 high, no dividers, see below. |
| End of list | Serif `voice-sm` `ink-3`: "That's everything that fits right now." + chips "Allow ₹350" · "Look further". (Replaces "Show 6 more" once the pool is empty; while the pool has more, keep "Show more" as a 44 text button.) |
| Pinned | `[Something else]` `[Order Dosa · ₹156]` + composer. The primary orders the hero, as before. |

**Row (76):** `[art 56, radius 12] 12 [middle, flex] 8 [right column, auto]`.
- Middle: diet mark + name (headline 17/600, one line, ellipsis); restaurant · ETA (caption `ink-3`); match line (caption 600, `ok-ink` or `near-ink`: "86% match · Lightest pick").
- Right column, right-aligned: price (sans 19/640 tabular) on top; under it **"✕ Not this"**: sans 13/560 `ink-3`, visual pill 28 high `bg-3` on press only, **hit area 44 high × ≥72 wide**.
- The row is one "open" button (stretched-link pattern: the open button covers the row; "Not this" sits above it with its own focus stop). Tap row = open trust sheet, as today.

At 375×812 with the composer: header, chips, hero and 3 full rows before scrolling (round 10 showed hero + 4 rows but had no "no" and no way out; the sort row is gone to pay for it).

### 4.4 Trust sheet

- `bg-2` sheet, radius 28 top, scrim `--nw-scrim` (no blur needed on light). Art 172 on its light field, Close 44 white round button top-right.
- Identity: eyebrow caption; name in title 22; description in serif `voice-sm` `ink-2` (it is the kitchen telling you, through us).
- **Quick-question chips** right under the description: Spicy? · How much food? · What's in it? · Good for kids? (Sam decides the final set). Answers appear inline right under the chips (§7).
- Price, "Checked for you" well (`bg-3`, radius 16), promise, sample reviews: same content and order as `trust-results-spec.md` §3. Well checks use `ok-ink`/`near-ink`; stars `star`.
- Pinned bar: stepper (`bg-3`, radius 14) + primary "Order this · ₹156". Under the bar, a quiet "✕ Not this" text button is **not** added: the sheet's Close is the way out, and "Not this" lives on the list.

### 4.5 Bill

- White card on ivory, radius 20, hairline. Restaurant + dish lines in sans; total in hero 40 tabular; breakdown caption `ink-3`.
- First bill's three checked lines (decision 0006) in `ok-ink` caption with ticks, inside an `ok-tint` well radius 16.
- Pinned: **Pay ₹710** primary (clay, 52, the only clay on screen). Under it caption `ink-3`: "Nothing is paid until you tap Pay." "Change" is a secondary button left of Pay only if it exists today; otherwise keep it as a text button above.
- The test-payment stripe (`.testpay`): `near-tint` with a 45° stripe of `#F5DFB8`, text `near-ink`.

### 4.6 Tracker

- Map on light ground: ground `#EFE9DF`, lanes `#FFFFFF` 6px, parks `#DCE9D6`, route `ink` 4px, rider dot `accent` with white 2px ring, home pin `ink`. Remove dark glows; keep a soft clay pulse (accent at 20%) on the rider.
- Card under the map: white, radius 20. Countdown in hero 40 tabular "12 min"; status line in serif `voice`: "Ramesh has picked it up. Coming via 80 Feet Road."
- Live pill stays dark (`pill-bg`): it is the phone's, not the page's.

### 4.7 Door moment

- Ivory full screen. Food art card 260 high, radius 20 (no dark veil). Serif display: "It's here. Enjoy your dosa." Reasons as serif `voice-sm`. Rating chips (`chip`, 44 hit). "Something wrong?" text button `allergy-ink` only if a problem path; otherwise `ink-2`.
- Pinned: one primary "Done".

### 4.8 You

- Ivory page. Sections as white cards radius 20 with hairline, 16 gap. Section heads sans headline. What we learned: serif `voice-sm` lines ("You like it mild. You order dosa on Fridays."). Switches: track `bg-4` off, `accent` on, thumb white.
- **Remove the Theme row** if any exists. Add nothing new.
- Footer caption `ink-3`: "Ratings and reviews are sample data in this prototype."

### 4.9 Food art on light (tiles.css, mine)

Fields move from deep to light. Keep the radial highlight but warm it: `radial-gradient(ellipse 70% 90% at 72% 50%, rgba(255,255,255,0.55), transparent 70%)`.

| Family | Field | Family | Field |
|---|---|---|---|
| biryani | #F3E1CC | healthy | #E0EBDD |
| south | #DFEBDC | thali | #F1E3CF |
| tandoor | #F2D9CF | chaat | #F2E4CC |
| wok | #F0DAD3 | cafe | #EBDFD3 |
| italian | #F3DCD2 | sweet | #E9DFEC |
| neutral | #EEE8DF | | |

- Delete the left dark scrim on `.tile--card::after` and the cream text-shadow: no text sits on art any more.
- Plate shadow: `drop-shadow(0 8px 16px rgba(60,40,20,0.18))` on `.tile__art` so the dish lifts off the field.
- `.tile__label`: white 92% pill, `ink-2`. Photos (`.tile--photo`) unchanged.
- I will review every family on screen in the first build; if a drawn plate loses its edge on its field I will tune that field, not the art.

## 5. "Not this": tap, swipe, undo

**Where:** on the hero (footer, right) and on every row (right column). Also by voice ("not this one", "not the dosa", "hatao") and keyboard (Delete or Backspace on a focused pick).

**What happens, in order (tap or committed swipe):**

1. The pick slides left off its slot, 200ms `ease-out`, fading to 0.
2. **In the same slot**, the best unseen pick from the pool (same sort, same safety rules) slides in from the right, `spring-gentle`, and wears a small **"New"** tag (caption 600 `accent-ink` on `accent-tint`, radius 8) for 4s. The list never jumps; nothing else moves.
3. The undo toast shows: **"Removed Masala Dosa · Undo"**.
4. Polite live region: "Removed Masala Dosa. Showing Veg Kootu instead. Undo is available."
5. The primary button follows the hero, as today. If the hero was removed, the new hero's tag reads **"Another good fit"** (it is not claimed as best), and the button updates.

**Pool empty:** the slot collapses (height to 0, `spring-gentle`), rows below close the gap, and the end-of-list line appears. If every pick is removed: no hero, serif `voice`: **"None of these. Tell me what you'd like instead."** + tweak chips; the composer gets focus (keyboard does not open on its own; the mic pulses once).

**Undo:** tapping Undo within 5s puts the removed pick back in its slot (the replacement returns to the unseen pool), same motions reversed. Only the latest removal is undoable; a new removal replaces the toast and restarts the timer. Undo is also "undo" or "wapas" by voice.

**Swipe-left (shortcut, never the only way):**

- On the hero and on rows. Starts only after 10px of horizontal travel within 30° of horizontal, so vertical scroll always wins. Swipe right does nothing (12px rubber band).
- The pick follows the finger 1:1. Behind it, a field fills the slot: `bg-3`, right-aligned "✕ Not this" in `ink-2`. Past the threshold the field turns `accent-tint`, the label turns `accent-ink`, and the phone ticks once (`navigator.vibrate(8)` where allowed).
- **Commit:** released past 35% of the width, or flung left faster than 0.6 px/ms. Otherwise it springs back (`spring-snappy`).
- One pick at a time; a second finger cancels. Reduced motion: no follow, the commit is a 120ms fade and the new pick fades in.

**What it teaches the assistant:** the dismissed dish is not shown again in this session, and "less like this" is a soft signal for the session only. Sam decides whether it is ever remembered; if it is, it must show up in You → what we learned, where it can be forgotten.

**Analytics** (on device, like the funnel): `pick_dismissed` {via: tap|swipe|voice|key, slot, wasHero}, `pick_dismiss_undone`, `pool_exhausted`.

## 6. Where "Something else" lives

- **Always in the pinned action row, left of the primary, same height, same row.** Never below, never a link.
- First plate and ready reorder: as decision 0006 (opens the ranked picks).
- Results (new meaning, same words): **swap the whole set for the next 7 unseen picks** under the same rules. The assistant line becomes "Here are 7 different ones. Or tell me what you're in the mood for." and the composer placeholder becomes "Say what you'd like…". Undo toast: "Showing new picks · Back".
- Pool empty: the button stays and focuses the composer with the line "That's all that fits your rules. What should I change?" plus tweak chips. It is never disabled: there is always a way forward.

## 7. Quick answers to dish questions

**Ways in:** the quick-question chips (first plate, hero, trust sheet); typing in the composer ("is dal makhani spicy?"); voice.

**Where the answer appears:** next to the dish it is about, never in a separate chat log.

| Asked from | Answer shows |
|---|---|
| A chip on the first plate or the hero | An answer well opens right under the chip row, inside that card. |
| A chip in the trust sheet | Under the chip row in the sheet. |
| Composer or voice, dish on screen | That dish's card or row scrolls into view; an answer well opens under it (rows expand: the well sits below the row's 76). The card gets a 1px `accent` hairline for 2s so the eye finds it. |
| Composer or voice, dish not on screen | A reply turn at the top of the content: serif answer + a mini dish row (art 40, name, price, "Open"). |

**Answer well:** `bg-3`, radius 16, padding 12/14, margin-top 8. Inside:

1. Orb mini 20 + **serif `voice` answer**, one or two sentences, starting with the direct answer: "**Mild.** Creamy, with very little chilli: spice 1 of 4." (Sam owns the words.)
2. Source line, caption `ink-3`: "From the kitchen's recipe" or "From 320 ratings (sample data)". The source is always shown.
3. Inline actions, small text buttons 44 hit, `ink-2` 14/560: the other quick questions as chips, and **"Close"** at the right.

**States:** thinking (orb mini breathing + serif italic `ink-3` shimmer "Checking the recipe…", replaced in place); answered; **don't know**: "I don't know that for sure. The kitchen hasn't told us." (never guess); **allergen questions** answer only from ingredient data, in `allergy-ink` when the answer is "yes, it contains it", and if the data is missing: "Not listed. If it matters, please don't order it." Only one well open per card; asking another question replaces it in place.

**Voice in, voice out:** a question asked by voice is also answered aloud (the short first sentence only), even though reading totals aloud stays off by default. **Needs Steve's call** (§9).

Accessibility: the well is `role="status"` (polite), focus stays on the chip that asked; "Close" returns focus to it.

## 8. Accessibility and checks for the build

- All text pairs above pass 4.5:1; marks pass 3:1. Verify with the axe run in CI after the build.
- Targets ≥44 everywhere, including "Not this", chips, Undo, Close, the sort button, and the mic.
- Everything swipe does has a visible button and a keyboard path. Toast is reachable by keyboard (F6/landmark or tab order after the pinned bar) and pauses on focus.
- Dynamic Type (iOS root follows the system size, as today): rows grow, names take 2 lines, "Not this" moves under the price, never truncated.
- Hindi/Hinglish: serif falls back to Noto Serif Devanagari; sans to Noto Sans Devanagari.

## 9. Open

- **Steve:** voice questions answered aloud by default (I recommend yes, for voice-asked dish questions only).
- **Sam:** the answer copy, the final quick-question set, the "less like this" signal, and the "Another good fit" tag wording.
- **Werner:** results need a ranked **pool** (at least 14 per answer) so replacements and "Something else" are instant, with no new request. Dish facts for answers: spice 0–4, portion (grams or "serves 1–2"), ingredient list, allergens.
- **Guillermo:** check the ₹ glyph in both fonts; build in this order: tokens + fonts + light cleanup → bottom stack and composer → results with "Not this" and undo → answer wells → the rest of the screens.
- **Jony:** design review on the built screens, every art family on its new field, before it ships.
- **Julie:** test with 5 people, at least 2 less-technical: do they find "Something else" and "Not this" without help in 5 seconds? Does anyone discover swipe on their own (we expect few, which is fine)?
