# Round 16: the advisor

- **Owner:** Jony · **Builds:** Guillermo · **Contract:** Sam (`docs/decisions/0013-advisor.md`) · **Date:** 2026-12-25
- **Input:** `docs/research/0006-sahil-recorded-test.md` ("still very average"), Steve's six calls.
- **Keeps:** the visual language of `round11-light-spec.md` and the ordering rule and type levels of `round12-hierarchy-spec.md` §1–2 (diet mark first, food line, fact line `₹ · time · ★`, four type levels, one clay fill per screen). Bill, Pay, tracker and door are unchanged. Only Pay pays.
- **Changes:** what the first screen asks, how an answer is laid out, where Order lives, how voice listens.

## 0. The idea
It stops being a results page with a chat box. It asks one small thing, recommends one dish and says why in words you can check, lets you order right where you are looking, and keeps listening until you tell it to stop.

## 1. Cold start: "What are you in the mood for?"
When: after setup, on every open with no request in this visit, and after "Start over". Never a full-screen dish before the customer has said anything.

Top to bottom (375 wide, 16 side margins):
1. Top bar as today: brand caption L4 · You.
2. Greeting, serif `voice` 17 `ink-2`, one line, time-aware: "Good evening, Ananya." (no name for a new user: "Good evening.").
3. **The question, `display` serif 30/440, L1:** "What are you in the mood for?" Two lines at 375 is fine.
4. **Mood chips, 5 max (6 with the usual), wrap, never scroll or clip.** Chip: 44 high, padding 0 16, radius full, `label` 15/560, `line-strong` 1px, white fill. Gap 8. Copy (≤ 18 chars each, a word a person would say):
   `Something light` · `Comfort food` · `Spicy` · `Quick, under 25 min` · `A treat`. Returning customers get a first chip `The usual · ₹324` (from `ready`; the price makes it honest). Diet-aware: Jain or vegan profiles never see a chip that cannot be met. Sam sends these as `ask.options`; the client falls back to this list.
5. **The mic, the clay thing on this screen.** 72 round, centred, 32 below the chips, clay fill, white mic glyph, caption under it "Tap and talk" 13 `ink-3`. This is the first thing to tap (Steve call 1).
6. Composer pinned at the bottom, no mic inside it here (the big one is above): placeholder "Or type it".

One tap on a chip sends its text as the customer's words (it does echo as a user bubble: it is an answer to a question) and lands on §2. While working: the chips stay, the tapped one fills `ink` with white text, others dim to 40%, and one serif line appears under them: "Looking near you…" (shimmer off under reduced motion).

## 2. The advisor answer (any request with no count, or a count of 3)
Top to bottom:
1. User bubble (only what they typed, said or chip-tapped).
2. **Assistant line, serif `voice` 17, L2, ≤ 2 lines.** Names the pick and the one reason that matters most: "Try the Smash Double from Smash & Bun. It's what they're known for." Never "7 options on screen", never a count.
3. Guarantee, caption 13 `ink-3`, once per answer: "All 3 are fish-free. Checked." (only when the profile has something to guarantee).
4. **Hero card** (§2.1).
5. **Two runner-ups** (§2.2), under a caption L4 "Or".
6. **"Show more"**, text button 44 high, `label` 15/560 `ink-2`, left aligned: "Show 3 more".
7. Refine chips, one row, wrap: `Cheaper` · `Spicier` · `Faster`. 36 high, quiet. Max three.

### 2.1 Hero card
Card: full width (343 at 375), radius 20, white, 1px `line`, shadow as round 11 card. Inside, in order:
- **Art** 343×152 (136 when the viewport is under 720 high), corner glyph per round 12. **"✕ Not this"** sits on the art, top-right, 8 in: 32 high pill, white 92%, `label` 13/560 `ink-2`, hit area 44.
- Body, padding 16, gaps 6:
  - Diet mark + **name `title` 22/620 L1**, one line, ellipsis at 2 lines. Kitchen, caption 13 `ink-3` under it.
  - Allergy line when needed (round 12 rule, unchanged).
  - Food line, `body` 15 `ink-2`: "Double patty, cheddar · medium · serves 1".
  - **Reasons block** (§3), 12 above and below, hairline above it.
  - **Fact + Order row**: left, `₹324` 22/640 tabular + caption "all-in · 22 min · ★ 4.4"; right, the **Order button: clay fill, 48 high, min 132, radius 14, `label` 16/600 white: "Order"**. This is the only clay fill on the screen. Tap opens the bill as today.

