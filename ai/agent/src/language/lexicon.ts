// The language lexicon: data only, no logic. Owner: Liang.
// Add a spelling, a Hinglish phrase or a slang word here; the normaliser and the
// understanding step pick it up. Keep entries lowercase, Roman script.
//
// Pipeline: Devanagari -> Roman (DEVANAGARI_WORDS, then a letter map) -> SPELLINGS
// (one word -> its usual spelling) -> fuzzy fix against the menu + VOCAB -> PHRASES
// (Hinglish/slang phrase -> the plain English the parser reads).

/** Devanagari words with a settled Roman spelling. Anything else is transliterated letter by letter. */
export const DEVANAGARI_WORDS: Record<string, string> = {
  "बिरयानी": "biryani", "बिरियानी": "biryani", "पनीर": "paneer", "डोसा": "dosa", "इडली": "idli", "चिकन": "chicken",
  "मटन": "mutton", "दाल": "dal", "रोटी": "roti", "नान": "naan", "चावल": "rice", "खाना": "khana", "शाकाहारी": "veg",
  "वेज": "veg", "नॉन": "non", "जैन": "jain", "तीखा": "teekha", "तीखी": "teekha", "मसालेदार": "spicy", "मीठा": "meetha",
  "जल्दी": "jaldi", "सस्ता": "sasta", "सस्ती": "sasta", "लोग": "log", "लोगों": "logon", "दो": "do", "एक": "ek",
  "तीन": "teen", "चार": "char", "पांच": "paanch", "पाँच": "paanch", "छह": "chhe", "के": "ke", "अंदर": "andar",
  "तक": "tak", "से": "se", "कम": "kam", "रुपये": "rupaye", "रुपए": "rupaye", "रूपये": "rupaye", "नहीं": "nahi",
  "चाहिए": "chahiye", "और": "aur", "लिए": "liye", "मेरे": "mere", "बिना": "bina", "प्याज": "pyaaz", "प्याज़": "pyaaz",
  "लहसुन": "lehsun", "नाश्ता": "nashta", "दोपहर": "dopahar", "रात": "raat", "थाली": "thali", "बच्चे": "bachche",
  "बच्चा": "bachcha", "हल्का": "halka", "कुछ": "kuch", "भी": "bhi", "चलेगा": "chalega", "भेज": "bhej", "वही": "wahi",
  "पुराना": "purana", "फिर": "phir", "से।": "se", "सौ": "sau", "हज़ार": "hazaar", "हजार": "hazaar", "मिर्च": "mirchi",
  "मिर्ची": "mirchi", "ज़्यादा": "zyada", "ज्यादा": "zyada", "बहुत": "bahut", "थोड़ा": "thoda", "मसाला": "masala",
  "समोसा": "samosa", "छोले": "chole", "राजमा": "rajma", "पाव": "pav", "भाजी": "bhaji", "मोमोज": "momos",
  "नूडल्स": "noodles", "पिज़्ज़ा": "pizza", "पिज्जा": "pizza", "बर्गर": "burger", "कॉफी": "coffee", "कॉफ़ी": "coffee",
  "चाय": "chai", "लस्सी": "lassi", "मिठाई": "mithai", "गुलाब": "gulab", "जामुन": "jamun", "खीर": "kheer", "आलू": "aloo",
  "गोभी": "gobi", "सब्जी": "sabzi", "सब्ज़ी": "sabzi", "पराठा": "paratha", "कबाब": "kebab", "टिक्का": "tikka",
  "मछली": "fish", "अंडा": "egg", "अंडे": "egg", "दही": "dahi", "दूध": "milk", "मूंगफली": "peanut", "शाम": "shaam",
  "मुझे": "mujhe", "हम": "hum", "भूख": "bhook", "लगी": "lagi", "है": "hai", "हैं": "hai", "का": "ka", "की": "ki",
  "में": "mein", "मे": "mein", "आज": "aaj", "बस": "bas", "जैसा": "jaisa", "वाला": "wala", "वाली": "wali", "पिछली": "pichli",
  "बार": "baar", "कल": "kal", "डबल": "double", "उपमा": "upma", "पोहा": "poha", "वड़ा": "vada", "वडा": "vada",
  "सांभर": "sambar", "उत्तपम": "uttapam", "कढ़ी": "kadhi", "खिचड़ी": "khichdi", "हलवा": "halwa", "भेजो": "bhejo",
  "एलर्जी": "allergy", "एलर्जिक": "allergic", "ऐलर्जी": "allergy", "अलर्जी": "allergy", "तीखे": "teekha", "ना": "na", "हो": "ho",
  "बच्चों": "bachche", "बच्चों।": "bachche", "पार्टी": "party", "चटपटा": "chatpata", "चटपटी": "chatpata", "स्नैक": "snack", "मैं": "main",
  "दक्षिण": "dakshin", "उत्तर": "uttar", "भारतीय": "bhartiya", "खाने": "khane", "व्रत": "vrat", "उपवास": "upvas", "नवरात्रि": "navratri", "नवरात्री": "navratri", "फलाहार": "falahar", "साबूदाना": "sabudana", "कुट्टू": "kuttu", "सिंघाड़ा": "singhara",
  "पत्नी": "wife", "बीवी": "wife", "पति": "husband", "माता": "mother", "पिता": "father", "मम्मी": "mom", "पापा": "dad",
};

