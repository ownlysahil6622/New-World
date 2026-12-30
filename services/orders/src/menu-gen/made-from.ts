// Round 30 (Werner, with José's food sense): what a dish is made from, and the breakfast / high-fibre tags.
//
// A first-time customer asked for "breakfast without wheat or rice" and got kulcha, then veg biryani:
// no dish said what it was made of. Every dish now carries `madeFrom`: its main base, grain and
// ingredients from one fixed vocabulary (MADE_FROM). Derived by rules from the name first, then the
// kind, then (for thalis, bowls and combos) the list of what comes on the plate. Where a name is
// ambiguous the honest common recipe wins: idli and dosa are rice + urad; ragi dosa still has some rice;
// rava (sooji) is wheat; poha is flattened rice; besan, chana and urad are lentil (pulses).
//
// Then two tags: `high_fibre` (fruit bowls, salads with vegetables or sprouts, millet, oats, whole pulses;
// never fried snacks, desserts or juices) and `breakfast` (what a person eats in the morning: fruit and
// smoothie bowls, smoothies, sprouts, oats, granola, yogurt bowls, chilla, poha, upma, dhokla, sabudana,
// ragi malt). And one allergen rule: a dish made from wheat declares gluten.
//
// Pure and deterministic. The generator runs it on generated dishes; scripts/round30/retag-base.ts runs it
// on restaurants.json (the round-30 test checks the file stays in step).
import type { Allergen, MadeFrom, SeedDish } from "../types.ts";

/** The fixed vocabulary, in the order a dish lists it. */
export const MADE_FROM: readonly MadeFrom[] = [
  "wheat", "rice", "millet", "oats", "lentil", "corn", "potato", "quinoa", "sabudana",
  "fruit", "vegetable", "paneer", "dairy", "egg", "chicken", "mutton", "fish", "seafood", "nuts", "other",
];
const GRAINS: ReadonlySet<MadeFrom> = new Set(["wheat", "rice", "millet", "oats", "corn", "quinoa", "sabudana"]);

type D = Pick<SeedDish, "name" | "description" | "kind" | "course" | "tags" | "diet" | "allergens" | "serves"> & { crust?: string; jain?: boolean };

const w = (s: string) => new RegExp(`\\b(?:${s})\\b`, "i");
const all = (re: RegExp, s: string) => (s.match(new RegExp(re.source, "gi")) ?? []).map((x) => x.toLowerCase());

