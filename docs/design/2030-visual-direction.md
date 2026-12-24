# 2030 visual direction: "Ember"

- **Owner:** Jony · **Builds:** Guillermo · **Date:** 2026-12-24 · **Branch:** round6/design-2030
- **Tokens:** `docs/design/tokens-2030.css` (replaces `tokens.css` when the rebuild lands)
- **Mockup:** `docs/design/mockups/2030.html` (9 screens, clickable; `?s=<screen>&theme=light&calm=1`)
- **Still true:** `2030-spec.md` for behaviour (voice states, edge cases, honesty rules). This file changes how it looks and moves, plus one layout rule (section 6).

## 1. Principles

1. **The food is the hero.** Art runs edge to edge. Chrome sits on top of it, never beside it.
2. **The assistant is a presence, not a button.** One living orb breathes, listens, thinks and answers. It is the only thing that moves when nothing is happening.
3. **Light, not lines.** Depth comes from layers, blur and shadow. No borders, no dividers.
4. **Type does the work.** Big, confident, few sizes. The price is always the biggest number on a surface.
5. **One main action per screen, in words.** Plain labels ("Yes", "Order this", "Pay ₹613"), never an icon alone. One ember button per screen at most.
6. **Motion explains state.** Springs for things that move, fades for things that change. Nothing animates only to decorate.
7. **Honest by default.** "Illustration", "(placeholder)", "Test payment", "Drawn map" stay visible and calm, never hidden or shouted.

## 2. What we cut from today's look

Cream paper as the only theme · terracotta flat buttons · bordered white cards · outlined pill chips everywhere · the brown mic disc · chat bubbles and the WhatsApp feel · the top bar with brand and Browse button · small dish tiles inside cards · dividers between bill rows · the "Type instead" link under the mic.

## 3. Type

**Font:** Bricolage Grotesque, variable (wght 200–800, wdth, opsz), SIL Open Font Licence 1.1.
`npm i @fontsource-variable/bricolage-grotesque`, then `import "@fontsource-variable/bricolage-grotesque"` in the root layout. Devanagari falls back to the phone's font. Money and time always `tabular-nums`.

| Token | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|
| hero | 64 / 0.92 | 720 | −0.05em | Totals, countdown |
| display | 42 / 1.0 | 700 | −0.04em | The moment's question, screen title |
| title | 28 / 1.05 | 660 | −0.03em | Agent line, dish name in a sheet |
| headline | 20 / 1.15 | 600 | −0.015em | Section heads |
| body | 17 / 1.4 | 420 | | Descriptions |
| label | 15 / 1.25 | 580 | | Rows, buttons in rows |
| caption | 13 / 1.3 | 520 | | Smallest text allowed |
| eyebrow | 12 / 1.2 | 680 | +0.09em, caps | Restaurant · distance, context |

## 4. Colour

Dark ("Night") is the default; light ("Day") follows the phone and is equal. Food colours never change with theme.

| Role | Night | Day |
|---|---|---|
| bg / bg-2 / bg-3 | #0B0908 / #141110 / #1D1916 | #F5F0E8 / #FFFDFA / #EAE3D8 |
| ink / ink-2 / ink-3 | #F8F2EA / 70% / 54% (17.9, 8.8, 5.6 : 1) | #17110D / 70% / 64% (16.5, 6.6, 5.4 : 1) |
| glass | warm black 62% + blur 28 | bone 66% + blur 28 |
| allergy | #FF9DB4 on rose 16% | #A3123C on rose 10% |
| ok | #6FE39A | #12703A |

