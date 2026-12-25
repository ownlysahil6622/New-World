# Round 13: a conversation that keeps the thread

- **Owner:** Jony · **Builds:** Guillermo · **Behaviour and copy:** Sam · **Date:** 2026-12-25 · **Branch:** round13/conversation
- **Inputs:** `docs/research/0004-conversation-gaps.md` (Sahil: "show me 3 more" got nothing). Audit on a fresh dev server at 375×812, new user, no diet: "show me biryani" → 7 picks; "show me 3 more" → the generic fallback, biryani forgotten, while the pinned "Order this · ₹410" still points at the old hero and a sideways chip row is clipped at the right edge ("The usual · Dinner for two under ₹800 · S…").
- **Builds on:** `round12-hierarchy-spec.md` (ordering rule, four levels, one primary, card anatomy) and `round11-light-spec.md` (light theme, components). **No visual-language changes. No new screens.** Sam owns what the agent says and decides; this spec owns how it looks, where it sits and how it moves.

## 0. The idea in one line

The conversation is one thread, read top to bottom like a chat with a person who remembers. **Nothing jumps, nothing is replaced, every reply ends with somewhere to go.** Three new pieces carry it: the **thread anchor** (what we're still looking for), the **mention** (the agent pointing at one card) and the **close** (the one-line summary before Order).

## 1. Rules for every turn

1. **Chronological, append-only.** A reply never rewrites an earlier turn. Old turns stay readable. The only earlier-turn changes allowed: a card's "Not this" swap (round 11), a highlight ring (§4), and old chips collapsing (rule 4).
2. **Every reply = serif line + (content) + chips.** The serif line is `voice` 17 with the mini orb, the direct answer **bold first** (round 12 §4.6). Content is optional (rows, a mention, a close). Chips are not optional (§7).
3. **Chips live in the reply, under the serif line.** The pinned sideways chip row (`.quick` in the pinned stack) is **deleted**. The pinned stack is only: cart bar (if any) · [Something else][Primary] · composer.
4. **Only the latest reply's chips are live.** When a new turn starts, the previous reply's chip row collapses (height → 0, opacity → 0, `dur-snappy`). Exception: a guiding question's chosen answer stays as the record (§5).
5. **Echo what the customer said in words.** Typed or spoken text, and chips written in the customer's words ("Show 3 more", "Which is mildest?"), create a user bubble. Controls do not: Something else, Not this, the "Show 3 more" text button under a list, Edit, the anchor. *(This narrows round 12 §3: chips are words, so they echo; buttons are controls, so they don't.)*
6. **The primary follows the focus.** The pinned primary always names the card in focus: the thread's hero, until the agent points at another (§4) or the customer opens one. Label and ₹ change together with a 160 ms crossfade. When the latest reply has no card in focus (an unsure question, a "that's all" with no results), the primary is hidden and "Something else" stays, full width. A stale primary from an earlier list is never shown.
7. **No dead ends.** No reply may end with only text. If the agent fails, it says so and offers a way on (§7, error row).

## 2. "More" results

**Decision: append, never replace.** The new picks go directly under the existing list, as a new turn. Replacing would make the customer lose the ones they were weighing; appending keeps the whole shortlist on one scroll.

### Anatomy (top to bottom)

1. **User bubble**, only if typed, said or a word chip ("show me 3 more"). The text button under a list does not echo.
2. **Divider**, the turn's header. Full-width hairline (`line`, 1px) with a caption centred on it, `caption` 13/560 `ink-3`, `bg` behind the text, 8 px side padding: **"3 more biryanis"**. Margin 20 top, 12 bottom. `role="separator"` with `aria-label="3 more biryanis"`. The noun is the thread's dish word from the anchor, plural, lower case ("3 more veg thalis", "3 more picks" if the thread has no dish word).
3. **Rows** (round 12 §4.4 row anatomy, 76 high). **No hero**: the thread has one hero, the first. Rows stagger in (`stagger`, `opt-in` spring). Each has "✕ Not this".
4. **Chips** (§7), under the last row. On this turn there is no serif line; the divider is the header and that is enough. *(Exception to §1 rule 2, on purpose: "Here are 3 more" adds nothing.)*
5. **List end** (moves; it is shown once per thread, under the latest batch only): text button **"Show 3 more"** (44, `ink-2`, centred; was "Show more"), "Was this right? 👍 👎", caption "Ratings are sample data." The previous batch's copies are removed when a new batch arrives.