// ---------------------------------------------------------------- word lists (matched on the dish name)
const MILLET = w("ragi|nachni|nachani|jowar|jolada|jola|bajra|bajri|kambu|cholam|millets?|foxtail|kodo|barnyard|samai|saame|sama|korra|korralu|navane|varagu|siridhanya|mudde|dhido|thalipeeth|bhakri|bhakris|kezhvaragu|ambli|ambali");
const OATS = w("oats?|oatmeal|granola|muesli");
const QUINOA = w("quinoa");
const SABUDANA = w("sabudana|sago|javvarisi|saggubiyyam");
const CORN = w("corn|makki|makka|makai|bhutta|nachos|tortilla chips|elote|polenta|popcorn(?! chicken)|cornflakes|tacos?|tostadas?|enchiladas?|masa");
/** Names that say the dish is a grain other than wheat (Akki Rotti is rice, Ragi Dosa is millet). */
const EXACT_FLOUR = /\b(akki|rice|ragi|nachni|jowar|jolada|bajra|makki|corn|kori|millets?|foxtail|kodo|barnyard|oats?|quinoa|sabudana|sago)\b/i;
const RICE = w(
  "rice|chawal|biryani|biriyani|pulao|pulav|pilaf|khichdi|khichuri|kichdi|khichri|pongal|bisi ?bele|chitranna|puliyogare|pulihora|" +
    "daddojanam|mosaranna|thayir sadam|nasi|don|donburi|bibimbap|onigiri|kimbap|gimbap|sushi|maki|uramaki|nigiri|risotto|paella|congee|" +
    "jook|mandi|kabsa|appams?|idiyappam|string hoppers?|hoppers?|puttu|pathiri|kozhukattai|ukadiche modak|neer dosa|akki|poha|pohe|aval|" +
    "avalakki|atukulu|murmura|mandakki|bhel|jhalmuri|chivda|chiwda|phirni|firni|tteokbokki|mochi|pho|pad thai|pad see ew|laksa|" +
    "char kway teow|hor fun|bun cha|bun bo|banh xeo|rice paper|goi cuon|summer rolls?|khao pad|khao man gai|amboli|ghavan|sannas?|" +
    "kori rotti|kadubu|mohinga|nippattu|kodubale|thattai|khichu|dhuska|pitha|pithe|chakuli|pakhala|sel roti|handvo|murukku|chakli|dal bhat|kanji|sevai|idiyappam",
);
/** In a millet or quinoa dish these words are the style, not the grain ("Little Millet Pudina Rice", "Millet Pongal"). */
const RICE_STYLE = /^(puttu|sevai|idiyappam|kozhukattai|rice|pongal|khichdi|khichri|kichdi|khichuri|bisi ?bele|chitranna|puliyogare|pulao|pulav|biryani|kanji|pulihora|daddojanam|mosaranna)$/;
const WHEAT = w(
  "naans?|nan|kulchas?|kulche|parathas?|parotta|porotta|parottas?|kothu|kottu|phulkas?|puris?|pooris?|poori|bhature|bhatura|bhaturas?|" +
    "bhatoora|luchis?|kachoris?|samosas?|mathri|khakhra|thepla|theplas|litti|baati|bati|rumali|lachha|laccha|frankie|kathi|shawarma|" +
    "pitas?|pitta|khubz|wraps?|burritos?|quesadillas?|tortillas?|chimichangas?|fajitas?|churros?|pasta|spaghetti|penne|fusilli|farfalle|" +
    "fettuccine|rigatoni|linguine|lasagne|lasagna|macaroni|mac|ravioli|gnocchi|noodles?|ramen|udon|soba|thukpa|thenthuk|gyathuk|chowmein|" +
    "chow mein|hakka|maggi|chopsuey|chop suey|mee|lo mein|khow suey|khao suey|khao soi|couscous|bulgur|tabbouleh|kibbeh|dalia|daliya|rava|" +
    "sooji|suji|semolina|upma|uppittu|kesari|sheera|shira|lapsi|semiya|seviyan|sevaiyan|vermicelli|falooda|cakes?|cupcakes?|cheesecakes?|" +
    "pastry|pastries|cookies?|biscuits?|brownies?|muffins?|waffles?|pancakes?|crepes?|crêpes?|donuts?|doughnuts?|pies?|tarts?|puffs?|" +
    "khari|rusks?|dumplings?|momos?|momo|gyoza|wontons?|mandu|baos?|jiaozi|spring rolls?|malpua|jalebi|jalebis|balushahi|shakarpara|" +
    "chiroti|gulab jamun|gujiya|soan papdi|pizzas?|calzone|garlic bread|breadsticks?|breads?|toast|toasts|toastie|sourdough|focaccia|" +
    "bagels?|croissants?|brioche|ciabatta|baguette|panini|buns?|pav|pao|burgers?|hot dogs?|corn dogs?|sandwich|sandwiches|club|banh mi|" +
    "katsu|tempura|nuggets?|tingmo|laphing|sha phaley|manakish|manoushe|fatayer|sfiha|lavash|kunafa|baklava|double ka meetha|" +
    "shahi tukda|sheer khurma|puran poli|obbattu|holige|haleem|halim|fried chicken|popcorn chicken|chicken strips|kurkure|crumbed|breaded|" +
    "multigrain|wheat|maida|atta|dabeli|pakwan|muthiya|muthia|panipuri|pani puri|golgappa|golgappe|puchka|papdi|cutlets?|khasta|bedmi|rotis?|rotti|chapatis?|" +
    "chapathi|bhakri|kulcha",
);
/** Wheat-looking words that are not wheat here. */
const NOT_WHEAT = /\b(rice|akki|ragi|jowar|jolada|bajra|millet|makki|corn|kori|nachni) (rotti|roti|rotis|bhakri|noodles?|vermicelli|paper|dosa|puttu|pancakes?|pasta|cakes?)\b|\bglass noodles\b|\bgluten[- ]free\b|\bbun (bo|cha)\b|\b(fish|crab|idli|potato|rice|corn) cakes?\b|\bquinoa tabbouleh\b|\b(lettuce|rice paper|collard) wraps?\b|\bjolada rotti\b|\bjowar roti\b|\bbajra roti\b|\bmakki (di|ki) roti\b|\bbhakri\b|\bsabudana vada\b|\bmilk cake\b|\b(fajita|burrito|shawarma) (nachos|enchiladas?|tacos?|tostadas?|fries)\b|\bshepherd's pie\b|\bpav bhaji (dosa|dose|masala)\b|\bkhow suey rice\b|\bmohinga\b/gi;
/** In a bowl these name the flavour, not a bread (a burrito bowl has no tortilla). */
const BOWL_FLAVOUR = /\b(burrito|shawarma|fajita|tacos?|wraps?|kathi|frankie|tostadas?|quesadilla|pita|gyro)\b/gi;
const LENTIL = w(
  "dal|daal|dhal|dali|dalma|paruppu|pappu|parippu|bele|moong|mung|pesarattu|chana|channa|chole|chhole|chholey|chickpeas?|garbanzo|kabuli|" +
    "rajma|lobia|black[- ]eyed|kala chana|matki|moth|usal|misal|sprouts?|sprouted|sundal|besan|gram flour|khaman|khandvi|fafda|gathiya|" +
    "gathia|sev|boondi|motichoor|pakodas?|pakoras?|bhajis?|bhajji|bajjis?|bhajiyas?|bhajias|kadhi|chilla|cheela|chila|vadas?|vadai|wada|medu|" +
    "ambode|bonda|hummus|houmous|falafel|sattu|litti|panchmel|sambar|sambhar|kootu|puran|ragda|ghugni|papad|appalam|papadam|murukku|chakli|" +
    "mixture|handvo|dhuska|chakuli|imarti|mysore pak|dal bhat|beans|horse gram|huruli|kollu|kulith|avarekalu|thalipeeth|haleem|halim|" +
    "khichdi|khichuri|kichdi|pongal|bisi ?bele|kalu|soan papdi|dhokla|adai|kadle|kadala|sukhiyan|lentils?|kadubu|urad|bhalla|bhalle|gota|dalcha|muthiya|muthia|kothimbir vadi|vadi",
);
const NOT_LENTIL = /\b(pav bhaji|puri bhaji|poori bhaji|aloo bhaji|batata bhaji|french beans|green beans|broad beans|runner beans|baked beans on toast|sabudana vada|maddur vada|bread vada|sago vada|coffee beans|jelly beans|cocoa beans|vanilla beans)\b/gi;
const POTATO = w("shepherd's pie|aloo|alu|potato|potatoes|batata|fries|wedges|hash browns?|rosti|mashed|tikki|bonda|ragda|dabeli|vada pav|pav bhaji|samosas?");
const VEG = w(
  "veg|veggie|veggies|vegetable|vegetables|mixed veg|salad|salads|greens|palak|spinach|saag|sarson|methi|keerai|soppu|palya|poriyal|thoran|" +
    "avial|aviyal|kootu|sabzi|sabji|shaak|gobi|gobhi|cauliflower|cabbage|carrots?|gajar|beans|peas|matar|mutter|mushrooms?|broccoli|capsicum|" +
    "bell peppers?|tomato|tomatoes|onion|onions|kanda|bhindi|okra|vendakkai|baingan|brinjal|eggplant|vangi|begun|bengena|lauki|bottle gourd|" +
    "pumpkin|kaddu|beetroot|beet|cucumber|kakdi|lettuce|rocket|arugula|kale|zucchini|asparagus|raw banana|plantain|vazhakkai|kachha kela|" +
    "drumsticks?|gongura|sweet potato|shakarkandi|yam|suran|colocasia|arbi|kimchi|bamboo shoots?|bok choy|pak choi|pok choy|edamame|" +
    "coleslaw|slaw|fattoush|baba ganoush|mutabal|moutabal|salsa|ratatouille|gundruk|ridge gourd|bitter gourd|karela|tinda|parwal|" +
    "dondakaya|tondli|navratan|navratna|jalfrezi|undhiyu|tabbouleh|hara bhara|harabhara|mirchi|baby corn|babycorn|chokha|lettuce|greens|" +
    "pitika|bhaja|foogath|sukto|shukto|chorchori|poriyal|crudites|garden|stir[- ]fried greens|exotic veg|veg stew|vegetable stew",
);
const JACKFRUIT = /\b(jackfruit|kathal|chakka)\b/i;
const PANEER = w("paneer|cottage cheese");
const DAIRY = w(
  "curd|dahi|doi|mosaru|thayir|yogurt|yoghurt|raita|lassi|chaas|chhaas|chaach|majjige|buttermilk|moru|milk|milkshake|milkshakes|shake|shakes|" +
    "cheese|cheesy|cream|creamy|kulfi|ice cream|gelato|sundae|rabri|rabdi|basundi|shrikhand|khoa|khoya|mawa|peda|pedha|barfi|burfi|" +
    "kalakand|rasgulla|rasgolla|rosogolla|rasmalai|ras malai|sandesh|cham cham|chhena|chenna|kheer|phirni|firni|payasam|palada|falooda|" +
    "custard|parfait|labneh|tzatziki|feta|burrata|mozzarella|ricotta|halloumi|chai|tea|coffee|kaapi|cappuccino|latte|mocha|frappe|malai|" +
    "panna cotta|pantua|tres leches|haldi doodh|cold coffee|affogato|tiramisu|alfredo|kadhi|gulab jamun|kala jamun|mousse|cheesecakes?|basundi",
);
/** Drinks and desserts made without milk: they override DAIRY's tea / coffee / milk words. */
const NOT_DAIRY = w("black coffee|americano|espresso|black tea|green tea|lemon tea|ginger lemon tea|sulaimani|kahwa|iced tea|ice tea|vegan|dairy-free|frozen dessert|sorbet|lemon honey|coconut milk|oat milk|almond milk|soy milk|coconut cream|cream of mushroom|cream of tomato");
const EGG = w("eggs?|omelettes?|omelets?|anda|ande|bhurji|frittata|shakshuka|benedict|scrambled|kejriwal|mutta|muttai|akuri|dimer|mughlai paratha|baida");
const CHICKEN = w("chicken|murgh|murg|kozhi|koli|kodi|kori|chooza|tangdi|wings|kukad|kombdi|pollo|karaage|alfaham|shish taouk|tawook");
const MUTTON = w("mutton|lamb|gosht|goat|nalli|paya|raan|mangsho|mamsa|mamsam|laal maas|rogan josh|kaleji|bheja|nihari|haleem|halim");
/** Mince and kebab words: mutton unless another meat is named. */
const MUTTON_SOFT = w("keema|kheema|boti|chaap|galouti|shami|seekh|sukka|chukka|pepper fry|kosha|kola urundai|bhuna");
const FISH = w(
  "fish|meen|machli|machhi|macher|maach|machh|rohu|pomfret|surmai|seer|kingfish|anjal|bangda|bangude|mackerel|ayala|karimeen|pearl spot|" +
    "sardines?|mathi|chaala|bhutai|tarle|nethili|anchov(?:y|ies)|bhetki|bekti|hilsa|ilish|salmon|tuna|basa|tilapia|lady ?fish|kane|bombil|" +
    "rawas|katla|tangra|pabda|koi|modso|paturi|bombay duck",
);
const SEAFOOD = w("prawns?|shrimps?|jhinga|jhinge|chemmeen|chemmen|eral|royyala|chingri|crabs?|kekda|njandu|nandu|squid|calamari|koonthal|lobsters?|clams?|tisrya|tisre|kakka|mussels?|kallumakkaya|oysters?|sea ?food|crab sticks?|surimi");
const NOT_SEAFOOD = /\b(oyster|fish|shrimp|prawn) (sauce|paste)\b/gi;
const OTHER_MEAT = w("pork|beef|duck|bacon|ham|salami|pepperoni|chorizo|sausages?|turkey|buff|carabeef");
const NUTS = w("nuts|nut|almonds?|badam|cashews?|kaju|pista|pistachios?|walnuts?|akhrot|peanuts?|groundnuts?|moongphali|shengdana|hazelnuts?|dry ?fruits?|trail mix|praline|chikki|mixture|muhammara");
const FRUIT = w(
  "fruits?|apples?|bananas?|kela|mangoes|mango|aam|aamras|berry|berries|strawberry|strawberries|blueberry|blueberries|raspberry|" +
    "raspberries|cranberry|cranberries|mulberry|pineapple|papaya|watermelon|melon|muskmelon|orange|oranges|mosambi|sweet lime|pomegranate|" +
    "anar|kiwi|grapes?|guava|amrood|peru|chikoo|chiku|sapota|avocado|guacamole|dates|khajur|figs?|anjeer|raisins?|kishmish|litchi|lychee|" +
    "sitaphal|custard apple|plums?|peach|peaches|cherry|cherries|passion ?fruit|dragon ?fruit|amla|kokum|jamun|acai|tender coconut|" +
    "coconut water|elaneer|nungu|apricot|prunes|jackfruit|kathal|chakka",
);
const NOT_FRUIT = /\b(gulab jamun|kala jamun|raw banana|kachha kela|banana leaf|banana flower|banana stem|raw mango|mango pickle|apple cider|plum cake|cherry tomato(es)?|raw papaya|pineapple sheera)\b/gi;
const LEMON_DRINK = w("lime|lemon|nimbu|lemonade|shikanji|mojito|panakam");
const OTHER = w("soya|soy|tofu|tempeh|seitan|kappa|tapioca|makhana|kuttu|buckwheat|rajgira|amaranth|japchae|glass noodles|soba|sugarcane|ganne|barley|jau");
const MEAT_OR_EGG: readonly MadeFrom[] = ["egg", "chicken", "mutton", "fish", "seafood"];

