# 0001: What the product is

- **Date:** 2026-12-23
- **Decided by:** Steve
- **Status:** decided (waiting for Sahil's review)

## Context

We had to choose what a customer in 2030 uses to get food: (a) a simpler app, (b) an
AI agent only, (c) WhatsApp or voice inside tools people already use, or (d) an agent at
the core with a light app around it. Julie (research), Sundar (product), Sam (AI) and
Carmack (engineering) each looked at it on their own. All four chose (d).

What they found:
- **Most food orders are repeats.** About 80% of orders come from returning customers,
  but browsing apps have stopped growing: Swiggy's orders per user fell from 4.43 to 4.07
  a month in FY26. ([Julie's report](../research/0001-how-people-will-order-food-2030.md))
- **The biggest pain is honesty, not speed.** 68% of app users report hidden fees, 55%
  see higher prices than at the restaurant, and over 95% have had a food-quality or
  packaging complaint.
- **An ordering agent alone no longer sets us apart.** Swiggy has offered ordering
  inside ChatGPT, Claude and Gemini since January 2026.
- **People trust AI to help but not to pay.** 76% of Indian shoppers use AI to shop,
  but only 20% trust it with payments. Even the best shopping agents still fail about
  18% of tasks.
- **WhatsApp reaches almost everyone in India**, but Meta's business verification takes
  weeks we don't control, and it needs a registered business.

## Options

| | Customer value | Trust | Sets us apart | Reach |
|---|---|---|---|---|
| (a) Simpler app | Medium | High | Low | Hard |
| (b) Agent only | High | Low | Low (Swiggy has it) | Hard |
| (c) WhatsApp or voice | High | Medium | Medium | Strong |
| **(d) Agent core and a light app** | **High** | **High** | **High** | **Strong** |

## Decision

**We build (d): an honest food agent.** You say what you feel like, it gives you two
real options with every rupee shown, and nothing is ordered or paid for until you tap yes.

- **One brain, many doors.** A single agent and a single order service sit behind every
  surface: our own light app first, then WhatsApp, then ChatGPT, Claude and Gemini.
- **Our edge is trust and taste, not "AI".** We show every fee up front and use real food
  photos and honest descriptions. Customers can see and edit their taste profile, and
  allergies are filtered by code, never left to the model.
- **The customer always confirms.** The agent cannot pay. Every order goes through a
  confirmation card the customer taps. We consider spending limits only after the
  quality targets hold for months.

### First version: one flow, done perfectly

> "Dinner for two, under ₹800, the usual spice" → two options as dish cards (photo, honest
> description, total with every fee, arrival time) → one tap → UPI → live tracking.

"The usual" reorder is part of this same flow. It is the obvious first option.

- **Who:** working people in Bengaluru who order twice a week or more and are tired of
  scrolling.
- **Where:** first a mobile web app (PWA). It needs no app store and no Meta approval, and
  we control the screens. WhatsApp follows as the second door, on the same agent.
- **Out of scope:** browsing the full catalogue, group and scheduled orders, coupons,
  groceries, our own riders, a native app, more cities, voice, Hindi, and ordering without
  a tap.

### Prototype: next 2–3 weeks, fake data

- **Werner:** the order service and seed data (20 fake Bengaluru restaurants, about 600
  dishes).
- **Guillermo:** the PWA (chat, dish cards, confirmation card, tracking).
- **Liang:** the agent (Sonnet 5.5, with Haiku 5.5 for cheap steps) and an eval set of 50
  requests.
- **Jony:** the design of the chat and cards.
- **José:** how dishes are described.
- **Julie:** a customer test script.
- **Carmack:** sets the API contract in week 1.

### Launch targets

- Median time from first message to order placed is under 60 seconds.
- At least 50% of first suggestions are accepted.
- At least 40% of new customers order again within 30 days.
- Order accuracy is 99% or better.
- No allergy mistakes and no dishes that aren't on the menu.
- No payment without a tap.
- AI costs under ₹1 per order.

## Why

The person who never has to scroll, sees the true price and gets what they asked for
will come back. That is how we win against apps that are built for browsing. An agent
lets us cut ordering to one sentence and one tap, and the light app is where trust lives:
photos, the true total, the confirm button, tracking and fixing problems. Starting on our
own web app proves the experience in weeks, without waiting on Meta.

## Sahil's calls

- **First city: Bengaluru.** Sahil confirmed this on 2026-12-23.
- **Business identity: a placeholder for now.** Sahil decided on 2026-12-23 that we use a
  dummy business name, "New World Foods (placeholder)", until the real business details
  are ready.
- **Restaurants and riders: fake for now.** The prototype uses made-up restaurants,
  dishes and riders. Where the real ones come from is decided later.
- **WhatsApp verification: treated as done for planning.** We build as if it is approved.
  In practice:
  - We build the WhatsApp door against a local WhatsApp simulator, and against Meta's
    free test number, which works without business verification for up to 5 test phones.
  - We never send the placeholder identity to Meta or any other real verification.
    Going live on WhatsApp needs the real business and real verification.