**Scroll:** after the batch renders, scroll so the divider sits 16 px under the top bar. If the customer has scrolled up in the last 2 s, don't move; show the "↓ 3 more" jump pill (existing new-content pill) instead. Reduced motion: jump, no smooth scroll, no stagger.

**Count:** the batch is what was asked ("3 more", "5 more"); the text button always asks for 3. Max 7 in one batch.

### Fewer than asked, or none: the honesty line and the widening offer

| Case | Divider | Rows | Then |
|---|---|---|---|
| Some, not all (2 of 3) | "2 more biryanis · that's all" | 2 rows | honesty line + widening chips |
| None left | no divider | none | honesty line + widening chips |

**Honesty line:** a normal reply line (mini orb + serif `voice` 17, `ink`), bold first: **"That's every biryani near you: 8.**" Then, in `ink-2`, why it stops, in one clause if there is one: "Two more are over ₹400." Never "Nothing fits" right after showing results (the 0004 contradiction).

**Widening offer:** the reply's chips (§7), at most 3, each a real widening Sam can run, nearest first:
- the same dish, wider: **"Biryani up to ₹500"** · **"Biryani 6 km away"**
- the closest dish: **"Pulao nearby"**
- the honest switch: **"Something different"**

No card, no illustration, no empty state art: this is a sentence, not an error. The list-end block (§2.5) does not repeat under it; the primary stays on the focused card (the list above is still valid).

## 3. The thread anchor

A quiet line that says what we are still looking for: **"Biryani · veg · under ₹400"**.

### Where it lives: the top bar

It **replaces the brand caption** in the top bar (left of "You") whenever a thread is open. It never scrolls away, costs no vertical space, and sits where a conversation's title sits in a chat app. When there is no thread (setup, first plate, ready reorder, after "Start fresh"), the brand caption returns.

### Does it replace "I took:"? Yes.

The in-stream "I took: … Edit" well (`.took`, `TookRow`) is **removed from the stream**. The anchor is the same information, kept current, and its Edit is the anchor tap. Keep the logic behind it: defaults are still saved only when a card from this thread is taken (round 9).

### Anatomy

- Pill, height 32 (hit 44), `bg-3`, radius `r-pill`, padding 0 4 0 12, max width `100% − 44 (You) − 12 gap`, ≈ 283 at 375.
- **Text button** (fills the pill): `caption` 13/560 `ink-2`, facets joined with " · ", then a 12 px chevron ⌄ in `ink-3`. Opens the edit sheet.
- **Clear button**: 24 round ✕ glyph inside the pill's right end, `ink-3`, 44 hit (extends outside the pill). Clears.
- Facet order (Sam fills, drop from the end to fit, **never ellipsis**): dish or craving (capitalised) · diet only if said in this chat or stricter than the profile · budget ("under ₹400") · spice ("mild") · people ("for 2"). Allergies never appear here: they are permanent, not part of a search.
- `aria-label` on the text button: "Looking for: biryani, veg, under ₹400. Edit". On ✕: "Start fresh".

### Behaviour

