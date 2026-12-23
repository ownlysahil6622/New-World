# 0003 — Round 4: the ten improvements

- **Date:** 2026-12-24 · **Decided by:** Steve · **Branch:** round4/ten-improvements

## Context

Sahil rated round 2 a 1/10 ("not getting options to do anything"). Round 3 added setup, Browse, a cart and
feedback. Steve's live test of round 3 found the agent still says things the card contradicts, and the app still
stops caring about you once you pay. Sahil asked for the ten things that make this a 2030 app, built now, no questions.

## The test for every item

What does the customer feel, and why is it better than ordering today?

## The ten

| # | Improvement | What the customer feels | Owner |
|---|---|---|---|
| 1 | **Honest replies.** The sentence always matches the card: spice, count, people, budget. | "It says what it does." | Liang |
| 2 | **You get what you asked for.** "Chicken biryani for two" means two chicken biryanis. Mixed only when asked, or when a group has a veg eater. | "It listened." | Liang |
| 3 | **Change it by talking.** "Spicier", "cheaper", "add a drink", "no naan", "one more", "the second one", "make it for three" edit the last cart instead of starting over. | "Like talking to a friend at the counter." | Liang |
| 4 | **Why this, in one line,** on every option, from facts only (your usual, matches your spice, fastest, under budget, top rated). | "I trust it." | Liang (data), Guillermo (show it) |
| 5 | **Live tracking that feels alive.** A full-screen tracker: a moving rider on a simple map, a minute countdown, the rider's name, and an alert plus buzz when food is at the door. | "I know exactly where my food is." | Werner (data), Guillermo |
| 6 | **Fix it in one tap.** After delivery: "Something wrong?" → pick what → instant credit, no chat with an agent, no waiting. Credit comes off the next bill automatically. | "They had my back." | Werner (rules), Guillermo |
| 7 | **Dish details.** Tap any dish: what it is, serves how many, spice, diet, allergens, Add. | "No surprises." | Guillermo |
| 8 | **Home that knows the moment.** No blank screen. Breakfast, lunch, snack or dinner ideas by time of day; "Order again" one tap when you have history. | "It's ready before I am." | Guillermo |
| 9 | **Food that looks like food.** New dish art: colour, layers, garnish, not blank squares. | "I'm hungry." | Jony |
| 10 | **Follows your phone.** Dark mode at night by the phone's setting, and bigger text if the phone asks for it. | "It feels native." | Guillermo |

## Said no to (this round)

Group ordering and split bills, real maps, real photos, Kannada UI, subscriptions, loyalty points. Each is a round
of its own; none fixes what Sahil felt.

## Contract between Werner and Guillermo (items 5 and 6)

In `apps/web/lib/api.ts`, Werner adds `supportApi` (works in both server and browser builds):

```ts
type IssueKind = "missing_item" | "wrong_item" | "spilled" | "quality" | "late";
supportApi.report(customerId, orderId, kind: IssueKind, note?: string)
  => Promise<{ creditPaise: number; message: string; walletPaise: number }>
supportApi.wallet(customerId)
  => Promise<{ balancePaise: number; entries: { at: string; amountPaise: number; reason: string; orderId?: string }[] }>
```

- Only a **delivered** order, only **once** per order, only the order's own customer. Errors: `not_delivered`,
  `already_reported`, `not_found`.
- Credit rules (simple, generous, in code): missing or wrong item, spilled or quality → **50% of the item total**;
  late → **the delivery fee + ₹50**. Never more than the grand total paid.
- `Bill` gains optional `creditPaise` (credit used). Quotes apply the wallet balance automatically, up to the grand
  total, and the grand total is after credit. The bill card shows "Credit used −₹X" when it is above 0. Wallet
  is spent only when an order is paid.
- `Order` gains `trackPoints`-free tracking: Guillermo derives the rider's position from the timeline and ETA; Werner
  adds `rider.phoneMasked` ("+91 9•••• ••321", fake) and `deliveredAt?` to `Order`.
</content>
</invoke>
<invoke name="mcp__ccd_turn__update_plan">
<parameter name="advance">true
## Later calls (Steve, after Carmack's review)

- **Budget with credit = what you pay.** "Under ₹500" with ₹300 credit can show an ₹800 meal that costs you ₹500.
  The card says "₹300 credit off", so nothing is hidden. The money is the customer's; their budget is their cash.
- **A bill fully covered by credit** says "Place order · paid by credit" and skips the UPI screen. Never "Pay ₹0".
- **Veg dishes are never drawn with meat or fish**, whatever the dish name says.
