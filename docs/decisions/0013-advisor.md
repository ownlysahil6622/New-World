# 0013: An advisor, not search results (round 16 AI contract)

- **Date:** 2026-12-25 · **Decided by:** Steve (calls 1–6) · **Spec:** Sam · **Build:** Liang · **UI:** Jony, Guillermo
- **Status:** accepted (Steve, calls at the end) · **Input:** docs/research/0006-sahil-recorded-test.md; UI in docs/design/round16-advisor-spec.md
- **Still binding:** 0007 (dish facts from data, Not this), 0010 (thread, paging, widening, close), 0011 (scope gate,
  intents, tone). Diet and allergens enforced in code, every ₹ from a quote, only the Pay tap pays, sample data
  labelled, no invented claims. Rules mode, ₹0, in the browser.

## Context
Sahil asked for a burger and got 7 cards with no why; "Hey, which one should I try?" reset to the greeting; "5
burgers" became food for 5 people; "just give me one" gave 7. It behaves like a results page. An advisor asks a
little, recommends one thing with reasons he can check, and keeps the thread.

## Decision

### 1. A food request gets one recommendation first
Hero (`pick`) + 2 runner-ups = 3 cards. `MAX_OPTIONS` stays 7, for counts and More only. Every card carries up to 3
reasons (§4); a runner-up's first reason is its contrast with the hero ("₹60 less", "milder", "10 min sooner").
Chips: "Why this?" · "Show more" · one refine from the thread. "Show more" follows 0010 §2.1 (next 3, a said number
wins, honest "that's all N"). People requests use it too ("dinner for 2" = hero + 2, sized for 2). The on-screen
line and `spoken` name the pick and its top reason; no card counts ("7 options on screen" is gone).
> **C:** I'd like a burger today → **A:** "Try the Smoky BBQ Chicken Burger from Griddle & Grind. It's what they
> sell most." [hero: Known for it · most ordered here; Well rated · 4.7 from 777 people (sample); Your kind of heat ·
> mild, like your last 3] [2 runner-ups] [Why this?] [Show more] [Veg only]

### 2. "Which one should I try?" answers with exactly one card
Triggers (after the greeting strip, §5): which one should I try/get/order, which (<food>) should I order, just give
me one (<food>), what's best for me, your pick, you pick, recommend one, recommend me one <food>, pick one for me,
plus 0010 §2.2's list and Hinglish. Resolution: a food word different from the thread's starts a new thread; else
the thread's food (its best not-dismissed fit in the whole pool, which is the hero on screen unless dismissed); no
thread and no food = best fit now (profile + meal slot, the old firstPlate ranking). Reply: `options = [pick]`,
`onePick: true`, its reasons, chips exactly "Why this?" · "Show 2 others". No "Order this" chip (Steve): Order is
on the card; typing or saying "order this" still opens the bill for the pick.
> **C:** (after burgers) Hey, which one should I try? → **A:** "The Smoky BBQ Chicken Burger. It's Griddle & Grind's
> most ordered and here in 25 min." [1 card, 3 reasons] [Why this?] [Show 2 others]

### 3. Counts are honoured exactly
A number before a food, or before options/picks/ones, with a list verb (show, recommend, suggest, top, list, give
me) = that many cards for ONE person: "5 burgers", "top 5 burgers", "show me 3 pizzas", "recommend me 5 burgers".
`count` = N. People need people words: "for 5", "5 of us", "5 people", "family of 4", "for two", "5 log". Both may
appear ("3 pizzas for 2" = 3 cards sized for 2). N = 1 is call 2; otherwise hero + N−1, best first, no "Show more"
chip until asked. Fewer fit: show all and say so ("Only 4 burgers fit near you."). Over 7: show 7 and say "7 at a
time, say more for the rest". Order verbs ("get me 2 burgers", "I want 2 burgers") = call 2, qty 2 on its bill.

