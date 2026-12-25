# Pink brand: palette spec (round 21)

Owner: Jony · Builds: Guillermo · Applies to `docs/design/tokens-2030.css` and the hard-coded colours listed below.
Decision: the brand's primary colour is pink (Sahil). Pink replaces clay as **the one warm thing**. Nothing else gets louder.

All ratios are WCAG 2.x, computed. Text ≥ 4.5:1, icons and marks ≥ 3:1.

## 1. The accent

A deep, slightly muted rose (hue 336°). Dark enough to carry white text; calm, not candy.

| Token | Old (clay) | New (pink) | Checks |
|---|---|---|---|
| `--nw-accent` | #B5532C | **#C2366F** | white on it 5.18:1. As a mark on bg 4.89 |
| `--nw-accent-press` | #96421F | **#9E2C5C** | white on it 7.07:1 |
| `--nw-accent-ink` (pink as text) | #A84B26 | **#A9305F** | 6.05 on bg, 5.61 on bg-3, 5.54 on tint, 6.41 on white |
| `--nw-accent-tint` | #F6E7DF | **#FBEAF0** | fill only (selected chip, swipe field) |
| `--nw-toast-action` | #F2A27E | **#F4A6C6** | 9.27:1 on toast-bg #1C1915 |
| `--nw-focus` | ...4px #B5532C | **`0 0 0 2px #FFFFFF, 0 0 0 4px #C2366F`** | ring 4.89:1 on bg |
| `--nw-mind` | #B5532C | **`var(--nw-accent)`** | thinking is pink |
| `--nw-rose` | #D6336C | **`var(--nw-accent)`** | retire the old decorative rose: one pink only |

Rule kept: never set `--nw-accent` as text on bg-3 (4.53, too close). Pink text is always `--nw-accent-ink`.
Shadows and glows that used `rgba(181, 83, 44, a)` become **`rgba(194, 54, 111, a)`**, same alpha
(chat.css: `pay-pulse`, `.orb__body` shadow, `.mood__micbtn` shadow, `mic-breathe`, `mic-invite`).

## 2. Pink vs the allergy warning

The old allergy crimson (#A3123C, hue 343°) is 7° from the new pink. That is a safety risk: a warning must never
look like a brand moment. **Allergy moves to a true red (hue 3°), and always carries its icon and the word.**

| Token | Old | New | Checks |
|---|---|---|---|
| `--nw-allergy-ink` | #A3123C | **#B3261E** | 6.17 on bg, 5.62 on allergy-bg, white on it 6.54 |
| `--nw-allergy-bg` | #FBE8EC | **#FCEAE6** | warm red-orange wash, not pink |

Distinct by three things, not colour alone: hue (3° vs 336°), the warning icon, and the label "Allergy" / "Contains …".
The non-veg mark (#C8322F) stays; it is a small square symbol, never a banner, so it cannot be read as a warning.

## 3. Canvas and neutrals

Yellow ivory next to rose turns faintly peach and muddy. Shift the neutrals a touch away from yellow, to a soft
porcelain. Still warm, still calm; the inks do not change.

| Token | Old | New |
|---|---|---|
| `--nw-bg` | #FAF7F2 | **#FAF8F6** |
| `--nw-bg-3` | #F2EDE4 | **#F3EFEC** |
| `--nw-bg-4` | #E9E2D6 | **#EAE4E0** |
| `--nw-line` | #E5DED2 | **#E6E0DB** |
| `--nw-line-strong` | #CFC6B8 | **#D0C8C2** |
| `--nw-glass` | rgba(250,247,242,.86) | **rgba(250, 248, 246, 0.86)** |
| `--nw-art-fade` | ...250,247,242 / #FAF7F2 | **250, 248, 246 / #FAF8F6** |

Inks unchanged, re-measured on the new canvas: ink #1C1915 16.5 bg / 15.3 bg-3; ink-2 #4F4840 8.5 / 7.9;
ink-3 #6B6258 5.6 bg / 5.2 bg-3 / 4.75 bg-4. ok-ink 6.1, near-ink 6.5, star #A55F00 4.68 (all on bg).
Also update `global-error.tsx` background #FAF7F2 to #FAF8F6, and the map ground `.map__ground`, `.map__pin-in`
(#EFE9DF) to **#F0EBE7**, `.map__done` (#CFC6B8) to #D0C8C2.

## 4. Dish tiles

Three of the ten shades read as pink or blush and would blur with the selected-state tint and the brand. Swap them
for non-pink shades. Icon ink `#4A3A2C` stays; every tile passes.

| Old | New | Icon ink |
|---|---|---|
| #F2D9CF clay blush | **#E6EBC6 pistachio** | 8.83 |
| #E8DBE5 mauve | **#E2E0EE lavender** | 8.35 |
| #F0DAD6 rose | **#EDDCC4 biscuit** | 8.09 |

Unchanged (icon ink): apricot #F3E1CC 8.51, wheat #EBDFC6 8.23, sage #E1E7D3 8.57, mint stone #D9E6DF 8.45,
butter #F2E5C2 8.67, milky cocoa #E9D5C6 7.66, fog #DCE2E9 8.33. Order in `TILE_PALETTE` stays the same
(swap in place) so existing dishes keep their slot.

Legacy family fills in chat.css (`.tile[data-family]`, ink-2 #4F4840 on them): tandoor #F2D9CF → **#F1DDC9** (6.83),
wok #F0DAD3 → **#E6EBC6** (7.31), italian #F3DCD2 → **#F3E1CC**, sweet #E9DFEC → **#E2E0EE** (6.91).

## 5. Orb and voice

The orb is the one place pink may glow. Rose to a coral note, so it still feels like food and warmth, not a toy.

- `.orb__body`: `radial-gradient(circle at 35% 30%, #FFE4EE 0%, #FF8DB5 38%, #E0457F 72%, #9E2C5C 100%)`
- `.orb__swirl`: `conic-gradient(from 0deg, #FFC6DA, #F0508A, #FF8F7A, #FF9EC2, #FFE4EE, #FFC6DA)`
- `.orb__halo`: `rgba(240, 80, 138, 0.30)` then `rgba(194, 54, 111, 0.10) 55%`
- `.orb__sheen` second glow `rgba(255, 200, 215, 0.35)`; inset shadow `rgba(110, 10, 50, 0.45)`
- `.orb__ring`: `rgba(255, 150, 190, 0.55)`
- `tracker.tsx` progress gradient: `#E0457F` → `#FFA48F`
- `global-error.tsx` button: `#C2366F`

## 6. Where pink goes, and where it never goes

Pink is a signal that says "this is yours to act on". If everything is pink, nothing is.

**Yes:** the primary button (one per screen), the mic button and orb, focus rings, selected chips and states
(tint fill + accent-ink text), links and the "New" tag (accent-ink), the live position dot on the map, the toast's Undo.

**Never:** prices and totals (ink), ratings and stars (amber #A55F00), allergy or any warning (red, §2),
veg / non-veg marks, dish tiles, large background washes or full-screen fills (tint is for chips and the swipe field
only, never a page or card background), body text, secondary buttons, the dark live pill.

## Done when

- No `#B5532C`, `#96421F`, `#A84B26`, `#F6E7DF`, `#F2A27E`, `181, 83, 44`, `#A3123C`, `#FBE8EC`, `#FAF7F2` left in `apps/web`
  or tokens (grep).
- Swatch palette test still passes (4.5:1 on all ten).
- Allergy note shows icon + word + red, side by side with a selected pink chip, and they cannot be mistaken.
- Design review on a phone in daylight before it ships.
