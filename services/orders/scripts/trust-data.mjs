#!/usr/bin/env node
// Demo trust data (decision 0004): sample ratings, reliability and reviews for every
// restaurant and dish in seed/restaurants.json.
//
//   node services/orders/scripts/trust-data.mjs           # rewrite the seed in place
//   node services/orders/scripts/trust-data.mjs --check   # exit 1 if the seed is not what this script makes
//
// THIS IS SAMPLE DATA FOR A PROTOTYPE. The app says so on screen. Nothing here is a real review.
//
// Deterministic: every number comes from a small PRNG seeded by the restaurant or dish id
// (not by file position), so re-running gives byte-identical output, and adding a dish does
// not change anyone else's numbers. Every other field in the file is left exactly as it is.
//
// Ranges (checked again in test/trust-data.test.ts):
//   dish:       rating 3.6-4.9 (1 decimal), ratingCount 20-3000 (mains and combos higher),
//               ordersThisWeek 0-400 (0 when the dish is not available)
//   restaurant: rating 3.7-4.7, ratingCount, onTimePct 82-98, hygiene "A" (most) or "B"
//   reviews:    3 per restaurant, stars 3-5, at least one 3 or 4 with a fair criticism,
//               8-20 words, each about a real dish of that restaurant (dishId)
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const FILE = new URL("../seed/restaurants.json", import.meta.url);

