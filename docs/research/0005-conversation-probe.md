# 0005 — Conversation probe (round 15)

Steve, 2026-12-25. Sahil: "I'm not able to do a proper conversation with it… make sure it understands even more…
apart from food, it should not take any other questions."

Method: 15 scripted conversations (63 turns) against the rules engine, real Koramangala menu, clock pinned
to Wed 19:30, demo customer Ananya (veg, peanut allergy). Script: `ai/agent/test/zz-probe.ts` (not a test;
run with `CONVS='[["hi","..."]]' node --experimental-strip-types ai/agent/test/zz-probe.ts`).

## What broke (grouped, worst first)

### A. Off-topic and fuzzy-matching accidents (trust)
| Customer said | Assistant did | Why |
|---|---|---|
| who won the cricket match yesterday | "You're set to veg, so I can't add chicken" + cards | "cricket" fuzzy-matched "chicken" |
| write me a poem | 2 White Dhokla cards | "write" fuzzy-matched "white" |
| what is the capital of france | "Still on white…" | no off-topic gate |
| i dont know, surprise me | "7 fit for one, no khow" | "know" fuzzy-matched "khow" and "dont" made it an exclusion |
| what time do you open | "Open Butter Masala" cards | "open" matched a dish name |
| tell me a joke about food | "Still on white…" | no small-talk handling |

### B. Food questions it can't answer (food world, should answer)
- "what is khow suey?" gives cards and no explanation. "is it good?" gets "Which dish do you mean?"
- "whats the difference between biryani and pulao" shows cards, no answer.
- "how do I make dal at home": "I can't find make dal home on menus".
- "is paneer healthy": "Yes, the menu mentions paneer."
- "how many calories?": a flat no, with no help (protein or portion words, lighter picks).

### C. It doesn't hear acceptance, thanks or rejection
- "ok add it", "ok i want 2", "perfect, thanks", "ok", "theek hai" all get "Still on X: want 3 more?"
- "no not that" doesn't remove the hero.
- "why?" repeats the same sentence.

### D. Pronouns and positions
- "is it spicy?" or "what comes with it?" right after a list gets "Which dish do you mean?" It should mean the best match (or the highlighted card).
- "the second one" after "more" ordered the second card of the *first* list (₹251), not the second card on screen (₹298). **Wrong dish ordered: bug.**

### E. Words it ignores
- "from thukpa bar" (restaurant filter), "not fried", "aur sasta" (cheaper), "im really hungry and broke" (budget), "i had a bad day" (comfort), "what do you have?" (an overview).
- "any of these safe?" (allergy question about the screen) gets a generic reply. **Safety question unanswered.**
- "with rice" adds Curd Rice to an unrelated card.
- "show me thai food" shows Jowar Rotis as the 2nd card.

### F. It sounds like a form
Every list reply repeats "N fit for one… every fee is included. Tap one to order. Left out anything with peanuts." There's no warmth, no variety, and no reason given in words a friend would use.

## What works (keep)
More, cheapest, "good for two", groups with a budget, breakfast, Hinglish "kuch spicy", and the diet guard ("set to veg").