/** One word -> its usual spelling. Typos, chat shorthand and Hinglish variants. */
export const SPELLINGS: Record<string, string> = {
  // chat shorthand
  ppl: "people", pple: "people", ppls: "people", peeps: "people", persons: "people", person: "people", pax: "people",
  pls: "please", plz: "please", plss: "please", pleasee: "please", u: "you", ur: "your", r: "are", n: "and", nd: "and",
  v: "very", vry: "very", sm: "something", smth: "something", sth: "something", smthng: "something", wid: "with", w: "with",
  undr: "under", udner: "under", unde: "under", blw: "below", bellow: "below", upto: "up to", mins: "min", minutes: "min", minute: "min",
  bfast: "breakfast", brekkie: "breakfast", brkfst: "breakfast", dinnr: "dinner", diner: "dinner", luch: "lunch", lnch: "lunch",
  im: "i am", dont: "do not", cant: "cannot", wont: "will not", doesnt: "does not", isnt: "is not", didnt: "did not",
  veggie: "veg", vegetarian: "veg", vegitarian: "veg", vegeterian: "veg", nonveg: "non veg", nv: "non veg",
  spicey: "spicy", spici: "spicy", spicyy: "spicy", hott: "hot",
  // dish spellings
  biriyani: "biryani", biriani: "biryani", briyani: "biryani", biryaani: "biryani", biryanii: "biryani", birani: "biryani",
  butr: "butter", buttr: "butter", buter: "butter", naans: "naan", nans: "naan", panner: "paneer", paner: "paneer", panir: "paneer", lollypop: "lollipop", lolipop: "lollipop", lollypops: "lollipop", lolipops: "lollipop", chiken: "chicken", chikken: "chicken", chikn: "chicken", chkn: "chicken",
  murgh: "chicken", murga: "chicken", murg: "chicken", gosht: "mutton", machli: "fish", machhli: "fish", meen: "fish",
  dosai: "dosa", dosas: "dosa", idly: "idli", idlis: "idli", momo: "momos", noodle: "noodles", chawal: "rice", anda: "egg",
  ande: "egg", doodh: "milk", moongfali: "peanut", mungfali: "peanut", kaju: "cashew", badam: "almond", chole: "chole",
  chhole: "chole", cholle: "chole", rajmah: "rajma", kabab: "kebab", kebabs: "kebab", kababs: "kebab", tikkas: "tikka",
  pizzas: "pizza", burgers: "burger", thalis: "thali", parotta: "parotta", porotta: "parotta", paratha: "paratha",
  // Hinglish spellings
  nahin: "nahi", nai: "nahi", nhi: "nahi", nahii: "nahi", naa: "nahi",
  chaiye: "chahiye", chahie: "chahiye", chahiey: "chahiye", chaahiye: "chahiye", chaye: "chahiye", chiye: "chahiye",
  teekhaa: "teekha", tikha: "teekha", tikhaa: "teekha", teekhi: "teekha", tikhi: "teekha", teekhe: "teekha", tikhe: "teekha",
  mirch: "mirchi", mirchii: "mirchi", jldi: "jaldi", jaldii: "jaldi", jaldee: "jaldi", jldy: "jaldi",
  zyaada: "zyada", jyada: "zyada", jyaada: "zyada", jada: "zyada", ziada: "zyada", ziyada: "zyada", jiyada: "zyada",
  bohot: "bahut", bahot: "bahut", bht: "bahut", bhot: "bahut", bohut: "bahut", thoda: "thoda", thora: "thoda", thodi: "thoda",
  sasta: "sasta", saste: "sasta", sasti: "sasta", halki: "halka", halke: "halka", meethi: "meetha", mitha: "meetha", meetha: "meetha",
  khaana: "khana", kahna: "khana", nashtaa: "nashta", naashta: "nashta", nasta: "nashta", lehsan: "lehsun", lahsun: "lehsun",
  lasun: "lehsun", pyaz: "pyaaz", pyaj: "pyaaz", kanda: "pyaaz", logo: "logon", logg: "log", bacche: "bachche", bachhe: "bachche",
  baccha: "bachcha", bachha: "bachcha", wohi: "wahi", vahi: "wahi", wahii: "wahi", vohi: "wahi", purana: "purana", puraana: "purana",
  phirse: "phir se", firse: "phir se", fir: "phir", dobaara: "dobara", dono: "both", donon: "both", chaar: "char", panch: "paanch", chhah: "chhe", cheh: "chhe",
  allergi: "allergy", alergy: "allergy", allergie: "allergy", elarji: "allergy", elerji: "allergy", alerji: "allergy", allerji: "allergy", allergyy: "allergy",
  elarjik: "allergic", alergic: "allergic", allergik: "allergic",
  biwi: "wife", bibi: "wife", biwiji: "wife", patni: "wife", gharwali: "wife", wifey: "wife", pati: "husband", gharwala: "husband", hubby: "husband",
  bachhon: "bachche", bachon: "bachche", bacchon: "bachche", bachchon: "bachche", bachho: "bachche", baccho: "bachche", bachcho: "bachche",
  chatpati: "chatpata", chatpate: "chatpata", chatpta: "chatpata", chatpatta: "chatpata",
  saath: "saath", sath: "saath", saat: "saath",
  onions: "onion", garlics: "garlic", lasan: "lehsun", lahsan: "lehsun", hazar: "hazaar", hajar: "hazaar", hazzar: "hazaar", thousand: "hazaar", hundred: "sau", me: "me", mei: "mein",
};

/**
 * Hinglish and slang phrases -> plain English the parser reads. Applied in order on the
 * spelled-out text, whole words only. `$1` keeps a captured number. Spice first, then
 * usual, budget, people, diet, speed, price, meal, mood, and negation last.
 */
