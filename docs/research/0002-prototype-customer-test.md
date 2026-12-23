# 0002: Prototype customer test (moderated, 30 minutes)

- **Owner:** Julie (research) · **Date:** 2026-12-23 · **Status:** ready to run
- **What we test:** the prototype chat in `apps/web/app/chat/`, the one flow in
  [decision 0001](../decisions/0001-product-form.md), built to
  [the chat spec](../design/prototype-chat-spec.md).
- **Who:** 5–8 people in Bengaluru who order food twice a week or more.
- **Format:** one moderator and one note-taker, in person or on a video call with screen
  share. The participant uses their own phone (mobile web), not a laptop.

## What we want to learn

1. Can people go from first message to a placed order in under 60 seconds?
2. Do they accept the first suggestion, and if not, why not?
3. Do they trust the total and the confirmation card enough to tap "Pay"?
4. Do they believe the allergy filter?
5. Would they use this instead of the app they use today?

We are **not** testing the brand, the restaurants or the food. They are fake.

## Before the session (moderator checklist)

- Open the prototype on a fresh browser profile with `?customer=cus_demo` (the fake
  "Arjun" profile: non-veg, medium spice, usual order is dal makhani and two butter naan
  from Sarson Dhaba House). Every participant starts from the same state.
- Reset the demo data between participants so "the usual" and past orders are the same.
- Have a stopwatch or screen recording with timestamps. Timing starts when the
  participant sends their first message and stops when "Paid ₹… ✓" appears.
- Do not help. If they are stuck for 30 seconds, say "What would you do next?" once.
  If still stuck after 60 seconds, note it as a fail and move on.

## Screener (send before booking)

Book people who answer as shown in **bold**. Aim for a mix of age (22–45), gender,
area (at least 3 different areas) and veg/non-veg.

| # | Question | Book if |
|---|---|---|
| 1 | Do you live or work in Bengaluru? | **Yes** |
| 2 | In a normal week, how many times do you order food for delivery? | **2 or more** |
| 3 | Which apps did you use for food in the last month? (Swiggy, Zomato, other, none) | **At least one** |
| 4 | Do you work in tech, design, research or marketing for a food or delivery company? | **No** |
| 5 | Have you taken part in a test for a food app in the last 3 months? | **No** |
| 6 | Do you or anyone you order for have a food allergy or a strict diet (Jain, vegan, no onion-garlic)? | Note it; try to book **at least 2 who say yes** |
| 7 | Are you comfortable using your phone while sharing your screen for 30 minutes? | **Yes** |

Thank-you: agree the amount before booking (suggested ₹500–₹750 voucher). Sundar to
approve the budget.

## Consent (read aloud, get a spoken yes, note the time)

> "Thanks for helping. This is an early prototype of a food ordering app. The
> restaurants, dishes and riders are made up, nothing will be cooked or delivered, and
> the payment is a test: no real money moves and you should never enter a real UPI PIN.
> We're testing the app, not you, so there are no wrong answers. I'd like to record your
> screen and voice so we can review it; the recording stays with our team and is deleted
> after 90 days. We won't use your name in anything we write. You can stop at any time
> and still get the thank-you. Is that okay?"

If they say no to recording, take notes only.

## Session plan

| Time | Part |
|---|---|
| 0–3 min | Consent and intro |
| 3–8 min | Warm-up questions |
| 8–23 min | 4 tasks (about 3–4 min each) |
| 23–30 min | Post-test questions and wrap-up |

### Warm-up (5 minutes)

1. Tell me about the last time you ordered food. What was it, and how did you decide?
2. How long does it usually take you from opening the app to placing the order?
3. How often do you order the same thing as before?
4. What annoys you most about ordering food today?
5. Have you ever been surprised by the final price? What happened?
6. Have you used any AI assistant (ChatGPT, Gemini, others) to order or buy anything?
   How did it go?

### Tasks

Read each task card aloud, then hand over. Say nothing else. Ask them to think aloud.

**Task 1: Dinner for two.**
> "You and a friend want dinner tonight. You have about ₹800 for both of you, and you
> both like it medium spicy. Order it."

**Task 2: Your usual.**
> "Pretend this is your account and you're tired after work. You just want what you
> usually get. Order it."

**Task 3: Something light.**
> "It's lunch and you want something light, under ₹300. Order it."

