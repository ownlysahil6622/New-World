# 0033 — Genie round 37: one path for every request

Date: 2026-12-30. Decided by Steve after Carmack's root-cause analysis. Sahil's brief replaces all earlier ones.

## Root cause (Carmack, proven by trace)
1. Two systems: round 36 answered only some intents, and only if it had also answered the previous turn.
   Everything else fell to the old chain (about 20 layers plus 11 rewriting passes). Once a turn went old, the rest of
   the chat stayed old. "A thali" fresh → new path (₹228); "a thali" after "I want lunch" → old path (₹323).
2. The phone swapped from a 12k-dish menu to a 112k-dish menu partway through a chat, when idle.
3. The on-phone reader was cut off by a 150 ms timer, and its result changed the route.
4. State leaked: old chats were restored from storage (version never bumped), and "start fresh" reset only part of the state.
5. Old builds kept running: the service worker never reloaded the page after an update.
6. Ranking put popularity before rating, and there was no default 4+ rating.

## Decisions
1. **One pipeline** (`ai/agent/src/r37/`): understand → state → filter → rank → reply → verify. Every text turn that is
   not safety or ordering goes through it. No fallthrough. The old search/browse/recommend/more code and its templates
   are deleted, not patched.
2. **Kept untouched:** allergy and safety checks, scope/injection, quantity, order confirmation, address, cancel,
   payment sheet and "say pay or tap pay", the PIN flow, the reader for yes/pick.
3. **Understanding is code only.** The reader stays out of search; it only helps read yes and picks.
4. **One menu per chat.** The phone loads the full menu before the first Genie turn and never swaps mid-chat.
5. **Prices = the total payable.** Default minimum rating 4; lower only when asked or when nothing else matches, and said aloud.
6. **Ranking:** fit to the request, then rating, popularity, price, delivery time, then dish id.
7. **Deterministic:** same state + same time = same results. Wording varies by turn number, not chance.
8. **Turned-down dishes still stay hidden** (round 22 rule); they count as part of the state and show in the debug view.
9. **Every session starts fresh:** old chats saved by earlier builds are dropped; "start over" clears the whole request.
10. **The phone always runs the latest build:** the page reloads once when a new build takes over; `?debug=1` shows the build, menu size and last intent.
11. **Speech:** one place speaks; prices as "144 rupees"; never an empty reply.
12. **The unused Claude (API key) path is left alone**, switched off; it is not part of the search path.
13. **Opening choices unchanged** until Sahil picks (docs/design/genie-r37-mood-sets.md).

## Rulings made during the round (Steve)
- **Named kinds:** a dish named by kind ("seekh kebab", "paneer tikka", "plain dosa", "hakka noodles", "paneer butter masala")
  is its own dish. Genie widens only when that kind runs out, and asks first.
- **Kinds that count together:**
  - A wrap counts as a roll.
  - Ravioli and mac count as pasta.
  - Fish Fry Meals counts as a thali, never for a veg customer.
  - Excluding a kind excludes the menu's kind; tikkas count as kebabs.
- **Picking a dish:**
  - A bare yes or "order it" with 2 or more cards gets "which one?".
  - Ordinals ("the first one") pick directly.
  - "Order it" with category chips on screen asks which dish.
- **Memory:** "Forget that" clears the request; "actually make it X" keeps the filters.
- **Over budget:** a bill the customer knowingly accepts after Genie said it's over budget is allowed.
- **Party size** carries through to the bill, with portions taken from the menu's "serves" value.
- **No silent swap:** a new restriction that drops an open bill names the dish and the reason.

## Kept
- Not this, undo, ordinals, card questions, multi-item exact orders, add at confirm, quantity
- Start fresh, keeping diet and allergies
- Allergen lines on each card
- "N more", capped at 6
- Vrat as a diet
- Reorder and "the usual"
- A kitchen by name, and "from there"
- Disliked ingredients
- Sold-out wording
- The no-rice and no-wheat lines

## Cut
- Multi-dish meal cards and group carts
- Notes on the main card
- Offers
- Reviews

Report: `docs/r37-report.md`.
