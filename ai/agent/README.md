# @newworld/agent

The ordering agent. Contract: `docs/decisions/0002-prototype-stack-and-contract.md`.

```ts
import { createAgent, AgentError } from "@newworld/agent";
const agent = createAgent(orders);            // keep one per process (globalThis)
const res = await agent.handleTurn({ customerId, conversationId, input }); // ChatResponse
// throws AgentError("not_found") for an unknown customer -> 404
```

- **Modes.** `llm` when `ANTHROPIC_API_KEY` is set and `AGENT_MODE` is not `rules`; otherwise `rules`.
  Any API error, refusal, bad answer or loop cap (6 calls) falls back to rules for that turn.
- **Hard rules in code** (`src/guard.ts`): customerId is injected; diet/allergens are re-checked on every
  cart and card; only dish ids returned by `search_menu`/`get_usuals` can be carted; cards are hydrated
  from stored quotes; rupee amounts in model words must match a quote or the customer's own number;
  there is no confirm or pay tool. Taps (`choose_option`, `reorder_usual`, "the first one") never call a model.
- **Claude** (`src/llm.ts`): `claude-sonnet-5-5` (override `AGENT_MODEL_MAIN`), manual tool loop, strict
  tools, `tool_choice: auto`, effort `low`, server-side refusal fallback, cache breakpoints on the system
  prompt and the rolling conversation. Each turn logs latency, tokens and ₹ cost via `onTurn`.
- **Rules** (`src/rules.ts`): parses budget, people, spice, veg/Jain, light, allergies, cuisine words,
  "the usual", follow-ups ("less spicy", "cheaper", "something else"); picks the best two carts from
  different restaurants; every total comes from a quote.

```
npm test -w @newworld/agent
npm run eval -w @newworld/agent                    # rules, fake service, free
npm run eval -w @newworld/agent -- --service real  # rules, Werner's service
npm run eval -w @newworld/agent -- --mode llm      # PAID, needs a key
```

`evals/fixtures/catalogue.json` is a contract-format snapshot of the first seed menu, so the eval is stable
while the real seed changes. `evals/fake-orders.ts` implements the contract's pricing rules for tests.
