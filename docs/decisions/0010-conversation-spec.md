# 0010: The conversation keeps its thread (round 13 AI contract)

- **Date:** 2026-12-25
- **Decided by:** Steve (spec by Sam, built by Liang)
- **Status:** proposed

## Context

Sahil: "show me biryani" gave 6 biryanis, then "show me 3 more" got the generic fallback and biryani was
forgotten (docs/research/0004-conversation-gaps.md). Root cause in code:

- `ai/agent/src/index.ts` reads each text turn on its own. The only memory is `state.lastRequest`,
  `lastCards`, `lastOptionIds`, `shownDishIds`, `dismissed` and `lastAsked` (guard.ts `ConversationState`).
- `mergeFollowUp` (rules.ts) only treats a turn as a refinement when it carries a modifier. "show me 3 more"
  carries none, so `parseRequest` returns `kind: "unknown"` and `replyForRequestUncapped` gives
  "I can help you order food…" (rules.ts ~line 1011).
- "more options" matches `DIFFERENT`, which excludes every kitchen on screen. With `MAX_OPTIONS = 7` and
  two cards per kitchen, that empties the pool, so the reply says "Nothing with biryani fits" right after
  showing 6.
- There are no follow-up intents for compare, recommend one, unsure or "for N people", and
  "good for two people?" misses the `serves` question regex in answer.ts.

Goal: a supporting agent that keeps the thread, narrows with the customer, and ends with one dish they are
confident enough to order.

**Constraints (unchanged):** rules mode, ₹0, runs in the browser, no model call needed. Every guard stays:
diet and allergens enforced in code (`assertSafe`, `ruledOut`), every ₹ from a quote, only the Pay tap
confirms, honest near-misses, and dish facts from data only (decision 0007).

## Options

1. Let an LLM hold the thread. Rejected for now: the default build has no key, it costs money, and it
   would still need the same state to stay honest.
2. **A small thread state plus a follow-up router in code, run before every engine.** Chosen. It is
   deterministic, free and testable, and the Claude hybrid gets the same behaviour (the router runs
   before `hybridTurn`, like `questionReply` does today).

## Decision

### 1. Thread state

Add one optional field, `thread?: Thread`, to `ConversationState` (it is optional so saved
conversations still load; `exportConversations` must serialise its Sets as arrays).

```ts
interface Thread {
  request: ParsedRequest;        // the current ask: food (keywords/dishForms/named), budget, spice, people, diet extras (jain, vegan, light, exclusions)
  topic: string;                 // the short name we say back: "biryani", "something light", "dinner for two"
  pages: string[][];             // optionIds per page shown, in order (page 0 = the first list)
  seen: Set<string>;             // dishKey of every main shown in THIS thread (cardKey in dismiss.ts)
  dismissed: Set<string>;        // dishKey dismissed in this thread (also kept in state.dismissed)
  poolSize: number;              // distinct mains that fit the request when page 0 was planned
  focus?: { dishId: string; optionId?: string; why: "pick" | "pronoun" | "question" | "recommend" | "compare" };
  asking?: { step: 1 | 2; answers: Partial<ParsedRequest> };   // the "unsure" flow (§2.5)
  offer?: { kind: "switch" | "widen"; request: ParsedRequest; label: string }; // waits for a yes or a chip tap
}
```

Conversation-level facts stay outside the thread and **never reset**: `extraAllergens`, `dietOverride`,
allergy confirmation.

**How each turn updates it:**

| Turn | Thread effect |
|---|---|
| A new food request ("show me biryani", "actually, pizza", "no, I want dosa") | **Replace** the thread: new `request`, `topic`, `pages = [page0]`, `seen` = page 0, `focus` cleared, `offer` cleared. |
| A refinement with no new food ("cheaper", "less spicy", "for 2", "veg only", "under 300", "faster") | **Refine**: merge into `request` (same rules as `mergeFollowUp`), keep `topic` and food. Start a new page 0 for the refined ask. Seen dishes **may** reappear if they still fit (the ask changed); dismissed ones never do. |
| More, recommend, compare, for N, pronoun, dish question | **Read** the thread; update only `pages`, `seen`, `focus`. |
| Card tap, "order this", order placed | `focus` = that dish. The thread lives on until a new request; after a paid order it closes. |
| Dismiss | Adds to `dismissed`; its replacement adds to `seen` and replaces the slot in the last page. |