// ---------- PRNG: FNV-1a hash of a string -> mulberry32 ----------
function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
export function rng(key) {
  let a = hash(key);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (r, lo, hi) => lo + r() * (hi - lo);
const pick = (r, list) => list[Math.floor(r() * list.length)];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round1 = (x) => Math.round(x * 10) / 10;
/** Roughly normal, mean 0, sd 1. */
const gauss = (r) => (r() + r() + r() + r() + r() + r() - 3) * Math.SQRT2;
/** mean + sd * gauss, redrawn until it falls inside [lo, hi] (no pile-up at the edges). */
function within(r, mean, sd, lo, hi) {
  for (let i = 0; i < 20; i++) {
    const x = mean + gauss(r) * sd;
    if (x >= lo && x <= hi) return x;
  }
  return clamp(mean, lo, hi);
}

// ---------- Numbers ----------
/** How often a course gets ordered and rated, relative to a main. */
const COURSE_WEIGHT = {
  main: 1, combo: 0.95, rice: 0.85, starter: 0.6, bread: 0.45, dessert: 0.4, drink: 0.35, side: 0.3,
};

function restaurantNumbers(id) {
  const r = rng(`${id}:restaurant`);
  // Most places land 4.0-4.4; a few weaker, a few strong.
  const rating = round1(within(r, 4.2, 0.25, 3.7, 4.7));
  const popularity = Math.exp(between(r, Math.log(0.35), Math.log(1.6))); // scales dish counts
  const ratingCount = Math.round((900 + popularity * 5200 + r() * 600) / 10) * 10;
  const onTimePct = Math.round(within(r, 90 + (rating - 4.2) * 8, 3.5, 82, 98));
  const hygiene = r() < 0.22 ? "B" : "A";
  return { rating, ratingCount, onTimePct, hygiene, popularity };
}

function dishNumbers(dish, rest) {
  const r = rng(`${dish.id}:dish`);
  const rating = round1(within(r, rest.rating + 0.05, 0.3, 3.6, 4.9));
  const w = COURSE_WEIGHT[dish.course] ?? 0.5;
  const raw = 420 * w * rest.popularity * Math.exp(gauss(r) * 0.75);
  const ratingCount = Math.round(clamp(raw, 20, 3000));
  const ordersThisWeek = dish.available
    ? Math.round(clamp(ratingCount * between(r, 0.03, 0.16), 0, 400))
    : 0;
  return { rating, ratingCount, ordersThisWeek };
}

// ---------- Reviews ----------
// Copy written by the food adviser (José): every review names what the eater noticed about
// THAT dish (texture, temperature, portion, packing, value), in a Bengaluru voice, with a
// fair criticism on the 3-4 star ones. A review is two parts:
//   1. an observation from the bank for the dish's kind (biryani, tiffin, curry ...)
//   2. a closer from the bank for its stars (5: happy, 4: mild gripe, 3: real gripe)
// No observation is used twice across the whole seed, closers are used once where the bank
// allows (twice at most, never twice in one restaurant), and the two halves never talk about
// the same thing. Every review text is unique (checked in the test).
//
// Bank lines are "tags | text". {d} is the dish name, {p} its main ingredient. Tags (all must hold):
//   meat     non-veg dish            veg     veg dish             pm      has a meat/fish {p}
//   p        any {p}                 spicy   spice 2 or more      mild    spice 0-1, savoury
//   hot      served hot              cold    served cold          frozen  ice cream, kulfi
//   savoury  not dessert/drink       sweet   dessert              share   serves 2 or more
//   solo     serves 1                jain    Jain dish            gravy   has a gravy/broth/sauce
//   sambar   comes with sambar     crisp    meant to be crisp       rice    rice dish            bread   breads in it
//   up       only on 4-5 star reviews (glowing lines that would contradict a 3-star gripe)
//   redmeat  {p} is chicken/mutton/lamb/pork/beef               combo   a combo of several items
//   has:a/b_c  name or description mentions "a" or "b c"   not:x  it does not   name:x  the name does
// The honesty guards below run on top of the tags, so a mis-tagged line still cannot slip through.

const FIRST = [
  "Priya", "Arjun", "Ananya", "Rahul", "Divya", "Karthik", "Sneha", "Vikram", "Meera", "Rohan",
  "Kavya", "Aditya", "Pooja", "Nikhil", "Lakshmi", "Suresh", "Neha", "Manoj", "Shruti", "Varun",
  "Deepa", "Siddharth", "Aisha", "Imran", "Farah", "Joseph", "Anita", "Ravi", "Swati", "Harish",
  "Nandini", "Gaurav", "Ritu", "Akash", "Bhavana", "Tanvi", "Sameer", "Asha", "Kiran", "Naveen",
];
const LAST_INITIAL = "ABCDGHIJKMNPRSTV".split("");

/** Words that must never appear in a review of a veg dish. Kept in step with the test. */
export const MEAT_WORDS = /\b(chicken|mutton|lamb|goat|fish|prawns?|crab|eggs?|meat|beef|pork|keema|seafood|bones?|kebabs?)\b/i;
/** Spice talk (complaint or praise): only on dishes at spice level 2 or more. */
export const SPICE_WORDS = /\b(spicy|spicier|chilli|chillies|heat|fiery|sweat|burn(t|ing)?)\b/i;

const OBS = {
  tiffin: [
    "has:paper | The {d} was huge and paper thin, crisp end to end.",
    "has:benne/butter | Butter on the {d} was generous, very Davangere.",
    "has:podi | Podi on the {d} was coarse and smoky, good with ghee.",
    "has:ragi | Ragi in the {d} made it earthy and filling.",
    "has:neer | The {d} were soft and lacy, melted in the mouth.",
    "has:set | The {d} were spongy and soaked up the chutney.",
    "has:rava | The {d} was lacy with crisp holes, nicely done.",
    "has:millet | The millet {d} was crisp, I did not miss rice.",
    "has:pesarattu | The {d} was green and fresh, lovely with ginger chutney.",
    "has:cheese | Cheese in the {d} was melted all through.",
    "has:paneer | Paneer bhurji in the {d} was soft and well spiced.",
    "has:masala | The potato palya in the {d} was soft and well tempered.",
    "has:mysore | The red chutney inside the {d} had a good garlic punch.",
    "has:keema | Keema inside the {d} was rich and well cooked.",
    "has:egg | The egg on the {d} was cooked through and peppery.",
    "has:peanut | Peanut chutney with the {d} was thick and nutty.",
    "has:onion | Onions on the {d} were nicely caramelised.",
    "has:schezwan/jini/spring | A fun street-style {d}, the kids loved it.",
    "The {d} was folded neatly and stayed crisp in the box.",
    "Chutney and sambar came in separate tubs with the {d}, no spills.",
    "The {d} had a golden, evenly roasted underside.",
    "has:oats | The oats {d} was crisp and did not taste healthy, in a good way.",
    "has:adai | The {d} was thick and protein-rich, a proper meal.",
    "has:jain | The Jain sambar with the {d} still had good flavour.",
    "crisp | The {d} stayed crisp all the way to my door.",
    "has:idli/dosa/dose/vada/vade/bath/upma/pongal | The {d} tasted like a proper darshini breakfast.",
    "has:chutney | Coconut chutney with the {d} was fresh, not sour.",
    "has:sambar | Sambar with the {d} was hot and nicely tangy.",
    "has:idli | Idlis in the {d} were soft and light, not dense.",
    "has:dosa | The {d} was thin with a golden edge, just how I like it.",
    "has:vada | Vada in the {d} was crisp outside and soft inside.",
    "has:ghee | You can actually taste the ghee in the {d}.",
    "has:cashew | Roasted cashews in almost every bite of the {d}.",
    "has:bath/upma | The {d} was soft and well tempered, lovely curry leaf smell.",
    "Good {d}, light on the stomach before a long office day.",
    "Ordered the {d} for a lazy Sunday breakfast.",
    "up | My amma approved of the {d}, which is rare.",
    "The {d} tasted homely, not restaurant-heavy.",
    "spicy | The {d} had a good spicy edge and swalpa tang.",
    "mild | The {d} was gentle and comforting, good for a sick day.",
    "jain | Glad the {d} is properly Jain, no onion or garlic.",
    "has:sagu | The sagu with the {d} was a nice change from sambar.",
    "has:kesari | Kesari in the {d} was not too sweet, good balance.",
    "has:paniyaram | The {d} had crisp edges and soft centres.",
    "has:millet | Millet in the {d} cooked soft, not grainy at all.",
    "solo | The {d} was enough for one hungry person.",
    "The {d} felt freshly made, not reheated.",
    "has:pongal | The {d} was buttery and peppery, proper winter food.",
    "has:ragi/mudde | The {d} was filling, the ragi was smooth and hot.",
    "has:puttu | Puttu in the {d} was moist and steamed just right.",
    "has:appam | Appams in the {d} had lacy edges and a soft middle.",
    "has:bath | The {d} was soft with a good ghee aroma.",
    "has:saaru/rasam | The saaru with the {d} was thin and peppery, like home.",
    "has:podi | Podi on the {d} was coarse and fragrant with ghee.",
    "has:chutney | The {d} came with two chutneys, both freshly ground.",
    "The {d} reminded me of a lazy Sunday morning.",
    "The {d} was light enough for breakfast before work.",
    "Packed the {d} and chutney separately, so nothing went soggy.",
  ],
  curry: [
    "gravy | The gravy in the {d} was thick and properly cooked down.",
    "gravy rice | Rich {d}, went really well with plain rice.",
    "redmeat | The {p} in the {d} was tender and fell apart easily.",
    "pm | Good amount of {p} in the {d}, not just gravy.",
    "pm | Big, well cooked pieces of {p} in the {d}.",
    "has:coconut | The coconut in the {d} came through nicely, not overpowering.",
    "meat has:fish/meen/bhetki | The fish in the {d} was fresh, no smell at all.",
    "meat has:prawn | Prawns in the {d} were plump and not rubbery.",
    "meat has:mutton/goat | The mutton in the {d} was soft, clearly slow cooked.",
    "meat has:chicken | Chicken in the {d} was juicy, the masala went all the way in.",
    "meat has:crab | Crab in the {d} was messy work but worth every bit.",
    "has:paneer | Paneer in the {d} was soft and fresh, not rubbery.",
    "has:dal | The {d} tasted like dal from home, simple and good.",
    "has:tadka/tempering/tempered | Could smell the tempering in the {d} as soon as I opened it.",
    "has:brinjal | The brinjals in the {d} were soft and soaked up the masala.",
    "has:tamarind/kokum/kudampuli | Nice sour note from the tamarind in the {d}.",
    "has:mustard | The mustard in the {d} had a sharp, clean bite.",
    "spicy | The {d} had proper heat, the kind that builds slowly.",
    "spicy | The {d} is properly spicy, keep water nearby.",
    "mild | The {d} was mild and comforting, good for kids too.",
    "veg | Ordered the {d} for a weeknight veg dinner, quite satisfying.",
    "Not too oily, the {d} tasted like home food.",
    "has:masala/curry/dal/sabzi/gravy/rassa/kurma/korma/saaru | The {d} reminded me of my aunt's cooking in Mysuru.",
    "The {d} came in a leak-proof tub, no mess at all.",
    "has:coconut_milk/cream | Silky {d}, the creaminess really made it.",
    "has:whole_spice | You could taste the whole spices in the {d}.",
    "up | The {d} was even better the next day for lunch.",
    "has:stew/broth | The {d} was light and soupy, very soothing.",
    "has:peanut/sesame | Nutty, rich {d}, the peanut and sesame base is lovely.",
    "has:banana_leaf | The {d} came steamed in banana leaf, smelled amazing.",
    "has:kolhapuri/malvani/chettinad/andhra/kashmiri/rajasthani/malabar/goan/kodagu | Real regional flavour in the {d}, not a generic masala.",
    "has:curd | The curd base in the {d} was smooth, no splitting.",
    "name:rajma/chole/chana | The {d} was creamy and well soaked, very North Indian home style.",
    "has:kadhi | The {d} was tangy and smooth, pakoras still a bit firm.",
    "has:papad | The {d} is such a clever dish, papad soft but not soggy.",
    "has:masala/curry/gravy | Good, honest {d}, no food colour that I could see.",
    "up | Finished every bit of the {d}, nothing left.",
    "The {d} tasted fresh, not like a big batch made at noon.",
    "veg has:vegetable | The vegetables in the {d} still had some bite.",
    "has:dal | The {d} was thick and creamy, not watery like most places.",
    "has:dal | A bowl of {d} and rice, nothing better on a tired day.",
    "has:coconut | The {d} had a freshly ground coconut taste, not packet stuff.",
    "has:paneer | Paneer cubes in the {d} were big and soft.",
    "jain | No onion or garlic, yet the {d} does not taste like a compromise.",
    "has:mutton/goat/lamb/beef/pork not:brain | The {d} tasted slow cooked, the meat was falling apart.",
    "redmeat | No chewy bits, the {p} in the {d} was cooked right.",
    "pm | The {p} in the {d} had soaked up the masala nicely.",
    "has:mangalorean/malvani/konkan/coastal | The {d} tastes like the coast, proper coconut and masala.",
    "has:masala/curry/gravy/rassa/gassi/sukka | The masala in the {d} tasted freshly ground.",
    "The {d} had a lovely colour and smell when I opened the lid.",
    "Proper home-style {d}, like a friend's mother would make.",
    "has:tomato | Tangy tomato base in the {d}, very comforting.",
    "has:garlic | Lots of garlic in the {d}, the way I like it.",
    "has:cashew | Cashew paste made the {d} rich without being heavy.",
    "has:ghee | The ghee in the {d} gave it a lovely smell.",
    "has:poppy | The roasted coconut and poppy seed masala in the {d} was really aromatic.",
    "has:soy | Garlic and soy came through well in the {d}.",
    "has:tapioca | The tapioca with the {d} was soft and buttery.",
    "has:panko | The cutlet in the {d} was still crunchy, curry nicely sweet.",
    "has:raisin | Raisins in the {d} gave little sweet pops, very Bengali.",
    "has:cheese | The cheese stew in the {d} was so comforting.",
    "has:green_curry | The {d} was fragrant and creamy, close to what I had in Bangkok.",
    "has:kokum/kudampuli/tamarind/goraka | The {d} had a clean sourness that cut the richness.",
    "has:coconut_milk | Coconut milk in the {d} was light and fresh.",
    "has:mustard | Mustard in the {d} gave a sharp, lovely bite.",
    "has:poppy | The {d} was nutty and smooth from the poppy seed.",
    "gravy | The {d} had depth, the onions were cooked down slowly.",
    "veg gravy | The {d} was homely and balanced, not swimming in oil.",
    "has:paneer | The paneer in the {d} was soft and milky, clearly fresh.",
    "has:dal/lentil | The {d} was creamy without being heavy.",
    "has:greens/saag/spinach/gongura | The greens in the {d} tasted fresh and earthy.",
    "has:jackfruit | Jackfruit in the {d} was tender and soaked up the masala.",
    "meat has:pork | Pork in the {d} was tender with a little fat, very good.",
    "meat has:beef | Beef in the {d} was soft and full of pepper.",
    "has:mushroom | Mushrooms in the {d} were meaty and well browned.",
    "has:tofu | Tofu in the {d} held its shape and took the sauce well.",
  ],
  dip: [
    "The {d} was smoky and smooth, pita still soft.",
    "has:tahini | Good tahini in the {d}, nutty and not bitter.",
    "Generous tub of {d}, lasted two evenings.",
  ],
  dry: [
    "crisp | The {d} had a good crust and stayed crisp on arrival.",
    "pm | The {p} in the {d} was juicy inside and nicely charred outside.",
    "has:kebab/seekh/tikka/tandoor | The {d} was smoky and soft, clearly off a real grill.",
    "has:ghee_roast | That tangy ghee roast masala clung to every piece of the {d}.",
    "has:curry_leaves | Fried curry leaves on the {d} were a nice touch.",
    "spicy | The {d} had a solid chilli kick, great with a cold drink.",
    "The {d} was roasted properly, no oil pooling at the bottom.",
    "Finished the whole {d} during the match, very snackable.",
    "has:pepper | Lots of crushed pepper on the {d}, really fragrant.",
    "has:papaya | The {d} was so tender, the marinade clearly works.",
    "has:boneless | Boneless pieces in the {d}, so easy to eat.",
    "has:shallot | The {d} had sweet shallots roasted right in.",
    "meat has:mutton not:brain | Mutton in the {d} was soft, no chewy bits.",
    "has:panko/katsu | Panko on the {d} was still crunchy when I opened it.",
    "has:brain | The {d} was creamy and peppery, an acquired taste done well.",
    "Pieces in the {d} were even sized, so everything cooked through.",
    "has:coconut_oil | The {d} smelled of coconut oil, very Kerala.",
    "has:charcoal | You could taste the charcoal on the {d}.",
    "has:semolina/rava | The rava crust on the {d} was crunchy and not oily.",
    "has:yoghurt | The {d} was tender, the yoghurt marinade really works.",
    "has:glaze | The glaze on the {d} was sticky in a good way.",
    "has:batter | Light batter on the {d}, it did not go soggy.",
    "Even after the ride, the {d} was not dried out.",
    "veg | The {d} was a good vegetarian starter, plenty of flavour.",
  ],
  share: [
    "The {d} fed two of us properly with a little left over.",
    "Everything in the {d} came in separate, labelled boxes.",
    "Good variety in the {d}, every item tasted different.",
    "up | Ordered the {d} for a date night at home.",
    "The {d} is better value than ordering each item alone.",
    "The {d} was enough for me and my roommate after a long day.",
    "combo has:biryani | Biryani in the {d} was the star, nicely layered.",
    "combo has:naan/paratha/roti | Breads in the {d} were still soft when they arrived.",
    "combo has:phirni | The phirni in the {d} was a sweet surprise at the end.",
    "pm | Lots of {p} in the {d}, nobody went hungry.",
    "combo has:kebab/tikka/seekh | Kebabs in the {d} were juicy and well marinated.",
    "combo has:dal_makhani | Dal makhani in the {d} was creamy and slow cooked.",
    "combo has:neer_dosa | Neer dosas in the {d} were thin and soft, lovely.",
    "combo has:appam | Appams in the {d} had lacy, crisp edges.",
    "combo has:momo | Momos in the {d} were plump and juicy.",
    "combo has:nigiri/sushi | Fish in the {d} tasted fresh and the rice was right.",
    "jain has:packed_separately | Both thalis in the {d} were properly Jain and packed apart.",
    "up | Ordered the {d} when my sister visited, she loved it.",
    "Proper weekend spread, the {d} covered everything we wanted.",
    "combo has:satay | Satay in the {d} came with a peanut sauce we fought over.",
    "The {d} was well packed, each part in its own box.",
    "We split the {d} two ways and both were full.",
    "Good variety in the {d} for a date night at home.",
  ],
  party: [
    "The {d} fed the whole group.",
    "Good {d} for a house party.",
    "Everyone at home liked the {d}.",
    "savoury | The {d} sorted our team lunch, everyone found something.",
    "Ordered the {d} for a house party of five, it stretched fine.",
    "The {d} arrived well packed, nothing tipped over.",
    "up | Easy win for a get-together, the {d} needs no planning.",
    "up | The kids finished most of the {d} before we adults got any.",
    "savoury up | Ordered the {d} for a Friday office party, gone in minutes.",
    "Every box in the {d} was labelled, made serving easy.",
    "The {d} worked out cheaper per head than ordering separately.",
    "has:paratha | Parathas in the {d} were still warm and soft.",
    "has:waffle | Waffles in the {d} were each a different flavour, nice mix.",
    "has:sundae | Sundaes in the {d} came in an insulated box, barely melted.",
    "has:roll | Rolls in the {d} were cut in half, easy to share.",
    "has:guacamole | Tacos in the {d} held up and the guacamole was fresh.",
    "has:litti | Litti in the {d} were smoky and the chokha was spot on.",
    "has:dhokla | Dhokla in the {d} was soft and spongy, khandvi too.",
    "has:biryani | Biryani in the {d} disappeared first, as expected.",
    "Every box in the {d} was labelled, very easy to share.",
    "The {d} fed the whole team with some left over.",
    "meat has:kebab/tikka/seekh/al_faham | Kebabs in the {d} were still juicy when we opened them.",
    "Good mix in the {d}, everyone found something they liked.",
    "Ordered the {d} for a house party, it vanished fast.",
    "has:rice | Rice in the {d} was enough for everyone.",
  ],
  biryani: [
    "rice not:samba | Rice in the {d} was long and separate, not mushy.",
    "The {d} smelled amazing the moment I opened the box.",
    "pm | The {p} in the {d} was soft and well marinated.",
    "has:raita | Raita with the {d} was thick and cold, nice contrast.",
    "has:salan | The salan with the {d} had a good tang.",
    "has:roasted_in_masala | Eggs in the {d} were roasted in masala first, nice touch.",
    "has:donne | The {d} came in an areca leaf donne, felt very local.",
    "has:mint | The {d} had a fresh mint and coriander flavour, very Bengaluru.",
    "has:potato | The potato in the {d} soaked up all the flavour.",
    "has:seeraga_samba | Seeraga samba rice in the {d} is short and fragrant, loved it.",
    "has:sweet_saffron | The {d} is sweet and fragrant, unusual but lovely.",
    "has:brinjal | Brinjal curry with the {d} was a great pairing.",
    "Masala in the {d} was evenly mixed, no bland patches.",
    "spicy | The {d} had a steady spicy warmth throughout.",
    "has:mint | Lots of fresh mint in the {d}, very fragrant.",
    "has:raita | Raita with the {d} was thick and cooling.",
    "veg | The {d} was fragrant, vegetables were not mushy.",
    "The {d} had rice that was long and separate.",
  ],
  chaat: [
    "has:water/pani | Pani for the {d} came separately, so the puris stayed crisp.",
    "has:pav | Pavs with the {d} were buttery and toasted properly.",
    "Tangy, sweet and crunchy, the {d} tasted like a street stall.",
    "up | The {d} brought back evenings at my college canteen.",
    "has:sev | Sev on the {d} was still crunchy on arrival.",
    "has:steamed | The {d} was soft inside with a nice crisp edge.",
    "has:peanut | Masala peanuts in the {d} gave it a great crunch.",
    "has:sprout | The {d} with sprouts felt lighter than the usual version.",
    "jain | The {d} is properly Jain and still tastes lively.",
    "spicy | The {d} has a good tangy and spicy punch.",
    "has:tomato | The {d} was tangy and comforting, nice with rotli.",
    "Good evening snack, the {d} with a cup of chai was perfect.",
    "has:puffed_rice | Puffed rice in the {d} was still crisp.",
  ],
  thali: [
    "The {d} felt like a proper home lunch, nothing missing.",
    "Every item in the {d} tasted different, no shared base gravy.",
    "has:rasam | Rasam in the {d} was peppery and hot, my favourite part.",
    "meat has:fried_fish | The fried fish in the {d} was crisp and fresh.",
    "The {d} was filling, did not need dinner after it.",
    "has:sweet | The sweet at the end of the {d} was a nice finish.",
    "has:pickle | The pickle with the {d} tasted homemade.",
    "has:buttermilk | Buttermilk with the {d} was cold and well salted.",
    "Every item in the {d} tasted different, not one masala for all.",
    "jain | The {d} was fully Jain, my grandmother was happy.",
    "has:rice | The {d} had plenty of rice, a proper lunch.",
    "The {d} came in a compartment box, nothing mixed.",
    "has:payasa/payasam/kheer/churma | The sweet in the {d} was a lovely finish.",
  ],
  momo: [
    "has:steamed | The {d} were soft and steamed just right, not doughy.",
    "has:fried | The {d} were crisp all over and not oily inside.",
    "has:pan-fried | Golden, crunchy bottoms on the {d}, soft on top.",
    "has:tandoori | The {d} had a smoky char from the tandoor.",
    "has:achar | The tomato-sesame achar with the {d} was the best part.",
    "has:cheese | Cheese in the {d} oozed out with every bite.",
    "has:kurkure | The cornflake coat on the {d} stayed crunchy on the ride.",
    "has:afghani | The creamy sauce on the {d} was rich and peppery.",
    "has:butter | The butter garlic toss on the {d} was addictive.",
    "Pleats on the {d} were neat, clearly hand folded.",
    "The {d} had a well seasoned filling, not bland.",
    "The {d} came with extra chutney without asking.",
    "has:ragi | Ragi wrappers on the {d} were earthy and held well.",
    "has:whole_wheat | Whole wheat skins on the {d} were thin, not chewy.",
    "veg has:cabbage | The {d} had a juicy cabbage and ginger filling.",
    "meat | Juicy, well spiced filling in the {d}.",
    "has:momo | The {d} had thin skins and a juicy filling.",
    "has:broth/jhol | The broth with the {d} was sour and warming, loved it.",
    "has:jelly | The {d} was cold, slippery and garlicky, like the stalls up north.",
    "spicy | The {d} came with a fiery red chutney on the side.",
    "has:momo | The {d} arrived warm, skins not stuck together.",
    "spicy has:chilli_oil | Chilli oil on the {d} was fragrant, not just hot.",
  ],
  noodles: [
    "has:hakka | The {d} were not greasy, good wok toss.",
    "has:pan-fried | The crisp noodles in the {d} held up under the gravy.",
    "has:singapore | The {d} had a nice light curry flavour.",
    "has:burnt_garlic | Burnt garlic in the {d} was fragrant, not bitter.",
    "The {d} were evenly coated, no dry clumps.",
    "Vegetables in the {d} were cut fine and still crunchy.",
    "Noodles in the {d} had good bite, not soggy at all.",
    "has:broth | The broth in the {d} was deep and clearly simmered for hours.",
    "has:egg has:stir | Egg was nicely scrambled through the {d}.",
    "has:soft_egg | The soft egg in the {d} was perfectly jammy.",
    "has:stir/schezwan/chowmein | Strong wok smell on the {d}, like a proper Chinese joint.",
    "spicy | The {d} is properly spicy, cleared my sinuses.",
    "has:herb/lime | Fresh herbs and lime with the {d} made it bright.",
    "has:cheese | Cheese in the {d} melted into the soup, so comforting.",
    "hot | The {d} was perfect for a rainy Bengaluru evening.",
    "has:greens | The {d} was light and warming, good when you feel low.",
    "has:broth | Broth in the {d} was rich, noodles came separately.",
    "nonveg has:soft_egg | The egg in the {d} had a jammy yolk.",
    "has:wok/tossed/high_flame | The {d} had that smoky wok taste.",
    "has:cabbage | Vegetables in the {d} were crunchy, not overcooked.",
    "Noodles in the {d} were springy and not clumped.",
    "The {d} was not oily, which is rare for delivery noodles.",
    "jain | The {d} was properly Jain and tasted good.",
  ],
  pizza: [
    "has:thin | The thin crust on the {d} snapped cleanly, no floppy middle.",
    "has:cheese_burst | The cheese burst rim on the {d} was properly gooey.",
    "has:pan | The pan base of the {d} was soft and fluffy, like a bread.",
    "has:wood-fired/sourdough | The {d} had a smoky, blistered edge from the wood oven.",
    "has:whole_wheat | The whole wheat base of the {d} was nutty and still light.",
    "has:paneer | Paneer on the {d} was soft and well marinated, not rubbery.",
    "has:jalapeño | Jalapeños on the {d} gave it a nice tangy kick.",
    "has:basil | Fresh basil on the {d} made it smell lovely.",
    "has:corn | Sweet corn on the {d} was plump and evenly spread.",
    "has:olives | Olives on the {d} were briny and generous.",
    "Slices of the {d} were cut cleanly, easy to share.",
    "Sauce on the {d} was tangy and spread right to the rim.",
    "The {d} was still hot when I opened the box.",
    "jain | Glad the {d} is properly Jain, still full of flavour.",
    "has:pepperoni | Pepperoni on the {d} crisped up at the edges.",
    "has:pesto | Pesto on the {d} was bright and garlicky.",
    "has:makhani | The makhani sauce on the {d} was buttery and mild.",
    "has:mushroom | Mushrooms on the {d} were sautéed first, not watery.",
    "The base of the {d} was thin and still crisp at the edges.",
    "Cheese on the {d} was stretchy and not greasy.",
    "has:mushroom/olive | Toppings on the {d} went all the way to the edge.",
    "pm | Decent amount of {p} on the {d}, not just a few bits.",
    "The {d} arrived in a vented box, so no soggy base.",
  ],
  pasta: [
    "Pasta in the {d} was al dente, not overcooked.",
    "has:cream | The sauce on the {d} was creamy but not heavy.",
    "has:lasagne | The {d} held its layers even after the ride.",
    "has:parmesan | Good parmesan in the {d}, you could taste it.",
    "has:tomato_sauce/arrabbiata | Tomato sauce in the {d} tasted fresh, not from a can.",
    "has:black_pepper | Lots of black pepper in the {d}, nicely sharp.",
  ],
  burger: [
    "The bun on the {d} was soft and toasted, held together.",
    "pm | The {p} patty in the {d} was juicy with crisp edges.",
    "has:fried_egg | The fried egg in the {d} was messy but good.",
    "veg | The {d} patty did not fall apart, rare for a veg burger.",
    "The {d} came wrapped tight, nothing slid out.",
    "has:caramelised_onion | Caramelised onions in the {d} were sweet and rich.",
  ],
  roll: [
    "The {d} was tightly wrapped and easy to eat at my desk.",
    "has:tortilla | The tortilla on the {d} was soft and warm.",
    "has:beans | Beans in the {d} were creamy and well seasoned.",
    "has:baguette | Baguette on the {d} was crisp and the pickles were sharp.",
    "has:nori | The {d} was neatly cut and the nori still crisp.",
    "has:grilled_paneer | Grilled paneer in the {d} had good char.",
    "has:avocado | Avocado in the {d} was fresh and not brown.",
    "Filling went all the way to the end of the {d}.",
    "nonveg has:egg | The egg layer in the {d} was thin and well cooked.",
    "has:toum/garlic | Garlic sauce in the {d} was strong and creamy.",
    "has:pickle | Pickles in the {d} cut through nicely.",
    "has:tortilla | Tortilla on the {d} was soft and did not tear.",
    "The {d} was wrapped tight in foil, stayed together.",
    "Good filling to bread ratio in the {d}.",
    "pm | Plenty of {p} in the {d}, not just onions.",
  ],
  sandwich: [
    "has:toast | Bread in the {d} was toasted crisp, not soggy.",
    "has:butter | Generous butter on the {d}, like an old Irani cafe.",
    "has:green_chutney | Green chutney in the {d} was fresh and zingy.",
    "has:curry_leaves | The {d} smelled of curry leaves, very Iyengar bakery.",
    "has:pastry | The {d} was flaky, layers still crisp.",
    "pm | Plenty of {p} in the {d}, properly stacked.",
    "has:potato | The potato filling in the {d} was well spiced.",
    "has:bhurji | Paneer bhurji in the {d} was soft and well spiced.",
    "The {d} was perfect with a cutting chai at 4 pm.",
    "has:butter | The {d} was buttery and toasted golden.",
    "has:cheese | Cheese in the {d} was still melty when it arrived.",
    "The {d} was cut neatly and packed so it did not go soggy.",
    "has:chutney | Green chutney in the {d} was fresh and tangy.",
    "Good, generous filling in the {d}.",
    "has:bun | The bun in the {d} was soft and fresh.",
  ],
  breakfast: [
    "has:omelette | The {d} was fluffy and well seasoned.",
    "nonveg has:egg | The egg in the {d} was cooked just right.",
    "has:oats | The {d} was creamy and not too sweet, nice before gym.",
    "has:banana | Banana in the {d} was ripe and fresh.",
    "has:sausage | Sausage in the {d} was browned well.",
    "has:tofu | Tofu scramble in the {d} was actually tasty, surprised me.",
    "has:butter_tea | Butter tea with the {d} was salty and warming, like in the hills.",
    "has:sourdough | Sourdough with the {d} was proper, chewy and tangy.",
    "up | Good {d} for a slow Saturday morning.",
    "has:pancake | The {d} were fluffy and soaked up the syrup well.",
    "has:blueberr | Real blueberries in the {d}, not jam.",
    "has:potato | Potato in the {d} was cooked through and crisp.",
    "has:coconut | The coconut gravy with the {d} is a Goan classic done well.",
    "has:paratha | The {d} was a proper Punjabi breakfast.",
    "nonveg has:egg | Eggs in the {d} were soft and not rubbery at all.",
    "has:oats | The {d} was creamy and kept me full till lunch.",
    "has:chai | The chai with the {d} was strong and hot.",
    "The {d} made a lazy Sunday morning better.",
    "The {d} was well portioned for breakfast.",
  ],
  bowl: [
    "has:salad | The {d} had crisp, cold leaves, nothing wilted.",
    "has:vinaigrette | The vinaigrette on the {d} was bright and sharp.",
    "has:feta | Feta in the {d} was creamy and salty.",
    "has:halloumi | Halloumi in the {d} was squeaky and golden.",
    "has:paneer | Paneer in the {d} was soft and well marinated.",
    "has:tofu | Tofu in the {d} was crisp outside, soft inside.",
    "has:falafel | The falafel in the {d} stayed crisp.",
    "has:seeds | The seeds in the {d} gave a good crunch.",
    "has:pomegranate | Pomegranate in the {d} was juicy and sweet.",
    "has:rocket | Rocket in the {d} was peppery and fresh.",
    "has:prawn | Prawns in the {d} were juicy, not rubbery.",
    "has:caesar | The Caesar dressing on the {d} was tangy and rich.",
    "has:couscous | Couscous in the {d} was fluffy and well seasoned.",
    "has:soba | Soba in the {d} was chilled and springy.",
    "Everything in the {d} was fresh and crunchy.",
    "has:millet | Millet in the {d} was fluffy and filling.",
    "has:sprout | Sprouts in the {d} were fresh, not smelly.",
    "has:fruit | Fruit in the {d} was ripe and cut fresh.",
    "The {d} kept me full till evening without feeling heavy.",
    "has:guacamole | Guacamole with the {d} was bright and fresh.",
    "has:soya | Soya chunks in the {d} were soft and soaked in masala.",
    "Nicely balanced {d}, did not feel like diet food.",
    "has:curd | The curd in the {d} was thick and fresh.",
    "has:granola | Granola in the {d} stayed crunchy, packed separately.",
    "has:herbs | Lots of fresh herbs in the {d}, very bright.",
    "has:quinoa | Quinoa in the {d} was fluffy, not mushy.",
    "meat has:chicken | Grilled chicken in the {d} was juicy, not dry.",
    "has:dressing | Dressing came on the side for the {d}, so nothing wilted.",
    "The {d} was colourful and actually filling.",
  ],
  soup: [
    "The {d} arrived steaming, sealed well.",
    "has:pepper | The {d} was peppery and cleared my blocked nose.",
    "has:crispy_fried_noodles/crispy_noodles/fried_noodles | Crispy noodles on the {d} were a nice crunch.",
    "has:lemongrass | Lemongrass in the {d} was fresh and strong.",
    "has:basil | The {d} tasted of real roasted tomatoes and basil.",
    "has:bone_broth | The {d} was rich and clear, clearly slow simmered.",
    "Light {d}, perfect for a rainy evening.",
    "has:lentil | The {d} was thick and warming, like a hug.",
    "has:rice_noodles | Rice noodles in the {d} were soft and not clumped.",
    "has:herbs | Fresh herbs came on the side for the {d}, so they stayed green.",
    "has:broth | The broth in the {d} was clear and deeply flavoured.",
    "has:tomato | The {d} was tangy and comforting, good with rice.",
    "The {d} came in a leak-proof tub, nothing spilled.",
  ],
  rice: [
    "Rice in the {d} was separate and not oily.",
    "has:tossed/fried_with | The {d} had a nice smoky wok flavour.",
    "has:cumin | The {d} smelled of ghee and cumin, simple and good.",
    "has:kimchi | Kimchi in the {d} gave it a nice sour funk.",
    "has:fried_egg | The fried egg on the {d} had a runny yolk.",
    "jain | The {d} is properly Jain and still flavourful.",
    "has:curd_rice | The {d} was cool and soothing on a hot day.",
    "pm | Good bits of {p} all through the {d}.",
    "has:salsa/tomato | The {d} had a mild tomato flavour, good with beans.",
    "The {d} was fluffy and well seasoned, a good side.",
    "has:egg | Plenty of egg through the {d}, good protein.",
  ],
  bread: [
    "hot | The {d} was soft and still warm on arrival.",
    "has:layered/laccha | Layers in the {d} pulled apart nicely, lots of ghee.",
    "has:tandoor | The {d} had proper tandoor char spots.",
    "has:stuffed | Stuffing in the {d} went edge to edge.",
    "has:butter | A big blob of butter on the {d}, no complaints.",
    "meat has:keema | The keema in the {d} was well spiced and not dry.",
    "has:jowar | The {d} tasted rustic and wholesome, like North Karnataka food.",
    "has:puri | Puris in the {d} were puffed and not oily.",
    "has:aloo | The aloo sabzi with the {d} was simple and good.",
    "has:curd | Curd and pickle with the {d} made it a full meal.",
    "has:butter | The {d} was soft and buttery, gone in minutes.",
    "has:ghee | The {d} was brushed with ghee, smelled lovely.",
    "has:flaky/layered | The {d} was flaky and pulled apart in layers.",
    "has:wheat | The {d} was soft and wholesome, wrapped in foil.",
    "has:sourdough | Proper sour tang and crust on the {d}.",
    "The {d} was soft even an hour later.",
    "has:stuffed/stuffing | The stuffing in the {d} was well seasoned all the way through.",
  ],
  frozen: [
    "has:sorbet | The {d} was sharp and fruity, very refreshing.",
    "has:sorbet | The {d} tasted like real fruit, no milky heaviness.",
    "has:gelato | The {d} was dense and smooth, proper gelato texture.",
    "has:kulfi | The {d} was dense and milky, the old-fashioned kind.",
    "has:matka | The {d} came in a little clay pot, very nostalgic.",
    "has:falooda | Falooda with the {d} had soft vermicelli and plenty of basil seeds.",
    "has:cone | The cone with the {d} was still crisp.",
    "has:tub | The {d} tub lasted us two nights.",
    "has:chocolate | The {d} had a deep cocoa flavour.",
    "has:coffee | The {d} tasted of strong filter coffee, loved it.",
    "has:sitaphal/chikoo/jackfruit | The {d} tasted of fresh fruit, not syrup.",
    "has:vanilla | You can see the vanilla seeds in the {d}.",
    "has:coconut | The {d} had real coconut flavour.",
    "has:sundae | The {d} had lots of layers, every spoon was different.",
    "has:fudge | Hot fudge on the {d} was thick and glossy.",
    "has:caramel | The caramel in the {d} was nicely salty.",
    "has:almond/cashew/walnut/hazelnut | Plenty of nuts in the {d}, good crunch.",
    "has:rose/gulkand | The {d} had a gentle rose flavour, not perfumey.",
    "The {d} was packed with ice packs, barely melted.",
    "Smooth {d}, not too sweet.",
    "has:dairy-free | The {d} was creamy for something dairy-free.",
    "has:guava/chilli | The {d} had a fun little chilli kick at the end.",
    "The {d} came in a cold box, still firm on arrival.",
    "has:mango | The {d} tasted of real mango, not essence.",
    "has:pistachio | The {d} was dense and creamy, lots of pistachio.",
    "has:brittle | The sesame brittle in the {d} was a lovely crunch.",
    "has:jaggery | The {d} had a deep jaggery flavour, not just sugar.",
    "not:sorbet | Creamy {d}, no icy crystals at all.",
  ],
  sweet: [
    "has:sponge | The sponge in the {d} was soft and moist, not dry.",
    "has:cream | Cream on the {d} was light, not greasy.",
    "has:ganache | The ganache on the {d} was rich and glossy.",
    "has:eggless | Could not tell the {d} was eggless, very soft.",
    "has:cheesecake | The {d} was creamy with a crisp biscuit base.",
    "has:biscuit | The biscuit base of the {d} was crunchy.",
    "has:slice | The {d} slice was a generous size.",
    "has:jar | The {d} jar was easy to eat on the go.",
    "has:cupcakes | The {d} were soft, and the frosting held its shape.",
    "has:syrup | The {d} was soaked through, not dry in the middle.",
    "has:saffron | The {d} had a lovely saffron colour and smell.",
    "has:pistachio | Lots of pistachio on the {d}.",
    "has:chhena | The {d} was soft and spongy, fresh chhena.",
    "has:jaggery | The {d} had a deep jaggery sweetness.",
    "has:custard | The custard in the {d} was smooth and set nicely.",
    "has:rabri | The rabri with the {d} was thick and properly reduced.",
    "has:milk | The {d} was creamy and milky, like a halwai's.",
    "has:almond | Toasted almonds on the {d} gave a nice crunch.",
    "has:mango | The {d} tasted of ripe Alphonso.",
    "has:coffee | Nice coffee bitterness in the {d}, balanced the sugar.",
    "has:caramel | The caramel in the {d} was deep, not burnt.",
    "has:lemon | The {d} was zesty and fresh.",
    "has:walnut | Walnuts in the {d} were fresh, not bitter.",
    "has:ghee | The {d} was rich with ghee and melted in the mouth.",
    "The {d} looked lovely when I opened the box.",
    "Neatly packed {d}, nothing smudged.",
    "The {d} was fresh, clearly made the same day.",
    "has:fudgy/brownie | The {d} was fudgy and rich, a proper treat.",
    "has:cardamom | Cardamom in the {d} was lovely and fragrant.",
    "has:warm | The {d} arrived still warm.",
    "has:waffle | The {d} was crisp outside and fluffy inside.",
    "has:compote/berry | Berry compote on the {d} tasted homemade.",
    "Sweetness in the {d} was just right for me.",
    "The {d} was a nice finish after a heavy dinner.",
    "has:fruit | Fruit in the {d} was fresh and ripe.",
    "has:ghee | The {d} was rich with ghee, small portion was enough.",
    "has:coconut | The {d} had a lovely fresh coconut flavour.",
    "has:chocolate | The {d} was proper dark chocolate, not too sweet.",
    "The {d} came in a sturdy box, not squashed.",
  ],
  colddrink: [
    "The {d} came chilled and sealed tight, no leaks.",
    "has:pressed | The {d} tasted freshly pressed, no added sugar.",
    "has:mint | A little mint in the {d} made it really refreshing.",
    "has:coffee | The {d} was strong and creamy, not watery.",
    "has:ice_cream | The {d} was thick, the ice cream makes it.",
    "Perfect {d} for a hot Bengaluru afternoon.",
    "has:fresh/pressed_to_order | The {d} tasted just pressed.",
    "has:milk | The {d} was thick and creamy.",
    "The {d} was not too sweet, I liked that.",
    "has:lime/lemon | Nice sharp lime in the {d}.",
  ],
  hotdrink: [
    "The {d} came hot in a sealed cup, no spill.",
    "The {d} was strong and fresh, not stewed.",
    "Good {d} for a grey afternoon.",
  ],
  // Fallbacks when a kind's bank is used up.
  general: [
    "The {d} was exactly what I wanted tonight.",
    "Ordered the {d} twice this week already.",
    "The {d} was fresh and neatly done.",
    "Good, honest {d}, no shortcuts.",
    "The {d} travelled well, still looked good.",
    "The {d} was clean and well balanced.",
    "Picked the {d} on a whim, glad I did.",
    "The {d} had a homely, careful taste.",
    "The {d} is good value for Koramangala.",
    "Nice {d}, simple and well made.",
    "The {d} was consistent with my last order.",
    "The {d} was not greasy at all.",
    "sweet | The {d} was a lovely little treat after work.",
    "sweet | The {d} was soft and fresh.",
    "sweet | The {d} was well portioned for one.",
    "sweet | Kids finished the {d} in minutes.",
    "sweet | Got the {d} for a birthday, everyone liked it.",
    "sweet | The {d} was not overly sweet, just right.",
    "savoury | The {d} tasted freshly cooked, not reheated.",
    "savoury | Good {d}, clean flavours and not oily.",
    "hot | The {d} came hot and neatly packed.",
    "savoury | Solid {d}, would happily order it on a weeknight.",
    "savoury | The {d} was well seasoned and filling.",
    "Simple {d} done right, nothing fancy needed.",
    "I order the {d} when I can't decide.",
    "Generous {d} for the price.",
    "The {d} had good texture and flavour.",
    "up | My flatmate stole half my {d}, so that says something.",
    "Nothing fancy about the {d}, just good cooking.",
    "up | The {d} looked as good as it tasted.",
    "up | First time trying the {d}, will be back for it.",
    "The {d} was well made, you can tell the kitchen cares.",
    "up | Ordered the {d} on a friend's tip, she was right.",
    "up | The {d} is my Friday treat now.",
    "up | Shared the {d} with my brother, we both liked it.",
    "Good balance of flavours in the {d}, nothing too loud.",
    "up | The {d} tasted the same as when I ate at their counter.",
    "Had the {d} for a late dinner after work, very satisfying.",
    "The {d} was neatly done, nothing burnt or undercooked.",
    "up | Tried the {d} after seeing the ratings, lived up to them.",
    "savoury | The {d} was seasoned well, did not need extra salt.",
    "savoury | The {d} went perfectly with a cold drink.",
    "savoury up | Ate the {d} straight out of the box, no regrets.",
    "The {d} was a safe, tasty pick for a family dinner.",
    "The {d} came looking neat, clearly plated with care.",
    "Quality ingredients in the {d}, you can taste it.",
    "up | The {d} was better than I expected from a delivery place.",
    "cold | The {d} arrived cold, as it should, and fresh.",
    "savoury | The {d} tasted like it was cooked to order.",
    "The {d} was exactly what the menu said.",
    "up | The {d} is why I keep coming back to this place.",
    "savoury | Clean, honest flavours in the {d}.",
    "The {d} was well packed and looked fresh.",
    "up | I would order the {d} for guests.",
    "savoury | The {d} was hearty and satisfying.",
    "savoury | Good {d} for a quick lunch at my desk.",
    "veg | Good vegetarian option, the {d} did not feel like an afterthought.",
    "up | Tried the {d} on a whim and loved it.",
    "The {d} was nicely balanced, nothing overpowering.",
    "savoury | The {d} had real depth of flavour.",
    "The {d} looked just like the menu description.",
    "savoury | Comforting {d}, good on a cold evening.",
    "up | The {d} was the best thing in our order.",
    "savoury | Honest portion of {d} for the money.",
    "savoury | The {d} was filling for a budget lunch.",
    "savoury up | Great value, the {d} kept me full till dinner.",
    "savoury | The {d} is a good everyday order, not too heavy.",
    "savoury | The {d} tasted homely, like a mess meal done well.",
    "savoury up | Cheap and cheerful, the {d} really hit the spot.",
    "savoury | Ordered the {d} between meetings, it travelled fine.",
    "savoury | The {d} had a nice homestyle taste.",
    "savoury up | For this price the {d} is hard to beat.",
    "savoury | Decent {d}, does the job on a busy day.",
    "savoury | The {d} was freshly made and still warm on arrival.",
    "savoury up | The {d} is now my go-to cheap dinner.",
    "savoury | The {d} was simple and properly cooked.",
    "savoury | Portion of {d} was right for one person.",
    "savoury | The {d} came well sealed, nothing leaked.",
    "savoury up | Students on a budget, get the {d}.",
    "savoury | The {d} was flavourful without being greasy.",
    "savoury | Reliable {d}, tastes the same every time I order.",
    "savoury up | The {d} is good enough to order twice a week.",
    "savoury | The {d} was a tidy, no-fuss meal.",
    "savoury | The {d} tasted fresh, the vegetables still had bite.",
    "savoury up | Surprised how good the {d} was at this price.",
    "savoury | Good {d} for a late-night craving.",
    "savoury | The {d} was warm and comforting after a long day.",
    "savoury up | The {d} beat the canteen near my office easily.",
    "savoury | The {d} had a good amount of filling.",
    "savoury | The {d} was well cooked and evenly seasoned.",
    "savoury up | Ordered the {d} for my parents, they asked for more.",
    "savoury | Neat little meal, the {d} was enough for lunch.",
    "savoury | The {d} smelled great the moment I opened the box.",
    "savoury up | Small price, big flavour, the {d} delivers.",
    "savoury | The {d} is a sensible weekday order.",
    "savoury | The {d} held up well on the ride over.",
    "savoury | The {d} felt like something cooked at home.",
    "savoury up | The {d} was the bargain of the week.",
    "savoury | Nothing to complain about in the {d}, solid food.",
    "savoury | The {d} came with everything the menu promised.",
    "savoury up | The {d} was so good I reordered the next day.",
    "savoury | The {d} was easy to eat at my desk.",
    "savoury | Fair portion of {d}, priced right.",
    "sweet | The {d} was a nice small treat after dinner.",
    "sweet | Sweetness in the {d} was just right, not cloying.",
    "sweet up | The {d} was a lovely end to a cheap meal.",
    "sweet | The {d} tasted fresh, not like it sat in a fridge.",
    "sweet | Good size of {d} for one person.",
    "sweet up | Worth it, the {d} disappeared in two minutes.",
    "sweet | The {d} was well packed, nothing squashed.",
    "sweet | The {d} had a nice homemade feel.",
    "The {d} was good value for the price.",
    "The {d} arrived neatly packed and on time.",
    "up | The {d} was a pleasant surprise for the price.",
    "The {d} was exactly the size I expected.",
    "The {d} tasted fresh and well made.",
    "up | The {d} is a small, happy order I repeat often.",
    "The {d} was simple and does what it says.",
    "The {d} came quickly and was well sealed.",
    "up | The {d} made my afternoon better.",
    "The {d} was fine value for an everyday order.",
    "up | Would recommend the {d} to anyone on a budget.",
    "The {d} was a decent pick, no complaints on quality.",
    "Tidy {d}, good value.",
    "Fresh {d}, fair price.",
    "The {d} was spot on.",
    "Solid {d} for the money.",
    "The {d} was neatly done.",
    "Clean, simple {d}.",
    "The {d} was well judged.",
    "Good {d}, quick delivery.",
    "The {d} was nicely made.",
    "Proper {d}, no shortcuts.",
    "up | Lovely {d}, will reorder.",
    "up | The {d} was a winner.",
    "up | Really liked the {d}.",
    "up | The {d} made my day.",
    "up | Top value {d}.",
    "up | The {d} was a treat.",
    "up | Great {d}, quick too.",
    "up | Happy with the {d}.",
    "up | The {d} never lets me down.",
    "up | Easy favourite, the {d}.",
    "savoury | Filling {d}, fair price.",
    "savoury | The {d} was hearty.",
    "savoury | Warm, filling {d}.",
    "savoury | Good {d} for one.",
    "savoury | The {d} was well cooked.",
    "savoury | Homely {d}, good portion.",
    "savoury | Tasty {d}, light on oil.",
    "savoury | The {d} was proper food.",
    "savoury | Simple, filling {d}.",
    "savoury | The {d} was nicely seasoned.",
    "savoury up | Belly-filling {d}, loved it.",
    "savoury up | The {d} was excellent value.",
    "savoury up | Superb {d} for the price.",
    "savoury up | The {d} was full of flavour.",
    "savoury up | Ten on ten for the {d}.",
    "gravy | The gravy with the {d} was well balanced.",
    "gravy | Good gravy in the {d}, not watery.",
    "gravy up | The {d} gravy was rich and lovely.",
    "gravy | The {d} gravy was fresh and fragrant.",
    "gravy | Nicely cooked gravy in the {d}.",
    "crisp | The {d} stayed crisp on the way.",
    "crisp | Crisp {d}, not oily.",
    "crisp up | Crunchy, fresh {d}, very good.",
    "bread | Bread with the {d} was soft.",
    "bread | Soft bread, good {d}.",
    "rice | Rice in the {d} was fluffy.",
    "rice | Rice with the {d} was well cooked.",
    "rice up | Fragrant rice, lovely {d}.",
    "share | The {d} fed two of us well.",
    "share | Good {d} for sharing.",
  ],
};

const CLOSE = {
  5: [
    "Ordering again for sure.", "Will reorder.", "Worth every rupee.", "Paisa vasool.",
    "Sakkath, will order again.", "Exactly what I wanted tonight.",
    "Arrived early, which never happens on ORR.", "Delivery was quick even in the rain.",
    "Neatly packed, nothing spilled.", "Tasted the same as my last order, consistent.",
    "This is my go-to now.", "Fair price for the quality.", "Third order this month, no regrets.",
    "No complaints at all.", "My parents liked it too, which is rare.",
    "Packaging was sturdy and paper based.", "Reached my office in good shape.",
    "Came in under thirty minutes to my flat.", "Better than most places in Koramangala.",
    "Ekdum mast.", "Bookmarking this place.", "Tastes homemade in the best way.",
    "Honest food, no shortcuts.", "Delivery partner was polite and on time.",
    "Tissues and a spoon included, small but nice.", "Ordered for my mother, she approved.",
    "Recommending it to my team.", "Will try more from their menu.",
    "Price matches the portion, happy.", "Hit the spot after a long day.",
    "Exactly as described on the menu.", "Even my picky kid ate it.", "Reliable every single time.",
    "Good enough to skip cooking this weekend.", "Fully satisfied, ordering again Friday.",
    "Best I have had in Bengaluru.", "Arrived well before the estimated time.",
    "Was worried about the travel, but it held up.", "Totally worth the wait.", "Simple and done right.",
    "Proper comfort food.", "No heaviness after, which I liked.", "Sealed tight, not a drop leaked.",
    "Will order this for guests next time.", "Good value compared to dining in.", "My weekly order now.",
    "Bahut badhiya.", "Felt fresh, not mass produced.", "solo | Generous portion, could not finish it.",
    "hot | Arrived piping hot.", "hot | Still hot when I opened it.", "hot | Came steaming, packed in foil.",
    "hot | Hot enough to eat straight away.", "cold | Arrived properly chilled.",
    "cold | Still cold when it reached my door.", "share | Enough for both of us, with leftovers.",
    "share | Everyone at home was happy.", "share | Great value when you split it.",
    "Five stars, no notes.", "Super tasty, macha.", "Ordering this again on Sunday.", "Can't fault anything.",
    "Taste and packing both top class.", "Even better than I remembered.",
    "Delivery to my block was quick.", "Glad I tried it.", "Good value for Bengaluru prices.",
    "Couldn't ask for more.", "Made my rainy evening.", "Easily the best thing I ate this week.",
    "Telling my flatmates about it.", "Exactly like I remember from the shop.", "Everything was just right.",
    "Spot on, every time.", "My new favourite in the area.", "Ordered it twice in one week.",
    "Kitchen clearly knows what it is doing.", "Neat, tasty and on time.", "Worth the extra twenty rupees.",
    "Will be ordering from them again soon.", "Lovely food, lovely packing.", "Came well before I got hungry.", "Better than the place downstairs.", "Proper Koramangala find.", "Every bite was worth it.", "Kept the receipt to order the same again.", "My office lunch sorted for the week.", "Even the sides were good.", "Fresh and tasty, no complaints.",
  ],
  4: [
    "Good, though a little pricey.",
    "Liked it, would try another flavour next.",
    "sweet | Good, a touch less sugar would be perfect.",
    "frozen | Lovely, just started melting quickly.",
    "Nice, only the box was a bit dented.",
    "Good stuff, delivery was a few minutes late.",
    "Enjoyed it, not quite top-tier yet.",
    "Tasty, I would like a bigger size option.",
    "Pretty good, just not very hot on arrival.",
    "Good, though the packing felt excessive.",
    "Would order again, small things to fix.",
    "Nice, slightly uneven from last time.",
    "Portion felt a little small for the price.", "Took fifteen minutes longer than shown.",
    "Bit pricey, but I would still reorder.", "Packaging could be sturdier.",
    "Lid was loose, small spill in the bag.", "Delivery was slow in the evening rush.",
    "Wish they added a spoon.", "Not as good as my first order, still decent.",
    "Price has gone up since last time.", "Slightly less quantity than last time.",
    "Good, but not something I would crave.", "Thoda expensive, but okay.",
    "Delivery partner struggled to find my building.", "Wish there was a smaller portion option.",
    "One star off for the plastic packaging.", "Took a while, but worth it.",
    "Would be five stars at a lower price.", "No tissues in the bag.", "Pretty good, not great.",
    "Arrived twenty minutes late due to rain.", "The box was a bit crushed.",
    "Missed the note I left for the kitchen.", "Bill felt high with the packing charge.",
    "Good, but my last order was better.", "Too much packaging for one person.",
    "Looked a bit messy in the box.", "Decent, though a little inconsistent lately.",
    "Order was right but came after the ETA.", "Slightly greasy bag, otherwise fine.",
    "Delivery to my office took a while.", "Good, but expected a bit more for this price.",
    "Fine for a weekday, not special.", "Bag was not sealed, which bothered me.",
    "Packed well but no cutlery inside.", "Taste was good, quantity a bit low.",
    "hot | Arrived only lukewarm, flavour made up for it.", "hot | Was a bit cold by the time it came.",
    "hot | Needed a quick reheat, still tasty.", "savoury | Slightly too salty for me.",
    "savoury | A touch salty, but I would reorder.", "savoury not:sushi/nigiri/salad | Little heavy on oil.",
    "savoury not:sushi/nigiri/salad | Bit oily, fine for a weekend treat.", "savoury | A little under-seasoned this time.",
    "mild | Could have used a little more seasoning.", "mild | Bit too mild for my taste.",
    "spicy | Spicier than the menu says, keep curd handy.", "spicy | Spicy enough to make me sweat, be warned.",
    "spicy | The heat was a lot for my kid.", "spicy | A notch too spicy for me.",
    "gravy | Gravy was a bit thin this time.", "gravy | Lid leaked a little gravy into the bag.", "sambar | Sambar tub was not full, a bit stingy.",
    "crisp | Lost some crunch on the way.", "crisp | Slightly soggy after the ride, still good.",
    "crisp | Better eaten at the shop, the crispness fades.", "share | Barely enough for two big eaters.",
    "share | One item in the box was a bit cold.", "share | Would like the choice to swap one item.",
    "frozen | Had softened a little on arrival.", "frozen | Needed ten minutes in the freezer.",
    "cold | Not as chilled as I hoped.", "sweet | A touch too sweet for me.",
    "sweet | Bit too rich to finish alone.", "sweet | Two spoons and it was gone.",
    "rice | Rice was slightly overcooked.", "rice | A few grains were broken, otherwise lovely.",
    "pm | One or two pieces were chewy.", "pm | Would like a couple more pieces.",
    "bread | Bread went a bit chewy on the way.", "bread | Bread was slightly dry by the time it came.",
    "Good, though the ETA kept changing.", "savoury | Could use a bit more of the sides.",
    "Tasty but a bit monotonous after half.", "Nice, though I prefer eating it at the shop.",
    "Satisfying, but not cheap.", "Solid, just not the best in the area.",
    "Thoda late aaya, but taste was good.", "Rider called three times to find the gate.",
    "Wish they used paper boxes.", "savoury | Good, but the sides were forgettable.",
    "Pretty good, a bit pricey for every day.", "Liked it, just wish it came faster.",
    "Arrived a bit jumbled in the box.", "Fair, though the portion varies by order.",
    "A little smaller than I expected.", "Fine taste, average packing.",
    "Okay value, though I have paid less elsewhere.", "Liked it, but expected more garnish.",
    "Taste was there, just a bit plain looking.", "Delivery took ages in the rain, food held up.",
    "Close to great, just needs a bit more care.", "Good overall, packing could be neater.",
    "Thoda kam tha quantity, otherwise accha.",
    "Good, though I had to wait at the gate a while.", "Nice, but the bag came without a bill.",
    "Tasty, just not filling enough for dinner.", "Liked it, though the box was hard to open.",
    "Good, slightly inconsistent with last week.", "Decent, but I expected a little more for the price.",
    "Pleasant, though nothing surprised me.", "Good for the price, but no wow factor.",
    "Nice, though I wanted a bit more of everything.", "Tasty, only the waiting time let it down.",
    "Enjoyed it, though I prefer the weekend batch.", "Good, but the order took two calls to confirm.",
    "Would be perfect with a little more care on packing.", "Almost there, just a little short on quantity.",
    "Good taste, a little long on the wait.", "Nice enough, I would order it on a lazy day.",
    "savoury | Good, though one side was missing.", "savoury | Nice, just a bit heavy for lunch.",
    "savoury | Good flavour, slightly uneven seasoning.", "savoury | Tasty, though the garnish was wilted.",
    "Delivery took a little longer on a Friday.", "Slightly pricey for a weekday.", "Could do with a bit more in the box.", "Packaging was fine but bulky.", "Good, though the bag came a bit squashed.", "Would like a smaller size option.", "Nice, but I have had better nearby.", "Bit of a wait, but tasty.",
  ],
  3: [
    "Just okay for me this time.",
    "Not sure I would order it again.",
    "It was fine, but the wait spoiled it.",
    "Underwhelming for the money.",
    "Okay once, but not a regular for me.",
    "sweet | A bit too sugary for my taste.",
    "sweet | Looked better in the picture.",
    "frozen | A bit icy in the middle.",
    "Could be much better with more care.",
    "Not bad, but I have had better nearby.",
    "Fell short of what I hoped for.",
    "Honestly a bit forgettable.",
    "Packing let it down this time.",
    "Took long, and it showed.",
    "Average, nothing to write home about.",
    "Ordered for a craving, left a bit disappointed.",
    "Average this time, it was better last month.", "Okay, nothing special, and delivery was slow.",
    "Overpriced for what you get.", "Portion was small and it came late.",
    "Fine, but I will try something else next time.", "Not worth the price, honestly.",
    "Came forty minutes late, taste was just okay.", "Packing was poor, some of it spilled.",
    "Expected more after the good ratings.", "Meh. Edible, but forgettable.",
    "Would not order it again at this price.", "Too much waiting for an average meal.",
    "Bas theek tha, nothing more.", "Not like the earlier orders, quality has slipped.",
    "hot | Arrived cold and a bit soggy.", "hot | Came cold, reheating did not save it.",
    "savoury | Bland for my taste, though packing was good.", "savoury not:sushi/nigiri/salad | Too oily, felt heavy after.",
    "savoury | Way too salty this time.", "mild | Bland, needed a lot more seasoning.",
    "spicy | Far too spicy for me, could not finish.", "spicy | Too much chilli, it drowned everything else.",
    "gravy | Gravy leaked through the bag.", "sambar | Sambar leaked all over the bag.", "crisp | Totally soggy by the time it came.",
    "crisp | Lost all its crunch, sad to eat.", "frozen | Had half melted on arrival.",
    "sweet | Far too sweet, could not finish.", "share | Not enough for two at all.",
    "rice | Rice was mushy and clumped together.", "pm | Pieces were chewy and few.",
    "bread | The bread was stiff and cold by the time it came.",
    "Took over an hour on a weekday night, not okay.", "Smaller than last time and cost more.",
    "Not bad, not great, just average.", "Ordered twice, both times underwhelming.",
    "Tasted rushed, like the kitchen was overloaded.", "Fine once, will not repeat.",
    "The rider went to the wrong block first.", "Honestly expected better for the hype.",
    "savoury | Felt reheated, not freshly made.", "savoury | Very little flavour, needed pickle to finish it.",
    "Did the job, but nothing I would recommend.", "Paid extra for packing and it still leaked.", "Portion has shrunk since last time.",
    "savoury | Order was missing a side, had to call.",
    "Okay, but not worth the price.", "Average this time, hope it improves.", "Came very late and not very warm.", "Portion was small for what I paid.", "Decent, but nothing special.", "Packing was messy this time.", "Not as good as the reviews made out.", "Fine, but I expected more.",
  ],
};

/** Wholehearted praise never sits next to a 3-star gripe, tagged or not. */
const GLOWING = /perfect|satisfying|loved|no regrets|will be back/i;
const parse = (line) => {
  const i = line.indexOf(" | ");
  const { tags, t } = i < 0 ? { tags: [], t: line } : { tags: line.slice(0, i).split(" "), t: line.slice(i + 3) };
  return { tags: GLOWING.test(t) && !tags.includes("up") ? [...tags, "up"] : tags, t };
};
const OBS_P = Object.fromEntries(Object.entries(OBS).map(([k, v]) => [k, v.map(parse)]));
const CLOSE_P = Object.fromEntries(Object.entries(CLOSE).map(([k, v]) => [k, v.map(parse)]));

/** "Plain Dosa (Jain)" -> "Plain Dosa": reads better in a sentence; dishId keeps the exact link. */
const spoken = (name) => name.replace(/\s*\([^)]*\)\s*/g, " ").trim();
export const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;

