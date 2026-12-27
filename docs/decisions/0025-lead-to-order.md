# 0025 — Lead to the order, and real Indian prices

**Date:** 2026-12-27 · **Decided by:** Steve, from Sahil's own test of the live app

## Context

Sahil tried to order a veg paneer burger, rated 4+, under ₹200, less spicy, for himself. He
never got there. The app:

- asked "Shall I open the bill?" on every turn;
- never repeated back that a pick met all his asks;
- made up "for two";
- dropped his asks when he raised the budget;
- answered "show me" with "that's outside my kitchen";
- jumped to noodles and dosa.

His words: it "keeps me in the loop, not leading me".

Prices were also off for India. Burgers had a median of ₹250. Sahil's numbers are an average
order of about ₹200, and burgers from ₹49 to ~₹500, mostly ₹100–220.

## Decision

1. **Not pushy.** Offer, don't push: "Would you like to order the X, or shall I suggest
   something else?" The bill opens only after a yes.
2. **Repeat back every ask met** in one short line. If one isn't met, say which.
3. **Asks persist.** Dish, ingredient, diet, rating, budget and spice stay until the customer
   changes them. No jumping to another category while a dish ask is open.
4. **Lead, don't loop.** When nothing fits, show the closest card right away, with how far off
   it is. "That one's fine" orders it.
5. **"Show me" always shows the card.** A question about the card is answered for that card.
6. **The party is 1 unless the customer says otherwise.**
7. **Budget means food price.** "Under ₹200" matches the item total, the way Indian menus are
   read. The reply shows both prices ("₹159, ₹209 all in"), and the bill shows every fee.
8. **Real price brackets** per category (docs/design/0022), applied to all ~1.1 lakh dishes.
   Prices only; allergens, diet and ids are untouched.

## Why

The job is to get the customer to food they'll enjoy, with the fewest turns, and without
pressure. Repeating the asks back builds trust. Keeping them saves typing. Showing the closest
match turns a dead end into a choice. Matching budget on food price fits how people in India
think about "a ₹200 burger", and the all-in total stays visible, so nothing is hidden.
