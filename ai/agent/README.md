# @newworld/agent

The ordering agent. Contract: `docs/decisions/0002-prototype-stack-and-contract.md`.

```ts
import { createAgent, AgentError } from "@newworld/agent";
const agent = createAgent(orders);            // keep one per process (globalThis)
const res = await agent.handleTurn({ customerId, conversationId, input }); // ChatResponse
// throws AgentError("not_found") for an unknown customer -> 404
```

- **Engines** (`AGENT_MODE`). `claude` is the default when `ANTHROPIC_API_KEY` is set; `rules` without a key or
  with `AGENT_MODE=rules`; `llm` is the older Sonnet tool loop, kept for comparison. Any API error, refusal or bad
  answer falls back to rules for that turn. The contract's `mode` reads `llm` for both Claude engines.
- **Claude hybrid** (`src/hybrid.ts`, `src/intent.ts`): `claude-haiku-5-5` turns the message (English, Hindi,
  Hinglish, typos) into a validated JSON intent (structured outputs, effort `low`, cached system prompt); the rules
  engine and the order service build carts and quotes; Haiku writes the one-line reply from the validated cards.
  When Haiku's confidence is below 0.6, it flags the request complex, or there are 6+ constraints, `claude-sonnet-5-5`
  re-reads the message once; `TurnLog.escalated` says why and the default logger prints it. Haiku's words are dropped
  for the rules text if they contain a rupee amount not on a card, "paid/placed", or discounts.
- **Cost per turn** is logged in ₹ (`TurnLog.calls`, per model call). Prices: Haiku 5.5 $0.10 in / $0.50 out /
  $0.01 cache read / $0.125 cache write per MTok; Sonnet 5.5 $2 / $10 / $0.10 / $2.50; ₹88 per $ (`AGENT_USD_INR`).
- **Language layer** (`src/language/`, free, offline, browser-safe): `normalise.ts` (lowercase, punctuation, repeats,
  Devanagari -> Roman, "8 sau"/"1.5k"), `lexicon.ts` (data: Hinglish/slang phrases, spellings, number and group words;
  extend it there), `fuzzy.ts` (typos vs the live menu: "biryni", "panner"), `understand.ts` (negation, groups with mixed
  needs, exact dishes, usual scaling, off-limits, one clarifying question with 2-3 chips). Rules mode reads it directly;
  the hybrid merges it with Haiku's intent (`mergeWithLocal`: allergies union, diet tighter, exclusions, parts, exact items).
  Eval: `npm run eval -- --set language`. Hard readings (2026-12-23): a negated heat word is a spice cap ("not too hot",
  "teekha na ho"); a children's party is mild; a named dish form (`DISH_FORMS`: biryani, pizza...) is required on every
  card; "biwi veg, main non veg" splits the order by diet; "chatpata" / tea-time means chaat; a vague order for someone
  else, or "make it bigger" with no order, gets one question with chips. A budget read from words ("1k", "8 sau") is
  stated back as the figure ("under ₹1,000"); `allowedAmounts` allows it, nothing else.
- **Hard rules in code** (`src/guard.ts`): customerId is injected; diet/allergens are re-checked on every
  cart and card; only dish ids returned by the menu tools can be carted; cards are hydrated from stored quotes;
  there is no confirm or pay tool. A meal for 2+ always has bread, rice or a complete dish (`mealMissingBase`).
- **Taste learning**: "less spicy", "more spicy" and "cheaper" follow-ups (typed, spoken or the chips), and the
  `remove_dish` tap on a card (re-quotes the rest, no model), are sent to `orders.recordTasteSignal`; the rules live in `services/orders/src/taste.ts` (two same-way signals change a field).
- **Product rules** (Steve, both engines, `src/rules.ts`): whenever diet or allergies left anything out, the reply
  carries one line, also in `AgentReply.filtered` ("Left out anything with peanuts."). When nothing fits, the reply
  says why and names the one closest real option with its quoted total; the first chip is the change that works
  ("Under ₹250"). In the Claude path the line is appended in code, and Haiku's words are dropped if they lose the
  closest option's price.
- **Nudge** (`src/nudge.ts`): `agent.nudge(customerId, now?)` returns at most one suggestion
  ("Friday, 8 pm — your usual Chicken Dum Biryani?") or null. No model call. Shown only when `ready` is null.
