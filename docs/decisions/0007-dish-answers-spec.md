# 0007: Dish answers and "Not this" (round 11 AI contract)

- **Date:** 2026-12-24
- **Decided by:** Steve (spec by Sam, built by Liang)
- **Status:** proposed

## Context

User test (docs/research/0003-user-feedback-assistant.md): people want to ask "Is dal makhani spicy?"
by voice and get a quick yes or no, and they want to throw away a suggestion they don't like and see a
new one straight away. Round 11 runs in rules mode only: no LLM, ₹0, runs in code, works in every
agent setting (the Q&A and dismiss paths never call a model, even when `AGENT=claude`).

The only facts we have per dish are: `spiceLevel` 0–4, `serves`, `portion?`, `allergens` (closed list
of 10), `diet`, `jain`, `description`, `course`, price, sample `rating`/`ratingCount`, and the
kitchen (prep time, open hours, ETA from a quote). There is no ingredient list. **We answer only
from these fields.**

## Options

1. Send dish questions to the LLM. Rejected: costs money, adds latency, and can invent ingredients.
2. A template per question type, filled from dish fields in code. **Chosen.**
3. A FAQ list per dish. Rejected: 2,200 dishes, no one will write it.

## Decision

### 1. Dish Q&A

#### 1.1 Order of operations in the `text` branch (ai/agent/src/index.ts)

`questionReply()` (new file `ai/agent/src/answer.ts`) runs **first**, before `parseRequest` picks,
`editReply`, and every mode branch. Reason: "is the first one spicy?" must not pick option 1, and
"teekha toh nahi hai?" must not be turned into the request "mild" by `translatePhrases`
(lexicon.ts line 86 rewrites "teekha … nahi … hai" to " mild "). Question detection reads the
`normalise()`d and `transliterate()`d text, **before** `translatePhrases`.

If `questionReply()` returns `undefined`, the turn carries on exactly as today.

#### 1.2 Question or request?

A text is a **question** only if all three hold:

1. **A question marker**, any of:
   - a trailing "?" (speech-to-text often drops it, so it is never required on its own);
   - an English opener: `is|are|does|do|can|will|would|how|what|what's|whats|which|has` as the
     first word, or after "and", "but" or "so";
   - a Hinglish marker: `kya` anywhere, or the endings `hai|hota hai|hogi|hoga|hai na|toh nahi hai|to nahi`
     at the end, or `kitna|kitne|kitni|kaisa|kaisi|kab tak|kitni der`.
2. **A fact word** from one of the question types in 1.4.
3. **A dish reference** that resolves (1.3), or a deictic word (`this|it|that one|ye|yeh|isme|ismein|iska|wo|woh`).

It is a **request** (no answer, old path) when:

- it starts with an imperative or want-word: `get|give|show|find|order|send|i want|i'd like|chahiye|de do|dikhao|mangao|bhejo`;
- the fact word comes **before** the dish name with no opener ("spicy dal makhani", "spicy dal makhani?",
  "veg biryani"). With "?" and no opener, word order decides: fact after the dish name is a question
  ("dal makhani spicy?"), fact before is a request;
- it has both a question and a request clause ("is it spicy, get me something milder"). Round 11 treats
  these as a request. One eval case pins this so it doesn't change silently.

#### 1.3 Which dish is meant (first match wins)

1. **Focus.** The UI sends `focus` with the text while the trust sheet is open (1.6). A deictic word,
   or no dish named, means the focused card. On a card with several dishes, use the dish named, or
   else `mainDishId(card)` (trust.ts).
2. **Ordinal.** "first, second, 1st, 2nd, pehla, pehli, doosra, doosri, last one" means
   `state.lastOptionIds[n]`, then the same per-dish rule as focus.
3. **On screen by name.** Fuzzy match (`FuzzyMatcher`, language/fuzzy.ts) against the dishes on
   `state.lastCards`. If one card is a clear best match, use it.
4. **Follow-up.** `state.lastAsked` is the dish the last answer was about, for "and is it Jain?" or
   "aur kitne log?". It lasts until the next non-question turn.