// ---------------------------------------------------------------- the plate list of a thali, bowl or combo
/** "Thali: dal, two sabzis, rice ...", "Full meal on a banana leaf: rice, sambar ...". */
const PLATE_LIST = /(?:^|[.]\s*)[^.:]*?(?:thali|meals?|lunch|set|platter|plate|box|combo|spread)[^.:]*:\s*([^.]+)/i;
const PLATE_SKIP = /\b(good with|best with|order|pairs?|goes with|on request|or rice|for rice|extra)\b/i;
const PLATE: Array<[MadeFrom, RegExp]> = [
  ["rice", w("rice|chawal|appam|idiyappam|neer dosa|pulao|biryani|pongal")],
  ["wheat", w("rotis?|rotli|naans?|parathas?|phulkas?|chapatis?|puris?|kulchas?|pav|bread|noodles|bhature|luchis?|baati|litti|couscous|churma|soba")],
  ["millet", w("bajra|jowar|ragi|millets?|bhakri|mudde")],
  ["oats", w("oats|granola|muesli")],
  ["lentil", w("dal|daal|pappu|sambar|chole|rajma|kootu|kadhi|parippu|dalma|appalam|papad|papadam|beans|chickpeas?|hummus|gatte|sprouts")],
  ["vegetable", w("sabzi|sabzis|shaak|shaaks|poriyal|avial|thoran|vegetables?|veg|greens|salad|foogath|slaw|pulissery|kuzhambu")],
  ["dairy", w("curd|raita|buttermilk|chaas|dahi|yogurt|yoghurt")],
  ["quinoa", w("quinoa")],
  ["corn", w("corn")],
];

/** The words of a name, without "(Jain)", "(Half)", "(250 g)" and such. */
function bare(name: string): string {
  return name.replace(/\((?:jain|half|full|regular|large|medium|small|mini|family[^)]*|party[^)]*|\d+[^)]*|serves[^)]*|cup|flask[^)]*|box[^)]*|double[^)]*|single[^)]*|dry|gravy|1 pc|stick|pack[^)]*|veg|vegan)\)/gi, " ");
}

/** Where gluten on a dish with no wheat word comes from, as the description says. */
function glutenSource(desc: string): MadeFrom | undefined {
  if (/\boat milk\b/i.test(desc)) return "other"; // oat milk: a drink base, not a bowl of oats
  if (/\b(oats?|granola|muesli)\b/i.test(desc)) return "oats";
  if (/\b(barley|jau)\b/i.test(desc)) return "other";
  if (DESC_WHEAT.test(desc.replace(/\b(rice|gram|chickpea|ragi|corn|millet|jowar|bajra|tapioca|potato) (flour|starch)\b/gi, " "))) return "wheat";
  // Gluten with no flour named (a pinch of compounded hing): the menu keeps the allergen; the base is not wheat.
  return undefined;
}
/** Wheat as a description names it: a bread on the side, a flour coat, a crumb, a wafer cone. */
const DESC_WHEAT = w("naan|roti|rotis|paratha|parathas|parotta|maida|wheat|atta|bread|breads|breadcrumbs?|crumbs?|buns?|pasta|noodles?|rava|sooji|suji|semolina|chapatis?|kulcha|bhatura|puris?|pooris?|pav|pao|samosas?|kachori|croissants?|waffles?|pizza|cookies?|biscuits?|vermicelli|pita|tortillas?|luchis?|ramen|udon|gyoza|tempura|panko|bulgur|toast|flour|batter|battered|cone|wafer|sev|falooda|cake|brownie|crepe|pancake|dumplings?|wrapper|pastry|puff");