### 2.2 Runner-up rows (compact)
Row 88 high, no card chrome, 1px `line` between rows. Art 64 square radius 12 left · middle: diet mark + name `headline` 17/600 (1 line), then **one reason** in serif `voice-sm` 15 `ink-2` (the top reason from §3, claim only), then fact caption "₹289 · 25 min · ★ 4.2" · right: **small Order**, 36 high, padding 0 14, white fill, 1px `line-strong`, `label` 15/560 clay text: "Order". Tapping the row (not the button) swaps it into the hero slot (200 ms cross-fade; the old hero drops to that row).

### 2.3 Counts
Asked for N, show N, never more: N = 1 → §4. N = 2–3 → hero + N−1 rows. N = 4–5 → hero + N−1 rows, no "Show more" until they ask. "5 burgers" is a count of dishes, not people; people only when they say people ("for 5", "five of us"). If fewer than N fit, say it: "Only 4 fit fish-free. Here they are."

## 3. Reasons: the trust signals
The most important new element. A reason is a **claim** the customer cares about plus the **evidence** that makes it true. No evidence, no reason.

- Up to **3** on the hero, ordered by Sam. Layout: a list, each line 22 high: 16 px tick glyph in `ink-3` · **claim** `label` 15/600 `ink` · evidence `body` 15/430 `ink-3`. One line each at 375; if it would wrap, drop the evidence, never the claim.
- The five kinds and their copy pattern (claim ≤ 18 chars, evidence ≤ 24):
  | kind | claim | evidence (always a number or a source) |
  |---|---|---|
  | known_for | Known for it | 1 in 3 orders here |
  | loved | Well rated | 4.4 from 1,200 people |
  | taste | Your kind of heat | medium, like your last 4 |
  | fast | Quick | here in 22 min |
  | value | Good value | ₹60 under your usual |
- A **near-miss** is always one of the three and never hidden (decision 0004): claim in `near-ink`, "A bit milder than you like". It takes slot 3 if nothing else is weaker.
- Banned: "best", "amazing", "perfect", "#1", percentages of match, exclamation marks. If it sounds like a menu ad, cut it.
- Sample data stays labelled: if ratings are sample, the evidence reads "4.4 sample rating".

## 4. One-pick answer ("which one should I try?", "just give me one")
Assistant line, then the hero card alone (§2.1, all three reasons), then chips (36, wrap): `Why this?` · `Show 2 others` · `Order this`.
- **Why this?** expands the card's reasons block in place to up to 5 reasons, each with full evidence, plus the check line "Checked against your profile: no fish" and a text link "All checks" (opens the trust sheet). The assistant adds one spoken/serif sentence. Chip hides once used.
- **Show 2 others** appends the two runner-up rows (§2.2) and becomes "Show more".
- **Order this** does exactly what the card's Order does (Jony: it duplicates the button on the card; I would keep it for voice users only, see Open).
- Follow-ups keep the thread: "which one should I try?" after a list picks from that list, never resets to the greeting.

## 5. Show more
Appends 3 compact rows (§2.2) per tap under the runner-ups, same order logic, focus moves to the first new row's name. After 9 shown, the button becomes "None of these? Tell me what's off" (focuses the composer, or starts listening if in voice mode).

## 6. "Not this" on the hero
Tap (or swipe left on the art, round 11 §5): the hero slides out left 200 ms; runner-up 1 rises into the hero slot with its own 3 reasons; the next option fills row 2. Toast at the bottom, 5 s: "Removed Smash Double · **Undo**". Assistant line updates to "Then try the Paneer Burger." After two Not this in a row, the assistant asks once, chips inline under the line: `Too pricey` · `Too heavy` · `Wrong cuisine` · `Too slow`. One tap re-ranks.

## 7. Voice conversation mode
Starts on the first mic tap. The full-screen listening veil goes: **the answer stays visible while you talk**. Voice gets a bar pinned at the bottom in place of the composer.

