# 0012 Real-customer test kit: 10 people in Koramangala (round 28)

Julie, 2026-12-27. This kit is for **the moderator**: Sahil, or someone he picks. Everything
you need is here and in `0012-note-sheet.md`, so you should not need to ask the team anything.
Plan on about 2 days in total.

- **Live app:** https://ownlysahil6622.github.io/New-World/?test=1 (always use this link, with
  `?test=1` on the end).
- **What `?test=1` does:** it shows a small **"Copy my chat"** button. Tapping it copies the
  whole chat to the phone's clipboard as text, with the phone and timing details. The
  participant then pastes it to you on WhatsApp or by email. Nothing is sent anywhere by itself.
  Guillermo is building this at the same time as this kit, so check that it works in the
  dry run (section 4).

---

## 1. Goal and the 4 questions

**Goal:** see real people order food with our app on their own phones before we build any more.

Until now, every test was Sahil, one user, or our own scripted chats (`0009`, `0011`). Our
sealed tests say about 1 in 5 new chats still fail, mostly mixed Hindi and English
(Hinglish) turns. We have never timed the app on a real mid-range Android using 4G.

The test answers 4 questions:
1. **Can they finish?** Can a real person go from "I'm hungry" to a confirmed (fake) order
   with no help?
2. **Where do they get stuck?** Which turns does the app misread, and what exact words did
   the person use?
3. **How does it feel on their phone?** How long is it until the first reply? Does the first
   download of about 14 MB (the on-phone language reader, which starts when they first tap
   the chat box) cause a slow start or a wait they notice?
4. **Would they switch?** Would they use this tonight instead of their current delivery app,
   and why or why not?

## 2. Who: the 10 people

Recruit **12** people to end up with 10, because some will not turn up. Everyone must live,
work or study in Koramangala, or order food there often. The app only covers Koramangala.

| Mix | Target (of 10) |
|---|---|
| Age | 18–24: 3 · 25–34: 4 · 35–49: 2 · 50+: 1 |
| Food | Non-veg: 5 · Veg: 3 · Jain: 1 · Egg only: 1 |
| How they type | Hinglish: 4 or more · English: 4 or more · Any (including Kannada or Hindi mixes, or voice): the rest |
| Phone | Budget Android (bought for under ₹15,000, or 2 or more years old): **4 or more** · Other Android: 3–4 · iPhone: 2 at most |
| How often they order | Heavy (8 or more orders last month): **3 or more** · Light (2 or fewer): 2 or more |
| Gender | Roughly half women |

**Do not recruit:** anyone who works in food delivery, a restaurant tech company or on this
project; anyone who has seen this app before; close family of the moderator.

### Screener (5 questions, by WhatsApp or phone)
1. In the last month, about how many times did you order food on a delivery app?
   (0 / 1–2 / 3–7 / 8 or more)
2. Do you live, work or study in Koramangala? (yes / no. If no, do not recruit.)
3. Which of these best fits what you eat? (veg / non-veg / egg only / Jain / other: ___)
4. Please type the message you would send a friend to sort out dinner tonight.
   *(Do not give an example. Their own words tell you if they type in Hinglish or English.)*
5. Which phone do you use (brand and model), about when did you buy it, and is your mobile
   data 4G or 5G?

Put each person in a slot in the table above. Give them an ID (P1–P12) straight away and
use only that ID from then on.

## 3. Consent and privacy script (read this out word for word before starting)