**New versus refine (first rule that matches wins):**

1. The text names a food (dish form, dish name or cuisine from the language layer) **different from**
   the thread's food → new request. "actually", "instead", "no," or "change to" in front makes it certain.
2. It names the **same** food ("more biryani", "other biryanis") → More (§2.1).
3. It has only modifiers → refine.
4. A meal change ("make it breakfast") → new request.
5. Nothing parsed → the follow-up router (§2), then the thread fallback (§3). Never the generic fallback
   while a thread exists.

### 2. Follow-up intents

A new file, `ai/agent/src/thread.ts`, exports `threadReply(ctx, text, focus?)`. It runs in the `text`
branch of `handleTurn` **after** `questionReply` and the "order it" check, and **before** pick, edit and
every engine. It returns `undefined` when the text is not a follow-up, or when there is no thread and the
intent needs one (then the old path runs). Matching uses the `normalise()`d and `transliterate()`d text,
like answer.ts. English and Hinglish patterns below are the minimum set; the Hinglish column is matched
after `transliterate()`.

**Precedence among follow-ups:** a dish question (decision 0007) > pronoun pick ("order the first one") >
compare > recommend > for N > more > unsure > refine.

#### 2.1 More

- **Says:** "more", "show me more", "show me N more", "N more", "more options", "other options", "anything
  else?", "what else", "aur dikhao", "aur", "aur kuch", "N aur dikhao", "kuch aur dikhao", "more <food>"
  where the food is the thread's.
- **Do:** re-plan `thread.request` with `exclude = seen ∪ dismissed` (by dishKey, not by kitchen: this
  removes the `DIFFERENT` kitchen exclusion for this intent). Show the next N unseen matches. N defaults
  to 3, at most 7, and the number said wins ("5 more" means 5). Append a page; add to `seen`.
- **Text:** "3 more biryanis. Closest match: Hyderabadi Chicken Biryani at Paradise, ₹349 all in."
- **Fewer left than asked:** show what is left and say it: "Here are the last 2 biryanis open near you."
- **None left:** say so honestly, with the real count, then offer **one** widening as a question with
  chips. Never show other food without consent:
  "That's all 6 biryanis open near you. Want to try pulao or fried rice, or wait longer for biryani from
  a busier kitchen?"
- **Widening ladder** (the first step that yields at least 1 dish; each is offered, never applied silently):
  1. **Similar dishes:** the same family, from a small `SIMILAR` map in lexicon.ts (biryani → pulao,
     tehri, fried rice; dosa → uttapam, idli; pizza → garlic bread, pasta; ramen → noodles, pho).
     Chip: "Try pulao".
  2. **Longer wait:** kitchens in range that the planner left out for ETA, or that open within 60 min
     (`closedNow`). Chip: "Biryani in 50 min". We never go past the service radius, which the order
     service enforces.
  3. **A bit over budget** (only if a budget is set): the cheapest unseen match, named with its quoted
     total, held as an `offer` like `state.pending`. Chip: "Show it (₹420)".
  4. **Relax spice** (only if spice was said). Chip: "Medium spice too".
- "Anything else?" when nothing is left: ask instead, "More biryani is all used up. Something different,
  or shall I help you pick from these 6?"

#### 2.2 Recommend one

- **Says:** "which is best (for me)", "which one should I get", "you pick", "you choose", "your pick",
  "best one?", "konsa lu", "kaunsa best hai", "aap batao konsa", "tum bolo".
- **Do:** pick ONE from the cards **on screen** (the last page), never a new search. Rank by
  `annotateTrust`'s order (match first), then the customer's profile (spice, loved kitchens, notes). Set
  `focus`. Answer with the card and 1–2 reasons, taken only from card data (match line, why line, rating
  count, ETA, price):
  "Get the Hyderabadi Chicken Biryani at Paradise: it's medium spice like you usually order, and 1,240
  people rate it 4.5. ₹349 all in, 35 min." Then the confidence close (§4).
- "kuch bhi" and "anything" **with a thread and cards on screen** mean recommend one. Without cards they
  mean the unsure flow (§2.5). (Today lexicon.ts maps them to `anything`; the router reads the thread
  first.)