**The voice bar:** 64 high, white, top hairline, safe-area padding. Left: orb 40 (mini orb, today's states). Middle: state word `label` 15/600 + one line of words `body` 15 `ink-2` (what it heard, or what it is saying), ellipsis at the start so the newest words show. Right: **Pause / Resume** button, 44 high, `label` 15/560, 1px `line-strong`, with icon and word, never icon alone. Far right: keyboard icon 44 (leave voice, open the composer).

| State | Orb | Word | Line | Mic |
|---|---|---|---|---|
| Listening | breathing with level | Listening | live interim words, `ink-3` for interim | on |
| Thinking | slow swirl | Thinking | the heard sentence, `ink` | off |
| Speaking | soft waves | Speaking | the reply as captions | off (no echo); tap the orb to interrupt and talk |
| Paused | still, grey | Paused | "Tap Resume or the orb to talk" | off |

- After each spoken reply ends, listening resumes after 300 ms with a 10 ms haptic on phones. No tap needed.
- **Pause** stops listening and speaking at once. **Resume** starts listening. Pause is always visible in this mode.
- 20 s of silence → Paused, line "Paused after a quiet spell". Leaving the tab or locking the phone → Paused.
- Phones: recognition restarts per turn (not continuous); the bar must look identical so the customer never sees the difference.
- Spoken replies: ≤ 2 sentences, pick first, one reason, then a question: "Try the Smash Double. It's what they're known for. Want the other two?" Voice can order: "order this" / "the second one" opens that bill (Pay still needs the tap).
- Mic denied or unsupported: no bar; the composer with today's notes.

## 8. Delete from today's UI
- **"Something else" everywhere:** `ActionRow` and `.actionrow`, `.actionrow__else`, `.actionrow__go` (composer.tsx, chat.css); every `<ActionRow>` in Chat.tsx (ready, first plate, results, dish close, the `soloLive` one); handlers `readySomethingElse`, `firstSomethingElse`, `resultsSomethingElse`; the `btn--secondary` "Something else" in `ProactiveCard` (`.moment__actions`, home.tsx).
- **The pinned decision bar:** `ActionBar` use for decisions and `.actionbar__row`/`.actionbar__hint` (keep `ActionBar` only inside the bill sheet for Pay).
- **Full-screen first dish:** `FirstPlateMoment`, `ReadyMoment` and `ProactiveCard` as the opening screen (`.moment`, `.moment--first`, `.moment--ready`, `.moment__*`). The usual becomes the first mood chip; the first-order bill (`FirstBill`) stays.
- **Starters** (starters.tsx, `.starters*`): replaced by the mood chips. Keep `slotAt` for the greeting.
- **Results furniture:** `.res-head__say` count copy ("7 options on screen"), `.sortmenu*`, `.res-hero__match`, `.res-ring*`, `.res-hero__tag`/`.res-pill` "New" on the hero, `.res-tweaks` (replaced by the 3 refine chips), `FeedbackRow` "Was this right?" after answers (Order and Not this are the feedback).
- **Voice veil:** `.listen`, `.listen__veil`, `.listen__orb`, `.orb--stage`, `.listen__top`. Keep the pending/"not sure I heard" copy, moved into the bar's line with Send / Try again as 36-high buttons above the bar.
- The mic inside `.composer__box` on the cold start screen only.

## 9. Accessibility
- Hero is `<article aria-labelledby={name id}>`; reasons are a `<ul aria-label="Why we picked it">`. Each Order button carries the full sentence: "Order Smash Double from Smash & Bun, ₹324 all-in. You'll see the bill before paying." Runner-up Orders the same with their name. "Not this" label: "Not this: Smash Double".
- Mood chips are a `role="group" aria-label="Moods"`; the question is the group's heading. The mic: "Talk to New World".
- Focus: on a new answer, move focus to the assistant line (`tabindex=-1`), not to Order. After Not this, focus the new hero name. After Show more, the first new row. Undo toast is reachable and holds 5 s while focused.
- Voice bar: state word in a `role="status" aria-live="polite"` region (announce state changes only, never interim words). Pause button `aria-pressed`. Keyboard: Space on the bar toggles Pause; Esc pauses.
- State is said in words, never by colour or motion alone. Reduced motion: no breathing, waves or swirl (static orb with the state ring colour), cross-fades instead of slides, no shimmer.
- Targets ≥ 44 (the 36-high buttons get 44 hit areas). Contrast as round 11 tokens (all text ≥ 4.5:1 on white and canvas).

## 10. Mobile, 375 × 812
- Column 343. Answer screen budget: top bar 52 · user bubble 44 · assistant line 52 · guarantee 20 · hero 152 + ~230 body · "Or" + row 1 = 112. **Hero Order and the first runner-up are above the fold**; row 2 and Show more scroll. Bottom: composer or voice bar, 64 + safe area.
- Cold start fits without scrolling: question, 5–6 chips in 3 rows, mic, composer.
- Under 360 wide: the Order button drops below the price, full width, still 48. Desktop: one column, max 560, centred; nothing else changes.

## 11. Contract needs (for Sam) and Open
- Need from the reply: `pick` (hero optionId); `reasons` **per option, structured** `{kind, claim, evidence, near?}` rather than `string[]`, so the two-weight line and the runner-up "top reason" can be drawn and banned words checked; `runnerUps` (ordered ids); `count` (what the customer asked for, honoured); `onePick: boolean`; `ask: {question, options:[{label, text}]}`; `spoken` (the ≤ 2-sentence voice reply, separate from the on-screen line).
- **Open, Steve's call:** the "Order this" chip in the one-pick answer duplicates the Order on the card. I recommend dropping the chip on screen and keeping "order this" as a spoken command.
- Open: real rating counts ("from 1,200 people") need Werner's data; until then evidence reads "sample rating".
