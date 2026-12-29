# Genie overnight work: morning report (round 34)

## 1. Is the new version live?
Yes. **Version 34.0** is live on the test site. The home screen shows "Version 34.0 · <code>". I published it because it is better than the old version on every test and has **zero wrong orders** on every test set, including the 75 sealed chats.
The code is in pull request #41, waiting for you to merge it. You can go back to the old site in one step: gh-pages commit 028f482.

## 2. What is fixed, and what caused it
| Problem | Cause | Fix |
|---|---|---|
| Wishes were forgotten or dropped ("under 300" cleared "veg") | Each message rebuilt the search from scratch | One wish list. Each message changes only what it names |
| "No X" worked only for some foods | A fixed word list | "No / without / bina / nahi / I don't like" works for any food, ingredient or cuisine |
| Dishes broke wishes on "more", "similar" and "closest" | Those paths skipped the check | Every dish is checked against every wish just before it is shown |
| "Nothing fits" was sometimes false, or a wish was dropped quietly | No check against the whole menu | It checks the whole menu, names the wish that blocks it and asks about that one |
| Dishes suggested when no food was named | It jumped straight to dishes | It offers 2–3 types of food. "Any other option?" gives new types |
| "Yes yes yes" swapped the dish (dal chat) | The extra yes was read as a new choice | One yes goes to payment, with no new suggestions |
| Wrong quantity on the bill | Only "make it 2" was understood | One quantity reader: one more, ek aur, double it, teen plate, just one, sirf ek, "2 kebab" |
| Long, repetitive replies, English answers to Hinglish | Fixed wording | 1–3 sentences, one question, 5+ wordings, replies in the customer's language |
| Voice heard itself, cut people off, guessed | No echo guard, short pause | Echo guard, stops when interrupted, waits through "umm", reads back unclear speech, never guesses an order |

## 3. Tests passed
| Set | Replies passing every check | Wrong orders | Broken diet or allergy |
|---|---|---|---|
| 300 test chats (old version: 49–52%) | 95.9% | 0 (was 32) | 0 |
| 120 quantity chats (added tonight) | 99.2% | 0 (was 66) | 0 |
| Your 9 real chats | 100% | 0 | 0 |
| **75 sealed final chats** | **98.1% (508/518)** | **0** | **0** |

Unit tests: 655/655 (agent) and 119/119 (app). The six older test sets: 0 failures.

## 4. What still fails or isn't finished
- About 2–4% of replies still miss a style check: a fourth sentence, one wording repeated, or a few English words in a Hinglish reply. None are about the order, the price or diet.
- Not tested on a real phone: the microphone, the speaker echo, iPhone, and the "Let me look" timing.
- The first sealed run found 1 wrong quantity. I fixed the general cause using new test chats, without reading the sealed ones, and ran the sealed set once more (0 wrong orders). So the sealed set has been run twice, not once.
- Part 7 is done but switched off (details below).

## Part 7: a small free model to rewrite Genie's replies (built separately, switched off)
- I tested Qwen2.5-0.5B-Instruct, a free download of 491 MB from the publisher's official page, with no account or key needed. A larger 1.5B version, 1.1 GB, I tested for comparison.
- **Speed on this Mac:** 144 ms per reply (0.5B), 460 ms (1.5B). On a phone this is estimated at 1.5–2.5 s per reply, compared with Genie's 3–375 ms today. That phone number is not measured.
- **Quality:** of 20 real replies, only 2 came back better with every fact kept. The rest were copied unchanged, or a fact was broken: a price dropped, a warning changed, or a name invented ("Mr. Patel"). A fact check caught every broken one and kept Genie's original.
- **Verdict:** not worth turning on. Improving Genie's own wordings is cheaper and safer. Nothing from this test is in the app.

## 5. Decisions I made for you
All 28 are in `docs/decisions/0031`. The main ones:
- "Closest" never relaxes diet or allergies.
- If the menu can't confirm "no onion", Genie says so.
- "2 kebab" means 2 kebabs, with no bread added.
- "For 3" means people. "3 plates" means quantity.
- "Another one" after the bill opens is asked about, never guessed.
- On phones, you tap to interrupt Genie (speaker echo makes voice interruption unsafe).
- A spoken correction never changes the quantity, the price or the address.

## 6. Five sample conversations
(filled in below)

## 7. What to test first
1. Your dal chat, then "Yes. Yes. Yes, place it." It should go straight to payment.
2. "Paneer biryani under 200", then "order the first one", then "make it 2", then "yes".
3. A Hinglish chat with "bina pyaaz", then "300 ke andar", then "2 kar do".
4. Voice on your phone: talk over Genie, say "umm", say a dish unclearly.
