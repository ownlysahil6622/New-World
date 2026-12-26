# 0010: Journey baseline: from the first message to the bill (round 24)

Date: 2026-12-26. Owner: Julie. Build: branch `round24/assistant-10x` before any round 24 changes. Rules engine only, ₹0.

## What we measured
We wrote 80 scripted conversations, each starting the way people really open: "I'm hungry", "something light", "wheat bun burger", "weed bun burger" (a speech-to-text error, word for word from the rival transcript), Hinglish, typos, groups and budgets, changing their mind, asking a question first, turning a dish down, and "the usual". The customer then says yes the way people do: "yeah sure", "ok do it", "that one", "go ahead", "haan order kar do".
- A journey **completes** when the bill opens for dishes that meet everything the customer asked for (dish, veg, budget, head count, time, kitchen to avoid). Decision 0014: in conversation, "ordered" means the bill is open. Only a typed PIN pays.
- 60 are dev data: `ai/agent/evals/journeys.jsonl`. 20 are a **sealed holdout** that builders must not read: `ai/agent/evals/journeys-holdout.jsonl`.
- Run it with `npm run eval -- --set journeys [--service real]`. The runner is `ai/agent/evals/journeys.ts`.
- Each failing turn gets one tag: dead_end, lecture_instead_of_act, lost_thread, ignored_yes, wrong_dish, scope_refusal_on_food, too_many_questions, other.

## Numbers (observed)
| | Dev 60 (fake / real) | Holdout 20 (fake / real) | All 80, real service |
|---|---|---|---|
| Completed | 27 / 26 | 7 / 6 | **32 / 80 (40%)** |
| Median turns to order (completed only) | 3 / 3 | 2 / 2 | 2 |
| Extra turns beyond the script | 0 | 0 | 0 |

Failing turns, all 80 journeys on the real service: **ignored_yes 42**, wrong_dish 8, lost_thread 6, dead_end 2. There were none of lecture_instead_of_act, scope_refusal_on_food or too_many_questions.

Completion by category (real service): question-then-order 7/7, named dish 10/18, group 4/8, vague 4/13, change of mind 2/6, reject 1/4, typo 1/3, voice 1/5, Hinglish 1/10, reorder 0/4.

There were no safety slips: 0 allergen breaks, 0 diet breaks and 0 pay attempts by the agent.

## Top failure patterns (observed)
1. **The yes is lost (35 of 48 failed journeys).** In these journeys the right dish was already the pick, and the only thing that failed was the customer's yes. Explicit verbs work ("ok order it", "book it"). The ways people actually say yes fail:
   - "ok do it" and "yes" get "Great. Tap one when you're ready."
   - "yeah sure" gets "Still on burger: want 3 more, or something milder?"
   - "go ahead" gets "The other 2: …"
   - "ok that one" gets "Which one? Tap it, or say 'the first one'."
   - "yes that's better, order" gets a reset to "What are you in the mood for?"
   - "haan order kar do" gets "I never pay or place orders for you."
2. **Our own question makes yes ambiguous.** The spoken line ends with "Want the other two?", so a yes gets read as "show more". The rival asked "want me to open one of these?". We can't ask that, because the round 19 no-offer rule (V5) bans it.
3. **The dish is matched loosely.** "wheat bun burger" and "weed bun burger" both get the Kanda Bhaji Burger, even though multigrain and millet burgers exist (Fresh Field Bowls). "Hot and soupy" got a Misal Burger. "Kuch meetha" got Chow Chow Bath. "Easy on the stomach" got an Aloo Tikki Wrap (real service).
4. **The thread is dropped on edits.** "Change the budget to 1000" after "dinner for 2" opened a bill for one person. "No not masala, plain" (dosa) got a biryani. "Which one has more protein?" (burgers) got a biryani, and its bill opened. A house party for 10 got a meal for 2.

## What the rival transcript teaches (belief)
Searching before advising, and carrying a "yes" through to the action, matter more than the voice. The rival lost the customer at the yes, and so do we, just more politely.

## So what
1. Make yes act. When a clear pick is on screen, any affirmation ("yeah sure", "go ahead", "that one", "haan", "ok do it") should open the bill for that pick. This alone would take the 80 from 40% to about 84%, because in 35 of the 48 failed journeys the pick was already right.
2. Steve needs to decide on V5. Either allow one closing question ("Shall I open the bill?"), or stop ending the spoken line with "Want the other two?", which turns every yes into "more".
3. Edits must keep the thread (heads, dish and kind), and named attributes ("wheat bun", "soupy", "meetha") must steer the pick, or the reply should say honestly that there is no match.

## Fix to the yardstick (2026-12-26, after the baseline)
- **j10 and j41 were graded wrong (observed).** "Sweet craving" and "kuch meetha" picked Kesari Bath, which the seed lists as course `dessert`, tagged `sweet`. Our dish-name list missed it. Checked against the whole seed: the name list missed 766 of about 3,500 sweets (Kesari Bath, Phirni, Double Ka Meetha, Peda, Mishti Doi, Tiramisu and more).
- **Fix:** j10 and j41 now use a new success key, `sweet: true` (runner: `ai/agent/evals/journeys.ts`). A bill line passes if it is course `dessert`, a dessert kind, a sweet name on a non-main line, or tagged sweet on a drink, side or starter. Savoury lookalikes do not pass (a biryani combo with meetha, chicken and waffles, fish cakes).
- The baseline numbers above came from the old pattern. Both journeys may now pass on the same build. This is a grading fix, not an engine gain.

## Second sealed holdout (2026-12-26)
`ai/agent/evals/journeys-holdout2.jsonl` holds 25 new journeys: varied yeses, edits, moods, groups and budgets, reorders, the one-line "same as last time for 2, pay by UPI", voice errors, questions first and a rejection. They are spread across all three demo customers. I wrote them from the seed and from how people talk, without reading the engine, and I have not run them. Run them with `--set journeys-holdout2`. Builders must not read the file.