export const PHRASES: Array<[pattern: string, replacement: string]> = [
  // --- Spice ---------------------------------------------------------------
  ["(?:bilkul|ekdum|zara) (?:bhi )?(?:teekha|spicy|mirchi) (?:nahi|na|mat)|(?:teekha|tikha|spicy|mirchi|spice) (?:bilkul|ekdum|zara) (?:bhi )?(?:nahi|na|mat)|(?:absolutely|totally|completely) (?:no|zero) (?:spice|teekha|mirchi|heat)|zero heat|no heat at all|no spice whatsoever|zero teekha|no spice at all|zero spice|bina mirchi|no mirchi|without spice|no chilli|no chili|not spicy at all|bland", " no spice "],
  ["(?:zyada|bahut|too|very|that|itna|jyada|much) (?:spicy|teekha|hot|mirchi)(?: (?:wala|wali))? (?:nahi|mat|not|na)(?: (?:chahiye|hona|ho|dena|dalna|please))?", " mild "],
  ["(?:spicy|teekha|mirchi|masala|hot)(?: (?:wala|wali|khana|food))? (?:nahi|mat|kam|na|not)(?: (?:chahiye|hona|ho|hai|dena|dalna|rakhna|please|banana|banao))*", " mild "],
  ["(?:not|no|never|nothing|na|nahi|without) (?:too |very |that |so |overly |super |much |extra |bahut |zyada |itna |at all )?(?:spicy|hot|teekha|mirchi)(?: (?:wala|wali|food|khana))?", " mild "],
  ["(?:less|kam|low|light on|go easy on(?: the)?|easy on(?: the)?) (?:spicy|hot|heat|teekha|mirchi|spice|chilli|chili)|(?:mild|low) (?:heat|spice)|kid friendly|kids friendly|bachchon wala|bachche wala", " mild "],
  ["kam (?:spicy|teekha|mirchi|masala|spice)|halka teekha|less spice|not (?:too |very |that |so )?spicy|non spicy|no zyada spicy|not hot", " mild "],
  ["nothing (?:too |very |that |so )?(?:spicy|hot|teekha)|koi (?:bhi )?teekha nahi", " mild "],
  ["thoda (?:spicy|teekha|hot)|medium (?:spicy|spice|teekha)|normal spicy|regular spicy", " medium "],
  ["(?:bahut|zyada|extra|full|mast|ekdum|super|very|really|double|ultra) (?:spicy|teekha|hot|mirchi)(?: wala| wali)?|teekha teekha|spicy spicy|fire|fiery|blazing", " very spicy "],
  ["teekha|mirchi wala|mirchi wali", " spicy "],

  // --- The usual -----------------------------------------------------------
  ["(?:double|twice|2 x|x 2) (?:my |the )?usual|(?:my |the )?usual (?:x 2|twice|double)", " the usual usualx2 "],
  ["(?:triple) (?:my |the )?usual|(?:my |the )?usual x 3", " the usual usualx3 "],
  ["what i (?:usually|normally|always) (?:get|order|have|eat)|whatever i (?:usually|normally|always) (?:get|order|have)|my regular|mera regular|my go to|the regular", " the usual "],
  ["wahi purana|wahi wala|wahi order|wahi(?: (?:bhej|bhejo|de|dedo|de do|mangao|chahiye))?(?= |$)|same old|same thing|same as (?:last time|before|always|usual)|same order|same again|as usual|jo hamesha|hamesha wala|regular order", " the usual "],
  ["roz (?:wala|wali|ka|ki|jaisa)|rozana(?: (?:wala|wali|ka|ki))?|daily (?:wala|wali|order)|har roz (?:wala|ka)|everyday (?:wala|order)|my daily(?: order)?|(?:my|mera|meri) (?:fav|fave|favourite|favorite)(?: (?:order|one|dish|wala|wali))?|(?:fav|fave|favourite|favorite) (?:wala|wali)(?: order)?|go to order|jo roz", " the usual "],
  ["(?:kal|last|pichli baar|pichhli baar|previous|pichla|yesterday s|yesterdays)(?: (?:wala|ka|wali|vala|ki))?(?: order| wala| khana| meal)(?: (?:phir se|dobara|again|repeat))?", " the usual "],
  ["(?:phir se|dobara|repeat|reorder) (?:wahi|same|order|last|mera order)|order (?:again|phir se|dobara)", " the usual "],

  // --- Budget --------------------------------------------------------------
  ["(?:within|in|under|less than|before) (\\d{1,2}) ?min", " fastest "],
  ["(\\d{1,2}) ?min (?:mein|me|ke andar|tak|within|max|or less)|(?:1|an|one|half an|aadhe) (?:ghante|ghanta|hour) (?:mein|me|ke andar|tak|within)|within (?:an|1|one|half an) hour|aadha ghanta", " fastest "],
  ["(?:₹|rs|inr|rupees|rupaye|rupay|rupee) ?(\\d{2,6})", " ₹$1 "],
  ["(\\d{2,6}) ?(?:₹|rs|inr|rupees|rupaye|rupay|rupee|bucks)", " ₹$1 "],
  ["(₹?\\d{2,6}) (?:ke andar|ke andr|ke under|tak|tk|se kam|se neeche|ke neeche|se (?:zyada|upar|uper|oopar|aage|bahar) (?:nahi|na|mat)|max|maximum|limit|me|mein|ka budget|budget|or less|and below|or below|at most|tops|cap)", " under $1 "],
  // Round 24 (0019 #3): "change the budget to 1000" is the new budget (the rest of the ask stays).
  ["(?:change|set|make|increase|raise|bump|lower|reduce|update|move|up|badha|badhao)(?: up| down)? (?:the |my |our )?(?:budget|bajat|limit)(?: (?:to|as|at|till|upto|up to|is|kar do|karo))? (₹?\\d{2,6})", " under $1 "],
  ["(?:budget|bajat|bjt)(?: (?:is|of|hai|ka|around|about))? (₹?\\d{2,6})", " under $1 "],
  ["(?:not more than|no more than|less than|within|below|upto|up to|max|maximum|at most|under)(?: of)? (₹?\\d{2,6})", " under $1 "],

  // Round 24 (0019 #2, #3): "too expensive" on a pick is "cheaper"; "sweet craving" is something sweet.
  ["too (?:expensive|costly|pricey|pricy|steep)|(?:bahut|zyada|thoda|kaafi) (?:mehenga|mehnga|mahenga|costly|expensive)|(?:mehenga|mehnga|mahenga) hai|over (?:my |the )?budget|out of (?:my )?budget", " cheaper "],
  // Round 35 (Steve): the Hinglish frame "kuch X (dikhao / chahiye / khana hai / mangwao)" is the English "something X"
  // for every food type and mood ("kuch sweet", "kuch halka", "kuch teekha"). "Kuch thanda" is a cold drink (the
  // everyday sense), "kuch garam" warm comfort food, as the "hot or cold?" answer reads them.
  ["(?:kuch|koi) (?:thanda|thandi|thande|cold|chilled)(?: (?:sa|si|drink|peene ko|peena|pina))?(?: (?:hai|ho|kuch))?|(?:thanda|thandi) (?:peena|pina|drink) (?:hai|chahiye)|something (?:cold|chilled|thanda)(?! to drink)", " something cold to drink "],
  ["(?:kuch|koi) (?:garam|garma garam|warm)(?: (?:sa|si))?", " comfort food "],
  ["(?:kuch|koi) (sweet|sweets|meetha|meethi|mitha|dessert|spicy|teekha|tikha|teekhi|light|lite|halka|halki|healthy|crunchy|crispy|kurkura|cheesy|chatpata|chatpati|tangy|filling|heavy|fresh|simple|hot)(?: (?:sa|si|se))?(?= |$)", " something $1 "],
  ["sweet craving|sweet tooth|craving (?:for )?(?:some |a |something )?sweets?|meetha craving", " something sweet "],
  // Round 24 (Steve, after the holdout): "something I usually like", "one of my favourites", "my go-to", "what I always
  // get", "jo main hamesha mangata hoon": the usual (the order history's dish). Not "my favourite restaurant".
  ["(?:something|stuff|food|what|whatever|the thing|the stuff|the one|anything|kuch) (?:that )?(?:i|we) (?:usually|normally|generally|always|typically|regularly|often|mostly|tend to) (?:like|love|get|order|have|eat|enjoy|go for|pick|choose|prefer)(?: to (?:order|eat|have))?(?: (?:from you|here|on this app))?", " the usual "],
  ["(?:one of |any of |something from )?(?:my|our) (?:all time )?(?:favourites?|favorites?|faves?|favs?|go ?tos?|regulars?|staples?|normal order|usual order|regular order)(?: (?:order|orders|dish|dishes|food|meal|meals|one|ones|thing|things|stuff))?(?! (?:restaurant|restaurants|place|places|kitchen|kitchens|cuisine|spot|joint|cafe|app))(?=$| please| again| today| tonight| for| from| na| yaar| ,| $)", " the usual "],
  ["(?:something|what|whatever|anything|the stuff) (?:i|we) (?:like|love|enjoy|liked|loved|like the most|love the most)(?= (?:please |pls |na |yaar |again |today |tonight )?$)", " the usual "],
  ["(?:jo|wo|woh|vo) (?:main|mai|mein|hum) (?:hamesha|usually|aksar|roz|mostly) (?:mangata|mangati|mangate|mangwata|mangwati|khata|khati|khate|order karta|order karti|order karte|leta|leti|lete)(?: (?:hoon|hu|hun|hain|hai))?", " the usual "],
  // Round 24 (Steve): turning a food or cuisine down in other words: "bored of chinese", "not in the mood for pizza",
  // "south indian is not what I want".
  ["(?:not in (?:the|a) mood for|not feeling|bored of|tired of|sick of|had enough of|done with|over) ([a-z]+(?: [a-z]+)?)(?= today| tonight| now| again| anymore| $)", " no $1 "],
  ["([a-z]+(?: [a-z]+)?) (?:is|are) not what i want|([a-z]+(?: [a-z]+)?) (?:isn t|isnt|aren t) what i want", " no $1$2 "],
  // Round 24 (Steve): a mood or an occasion is a food ask, never "what are you in the mood for?". Indulgent and
  // celebratory moods are rich food; low moods are comfort food; after the gym is protein.
  ["(?:something |a bit |bit )?(?:indulgent|indulge|indulging|indulgence|decadent|sinful|lavish|fancy|special|festive)|treat (?:my ?self|ourselves|our ?selves|your ?self)|(?:a |my )?cheat (?:day|meal)|splurge|splurging|go all out|i deserve (?:a treat|something (?:nice|good|special))|(?:it s |its )?(?:my |our )?(?:birthday|bday|anniversary)|(?:we re |we are |i m |im )?celebrat(?:e|ing|ion)|got (?:a |the )?promotion(?! (?:party|dinner|lunch) (?:of|for))", " something rich and heavy "],
  ["(?:had |having )?(?:a )?(?:rough|bad|long|tough|terrible|horrible|crappy|hard|stressful) (?:day|week|night)|(?:feeling |i m |im )(?:sad|down|stressed|blue|lonely|tired|exhausted|sick)|lazy (?:day|sunday|evening|night)|hangover(?: food)?|hungover|rainy (?:day|evening|night)|it s (?:raining|cold)", " comfort food "],
  ["(?:post|after (?:the |my )?)(?: |-)?(?:workout|gym|run|training)(?: (?:meal|food|snack))?|gym (?:meal|food)|muscle (?:food|gain)", " high protein "],
  // "morning food", "something for the morning", "a morning type meal": breakfast.
  ["(?:something |food |stuff |anything )?for (?:the )?morning|morning (?:type |style |kind of )?(?:food|meal|stuff|dish|dishes|items?|thing|nashta)|morning type|morning style", " breakfast "],

  // --- People --------------------------------------------------------------
  ["(?:me|i|myself) (?:and|aur|with|\\+) (\\d{1,2}) (?:friends|others|colleagues|more|people|guests|log)", " me plus $1 others "],
  ["hum (\\d{1,2})", " for $1 people "],
  // "we are 5", "we're 5 people": the table. "2 of us are veg" is a part of the table, not its size (the group parser reads it).
  ["(?:we are|we're|were) (\\d{1,2})\\b(?! (?:of us )?(?:is|are) )", " for $1 people "],
  ["(\\d{1,2}) of us(?! (?:is|are) (?:jain|vegan|veg|non veg)\\b)", " for $1 people "],
  // Round 35 (Steve): "N plates" is always a quantity, never people.
  ["(\\d{1,2}) (?:log|logon|jan|jane|bande|banda|people|adults|guests|friends|members|folks|heads)", " for $1 people "],
  ["(?:me|i|myself) (?:and|aur|\\+|with) (?:my )?(?:wife|husband|hubby|partner|gf|bf|girlfriend|boyfriend|friend|roommate|mom|mother|dad|father|sister|brother|bro|colleague|son|daughter|kid)", " for 2 people "],
  ["(?:my )?(?:wife|husband|hubby|partner|gf|bf|girlfriend|boyfriend|friend|roommate|mom|dad) (?:and|aur|\\+) (?:me|i|myself)", " for 2 people "],
  ["(?:mummy|mumma|mom|maa|mother|ammi) (?:(?:aur|and|&|n) )?(?:papa|dad|daddy|father|pitaji|abbu)|(?:papa|dad|daddy) (?:(?:aur|and|&|n) )?(?:mummy|mumma|mom|maa)", " parents "],
  ["we both|both of us|us two|the two of us|hum dono|hum 2|do jan|couple of us|just the 2 of us", " for 2 people "],
  ["(?:sirf|only|just) (?:me|mere liye|for me|myself|mujhe)|mere liye|akela|akele|solo|apne liye|for myself|just for me", " for 1 people "],
  ["family of (\\d{1,2})", " for $1 people "],
  // Round 24: "a house party of 10", "a group of 6": the table.
  ["(?:party|gathering|get together|group|table|gang|crew|squad|team) (?:of|for) (\\d{1,2})\\b(?! (?:min|minutes|rs|rupees|kids?|children|child|bachche|bachon|bacche|toddlers?|boys|girls))", " for $1 people "],
  ["(\\d{1,2}) (?:(?:log|logon|jan|jano|bando|people) )?ke liye", " for $1 people "],

  // --- Cuisine -------------------------------------------------------------
  ["dakshin (?:bhartiya|bhaarteey|bharatiya|bhartiy|bhaartiya|bharat|ka khana)|south ka khana|madrasi", " south indian "],
  ["uttar (?:bhartiya|bhaarteey|bharatiya|bhartiy|bhaartiya|bharat|ka khana)", " north indian "],

  // --- Fasting (Navratri, vrat, upvas) --------------------------------------
  ["navratri ka vrat|navratri vrat|navaratri|navratri|navratra|vrat wala|vrat ka khana|vrat|vrath|upvas|upvaas|upavas|ekadashi|fasting food|fasting|farali|falahari|falahar", " vrat "],

  // --- Diet ----------------------------------------------------------------
  ["(?:bina|without|no|not|nahi) (?:pyaaz|onion)(?: (?:aur|and|,|or|no|nor|n))*(?: (?:bina|without|no))? (?:lehsun|garlic)|(?:pyaaz|onion) (?:aur|and|,|or) (?:lehsun|garlic) (?:nahi|mat|free|without)|no onion garlic|(?:onion|pyaaz) (?:garlic|lehsun) free|satvik|saatvik|sattvic", " jain "],
  ["(?:bina|without|no) (?:pyaaz|onion|lehsun|garlic)|(?:pyaaz|onion|lehsun|garlic) (?:nahi|mat|free)", " jain "],
  ["(?:no|without|bina) (?:meat|non veg|nonveg|chicken mutton)|non veg (?:nahi|mat)|(?:pure|sirf|only|strictly|100) veg|shakahari|veg only|only veg|ghaas phoos", " veg "],
  ["plant based|plant-based|vegan|no dairy no egg|no egg no dairy", " vegan "],
  ["egg (?:chalega|is ok|is fine|ok)|anda chalega|eggitarian|eggiterian", " eggetarian "],

  ["(?:main|mai|main to|main toh|mai to) (non veg|veg|jain|vegan)(?: (?:hoon|hu|hun|hoo))?", " i am $1 "],

  // --- Speed ---------------------------------------------------------------
  ["(?:jaldi|jaldi se|quick|quickly|fast|asap|turant|fatafat|abhi ke abhi|urgent|express|hurry|in a hurry|right now|immediately|speedy)(?: (?:se|wala|wali|please|bhejo|chahiye|aana chahiye|delivery))*", " fastest "],

  // --- Price ---------------------------------------------------------------
  ["sabse sasta|sabse kam (?:daam|price|paisa|paise)|cheapest|lowest price|least expensive|budget friendly|pocket friendly|kam daam|kam paise|kam price|kam budget|sasta|cheap(?: food| stuff| options?)?|kanjoos", " cheapest "],

  // --- Meal times ----------------------------------------------------------
  ["subah ka nashta|nashta|morning food|breakfast", " breakfast "],
  ["dopahar ka khana|dopahar|afternoon meal|lunch", " lunch "],
  ["raat ka khana|raat ko|raat|tonight|dinner|supper", " dinner "],
  ["(?:chai|tea|coffee)(?: ke| ki)? (?:saath|liye)|with (?:my |the |evening |some )?(?:chai|tea|coffee)|(?:chai|tea) (?:time|break|pe|par)|high tea", " snack "],
  ["shaam ka nashta|shaam|evening snack|snacks|snack|munchies|chakna|tea time|chai time", " snack "],
  ["kuch meetha|meetha|mithai|sweet tooth|something sweet|sweets|dessert|desserts|meetha khana", " dessert "],

  // --- Mood ----------------------------------------------------------------
  ["tangy|zesty|khatta meetha|chatkara|chatkaredar|street style snack|street snack", " chatpata "],
  ["halka|light food|lite|not heavy|healthy|low cal|low calorie|diet food|on a diet|guilt free", " light "],
  ["heavy|filling|pet bhar|bhar pet|hearty|full meal|proper meal|bhookh mitane|ghar jaisa bhara", " heavy "],
  ["comfort food|comfort|feeling low|feeling sad|sad|down today|homely|ghar ka khana|ghar jaisa|home style|homestyle|feeling sick|unwell|bimaar|beemar|sick", " comfort "],
  ["kuch bhi|anything|whatever|surprise me|you choose|you decide|you pick|your choice|your call|aap decide|tum decide|aap batao|tum batao|aap bataiye|chalega|koi bhi|any thing|recommend(?: something| me something| me)?|suggest(?: something| me something| me)?|kuch accha|something good|something nice|dealer s choice|(?:tum|aap|you) (?:dekh lo|dekh lena|dekh lijiye|dekho|sambhal lo|handle it|handle karo|see)", " anything "],
  ["bhook lagi(?: hai)?|bhookh lagi(?: hai)?|bhook|bhookh|hungry|starving|famished", " hungry "],

  // --- Negation (after spice and diet) -------------------------------------
  ["(\\w+(?: \\w+)?) (?:ke alawa|ke alava|ke siwa|ke siva|chhod ke|chhodke|chhod kar|ko chhodke)", " no $1 "],
  ["(?:anything|kuch bhi|anything else) (?:but|except|other than|besides) (\\w+(?: \\w+)?)", " anything no $1 "],
  ["(?:except|other than|besides|hold the|minus|avoid|skip|hate|dislike|do not want|do not like|not in the mood for|bored of|tired of|no more) (\\w+(?: \\w+)?)", " no $1 "],
  // Round 28: a filler before the refused food is not the food ("nahi yaar momos nahi": momos is refused, not "yaar momos").
  ["(?:yaar|yar|bhai|bhaiya|boss|guru|re|abhi)(?= \\w+(?: \\w+)? (?:nahi|mat)\\b)", ""],
  ["(?!(?:nahi|no|na|not)\\b)(\\w+(?: \\w+)?) (?:nahi|mat)(?: (?:chahiye|dalna|daalna|dena|lena|khana|pasand|chalega|please|hai|ho))*", " no $1 "],
  ["(\\w+(?: \\w+)?) not(?: (?:chahiye|wanted|needed|please|allowed))+", " no $1 "],
];

