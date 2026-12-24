// Ingredient words for dish answers (decision 0007 §1.4, G3). Owner: Liang.
// We have no ingredient list per dish. A word from this list may appear in an answer only when the
// dish's own name or description has it (or it names a listed allergen). The grader (rule A3) checks
// every answer against this list, so nothing here can be "invented" into a reply.
export const INGREDIENT_WORDS: readonly string[] = [
  // dairy and fats
  "butter", "cream", "ghee", "paneer", "cheese", "curd", "yoghurt", "yogurt", "dahi", "milk", "malai", "khoya", "mawa", "oil",
  // nuts and seeds
  "cashew", "almond", "pistachio", "walnut", "peanut", "groundnut", "coconut", "sesame", "poppy", "melon seed",
  // alliums and aromatics
  "garlic", "onion", "ginger", "shallot", "leek", "chives", "spring onion",
  // vegetables
  "potato", "tomato", "mushroom", "capsicum", "pepper", "carrot", "peas", "spinach", "palak", "methi", "cauliflower", "gobi",
  "cabbage", "brinjal", "baingan", "okra", "bhindi", "corn", "beans", "beetroot", "pumpkin", "radish", "drumstick", "jackfruit",
  "raw banana", "plantain", "lettuce", "cucumber", "olive", "jalapeno", "broccoli", "zucchini", "eggplant", "aloo", "matar",
  // pulses and grains
  "lentil", "dal", "rajma", "chana", "chickpea", "urad", "moong", "toor", "rice", "wheat", "maida", "atta", "semolina", "rava",
  "sooji", "oats", "millet", "ragi", "quinoa", "noodles", "pasta", "bread", "besan", "soya", "tofu",
  // proteins
  "chicken", "mutton", "lamb", "goat", "beef", "pork", "bacon", "ham", "fish", "prawn", "shrimp", "crab", "squid", "egg", "keema",
  // spices and flavourings
  "chilli", "chili", "mustard", "cumin", "jeera", "coriander", "cardamom", "saffron", "clove", "cinnamon", "turmeric", "tamarind",
  "curry leaves", "mint", "basil", "fenugreek", "asafoetida", "hing", "vinegar", "soy sauce", "mayonnaise", "mayo", "honey",
  "sugar", "jaggery", "chocolate", "vanilla", "lemon", "lime", "mango", "pineapple", "raisin", "dates", "gelatin", "msg",
];

const SORTED = [...INGREDIENT_WORDS].sort((a, b) => b.length - a.length);

/** Ingredient words in a text (whole words, longest first, each once). */
export function ingredientWordsIn(text: string): string[] {
  const t = ` ${text.toLowerCase().replace(/[^a-z]+/g, " ")} `;
  const out: string[] = [];
  let rest = t;
  for (const w of SORTED) {
    const re = new RegExp(`(?<=\\s)${w}(?:s|es)?(?=\\s)`);
    if (re.test(rest)) {
      out.push(w);
      rest = rest.replace(new RegExp(`(?<=\\s)${w}(?:s|es)?(?=\\s)`, "g"), " ");
    }
  }
  return out;
}

/** True when the word (or its plural) is in the text as a whole word. */
export function mentions(text: string, word: string): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-z]+/g, " ")} `;
  const w = word.toLowerCase().replace(/[^a-z]+/g, " ").trim();
  return new RegExp(`\\s${w}(?:s|es)?\\s`).test(t);
}