const DOSA_WORD = /\b(dosas?|dose|idlis?|idly|uttapams?|uthappam|adai|paniyarams?|paniyaram|kuzhi paniyaram|paddu|guliyappa|ponganalu|pesarattu)\b/i;

// ---------------------------------------------------------------- what the description names (round 30 final review)
/** Sentences about pairings, options or exclusions ("Good with rice", "No onion ...", "gravy for steamed rice"): not what the dish is made of. */
const SIDE_SENTENCE = /\b(good with|best with|pairs?(?: well)? with|goes with|go with|great with|try it with|(?<!to )order|on request|ask for|add an?|instead of|swap|mop up|for steamed rice|for rice|or rice|made for|partner)\b/i;
function madeOfText(d: Pick<D, "name" | "description">): string {
  return `${d.name}. ${d.description.split(/(?<=[.;!?])\s+/).filter((x) => !SIDE_SENTENCE.test(x)).join(" ")}`;
}
/** Wheat things a name or description names: breads, noodles, maida, vermicelli, wrappers, sponge, croutons. */
const WHEAT_THING = /\b(naans?|rotis?|rotlis?|parathas?|parottas?|kulchas?|puris?|pooris?|pavs?|pao|breads?|toasts?|toasties|croutons?|maida|wheat|atta|semolina|sooji|suji|rava|noodles|vermicelli|momos?|wrappers?|talumein|manchurian|sponge|flatbreads?|buns?|battered|bhature|bhaturas?|luchis?|pita|tortillas?|pasta|spaghetti|penne|crumbs?|breadcrumbs|panko|pastry|biscuits?|cookies?|gulab jamuns?|kala jamuns?|badusha|balushahi|ghevar|chandrakala)\b/i;
const NOT_WHEAT_THING = /\b(rice|glass|ragi|millet|jowar|bajra|corn|maize|makki|akki|jolada|nachni|cauliflower|gluten[- ]free|sweet potato|rice-flour|besan|gram flour|rice-wafer|lettuce|cassava|tapioca)[- ](noodles|vermicelli|breads?|rotis?|rotti|flatbreads?|batter|battered|paper|pasta|crumbs?|wrappers?|tortillas?|toast)\b|\bbun (cha|bo)\b|\bgluten[- ]free\b|\bcorn tortillas?\b|\bmakki (di|ki) roti\b|\b(no|without) (bread|naan|roti|pav|bun|toast|noodles)\b/gi;
/** The wheat thing a dish names in its name or (made-of part of its) description, if any. */
export function namedWheat(d: Pick<D, "name" | "description">): string | undefined {
  return WHEAT_THING.exec(madeOfText(d).replace(NOT_WHEAT_THING, " "))?.[0];
}
const RICE_THING = /\b(rice|appams?|idiyappam|puttu|kadambuttu|biryani|biriyani|pulao|pulav|bhaat|bhat|dosas?|dose|idlis?|idly|uttapams?|dosa batter|rice batter)\b/i;
const NOT_RICE_THING = /\b(cauliflower|millet|quinoa|broccoli|konjac|ragi|foxtail|jowar) rice\b|\brice[- ]free\b|\brice (vinegar|wine|paste)\b|\brice[- ]bran\b|\b(no|without) rice\b|\b(millet|ragi|nachni|jowar|bajra|foxtail|little millet|kodo|barnyard|oats|quinoa|moong|moong dal|wheat|godhuma|rava|sooji|semolina|pesarattu|adai) (dosas?|dose|idlis?|idly|uttapams?|pongal|khichdi|pulao|biryani|puttu|batter)\b|\bwheat-flour godhuma dosa\b/gi;
/** The rice thing a dish names (rice, a dosa or idli batter, appam ...), if any. */
export function namedRice(d: Pick<D, "name" | "description" | "kind">): string | undefined {
  let t = madeOfText(d).replace(NOT_RICE_THING, " ");
  // A dosa, idli or uttapam is decided by its own name (rava, wheat, moong, millet ...): its batter words do not re-decide it.
  if (["dosa", "idli", "uttapam"].includes(d.kind ?? "") || DOSA_WORD.test(bare(d.name))) t = t.replace(new RegExp(DOSA_WORD.source, "gi"), " ").replace(/\b(dosa|rice) batter\b/gi, " ");
  return RICE_THING.exec(t)?.[0];
}

/**
 * What the dish is made from: its main base, grain and ingredients, in MADE_FROM order. Never empty
 * ("other" when nothing in the vocabulary fits).
 */