const SAVOURY = new Set(["main", "combo", "rice", "starter", "bread", "side"]);
const text = (d) => `${d.name} ${d.description}`;
const re = (s) => new RegExp(`\\b(${s})`, "i");

const GRAVY = "gravy|curry(?! leaves)|dal\\b|stew|broth|kadhi|sauce|rassa|gassi|salan|korma|kurma|jhol|makhani|xacuti|malaikari|sabzi|shaak|sambar|rasam|saaru|masala";

/** Which observation bank a dish draws from. First match wins. */
const KINDS = [
  ["party", (d) => d.serves >= 3],
  ["share", (d) => d.serves === 2],
  ["frozen", (d) => d.course === "dessert" && re("ice cream|scoop|kulfi|sundae|falooda|gelato|sorbet").test(text(d))],
  ["sweet", (d) => d.course === "dessert"],
  ["hotdrink", (d) => d.course === "drink" && re("chai|tea|filter coffee|kahwa|hot chocolate").test(d.name) && !re("cold|iced").test(d.name)],
  ["colddrink", (d) => d.course === "drink"],
  ["soup", (d) => re("soup|tom yum|tom kha|rasam|shorba|manchow|marag|minestrone|pho\\b").test(d.name)],
  ["biryani", (d) => re("biryani|pulao|kuska").test(d.name)],
  ["thali", (d) => re("meals?\\b|thali|sadya|feast").test(d.name)],
  ["momo", (d) => re("momo|dumpling|gyoza|laphing").test(d.name)],
  ["noodles", (d) => re("thukpa|ramen|pho\\b|noodle|chowmein|ramyeon|udon|pad thai|thenthuk").test(d.name)],
  ["pizza", (d) => re("pizza|margherita").test(d.name)],
  ["pasta", (d) => re("pasta|spaghetti|penne|lasagne|alfredo|carbonara|fusilli|arrabbiata|ravioli|gnocchi").test(d.name)],
  ["burger", (d) => re("burger").test(d.name)],
  ["bowl", (d) => re("salad|bowl\\b").test(d.name) && !re("ramyeon").test(d.name)],
  ["roll", (d) => re("rolls?\\b|wrap|shawarma|burrito|tacos?\\b|kathi|frankie|quesadilla|kimbap|sushi|banh mi").test(d.name)],
  ["chaat", (d) => re("chaat|pani puri|bhel|pav bhaji|dabeli|vada pav|misal|sev\\b|farsan|dhokla|khakhra|kachori|samosa|vadi\\b|chanachur|fafda|khaman|khandvi").test(d.name)],
  ["tiffin", (d) => re("dosa|dose\\b|idli|vada\\b|vade\\b|pongal|bath\\b|upma|uttapam|paniyaram|puttu|mudde|akki roti|pesarattu").test(d.name)],
  ["sandwich", (d) => re("sandwich|toast|bun\\b|puff|croissant|bagel|melt\\b|panini").test(d.name)],
  ["breakfast", (d) => re("omelette|eggs?\\b|hash\\b|breakfast|sausage|pancake|oats|bhurji|scramble").test(d.name)],
  ["rice", (d) => d.course === "rice" || re("fried rice|jeera rice|curd rice").test(d.name)],
  ["bread", (d) => d.course === "bread" || re("paratha|roti\\b|naan|kulcha|bhatura|litti|puris?\\b|poori|bhakri").test(d.name)],
  ["dip", (d) => re("ganoush|hummus|mutabal|muhammara|tzatziki").test(d.name)],
  ["dry", (d) => re("shaking|kebab|tikka|tandoori|seekh|65\\b|fry\\b|roast|apollo|chilli|sukka|pepper|fritter|pakora|bajji|katsu|wings|tempura|gosht|urundai|cutlet").test(d.name) && !re("gravy|curry").test(d.name)],
  ["curry", (d) => SAVOURY.has(d.course) && re(GRAVY).test(text(d))],
  ["general", () => true],
];
export const kindOf = (d) => KINDS.find(([, fn]) => fn(d))[0];

