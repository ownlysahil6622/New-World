# Round 12: one order, one primary, fewer voices

- **Owner:** Jony · **Builds:** Guillermo · **Copy:** Sam · **Date:** 2026-12-24 · **Branch:** round12/hierarchy
- **Inputs:** Sahil ("information can be organised better; look at the hierarchy"), Steve's live-app notes, Julie's question order, José's food-truth line. Audit run on a fresh dev server at 375×812, new user (veg, no peanuts) and returning user (demo Ananya).
- **Builds on:** `round11-light-spec.md` (colour, fonts, components, pinned stack, "Not this", answers). This spec changes **order, hierarchy and what is shown**, not the visual language.
- **No new features, no new data fields.** One open plumbing question (§9, `serves` on cards).
- **Guarantees kept:** pinned bottom CTAs; Pay is the only confirm; diet mark on every pick and the allergy line wherever a pick touches the customer's profile; sample data labelled; "Something else" beside the primary.

## 0. What is wrong, in one paragraph

Every surface answers "how much does the machine like this?" first (match ring, "Best for you", "75% match", "72% match · Medium, as you like") and "what is this food?" almost never. The same fact appears two or three times on one screen (match score ×3 on hero + sheet, total ×3 on the bill, status ×3 on the tracker). Small labels pile up on the hero card until nothing leads. And the order of facts changes from card to sheet to bill, so the eye has to re-learn each screen.

## 1. The ordering rule (the whole app follows it)

**Every dish, everywhere, answers the customer's questions in their order:**

| # | Question | What shows | Where |
|---|---|---|---|
| 1 | Can I eat it? | Diet mark (Indian square: green dot veg, red triangle non-veg, amber egg) as the first glyph, + the **allergy line** when needed | before the name; allergy line directly under it |
| 2 | What is it? | **Name**, then the **food line**: `first clause of description · heat word · serves N` | lines 1–2 |
| 3 | How much, all-in? | `₹X` (+ "all-in" where there is room) | line 3, first |
| 4 | How long? | `26–36 min` | line 3, second |
| 5 | Is it good? | `★ 4.1`, no count | line 3, third |
| 6 | Why this one? | **One** reason, serif | last line of the card |
| 7 | Act | "✕ Not this" at the right edge; the decision is pinned | right edge / pinned |

Proof (checks, reviews, how the score is worked out) lives **in the sheet only**, after the facts, never on cards.

**Same order, same place** on the first plate, ready reorder, results hero, rows, trust sheet, dish-answer card and bill item line. A card is just the rule at a size.

### The food line (José, data only)

`[first clause of dish.description] · [heat word] · serves [N]`

- **First clause:** cut `description` at the first `,` `.` `;` or ` with `. Never mid-word, never an ellipsis. Lowercase-start is fine. If the clause is longer than the slot allows (rows 26 chars, hero/sheet/first plate 44 chars), **drop the clause** and show `heat · serves`.
- **Heat word** from `spiceLevel`: 0 `no heat` · 1 `mild` · 2 `medium` · 3 `hot` · 4 `very hot`. Words only, never chilli icons. Combos: use the main (first) dish's level.
- **Serves:** sum of `serves × qty` across the card's dishes; "serves 1", "serves 4". If `serves` is not on the card (see §9), omit this part. Never guess from the name.
- Sans, not serif: it is a fact about food, not the assistant talking.

### The allergy line

- Shows only when a pick **touches the customer's own profile**: a cross-contact note for a profile allergen, a group dish containing another diner's allergen, or an allergen the customer said in chat. Text: `Contains peanuts` / `Kitchen also handles peanuts`, caption 13/600 `allergy-ink`, directly under the name. Takes priority over everything below it.
- Allergens outside the profile ("Contains gluten") are **not** on cards; they are the first line of the sheet's checks (§4.5).
- The list-level guarantee stays once, in the results header: "All 7 are veg and peanut-free. Checked."

### The one reason