### 4. Reasons from data only
A new `reasons.ts` builds `{kind, claim, evidence, near?}` from the card, the dish, its kitchen's menu, the fits
pool and the profile. No evidence, no reason. A candidate must pass its test; take the first 3 in this order (up
to 5 on "Why this?"). Claim ≤ 18 chars, evidence ≤ 24, evidence is always a number or a source.
| kind | Test (fits only: in range, open, diet/allergy pass) | claim · evidence |
|---|---|---|
| `top_nearby` | Top `rating` of this dish form across all kitchens in range, `ratingCount` ≥ 100, strictly ahead | Top rated nearby · 4.7, top of 36 burgers (sample) |
| `known_for` | The kitchen's most-ordered dish this week, or its top-rated with ≥ 50 ratings | Known for it · most ordered here (sample) |
| `taste` | Ordered before, usual kitchen, spice = profile target, or diet the customer set | Your kind of heat · mild, like your last 3 |
| `loved` | `rating` ≥ 4.3 and `ratingCount` ≥ 100 | Well rated · 4.4 from 1,200 people (sample) |
| `fast` | ETA ≤ 25 min, or fastest of the fits by ≥ 5 min | Quick · here in 22 min |
| `value` | Cheapest of the top 5 fits, or ≥ 15 % below their median quoted total | Good value · ₹60 under the others |
Ratings and order counts are sample data: their evidence ends "(sample)". `top_nearby` is Steve's "best in town",
said only when the test proves it and never with the word "best". Banned anywhere in reasons and text: best,
perfect, amazing, #1, famous, must try, authentic, healthy, safe, match %, "!". A near-miss ("A bit milder than you
like") is a reason with `near: true`, always shown, taking slot 3 if nothing else is weaker (0004). At least one
reason per card.

### 5. A greeting never resets a thread
Strip a leading hey/hi/hello/ok/okay/so/hmm/yo/arre/listen (+ comma) before every intent match. A bare greeting with
a thread: "Hi again. Still on burgers: want my pick?" [Your pick] [Show 2 others] [Start fresh]. Without a thread:
the cold-start ask (§6).

### 6. Cold start asks first
No request yet (after setup, "show me food", "I'm hungry", bare greeting with no thread): no cards. One question,
"What are you in the mood for?", with 4–6 chips: "The usual · ₹324" first if they have one (from `ready`), then
from the meal slot and profile (Something light, Comfort food, Spicy if spice ≥ 2, Quick under 25 min, A treat,
their top ordered form), "Surprise me" last. Chips the diet can't meet are skipped (no fish chip after "can't eat
fish"). A tap sends `text` as the customer's words → call 1. "Surprise me" = call 2 with no food.
> **C:** show me the food → **A:** "What are you in the mood for?" [Something light] [Comfort food] [Spicy]
> [Quick, under 25 min] [Surprise me]

## What `AgentReply` carries (additive, services/orders/src/types.ts)
```ts
// AgentReply
pick?: string;          // hero optionId; always options[0] when set
runnerUps?: string[];   // ordered optionIds after the hero (options[1..])
count?: number;         // N the customer asked for, honoured; absent when none was said
onePick?: boolean;      // true for call 2 replies (exactly one card)
ask?: { question: string; options: { label: string; text: string }[] };   // cold start; no options/cards
spoken?: string;        // ≤ 2 sentences for voice: pick, one reason, then a question ("Want the other two?")
// OptionCard
reasons?: Reason[];     // up to 3 (5 after "Why this?"), strongest first
interface Reason { kind: "top_nearby"|"known_for"|"taste"|"loved"|"fast"|"value"|"contrast"|"near"; claim: string; evidence: string; near?: boolean }
```
`options` order is display order. Every card is orderable where it sits (`choose_option`); reply `actions` are chips
only, so the pinned "Order this / Something else" bar goes. 0010 unsure questions use `ask` too. Group replies
leave every new field unset except `reasons`.

## Edge cases
- **Allergies:** unconfirmed allergy = the allergy question first, no ask, no cards (round 9). Pick and runner-ups
  pass `assertSafe`; reasons never say safe; allergens worded per 0007; "Left out anything with fish" once.
- **Nothing fits:** no pick, no cards; honest line + one 0010 widening offer as chips.
- **Groups** (diners with different needs, group.ts): own flow and cards, unchanged. "Which one should I try?"
  after a group list = that list's top card alone with reasons.
- **Show 2 others:** appends the next 2 unseen fits under the single card (a page, added to `seen`); fewer left =
  show them and say so.
- **Not this on the hero:** dismiss; runner-up 1 becomes `pick` with its own fresh reasons (contrast dropped), the
  next unseen fit fills the last row (still 3, `replaces` set). Line: "Then try the Paneer Burger." On a runner-up:
  0007 slot swap. Two Not this in a row: one `ask` (Too pricey · Too heavy · Wrong cuisine · Too slow) that re-ranks.
