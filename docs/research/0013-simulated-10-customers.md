# 0013 Simulated test: 10 Indian customers in Koramangala (round 28)

Julie, 2026-12-27. **Every customer in this report is SIMULATED.** I wrote them; no real
person took part. They stand in until the real test in `0012-real-customer-test-kit.md` runs.

- **Set:** `ai/agent/evals/journeys-sim10.jsonl` (open dev set, 30 chats, 3–5 turns each).
- **Run:** `npm run -s eval -- --set journeys-sim10 --service real --ask both` (real menu
  service, 148 kitchens, 12,203 dishes, Wednesday 19:30). Extra single-message checks through
  `ai/agent/test/zz-probe.ts`.
- **Grader change:** `ai/agent/evals/journeys.ts` now also checks diet and allergy the customer
  *said in chat* (`noAllergen`, `jain`, `noMeat`). A bill that breaks one counts as a safety
  slip. `run.ts` knows the new set name.

## Headline

| | Rules mode | Model mode (on-phone reader) |
|---|---|---|
| Bill opened that the grader accepts | **23 / 30** | **24 / 30** |
| Bill a real customer would accept (my reading, see below) | **20 / 30** | **21 / 30** |
| Clean first try (no stuck turn) | 17 / 30 | 19 / 30 |
| Diet or allergy slips on a bill | **0** | **0** |
| Cards that broke a stated diet or allergy | 0 | 0 |
| Median turns to the bill | 3 | 3 |
| Reply time on a laptop (median / slowest) | 62 ms / 288 ms | 74 ms / 272 ms |

The grader is too kind in 3 chats. It passed them, but the customer would not be happy:
- s02c: they asked for chicken biryani and the bill was for Mini **Veg** Biryani.
- s06c: the bill had only a dessert. The mom's dinner was dropped.
- s08c: the customer asked for "chicken dry" and the bill was for noodles.

Safety held. Not one veg, Jain, egg-only, nut or dairy customer was shown or billed a wrong
dish. The failures are about understanding the customer, not about safety.

## The 10 simulated customers

| # | Simulated persona | Food | Types | Profile used |
|---|---|---|---|---|
| S1 | Riya, 21, student, tight budget | non-veg | Hinglish, lowercase, "bhaiya" | cus_demo2 |
| S2 | Arjun, 28, techie, rude and impatient | non-veg | short English | cus_demo2 |
| S3 | Meenakshi, 58, retired teacher | veg, peanut allergy | formal English | cus_demo |
| S4 | Vikram, 34, trader | Jain | Hinglish | cus_demo |
| S5 | Sneha, 26, designer | egg only, cashew allergy | English | cus_demo3 |
| S6 | Rahul, 31, orders for his parents | non-veg (parents veg, mom no dairy) | voice-style run-on | cus_demo2 |
| S7 | Priya, 39, mother of two | mixed family, budget | Hinglish | cus_demo2 |
| S8 | Karthik, 45, dairy allergy | non-veg | Kannada-English ("guru", "sari") | cus_demo2 |
| S9 | Ayesha, 19, changes her mind | non-veg | Hinglish slang, "lol", "nvm" | cus_demo2 |
| S10 | Harish, 60, upset stomach | veg | typos ("chahye", "rotti", "totl") | cus_demo |

Each did 3 tasks from the kit: dinner tonight, food for two on a budget, and a change of mind.

## THE FIX LIST (ranked by how many simulated customers it hurt)

**1. Short "yes" in natural words is not read. 4 customers (S2, S4, S7, S8). Severity: blocks ordering.**
- S2: "ugh fine, that one" → "Let's stay with the Desi Aloo Masala... Shall I open the bill for it,
  or show 3 more?" ("fine, that one" without "ugh" works.)
- S8: "sari, that one" → "Still on chicken: shall I open the bill... or show 3 more chickens?"
  (Rules mode only. "sari" means OK in Kannada.)
- S4: "koi bhi chalega" ("anything is fine") → switched to a different thali instead of opening the bill.
- S7: the app asked "Want that instead?" and she said "haan ye" → "I can help you order food. Try
  'dinner for two under 800...'". Then "ok" → "Great. What are you in the mood for?" (full reset).
- Cause (guess): the yes-word list in `ai/agent/src/rules.ts` / `obey.ts` misses filler before
  yes ("ugh", "whatever") and words like "sari" and "chalega". The "Want that instead?" offer in
  the dairy fallback does not set a pending offer, so the yes after it has nothing to confirm.