**Ember**, the one gradient (#FFC25A → #FF8A2E → #FF5B24, ink #1C0C03): the orb and the single primary money action. Nothing else.
**Mind** (#8B7BFF, #4FC3FF): only the orb while thinking. The one cool colour, so "thinking" reads without words.
Veg #2FBF63, non-veg #E5484D, egg #F0B43C.

## 5. Depth and material

Four layers, never more: **0 canvas/food** · **1 glass** (chips, dock, tracker card: `--nw-glass` + blur 28 + edge light) · **2 sheets** (solid bg-2 or strong glass, radius 36, shadow up) · **3 live pill** (solid black, always on top).
- Edges are light (`--nw-edge`: 0.5px inner line + 1px top highlight), not borders.
- Text on art sits on a scrim gradient, never on bare art.
- Phones without cheap blur, or with "reduce transparency": solid surfaces, same layout.

## 6. Layout rule: the fixed bottom action bar (system rule)

Every screen's and sheet's primary action lives in a **fixed bottom action bar that never scrolls**.
- `position: fixed` (or `sticky` inside a sheet) at the bottom; 20 side padding; sits above `env(safe-area-inset-bottom)` and above the on-screen keyboard (use `interactive-widget=resizes-content` in the viewport meta, or `visualViewport` to lift it).
- Content scrolls behind it and has bottom padding = bar height + 24, so the last item is never hidden.
- A 24px fade from transparent to the surface colour above the bar; no border.
- Primary button full width, 56 high (Pay 60). One secondary text action under it at most.

**Applies to (Guillermo fixes all):**

| Screen or sheet | Bar contains |
|---|---|
| First-run setup, every step | Next / Start ordering · "Skip, use a demo" |
| Home proactive moment (when the dock is hidden by the keyboard) | Yes · Something else |
| Typing mode (text field) | Text field + Send, above the keyboard |
| Dish details sheet | Qty stepper + Order this · ₹X |
| Restaurant menu (Browse) | View bill · ₹X, once anything is added |
| Bill / confirmation sheet | Pay ₹X, or Place order · paid by credit |
| UPI test sheet | Pay / Cancel |
| Learned panel ("You") | Done |
| Report a problem / credit sheet | Get ₹X credit · Done |
| Delivered / feedback | Done |

Screens with the dock (home, answer, Browse) use the dock as their fixed bottom surface; nothing else floats there.

## 7. Motion

Springs are CSS `linear()` curves in the tokens; no JS animation library needed.

| Token | Feel | Settles | Use |
|---|---|---|---|
| spring-snappy | stiff 420, damp 34 | 400ms | Press, chips, toggles |
| spring-gentle | stiff 170, damp 24 | 490ms | Answer surfaces in, art settling |
| spring-sheet | stiff 260, damp 30 | 420ms | Sheets up/down (after the finger lets go) |
| spring-lively | stiff 380, damp 24, 8% overshoot | 600ms | Only the orb and the live pill |
| fade | ease-out | 200ms | Opacity and colour only |

- Press: scale 0.97, 120ms. Option surfaces stagger 50ms. Never animate numbers.
- Orb: breathe 5.6s idle; voice-driven scale (cap 1.12) and two ripples when listening; turns Mind colours and spins 1.3s when thinking; shrinks into the 28px speaker mark beside the answer.
- Reduced motion: all springs become instant; orb is still and shows state by colour plus a steady 3px ring.
- Budget: CSS transforms and opacity only; blur radii fixed (never animated); no WebGL. One `backdrop-filter` per visible layer.

## 8. Components

| Component | Spec |
|---|---|
| **Orb** | Sizes 28 (speaker mark), 64 (dock), 180–208 (stage). Layers: halo, body radial, conic swirl (soft-light), mind swirl, sheen. States idle/listening/thinking/speaking per spec v2 §3. 88px hit area in the dock. |
| **Dock** | The one bottom surface: glass capsule, 76 high, radius 38, 14 from edges. Left "Browse", centre orb (raised 26), right "Type". Labels always shown. |
| **Answer surface** | No bubbles. Your words: one right-aligned italic line, ink-3. Agent: mini orb + one title-size sentence. Understood facts as chips (allergy chips locked, rose). |
| **Option surface** | *Replaced in round 7 by the hero + ranked rows: see `trust-results-spec.md`.* Was: 300 wide, radius 32, bg-2, float shadow. Art 196 high, full bleed, "1"/"2" glass disc, "Illustration" label. Eyebrow (restaurant · km), name 23, one why line, price 40 + "all-in · ETA", "This one" solid ink button. Horizontal snap, next one peeks. |
| **Dish sheet** | Art 300 full bleed with grabber and "Close" on it. Name, description, three fact tiles (people, spice, diet), allergy answer first in ok-ink. Fixed bar: stepper + "Order this · ₹X". |
| **Bill** | Strong glass sheet. "Test payment" stripe pill, hero total, all fee rows (₹0 in ok-ink), where/when well, fixed ember "Pay ₹X". |
| **Chips** | 32 high (44 hit area when tappable), filled not outlined: plain = ink 12%, allergy = rose + lock. |
| **Live pill** | Black capsule at the top centre, 36 high, progress ring + "On the way" + "12 min". Compact (ring + minutes) on other screens; tap opens the tracker. Springs in with spring-lively. |
| **Tracker** | Drawn map full screen ("Drawn map · not live GPS" chip). Route in ember with glow ahead of the rider, grey behind. Glass card: hero minutes, arrival time, 4-step bar, rider row with "Call". |
| **Food art** | Top-down, layered SVG (plate, food, garnish, soft shadow), drawn on a deep cuisine-coloured field, `slice` cropped so it always fills its frame. Labelled "Illustration". Real photos replace it in the same frame later. |

## 9. Screens (375 × 812)

- **First run:** eyebrow "1 of 2", display question, big segmented choices (56 high), allergy picks as 44 chips. Fixed bar: Next · Skip, use a demo.
- **Home:** top 490px is the dish, full bleed behind the status bar. Over its lower third: eyebrow (day · time · area), display question, one meta line, "₹203 all-in · 20 min · why", Yes (solid) + Something else (glass). Below: "Or, for tonight" rail of 4 ideas (128 art, name, all-in price). One-line voice hint above the dock. "You" as a glass label top right.
- **Listening:** the dish blurs into colour behind; orb 208 at centre top; transcript in title size below it, unfinished words ink-3 with a saffron caret; "Cancel" and language chip on top.
- **Thinking:** same stage, orb turns Mind; transcript final; understood facts arrive as chips one by one; shimmer line "Checking what's open near you".
- **Answer (round 7):** best-for-you hero, six ranked rows, four sorts, fixed order bar. See `trust-results-spec.md`.
- **Dish details:** sheet over the dimmed answer.
- **Bill and pay:** glass sheet over the blurred dish.
- **Tracker:** map, live pill expanded, glass card.
- **Browse:** live pill compact on top, "Browse" display, search well, rule chips (veg, allergy, budget, fast), 2-column cuisine tiles (art + name), "Closest to you" rows, dock with Browse active.

## Open

- Guillermo: install the font package; build tokens first, then the orb, dock and sheets as shared components.
- Jony: draw the other 2–3 food art families (biryani handi, wok, tandoor skewers) in the same top-down style; review each screen once built.
- Sahil: brand name and whether Ember (saffron to chilli) becomes the brand colour.
