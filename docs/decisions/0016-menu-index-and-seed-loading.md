# 0016 Menu index and seed loading at 12k dishes

Status: decided (round 22). Owner: Carmack. Approved plan: Steve.

## Context

Round 22 took the seed from about 4k to 12,203 dishes in 148 kitchens. Two things broke:

- **Turn time.** Every `searchMenu` scanned the whole catalogue and deep-copied every hit. Sam measured
  copying alone at about 23% of a turn. The 12k benchmark gave warm p95 263 ms.
- **First load.** The seed was bundled into the page JS as one string: a 7.07 MB / 880 KB gz chunk.
  All JS went to 1,159 KB gz, and the service worker precached the whole chunk at install.

## Decision

1. **Index the menu once per seed** (`services/orders/src/menu-index.ts`). We keep posting lists by search
   word, kind, course, kitchen and dish-name word. `searchMenu`, `countMenu`, `lookupDish` and
   `listRestaurantCards` look up candidates in these lists instead of scanning. Validation, dishes and the
   index are cached per seed object, so `reset()` and a second service cost about 0.5 ms.
2. **Frozen shared dishes, no copies.** Each `Dish` is deep-frozen at load and handed out as is. A caller
   that tries to change one gets a TypeError, so the store still cannot be changed. Kitchens stay copied,
   because `setKitchenClosed` changes them. `listRestaurants` returns frozen kitchen snapshots that are
   rebuilt only when a kitchen's hours change.
3. **A per-rule-set fit view.** One byte per dish says whether this customer may eat it right now (open,
   in range, available, diet, allergens, Jain, vegan). The view is reused across the many searches in one
   turn. Its key includes the minute, the address and the rules. `reset`, `importState` and
   `setKitchenClosed` throw it away.
4. **The static build fetches the menu as JSON.** The browser imports `@newworld/orders/core`, which has
   no restaurant seed. `scripts/build-pages.mjs` validates the seed and writes
   `seed/menu.<hash>.json` without default fields (`available: true`, `jain: false`, the placeholder
   photo). It checks that the slim file round-trips exactly (`slim.ts`). The page fetches the file and
   puts the defaults back. The service validates it again in the page.
5. **Service worker.** The menu is not in the install precache. The worker caches the menu the first
   time the page fetches it, and adds it once after activate (normally from the HTTP cache, so there is
   no second download). The worker registers after page load and the first menu download, so its install
   never competes with the first visit. The build also fails if it finds anything that looks like a secret.

## Why

It is the boring version: arrays and Maps, no new dependency. A test (`round22-index.test.ts`) checks that
the answers are exactly what the old scan gave, over 42 query and customer pairs. The numbers are in the
round 22 report.

## Not done (on purpose)

- Splitting the menu into a slim index plus per-kitchen detail. The assistant's search reads
  descriptions, so the first answer needs them anyway. Descriptions are 186 KB of the 575 KB gz.
- A columnar JSON layout: it saves only 7% gz and adds a format to maintain.
- Preloading the menu from the HTML head. We measured it and it gave no gain, because the first visit is
  limited by bandwidth.
