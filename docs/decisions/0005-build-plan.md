# 0005 build plan — round 8 (ready reorder, door moment + taste notes, small groups, local metrics)

Owner: Carmack. Branch: `round8/next-three`. Implements decision 0005.

## What already exists (reuse, do not rebuild)
- **Pattern + fresh quote:** `ai/agent/src/nudge.ts` `proactiveNudge()` already finds usuals, re-checks diet/allergens/availability (`stillSafe`), checks opening hours and prices with a real quote. `Nudge` type, `/api/customers/:id/nudge`, `ProactiveCard` in `home.tsx`.
- **Reorder to bill:** `Chat.tsx` `orderAgain()` -> `checkoutLines()` -> `shopApi.checkout` (fresh quote -> `placeOrder` -> confirmation card). Service `buildCart` already rejects diet/allergen conflicts and `confirmOrder` re-checks.
- **Learned panel:** `lib/server/learned.ts` + `learned.tsx`. **Taste learning:** `services/orders/src/taste.ts`.
- **Delivered surface:** `Chat.tsx` tracking message has `rated?: "good" | "not_great"` ("How was it?"). Replace it with the door moment.
- **Something's wrong:** `report.tsx` + `supportApi.report` (one-tap credit).
- **Groups:** `rules.ts` `ParsedRequest.parts: GroupPart[]` and the planner's per-part filtering already exist. Missing: who each dish is for, 2-6 cap, and a hard gate.
- **Local log:** `lib/track.ts` (localStorage, off switch, report). Metrics extend it.

## Shared contract (Werner lands first, in `services/orders/src/types.ts`)

```ts
// ---------- Round 8: ready when you open ----------
export interface ReadyReorder {
  kind: "usual" | "closed_fallback";
  usualId?: string;                       // set when kind = "usual"
  restaurant: { id: string; name: string; area: string };
  lines: Array<{ dishId: string; name: string; qty: number; diet: Diet }>;
  quoteId: string;                        // fresh quote made for this response
  bill: Bill;                             // every number shown comes from here
  eta: Eta;
  reason: string;                         // "You've ordered this 3 times · most often on Fridays"
  /** Loved note behind it, when there is one: "You loved this on 12 Dec". */
  lovedLine?: string;
  changed?: string;                       // "₹20 more than last time" | "Paneer tikka is off the menu, swapped for…"
  lastTotalPaise?: number;                // pre-credit total last time
  /** kind = "closed_fallback": why the usual is not offered. */
  closed?: { usualName: string; restaurantName: string; line: string }; // "Meghana's is closed now. Closest safe match:"
}
export interface ReadyResponse { ready: ReadyReorder | null }   // GET /api/customers/:id/ready[?now=]

// ---------- Round 8: door moment + taste notes ----------
export type NotForMeReason = "too_spicy" | "too_bland" | "too_oily" | "too_small";
export type DoorAnswer =
  | { kind: "loved" }
  | { kind: "not_for_me"; reason?: NotForMeReason }
  | { kind: "something_wrong" };          // UI opens the existing report flow; no note is made
export interface DoorAnswerRequest { customerId: string; answer: DoorAnswer }   // POST /api/orders/:id/door
export interface DoorAnswerResponse { note?: TasteNote; message: string }
// errors: not_delivered, already_reported (answered once per order), not_found

export interface TasteNote {
  id: string;                             // "tn_..."
  kind: "loved" | "notForMe";
  reason?: NotForMeReason;                // notForMe only
  dishId: string;                         // the order's main dish
  restaurantId: string;
  createdAt: ISODateTime;
  source: { type: "door"; orderId: string };
}
export interface TasteNotesResponse { notes: TasteNote[] }      // GET /api/customers/:id/notes, newest first
// DELETE /api/customers/:id/notes/:noteId -> TasteNotesResponse

// Order gains: doorAnswer?: { kind: DoorAnswer["kind"]; at: ISODateTime };  minutesEarly?: number (neg = late)
// OrderHistoryEntry gains: creditPaise?: number   (so "what changed" compares pre-credit totals)

// ---------- Round 8: small groups ----------
export interface GroupDiner { label: string; count: number; diet?: "veg" | "non_veg"; jain?: boolean; vegan?: boolean }
export interface GroupRequest {
  size: number;                           // 2..6, enforced
  diners: GroupDiner[];                   // "one is veg" -> [{label:"1 veg",count:1,diet:"veg"},{label:"3 others",count:3}]
  budgetPaise?: number;                   // whole group, checked against bill.grandTotalPaise
}
export interface GroupAssignment { dishId: string; qty: number; forLabel: string; checks: MatchCheck[] }
// OptionCard gains: group?: { size: number; diners: GroupDiner[]; assignments: GroupAssignment[] }
// ConfirmationCard gains: group?: same shape (carried from the chosen card)

// ---------- Round 8: local metrics (device only) ----------
export type MetricEvent =
  | { type: "first_message" }
  | { type: "first_pick_accepted"; source: "chat" | "ready" | "nudge" }
  | { type: "paid"; source: string; msFromFirstMessage?: number; totalPaise: number }
  | { type: "reorder"; via: "ready" | "fallback" | "orders_list" | "delivered" }
  | { type: "door_answer"; kind: DoorAnswer["kind"]; reason?: NotForMeReason };
export interface MetricsSummary {
  medianSecondsToOrder?: number;          // target < 60
  firstPickAcceptedPct?: number;          // target >= 50
  reorderWithin30dPct?: number;           // target >= 40 (this phone)
  counts: Record<MetricEvent["type"], number>;
}
// OrdersService gains: getTasteNotes(customerId), deleteTasteNote(customerId, noteId),
// answerDoor(customerId, orderId, answer): DoorAnswerResponse, checkGroupCart(...) (below).
```

