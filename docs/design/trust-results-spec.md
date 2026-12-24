# Trust round: results and the trust sheet

- **Owner:** Jony · **Builds:** Guillermo · **Data:** Werner (seed), Sam/Liang (match score) · **Date:** 2026-12-24 · **Branch:** round7/trust-and-results
- **Binding:** `docs/decisions/0004-trust-and-results.md`. **Look:** `2030-visual-direction.md` (Ember). **Tokens:** `tokens-2030.css` (adds `--nw-near-ink`).
- **Mockup:** `mockups/2030.html?s=results` and `?s=trust`. Add `&theme=light`, `&sort=cheap|fast|top`, `&scroll=600`. The sorts work when you tap them.
- **Replaces:** the two big swipeable option cards (`apps/web/app/chat/parts.tsx`, `chat.css`) and spec §8 "Option surface".

## 0. The model, in five lines

1. You get one **best pick** (a compact hero, about 30% of the phone) and **six ranked rows** under it. You see five choices before you scroll, and all seven after one short flick.
2. The **sorts** (Best match · Cheapest · Fastest · Top rated) re-rank all seven at once. Whatever comes first becomes the hero. Nothing is fetched again.
3. **A tap always opens.** Tapping the hero or a row opens its trust sheet. Nothing is selected silently and there is no hidden state. The pinned button names what it orders: "Order Masala Dosa · ₹156".
4. **Trust comes in three layers.** The list carries one promise ("All 7 are veg and peanut-free. Checked."). The hero and each row carry one honest match line, with near-misses in amber. The sheet carries the full proof.
5. **Real comes before sample.** On the sheet, what we checked and what we promise (real) sit above what others say. Others' opinions are demo data, labelled once and never mixed into the checks.

**Why "tap opens" and not "tap selects":** if a tap selected a row, the screen would hold a state you can't see, and a stray tap could change what the big button orders. If a tap opened the sheet, the proof would be one step away from every row, and ordering a row would still take only two taps (row, then "Order this"). The hero orders in one tap because it is the one we stand behind most. Voice still works too: "the second one" or "doosra wala" opens row 2's sheet.

## 1. Results screen (375 × 812)

No dock on this screen. The fixed order bar replaces it (visual direction §6), and the orb moves into the bar.

| Zone | y (pt) | Spec |
|---|---|---|
| Status + top fade | 0–58 | `bg` → transparent fade (62% solid) so scrolled content never sits under the clock. |
| Header | 56–104 | Orb mini 28, then **"7 light dinners for you"** at 22/660, −0.02em, one line. Under it is the list promise in `ok-ink`, 13/600 with a 13px tick: **"All 7 are veg and peanut-free. Checked."** Only hard rules go here (diet and allergies), worded from the profile. |
| Sorts | 112–156 | Segmented track 44 high, radius 22, `bg-3`, 4px inset. Four segments (grid 1.18/1/1/1.05fr), each 36 high, radius 18, 14/620. The selected one is solid `ink` on `bg` with a small shadow. `role="radiogroup"`, segments `role="radio"`. The whole track is the 44px hit area. |
| Hero | 168–412 | 244 high minimum (grows when a long name wraps), radius 28, `bg-2`, `edge` + `shadow-float`. See §1.1. |
| Rows | from 424 | 6 rows, 64 high, 4 gap (68 pitch), no dividers. See §1.2. |
| Show more | after rows | Text button, 44 high, full width, 15/620 `ink-2`: "Show 6 more". It appends 6 rows from the same ranking and never moves the hero. |
| Order bar | fixed, bottom | 26 top padding with a 24px fade to `bg`, then 28 bottom. Row: **orb button** 56 hit (orb 48, aria "Talk to change it, for example cheaper or spicier") + **primary** `btn--solid`, flex 1, 56 high: "Order {dish} · ₹X". Under it, centred at 13/520 `ink-3`: "**All-in price.** Not right? Credit in one tap." |

Scroll padding at the bottom is 150. At 375 × 812 the first screen shows the hero, 4 full rows and the top of a 5th. Everything is visible after scrolling about 200pt.

### 1.1 Hero ("Best for you")