- **Appears** when the first request of a thread is understood: fades and rises 4 px into the top bar (`dur-gentle`) as the brand caption fades out.
- **Changes** when a turn narrows or widens the thread ("something lighter", "up to ₹500", a widening chip): the changed facet text gets a 1.2 s `accent-tint` background, then fades. This is the customer's proof that we heard them; the reply line also says it ("Lighter biryanis under ₹400.").
- **Edit:** the anchor opens the existing `TookSheet`, renamed **"What we're looking for"**: a new first field **Dish** (text input prefilled "biryani", clearable, placeholder "Anything"), then Diet, Budget, Spice, People as today. Footer: **Done** (solid) · **Start fresh** (text, `ink-2`) · Cancel moves to the sheet's close ✕. Done re-runs as a new results turn (no user bubble; the divider-style header reads "Updated: veg biryani under ₹500").
- **Clear (✕ or Start fresh):** the anchor fades out, the brand caption returns, the agent adds one reply: "**Fresh start.** What are you hungry for?" with chips (§7, home starters). Undo toast "Started fresh · Undo" for 5 s (existing `UndoToast`); Undo restores the anchor, no new turn. The old turns stay above, dimmed to 64% opacity, so it is clear they are past.
- A brand-new request that is not a refinement ("actually, dosa") replaces the anchor with a crossfade; no prompt. Sam decides refine vs new.

## 4. Recommend one, and compare: the mention

The agent points at **one** card. No new screen, no new card type.

### Decision: point in the reply, ring the original

When the customer asks "which one is best for me?", their bubble is at the bottom of the thread. Scrolling them up to a card above would pull the conversation away from what they just said and from the composer. So the reply **brings the card down** and the original is marked:

1. **Reply line**, serif, bold first: "**The Paneer Tikka Biryani.** The mildest of the six, and ₹32 under your budget." The bold part is the dish name; the reason is one clause, ≤ 60 chars, a fact from the card or the sheet (never "% match").
2. **Mention**: the same **row** component (round 12 row anatomy: diet mark · name / food line / fact line · no Not this), inside a white card, radius 16, `shadow-card`, with a **2 px `accent` ring**. Tap opens the trust sheet. Right column, instead of Not this: a 12 px chevron › in `ink-3`.
3. **Chips** (§7).
4. The **original card** in the list above gets the same 2 px `accent` ring (it pulses once, `dur-gentle`, if it is on screen) and keeps it while it is the focus.
5. **Pinned primary switches** to this card: "Order this · ₹368" (§1 rule 6).

**Scroll:** bring the reply line to 16 px under the top bar if the reply plus mention fits above the pinned stack; otherwise align the mention's bottom 12 px above the pinned stack. The ring on the original card is announced in the live region only if the card is visible: "Paneer Tikka Biryani, highlighted in the list."

**Focus moves on** when the agent points at another card, the customer takes a card, or the thread is cleared: the old rings fade (`dur-fade`). Only one ringed card at a time.

### Compare ("which is less spicy?", "first or second?")

- Same reply line, answer bold first: "**The Veg Dum Biryani**, mild. The other two are medium."
- **One mention** (the answer). If the customer named exactly two cards, **two mentions**, stacked 8 apart, the answer first with the ring, the other without. Never more than 2.
- The **compared fact is emphasised in the food line** of each mention: the heat word (or the serves count, or the ₹) set in `ink` 600 instead of `ink-2`. Nothing else changes, so the eye finds the difference at once.
- Ties: "**Both are mild.**" + both mentions, no ring, primary unchanged.

### Questions about a card on screen ("is the first one good for two?")

Answer in the reply line, bold first ("**Serves 1.** For two, take 2 for ₹736, or the handi that serves 2."), with one mention of the card it is about. If the answer offers a quantity, the chip does it ("Make it 2"), and the primary updates to the new total.

## 5. The guiding question (when the customer is unsure)