Priority, first that exists wins: **near-miss** (`near-ink`, decision 0004: never hidden, e.g. "A little spicier than you like") → **difference line** for returning users ("Same as last time, ₹12 more", from `ready.changed`) → `match.reason` / `whyThis`. Serif `voice-sm` 15, `ink-2`, one line, ellipsis. Everything else that used to sit here ("Matches your medium spice", "New to you · 8 nearby ordered it this week", "₹20 under budget" when another reason won) goes to the sheet or goes away.

## 2. Hierarchy: four levels, one primary

### Type levels (max four per screen, three weights per screen)

| Level | Job | Tokens (existing) | Used for |
|---|---|---|---|
| **L1 The answer** | where the eye lands first; one per screen | `display` serif 30/440 **or** `hero` sans 40/640 **or** `title` sans 22/620 | moment name, bill total, countdown, hero/sheet dish name |
| **L2 The facts** | the decision numbers and names | `headline` sans 17/600; price in a fact line 17/640 tabular; `voice` serif 17/400 for the assistant's line | row names, ₹ on cards, section heads, assistant reply |
| **L3 Reading** | what the food is, why | `body` sans 15–16/430 `ink-2`; `voice-sm` serif 15/400 | food line, reason, answer text |
| **L4 Meta** | quiet context | `caption` sans 13/500 `ink-3` | kitchen, time, ★, sources, notes |

Controls (buttons, chips) use `label` 15/560 and are not a level. **Never both `display` and `hero` on one screen.** Eyebrows retire (§8): a line that needed an eyebrow either earns L4 or goes.

### One primary per screen

The clay fill appears exactly once: the pinned primary. If a screen has no decision, the mic is the clay thing. **The door moment has no primary on purpose** (a rating must not be nudged, §4.9). Inline "Order this" links inside content are removed everywhere: the pinned primary already does it.

### "Something else" vs the primary

Keep both, same row, same height (52). Rebalance the weight: "Something else" is **auto width** (padding 0 16, min 120, ≈132 at 375) with `line-strong` inset, and the primary takes the rest (flex 1, ≈195). Today they split nearly 45/55 and read as equals. Label 15/560 on "Something else", 16/600 on the primary.

## 3. Global fixes

| Issue | Fix |
|---|---|
| Composer placeholder truncated ("…say what yo") | Copy: **"Ask, or say what you want"** (25 chars). Rule: placeholder ≤ 26 chars; text area left padding 16. Sheet field placeholder: "Ask about this dish". Results after "Something else": "Say what you'd like". |
| Prototype notice covers the first plate | Move it **to setup**, as a caption under the allergy groups: "Prototype: we record taps to improve it. Change under You." No OK button, no card. Delete it from the home pinned stack. |
| Tweak chips cut at the edge ("Different cu…") | Chips **wrap**, never clip. Max 4 tweak chips; a fifth never shows. "Different cuisine" → **"Other cuisine"**. |
| "Illustration" pill on every art | Replace with a **corner glyph**: 24 round, white 92%, 1px `line`, a 12px brush glyph in `ink-3`, bottom-left 8 in. `aria-label="Illustration, not a photo of this dish"` on the art; glyph `aria-hidden`. On art ≥112 high only (hero, first plate, ready, sheet, door). Rows carry none; the hero's glyph covers the list. |
| User bubble echoes a button tap ("“Something else”") | Only echo what the customer **typed or said**. Button taps do not create a user turn. |
| "Was this right? 👍 👎" after every reply | Keep it only at the end of a results list. Remove it after dish answers and after short replies. |

## 4. Screens

Format: **Before** (current visual order, marked E essential / S supporting / N noise) → **After** (top to bottom) → **Cut or merged**.

### 4.1 Setup ("Anything you can't eat?")

**The one thing:** say what you can't eat, then go.

Before: brand caption (S) · display question (E) · lead line (S) · "I eat" head (E) · 4 diet choices as a **2×2 grid of big buttons** (E, wrong form) · "Allergies" head (E) · 11 allergy chips (E) · live summary "Veg · no peanuts" (S) · pinned primary (E).

