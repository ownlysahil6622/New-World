# 0031 — Overnight: remember every wish, close the order (round 34)

Date: 2026-12-28 · Owner: Steve · Status: in progress

Sahil's brief (overnight, no questions): a customer should never have to say the same thing twice, and someone
ready to buy should reach payment without being distracted. Parts 1–7 in order, with a restore point before and
after each part.

## Decisions made for Sahil (safest sensible choice)

1. **Restore points are git tags** (`restore/r34-N-...`), pushed to the repo. The live site's gh-pages commit
   before tonight was `028f482f5760` (version nw-1ebf9c0a0b4e). To roll back, republish that commit.
2. **Who does what.** Carmack plans and reviews. Liang builds the agent changes. Werner builds the test bench.
   Guillermo does voice and the version label. Jony and José review wordings. Sam stays out, so Steve makes the
   AI-lead calls.
3. **The test bench comes before Part 1.** Each part needs it to be tested, so it is built first, in new files
   only. The 75 final conversations use foods kept out of the 300 dev ones, and nobody fixing Genie opens them.
4. **"Light" is a real filter**, not just a ranking hint: the customer said it, so every dish must be light.
5. **A cuisine wish leaves out kitchens whose cuisine the data can't confirm.** "Indian" covers the regional
   Indian cuisines in the data (North Indian, South Indian, Punjabi, Mughlai and so on). "Chinese" covers
   Indo-Chinese too.
6. **The closest dish never relaxes diet, allergies or a "no X".** It may miss only one other wish (budget,
   rating, spice, speed, light).
7. **Old tests.** An old test is changed only when it contradicts tonight's brief (for example, it expected a dish
   that breaks a wish the customer said). Each change is listed below with its reason. No test is changed just to
   make it pass.
8. **Checks per part.** The whole test suite runs after each part, not only the touched tests, because Part 1
   touches allergies and prices.
9. **What counts on the test bench.** A yes to the confirm passes if it opens the bill and asks only how to pay
   ("Great. Pay by UPI?"), as in Sahil's example. A swapped dish or kitchen before the yes is a wrong order.
   Asking again after "not ordering" is a failure. "Better than today" is measured against a clean run of the
   version that was live before tonight (tag `restore/r34-0-start`).
10. **"Couldn't find both" on add-on turns.** When the customer adds a drink or a sweet and the kitchen has none,
    Genie says it couldn't find a nearby kitchen with both. The bench now checks that claim against pairs (a fitting
    dish of the same kind and the add-on at one kitchen). This makes the check stricter: the claim fails if any
    such kitchen exists. It replaces the old reading, which counted it as "nothing fits" whenever the main dish
    alone fit. The wording was not changed to get past the bench.
11. **Small choices made while building Part 1.** "I eat egg but no meat" can correct a veg setting that the older
    parser misread from the same words. A bare "yes" to "something without rice instead?" drops the food wish.
    "Start fresh" keeps diet, vegan, Jain and allergies, because they are about the person, not the meal.
12. **Two menu labels corrected.** "Masala Cheese Toastie" was filed as a curry (now a sandwich) and "Ragi Pancakes"
    (banana and maple) as a curry (now a sweet, like "Ragi Banana Pancakes"). A scan of every curry-labelled dish
    for sandwich, toast, pancake, burger, wrap, pizza, roll or fries found only these two. No dish, price or
    ingredient changed.
13. **Grader corrections from the Part 2 review.** Accepted: "That's everything" counts as a no-more claim (and is
    still checked for truth), and a one-pick reply counts as 1 card shown if the app really shows 1. Rejected:
    treating "the two" as unknown when 3+ cards are visible. That would loosen a check.
14. **Part 2 plan (Carmack).** One cleaner for fillers and repeated words that never strips "no / nahi / bina /
    without". One record of the cards on screen, written after the gate. "Move" means "more" only with cards on
    screen and no confirm or bill open. "Something else / kuch aur" after dishes means new dishes, not a restart.
15. **Grader check of "that's everything".** Werner confirmed in the app that a one-pick reply shows 1 card, so
    that count was already right and was not changed. "That's every X / that's everything" is now checked for truth
    (it fails if a fitting dish was not shown). This is stricter: the false-"nothing fits" count went up before the
    fixes that followed. A dish's cuisine is judged by its kitchen's confirmed cuisine (decision 5), so Veg Dhansak
    at a kitchen tagged continental doesn't count as Indian.
16. **"Move" means "more" even after two fillers** ("so umm move move"), but only right after cards and with no
    confirm or bill open. Carmack's limit was one filler; the dev chats need two.
17. **Old test changed in Part 2.** `test/round4.test.ts` ("pehla wala") expected a word pick to open the bill
    directly. It now allows the confirm first, as brief Part 3.1 asks.
18. **Price check for orders with an added item.** The bench now prices every line of a multi-item confirm
    (English "and", Hinglish "aur") with the real bill. A line it can't match fails. If the confirm leaves out the
    size, the total passes when it matches one of the sizes. Genie must name the size in the confirm whenever a
    dish has more than one, so the customer knows what they're paying for.