export function madeFromOf(d: D): MadeFrom[] {
  const n = bare(d.name);
  const kind = d.kind ?? "other";
  const tags = d.tags ?? [];
  const allergens: readonly Allergen[] = d.allergens ?? [];
  const out = new Set<MadeFrom>();
  const add = (...xs: MadeFrom[]) => xs.forEach((x) => out.add(x));
  const has = (re: RegExp, s = n) => re.test(s);
  const isDessert = d.course === "dessert" || ["cake", "pastry", "cheesecake", "brownie", "waffle", "ice_cream", "kulfi", "sundae", "sorbet", "gelato", "dessert_other"].includes(kind);
  const isDrink = d.course === "drink" || kind === "drink" || kind === "shake";

  // 1. Exact grains named.
  // A named flour wins over the millet "bhakri" word: Rice Bhakri / Tandalachi Bhakri is rice (round 30 review).
  if (has(MILLET, n.replace(/\b(rice|akki|tandalachi|tandul|chawal) (bhakri|bhakris|rotti|roti)\b/gi, " "))) add("millet");
  if (has(OATS)) add("oats");
  if (has(QUINOA)) add("quinoa");
  if (has(SABUDANA)) add("sabudana");
  if (has(CORN, n.replace(/\bbaby ?corn\b/gi, " "))) add("corn");
  const altGrain = out.has("millet") || out.has("oats") || out.has("quinoa") || out.has("sabudana");
  const exactFlour = EXACT_FLOUR.test(n);

  // 2. Named dishes, honestly.
  const dosaWord = DOSA_WORD;
  const isDosaFamily = ["dosa", "idli", "uttapam"].includes(kind) || dosaWord.test(n);
  if (isDosaFamily) {
    if (/\b(rava|sooji|suji|semolina)\b/i.test(n)) {
      // Rava dosa: rava with rice flour and maida. Rava idli: rava and curd, no rice.
      add("wheat");
      if (kind === "dosa" || /\b(dosas?|dose)\b/i.test(n)) add("rice");
    } else if (/\b(wheat|godhuma|atta)\b/i.test(n)) add("wheat");
    else if (/\bpesarattu\b/i.test(n)) add("lentil", "rice");
    else if (/\bneer\b/i.test(n)) add("rice");
    else if (/\b(moong|mung|moong dal|green gram)\b/i.test(n) && !/\b(rice|akki)\b/i.test(n)) add("lentil");
    else if (/\badai\b/i.test(n)) add("rice", "lentil");
    else if (out.has("oats")) {
      // Oats dosa: oats with rice flour (and some rava, the menu's gluten says). Oats idli: oats with rava and curd.
      if (kind === "dosa" || /\b(dosas?|dose)\b/i.test(n)) add("rice");
      if (allergens.includes("gluten")) add("wheat");
      if (/\burad\b/i.test(d.description)) add("lentil");
    } else if (out.has("millet")) {
      // Ragi dosa and idli keep some rice in the batter; foxtail, little and barnyard millet replace it. Urad in all.
      add("lentil");
      if (/\b(ragi|nachni)\b/i.test(n)) add("rice");
    } else if (out.has("quinoa")) add("lentil");
    else add("rice", "lentil");
    // Masala dosa holds potato palya.
    if ((kind === "dosa" || /\b(dosas?|dose)\b/i.test(n)) && /\b(masala|mysore)\b/i.test(n) && !/\b(paneer|egg|chicken|mutton|keema|cheese) masala\b/i.test(n)) add("potato");
  }
  if (/\b(poha|pohe|aval|avalakki|atukulu|murmura|mandakki|bhel|jhalmuri|chivda|chiwda)\b/i.test(n)) add("rice");
  if (/\b(upma|uppittu)\b/i.test(n)) {
    if (/\b(akki|rice)\b/i.test(n)) add("rice");
    else if (/\b(aval|avalakki|poha)\b/i.test(n)) add("rice");
    else if (!altGrain) add("wheat");
  }
  if (/\b(dhokla|khaman|idra|idada)\b/i.test(n)) {
    if (/\b(rava|sooji|suji)\b/i.test(n)) add("wheat");
    else if (/\b(white|idra|idada|khatta)\b/i.test(n)) add("rice", "lentil");
    else add("lentil");
  }
  if (/\b(patra|patrode|alu vadi)\b/i.test(n)) add("lentil", "vegetable");
  if (out.has("sabudana") && /\b(vada|wada|tikki|khichdi|khichri)\b/i.test(n)) add("potato", "nuts");
  if (/\b(kheer|payasam|phirni|firni|pradhaman|palada)\b/i.test(n)) {
    // Pradhaman is cooked in coconut milk and jaggery, not milk.
    if (!/\bpradhaman\b/i.test(n)) add("dairy");
    if (/\b(semiya|seviyan|vermicelli|shavige|sevaiyan)\b/i.test(n)) add("wheat");
    else if (/\b(makhana)\b/i.test(n)) add("other");
    else if (/\b(moong|parippu|chana|dal)\b/i.test(n)) add("lentil");
    else if (/\b(lauki|carrot|gajar|beetroot|doodhi)\b/i.test(n)) add("vegetable");
    else if (/\b(rava|sooji)\b/i.test(n)) add("wheat");
    else if (!altGrain) add("rice");
  }
  if (/\bhalwa\b/i.test(n)) {
    if (/\b(gajar|carrot|lauki|beetroot|pumpkin|doodhi)\b/i.test(n)) add("vegetable", "dairy");
    else if (/\b(moong|dal|chana)\b/i.test(n)) add("lentil");
    else if (/\b(badam|kaju|dry fruit)\b/i.test(n)) add("nuts");
    else if (!altGrain) add("wheat");
  }
  if (/\b(khichdi|khichuri|kichdi|khichri|pongal|bisi ?bele)\b/i.test(n) && !out.has("sabudana")) {
    add("lentil");
    if (!altGrain) add("rice");
  }
  if (/\bbath\b/i.test(n) && !/\b(rava|khara|kesari|semiya|shavige|chow chow)\b/i.test(n) && !altGrain && (kind === "rice" || /\b(vangi|bisi|puliyogare|chitranna|tomato|methi|lemon|pudina|coconut|menthya)\b/i.test(n))) add("rice");
  // Shavige (Karnataka) is rice vermicelli, unless the name says wheat or it is a payasam (decided above).
  if (/\bshavige\b/i.test(n) && !/\b(wheat|godhi|payasa|payasam|kheer)\b/i.test(n) && !allergens.includes("gluten")) add("rice");
  if (/\b(khara bath|kesari bath|chow chow bath|kesari|sheera|shira)\b/i.test(n) && !altGrain) add("wheat");

  // 3. Rice and wheat words (exact flours beat the generic words).
  for (const r of all(RICE, n)) {
    if (altGrain && RICE_STYLE.test(r)) continue; // "Foxtail Millet Curd Rice" is millet, "Ragi Puttu" is millet
    // "Wheat Puttu", "Godhuma Sevai": the named flour, not rice.
    if (/^(puttu|sevai|idiyappam|kozhukattai)$/.test(r) && /\b(wheat|godhuma|gothambu|atta)\b/i.test(n)) continue;
    if (out.has("sabudana") && /^(khichdi|khichri|kheer)$/.test(r)) continue;
    add("rice");
  }
  let wheatText = n.replace(NOT_WHEAT, " ");
  if (/\bbowl\b/i.test(n)) wheatText = wheatText.replace(BOWL_FLAVOUR, " ");
  // A generic flatbread whose description names its flour ("Crisp Mangalorean rice rotti").
  const flour = d.description.match(/\b(rice|akki|ragi|jowar|jolada|bajra|makki|corn|nachni) (rotti|roti|rotis|bhakri|bhakris)\b/i)?.[1]?.toLowerCase();
  if (flour && /\b(rotti|roti|rotis|bhakri)\b/i.test(n) && !/\b(wheat|atta|chapati|phulka|tandoori roti|rumali|kottu|kothu)\b/i.test(n)) {
    wheatText = wheatText.replace(/\b(rotti|roti|rotis|bhakri)\b/gi, " ");
    add(/^(rice|akki)$/.test(flour) ? "rice" : /^(makki|corn)$/.test(flour) ? "corn" : "millet");
  }
  if (/\bsoya? chaap\b/i.test(n)) add("wheat"); // soya chaap sticks are soy and maida
  if (/\brabokki\b/i.test(n)) add("wheat", "rice");
  for (const x of all(WHEAT, wheatText)) {
    if (/^(upma|uppittu)$/.test(x)) continue; // decided above
    if (isDosaFamily && /^(rava|sooji|suji|semolina)$/.test(x)) continue; // decided above
    if (/^(rotis?|rotti|bhakri|chapatis?|chapathi|pancakes?|cakes?)$/.test(x) && exactFlour && !/\b(wheat|atta|multigrain)\b/i.test(n)) continue;
    add("wheat");
    break;
  }

  // 4. The kind's own base when the name names no grain.
  const grain = () => [...out].some((x) => GRAINS.has(x));
  const glutenFree = tags.includes("gluten-free") || d.crust === "gluten_free" || /\bgluten[- ]free\b/i.test(n);
  if (!grain()) {
    if (["pizza", "pasta", "burger", "sandwich", "cake", "pastry", "brownie", "waffle", "momos", "dumpling", "hot_dog", "cheesecake", "fried_chicken"].includes(kind)) {
      // Wings are often not floured: only when the menu's gluten or the name says so.
      if (kind === "fried_chicken" && /\bwings\b/i.test(n) && !/\b(fried|crispy|batter|breaded)\b/i.test(n) && !allergens.includes("gluten")) {
        // nothing
      } else if (!glutenFree && !/\b(rice paper|lettuce)\b/i.test(n)) add("wheat");
    } else if (kind === "roll") {
      if (/\bbowl\b/i.test(n)) {
        // a burrito or shawarma bowl: no bread
      } else if (/\b(rice paper|summer rolls?)\b/i.test(n)) add("rice");
      else if (/\blettuce\b/i.test(n)) add("vegetable");
      else add("wheat");
    } else if (kind === "biryani" || kind === "fried_rice" || kind === "sushi" || kind === "rice") add("rice");
    else if (kind === "noodles") add(/\b(rice|pho|pad thai|laksa|hor fun|kway teow|bun)\b/i.test(n) ? "rice" : "wheat");
    else if (kind === "bread") add(/\b(appam|amboli|neer|sannas?|pathiri|idiyappam|hoppers?|akki|ghavan)\b/i.test(n) ? "rice" : "wheat");
  }

  // 5. The plate list of a thali, meal, set, bowl or combo.
  if (kind === "thali" || kind === "combo" || kind === "bowl" || d.course === "combo") {
    const m = d.description.match(PLATE_LIST);
    const list = m ? m[1]! : kind === "bowl" ? d.description : "";
    for (const part of list.split(/,|;|\band\b|\bwith\b|\bplus\b/)) {
      if (PLATE_SKIP.test(part)) continue;
      for (const [mf, re] of PLATE) {
        if (mf === "rice" && (out.has("millet") || out.has("quinoa")) && kind === "bowl") continue;
        if (re.test(part)) add(mf);
      }
    }
    if ((kind === "thali" || kind === "combo") && !grain()) add("rice", "lentil", "vegetable");
  }

  // 6. Pulses, potato, vegetables, paneer, dairy, egg, meat, fish, nuts, fruit, other.
  const lentilText = n.replace(NOT_LENTIL, " ");
  for (const x of all(LENTIL, lentilText)) {
    if (/^(idlis?|idly|dosas?|dose|uttapams?|uthappam|adai|paniyarams?|paddu|guliyappa|ponganalu)$/.test(x)) continue; // decided in step 2
    if (/^(dhokla)$/.test(x)) continue; // decided in step 2
    if (/^(khichdi|khichri|kichdi|khichuri)$/.test(x) && out.has("sabudana")) continue;
    add("lentil");
    break;
  }
  if (/\bmaddur vada\b/i.test(n)) add("rice", "wheat", "vegetable");
  if (/\b(mysore bonda|goli baje|bread vada)\b/i.test(n)) {
    out.delete("lentil");
    add("wheat", "dairy");
  }
  for (const x of all(POTATO, n)) {
    if (/^samosas?$/.test(x) && /\b(keema|chicken|mutton|onion|irani|paneer|corn|chocolate|cheese|noodle|chowmein|pizza|chana|dal)\b/i.test(n)) continue;
    if (x === "bonda" && /\b(urad|mysore|goli|bread|mangalore)\b/i.test(n)) continue;
    if (x === "tikki" && /\b(chana|chole|paneer|soya|sabudana|hara bhara|veg)\b/i.test(n)) continue;
    if (/\bsweet potato\b/i.test(n) && /^(potato|potatoes)$/.test(x)) continue;
    add("potato");
    break;
  }
  if (has(PANEER)) add("paneer");
  const eggText = n.replace(/\beggless\b|\beggplant\b|\begg-free\b/gi, " ");
  if (d.diet !== "veg" && has(EGG, eggText) && !(/\b(paneer|soya|tofu|veg|mushroom) bhurji\b/i.test(n) && !/\b(egg|anda)\b/i.test(eggText))) add("egg");
  if (d.diet === "non_veg") {
    if (has(CHICKEN)) add("chicken");
    if (has(MUTTON)) add("mutton");
    if (has(FISH)) add("fish");
    if (has(SEAFOOD, n.replace(NOT_SEAFOOD, " "))) add("seafood");
    if (has(OTHER_MEAT) && !/\bchicken (sausages?|salami|ham|pepperoni|bacon)\b/i.test(n)) add("other");
    // Mince and kebab words, and meat curries with no meat word ("Rogan Josh", "Seekh Kebab"): mutton, or what the description says.
    if (!MEAT_OR_EGG.some((x) => out.has(x)) && !(has(OTHER_MEAT) && !/\bchicken\b/i.test(n))) {
      const t = d.description.replace(/\b(fish|oyster|shrimp|prawn) (sauce|paste)\b|\bdashi\b|\bkatsuobushi\b|\bbonito\b/gi, " ");
      if (/\b(chicken|murgh)\b/i.test(t)) add("chicken");
      else if (/\b(mutton|lamb|goat|gosht)\b/i.test(t)) add("mutton");
      else if (FISH.test(t)) add("fish");
      else if (SEAFOOD.test(t.replace(NOT_SEAFOOD, " "))) add("seafood");
      else if (EGG.test(t.replace(/\beggless\b/gi, " "))) add("egg");
      else if (OTHER_MEAT.test(t)) add("other");
      else if (has(MUTTON_SOFT)) add("mutton");
    }
  }
  // Mee goreng and egg noodles: the noodles are egg noodles.
  if (d.diet !== "veg" && /\b(mee goreng|egg noodles?|egg hakka)\b/i.test(n)) add("egg");
  if (d.diet === "egg" && !out.has("egg") && EGG.test(d.description.replace(/\beggless\b|\beggplant\b/gi, " ")) && (kind === "egg" || /\begg\b/i.test(n))) add("egg");
  for (const x of all(VEG, n)) {
    if (x === "garden" && !/\bsalad\b/i.test(n)) continue;
    if (/^(peas|beans)$/.test(x) && out.has("lentil") && /\b(chickpeas|black[- ]eyed peas|baked beans|kidney beans|beans)\b/i.test(n) && !/\b(green|french) (peas|beans)\b|\bgreen peas\b|\bmatar\b/i.test(n)) continue;
    add("vegetable");
    break;
  }
  if (JACKFRUIT.test(n) && !isDessert && !isDrink) add("vegetable");
  if (has(NUTS, n.replace(/\b(coconut|nutmeg|donut|doughnut|butternut|nut-free)\b/gi, " "))) add("nuts");
  const fruitText = n.replace(NOT_FRUIT, " ");
  for (const x of all(FRUIT, fruitText)) {
    // Kokum and amla sour a curry; raw jackfruit is a vegetable in a curry or biryani.
    if (/^(kokum|amla)$/.test(x) && !isDrink && !isDessert) continue;
    if (/^(jackfruit|kathal|chakka)$/.test(x) && !isDrink && !isDessert) continue;
    if (/^(mango|mangoes)$/.test(x) && /\b(raw mango|mango rice|mango dal|mavinakayi)\b/i.test(n)) continue;
    add("fruit");
    break;
  }
  if (isDrink && LEMON_DRINK.test(n) && !/\blemon ?grass\b|\blemon tea\b/i.test(n)) add("fruit");
  if (/\b(smoothies?|juices?)\b/i.test(n) && !/\b(sugarcane|ganne)\b/i.test(n)) {
    if (/\b(carrot|beetroot|abc|cucumber|wheatgrass|spinach|palak|green|veggie|vegetable|tomato|lauki)\b/i.test(n)) add("vegetable");
    if (!/\b(carrot|beetroot|cucumber|wheatgrass|spinach|palak|veggie|vegetable|tomato|lauki) (juice|smoothie)\b/i.test(n) || has(FRUIT, fruitText)) add("fruit");
  }
  for (const x of all(OTHER, n)) {
    if (x === "soba") add("wheat");
    if (/^(soy|soya)$/.test(x) && /\b(soy|soya) (sauce|glaze|garlic)\b/i.test(n)) continue;
    add("other");
  }
  if (/\b(mushrooms?)\b/i.test(n)) add("vegetable");

  // Dairy: milk foods named, and the milk kinds. Not where cream or malai only finishes a meat or vegetable dish.
  if (!has(NOT_DAIRY)) {
    for (const x of all(DAIRY, n.replace(/\bcottage cheese\b/gi, " "))) {
      if (/^(malai|cream|creamy|cheesy)$/.test(x) && [...out].some((y) => ["chicken", "mutton", "fish", "seafood", "paneer", "vegetable", "egg"].includes(y))) continue;
      add("dairy");
      break;
    }
    if (["ice_cream", "kulfi", "gelato", "sundae", "shake"].includes(kind) && !tags.includes("vegan")) add("dairy");
  }
  // Smoothies, coolers and cold coffees made with milk or curd, as the menu's allergens say.
  if (isDrink && allergens.includes("dairy") && !out.has("dairy") && !has(NOT_DAIRY)) add("dairy");
  if (kind === "sorbet") add(/\b(chocolate|cocoa|coffee)\b/i.test(n) && !has(FRUIT, fruitText) ? "other" : "fruit");

  // 7. Gluten on the menu that nothing above explains, and no soy sauce to explain it: a flour coat, bread or
  //    vermicelli the name leaves out. The description says whether it is oats or barley instead.
  if (allergens.includes("gluten") && !out.has("wheat") && !out.has("oats") && !allergens.includes("soy") && !glutenFree) {
    const src = glutenSource(d.description);
    if (src) add(src);
  }

  // 7a. Round 30 final review (Carmack). What the description names counts, soy sauce or not: a wheat thing
  //     (noodles, maida, naans in a dinner for two, croutons, sponge) is wheat; rice, or a dosa / idli batter, is
  //     rice, unless the dish is made with another grain instead (millet, oats, quinoa, sabudana, rava, wheat dosa).
  if (!out.has("wheat") && namedWheat(d)) add("wheat");
  if (!out.has("rice") && !(out.has("millet") || out.has("oats") || out.has("quinoa") || out.has("sabudana")) && !(isDosaFamily && out.has("wheat")) && namedRice(d)) {
    add("rice");
    if (/\b(dosas?|dose|idlis?|idly|uttapams?|dosa batter)\b/i.test(madeOfText(d)) && !isDosaFamily) add("lentil");
  }

  // 7b. Round 30 review (Carmack). A Jain dish has no potato (it is made without root vegetables). Dairy only where
  //     the dish declares the dairy allergen and is not vegan: Sol Kadhi, Ada Pradhaman (coconut milk), black teas.
  if (d.jain) out.delete("potato");
  // Sol kadhi / kokum kadhi: kokum and coconut milk, no gram flour or curd.
  if (/\b(sol ?kadhi|kokum kadhi)\b/i.test(n)) {
    out.delete("lentil");
    out.delete("dairy");
    add("fruit");
  }
  if (out.has("dairy") && (!allergens.includes("dairy") || tags.includes("vegan"))) out.delete("dairy");

  // 8. Never empty.
  if (out.size === 0) {
    if (allergens.includes("dairy") && (isDessert || isDrink)) add("dairy");
    else if (d.diet === "veg" && !isDrink && !isDessert) add("vegetable");
    else add("other");
  }
  return MADE_FROM.filter((x) => out.has(x));
}