After:
1. Brand caption L4
2. Question, display L1
3. Lead line, serif `voice-sm` L3
4. "I eat" L2 + diet **chips** (same chip as allergies, wrap, one row: Veg · Jain · Vegan · Eggetarian)
5. "Allergies" L2 + chips
6. Prototype notice caption L4 (moved here, §3)
7. Pinned: live summary caption above, primary "Show me food" / "Nothing, show me food"

Cut: the 2×2 big-button grid (it was the "big buttons" complaint in a new place).

### 4.2 First plate (new user)

**The one thing:** this dish, yes or no.

Before: brand + You (S) · art 240 with "Illustration" pill (E/N) · eyebrow "Your first plate · picked for now" (N) · display "Vegan Bean Burger from Smash & Bun?" (E, overloaded) · diet mark + time (E) · ₹324 all-in (E) · serif "Fits veg · no peanuts" (E) · 3 question chips (S) · "To: Indiranagar · Change" (E, too low) · **prototype notice card with OK covering the fold** (N) · pinned [Something else][Yes, this one · ₹324] + composer.

After:
1. Top bar: brand caption L4 · You
2. Art 240 + corner glyph
3. **Name**, display serif L1, with the diet mark before it on the same baseline: "Vegan Bean Burger?" (≤22 chars at 30, else 26)
4. Kitchen and destination, caption L4: "Smash & Bun · to Indiranagar  **Change**" (Change is the clay text link, 44 hit)
5. Allergy line if needed
6. Food line, body 15 `ink-2` L3: "Black bean and beet patty · mild · serves 1"
7. Fact line: **₹324** 22/640 + caption "all-in · 26–36 min · ★ 4.2"
8. Reason, serif `voice-sm`: "Fits veg · no peanuts"
9. Question chips: Spicy? · How much food? · What's in it? (one row; they fit at 375)
10. Pinned as today

Cut or merged: eyebrow (cut); kitchen out of the question into line 4; "To: area" moved up into line 4 (Julie); prototype notice moved to setup. Time joins price on one fact line.

### 4.3 Ready reorder (returning user)

**The one thing:** your usual, one tap.

Before: art + pill · eyebrow "Ready when you are · Jayanagar" (S) · display name (E) · diet + kitchen (E) · ₹203 all-in · 20–30 min (E) · serif "You've ordered this 3 times · most often on Sundays" (S) · caption "Same price as last time" (S) · 3 chips (S) · demo caption "Trying it as Ananya… Make it yours" (E, sample label) · pinned [Something else][Order again · ₹203].

After: same block as §4.2. Line 4: "Tulsi Tiffin Room · to Jayanagar  Change". Food line. Fact line "₹203 all-in · 20–30 min · ★ 4.4". **One difference line** in the reason slot: `ready.changed` if present ("Same as last time, ₹12 more"), else `lovedLine`, else "Your usual · ordered 3 times". Chips. Demo caption last.

Cut or merged: eyebrow; history line and "Same price" caption merged into one difference line.

### 4.4 Results (hero + rows)

**The one thing:** the best pick, with the others one glance below.

Before, top to bottom: user bubble "“Something else”" (N) · orb + "7 picks for you." (E) · check line, wrapped to 2 lines by the sort button beside it (E) · "Best match ⌄" (S) · tweak chips, last one clipped (S) · **hero:** "Best for you" pill (N), "75% match" ring pill (N), "Illustration" pill (N), name 22 (E) + ₹356 26 on the same line (E, competing), kitchen · time · ★ 4.5 (230) wrapping to 2 lines (E/N), "✓ Matches your medium spice" (S), "New to you · 8 nearby ordered it this week" (N), 3 chips on 2 lines (N here), "✕ Not this" (E) · **rows:** art, name (ellipsis), kitchen · time · ★ (ellipsis), "72% match · Medium, as you li…" (N), ₹ top-right, "✕ Not this" · "Show more" · "Was this right?" · pinned + composer.

After:

**Header**
1. Orb mini + serif `voice` L2 "7 picks for you." with "Best match ⌄" right-aligned **on this line**
2. Check line, caption `ok-ink` with tick, full width, one line: "All 7 are veg and peanut-free. Checked."
3. Tweak chips, wrapping

