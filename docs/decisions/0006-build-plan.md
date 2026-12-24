# 0006 build plan: round 9 (one question, first plate, confident first pay, first-order funnel)

Owner: Carmack. Branch: `round9/first-order` (stacked on round 8). Implements decision 0006.

## What already exists (reuse, do not rebuild)
- **Setup:** `apps/web/app/chat/setup.tsx` has `AllergyQ` (with "None"), `DietQ`, `DemoList`, `ProfileSheet`. `lib/profile.ts` `createProfile` / `updateProfile` / `setupInfo`. **Bug to kill:** `inputFrom()` sends `allergens: d.allergens ?? []`, and `createCustomer` does `input.allergens ?? []`. Silence becomes "no allergies" in two places today.
- **Reading the first sentence:** `understand()` (`ai/agent/src/language/understand.ts`) already returns `people`, `budgetPaise`, `diet`, `jain`, `vegan`, and `spice` with `source: "said" | "usual"`. "I took:" is a view of that. No new parser.
- **Safe dish test:** `nudge.ts` `dishFits(d, c)` (diet, allergens, Jain, vegan). `slotOf()` gives the IST meal slot. `ready.ts` shows how to price with a fresh quote.
- **Re-rank path:** `editReply` (`edit.ts`) handles `{kind:"cheaper"}` and `{kind:"spice",dir:-1}`. `mergeFollowUp` + `replyForRequest` handles `light: true` (`rules.ts` ~417 filters on the `light` tag and drops `party`). `different` excludes restaurants, not cuisines. Everything goes through `collectHits` -> `planCandidates` -> `quoteTopOptions` -> `capToBudget` -> guard.
- **Seed:** 1,203 dishes and 53 kitchens. 267 dishes are tagged `light`. Every kitchen has `onTimePct` (82 to 97; sample data, decision 0004). Every dish has `ordersThisWeek` (sample).
- **Ready flow:** `/api/customers/:id/ready` -> `readyFor(agent)` -> `ReadyMoment` in `home.tsx`, plus `checkoutLines()` -> bill.
- **Metrics:** `lib/track.ts` `metric()`, `summarizeMetrics()` (pure, tested in `services/orders/test/round8.test.ts`), and the `/metrics` page.

## Settled rules

### 1. The first-timer's customer record and `allergyCheck`
```ts
// Customer gains (additive):
allergyCheck?: { confirmedAt: ISODateTime; via: "setup" | "profile" | "legacy" };
export function allergiesConfirmed(c: Customer): boolean  // = c.allergyCheck !== undefined
```
- **"Said none":** `allergens: []` and `allergyCheck` is set. **"Never asked":** `allergyCheck` is undefined, whatever `allergens` holds.
- `createCustomer` sets `allergyCheck` **only when `input.allergens` is an array**. It no longer defaults to `[]` silently.
- `updateTasteProfile` sets `allergyCheck` (via `profile`) whenever its patch includes `allergens`.
- **First-timer defaults:** `spiceLevel: 2` (medium). No `usualBudgetPerPersonPaise`. Name is "You". Area is `setupInfo().defaultArea` (see risk 1).
- **Diet from the one screen:** a Veg / Jain / Vegan / Eggetarian chip, or none picked, which means `non_veg`. "Nothing, show me food" sends `diet: "non_veg", allergens: []` as an explicit answer.
- **HTTP:** `POST /api/customers` requires `allergens` to be an array; it may be empty. A missing `allergens` returns 400. `area` becomes optional and falls back to `defaultArea`.

### 2. The allergy gate is enforced in code
`buildCart`, `quote`, `placeOrder` and `confirmOrder` throw `OrdersError("allergies_unconfirmed")` (HTTP 409) when `!allergiesConfirmed(c)`. The agent checks first. For an unconfirmed customer it returns no cards, only the question "Anything you can't eat?". `firstPlate` returns null for them.

### 3. Migration (existing saved customers count as confirmed)
- **Seed customers:** `seed.ts` sets `allergyCheck: {via: "legacy"}`.
- **Browser snapshot:** `importState` sets `via: "legacy"` on any customer that has no `allergyCheck`. No VERSION bump.
- **Server restart replay:** the client re-creates the customer from its saved `ProfileInput` (`Chat.tsx` ~403). Old blobs always include an `allergens` array (old `inputFrom`), so they come back confirmed via `setup`. This needs no client change, and Werner tests it.

### 4. Cold-start pick: `firstPlate(orders, customerId, now): FirstPlate | null` (Liang, `ai/agent/src/first.ts`)
**Returns null when:** the customer is unknown or unconfirmed, has any `orderHistory`, or has any placed order. It also returns null if nothing is open.