- **Reply line**, serif `voice` 17, one question only: "**Rich or light?**" (Sam writes it; one choice axis per question, never "rich or light, rice or bread?").
- **Answer chips** directly under it: **max 4, wrapping**, 8 gap, `pick` chip (36 high, 44 hit, `label` 15/560). Three answers plus at most one escape ("Not sure, surprise me"). Each chip label ≤ 18 chars so 2 fit per line at 375.
- **Never sideways.** Every chip row in the app wraps: `.quick` is deleted (§1), and `.res-tweaks` / `.chiprow--scroll` become `flex-wrap: wrap; overflow: visible`, no edge mask, no negative margins. A chip never clips.
- **On tap:** the chosen chip fills `ink` with `bg` text and a ✓; the other chips fade to 40% and disable; no bubble (the chosen chip *is* the record). The next reply follows. This row does not collapse (§1 rule 4).
- **Pinned:** primary hidden (nothing is in focus); "Something else" full width. The composer stays live: typing an answer works the same as tapping.
- At most **2 guiding questions in a row**; after that the agent shows picks (Sam's rule; the design must not allow a third question layout).

## 6. The confidence close

When the customer has settled on one dish (they say "ok, this one", tap the mention, change the quantity, or Sam's close rule fires), the agent sums it up once.

### Anatomy: the close well

1. **Reply line**, serif: "**Here's your order.**" (Sam may add one clause of reassurance tied to a fact: "Mild, as you wanted.") No praise ("Great choice!").
2. **Close well**: `bg-3`, radius 16, padding 14 16, inside the reply:
   - Line 1, `headline` 17/600: diet mark · **Paneer Tikka Biryani × 1**
   - Line 2, `caption` 13/500 `ink-3`: Saffron Handi Biryani · to Indiranagar
   - Allergy line if it touches the profile (round 12 rule)
   - Line 3: **₹368** 17/640 tabular `ink` + " all-in · here by 8:24 pm" caption `ink-3`
   - Line 4, `caption` `ok-ink` with tick, only if the customer has a diet or allergies: "Veg · no peanuts: checked"
3. **Chips** (§7): "Make it 2" · "What's in it?" · "Show others".
4. **Pinned:** [Something else] [**Order · ₹368**]. The primary opens the bill; **Pay stays the only confirm.**

### Consistency with the bill (hard rules, test them)

| Close shows | Must equal on the bill |
|---|---|
| Items, names and × qty | the bill's item lines |
| ₹ all-in | the bill's hero total (`bill.grandTotalPaise`), from the **same quote** |
| "here by" time | the bill's time caption, same ETA source, formatted as a clock time |
| Kitchen, area | the bill's caption line |

If the quote changes between close and bill (price moved, item sold out), the bill shows the new number with a `near-ink` line "Price changed since I said ₹368" and the close well in the thread is updated in place with a strikethrough ₹ (one of the allowed earlier-turn changes). Never let the two disagree silently.

Shown **once per dish per thread**. A quantity change updates the same well in place (₹ crossfade), not a second close.

## 7. Chips always: the conversation's next steps

Every agent reply ends with **2–3 chips** (guiding question: up to 4). They sit under the serif line for text replies, and under the content for "more" batches and closes. Same `pick` chip, wrap, 8 gap, 16 above.

### Rules

- Written **in the customer's words**, ≤ 18 chars, verb or question first: "Show 3 more", "Which is mildest?", "Make it 2".
- Never the primary's job ("Order this" is never a chip) and never "Something else" (it is pinned).
- At least one chip moves **forward** (towards a decision) and, where it makes sense, one moves **sideways** (widen or change).
- Relevant to the thread: chips use the anchor's dish word.
- Tap: echoes as a user bubble (§1 rule 5) and runs.

### Chip sets per reply (Sam owns the final copy; this is the shape)

| Reply | Chips |
|---|---|
| Results (first batch) | Which is best for me? · Milder / Cheaper (the one tweak that fits the list) · Show 3 more |
| More batch | Which is best for me? · Show 3 more (if any left) · Something lighter |
| Honesty line | the widening offer (§2) |
| Mention (recommend) | Why this one? · Make it 2 / What's in it? · Show others |
| Compare | Tell me more · Compare price · Show others |
| Dish answer | Something spicier / milder · Other kitchens · What's in it? |
| Guiding question | 3 answers + optional escape (§5) |
| Close | Make it 2 · What's in it? · Show others |
| Fresh start / fallback | home starters: The usual · Biryani · Something light |
| Error | **Try again** · Start fresh |

The round 12 fixed tweak row (Cheaper · Milder · Lighter · Other cuisine) on results is **replaced** by the results chip set: one relevant tweak, not four.

### Error row

"**I lost the thread there.** Try again, or tell me what you'd like." + chips Try again · Start fresh. Serif, `ink`, no red: it is our fault, not a danger.

## 8. Pinned stack, final

Top to bottom, unchanged heights from round 12: cart bar (if any) · **[Something else 52, auto][Primary 52, flex]** or **[Something else, full width]** when nothing is in focus · composer. No chip row. The stack's measured height (`--pinned-h`) drops by ~48 px; the stage padding follows automatically.

## 9. Motion and accessibility

| Moment | Motion | Reduced motion |
|---|---|---|
| New batch | rows stagger in (`stagger`, `opt-in` spring), scroll to divider | instant, jump |
| Anchor appears / changes | fade + rise 4 px; facet tint 1.2 s | fade only; tint stays 1.2 s |
| Mention ring | original card pulses once (scale 1 → 1.01 → 1, `dur-gentle`) | ring only |
| Old chips collapse | height + opacity, `dur-snappy` | removed |
| Primary change | 160 ms crossfade of label and ₹ | instant |

Live region (`aria-live="polite"`, existing `liveSaid`): "3 more biryanis added." · "That's every biryani near you: 8." · "Recommended: Paneer Tikka Biryani, ₹368." · "Your order: Paneer Tikka Biryani, ₹368 all-in, here by 8:24 pm." Focus stays in the composer after every reply; chips are reachable by Tab in reading order. Dynamic Type 130%: chips wrap to more lines, the anchor drops facets from the end, never truncates.

## 10. What the UI needs from the agent (for Sam and Guillermo to settle)

Shape only; Sam owns the contract.

- `thread`: `{ id, facets: [{ key: "dish"|"diet"|"budget"|"spice"|"people", label }] , dishWord }` on every reply in a thread; `null` after Start fresh.
- `reply.kind`: `results` · `more` · `exhausted` · `point` · `compare` · `answer` · `ask` · `close` · `fresh` · `error`.
- `more`: `{ requested, added, totalNearby, reason? }` (drives the divider and the honesty line).
- `point`: `{ cardIds: [id] or [id, id], emphasis?: "heat"|"serves"|"price" }`; ids refer to cards already shown in this thread.
- `focusCardId` on every reply (or `null`): drives the pinned primary and the ring.
- `ask`: `{ question, answers: string[≤3], escape?: string }`.
- `close`: the **quote id** the bill will use, so both read one number.
- `chips`: `string[2..4]`, each the words to send.

## 11. Build order for Guillermo

1. Delete the pinned `.quick` row; make every chip row wrap (§5). Reply chip row under each reply, latest only (§1, §7).
2. Primary follows `focusCardId`; hide when null (§1 rule 6).
3. "More" batch: divider, rows, list-end move, honesty line (§2).
4. Thread anchor in the top bar + "What we're looking for" sheet (Dish field, Start fresh) + Undo; remove `TookRow` from the stream (§3).
5. Mention row + ring + compare emphasis (§4).
6. Guiding question chips with the chosen state (§5).
7. Close well + bill consistency checks (§6).

**Tests:** e2e replay of the 0004 table: "show me biryani" → "show me 3 more" renders a divider and 3 rows under the list (or the honesty line), never the generic fallback; the primary after "which is best for me?" names the mentioned card; no element with `overflow-x: auto` contains chips; the close ₹ equals the bill hero ₹ for the same order; every agent turn has 2–4 chips.

## 12. Checks before it ships (Jony's review)

- At 375×812: the whole thread reads top to bottom with no jump on any reply; the anchor never ellipsises; no chip is clipped.
- One clay fill per screen, one ringed card at a time, one hero per thread.
- Every reply ends with chips; no reply contradicts the list above it.
- The close and the bill show the same items, ₹ and time.

## 13. Open

- **Sam:** refine vs new-thread rule (drives the anchor crossfade); the guiding question bank; chip copy per reply; the close trigger.
- **Steve:** this narrows round 12's "no echo" rule to controls only; word chips now echo (§1 rule 5). Confirm.
- **Steve/Werner:** the close needs the bill's quote id before the bill opens (§6, §10). If quoting early is costly, the close shows "about ₹368" and the bill is the truth; I'd rather we quote.