**Hero card** (white, radius 20, hairline): art band 128 with the corner glyph only. Body padding 14/16:
1. Diet mark · **Name**, title 22/620 L1, up to 2 lines
2. Kitchen, caption L4 "Sarson Dhaba House"
3. Allergy line if needed
4. Food line, body 15 `ink-2` L3 (≤44 chars rule)
5. Fact line: **₹356** 17/640 `ink` + " all-in · 32–42 min · ★ 4.5" caption `ink-3`
6. Footer row: reason, serif `voice-sm` (flex, one line) · **"✕ Not this"** right (44 hit)

**Row** (76 high, unchanged grid `[art 56] 12 [middle] 8 [right 72]`):
1. Diet mark · Name, headline 17/600, one line
2. Food line, caption 13/500 `ink-2` (≤26-char clause rule)
3. Fact line: **₹413** 15/640 `ink` + " · 37–47 min · ★ 3.8" caption `ink-3`

Right column: "✕ Not this" only, vertically centred, 44 hit. The near-miss (if any) replaces line 2 in `near-ink`: "A little spicier than you like · serves 2". Kitchen is not on rows (it is in the sheet).

**End:** "Show more" (text button) · "That's everything…" line when empty · "Was this right?" · caption L4 "Ratings are sample data."

Eye path: hero name → hero ₹ → pinned primary → first row name.

Cut or merged: "Best for you" pill (position and size already say it; the "Another good fit" tag is no longer needed either), match ring and every "% match" on cards (now only in the sheet, §4.5), rating counts, "N nearby ordered", "New to you", extra checks, question chips on hero and rows (the food line answers spice and portion; the sheet and composer answer the rest), the "Illustration" pills, the echo bubble. Kept: "New" tag on a replacement pick for 4s (it is feedback, not decoration). **Price moves from top-right to the start of line 3** on hero and rows, so ₹ sits in one left-aligned column you can scan down.

**Rule for question chips:** they appear only where **one dish** is on screen (first plate, ready reorder, trust sheet). Never in a list.

### 4.5 Trust sheet (details)

**The one thing:** confirm it is right, then order.

Before: art 172 with "Illustration" pill and a large white "Close" over the art (S) · eyebrow "Susegad Shack · Indiranagar · 0.5 km" (S, above the name) · diet + name (E) · 3 chips (S) · full-width "Ask about this dish" field with mic (S, 60 tall) · item steppers (E) · ₹413 + "all-in · 37–47 min" + breakdown (E) · "Checked for you" well with **72% ring** (N there), checks, "Contains gluten." buried at the bottom of the spice check (E, misplaced), "How 72% is worked out" bars (S) inside the well · promise (S) · "What others say" 3.8 + 297 ratings · 37 ordered this week + on-time + hygiene (S) · kitchen reviews (S) · "Open … menu" (S) · pinned "Order this · ₹413".

