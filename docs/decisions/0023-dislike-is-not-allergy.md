# 0023 — A dislike is not an allergy

**Date:** 2026-12-27 · **Decided by:** Steve · **Round:** 28

## Context

In the simulated-customer test (docs/research/0013), "no paneer" was turned into a dairy
allergy. That quietly hid every dairy dish, and one customer ended up with a ₹1,001 bibimbap.
People say "no X" all the time because they don't like X, not because X will hurt them.

## Options

1. Keep treating any "no X" as an allergy. It's the safest on paper, but the results feel wrong
   and people lose good choices.
2. Split the two cases. A dislike leaves out that food. Allergy or can't-eat wording bans the
   whole allergen group.

## Decision

Option 2.

- **Dislike** ("no paneer", "without cheese", "mushroom nahi chahiye", "I can't stand X"): the
  food is left out properly. That means by name and by the dish's description or ingredient
  data, so "no cheese" also drops a Margherita. It is never called an allergy, and it does not
  ban the whole dairy group.
- **Restriction** ("allergic", "allergy hai", "can't eat", "nahi kha sakta/sakti", "don't eat",
  "lactose", "dairy"): a full allergen ban, as before. It holds in English and Hindi.
- Diet and allergens still only ever tighten during a chat.

## Why

People should get food that fits what they meant. A wrongly invented allergy is a quiet failure
that people notice ("why is everything weird?"). A missed real allergy is a safety failure. So
anything that sounds medical or like "can't" stays strict, and plain dislikes stay narrow.
Carmack's review caught that the first version had dropped the Hindi "can't eat" forms; that
was fixed before merge.