- **Art band** 0–116: full bleed, `slice` cropped, with a 28% → 0 top scrim.
  - Top left: glass-dark tag, 28 high, eyebrow style 12/700, +0.07em. It reads **"Best for you"**, "Cheapest that fits", "Fastest that fits" or "Top rated that fits", following the sort.
  - Top right: glass-dark pill, 28 high, with an 18px **match ring** (track at 22% of the text colour, arc `#6FE39A` in both themes because it sits on dark glass) and "97% match" at 13/700, tabular.
  - Bottom right: an "Illustration" label at 10px. This is the only art label on the screen.
- **Body** (padding 12/16/14, gap 5):
  - Line 1: veg mark + **name** at 23/680, −0.03em, up to 2 lines (balanced). The hero grows from its 244 minimum rather than clip. On the right is the **price** at 32/720, −0.045em, tabular. The price never truncates.
  - Line 2: restaurant · ETA range, 13/540 `ink-3`. On the right: "★ 4.1 (320)", 13 `ink-3`.
  - Line 3, pinned to the bottom: **two dish-specific checks**, ok or near, 13/600. Examples: "✓ Mild, as you like" and "✓ ₹144 under budget". Diet and allergy are not repeated here, because the header already promises them for all seven.
  - Line 4: **history** in 13/560 `ink-2` with a loop icon: "Your usual · ordered 4 times, last on 13 Dec". With no history it reads "New to you · 18 nearby ordered it this week" (demo number, see §4).
- The whole hero is one button. Its label: "Best for you: Masala Dosa from Tulsi Tiffin Room, ₹156 all-in, 20 to 30 minutes, 97 percent match. Opens details and checks."

### 1.2 Row (the simple one)

`[art 56] 11 [middle, flex] 11 [right, min 52]`, 64 high, radius 18 (press state only).