**Candidates:**
- `dishFits` and `available`.
- The kitchen is open now and in range.
- Course is `main` or `combo`, `serves <= 2`, and `spiceLevel <= profile spice`.
- The kitchen has `onTimePct >= 90`. If no open kitchen reaches 90, take the best open kitchen and make no on-time claim.

**Rank:**
1. Slot tag match (`breakfast` / `dinner` vs `slotOf(now)`).
2. `onTimePct`.
3. Rating.
4. `id` (deterministic).

Price it with a fresh quote. Try up to the top 5 until one quotes.

```ts
export type FirstReasonFact =
  | { kind: "diet"; text: string }                          // "Fits veg" (dish.diet/jain/vegan vs profile)
  | { kind: "allergens"; text: string; avoided: Allergen[] } // "no peanuts" (dish.allergens ∩ profile = ∅)
  | { kind: "price"; text: string; totalPaise: number }      // "₹233 all-in" (= bill.grandTotalPaise)
  | { kind: "eta"; text: string; minutes: number }           // "28 min" (= eta.maxMinutes)
  | { kind: "slot"; text: string; tag: "breakfast" | "dinner" } // "Good for breakfast" (dish.tags)
  | { kind: "popular"; text: string; sample: true };         // "Popular this week (sample data)"; always labelled
export interface FirstPlate {
  restaurant: { id: string; name: string; area: string };
  lines: Array<{ dishId: string; name: string; qty: number; diet: Diet }>;
  quoteId: string; bill: Bill; eta: Eta;
  facts: FirstReasonFact[];
  reason: string;          // facts (minus popular) joined with " · ": "Fits veg · no peanuts · ₹233 all-in · 28 min"
}
// ReadyResponse gains: first?: FirstPlate | null   (computed only when ready is null; one call, one precedence rule)
```
**Contract:** every fact is re-derivable from the dish, profile, quote or kitchen. An eval re-derives each one. No adjectives, no "you'll love". On-time is never stated in the reason; it is only used to choose.

### 5. The tweak contract
`ChatInput` gains `{ type: "tweak"; tweak: "cheaper" | "milder" | "lighter" | "different_cuisine" }`. It never goes through text parsing.

| Tweak | Maps to | Rule |
|---|---|---|
| Cheaper | `editReply` `{kind:"cheaper"}` | The top total must drop. Otherwise say "That's the cheapest that fits" and keep the cards. |
| Milder | `editReply` `{kind:"spice",dir:-1}` | The new max spice is below the old one, and never below 0. |
| Lighter | `mergeFollowUp(last, {light:true})` -> `replyForRequest` | Uses the existing `light` seed tag, excludes `party`. Copy never says calories, only "lighter". |
| Different cuisine | `last` + new `excludeCuisines` (restaurant cuisines of the shown cards) | New `ParsedRequest.excludeCuisines` is honoured in `collectHits`. |

`AgentReply` gains `tweaks?: Tweak[]`. It is set on option replies while the customer has no order history, and lists only the tweaks that can still change something. Taste signals stay as today (cheaper, less_spicy), visible and undoable. **"Lighter" data:** the tag exists and is mostly right. Werner adds a seed-lint rule: `light` excludes `party`, `serves > 2` and names containing "fried". He fixes the handful that fail (for example "Mezze Box for Four" and "Jain Fried Rice").

"Something else" on the hero sends `{ type: "first_picks", excludeDishId }`. The agent plans an empty request for the current slot with the profile and returns a ranked list plus `tweaks`.

### 6. How "I took:" works
```ts
export interface TookLine {
  text: string;                       // "I took: veg · under ₹500 · mild · for 2"
  fields: { diet?: DietChoice; budgetPaise?: number; spice?: SpiceLevel; people?: number };
  save: { diet?: DietChoice; spiceLevel?: SpiceLevel; usualBudgetPerPersonPaise?: number }; // what accept saves
}
// AgentReply gains: took?: TookLine
// ChatInput gains: { type: "took"; fields: TookLine["fields"] }   (Edit -> Done)
```
**When it shows:** on the first order turn of a conversation, for a customer with no history, when at least one field came from the text (`spice.source === "said"`, a budget, a diet or a party size).

**What it never contains:**
- Allergens. "no peanuts" still filters this request, as today, and shows in `filtered`, but it never appears in `took` and is never saved.
- A diet looser than the profile.

**Edit:** opens a small sheet with the four fields. Diet chips are limited to the profile diet or stricter. Done sends `{type:"took"}`, and the agent re-runs the last request with those fields overriding. No text parse is involved.

**Save only on accept:** when the customer checks out a card from a reply that carried `took`, the client calls `profileApi.update(customerId, took.save)` with the latest `took`. Budget is saved per person. Party size is never saved. If the customer never accepts, nothing is saved.