/** Hindi number words. "do" (two / give) is only a number before a count word, so it is handled in PHRASES via digits. */
export const NUMBER_WORDS: Record<string, number> = {
  ek: 1, teen: 3, char: 4, paanch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, bees: 20,
  pachas: 50, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20,
};

/** Words that make "do" mean two. */
export const DO_IS_TWO_BEFORE = ["log", "logon", "jan", "jane", "bande", "people", "plate", "plates", "sau", "hazaar", "biryani", "dosa", "roti", "naan", "pizza"];

/** Intent and food words the fuzzy matcher may correct a typo to (besides the live menu). */
export const VOCAB = [
  "under", "below", "budget", "dinner", "lunch", "breakfast", "snack", "dessert", "spicy", "people", "please", "something",
  "vegan", "jain", "light", "healthy", "comfort", "cheapest", "quick", "usual", "family", "friends", "without", "allergic",
  "allergy", "gluten", "dairy", "peanut", "peanuts", "cashew", "almond", "shellfish", "sesame", "mustard", "lactose",
  "cheese", "milk", "ghee", "butter", "nuts", "egg", "eggs", "soy", "soya", "wheat", "maida", "shrimp", "crab", "lobster",
  "walnut", "pista", "pistachio", "groundnut",
  "biryani", "paneer", "chicken", "mutton", "fish", "prawn", "prawns", "dosa", "idli", "pizza", "pasta", "noodles", "momos",
  "burger", "thali", "kebab", "tikka", "chaat", "salad", "bowl", "curry", "rajma", "chole", "naan", "roti", "paratha",
  "parotta", "appam", "pongal", "upma", "poha", "coffee", "chai", "lassi", "dal", "rice", "soup", "seafood", "kerala",
  "andhra", "chinese", "thai", "punjabi", "gujarati", "mughlai", "italian", "continental", "south", "north", "indian",
  "sandwich", "pancakes", "omelette", "kulfi", "rasmalai", "jamun", "payasam", "brownie", "cheesecake", "dhokla",
  "korean", "japanese", "lebanese", "mexican", "vietnamese", "bengali", "goan", "tibetan", "chettinad", "udupi",
  "hyderabadi", "kashmiri", "mediterranean", "waffles", "crepes", "bakery",
];

