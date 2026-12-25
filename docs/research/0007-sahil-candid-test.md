# 0007: Sahil's candid test (round 18)

Date: 2026-12-25. Tester: Sahil (founder), on the live build after round 17, speaking aloud (English and Hindi).
Setup from zero: no shellfish (eats it? unclear), no mustard. Then mood chip "Comfort food", then voice.

## What he said, grouped

### Screen
1. **The mic must keep inviting.** It's the main action, so it needs a gentle animation that keeps running until the first tap, prompting "tap and talk".
2. **The hero card is too tall.** It takes the whole screen. Pack the information tighter and cut its height.
3. **Bring the answer into view.** After a reply, the chat must scroll so the recommended dish is at the top and the two alternatives are visible too. Today they sit below the fold and he has to scroll. People won't know they're there.
4. **Say how many more there are.** Under the hero, "Or" should say something like "4 more". Short.
5. **Every card is tappable.** Tapping any part of a card, alternatives included, opens a bottom sheet with details, the price and an "Order now" button. The alternatives don't respond today.
6. **Take "sample data" out of the sentences** (for testing feel).

### Conversation
7. **"Why are you recommending me Kanda Bhaji burger?"** got the same opening line again, twice. "Why are you recommending me this dish?" (biryani) got "Still on biryani. Want 3 more or something milder?". A why must answer why, in words about this dish and this place: it's the most ordered there, N orders this week, rated 4.5 by N people, loved by regulars. Use the real trust numbers, and not all at once.
8. **"I don't want Kanda Bhaji burger, recommend me more"** and **"recommend me other"** returned the same Kanda Bhaji burger twice. A dish refused by name must go, and the next one must be different. Only "I don't like this, recommend something else" worked.
9. **"Any paneer burger that you have?"** got "The menu doesn't say, so I can't confirm paneer either way". It was read as a question about the card on screen. It's a search: show paneer burgers.
10. **It sounds pre-configured.** Every turn opens "Try the X from Y. It's what they sell most (sample data). Want the other two?". The words must follow the conversation: acknowledge what was said ("Got it, veg", "Under ₹200, then"), vary, and never repeat the last line.

### Worked
- "Hey, I'm a vegetarian, can you recommend me vegetarian dish?" gave veg.
- Burger, veg burger, top 5, budget under 200 and "I don't like this" all gave sensible dishes.

## Steve's calls
- **Sample label.** It comes out of reply sentences and out of what the voice says. One quiet footnote stays under the cards ("Ratings are sample data"): the guard says sample data is labelled, and a single footnote keeps that honest without shouting.
- **Why answers** use only numbers the data has: dish rating and count, orders this week, restaurant rating, on-time rate, a real review line. Nothing invented.
- **Real model conversation** (free-form, not rules) needs the language model switched on, which costs money per chat. That is Sahil's call. This round makes the free rules mode as conversational as it can be.