> "Thanks for helping. We're testing an early food-ordering app and want to see where it's
> good and where it's confusing. We're testing the app, not you. There are no wrong answers,
> and if something confuses you, that's the app's fault.
>
> **This is a test app. Payments are fake: no real money moves and no food will arrive.**
> The restaurants and dishes are made up. When it asks for a UPI PIN, type **1234**.
> **Never type your real UPI PIN, card number, bank details or OTP.** We never want them.
>
> Please use your mobile data, not Wi-Fi, for this. The app downloads about 15 MB the first
> time you use it. *(If they're on a small data plan, offer to cover it; see section 8.)*
>
> What we keep: the text of your chat, which you'll copy and send me at the end, your phone
> model, the timings, and my written notes. We use a code like 'P3', never your name. We
> don't record audio or video, and we won't keep your phone number with your notes.
> If the app asks for an address, please give a made-up one in Koramangala, not your home.
>
> You can stop at any time, skip anything, or ask me to delete your chat. Either way you still
> get the thank-you. Is that OK?"

Wait for a clear **yes**. Tick "consent" on the note sheet. If they say no, thank them, give
them the thank-you, and end the session.

**Privacy rules for the moderator:**
- Use only P1–P10 in notes and file names. Keep the name and phone list in one separate
  place that is not shared, and delete it after the thank-yous are paid.
- **Our code repository is public.** Before sending anything to the team, delete any real
  name, phone number, address, email or face from the chats and notes.
- If the app ever asks for something real (a real phone number, a login, a real payment),
  **stop**, write down what it asked for, and move to the next task.

## 4. Before the first session: dry run (15 min, once)

Do this on your own phone using **mobile data**, in a fresh private or incognito tab:
1. Open https://ownlysahil6622.github.io/New-World/?test=1. Check that the **"Copy my chat"**
   button is there.
2. Order one dish all the way to "Order confirmed" using PIN 1234.
3. Tap "Copy my chat", paste it into WhatsApp to yourself, and check that the whole chat is
   there.
4. **If the button is missing or the paste is empty,** send Steve that one line before
   starting. Until it is fixed, plan B: participants take screenshots, scrolling from the
   top of the chat down to the end, and send them to you.

**Do not send participants the link before the session.** We need their very first open, so
we can time the first download.

## 5. Session script (about 20 minutes)

In person is best, because you can watch the phone. A video call also works: ask them to
hold the phone so you can see it, or to describe what they see. Use whatever language the
participant is most comfortable in.

**Before you start (2 min):** run the consent script (section 3). Note the phone model and
network on the note sheet. Ask them to turn Wi-Fi **off**. Send the `?test=1` link on
WhatsApp, but don't let them open it yet.

**Warm-up (3 min):**
- "Tell me about the last time you ordered food. What did you get, and how did you choose?"
- "What annoys you about how you order food today?"
- Write down their words exactly.

**Then say:** "Please open the link now. Talk out loud as you go: say what you're looking for,
what you expect and what surprises you. I'll stay quiet, because I want to see what you do
on your own." **Start the stopwatch for the session.**

**Task 1: dinner tonight (6 min).**
> "Order dinner the way you would tonight. Go as far as paying, with the fake PIN 1234."

**Task 2: for two, on a budget (5 min).**
> "Now order something for you and one other person, under a budget you choose."

**Task 3: change your mind (4 min).**
> "Start another order. Halfway through, change your mind about something, any way you like,
> and finish the order."

**Wrap-up (3 min):**
- "On a scale of 1 to 5, how likely are you to use this tonight instead of your current
  delivery app? 1 means never, 5 means definitely. Why that number?"
- "What was the best moment? What was the worst?"
- "Was it fast enough on your phone?"
- Ask them to tap **"Copy my chat"** and paste it to you on WhatsApp. Check that it arrived.
  Thank them and give the thank-you.

### Timing (the moderator does this live)
- **Time to first reply:** start a second stopwatch when they **send their first message**,
  and stop it when the app's **first reply appears**. Note whether a loading or download sign
  showed after they tapped the chat box. The "Copy my chat" timings are the official
  number; your stopwatch is the backup.
- **Time to order:** time from opening the link (or starting the task) to "Order
  confirmed", for each task.

### When someone is stuck
- First, wait **20 seconds** in silence.
- Then say only: "What are you trying to do right now?" or "What would you do next?"
- If they're still stuck after **2 minutes**, or they ask you for help twice, say: "Try
  saying it another way." Mark the task **assisted**.
- After **3 more minutes**, end the task, mark it **not done**, and move to the next one.

### What the moderator must NOT say
- **Do not suggest words or phrases.** For example, never "say 'veg biryani under 300'",
  "try English", "say yes" or "tap that". The way people phrase things is the data we want.
- Do not name a button or explain the screen ("the pink orb is the mic", "the bill is at
  the bottom").
- Do not say what the app is "supposed" to do, defend it, or apologise for it.
- Do not ask leading questions like "Wasn't that easy?" Ask "How was that?"
- Do not name real delivery apps or brands. Say "your current delivery app". If they name
  one, write "[current app]" in your notes.
- Do not help them type, and do not touch their phone.

## 6. What to measure for each person

Fill in one note sheet (`0012-note-sheet.md`) for each person during the session.

| Measure | How |
|---|---|
| Task success, for each task | **Yes** (unaided) / **Assisted** / **No** |
| Number of turns, for each task | Count the messages they sent. The chat copy confirms this. |
| Time to first reply | Seconds, from sending the first message to the first reply |
| Download noticed? | Yes/No, and what they said |
| Time to order, for each task | mm:ss to "Order confirmed" |
| Stuck points | For each one: the task, their **exact words**, what the app did, and what they did next |
| Misread turns | Count the turns where the app clearly got them wrong and they had to repeat or rephrase |
| Wrong diet shown or ordered | Any non-veg shown to a veg or Jain person, or onion or garlic shown to a Jain person |
| Phone and network | Model, roughly how old it is, Android or iOS, 4G or 5G, signal bars |
| Typed or voice | Typed / voice / both. Language: English / Hinglish / other |
| "Use tonight instead" | 1–5, plus their reason in their words |

## 7. Pass bar (set now, before the test)

| # | Bar | Pass if |
|---|---|---|
| 1 | Finish unaided | **7 or more of 10** finish at least one task to "Order confirmed" with no help, **and** 20 or more of the 30 tasks are done unaided |
| 2 | First reply speed | The **median time to first reply is 3 s or less** on their own phones, and nobody waits more than 10 s |
| 3 | Real failure rate | 20% or fewer of all turns are misread (this is our sealed-test level), and 4 or more of the Hinglish typers finish Task 1 unaided |
| 4 | Diet safety | **Zero** wrong-diet dishes offered or ordered. This is a hard stop. |
| 5 | Would switch (signal, not a gate) | The median "use tonight instead" score is **3 or more** |

**If we miss:**
- **Bar 1 or 3 missed:** we stop new features. Every failing chat becomes an eval case
  (section 9), and the next round fixes only the top 3 stuck points.
- **Bar 2 missed:** Carmack and Guillermo make the first reply not wait for the download
  (rules answer first, and the reader loads in the background), then we re-time it on 2 of the
  budget phones.
- **Bar 4 missed even once:** take the live link down until it's fixed, and tell Sahil the
  same day.
- **Bar 5 below 3:** use the "why" answers to decide, with Steve and Sundar, whether the
  problem is the app's speed, its answers or the idea itself, before building anything more.

## 8. Thank-you, cost and time (for Sahil to approve)

- **Thank-you:** ₹500 for each person, sent by UPI or as a generic gift voucher after the
  session, plus up to ₹100 of mobile data for anyone on a small plan.
- **Cost:** 10 × ₹500 = ₹5,000. Data top-ups, at most ₹1,000. A spare for 2 extra people
  who get recruited, ₹1,000. **Total: up to ₹7,000.** If you run sessions in person at a
  café, add about ₹1,500 for tea and snacks.
- **Time for the moderator:** recruiting and screening, about 4 hours. Dry run, 15 minutes.
  Sessions, 10 × 30 minutes (20 minutes plus setup), about 5 hours. Cleaning the notes and
  sending them to us, about 2 hours. **About 11 hours over 2–3 days.**
- **Team time:** Julie writes the results and the eval set within one round of getting the
  material.

## 9. How results come back to us

1. Send each participant's **"Copy my chat" text** and **note sheet** to Steve, in one
   WhatsApp chat or one email, labelled P1–P10. First remove anything personal (section 3).
2. Julie writes `docs/research/0013-real-customer-test-results.md`. It will include the
   score against each pass bar, the top stuck points with exact quotes, the timings by phone,
   and "so what".
3. Every failing or misread chat becomes a case in a **new open dev eval set** (for example
   `ai/agent/evals/journeys-real1.jsonl`), with the customer's exact wording, typos and
   Hinglish kept as they were. Builders may read and tune on it.
4. Raw chats stay out of the repository until they are cleaned: no names, numbers or
   addresses, because the repository is public.

## So what
1. This is the first time we measure on real phones with real wording. Until then, treat our
   62–64% sealed-test scores as a guess, not proof.
2. If the 14 MB download slows the first reply on budget Androids, "answer first, load
   later" becomes the top engineering job.
3. Real Hinglish failures, kept word for word, are worth more than any phrasing we write
   ourselves. They should drive the next round's fixes.
