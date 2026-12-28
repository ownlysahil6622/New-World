# 0002: Prototype stack and API contract

- **Date:** 2026-12-23
- **Decided by:** Carmack (engineering lead), for Steve
- **Status:** decided for the prototype (2–3 weeks, fake data)

## Context

Decision 0001 says: one flow, done perfectly, on a mobile web chat that looks like
WhatsApp. "Dinner for two under ₹800, medium spicy" → two option cards with every
fee → tap → confirmation card → "Pay with UPI" (simulated) → live tracking in the
same chat. Plus "the usual". Four people build in parallel, so the interfaces must be
fixed first. Anyone must be able to run it with `npm install && npm run dev`.

## Options

| | Setup | Parallel work | Verdict |
|---|---|---|---|
| Next.js app + separate Node API server + Postgres | Docker, two processes | Good | Too much setup for fake data |
| **One Next.js app, logic in plain TS workspace packages, in-memory store** | None | Good: packages are independent | **Chosen** |
| SQLite (`node:sqlite`) | None, but experimental warnings on Node 22 | Same | Not needed yet; easy swap later |

## Decision

### Stack
- **Node 22, npm 10, npm workspaces.** TypeScript 5.9, strict.
- **Next.js 16 (App Router)** at `apps/web`: the chat UI and the API routes.
- **`services/orders`** (`@newworld/orders`): order service as plain TS. No HTTP inside.
- **`ai/agent`** (`@newworld/agent`): the agent, plain TS, uses `@anthropic-ai/sdk`.
- Packages ship TS source; Next compiles them (`transpilePackages`). No build step.
  Relative imports inside packages use the `.ts` extension (so `node --test` can run them).
- **Storage: in memory**, loaded from the seed JSON on first use and kept on
  `globalThis` so hot reload does not wipe it. A server restart resets everything.
  That is fine for a prototype; the `OrdersService` interface is the seam to swap in
  SQLite or Postgres later.
- **Tests:** `node --test` (built in, no Jest). `npm test` at the root.
- No auth. The UI uses `customerId: "cus_demo"`; a switcher between seeded customers is fine.

### Layout
```
package.json                 workspaces, scripts: dev, build, test, typecheck
tsconfig.base.json           shared compiler options
.env.example                 ANTHROPIC_API_KEY, AGENT_MODE (copy to apps/web/.env.local)
apps/web/                    Guillermo: Next.js UI + API routes (thin: parse, call, return)
  app/page.tsx               the chat
  app/api/**/route.ts        routes below
services/orders/             Werner
  src/types.ts               THE CONTRACT: every shared type. Everyone imports it.
  src/index.ts               createOrdersService(): OrdersService
  seed/restaurants.json      José: restaurants and dishes (schema below)
  seed/restaurants.example.json  tiny valid example of the schema
  seed/customers.json        Werner: 3 fake customers with taste profiles and past orders
  test/*.test.ts
ai/agent/                    Liang
  src/index.ts               createAgent(orders): Agent
  src/tools.ts               tool definitions, each a thin call into OrdersService
  src/rules.ts               deterministic fallback
  evals/requests.jsonl       the 50 requests from 0001
  test/*.test.ts
```

### Data model
All types are in `services/orders/src/types.ts`. Summary:
- **Restaurant**: id, name, area, location, cuisines, prepTimeMinutes, packagingFeePaise, openHours, blurb.
- **Dish**: id, restaurantId, name, honest description (≤160 chars), pricePaise,
  diet (`veg | egg | non_veg`), spiceLevel 0–4, allergens (closed list, required),
  serves, portion, course, tags, photo (`placeholder` + `alt`, optional `url`), available.
  Since round 30: `madeFrom` (closed list: wheat, rice, millet, oats, lentil, corn, potato,
  quinoa, sabudana, fruit, vegetable, paneer, dairy, egg, chicken, mutton, fish, seafood, nuts,
  other), on every dish; a wheat dish must also declare gluten.
- **Customer**: id, name, fake phone, address, **tasteProfile** (diet, allergens,
  spiceLevel, likes, dislikes, usual budget per person), **orderHistory** (newest first).
- **Usual**: derived from history (same restaurant + same lines, ordered ≥ 2 times).
- **Cart**: one restaurant, lines of `{dishId, qty}`.
- **Quote**: priced cart with a **Bill** and **Eta**, valid 10 minutes.
- **Bill**: itemTotal, deliveryFee, packagingFee, platformFee (always shown, ₹0),
  taxes with taxLines, grandTotal. Invariant: grand total is the exact sum. Tested.
- **Order**: lines, bill, eta, status, **timeline** of events, payment id, fake rider.
- **Payment**: `method: "upi_simulated"`, fake payee `newworldfoods.placeholder@upi`.