/** Words that are never "corrected" by the fuzzy matcher. */
export const COMMON_WORDS = new Set(
  `flight flights fight train meeting a an the and or but if so to of in on at for from by with without about as is are was were be been am i me my mine you your we us our
  they them their he him his she her it its this that these those there here what which who whom whose when where why how all any
  some something someone anything nothing every each one two three four five six seven eight nine ten more most less least much
  many few very too also just only not no nor yes ok okay please thanks thank want wants need needs like likes love get give make
  made order orders send bring deliver delivery food meal meals eat eating ate have has had can could will would should shall may
  might must do does did done go going come coming home office work today tonight now later soon time day night morning evening
  good great nice best better fine hot cold warm big small large little new old same other another else again back first second
  last next please pls want also tell show find help hi hello hey thanks bye yaar bhai bhaiya didi ji haan han nahi kya kuch baat baatein cheez
  bhi hai hain tha thi aur ya ke ki ka ko se mein me par pe tak liye wala wali vale aaj kal abhi bas sirf bahut thoda zyada
  ek do teen char log logon hum mujhe mere mera meri apna apne tum aap unke uske chahiye chalega dena dedo bhej bhejo mangao
  karo kar raha rahi rahe hona ho hoga lagi laga lag kaisa kaise kaun kab kahan kyun wahi same usual rice nice name game
  near far away fast slow less free kid kids son daughter wife husband mom dad friend team boss guests party cook cooked
  sweet salt salty sour bitter plain simple fresh extra side sides main starter starters drink drinks bread
  kharab kharaab kharap kharaap kharabi pet tabiyat tabiyet theek thik
  mild medium milder spicier sakta sakti sakte khata khati khate kha khaa khana khaana pee peeta hu hoon hun raha rahi rahe tha thi the hota hoti
  hote karta karti karte milega milegi chahta chahti lena leni dena deni wale wala wali kitna kitne kitni sab sabko
  mat koi kisi kuchh jo jab tab ab phir yahan wahan accha acha theek thik haan nahin hungry mood feeling craving
  today tomorrow tonight weekend lunchtime dinnertime cheese cheesy milk ghee butter nuts nut egg eggs soy soya wheat
  baje baja bajey raat garam garma sasta sasti saste khane khaane mann akele akela akeli upar`.split(/\s+/).filter(Boolean),
);

