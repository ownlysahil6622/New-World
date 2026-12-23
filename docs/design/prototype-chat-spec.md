# Prototype chat: design spec

- **Owner:** Jony (design) · **Builds it:** Guillermo · **Date:** 2026-12-23
- **Tokens:** `docs/design/tokens.css` (import as is; never hard-code a value below)
- **Scope:** the one flow in `docs/decisions/0001-product-form.md`, mobile web, 375–430px.

## 1. Idea

It should feel like a chat you already know, warmer and quieter. Warm paper background,
terracotta for action, saffron for your own words. We do not use WhatsApp's green, logo,
wallpaper doodles, tick marks or drawn bubble tails. Our tail is one tighter corner
(6px) on the sender's side. **Every rupee is visible before any tap that costs money.**

## 2. Tokens (summary; values live in tokens.css)

| Group | Values |
|---|---|
| Brand | `#A8401F` terracotta, pressed `#8C3418`, tint `#F6E1D8` |
| Surfaces | chat `#F6F1E8`, agent bubble `#FFFFFF`, your bubble `#FBE3CC`, divider `#E7DFD2` |
| Text | `#1F1B16`, muted `#6B6359` (all pairs AA or better) |
| Meaning | veg `#2E7D32`, non-veg `#8A3B12`, error `#B3261E`, allergy `#7A4B00` on `#FFF1D6`, test `#4A3F8F` on `#ECE9F8` |
| Type | Inter / system. Title 17/22 600 · Body 16/22 · Total 18/24 700 · Small 14/20 · Caption 12/16 500. Prices use tabular numbers. |
| Spacing | 4, 8, 12, 16, 20, 24, 32. Chat side padding 12. Gap 4 (same sender), 12 (sender changes). |
| Radii | bubble 18 (tail corner 6), card 16, photo 12, button 12, chip pill |
| Shadow | bubble barely there, card soft two-layer, sheet upward |
| Motion | 120ms press, 220ms message in (fade + rise 8px), 360ms sheet. Reduced motion: none. |

Minimum tap target 44×44 everywhere. Body text never below 16px.

## 3. Layout

Fixed top bar (56), scrolling message list, fixed input bar (56+, above keyboard and
safe area). Bubbles max 80% wide; cards max 340px, aligned with agent bubbles.

## 4. Components

**Top bar.** Back chevron, 36px round avatar (terracotta disc, white "NW"), name
"New World Foods" plus "(placeholder)" in caption, status line "Usually replies
instantly" (muted) that becomes "typing…" while the agent works. Right: a "⋯" menu
(Taste profile, Help). White, 1px divider at the bottom.

**Message bubble.** Padding 8/12. Agent: white, left, tail corner bottom-left. You:
saffron, right, tail corner bottom-right. The time (caption, muted) sits bottom-right
inside the bubble. States: *sending* (time replaced by a small clock), *sent*,
*failed* (red "!" outside the bubble plus "Not sent. Tap to retry.").

**Typing indicator.** Agent bubble 56×36, three 6px dots pulsing in turn (1.2s loop).
Appears within 300ms of send.

**Quick-reply chips.** Height 36, padding 0 14, 1px brand border, brand text, white
fill. They sit in a row above the input bar and scroll sideways. *Pressed*: tint fill.
*Disabled* (after use): the row disappears. Start set: "The usual", "Dinner under ₹500",
"Something light".

**Dish-option card.** White, radius 16, card shadow, padding 12.
1. Photo 16:10, radius 12. *Loading*: divider-colour block. *Failed*: the same block with
   the dish name centred. Never use a stock photo of a different dish.
2. A row with the restaurant name (small, muted) and "★ 4.4 · 2.1 km".
3. Dish lines (title 17): each has a 14px veg or non-veg mark, then the name, then "×qty".
4. An honest description, at most 2 lines (small).
5. Spice: three 8px chilli dots, filled `--nw-spice-on`, plus a label: "Mild",
   "Medium" or "Hot".
6. A divider, then **"₹710 total"** (total style) with "incl. delivery, packaging,
   taxes" in caption below and "35–40 min" right-aligned.
7. A full-width "Choose" button (48, brand).
States: *default*, *pressed* (button `#8C3418`), *chosen* (2px brand border, "Chosen ✓",
the other card dims to 50% and its button disables), *unavailable* (see edge cases).
Two cards stack vertically, 12px gap. No carousel.

**"The usual" card.** The dish card, compact: a 64px square photo on the left, with the
caption "Your usual · last ordered Fri" above the name. Buttons: "Order again" (primary)
and "Something else" (text link). If the price changed since last time, show "₹20 more
than last time" in caption. Never hide a change.