// ---------------------------------------------------------------- tags
const DESSERT_KINDS = new Set(["cake", "pastry", "cheesecake", "brownie", "waffle", "ice_cream", "kulfi", "sundae", "sorbet", "gelato", "dessert_other"]);
const FRIED = /\bfried\b|\bfry\b|crispy|\bcrisp\b|tempura|pakoda|pakora|bhaji|bajji|bhajiya|\bvadas?\b|vadai|\bwada\b|bonda|samosa|kachori|\bpuris?\b|poori|bhature|bhatura|chips|fries|\b65\b|manchurian|cutlet|tikki|kurkure|loaded|cheese burst|nachos|wedges|nuggets|mathri|\bsev\b|chakli|murukku|mixture|jalebi|fafda|chivda|chiwda|khasta|luchi|burger|pizza|cheesy|\bcheese\b|mayo|creamy|butter/i;
const SWEET_WORDS = /\b(chocolate|choco|cookie|cookies|oreo|brownie|caramel|butterscotch|nutella|ice cream|kulfi|falooda|kheer|halwa|payasam|cake|pastry|jalebi|gulab jamun|ladoo|laddoo|barfi|burfi|mithai|shake|milkshake|thick shake|sundae|mousse|pudding|candy|cotton candy|bubblegum|tutti frutti|frappe|custard)\b/i;
const WHOLE_PULSE = /\b(sprouts?|sprouted|rajma|chole|chhole|chholey|chana|channa|chickpeas?|kala chana|lobia|black[- ]eyed|usal|misal|sundal|ghugni|pesarattu|whole moong|green moong|matki|moth|kulith|huruli|horse gram|kollu|avarekalu|masoor|hummus|kalu|rajma chawal)\b/i;
/** Rich or heavy dishes: never a health claim, whatever they are made from (round 30 review). */
const RICH = /\b(biryani|biriyani|makhani|makhanwala|maa ki dal|butter|malai|cream|creamy|korma|qorma|shahi|kofta|navratan|cheese|cheesy|ghee|pulao|pulav|fried rice|tikka masala|lababdar|handi|mughlai|nawabi|pasanda|khurchan|lazeez|rich|loaded|kachori|halwa)\b/i;
const NOT_FIBRE_KINDS = new Set(["biryani", "fried_rice", "pizza", "pasta", "burger", "sandwich", "roll", "thali", "combo", "momos", "noodles", "manchurian", "fried_chicken", "kebab"]);
const NOT_WHOLE_PULSE = /\b(chana dal|chana jor|chana chor|besan|chole bhature|chole kulche|chole bhatura|chole puri|chole samosa|chole tikki|kabuli pulao|chana kulcha|samosa chole|chana dal halwa|chana dal vada|misal pav|usal pav|chana garam)\b/i;
const NOT_BREAKFAST = /\b(biryani|pizza|burger|meals|thali|combo box|party|family|platter|kebab|tikka masala|butter chicken|chicken|mutton|prawns?|fish|crab|squid|beer|chocolate|cookie|brownie|ice cream|sundae|cake|pastry|kulfi|falooda|mojito|cocktail|loaded|cheese burst|manchurian|schezwan|noodles|fried rice|shawarma|tandoori|whisky|tiramisu|nutella)\b/i;