- **Ready when you open** (round 8, `src/ready.ts`): `agent.ready(customerId, now?)` -> `ReadyReorder | null`.
  Only when the same order was placed 2+ times; fresh quote per call; diet, allergens, Jain, vegan and availability
  re-checked; a "not for me" dish is never offered. One true reason ("You've ordered this 3 times · most often on
  Fridays"), `changed` against the pre-credit total, closed kitchen or sold-out dish -> `closed_fallback` with the
  closest safe match (same kitchen when only a dish is off). No pattern: null. No model call, ₹0.
- **Taste notes** (round 8, `src/notes.ts`): read from `orders.getTasteNotes` every turn (a deleted note stops counting
  on the next message), applied only after the diet/allergy filters. "Not for me" drops the dish from picks (unless named
  exactly); "too spicy"/"too bland" moves the spice aimed for one step (the cap is never raised); a loved dish's row
  reason is "You loved this on 12 Dec" (a History check, no points; parts still sum to the score).
- **Small groups** (round 8, `src/group.ts`): "dinner for 4, one is veg, under 1200" -> one restaurant, a cart for 4,
  `OptionCard.group` (who each dish is for, checks per dish) and `ConfirmationCard.group`. Every group card passes
  `orders.checkGroupCart` (the one hard gate) first. 2 to 6 people when someone has a diet need (more -> one question).
  When nothing fits a diner's need, the reply says so; the planner never retries without the group.
- **First order** (round 9, `src/first.ts`, decision 0006): `agent.firstPlate(customerId, now?)` (and `agent.home()`:
  ready wins) picks one main or combo for a new customer: safe, open now, no hotter than the profile, slot tag first, a
  kitchen with sample on-time >= 90 when one is open (used only to choose, never stated). Fresh quote. `reason` is only
  checkable facts ("Fits veg · no peanuts · ₹233 all-in · 28 min"); popularity is a separate fact labelled "(sample
  data)". Null when unconfirmed, any history, or late night (no meal slot). Inputs: `tweak` (Cheaper -> top total
  drops, Milder -> max main spice drops, Lighter -> every main tagged `light`, Different cuisine -> `excludeCuisines`;
  otherwise the cards stay with a plain reason), `took` (re-run with the Edit fields), `first_picks`. `reply.tweaks`
  only while there is no history; `reply.took` once per conversation, never allergens, never a looser diet. A customer
  who never answered the allergy question gets only "Anything you can't eat?". Eval: `--set round9`. No model, ₹0.

```
npm test -w @newworld/agent
npm run eval -w @newworld/agent                    # rules, fake service, free
npm run eval -w @newworld/agent -- --service real  # rules, Werner's service
npm run eval -w @newworld/agent -- --set holdout                      # Julie's holdout (25 cases), rules, free
npm run eval -w @newworld/agent -- --set sealed-v1                    # Julie's first sealed set (30), unsealed: now dev data
npm run eval -w @newworld/agent -- --set sealed-v2                    # Julie's second sealed set (30), unsealed: now dev data
npm run eval -w @newworld/agent -- --set round8                       # ready, notes, groups (36), per-case setup in evals/overlay.ts
npm run eval -w @newworld/agent -- --set holdout --mode claude --mock  # Claude path plumbing, free, NOT a quality number
npm run eval -w @newworld/agent -- --set holdout --mode claude         # PAID (about ₹2), needs a key
npm run eval:live                                  # same, key read from apps/web/.env.local
```

Every set runs on a fixed clock (Wednesday 19:30 in Bengaluru) unless a case sets its own `now`, so opening
hours and meal slots never depend on when you run it; `--now <ISO>` overrides. On `--service real` a case may carry
`real: { expect, why }` when the seed catalogue makes the fake-catalogue expectation impossible (for example the seed
has sushi). The `why` says what differs; safety graders are never relaxed. The summary lists them as `seedExpectations`.