After (Julie's sheet order):
1. Art 144 (was 172) + corner glyph; Close = 44 round white ✕ button, top-right
2. Diet mark · **Name**, title 22 L1
3. Kitchen · area · 0.5 km, caption L4 (moved **under** the name)
4. Allergy line if needed
5. Food line, body 15 `ink-2` (full first clause, ≤44)
6. Fact line: **₹413** 17/640 + " all-in · 37–47 min · ★ 3.8"
7. Description, serif `voice-sm` `ink-2` (the full kitchen text)
8. Chips: Spicy? · How much food? · What's in it? · then a **44 round mic chip** ("Ask about this dish by voice"). Answer well opens under the chips. The full-width ask field is removed; typing goes to the main composer.
9. Items with steppers
10. **Price breakdown** caption (the ₹ itself is already on line 6): "Food ₹340 · packing ₹25 · delivery ₹25 · GST ₹23"
11. **Checks and allergens** well (`bg-3`, radius 16): first line **"Allergens: gluten"** (`ink`, or "None listed"), then the checks (Veg · No peanuts · spice). No ring.
12. Promise
13. What others say: "3.8 ★" + "297 ratings" + on-time + hygiene + sample-data caption + reviews
14. **How the score is worked out** (last, collapsed by default, one 44 row "How 72% match is worked out ⌄"): the bars. **This is the only place a match % appears in the app.**
15. "Open Susegad Shack menu" text button
16. Pinned: "Order this · ₹413"

Cut or merged: eyebrow above name (moved under), ring (cut), score bars moved out of the checks well to the end, ask field merged into the chip row, "37 ordered this week" (cut), art height −28 so the fact line sits above the fold.

### 4.6 Dish answer ("is dal makhani spicy?")

**The one thing:** the answer, and the dish ready to act on.

Before: user bubble (E) · orb + serif answer "No, mild: 1 of 4… (same at all 3 kitchens near you)" (E) · chips "Order this" (N, duplicates a primary that isn't there) and "Something spicier" (S) · "Was this right?" (N here) · **60% of the screen empty** · pinned lone "Browse menus" (N) + composer.

After:
1. User bubble (they typed it)
2. Orb + serif `voice` answer, the direct answer bolded first ("**Mild.** 1 of 4 on our spice scale, same at all 3 kitchens near you.") + source caption L4
3. **The answered dish as a hero-format pick card** (§4.4 anatomy, art band 128): the best-ranked kitchen's version of that dish for this customer. Same lines: name, kitchen, food line, fact line, reason, "✕ Not this" (replaces it with the next kitchen's version, as any hero).
4. Tweak chips under the card: "Something spicier" · "Other kitchens" (= "Something else" scoped to this dish; uses the existing ranked results)
5. Pinned: **[Something else] [Order · ₹X]** + composer

If the dish is on screen already (first plate or a result), the answer goes in that card's answer well (round 11 §7); no new card. If the answer is "don't know" or the dish is not available near them, no card: answer + "Something else" pinned. "Browse menus" only appears when no decision is on screen; it never sits alone over empty space.

Cut: "Order this" chip, "Was this right?" here.

### 4.7 Answer well (inside a card or sheet)

Before: orb + answer + description + source · "Order this" (clay, N) · "Something spicier" · "How much food?" · "What's in it?" (both N: the chips are right above) · "Close". Six actions under one sentence.

After: orb mini + serif answer (direct answer bold first) · source caption · **one row: one follow-up tweak if the agent has one ("Something spicier") left, "Close" right.** The asked chip above stays selected; the other chips stay where they are.

### 4.8 Bill

**The one thing:** the total, then Pay.

Before: test-payment stripe + large "Close" (S) · eyebrow "Smash & Bun · check, then tap to pay" (S) · **₹324** hero (E) + art thumbnail (N, wrong art) · 3 checks "Every rupee shown…", "Allergies checked: peanuts ✓" (double tick), "Late or wrong? Credit in one tap." (S) · item line ₹260 (E) · "Item total ₹260" (N, same number) · fees (E) · "Platform fee ₹0" (N) · GST ×2 (E) · "Grand total ₹324" (N, third time) · delivery well "To: Indiranagar · Change / Indiranagar, Bengaluru / 26–36 min / Smash & Bun" (E/N, kitchen and area twice) · pinned Pay ₹324 (E) · "Change items" half hidden (S).

After:
1. Stripe "Test payment · no real money moves" (left) · 44 round ✕ Close (right)
2. Caption L4: "Smash & Bun · 26–36 min"
3. **₹324**, hero 40 L1
4. Caption: "to Indiranagar  **Change**"
5. Items: diet mark · name × qty · ₹ (body), with "Change items" text button right of the "Your order" line
6. Fees, caption-size rows `ink-2`: delivery, packaging, GST on food and packaging, GST on delivery (every rupee shown)
7. Checks well (`ok-tint`): **first bill** keeps decision 0006's three lines, fixed: "Veg and no peanuts: checked" · "Every rupee shown, nothing added later" · "Late or wrong? Credit in one tap". **Later bills:** the first line only.
8. Pinned: **Pay ₹324** + caption "Nothing is paid until you tap Pay."

Cut or merged: "Grand total" row (the hero is the total; the Pay button repeats it as the action), "Item total" when there is one item, "Platform fee ₹0" row, art thumbnail, eyebrow wording, duplicated kitchen/area/city in the delivery well, the double tick. Checks move below the money: you read the number first, then the proof.

### 4.9 UPI (simulated)

Before: a second test stripe on top of the bill's (N) · "Pay with UPI (simulated)" (E) · ₹324 hero (E) · payee + VPA (E) · 3 app rows (E) · Cancel (E).

After: same, minus the bill's stripe showing behind the scrim (the bill sheet dims to the scrim; only the UPI sheet's stripe is visible). Fine otherwise: one job, clean.