const PROTEINS = [
  ["prawns", "prawn|chingri"], ["fish", "fish|meen|bhetki|karimeen|seer|bangude"], ["crab", "crab"],
  ["chicken", "chicken|murgh"], ["mutton", "mutton|goat|gosht"], ["lamb", "lamb"], ["pork", "pork"],
  ["beef", "beef"], ["egg", "eggs?\\b"], ["paneer", "paneer"], ["mushroom", "mushroom"], ["tofu", "tofu"],
  ["soya", "soya"],
];
const MEATS = new Set(["prawns", "fish", "crab", "chicken", "mutton", "lamb", "pork", "beef"]);
function proteinOf(d) {
  for (const src of [d.name, d.description]) {
    for (const [word, pat] of PROTEINS) if (re(pat).test(src)) return word;
  }
  return null;
}

function facts(d, stars) {
  const kind = kindOf(d);
  const t = text(d);
  const cold = ["frozen", "colddrink", "dip"].includes(kind) || re("cold|chilled|overnight|salad|curd rice|laphing|fruit|kulfi|juice|pani puri|bhel|sundae|ice cream|scoop|sorbet").test(d.name);
  // A "combo" of sundaes or waffles is still dessert, whatever its course says.
  const sweetish = d.course === "dessert" || re("sundae|ice cream|waffle|brownie|cake|kulfi|payasam|halwa|dessert").test(d.name);
  const p = proteinOf(d);
  return {
    kind, p, cold, stars,
    hot: !cold && !sweetish && d.course !== "drink",
    savoury: SAVOURY.has(d.course) && !sweetish,
    sweetish,
    pm: p !== null && MEATS.has(p) && d.diet === "non_veg",
    gravy: re(GRAVY.replace("|sambar|rasam", "")).test(t),
    sambar: re("sambar").test(t),
    crisp: re("crisp|crunch|dose\\b|vade|wings|batter|puff|dosa|toast|waffle|pakora|vada|puri|katsu|tempura|bhel|sev\\b|panko|65\\b").test(t),
    rice: re("rice(?! noodle| paper)|biryani|pulao|kuska").test(t),
    bread: re("naan|roti|paratha|pav\\b|pao\\b|bun\\b|bread|tortilla|kulcha|puri|baguette|appam|tingmo|rotli").test(t),
  };
}