/** Whether a dish is genuinely high in fibre (honest, not a health halo). */
export function isHighFibre(d: D, mf: readonly MadeFrom[]): boolean {
  const n = bare(d.name);
  const kind = d.kind ?? "other";
  if (d.course === "dessert" || DESSERT_KINDS.has(kind) || kind === "shake" || SWEET_WORDS.test(n)) return false;
  if (FRIED.test(n) || /\b(juice|juices|sherbet|sharbat|soda|lassi|chaas|buttermilk|tea|coffee|chai|kaapi|milk|cooler|mojito)\b/i.test(n)) return false;
  if ((d.course === "drink" || kind === "drink") && !/\b(smoothie|malt|ambli|ambali|kanji|porridge)\b/i.test(n)) return false;
  if (d.serves > 2 || (d.tags ?? []).includes("party")) return false;
  if (RICH.test(n) || NOT_FIBRE_KINDS.has(kind) || d.course === "combo") return false;
  const has = (x: MadeFrom) => mf.includes(x);
  if (/\b(fruit bowl|fruit salad|fruit chaat|fruit platter|cut fruits?|seasonal fruits?|papaya bowl|guava chaat)\b/i.test(n)) return true;
  if (/\b(smoothie)\b/i.test(n) && /\b(oats|ragi|millet)\b/i.test(n)) return true;
  if (WHOLE_PULSE.test(n) && !NOT_WHOLE_PULSE.test(n) && !/\b(bhature|bhatura|kulche|kulcha|puri|samosa|tikki|pav|naan|paratha|kachori)\b/i.test(n)) return true;
  if (has("millet") && !/\b(cookie|biscuit|ladoo|laddoo|chikki|cake|halwa|pizza|momos?|pasta|noodles)\b/i.test(n) && kind !== "momos" && kind !== "pizza") return true;
  if (has("oats") && !/\b(cookie|biscuit|cake|bar)\b/i.test(n) && !["dosa", "idli", "uttapam", "sandwich"].includes(kind) || (has("oats") && /\b(overnight oats|oats bowl|oatmeal|porridge)\b/i.test(n))) return true;
  if (has("quinoa") && (has("vegetable") || has("lentil") || has("fruit"))) return true;
  if ((kind === "salad" || /\bsalad\b/i.test(n)) && (has("vegetable") || has("lentil") || has("fruit")) && !has("wheat") && !has("potato") && !/\b(caesar|russian|creamy|mayo|macaroni|pasta|burrata)\b/i.test(n)) return true;
  if (kind === "bowl" && /\b(smoothie bowl|acai bowl|granola|muesli)\b/i.test(n)) return true;
  if (kind === "bowl" && (has("millet") || has("quinoa") || has("lentil")) && has("vegetable") && !has("wheat")) return true;
  return false;
}