### 7. Confident first pay (server builds the facts)
`ConfirmationCard` gains `firstBill?: { allIn: string; allergies: string; promise: string }`. It is set by `placeOrder` only when the customer has no history and no paid order.
- `allIn` is asserted: `bill.grandTotalPaise` equals the sum of its parts.
- `allergies` is "Allergies checked: peanuts ✓" only after re-checking every line against `tasteProfile.allergens`. With none it reads "You told us: nothing to avoid".
- `promise` is the existing report-issue credit.

`Order` / `ConfirmOrderResponse` gain `firstOrder: boolean`.

### 8. Funnel events (device only; `MetricEvent` additions)
```ts
| { type: "setup_shown" }
| { type: "setup_done"; answer: "nothing" | "chose"; allergenCount: number }   // counts only, no allergen names
| { type: "first_food_shown"; via: "hero" | "chat" }
| { type: "first_pick_accepted"; source: "chat" | "ready" | "nudge" | "hero" | "first_picks" }  // widened
| { type: "tweak_used"; tweak: Tweak | "took_edit" }
| { type: "bill_opened"; first: boolean }
| { type: "paid"; ...; firstOrder?: boolean; msFromFirstOpen?: number }        // widened
```
`track.ts` stores `nw.firstOpenAt` at `setup_shown`.

`FirstOrderFunnel` in `MetricsSummary.funnel` holds:
- the count at each of the 6 steps (setup shown, answered, first food shown, pick taken, first bill opened, first paid). `tweak_used` is optional, so it is a side count (`tweaksUsed`), not a step (Carmack review: as a step it broke the step-to-step drop);
- the step-to-step drop %;
- `newToFirstPaidPct` = paid(firstOrder) / setup_shown;
- `medianSecondsToFirstPaid` (from `msFromFirstOpen`).

## Ownership

### Werner: `services/orders/**`, `apps/web/lib/**`, `apps/web/app/api/**`
1. **Day 0, first commit:** `types.ts` gets every type above (`allergyCheck`, `FirstPlate`, `FirstReasonFact`, `Tweak`, `TookLine`, the new `ChatInput` variants, `AgentReply.took/tweaks`, `ReadyResponse.first`, `firstBill`, `firstOrder`, metric events, `FirstOrderFunnel`) and the `allergies_unconfirmed` error code. Tell Steve when it lands.
2. `service.ts`:
   - `allergiesConfirmed` and the gate in four places;
   - `createCustomer` with no silent default;
   - `updateTasteProfile` sets the check;
   - `importState` legacy migration;
   - `firstBill` and `firstOrder`.
   
   `seed.ts`: legacy check on seed customers. Seed-lint for `light`, plus the seed fixes.
3. `lib/profile.ts`: `allergens` required on create, `area` optional, `defaultArea` in `SetupResponse` (the area whose centre has the most kitchens in range).
4. `lib/server/ready.ts` + `/ready` route + browser backend: return `{ready, first}` (`first` calls `agent.firstPlate` only when `ready` is null). `http.ts` and the browser status map: `allergies_unconfirmed` -> 409. Pass the `tweak`, `took` and `first_picks` inputs through `/api/chat` validation.
5. `lib/track.ts`: new events, `firstOpenAt`, and the `funnel` in `summarizeMetrics`.
6. **Tests:** `services/orders/test/round9.test.ts`.
   - **Silence test:** `createCustomer` without `allergens` -> `buildCart`, `quote`, `placeOrder` and `confirmOrder` all throw `allergies_unconfirmed`. `POST /api/customers` without `allergens` -> 400. With `[]`, it passes.
   - Old snapshot -> confirmed. Seed customers confirmed. Old saved input replay -> confirmed.
   - `firstBill` only on the first order, and its allergy line equals the profile.
   - Payment amount equals the shown total.
   - `firstOrder` is true once only.
   - Funnel math on fixed events.
   - The lint rule.

### Liang: `ai/agent/**`
1. `src/first.ts`: `firstPlate` and its facts. Expose `agent.firstPlate()`.
2. Tweaks: the `tweak` input, `excludeCuisines` in `collectHits`, and `reply.tweaks`.
3. `took`: build from `understand()`, plus the `took` input re-run.
4. `first_picks` input.
5. The unconfirmed-allergy reply (question only).
6. **Tests:** `test/round9.test.ts`.
   - Every fact re-derives.
   - `popular` always carries "(sample data)".
   - Ready wins over the first plate.
   - Property test: every tweak sequence of length 3 (64 runs) for a peanut + Jain customer never shows an unsafe dish.
   - `took` never holds allergens or a looser diet.