**Confirmation card.** White, radius 16, padding 16.
- Header: the restaurant name (title) and the ETA (caption).
- Item rows: "1 × Paneer butter masala ......... ₹340" (small, price right, tabular).
- A divider, then fee rows (small, muted label, text-colour value): Item total, Delivery
  fee, Packaging, Taxes (GST 5%). A fee of zero still shows "₹0".
- A divider, then **Grand total ₹710** (total style).
- The button "Pay ₹710 with UPI" (48, full width). The amount in the button always
  equals the grand total.
- Below it, a centred text link "Change" (brand, 44 high).
States: *default*, *paying* (button shows a spinner, label "Opening UPI…", disabled),
*paid* (button replaced by a green tint row "Paid ₹710 ✓"), *expired* (after 10 min:
"Prices may have changed. Refresh total").

**Simulated UPI sheet.** A bottom sheet, radius 16 at the top, sheet shadow. A purple
"TEST PAYMENT · no real money moves" banner sits at the top of every step.
1. *Choose app*: a list of 3 generic rows ("UPI app A/B/C", our own icons, never real
   brand logos), 56 high each, and the amount at the top.
2. *PIN step*: the label "Enter any 4 digits (simulated)", 4 boxes, and a numeric keypad.
   Never say "your UPI PIN". Never store or send what is typed.
3. *Processing*: a spinner and "Confirming payment…" (1.5s).
4. Then the sheet closes and the chat continues. "Cancel" is always top-right.

**Tracking message.** An agent bubble with the status line (body strong), a detail line
(small) and a progress strip under them: 5 segments, 4px high, 2px gap, radius pill.
Done segments are brand-coloured; the current one pulses; future ones use the divider
colour. Labels under the strip appear only on the latest message. Steps: Confirmed →
Preparing → Picked up → Arriving → Delivered. We update one live message, and post a
new bubble only for "Picked up" and "Delivered", so the chat does not flood.

**Allergy note.** A full-width inset of 12px, allergy tint, a 3px left edge in
`--nw-allergy-edge`, small text in allergy colour, starting with "Allergy:". It is never
dismissible. It always sits above cards whose results were filtered.

**Error message.** An agent bubble with error tint and error-colour text, plus one
action chip under it. Plain words, no codes.

**Input bar.** White, top divider. A pill field (min 44, grows to 5 lines) with the
placeholder "Tell me what you feel like eating". On the right, a 44 round button: a mic
when the field is empty (prototype: a tooltip "Voice is coming soon"), send (arrow,
brand) when there is text. The field is never disabled: you can type while the agent replies.

## 5. Copy

- **First run:** "Hi, I'm New World Foods. Tell me what you feel like and I'll find two
  good options near you, with the full price up front. Nothing is ordered until you tap."
- **Returning:** "Welcome back. Your usual from Meghana's?" followed by the usual card.
- **Options intro:** "Two good fits for dinner for two, under ₹800, medium spicy:"
- **After Choose:** "Here's everything you'll pay. Nothing hidden."
- **Paid:** "Order confirmed. Meghana's is starting on it."
- **Tracking:** "Preparing your food" · "Ravi picked up your order" · "Arriving in
  about 5 min" · "Delivered. Enjoy your dinner." (then "How was it?" chips: "Good", "Not great")
- **Allergy:** "Allergy: I left out anything with peanuts, as set in your taste profile."

## 6. Edge cases

| Case | What the customer sees |
|---|---|
| No options found | "I couldn't find anything that fits all of that right now." Chips: "Raise budget to ₹1,000", "Any spice level", "Show what's close". Never invent a dish. |
| Over budget | Show the closest option, with the gap stated: "This one is ₹60 over your ₹800." Its total is in error colour. Never quietly exceed the budget. |
| Item unavailable (after Choose) | The card greys out with "Sold out just now". Agent: "Paneer butter masala just sold out. Here's the nearest swap, same price:" and a new card. The total is shown again. |
| Payment failed | Sheet closes. Error bubble: "Payment didn't go through. No money was taken." Chip: "Try again". The confirmation card stays in its default state. |
| Price changed before pay | The confirmation card updates with "Total changed: ₹710 → ₹725" highlighted, and the button relabels. Payment needs a fresh tap. |
| Agent slow / offline | After 8s: "Still looking…". After 20s, or offline: "I can't reach the kitchen right now." Chip: "Retry". |
| Long dish names | Wrap to 2 lines, then truncate with "…". Prices never truncate. |

## 7. Accessibility

Each message is an `article` in a `log` live region (polite). The veg and non-veg marks
carry the text "Vegetarian" or "Non-vegetarian". Spice is read as "Spice: medium". Focus
ring `--nw-focus-ring`. Colour is never the only signal.

## Open

- The final brand name, logo and colours wait on Sahil's brand call.
- José to supply the description voice. These examples are placeholders.