| Part | Spec |
|---|---|
| Art | 56 × 56, radius 15, `edge`. No label (the hero's label covers the screen; alt text says "Illustration of …"). |
| Line 1 | Veg mark 12 + **dish name** at 16/640, −0.015em, one line with an ellipsis. |
| Line 2 | **Restaurant · ETA range**, 13/520 `ink-3`, tabular. |
| Line 3 | **Match line**, 13/600: "**86% match** · Lightest pick". It is `ok-ink` when every soft check passes and `near-ink` when one doesn't ("70% match · ₹40 over budget", "69% match · Slightly spicier"). The reason is at most 16 characters, comes from the checks, and is never marketing. |
| Right | **All-in price** at 21/720, −0.035em, tabular. Under it, **"★ 4.5"** at 13 `ink-3`. The price never truncates. |

The row shows no hygiene, on-time %, review count or "ordered N× this week". That is all on the sheet. A row gives exactly five facts: what it is, where it's from, how long, how much, and how well it fits.

### 1.3 Sorts

| Sort | Order | Tie-break |
|---|---|---|
| Best match (default) | match score, high to low | lower price |
| Cheapest | all-in price, low to high | higher match |
| Fastest | ETA minimum, low to high | higher match |
| Top rated | dish rating, high to low | more ratings |

- Sorting happens on the client, from the options already in hand, with no request. It is instant. Rows move with a FLIP on `spring-snappy` at a 30ms stagger, and the hero cross-fades with `spring-gentle`. With reduced motion there is no movement, only the swap.
- The order button follows the hero: "Order {short name} · ₹X". If the name is 16 characters or fewer it is used as is; if longer, the dish's `shortName` is used; if there is none, "Order this · ₹X".
- The sort is announced in a polite live region: "Sorted by cheapest. Masala Dosa is first, ₹156."
- The sort lasts for this answer only. A new question resets it to Best match.

### 1.4 States

| State | What shows |
|---|---|
| Arriving | The thinking screen hands over. The hero rises (`spring-gentle`), then the rows stagger in at 50ms. There is no skeleton list, because the thinking screen is the wait. |
| 1 result | Hero only, plus one line under it: "That's the only one that fits all your rules." Then two chips: "Allow ₹350", "Look further". |
| 2–6 results | Hero + rows; the headline count is honest ("3 light dinners for you"). No "Show more". |
| 0 results | No hero. Headline: "Nothing open fits all your rules right now." It names the rule that blocked the most ("Most places near you are closed after 11 pm") and offers chips ("Allow ₹350", "Spicier is fine", "Breakfast tomorrow"). Never an empty grid. |
| Only near-misses | They are shown, each with its amber line, and the header changes to: "Close, but not perfect. Here's what's nearest." |
| Sold out after showing | The row dims to 50%. The match line becomes "Just sold out" in `ink-3`. It is not tappable and stays in place, so nothing jumps. |
| Price changed (quote expired) | Re-quote quietly. If the all-in price changed, the row and the button show the new price and the row says "Price updated" for 4s. We never order at a stale price. |
| Offline | The rows stay. The order button is disabled and reads "Offline, can't order". |
| Large text (AX sizes) | Rows grow to fit: the name takes 2 lines, line 2 wraps. The price never shrinks below 21. The hero art band drops to 88. |
| Hindi and Hinglish | The headline and match reasons come from the same templates. "Match" stays a word, never a bare number. |

## 2. Trust markers: where each one lives

| Marker | Real or demo | List header | Hero | Row | Sheet |
|---|---|---|---|---|---|
| Diet + allergy pass | Real (rule) | ✓ for all | — | — | ✓ lines |
| Spice fit / near-miss | Real | — | ✓ or amber | in match line if notable | ✓ line + points |
| Budget fit / near-miss | Real | — | ✓ or amber | in match line if notable | ✓ line + points |
| Match % | Real | — | ring pill | "86% match" | ring 48 + breakdown |
| History (ordered N×) | Real | — | line 4 | reason "Your usual" | ✓ line |
| All-in price | Real | — | price | price | price + breakdown + promise |
| Guarantee | Real | — | — | — | promise row |
| Dish rating ★ (count) | Demo | — | ★ 4.1 (320) | ★ 4.5 | big 4.1 + stars + count |
| Ordered N× this week | Demo | — | only when no history | — | yes |
| On-time %, hygiene | Demo | — | — | — | tiles |
| Reviews | Demo | — | — | — | 3 cards |

The order bar caption on the results screen carries the all-in promise and the guarantee for every choice: "All-in price. Not right? Credit in one tap."

**Near-miss rule:** a soft check that fails is shown, never hidden, in `--nw-near-ink` with a dash icon (never a red ✗). The words say how far it misses: "₹40 over your budget", "Slightly spicier than you like" (the labels `ai/agent/src/trust.ts` already writes). Rows use the short form ("Slightly spicier", "₹40 over budget"). Ranking decides whether a far miss shows at all; if it does show, it says so just as plainly.

## 3. Dish + trust sheet (`?s=trust`)

The sheet sits at top 44 over the dimmed, blurred results. Radius 36, `bg-2`, `spring-sheet`, with a grabber. Its content scrolls. The **bar is fixed**: stepper + "Order this · ₹X" (`btn--solid`, flex). Bottom padding 120.

Order, top to bottom. **The real things come first.**

1. **Art** 172, full bleed. Grabber, glass "Close" button top right, "Illustration · photo coming soon" label.
2. **Identity.** Eyebrow "Tulsi Tiffin Room · Jayanagar · 0.1 km". Name at title 28 with a veg mark. Description at 16/420 `ink-2`, up to 2 lines.
3. **Price.** "₹156" at 44/720, with "all-in · 20–30 min" under it at label size. On the right, the breakdown at 13 `ink-3`, tabular: "Food ₹110 · packing ₹10 / delivery ₹25 · GST ₹11". It must add up to the price exactly.
4. **Checked for you** (well: `bg-3`, radius 24, padding 16). This is real, and shows **only real checks**.
   - Head: "Checked for you" (headline) + "Against your profile and this kitchen's ingredient list" (caption). On the right, a 48px match ring with "97%".
   - Rows, one line each (grid `18 | 1fr | auto`, gap 9): tick in `ok-ink` (or a dash in `near-ink`), **label** at 15/640, **fact** right-aligned at 13 `ink-3`.
     `✓ Veg · how you eat` · `✓ No peanuts · not in this dish` · `✓ Mild, as you like · spice 1 of 4` · `✓ ₹144 under budget · ₹156 of your ₹300` · `✓ Ordered 4 times · last on 13 Dec`
   - Then "Contains dairy." at 13 `ink-2`: the dish's other allergens, always listed.
   - **How 97% is worked out** (separated by a 1px `ink-faint` inset line). Four rows, each with a label, "30 of 30" and a 4px meter in `ok-ink`. Then one caption: "Veg and no peanuts are rules, not points. A dish that breaks them is never shown."
5. **Our promise** (real). Two rows with 20px line icons.
   - "**₹156 is the whole bill.** All-in. The bill matches this to the rupee."
   - "**Not right? Credit in one tap.** Wrong, missing or spilled: half the food back. Late: the delivery fee plus ₹50. No chat, no waiting." This uses the round 4 rules from decision 0003. If those rules change, this copy changes with them.
6. **What others say** (demo). Directly under the headline comes the one plain line: **"Ratings and reviews are sample data in this prototype."**
   - "4.1" at 40/720 + stars (saffron; `#B86A00` in Day) + "320 ratings · 42 ordered this week".
   - Two fact tiles: "93%" on time, last 30 days · "A" hygiene grade.
   - "About this kitchen", then up to 3 review cards (`bg-3`, radius 18). Each has "Name · ★ n · Dish" at 13 `ink-3` and the text at 15. Reviews of this dish come first; otherwise the kitchen's reviews, each naming its dish. Keep one review that is not glowing if the kitchen has one: honest beats perfect.

**Near-miss version** (for example Bisi Bele Bath): the spice row reads "— Slightly spicier than you like · 2 of 4" in `near-ink`. The ring shows 69. Nothing else changes, and the order button stays on.

**You panel:** add one line under the data section, at 13 `ink-3`: "Ratings and reviews are sample data in this prototype."

## 4. The match score: what the design needs from the code

`ai/agent/src/trust.ts` already computes the score deterministically (diet and allergy act as a gate, then spice, budget, history, likes and request fit as additive points, clamped 0–100). Design does not own the formula. It needs three things from it:

1. **The breakdown is the real arithmetic.** "How 97% is worked out" lists the parts the code actually added, and they sum to the score shown. If the code starts from a base (today it starts at 50), show it as the first row, "Starting point · 50 of 50", or, better, Sam normalises it into parts that sum to 100. The mockup shows the normalised version (Spice 30, Budget 25, History 25, Asked-for 20), which is easier for anyone to read. **Sam decides.**
2. **The labels are the check labels.** The hero and the sheet print `MatchCheck.label` exactly as written. The row prints a short reason (at most 16 characters) picked in code from the most notable check. The model never writes it.
3. **Diet and allergy failures never reach the list.** The header line "All 7 are veg and peanut-free. Checked." is only true if that holds. If a check fails, drop the dish; never show it with a red mark.

The mockup's demo scores (97, 86, 83, 81, 80, 70, 69) are illustrative. The built app shows whatever `trust.ts` returns.

## 5. Copy rules

- Plain words only: "all-in", "match", "slightly spicier", "over budget". Never "AI picked", "curated", "trusted" or "verified".
- Every number on screen comes from the quote or the seed. The model writes the headline sentence only.
- Use "Order this · ₹X" and "Order Masala Dosa · ₹X". Never icon-only. The ember button appears only on Pay.

## 6. Accessibility

- Every row and the hero is one `button` with a full sentence for its label (see §1.1). The sheet is a `dialog` labelled by the dish name, and focus returns to the row that opened it.
- The sorts are a radiogroup, so arrow keys move between them. Changes are announced in a polite live region.
- Contrast: `near-ink` is 11.6:1 (Night) and 6.9:1 (Day). `ok-ink` is as in the tokens. Ticks and dashes always come with words, so colour never carries the meaning alone.
- Hit areas: rows 64, sorts 44, Show more 44, buttons 56.
- With reduced motion, sorting and the sheet use no springs, only swaps.

## 7. For Guillermo

- Build components: `ResultsList` (header, sorts, hero, rows, more), `HeroPick`, `OptionRow`, `MatchRing`, `TrustSheet`. `OptionCard` already carries `match`, `social` and `history` (decision 0004 contract).
- The pinned bar is a variant of `ActionBar`: orb + primary + caption. The dock is hidden on this screen.
- The art for kootu, roll, appam and pav bhaji is in the mockup's `ART` (top-down, same style as the rest).

## Open

- **Sam:** confirm or change the score weights in §4. Also add a `reason` to each option: chosen in code, at most 16 characters.
- **Werner:** add `shortName` to dishes, and dish-level reviews where the seed has them. Today the Tulsi reviews are about other dishes, so the sheet says "About this kitchen".
- **Julie:** run a 5-person test. Can each person say *why* the top pick suits them within 5 seconds of opening results? And does anyone read the sample data as real?