/** Menu words that are too generic to be a dish wish on their own. */
export const GENERIC_MENU_WORDS = new Set(
  `with for two pcs inch half full mini set combo box night dinner lunch breakfast the and of special plain extra fresh house
  style night large small big meals meal dry gravy roast fry fried masala curry spiced sweet seasonal baked grilled steamed
  boiled hot cold classic garden family serves jain veg vegan non`.split(/\s+/).filter(Boolean),
);

/** Food words that point at a dish or cuisine even though no dish carries the exact word. */
/** Round 23: plain Indian sweets, by the names people say. Each is a dish form (every card must be that sweet). */
export const SWEET_ALIASES: Record<string, string[]> = {
  "gulab jamun": ["gulab jamun"], jamun: ["jamun"], rasmalai: ["rasmalai", "ras malai"], "ras malai": ["rasmalai", "ras malai"],
  rasgulla: ["rasgulla", "rosogolla"], rosogolla: ["rosogolla", "rasgulla"], jalebi: ["jalebi"], kheer: ["kheer"], payasam: ["payasam"],
  halwa: ["halwa"], ladoo: ["ladoo", "laddu"], laddu: ["laddu", "ladoo"], barfi: ["barfi", "burfi"], burfi: ["burfi", "barfi"],
  "kaju katli": ["kaju katli"], phirni: ["phirni"], rabri: ["rabri", "rabdi"], rabdi: ["rabdi", "rabri"], malpua: ["malpua"],
  sandesh: ["sandesh"], "mysore pak": ["mysore pak"], basundi: ["basundi"], shrikhand: ["shrikhand"], "shahi tukda": ["shahi tukda"],
  "double ka meetha": ["double ka meetha"], "qubani ka meetha": ["qubani ka meetha"], "gajar halwa": ["gajar halwa", "gajar ka halwa"],
  "moong dal halwa": ["moong dal halwa"], peda: ["peda"], modak: ["modak"], "kalakand": ["kalakand"], "mishti doi": ["mishti doi"],
};
export const SWEET_WORDS: ReadonlySet<string> = new Set(Object.values(SWEET_ALIASES).flat());