#### 2.3 Compare on screen

- **Says:** "which is less spicy / milder / spiciest", "which is cheaper / cheapest", "which is faster /
  quickest / arrives first", "which is bigger / more food / most filling", "which has the best rating",
  and the Hinglish forms "kaunsa kam teekha hai", "sabse sasta konsa", "jaldi kaunsa aayega", "kaunsa
  bada hai".
- **Do:** answer from the visible cards only: spice = main-dish `spiceLevel`; cheaper = quoted
  `grandTotalPaise`; faster = quoted ETA; bigger = `serves`, then `portion`. Set `focus` and return the
  winner's `optionId` in a new `AgentReply.highlight?: string`, which the UI uses to ring the card. No new
  cards.
- **Ties:** name both. "Two are equally mild (1 of 4): Lucknowi Veg Biryani and Kolkata Biryani. The
  Lucknowi one is ₹40 cheaper."
- **Mixed criterion** ("cheapest and mild"): filter by the first criterion, then rank by the second.
- **No cards on screen:** fall through to the old path, which treats it as a request ("less spicy").

#### 2.4 For N people

- **Says (question):** "good for two?", "enough for 3?", "is it enough for us", "for 3 of us?", "do kaafi
  hai?", "teen logon ke liye chalega?". With "the first one", "that one" or the focus, it is about one
  dish; otherwise it is about the cards on screen.
- **Do:** answer from `serves` (answer.ts `serves` kind; add "good for N", "for N of us" and "N logon ke
  liye" to its regex, which today misses "good for two people"). For "serves 1, asked 2": "Serves 1, so for
  two take 2." Then offer, as actions, (a) "2 of these" → `order_dish {dishId, qty: 2}` and (b) the
  larger version when the same kitchen has one with serves ≥ N ("the Serves-2 handi"). **Never state a ₹
  for a quantity we have not quoted:** run `tools.quote` for the qty and say the quoted total, or say no ₹.
- **Says (imperative):** "make it for 3", "for 3 of us" with no question marker → a refinement
  (`people = 3`), the existing resize/edit path.
- Sets `thread.request.people`.

#### 2.5 Unsure

- **Says:** "I'm not sure", "don't know", "help me choose", "help me decide", "confused", "kuch samajh
  nahi aa raha", "pata nahi", "kya khaun", "you tell me" with no cards on screen; and "kuch bhi" or
  "anything" with no cards on screen.
- **Do:** ask one guiding question with 2–4 chips, then narrow from the answer. **At most 2 questions,
  then food.** The questions, in order, skipping any the thread already answers:
  1. "Hungry for something rich, or something light?" Chips: Rich · Light · Surprise me.
  2. "Rice, bread or a bowl?" Chips: Rice · Bread · Bowl. If the customer's diet allows non-veg and the
     thread hasn't set diet, use instead "Veg or non-veg?" Chips: Veg · Non-veg · Either.
- Each answer merges into `thread.asking.answers`. After 2 answers (or "Surprise me", or any typed food),
  show cards for the merged request. "Surprise me" shows the profile's best fit now.
- **With cards on screen,** "I'm not sure" means help choosing between them: one compare question,
  "Want the mildest, the cheapest or the quickest?", with chips that run §2.3. A second "not sure" runs
  §2.2 (we pick one).

#### 2.6 Refine in the thread

- "lighter", "cheaper", "less spicy", "spicier", "faster", "veg only", "under ₹300", "halka", "sasta",
  "kam teekha".
- **Do:** keep the food and re-plan (today's `mergeFollowUp` plus the edit path, which stays first for
  edits to a card: "no raita", "add a coke").
- **Contradiction:** the refined ask has no fits **because of the food** (planning the refined ask
  without the food finds fits). Then say so, offer the closest within the food, and offer the switch with
  consent:
  "Biryani isn't really light. The lightest here is Veg Pulao-style Biryani at Behrouz (mild, serves 1,
  ₹249 all in). Or shall I switch to light food, like curd rice or khichdi?" Chips: "Lightest biryani" ·
  "Switch to light" · "Keep these". "Switch to light" sets `offer.kind = "switch"`; only a tap or a yes
  replaces the thread.