function tagOk(tag, d, f) {
  const words = (t) => re(t.replaceAll("_", " ").replaceAll("/", "|"));
  if (tag.startsWith("has:")) return words(tag.slice(4)).test(text(d));
  if (tag.startsWith("not:")) return !words(tag.slice(4)).test(text(d));
  if (tag.startsWith("name:")) return words(tag.slice(5)).test(d.name);
  switch (tag) {
    case "meat": return d.diet === "non_veg";
    case "nonveg": return d.diet !== "veg";
    case "veg": return d.diet === "veg";
    case "p": return f.p !== null;
    case "pm": return f.pm;
    case "redmeat": return f.pm && ["chicken", "mutton", "lamb", "pork", "beef"].includes(f.p);
    case "combo": return d.course === "combo";
    case "up": return f.stars >= 4;
    case "spicy": return d.spiceLevel >= 2;
    case "mild": return d.spiceLevel <= 1 && f.savoury;
    case "hot": return f.hot;
    case "cold": return f.cold;
    case "frozen": return f.kind === "frozen";
    case "savoury": return f.savoury;
    case "sweet": return f.sweetish;
    case "share": return d.serves >= 2;
    case "solo": return d.serves === 1;
    case "jain": return d.jain === true;
    case "gravy": return f.gravy;
    case "sambar": return f.sambar;
    case "crisp": return f.crisp;
    case "rice": return f.rice;
    case "bread": return f.bread;
    default: throw new Error(`unknown tag "${tag}"`);
  }
}