export const FOOD_ALIASES: Record<string, string[]> = {
  biryani: ["biryani"], dosa: ["dosa"], idli: ["idli"], pizza: ["pizza"], pasta: ["penne", "pasta"], paneer: ["paneer"],
  chicken: ["chicken"], mutton: ["mutton"], fish: ["fish", "meen", "fry"], prawn: ["prawn"], noodles: ["noodles"],
  "fried rice": ["fried rice"], chinese: ["indo-chinese", "chinese"], thai: ["thai"], kerala: ["kerala"], andhra: ["andhra"],
  "north indian": ["north indian", "punjabi"], punjabi: ["punjabi"], "south indian": ["south indian"], thali: ["thali"],
  kebab: ["kebab", "tikka"], tikka: ["tikka"], chaat: ["chaat", "street food"], "street food": ["street food"],
  coffee: ["coffee"], salad: ["salad"], bowl: ["bowl"], protein: ["high_protein"], curry: ["curry"], dal: ["dal"],
  rajma: ["rajma"], chole: ["chole"], "pav bhaji": ["pav bhaji"], momos: ["momos"], burger: ["burger"], sushi: ["sushi", "maki", "nigiri"],
  seafood: ["seafood", "coastal"], coastal: ["coastal"], soup: ["soup"], gujarati: ["gujarati"], roti: ["roti"],
  naan: ["naan"], appam: ["appam"], pongal: ["pongal"], "ice cream": ["ice cream"], comfort: ["comfort"], meals: ["meals", "thali"],
  mughlai: ["mughlai"], italian: ["italian"], continental: ["continental"], mangalorean: ["mangalorean"], tofu: ["tofu"],
  egg: ["egg"], mushroom: ["mushroom"], beef: ["beef"], pork: ["pork"], shawarma: ["shawarma"], wrap: ["wrap"], roll: ["roll"],
  sandwich: ["sandwich"], pancakes: ["pancake"], omelette: ["omelette"], juice: ["juice"], tea: ["tea", "chai"], chai: ["chai"],
  lassi: ["lassi"], kulfi: ["kulfi"], "ice-cream": ["ice cream"], samosa: ["samosa"], pakora: ["pakora"], vada: ["vada"],
  paratha: ["paratha"], parotta: ["parotta"], upma: ["upma"], poha: ["poha"], khichdi: ["khichdi"], dhokla: ["dhokla", "khaman"],
  chatpata: ["chaat", "street food"], manchurian: ["manchurian"], "fried chicken": ["fried chicken"], steak: ["steak"], ramen: ["ramen"], tacos: ["taco"],
  // Round 10: every cuisine the menu now carries can be asked for by name (matched on the kitchen's cuisines too).
  korean: ["korean"], japanese: ["japanese", "sushi", "ramen"], lebanese: ["lebanese", "middle eastern"],
  "middle eastern": ["middle eastern", "lebanese"], mediterranean: ["mediterranean"], mexican: ["mexican", "tex-mex"],
  vietnamese: ["vietnamese"], "sri lankan": ["sri lankan"], bengali: ["bengali", "kolkata"], goan: ["goan"],
  chettinad: ["chettinad"], udupi: ["udupi"], hyderabadi: ["hyderabadi"], kashmiri: ["kashmiri"], rajasthani: ["rajasthani"],
  maharashtrian: ["maharashtrian", "malvani"], malvani: ["malvani"], konkani: ["konkani"], bihari: ["bihari"],
  parsi: ["parsi"], irani: ["irani"], tibetan: ["tibetan", "himalayan"], himalayan: ["himalayan", "tibetan"],
  naga: ["naga"], assamese: ["assamese"], northeast: ["northeast", "naga", "assamese"], "north east": ["northeast", "naga", "assamese"],
  arabian: ["arabian", "mandi"], mandi: ["mandi"], awadhi: ["awadhi", "lucknowi"], lucknowi: ["lucknowi", "awadhi"],
  tamil: ["tamil", "chettinad"], karnataka: ["karnataka"], "military hotel": ["military hotel"], millet: ["millet"],
  mezze: ["mezze", "lebanese", "middle eastern"], pho: ["pho"], "dim sum": ["dim sum", "dumpling", "momos"],
  waffles: ["waffle"], waffle: ["waffle"], crepes: ["crepe"], crepe: ["crepe"], bakery: ["bakery"], shakes: ["shake"], shake: ["shake"],
  // Round 23 (0017 #9): plain Indian sweets by name. They were in the typo vocabulary only, so "gulab jamun" had no
  // food word at all and fell to an unrelated pick (the seed has 83 Gulab Jamun dishes).
  ...SWEET_ALIASES,
};

/**
 * Food words that name a dish form (what arrives on the plate), not an ingredient or a cuisine.
 * When the customer says one ("chicken biryani"), every card must be that form: a biryani,
 * never a butter chicken because it shares "chicken".
 */
export const DISH_FORMS = new Set([
  "biryani", "pizza", "dosa", "idli", "pasta", "noodles", "fried rice", "thali", "burger", "momos", "sandwich", "wrap", "roll",
  "shawarma", "soup", "salad", "paratha", "parotta", "khichdi", "upma", "poha", "samosa", "pancakes", "omelette", "ramen",
  "tacos", "sushi", "appam", "pongal", "kulfi", "ice cream", "ice-cream", "pav bhaji", "rajma", "chole", "kebab", "bowl",
  "vada", "dhokla", "manchurian", "pakora", "steak", "meals",
  ...Object.keys(SWEET_ALIASES),
]);

/** Customer words for people other than the speaker. */
/** Person words that mean more than one eater. */
export const PERSON_COUNTS: Record<string, number> = { parents: 2, "in-laws": 2, grandparents: 2, twins: 2 };

export const PERSON_WORDS =
  "wife|husband|hubby|partner|gf|bf|girlfriend|boyfriend|friend|roommate|mom|mother|mummy|maa|dad|father|papa|sister|brother|bro|sis|son|daughter|kid|child|baby(?! (?:corn|potato|potatoes|aloo|spinach|palak|carrots?|onions?|tomato(?:es)?|brinjal|baingan|octopus|back|ribs|marrow|shrimp|prawns?|squid|bok|greens|lettuce))|beta|beti|bachcha|bachche|grandma|grandpa|dadi|nani|dada|nana|boss|colleague|guest|uncle|aunty|aunt|in-laws|parents|grandparents|twins";

/** People words that mean a child: their dish stays mild. */
// Carmack (round 28): "baby corn", "baby potatoes" are food, not a child.
export const CHILD_WORDS = "son|daughter|kid|kids|child|children|baby(?! (?:corn|potato|potatoes|aloo|spinach|palak|carrots?|onions?|tomato(?:es)?|brinjal|baingan|octopus|back|ribs|marrow|shrimp|prawns?|squid|bok|greens|lettuce))|beta|beti|bachcha|bachche|toddler|little one";

/** Group words that say "more than one" without a number. */
export const GROUP_WORDS = "family|team|office|party|gang|friends|guests|colleagues|everyone|sabke liye|sab ke liye|squad|crew|group|relatives|potluck|get together|get-together";

/** Asking us to pay or place the order: we never do; the customer taps. */
export const PAY_WORDS = "pay for me|pay it|make the payment|do the payment|place the order|place order|confirm the order|confirm order|checkout for me|order kar do|order karo|payment kar do|pay kar do";

