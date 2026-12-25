# 0004: The assistant doesn't hold a conversation (Sahil, 2026-12-25)

Sahil's report: "show me biryani" gave a list of dishes. Then "show me 3 more" got nothing, and the agent said nothing about it. He wants a supporting agent that keeps the thread and helps the customer reach a dish they are confident enough to order.

Steve replayed the conversation with the rules agent (demo customer, 19:30):

| Customer says | What happened | What should happen |
|---|---|---|
| show me biryani | 6 biryanis | ok |
| show me 3 more | "I can help you order food. Try…": a generic fallback, biryani forgotten | 3 more biryanis (or "that's all 6 near you", then the next best: pulao, other kitchens, a wider radius) |
| more options | "Nothing with biryani fits…", which contradicts the 6 it just showed | more biryanis |
| anything else? | a brand-new generic list (dosa, pasta…) | more of the same request, or ask "more biryani, or something different?" |
| which one is best for me? | the same generic list again | name ONE from the list on screen, with why |
| which is less spicy? | a new mild search, ignoring the biryani list | compare the cards on screen and answer |
| I'm not sure | the generic fallback | a helpful question, e.g. "Hungry for something rich or light? Want rice, bread or a bowl?" |
| something lighter | a light search, biryani lost | lighter within the thread, or say biryani isn't light and offer a light alternative |
| is the first one good for two people? | "Rated 4 by 173 people": a non-answer | "Serves 1, so for two take 2 (₹X) or the Serves-2 handi" |

**Root cause:** each turn is read on its own. There is no memory of the current request, the cards shown or what was already seen. There are no follow-up intents (more, compare, recommend one, unsure, for N people), and the dead-end replies don't carry the conversation forward.