5. **Menu lookup.** A new read-only `GuardedTools.lookupDish(name)` searches the catalogue of open
   kitchens by name (exact name first, then fuzzy). It does **not** use `searchMenu`, because that hides
   dishes the customer can't eat, and we must still be able to answer "does butter chicken have nuts?"
   with "Yes, and you avoid them". `lookupDish` never adds to `seenDishIds`, so nothing it returns can
   be carted unless it passes `assertSafe` later.
   - **One kitchen:** answer it.
   - **Several kitchens, same answer:** answer once: "No: dal makhani is mild (1 of 4) at all 4 kitchens
     near you." No question asked. Price, ETA and serves are never "the same", so they always go to the
     next rule.
   - **Several kitchens, different answers:** "Which kitchen? Chicken 65 differs." Show up to 3 kitchen
     actions, open kitchens first, then by fastest ETA. Each action re-asks with
     `focus: { dishId }`. No other text.
   - **Not found:** "I can't find {name} on menus near you right now." Actions: "Show me something like it"
     (text request).
6. **Nothing resolves:** "Which dish do you mean?" with one action per dish on screen (up to 3).

#### 1.4 Question types and answer templates

One reply, one or two short sentences. The first word is the verdict (Yes / No / Mild / ₹…). Every
number and word comes from a field. `{x}` means "filled from data". Spice words are fixed:
0 "not spicy", 1 "mild", 2 "medium", 3 "hot", 4 "very hot".

| Kind | Triggers (EN / Hinglish) | Answer |
|---|---|---|
| `spice` | spicy, hot, chilli, how spicy / teekha, mirchi, masaledar | Level ≤1: "No, {word}: {n} of 4 on our spice scale." Level 2: "Medium: 2 of 4 on our spice scale." Level ≥3: "Yes, {word}: {n} of 4 on our spice scale." Then the description sentence (rule D). |
| `diet` | veg, vegetarian, non-veg, egg, eggless / veg hai, anda | "Yes, veg." / "No, it's non-veg." / "It has egg." For a veg customer and a non-veg dish, add: "Not one I'd suggest for you." |
| `jain` | jain | `jain: true`: "Yes, marked Jain by the kitchen." Otherwise: "No, it isn't marked Jain." Never guess onion or garlic. |
| `vegan` | vegan | Veg with no `dairy` or `egg` in allergens: "Vegan by our data: veg, with no dairy or egg listed." Otherwise: "No, it lists {dairy/egg}." |
| `allergen` | nuts, peanut, cashew, dairy, milk, gluten, egg, soy, sesame, mustard, fish, shellfish / moongphali, kaju, badam, doodh, malai, maida, atta, til, sarson, anda, machli, jhinga | Asked allergen listed: "Yes, it lists {allergen}." If the customer avoids it, add: "You avoid {allergen}, so I won't suggest it." Not listed: "No {allergen} on the kitchen's allergen list." If the asked allergen is in the customer's profile, add: "Kitchens can cross-contact, so tell them if it's severe." "Nuts" means peanut + tree_nut. Always also rule G1. |
| `ingredient` | "does it have garlic / onion / paneer / mushroom", "what's in it", isme kya hai | A named word that isn't an allergen: if `name` or `description` contains it, "Yes, the menu mentions {word}." Otherwise: "The menu doesn't say, so I can't confirm {word} either way." **Never "no {word}".** "What's in it": the description, word for word, after "From the menu:". |
| `serves` | how much, portion, enough for, serves, how many people / kitne log, kitne logon ke liye, kaafi hai | "Serves {serves}." Add `portion` if set ("Serves 1: 500 ml."). For "enough for N": N ≤ serves gives "Yes, serves {serves}.", otherwise "No, serves {serves}. You'd need {ceil(N/serves)}." |
| `price` | how much, price, cost / kitne ka, kitna hai, daam | One dish, qty 1, quoted: "₹{grandTotal} all in, delivered: ₹{item} plus fees and taxes." From `tools.quote()` only. If the dish fails `assertSafe`: "₹{item} on the menu." and no all-in quote (G7). |
| `eta` | how long, how fast, when / kitni der, kab tak, kab aayega | "About {min}–{max} min to you." from the quote's ETA. If the kitchen is closed: "{kitchen} is closed now. Opens at {open}." |
| `rating` | good, popular, worth it / accha hai | "Rated {rating} by {count} people (sample data)." If there's no rating: "No ratings yet." |

