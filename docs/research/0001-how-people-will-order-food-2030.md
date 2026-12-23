# 0001: How people will order food in 2030

**Owner:** Julie (research) · **Date:** 2026-12-23 · **For:** Steve, decision `0001-product-form`
**Method:** desk research (web). No customer interviews yet. Most India survey data comes from
self-selected panels (LocalCircles) or vendor reports, so read the numbers as directional.

## 1. How people order today, and what hurts

### Observed
- **Scale and habit, India.** Swiggy food had 23.5M average monthly transacting users in FY26, but
  frequency *fell* from 4.43 to 4.07 orders per user per month
  ([Inc42](https://inc42.com/buzz/over-35-of-swiggy-users-try-multiple-services-but-order-frequency-slips/)).
  In Jul–Sep 2026 Zomato reported 28M and Swiggy food 19.8M monthly transacting customers, with
  analysts calling growth a plateau ([YourStory](https://yourstory.com/2026/03/swiggy-magicpin-zomato-food-delivery-regain-growth-momentum),
  [Inc42](https://inc42.com/?p=542669)).
- **Repeat ordering is the norm.** 47% of US and 48% of Australian consumers reorder from the same
  restaurant at least weekly ([DoorDash](https://merchants.doordash.com/en-us/blog/online-ordering-habits)).
  In one 4M-order dataset, returning customers made ~80% of orders, with a median 8.9 days between
  repeats ([Restolabs](https://www.restolabs.com/blog/food-delivery-statistics)).
- **Fees and price trust.** 68% of food-app users report hidden charges
  ([Outlook Business / LocalCircles](https://www.outlookbusiness.com/news/hidden-fees-affect-68-of-food-delivery-app-users-says-survey)).
  55% say app prices are higher than at the restaurant, and 87% want both prices shown
  ([LocalCircles, Jan 2026, 79k responses](https://localcircles.com/a/press/page/food-aggregator-survey-jan-2026)).
- **Food quality.** Over 95% report a packaging or food-quality complaint, and 56% have received
  damaged or spilled food ([NewsMeter / LocalCircles](https://newsmeter.in/data-stories/over-95-percent-users-report-packaging-or-food-quality-issues-with-online-orders-localcircles-survey-761001)).
- **Deciding takes time.** 45% of online food shoppers take more than 15 minutes from wanting food to
  ordering it ([Baymard](https://baymard.com/research-articles/food-delivery-and-takeout-quantitative-ux-insights-2026)).
  Stress, fatigue and cravings are the top reasons people order
  ([PMC study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12736114/)). Direct evidence linking
  decision fatigue to food choice is thin (same source).
- **Open networks have not changed behaviour.** ONDC food volumes went flat once discounts were cut,
  and mobility is now 58% of ONDC orders ([Inc42](https://inc42.com/?p=509526),
  [ClickPost](https://www.clickpost.ai/blog/ondc-statistics)).

### Believed
- The pain is no longer "can I get food" but "what should I eat, is this price fair, will it arrive
  right". Today's apps put browsing first, which suits a minority of moments; most orders are a
  repeat or near-repeat.
- Falling frequency suggests the browse-and-scroll app has hit its ceiling. A new form can grow
  frequency only if it makes ordering cheaper in *effort and trust*, not just in rupees.

## 2. Signals for 2026–2030

### Observed
- **Agents already order food in India.** Since January 2026 Swiggy lets users order food, Instamart
  and Dineout from inside ChatGPT, Claude and Gemini via MCP. At launch payment was **cash on
  delivery only** ([Swiggy press release](https://www.swiggy.com/corporate/press-release/swiggy-now-lets-you-order-food-dineout-and-shop-on-instamart-directly-inside-chatgpt-and-claude/)).
  Globally, Instacart (with in-chat checkout) and DoorDash (checkout handed back to its app) launched
  inside ChatGPT in December 2025 ([DoorDash](https://about.doordash.com/en-us/news/openai),
  [Digital Commerce 360](https://www.digitalcommerce360.com/2025/12/19/doordash-app-openai-chatgpt/)).
- **Agent payments on UPI.** NPCI, Razorpay and OpenAI piloted UPI payments inside ChatGPT in October
  2025, using **UPI Reserve Pay** (block an amount for a named merchant) and **UPI Circle**
  (delegated authentication). Every payment still needs the user's consent in their UPI app
  ([Razorpay](https://razorpay.com/newsroom/razorpay-npci-and-openai-come-together-to-launch-agentic-payments-ushering-in-ai-driven-commerce-at-national-scale/),
  [YourStory](https://yourstory.com/2025/10/razorpays-agentic-payments-upi-in-chatgpt-for-conversational-commerce)).
- **India is ahead on AI shopping.** 76% of Indian shoppers use AI tools to search, compare and
  decide (global average 53%), and 87% of Indian AI users trust them. Use of retailers' *own*
  assistants is far lower than use of general AI tools (27% vs 56%)
  ([McKinsey via BestMediaInfo](https://bestmediainfo.com/mediainfo/mediainfo-marketing/indian-shoppers-lead-11-markets-in-letting-ai-complete-purchases-mckinsey-survey-12783370)).
- **WhatsApp is where India talks to businesses.** India has more than 500M WhatsApp users, and 91% of
  online adults chat with a business every week (Kantar 2025, cited by Meta)
  ([ClickPost](https://www.clickpost.ai/blog/whatsapp-business-statistics-india)). Meta says in-chat
  UPI payments are coming for Business AI (same source).
- **Voice and language.** About a third of search queries in India are spoken
  ([Inc42, Google exec](https://inc42.com/buzz/about-third-search-queries-india-spoken-top-google-exec)),
  and 72% of internet users prefer non-English languages (2021 estimate)
  ([Think with Google](https://www.thinkwithgoogle.com/intl/en-apac/country/india/ok-google-how-is-voice-making-technology-more-accessible-in-india)).

### Believed
- By 2030 a large share of *repeat* orders will start outside any food app: in a general assistant,
  in WhatsApp, or as a proactive nudge ("your usual Friday biryani?"). The food brand that wins is the
  one that is easiest for agents to order from *and* that customers trust to get it right.
- Distribution will split. General assistants own the conversation; the food company owns the menu,
  the price, the kitchen and the delivery promise.

## 3. Where trust breaks for an agent

### Observed
- **Payment is the hard line.** 93% of Indians are open to AI shopping but only 20% trust AI with
  payments ([Emergent / NDTV](https://emergent.sh/news/93-indians-open-ai-shopping-only-20-trust)).
  Only 24% of US online adults trust agents with routine purchases
  ([Forrester](https://www.forrester.com/blogs/consumers-arent-ready-to-delegate-payments-to-ai-agents/)).
- **Wrong items happen, and liability sits with the user.** One agent ordered 72 eggs nobody asked for
  and could not explain why ([Futurism](https://futurism.com/artificial-intelligence/ai-agent-cant-explain-egg-order)).
  Target's terms make customers pay for agent mistakes
  ([TechSpot](https://www.techspot.com/news/111962-target-puts-customers-hook-ai-shopping-assistant-errors.html)).
- **Explanation earns trust.** About 80% of Indians trust an assistant more if it explains why it
  suggests something, and 72% worry about consent and data use (Capgemini, via
  [SocialSamosa](https://www.socialsamosa.com/report-2/indian-consumers-want-shop-directly-within-genai-tools-12167411)).
- **Allergies.** I found no independent data on agent-caused allergen incidents, only vendor claims.
  This is a gap, not reassurance.

### Believed
- People will let an agent *propose* and *fill the cart* long before they let it *pay*. A one-tap
  "yes" on a clear summary (dish, total including all fees, arrival time) is the trust unit.
- Allergies and diet rules must be hard constraints the agent cannot override, and the agent must
  show it applied them.

## So what

1. **Build an agent core, not an app shell.** Ordering is mostly repeats, and Indians already shop
   through AI tools. The product is the agent plus a clean, agent-readable menu, price and delivery
   API. It should work in our own surface, in WhatsApp, and inside general assistants (MCP), as Swiggy
   already does.
2. **Keep a light visual surface for the moments that need eyes and trust:** seeing the food,
   confirming the order with every fee shown, tracking, and fixing problems. Every order and payment
   needs a clear one-tap OK, using UPI Reserve Pay or Circle where it fits. This matches our vision
   principle "nothing is ordered or paid for without the customer's clear OK."
3. **Compete on honesty, not just convenience.** One all-in price, the restaurant price shown, and a
   promise on food quality and arrival. Fees and quality are the loudest pains today, and an agent
   that hides them will lose trust faster than an app does.

**Open:** test with real customers in India (repeat vs new-dish orders; WhatsApp vs assistant vs app;
their trust line on payment). I can write that test script next.