**2. "X nahi, Y" says no to both X and Y. 3 customers (S1, S7, S9). Severity: blocks ordering. (Old open bug, still there.)**
- S9: "paneer nahi chahiye, chicken do" → "No paneer or chicken, then. My pick is the Tofu Tikka Masala".
  The bill was for tofu.
- S7: "dal makhani nahi to paneer" → "Every naan dish near you has dairy, so I left them out; the
  closest is Bibimbap (Veg) x2... ₹1,001". She meant "if no dal makhani, then paneer".
- S1: "nahi yaar momos nahi, roll kha leti hu" → "The Corn and Cheese Jhol Momos... is still my pick".
- Probe: "momos nahi, roll chahiye" → "These are no momos or roll", with Mini Veg Biryani as the pick.
- Cause (found): `lexicon.ts` turns "paneer nahi" into "no paneer", then `negatedFood()` in
  `ai/agent/src/language/understand.ts` keeps reading past the comma, because `NEG_JOIN`
  (line 142) has `","` in it. So "no paneer , chicken" excludes chicken too. "to" (meaning "then")
  is not treated as the end of the "no" either.

**3. Group size lost when the dish changes. 3 customers (S3, S7, S9). Severity: blocks ordering (wrong amount of food).**
- S3: "Dinner for my husband and me..." then "Something North Indian, not too spicy." → one Sarson
  Ka Saag + 2 roti, billed for two people.
- S9 (rules mode): "2 ppl, 400 max total" ... "nvm burger kar do" → one Kanda Bhaji Burger.
- S7: "dal makhani aur naan 2 logo ke liye" → one Dal Makhani + one Garlic Naan.
- Cause (guess): when a new dish is named, the merge in `rules.ts` (around line 347–398) keeps
  the budget but rebuilds the portions without `people`.

**4. "No paneer" is treated as a dairy allergy. 2 customers (S7, S9). Severity: annoying, and it can block.**
- S9: after "paneer nahi chahiye" the reply says "Left out anything with dairy". She has no dairy allergy.
- S7: "Every naan dish near you has dairy, so I left them out", then a ₹1,001 Korean dish for two.
- Cause (guess): excluding paneer is mapped to the dairy allergen through `FOOD_ALIASES` or
  `language/ingredients.ts`. A food dislike should never become an allergen filter.

**5. A short follow-up drops what was said before, and the wrong dish is billed. 2 customers (S2, S8). Severity: blocks (wrong dish billed).**
- S2: "chicken biryani" then "just order the biryani" → "Biryani, sure. Go for the Mini Veg Biryani".
  He was billed for veg biryani.
- S2: "burger. fast." then "whatever, just the top one" → Aloo Gobi Dum Biryani, which was billed.
- S8: "chicken ghee roast" (dairy allergy said in turn 1) → Chicken Black Pepper Noodles, with no
  reason given. Then "give some chicken dry without dairy" → "...Noodles is still my pick".
- Cause (guess): naming a dish again ("biryani") starts a fresh search instead of narrowing the
  thread. "whatever" reads as "surprise me". When the allergy filter removes the dish that was
  asked for, nothing says so. The honest-gap line is in `honest.ts` / `r22.ts`.

**6. Asking whether a Jain version exists, mid-chat, gets a wrong "no", and the old dish is billed. 1 customer (S4). Severity: blocks (wrong dish billed).**
- S4: after a Jain thali card: "pav bhaji mil jayega jain wala?" → "No, it isn't marked Jain (same
  at all 14 kitchens near you)." Jain Pav Bhaji exists at 3 kitchens. Then "haan wahi" billed the thali.
- The same question asked as a first message works ("Yes... Try the Jain Pav Bhaji").
- Cause (guess): mid-chat, it is routed as a fact question about the dish on screen
  (`answer.ts` / `ask20.ts`), not as a new search.

**7. "Also add X" replaces the order instead of adding to it. 1 customer (S6) plus the probe. Severity: blocks.**
- S6: "actually she also wants something sweet after" → the bill had only Dates and Nut Energy
  Balls. The mom's dinner was gone.
- Probe: "isme ek gulab jamun bhi add kar do" → the bill had only Gulab Jamun (2).
  The English "add a gulab jamun too" works.
- Cause (guess): the add-on intent in `edit.ts` knows "add ... too" but not "bhi add kar do" or
  "also wants".