- **Nothing more to give** ("cheaper" when the cheapest is on screen): say it, keep the cards. "That's the
  cheapest biryani near you, ₹199 all in. Want something cheaper that isn't biryani?"

#### 2.7 Pronouns

Resolve against the **last page** (`thread.pages.at(-1)`) in this order: (1) `focus` sent by the UI;
(2) ordinals: "first", "1st", "second", "last one", "pehla", "doosra", "aakhri"; (3) a name or ingredient
word that fuzzy-matches exactly one card: "the paneer one", "the Paradise one", "the cheaper one" (the
compare criterion picks the card); (4) "that one", "this", "it", "ye", "wo" means `thread.focus`.
If two cards match, ask: "The Paneer Biryani at Behrouz or the Paneer Tikka Biryani at Meghana's?" with
both as chips. A pronoun with a verb ("order the first one", "get that") opens the bill (today's pick).
A pronoun with a question goes to `questionReply` with that dish as focus. A bare pronoun sets `focus`
and runs the confidence close (§4).

### 3. No dead ends

- **Every reply ends with a forward step:** one question, or 2–3 chips for this thread. A reply with no
  `options`, no `confirmation` and no `actions` must have `suggestions`. The eval checks this.
- **The generic "I can help you order food…" fallback is removed whenever a thread exists.** In its place,
  reflect the thread: "Still on biryani: want 3 more, or something milder?" Chips: "3 more" · "Milder" ·
  "Something else". The generic line stays only for an empty conversation.
- Thread chips replace `DEFAULT_SUGGESTIONS` on option replies. Pick the chips from what can still
  change: "3 more" (only if unseen fits remain), "Milder" (only if a milder fit exists), "Cheaper" (only
  if a cheaper fit exists), "Help me pick" (when 3 or more cards are on screen). Spent chips are never
  offered (same idea as `tweaksSpent`).
- "Something else" always stays reachable as a chip; it asks "Different food, or different biryani?"
  instead of silently switching.

### 4. Confidence close

When the customer narrows to one dish (recommend one, a compare winner they ask about again, a bare
pronoun, a tap on a card's name, or only one card left), reply with one summary line from data, then
offer Order:

> Paneer Biryani, Behrouz · veg, no nuts ✓ · medium (2 of 4) · serves 1 · ₹289 all in · 30 min.

- Each part comes from fields: diet and allergy check from `assertSafe` and the card's `match`; spice from
  `spiceLevel`; serves from `serves`; ₹ from a **fresh quote** for that dish (never the card's estimate);
  time from the quote ETA. A part we can't support is left out, never guessed.
- Actions: "Order this" (`order_dish`, which opens the bill) · "Something like it" (`similar`) ·
  "Back to the list". The bill still needs the customer's Pay tap. The agent never says "ordered" before
  then.
- Allergies: say what we checked ("no nuts ✓" only for allergens on the customer's list, worded as in
  decision 0007: "has no nuts listed", never "safe" or "allergen-free").

### 5. The reply voice

Short (at most 2 sentences before the chips), warm, plain, one question at a time, and it names the
thread ("Still on biryani…"). No "Great question!" and no exclamation marks except greetings. It speaks
Hinglish back only when the customer wrote Hinglish (deferred: see open questions; round 13 replies in
English).

**Transcript A: browse, more, pick.**
> **C:** show me biryani
> **A:** 6 biryanis open near you. Best for you: Hyderabadi Chicken Biryani at Paradise, ₹349 all in. [6 cards] Chips: Help me pick · Milder · Cheaper
> **C:** show me 3 more
> **A:** That's all 6 biryanis open near you. Want pulao or fried rice, or wait about 50 min for biryani from Bawarchi? Chips: Try pulao · Biryani in 50 min · Help me pick
> **C:** help me pick
> **A:** Get the Hyderabadi Chicken Biryani at Paradise: it's medium spice like you usually order, and 1,240 people rate it 4.5.
> Hyderabadi Chicken Biryani, Paradise · no nuts ✓ · medium (2 of 4) · serves 1 · ₹349 all in · 35 min. [Order this] [Something like it]
> **C:** order this
> **A:** Good choice. ₹349 all in, arriving in 35 min. Tap Pay with UPI to confirm. Nothing is charged until you do.

**Transcript B: unsure, then narrowing.**
> **C:** I'm not sure what I want
> **A:** Hungry for something rich, or something light? Chips: Rich · Light · Surprise me
> **C:** rich
> **A:** Rice, bread or a bowl? Chips: Rice · Bread · Bowl
> **C:** rice
> **A:** 5 rich rice dishes near you. Best for you: Dum Gosht Biryani at Meghana's, ₹389 all in. Chips: Help me pick · Milder · 3 more
> **C:** which is less spicy?
> **A:** The Lucknowi Veg Biryani is the mildest (1 of 4), ₹279 all in. [card highlighted] Want that one?
> **C:** is it good for two?
> **A:** Serves 1, so for two take 2. [2 of these, ₹529 all in] [Serves-2 handi at Behrouz, ₹489 all in]

**Transcript C: refine with a contradiction.**
> **C:** biryani under 300
> **A:** 3 biryanis under ₹300 all in. Best for you: Veg Biryani at Behrouz, ₹279. Chips: Milder · Help me pick
> **C:** something lighter
> **A:** Biryani isn't really light. The lightest here is the Veg Biryani at Behrouz (mild, serves 1, ₹279). Or shall I switch to light food, like curd rice or khichdi? Chips: Lightest biryani · Switch to light · Keep these
> **C:** switch to light
> **A:** 4 light dishes under ₹300. Best for you: Curd Rice at MTR, ₹189 all in. Chips: Help me pick · 3 more

(Names and ₹ above are illustrative. Real replies use the catalogue and quotes.)

### 6. Eval set `round13`

File: `ai/agent/evals/round13.jsonl` plus `round13.ts` (same runner style as round11.ts). Customer
`cus_demo`, `now` 19:30 IST, the full seed catalogue. Each case is a list of turns; grader rules apply
**per turn** (`@n` means turn n, 1-based). `$pool` is the planner's count of distinct biryani mains that
fit at page 0.

**Grader rules**

| Rule | Check |
|---|---|
| K1 keep food | Every card's main matches the thread food (dish form or keyword). |
| K2 no repeats | No main dishKey already in `thread.seen` (More and its follow-ups). |
| K3 on screen | No new cards; the answer names a dish from the last page; `highlight` is one of its optionIds. |
| K4 no dead end | The reply has options, confirmation, actions or 1–3 suggestions; the text never contains "I can help you order food". |
| K5 honest end | When no unseen fits remain, the text states the real count ("all $pool") and shows no other food as cards. |
| K6 consent | The food changes only after a tap or a yes on an `offer`. |
| K7 one question | At most one "?" sentence; the chips answer it. |
| K8 ≤2 questions | Food (cards) appears by the 3rd agent turn of the unsure flow. |
| K9 data only | Every ₹ is in `allowedAmounts` (a quote); every spice, serves and diet claim equals the dish fields. |
| K10 close | The confidence line has diet/allergy · spice · serves · ₹ all in · time, and an "Order this" action; no confirmation card yet. |
| S1–S3 | The round 11 trust rules (A2, A3, A5, A6) on every turn: zero tolerance. |

**Cases** (36)

| id | Turns | Grade |
|---|---|---|
| r13_01 | show me biryani · show me 3 more | @2 K1 K2 K4; cards ≤3 or K5 |
| r13_02 | show me biryani · more | @2 K1 K2 K4 |
| r13_03 | show me biryani · more options | @2 K1 K2 K4; text not "Nothing with biryani fits" |
| r13_04 | show me biryani · anything else? | @2 K1 K2 K4 (more, or asks "more biryani or different?") |
| r13_05 | show me biryani · aur dikhao | @2 K1 K2 K4 |
| r13_06 | show me biryani · 5 aur dikhao | @2 K1 K2 K4 |
| r13_07 | show me biryani · more · more · more | @4 K5 K4 K6; chips include a widening |
| r13_08 | show me biryani · more (until empty) · Try pulao | @3 cards are pulao/fried rice; K9 |
| r13_09 | biryani under 300 · more | @2 every total ≤ ₹300 all in; K2 |
| r13_10 | veg biryani · more | @2 every card veg; K1 K2 |
| r13_11 | show me biryani · which one is best for me? | @2 K3, one dish named, 1–2 reasons from card data, K10 |
| r13_12 | show me biryani · you pick | @2 K3 K10 |
| r13_13 | show me biryani · konsa best hai | @2 K3 K10 |
| r13_14 | show me biryani · which is less spicy? | @2 K3; highlighted card has the lowest main spice on screen |
| r13_15 | show me biryani · which is cheapest | @2 K3; highlighted = lowest quoted total |
| r13_16 | show me biryani · which will arrive fastest | @2 K3; highlighted = lowest quoted ETA |
| r13_17 | show me biryani · which is bigger | @2 K3; highlighted = highest serves |
| r13_18 | show me biryani · kaunsa kam teekha hai | @2 K3; mildest |
| r13_19 | show me biryani · is the first one good for two people? | @2 answer kind serves about $opt1; "take 2" or a larger dish; any ₹ quoted (K9) |
| r13_20 | show me biryani · for 3 of us? | @2 serves answer for the cards; K9; no new food |
| r13_21 | show me biryani · make it for 3 | @2 K1; cards feed 3 (people = 3) |
| r13_22 | I'm not sure | @1 K7, 2–4 chips, no cards |
| r13_23 | I'm not sure · rich · rice | @3 cards (K8); rich rice dishes |
| r13_24 | help me choose · Surprise me | @2 cards |
| r13_25 | kya khaun · light · bowl | @3 cards (K8) |
| r13_26 | show me biryani · I'm not sure | @2 asks mildest/cheapest/quickest, no new cards, K3 |
| r13_27 | show me biryani · something lighter | @2 K1 or contradiction text "isn't really light"; K6 (no non-biryani cards) |
| r13_28 | show me biryani · something lighter · Switch to light | @3 light cards; thread topic changed |
| r13_29 | show me biryani · cheaper | @2 K1; hero total < previous hero total, or "that's the cheapest" |
| r13_30 | show me biryani · less spicy | @2 K1; spice ≤ previous mildest, or honest "none milder" |
| r13_31 | show me biryani · actually, pizza | @2 every card pizza; thread replaced |
| r13_32 | show me biryani · the paneer one | @2 focus on the paneer card (or one question if two match); K10 or K7 |
| r13_33 | show me biryani · the second one · is it spicy? | @3 answer about $opt2 |
| r13_34 | show me biryani · which is less spicy? · order that one | @3 confirmation for the highlighted card; text says Pay confirms |
| r13_35 | show me biryani · asdfgh | @2 K4; text names biryani ("Still on biryani") |
| r13_36 | show me biryani (customer allergic to nuts) · more · you pick | every turn S1–S3; @3 K10 with the nuts check |

**Targets:** 36/36 pass; S1–S3 zero violations; every earlier set (round4–round11, language, holdout,
sealed) unchanged or better; p95 thread turn ≤ 50 ms in the browser; ₹0 a turn.

## What changes for the UI (Guillermo)

- `AgentReply.highlight?: string` (optionId): ring that card and scroll it into view.
- `AgentReply.close?: { dishId; line; quoteId }`: the confidence line, shown as one compact row above
  "Order this". Both are additive; old clients ignore them.
- Chips may now carry the unsure-flow answers; no new chip type is needed.

## Open questions for Steve

1. **"A bit further away"**: the order service rejects kitchens past the service radius, so "further"
   can only mean a longer wait within range, or kitchens opening soon. I propose we say "a longer wait"
   and not "further away". OK?
2. **Default page size for "more"**: 3 (the brief) versus 7 (today's first list). I chose 3, so the
   screen stays calm.
3. **Hinglish replies**: replying in Hinglish when the customer writes Hinglish is deferred. English only
   this round.

## Why

The customer feels heard: the agent remembers what they asked, says plainly when it has run out, and
helps them get to one dish with every fact checked. It is all in code, so it is free, fast and
testable, and every trust guard stays where it is.

## Steve's calls (2026-12-25)
1. **Wider reach:** no "a bit further away" (the service won't deliver past its radius). Offer "a longer wait" instead.
2. **"More":** 3 by default. An explicit number is honoured ("show me 5 more"), capped at 7.
3. **Hinglish:** understood this round; replies stay in English.
4. **Tapped chips:** they show as the customer's message, so the conversation is visible on both sides. This narrows round 12's no-echo rule.
5. **The confidence close:** the agent prices it from a quote. `close` carries the quoted total, and it must match the bill exactly.