**Money is integer paise everywhere** (`…Paise`). Only the seed uses whole rupees
(`…Rupees`); the loader multiplies by 100. No floats.

### Pricing and ETA rules (Werner; fake but consistent)
- Delivery fee: ₹25 up to 3 km, then ₹8 per extra km (rounded up), service radius 10 km
  (raised from 7 km by Steve, 2026-12-23).
  Distance is straight-line (haversine) from restaurant to the customer's address.
- Packaging: the restaurant's per-order fee.
- Platform fee: ₹0, always shown.
- GST: 5% on (items + packaging), 18% on delivery. Round each tax line to the nearest
  whole rupee (half up).
- **Customers see whole rupees only** (Steve, 2026-12-23). Menu prices, packaging and
  delivery fees are whole rupees by construction and taxes are rounded to the rupee, so every
  fee, the taxes, the grand total and the UPI amount are whole rupees. Storage stays in paise;
  `computeBill` refuses non-whole-rupee inputs. Tested.
- ETA: prep time + 4 min per km + 5 min; shown as a 10-minute range.

### Order lifecycle
```
place_order (agent)  → awaiting_confirmation  (confirmBy = +10 min, else cancelled)
customer taps Pay    → awaiting_payment       (creates a pending simulated Payment)
fake UPI screen      → paid | payment_failed  (failed can retry: confirm again)
after paid, by time  → accepted → preparing → picked_up → arriving → delivered
```
Tracking is **derived from the clock** on every read (status = f(paidAt, now)), not
timers, so it survives restarts and hot reload. `TRACKING_SPEED` env (default 10) speeds
up the demo: with 10, a 35-minute ETA plays out in about 3.5 minutes. On delivery the
order is added to the customer's history, so it can become "the usual".

### API routes (Guillermo builds the routes, Werner's service does the work)
Types for each request and response are in `types.ts`. All JSON. Errors return
`ApiError` with status 400/404/409/500.

| Method and path | Request | Response | Notes |
|---|---|---|---|
| `POST /api/chat` | `ChatRequest` | `ChatResponse` | Text, or a tap: `choose_option`, `reorder_usual`, `remove_dish` |
| `GET /api/customers/:customerId/nudge` | – | `NudgeResponse` | `agent.nudge()`: one guess or null, no model |
| `GET`/`PATCH /api/customers/:customerId/learned`, `POST …/learned/forget` | panel patch | panel view | `apps/web/lib/server/learned.ts` over `getTasteInsights`, `setLearningPaused`, `forgetTaste` |
| `POST /api/orders/:orderId/confirm` | `ConfirmOrderRequest` | `ConfirmOrderResponse` | The customer's tap on "Pay with UPI" |
| `POST /api/payments/:paymentId/simulate` | `SimulatePaymentRequest` | `SimulatePaymentResponse` | Buttons on the fake UPI screen |
| `GET /api/orders/:orderId?customerId=` | – | `GetOrderResponse` | Poll every 3 s until delivered |
| `GET /api/customers/:customerId` | – | `GetCustomerResponse` | Profile, history, usuals |
| `PATCH /api/customers/:customerId/taste-profile` | `UpdateTasteProfileRequest` | `UpdateTasteProfileResponse` | Customer edits their profile |
| `GET /api/restaurants/:restaurantId` | – | `GetRestaurantResponse` | Detail sheet from a card |
| `GET /api/health` | – | `HealthResponse` | Already built |
| `POST /api/dev/reset` | – | `ResetResponse` | Dev only (404 in production) |

The chat UI turns new `order.timeline` events from polling into tracking bubbles in the
same chat. Tracking text comes from `OrderEvent.message`, written by the service.

### The agent

**Reply shape** (`AgentReply`): `text` always; optional `options` (two `OptionCard`s,
one only when only one thing fits); optional `confirmation` (`ConfirmationCard`);
optional `suggestions` (quick-reply chips); optional `filtered`, the one line saying what
diet or allergies left out (also in `text`). `ChatResponse.mode` says `llm` or `rules`.
When nothing fits, `text` says why and names the closest real option with its quoted total.

**Tools** (each is a thin wrapper over `OrdersService`; the closed list below is the
whole surface, so the agent physically cannot confirm or pay):

| Tool | Input | Output |
|---|---|---|
| `search_menu` | `MenuSearchQuery` minus `customerId` | `DishHit[]` |
| `get_usuals` | `{}` | `Usual[]` |
| `build_cart` | `{ restaurantId, lines: CartLine[] }` | `Cart` + its `Quote` (saves a model call) |
| `quote` | `{ cartId }` | `Quote` (re-price an existing cart) |
| `show_options` | `{ text, options: [{ quoteId, headline, whyThis }], suggestions? }` | ends the turn |
| `place_order` | `{ quoteId }` | `{ orderId, confirmation }`, ends the turn |