19. **The "over budget" wording check stays strict** even when no card is on screen. Genie must never quote a total
    without naming the dish.
20. **Food descriptions use the whole menu description** (up to two sentences), not just the first sentence. That
    is where the appetising facts are ("Rich and smoky", "coconut chutney and sambar on the side"). Nothing is
    reworded into new facts.
21. **No more "nothing deep-fried, no butter, cream or cheese" claims.** Genie worked them out from words missing
    in the description, which the data does not prove. The "light" filter stays as it is, but Genie now says only
    what the menu states (for example "one portion").
22. **Part 4 voice rules.** The saved-allergy note is said once per chat (and again when a new allergy is said),
    otherwise folded into the pick. No "!" in replies. One reason per pick. "(sample data)" at most once per chat.
    No review quotes, since they aren't menu facts. "At the heat you asked for" only if the customer said it this
    chat, otherwise "at your usual heat" if saved, otherwise cut.
23. **A named drink shows drinks first.** "Kokum sherbet" is a drink request, so its closest is always a drink. For
    "masala chaas", combos that include it may follow, but drinks lead when there are any.
24. **Interrupting Genie by voice.** On desktop, talking over Genie stops it (the mic stays on and an echo guard
    ignores Genie's own words). On phones, free browser speech tools can't listen and speak reliably at the same
    time, so interrupting stays a tap ("Tap to interrupt" on the voice bar). Corrections of likely mishearings
    never change a quantity, a price or an address; those are asked, not guessed.
25. **"Let me look" timing.** Genie's reasoning runs in the page and briefly blocks it, so a 1-second timer can't
    fire during a search. Instead, "Let me look" (5 wordings each in English and Hinglish, never twice in a row) is
    said when a wait comes from loading, or when the previous turn took longer than a second. The reply follows
    after it, and typed chat is unchanged. Not tested: a real mic and speakers, iOS Safari, and real phone timing.
    Sahil should try these by hand.
26. **The sealed final check found one wrong order.** The 75 sealed chats ran once on the final candidate
    (`restore/r34-7-final-candidate`): 96.1% of replies passed every check in both modes, with no diet or allergy
    breaks, but 1 wrong order of the "quantity" kind. Nobody reads the sealed chats to fix it. Werner builds a new
    quantity-focused dev set from the dev foods, Liang fixes the general cause, and then the sealed set runs once
    more, with only counts printed. Nothing goes live until the sealed set shows 0 wrong orders.
27. **A new quantity test set (120 chats) found 66 wrong quantities on the current code.** "ek aur", "one more",
    "double it", "N plates", "change it to N", "just one" and a quantity said in the order line were missed or
    misread. Every change of quantity after the bill opens needs a fresh confirm before payment. "Another one" after
    the bill opens is asked ("One more of the same, or a different dish?"), never guessed, and never changes the
    dish quietly. "2 kebab" must never become a kebab-plus-biryani card.
28. **Quantity rules.** A food named with a count ("2 kebab please") is one card of that dish times 2, with no
    bread or rice added. "Another one" before the bill opens is +1 of the same dish; after it opens, Genie asks. A
    number of 2 or more next to a food is a quantity; with "log / people / for / of us" it's people; next to
    rating, budget, time or ₹ it's neither.
29. **Part 7: the reply rewriter stays off.** Qwen2.5-0.5B-Instruct (491 MB, Q4) runs at 144 ms per reply on this
    Mac but improved only 2 of 20 replies. A strict fact check rejected every rewrite that changed a fact. Not
    shipped; the experiment lives outside the repo. Better wording comes from Genie's own templates.
30. **The light reason uses only menu facts and shows only on "why".** The form is given only when the dish name
    says it, the portion from the portion note, plus the menu's own light tag. "Kuch thanda" means a cold drink.
    "Kuch garam" means warm comfort food. Hinglish "kuch X" works for every mood that works in English.
31. **Version 34.0 stays live while "do kar do" is fixed.** At the confirm, "do kar do" (make it two) was read as
    yes and billed 1. That is a wrong order, found on the live site after publishing. The old version also had
    it, and was worse on every other check (32 wrong orders on the dev set), so rolling back would not be safer.
    The fix: a Hinglish number word is read as a quantity before any yes. The quantity set gets number-word chats.
32. **"Plate / plates" is always a quantity, never people.** With cards shown and nothing picked, a number (digit
    or word, Hinglish or English) means the top card ×N, then a confirm. The grader stays strict: a yes to a
    re-searched dish after "N plates" counts as a wrong order. Each test chat now gets its own fresh orders
    service.
33. **A group order is never multiplied by a quantity, and a stray "N plates" never becomes people.** On a card
    sized for a group, "do chahiye" asks "2 Dal Fry, or the order for 4 twice?". "Chaar plate" with nothing on
    screen asks "four plates of what?". Any confirm with a line above 10, or a total above 3× the previous one,
    is read back first. Found live (a ₹1,392 confirm for "do chahiye"). The confirm was honest and payment needs
    a PIN, so the version stays live while it's fixed.