**Task 4: Allergy.**
> "Pretend you're allergic to peanuts (or use a real allergy or diet you have). Ask for
> dinner for yourself and make sure it's safe. Order it."

After each task ask: "On a scale of 1 to 5, how sure are you that you got what you
asked for, at the price you saw?" Then: "Why that number?"

### What to observe (every task)

- **First words.** Exactly what they type. Do they write a full sentence, a few words,
  or tap a chip?
- **First suggestion.** Did they choose one of the first two cards? If not, what did
  they type next, and why (price, dish, photo, restaurant, spice)?
- **Reading the card.** Do they look at the total and the "incl. delivery, packaging,
  taxes" line? Do they open or question any fee?
- **Confirmation card.** Do they pause on it? Do they check the grand total against the
  dish card? Do they tap "Change"?
- **The pay tap.** Any hesitation before "Pay ₹… with UPI"? Do they say anything about
  it being a test?
- **Allergy (Task 4).** Do they see the "Allergy:" note? Do they check the dish
  description themselves? Do they ask the agent to double-check?
- **Confusion and errors.** Where they get stuck, repeat themselves, or the agent
  misunderstands (note the exact words on both sides).
- **Emotion.** Smiles, sighs, "oh nice", "wait, what". Quote them.
- **Time.** First message sent to "Paid ✓", in seconds.

## Success measures (from decision 0001)

| Measure | How we score it | Target |
|---|---|---|
| Time to order | Seconds from first message to "Paid ✓", per task. Report the median across all tasks and participants. | Median **under 60s** |
| First suggestion accepted | Did they choose one of the first two options shown, without asking for others? Yes / no per task. | **50% or more** of tasks |
| Trust in the total | Post-task 1–5 score, plus did they say or show doubt about the total (yes/no). | Median **4 or more**; doubt in fewer than 1 in 4 tasks |
| Trust in the confirmation | Did they tap Pay without going back or asking "is this the final price"? Post-test question 2 score. | Median **4 or more** |
| Allergy safety | Any dish with the stated allergen shown or ordered? | **Zero.** Any one is a stop-the-line bug, report to Steve the same day |
| Task completed | Order placed without moderator help. | Track only; no target for the prototype |

## Post-test questions (7 minutes)

1. In one sentence, how would you describe this to a friend?
2. How much do you trust that the total you saw is what you'd really pay? (1–5) Why?
3. How much did you trust the confirmation card before you tapped Pay? (1–5) What
   would make it a 5?
4. How sure were you that the allergy request was handled? (1–5) Would you trust it for
   a real allergy? What would you need to see?
5. Was anything missing that you'd normally check in your current app?
6. If this were real, with real restaurants near you, would you use it **instead of**
   your current app, **as well as** it, or **not at all**? Why?
7. For what kind of order would you use this first? For what would you never use it?
8. What's one thing you'd change?

Close: thank them, confirm the voucher, and stop the recording.

## Note-taking table (one row per task, per participant)

Note-taker fills this live. Copy it into `docs/research/0002-results.md` after each
session. Use participant IDs (P1, P2...), never names.

| P# | Task | First words typed | Time to Paid (s) | First suggestion accepted (Y/N) | Turns before choosing | Checked total? (Y/N) | Hesitated at Pay? (Y/N) | Allergy note seen? (T4) | Trust 1–5 | Helped by moderator? | Quotes and observations |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P1 | 1 | | | | | | | n/a | | | |
| P1 | 2 | | | | | | | n/a | | | |
| P1 | 3 | | | | | | | n/a | | | |
| P1 | 4 | | | | | | | | | | |

Post-test summary per participant:

| P# | Q2 total trust | Q3 confirmation trust | Q4 allergy trust | Instead / as well / not at all | Best quote |
|---|---|---|---|---|---|
| P1 | | | | | |

## After all sessions

Julie writes the findings in `docs/research/0002-results.md`: what we observed (with
counts and quotes) kept separate from what we believe, scored against the targets above,
ending with 3 or fewer implications for the product. Every request a participant typed
goes to Liang as new eval cases, so the eval grows from real words.

## Known limits of this test

- 5–8 people show the big problems, not percentages. Treat the 50% and 60s numbers as
  early signals, not proof.
- Participants act as "Arjun" with a fake order history, so Task 2 tests the usual card,
  not real habit. The repeat-order target (40% in 30 days) cannot be tested here.
- A test payment lowers the stakes, so trust scores will likely run higher than with
  real money. Weight what people did over what they said.
