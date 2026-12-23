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
- **Hard rules in code** (`src/guard.ts`): customerId is injected; diet/allergens are re-checked on every
  cart and card; only dish ids returned by the menu tools can be carted; cards are hydrated from stored quotes;
  there is no confirm or pay tool. A meal for 2+ always has bread, rice or a complete dish (`mealMissingBase`).
- **Taste learning**: "less spicy", "more spicy" and "cheaper" follow-ups are sent to
  `orders.recordTasteSignal`; the rules live in `services/orders/src/taste.ts` (two same-way signals change a field).
- **Nudge** (`src/nudge.ts`): `agent.nudge(customerId, now?)` returns at most one suggestion
  ("Friday, 8 pm — your usual Chicken Dum Biryani?") or null. No model call.

```
npm test -w @newworld/agent
npm run eval -w @newworld/agent                    # rules, fake service, free
npm run eval -w @newworld/agent -- --service real  # rules, Werner's service
npm run eval -w @newworld/agent -- --set holdout                      # Julie's 30 holdout cases, rules, free
npm run eval -w @newworld/agent -- --set holdout --mode claude --mock  # Claude path plumbing, free, NOT a quality number
npm run eval -w @newworld/agent -- --set holdout --mode claude         # PAID (about ₹2 for 30 cases), needs a key
```

`evals/holdout.json` turns `holdout-requests.md` into checks. Do not tune on it: a case used for tuning moves to
`requests.jsonl` and Julie writes a fresh one.

`evals/fixtures/catalogue.json` is a contract-format snapshot of the first seed menu, so the eval is stable
while the real seed changes. `evals/fake-orders.ts` implements the contract's pricing rules for tests.