`evals/holdout.json` turns `holdout-requests.md` into checks. Do not tune on it: a case used for tuning moves to
`requests.jsonl` and Julie writes a fresh one. **Moved to tuning (2026-12-23): h04, h05, h06, h22, h27** (used for
Steve's product rules; listed in `holdout.json` under `movedToTuning`). Julie owes 5 replacement allergy cases.

`evals/fixtures/catalogue.json` is a contract-format snapshot of the first seed menu, so the eval is stable
while the real seed changes. `evals/fake-orders.ts` implements the contract's pricing rules for tests.

## Round 7: ranked list and trust markers (decision 0004)

- A request that allows choice returns up to 7 options, best first (`options[0]` is the hero); at most two from
  one restaurant, and the cheapest and closest near-the-cut carts are kept in so the client-side sorts mean
  something. Exact orders keep at most two; "the usual" and cart edits ("add a drink", "no naan") keep one card;
  "spicier" / "cheaper" still edit the top two. Every option is quoted; every guard is unchanged.
- `src/trust.ts`: `match.checks` are real checks (diet, each allergy, spice, budget, history) computed in code;
  `match.parts` are Spice 30 + Budget 25 + History 25 + Asked-for 20 and sum exactly to `match.score`;
  `match.reason` is one checkable fact for the row (a near-miss always wins). `social` copies the catalogue's
  sample ratings; `history.timesOrdered` is the real count. Demo data never enters `match`.
- Sorts for the UI, no new request: Best match = order as returned; Cheapest = `bill.grandTotalPaise`;
  Fastest = `eta.maxMinutes`; Top rated = `social.rating`.
- Evals: `--set round5` (trust; runs with sample ratings on), `--demo` turns sample ratings on for any set.
  The trust grader (`evals/grade.ts`, `trust()`) runs on every case of every set.

## Round 11: dish answers and "Not this" (decisions 0007, 0008)

- `src/answer.ts`: "Is dal makhani spicy?" runs first in the text branch, in every mode, before picks and edits.
  Templates over dish fields only; description text word for word; "the menu doesn't say" for unknowns;
  every answer checks diet, profile and chat allergens; blocked dishes get no "Order this". Also `order_dish`
  (opens the bill, never pays) and `similar` (2 cards, usual checks).
- `src/dismiss.ts`: `dismiss` puts one fresh card in the same slot (never a dish shown or dismissed in this
  conversation), `undo_dismiss` restores the latest one. Reason row (Too spicy / Too pricey / Different cuisine)
  after 2 dismissals in a row. Conversation only: no taste signal, note or profile change.
- `src/language/ingredients.ts`: the ingredient words the A3 grader checks.
- Evals: `--set round11` (38 cases) runs on `evals/fixtures/catalogue-seed.json`, a snapshot of the full seed.

## Round 22: 12,000 dishes (kinds, sizes, one question, turned-down dishes)

- `src/kinds.ts`: what a dish IS. The customer's words become a kind ask (`readKinds`: cake, pizza, ice cream, kulfi,
  momos, dosa, "chinese" = noodles + rice + manchurian, ...), with variants as filters (fried momos, thin crust,
  masala dosa, half kg) and sizes for a table (`qtyFor`: one cake sized for the table, N/2 mediums). Kind first,
  name words only for a dish with no kind. Pure.
- `src/r22.ts`: "how many pizza places" (a number), the one question for a word that spans kinds ("chocolate" ->
  Cake · 208 / Ice cream · 94, real counts), the question before a party, the size line, and Sahil's rule: a dish
  turned down in words comes back in `reply.rejected`; `input.avoidDishIds` (and those) are never shown again,
  unless the customer names the dish (shown, with a note).
- Uses the service's `kind`/`style`/`crust`/`size` filters, `maxPerRestaurant`, `excludeDishIds` and `countMenu`
  when present (feature-detected in `guard.ts`); falls back to words and page counts on an older service.
- Evals: `--set round22` (28 cases, seed catalogue). Tests: `test/round22.test.ts`. Speed: `X=1 node
  --experimental-strip-types test/x3-bench.ts`.
- Safety hotfix (P0): a safety framing ("is it safe for", "ok for", "can I eat", "suitable", "chalega", "kha sakte")
  flips the allergen answer: contains -> "No. It lists X." plus up to 2 similar dishes that list none of it (the
  allergy is saved for the chat first, so every card passes the guard); not listed -> "No X is listed for it, but the
  kitchen can't promise there's no trace." Never "Yes" or "safe". "Nut" = peanuts and tree nuts, said as both. Allergy
  words in `understand` count only next to the allergy word, never a dish in the same sentence ("butter" chicken is
  not dairy). Evals: `--set safety` (145 cases, built by `scripts/build-safety.ts`). Tests: `test/safety.test.ts`.