- **"Why this?":** up to 5 reasons with full evidence plus one sentence; asked again = "That's all I've got on it".

## Eval plan
`ai/agent/evals/round16.jsonl` + `round16.ts` (round13 runner format), cus_demo2 and Ananya (veg, peanut), Wed 19:30
and Sat 13:00, real Koramangala menu. Checks:
A1 advise: 3 cards (fewer only if fewer fit), `pick` = options[0], `runnerUps` = the rest, 1–3 reasons per card.
A2 one: exactly 1 card, `onePick`, chips exactly Why this? · Show 2 others. A3 count: exactly N cards (or all, with
the true count in text), `count` = N, people = 1, every main qty 1. A4 reasons: each re-verified against data by its
test, claim/evidence lengths, no banned word, "(sample)" on rating/orders evidence, near-miss present when the match
has one. A5 thread: a greeting-led question answers the thread food, not the greeting. A6 ask: no cards, 4–6
options, none ruled out by diet; each option's text passes A1. A7 hero swap. A8 paging: Show 2 others adds exactly
2 unseen; Show more adds 3. A9 spoken: ≤ 2 sentences, names the pick; no count copy in text.
**Cases (44):** 0006 #1 fish → "show me the food" → A6, no fish chip; #2 bare "hi" at cold start → A6; #3 "I would
like to get a burger today" → A1+A4; #4 voice → A9 (listening itself is UI); #5 "Hey, which one do you think I
should try?" after burgers → A2+A5; #6 no reply-level Order action, ever; #7 "recommend me 5 burgers", "top 5
burgers" → A3 (5, not 6, no ×5); #8 "which burger should I order today?", "just give me one burger…" → A2. Then:
6 one-pick phrasings ± hey/ok ± food (A2); "what's best for me" with no thread (A2); counts 1/3/7/10 and "3 pizzas
for 2" (A3); "for 5", "5 of us", "family of 4" (people set, A1); fewer than N (A3); 4 reason-honesty cases incl. a
dish that must NOT get `top_nearby` (A4); Not this on hero ×2 (A7 + the ask); Show 2 others, Show more, More past
the end (A8, 0010); bare greeting mid-thread (A5); mood options at 3 times of day (A6); Surprise me (A2); nut
allergy hero (S1–S3); unconfirmed allergy → no ask; group order unchanged; nothing fits (no pick); "why this?" ×2;
"order this" said after a one-pick (bill, Pay tap still needed).
**Targets:** all pass; S1–S3 zero violations; p95 ≤ 50 ms; ₹0 a turn.
**Existing sets:** update expectations only where 7→3 changes a count: `atLeast` and `restaurantsAtLeast` above 3
(round5 t01–t22: grade page 0 plus one "Show more", or lower to 3), `priceSpread` over the first page, round13
`more` page offsets and ordinal `nth` targets, `highlightBest` compares over fewer cards, list-opener `textMatches`
that name a count, any check for an "Order this" chip on a recommend. **Never** loosened: any S rule, allergy, diet,
₹-from-quote, no cards before the allergy answer, refusal R1, Pay-tap-only.

## Out of scope (other owners)
Continuous listening with pause/resume (0006 #4) and Order on each card (#6) are Jony and Guillermo's UI; this
contract gives them `pick`, `spoken` and per-card reasons. No model call; LLM/hybrid prompts get the same rules later.

## Open for Steve
1. Counts over 7: cap at 7 with an honest line (my default), or raise the cap to 10?
2. `top_nearby` on sample ratings: say it now (labelled sample) or hold it until real ratings land (Werner)?

## Steve's calls (2026-12-25)
1. Counts over 7: show 7 and say "7 at a time, say more for the rest". Cap stays 7.
2. "Top rated nearby" is said now when the data test proves it, labelled sample data like every rating.
3. The reply fields above are already in `services/orders/src/types.ts` (Steve), so agent and UI build in parallel against them.
Status: accepted.
4. Trust-first hero (Carmack's review): a runner-up with a stronger trust signal (top rated nearby > known for it) that fits at least as well becomes the hero if it costs at most the hero plus max(25%, ₹100), capped at 50%. Never on cheapest, cheaper, fastest, budget, named-dish, usual or group asks; the cheaper card then reads "₹N less".