## Werner — `services/orders/**`, `apps/web/lib/**`, `apps/web/app/api/**`
- `types.ts`: the block above, first commit. Notify the others when it is in.
- `service.ts`: notes store (in snapshot, so the browser build persists it); `answerDoor` (only `delivered`, once per order; `loved`/`not_for_me` makes a note; `something_wrong` records the answer only); `getTasteNotes`, `deleteTasteNote`; `minutesEarly` on delivery; `creditPaise` on history.
- New `services/orders/src/group.ts`: `checkGroupCart(customerId, lines, group): MatchCheck[]` — throws `bad_request` if size outside 2-6 or veg diners' assigned dish not `veg` (Jain/vegan likewise); profile allergens on every dish; budget vs quote total. Single source of truth; the agent calls it.
- Routes + browser backend: `/ready` (calls `agent.ready`), `/notes`, `/notes/:id`, `/orders/:id/door`. `lib/api.ts`: `api2030.ready/notes/deleteNote/door`. `learned.ts`: `LearnedProfile.notes`.
- `lib/track.ts`: `metric(e: MetricEvent)` on the same store + off switch; `metricsSummary()`.
- Tests: `services/orders/test/round8.test.ts` — door twice -> `already_reported`; not delivered -> error; delete removes; snapshot round-trip keeps notes; `checkGroupCart` rejects a non-veg dish for a veg diner, size 7, allergen; notes never change `tasteProfile.diet/allergens`.

## Liang — `ai/agent/**`
- New `src/ready.ts` `readyReorder(orders, customerId, now)`: reuse nudge helpers (export `stillSafe`, `openAt`, `key`). Rule: same lines ordered >= 2 times (not slot-gated), skip if a `notForMe` note on the main dish, re-check diet/allergens/Jain/vegan via the service, fresh quote. Closed or unavailable -> closest safe match at another open place (same dish form/cuisine via planner), `kind: "closed_fallback"`. `changed` from pre-credit totals. Expose `agent.ready()`.
- Notes in ranking (`trust.ts`, `rules.ts`, `guard.ts`): read `orders.getTasteNotes` every turn (deleted note stops counting next message). Applied **after** `collectHits` safety filtering: `notForMe` dish removed from picks unless named exactly; `too_spicy` lowers spice target by 1 (never raises max); `loved` -> `match.reason` "You loved this on 12 Dec" inside the existing History part (no new points).
- Groups: carry `forLabel` from each part through `Candidate` to `OptionCard.group`; cap 2-6 (ask back otherwise); **remove the fallback that drops `parts`** (`rules.ts` ~line 1136) when any part has a diet/Jain/vegan need — say "nothing fits" instead; call `checkGroupCart` before showing a card; trust checks per diner.
- Tests/evals: `test/round8.test.ts`; new `evals/round8.jsonl` (+ `--set round8`): loved-but-now-allergen never shown; notForMe dropped; deleted note stops counting; "dinner for 4, one is veg, under 1200" -> veg dish assigned to the veg diner, total <= ₹1,200 from quote; 7 people -> question; ready on closed kitchen -> fallback safe. All existing sets must not drop.

## Guillermo — `apps/web/app/chat/**`, new `apps/web/app/metrics/page.tsx`
- Home (`home.tsx`, `Chat.tsx`): when `ready` exists, open on it: dish, all-in price from `bill`, ETA, `reason`, `changed`, pinned "Order again · ₹X" (-> existing `checkoutLines` -> bill; pay is still the Pay tap) and "Something else". No ready -> today's home. Ready replaces the nudge card when both exist.
- Door moment (new `door.tsx`): replaces "How was it?". "Delivered · N min early/late", Loved it / Not for me (+ optional reason chips) / Something's wrong (-> `ReportIssue`). Then "Order again" on the delivered screen.
- `learned.tsx`: "What I've learned" notes list with source + date + Delete.
- Groups: `trust.tsx`/`results.tsx` show "For: 1 veg" per dish and each check.
- `metric()` calls at the five points; hidden `/metrics` page renders `metricsSummary()` vs targets.
- Tests: Playwright e2e in `apps/web/test`: ready -> Order again -> bill shows quote total -> no paid state without Pay tap; door -> note appears -> delete; group card labels.

## Rules that must hold in code (each has a test)
1. Notes never relax diet/allergy: applied only after safety filters; service `buildCart`/`confirmOrder` still reject. (Werner + Liang tests)
2. Reorder re-checks diet/allergens and uses a fresh quote: `readyReorder` quotes per call; `checkout` re-quotes. (Liang)
3. Veg diners get only veg dishes: `checkGroupCart` gate + no parts-dropping fallback. (Werner + Liang)
4. Total only from the quote: UI shows `bill.grandTotalPaise` only; money guard unchanged. (Guillermo + Liang)
5. Paying needs a tap: nothing calls `confirmOrder` except the Pay button. (Guillermo e2e)

## Integration order
1. Werner: `types.ts` contract (day 0, first commit). Others code against it immediately.
2. In parallel: Werner service/routes; Liang ready/notes/groups; Guillermo UI against stubbed responses.
3. Werner wires `/ready` to `agent.ready` once Liang exports it.
4. Carmack review: `npm test`, `npm run typecheck`, all eval sets, e2e, static build.

## Risks
- **Planner group fallback** silently drops parts today — the biggest safety hole for feature 3.
- **Two reorder surfaces** (nudge and ready) can disagree. Ready wins; nudge stays only when ready is null.
- **Browser state version**: notes go inside the orders snapshot; `importState` must default `notes: []` for old blobs (no VERSION bump).
- **Creepiness** (Julie's test): reason line must be true and checkable.