### 4.10 Tracker

**The one thing:** how long until it is here.

Before: live pill "Confirmed 25 min ⌄" (N here, repeats the card) · "Drawn map · not live GPS" (E, sample label) · "Minimise" (S) · map · card: eyebrow "Smash & Bun · Confirmed" (N, status twice) · **25 min** hero (E) · "at your door about 11:42 pm" (S) · "1 item · ₹324 paid (test) · demo speed" (S) · 5-step bar with 5 labels wrapping (S, status a third time) · rider row + Call (E) · "Alert me when it's here" (S).

After:
1. Map, with "Drawn map · not live GPS" caption pill top-left and "Minimise" top-right. **No live pill while the tracker is open** (it is for when it is minimised).
2. Card: **25 min** hero L1 · caption right "at your door about 11:42 pm"
3. Status in serif `voice` L2 (round 11 §4.6, not yet built): "Smash & Bun is cooking it." / "Suresh has picked it up."
4. Step bar, **label only under the current step**
5. Rider row + Call
6. "Alert me when it's here" text button
7. Caption L4 last: "1 item · ₹324 paid (test) · demo speed"

Cut: the pill on this screen, the status eyebrow, four of five step labels.

### 4.11 Door moment

**The one thing:** it arrived; one honest tap on how it was.

Before: art + "Illustration" + "Later" (S) · green tick + "At your door" (N, same as headline) · display "Delivered · 10 min early" (E) · serif "Smash & Bun · Vegan Bean Burger" (S) · "How was it?" (E) · **three stacked full-width buttons**: "Loved it" clay primary, "Not for me" secondary, "Something's wrong" text (E, but stacked and biased).

After:
1. Art 260 + corner glyph · "Later" top-right
2. Display L1: "Delivered · 10 min early"
3. Serif `voice-sm`: "Vegan Bean Burger from Smash & Bun"
4. Pinned: "How was it?" caption over **[Not for me] [Loved it]**, two equal **secondary** buttons in one row (52) · under them "Something's wrong" text button, `allergy-ink` only on the problem path.

No clay on this screen: the rating must not be nudged. Cut: the "At your door" eyebrow, the stacked column.

### 4.12 You

**The one thing:** what we will never show you, and how to change it.

Before: title "What I've learned about you" (S) · "Your profile" head · "You · Vegetarian · Indiranagar" + Edit (E) · "Try the demo profile" (S) · Your orders row (E) · Allergies well "No peanuts. Vegetarian. Set by you, never learned." + Change (E, diet split from the profile row) · What I've learned · Spice · Favourites · Budget · Avoid · Read totals aloud · Pause learning · Forget everything (red, mid-page) · Language · Demo speed · Help us improve (tracking, Send/Copy/Download, events, Clear my data) · sample-data note · Test voice · Help · Start over · pinned Done. Twelve flat sections, two destructive actions in the middle.

After, five white cards, 16 apart:
1. Title "You" (title 22) · caption "Indiranagar · Edit"
2. **Never shown** (allergy well, first): "Vegetarian · no peanuts. Set by you, never learned." + Change
3. **Your orders** row
4. **Your taste:** What I've learned · Spice · Budget · Avoid · Favourites · Pause learning
5. **Settings:** Language · Read totals aloud · Demo speed · Test voice and sound · Help
6. **Prototype:** Try the demo profile · usage tracking + Send/Copy/Download · sample-data caption
7. Last, text buttons in `allergy-ink`: Forget everything · Clear my data · Start over
8. Pinned: Done