7. **Evals:** new `evals/round9.jsonl` + `--set round9`.
   - Veg at 13:00; peanut allergy; Jain; vegan.
   - 08:00 breakfast tag; 02:00 -> null.
   - Each tweak's rule.
   - "veg biryani for 2 under 600, not too spicy" -> took `{veg, ₹600, mild, 2}`.
   - "no peanuts" -> no allergen in took.
   - "chicken" with a veg profile -> no diet in took.
   - Unconfirmed -> no cards.
   
   All existing sets must not drop.

### Guillermo: `apps/web/app/chat/**`, `apps/web/app/metrics/**`, `apps/web/test/**`
1. `setup.tsx`: `FirstRunSetup` becomes one screen. Diet chips plus allergy chips. The pinned button reads "Nothing, show me food" when nothing is picked and "Show me food" otherwise. It is never enabled by silence, and `allergens` is only sent explicitly. Remove the name, spice, area and budget steps from the first run (`ProfileSheet` keeps them). "Try the demo profile" moves into You, reusing `DemoList`.
2. `home.tsx`: `FirstPlateMoment`, styled like `ReadyMoment`. It shows the dish, the bill total and the ETA, `reason`, and any `popular` fact in caption with its label. "Yes, this one" calls `checkoutLines(..., "first_plate")`. "Something else" sends `first_picks`. Ready wins.
3. `results.tsx`: tweak chips from `reply.tweaks`, plus the "I took:" line with an Edit sheet. Save on accept as in §6.
4. Bill (`Chat.tsx` / `trust.tsx`): the three `firstBill` lines, shown verbatim. Show "To: {area} · Change" on the first bill.
5. `metric()` at the 7 points. `/metrics`: a funnel table, drop per step, new -> first paid %, and median seconds.
6. **Tests:** `apps/web/test/e2e.test.ts` (Playwright).
   - The button stays disabled until the customer answers.
   - "Nothing" -> hero appears with a quote total.
   - Each tweak changes the cards.
   - The took Edit re-runs, and nothing is saved before accept.
   - The first bill shows 3 lines, and a second order shows none.
   - No paid state without the Pay tap.
   - The demo profile is reachable from You.

## Rules that must hold in code (each has a test)
1. **Silence never equals "no allergies":** service gate + HTTP 400 + UI button state. (Werner, Guillermo)
2. **Allergies are never read from text into the profile:** `took` has no allergen field, and only `took.save` is saved. (Liang)
3. **Every reason fact is checkable; sample data is labelled.** (Liang eval)
4. **Tweaks reuse the safety path; no tweak relaxes diet or allergies.** (Liang property test)
5. **Totals come only from quotes, and paying still needs a tap.** (Guillermo e2e, Werner)

## Integration order
1. Werner: `types.ts` contract (day 0).
2. In parallel: Werner's service and routes, Liang's agent, Guillermo's UI against stubs.
3. Werner wires `first` to `agent.firstPlate` once it is exported.
4. **Carmack review:**
   - `npm test`
   - `npm run typecheck`
   - all eval sets plus round9
   - e2e
   - static Pages build (the browser backend must hold the gate too)

## Carmack review fixes (round 9)
- `OrdersService.hasPaidOrder(customerId)`: true for any paid order, whatever its status. A paid first order now ends the first plate.
- Real-service evals pin the service clock to the case time (they used the wall clock for opening hours). The first-plate grader checks Steve's rule against an independent oracle: never an empty home while a safe dish quotes; 45 min or less when any safe dish makes it; the meal-slot preference only when a slot dish is that fast.
- "(nothing mild fits)" shows only when no card fits the asked spice. Grader and Claude rewrite treat it as an absence and reject any spice word below the mildest card.
- Snapshots carry `allergyAware`: only pre-round-9 snapshots migrate as legacy-confirmed. "Edit profile" no longer sends `[]` for a customer who never answered. The You panel says "Not answered yet" instead of "None set". The first plate shows "To:" only with the customer's own area.

## Risks and calls for Steve
1. **Area.** One question means we no longer ask where to deliver. **My call:** default to `defaultArea`, show "To: Indiranagar · Change" on the hero and the first bill, and make Change open the area list. It needs Jony's sign-off; the alternative is a second screen.
2. **Saving on accept.** The client makes a second call after checkout. If it fails, we lose a default but no safety. That is acceptable.
3. **"Lighter" rests on a seed tag, not nutrition data.** The copy must never claim calories.
4. **On-time is sample data.** We use it only to choose a kitchen, never as a claim.
5. **Unconfirmed customers break any caller that skips setup.** Deep links and the old `?customer=` path must route to the question; e2e covers this.
