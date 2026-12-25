// Food-world words for the scope gate (decision 0011 §2). Owner: Liang. Data only.
// A message with one of these (uncorrected, whole word) has a food signal. Menu words, the lexicon,
// the glossary and ingredient words count too (scope.ts adds them); this list is the rest: food verbs
// and nouns, meals, money and delivery words, moods about eating, and Hinglish food talk.
export const FOOD_SIGNAL_WORDS: readonly string[] = `
food foods foodie eat eats eating ate eaten hungry hunger starving starved famished peckish snack snacks snacking
meal meals dish dishes cuisine cuisines cook cooks cooking cooked recipe recipes taste tastes tasty tasting flavour flavor
flavours flavors delicious yummy yum savoury savory spicy spice spices spiced mild medium hot teekha teekhi mirchi masaledar
bland sweet sour salty tangy crispy crunchy creamy cheesy juicy greasy oily fried fry baked grilled steamed roasted tandoori
breakfast brunch lunch dinner supper nashta tiffin dessert desserts sweets mithai drink drinks beverage beverages
order orders ordering reorder deliver delivery delivered deliveries eta arrive arriving arrival menu menus price prices
priced cost costs costly cheap cheaper cheapest affordable expensive budget rupees rupee rs inr bill fee fees packaging
kitchen kitchens restaurant restaurants cafe dhaba canteen mess hotel bakery chef portion portions serving servings serves
hygiene hygienic rating ratings reviews quantity
plate plates bowl bowls thali combo cart checkout usual favourite favorite craving cravings crave mood comfort healthy
health healthier light lighter heavy filling protein calories calorie carbs fibre fiber fat fats nutrition nutritious
vegetarian veg nonveg vegan jain eggetarian halal allergy allergies allergic allergen allergens intolerant intolerance
gluten dairy lactose nuts nut peanut peanuts ingredient ingredients
khana khaana khane khaane bhook bhookh bhukh bhooka bhookha bhukha bhuk pet khilao khila khaunga khaungi khayenge kha khaa
khao sasta sasti saste mehenga mehnga daam keemat paisa paise mangao mangwao mangwa nashta halka halki bhari tikha
recommend recommendation suggest suggestion surprise pick choose
jaldi fastest quickest der lagegi lagega aayega aaega pahunchega kitni kitna kitne
upvas upvaas vrat fasting navratri ekadashi milega milegi
`.split(/\s+/).filter(Boolean);

/** Words about the service itself (hours, delivery, paying): food world, even with no dish named. */
export const SERVICE_WORDS: readonly string[] = `open opening close closing closed hours timing timings deliver delivery delivering
pay paying payment upi refund track tracking rider late`.split(/\s+/).filter(Boolean);

/**
 * English words that appear in dish or kitchen names but are not food on their own (§2 rule c):
 * "Open Butter Masala", "White Dhokla", "Royal Biryani House". One of these alone never names a dish;
 * it needs a second name word or a food word next to it.
 */
export const NAME_FILLERS: ReadonlySet<string> = new Set(
  `open white royal royale home house classic garden corner club coast backwater bar cabin camp chowk junction lane lounge hut
  shack shop stall stop table room office depot era glory harvest field valley jungle jungli midnight morning night day daybreak
  tales love party power energy regular single large big long thick strong extra only free four three two six quarter piece
  pieces dark purple golden red green black blue velvet blast burst smash smashed melt press pressed pull pour squeeze split
  stack trio mix pack bucket bottle glass jar flask spoon fork iron coal ember grid kettle lantern ledger owl dragon see time late
  game monsieur swiss spanish french basque bangkok birthday congress seasonal exotic fiesta special signature new old original
  famous best good happy little mini mega super grand king queen star sun moon silver lucky magic hot cold fresh simple plain
  daily urban city village town country street station express factory company kitchen kitchens cafe co point place spot
  brothers bros sons family mama papa amma appa uncle aunty bhai baba dada nani dadi`.split(/\s+/).filter(Boolean),
);