function shuffle(r, list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Two halves of one review must not talk about the same thing ("not oily" + "a bit oily"). */
const TOPICS = [
  /oil/i, /salt/i, /\b(hot|warm|cold|lukewarm|steaming|reheat|chilled|melted|softened|firm)/i,
  /crisp|crunch|soggy/i, /portion|enough|quantity|generous|finish|full meal|small/i, /sweet/i,
  /spic|heat|chilli|masala|bland|mild/i, /\brice\b|grains/i, /bread|pav\b|bun\b/i, /pieces?\b|bits\b/i,
  /pack|box|lid|leak|spill|seal|tub\b/i, /delivery|arrived|came\b|late|quick/i, /perfect/i, /fresh/i,
  /price|value|rupee|cheap|pricey|expensive/i,
];
const clash = (a, b) => TOPICS.some((t) => t.test(a) && t.test(b));

/** The honesty guards: true when the sentence cannot be wrong about this dish. */
export function honest(sentence, d) {
  if (d.diet === "veg" && MEAT_WORDS.test(sentence.replace(spoken(d.name), ""))) return false;
  if (d.spiceLevel < 2 && SPICE_WORDS.test(sentence.replace(spoken(d.name), ""))) return false;
  return true;
}

function fill(t, d, f) {
  return t.replaceAll("{d}", spoken(d.name)).replaceAll("{p}", f.p ?? "");
}

function starsFor(rating, r) {
  // Always at least one 3 or 4 star review: no wall of five stars.
  if (rating >= 4.4) return pick(r, [[5, 5, 4], [5, 4, 5]]);
  if (rating >= 4.1) return pick(r, [[5, 4, 4], [5, 4, 3], [4, 5, 4]]);
  if (rating >= 3.9) return pick(r, [[4, 5, 3], [4, 4, 3]]);
  return pick(r, [[4, 3, 3], [3, 4, 4]]);
}

/** Step 1, per restaurant: which dishes get reviewed, by whom, with what stars. No text yet. */
function reviewPlan(restaurant, nums) {
  const r = rng(`${restaurant.id}:reviews`);
  // Review the dishes people actually order: available, savoury first, most-rated first.
  const pool = restaurant.dishes
    .filter((d) => d.available)
    .map((d) => ({ d, n: d.ratingCount ?? 0, savoury: SAVOURY.has(d.course) ? 1 : 0 }))
    .sort((a, b) => b.savoury - a.savoury || b.n - a.n || a.d.id.localeCompare(b.d.id))
    .slice(0, 8)
    .map((x) => x.d);
  const usedDish = new Set();
  const usedName = new Set();
  return starsFor(nums.rating, r).map((stars) => {
    let dish;
    do dish = pick(r, pool);
    while (usedDish.has(dish.id));
    let first;
    do first = pick(r, FIRST);
    while (usedName.has(first));
    usedDish.add(dish.id);
    usedName.add(first);
    return { dish, name: `${first} ${pick(r, LAST_INITIAL)}.`, stars };
  });
}

/**
 * Step 2, across the whole seed in restaurant-id order: write each review from the banks,
 * never using the same observation or closer twice. Id order (not file order) keeps the
 * output the same however the file is sorted.
 */
function writeReviews(plans) {
  const usedObs = new Set();
  const usedClose = new Map(); // closer -> times used (at most twice, never twice in one restaurant)
  const out = new Map();
  for (const id of [...plans.keys()].sort()) {
    const r = rng(`${id}:review-words`);
    const closedHere = new Set();
    out.set(id, plans.get(id).map(({ dish, name, stars }) => {
      const f = facts(dish, stars);
      const okObs = (bank) => OBS_P[bank]
        .filter((o) => !usedObs.has(o.t) && o.tags.every((g) => tagOk(g, dish, f)))
        .filter((o) => honest(fill(o.t, dish, f), dish));
      const obs = [...okObs(f.kind), ...(f.kind === "general" ? [] : okObs("general"))];
      const closers = CLOSE_P[stars]
        .filter((c) => (usedClose.get(c.t) ?? 0) < 2 && !closedHere.has(c.t) && c.tags.every((g) => tagOk(g, dish, f)) && honest(c.t, dish));
      // Prefer the dish's own bank; general lines only when it has run dry.
      const own = obs.filter((o) => OBS_P[f.kind].includes(o));
      const spare = obs.filter((o) => !own.includes(o));
      // Try every pairing, in an order shuffled by the restaurant's own seed.
      // Closers nobody has used yet come first; a closer is used at most twice in the seed.
      const fresh = shuffle(r, closers.filter((c) => !usedClose.has(c.t)));
      const reused = shuffle(r, closers.filter((c) => usedClose.has(c.t)));
      const cross = (os, cs) => shuffle(r, os).flatMap((o) => cs.map((c) => [o, c]));
      const pairs = [...cross(own, fresh), ...cross(own, reused), ...cross(spare, fresh), ...cross(spare, reused)];
      for (const [o, c] of pairs) {
        if (clash(o.t.replace("{d}", ""), c.t)) continue;
        const sentence = `${fill(o.t, dish, f)} ${c.t}`;
        const n = wordCount(sentence);
        if (n < 8 || n > 20) continue;
        usedObs.add(o.t);
        usedClose.set(c.t, (usedClose.get(c.t) ?? 0) + 1);
        closedHere.add(c.t);
        return { dishId: dish.id, name, stars, text: sentence };
      }
      throw new Error(`${id}: ran out of review lines for ${dish.id} (${f.kind}, ${stars} stars)`);
    }));
  }
  return out;
}

// ---------- Apply ----------
const TRUST_KEYS = ["rating", "ratingCount", "onTimePct", "hygiene", "reviews"];
const DISH_KEYS = ["rating", "ratingCount", "ordersThisWeek"];
const strip = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

export function withTrustData(file) {
  const built = file.restaurants.map((r0) => {
    const r = strip(r0, TRUST_KEYS);
    const nums = restaurantNumbers(r.id);
    const dishes = r.dishes.map((d) => ({ ...strip(d, DISH_KEYS), ...dishNumbers(d, nums) }));
    const { dishes: _d, ...head } = r;
    return { head, nums, dishes, plan: reviewPlan({ ...head, dishes }, nums) };
  });
  const reviews = writeReviews(new Map(built.map((b) => [b.head.id, b.plan])));
  return {
    ...file,
    restaurants: built.map(({ head, nums, dishes }) => ({
      ...head,
      rating: nums.rating,
      ratingCount: nums.ratingCount,
      onTimePct: nums.onTimePct,
      hygiene: nums.hygiene,
      reviews: reviews.get(head.id),
      dishes,
    })),
  };
}
export const serialise = (file) => JSON.stringify(file, null, 2) + "\n";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const before = readFileSync(FILE, "utf8");
  const after = serialise(withTrustData(JSON.parse(before)));
  if (process.argv.includes("--check")) {
    if (before !== after) {
      console.error("seed/restaurants.json is out of date: run node services/orders/scripts/trust-data.mjs");
      process.exit(1);
    }
    console.log("seed/restaurants.json trust data is up to date.");
  } else {
    writeFileSync(FILE, after);
    console.log(before === after ? "No change." : "Wrote trust data to seed/restaurants.json.");
  }
}