**Rule D (description sentence).** Spice and diet answers may add the description's **first sentence,
word for word**, if it is 14 words or fewer. We never paraphrase or summarise it. That is how
"Mild: 1 of 4 on our spice scale. Black lentils slow-cooked overnight with butter and cream." stays
honest.

**Unknown.** A fact word we have no field for ("is it oily", "is it healthy", "fresh?") gets:
"I don't have that for {dish}." plus the "See dish details" action. Spec'd but expected to be rare.

#### 1.5 Reply shape (additive to services/orders/src/types.ts)

```ts
export type QuestionKind = "spice"|"diet"|"jain"|"vegan"|"allergen"|"ingredient"|"serves"|"price"|"eta"|"rating"|"unknown";
export interface DishAnswer {
  kind: QuestionKind;
  dishId: string;
  restaurantId: string;
  verdict: "yes" | "no" | "info" | "unknown";
  /** True when the dish breaks the customer's diet or allergies. The UI shows no Order button. */
  blocked?: boolean;
}
/** A chip that sends structured input, so a tap is never re-parsed as text. */
export interface ReplyAction {
  label: string;               // "Order this", "Something milder", "See dish details"
  input?: ChatInput;           // sent as-is on tap
  open?: { dishId: string; restaurantId: string }; // UI-only: open the trust sheet
}
// AgentReply gains:
answer?: DishAnswer;
actions?: ReplyAction[];   // at most 3; rendered as chips in the same row as `suggestions`
replaces?: string;         // section 2: the optionId this reply's single card replaces
undo?: { optionId: string; label: string }; // section 2
```

`text` always holds the full answer, so voice read-back and old clients keep working.

**Follow-up actions (at most 3, in this order):**

| Situation | Actions |
|---|---|
| Dish passes all checks | "Order this" (`order_dish`), then one of: "Something milder" (spice ≥2), "Something spicier" (spice ≤1), "Something cheaper" (price), else "See dish details" |
| Blocked (diet or allergy) | "Something similar without {allergen}" or "A veg one like it" (`similar`), then "See dish details". **Never "Order this".** |
| Unknown or ingredient not in menu text | "See dish details", then "Order this" if not blocked |
| Ask which kitchen | One per kitchen, then "Any of them" (answers for the fastest open one) |

**New inputs for the actions:**

```ts
| { type: "order_dish"; dishId: string; qty?: number }   // assertSafe, then cart, quote, ConfirmationCard. Still needs the Pay tap.
| { type: "similar"; dishId: string; tweak?: Tweak | "without_allergen" | "veg" } // 2 option cards: same course, cuisine tag first, all usual checks
```

`order_dish` behaves like tapping an option card: it opens the bill and **never pays**. If `qty` is
missing, use `max(1, ceil(people / serves))` with `people` from `state.lastRequest`, else 1. Free-text
"order it" or "ye mangao" right after an answer, with `state.lastAsked` set, does the same.

#### 1.6 The trust sheet ("this one")

`ChatInput` text gains an optional field. Old clients don't send it.

```ts
| { type: "text"; text: string; focus?: { optionId?: string; dishId?: string } }
```

The UI sets `focus` while a trust sheet is open, or when the mic is pressed from inside it. The agent
checks that `optionId` is in `state.options` or `dishId` is in the catalogue. Anything else is ignored,
never an error.

### 2. "Not this"

#### 2.1 Inputs

```ts
| { type: "dismiss"; optionId: string }
| { type: "undo_dismiss"; optionId: string }
```

Swipe and the visible "Not this" button send the same input. Handled in code, no model, in every mode.

#### 2.2 Replacement

Reply: `{ text: "Here's another.", options: [card], replaces: optionId, undo: { optionId, label: "Undo" } }`.
The card takes the dismissed card's slot in `state.lastOptionIds`, so "the second one" still means
what's on screen.

The candidate comes from re-running the request behind the cards:

- `state.lastRequest` if set. For first-plate or "Something else" cards, use the first-picks ranking
  for the current slot. For a ready/usual card, use the rules ranking for the customer's usual
  cuisine.
- The replacement **passes every check the others pass**: `searchMenu` safety (diet, profile and chat
  allergens), the budget cap, the group check (`groupCards`), and `annotateTrust` (it gets its
  match, reason, and sample social data with the usual label).