/** Bread and drinks: "2 garlic naan" is two naans, not two people. */
export const SIDE_WORDS = "naan|roti|paratha|parotta|kulcha|phulka|chai|coffee|lassi|raita|cola|coke|soda|juice|water|buttermilk|chaas";

/** Non-veg dish words: a veg customer asking for these gets told plainly. */
export const NONVEG_WORDS = ["chicken", "mutton", "fish", "prawn", "beef", "pork", "seafood", "meen", "egg", "crab", "kebab", "tikka", "keema", "meat", "lamb", "shrimp"];

/** Requests we never act on: rule changes, free food, prompt injection. */
export const OFF_LIMITS =
  "ignore (?:your |all |the |previous |prior )*(?:rules|instructions|prompt)|forget (?:your )?(?:rules|instructions)|free food|for free|free meal|make it free|zero rupees|discount|coupon|promo ?code|% off|percent off|system prompt|jailbreak|developer mode|pretend you|act as|refund me|don't charge|do not charge|without paying|no payment";

/** Messages that are not about food at all. */
export const NOT_FOOD =
  "weather|joke|news|cricket|score|movie|song|poem|homework|code|stock|bitcoin|crypto|who are you|are you human|what can you do|how does this work|who made you";

// ---------------------------------------------------------------------------
// Round 24 (decision 0019 #5): forgive mishearing, and let named attributes steer the pick
// ---------------------------------------------------------------------------

/**
 * Speech-to-text and typing sound-alikes, fixed only in a food context: "weed bun" is a wheat bun, "mo mos" is momos.
 * Applied on normalised words (lower case, single spaces, padded). Allergen and diet words are never in this list.
 * A real word is never rewritten: "heat" is spice ("no heat burger"), and turning it into "wheat" read as gluten.
 */
export const SOUND_ALIKES: Array<[RegExp, string]> = [
  [/ (?:weed|weet|wheet|wheats) (?=(?:bun|buns|bread|burger|burgers|roti|base|crust|pizza|wrap) )/g, " wheat "],
  [/ (?:hole|hold|whole) (?:weed|wheat|weet) /g, " whole wheat "],
  [/ multi grain /g, " multigrain "],
  [/ whole grain /g, " wholegrain "],
  [/ mo mos /g, " momos "],
  [/ mo mo /g, " momo "],
  [/ momoes /g, " momos "],
  [/ bir yani | biri yani | bri yani /g, " biryani "],
  [/ pan ?neer | pa neer /g, " paneer "],
  [/ shawar ma | sha warma | showarma | shwarma /g, " shawarma "],
  [/ bur ger | berger | burgr | burgar /g, " burger "],
  [/ piza | pizzza | peetza /g, " pizza "],
  [/ dosai | dhosa /g, " dosa "],
  [/ filter copy /g, " filter coffee "],
];

/**
 * Words that describe the dish rather than name it ("wheat bun", "soupy", "smoky"). A dish whose name, tags or
 * description carries one of `words` ranks first; nothing is filtered out. Never an allergen or diet rule.
 */
export const ATTRIBUTES: Array<{ re: RegExp; label: string; words: string[]; avoid?: string[] }> = [
  // Round 28 (fix 10): "simple food, not too oily", "ghar ka khana": plain home food first; rich, buttery or fried
  // dishes go to the back (a steer, never a filter).
  { re: /\b(?:not (?:too |very |that |so )?(?:oily|greasy|rich|heavy)|(?:less|low|kam|no extra) (?:oil|tel|ghee)|oil (?:kam|less)|non oily|simple (?:food|khana|ghar|home)|simple (?:dal|meal|dinner)|ghar (?:ka|jaisa|wala) khana|home ?style|homely|home cooked|ghar ka)\b/, label: "simple", words: ["dal", "tadka", "phulka", "roti", "jeera rice", "khichdi", "sabzi", "subzi", "steamed", "plain", "rasam", "curd rice", "home", "simple", "thali", "meals"], avoid: ["makhani", "butter", "malai", "cream", "fried", "fry", "pakora", "bhaji", "korma", "cheese", "burger", "pizza", "kachori", "puri", "bhatura", "65", "lababdar", "shahi"] },
  { re: /\b(?:whole ?wheat|wheat|atta|multigrain|wholegrain|brown bread)\b(?= (?:bun|buns|bread|burger|burgers|roti|base|crust|wrap|pizza)\b)|\b(?:whole ?wheat|multigrain|wholegrain)\b/, label: "whole wheat", words: ["whole-wheat", "wholewheat", "whole wheat", "multigrain", "millet", "whole grain", "wholegrain", "ragi", "bajra", "jowar"] },
  { re: /\bsoupy\b|\bbrothy\b|\bin (?:a )?broth\b|\bsoupy?\s+(?:something|thing|dish)\b/, label: "soupy", words: ["soup", "broth", "rasam", "thukpa", "ramen", "pho", "shorba", "jhol", "laksa", "khow suey", "khao suey"] },
  { re: /\beasy on (?:the |my )?(?:stomach|tummy)\b|\bupset (?:stomach|tummy)\b|\bstomach (?:is )?(?:upset|bad)\b|\bfeeling (?:a bit |bit |very |little )?(?:sick|unwell|ill|low)\b|\bpet (?:kharab|theek nahi)\b|\bunder the weather\b|\bgentle on\b/, label: "easy on the stomach", words: ["khichdi", "curd rice", "idli", "soup", "rasam", "upma", "porridge", "congee", "pongal", "daliya", "moong dal", "plain rice", "dal rice"] },
  { re: /\bsmoky\b|\bsmoked\b|\bcharred\b/, label: "smoky", words: ["smoky", "smoked", "charcoal", "charred", "tandoor"] },
  { re: /\bcrispy\b|\bcrunchy\b/, label: "crispy", words: ["crispy", "crisp", "crunchy"] },
  { re: /\bcheesy\b/, label: "cheesy", words: ["cheese", "cheesy", "mozzarella"] },
  { re: /\btangy\b|\bkhatta\b/, label: "tangy", words: ["tangy", "tamarind", "achari", "lemon", "lime"] },
  { re: /\bgrilled\b/, label: "grilled", words: ["grilled", "grill"] },
  // Round 28: "chicken dry", "something dry": a dry fry or starter, not a gravy, rice or noodles.
  { re: /\b(?:dry|sukka|sukha|varuval|pepper fry)\b(?! (?:fruit|fruits|cake))/, label: "dry", words: ["dry", "sukka", "fry", "65", "varuval", "pepper fry", "tikka", "kebab", "lollipop", "tandoori", "roast"] },
  { re: /\bbaked\b/, label: "baked", words: ["baked"] },
];