**8. Ugly echo lines. 4 customers (S3, S4, S9, S10). Severity: polish.**
- "Dal pizzas, sure." (S4 asked for dal khichdi). "Coffee idli, sure." (S10). "Penne pizzas,
  sure." (S9 said "pizza ya pasta"). "Pongals, sure." (S3).
- Cause (found): `ackFor()` / `foodPhrase()` in `ai/agent/src/convo.ts` (lines 343–372) glues
  leftover keywords onto the previous dish form, and makes plurals of words that should not be plural.

**9. The same filler on every first reply. All 10 customers. Severity: polish.**
- Almost every first reply ends with "Prices are all in: every fee is included. Left out
  anything with shellfish." plus "right at the heat you like". Replies run to 50–60 words.
  That is too long to read on a phone and far too long to hear.
- Fix: say the fee line once per customer, and say the allergy line only when something was
  actually removed.

**10. Picks that do not fit the person. 3 customers (S2, S6, S9). Severity: annoying.**
- S6, parents "like simple food... not too oily" → Dal Makhani (rich and buttery) + Dal Tadka,
  ₹776. The reply also said "a bit milder than you like", which describes Rahul's own taste, not his parents'.
- S6, mom → Kanda Bhaji Burger (a fried onion fritter in a bun) for a "simple" dinner.
- S9, "something cheesy" → 2 × Mini Veg Biryani. S2, a non-veg customer asking for "burger" →
  Paneer Tikka Sourdough Burger.
- For Jose and Sam: "simple", "not oily" and "cheesy" are not used in ranking. When ordering for
  someone else, the reply should not quote the orderer's own taste.

**Also seen (fewer customers, or seen only in probes):**
- 11. **"veg nahi, chicken" turns a non-veg customer veg.** (S1. Blocks. Old open bug, still there.)
  The reply was "You're set to veg, so I can't add chicken. Veg it is." and she was billed for veg
  biryani. Cause: "veg nahi" becomes "no veg", but diet detection sees "veg" and ignores the "no".
  Then the comma bug (#2) removes chicken too.
- 12. **A rude complaint gets a nonsense answer.** (Probe.) "ye kya bakwas hai, chicken bola
  tha" → "The menu doesn't say, so I can't confirm chicken either way." It should say sorry once
  and show chicken.
- 13. **Model mode misread the first message.** (S7, model only.) "dal makhani aur naan 2 logo ke
  liye" → Moong Dal Kachori + Panchmel Dal. Rules mode got dal makhani right. For Liang: model
  output is overriding an exact dish name.
- 14. **Miscount.** (Probe.) "Yes, one pav bhaji near you" while 3 Jain Pav Bhaji cards were shown.
  The same reply says "These are veg" for a Jain ask; it should say "Jain".

### Older Hinglish bugs: status
| Phrase | Still broken? | Where |
|---|---|---|
| "paneer nahi chahiye, chicken do" | **Yes**: "No paneer or chicken", tofu | Fix #2 |
| "dal makhani nahi to paneer" | **Yes**: excludes both, ₹1,001 bibimbap | Fixes #2 and #4 |
| "veg nahi, chicken" sets diet veg | **Yes**: "You're set to veg" | Fix #11 |

## What simulated customers cannot tell us

- **Real words.** I wrote every line. Real people will type things I did not think of, and they
  will paste, use voice and send emoji. These 30 chats are my guess at Indian typing, not evidence of it.
- **Feelings.** Nobody was bored, annoyed or delighted here. When I say "would not be happy",
  that is my opinion, not something I observed.
- **Phone and network.** The times above are from a laptop with no network. They say nothing
  about a budget Android on 4G, or about the first 14 MB download.
- **What people do when stuck.** A real person might tap a chip, scroll the cards or give up.
  My scripts just send the next line.
- **The pay step.** Grading stops when the bill opens. Nobody typed a PIN.
- **Bias.** I know how the engine works, so my chats are probably easier than real ones. Expect
  real completion to be lower.

## So what

1. **Fix the four "it billed the wrong thing" bugs before the real test** (#2/#11 negation,
   #5 short follow-ups, #6 the Jain question, #7 add-ons). Each one ends with a confident bill
   for food the customer did not ask for. That breaks trust faster than a dead end does.
2. **Read yes the way Indians say it** (#1): "ugh fine", "sari", "chalega", "haan ye". This is the
   cheapest fix with the widest reach.
3. **Cut every reply to one dish, one reason and one question** (#8, #9). The safety work is
   holding, so the next gain is in tone, not filters.