/** Whether a dish is something a person eats in the morning (beyond what is already tagged). */
export function isBreakfast(d: D, mf: readonly MadeFrom[]): boolean {
  const n = bare(d.name);
  const kind = d.kind ?? "other";
  if (d.serves > 2 || (d.tags ?? []).includes("party") || d.course === "dessert" || DESSERT_KINDS.has(kind) || NOT_BREAKFAST.test(n)) return false;
  if (/\bsmoothie\b/i.test(n) && !/\b(chocolate|choco|cookie|oreo|brownie|caramel|nutella|ice cream|coffee|butterscotch|mocha)\b/i.test(n) && (mf.includes("fruit") || mf.includes("oats") || mf.includes("nuts"))) return true;
  if (/\b(fruit bowl|fruit salad|fruit chaat|fruit platter|cut fruits?|seasonal fruits?|smoothie bowl|acai bowl|granola|muesli|oats|oatmeal|porridge|yog(?:h)?urt bowl|curd bowl|parfait)\b/i.test(n)) return true;
  if (/\b(sprouts?|sprouted)\b/i.test(n) && ["salad", "bowl", "chaat", "snack"].includes(kind)) return true;
  if (/\b(chilla|cheela|chila|poha|pohe|avalakki|upma|uppittu|khara bath|chow chow bath|dhokla|khaman|sabudana khichdi|sago khichdi|sabudana vada|ragi malt|ragi ambli|ambli|ambali|ragi kanji|millet kanji|sundal|pesarattu|thalipeeth|handvo|misal|usal|akki rotti|ragi rotti|thepla)\b/i.test(n) && kind !== "thali" && kind !== "combo") return true;
  return false;
}

export interface Retag {
  madeFrom: MadeFrom[];
  /** Tags to add (not there yet), in order. */
  addTags: string[];
  /** true when the dish is made from wheat but does not declare gluten (the fix adds it). */
  addGluten: boolean;
}

/** madeFrom, the tags to add and the gluten fix for one dish. Idempotent: a retagged dish retags to itself. */
export function retagOf(d: D): Retag {
  const madeFrom = madeFromOf(d);
  const tags = d.tags ?? [];
  const addTags: string[] = [];
  if (!tags.includes("high_fibre") && isHighFibre(d, madeFrom)) addTags.push("high_fibre");
  if (!tags.includes("breakfast") && isBreakfast(d, madeFrom)) addTags.push("breakfast");
  const addGluten = madeFrom.includes("wheat") && !(d.allergens ?? []).includes("gluten");
  return { madeFrom, addTags, addGluten };
}

const ALLERGEN_ORDER: readonly Allergen[] = ["gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish"];

/** The dish with madeFrom set (right after allergens), the round-30 tags added and gluten declared where it is wheat. A new object. */
export function retagDish<T extends D>(d: T): T & { madeFrom: MadeFrom[] } {
  const r = retagOf(d);
  const allergens = r.addGluten ? ALLERGEN_ORDER.filter((a) => a === "gluten" || d.allergens.includes(a)) : d.allergens;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (k === "madeFrom") continue;
    out[k] = k === "allergens" ? allergens : k === "tags" && r.addTags.length ? [...(v as string[]), ...r.addTags] : v;
    if (k === "allergens") out.madeFrom = r.madeFrom;
  }
  if (!("madeFrom" in out)) out.madeFrom = r.madeFrom;
  return out as T & { madeFrom: MadeFrom[] };
}