`customerId` is injected by the code, never taken from the model.

**Hard rules, enforced in code, not in the prompt:**
1. Diet and allergens from the taste profile are applied inside `searchMenu` and
   re-checked in `buildCart`. The model can tighten them, never loosen them.
2. Every dish, price, fee and ETA on a card is **hydrated from a stored Quote**. The model
   provides only `headline`, `whyThis` and `text`. A quote id that does not exist or is
   expired is dropped. Dish ids not in the catalogue are rejected by `buildCart`.
3. `confirmOrder` and `simulatePayment` are not tools. Only the UI calls them, after a tap.
4. Taps (`choose_option`, `reorder_usual`, `remove_dish`) are handled by code with no model call:
   `choose_option` → `placeOrder(option.quoteId)`; `reorder_usual` → build cart, quote,
   place order → confirmation card; `remove_dish` → re-quote the option without that dish →
   one new option card (never a confirmation), and a `removed_dish` taste signal.
5. Taste learning never touches diet or allergens; only the customer's own edit does.

**Models:** `claude-sonnet-5-5` for the tool loop, `claude-haiku-5-5` for cheap steps
(intent routing, short text). Overridable by `AGENT_MODEL_MAIN` / `AGENT_MODEL_CHEAP`.
Key from `ANTHROPIC_API_KEY`. Implementation notes for Liang:
- Messages API with a manual tool loop (we need code control over every step).
  Cap the loop at 6 model calls per turn.
- `tool_choice: auto` (forced tool choice returns a 400 on Sonnet 5.5); tools with
  `strict: true`; steer to `show_options` / `place_order` in the system prompt.
- Check `stop_reason` before reading content, including `refusal`; enable the
  server-side refusal fallback (`fallbacks: "default"`, beta header) on Sonnet.
- Keep the system prompt and tool list byte-stable so prompt caching works.
- Targets: median agent turn under 4 s, model cost under ₹1 per order (measure from
  `usage`, log per turn).

**Deterministic fallback (required).** When no key is set, `AGENT_MODE=rules`, or the
API call fails, the agent uses `rules.ts`: regex parsing of budget ("under ₹800", "800"),
party size ("for two", "2 people"), spice ("mild", "medium", "spicy"), diet ("veg"),
cuisine words and "usual" / "same as last time", then the same tools in code to pick the
two best options from **different restaurants** that fit the budget (grand total, all
fees in), scored by spice match, likes and distance. Same reply shape. The prototype must
always run without a key, and the main flow tests run in rules mode.

### Seed file (José): `services/orders/seed/restaurants.json`
Exact type: `SeedRestaurantsFile` in `types.ts`. A valid tiny example is
`seed/restaurants.example.json`. Rules:
- `version: 1`, `city: "Bengaluru"`. About 20 restaurants, about 600 dishes.
- Ids: `rst_<kebab-slug>` and `dsh_<kebab-slug>`, dish ids unique across the file.
- `priceRupees` and `packagingFeeRupees` are whole rupees.
- `diet`: `veg | egg | non_veg`. `spiceLevel`: 0 none, 1 mild, 2 medium, 3 hot, 4 very hot.
- `allergens` is required, from the closed list: gluten, dairy, egg, peanut, tree_nut,
  soy, sesame, mustard, fish, shellfish. `[]` means none of these.
- `description`: honest, at most 160 characters. `blurb`: at most 120.
- `photo`: `{ "placeholder": true, "alt": "<what the photo would show>" }`.
- Locations inside Bengaluru, spread so most are within 10 km of the seeded customers
  (Indiranagar, Koramangala, HSR Layout).
- The service validates the file on load and fails loudly with the bad id.

### Testing
- **Werner:** unit tests for the bill invariant, fee and tax rules, diet/allergen
  filtering, quote expiry, the status machine, tracking derivation, seed validation.
- **Liang:** rules-mode tests for the golden flows (dinner for two under ₹800 medium
  spicy; the usual; a veg customer never sees non-veg; an allergy never appears), and the
  50-request eval set run against both modes, reporting accuracy, latency and cost.
- **Guillermo:** one end-to-end script against `npm run dev` in rules mode: message →
  options → tap → confirm → simulate success → delivered. Manual check on a phone-size
  viewport.
- **Carmack:** reviews every PR; `npm run typecheck` (packages and `apps/web`) and
  `npm test` must pass.

## Why
Zero setup means Sahil, Julie's test users and every agent can run it in one command.
One app and two plain packages keep the parallel work independent with one shared
types file as the contract. In-memory storage is the fastest thing that works for fake
data, and the `OrdersService` interface keeps the later swap cheap. The trust rules
(allergens in code, prices from quotes, no pay tool) are enforced by structure, so a
model mistake cannot break them.