Cut or merged: "Your profile" head, diet out of the profile row into the safety well, destructive actions moved to the end.

### 4.13 Group order ("dinner for 4 under 1200")

Same results anatomy (§4.4). Differences: food line `serves` is the card total ("serves 4"), so the customer sees the plate covers the group; the reason slot shows the budget fact ("₹20 under your ₹1,200") unless a near-miss or a per-diner allergy line wins. Header copy for Sam: "7 dinners for 4, under ₹1,200." (today: "7 picks for you for 4, under…").

## 5. Before vs after: the hero card, counted

| | Before | After |
|---|---|---|
| Distinct text elements | 13 (3 pills, name, ₹, meta ×2 lines, 2 checks, social line, 3 chips, Not this) | 6 (name, kitchen, food line, fact line, reason, Not this) |
| Match score shown | 3 times (ring pill, row %, sheet ring) | once, in the sheet's last section |
| Type sizes | 7 | 4 |
| Clay | primary + chips selected + ring | primary only |

## 6. Tokens

Changed in `docs/design/tokens-2030.css` (names kept where possible):

| Token | Change |
|---|---|
| `--nw-eyebrow-*` | **Retire.** Alias to `caption` for one release, then delete. `.t-eyebrow` maps to `.t-caption`. |
| `--nw-fact-price-size` | **NEW** 1.0625rem (17) on hero/sheet; rows use 0.9375rem (15). Weight 640, tabular. |
| `--nw-sheet-art-h` | 172 → **144** |
| `--nw-art-glyph` | **NEW** 24 (corner marker), replaces `.tile__label` pill |
| `--nw-food-clause-max` | **NEW** (JS constant, not CSS) rows 26, hero/sheet/moment 44 chars |
| Composer placeholder | copy only: "Ask, or say what you want" |

No colour changes.

## 7. Build order for Guillermo

1. Global fixes (§3): placeholder, notice to setup, chip wrap, no echo bubble, corner glyph.
2. Food line + fact line formatter (one shared function, used by every surface), heat words.
3. Results hero and rows (§4.4) and the reason priority.
4. Trust sheet order (§4.5).
5. First plate and ready reorder (§4.2–4.3), dish-answer card (§4.6), answer well (§4.7).
6. Bill, tracker, door, You (§4.8–4.12).

Tests: the e2e that asserts "% match" on cards must move to the sheet; add a unit test for the food-line formatter (clause cut at `,` `.` `;` "with", never mid-word, drop when over the limit; heat words 0–4; serves sum).

## 8. Checks before it ships

- At 375×812 with the composer: results show header, hero and **3 full rows** with no clipping and no wrapped meta lines.
- No text ends in "…" except row names and the reason line.
- One clay fill per screen (door: none). Never `display` and `hero` together.
- Every pick shows its diet mark; every profile-touching pick shows the allergy line; sample-data captions on results, sheet and You.
- Dynamic Type at 130%: rows grow, the fact line may wrap to 2 lines, "Not this" moves under the line, never truncated.

## 9. Open

- **Steve:** `serves` exists on menu dishes (`Dish.serves`) but not on `CardDish`. Passing it through is plumbing, not new data, but it is a contract change. If no: the food line drops "serves N" this round.
- **Steve:** the bill keeps decision 0006's three checked lines on the first bill only, moved under the money. Confirm.
- **Sam:** heat-word copy, the "Other kitchens" chip, the group header line, the bold-first answer format.
- **José + Jony:** the art fallback is wrong today: a Vegan Bean Burger and a Goan Feijoada both show the generic thali. A wrong picture is worse than none. We will fix the family mapping or fall back to a plain field.
- **Sam/Werner:** "About this kitchen" reviews show non-veg dishes (Ros Omelette) to a veg customer. Filter reviews to dishes the customer can eat.
- **Julie:** retest the hero with 5 people: can they say what the dish is, what it costs all-in and how hot it is within 5 seconds, without opening the sheet?