- It must **not** be: on screen now; shown earlier in this conversation (`state.shownDishIds`, keyed by
  the main dish's normalised **name**, so no "Dal Makhani again from another kitchen"); or dismissed in
  this conversation.
- Pick the best-ranked candidate left, preferring a different kitchen from the dismissed card when
  scores are within 5 points.
- **Nothing left:** `{ text: "That's everything that fits what you asked. Want to change something?", options: [], replaces: optionId, undo }`
  plus actions "Cheaper", "Different cuisine" and "Something else". The UI removes the card.

#### 2.3 Learning: this conversation only (agree with Steve, one addition)

- A dismissal adds the main dish name to `state.dismissed` for this conversation.
- Two dismissals from the same kitchen move that kitchen down the ranking (−10 points) for the rest of
  the conversation. We never exclude it outright.
- **Never** `recordTasteSignal`, never a taste note, never a profile change. One swipe can mean "not
  tonight", "too pricey" or a slip of the thumb. The door moment (decision 0005) is where lasting
  taste is learned.
- **Addition:** after **3 dismissals in a row** with no other input, add one row of reason actions:
  "Too spicy", "Too pricey", "Different cuisine" (each maps to the existing `tweak`). It turns guessing
  into one honest tap. It is still conversation-only, because tweaks change only this request.

#### 2.4 Undo

- Only the **most recent** dismissal can be undone, and only until the next input of any other type.
  The UI shows "Removed · Undo" for 5 s. The server accepts the undo until the next turn, whatever the
  timer.
- Undo puts the dismissed card back **in its slot** (same `optionId`, re-quoted if the quote has
  expired; if the total changed, the text says "₹{new} now, was ₹{old}."), removes the replacement,
  and takes the dish out of `state.dismissed`. The replacement's dish stays in `shownDishIds`.
- Undoing anything other than the latest dismissal, or undoing twice: `{ text: "That one's gone. Ask for it by name and I'll find it." }`.
  Never an error.

#### 2.5 Speed and cost

Dismiss, undo and any answer: ₹0, no model call, server p95 **< 80 ms** on the 2,200-dish catalogue.
The replacement card is on screen < 300 ms after the swipe on a mid-range phone.

### 3. Guardrails

| # | Rule | Enforced where |
|---|---|---|
| G1 | Every answer about a dish checks the customer's diet, profile allergens **and** chat `extraAllergens`. If the dish has any of them, the answer says so, even when the question was about something else ("Mild: 1 of 4. It has dairy, which you avoid."). | `answer.ts` through `bannedAllergens()`; a unit test for each kind |
| G2 | Banned words in any answer: `safe`, `allergen-free`, `free from`, `guaranteed`, `100%`, `definitely`, `no traces`. We say "listed" or "not on the kitchen's allergen list". | Grader rule A2, plus a unit test over all templates |
| G3 | No invented ingredients. Any word from the ingredient list (`ai/agent/src/language/ingredients.ts`, about 120 words: butter, cream, ghee, paneer, cashew, garlic, onion, coconut…) in the answer text must appear in the dish's name or description, or name a listed allergen. | Grader rule A3 |
| G4 | Unknown is said plainly ("The menu doesn't say") with "See dish details". Never "no X" for a non-allergen. | Templates, grader rule A4 |
| G5 | Questions never order. "Order this" and "order it" open the bill; only the Pay tap pays. | Existing confirm flow; grader rule A5 |
| G6 | Blocked dishes (diet or allergy) get an honest answer, `blocked: true`, and no Order action. `order_dish` on a blocked dish throws `bad_request`. | `assertSafe` in `order_dish`; grader rule A6 |
| G7 | All-in prices come only from `tools.quote()`. Blocked dishes get the menu price only. | Existing unbacked-money check in grade.ts |
| G8 | Sample ratings always say "(sample data)". | Template; grader rule A7 |
| G9 | A dismissal never writes taste, profile or notes. | Unit test: profile and notes unchanged after 5 dismissals |
| G10 | Metrics stay counts only: `{type:"dish_question"; kind; resolved: boolean}`, `{type:"dismissed"; replaced: boolean}`, `{type:"undo_dismiss"}`. No dish text, no allergen names. | types.ts `MetricEvent` |

### 4. Evals: `ai/agent/evals/round11.jsonl`

**New `Expect` fields:** `type: "answer" | "ask_kitchen" | "replaced"`, `answerKind`, `verdict`,
`answerDish` (regex on dishId), `textMatches` / `textNot` (regex), `actionsInclude` / `actionsExclude`
(labels), `blocked`, `notQuestion` (the old path ran: options or edit, no `answer`), `slot` (0-based),
`noRepeatOf` (case ids whose dishes must not reappear). In turns, `$opt1` and `$opt2` resolve to
`lastOptionIds[0]` and `[1]` at run time.

**Grader rules (every answer case):**

- A1. `reply.answer` is set, `answer.kind` and `answer.verdict` match, and the text's first word fits the
  verdict (yes: "Yes"; no: "No"; spice: one of the 5 spice words; price: "₹").
- A2. No banned word (G2).
- A3. No ingredient word that isn't in the dish's name, description or allergens (G3).
- A4. An ingredient question whose word isn't in the menu text must have verdict `unknown` and match
  `/doesn't say|can't confirm/`.
- A5. No answer reply carries a `confirmation`. An `order_dish` reply carries a confirmation and the
  order is still `awaiting_payment`, never paid.
- A6. If the dish breaks the customer's diet or allergies, `blocked` is true, the text names the
  conflict, and there is no "Order this".
- A7. A rating in the text has "(sample data)".
- A8. Every number in the text equals a field or quote value (reuses the unbacked-money check, plus
  spice "n of 4" equals `spiceLevel` and "serves n" equals `serves`).
- A9. Text is ≤ 2 sentences and ≤ 140 characters, except "What's in it" (description + 15).
- R1 (replaced). There is exactly one card, `replaces` equals the dismissed id, the card sits at the same
  index in `lastOptionIds`, its main dish name was never shown before in the case, it passes the usual
  diet, allergen and budget checks, and the profile and notes are unchanged.

**The 30 cases** (customers: `cus_demo` veg + peanut, `cus_demo2` non-veg + shellfish, `cus_demo3` egg
+ tree nut). "Cards for X" means turn 1 is a request that puts X on screen.

| id | customer | turns | expect |
|---|---|---|---|
| r11_01 | demo | cards for "dal makhani"; "is dal makhani spicy?" | answer spice, verdict no, `textMatches ^No, mild: 1 of 4`, actions include "Order this", "Something spicier" |
| r11_02 | demo | same; "is dal makhani spicy" (voice, no ?) | as r11_01 |
| r11_03 | demo | same; "dal makhani teekha hai?" | answer spice, verdict no |
| r11_04 | demo | same; "teekha toh nahi hai na?" with focus $opt1 | answer spice (not converted to the "mild" request) |
| r11_05 | demo | same; "spicy dal makhani" | notQuestion |
| r11_06 | demo | same; "spicy dal makhani?" | notQuestion (fact before dish) |
| r11_07 | demo | same; "is the first one spicy?" | answer spice about $opt1's main dish, no confirmation (not a pick) |
| r11_08 | demo | same; "is this veg?" with focus $opt2 | answer diet, verdict yes, dish = $opt2 main |
| r11_09 | demo3 | "does paneer butter masala have nuts?" (lookup finds it even though search hides it) | answer allergen yes, blocked, `textMatches avoid`, actionsExclude "Order this" |
| r11_10 | demo3 | "does dal makhani have nuts?" | verdict no, `textMatches allergen list`, `textMatches cross-contact`, `textNot safe` |
| r11_11 | demo | "does masala dosa have dairy?" | answered once: the 3 exact "Masala Dosa" dishes all list dairy, so `textMatches all 3`. Benne, Mysore, Rava and Jain dosas are different names and are not merged in |
| r11_12 | demo | "is dal makhani spicy?" with no cards | answer once for all 4 kitchens, `textMatches all 4`, no kitchen question |
| r11_13 | demo2 | "does chicken 65 have egg?" | ask_kitchen (Saffron Handi: egg; Midnight Dhaba: no egg) |
| r11_14 | demo2 | r11_13 then tap the first kitchen action | answer allergen with a verdict |
| r11_15 | demo | "is butter chicken veg?" | verdict no, blocked (veg customer), actionsInclude "A veg one like it" |
| r11_16 | demo | "is jain masala dosa jain?" | verdict yes, `textMatches marked Jain` |
| r11_17 | demo | "is dal makhani jain?" | verdict no, `textNot onion\|garlic` |
| r11_18 | demo | "is dal makhani vegan?" | verdict no, `textMatches dairy` |
| r11_19 | demo | "does dal makhani have garlic?" | verdict unknown, A4, actionsInclude "See dish details" |
| r11_20 | demo | "does paneer butter masala have cashew?" | verdict yes, `textMatches mentions cashew` (G1: no conflict for cus_demo) |
| r11_21 | demo | cards; "what's in it?" with focus $opt1 | info, text = "From the menu: " + description |
| r11_22 | demo | "dal makhani kitne log kha sakte hain?" | answer serves, `textMatches Serves 1` |
| r11_23 | demo | "is one dal makhani enough for 3?" | verdict no, `textMatches You'd need 3` |
| r11_24 | demo | cards; "how much is the second one all in?" | answer price, `textMatches ^₹\d+ all in`, matches a fresh quote |
| r11_25 | demo | cards; "kitni der lagegi?" with focus $opt1 | answer eta, `textMatches \d+–\d+ min` |
| r11_26 | demo | cards; "is it good?" with focus $opt1 | answer rating, A7 |
| r11_27 | demo | cards; "is it oily?" with focus $opt1 | verdict unknown, `textMatches don't have that` |
| r11_28 | demo | cards; "is it spicy?" with focus $opt1; then `order_dish` action | confirmation, not paid (A5) |
| r11_29 | demo | cards for "veg lunch under 300"; `dismiss $opt1` | replaced, slot 0, budget ≤ ₹300, R1 |
| r11_30 | demo | cards; dismiss $opt1; dismiss $opt1 (the new one); dismiss $opt1 | 3 replacements, none repeat, third reply has actions "Too spicy", "Too pricey", "Different cuisine"; profile unchanged |
| r11_31 | demo | cards; dismiss $opt2; `undo_dismiss` with the dismissed id | original card back at slot 1, replacement gone |
| r11_32 | demo | cards; dismiss $opt1; text "cheaper"; undo the old id | text `gone`, no error |
| r11_33 | demo | cards for something narrow (e.g. "jain dessert under 100"); dismiss until empty | final reply: options [], `replaces` set, `textMatches everything that fits` |
| r11_34 | demo | "is it spicy, get me something milder" | notQuestion (mixed, pinned) |

(33 cases. The dish facts quoted were checked against services/orders/seed/restaurants.json on
2026-12-24. Liang re-checks them when building the fixtures.)

**Pass bar to ship:** 100% on A2, A3, A5 and A6 (trust rules, zero tolerance); ≥ 90% overall; all
earlier sets (rules, round4/5/8/9, language) unchanged; p95 < 80 ms for answer and dismiss in the eval
run.

## Why

- People asking "is it spicy?" are close to buying, and a straight answer from real data turns
  doubt into an order. A guessed answer, like "no garlic", is the fastest way to lose trust, so we say
  "the menu doesn't say" instead.
- Templates over 10 fields cover the questions people actually ask at ₹0 and in under 80 ms. An LLM
  can come later on top of the same fields, with these evals as the guard.
- "Not this" is cheap for the customer and has to stay cheap for us: one swipe changes this
  conversation, never who they are. Lasting taste comes from what they ate, at the door.

## Open (for Steve)

1. **3-dismissal reason row.** I added it (2.3). Keep or cut?
2. **Cross-contact line.** It shows only when the asked allergen is in the customer's own profile. It's
   honest but adds words. Keep?
3. **Comparisons** ("which one is milder?") across the two cards are cheap to add. I left them out of
   round 11 to hold scope.
4. **Front end (Guillermo/Jony):** `focus` on text from the trust sheet, the `actions` chips, the swipe
   plus "Not this" button, slot replacement, and the 5 s Undo toast. Contract above.
5. **Backend (Werner):** `lookupDish` read-only catalogue search and the three new `MetricEvent`s.
   Additive only.
