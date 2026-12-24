# Design review: round 3 (launch-tomorrow bar)

- **Reviewer:** Jony · **Date:** 2026-12-23 · **Branch:** round3/understanding-and-feedback
- **How:** ran the app at 375×812 (the existing :3000 server; a second `next dev` can't start from the same folder), walked home, proactive card, Explore, a menu, cart, bill, a typed request, a nonsense request, 👎, and the You panel. Read `home.tsx`, `explore.tsx`, `feedback.tsx`, `parts.tsx`, `Chat.tsx`, `chat.css`.
- **Not covered:** first-run setup (Guillermo is still building it), real voice on a phone.

## Score: 5 / 10

| Area | Score | Why |
|---|---|---|
| First impression | 4 | Blank paper for about 2 s, then a card whose Yes button sits under the voice dock. |
| Understood in 5 seconds | 4 | Seven controls on home (Orders, You, Earlier, Auto, mic, Explore, Type instead) and no line saying what to do. |
| Hierarchy | 5 | The mic is loud and clear. The card's real action is hidden, and the tile takes 43% of the card. |
| Clutter | 5 | The Explore menu has 4 bands (blurb, filters, allergy box, jump chips) before the first dish. |
| Tap targets | 6 | Most are 44. You (36×36), thumbs (40×36), stepper (34 wide) and OK (32 wide) are not. |
| Chat ↔ Explore consistency | 5 | The same cart, bill and marks: good. But there are three doors to past orders, and the Explore entry looks different in voice and typing modes. |
| Empty and error states | 6 | Honest and short. An old live "Pay ₹368" bill stays open above new options. |
| How food looks | 3 | Flat tiles at 56px are blank coloured squares, and big tiles only repeat the dish name. Nothing looks hungry-making. |
| Feedback UI | 5 | Thumbs appear under every line, before the cards they rate, and the 👎 panel opens hidden under the dock. |
| Craft (bill, marks, copy) | 7 | The bill card is excellent. Diet marks, spice and stepper are clean. |

What is good and must not regress: the bill card, one-restaurant cart with the "Start a new cart?" ask, allergy honesty ("hidden for you"), "Your usual" logic, the cart bar.

## Top 10 fixes, ranked by impact

**Quick** = under 15 minutes.

### 1. Put the proactive card's Yes on screen at first paint
**Where:** `chat.css` (`.home`, `.hero`), `home.tsx` `ProactiveCard`, `feedback.tsx` `FirstRunNote`, `Chat.tsx` home block.
- Hero tile: add `.hero .tile { aspect-ratio: 2 / 1; }` (≈170px instead of 254px at 375). Real photos later get the same 2:1 frame in the hero.
- Remove `.hero .card__meta` row's separate area line: show `Tulsi Tiffin Room · Jayanagar` as one caption line under the tile.
- `FirstRunNote`: move it out of the stage. Show it once as a 1-line toast above the dock: "Prototype: we record taps to improve it. Change under You." with "OK". Max height 44px, `--nw-text-caption`, `--nw-test-tint` fill, auto-dismiss on first tap anywhere.
- While `nudge === "loading"`, render a card skeleton (same size as the hero: 20 radius, `--nw-card` at 60% opacity, no shimmer) instead of `null`. If loading lasts over 1.5s, swap to "What do you feel like?".
- **Accept:** at 375×812, with the first-run note showing, the Yes button is fully visible above the dock without scrolling.

### 2. Make home readable in 5 seconds: remove three controls, add one line
**Where:** `Chat.tsx` header and `.earlier`, `home.tsx` `VoiceControl`.
- Delete the "Earlier" handle and list entirely. Past orders live in one place (fix 8).
- Hide the "Auto" language pill on home until the first time listening starts. Then show it beside the disc as now. Also add a "Language" row (Auto / EN / हि) to the You panel.
- Show the idle caption "Tap or hold to talk" under the disc from the first paint (today it only appears after a turn). Change it to: **"Tell me what you want, or tap Browse"** on home, 14/20 muted, centred, 8px above the disc.
- **Accept:** home shows: name, Browse, You, card (or question), mic, one caption, "Type instead". Nothing else.

### 3. Never leave an old Pay button live
**Where:** `Chat.tsx` `collapsed` rule and `MessageBody` "confirm" case.
- Collapse rule: any `options` **or** `confirm` message collapses when any later message of kind `options` or `confirm` exists (today only `options` collapse, so the Explore bill stays open with a live "Pay ₹368" above new results).
- Collapsed confirm: one line, same `.collapsed` style: "Bill: Saffron Handi Biryani · ₹368" plus a caption "tap to open". Expanding a stale bill re-quotes before Pay is enabled.
- **Accept:** after viewing a bill and then typing a new request, only one Pay or "This one" set is live on screen.

### 4. Feedback that waits its turn
**Where:** `Chat.tsx` (`MessageBody` "agent" case, line ~1250), `feedback.tsx`, `chat.css .fb*`.
- Move `FeedbackRow` from inside the agent line to **after the turn's cards**: render it once per turn, below the last card set or chips of that turn. Today it sits between "Only one thing fits…" and the card, so people are asked to rate before they see the result.
- Show the thumbs only on the **latest** agent turn. Older unrated rows disappear. Rated rows keep their one-line "Thanks…" for 3s, then fade out.
- Prefix the thumbs with a caption: "Was this right?" (12/16 muted), thumbs to its right.
- When 👎 opens the panel, call `panel.scrollIntoView({ block: "nearest", behavior: "smooth" })` after it mounts. Today it opens under the chips and dock and can't be seen (bug).
- Panel "Send": use `btn` at 40 high, auto width, not `.chip`. "Cancel" stays a link.
- **Accept:** one feedback row on screen at most. Opening 👎 shows the whole panel.

### 5. Food tiles that read as food, and that earn their space
**Where:** `tiles.tsx`, `chat.css .tile`, `.tile--small`, `parts.tsx` `OptionCardView`.
- **Small tiles (56px, Explore cuisines and restaurant rows):** the motif is cropped bottom-right at 35% and reads as a blank square. For `tile--small`, centre the motif, size it to 36px, keep it uncropped, stroke 2px, opacity 0.6. No dish name and no label at this size.
- **Option card tile:** `aspect-ratio: 2 / 1` for illustrated tiles (keep 4:3 for real photos). Today the 254px tile shows only the dish name, which the card repeats in the dish line below it.
- **Cuisine row:** "Mughlai" and "Biryani" render the same tile. Give each cuisine chip its own family, or merge them into "Biryani and Mughlai".
- Ask Guillermo for the 10 motif drawings at 2× stroke for the small size; I review each.
- **Accept:** at 375, the option card is no taller than 480px, and every 56px tile has a recognisable vessel in it.

### 6. Every tap target 44, no exceptions — Quick
**Where:** `chat.css`.
- `.you`: `width: 44px; height: 44px; padding: 4px; background-clip: content-box; margin: -4px;`. The visible disc stays 36. The negative margin does not enlarge the hit area today; it measures 36×36.
- `.fb__btn`: `width: 44px; height: 44px;`.
- `.stepper button`: `width: 44px;` and `.stepper { height: 36px; }` unchanged (the button overflows the pill vertically, as now).
- `.firstrun .link` ("OK"): `min-width: 44px; padding: 0 12px;`.
- **Accept:** a scripted check of every `button, a, [role=switch]` on home, cards, Explore and You returns ≥44 in both dimensions.

### 7. Calm the Explore menu — blurb and hidden-dish parts are Quick
**Where:** `explore.tsx` `Menu`, `ProfileLine`, `chat.css .mdish--hidden`, `.explore__allergy`.
- Drop `r.blurb` when it only repeats cuisines and area ("Biryani, Mughlai in Koramangala." under "Biryani, Mughlai"). Simplest: remove the blurb line until the catalogue has real blurbs.
- `ProfileLine` in Explore: replace the amber box with one caption line under the filters: "Veg only · no peanuts · from your profile" (12/16, `--nw-allergy` text, no fill, no border). Keep the amber box for allergy notes in chat only.
- Hidden dishes: replace the struck-through dashed amber card with one caption at the end of the section: "1 hidden: contains peanuts". Tap it to show the names.
- Put the course jump chips first and the filter chips second, in one sticky row, under the bar. Order: Veg, Jain, Under ₹300, Mild, then a 1px divider, then courses.
- **Accept:** on a menu at 375, the first dish starts no lower than 200px from the top.

### 8. One door for each thing, the same in every mode — Quick
**Where:** `Chat.tsx` header, `VoiceControl right=`, input bar `send--explore`.
- Top bar right: **"Browse"** (text link, brand colour, 44 high) then **You**. "Browse" opens Explore at Restaurants. Remove the top-bar "Orders" link; past orders are the "Your orders" tab inside Browse.
- Remove the Explore pill from the voice dock (`right` becomes the spacer) and the grid icon from the input bar. One entry, one place, same in voice and typing.
- Rename the panel title "Explore" to "Browse" so the word matches the door.
- **Accept:** past orders are reachable from exactly one place, and the browse entry doesn't move when switching between voice and typing.

### 9. Copy that sounds like a person — Quick (agent line: Liang)
- Agent line: "Only one thing fits for one, under ₹400, hot: every fee is included in the total." → **"One fits: hot, under ₹400."** The card already says "incl. delivery, packaging, taxes". Template: `{count word} fit{s}: {constraints}.` With 2: "Two fit: hot, under ₹400."
- Bill address: "Demo address 1, Jayanagar, Jayanagar" → do not repeat the area when the line already ends with it.
- Restaurant row "from ₹40" uses the cheapest item (a raita or a drink). Use the cheapest `main`, `rice` or `combo`. If none, omit.
- "0 km" → "Under 1 km".
- Explore error: "Couldn't load the menus. Check the connection and open Explore again." → "Couldn't load menus." with a **Retry** button (`btn--ghost`, 44), not an instruction to close and reopen.

### 10. Stop the layout jumping under the finger
**Where:** `Chat.tsx` (the logic that swaps the input bar back to the big voice control).
- Today, when the text field blurs while empty, the input bar becomes the 96px voice dock at once. Everything shifts, and the tap that caused the blur lands on the wrong element (my tap on 👎 missed because of this).
- Change: do **not** auto-restore on blur. Restore the big control only when the person taps the 44px mic in the input bar, or after sending a message, once the reply has arrived. Update spec §3 "Typing" to match.
- **Accept:** tapping any button in the stage while typing never moves that button before the tap ends.

## Smaller notes (do when touching the file)
- The thinking dots and "Still looking…" are good; keep them.
- "Change" on the bill opens the restaurant menu: good. Label it "Change items".
- `aria-live="polite"` on the whole stage will re-read long cards. Scope it to the agent line only.
- Option card with one dish: the stepper wraps the dish name to 2 lines at 375. Give `.dish__name` `min-width: 0; flex: 1` and let the stepper sit on its own line when the name exceeds 18 characters.

## Decisions for Steve
1. Agree to "Browse" in the top bar and removing Explore from the dock (fix 8). It changes the spec's home layout.
2. Agree to drop the 4:3 tile on cards to 2:1 until real photos exist (fix 5). It changes spec §5.
