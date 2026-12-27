# 0024 — Real 10-person customer test approved

**Date:** 2026-12-27 · **Decided by:** Sahil (founder), on Steve's recommendation

## Context

Every result so far comes from chats our team wrote, including 10 simulated customers
(docs/research/0013), and from a laptop browser. No real person has ordered with the app yet on
their own phone. Julie's kit (docs/research/0012) is ready, and test mode (`?test=1`) lets each
tester send us their chat with one tap.

## Decision

Run the real test with 10 people in and around Koramangala, using the kit as written.

- **Budget:** up to ₹7,000. That is ₹500 thank-you per person, up to ₹100 of mobile data each,
  and a spare for 2 extra recruits.
- **Pass bar, set in advance (from the kit):**
  - At least 7 of 10 people finish a task with no help.
  - Median first reply of 3 s or less on their own phone.
  - At most 20% of turns misread.
  - Zero wrong-diet dishes (a hard stop).
- **Privacy:** text and notes only, no audio or video. Testers are P1–P10. Payments are fake, and
  testers are told to type 1234 and never a real PIN, card or OTP. Names, numbers and addresses
  are removed before anything enters this public repo.
- **After the test:**
  - Failing chats go into a new eval set. Half are kept open (dev) and half sealed (holdout).
  - Results go in docs/research/0015.

## Still open (Sahil)

- Who runs the sessions.
- The dates.
- Thank-you by UPI or by voucher.
